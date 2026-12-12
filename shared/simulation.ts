import { RigidScene } from './physics';
import { lightPulse } from './prism';
import { compile, type Instruction, type ScriptEvent } from './script';
import type { Inputs, Part, PlayerState, Position, SavedRun, Snapshot, World } from './types';

export const TICK = 1 / 30;
export const idle: Inputs = { x: 0, z: 0, jump: false, action: false };
const dist = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export function startPoint(world: World) {
  return world.objects.find((p) => p.kind === 'spawn') ?? world.objects[0];
}
interface Body {
  state: PlayerState;
  input: Inputs;
  vx: number;
  vz: number;
  drive: number;
  touched: Set<string>;
  variables: Map<string, number>;
  budget: number;
  nextTick: number;
  noteUntil: number;
  safeUntil: number;
  landUntil: number;
  gestureUntil: number;
  started: number;
  cooldown: number;
  interest: number;
}
export class Simulation {
  time = 0;
  bodies = new Map<number, Body>();
  ball?: Position & { vx: number; vz: number };
  ghost?: Position;
  private kicker = 0;
  private interactive: Part[] = [];
  private solids: Part[] = [];
  private scripts = new Map<string, Instruction[]>();
  private gates: Part[] = [];
  private coinCount = 0;
  private prisms = 0;
  private spawn: Part;
  private physics?: RigidScene;
  private scripted: Part[] = [];
  private replicated: Part[] = [];
  trace?: (line: string) => void;
  award?: (player: number, badge: string) => void;
  constructor(public world: World) {
    // Never share mutable prop transforms between simulations or with Studio.
    world = this.world = { ...world, objects: world.objects.map((o) => ({ ...o })) };
    if (world.objects.some((o) => o.physics)) this.physics = new RigidScene(world);
    this.spawn = startPoint(world);
    for (const p of world.objects) {
      if (p.physics || p.script.trim()) this.replicated.push(p);
      if (p.script.trim()) this.scripted.push(p);
      if (p.solid && !p.physics) this.solids.push(p);
      if (p.script.trim()) this.scripts.set(p.id, compile(p.script));
      if (p.script.trim() || ['coin', 'goal', 'checkpoint', 'spring', 'hazard', 'gate'].includes(p.kind))
        this.interactive.push(p);
      if (p.kind === 'prism') this.prisms++;
      if (p.kind === 'coin') this.coinCount++;
      if (p.kind === 'gate') this.gates.push(p);
    }
    if (world.mode === 'soccer') this.ball = { x: 0, y: 0.75, z: 0, vx: 0, vz: 0 };
    if (world.mode === 'escape') this.ghost = { x: 0, y: 1.5, z: -13 };
  }
  add(id: number, guide = false, resume?: SavedRun) {
    const state: PlayerState = {
      id,
      x: this.spawn.x,
      y: this.spawn.y + 0.2,
      z: this.spawn.z,
      yaw: 0,
      vy: 0,
      grounded: false,
      moving: false,
      score: 0,
      checkpoint: '',
      finished: false,
      vehicle: this.world.mode === 'race',
      collected: [],
      message: '',
      seconds: 0,
      speed: 9,
    };
    // Prefer the spawn marker, then the nearest free, supported point. Small
    // custom maps may not have enough space, in which case the marker is safest.
    const size = state.vehicle ? 3 : 2.15;
    const candidates = guide
      ? [[-1, 0]]
      : [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
          [2, 0],
          [-2, 0],
          [0, 2],
        ];
    for (const [dx, dz] of candidates) {
      const x = state.x + size * dx,
        z = state.z + size * dz;
      if (
        [...this.bodies.values()].some(
          (b) => b.state.id !== id && Math.hypot(b.state.x - x, b.state.z - z) < size * 0.86,
        )
      )
        continue;
      if (
        (dx || dz) &&
        !this.solids.some(
          (b) =>
            Math.abs(b.x - x) < b.w / 2 &&
            Math.abs(b.z - z) < b.d / 2 &&
            Math.abs(b.y + b.h / 2 - this.spawn.y) < 0.3,
        )
      )
        continue;
      state.x = x;
      state.z = z;
      break;
    }
    this.bodies.set(id, {
      state,
      input: { ...idle },
      touched: new Set(),
      variables: new Map(),
      budget: 512,
      nextTick: this.time + 1,
      vx: 0,
      vz: 0,
      drive: 0,
      noteUntil: 0,
      safeUntil: this.time + 3,
      landUntil: 0,
      gestureUntil: 0,
      started: this.time,
      cooldown: 0,
      interest: 0,
    });
    if (resume) {
      const body = this.bodies.get(id)!;
      const checkpoint = this.world.objects.find((o) => o.id === resume.checkpoint);
      if (checkpoint) this.locate(body, checkpoint);
      Object.assign(state, resume);
      body.started = this.time - resume.seconds;
      this.say(body, 'Run resumed');
    }
    for (const part of this.scripted)
      this.runScript(this.bodies.get(id)!, part, this.scripts.get(part.id)!, 'spawn');
    return state;
  }
  input(id: number, values: Inputs) {
    const b = this.bodies.get(id);
    if (!b) return;
    b.input = {
      ...values,
      emote: values.emote ?? b.input.emote,
      jump: b.input.jump || values.jump,
      action: b.input.action || values.action,
    };
  }
  private say(b: Body, text: string) {
    b.state.message = text;
    b.noteUntil = this.time + 2;
  }
  private locate(b: Body, p: Part) {
    const y = p.solid ? p.y + p.h / 2 + 0.1 : p.y - p.h / 2 + 0.25;
    Object.assign(b.state, { x: p.x, z: p.z, y, yaw: 0, vy: 0 });
    b.vx = b.vz = b.drive = 0;
  }
  reset(id: number, restart = false) {
    const b = this.bodies.get(id);
    if (!b) return;
    if (restart || b.state.finished) {
      this.add(id);
      return;
    }
    const p = this.world.objects.find((o) => o.id === b.state.checkpoint) ?? this.spawn;
    this.locate(b, p);
    b.safeUntil = this.time + 2;
    this.say(b, 'Respawned');
  }
  private runScript(b: Body, part: Part, program: Instruction[], event: ScriptEvent = 'touch') {
    const p = b.state;
    if (p.finished) return;
    let skip = 0;
    for (const instruction of program) {
      if (instruction.event !== event) continue;
      if (--b.budget < 0) {
        if (b.budget === -1) this.trace?.('Instruction limit reached');
        return;
      }
      const { op, arg, value, line, name, vector } = instruction;
      if (op === 'if') {
        if (skip || (name === 'score' ? p.score : (b.variables.get(name!) ?? 0)) < value) skip++;
        continue;
      }
      if (op === 'end') {
        if (skip) skip--;
        continue;
      }
      if (skip) continue;
      this.trace?.(`${this.time.toFixed(2)} ${part.name}:${line} • ${event} → ${op} ${arg}`);
      switch (op) {
        case 'set':
        case 'add': {
          const next = op === 'set' ? value : (b.variables.get(name!) ?? 0) + value;
          if (b.variables.size < 32 || b.variables.has(name!))
            b.variables.set(name!, clamp(next, -999999, 999999));
          break;
        }
        case 'music':
          if (!p.music || this.time - p.music.time > 1) p.music = { time: this.time, notes: vector! };
          break;
        case 'pose':
          p.pose = vector;
          p.motion = 'pose';
          b.gestureUntil = this.time + 2;
          break;
        case 'award':
          this.award?.(p.id, arg);
          break;
        case 'tint':
          part.color = arg;
          break;
        case 'shift': {
          const [x, y, z] = vector!;
          part.x = clamp(part.x + x, -500, 500);
          part.y = clamp(part.y + y, -500, 500);
          part.z = clamp(part.z + z, -500, 500);
          this.physics?.shift(part);
          break;
        }
        case 'impulse':
          this.physics?.impulse(part, vector!);
          break;
        case 'message':
          this.say(b, arg);
          break;
        case 'score':
          p.score = Math.min(999999, p.score + value);
          break;
        case 'speed':
          p.speed = value;
          break;
        case 'boost':
          p.vy = value;
          p.grounded = false;
          break;
        case 'checkpoint':
          p.checkpoint = part.id;
          break;
        case 'respawn':
          this.reset(p.id);
          return;
        case 'teleport': {
          const target = this.world.objects.find((o) => o.name === arg);
          if (target) this.locate(b, target);
          else this.say(b, 'No part named ' + arg);
          break;
        }
        case 'win':
          p.finished = true;
          return;
      }
    }
  }
  private trigger(b: Body, o: Part) {
    const p = b.state;
    if (o.kind === 'coin') {
      if (p.collected.includes(o.id)) return;
      p.collected.push(o.id);
      p.score++;
      if (this.world.theme === 'Sakura') p.speed = Math.min(18, p.speed + 0.7);
      if (this.world.mode === 'collect' && this.world.theme === 'Meadow' && p.collected.length % 3 === 0)
        this.say(b, 'A new pet hatched!');
      if (
        (this.world.mode === 'collect' || this.world.mode === 'escape') &&
        p.collected.length === this.coinCount
      )
        p.finished = true;
    }
    if (o.kind === 'goal') p.finished = true;
    if (o.kind === 'gate' && this.gates[p.collected.length] === o) {
      p.collected.push(o.id);
      p.score++;
      this.say(b, `Gate ${p.collected.length} / ${this.gates.length}`);
      if (p.collected.length === this.gates.length) p.finished = true;
    }
    if (o.kind === 'checkpoint' && p.checkpoint !== o.id) {
      p.checkpoint = o.id;
      this.say(b, 'Checkpoint saved');
    }
    if (o.kind === 'spring') {
      p.vy = 15;
      p.grounded = false;
    }
    if (o.kind === 'hazard') {
      this.reset(p.id);
      return;
    }
    const program = this.scripts.get(o.id);
    if (program) this.runScript(b, o, program);
  }
  private move(b: Body, dt: number) {
    const p = b.state,
      input = b.input;
    if (p.finished) {
      p.moving = false;
      return;
    }
    if (this.time > b.noteUntil) p.message = '';
    if (this.time >= b.nextTick) {
      b.nextTick += 1;
      for (const part of this.scripted) this.runScript(b, part, this.scripts.get(part.id)!, 'tick');
    }
    p.seconds = Math.floor(this.time - b.started);
    if (input.action && this.world.mode === 'social') {
      p.vehicle = !p.vehicle;
      b.drive = 0;
    }
    if (p.vehicle) {
      b.drive = clamp(b.drive - input.z * dt * 19, -8, 20);
      if (!input.z) b.drive *= Math.exp(-dt * 2);
      if (input.jump) b.drive *= 0.36;
      p.yaw -= input.x * dt * 1.98 * (b.drive < -0.5 ? -1 : 1);
      b.vx = -Math.sin(p.yaw) * b.drive;
      b.vz = -Math.cos(p.yaw) * b.drive;
    } else {
      const n = p.speed / Math.max(1, Math.hypot(input.x, input.z));
      b.vx = input.x * n;
      b.vz = input.z * n;
      if (Math.hypot(b.vx, b.vz) > 0.1) p.yaw = Math.atan2(-b.vx, -b.vz);
      if (input.jump && p.grounded) {
        p.vy = 11.6;
        p.grounded = false;
      }
    }
    const mode = this.world.mode;
    if (mode === 'fps' || mode === 'tps') {
      if (input.look !== undefined) p.yaw = input.look;
      if (input.action && this.time >= b.cooldown) {
        const pitch = input.tilt ?? 0,
          origin = { x: p.x, y: p.y + (mode === 'fps' ? 1.6 : 2.8), z: p.z };
        const { hit, length } = lightPulse(this.world.objects, origin, p.yaw, pitch, p.collected);
        b.cooldown = this.time + 0.22;
        p.pulse = { time: this.time, length, pitch, yaw: p.yaw };
        if (hit) {
          p.collected.push(hit.id);
          p.score++;
          this.say(b, hit.name + ' charged!');
          if (
            p.collected.filter((id) => this.world.objects.some((o) => o.kind === 'prism' && o.id === id))
              .length === this.prisms
          )
            p.finished = true;
          const script = this.scripts.get(hit.id);
          if (script) this.runScript(b, hit, script);
        }
      }
    }
    if (mode === 'tycoon') {
      // Coin pickups are generators. Compound output by activating an upgrade at spawn.
      if (this.time > b.interest) {
        b.interest = this.time + 1;
        p.score = Math.min(999999, p.score + p.collected.length * (1 + (p.speed - 9) / 3));
      }
      if (input.action && dist(p, this.spawn) < 3 && p.score >= 10 && p.speed < 18) {
        p.speed += 3;
        p.score -= 10;
        this.say(b, 'Production upgraded');
      }
      if (p.speed >= 18 && p.score >= 50) p.finished = true;
    }
    if (mode === 'arena' && input.action && this.time >= b.cooldown) {
      b.cooldown = this.time + 1;
      for (const other of this.bodies.values())
        if (
          other !== b &&
          !other.state.finished &&
          other.safeUntil < this.time &&
          dist(other.state, p) < 3 &&
          Math.abs(other.state.y - p.y) < 2
        ) {
          this.reset(other.state.id);
          this.say(other, 'Tagged!');
          this.say(b, 'Tag +1');
          p.score++;
          if (p.score >= 5) p.finished = true;
          break;
        }
    }
    p.moving = Math.abs(b.vx) + Math.abs(b.vz) > 0.25;
    const r = p.vehicle ? 0.92 : 0.42,
      height = p.vehicle ? 1.4 : 2.35;
    const y0 = p.y,
      falling = !p.grounded && p.vy < -5;
    p.x += b.vx * dt;
    p.z += b.vz * dt;
    p.vy -= (this.world.gravity ?? 27) * dt;
    p.y += p.vy * dt;
    p.grounded = false;
    for (const o of this.solids) {
      let high = o.y + o.h / 2,
        low = o.y - o.h / 2;
      if (p.y > high + 0.001 || p.y + height < low) continue;
      const a = (o.angle * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a);
      const x = (p.x - o.x) * c - (p.z - o.z) * s,
        z = (p.x - o.x) * s + (p.z - o.z) * c;
      const dx = o.w / 2 + r - Math.abs(x),
        dz = o.d / 2 + r - Math.abs(z);
      if (dx <= 0 || dz <= 0) continue;
      if (o.kind === 'wedge') {
        high = o.y - o.h * clamp(z / o.d, -0.5, 0.5);
        if (p.y > high + 0.001) continue;
      }
      if (y0 >= high - (o.kind === 'wedge' ? 0.42 : 0.19) && p.vy <= 0) {
        p.y = high;
        p.grounded = true;
        p.vy = 0;
      } else if (y0 + height <= low + 0.01 && p.vy > 0) {
        p.y = low - height;
        p.vy = 0;
      } else if (dx < dz) {
        p.x += Math.sign(x) * dx * c;
        p.z -= Math.sign(x) * dx * s;
      } else {
        p.x += Math.sign(z) * dz * s;
        p.z += Math.sign(z) * dz * c;
      }
    }
    if (p.y < this.world.floor || Math.abs(p.x) > 600 || Math.abs(p.z) > 600) this.reset(p.id);
    const touching = new Set<string>();
    for (const o of this.interactive) {
      if (o.y + o.h / 2 + 0.04 < p.y || o.y - o.h / 2 > p.y + height) continue;
      const a = (o.angle * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a);
      const reach = r + (o.kind === 'coin' ? 0.32 : 0);
      if (
        Math.abs((p.x - o.x) * c - (p.z - o.z) * s) > o.w / 2 + reach ||
        Math.abs((p.x - o.x) * s + (p.z - o.z) * c) > o.d / 2 + reach
      )
        continue;
      touching.add(o.id);
      if (!b.touched.has(o.id)) this.trigger(b, o);
    }
    for (const o of this.scripted) {
      const program = this.scripts.get(o.id)!;
      if (b.touched.has(o.id) && !touching.has(o.id)) this.runScript(b, o, program, 'leave');
      if (input.action && dist(p, o) < 3 + Math.max(o.w, o.d) / 2 && Math.abs(p.y - o.y) < o.h / 2 + 3)
        this.runScript(b, o, program, 'use');
    }
    b.touched = touching;
    if (this.ball && dist(p, this.ball) < (input.action ? 3 : 1.5)) {
      const power = input.action ? 38 : 13;
      this.ball.vx = -Math.sin(p.yaw) * power;
      this.ball.vz = -Math.cos(p.yaw) * power;
      this.kicker = p.id;
    }
    if (falling && p.grounded) b.landUntil = this.time + 0.16;
    if (input.emote && !p.vehicle) {
      p.motion = input.emote;
      b.gestureUntil = this.time + 2.5;
    } else if (input.action && this.time >= b.gestureUntil) {
      p.motion = 'use';
      b.gestureUntil = this.time + 0.26;
    }
    if (p.vehicle) {
      p.motion = 'drive';
      b.gestureUntil = 0;
    } else if (this.time >= b.gestureUntil)
      p.motion = !p.grounded
        ? p.vy > 0
          ? 'jump'
          : 'fall'
        : this.time < b.landUntil
          ? 'land'
          : !p.moving
            ? 'idle'
            : Math.hypot(b.vx, b.vz) > 7
              ? 'run'
              : 'walk';
    input.emote = undefined;
    input.jump = input.action = false;
  }
  private updateBall(dt: number) {
    const ball = this.ball!;
    ball.x += ball.vx * dt;
    ball.z += ball.vz * dt;
    ball.vx *= 0.98;
    ball.vz *= 0.98;
    if (Math.abs(ball.x) > 18) {
      ball.vx *= -1;
      ball.x = clamp(ball.x, -18, 18);
    }
    if (Math.abs(ball.z) > 28) {
      if (Math.abs(ball.x) < 5) {
        const b = this.bodies.get(this.kicker);
        if (b && !b.state.finished) {
          b.state.score++;
          b.state.finished = b.state.score >= 3;
          this.say(b, 'Goal!');
        }
        Object.assign(ball, { x: 0, z: 0, vx: 0, vz: 0 });
      } else {
        ball.vz *= -1;
        ball.z = clamp(ball.z, -28, 28);
      }
    }
  }
  private chase(dt: number) {
    const g = this.ghost!;
    let target: Body | undefined,
      near = Infinity;
    for (const b of this.bodies.values()) {
      const d = dist(b.state, g);
      if (!b.state.finished && b.safeUntil < this.time && d < near) {
        target = b;
        near = d;
      }
    }
    if (!target) return;
    const p = target.state;
    if (near < 1.6) {
      if (p.collected.pop()) p.score--;
      this.reset(p.id);
      this.say(target, 'Caught by the shadow!');
      g.x = 0;
      g.z = -14;
    } else {
      g.x += (dt * 3.2 * (p.x - g.x)) / near;
      g.z += (dt * 3.2 * (p.z - g.z)) / near;
    }
  }
  step(dt = TICK) {
    this.time += dt;
    for (const b of this.bodies.values()) {
      b.budget = 512;
      this.move(b, dt);
    }
    this.physics?.step(
      dt,
      Array.from(this.bodies.values(), (b) => b.state),
      this.world.floor,
    );
    if (this.ball) this.updateBall(dt);
    if (this.ghost) this.chase(dt);
  }
  snapshot(): Snapshot {
    return {
      time: this.time,
      props: this.replicated.length
        ? this.replicated.map(
            (o) => this.physics?.state(o) ?? { id: o.id, x: o.x, y: o.y, z: o.z, color: o.color },
          )
        : undefined,
      players: [...this.bodies.values()].map((b) => ({ ...b.state, collected: [...b.state.collected] })),
      ball: this.ball && { ...this.ball },
      ghost: this.ghost && { ...this.ghost },
    };
  }
}

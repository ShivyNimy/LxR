import { Controller } from './controller';
import { defaultPreferences } from '../../shared/preferences';
import { melody } from './audio';
import { gaze } from '../../shared/prism';
import * as THREE from 'three';
import type { Emote, Inputs, Item, Person, PlayerState, Snapshot, World } from '../../shared/types';
import { idle } from '../../shared/simulation';
import { avatarModel } from './avatar';
import { carModel, petModel, playableWorld, shadowModel } from './world';
import { disc, dispose, shape, viewport } from './graphics';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const diff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const UP = new THREE.Vector3(0, 1, 0);
const dot = new THREE.Vector3();

class Character {
  rig?: ReturnType<typeof avatarModel>;
  model: THREE.Group;
  shadow: ReturnType<typeof disc>;
  pets: THREE.Group[] = [];
  tag?: HTMLSpanElement;
  constructor(
    private scene: THREE.Scene,
    host: HTMLElement,
    person: Person,
    items: Item[],
    public car: boolean,
    private me: boolean,
  ) {
    if (car) {
      this.model = carModel(me ? '#16c8ed' : '#ff5275');
      this.rig = avatarModel(person.avatar, items);
      this.rig.root.scale.multiplyScalar(0.57);
      this.rig.root.position.set(0, 0.47, 0.22);
      this.rig.root.rotation.y = Math.PI;
      this.model.add(this.rig.root);
    } else {
      this.rig = avatarModel(person.avatar, items);
      this.model = this.rig.root;
      this.model.scale.multiplyScalar(0.85);
    }
    this.model.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    scene.add(this.model);
    this.shadow = disc(scene, 0, 0, 0, car ? 3.8 : 1.97, car ? 4.6 : 1.66);
    if (!me) {
      this.tag = document.createElement('span');
      this.tag.className = 'name-tag';
      this.tag.textContent = person.display + (person.role === 'guide' ? ' · Guide' : '');
      host.appendChild(this.tag);
    }
  }
  update(p: PlayerState, dt: number, t: number, pets: boolean) {
    const m = this.model;
    const delta = 1 - Math.exp(-dt * 22);
    // The server owns the position, and smoothing it is what makes movement feel
    // delayed: on a slow device a capped frame step makes every lerp lag behind
    // the player's own input by seconds. Anyone else can be eased between
    // snapshots, but the local character is drawn exactly where the server says
    // it is, so pressing a key moves the view on the next rendered frame.
    if (this.me) {
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.yaw + (this.car ? 0 : Math.PI);
    } else {
      if (m.position.distanceTo(dot.set(p.x, p.y, p.z)) > 6) m.position.set(p.x, p.y, p.z);
      m.position.lerp(dot.set(p.x, p.y, p.z), delta);
      m.rotation.y += diff(p.yaw + (this.car ? 0 : Math.PI), m.rotation.y) * delta;
    }
    this.shadow.position.set(m.position.x, p.y + 0.018, m.position.z);
    this.shadow.visible = p.grounded;
    this.rig?.pose(t, p.motion, dt, p.pose);
    const count = pets ? Math.min(5, Math.floor(p.collected.length / 3)) : 0;
    while (this.pets.length < count) {
      const pet = petModel(this.pets.length);
      this.scene.add(pet);
      this.pets.push(pet);
      pet.position.copy(m.position);
    }
    while (this.pets.length > count) dispose(this.pets.pop()!);
    this.pets.forEach((pet, k) => {
      const x = (k % 2 === 0 ? -1 : 1) * (1.5 + k * 0.24);
      const v = dot
        .set(x, 1 + Math.sin(t * 5 + k) * 0.13, 1.36 + 0.26 * k)
        .applyAxisAngle(UP, p.yaw)
        .add(m.position);
      pet.position.lerp(v, 1 - Math.exp(-dt * 5));
      pet.rotation.y = m.rotation.y;
    });
  }
  label(camera: THREE.PerspectiveCamera, host: HTMLElement) {
    if (!this.tag) return;
    const pos = dot.copy(this.model.position);
    pos.y += this.car ? 2.1 : 3.27;
    pos.project(camera);
    this.tag.style.display = pos.z > 1 || pos.z < 0 || Math.abs(pos.x) > 1 ? 'none' : '';
    this.tag.style.transform = `translate(-50%,-100%) translate(${(pos.x + 1) * 0.5 * host.clientWidth}px,${(1 - pos.y) * 0.5 * host.clientHeight}px)`;
  }
  close() {
    dispose(this.model);
    dispose(this.shadow);
    this.pets.forEach(dispose);
    this.tag?.remove();
  }
}
export class Runtime {
  private view: ReturnType<typeof viewport>;
  private chars = new Map<number, Character>();
  private inputController = new AbortController();
  private pad = new Controller();
  private keys = new Set<string>();
  emote?: Emote;
  private events = { jump: false, action: false };
  private yaw = 0;
  private prism: boolean;
  private first: boolean;
  private pitch = 0.37;
  private distance = 7.76;
  private dragging = false;
  private target = new THREE.Vector3();
  private blocks: THREE.Box3[] = [];
  private updated = false;
  touch = { x: 0, z: 0 };
  private muted = true;
  private audio?: AudioContext;
  private lastMusic?: number;
  private lastPoints = 0;
  private lastWin = false;
  constructor(
    host: HTMLElement,
    world: World,
    private me: number,
    private items: Item[],
    private roster: Person[],
    private snapshot: Snapshot,
    private preferences = defaultPreferences,
  ) {
    this.first = world.mode === 'fps';
    this.prism = this.first || world.mode === 'tps';
    if (this.prism) this.pitch = 0;
    if (world.mode === 'soccer') this.pitch = 0.58;
    this.view = viewport(host, 59);
    const { scene, camera, render } = this.view;
    // A software rasteriser has no GPU to lean on, so the frame budget has to be
    // decided before the world is built rather than adjusted afterwards.
    const lowGraphics = render.getContext().getExtension('WEBGL_debug_renderer_info');
    const software =
      !!lowGraphics &&
      /SwiftShader|llvmpipe/.test(render.getContext().getParameter(lowGraphics.UNMASKED_RENDERER_WEBGL));
    if (software) {
      // Keep the canvas matching its layout size: a fixed ratio used to render
      // 790 pixels wide and stretch the result, which looked blurry on any
      // screen bigger than that.
      const scale = Math.sqrt(420_000 / Math.max(1, host.clientWidth * host.clientHeight));
      render.setPixelRatio(Math.max(0.4, Math.min(1, scale)));
      // Shadow mapping is the most expensive pass and, on a CPU rasteriser, the
      // difference between playable and unusable. Start without it.
      world.lighting = { ...world.lighting, shadows: false } as World['lighting'];
    }
    const animate = playableWorld(scene, world);
    const flash = shape(scene, 'gem', '#00ffff', 0, 0, 0, 0.15, 0.15, 0.15);
    flash.material.emissive.set('#83ffff');
    flash.visible = false;
    const ghost = shadowModel();
    if (snapshot.ghost) scene.add(ghost);
    const ball = snapshot.ball && shape(scene, 'sphere', '#ffffff', 0, 0.75, 0, 1.5, 1.5, 1.5);
    if (ball)
      for (const k of [-1, 1])
        for (const j of [-1, 1]) shape(ball, 'gem', '#242339', k * 0.297, 0.16, j * 0.321, 0.23, 0.19, 0.226);
    this.blocks = world.objects
      .filter((p) => p.solid && p.kind === 'block' && p.h > 0.42)
      .map((p) =>
        new THREE.Box3().setFromCenterAndSize(
          new THREE.Vector3(p.x, p.y, p.z),
          new THREE.Vector3(p.w, p.h, p.d),
        ),
      );
    this.controls(render.domElement);
    let last = performance.now();
    render.setAnimationLoop((now) => {
      const dt = Math.min(0.16, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const current = this.snapshot;
      const player = current.players.find((p) => p.id === this.me);
      if (!player) return;
      for (const [id, character] of this.chars)
        if (!current.players.some((p) => p.id === id)) {
          character.close();
          this.chars.delete(id);
        }
      for (const p of current.players) {
        let character = this.chars.get(p.id);
        if (!character || character.car !== p.vehicle) {
          const person = this.roster.find((m) => m.id === p.id);
          if (!person) continue;
          character?.close();
          character = new Character(scene, host, person, this.items, p.vehicle, p.id === me);
          character.model.position.set(p.x, p.y, p.z);
          character.model.rotation.y = p.yaw + (p.vehicle ? 0 : Math.PI);
          this.chars.set(p.id, character);
        }
        character.update(p, dt, t, world.mode === 'collect' && world.theme === 'Meadow');
      }
      if (current.ghost) {
        const g = current.ghost;
        ghost.position.set(g.x, g.y + 0.15 * Math.sin(t * 3), g.z);
        ghost.lookAt(player.x, 1, player.z);
      }
      if (ball && current.ball) {
        ball.position.lerp(dot.set(current.ball.x, current.ball.y, current.ball.z), 0.6);
        ball.rotation.x = t;
      }
      this.follow(player, dt);
      const pulse = player.pulse;
      flash.visible = false;
      if (pulse && current.time - pulse.time < 0.22) {
        const ray = gaze(pulse.yaw, pulse.pitch),
          d = Math.max(0.28, pulse.length - 0.6) * Math.min(1, (current.time - pulse.time + 0.04) * 7);
        flash.visible = true;
        flash.position.set(
          player.x + ray.x * d,
          player.y + (this.first ? 1.6 : 2.8) + ray.y * d,
          player.z + ray.z * d,
        );
        flash.scale.setScalar(Math.min(1, 0.06 * d));
      }
      animate(t, camera, player.collected, this.target, current.props);
      camera.updateMatrixWorld();
      for (const c of this.chars.values()) c.label(camera, host);
      this.view.draw();
    });
  }
  private follow(p: PlayerState, dt: number) {
    const { camera } = this.view;
    const body = this.chars.get(this.me);
    if (!body) return;
    if (p.vehicle && !this.dragging) this.yaw += diff(p.yaw, this.yaw) * (1 - Math.exp(-dt * 7));
    const pos = body.model.position;
    const h = pos.y + (p.vehicle ? 1.32 : 1.5);
    // Horizontal tracking is direct: the camera must be where the player is on
    // this frame, not easing towards it, or a slow frame rate turns into a
    // visible delay between pressing a key and the world moving. Only height is
    // eased, to take the jolt out of stairs and jumps.
    this.target.set(
      pos.x,
      this.updated ? THREE.MathUtils.lerp(this.target.y, h, 1 - Math.exp(-dt * 9)) : h,
      pos.z,
    );
    this.updated = true;
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    if (this.prism) {
      this.target.set(p.x, p.y + (this.first ? 1.6 : 2.8), p.z);
      if (this.first) {
        camera.position.copy(this.target);
        camera.lookAt(dot.copy(this.target).sub(dir));
        body.model.visible = false;
        return;
      }
    }
    let d = this.distance + (p.vehicle ? 1 : 0);
    const ray = new THREE.Ray(this.target, dir);
    for (const b of this.blocks) {
      const hit = ray.intersectBox(b, dot);
      if (hit) d = Math.min(d, Math.max(0.78, this.target.distanceTo(hit) - 0.3));
    }
    camera.position.copy(this.target).addScaledVector(dir, d);
    camera.lookAt(this.target);
    body.model.visible = d > (p.vehicle ? 3.45 : 3.24);
  }
  private controls(canvas: HTMLCanvasElement) {
    const signal = this.inputController.signal;
    const clear = () => {
      this.keys.clear();
      this.touch = { x: 0, z: 0 };
    };
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          (e.target as HTMLElement)?.matches('input,textarea,select') ||
          document.querySelector('dialog[open]')
        )
          return;
        if (['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'Space'].includes(e.code)) e.preventDefault();
        this.keys.add(e.code);
        if (e.repeat) return;
        if (e.code === 'KeyB') this.emote = 'Wave';
        if (e.code === 'KeyE') this.action('action');
        if (e.code === 'Space') this.action('jump');
      },
      { signal },
    );
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    window.addEventListener('blur', clear, { signal });
    document.addEventListener('visibilitychange', clear, { signal });
    document.addEventListener(
      'focusin',
      (e) => {
        if ((e.target as HTMLElement).matches('input,textarea')) clear();
      },
      { signal },
    );
    const fingers = new Map<number, { x: number; y: number }>();
    let travel = 0;
    const span = () => {
      const [a, b] = fingers.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        canvas.setPointerCapture(e.pointerId);
        this.dragging = true;
        travel = fingers.size ? 99 : 0;
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        (document.activeElement as HTMLElement)?.blur();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const start = fingers.get(e.pointerId);
        if (!start) return;
        const prev = fingers.size > 1 ? span() : 0;
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        travel += Math.hypot(dx, dy);
        start.x = e.clientX;
        start.y = e.clientY;
        if (fingers.size > 1) {
          this.distance = clamp(this.distance - (span() - prev) * 0.028, 3.6, 16);
          return;
        }
        this.yaw -= dx * 0.006 * this.preferences.sensitivity;
        this.pitch = clamp(
          this.pitch + dy * 0.005 * this.preferences.sensitivity,
          this.prism ? -1.38 : -0.22,
          1.23,
        );
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      () => {
        if (travel < 6 && this.prism) this.action('action');
      },
      { signal },
    );
    canvas.addEventListener(
      'lostpointercapture',
      (e) => {
        fingers.delete(e.pointerId);
        this.dragging = fingers.size > 0;
      },
      { signal },
    );
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.distance = clamp(this.distance + e.deltaY * 0.009, 3.6, 16);
      },
      { signal, passive: false },
    );
  }
  controlsState(): Inputs {
    if (
      document.hidden ||
      document.activeElement?.matches('input,textarea,select') ||
      document.querySelector('dialog[open]')
    ) {
      this.keys.clear();
      return idle;
    }
    let controller: Gamepad | undefined;
    try {
      controller = Array.from(navigator.getGamepads?.() ?? []).find((p): p is Gamepad => !!p && p.connected);
    } catch {
      /* Gamepad access may be disabled in an embedded view. */
    }
    const pad = this.pad.sample(controller);
    if (pad.action) this.action('action');
    if (pad.jump) this.action('jump');
    if (pad.wave) this.emote = 'Wave';
    this.yaw -= pad.look * 0.087 * this.preferences.sensitivity;
    this.pitch = clamp(
      this.pitch + pad.pitch * 0.067 * this.preferences.sensitivity,
      this.prism ? -1.38 : -0.22,
      1.23,
    );
    this.distance = clamp(this.distance + pad.zoom * 0.18, 3.6, 16);
    const down = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    const x = clamp(down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + this.touch.x + pad.x, -1, 1);
    const z = clamp(down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp') + this.touch.z + pad.z, -1, 1);
    const m = Math.max(1, Math.hypot(x, z));
    const vehicle = this.snapshot.players.find((p) => p.id === this.me)?.vehicle;
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    const input = {
      x: vehicle ? x : clamp((x * c + z * s) / m, -1, 1),
      z: vehicle ? z : clamp((z * c - x * s) / m, -1, 1),
      ...(this.prism ? { look: Math.atan2(s, c), tilt: this.pitch } : {}),
      emote: this.emote,
      ...this.events,
    };
    this.emote = undefined;
    this.events.action = this.events.jump = false;
    return input;
  }
  action(which: 'jump' | 'action') {
    this.events[which] = true;
    if (which === 'jump') this.beep(310, 0.1);
  }
  update(snapshot: Snapshot) {
    this.snapshot = snapshot;
    const p = snapshot.players.find((p) => p.id === this.me);
    if (p) {
      if (this.audio && !this.muted && p.music && this.lastMusic !== p.music.time) {
        this.lastMusic = p.music.time;
        melody(this.audio, p.music.notes);
      }
      if (p.finished && !this.lastWin) this.beep(890, 0.45);
      else if (p.score > this.lastPoints) this.beep(660, 0.19);
      this.lastPoints = p.score;
      this.lastWin = p.finished;
    }
  }
  players(people: Person[]) {
    this.roster = people;
  }
  sound(enabled: boolean) {
    this.muted = !enabled;
    if (enabled && !this.audio) this.audio = new AudioContext();
    if (enabled) this.beep(520, 0.14);
  }
  private beep(hz: number, length: number) {
    const ctx = this.audio;
    if (!ctx || this.muted) return;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.frequency.value = hz;
    osc.frequency.exponentialRampToValueAtTime(hz * 1.55, ctx.currentTime + length);
    gain.gain.value = 0.09;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + length);
  }
  close() {
    this.inputController.abort();
    this.chars.forEach((c) => c.close());
    this.view.close();
    this.audio?.close();
  }
}

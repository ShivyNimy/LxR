import { parentPort } from 'node:worker_threads';
import { Simulation, TICK, idle } from '../shared/simulation';
import type { Command, Frame } from './pool';

interface Session {
  sim: Simulation;
  guide?: number;
  lastInput: Map<number, number>;
}
const rooms = new Map<number, Session>();
const port = parentPort!;
port.on('message', ({ key, action }: Command) => {
  if (action.type === 'start') {
    const sim = new Simulation(action.world);
    const awarded = new Set<string>();
    sim.award = (user, badge) => {
      const id = `${user}:${badge}`;
      if (awarded.has(id) || awarded.size >= 512) return;
      awarded.add(id);
      port.postMessage({ key, user, badge } satisfies Frame);
    };
    if (action.guide) sim.add(action.guide, true);
    rooms.set(key, { sim, guide: action.guide, lastInput: new Map() });
    return;
  }
  const room = rooms.get(key);
  if (!room) return;
  const { sim, lastInput } = room;
  switch (action.type) {
    case 'join':
      sim.add(action.id, false, action.resume);
      break;
    case 'leave':
      sim.bodies.delete(action.id);
      lastInput.delete(action.id);
      break;
    case 'reset':
      sim.reset(action.id, action.restart);
      break;
    case 'input':
      sim.input(action.id, action.keys);
      lastInput.set(action.id, performance.now());
      break;
    case 'close':
      rooms.delete(key);
      break;
  }
});

function moveGuide(sim: Simulation, id: number) {
  const t = sim.time;
  if (sim.world.mode === 'race') {
    const p = sim.bodies.get(id)!.state;
    const diff = Math.atan2(-p.z, p.x) - p.yaw;
    const error = Math.atan2(Math.sin(diff), Math.cos(diff));
    const steering = 0.37 + error * 1.5 + (Math.hypot(p.x, p.z) - 22) * 0.22;
    sim.input(id, {
      x: -Math.max(-1, Math.min(1, steering)),
      z: Math.sin(t * 4) > 0.05 ? 0 : -1,
      jump: false,
      action: false,
    });
    if (p.finished || t % 65 < TICK) sim.add(id, true);
  } else {
    const radius = sim.world.mode === 'collect' ? 0.78 : sim.world.objects[0].kind === 'block' ? 0.13 : 0.28;
    sim.input(id, {
      x: radius * Math.cos(t * 2),
      z: -radius * Math.sin(t * 2),
      jump: t % 4 < TICK,
      action: false,
    });
  }
}

// Fixed physics steps, half-rate snapshots. A delayed worker catches up at most
// three steps before resynchronizing its wall clock, bounding latency under load.
let accumulator = 0,
  prev = performance.now(),
  ticks = 0;
setInterval(() => {
  const now = performance.now();
  accumulator = Math.min(3 * TICK, accumulator + (now - prev) / 1000);
  prev = now;
  let broadcast = false;
  while (accumulator >= TICK) {
    for (const room of rooms.values()) {
      for (const [id, last] of room.lastInput)
        if (now - last > 500) {
          room.sim.input(id, idle);
          room.lastInput.delete(id);
        }
      if (room.guide) moveGuide(room.sim, room.guide);
      room.sim.step();
    }
    if (++ticks % 2 === 0) broadcast = true;
    accumulator -= TICK;
  }
  if (broadcast)
    for (const [key, room] of rooms) port.postMessage({ key, snapshot: room.sim.snapshot() } satisfies Frame);
}, TICK * 1000);

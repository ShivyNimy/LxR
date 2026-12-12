import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../shared/script';
import { idle, Simulation } from '../shared/simulation';
import { makeTemplate, worldFactories } from '../shared/worlds';
import { worldSchema } from '../server/validation';

test('all launch games validate and have a safe grounded spawn', () => {
  for (const [name, make] of Object.entries(worldFactories)) {
    const w = worldSchema.parse(make());
    const s = new Simulation(w);
    const player = s.add(1);
    for (let i = 0; i < 40; i++) s.step();
    assert.ok(player.grounded, name);
    assert.ok(!player.finished, name);
    assert.equal(player.message, '', name);
  }
});
test('touch commands compile to bounded instructions and run once on entry', () => {
  assert.throws(() => compile('unknown'), /Unknown/);
  assert.throws(() => compile('boost 90'), /1 to 30/);
  assert.throws(() => compile('if score >= 2\nscore 1'), /Missing/);
  assert.throws(() => compile('score 1\n'.repeat(65)), /64/);
  const world = makeTemplate('Baseplate');
  world.objects[1].script =
    '# spawn\nscore 3\nif score >= 4\nwin\nend\nif score >= 2\nmessage Great start\nspeed 15\nend';
  const s = new Simulation(world),
    p = s.add(5);
  for (let i = 0; i < 30; i++) s.step();
  assert.equal(p.speed, 15);
  assert.equal(p.message, 'Great start');
  assert.equal(p.score, 3);
  assert.equal(p.finished, false);
  s.input(5, { ...idle, x: 1 });
  for (let i = 0; i < 10; i++) s.step();
  s.input(5, { ...idle, x: -1 });
  for (let i = 0; i < 10; i++) s.step();
  assert.equal(p.score, 6);
  assert.equal(p.finished, true);
});
test('normal jump can cross the first gap, earn a coin and respawn on falling', () => {
  const s = new Simulation(worldFactories.sky());
  const p = s.add(8);
  for (let i = 0; i < 12; i++) s.step();
  s.input(8, { ...idle, z: -1 });
  for (let i = 0; i < 23; i++) s.step();
  s.input(8, { ...idle, z: -1, jump: true });
  for (let i = 0; i < 25; i++) s.step();
  assert.ok(p.grounded);
  assert.equal(p.score, 1);
  assert.equal(p.y, 0.55);
  s.input(8, { ...idle, x: 1 });
  for (let i = 0; i < 42; i++) s.step();
  assert.ok(p.z > 0);
  assert.equal(p.score, 1);
});
test('car steering, social vehicle mode, and shared ball mechanics respond to inputs', () => {
  const s = new Simulation(worldFactories.drift()),
    p = s.add(1);
  s.input(1, { ...idle, z: -1, x: -0.25 });
  for (let i = 0; i < 38; i++) s.step();
  assert.ok(p.vehicle && p.yaw > 0 && p.score > 0);
  const city = new Simulation(worldFactories.palm());
  const walker = city.add(1);
  city.input(1, { ...idle, action: true });
  city.step();
  assert.ok(walker.vehicle);
  const match = new Simulation(worldFactories.goals());
  const striker = match.add(1);
  match.input(1, { ...idle, z: -1 });
  for (let i = 0; i < 23; i++) match.step();
  match.input(1, { ...idle, action: true });
  for (let i = 0; i < 60; i++) match.step();
  assert.equal(striker.score, 1);
});

test('all parkour courses can be completed using only movement and jump inputs', () => {
  for (const key of ['tower', 'sky', 'dragon']) {
    const world = worldFactories[key]();
    const sim = new Simulation(world);
    const p = sim.add(7);
    const platforms = world.objects.filter((o) => o.kind === 'terrain' || (o.kind === 'block' && o.solid));
    for (let i = 0; i < 8; i++) sim.step();
    for (const target of platforms.slice(1)) {
      const top = target.y + target.h / 2;
      for (let i = 0; i < 120 && !p.finished; i++) {
        const dx = target.x - p.x,
          dz = target.z - p.z,
          distance = Math.hypot(dx, dz);
        const jump = p.grounded && p.y < top - 0.17 && distance < (target.w > 10 ? 9.8 : 6.55);
        sim.input(7, {
          x: dx / Math.max(0.3, distance),
          z: dz / Math.max(0.3, distance),
          jump,
          action: false,
        });
        sim.step();
        assert.notEqual(p.message, 'Respawned', `${key} at ${target.id}`);
        if (distance < 0.28 && ((p.grounded && Math.abs(p.y - top) < 0.15) || p.vy > 12)) break;
      }
    }
    assert.ok(p.finished, key);
    assert.equal(p.score, world.objects.filter((p) => p.kind === 'coin').length, key);
  }
});

test('Prism Rush accepts view controls only, occludes through walls and charges once per prism', () => {
  const w = worldFactories.prism();
  const s = new Simulation(w),
    p = s.add(12);
  const pulse = (yaw: number) => {
    s.input(12, { ...idle, look: yaw, tilt: 0, action: true });
    for (let i = 0; i < 10; i++) s.step();
  };
  pulse(0);
  assert.equal(p.score, 1);
  pulse(0);
  assert.equal(p.score, 1);
  pulse(-Math.atan2(6, 5));
  assert.equal(p.score, 2);
  pulse(Math.atan2(11, 14));
  assert.equal(p.score, 2);
});
test('adventure bridges, simulator followers and racing gates are winnable by movement inputs', () => {
  for (const id of ['pirate', 'pets', 'drift']) {
    const s = new Simulation(worldFactories[id]());
    const p = s.add(20);
    const goals = s.world.objects.filter((o) => o.kind === (id === 'drift' ? 'gate' : 'coin'));
    for (let tick = 0; tick < 5000 && !p.finished; tick++) {
      const goal = goals.find((o) => !p.collected.includes(o.id))!;
      let x = goal.x - p.x,
        z = goal.z - p.z;
      if (id === 'drift') {
        const angle = Math.atan2(-x, -z) - p.yaw;
        x = -Math.max(-1, Math.min(1, Math.atan2(Math.sin(angle), Math.cos(angle)) * 6));
        z = -0.55;
      } else {
        if (id === 'pirate' && Math.abs(x) > 5) z = goal.z + 1 - p.z;
        const n = Math.max(1, Math.hypot(x, z));
        x /= n;
        z /= n;
      }
      s.input(20, {
        ...idle,
        x,
        z,
        jump: id === 'pets' && p.grounded && p.y < 0.8 && Math.hypot(goal.x - p.x, goal.z - p.z) < 9,
      });
      s.step();
    }
    assert.equal(p.score, goals.length, id);
    assert.ok(p.finished, id);
  }
});
test('all nine prisms can be reached with movement and camera inputs', () => {
  const s = new Simulation(worldFactories.prism()),
    p = s.add(1);
  const charge = () => {
    for (const o of s.world.objects.filter((o) => o.kind === 'prism')) {
      const x = p.x - o.x,
        z = p.z - o.z;
      s.input(1, {
        ...idle,
        action: true,
        look: Math.atan2(x, z),
        tilt: Math.atan2(p.y + 1.6 - o.y, Math.hypot(x, z)),
      });
      for (let k = 0; k < 10; k++) s.step();
    }
  };
  charge();
  s.input(1, { ...idle, z: -1 });
  for (let k = 0; k < 51; k++) s.step();
  charge();
  s.input(1, { ...idle, z: -1 });
  for (let k = 0; k < 26; k++) s.step();
  charge();
  s.input(1, { ...idle, z: -1 });
  for (let k = 0; k < 30; k++) s.step();
  charge();
  assert.equal(
    p.score,
    9,
    JSON.stringify(
      s.world.objects.filter((o) => o.kind === 'prism' && !p.collected.includes(o.id)).map((o) => o.name),
    ),
  );
  assert.ok(p.finished);
});
test('avatar motor transitions between idle, walk, run, jump, fall, land, emote and driving', () => {
  const s = new Simulation(makeTemplate('Baseplate')),
    p = s.add(1);
  const step = (n = 1) => {
    while (n--) s.step();
  };
  step(30);
  assert.equal(p.motion, 'idle');
  s.input(1, { ...idle, x: 0.4 });
  step();
  assert.equal(p.motion, 'walk');
  s.input(1, { ...idle, x: 1 });
  step();
  assert.equal(p.motion, 'run');
  s.input(1, { ...idle, jump: true });
  step();
  assert.equal(p.motion, 'jump');
  step(15);
  assert.equal(p.motion, 'fall');
  step(10);
  assert.equal(p.motion, 'land');
  s.input(1, { ...idle, emote: 'Wave' });
  step();
  assert.equal(p.motion, 'Wave');
  step(80);
  assert.equal(p.motion, 'idle');
  s.input(1, { ...idle, action: true });
  step();
  assert.equal(p.motion, 'drive');
});

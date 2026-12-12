import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseOBJ } from '../shared/geometry';
import { Builder, worldFactories } from '../shared/worlds';
import { worldSchema } from '../shared/validation';
import { playableWorld } from '../src/engine/world';
import { dispose } from '../src/engine/graphics';

test('OBJ is converted to bounded triangle data only; invalid references and oversized lights are rejected', () => {
  const { vertices } = parseOBJ('mtllib discarded.mtl\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf -4 -3 -2 -1');
  assert.equal(vertices.length, 18);
  assert.throws(() => parseOBJ('f 1 2 3'));
  assert.throws(() => parseOBJ('v NaN 0 0'));
  const b = new Builder('Meadow', 'social', 'Explore');
  b.spawn();
  b.add('mesh', 1, 1, 1, { vertices, surface: { pattern: 'Grid', finish: 'Metal' } });
  for (const k of ['road', 'point', 'mountain', 'wedge', 'water', 'spot'] as const) b.add(k, 0, 0, 0);
  const scene = new THREE.Scene();
  playableWorld(scene, worldSchema.parse(b.world));
  let spot = false,
    metal = false;
  scene.traverse((o) => {
    if (o instanceof THREE.SpotLight) spot = true;
    if (o instanceof THREE.Mesh && o.material.metalness > 0.5 && o.material.map) metal = true;
  });
  assert.ok(spot && metal);
  dispose(scene);
  for (let i = 0; i < 7; i++) b.add('point', 0, 1, 0);
  assert.ok(!worldSchema.safeParse(b.world).success);
  for (const build of Object.values(worldFactories)) worldSchema.parse(build());
});
import { editTree } from '../shared/hierarchy';
test('hierarchy rejects cycles; editing the parent moves and rotates the entire group', () => {
  const b = new Builder('Meadow', 'social', 'Explore');
  b.spawn();
  const p = b.add('block', 1, 1, 1);
  b.add('block', 4, 2, 1, { parent: p.id });
  const w = editTree(b.world, p.id, { angle: 90, x: 3 });
  assert.equal(w.objects[2].x, 3);
  assert.equal(w.objects[2].z, -2);
  w.objects[1].parent = w.objects[2].id;
  assert.ok(!worldSchema.safeParse(w).success);
});
import { Simulation, idle } from '../shared/simulation';
import { compile } from '../shared/script';
test('script variables, events, trace, prop mutation and badges are isolated per simulation', () => {
  const b = new Builder('Meadow', 'social', 'Explore');
  b.base(0, 0, 0, 24, 24);
  b.spawn();
  const part = b.add('block', 2, 1, 0, {
    script:
      'on spawn\nset gems 2\non use\nadd gems 1\nif gems >= 3\ntint #abcdef\nshift 1 0 0\naward Builder\nend\non tick\nscore 1',
  });
  const a = new Simulation(b.world),
    c = new Simulation(b.world);
  const log: string[] = [];
  a.trace = (line) => log.push(line);
  a.award = (_, v) => log.push(v);
  a.add(1);
  c.add(1);
  a.input(1, { ...idle, action: true });
  for (let i = 0; i < 35; i++) a.step();
  assert.equal(a.snapshot().players[0].score, 1);
  assert.equal(a.snapshot().props![0].x, 3);
  assert.equal(c.snapshot().props![0].x, 2);
  assert.notEqual(part.color, '#abcdef');
  assert.ok(log.includes('Builder'));
  for (const bad of [
    'on execute',
    'constructor',
    'shift NaN 0 1',
    'import file',
    'while true',
    'on touch\nset score 5',
    'tint http://example',
  ])
    assert.throws(() => compile(bad));
});
test('server-side gravity, impulses, floor collisions and distance constraints use fixed steps', () => {
  const b = new Builder('Meadow', 'social', 'Push');
  b.base(0, 0, 0, 36, 36);
  b.spawn();
  const physics = { mass: 2, bounce: 0.2, friction: 0.5 };
  const anchor = b.add('block', 6, 9, 0);
  b.add('sphere', 9, 8, 0, { physics: { ...physics, anchor: anchor.id } });
  b.add('block', 3.8, 3.2, 0, { physics, script: 'on use\nimpulse 10 0 0' });
  const s = new Simulation(worldSchema.parse(b.world));
  s.add(1);
  s.input(1, { ...idle, action: true });
  for (let i = 0; i < 100; i++) s.step();
  const [sphere, box] = s.snapshot().props!;
  assert.ok(box.x > 4.5 && Math.abs(box.y - 0.5) < 0.1, JSON.stringify(box));
  assert.ok(Math.abs(Math.hypot(sphere.x - 6, sphere.y - 9, sphere.z) - Math.sqrt(10)) < 0.1);
});
import { Controller } from '../src/engine/controller';
test('controller dead zone, D-pad, look and press edges', () => {
  const c = new Controller(),
    pad = {
      axes: [0.1, -1, 1, 0],
      buttons: Array.from({ length: 16 }, (_, i) => ({
        pressed: [0, 7, 15].includes(i),
        touched: false,
        value: 0,
      })),
    };
  const first = c.sample(pad);
  assert.equal(first.x, 1);
  assert.equal(first.z, -1);
  assert.equal(first.look, 1);
  assert.ok(first.action && first.jump);
  assert.ok(!c.sample(pad).jump);
  assert.equal(c.sample().x, 0);
});

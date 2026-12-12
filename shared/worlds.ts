import type { Kind, Mode, Part, Theme, World } from './types';

export const skies: Record<Theme, string> = {
  Meadow: '#89d6ff',
  Sky: '#75ccff',
  Islands: '#6fd6fb',
  Neon: '#191637',
  Sunset: '#ffb899',
  Volcano: '#913853',
  Night: '#231d35',
  Stadium: '#88d4fd',
  Sakura: '#e9bfff',
};
const colors: Record<Kind, string> = {
  block: '#5c8cff',
  sphere: '#fc6776',
  cylinder: '#9366ec',
  terrain: '#72c557',
  coin: '#ffcb3c',
  goal: '#ffda3a',
  checkpoint: '#4096ff',
  spawn: '#39d995',
  spring: '#39e3dc',
  hazard: '#ff4134',
  tree: '#328754',
  rock: '#7f869c',
  prism: '#00ffee',
  gate: '#40e5fd',
  wedge: '#3287ac',
  mountain: '#675657',
  water: '#36bce6',
  road: '#34374b',
  mesh: '#9391ea',
  point: '#ffcc66',
  spot: '#ffffff',
};
const sizes: Partial<Record<Kind, [number, number, number]>> = {
  block: [4, 1, 4],
  terrain: [4, 2, 4],
  goal: [3, 3.5, 1],
  spawn: [2, 0.12, 2],
  coin: [1.1, 1.1, 1.1],
  checkpoint: [1.6, 3, 1.6],
  spring: [3, 0.32, 3],
  hazard: [4, 0.3, 4],
  tree: [3.3, 5, 3.3],
  gate: [7, 4, 1],
  wedge: [5, 2, 8],
  water: [16, 0.5, 16],
  mountain: [12, 14, 12],
  road: [8, 0.2, 16],
  point: [0.4, 0.4, 0.4],
  spot: [0.4, 0.4, 0.4],
};
export function makePart(kind: Kind, id: string, x: number, y: number, z: number): Part {
  const [w, h, d] = sizes[kind] ?? [2, 2, 2];
  return {
    id,
    kind,
    name: kind[0].toUpperCase() + kind.slice(1),
    x,
    y,
    z,
    w,
    h,
    d,
    color: colors[kind],
    angle: 0,
    solid: ['block', 'terrain', 'cylinder', 'sphere', 'spring', 'road', 'wedge'].includes(kind),
    ...(kind === 'water' ? { surface: { finish: 'Glass' as const, pattern: 'Waves' as const } } : {}),
    script: '',
  };
}

// All built-in worlds use the same editable primitives and rules as Studio projects.
// Worlds were built on a 40-90 unit footprint, which a player crosses in a few
// seconds, so every map now gets a much larger ground to explore. The ground is
// enlarged piece by piece around its own centre, while gameplay objects keep the
// coordinates they were tuned at: jump gaps, coin placement and course lengths
// are part of each level's design, and moving them apart would break levels that
// are proven completable. More land, same course.
const WIDE = 3.2;
export class Builder {
  world: World;
  constructor(theme: Theme, mode: Mode, objective: string) {
    this.world = { theme, mode, sky: skies[theme], objective, floor: -8, objects: [] };
  }
  // Called at the end of each generator. Stretching an existing layout is far
  // safer than rewriting every hand-placed coordinate, and it applies to worlds
  // the AI builder produces as well.
  widen(factor = WIDE) {
    // Only the main ground grows. Platforms, stepping islands and parkour
    // ledges are gameplay geometry: enlarging those would close the gaps and
    // merge separate islands, which changes a course instead of opening it up.
    // A slab is treated as ground when it is big enough to be a field rather
    // than something the player jumps between.
    const isGround = (o: { w: number; d: number }) => o.w >= 30 && o.d >= 30;
    for (const o of this.world.objects) {
      if (o.kind !== 'terrain' || !isGround(o)) continue;
      // Centred where it already is, so everything standing on it keeps its
      // exact position and the course geometry is untouched.
      o.w *= factor;
      o.d *= factor;
      // Slab thickness is not gameplay: keeping it avoids changing drop heights.
    }
    return this.world;
  }
  add(kind: Kind, x: number, y: number, z: number, props: Partial<Part> = {}) {
    const part = { ...makePart(kind, `p${this.world.objects.length}`, x, y, z), ...props };
    this.world.objects.push(part);
    return part;
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    solid = true,
    angle = 0,
  ) {
    return this.add('block', x, y, z, { w, h, d, color, solid, angle: angle % 360 });
  }
  base(x: number, top: number, z: number, w: number, d: number, color = '#79c755', h = 2) {
    return this.add('terrain', x, top - h / 2, z, { color, w, h, d });
  }
  spawn(x = 0, y = 0, z = 0) {
    return this.add('spawn', x, y + 0.06, z);
  }
  coin(x: number, y: number, z: number, color = '#ffca28') {
    return this.add('coin', x, y + 1.25, z, { color });
  }
  tree(x: number, y: number, z: number, h = 5, color = '#32975b') {
    return this.add('tree', x, y + h / 2, z, { h, w: h * 0.72, d: h * 0.72, color });
  }
}
const rainbow = [
  '#fa505a',
  '#ff893b',
  '#ffce32',
  '#77d943',
  '#23d5b1',
  '#37c5ff',
  '#5860ff',
  '#a550ff',
  '#f864d2',
];
function sky(dragon = false) {
  const b = new Builder(
    dragon ? 'Volcano' : 'Sky',
    'parkour',
    dragon ? 'Avoid lava and reach the dragon portal' : 'Jump to the portal • Collect the gold coins',
  );
  if (dragon) b.world.floor = -2;
  const islands = [
    [0, 0, 0, 12],
    [1, 0.55, -12, 7],
    [-3, 1.2, -20, 5],
    [-5, 1.8, -28, 7],
    [-2, 2.4, -38, 9],
    [6, 3.2, -43, 5],
    [13, 3.8, -45, 5],
    [21, 4.7, -46, 7],
    [23, 5.4, -55, 6],
    [21, 6.2, -64, 7],
    [17, 6.9, -71, 5],
    [14, 7.55, -78, 6],
    [14, 8, -90, 13],
  ];
  for (const [i, [x, y, z, w]] of islands.entries()) {
    b.base(x, y, z, w, w, dragon ? '#795364' : i % 3 ? '#79ce4a' : '#86db59', 3 + (i % 4));
    if (i === 0) b.spawn(x, y, z + 2);
    else if (i === islands.length - 1) {
      b.add('goal', x, y + 1.8, z);
      for (const k of [-1, 1]) {
        b.add('cylinder', x + 3.5 * k, y + 2, z, { w: 1.4, h: 4, d: 1.4, color: '#eddab8' });
        b.add('sphere', x + 3.5 * k, y + 4.4, z, { w: 1, h: 1, d: 1, color: '#ffc839' });
      }
    } else if ([4, 8].includes(i)) b.add('checkpoint', x, y + 1.5, z);
    else b.coin(x, y, z, dragon ? '#ff8c4a' : '#ffca28');
    if (w >= 7) {
      b.tree(x - w * 0.37, y, z - w * 0.26, 4 + (i % 3), dragon ? '#ec5943' : '#399e51');
      b.tree(x + w * 0.4, y, z + w * 0.05, 3.5 + (i % 4), dragon ? '#963e4a' : '#49b64e');
    }
    if (dragon && i && i % 3 === 0)
      b.add('hazard', x, y + 0.12, z + (i === islands.length - 1 ? 5.3 : 1.35), { d: 0.7, w: w * 0.98 });
    if (dragon && i === 6) b.add('spring', x + 1.5, y + 0.17, z);
  }
  return b.widen();
}
function tower() {
  const b = new Builder('Sky', 'parkour', 'Climb the rainbow spiral to reach the portal');
  for (let i = 0; i < 30; i++) {
    const t = (i * Math.PI) / 6,
      x = Math.cos(t) * 12,
      z = -Math.sin(t) * 12,
      y = i * 0.92;
    const big = i % 6 === 0;
    b.box(x, y - 0.5, z, big ? 6 : 4.3, 1, 4.6, rainbow[i % 9], true, (t * 180) / Math.PI);
    if (i === 0) b.spawn(x, y, z);
    else if (i === 29) b.add('goal', x, y + 1.8, z);
    else if (big) b.add('checkpoint', x, y + 1.5, z);
    else b.coin(x, y, z);
    if (i % 2 === 0) b.box(x * 1.53, 11, z * 1.53, 0.7, 42, 0.7, rainbow[i % 9], false);
  }
  b.add('cylinder', 0, 11, 0, { w: 6, d: 6, h: 44, color: '#e4e6fd' });
  return b.widen();
}
function garden(pets: boolean) {
  const b = new Builder(
    pets ? 'Meadow' : 'Sakura',
    'collect',
    pets ? 'Gather treats • Hatch a pet every 3 treats' : 'Collect the energy orbs • Each orb speeds you up',
  );
  b.base(0, 0, 0, 60, 60, pets ? '#8ad553' : '#74ba8c');
  b.spawn(0, 0, 19);
  b.box(0, 0.01, 0, 4, 0.04, 59, pets ? '#f3ce89' : '#e6c4ad');
  b.box(0, 0.01, 0, 59, 0.04, 4, pets ? '#f3ce89' : '#e6c4ad');
  for (let i = 0; i < 24; i++) {
    const t = (i * Math.PI) / 12;
    if (i === 6) continue;
    b.tree(
      Math.cos(t) * 26,
      0,
      Math.sin(t) * 26,
      5 + (i % 5),
      pets ? ['#3cab65', '#b4de3f', '#82cb46'][i % 3] : ['#ffadd8', '#f993c1', '#fcccf2'][i % 3],
    );
  }
  for (const x of [-13, 13])
    for (const z of [-12, 12]) {
      b.base(x, 0.95, z, 9, 9, pets ? '#6ecb42' : '#e3a6ce');
      b.tree(x - 2, 0.95, z - 2, 7, pets ? '#48a25b' : '#ff94ba');
      b.coin(x + 1, 1, z + 1, pets ? '#ffbd1f' : '#ab66ff');
      b.add('spring', x, 0.16, z - Math.sign(z) * 6);
      b.coin(x * 1.6, 0, z * 0.45, pets ? '#ffbd1f' : '#9656ff');
    }
  for (const [x, z] of [
    [0, 13],
    [0, 6],
    [0, -10],
    [15, 0],
    [-15, 0],
    [0, -19],
    [9, -16.3],
  ])
    b.coin(x, 0, z, pets ? '#ffbd1f' : '#9955ff');
  if (!pets) {
    for (const z of [12, -4, -16]) {
      for (const x of [-3.3, 3.3]) b.box(x, 2.6, z, 0.58, 5.2, 0.55, '#d04444');
      b.box(0, 5, z, 9, 0.75, 0.9, '#c73849');
      b.box(0, 5.5, z, 10, 0.35, 1.3, '#36345d');
      b.box(0, 4, z, 7.8, 0.35, 0.5, '#c73849');
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 7;
      b.box(x, 1.7, -21, 5, 3.4, 4, rainbow[i + 2]);
      b.box(x, 3.65, -21, 5.9, 0.55, 5, '#fff1de');
      b.box(x, 1, -18.96, 1.6, 2, 0.2, '#b27842');
    }
  }
  return b.widen();
}
function pirate() {
  const b = new Builder('Islands', 'collect', 'Cross the bridges and recover all the treasure');
  b.world.floor = -1.6;
  let prev = [0, 0];
  for (const [i, [x, z]] of [
    [0, 0],
    [0, -17],
    [17, -17],
    [17, -34],
    [0, -34],
    [-17, -34],
    [-17, -17],
    [-17, 0],
  ].entries()) {
    b.base(x, 0, z, 12, 12, '#f5d47a', 3);
    b.tree(x - 4, 0, z - 3, 5 + (i % 4));
    b.tree(x + 4, 0, z + 2, 4 + (i % 3));
    if (i === 0) b.spawn(x, 0, z + 3);
    b.coin(x, 0, z - 1);
    if (i) {
      const along = x === prev[0];
      for (let u = -3; u <= 3; u++)
        b.box(
          (x + prev[0]) / 2 + (along ? 0 : u * 0.8),
          0,
          (z + prev[1]) / 2 + (along ? u * 0.8 : 0),
          along ? 3 : 0.72,
          0.3,
          along ? 0.72 : 3,
          u % 2 ? '#ab652f' : '#c67939',
        );
    }
    prev = [x, z];
  }
  b.box(9, 0, -46, 7, 3, 16, '#8d4d25');
  b.box(9, 5, -46, 0.5, 10, 0.5, '#8d4d25');
  for (let i = 0; i < 7; i++) b.box(6 + i, 6, -46, 0.99, 6, 0.35, i % 2 ? '#de4f40' : '#fff5cf', false);
  return b.widen();
}
function palm() {
  const b = new Builder('Islands', 'social', 'Explore Palm Bay • Press E to drive or walk');
  b.base(0, 0, 0, 82, 92, '#7bcc5f');
  b.spawn(0, 0, 17);
  b.box(0, 0.01, 0, 12, 0.04, 90, '#525973');
  b.box(0, 0.02, 0, 80, 0.04, 10, '#525973');
  for (let i = -5; i <= 5; i++) b.box(0, 0.07, i * 8, 0.19, 0.04, 3, '#fff1a3', false);
  for (const k of [-1, 1])
    for (const z of [-31, -14, 14, 31]) {
      const x = 21 * k;
      b.box(x, 0.08, z, 22, 0.16, 13, '#eee5d9');
      b.box(x + 6.8 * k, 1.85, z, 0.52, 3.6, 9, '#d39964');
      b.box(x, 1.85, z - 4.1, 14, 3.6, 0.44, '#e9d4bb');
      b.box(x + 3 * k, 1.85, z + 4.1, 8, 3.6, 0.44, '#9bd1e4');
      b.box(x + 4 * k, 1.12, z + 2, 1.2, 1.9, 4, '#5f7caf');
      b.box(x + 3 * k, 0.52, z + 2, 1.4, 0.7, 4, '#8cb0e4');
      b.box(x + 4.2 * k, 1.4, z - 3.6, 2.8, 2, 0.32, '#1e2633');
      b.box(x - 1.5 * k, 0.72, z - 2, 2.6, 0.15, 2.3, '#dc915f');
      b.box(x - 1.5 * k, 0.41, z - 2, 0.3, 0.7, 0.3, '#cf8154');
      b.box(x, 3.76, z, 15, 0.48, 10, '#f5f8ff');
      b.box(x + k, 5.2, z, 14, 2.7, 9, '#6799b8');
      b.box(x + k, 6.65, z, 15, 0.49, 10, '#f8faff');
      b.box(x + k, 5.2, z - 2.5, 14.4, 2.7, 2.5, '#c68356');
      for (const l of [-1, 1]) {
        b.box(x + k, 5.2, z + l * 4.3, 14.56, 2.7, 0.65, '#ffffff');
        b.box(x - 6.7 * k, 1.79, z + 4.2 * l, 0.51, 3.63, 0.48, '#ffffff');
      }
      b.box(11 * k, 0.18, z, 3.5, 0.12, 6, '#4ad9f9', false);
      b.tree(8 * k, 0, z + 4, 7);
      b.tree(8 * k, 0, z - 5, 8);
    }
  for (const k of [-1, 1]) b.base(38 * k, 0.05, 0, 9, 92, '#f4d594');
  return b.widen();
}
function race() {
  const b = new Builder('Neon', 'race', 'Drive through the glowing gates in order');
  b.base(0, 0, 0, 92, 92, '#272443');
  b.spawn(22, 0, 0);
  for (let i = 1; i <= 36; i++) {
    const angle = i * 10,
      t = (angle * Math.PI) / 180,
      x = Math.cos(t),
      z = -Math.sin(t);
    b.box(22 * x, 0.01, 22 * z, 11, 0.04, 4.95, '#41445e', false, angle);
    for (const [r, color] of [
      [16.5, '#ff459b'],
      [27.5, '#14eafa'],
    ] as const)
      b.box(r * x, 0.36, r * z, 0.36, 0.72, 5.1, color, true, angle);
    if (i % 3 === 0)
      b.add('gate', 22 * x, 2, 22 * z, {
        w: 10,
        h: 4,
        d: 1.5,
        angle,
        color: i === 36 ? '#ffc73a' : '#54ffef',
      });
    else b.box(22 * x, 0.06, 22 * z, 0.12, 0.04, 1.8, '#f5f5ff', false, angle);
    if (i % 2 === 0) {
      for (const r of [10, 35]) {
        const h = 7 + ((i * 31 + r) % 14);
        b.box(x * r, h / 2, z * r, 5, h, 6, i % 3 ? '#383666' : '#323256');
        for (let y = 2; y < h; y += 3)
          b.box(x * r, y, z * r, 5.09, 0.27, 6.08, i % 3 ? '#ef4bff' : '#49daff', false);
      }
    }
  }
  return b.widen();
}
function manor() {
  const b = new Builder('Night', 'escape', 'Find six keys • Run from the shadow');
  b.base(0, 0, 0, 36, 38, '#794136');
  b.spawn(0, 0, 13.5);
  for (const i of [-1, 1]) {
    b.box(18 * i, 2.5, 0, 1, 5, 38, '#613540');
    b.box(0, 2.5, 19 * i, 37, 5, 1, '#613540');
    for (const z of [-13, -1, 10]) b.box(i * 7, 2.2, z, 1, 4.4, 10, '#813844');
    b.box(15 * i, 2.2, 1, 6, 4.4, 1, '#763844');
    b.box(4.6 * i, 2.2, -10, 5.6, 4.4, 1, '#763844');
    b.box(14 * i, 2.2, 11, 8, 4.4, 1, '#763844');
    for (const z of [-10, 8]) b.coin(14 * i, 0, z);
    for (const z of [-15, -5, 5, 15]) {
      b.box(17 * i, 2, z, 0.6, 1, 0.55, '#ffc578', false);
      b.box(17 * i, 1, z, 0.3, 1, 0.3, '#cca359', false);
    }
  }
  b.coin(0, 0, 8);
  b.coin(0, 0, -16);
  return b.widen();
}
function soccer() {
  const b = new Builder('Stadium', 'soccer', 'Score 3 goals • Run up to the ball and press E');
  b.base(0, 0, 0, 40, 64, '#39b464');
  b.spawn(0, 0, 9);
  for (let i = -3; i <= 3; i++) b.box(0, 0.02, i * 8, 39, 0.02, 4, '#49c16b', false);
  for (const z of [-28, 28]) {
    for (const x of [-5, 5]) b.box(x, 1.8, z, 0.22, 3.6, 0.28, '#ffffff');
    b.box(0, 3.6, z, 10, 0.28, 0.28, '#ffffff');
    b.box(0, 1.5, z * 1.1, 10, 3, 1, z < 0 ? '#3778fa' : '#f65b45');
    b.box(0, 0.05, z, 36, 0.05, 0.2, '#f7f7fe', false);
    b.box(0, 1, z * 1.15, 40, 2, 1, '#29356c');
  }
  for (const i of [-1, 1]) {
    b.box(i * 18, 0.05, 0, 0.2, 0.05, 56, '#f7f7fe', false);
    for (let l = 0; l < 6; l++) b.box(i * (20 + l * 2), l, 0, 2, 2, 64, rainbow[l]);
  }
  b.box(0, 0.05, 0, 36, 0.05, 0.15, '#ffffff', false);
  return b.widen();
}
function prism() {
  const b = new Builder('Neon', 'fps', 'Charge the 9 prisms • Look around and tap or press E to pulse');
  b.spawn(0, 0, 15);
  b.base(0, 0, 0, 40, 48, '#272650');
  for (const sign of [-1, 1]) {
    b.box(20 * sign, 2, 0, 0.55, 4, 48, '#423986');
    b.box(0, 2, 24 * sign, 40, 4, 0.55, '#342f75');
    for (let i = -2; i <= 2; i++) {
      const x = 18 * sign,
        z = i * 10;
      b.box(x, 4, z, 1.8, 8, 1.8, '#22305f');
      b.box(x, 8, z, 2, 0.25, 2, '#00defb', false);
      if (i === 0) b.box(x, 0.06, 0, 0.18, 0.12, 47, '#00dcf8', false);
      if (sign < 0) continue;
      b.box(i * 8, 0.04, 0, 0.085, 0.06, 48, '#415397', false);
      b.box(0, 0.04, z, 39, 0.06, 0.085, '#415397', false);
    }
    for (const z of [6, -10]) {
      b.box(sign * 8, 1.6, z, 7, 3.2, 1, '#4a3ba0');
      b.box(sign * 8, 3.21, z, 7, 0.12, 1.1, '#e249f0', false);
    }
    b.add('wedge', sign * 12, 1.5, -1, { w: 6, d: 10, h: 3, color: '#524bd1' });
    b.add('point', sign * 5, 3, 11, { color: sign > 0 ? '#ff38d5' : '#13ffff', intensity: 64 });
  }
  for (const [i, [x, y, z]] of [
    [0, 1.6, 5],
    [6, 2.2, 10],
    [-7, 3, 11],
    [0, 5, -5],
    [-11, 2, 1],
    [12, 3, -7],
    [15, 1.8, -19],
    [-9, 2, -20],
    [-14, 4, 17],
  ].entries()) {
    b.add('prism', x, y, z, { color: ['#12f5e4', '#ffbc19', '#ff44d3'][i % 3], name: `Prism ${i + 1}` });
    b.add('cylinder', x, 0.13, z, { solid: false, w: 1.65, d: 1.65, h: 0.26, color: '#6862d7' });
  }
  return b.widen();
}

export const worldFactories: Record<string, () => World> = {
  sky: () => sky(),
  tower,
  prism,
  aura: () => garden(false),
  drift: race,
  pets: () => garden(true),
  palm,
  manor,
  pirate,
  goals: soccer,
  dragon: () => sky(true),
};
export const templates = ['Baseplate', 'Island Run', 'Coin Hunt', 'Circuit', 'Prism Rush'] as const;
export function makeTemplate(template: string) {
  if (template === 'Island Run') return sky();
  if (template === 'Coin Hunt') return garden(true);
  if (template === 'Prism Rush') return prism();
  if (template === 'Circuit') return race();
  const b = new Builder('Meadow', 'social', 'Explore the world');
  b.base(0, 0, 0, 48, 48);
  b.spawn(0, 0, 4);
  return b.widen();
}

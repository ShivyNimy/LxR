import * as THREE from 'three';
import { defaultAvatar, styles, type Avatar, type Item, type Motion, type Slot } from '../../shared/types';
import {
  cube,
  dispose,
  group,
  lights,
  material,
  oval,
  renderer,
  round,
  shade,
  shape,
  type Group,
} from './graphics';

function headModel(rig: Group, a: Avatar, wear: Partial<Record<Slot, Item>>) {
  const head = group(rig, 0, 2.48, 0);
  const ink = '#221b26',
    hair = a.hair;
  const fittedHat = wear.head?.style === 'cap' || wear.head?.style === 'beanie';
  round(head, a.skin, 0, 0, 0, 1.19, 1.06, 1.01);
  for (const k of [-1, 1]) {
    if (a.expression === 'Wink' && k === 1) {
      for (const f of [-1, 1])
        round(head, ink, 0.22 + f * 0.04, 0, 0.514, 0.12, 0.04, 0.035).rotation.z = -f * 0.5;
    } else {
      oval(head, ink, k * 0.22, 0.005, 0.508, 0.098, 0.206, 0.063);
      oval(head, '#ffffff', k * 0.22 + 0.013, 0.046, 0.537, 0.025, 0.04, 0.009);
    }
    if (a.expression === 'Cool')
      round(head, ink, k * 0.23, 0.15, 0.518, 0.194, 0.052, 0.028).rotation.z = k * 0.28;
  }
  const smile = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.21, -0.197, 0.513),
    new THREE.Vector3(-0.115, -0.275, 0.513),
    new THREE.Vector3(0.035, -0.298, 0.513),
    new THREE.Vector3(0.16, -0.262, 0.513),
    new THREE.Vector3(0.218, -0.19, 0.513),
  ]);
  if (a.expression === 'Grin') {
    oval(head, ink, 0, -0.24, 0.513, 0.45, 0.21, 0.039);
    round(head, '#fffdf5', 0, -0.2, 0.535, 0.37, 0.082, 0.025);
  } else head.add(new THREE.Mesh(new THREE.TubeGeometry(smile, 12, 0.02, 6, false), material(ink)));
  if (a.haircut !== 'None') {
    round(head, hair, 0, 0.47, -0.035, 1.28, 0.32, 1.13);
    round(head, hair, 0, 0.12, -0.477, 1.29, a.haircut === 'Bob' ? 1.32 : 0.9, 0.3);
    for (const k of [-1, 1]) {
      const long = a.haircut === 'Bob' || a.haircut === 'Buns';
      round(head, hair, k * 0.58, long ? -0.064 : 0.24, -0.035, 0.22, long ? 1.33 : 0.53, 0.94).rotation.z =
        -k * 0.045;
      if (a.haircut === 'Buns' && !fittedHat) oval(head, hair, k * 0.57, 0.56, -0.2, 0.62, 0.56, 0.64);
    }
    if (!fittedHat && !['Crop', 'None'].includes(a.haircut)) {
      const spike = a.haircut === 'Spikes';
      for (let i = 0; i < 6; i++) {
        const x = -0.52 + i * 0.2;
        const lock = round(
          head,
          shade(hair, i % 2 ? 1.05 : 1.17),
          x,
          0.422 + (i % 2) * 0.044,
          0.445,
          0.29,
          0.46 + (i % 3) * 0.06,
          0.31,
        );
        lock.rotation.z = spike ? (i - 3) * -0.28 : 0.72 - i * 0.09;
        if (spike)
          shape(head, 'cone', hair, x, 0.722 + Math.cos(i) * 0.07, 0.05, 0.54, 0.6, 0.7).rotation.z =
            lock.rotation.z;
      }
    }
  }
  const hat = wear.head;
  if (hat) {
    const { color: c, accent: d } = hat;
    if (hat.style === 'cap' || hat.style === 'beanie') {
      oval(head, c, 0, 0.615, 0, 1.535, 0.86, 1.45);
      round(head, c, 0, 0.495, 0.024, 1.52, 0.31, 1.41);
      if (hat.style === 'cap') {
        round(head, c, 0, 0.378, 0.78, 1.39, 0.091, 0.72).rotation.x = 0.055;
        round(head, d, 0, 0.644, 0.665, 0.21, 0.21, 0.052).rotation.z = 0.785;
      } else {
        round(head, shade(c, 0.82), 0, 0.405, 0, 1.56, 0.27, 1.49);
        oval(head, d, 0, 1.03, 0, 0.33, 0.3, 0.33);
      }
    } else if (hat.style === 'crown') {
      shape(head, 'cylinder', c, 0, 0.7, 0, 1.35, 0.28, 1.27);
      for (let i = 0; i < 8; i++) {
        const t = i * Math.PI * 0.25;
        shape(head, 'cone', c, 0.53 * Math.sin(t), 0.975, 0.51 * Math.cos(t), 0.5, 0.5, 0.46);
        shape(head, 'gem', d, 0.664 * Math.sin(t), 0.718, 0.64 * Math.cos(t), 0.2, 0.235, 0.16);
      }
    } else {
      shape(head, 'ring', c, 0, 0.15, 0, 1.63, 1.56, 2.25);
      for (const k of [-1, 1]) {
        round(head, c, k * 0.72, 0.015, 0, 0.35, 0.63, 0.58);
        round(head, d, k * 0.9, 0.015, 0, 0.08, 0.39, 0.34);
        if (hat.style === 'ears') {
          shape(head, 'cone', c, k * 0.51, 0.78, 0.04, 0.62, 0.61, 0.45).rotation.z = -k * 0.38;
          shape(head, 'cone', d, k * 0.525, 0.79, 0.134, 0.39, 0.49, 0.39).rotation.z = -k * 0.38;
        }
      }
    }
  }
  const face = wear.face;
  if (face) {
    const { color: c, accent: d } = face;
    round(head, c, 0, 0.05, 0.555, 1.27, 0.075, 0.12);
    for (const k of [-1, 1]) {
      round(head, c, k * 0.609, 0.053, 0.3, 0.064, 0.092, 0.61);
      if (face.style === 'glasses') shape(head, 'ring', c, k * 0.275, 0, 0.58, 0.474, 0.41, 1);
      else {
        const w = face.style === 'visor' ? 0.644 : 0.545;
        round(head, c, k * 0.3, 0, 0.585, w, 0.355, 0.111);
        round(head, d, k * 0.3, 0, 0.639, w - 0.095, 0.243, 0.044);
        round(head, '#dbf7ff', k * 0.3 + 0.06, 0.04, 0.665, 0.046, 0.138, 0.01).rotation.z = -0.61;
      }
    }
  }
  return head;
}
function backModel(torso: Group, item: Item) {
  const { color: c, accent: d } = item;
  if (item.style === 'backpack') {
    round(torso, c, 0, 1.51, -0.55, 1.01, 1.16, 0.63);
    round(torso, d, 0, 1.34, -0.858, 0.8, 0.42, 0.13);
    for (const k of [-1, 1]) round(torso, c, k * 0.39, 1.5, 0.337, 0.13, 1.025, 0.12);
  } else if (item.style === 'wings') {
    for (const k of [-1, 1]) {
      const wing = group(torso, k * 0.36, 1.52, -0.39);
      wing.rotation.y = k * 0.24;
      for (let i = 0; i < 6; i++) {
        const feather = round(
          wing,
          i % 2 ? d : c,
          (1 - i * 0.07) * k,
          0.48 - i * 0.23,
          0,
          1.96 - i * 0.128,
          0.367,
          0.13,
        );
        feather.rotation.z = k * (0.76 - i * 0.133);
      }
    }
  } else if (item.style === 'cape') {
    round(torso, c, 0, 1.12, -0.635, 1.47, 1.94, 0.118).rotation.x = 0.29;
    round(torso, d, 0, 0.25, -0.933, 1.51, 0.11, 0.142).rotation.x = 0.29;
  }
}
export function avatarModel(a: Avatar, items: Item[]) {
  const wear: Partial<Record<Slot, Item>> = {};
  for (const item of items) {
    const slot = styles[item.style];
    if (a.outfit[slot] === item.id) wear[slot] = item;
  }
  const root = new THREE.Group(),
    rig = group(root);
  rig.scale.set(a.width, a.height, a.width);
  const head = headModel(rig, a, wear);
  const top = wear.top ?? { color: '#f6fbff', accent: '#708199', style: 'tee' };
  const bottom = wear.bottom ?? { color: '#373b4d', accent: '#eeeef4', style: 'jeans' };
  const { color: c, accent: d } = top;
  const arms: Group[] = [],
    legs: Group[] = [];
  round(rig, c, 0, 1.462, 0, 1.197, 1.08, 0.69);
  round(rig, shade(c, 0.8), 0, 1, 0, 1.19, 0.12, 0.691);
  for (const k of [-1, 1]) {
    const arm = group(rig, k * 0.823, 1.903, 0);
    arms.push(arm);
    const short = top.style === 'tee' || top.style === 'jersey';
    round(arm, a.skin, 0, -0.626, 0, 0.433, 0.808, 0.59);
    round(arm, c, 0, short ? -0.144 : -0.31, 0, 0.477, short ? 0.51 : 0.84, 0.68);
    round(
      arm,
      top.style === 'hoodie' ? shade(c, 0.76) : d,
      0,
      short ? -0.34 : -0.685,
      0,
      0.492,
      0.098,
      0.692,
    );
    const leg = group(rig, k * 0.306, 0.967, 0);
    legs.push(leg);
    round(leg, bottom.style === 'shorts' ? a.skin : bottom.color, 0, -0.473, 0, 0.559, 0.89, 0.585);
    round(leg, bottom.color, 0, -0.211, 0, 0.572, 0.48, 0.62);
    if (bottom.style === 'cargo') round(leg, bottom.accent, k * 0.27, -0.38, 0, 0.12, 0.32, 0.48);
    round(leg, bottom.accent, 0, -0.778, 0.057, 0.585, 0.294, 0.747);
    round(leg, '#f3f4ff', 0, -0.913, 0.057, 0.61, 0.109, 0.77);
    round(leg, bottom.color, 0, -0.74, 0.343, 0.46, 0.07, 0.205);
  }
  if (top.style === 'hoodie') {
    round(rig, shade(c, 0.82), 0, 1.924, -0.166, 1.27, 0.34, 0.61);
    for (const k of [-1, 1])
      cube(rig, d, k * 0.145, 1.747, 0.367, 0.036, 0.363, 0.042).rotation.z = 0.116 * k;
    round(rig, shade(c, 0.856), 0, 1.208, 0.34, 0.76, 0.268, 0.092);
  }
  if (top.style === 'stripes')
    for (let i = 0; i < 3; i++) round(rig, d, 0, 1.17 + i * 0.299, 0, 1.204, 0.145, 0.717);
  if (top.style === 'jacket') {
    round(rig, d, 0, 1.477, 0.353, 0.45, 0.973, 0.052);
    for (const k of [-1, 1])
      round(rig, shade(c, 1.24), k * 0.26, 1.665, 0.394, 0.16, 0.625, 0.118).rotation.z = -k * 0.31;
  }
  if (top.style === 'jersey')
    for (const k of [-1, 1]) round(rig, d, 0.17 * k, 1.465, 0.353, 0.125, 0.485, 0.039);
  if (wear.back) backModel(rig, wear.back);
  const anim = wear.animation?.style;
  // Exponential crossfade preserves continuity on late snapshots and under variable frame rates.
  function pose(t: number, motion: Motion = 'idle', dt = 1, custom?: number[]) {
    const blend = 1 - Math.exp(-dt * 15);
    const mix = (a: number, b: number) => THREE.MathUtils.lerp(a, b, blend);
    const move = motion === 'walk' || motion === 'run',
      drive = motion === 'drive',
      jump = motion === 'jump',
      fall = motion === 'fall';
    const active = motion === 'idle' || move;
    const phase = t * (motion === 'run' ? 13 : 8),
      swing = move ? Math.sin(phase) * (motion === 'run' ? 0.8 : 0.46) : 0;
    const dance = motion === 'Dance' || (active && anim === 'dance');
    const bob =
      active && anim === 'hover'
        ? 0.255 + Math.sin(t * 3) * 0.12
        : active && anim === 'bounce'
          ? 0.34 * Math.abs(Math.sin(t * 5))
          : 0;
    rig.position.y = mix(
      rig.position.y,
      drive
        ? 0
        : motion === 'land'
          ? -0.16
          : bob + (move ? 0.085 * Math.abs(Math.sin(phase)) : 0.022 * Math.sin(t * 2.6)),
    );
    rig.rotation.z = mix(rig.rotation.z, dance ? Math.sin(t * 6) * 0.22 : 0);
    rig.rotation.x = mix(rig.rotation.x, motion === 'use' ? 0.25 : motion === 'run' ? 0.14 : 0);
    head.rotation.y = mix(head.rotation.y, Math.sin(t * 1.73) * 0.059);
    head.rotation.x = mix(
      head.rotation.x,
      fall ? 0.18 : jump ? -0.13 : move ? 0.04 : 0.04 * Math.sin(t * 1.81),
    );
    for (const [i, arm] of arms.entries()) {
      const k = i === 0 ? -1 : 1;
      let forward = active && anim === 'robot' ? -1.2 + k * swing : k * swing;
      let lift = active && anim === 'hover' ? 0.54 : 0.045 + 0.023 * Math.cos(2 * t);
      let leg = active && anim === 'hover' ? 0.2 * k : -swing * k;
      if (dance) {
        lift = 2 + Math.sin(t * 5);
        leg = 0.3 * k * Math.cos(t * 5);
      }
      if (drive) {
        forward = -1.3;
        leg = -1.48;
        lift = 0.12;
      }
      if (jump || fall) {
        forward = jump ? -0.4 : 0.15;
        lift = jump ? 1.55 : 1.05;
        leg = jump ? -k * 0.52 : k * 0.32;
      }
      if (motion === 'land') {
        leg = -0.18;
        forward = -0.35;
        lift = 0.54;
      }
      if (motion === 'use') forward = -1.28;
      if (motion === 'Wave' && i === 1) lift = 2.36 + 0.45 * Math.sin(t * 13);
      if (motion === 'Cheer') lift = 2.6 + 0.36 * Math.sin(t * 9);
      if (motion === 'pose' && custom) {
        lift = custom[i] * 0.1;
        leg = custom[2] * 0.06 * k;
      }
      arm.rotation.x = mix(arm.rotation.x, forward);
      arm.rotation.z = mix(arm.rotation.z, lift * k);
      legs[i].rotation.x = mix(legs[i].rotation.x, leg);
    }
  }
  pose(0);
  return { root, pose };
}

let thumbRenderer: THREE.WebGLRenderer | undefined;
const cache = new Map<string, string>();
// All storefront previews share a single off-screen WebGL context.
export function thumbnail(item: Item) {
  const key = JSON.stringify([item.style, item.color, item.accent]);
  if (cache.has(key)) return cache.get(key)!;
  if (!thumbRenderer) {
    thumbRenderer = renderer();
    thumbRenderer.setPixelRatio(1);
    thumbRenderer.setSize(320, 320);
  }
  const slot = styles[item.style];
  const a = structuredClone(defaultAvatar);
  a.outfit = { [slot]: item.id };
  const rig = avatarModel(a, [item]);
  rig.pose(0.6);
  const scene = new THREE.Scene();
  scene.add(rig.root);
  lights(scene);
  const [y, width] = (
    {
      top: [1.52, 2.77],
      bottom: [0.87, 2.32],
      head: [2.79, 2.31],
      face: [2.52, 1.77],
      back: [1.69, item.style === 'wings' ? 5.12 : 3.56],
      animation: [1.65, 4.35],
    } as const
  )[slot];
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, width / 2, -width / 2, 0.1, 30);
  const side = slot === 'back' ? -1 : 1;
  camera.position.set(3.6, y + 1.8, side * 9);
  camera.lookAt(0, y, 0);
  if (slot === 'top' || slot === 'bottom') {
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3(),
      center = new THREE.Vector3();
    rig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        box.setFromObject(obj).getCenter(center);
        obj.visible = slot === 'top' ? center.y < 2 && center.y > 0.9 : center.y < 0.98;
      }
    });
  }
  thumbRenderer.render(scene, camera);
  const src = thumbRenderer.domElement.toDataURL('image/webp', 0.9);
  dispose(scene);
  if (cache.size > 160) cache.clear();
  cache.set(key, src);
  return src;
}

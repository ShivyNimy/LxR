import { applySurface, geometry, reflectionMap } from './materials';
import * as THREE from 'three';
import type { Part, Theme, World, PropState } from '../../shared/types';
import { batch, cube, group, lights, oval, round, shade, shape, type Group } from './graphics';

const tau = Math.PI * 2;
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const wood = '#875030';
function makeTree(g: Group, c: string, theme: Theme) {
  const palm = theme === 'Islands';
  if (palm) {
    shape(g, 'cylinder', '#af693a', 0, -0.13, 0, 0.119, 0.74, 0.119).rotation.z = -0.11;
    for (let i = 0; i < 7; i++) {
      const leaf = group(g, 0.05, 0.19, 0);
      leaf.rotation.y = (i * tau) / 7;
      cube(leaf, i % 2 ? '#45bc5c' : '#2eaa6b', 0.21, 0.04, 0, 0.57, 0.048, 0.18).rotation.z = 0.23;
      cube(leaf, '#56c745', 0.52, 0.02, 0, 0.23, 0.042, 0.12).rotation.z = -0.62;
      if (i % 2) oval(leaf, wood, 0.12, -0.045, 0, 0.144, 0.095, 0.116);
    }
    return;
  }
  cube(g, wood, 0, -0.189, 0, 0.16, 0.62, 0.16);
  for (let i = 0; i < 5; i++) {
    const x = Math.cos((i * tau) / 5) * 0.246,
      z = Math.sin((i * tau) / 5) * 0.24;
    cube(g, wood, x * 0.58, -0.038, z * 0.58, 0.065, 0.32, 0.075).rotation.set(z * 3, 0, -x * 3);
    cube(g, shade(c, 0.84 + i * 0.07), x, 0.108 + (i % 2) * 0.067, z, 0.5, 0.32, 0.5).rotation.y = 0.18 * i;
  }
  cube(g, shade(c, 1.24), 0, 0.329, 0, 0.69, 0.34, 0.67).rotation.y = 0.3;
  cube(g, shade(c, 1.41), -0.12, 0.481, 0.051, 0.289, 0.109, 0.27);
}
function terrain(g: Group, p: Part, theme: Theme) {
  const cap = Math.min(0.32, 0.36 / p.h);
  const floating = theme === 'Sky' || theme === 'Volcano';
  cube(g, p.color, 0, 0.5 - cap * 0.5, 0, 1, cap, 1);
  const sides =
    theme === 'Volcano'
      ? '#52415d'
      : theme === 'Night'
        ? '#592d30'
        : theme === 'Neon'
          ? '#222642'
          : '#a16a4f';
  cube(g, sides, 0, -cap * 0.5, 0, 0.998, 1 - cap, 0.998);
  if (floating) {
    const rand = seeded(Math.abs(p.x + p.z * 10) + 3);
    cube(g, shade(sides, 0.78), 0, -0.57, 0, 0.72, 0.24, 0.71);
    for (let i = 0; i < 8; i++) {
      const t = (i * tau) / 8;
      cube(
        g,
        shade(sides, 0.68 + rand() * 0.24),
        Math.cos(t) * 0.26,
        -0.56,
        Math.sin(t) * 0.26,
        0.24,
        0.7 * rand() + 0.25,
        0.23,
      );
      if (theme === 'Sky') {
        const px = Math.cos(t) * (0.39 + rand() * 0.04),
          pz = Math.sin(t) * (0.39 + rand() * 0.04);
        for (let j = 0; j < 3; j++)
          cube(
            g,
            j === 2 ? '#f3f288' : '#aaef58',
            px - 0.018 + j * 0.021,
            0.522,
            pz + j * 0.01,
            0.01,
            0.056 + rand() * 0.04,
            0.013,
          ).rotation.z = 0.18 - j * 0.2;
      }
    }
  }
}
export function partModel(p: Part, theme: Theme) {
  const g = new THREE.Group();
  const c = p.color;
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = (p.angle * Math.PI) / 180;
  g.scale.set(p.w, p.h, p.d);
  g.userData.id = p.id;
  switch (p.kind) {
    case 'prism':
      shape(g, 'gem', c, 0, 0, 0, 0.78, 0.78, 0.78).material.emissive.set(c).multiplyScalar(0.52);
      for (const k of [-1, 1]) {
        const rim = shape(g, 'ring', c, 0, 0, 0, 1.23, 1.23, 0.68);
        rim.rotation.x = k * 0.76;
        rim.material.emissive.set(c);
      }
      break;
    case 'spot':
    case 'point': {
      const lamp =
        p.kind === 'point'
          ? new THREE.PointLight(c, p.intensity ?? 40, 24)
          : new THREE.SpotLight(c, p.intensity ?? 100, 32, Math.PI / 5, 0.4);
      if (lamp instanceof THREE.SpotLight) {
        g.add(lamp.target);
        lamp.target.position.y = -1;
      }
      g.add(lamp);
      oval(g, c, 0, 0, 0, 1, 1, 1).material.emissive.set(c);
      break;
    }
    case 'wedge':
    case 'mesh': {
      const obj = new THREE.Mesh(
        geometry(p.vertices),
        new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide }),
      );
      obj.userData.individual = true;
      g.add(obj);
      break;
    }
    case 'mountain':
      shape(g, 'cone', c, 0, 0, 0, 1, 1, 1);
      shape(g, 'cone', '#fffaff', 0, 0.37, 0, 0.28, 0.28, 0.28);
      break;
    case 'road':
      cube(g, c, 0, 0, 0, 1, 1, 1);
      for (let i = -2; i <= 2; i++) cube(g, '#ffeb87', 0, 0.51, i * 0.2, 0.024, 0.04, 0.1);
      for (const x of [-0.46, 0.46]) cube(g, '#e5ebff', x, 0.51, 0, 0.02, 0.04, 1);
      break;
    case 'water':
      cube(g, c, 0, 0, 0, 1, 1, 1);
      break;
    case 'terrain':
      terrain(g, p, theme);
      break;
    case 'tree':
      makeTree(g, c, theme);
      break;
    case 'rock':
      shape(g, 'gem', c, 0, 0, 0, 1, 1, 1);
      break;
    case 'goal': {
      shape(g, 'ring', c, 0, 0, 0, 1, 1, 1.6);
      shape(g, 'ring', '#fffadd', 0, 0, 0.052, 0.83, 0.83, 1.2);
      for (let i = 0; i < 7; i++)
        shape(
          g,
          'gem',
          '#ffcf45',
          Math.cos((i * tau) / 7) * 0.52,
          Math.sin((i * tau) / 7) * 0.52,
          0,
          0.12,
          0.1,
          0.31,
        );
      break;
    }
    case 'gate':
      for (const k of [-1, 1]) {
        cube(g, c, k * 0.487, 0, 0, 0.027, 1, 0.26);
        cube(g, '#f5f5ff', k * 0.487, 0, 0.14, 0.012, 1, 0.04);
        cube(g, c, k * 0.406, -0.25, 0, 0.123, 0.082, 0.12).rotation.z = -k * 0.4;
      }
      cube(g, c, 0, 0.5, 0, 1, 0.084, 0.36);
      break;
    case 'checkpoint':
      shape(g, 'cylinder', '#f4fbff', 0, 0, 0, 0.095, 1, 0.095);
      cube(g, c, 0.27, 0.32, 0, 0.53, 0.29, 0.08);
      shape(g, 'cylinder', c, 0, -0.475, 0, 1, 0.05, 1);
      break;
    case 'coin':
      if (theme === 'Night') {
        shape(g, 'ring', c, -0.16, 0.16, 0, 0.57, 0.57, 1.29);
        cube(g, c, 0.137, -0.145, 0, 0.814, 0.15, 0.141).rotation.z = -Math.PI / 4;
        cube(g, c, 0.369, -0.18, 0, 0.12, 0.218, 0.14).rotation.z = -Math.PI / 4;
      } else if (theme === 'Sakura') {
        shape(g, 'gem', c, 0, 0, 0, 0.945, 1, 0.96);
        shape(g, 'ring', '#f2e4ff', 0, 0, 0, 1.22, 1.22, 0.6).rotation.x = 1.07;
      } else {
        shape(g, 'cylinder', c, 0, 0, 0, 0.92, 0.22, 0.92).rotation.x = Math.PI / 2;
        for (const k of [-1, 1]) {
          shape(g, 'ring', '#fff39a', 0, 0, 0.107 * k, 0.94, 0.94, 0.78);
          cube(g, '#fff8ba', 0, 0, 0.12 * k, 0.31, 0.31, 0.064).rotation.z = 0.785;
        }
      }
      break;
    case 'hazard':
    case 'spring':
    case 'spawn': {
      const spring = p.kind === 'spring',
        spawn = p.kind === 'spawn';
      cube(g, c, 0, 0, 0, 1, 0.98, 1);
      if (spawn) {
        shape(g, 'ring', '#f6fffa', 0, 0.51, 0, 0.76, 0.76, 1).rotation.x = Math.PI / 2;
        cube(g, '#ffffff', 0, 0.52, 0, 0.23, 0.15, 0.23).rotation.y = 0.785;
      } else if (spring) {
        for (const k of [-1, 1])
          for (const zz of [-1, 1])
            cube(g, '#f7fbff', k * 0.137, 0.52, zz * 0.164, 0.385, 0.14, 0.1).rotation.y = -k * 0.47;
      } else for (let i = -2; i <= 2; i++) cube(g, '#ffc35e', i * 0.18, 0.52, 0, 0.086, 0.1, 0.913);
      break;
    }
    default:
      shape(g, p.kind === 'block' ? 'box' : p.kind, c, 0, 0, 0, 1, 1, 1);
  }
  if (p.surface) applySurface(g, p.surface);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  return g;
}

function skyDome(scene: THREE.Scene, w: World, night: boolean) {
  const horizon = new THREE.Color(
    night ? (w.theme === 'Neon' ? '#842b99' : '#352132') : w.theme === 'Volcano' ? '#ff9777' : '#f5fbff',
  );
  const m = new THREE.ShaderMaterial({
    vertexShader:
      'varying vec3 world; void main(){world=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 world;
      void main(){float h=normalize(world).y;gl_FragColor=vec4(mix(bottom,top,clamp(h*1.8+0.24,0.,1.)),1.);
      #include <colorspace_fragment>
      }`,
    uniforms: { top: { value: new THREE.Color(w.sky) }, bottom: { value: horizon } },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 28, 20), m);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);
  scene.fog = new THREE.Fog(
    horizon,
    w.theme === 'Night' ? 7 : night ? 25 : 37,
    w.theme === 'Night' ? 32 : night ? 117 : 145,
  );
  scene.background = horizon;
  return dome;
}
function decorate(g: Group, w: World, rand: () => number) {
  const night = ['Neon', 'Night'].includes(w.theme);
  const floating = w.theme === 'Sky';
  const lava = w.theme === 'Volcano';
  const y = floating ? -24 : lava ? -1.5 : w.theme === 'Islands' ? -1.3 : -3;
  const water = floating ? '#69bffd' : lava ? '#ff4b1d' : night ? '#292343' : '#2cbbea';
  cube(g, water, 0, y - 0.5, 0, 320, 1, 320);
  for (let j = 0; j < 150; j++)
    cube(
      g,
      lava ? '#ffc43b' : night ? '#545197' : '#7bdefc',
      rand() * 180 - 90,
      y + 0.04,
      rand() * 180 - 126,
      rand() * 4 + 0.24,
      0.03,
      0.33,
    );
  if (night) {
    if (w.mode === 'escape') {
      cube(g, '#983f48', 0, 0.031, 0, 4, 0.057, 37);
      for (const sign of [-1, 1]) {
        cube(g, '#ffbb69', sign * 1.83, 0.07, 0, 0.14, 0.02, 37);
        for (let k = -3; k <= 3; k++) {
          const z = k * 5;
          cube(g, '#613926', sign * 6.36, 2.02, z, 0.44, 4, 0.42);
          cube(g, '#c49766', sign * 6.32, 3.22, z, 0.54, 0.069, 0.56);
          cube(g, '#ffbc4f', sign * 6.12, 2.36, z, 0.37, 0.67, 0.31);
        }
      }
      for (const b of w.objects.filter((p) => p.kind === 'block' && p.h > 4)) {
        cube(g, '#48324f', b.x, 0.19, b.z, b.w + 0.09, 0.38, b.d + 0.08);
        cube(g, '#c98756', b.x, 3.9, b.z, b.w + 0.12, 0.1, b.d + 0.12);
      }
    }
    if (w.theme === 'Neon') {
      for (let i = 0; i < 42; i++) {
        const t = (tau * i) / 42,
          h = rand() * 41 + 6,
          x = 58 * Math.cos(t),
          z = 58 * Math.sin(t);
        cube(g, '#322550', x, h * 0.5 - 5, z, 9, h, 10);
        for (let k = 0; k < h; k += 3)
          cube(g, rand() > 0.5 ? '#855ede' : '#458cea', x, k - 5, z, 9.06, 0.449, 10.06);
      }
    }
    return;
  }
  for (let i = 0; i < 34; i++) {
    const t = (i * tau) / 34,
      r = 62 + rand() * 44;
    const x = Math.cos(t) * r,
      z = Math.sin(t) * r - 20;
    if (w.theme === 'Meadow' || w.theme === 'Islands' || w.theme === 'Sakura' || lava) {
      const height = 8 + rand() * 39;
      shape(g, 'cone', lava ? '#693e5d' : '#5a9eb3', x, y - 2, z, 45, height, 40);
      if (!lava) shape(g, 'cone', '#e4fafa', x, height * 0.379 + y - 2, z, 11, height * 0.25, 10);
    }
    if (floating || lava) {
      const v = rand() * 22 - 7;
      const isle = group(g, Math.sign(x) * Math.max(28, Math.abs(x)), v, z);
      const s = rand() * 0.94 + 0.36;
      isle.scale.setScalar(s);
      shape(isle, 'cone', lava ? '#714358' : '#967357', 0, -6, 0, 14, 13, 13).rotation.z = Math.PI;
      cube(isle, lava ? '#cb5951' : '#85d74d', 0, 0.44, 0, 12, 1.4, 11);
      cube(isle, '#bd906e', 0, -1, 0, 10, 1.8, 9);
      const tree = group(isle, 3, 3, -1);
      tree.scale.set(4, 5, 4);
      makeTree(tree, lava ? '#fa423c' : '#61b054', w.theme);
      if (i % 3 === 0) {
        cube(isle, '#e7cdb6', -2, 5, 0, 3.5, 9, 3.5);
        shape(isle, 'cone', lava ? '#4b3545' : '#3164b0', -2, 12, 0, 6, 5, 6);
        cube(isle, '#4f6284', -2, 7, 1.77, 0.9, 2, 0.1);
        cube(isle, lava ? '#ee633c' : '#65d9fe', 2, -10, 5.5, 1.35, 22, 0.48);
      }
    }
    const cloud = group(g, x, rand() * 19 + 9, z);
    for (let k = -2; k <= 2; k++)
      oval(cloud, lava ? '#e69486' : '#fffafa', k * 3, rand() * 2, 0, rand() * 7 + 6, rand() * 4 + 2, 6);
  }
  if (w.mode === 'soccer') {
    shape(g, 'ring', '#f7fff8', 0, 0.075, 0, 12, 12, 0.31).rotation.x = Math.PI / 2;
    for (const sign of [-1, 1]) {
      cube(g, '#ffffff', 0, 0.079, sign * 19, 22, 0.027, 0.16);
      for (const k of [-1, 1]) cube(g, '#ffffff', k * 11, 0.079, sign * 23.5, 0.16, 0.027, 9);
      for (let i = 0; i < 180; i++) {
        const row = i % 6;
        const z = Math.floor(i / 6) * 2 - 29;
        cube(
          g,
          rand() > 0.42 ? '#223451' : '#fbf7da',
          sign * (20 + row * 2),
          1.41 + row,
          z,
          0.72,
          0.97,
          0.83,
        );
        cube(g, rand() > 0.5 ? '#9b6e4c' : '#fba873', sign * (20 + row * 2), 2.06 + row, z, 0.61, 0.65, 0.63);
      }
    }
  }
  if (w.mode === 'collect' && (w.theme === 'Meadow' || w.theme === 'Sakura')) {
    for (let i = 0; i < 140; i++) {
      const x = (rand() > 0.5 ? -1 : 1) * (4 + rand() * 22),
        z = (rand() > 0.5 ? -1 : 1) * (4 + rand() * 22);
      cube(g, '#57994b', x, 0.12, z, 0.066, 0.26, 0.065);
      cube(g, i % 2 ? '#ffeb61' : '#fff4ff', x, 0.28, z, 0.24, 0.13, 0.25);
    }
  }
}
export function environment(scene: THREE.Scene, w: World) {
  const night = w.theme === 'Night' || w.theme === 'Neon';
  const dome = skyDome(scene, w, night);
  const sun = lights(scene, night);
  scene.userData.film = w.lighting?.cinematic;
  scene.userData.shadows = w.lighting?.shadows;
  scene.environment?.dispose();
  scene.environment = w.objects.some(
    (p) => p.surface && (p.surface.metalness || ['Metal', 'Mirror'].includes(p.surface.finish ?? '')),
  )
    ? reflectionMap(w.sky)
    : null;
  scene.environmentIntensity = 0.26;
  if (w.lighting) {
    sun.intensity = w.lighting.sun;
    scene.add(new THREE.AmbientLight('#ffffff', w.lighting.ambient));
    sun.castShadow = w.lighting.shadows;
    sun.position.multiplyScalar(5);
    sun.shadow.normalBias = 0.045;
    Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, far: 180 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024, 1024);
  }
  if (w.theme === 'Night') {
    for (const z of [13, 1, -12]) {
      const lamp = new THREE.PointLight('#ffb85e', 45, 15);
      lamp.position.set(0, 3.7, z);
      scene.add(lamp);
    }
  }
  const scenery = group(scene);
  decorate(scenery, w, seeded(7684));
  batch(scenery);
  return dome;
}
export function playableWorld(scene: THREE.Scene, w: World) {
  const dome = environment(scene, w),
    fixed = group(scene);
  const dynamic = new Map<string, THREE.Group>();
  const trees: THREE.Group[] = [];
  const sight = new THREE.Line3(),
    point = new THREE.Vector3();
  const dragon = w.theme === 'Volcano' ? dragonModel(scene) : null;
  for (const p of w.objects) {
    const obj = partModel(p, w.theme);
    if (p.kind === 'tree' && !p.script.trim()) {
      batch(obj);
      scene.add(obj);
      trees.push(obj);
    } else if (
      p.physics ||
      p.script.trim() ||
      p.kind === 'coin' ||
      p.kind === 'prism' ||
      p.kind === 'gate' ||
      p.kind === 'goal'
    ) {
      obj.userData.color = p.color;
      obj.userData.baseY = p.y;
      obj.userData.type = p.kind;
      dynamic.set(p.id, obj);
      scene.add(obj);
    } else fixed.add(obj);
  }
  batch(fixed);
  const gates = w.objects.filter((p) => p.kind === 'gate');
  return (
    time: number,
    camera: THREE.Camera,
    collected: string[],
    target: THREE.Vector3,
    props?: PropState[],
  ) => {
    if (props)
      for (const p of props) {
        const node = dynamic.get(p.id);
        if (!node) continue;
        node.position.set(p.x, p.y, p.z);
        node.userData.baseY = p.y;
        if (p.q) node.quaternion.fromArray(p.q);
        if (node.userData.color !== p.color) {
          node.userData.color = p.color;
          node.traverse((o) => {
            if (o instanceof THREE.Mesh) o.material.color.set(p.color);
          });
        }
      }
    dome.position.copy(camera.position);
    // Hide foliage only while it would obstruct the third-person camera.
    sight.set(camera.position, target);
    for (const tree of trees) {
      sight.closestPointToPoint(tree.position, true, point);
      tree.visible = point.distanceTo(tree.position) > tree.scale.x * 0.62;
    }
    dragon?.(time);

    for (const [id, node] of dynamic) {
      node.visible = !collected.includes(id);
      if (node.userData.type === 'prism') node.rotation.y = time * 0.91;
      else if (node.userData.type === 'coin') {
        node.rotation.y = time * 1.8;
        node.position.y = node.userData.baseY + 0.12 * Math.sin(time * 3 + node.position.x);
      } else if (node.userData.type === 'gate') node.visible = gates[collected.length]?.id === id;
    }
  };
}

export function carModel(color: string) {
  const c = new THREE.Group();
  round(c, color, 0, 0.59, 0, 2.59, 0.7, 4.1);
  round(c, '#171d39', 0, 0.95, 0.15, 2.13, 0.1, 2.28);
  round(c, '#4177aa', 0, 1.13, -0.91, 2.2, 0.58, 0.12).rotation.x = 0.33;
  round(c, '#20283b', 0, 1.13, 0.64, 1.4, 0.48, 0.33);
  cube(c, '#1d2234', 0, 1.267, 1.81, 2.84, 0.105, 0.43);
  round(c, '#101721', 0, 0.505, 2.021, 2.36, 0.39, 0.157);
  round(c, '#65e8ff', 0, 0.3, 0.022, 2.41, 0.15, 4.1);
  for (const k of [-1, 1]) {
    cube(c, '#131426', k * 0.91, 1.026, 1.85, 0.1, 0.443, 0.14);
    round(c, '#ff363b', k * 0.83, 0.668, 2.1, 0.75, 0.196, 0.114);
    round(c, '#ffca8e', k * 0.86, 0.7, -2.015, 0.63, 0.21, 0.132);
    for (const j of [-1, 1]) {
      shape(c, 'cylinder', '#131422', k * 1.24, 0.475, j * 1.237, 0.93, 0.345, 0.93).rotation.z = 1.57;
      shape(c, 'cylinder', '#858eaf', k * 1.425, 0.475, j * 1.237, 0.54, 0.036, 0.54).rotation.z = 1.57;
    }
  }
  return c;
}
export function petModel(index: number) {
  const p = new THREE.Group(),
    c = ['#ffc333', '#65ccfa', '#ff81bc', '#b787fe', '#7be5c3'][index % 5];
  round(p, c, 0, 0, 0, 0.88, 0.8, 0.8);
  for (const k of [-1, 1]) {
    shape(p, 'cone', c, k * 0.31, 0.463, 0, 0.26, index === 2 ? 0.66 : 0.31, 0.22);
    oval(p, '#202030', k * 0.17, 0.02, 0.411, 0.1, 0.16, 0.024);
  }
  oval(p, '#f44762', 0, -0.088, 0.412, 0.12, 0.08, 0.048);
  return p;
}
export function shadowModel() {
  const g = new THREE.Group();
  oval(g, '#0e0b15', 0, 0, 0, 2, 3.23, 1.87);
  for (const k of [-1, 1]) oval(g, '#fff4b0', k * 0.384, 0.26, 0.84, 0.31, 0.56, 0.17);
  oval(g, '#d47262', 0, -0.317, 0.866, 0.77, 0.27, 0.14);
  return g;
}

function dragonModel(scene: THREE.Scene) {
  const root = group(scene),
    red = '#cc3528',
    dark = '#652041';
  const wings: Group[] = [];
  cube(root, red, 0, 0, 0, 2, 1.81, 4);
  for (let j = 0; j < 5; j++) cube(root, dark, 0, 0.9, -2 + j * 0.81, 0.4, 0.67, 0.52).rotation.x = -0.41;
  cube(root, red, 0, 0.76, 2, 1.54, 2.14, 1.38).rotation.x = 0.25;
  cube(root, red, 0, 1.53, 2.88, 2.02, 1.47, 1.88);
  cube(root, '#ff5841', 0, 1.16, 3.96, 1.68, 0.85, 1.08);
  for (let j = 0; j < 7; j++) {
    const size = 1.24 - j * 0.164;
    cube(root, red, 0, -Math.sin(j * 0.65) * 0.56, -2 - j * 0.75, size, size, 1.28).rotation.x =
      -Math.cos(j * 0.65) * 0.51;
  }
  for (const sign of [-1, 1]) {
    cube(root, '#ffe43b', sign * 0.621, 1.77, 3.829, 0.47, 0.21, 0.14).rotation.z = sign * 0.39;
    shape(root, 'cone', dark, sign * 0.72, 2.41, 2.5, 0.67, 1.48, 0.77).rotation.x = -0.54;
    const wing = group(root, sign * 0.93, 0.27, 0.82);
    wings.push(wing);
    for (let j = 0; j < 6; j++) {
      cube(wing, j % 2 ? red : '#ab2640', sign * (0.51 + j), 0, -j * 0.15, 1.07, 0.28, 4.2 - j * 0.45);
      cube(wing, dark, sign * (0.51 + j), 0.14, 1.9 - j * 0.367, 1.2, 0.31, 0.33).rotation.y = sign * 0.33;
    }
  }
  return (t: number) => {
    root.position.set(
      9 + Math.cos(t * 0.29) * 19,
      6 + Math.sin(t * 0.84) * 1.53,
      -35 + Math.sin(t * 0.29) * 21,
    );
    root.rotation.y = -t * 0.29;
    wings.forEach((wing, i) => (wing.rotation.z = (i ? 1 : -1) * (0.21 + Math.sin(t * 3.5) * 0.46)));
  };
}

import { film } from './film';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Unit geometry is shared within the renderer. Static scenery is batched by shape.
const shapes = {
  box: new THREE.BoxGeometry(),
  round: new RoundedBoxGeometry(1, 1, 1, 2, 0.1),
  sphere: new THREE.SphereGeometry(0.5, 16, 12),
  gem: new THREE.IcosahedronGeometry(0.54, 0),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cone: new THREE.ConeGeometry(0.5, 1, 7),
  ring: new THREE.TorusGeometry(0.45, 0.05, 8, 24),
};
export type Shape = keyof typeof shapes;
export type Group = THREE.Group;
export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const obj = new THREE.Group();
  parent.add(obj);
  obj.position.set(x, y, z);
  return obj;
}
export const material = (color: string) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.76, metalness: 0.025 });
export function shape(
  parent: THREE.Object3D,
  type: Shape,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const mesh = new THREE.Mesh(shapes[type], material(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}
export const cube = (
  parent: THREE.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) => shape(parent, 'box', c, x, y, z, w, h, d);
export const round = (
  parent: THREE.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) => shape(parent, 'round', c, x, y, z, w, h, d);
export const oval = (
  parent: THREE.Object3D,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) => shape(parent, 'sphere', c, x, y, z, w, h, d);
export function disc(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  color = '#172434',
  opacity = 0.19,
) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const mesh = new THREE.Mesh(shapes.cylinder, m);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, 0.004, d);
  parent.add(mesh);
  return mesh;
}
export function shade(color: string, n: number) {
  return '#' + new THREE.Color(color).multiplyScalar(n).getHexString();
}
export function lights(root: THREE.Object3D, night = false) {
  const sky = new THREE.HemisphereLight(
    night ? '#b5c7ff' : '#fffbff',
    night ? '#9373ea' : '#b7c4ee',
    night ? 1.36 : 1.98,
  );
  const key = new THREE.DirectionalLight(night ? '#9bc4ff' : '#fff2df', night ? 1.32 : 2.15);
  key.position.set(5, 9, 6);
  const rim = new THREE.DirectionalLight(night ? '#ed5eff' : '#a4caff', night ? 2.2 : 1.22);
  rim.position.set(-4, 5, -6);
  root.add(sky, key, rim);
  return key;
}
export function dispose(root: THREE.Object3D) {
  if (root instanceof THREE.Scene) root.environment?.dispose();
  root.traverse((child) => {
    if (child instanceof THREE.DirectionalLight) child.shadow.dispose();
    if (child instanceof THREE.InstancedMesh) child.dispose();
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Sprite) {
      if (!Object.values(shapes).includes(child.geometry as never)) child.geometry.dispose();
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) {
        m.map?.dispose();
        m.dispose();
      }
    }
  });
  root.removeFromParent();
}
export function batch(container: THREE.Group) {
  const buckets = new Map<
    THREE.BufferGeometry,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]
  >();
  container.updateMatrixWorld(true);
  const inverse = container.matrixWorld.clone().invert();
  container.traverse((o) => {
    if (
      !o.userData.individual &&
      o instanceof THREE.Mesh &&
      o.material instanceof THREE.MeshStandardMaterial
    ) {
      if (!buckets.has(o.geometry)) buckets.set(o.geometry, []);
      buckets.get(o.geometry)!.push(o);
    }
  });
  for (const [geometry, objects] of buckets) {
    const geo = new THREE.InstancedMesh(geometry, material('#ffffff'), objects.length);
    objects.forEach((o, i) => {
      geo.setMatrixAt(i, o.matrixWorld.clone().premultiply(inverse));
      geo.setColorAt(i, o.material.color);
      o.material.dispose();
      o.removeFromParent();
    });
    geo.castShadow = geo.receiveShadow = objects.some((o) => o.castShadow);
    container.add(geo);
  }
}
export function renderer(canvas?: HTMLCanvasElement) {
  const webgl = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  // Phones render fewer pixels than a desktop can afford, preserving frame rate.
  const dense = window.matchMedia?.('(pointer: coarse)').matches;
  webgl.setPixelRatio(Math.min(window.devicePixelRatio, dense ? 1.4 : 1.7));
  return webgl;
}
export function viewport(host: HTMLElement, fov: number) {
  const render = renderer();
  host.appendChild(render.domElement);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(fov, 1, 0.08, 600);
  let post: ReturnType<typeof film> | undefined;
  const size = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    render.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(size);
  const times: number[] = [];
  observer.observe(host);
  size();
  return {
    scene,
    camera,
    render,
    draw() {
      // Keep the frame time honest. A world that is too heavy for the device
      // drops its shadow pass and then its resolution, because a pretty frame
      // that arrives every fifth of a second makes every input feel broken. The
      // thresholds are deliberately gentle: a normal machine never trips them.
      const now = performance.now();
      if (times.length === 2 && now - times[0] > 4000) {
        const slow = (now - times[1]) / (times.length - 1);
        if (slow > 55 && scene.userData.shadows) scene.userData.shadows = false;
        else if (slow > 90) render.setPixelRatio(Math.max(0.5, render.getPixelRatio() * 0.8));
        times.length = 0;
      }
      times.push(now);
      if (times.length > 2) times.shift();
      render.shadowMap.enabled = !!scene.userData.shadows;
      if (scene.userData.film) (post ??= film()).draw(render, scene, camera);
      else render.render(scene, camera);
    },
    close() {
      post?.dispose();
      observer.disconnect();
      render.setAnimationLoop(null);
      dispose(scene);
      render.dispose();
      render.forceContextLoss();
      render.domElement.remove();
    },
  };
}

import * as THREE from 'three';
import { wedge } from '../../shared/geometry';
import type { Surface } from '../../shared/types';

export function geometry(vertices = wedge) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(
      vertices.flatMap((n, i) => (i % 3 === 2 ? [] : [n + 0.5])),
      2,
    ),
  );
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function texture(props: Surface) {
  const size = props.pixels ? 8 : 64,
    data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    let k = 255;
    switch (props.pattern) {
      case 'Grid':
        k = x % 16 === 0 || y % 16 === 0 ? 160 : 255;
        break;
      case 'Brick':
        k = y % 16 < 2 || (x + (Math.floor(y / 16) % 2) * 16) % 32 < 2 ? 105 : 232;
        break;
      case 'Wood':
        k = 216 + 32 * Math.sin(y * 1.57 + Math.sin(x * 0.3) * Math.cos(x * 0.12));
        break;
      case 'Waves':
        k = 225 + 24 * Math.cos(y * 0.49 + Math.sin(x * 0.29));
        break;
    }
    const rgb = props.pixels ? parseInt(props.pixels.slice(i * 6, i * 6 + 6), 16) : 0;
    data.set(props.pixels ? [rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255] : [k, k, k, 255], i * 4);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}
export function applySurface(root: THREE.Object3D, props: Surface) {
  const { finish, opacity = finish === 'Glass' ? 0.5 : 1 } = props;
  const mirror = finish === 'Mirror',
    metal = mirror || finish === 'Metal';
  const map = props.pixels || (props.pattern && props.pattern !== 'None') ? texture(props) : null;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial)) return;
    const m = o.material;
    m.map = map;
    m.roughness = props.roughness ?? (mirror ? 0.02 : metal ? 0.25 : finish === 'Glass' ? 0.12 : 0.76);
    m.metalness = props.metalness ?? (metal ? 0.95 : 0.025);
    m.transparent = opacity < 1;
    m.opacity = opacity;
    m.depthWrite = !m.transparent;
    if (finish === 'Glow') {
      m.emissive.copy(m.color);
      m.emissiveIntensity = 1.2;
    }
    // Standard color instancing cannot merge parts with custom PBR settings.
    o.userData.individual = true;
  });
}
export function reflectionMap(sky: string) {
  const rows = [
    0x493949,
    0x96839d,
    0xe2e9ff,
    0xffffff,
    parseInt(sky.slice(1), 16),
    0xffffff,
    0x7abcff,
    0x34477f,
  ];
  const data = new Uint8Array(16 * 8 * 4);
  rows.forEach((n, y) => {
    for (let x = 0; x < 16; x++) {
      const c = x % 5 === 0 && y > 2 ? 0xffffff : n;
      data.set([c >> 16, (c >> 8) & 255, c & 255, 255], 4 * (y * 16 + x));
    }
  });
  const env = new THREE.DataTexture(data, 16, 8);
  env.colorSpace = THREE.SRGBColorSpace;
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  return env;
}

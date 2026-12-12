import type { Part, Position } from './types';
export function gaze(yaw: number, pitch: number) {
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}
// Intersect the view ray against a part's oriented local bounds. Works for both cameras.
function distance(origin: Position, ray: Position, o: Part) {
  const t = (o.angle * Math.PI) / 180,
    s = Math.sin(t),
    c = Math.cos(t),
    x = origin.x - o.x,
    z = origin.z - o.z;
  const offsets = [x * c - z * s, origin.y - o.y, z * c + x * s],
    dirs = [ray.x * c - ray.z * s, ray.y, ray.z * c + ray.x * s],
    size = [o.w, o.h, o.d];
  let near = 0,
    far = 60;
  for (let i = 0; i < 3; i++) {
    const n = dirs[i],
      v = offsets[i],
      h = size[i] * 0.5;
    if (Math.abs(n) < 0.000001) {
      if (Math.abs(v) > h) return Infinity;
      continue;
    }
    const a = (-h - v) / n,
      b = (h - v) / n;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return Infinity;
  }
  if (o.kind === 'wedge') {
    const slope = o.h / o.d;
    const high = offsets[1] + offsets[2] * slope,
      v = dirs[1] + dirs[2] * slope;
    if (high + near * v > 0) {
      if (v >= 0) return Infinity;
      near = -high / v;
    }
    if (near > far) return Infinity;
  }
  return near;
}
export function lightPulse(objects: Part[], origin: Position, yaw: number, pitch: number, charged: string[]) {
  let nearest = 60,
    hit: Part | undefined;
  const direction = gaze(yaw, pitch);
  for (const obj of objects) {
    if (obj.kind === 'prism' ? charged.includes(obj.id) : !obj.solid) continue;
    const d = distance(origin, direction, obj);
    if (d < nearest) {
      nearest = d;
      hit = obj;
    }
  }
  return { hit: hit?.kind === 'prism' ? hit : undefined, length: nearest };
}

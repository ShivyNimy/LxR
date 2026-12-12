import type { Part, World } from './types';

export function subtree(objects: Part[], id: string) {
  const set = new Set([id]);
  for (let n = 0; set.size !== n;) {
    n = set.size;
    for (const p of objects) if (p.parent && set.has(p.parent)) set.add(p.id);
  }
  return set;
}
export function validHierarchy(objects: Part[]) {
  const all = new Map(objects.map((o) => [o.id, o]));
  return objects.every((o) => {
    for (let p: Part | undefined = o, n = 0; p?.parent; n++) {
      p = all.get(p.parent);
      if (!p || p === o || n >= 12 || o.kind === 'spawn') return false;
    }
    return true;
  });
}
const round = (x: number) => Math.round(1000 * x) / 1000;
// Store world-space transforms for cheap replication. Parent edits bake deltas into descendants.
export function editTree(w: World, id: string, changes: Partial<Part>): World {
  const root = w.objects.find((o) => o.id === id);
  if (!root) return w;
  const next = { ...root, ...changes },
    angle = ((next.angle - root.angle) * Math.PI) / 180;
  const child = subtree(w.objects, id),
    c = Math.cos(angle),
    s = Math.sin(angle),
    sx = next.w / root.w,
    sy = next.h / root.h,
    sz = next.d / root.d;
  const moved =
    angle || next.x !== root.x || next.y !== root.y || next.z !== root.z || sx !== 1 || sy !== 1 || sz !== 1;
  const objects = w.objects.map((o) => {
    if (o === root) return next;
    if (!moved || !child.has(o.id)) return o;
    const dx = (o.x - root.x) * sx,
      dz = (o.z - root.z) * sz;
    return {
      ...o,
      x: round(next.x + dx * c + dz * s),
      y: round(next.y + (o.y - root.y) * sy),
      z: round(next.z + dz * c - dx * s),
      angle: round(o.angle + next.angle - root.angle) % 360,
      w: Math.max(0.01, round(o.w * sx)),
      h: Math.max(0.01, round(o.h * sy)),
      d: Math.max(0.01, round(o.d * sz)),
    };
  });
  return validHierarchy(objects) ? { ...w, objects } : w;
}

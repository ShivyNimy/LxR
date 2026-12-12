import { Simulation, idle } from './simulation';
import type { Kind, World } from './types';
import { worldSchema } from './validation';
export const format = 'lxr.scene/2';
export interface PackageData {
  format: typeof format;
  id: string;
  revision: string;
  payload: string;
}
export function preflight(world: World) {
  const has = (kind: Kind) => world.objects.some((p) => p.kind === kind);
  if (world.objects.filter((p) => p.kind === 'spawn').length !== 1) return 'Set exactly one spawn point.';
  if ((world.mode === 'fps' || world.mode === 'tps') && !has('prism')) return 'Add a prism to the arena.';
  if (world.mode === 'race' && !has('gate')) return 'Place at least one race gate.';
  if (['collect', 'tycoon', 'escape'].includes(world.mode) && !has('coin')) return 'Place coins to collect.';
  if (world.mode === 'parkour' && !has('goal') && !world.objects.some((p) => /^\s*win\s*$/m.test(p.script)))
    return 'Place a goal or attach a win script.';
  const probe = new Simulation(world),
    player = probe.add(1);
  let grounded = 0;
  for (let i = 0; i < 60; i++) {
    probe.step();
    if (player.grounded && player.y > world.floor) grounded++;
    if (player.finished || player.message === 'Respawned')
      return 'Move the spawn away from hazards or instant wins.';
  }
  if (grounded < 5) return 'The spawn must land on a solid surface above the respawn floor.';
  const { x, z } = player;
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    probe.input(1, { ...idle, x: dx, z: dz });
    for (let i = 0; i < 6; i++) probe.step();
    if (Math.hypot(x - player.x, z - player.z) > 0.18) return;
  }
  return 'Make room around the spawn so players can move.';
}
export async function unpackPackage(data: PackageData, id: string) {
  if (
    data.format !== format ||
    data.id !== id ||
    typeof data.payload !== 'string' ||
    data.payload.length > 800000
  )
    throw Error('Unsupported game package. Check for an app update.');
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.payload));
    if (Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') !== data.revision)
      throw Error('Game download failed integrity check. Please retry.');
  }
  const world = worldSchema.safeParse(JSON.parse(data.payload));
  if (!world.success) throw Error('Invalid scene data.');
  return world.data;
}

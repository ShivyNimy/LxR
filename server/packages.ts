import { createHash } from 'node:crypto';
import { format, preflight } from '../shared/package';
import type { World } from '../shared/types';
import { worldSchema } from '../shared/validation';
import { check, type Store } from './store';

// Bounded validation cache. The visible row is still checked on every request and join.
const cache = new Map<string, World>();
export function published(store: Store, id: string) {
  const row = store.one<{ world: string }>('SELECT world FROM games WHERE id=? AND visible>0', id);
  check(row, 'Experience unavailable.', 404);
  const payload = row.world,
    revision = createHash('sha256').update(payload).digest('hex');
  let world = cache.get(revision);
  if (!world) {
    const result = worldSchema.safeParse(JSON.parse(payload));
    check(result.success, 'This game has invalid scene data.', 422);
    world = result.data;
    const error = preflight(world);
    check(!error, error ?? 'Invalid launch.', 422);
    if (cache.size >= 48) cache.delete(cache.keys().next().value!);
    cache.set(revision, world);
  }
  return { world, data: { format, revision, id, payload } };
}

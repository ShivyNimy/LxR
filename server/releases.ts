import { z } from 'zod';
import { check, type Store } from './store';
import type { SavedRun, World } from '../shared/types';

// Capture accepts a single bounded WebP image. Browsers emit either the plain
// lossy `VP8 ` chunk or the extended `VP8X`/`VP8L` layout, so accept both and
// always identify the bytes as WebP. Never serve arbitrary uploads as HTML.
const u24 = (b: Buffer, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
export function capture(image: unknown, limit = 420000) {
  const parsed = z
    .string()
    .max(limit)
    .regex(/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/)
    .safeParse(image);
  // A single readable message for every rejected upload, not raw Zod issues.
  check(parsed.success, 'Capture a valid WebP cover first.');
  const b = Buffer.from(parsed.data.split(',')[1], 'base64');
  const tag = b.toString('latin1', 12, 16);
  const valid =
    b.length >= 25 &&
    b.toString('latin1', 0, 4) === 'RIFF' &&
    b.readUInt32LE(4) === b.length - 8 &&
    b.toString('latin1', 8, 12) === 'WEBP' &&
    (tag === 'VP8X'
      ? u24(b, 24) > 0 && u24(b, 27) > 0 && u24(b, 24) <= 1024 && u24(b, 27) <= 1024
      : tag === 'VP8L'
        ? b.length > 25 && b[25] !== 0
        : tag === 'VP8 ' &&
          ((b.readUInt32LE(16) + 21) & ~1) === b.length &&
          b.readUIntLE(23, 3) === 0x2a019d &&
          b.readUInt16LE(26) > 0 &&
          b.readUInt16LE(26) <= 1024 &&
          b.readUInt16LE(28) > 0 &&
          b.readUInt16LE(28) <= 1024);
  check(valid, 'Capture a valid WebP cover first.');
  return b;
}
// Preserve matching stable part IDs. A removed checkpoint does not erase best scores or badges.
export function migrateProgress(store: Store, id: string, world: World) {
  const prev = store.one<{ world: string }>('SELECT world FROM games WHERE id=?', id);
  if (!prev) return;
  const before = JSON.parse(prev.world) as World;
  if (before.mode !== world.mode) {
    store.run('DELETE FROM checkpoints WHERE game=?', id);
    return;
  }
  const ids = new Set(world.objects.map((p) => p.id)),
    coins = new Set(world.objects.filter((p) => p.kind === 'coin' || p.kind === 'prism').map((p) => p.id));
  for (const row of store.all<{ user: number; progress: string }>(
    'SELECT user,progress FROM checkpoints WHERE game=?',
    id,
  )) {
    const run = JSON.parse(row.progress) as SavedRun;
    if (!ids.has(run.checkpoint)) run.checkpoint = '';
    const remaining = run.collected.filter((key) => coins.has(key));
    run.score = Math.max(0, run.score - run.collected.length + remaining.length);
    run.collected = remaining;
    const completed =
      ['collect', 'escape', 'fps', 'tps'].includes(world.mode) && remaining.length === coins.size;
    if (completed || (!run.checkpoint && !remaining.length)) store.checkpoint(row.user, id);
    else if (JSON.stringify(run) !== row.progress) store.checkpoint(row.user, id, run);
  }
}

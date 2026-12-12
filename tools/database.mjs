import { DatabaseSync, backup } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { copyFileSync, constants } from 'node:fs';
const [, , command, target] = process.argv;
if (!target || !['backup', 'restore'].includes(command))
  throw Error('Specify backup or restore and a snapshot path.');
const active = resolve(process.env.DB_PATH ?? 'data/lxr.sqlite');
const [src, dest] = command === 'backup' ? [active, resolve(target)] : [resolve(target), active];
if (existsSync(dest) || existsSync(dest + '-wal') || existsSync(dest + '-shm'))
  throw Error('Destination must be new. Stop the service and restore to a fresh DB_PATH.');
process.umask(0o077);
mkdirSync(dirname(dest), { recursive: true });
const tmp = dest + '.' + randomUUID();
const db = new DatabaseSync(src, { readOnly: true });
try {
  await backup(db, tmp);
  const inspect = new DatabaseSync(tmp);
  try {
    if (
      inspect.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      inspect.prepare('PRAGMA foreign_key_check').get()
    )
      throw Error('Snapshot failed verification.');
    for (const table of ['users', 'games', 'items', 'sessions', 'plays'])
      inspect.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get();
    if (command === 'restore') inspect.exec('DELETE FROM sessions; PRAGMA wal_checkpoint(TRUNCATE);');
  } finally {
    inspect.close();
  }
  copyFileSync(tmp, dest, constants.COPYFILE_EXCL);
  chmodSync(dest, 0o600);
  console.log('Verified', dest);
} finally {
  db.close();
  rmSync(tmp, { force: true });
}

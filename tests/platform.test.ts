import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/app';
import { Store } from '../server/store';
import { capture } from '../server/releases';
import type { GameServer, Project, SessionInfo, Snapshot, State, Transaction } from '../shared/types';

async function setup(t: TestContext) {
  const { http, rooms, store } = createApp(':memory:');
  http.listen(0, '0.0.0.0');
  await once(http, 'listening');
  const address = http.address();
  assert.ok(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;
  const sockets: Socket[] = [];
  t.after(() => {
    sockets.forEach((s) => s.disconnect());
    rooms.close();
    store.db.close();
  });
  function client() {
    let cookie = '';
    async function req<T = unknown>(path: string, body?: unknown, status = 200) {
      const res = await fetch(base + '/api' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'x-lxr': '1', 'content-type': 'application/json', origin: base },
        body: JSON.stringify(body),
      });
      const session = res.headers.get('set-cookie');
      if (session) {
        assert.match(session, /HttpOnly/);
        cookie = session.split(';')[0];
      }
      const result = await res.json();
      assert.equal(res.status, status, `${path}: ${res.status} ${JSON.stringify(result).slice(0, 150)}`);
      return result as T;
    }
    const state = () => req<State>('/state');
    async function socket() {
      const s = io(base, {
        transports: ['websocket'],
        extraHeaders: { cookie, origin: base },
        reconnection: false,
      });
      sockets.push(s);
      await event(s, 'connect');
      return s;
    }
    return { req, state, socket, raw: () => cookie };
  }
  return { store, base, client };
}
function event<T = unknown>(s: Socket, name: string, condition: (v: T) => boolean = () => true) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for ' + name)), 3500);
    const fn = (v: T) => {
      if (condition(v)) {
        clearTimeout(timer);
        s.off(name, fn);
        resolve(v);
      }
    };
    s.on(name, fn);
  });
}
const enter = (s: Socket, details: object) =>
  s.timeout(3000).emitWithAck('join', details) as Promise<SessionInfo & { error?: string }>;

test('account registration rotates the session, rejects unsafe requests and supports login and password change', async (t) => {
  const { client, store, base } = await setup(t);
  const a = client();
  const guest = (await a.state()).me;
  const token = a.raw();
  const account = { username: 'plays_games', password: 'a-test-passphrase' };
  const blocked = await fetch(base + '/api/account', {
    method: 'POST',
    headers: {
      cookie: token,
      'content-type': 'application/json',
      origin: 'https://other.invalid',
      'x-lxr': '1',
    },
    body: '{}',
  });
  assert.equal(blocked.status, 403);
  await a.req('/auth/register', { ...account, password: 'short' }, 400);
  await a.req('/auth/register', account);
  assert.notEqual(a.raw(), token);
  assert.equal((await fetch(base + '/api/wallet', { headers: { cookie: token } })).status, 401);
  const registered = await a.state();
  assert.equal(registered.me.role, 'member');
  assert.equal(registered.me.id, guest.id);
  assert.deepEqual(registered.recent, []);
  assert.ok(!JSON.stringify(registered).includes('password'));
  const row = store.one<{ password: string }>('SELECT password FROM users WHERE id=?', guest.id)!;
  assert.notEqual(row.password, account.password);
  await a.req('/account', { display: 'Player', bio: 'hello' });
  await a.req('/auth/logout', {});
  assert.notEqual((await a.state()).me.id, guest.id);
  await a.req('/auth/register', { ...account, username: 'PLAYS_GAMES' }, 409);
  await a.req('/auth/login', { ...account, password: 'not the password' }, 401);
  await a.req('/auth/login', account);
  assert.equal((await a.state()).me.bio, 'hello');
  await a.req('/password', { current: account.password, password: 'updated password' });
  await a.req('/auth/logout', {});
  await a.req('/auth/login', account, 401);
  await a.req('/auth/login', { ...account, password: 'updated password' });
  assert.equal((await a.state()).me.id, guest.id);
});

test('friend requests are directional, separate from follows and search', async (t) => {
  const { client } = await setup(t);
  const a = client(),
    b = client();
  const aid = (await a.state()).me.id,
    bid = (await b.state()).me.id;
  await b.req('/auth/register', { username: 'Friendship', password: 'secure phrase' });
  await a.req(`/social/${bid}`, { action: 'follow' });
  assert.equal((await b.state()).followers[0].id, aid);
  assert.equal((await a.req<{ id: number }[]>('/people?q=FrIeNd'))[0].id, bid);
  await a.req(`/social/${bid}`, { action: 'request' });
  assert.equal((await b.state()).incoming[0].id, aid);
  await a.req(`/social/${bid}`, { action: 'accept' }, 400);
  await b.req(`/social/${aid}`, { action: 'accept' });
  assert.ok((await a.state()).friends.some((p) => p.id === bid));
  await a.req(`/social/${bid}`, { action: 'remove' });
  assert.ok(!(await b.state()).friends.some((p) => p.id === aid));
  await a.req(`/social/${bid}`, { action: 'unfollow' });
  assert.deepEqual((await a.state()).following, []);
});

test('ownership is enforced and sales/refunds are atomic paired ledger entries', async (t) => {
  const { client } = await setup(t);
  const seller = client(),
    buyer = client();
  await seller.state();
  const { me } = await buyer.state();
  const { id } = await seller.req<{ id: number }>('/items', {
    name: 'Love blue',
    style: 'cap',
    color: '#157afb',
    accent: '#fdfdfd',
    price: 1000,
  });
  const avatar = { ...me.avatar, outfit: { ...me.avatar.outfit, head: id } };
  await buyer.req('/avatar', avatar, 403);
  await buyer.req(`/items/${id}/buy`, {});
  await buyer.req(`/items/${id}/buy`, {}, 409);
  await buyer.req('/avatar', { ...avatar, outfit: { top: id } }, 403);
  await buyer.req('/avatar', avatar);
  assert.equal((await buyer.state()).me.avatar.outfit.head, id);
  assert.equal((await seller.req<Transaction[]>('/wallet'))[0].amount, 1000);
  await buyer.req(`/items/${id}/refund`, {});
  await buyer.req(`/items/${id}/refund`, {}, 409);
  const state = await buyer.state();
  assert.ok(!state.inventory.includes(id));
  assert.equal(state.me.avatar.outfit.head, undefined);
  assert.deepEqual(
    (await buyer.req<Transaction[]>('/wallet')).map((t) => t.amount),
    [1000, -1000],
  );
  assert.deepEqual(
    (await seller.req<Transaction[]>('/wallet')).map((t) => t.amount),
    [-1000, 1000],
  );
});

test('projects are private until published; bad scripts and non-owner edits are rejected', async (t) => {
  const { client } = await setup(t);
  const a = client(),
    b = client();
  await a.state();
  await b.state();
  const { id } = await a.req<{ id: string }>('/projects', { title: 'My first map', template: 'Baseplate' });
  const path = '/projects/' + id;
  const project = await a.req<Project>(path);
  assert.equal(
    (await b.state()).games.find((g) => g.id === id),
    undefined,
  );
  await b.req(path, undefined, 404);
  await b.req(path + '/save', project, 404);
  project.world.objects[0].script = 'while forever';
  await a.req(path + '/save', project, 400);
  project.world.objects[0].script = 'score 4\nmessage Reward!';
  await a.req(path + '/save', project);
  const image = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  await a.req(path + '/publish', { ...project, image });
  assert.equal((await b.state()).games.find((g) => g.id === id)?.title, project.title);
  await a.req(path + '/save', { ...project, title: 'Private revision' });
  assert.equal((await b.state()).games.find((g) => g.id === id)?.title, project.title);
  const s = await b.socket();
  const joined = await enter(s, { game: id });
  assert.equal(joined.world.objects[0].script, project.world.objects[0].script);
  await event<Snapshot>(s, 'snapshot', (snap) => snap.players[0].score === 4);
  await b.req('/games/' + id + '/react', { favorite: true });
  await b.req('/games/' + id + '/react', { vote: 1 });
  const st = await b.state();
  assert.equal(st.recent[0], id);
  assert.equal(st.games.find((g) => g.id === id)?.likes, 1);
  assert.ok(st.games.find((g) => g.id === id)?.favorite);
  const end = event(s, 'ended');
  await a.req(path + '/unpublish', {});
  await end;
  assert.ok((await enter(s, { game: id })).error);
  await a.req(path + '/delete', {});
  await a.req(path, undefined, 404);
});

test('two sockets share authoritative movement and chat; invite-only server access and isolation', async (t) => {
  const { client } = await setup(t);
  const a = client(),
    b = client(),
    other = client();
  const aid = (await a.state()).me.id,
    bid = (await b.state()).me.id;
  await other.state();
  const [s1, s2, s3] = await Promise.all([a.socket(), b.socket(), other.socket()]);
  const created = await a.req<{ id: string; invite: string }>('/games/sky/servers', {
    label: 'Island club',
    friends: false,
  });
  const target = { game: 'sky', server: created.id };
  assert.ok((await enter(s2, target)).error);
  assert.equal((await enter(s1, target)).room.label, 'Island club');
  const second = await enter(s2, { game: 'sky', invite: created.invite });
  assert.equal(second.room.players.length, 2);
  assert.equal(second.room.invite, undefined);
  await other.req('/servers/' + created.id + '/remove', {}, 404);
  assert.equal((await other.req<GameServer[]>('/games/sky/servers')).length, 1);
  assert.notEqual((await enter(s3, { game: 'sky' })).room.id, created.id);
  let leaked = false;
  s3.on('chat', () => {
    leaked = true;
  });
  const chat = event<{ text: string; from: number }>(s2, 'chat');
  s1.emit('chat', ' hello world ');
  const msg = await chat;
  assert.equal(msg.from, aid);
  assert.equal(msg.text, 'hello world');
  s1.emit('input', { x: 1, z: 0, y: 9999, jump: true, action: false });
  const data = await event<Snapshot>(s2, 'snapshot', (snap) =>
    snap.players.some((p) => p.id === aid && p.x > 0.5),
  );
  assert.ok(data.players.every((p) => p.y < 3));
  assert.equal(leaked, false);
  s2.emit('leave');
  await a.req(`/social/${bid}`, { action: 'request' });
  await b.req(`/social/${aid}`, { action: 'accept' });
  assert.ok((await enter(s2, { game: 'sky', friend: aid })).error);
  await a.req('/servers/' + created.id + '/remove', {});
  const publicRoom = await enter(s1, { game: 'palm' });
  assert.equal((await enter(s2, { game: 'palm', friend: aid })).room.id, publicRoom.room.id);
  const disconnected = event(s1, 'disconnect');
  await a.req('/auth/logout', {});
  await disconnected;
  assert.equal(s1.connected, false);
});

test('SQLite data survives reopening a store', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'lxr-'));
  try {
    const path = join(tmp, 'game.sqlite');
    const store = new Store(path);
    const user = store.guest();
    store.transact(user, 10, true);
    store.play(user, 'sky');
    store.db.close();
    const db = new Store(path);
    assert.equal(db.recent(user)[0], 'sky');
    assert.ok(db.inventory(user).includes(10));
    db.db.close();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('personal runs survive leaving, and restarting clears saved milestones', async (t) => {
  const { client } = await setup(t);
  const a = client();
  const id = (await a.state()).me.id;
  const socket = await a.socket();
  await enter(socket, { game: 'pets' });
  const moving = setInterval(() => socket.emit('input', { x: 0, z: -1, action: false, jump: false }), 60);
  try {
    await event<Snapshot>(socket, 'snapshot', (s) => s.players.some((p) => p.id === id && p.score === 1));
  } finally {
    clearInterval(moving);
  }
  socket.emit('leave');
  assert.equal((await a.state()).games.find((g) => g.id === 'pets')?.resumable, true);
  const resumed = await enter(socket, { game: 'pets' });
  assert.equal(resumed.snapshot.players.find((p) => p.id === id)?.score, 1);
  socket.emit('reset', true);
  await event<Snapshot>(socket, 'snapshot', (s) => s.players.some((p) => p.id === id && p.score === 0));
  const game = (await a.state()).games.find((g) => g.id === 'pets');
  assert.equal(game?.resumable, false);
  assert.equal(game?.best, 1);
});

test('cover capture accepts browser WebP layouts but rejects other data', () => {
  const riff = (tag: string, body: Buffer) => {
    const head = Buffer.alloc(20);
    head.write('RIFF', 0, 'latin1');
    head.writeUInt32LE(12 + body.length, 4);
    head.write('WEBP', 8, 'latin1');
    head.write(tag, 12, 'latin1');
    head.writeUInt32LE(body.length, 16);
    return Buffer.concat([head, body]);
  };
  const url = (b: Buffer) => 'data:image/webp;base64,' + b.toString('base64');
  const extended = riff('VP8X', Buffer.concat([Buffer.from([0, 0, 0, 0]), Buffer.alloc(10)]));
  // 800 × 450, stored as 24-bit little-endian minus one.
  extended[24] = 0x1f;
  extended[25] = 0x03;
  extended[27] = 0xc1;
  extended[28] = 0x01;
  assert.ok(capture(url(extended)).equals(extended));
  assert.ok(capture(url(riff('VP8L', Buffer.alloc(16, 1)))).length > 20);
  const lossy = Buffer.alloc(64);
  lossy.write('RIFF', 0, 'latin1');
  lossy.writeUInt32LE(56, 4);
  lossy.write('WEBP', 8, 'latin1');
  lossy.write('VP8 ', 12, 'latin1');
  lossy.writeUInt32LE(44, 16);
  lossy[23] = 0x9d;
  lossy[24] = 0x01;
  lossy[25] = 0x2a;
  lossy.writeUInt16LE(640, 26);
  lossy.writeUInt16LE(360, 28);
  assert.ok(capture(url(lossy)).equals(lossy));
  assert.throws(() => capture('data:image/png;base64,AAAA'), /valid WebP/);
  const empty = Buffer.from(extended);
  empty[24] = empty[25] = empty[26] = 0;
  assert.throws(() => capture(url(empty)), /valid WebP/);
});

test('resumable runs are advertised only for the game that saved them', () => {
  const store = new Store(':memory:');
  try {
    const user = store.all<{ id: number }>('SELECT id FROM users ORDER BY id LIMIT 1')[0].id;
    store.play(user, 'sky');
    store.play(user, 'dragon');
    store.checkpoint(user, 'sky', { checkpoint: '', score: 2, collected: [], speed: 0, seconds: 4 });
    assert.deepEqual(
      store
        .games(user)
        .filter((g) => g.resumable)
        .map((g) => g.id),
      ['sky'],
    );
    store.checkpoint(user, 'sky', undefined);
    assert.deepEqual(
      store.games(user).filter((g) => g.resumable),
      [],
    );
  } finally {
    store.db.close();
  }
});

test('matchmaking starts another simulation at capacity and tears down empty rooms', async (t) => {
  const { client } = await setup(t);
  const owner = client();
  await owner.state();
  const sockets = await Promise.all(
    Array.from({ length: 13 }, async () => {
      const c = client();
      await c.state();
      return c.socket();
    }),
  );
  const joined = await Promise.all(sockets.map((s) => enter(s, { game: 'palm' })));
  const ids = new Set(joined.map((r) => r.room.id));
  assert.equal(ids.size, 2);
  const servers = await owner.req<GameServer[]>('/games/palm/servers');
  assert.deepEqual(
    servers.map((s) => s.players.length).sort((a, b) => a - b),
    [1, 12],
  );
  const overflow = joined.findIndex((r) => r.room.id !== 'main-palm');
  assert.match((await enter(sockets[overflow], { game: 'palm', server: 'main-palm' })).error ?? '', /full/);
  sockets[overflow].emit('leave');
  await event<{ game: string; count: number }>(
    sockets[overflow],
    'presenceUpdate',
    (m) => m.game === 'palm' && m.count === 12,
  );
  assert.equal((await owner.req<GameServer[]>('/games/palm/servers')).length, 1);
});

test('packages are verified; stale revisions and unplayable launches are rejected before matchmaking', async (t) => {
  const { client } = await setup(t);
  const a = client();
  await a.state();
  const socket = await a.socket();
  const { unpackPackage } = await import('../shared/package');
  const data = await a.req<import('../shared/package').PackageData>('/games/prism/package');
  assert.equal((await unpackPackage(data, 'prism')).mode, 'fps');
  await assert.rejects(() => unpackPackage({ ...data, payload: '{}' }, 'prism'), /integrity/);
  assert.match((await enter(socket, { game: 'prism', revision: '0'.repeat(64) })).error!, /updated/);
  const result = await enter(socket, { game: 'prism', revision: data.revision });
  assert.ok(result.snapshot);
  assert.equal(result.world, undefined);
  const { id } = await a.req<Project>('/projects', { title: 'Invalid', template: 'Baseplate' });
  const draft = await a.req<Project>('/projects/' + id);
  draft.world.objects = draft.world.objects.filter((o) => o.kind === 'spawn');
  const res = await a.req<{ error: string }>(`/projects/${id}/publish`, draft, 400);
  assert.match(res.error, /spawn/);
  await a.req(`/games/${id}/package`, undefined, 404);
});
test('private versions, progress migration, restores and badge reads are scoped to each account', async (t) => {
  const { client, store } = await setup(t);
  const a = client(),
    b = client();
  const aid = (await a.state()).me.id;
  await b.state();
  const { id } = await a.req<Project>('/projects', { title: 'My map', template: 'Coin Hunt' });
  const path = '/projects/' + id;
  const draft = await a.req<Project>(path);
  draft.world.objects.find((o) => o.kind === 'spawn')!.script = 'on spawn\naward Explorer';
  const image = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  await a.req(path + '/publish', { ...draft, image, access: 'Private' });
  await b.req('/games/' + id + '/package', undefined, 404);
  assert.ok((await enter(await b.socket(), { game: id })).error);
  const socket = await a.socket();
  assert.ok((await enter(socket, { game: id })).snapshot);
  socket.emit('leave');
  assert.equal((await a.req<unknown[]>(`/games/${id}/badges`)).length, 1);
  const coin = draft.world.objects.find((o) => o.kind === 'coin')!;
  store.checkpoint(aid, id, { checkpoint: '', score: 1, collected: [coin.id], speed: 9, seconds: 5 });
  await a.req(path + '/publish', { ...draft, title: 'Revision two', image, notes: 'Second version' });
  assert.equal(store.resume(aid, id)?.score, 1);
  assert.equal((await a.req<unknown[]>(path + '/history')).length, 2);
  await b.req(path + '/history', undefined, 404);
  assert.deepEqual(await b.req(`/games/${id}/badges`), []);
  await a.req(path + '/restore/1', {});
  assert.equal((await a.req<Project>(path)).title, 'My map');
  assert.equal((await b.state()).games.find((g) => g.id === id)?.title, 'Revision two');
});

test('party acceptance, access, chat isolation, reconnection and disband use server membership', async (t) => {
  const { client } = await setup(t);
  const a = client(),
    b = client(),
    c = client();
  const aid = (await a.state()).me.id,
    bid = (await b.state()).me.id;
  await c.state();
  await a.req(`/social/${bid}`, { action: 'request' });
  await b.req(`/social/${aid}`, { action: 'accept' });
  await a.req('/party', { action: 'create' });
  await a.req('/party', { action: 'invite', other: bid });
  const party = (await b.state()).party.invites[0].id;
  await c.req('/party', { action: 'accept', party }, 400);
  await b.req('/party', { action: 'accept', party });
  await b.req('/party', { action: 'start', game: 'pets' }, 403);
  await a.req('/party', { action: 'start', game: 'pets' });
  const server = (await b.state()).party.current!.server;
  const details = { game: 'pets', server };
  const x = await a.socket(),
    y = await b.socket();
  assert.ok((await enter(await c.socket(), details)).error);
  await enter(x, details);
  assert.equal((await enter(y, details)).room.players.length, 2);
  y.close();
  const z = await b.socket();
  assert.equal((await enter(z, details)).room.id, server);
  const ended = event(z, 'ended');
  await a.req('/party', { action: 'leave' });
  await ended;
  assert.ok((await enter(z, details)).error);
});
test('official worlds are credited to LXR and prompts generate real drafts', async (t) => {
  const { client, store } = await setup(t);
  const a = client();
  const state = await a.state();
  assert.ok(state.games.length >= 11);
  assert.ok(
    state.games.every((g) => g.author === 'LXR'),
    'official worlds credit LXR',
  );
  assert.ok(!state.friends.some((f) => f.role === 'guide'), 'guides are not friends');
  // Every built-in world is owned by the platform account, not a guide.
  const guides = store.all<{ id: number }>("SELECT id FROM users WHERE role='guide'");
  assert.ok(guides.length > 0);
  assert.ok(state.games.every((g) => !guides.some((x) => x.id === g.owner)));
  const generated = await a.req<{
    title: string;
    category: string;
    theme: string;
    mode: string;
    parts: number;
    world: { objects: unknown[] };
  }>('/projects/generate', { prompt: 'a neon race track at night with 10 gates' });
  assert.equal(generated.mode, 'race');
  // Race worlds use the stadium palette so gates read clearly.
  assert.equal(generated.theme, 'Stadium');
  assert.ok(generated.parts > 8);
  const { id } = await a.req<{ id: string }>('/projects', {
    prompt: 'a lava dragon battle arena',
    title: 'ignored',
  });
  const draft = await a.req<{ world: { mode: string; theme: string; objects: unknown[] }; title: string }>(
    '/projects/' + id,
  );
  assert.equal(draft.world.mode, 'arena');
  assert.equal(draft.world.theme, 'Volcano');
  assert.equal(draft.title, 'Lava Dragon Battle Arena');
  await a.req('/projects/generate', { prompt: 'x' }, 400);
});
test('a dropped player keeps their seat and rejoins the same room', async (t) => {
  const { client, base } = await setup(t);
  const a = client(),
    b = client();
  await a.state();
  await b.state();
  const details = { game: 'drift' };
  const x = await a.socket(),
    y = await b.socket();
  const first = await enter(x, details);
  const seen = await enter(y, details);
  // Rooms seed an AI guide, so compare against the room's own baseline.
  const both = seen.room.players.length;
  assert.equal(both, first.room.players.length + 1);
  // A spectator sees the roster shrink only after the grace window, never
  // instantly, so a blip does not read as someone leaving forever.
  const left = new Promise<number>((ok) => y.on('roster', (r) => r.length < both && ok(r.length)));
  x.disconnect();
  const during = await Promise.race([
    left.then((n) => n),
    new Promise((ok) => setTimeout(() => ok(-1), 1500)),
  ]);
  assert.equal(during, -1, 'seat held through the drop');
  // Reconnecting lands in the same room and keeps the run's progress record.
  // A fresh session is required because the harness closes the old cookie
  // holder; the seat itself is what must survive.
  await a.state();
  const back = await a.socket();
  const resumed = await enter(back, details);
  assert.equal(resumed.room.id, first.room.id);
  assert.equal(resumed.room.players.length, both);
  assert.ok(base);
});
test('friend DMs and privacy are enforced server-side; blocks prevent renewed contact', async (t) => {
  const { client, store } = await setup(t);
  const a = client(),
    b = client(),
    c = client();
  const aid = (await a.state()).me.id,
    bid = (await b.state()).me.id;
  await c.state();
  await a.req(`/social/${bid}`, { action: 'request' });
  await b.req(`/social/${aid}`, { action: 'accept' });
  await a.req('/messages/' + bid, { text: 'See you in the game' });
  assert.equal((await b.req<{ text: string }[]>('/messages/' + aid))[0].text, 'See you in the game');
  await c.req('/messages/' + bid, undefined, 403);
  await b.req('/preferences', { allowMessages: false, showActivity: false });
  await a.req('/messages/' + bid, { text: 'test' }, 403);
  await a.req('/safety/' + bid, { action: 'report', reason: 'Review' });
  assert.ok(store.one('SELECT 1 FROM reports WHERE reporter=?', aid));
  await b.req('/safety/' + aid, { action: 'block' });
  assert.equal((await b.state()).blocked[0].id, aid);
  await a.req(`/social/${bid}`, { action: 'request' }, 403);
  await a.req('/messages/' + bid, undefined, 403);
});
test('asset scanning, ownership, wallet totals, rating constraints and reward idempotence', async (t) => {
  const { client, store } = await setup(t);
  const seller = client(),
    buyer = client();
  await seller.state();
  const user = (await buyer.state()).me.id;
  const fields = { name: 'Sunrise', price: 180 };
  for (const asset of [
    { kind: 'Audio', notes: [9999999] },
    { kind: 'Material', color: '#ffee11', surface: { url: 'x' } },
    { kind: 'Model', vertices: [1] },
    { kind: 'Environment', parts: [{ script: 'message no' }] },
  ])
    await seller.req('/assets', { ...fields, asset }, 400);
  const { id } = await seller.req<{ id: number }>('/assets', {
    ...fields,
    asset: { kind: 'Audio', notes: [300, 400, 500] },
  });
  await buyer.req(`/items/${id}/rating`, { score: 3 }, 403);
  await buyer.req(`/items/${id}/buy`, {});
  await buyer.req(`/items/${id}/rating`, { score: 5 });
  assert.equal((await buyer.req<{ rating: number }[]>('/assets?owned=1&q=Sun'))[0].rating, 5);
  assert.equal((await buyer.state()).balance.credits, 820);
  assert.equal((await seller.state()).balance.credits, 1180);
  assert.ok(store.reward(user));
  assert.ok(!store.reward(user));
  await buyer.req(`/items/${id}/refund`, {});
  assert.equal((await buyer.state()).balance.credits, 1025);
  assert.equal((await seller.state()).balance.credits, 1000);
  assert.deepEqual(await buyer.req('/assets?owned=1'), []);
});

// A preview proxy can strip Set-Cookie, and a browser can refuse to return a
// SameSite cookie from an embedded frame. The page then looks signed in — /state
// answers and the socket connects on its ticket — while the game package 401s.
// A session must survive that, or the player cannot join a single game.
test('a browser that cannot keep the cookie can still load a game package', async (t) => {
  const { base } = await setup(t);
  const first = await fetch(base + '/api/state', { headers: { origin: base } });
  assert.equal(first.status, 200);
  const token = first.headers.get('x-lxr-session');
  assert.ok(token, 'the session must be handed back in a response header');
  const me = (await first.json()) as { me: { id: number } };
  // No cookie at all from here on: only the header token proves the session.
  const pack = await fetch(base + '/api/games/aura/package', {
    headers: { origin: base, 'x-lxr-session': token },
  });
  assert.equal(pack.status, 200);
  // And the token keeps the same identity instead of minting a new guest.
  const state = await fetch(base + '/api/state', { headers: { origin: base, 'x-lxr-session': token } });
  assert.equal(((await state.json()) as { me: { id: number } }).me.id, me.me.id);
});

// Reading a game package is what the page does after the socket has already let
// the player into the room; it must never be the one request that is refused.
test('a game package is readable before any session exists', async (t) => {
  const { base } = await setup(t);
  const pack = await fetch(base + '/api/games/aura/package', { headers: { origin: base } });
  assert.equal(pack.status, 200);
});

// Every world is built on a small footprint, and players cross it in seconds.
// Ground is scaled up, but course geometry must keep the distances it was tuned
// at, or levels stop being completable.
test('worlds open up their ground without moving the course', async () => {
  const { worldFactories, makeTemplate } = await import('../shared/worlds');
  // Worlds that have a field to stand on: it is now several times larger.
  for (const name of ['aura', 'drift', 'palm'] as const) {
    const world = worldFactories[name]();
    const ground = world.objects.filter((o) => o.kind === 'terrain' && o.w >= 90);
    assert.ok(ground.length > 0, `${name} should have a wide main ground`);
  }
  // A parkour course is all ledges, so it keeps its exact jump distances and
  // does not get quietly rescaled into something unplayable.
  const sky = worldFactories.sky();
  const ledges = sky.objects.filter((o) => o.kind === 'terrain');
  assert.ok(ledges.length > 0);
  for (const ledge of ledges) assert.ok(ledge.w < 20, 'parkour ledges keep their tuned size');
  // Templates go through the same builder as the games.
  assert.ok(makeTemplate('Coin Hunt').objects.some((o) => o.kind === 'terrain' && o.w >= 90));
});

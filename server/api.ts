import { assets } from './assets';
import { safety } from './safety';
import { updateParty } from './party';
import { visibility } from '../shared/types';
import { capture, migrateProgress } from './releases';
import { published } from './packages';
import { preflight } from '../shared/package';
import { presets } from '../shared/preferences';
import express, { type ErrorRequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { styles, type Item, type Project, type RelationAction } from '../shared/types';
import { makeTemplate, templates } from '../shared/worlds';
import { generateWorld } from '../shared/builder';
import { Store, Failure, check, token } from './store';
import { hashPassword, Limits, sameOrigin, session, signIn, ticket, verifyPassword } from './security';
import { avatarSchema, credentials, itemSchema, password, projectSchema, text } from './validation';
import type { Rooms } from './rooms';

const numeric = z.coerce.number().int().positive();
const draftFields =
  "d.id,d.title,d.description,d.category,d.updated,g.visible>0 AS published,COALESCE((SELECT MAX(version) FROM releases WHERE game=d.id),0) AS version,COALESCE((SELECT access FROM releases WHERE game=d.id ORDER BY version DESC LIMIT 1),'Public') AS access,COALESCE(g.cover,'') AS cover";
export function api(store: Store, rooms: Rooms) {
  const app = express.Router();
  const limits = new Limits();
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    const s = session(store, req);
    if (req.method !== 'GET') {
      check(
        sameOrigin(req) && req.headers['x-lxr'] === '1' && req.is('application/json'),
        'Invalid request origin or content type.',
        403,
      );
    }
    // Pages that must work before an account exists. The download page is the
    // first thing a new visitor opens, so a 401 there would be a dead end; and a
    // fresh tab may ask for a socket ticket before /state. In both cases a guest
    // is minted, which keeps the launch working. An existing session is never
    // rotated, because that would invalidate the cookie mid-request.
    // Reading a game package is not an account operation: it is the file the
    // page downloads after the socket has already let the player into the room.
    // Treating it as protected meant a browser that could not return the cookie
    // joined the game and then 401'd on the package, which is the one failure a
    // player cannot work around. It is a guest-readable route like /state.
    const bootstrap = ['/state', '/socket-ticket', '/downloads'];
    const readable = req.method === 'GET' && /^\/games\/[^/]+\/package$/.test(req.path);
    const open = req.method === 'GET' && bootstrap.includes(req.path);
    if (readable) {
      // A proven session keeps its identity; a new visitor gets a guest, so the
      // package is never refused for a reason the player cannot act on.
      if (!s) limits.check('guests:' + req.ip, 100);
      if (!s) signIn(store, req, res, store.guest());
      if (s?.user) req.user = s.user;
    } else if (open) {
      // Only minting a new guest costs budget. A visitor who already holds a
      // session is not creating accounts, and counting them against the same
      // allowance meant a few reloads could lock a legitimate player out with
      // "Too many requests" — which reads as "the game will not load".
      if (!s) limits.check('guests:' + req.ip, 100);
      // The file listing needs no account, so it never mints one.
      if (!s && req.path !== '/downloads') signIn(store, req, res, store.guest());
      if (s?.user) req.user = s.user;
    } else {
      check(s, 'Session expired. Please refresh this page.', 401);
      req.user = s.user;
    }
    // Guests mint a new account on every reload, so keying the per-account limit
    // on the id would create an unbounded budget. Per-account limits matter for
    // members; guests are held to the address-wide budget above.
    if (s?.user) limits.check('user:' + req.user, 300);
    else limits.check('guest-reads:' + req.ip, 600);
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.get('/state', (req, res) => res.json(store.state(req.user)));
  // The download page lists whatever is actually in the release folder, with a
  // hash computed from the file, so it can never advertise a build that is not
  // there or a checksum nobody verified.
  app.get('/downloads', (_req, res) => {
    const dir = resolve(process.env.LXR_OUT ?? 'release');
    if (!existsSync(dir)) return res.json({ files: [] });
    const files = readdirSync(dir)
      .filter((name) => !name.endsWith('.txt') && name !== 'SHA256SUMS')
      .map((name) => {
        const path = dir + '/' + name;
        const info = statSync(path);
        return {
          name,
          size: info.size,
          sha: createHash('sha256').update(readFileSync(path)).digest('hex'),
        };
      })
      .sort((a, b) => b.size - a.size);
    res.json({ files });
  });
  app.get('/socket-ticket', (req, res) => ticket(store, req, res));
  app.post('/auth/:mode', async (req, res) => {
    const old = req.user;
    limits.check('auth:' + req.ip, 30);
    const mode = z.enum(['register', 'login', 'logout']).parse(req.params.mode);
    if (mode === 'logout') {
      signIn(store, req, res, store.guest());
    } else {
      const data = credentials.parse(req.body);
      const account = store.one<{ id: number; password: string }>(
        'SELECT id,password FROM users WHERE username=?',
        data.username,
      );
      if (mode === 'register') {
        check(store.account(old).role === 'guest', 'Log out before creating an account.');
        check(!account, 'That username is already taken.', 409);
        const hash = await hashPassword(data.password);
        store.atomic(() => {
          check(
            !store.one('SELECT id FROM users WHERE username=?', data.username),
            'That username is already taken.',
            409,
          );
          check(
            store.run(
              `UPDATE users SET username=?,display=?,password=?,role='member' WHERE id=? AND role='guest'`,
              data.username,
              data.username,
              hash,
              old,
            ).changes,
            'Account already registered.',
            409,
          );
          store.run('DELETE FROM plays WHERE user=? AND played<0', old);
          store.run("DELETE FROM notices WHERE user=? AND link='/settings'", old);
        });
        signIn(store, req, res, old, true);
      } else {
        const verified = await verifyPassword(data.password, account?.password);
        check(verified && account, 'Invalid username or password.', 401);
        signIn(store, req, res, account.id);
      }
    }
    rooms.revoke(old);
    res.json({ ok: true });
  });
  app.post('/preferences', (req, res) => {
    const changes = z
      .object({
        quality: z.enum(presets),
        fps: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(120)]),
        adaptive: z.boolean(),
        buttons: z.number().min(75).max(150),
        leftHanded: z.boolean(),
        showTouch: z.boolean(),
        sensitivity: z.number().min(0.3).max(3),
        allowMessages: z.boolean(),
        allowInvites: z.boolean(),
        showActivity: z.boolean(),
        gameChat: z.boolean(),
      })
      .partial()
      .strict()
      .parse(req.body);
    store.run(
      'INSERT INTO preferences VALUES(?,?) ON CONFLICT(user) DO UPDATE SET settings=excluded.settings',
      req.user,
      JSON.stringify({ ...store.settings(req.user), ...changes }),
    );
    rooms.preferences(req.user);
    rooms.refresh(req.user);
    res.json({ ok: true });
  });
  app.post('/account', (req, res) => {
    const { display, bio } = z.object({ display: text(30), bio: z.string().trim().max(320) }).parse(req.body);
    store.run('UPDATE users SET display=?,bio=? WHERE id=?', display, bio, req.user);
    res.json({ ok: true });
  });
  app.post('/password', async (req, res) => {
    limits.check('pass:' + req.user, 10);
    const data = z.object({ current: password, password }).parse(req.body);
    const row = store.one<{ password: string }>('SELECT password FROM users WHERE id=?', req.user);
    check(await verifyPassword(data.current, row?.password), 'Incorrect current password.', 401);
    store.run('UPDATE users SET password=? WHERE id=?', await hashPassword(data.password), req.user);
    signIn(store, req, res, req.user, true);
    rooms.revoke(req.user);
    res.json({ ok: true });
  });
  app.post('/avatar', (req, res) => {
    const avatar = avatarSchema.parse(req.body);
    const owned = store.inventory(req.user);
    for (const [key, value] of Object.entries(avatar.outfit)) {
      const item = store.one<Item>('SELECT style FROM items WHERE id=?', value);
      check(
        item && styles[item.style] === key && owned.includes(value),
        'You must own a matching item to wear it.',
        403,
      );
    }
    store.run('UPDATE users SET avatar=? WHERE id=?', JSON.stringify(avatar), req.user);
    res.json({ ok: true });
  });
  app.post('/notices/read', (req, res) => {
    store.run('UPDATE notices SET seen=1 WHERE user=?', req.user);
    res.json({ ok: true });
  });
  safety(app, store, rooms);
  assets(app, store);
  app.post('/party', (req, res) => {
    limits.check('party:' + req.user, 40);
    res.json(updateParty(store, rooms, req.user, req.body));
  });
  app.get('/people', (req, res) => {
    const q = z
      .string()
      .trim()
      .max(60)
      .parse(req.query.q ?? '')
      .replace(/^@/, '');
    res.json(
      store.people(
        `id<>? AND (role<>'guest' OR username=?) AND
      (instr(lower(display),lower(?))>0 OR instr(lower(username),lower(?))>0) ORDER BY username=? DESC,id DESC LIMIT 40`,
        req.user,
        q,
        q,
        q,
        q,
      ),
    );
  });
  app.get('/profiles/:id', (req, res) => {
    const id = numeric.parse(req.params.id);
    const { friends, followers, following } = store.social(id, req.user);
    res.json({
      ...store.account(id),
      recent: id === req.user || store.settings(id).showActivity ? store.recent(id, false) : [],
      friends,
      followers,
      following,
    });
  });
  app.post('/social/:id', (req, res) => {
    limits.check('friend:' + req.user, 60);
    const user = req.user,
      other = numeric.parse(req.params.id);
    check(other !== user, 'Cannot change this relationship.');
    check(!store.blocked(user, other), 'Interaction unavailable.', 403);
    const target = store.account(other);
    const me = store.account(user);
    const action: RelationAction = z
      .enum(['request', 'accept', 'decline', 'cancel', 'remove', 'follow', 'unfollow'])
      .parse(req.body.action);
    const rel = store.friendship(user, other);
    if (action === 'follow') {
      if (store.run('INSERT OR IGNORE INTO follows VALUES (?,?)', user, other).changes)
        store.notice(other, `${me.display} followed you.`, `/profile/${user}`);
    } else if (action === 'unfollow') {
      store.run('DELETE FROM follows WHERE follower=? AND target=?', user, other);
    } else if (action === 'request') {
      check(!rel, 'You already have a connection or request.', 409);
      const guide = target.role === 'guide';
      store.run('INSERT INTO friends VALUES (?,?,?)', user, other, Number(guide));
      if (!guide) store.notice(other, `${me.display} sent you a friend request.`, '/friends?tab=Requests');
    } else if (action === 'accept') {
      check(
        store.run('UPDATE friends SET accepted=1 WHERE sender=? AND recipient=? AND accepted=0', other, user)
          .changes,
        'This request is no longer available.',
      );
      store.notice(other, `${me.display} accepted your friend request.`, `/profile/${user}`);
    } else {
      check(
        rel &&
          (action === 'remove'
            ? rel.accepted
            : !rel.accepted && (action === 'cancel') === (rel.sender === user)),
        'This relationship has changed.',
        409,
      );
      store.run(
        'DELETE FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)',
        user,
        other,
        other,
        user,
      );
    }
    if (action === 'remove') rooms.recheck(user, other);
    rooms.refresh(other);
    res.json({ ok: true });
  });
  app.post('/items', (req, res) => {
    limits.check('create-item:' + req.user, 15);
    const p = itemSchema.parse(req.body);
    const id = store.run(
      'INSERT INTO items (name,style,color,accent,price,creator) VALUES(?,?,?,?,?,?)',
      p.name,
      p.style,
      p.color,
      p.accent,
      p.price,
      req.user,
    ).lastInsertRowid;
    rooms.refresh();
    res.json({ id });
  });
  app.post('/items/:id/:action', (req, res) => {
    const buy = z.enum(['buy', 'refund']).parse(req.params.action) === 'buy';
    const creator = store.transact(req.user, numeric.parse(req.params.id), buy);
    rooms.refresh(creator);
    res.json({ ok: true });
  });
  app.get('/wallet', (req, res) => {
    const entries = store.all(
      `SELECT l.id,l.kind,l.item,i.name,l.amount,l.time,u.display AS other,i.style='asset' AS asset FROM ledger l JOIN users u ON u.id=l.other JOIN items i ON i.id=l.item WHERE l.user=?
      UNION ALL SELECT -id,'reward',0,'Daily finish',amount,time,'LXR',0 FROM rewards WHERE user=? ORDER BY 6 DESC,1 DESC`,
      req.user,
      req.user,
    );
    res.json(entries);
  });
  app.get('/covers/:id', (req, res) => {
    const id = req.params.id;
    check(store.access(req.user, id), 'Image not found.', 404);
    const row = store.one<{ image: Uint8Array }>(
      req.query.icon === '1'
        ? 'SELECT COALESCE(icon,image) image FROM releases WHERE game=? ORDER BY version DESC LIMIT 1'
        : 'SELECT image FROM games WHERE id=?',
      id,
    );
    check(row?.image, 'Image not found.', 404);
    res.type('image/webp').send(Buffer.from(row.image));
  });
  app.param('game', (req, _res, next, game) => {
    check(store.access(req.user, game), 'Experience not found.', 404);
    next();
  });
  app.get('/games/:game/badges', (req, res) =>
    res.json(
      store.all(
        'SELECT badge,created FROM achievements WHERE user=? AND game=? ORDER BY created DESC',
        req.user,
        req.params.game,
      ),
    ),
  );
  app.get('/games/:game/package', (req, res) => res.json(published(store, req.params.game).data));
  app.post('/games/:game/react', (req, res) => {
    const value = z
      .union([
        z.object({ favorite: z.boolean() }),
        z.object({ vote: z.union([z.literal(0), z.literal(1), z.literal(-1)]) }),
      ])
      .parse(req.body);
    const field = 'vote' in value ? 'vote' : 'favorite';
    store.run(
      `INSERT INTO reactions (user,game,${field}) VALUES(?,?,?) ON CONFLICT(user,game) DO UPDATE SET ${field}=excluded.${field}`,
      req.user,
      req.params.game,
      'vote' in value ? value.vote : Number(value.favorite),
    );
    res.json({ ok: true });
  });
  app.get('/games/:game/servers', (req, res) => res.json(rooms.list(req.params.game, req.user)));
  app.post('/games/:game/servers', (req, res) => {
    const { label, friends } = z.object({ label: text(36), friends: z.boolean() }).parse(req.body);
    const count = store.one<{ n: number }>(
      'SELECT COUNT(*) AS n FROM servers WHERE owner=? AND game=?',
      req.user,
      req.params.game,
    );
    check(count && count.n < 10, 'You can have up to 10 servers for this game.');
    const id = 'private-' + token(12),
      invite = token();
    store.run(
      'INSERT INTO servers VALUES(?,?,?,?,?,?)',
      id,
      req.params.game,
      req.user,
      label,
      Number(friends),
      invite,
    );
    res.json({ id, invite });
  });
  app.post('/servers/:id/remove', (req, res) => {
    check(
      store.run(
        "DELETE FROM servers WHERE id=? AND owner=? AND id NOT LIKE 'party-%'",
        req.params.id,
        req.user,
      ).changes,
      'Server not found.',
      404,
    );
    rooms.stop(req.params.id);
    res.json({ ok: true });
  });
  app.get('/projects', (req, res) =>
    res.json(
      store.all(
        `SELECT ${draftFields} FROM drafts d LEFT JOIN games g ON d.id=g.id WHERE d.owner=? ORDER BY d.updated DESC`,
        req.user,
      ),
    ),
  );
  // Turn a plain-language request into a real, editable draft. The generator is
  // local and deterministic, so this needs no external model or network.
  app.post('/projects/generate', (req, res) => {
    limits.check('generate:' + req.user, 20);
    const { prompt } = z.object({ prompt: z.string().trim().min(3).max(300) }).parse(req.body);
    const generated = generateWorld(prompt);
    res.json({
      title: generated.title,
      category: generated.category,
      summary: generated.summary,
      theme: generated.theme,
      mode: generated.mode,
      parts: generated.world.objects.length,
      world: generated.world,
    });
  });
  app.post('/projects', (req, res) => {
    limits.check('project:' + req.user, 30);
    const body = z
      .object({
        title: text(60),
        template: z.enum(templates).optional(),
        prompt: z.string().trim().min(3).max(300).optional(),
      })
      .parse(req.body);
    const id = token(12);
    const generated = body.prompt ? generateWorld(body.prompt) : undefined;
    const world = generated?.world ?? makeTemplate(body.template ?? 'Baseplate');
    const template = body.template;
    const category =
      generated?.category ??
      (template === 'Prism Rush'
        ? 'FPS'
        : template === 'Circuit'
          ? 'Racing'
          : template === 'Baseplate'
            ? 'Social'
            : 'Adventure');
    store.run(
      'INSERT INTO drafts VALUES (?,?,?,?,?,?,?)',
      id,
      req.user,
      generated?.title || body.title,
      '',
      category,
      JSON.stringify(world),
      Date.now(),
    );
    res.json({ id });
  });
  app.param('project', (req, _res, next, id) => {
    check(store.one('SELECT id FROM drafts WHERE id=? AND owner=?', id, req.user), 'Project not found.', 404);
    next();
  });
  app.get('/projects/:project', (req, res) => {
    const p = store.one<Project & { world: string }>(
      `SELECT ${draftFields},d.world FROM drafts d LEFT JOIN games g ON d.id=g.id WHERE d.id=?`,
      req.params.project,
    )!;
    res.json({ ...p, published: !!p.published, world: JSON.parse(p.world) });
  });
  app.get('/projects/:project/history', (req, res) =>
    res.json(
      store.all(
        'SELECT version,title,notes,access,created FROM releases WHERE game=? ORDER BY version DESC',
        req.params.project,
      ),
    ),
  );
  app.post('/projects/:project/restore/:version', (req, res) => {
    const id = req.params.project;
    const row = store.one<{ title: string; category: string; description: string; world: string }>(
      'SELECT title,description,category,world FROM releases WHERE game=? AND version=?',
      id,
      numeric.parse(req.params.version),
    );
    check(row, 'Version not found.', 404);
    store.run(
      'UPDATE drafts SET title=?,description=?,category=?,world=?,updated=? WHERE id=?',
      row.title,
      row.description,
      row.category,
      row.world,
      Date.now(),
      id,
    );
    res.json({ ok: true });
  });
  app.post('/projects/:project/:action', (req, res) => {
    const id = req.params.project;
    const action = z.enum(['save', 'publish', 'unpublish', 'delete']).parse(req.params.action);
    const updated = Date.now();
    if (action === 'delete') {
      store.atomic(() => {
        store.run('DELETE FROM games WHERE id=?', id);
        store.run('DELETE FROM drafts WHERE id=?', id);
      });
    } else if (action === 'unpublish') {
      store.run('UPDATE games SET visible=0 WHERE id=?', id);
    } else {
      const { title, description, category, world } = projectSchema.parse(req.body);
      const payload = JSON.stringify(world);
      check(Buffer.byteLength(payload) <= 600000, 'The world exceeds the 600 KB package limit.');
      if (action === 'publish') {
        const owned = new Set(store.inventory(req.user));
        check(
          world.objects.every((o) => !o.source || owned.has(o.source)),
          'You no longer own a referenced Studio asset.',
          403,
        );
        const problem = preflight(world);
        check(!problem, problem ?? 'Check the scene.');
      }
      store.atomic(() => {
        store.run(
          'UPDATE drafts SET title=?,description=?,category=?,world=?,updated=? WHERE id=?',
          title,
          description,
          category,
          payload,
          updated,
          id,
        );
        if (action === 'publish') {
          const access = z.enum(visibility).default('Public').parse(req.body.access);
          const notes = z.string().trim().max(300).default('').parse(req.body.notes);
          const img = capture(req.body.image),
            icon = req.body.icon ? capture(req.body.icon, 110000) : img;
          migrateProgress(store, id, world);
          store.run(
            `INSERT INTO games (id,owner,title,description,category,world,updated,cover,image) VALUES (?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,category=excluded.category,world=excluded.world,
            updated=excluded.updated,cover=excluded.cover,image=excluded.image`,
            id,
            req.user,
            title,
            description,
            category,
            payload,
            updated,
            `/api/covers/${id}?v=${updated}`,
            img,
          );
          store.run('UPDATE games SET visible=? WHERE id=?', visibility.indexOf(access) + 1, id);
          store.run(
            `INSERT INTO releases(game,version,title,description,category,world,image,icon,access,notes,created)
            SELECT ?,COALESCE(MAX(version),0)+1,?,?,?,?,?,?,?,?,? FROM releases WHERE game=?`,
            id,
            title,
            description,
            category,
            payload,
            img,
            icon,
            access,
            notes,
            updated,
            id,
          );
        }
      });
    }
    if (action !== 'save') {
      rooms.stopGame(id);
      rooms.refresh();
    }
    res.json({
      updated,
      version: store.one<{ n: number }>('SELECT COALESCE(MAX(version),0) n FROM releases WHERE game=?', id)
        ?.n,
    });
  });
  app.use(() => {
    throw new Failure('Not found.', 404);
  });
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof Failure) return res.status(err.status).json({ error: err.message });
    if (err instanceof z.ZodError)
      return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid input.' });
    if (err.status === 400 || err.status === 413)
      return res.status(err.status).json({ error: 'Invalid or oversized request.' });
    console.error(err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  };
  app.use(errors);
  return app;
}

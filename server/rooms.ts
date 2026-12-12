import { emotes } from '../shared/types';
import { published } from './packages';
import type { Server as HTTPServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { guides } from '../shared/catalog';
import { SimulationPool, type Action } from './pool';
import type { GameServer, Person, Presence, SessionInfo, Snapshot, World } from '../shared/types';
import { check, Failure, Store, token } from './store';
import { authenticate, Limits, sameOrigin, session } from './security';

const CAPACITY = 12;
const requestSchema = z.object({
  game: z.string().max(50),
  revision: z.string().length(64).optional(),
  server: z.string().max(80).optional(),
  invite: z.string().max(80).optional(),
  friend: z.number().int().optional(),
});
const keys = z.object({
  x: z.number().min(-1).max(1),
  z: z.number().min(-1).max(1),
  jump: z.boolean(),
  emote: z.enum(emotes).optional(),
  action: z.boolean(),
  look: z.number().min(-Math.PI).max(Math.PI).optional(),
  tilt: z.number().min(-1.48).max(1.48).optional(),
});
// A player who drops gets this long to come back into the same seat before the
// room announces their departure. Long enough for a blip, short enough that a
// closed tab frees the room quickly.
const GRACE = 12000;
type PrivateRow = { id: string; owner: number; game: string; label: string; friends: number; invite: string };
type Acknowledge = (result: (Omit<SessionInfo, 'world'> & { world?: World }) | { error: string }) => void;
type Member = {
  socket: Socket;
  person: Person;
  window: number;
  inputs: number;
  best: number;
  rewarded?: boolean;
  progress: string;
  ack?: Acknowledge;
  downloaded: boolean;
};

// A world only ticks while it has human participants. Every room owns its own
// clock, physics, roster and replication group; inputs never contain positions.
class Room {
  members = new Map<number, Member>();
  guide?: Person;
  world: World;
  listed: boolean;
  send!: (action: Action) => void;
  constructor(
    public id: string,
    public game: string,
    public label: string,
    public privateRow: PrivateRow | undefined,
    store: Store,
  ) {
    const row = store.one<{ visible: number }>('SELECT visible FROM games WHERE id=? AND visible>0', game);
    check(row, 'This experience is not available.', 404);
    this.listed = row.visible === 1;
    this.world = published(store, game).world;
    const idx = guides.findIndex((g) => g.game === game);
    if (idx !== -1 && id === `main-${game}`) {
      this.guide = store.account(idx + 1);
    }
  }
  get roster() {
    return [...(this.guide ? [this.guide] : []), ...[...this.members.values()].map((m) => m.person)];
  }
  get full() {
    return this.members.size >= (this.world.capacity ?? CAPACITY) - (this.guide ? 1 : 0);
  }
}

export class Rooms {
  io: Server;
  private rooms = new Map<string, Room>();
  private playing = new Map<number, Room>();
  private sockets = new Map<number, Set<Socket>>();
  private grace = new Map<number, NodeJS.Timeout>();
  private limits = new Limits();
  private pool = new SimulationPool();
  private counts = new Map<string, number>();
  private interval: NodeJS.Timeout;
  constructor(
    http: HTTPServer,
    private store: Store,
    localOnly = false,
  ) {
    this.io = new Server(http, {
      serveClient: false,
      maxHttpBufferSize: 4096,
      allowRequest: (req, cb) =>
        cb(
          null,
          sameOrigin(req) && (!localOnly || /^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host ?? '')),
        ),
    });
    this.io.use((socket, next) => {
      const given = (socket.handshake.auth as { ticket?: unknown })?.ticket;
      const s = authenticate(store, socket.request, typeof given === 'string' ? given : undefined);
      if (!s) return next(new Error('Session expired. Reload to continue.'));
      socket.data.user = s.user;
      socket.data.expires = s.expires;
      next();
    });
    this.io.on('connection', (s) => this.connect(s));
    this.interval = setInterval(() => {
      const now = Date.now();
      for (const s of this.io.sockets.sockets.values()) if (s.data.expires <= now) s.disconnect(true);
    }, 30000);
    this.interval.unref();
  }
  close() {
    clearInterval(this.interval);
    for (const timer of this.grace.values()) clearTimeout(timer);
    this.grace.clear();
    this.io.close();
    this.pool.close();
  }
  refresh(user?: number) {
    if (user === undefined) this.io.emit('refresh');
    else this.io.to(`user:${user}`).emit('refresh');
  }
  revoke(user: number) {
    // A ticket-authenticated socket legitimately has no cookie, so only cut
    // connections whose cookie is present and no longer valid.
    for (const s of this.sockets.get(user) ?? [])
      if (s.request.headers.cookie?.includes('lxr_session') && !session(this.store, s.request))
        s.disconnect(true);
  }
  private status(id: number) {
    if (!this.sockets.has(id) || !this.store.settings(id).showActivity) return null;
    const room = this.playing.get(id);
    return room && room.listed && !room.privateRow ? room.game : '';
  }
  private presence(): Presence {
    const online: Record<number, string> = {};
    guides.forEach((g, i) => {
      online[i + 1] = g.game;
    });
    for (const id of this.sockets.keys()) {
      const status = this.status(id);
      if (status !== null) online[id] = status;
    }
    return { online, counts: Object.fromEntries(this.counts) };
  }
  preferences(user: number) {
    this.updatePresence(user);
  }
  recheck(a: number, b: number) {
    for (const user of [a, b]) {
      const r = this.playing.get(user);
      if (!r) continue;
      if (
        !this.store.access(user, r.game) ||
        (r.privateRow &&
          user !== r.privateRow.owner &&
          (this.store.blocked(user, r.privateRow.owner) ||
            (r.privateRow.friends && !this.allowed(user, r.privateRow))))
      )
        this.eject(user, r.id);
    }
  }
  private updatePresence(user: number, room?: Room, delta = 0) {
    const game = room?.game;
    const count = game ? (this.counts.get(game) ?? 0) + delta : undefined;
    if (game) {
      if (count) this.counts.set(game, count);
      else this.counts.delete(game);
    }
    this.io.emit('presenceUpdate', { user, status: this.status(user), game, count });
  }
  private describe(id: string, user: number, priv?: PrivateRow): GameServer {
    const room = this.rooms.get(id);
    const players = room?.roster ?? [];
    if (!priv && !room) {
      const index = guides.findIndex((g) => `main-${g.game}` === id);
      if (index >= 0) players.push(this.store.account(index + 1));
    }
    return {
      id,
      label: priv?.label ?? room?.label ?? 'Public server',
      capacity: (room?.world ?? published(this.store, priv?.game ?? id.slice(5)).world).capacity ?? CAPACITY,
      players,
      private: !!priv,
      ...(priv
        ? {
            owner: priv.owner,
            friendsAllowed: !!priv.friends,
            ...(user === priv.owner && !priv.id.startsWith('party-') ? { invite: priv.invite } : {}),
          }
        : {}),
    };
  }
  private allowed(user: number, row: PrivateRow) {
    if (row.id.startsWith('party-'))
      return !!this.store.one(
        'SELECT 1 FROM parties p JOIN partyMembers m ON m.party=p.id WHERE p.server=? AND m.user=? AND m.accepted=1',
        row.id,
        user,
      );
    if (this.store.blocked(row.owner, user)) return false;
    return row.owner === user || !!(row.friends && this.store.friendship(user, row.owner)?.accepted);
  }
  list(game: string, user: number) {
    const servers = [this.describe(`main-${game}`, user)];
    for (const r of this.rooms.values())
      if (r.game === game && !r.privateRow && r.id !== `main-${game}`)
        servers.push(this.describe(r.id, user));
    const priv = this.store.all<PrivateRow>('SELECT * FROM servers WHERE game=?', game);
    for (const row of priv) if (this.allowed(user, row)) servers.push(this.describe(row.id, user, row));
    return servers;
  }
  eject(user: number, server: string) {
    const r = this.playing.get(user);
    if (r?.id === server) {
      const socket = r.members.get(user)?.socket;
      if (socket) {
        socket.emit('ended', 'Your membership changed.');
        this.leave(socket);
      }
    }
  }
  stop(id: string) {
    const room = this.rooms.get(id);
    if (!room) return;
    for (const m of room.members.values()) {
      m.socket.emit('ended', 'The server closed. Rejoin to start a new session.');
      this.leave(m.socket);
    }
  }
  stopGame(game: string) {
    for (const r of this.rooms.values()) if (r.game === game) this.stop(r.id);
  }
  private frame(room: Room, snapshot: Snapshot) {
    this.io.to(room.id).volatile.emit('snapshot', snapshot);
    for (const p of snapshot.players) {
      const m = room.members.get(p.id);
      if (!m) continue;
      if (m.ack) {
        m.ack({
          room: this.describe(room.id, p.id, room.privateRow),
          world: m.downloaded ? undefined : room.world,
          snapshot,
        });
        m.ack = undefined;
      }
      // Persist personal milestones, not continuous positions or competitive rounds.
      if (['parkour', 'collect', 'escape', 'fps', 'tps'].includes(room.world.mode)) {
        const { checkpoint, score, collected, speed, seconds } = p;
        const key =
          !p.finished && (checkpoint || collected.length) ? `${checkpoint}:${collected.length}` : '';
        if (key !== m.progress) {
          m.progress = key;
          this.store.checkpoint(
            p.id,
            room.game,
            key ? { checkpoint, score, collected, speed, seconds } : undefined,
          );
        }
      }
      if (p.finished && !m.rewarded) {
        m.rewarded = true;
        if (this.store.reward(p.id)) this.refresh(p.id);
      }
      if (p.score > m.best) {
        m.best = p.score;
        this.store.run('UPDATE plays SET best=MAX(best,?) WHERE user=? AND game=?', m.best, p.id, room.game);
      }
    }
  }
  private leave(socket: Socket) {
    const id = socket.data.user as number;
    const room = this.playing.get(id);
    if (!room || room.members.get(id)?.socket !== socket) return;
    room.members.get(id)?.ack?.({ error: 'Session ended.' });
    socket.leave(room.id);
    room.members.delete(id);
    room.send({ type: 'leave', id });
    this.playing.delete(id);
    this.io.to(room.id).emit('roster', room.roster);
    if (!room.members.size) {
      this.rooms.delete(room.id);
      room.send({ type: 'close' });
    }
    this.updatePresence(id, room, -1);
  }
  private join(socket: Socket, raw: unknown, ack: Acknowledge) {
    const user = socket.data.user as number;
    // 40 joins a minute is plenty for hopping between games, and a legitimate
    // page never comes close. The message names the action so a stuck client
    // reads as a retry, not a mysterious global block.
    this.limits.check(`join:${user}`, 40, 60_000, 'Too many joins. Wait a moment, then try again.');
    const { game, server, invite, friend, revision } = requestSchema.parse(raw);
    check(this.store.access(user, game), 'Experience unavailable.', 404);
    const pkg = published(this.store, game);
    check(!revision || revision === pkg.data.revision, 'This experience just updated. Please retry.');
    let id = server;
    if (friend) {
      check(
        this.store.settings(friend).showActivity && this.store.friendship(user, friend)?.accepted,
        'You must be friends to join this player.',
      );
      const room = this.playing.get(friend);
      if (guides[friend - 1]?.game === game) id = `main-${game}`;
      else {
        check(room?.game === game, 'Your friend has left this game.');
        id = room.id;
      }
    }
    let priv: PrivateRow | undefined;
    if (invite) {
      priv = this.store.one<PrivateRow>('SELECT * FROM servers WHERE game=? AND invite=?', game, invite);
      check(
        priv && !this.store.blocked(user, priv.owner) && !priv.id.startsWith('party-'),
        'This invitation is no longer valid.',
      );
      id = priv.id;
    } else if (id && id !== `main-${game}`) {
      priv = this.store.one<PrivateRow>('SELECT * FROM servers WHERE id=? AND game=?', id, game);
      if (priv) check(this.allowed(user, priv), 'An invitation is required for this server.', 403);
      else {
        const room = this.rooms.get(id);
        check(room && room.game === game && !room.privateRow, 'This server has closed.');
      }
    }
    if (!id) {
      id = `main-${game}`;
      if (this.rooms.get(id)?.full)
        id =
          [...this.rooms.values()].find((r) => r.game === game && !r.full && !r.privateRow)?.id ??
          `public-${token(8)}`;
    }
    const waited = this.grace.get(user);
    if (waited) {
      clearTimeout(waited);
      this.grace.delete(user);
    }
    const current = this.playing.get(user);
    // Coming back from a drop should land in the room that kept the seat, not
    // whichever room the generic lookup would pick.
    if (!server && !invite && current && current.game === game) id = current.id;
    check(!this.rooms.get(id)?.full || current?.id === id, 'This server is full.');
    let seat: Member | undefined;
    if (current && current.id === id) {
      const held = current.members.get(user)!;
      const previous = held.socket;
      if (previous === socket) seat = held;
      else if (!previous.connected) {
        // The old socket is gone but its seat was held: keep progress and just
        // swap in the new connection.
        held.socket = socket;
        seat = held;
      } else {
        previous.emit('ended', 'You joined from another tab.');
        this.leave(previous);
      }
    } else if (current) {
      const previous = current.members.get(user)!.socket;
      if (previous !== socket) previous.emit('ended', 'You joined from another tab.');
      this.leave(previous);
    }
    let room = this.rooms.get(id);
    if (!room) {
      room = new Room(id, game, priv?.label ?? 'Public server', priv, this.store);
      const created = room;
      room.send = this.pool.open(room.world, room.guide?.id, {
        frame: (snapshot) => this.frame(created, snapshot),
        badge: (id, name) => {
          if (!created.members.has(id)) return;
          if (
            this.store.run('INSERT OR IGNORE INTO achievements VALUES(?,?,?,?)', id, game, name, Date.now())
              .changes
          ) {
            this.store.notice(id, 'Achievement unlocked: ' + name, '/games/' + game);
            this.refresh(id);
          }
        },
        failed: () => this.stop(created.id),
      });
      this.rooms.set(id, room);
    }
    this.store.play(user, game);
    room.members.set(user, {
      ...seat,
      socket,
      person: this.store.account(user),
      window: Date.now(),
      inputs: 0,
      best: seat?.best ?? 0,
      progress: seat?.progress ?? '',
      downloaded: !!revision || !!seat?.downloaded,
      ack,
    });
    this.playing.set(user, room);
    room.send({ type: 'join', id: user, resume: this.store.resume(user, game) });
    socket.join(id);
    this.io.to(id).emit('roster', room.roster);
    this.updatePresence(user, room, 1);
  }
  private connect(s: Socket) {
    const id = s.data.user as number;
    if (!this.sockets.has(id)) this.sockets.set(id, new Set());
    this.sockets.get(id)!.add(s);
    s.join(`user:${id}`);
    s.emit('presence', this.presence());
    this.updatePresence(id);
    const playing = () => {
      const room = this.playing.get(id);
      return room?.members.get(id)?.socket === s ? room : undefined;
    };
    s.on('join', (data, ack) => {
      if (typeof ack !== 'function') return;
      try {
        this.join(s, data, ack);
      } catch (e) {
        ack({ error: e instanceof Failure ? e.message : 'Unable to join this server.' });
      }
    });
    s.on('input', (raw) => {
      const room = playing();
      if (!room) return;
      const member = room.members.get(id)!;
      if (Date.now() - member.window >= 1000) {
        member.window = Date.now();
        member.inputs = 0;
      }
      if (++member.inputs > 75) return;
      const value = keys.safeParse(raw);
      if (!value.success) return;
      room.send({ type: 'input', id, keys: value.data });
    });
    s.on('reset', (restart) => {
      const room = playing();
      if (!room) return;
      try {
        this.limits.check(`reset:${id}`, 8, 3000);
      } catch {
        return;
      }
      room.send({ type: 'reset', id, restart: restart === true });
    });
    s.on('chat', (raw) => {
      const room = playing();
      if (!room || room.world.chat === false || typeof raw !== 'string') return;
      const text = raw
        .replace(/[\p{Cc}\p{Cf}]/gu, '')
        .trim()
        .slice(0, 200);
      if (!text) return;
      try {
        this.limits.check(`chat:${id}`, 6, 5000);
      } catch {
        s.emit('chat', { from: 0, name: 'LXR', text: 'Please slow down.' });
        return;
      }
      if (!this.store.settings(id).gameChat) return;
      const message = { from: id, name: room.members.get(id)!.person.display, text };
      for (const [target, m] of room.members)
        if (this.store.settings(target).gameChat && !this.store.blocked(id, target))
          m.socket.emit('chat', message);
    });
    s.on('leave', () => this.leave(s));
    s.on('disconnect', () => {
      // Keep the seat for a moment so a network blip or a restart rejoins the
      // same room instead of telling everyone the player left.
      const room = this.playing.get(id);
      if (room?.members.get(id)?.socket === s) {
        clearTimeout(this.grace.get(id));
        const timer = setTimeout(() => {
          this.grace.delete(id);
          // Only release the seat if this very socket is still the seated one.
          if (this.playing.get(id)?.members.get(id)?.socket === s) this.leave(s);
        }, GRACE);
        timer.unref();
        this.grace.set(id, timer);
      }
      const sockets = this.sockets.get(id);
      sockets?.delete(s);
      if (!sockets?.size) {
        this.sockets.delete(id);
        this.updatePresence(id);
      }
    });
  }
}

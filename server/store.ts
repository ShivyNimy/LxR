import { partyState, partyTables } from './party-state';
import { defaultPreferences } from '../shared/preferences';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { demoPeople, demos, guides, launch, official, stock } from '../shared/catalog';
import { worldFactories } from '../shared/worlds';
import {
  defaultAvatar,
  visibility,
  type Account,
  type Item,
  type Game,
  type SavedRun,
  type Notice,
  type Person,
  type Social,
  type State,
} from '../shared/types';

export class Failure extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(condition: unknown, message: string, status?: number): asserts condition {
  if (!condition) throw new Failure(message, status);
}
export const token = (bytes = 24) => randomBytes(bytes).toString('base64url');

const schema = `
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('guide','guest','member','official','demo')),
  password TEXT, avatar TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', joined INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS preferences(user INTEGER PRIMARY KEY REFERENCES users(id), settings TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  hash TEXT PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(user);
CREATE TABLE IF NOT EXISTS friends(
  sender INTEGER NOT NULL REFERENCES users(id), recipient INTEGER NOT NULL REFERENCES users(id),
  accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sender,recipient), CHECK(sender<>recipient)
);
CREATE INDEX IF NOT EXISTS recipients ON friends(recipient);
CREATE TABLE IF NOT EXISTS follows(
  follower INTEGER NOT NULL REFERENCES users(id), target INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY(follower,target), CHECK(follower<>target)
);
CREATE INDEX IF NOT EXISTS targets ON follows(target);
CREATE TABLE IF NOT EXISTS blocks(user INTEGER NOT NULL REFERENCES users(id),target INTEGER NOT NULL REFERENCES users(id),PRIMARY KEY(user,target));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,sender INTEGER NOT NULL REFERENCES users(id),recipient INTEGER NOT NULL REFERENCES users(id),text TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS threads ON messages(sender,recipient,id);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY,reporter INTEGER NOT NULL REFERENCES users(id),target INTEGER NOT NULL REFERENCES users(id),reason TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notices(
  id INTEGER PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), text TEXT NOT NULL,
  link TEXT NOT NULL, time INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notice_user ON notices(user,id);
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, style TEXT NOT NULL, color TEXT NOT NULL,
  accent TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), creator INTEGER NOT NULL REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS inventory(
  user INTEGER NOT NULL REFERENCES users(id), item INTEGER NOT NULL REFERENCES items(id), PRIMARY KEY(user,item)
);
CREATE INDEX IF NOT EXISTS inventory_product ON inventory(item);
CREATE TABLE IF NOT EXISTS assets(item INTEGER PRIMARY KEY REFERENCES items(id),kind TEXT NOT NULL,data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ratings(user INTEGER NOT NULL,item INTEGER NOT NULL,score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5),PRIMARY KEY(user,item),FOREIGN KEY(user,item) REFERENCES inventory(user,item) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS rewards(id INTEGER PRIMARY KEY,user INTEGER NOT NULL REFERENCES users(id),day INTEGER NOT NULL,amount INTEGER NOT NULL,time INTEGER NOT NULL,UNIQUE(user,day));
CREATE TABLE IF NOT EXISTS ledger(
  id INTEGER PRIMARY KEY, user INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
  item INTEGER NOT NULL REFERENCES items(id), amount INTEGER NOT NULL, time INTEGER NOT NULL,
  other INTEGER NOT NULL REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS ledger_user ON ledger(user,id);
CREATE TABLE IF NOT EXISTS drafts(
  id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL,
  description TEXT NOT NULL, category TEXT NOT NULL, world TEXT NOT NULL, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS draft_owner ON drafts(owner);
CREATE TABLE IF NOT EXISTS games(
  id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL,
  description TEXT NOT NULL, category TEXT NOT NULL, world TEXT NOT NULL, updated INTEGER NOT NULL,
  cover TEXT NOT NULL, image BLOB, visible INTEGER NOT NULL DEFAULT 1, visits INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0, dislikes INTEGER NOT NULL DEFAULT 0, trend INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS game_meta(game TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,capacity INTEGER NOT NULL,created INTEGER NOT NULL);
CREATE TRIGGER IF NOT EXISTS metadata_insert AFTER INSERT ON games BEGIN
 INSERT OR REPLACE INTO game_meta VALUES(NEW.id,COALESCE(json_extract(NEW.world,'$.capacity'),12),NEW.updated); END;
CREATE TRIGGER IF NOT EXISTS metadata_update AFTER UPDATE OF world ON games BEGIN
 UPDATE game_meta SET capacity=COALESCE(json_extract(NEW.world,'$.capacity'),12) WHERE game=NEW.id; END;
CREATE TABLE IF NOT EXISTS releases(
 game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE, version INTEGER NOT NULL,
 title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, world TEXT NOT NULL,
 image BLOB,icon BLOB,access TEXT NOT NULL,notes TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(game,version)
);
CREATE TABLE IF NOT EXISTS achievements(
 user INTEGER NOT NULL,game TEXT NOT NULL,badge TEXT NOT NULL,created INTEGER NOT NULL,
 PRIMARY KEY(user,game,badge),FOREIGN KEY(user,game) REFERENCES plays(user,game) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS plays(
  user INTEGER NOT NULL REFERENCES users(id),game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  played INTEGER NOT NULL,best INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user,game)
);
CREATE INDEX IF NOT EXISTS recent_plays ON plays(played,game);
CREATE TABLE IF NOT EXISTS checkpoints(
  user INTEGER NOT NULL, game TEXT NOT NULL, progress TEXT NOT NULL,
  PRIMARY KEY(user,game),FOREIGN KEY (user,game) REFERENCES plays(user,game) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS reactions(
  user INTEGER NOT NULL REFERENCES users(id), game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  vote INTEGER NOT NULL DEFAULT 0 CHECK(vote IN (-1,0,1)), favorite INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user,game)
);
CREATE INDEX IF NOT EXISTS votes ON reactions(game,vote);
CREATE TABLE IF NOT EXISTS servers(
  id TEXT PRIMARY KEY, game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  owner INTEGER NOT NULL REFERENCES users(id), label TEXT NOT NULL, friends INTEGER NOT NULL, invite TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS game_servers ON servers(game);
${partyTables}
`;

type Row<T> = Omit<T, 'avatar'> & { avatar: string };
const unpack = <T extends Person>(row: Row<T>): T => ({ ...row, avatar: JSON.parse(row.avatar) }) as T;
export const personFields = 'u.id,u.username,u.display,u.role,u.avatar';
export class Store {
  db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(schema);
    // v1 stored sample totals. Remove exactly those seed contributions once, never a real visit or vote.
    this.atomic(() => {
      for (const g of launch)
        this.run(
          `UPDATE games SET visits=max(0,visits-?),likes=0,dislikes=0,trend=0 WHERE id=? AND owner=? AND trend=? AND image IS NULL AND trend>0`,
          g.visits,
          g.id,
          g.author,
          g.trend,
        );
      this.run('DELETE FROM plays WHERE played<0');
      this.run(
        `INSERT OR IGNORE INTO game_meta SELECT id,COALESCE(json_extract(world,'$.capacity'),12),updated FROM games`,
      );
    });
    this.seed();
  }
  one<T>(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).get(...args) as T | undefined;
  }
  all<T>(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).all(...args) as T[];
  }
  run(sql: string, ...args: SQLInputValue[]) {
    if (process.env.LXR_TRACE_SQL)
      try {
        return this.db.prepare(sql).run(...args);
      } catch (e) {
        console.error('SQL FAILED', sql.slice(0, 90), JSON.stringify(args).slice(0, 120));
        throw e;
      }
    return this.db.prepare(sql).run(...args);
  }
  atomic<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  // A database created before the extra roles existed would reject them, so the
  // table is rebuilt once when its stored definition is out of date.
  private migrateRoles() {
    const row = this.one<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'",
    );
    if (!row?.sql.includes("'official'")) {
      this.run('PRAGMA foreign_keys=OFF');
      this.db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE users_new(
          id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, display TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('guide','guest','member','official','demo')),
          password TEXT, avatar TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', joined INTEGER NOT NULL
        );
        INSERT INTO users_new SELECT id,username,display,role,password,avatar,bio,joined FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        COMMIT;`);
      this.run('PRAGMA foreign_keys=ON');
    }
  }
  seed() {
    this.migrateRoles();
    this.atomic(() => {
      guides.forEach(({ name, avatar }, idx) =>
        this.run(
          `INSERT OR IGNORE INTO users(id,username,display,role,avatar,bio,joined) VALUES (?,?,?,'guide',?,?,?)`,
          idx + 1,
          name,
          name,
          JSON.stringify(avatar),
          `I'm ${name}, one of the automated LXR world guides. Jump into my game to explore together!`,
          Date.now(),
        ),
      );
      demoPeople.forEach((demo, index) =>
        this.run(
          `INSERT OR IGNORE INTO users(id,username,display,role,avatar,bio,joined) VALUES (?,?,?,'demo',?,?,?)`,
          demos[index],
          demo.name,
          demo.display,
          JSON.stringify({ ...defaultAvatar, skin: index ? '#f4b183' : '#ffbc77' }),
          demo.bio,
          Date.now(),
        ),
      );
      // One platform account owns the built-in worlds, so their credit reads
      // "By LXR" instead of borrowing a guide's name.
      this.run(
        `INSERT OR IGNORE INTO users(id,username,display,role,avatar,bio,joined) VALUES (?,'LXR','LXR','official',?,'Official LXR experiences, crafted in-house.',?)`,
        official,
        JSON.stringify(defaultAvatar),
        Date.now(),
      );
      stock.forEach(([name, style, color, accent, price, creator], idx) =>
        this.run(
          'INSERT OR IGNORE INTO items VALUES(?,?,?,?,?,?,?)',
          idx + 1,
          name,
          style,
          color,
          accent,
          price,
          creator,
        ),
      );
      for (const g of launch) {
        const data = worldFactories[g.id]();
        this.run(
          `INSERT INTO games (id,owner,title,description,category,world,updated,cover,visits,likes,dislikes,trend)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET world=excluded.world,description=excluded.description,title=excluded.title`,
          g.id,
          g.author,
          g.title,
          g.description.trim(),
          g.category,
          JSON.stringify(data),
          Date.now(),
          `/covers/${g.id}.webp`,
          0,
          0,
          0,
          0,
        );
      }
      this.run(`INSERT INTO releases(game,version,title,description,category,world,image,access,notes,created)
        SELECT id,1,title,description,category,world,image,'Public','Initial publication',updated FROM games
        WHERE image IS NOT NULL AND NOT EXISTS(SELECT 1 FROM releases WHERE game=games.id)`);
      this.run('DELETE FROM sessions WHERE expires<=?', Date.now());
    });
  }
  guest() {
    return this.atomic(() => {
      const id = Number(
        this.run(
          `INSERT INTO users(username,display,role,avatar,joined) VALUES(?,'PixelPilot','guest',?,?)`,
          `pilot_${randomBytes(5).toString('hex')}`,
          JSON.stringify(defaultAvatar),
          Date.now(),
        ).lastInsertRowid,
      );
      // Guides stay in the roster as in-world hosts, but a brand new account is
      // not tricked into thinking five people added them. A couple of clearly
      // labelled demo accounts show the friends UI without impersonating users.
      for (const demo of demos) this.run('INSERT OR IGNORE INTO friends VALUES (?,?,1)', id, demo);
      this.notice(
        id,
        'Welcome to LXR! Your guest profile includes five automated world guides. Live counts reflect real sessions. Sign up to keep your progress.',
        '/settings',
      );
      return id;
    });
  }
  account(id: number) {
    const row = this.one<Row<Account>>(`SELECT ${personFields},bio,joined FROM users u WHERE id=?`, id);
    check(row, 'Player not found.', 404);
    return unpack<Account>(row);
  }
  people(where: string, ...args: SQLInputValue[]) {
    return this.all<Row<Person>>(`SELECT ${personFields} FROM users u WHERE ${where}`, ...args).map((row) =>
      unpack<Person>(row),
    );
  }
  social(id: number, viewer = id): Social {
    const visibility = viewer === id ? '' : "(role <> 'guest' OR id=?) AND ";
    const args = viewer === id ? [] : [viewer];
    return {
      friends: this.people(
        `${visibility}id IN (SELECT recipient FROM friends WHERE sender=? AND accepted=1 UNION SELECT sender FROM friends WHERE recipient=? AND accepted=1)`,
        ...args,
        id,
        id,
      ),
      incoming: this.people('id IN (SELECT sender FROM friends WHERE recipient=? AND accepted=0)', id),
      outgoing: this.people('id IN (SELECT recipient FROM friends WHERE sender=? AND accepted=0)', id),
      followers: this.people(visibility + 'id IN (SELECT follower FROM follows WHERE target=?)', ...args, id),
      following: this.people(visibility + 'id IN (SELECT target FROM follows WHERE follower=?)', ...args, id),
    };
  }
  blocked(a: number, b: number) {
    return !!this.one(
      'SELECT user FROM blocks WHERE (user=? AND target=?) OR (user=? AND target=?)',
      a,
      b,
      b,
      a,
    );
  }
  friendship(me: number, other: number) {
    return this.one<{ sender: number; accepted: number }>(
      'SELECT sender,accepted FROM friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)',
      me,
      other,
      other,
      me,
    );
  }
  items() {
    return this
      .all<Item>(`SELECT i.*,u.display AS author,(SELECT ROUND(AVG(score),1) FROM ratings WHERE item=i.id) rating,(SELECT COUNT(*) FROM ratings WHERE item=i.id) votes,COALESCE(a.sales,0) AS sales FROM items i JOIN users u ON u.id=i.creator
      LEFT JOIN (SELECT item,COUNT(*) AS sales FROM inventory GROUP BY item) a ON a.item=i.id WHERE i.style<>'asset' ORDER BY i.id DESC`);
  }
  inventory(id: number) {
    return this.all<{ id: number }>(
      'SELECT id FROM items WHERE price=0 OR creator=? OR id IN(SELECT item FROM inventory WHERE user=?)',
      id,
      id,
    ).map((row) => row.id);
  }
  balance(user: number) {
    const rewards = this.one<{ n: number }>(
      'SELECT COALESCE(SUM(amount),0) n FROM rewards WHERE user=?',
      user,
    )!.n;
    const history = this.one<{ n: number }>(
      'SELECT COALESCE(SUM(amount),0) n FROM ledger WHERE user=?',
      user,
    )!.n;
    return { unlimited: process.env.LXR_CURRENCY !== 'limited', credits: 1000 + history + rewards, rewards };
  }
  reward(user: number) {
    const time = Date.now();
    const result = this.run(
      'INSERT OR IGNORE INTO rewards(user,day,amount,time) VALUES(?,?,25,?)',
      user,
      Math.floor(time / 86400000),
      time,
    );
    if (result.changes) this.notice(user, 'First finish today: +25 Infinity Robux.', '/wallet');
    return !!result.changes;
  }
  transact(user: number, item: number, buy: boolean) {
    return this.atomic(() => {
      const product = this.one<Item>('SELECT * FROM items WHERE id=?', item);
      check(product, 'Item not found.', 404);
      const { creator, price, name } = product;
      check(creator !== user && price > 0, 'This is a permanent part of your inventory.');
      const owns = this.one('SELECT 1 FROM inventory WHERE user=? AND item=?', user, item);
      if (buy) {
        check(!owns, 'You already own this item.', 409);
        const balance = this.balance(user);
        check(balance.unlimited || balance.credits >= price, 'Not enough Infinity Robux.', 409);
        this.run('INSERT INTO inventory VALUES (?,?)', user, item);
      } else {
        check(owns, 'You do not own this item.', 409);
        this.run('DELETE FROM inventory WHERE user=? AND item=?', user, item);
        const { avatar } = this.account(user);
        avatar.outfit = Object.fromEntries(Object.entries(avatar.outfit).filter(([, v]) => v !== item));
        this.run('UPDATE users SET avatar=? WHERE id=?', JSON.stringify(avatar), user);
      }
      const amount = buy ? -price : price;
      const time = Date.now();
      const insert = 'INSERT INTO ledger(user,kind,item,amount,time,other) VALUES (?,?,?,?,?,?)';
      this.run(insert, user, buy ? 'purchase' : 'refund', item, amount, time, creator);
      this.run(insert, creator, buy ? 'sale' : 'reversal', item, -amount, time, user);
      this.notice(
        creator,
        `${name} was ${buy ? 'purchased' : 'refunded'} for ${price} Infinity Robux.`,
        '/wallet',
      );
      return creator;
    });
  }
  notice(user: number, text: string, link: string) {
    this.run('INSERT INTO notices (user,text,link,time) VALUES(?,?,?,?)', user, text, link, Date.now());
  }
  recent(user: number, includeStarter = true) {
    return this.all<{ game: string }>(
      'SELECT game FROM plays JOIN games ON games.id=plays.game WHERE user=? AND visible=1 AND played>? ORDER BY played DESC',
      user,
      includeStarter ? -100 : 0,
    ).map((r) => r.game);
  }
  play(user: number, game: string) {
    const now = Date.now();
    this.atomic(() => {
      const prev = this.one<{ played: number }>(
        'SELECT played FROM plays WHERE user=? AND game=?',
        user,
        game,
      );
      if (!prev || prev.played < now - 60000) this.run('UPDATE games SET visits=visits+1 WHERE id=?', game);
      this.run(
        'INSERT INTO plays(user,game,played) VALUES(?,?,?) ON CONFLICT(user,game) DO UPDATE SET played=excluded.played',
        user,
        game,
        now,
      );
    });
  }
  resume(user: number, game: string): SavedRun | undefined {
    const row = this.one<{ progress: string }>(
      'SELECT progress FROM checkpoints WHERE user=? AND game=?',
      user,
      game,
    );
    return row ? JSON.parse(row.progress) : undefined;
  }
  checkpoint(user: number, game: string, run?: SavedRun) {
    if (!run) this.run('DELETE FROM checkpoints WHERE user=? AND game=?', user, game);
    else
      this.run(
        'INSERT INTO checkpoints VALUES(?,?,?) ON CONFLICT(user,game) DO UPDATE SET progress=excluded.progress',
        user,
        game,
        JSON.stringify(run),
      );
  }
  access(user: number, game: string) {
    const g = this.one<{ owner: number; visible: number }>(
      'SELECT owner,visible FROM games WHERE id=?',
      game,
    );
    return (
      !!g &&
      !!g.visible &&
      (g.visible === 1 || g.owner === user || (g.visible === 2 && !!this.friendship(user, g.owner)?.accepted))
    );
  }
  games(user: number): Game[] {
    return this.all<Game & { visible: number }>(
      `SELECT g.id,meta.capacity,meta.created,g.visible,COALESCE((SELECT MAX(version) FROM releases WHERE game=g.id),1) AS version,title,description,category,cover,owner,u.display AS author,updated,visits,
      g.likes+(SELECT count(*) FROM reactions WHERE game=g.id AND vote=1) AS likes,
      g.dislikes+(SELECT count(*) FROM reactions WHERE game=g.id AND vote=-1) AS dislikes,
      g.trend+5*COALESCE(v.recent,0) AS trend,COALESCE(r.vote,0) AS vote,COALESCE(r.favorite,0) AS favorite, COALESCE(p.best,0) AS best, c.user IS NOT NULL AS resumable
      FROM games g JOIN game_meta meta ON meta.game=g.id JOIN users u ON u.id=g.owner
      LEFT JOIN reactions r ON r.user=? AND r.game=g.id LEFT JOIN plays p ON p.user=? AND p.game=g.id
      LEFT JOIN checkpoints c ON c.user=? AND c.game=g.id
      LEFT JOIN (SELECT game,count(*) AS recent FROM plays WHERE played>? GROUP BY game) v ON v.game=g.id
      WHERE g.visible=1 OR (g.visible>0 AND g.owner=?) OR (g.visible=2 AND EXISTS(SELECT 1 FROM friends WHERE accepted=1 AND ((sender=? AND recipient=g.owner) OR (recipient=? AND sender=g.owner)))) ORDER BY g.rowid DESC`,
      user,
      user,
      user,
      Date.now() - 86400000,
      user,
      user,
      user,
    ).map((g) => ({
      ...g,
      icon: g.cover.startsWith('/api/') ? g.cover + '&icon=1' : g.cover,
      access: visibility[g.visible - 1],
      favorite: !!g.favorite,
      resumable: !!g.resumable,
    }));
  }
  settings(user: number): typeof defaultPreferences {
    const row = this.one<{ settings: string }>('SELECT settings FROM preferences WHERE user=?', user);
    return { ...defaultPreferences, ...(row ? JSON.parse(row.settings) : {}) };
  }
  state(user: number): State {
    const me = this.account(user);
    const played = this.recent(user, false);
    return {
      me,
      balance: this.balance(user),
      blocked: this.people('id IN(SELECT target FROM blocks WHERE user=?)', user),
      party: partyState(this, user),
      preferences: this.settings(user),
      played,
      ...this.social(user),
      games: this.games(user),
      recent: me.role === 'guest' ? this.recent(user) : played,
      items: this.items(),
      inventory: this.inventory(user),
      notices: this.all<Notice>(
        'SELECT id,text,link,time,seen FROM notices WHERE user=? ORDER BY id DESC LIMIT 40',
        user,
      ),
    };
  }
}

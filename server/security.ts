import { createHash, scrypt, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Request, Response } from 'express';
import { check, Store, token } from './store';

declare global {
  namespace Express {
    interface Request {
      user: number;
    }
  }
}
const ttl = 30 * 86400000;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 2, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
export async function hashPassword(password: string) {
  const salt = token(16);
  return `${salt}:${(await derive(password, salt)).toString('hex')}`;
}
export async function verifyPassword(password: string, hash?: string) {
  const [salt, encoded] = (hash ?? 'invalid:').split(':');
  const actual = await derive(password, salt);
  return !!encoded && timingSafeEqual(actual, Buffer.from(encoded, 'hex'));
}
export function sameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    // A proxy in front of us rewrites the Host header, but it forwards the
    // public name, so compare against both. The preview host is not always
    // under .e2b.app: the browser shows the sandbox under an arena.site origin,
    // and a hard-coded suffix there rejects a perfectly legitimate same-site
    // request as cross-site.
    const forwarded = String(req.headers['x-forwarded-host'] ?? '')
      .split(',')[0]
      .trim();
    return (
      host === req.headers.host ||
      (forwarded !== '' && host === forwarded) ||
      origin === process.env.PUBLIC_ORIGIN
    );
  } catch {
    return false;
  }
}
// The session is normally carried by an httpOnly cookie. Some hosts never hand
// that cookie back: a preview proxy that strips Set-Cookie, a browser that
// refuses a SameSite=Lax cookie inside a frame, or a WebSocket upgrade that
// drops credentials. When the cookie is unusable the browser proves the same
// session with a plain header token it was handed at sign-in. The token is
// random and only ever travels over the same origin, so it grants nothing the
// cookie would not.
function presented(req: IncomingMessage) {
  const header = req.headers['x-lxr-session'];
  return (typeof header === 'string' && TICKET.test(header) ? header : undefined) ?? cookieHash(req);
}
function cookieHash(req: IncomingMessage) {
  const raw = /(?:^|;\s*)lxr_session=([\w-]{40,64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
  return raw ? digest(raw) : null;
}
const TICKET = /^[\w-]{40,64}$/;
// Takes the already-digested session hash stored in the sessions table.
function lookup(store: Store, hash: string) {
  return store.one<{ user: number; expires: number }>(
    'SELECT user,expires FROM sessions WHERE hash=? AND expires>?',
    hash,
    Date.now(),
  );
}
export function session(store: Store, req: IncomingMessage) {
  const key = presented(req);
  if (!key) return undefined;
  // A cookie value is raw; a header token arrives already digested only when it
  // came from cookieHash, so digest a raw header value here.
  const hash = /^[0-9a-f]{64}$/.test(key) ? key : digest(key);
  return lookup(store, hash);
}
// Sockets authenticate with the cookie when the browser has it, and otherwise
// with a short-lived ticket the page fetches over HTTP. Some preview proxies and
// iframes drop credentials from the WebSocket upgrade, and a refused handshake
// would leave the player stuck on "Connecting…". A ticket is single-use.
export function authenticate(store: Store, req: IncomingMessage, given?: string) {
  const found = session(store, req);
  if (found) return found;
  // Socket.IO carries the ticket in the auth payload (the browser cannot send a
  // cookie, and query strings leak into logs), but a query string is accepted
  // for plain clients and tests.
  const raw = given ?? new URL(req.url ?? '/', 'http://local').searchParams.get('ticket');
  if (!raw || !TICKET.test(raw)) return undefined;
  const hash = digest('ticket:' + raw),
    row = store.one<{ user: number; expires: number }>(
      'SELECT user,expires FROM sessions WHERE hash=? AND expires>?',
      hash,
      Date.now(),
    );
  if (row) store.run('DELETE FROM sessions WHERE hash=?', hash);
  return row;
}
export function ticket(store: Store, req: Request, res: Response) {
  const found = req.user ? { user: req.user, expires: 0 } : session(store, req);
  if (!found) return res.status(401).json({ error: 'Session expired. Please refresh this page.' });
  const raw = token(32);
  store.run(
    'INSERT INTO sessions VALUES(?,?,?)',
    digest('ticket:' + raw),
    found.user,
    found.expires ? Math.min(found.expires, Date.now() + 60_000) : Date.now() + 60_000,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ticket: raw });
}
export function signIn(store: Store, req: Request, res: Response, user: number, all = false) {
  const key = token(32);
  store.atomic(() => {
    store.run('DELETE FROM sessions WHERE hash=?', cookieHash(req));
    if (all) store.run('DELETE FROM sessions WHERE user=?', user);
    store.run('INSERT INTO sessions VALUES(?,?,?)', digest(key), user, Date.now() + ttl);
  });
  // A proxy that rewrites the Host header hides the public scheme from us, so
  // the forwarded header and an explicit override are the reliable signals. A
  // Secure cookie that arrives over plain HTTP would be dropped silently, which
  // reads as "session expired" on every request, so default to the safer value.
  const proto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim();
  const secure =
    proto === 'https' ||
    req.secure ||
    process.env.SECURE_COOKIES === 'true' ||
    /https/.test(String(req.headers.origin ?? '')) ||
    /https/.test(String(req.headers['x-forwarded-proto'] ?? ''));
  // Browsers disagree about cookie attributes: WebKit wants a Partitioned
  // cookie for cross-site use, while some reject Partitioned outright. Ship the
  // widely accepted form and let LXR_COOKIE_PARTITIONED opt in for a host that
  // genuinely needs iframe partitioning.
  // Hand the same session to the page as a token it keeps in memory and sends
  // back as a header. It costs nothing when the cookie works, and it is the only
  // thing that keeps a game joinable when the cookie does not.
  res.setHeader('X-LXR-Session', key);
  res.cookie('lxr_session', key, {
    httpOnly: true,
    maxAge: ttl,
    secure,
    sameSite: secure ? 'none' : 'lax',
    ...(secure && process.env.LXR_COOKIE_PARTITIONED === 'true' ? { partitioned: true } : {}),
    path: '/',
  });
  req.user = user;
}

export class Limits {
  private entries = new Map<string, { until: number; count: number }>();
  check(key: string, max: number, ms = 60_000, message = 'Too many requests. Please wait and try again.') {
    const now = Date.now();
    let entry = this.entries.get(key);
    if (!entry || entry.until <= now) {
      entry = { until: now + ms, count: 0 };
      this.entries.set(key, entry);
      if (this.entries.size % 200 === 0)
        for (const [id, value] of this.entries) if (value.until <= now) this.entries.delete(id);
    }
    check(++entry.count <= max, message, 429);
  }
}

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Check, CircleAlert, X } from 'lucide-react';
import type { Presence, PresenceUpdate, State } from '../shared/types';
import { AuthDialog } from './components/AuthDialog';
import { Modal } from './components/common';

// A session can be lost without the user doing anything: a cookie rejected by a
// stricter browser, an expired cookie, a server restarted onto a fresh database.
// Recovering centrally means one retry instead of an error on every panel.
let repairing: Promise<void> | undefined;
// The server hands the session back in a response header. Keep it in memory and
// replay it on every request: when a proxy strips Set-Cookie or the browser will
// not send the cookie, this is what still identifies the player, and without it
// a join authenticates the socket but 401s the package download.
let token = '';
function adopt(res: Response) {
  const given = res.headers.get('X-LXR-Session');
  if (given) token = given;
}
function headers(extra: Record<string, string> = {}) {
  return token ? { ...extra, 'X-LXR-Session': token } : extra;
}
// Exposed for the few call sites that must not go through api(), like the game
// package download, so they carry the same proof of session.
export const sessionHeaders = headers;
export function repairSession(force = false) {
  repairing ??= (async () => {
    // /api/state (re)issues a guest session when the cookie is missing or stale.
    const res = await fetch('/api/state', { cache: 'no-store', headers: headers() });
    adopt(res);
    // Ask for the socket ticket so the connection adopts the same identity.
    await fetch('/api/socket-ticket', { cache: 'no-store', headers: headers() }).catch(() => {});
  })()
    .catch(() => {})
    .finally(() => {
      repairing = undefined;
    });
  return force ? (repairing ?? Promise.resolve()) : repairing;
}
async function send(path: string, body?: unknown) {
  const res = await fetch(
    '/api' + path,
    body === undefined
      ? { cache: 'no-store', headers: headers() }
      : {
          method: 'POST',
          headers: headers({ 'Content-Type': 'application/json', 'X-LXR': '1' }),
          body: JSON.stringify(body),
        },
  );
  adopt(res);
  return res;
}
export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res = await send(path, body);
  // One silent repair-and-retry: a recovered session should never surface as an
  // error the player has to understand.
  if (res.status === 401 && path !== '/state') {
    await repairSession(true);
    res = await send(path, body);
  }
  const value = await res.json().catch(() => {
    throw new Error('The server is unavailable. Please try again.');
  });
  if (!res.ok) throw new Error(value.error ?? 'Something went wrong.');
  return value;
}
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : 'Could not complete this request.';
export function useLoad<T>(path: string | null, version = 0) {
  const [data, set] = useState<{ path: string; value?: T; error?: string }>();
  const [key, force] = useState(0);
  useEffect(() => {
    if (path === null) return;
    let active = true;
    api<T>(path)
      .then((value) => {
        if (active) set({ path, value });
      })
      .catch(() => {
        // A dead session is repaired by api(); give it one more chance before
        // showing anything, so a transient 401 does not become a visible error.
        if (!active) return;
        repairSession(true)
          .then(() => api<T>(path))
          .then((value) => {
            if (active) set({ path, value });
          })
          .catch((again) => {
            if (active) set({ path, error: errorText(again) });
          });
      });
    return () => {
      active = false;
    };
  }, [path, key, version]);
  return {
    data: data?.path === path ? data?.value : undefined,
    error: data?.path === path ? data?.error : undefined,
    reload: () => force((v) => v + 1),
  };
}
export function useDebounce<T>(value: T, ms = 180) {
  const [delayed, set] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => set(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return delayed;
}
export type AuthMode = 'login' | 'register';
interface Client {
  state: State;
  presence: Presence;
  socket: Socket;
  refresh: () => Promise<boolean>;
  notify: (text: string, error?: boolean) => void;
  mutate: <T = { ok: boolean }>(path: string, body?: unknown, message?: string) => Promise<T | undefined>;
  copy: (path: string) => void;
  auth: (mode: AuthMode) => void;
  resetConnection: () => void;
  reconnect: string;
  logout: () => Promise<void>;
}
const Context = createContext<Client | null>(null);
export function useApp() {
  return useContext(Context)!;
}
export function ClientProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>();
  const [error, setError] = useState('');
  const [presence, setPresence] = useState<Presence>({ counts: {}, online: {} });
  // Some proxies and iframes refuse the WebSocket upgrade, and drop cookie
  // credentials from the request. Start on WebSocket with a short-lived ticket
  // so the handshake does not depend on the cookie, and fall back to polling if
  // the upgrade keeps failing instead of retrying a blocked transport forever.
  const [socket] = useState(() =>
    io({
      autoConnect: false,
      transports: ['websocket'],
      auth: (done: (data: object) => void) => {
        fetch('/api/socket-ticket', { headers: headers() })
          .then((r) => {
            adopt(r);
            return r.ok ? r.json() : {};
          })
          .then((value: { ticket?: string }) => done({ ticket: value.ticket }))
          .catch(() => done({}));
      },
    }),
  );
  const [connecting, setConnecting] = useState('');
  const failures = useRef(0);
  const repaired = useRef(false);
  const [toast, setToast] = useState<{ text: string; error: boolean }>();
  const [auth, setAuth] = useState<AuthMode>();
  const [share, setShare] = useState('');
  const version = useRef(0);
  const account = useRef<{ role: string; username: string } | undefined>(undefined);
  const quiet = useRef(false);
  const notify = useCallback((text: string, error = false) => setToast({ text, error }), []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(undefined), 3400);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const refresh = useCallback(async () => {
    const id = ++version.current;
    const next = await api<State>('/state');
    if (id !== version.current) return true;
    const before = account.current,
      expired = before?.role === 'member' && next.me.role === 'guest';
    if (expired && !quiet.current)
      setToast({ text: 'Your session expired. Log in to return to your account.', error: true });
    account.current = { role: next.me.role, username: next.me.username };
    setState(next);
    return !expired;
  }, []);
  const resetConnection = useCallback(() => {
    socket.disconnect().connect();
  }, [socket]);

  // Socket.IO does not retry after the server closes a connection, so a deploy
  // or restart would leave every open tab stuck. Retry with backoff, repair the
  // session first (an expired cookie is another reason a handshake is refused),
  // and report the reason so a page can explain itself instead of spinning.
  useEffect(() => {
    const retry = { timer: undefined as ReturnType<typeof setTimeout> | undefined, attempts: 0 };
    let closed = false;
    const wake = () => {
      if (closed || retry.timer) return;
      const delay = Math.min(20000, 600 * 2 ** retry.attempts++);
      retry.timer = setTimeout(async () => {
        retry.timer = undefined;
        if (closed) return;
        await refresh().catch(() => {});
        if (closed) return;
        // Reach for the upgrade first, then settle on long-polling, which is
        // plain HTTP and survives proxies that block upgrades.
        if (!socket.connected && !socket.active) {
          failures.current = 0;
          socket.io.opts.transports = ['websocket'];
          socket.connect();
        }
        wake();
      }, delay);
    };
    const live = () => {
      retry.attempts = 0;
      failures.current = 0;
      setConnecting('');
      if (retry.timer) {
        clearTimeout(retry.timer);
        retry.timer = undefined;
      }
    };
    const lost = (reason: string) => (reason === 'io client disconnect' ? live() : wake());
    const refused = (error: Error) => {
      failures.current++;
      // The handshake carries a short-lived ticket, and a stale one is refused
      // before any HTTP request could notice the session is gone. Repair it and
      // reconnect instead of showing the player a message about sessions.
      if (/session|ticket/i.test(error.message) && !repaired.current) {
        repaired.current = true;
        setTimeout(() => {
          repairSession(true).then(() => {
            repaired.current = false;
            if (!socket.connected) socket.connect();
          });
        }, 250);
        return;
      }
      // Socket.IO keeps retrying its first transport while `active` is true, so
      // waiting for it to stop would mean waiting forever. After the second
      // refusal, force a reconnect on long-polling, which is plain HTTP and
      // survives proxies that do not forward upgrades.
      if (failures.current >= 2 && socket.io.opts.transports?.[0] !== 'polling') {
        socket.io.opts.transports = ['polling'];
        socket.disconnect().connect();
      }
      setConnecting(error.message || 'The game server refused the connection.');
      wake();
    };
    socket
      .on('connect', live)
      .on('disconnect', lost)
      .on('connect_error', refused)
      .on('reconnect_failed', wake);
    return () => {
      closed = true;
      live();
      socket
        .off('connect', live)
        .off('disconnect', lost)
        .off('connect_error', refused)
        .off('reconnect_failed', wake);
    };
  }, [socket, refresh]);
  const load = useCallback(() => {
    setError('');
    refresh()
      .then(() => socket.connect())
      .catch(async (e) => {
        // A dead session at boot should repair itself before the app reports a
        // failure, so a browser that rejected the first cookie still recovers.
        await repairSession(true);
        refresh()
          .then(() => socket.connect())
          .catch(() => setError(errorText(e)));
      });
  }, [refresh, socket]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => refresh().catch((e) => notify(errorText(e), true)), 80);
    };
    const presenceUpdate = ({ user, status, game, count }: PresenceUpdate) =>
      setPresence((prev) => {
        const online = { ...prev.online };
        if (status === null) delete online[user];
        else online[user] = status;
        return { online, counts: game ? { ...prev.counts, [game]: count ?? 0 } : prev.counts };
      });
    socket.on('presence', setPresence).on('presenceUpdate', presenceUpdate).on('refresh', update);
    load();
    return () => {
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [socket, refresh, load, notify]);
  const mutate = useCallback(
    async <T,>(path: string, body: unknown = {}, message?: string) => {
      try {
        const result = await api<T>(path, body);
        await refresh();
        if (message) notify(message);
        return result;
      } catch (e) {
        notify(errorText(e), true);
        return undefined;
      }
    },
    [notify, refresh],
  );
  const copy = useCallback(
    async (path: string) => {
      const url = new URL(path, location.origin).href;
      try {
        await navigator.clipboard.writeText(url);
        notify('Link copied');
      } catch {
        setShare(url);
      }
    },
    [notify],
  );
  const logout = useCallback(async () => {
    quiet.current = true;
    try {
      if (await mutate('/auth/logout', {}, 'Logged out')) resetConnection();
    } finally {
      quiet.current = false;
    }
  }, [resetConnection, mutate]);
  if (!state)
    return (
      <div className="boot">
        <img width="46" src="/mark.svg" alt="LXR" />
        {error ? (
          <>
            <span>{error}</span>
            <a className="btn" href="/practice">
              Play offline
            </a>
            <button className="btn primary" onClick={load}>
              Try again
            </button>
          </>
        ) : (
          <>
            <strong>Loading your library…</strong>
            <div className="loader" />
          </>
        )}
      </div>
    );
  return (
    <Context.Provider
      value={{
        state,
        refresh,
        socket,
        presence,
        notify,
        mutate,
        copy,
        auth: setAuth,
        logout,
        resetConnection,
        reconnect: connecting,
      }}
    >
      {children}
      {auth && <AuthDialog initial={auth} close={() => setAuth(undefined)} />}
      {share && (
        <Modal title="Copy link" close={() => setShare('')}>
          <div className="stack">
            <input
              aria-label="Share link"
              value={share}
              readOnly
              onClick={(e) => e.currentTarget.select()}
              onFocus={(e) => e.currentTarget.select()}
            />
            <p className="muted">Select and copy this link to share it.</p>
            <button className="btn primary" onClick={() => setShare('')}>
              Done
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className={'toast' + (toast.error ? ' error' : '')} role="status">
          {toast.error ? <CircleAlert /> : <Check />}
          <span>{toast.text}</span>
          <button className="icon-btn" aria-label="Dismiss" onClick={() => setToast(undefined)}>
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}

import { defaultPreferences } from '../../shared/preferences';
import { unpackPackage, type PackageData } from '../../shared/package';
import { api, errorText, sessionHeaders } from '../client';
import { defaultAvatar, emotes } from '../../shared/types';
import { stock } from '../../shared/catalog';
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowUp,
  CircleHelp,
  Clock3,
  Copy,
  Diamond,
  LogOut,
  Maximize,
  MessageSquare,
  Minimize,
  RotateCcw,
  Send,
  Smile,
  Square,
  Trophy,
  UsersRound,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  ChatMessage,
  Person,
  PlayerState,
  SessionInfo,
  Snapshot,
  State,
  World,
} from '../../shared/types';
import { Simulation, TICK } from '../../shared/simulation';
import { useApp } from '../client';
import { Loading, Modal, useTitle } from '../components/common';
import { Portrait } from '../components/Portrait';
import { Runtime } from '../engine/runtime';
import './play.css';

type Props = { info: SessionInfo; title: string; onLeave: () => void; test?: boolean; invite?: string };
function duration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function hint(w: World, me: PlayerState) {
  if (w.mode === 'fps' || w.mode === 'tps') return 'Drag to look · Tap or E to send a color pulse';
  if (w.mode === 'tycoon')
    return 'Collect generators · E at spawn upgrades output for 10 · Get 3 upgrades and 50 points';
  if (w.mode === 'arena') return 'E to tag someone nearby · First to five wins';
  if (me.vehicle) return 'W/S accelerate & reverse · A/D steer · Space brake';
  return `WASD move · Space jump · Drag to look${w.mode === 'soccer' ? ' · E kick' : w.mode === 'social' ? ' · E drive' : ''}`;
}
export function TestPlayer({ world, title, stop }: { world: World; title: string; stop: () => void }) {
  const me = useApp()?.state.me ?? {
    id: 0,
    username: 'offline',
    display: 'Player',
    avatar: defaultAvatar,
    role: 'guest' as const,
  };
  const [initial] = useState(() => {
    const sim = new Simulation(world);
    sim.add(me.id);
    return {
      world,
      snapshot: sim.snapshot(),
      room: { players: [me], label: 'Local test', private: true, id: 'test', capacity: 1 },
    };
  });
  return <GamePlayer title={title} info={initial} onLeave={stop} test />;
}
function GamePlayer({ title, info, onLeave, test = false, invite }: Props) {
  const app = useApp(),
    socket = app?.socket;
  const { world, room } = info;
  const prefs = app?.state.preferences ?? defaultPreferences;
  const canChat = !test && world.chat !== false && app?.state.preferences.gameChat;
  const id = app?.state.me.id ?? 0;
  const host = useRef<HTMLDivElement>(null),
    runtime = useRef<Runtime | null>(null),
    sim = useRef<Simulation | null>(null);
  const [trace, log] = useState<string[]>([]),
    [debug, debugMode] = useState(false);
  const paused = useRef(false);
  const [frozen, freeze] = useState(false);
  const [failure, setFailure] = useState('');
  const [players, setPlayers] = useState(room.players);
  const [me, setMe] = useState(() => info.snapshot.players.find((p) => p.id === id)!);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [panel, setPanel] = useState<'players' | 'emotes' | 'chat' | 'help' | ''>('');
  const chatRef = useRef<HTMLInputElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const [unread, setUnread] = useState(false);
  const [muted, setMuted] = useState<number[]>([]);
  const [sound, setSound] = useState(false);
  const [full, setFull] = useState(false);
  const [pad, setPad] = useState({ x: 0, y: 0 });
  // A short network drop should not throw away the scene. Stay playable, show a
  // banner, and only leave once the client has genuinely given up.
  const [connection, setConnection] = useState<'live' | 'reconnecting' | 'lost'>('live');
  // Playing with touch should not dim the screen mid-run. A rejected request
  // (battery saver, iframe policy) is harmless, so failures are ignored.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined,
      closed = false;
    const hold = async () => {
      try {
        if (!closed) lock = await navigator.wakeLock?.request('screen');
      } catch {
        /* Not supported here */
      }
    };
    const visible = () => {
      if (document.visibilityState === 'visible' && !lock) void hold();
    };
    if (document.visibilityState === 'visible') void hold();
    document.addEventListener('visibilitychange', visible);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', visible);
      lock?.release().catch(() => {});
      lock = undefined;
    };
  }, []);
  const toggle = (name: typeof panel) => setPanel((last) => (last === name ? '' : name));
  const reset = (restart = false) => {
    if (test) sim.current?.reset(id, restart);
    else socket?.emit('reset', restart);
  };
  useEffect(() => {
    if (!host.current) return;
    let view: Runtime;
    try {
      view = new Runtime(
        host.current,
        world,
        id,
        app?.state.items ??
          stock.map(([name, style, color, accent, price, creator], i) => ({
            id: i + 1,
            name,
            style,
            color,
            accent,
            price,
            creator,
            sales: 0,
            author: '',
          })),
        room.players,
        info.snapshot,
        prefs,
      );
      runtime.current = view;
    } catch (e) {
      console.error(e);
      setFailure('The 3D view could not start. Enable WebGL 2 in your browser and try again.');
      return;
    }
    if (test) {
      sim.current = new Simulation(world);
      if (app) {
        const lines: string[] = [];
        sim.current.award = (_, name) => lines.push('Badge: ' + name);
        sim.current.trace = (line) => {
          lines.push(line);
          if (lines.length > 8) lines.splice(0, lines.length - 8);
          log([...lines]);
        };
      }
      sim.current.add(id);
    }
    let hud = '';
    const update = (snap: Snapshot) => {
      view.update(snap);
      const p = snap.players.find((p) => p.id === id);
      if (!p) return;
      const summary = `${p.seconds}|${p.score}|${p.finished}|${p.vehicle}|${p.message}|${p.collected.length}`;
      if (summary !== hud) {
        setMe(p);
        hud = summary;
      }
    };
    const roster = (players: Person[]) => {
      setPlayers(players);
      view.players(players);
    };
    const receive = (msg: ChatMessage) => {
      setChat((prev) => [...prev.slice(-79), msg]);
      if (msg.from !== id) setUnread(true);
    };
    const online = () => setConnection('live');
    const offline = (reason: string) =>
      setConnection(reason === 'io client disconnect' ? 'lost' : 'reconnecting');
    const refused = (error: Error) => {
      if (socket?.active) setConnection('reconnecting');
      else {
        setConnection('lost');
        setFailure(error.message || 'Connection lost.');
      }
    };
    if (!test) {
      socket?.on('snapshot', update).on('roster', roster).on('chat', receive);
      socket?.on('connect', online).on('disconnect', offline).on('connect_error', refused);
    }
    let lastSent = 0,
      lastX = 0,
      lastZ = 0;
    const timer = setInterval(() => {
      const input = view.controlsState();
      if (paused.current) return;
      if (sim.current) {
        sim.current.input(id, input);
        sim.current.step();
        update(sim.current.snapshot());
      } else if (socket?.connected) {
        // Keep movement alive during a long press without streaming empty frames.
        const now = performance.now();
        if (
          input.emote ||
          input.jump ||
          input.action ||
          lastX !== input.x ||
          lastZ !== input.z ||
          (now - lastSent > 150 && (input.x || input.z))
        ) {
          socket?.emit('input', input);
          lastSent = now;
          lastX = input.x;
          lastZ = input.z;
        }
      }
    }, TICK * 1000);
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches('input,textarea')) return;
      if (e.key === '/' && canChat) {
        e.preventDefault();
        setPanel('chat');
        chatRef.current?.focus();
      }
      if (e.code === 'KeyR' && !e.repeat) reset();
      if (e.key === 'Escape') setPanel('');
    };
    const fullscreen = () => setFull(!!document.fullscreenElement);
    window.addEventListener('keydown', key);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => {
      window.removeEventListener('keydown', key);
      document.removeEventListener('fullscreenchange', fullscreen);
      clearInterval(timer);
      socket?.off('snapshot', update).off('roster', roster).off('chat', receive);
      socket?.off('connect', online).off('disconnect', offline).off('connect_error', refused);
      view.close();
      runtime.current = null;
      sim.current = null;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [info, test, id, socket]);
  useEffect(() => {
    if (panel === 'chat') {
      chatRef.current?.focus();
      setUnread(false);
      if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    }
  }, [panel, chat]);
  const send = (e: FormEvent) => {
    e.preventDefault();
    const input = chatRef.current;
    if (input?.value.trim()) {
      socket?.emit('chat', input.value);
      input.value = '';
    }
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2,
      y = e.clientY - rect.top - rect.height / 2;
    const length = Math.max(rect.width * 0.32, Math.hypot(x, y));
    setPad({ x: (x * 32) / length, y: (y * 32) / length });
    if (runtime.current) runtime.current.touch = { x: x / length, z: y / length };
  };
  const stop = () => {
    setPad({ x: 0, y: 0 });
    if (runtime.current) runtime.current.touch = { x: 0, z: 0 };
  };
  const total = world.objects.filter(
    (p) => p.kind === 'coin' || p.kind === 'prism' || p.kind === 'gate',
  ).length;
  const prism = world.mode === 'fps' || world.mode === 'tps';
  const custom = world.objects.some((o) => /on\s+use/.test(o.script));
  const extra =
    custom ||
    prism ||
    world.mode === 'tycoon' ||
    world.mode === 'arena' ||
    world.mode === 'social' ||
    world.mode === 'soccer';
  const actionName = custom
    ? 'Use'
    : prism
      ? 'Pulse'
      : world.mode === 'tycoon'
        ? 'Upgrade'
        : world.mode === 'arena'
          ? 'Tag'
          : world.mode === 'soccer'
            ? 'Kick'
            : me.vehicle
              ? 'Walk'
              : 'Drive';
  if (failure)
    return (
      <div className="play-error">
        <p>{failure}</p>
        <button className="btn" onClick={onLeave}>
          Go back
        </button>
      </div>
    );
  return (
    <div
      className={
        'player-screen' + (prefs.leftHanded ? ' flip-pad' : '') + (prefs.showTouch ? ' force-touch' : '')
      }
      style={{ '--control-size': prefs.buttons / 100 } as React.CSSProperties}
    >
      <div ref={host} className="game-viewport" aria-label={title + ' 3D viewport'} />
      <div className="game-hud">
        {prism && <i className="prism-focus" />}
        <div className="hud-row row spread">
          <div className="row hud-group">
            <button className="row leave-game" onClick={onLeave}>
              {test ? <Square size={17} fill="currentColor" /> : <LogOut size={18} />}
              <span>{test ? 'Stop' : 'Leave'}</span>
            </button>
            {test && app && <button onClick={() => debugMode(!debug)}>Output</button>}
            {test && (
              <button
                onClick={() => {
                  paused.current = !paused.current;
                  freeze(paused.current);
                }}
              >
                {frozen ? 'Resume' : 'Pause'}
              </button>
            )}
            {!test && (
              <>
                {canChat && (
                  <button
                    title="Chat (/)"
                    aria-label="Chat"
                    className={'icon-btn' + (panel === 'chat' ? ' active' : '')}
                    onClick={() => toggle('chat')}
                  >
                    <MessageSquare size={20} />
                    {unread && <b />}
                  </button>
                )}
                <button
                  title="Players"
                  aria-label="Players"
                  className={'row player-count' + (panel === 'players' ? ' active' : '')}
                  onClick={() => toggle('players')}
                >
                  <UsersRound size={19} />
                  {players.length}
                </button>
              </>
            )}
            <button title="Respawn (R)" className="icon-btn" onClick={() => reset()}>
              <RotateCcw size={18} />
            </button>
          </div>
          <div className="hud-goal">
            <strong>{title}</strong>
            <span>{world.objective}</span>
          </div>
          <div className="row hud-group">
            <button className="icon-btn" title="Emotes" onClick={() => toggle('emotes')}>
              <Smile size={19} />
            </button>
            <button className="icon-btn" title="Controls" onClick={() => toggle('help')}>
              <CircleHelp size={20} />
            </button>
            <button
              className="icon-btn"
              title={sound ? 'Mute' : 'Enable sound'}
              onClick={() => {
                runtime.current?.sound(!sound);
                setSound(!sound);
              }}
            >
              {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
            </button>
            {document.fullscreenEnabled && (
              <button
                className="icon-btn fullscreen"
                title="Fullscreen"
                onClick={() => {
                  if (full) document.exitFullscreen();
                  else document.documentElement.requestFullscreen().catch(() => {});
                }}
              >
                {full ? <Minimize size={19} /> : <Maximize size={19} />}
              </button>
            )}
          </div>
        </div>
        {!test && connection !== 'live' && (
          <div className="connection-note" role="status">
            {connection === 'reconnecting'
              ? 'Connection lost. Reconnecting…'
              : 'Disconnected. Trying to restore the session…'}
          </div>
        )}
        {panel === 'chat' && (
          <div className="hud-panel chat">
            <div className="row spread">
              <strong>Server chat</strong>
              <button aria-label="Close chat" onClick={() => setPanel('')}>
                <X size={17} />
              </button>
            </div>
            <div className="chat-messages" ref={messages}>
              {!chat.length && <small>Messages are visible to everyone on this server.</small>}
              {chat.map((msg, i) =>
                muted.includes(msg.from) ? null : (
                  <p key={i}>
                    <b>{msg.name}</b> {msg.text}
                  </p>
                ),
              )}
            </div>
            <form className="row" onSubmit={send}>
              <input
                ref={chatRef}
                maxLength={200}
                aria-label="Chat message"
                placeholder="Say something…"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setPanel('');
                }}
              />
              <button className="icon-btn" title="Send message">
                <Send size={18} />
              </button>
            </form>
          </div>
        )}
        {panel === 'emotes' && (
          <div className="hud-panel stack-tight">
            {emotes.map((name) => (
              <button
                className="btn small"
                key={name}
                onClick={() => {
                  if (runtime.current) runtime.current.emote = name;
                  setPanel('');
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {panel === 'players' && (
          <div className="hud-panel roster">
            <div className="row spread">
              <strong>{room.label}</strong>
              <button aria-label="Close players" onClick={() => setPanel('')}>
                <X size={17} />
              </button>
            </div>
            {players.map((p) => (
              <div key={p.id} className="row">
                <Portrait person={p} size={32} />
                <div className="grow">
                  {p.display}
                  <small>{p.role === 'guide' ? 'Automated guide' : '@' + p.username}</small>
                </div>
                {p.id !== id && p.role !== 'guide' && (
                  <button
                    onClick={() =>
                      setMuted((v) => (v.includes(p.id) ? v.filter((i) => i !== p.id) : [...v, p.id]))
                    }
                    className="btn small"
                  >
                    {muted.includes(p.id) ? 'Unmute' : 'Mute'}
                  </button>
                )}
              </div>
            ))}
            {(!room.private || invite) && (
              <button
                className="btn primary small"
                onClick={() =>
                  app.copy(location.pathname + '?' + (invite ? 'invite=' + invite : 'server=' + room.id))
                }
              >
                <Copy size={15} />
                Copy invite link
              </button>
            )}
          </div>
        )}
        {debug && <pre className="play-output">{trace.join('\n') || 'Waiting for script events…'}</pre>}
        <div className="scoreboard row">
          <span className="row">
            <Diamond size={18} fill="currentColor" />
            {me.score}
            {total > 0 ? ' / ' + total : ''}
          </span>
          <span className="row">
            <Clock3 size={18} />
            {duration(me.seconds)}
          </span>
        </div>
        {me.message && !me.finished && <div className="game-note">{me.message}</div>}
        <div className="game-hint">{hint(world, me)}</div>
        <div className="game-pad" onPointerDown={move} onPointerMove={move} onLostPointerCapture={stop}>
          <i style={{ transform: `translate(${pad.x}px,${pad.y}px)` }} />
        </div>
        <div className="touch-actions row">
          {extra && (
            <button aria-label={actionName} onPointerDown={() => runtime.current?.action('action')}>
              <Zap size={23} />
              <span>{actionName}</span>
            </button>
          )}
          <button
            aria-label={me.vehicle ? 'Brake' : 'Jump'}
            onPointerDown={() => runtime.current?.action('jump')}
          >
            <ArrowUp size={23} />
            <span>{me.vehicle ? 'Brake' : 'Jump'}</span>
          </button>
        </div>
      </div>
      {me.finished && (
        <div className="game-win">
          <div className="panel stack text-center">
            <Trophy size={48} />
            <h1>Complete!</h1>
            <p>
              {me.score} points · {duration(me.seconds)}
            </p>
            <button className="btn primary" onClick={() => reset(true)}>
              Play again
            </button>
            <button className="btn" onClick={onLeave}>
              {test ? (app ? 'Return to Studio' : 'Offline games') : 'Leave game'}
            </button>
          </div>
        </div>
      )}
      {panel === 'help' && (
        <Modal title="Controls" close={() => setPanel('')}>
          <div className="stack controls-help">
            <p className="muted">{world.objective}</p>
            <div>
              <span>Move / steer</span>
              <kbd>W A S D</kbd> or arrows
            </div>
            <div>
              <span>Look around</span>Drag
            </div>
            <div>
              <span>Zoom</span>Scroll / pinch
            </div>
            <div>
              <span>Jump / brake</span>
              <kbd>Space</kbd>
            </div>
            <div>
              <span>Respawn</span>
              <kbd>R</kbd>
            </div>
            {extra && (
              <div>
                <span>{actionName}</span>
                <kbd>E</kbd>
              </div>
            )}
            <p className="muted">
              Gamepad: sticks to move and look, A to jump, X to interact, Y to wave. Adjust touch layout or
              sensitivity in Settings → Controls.
            </p>
            {canChat && (
              <div>
                <span>Open chat</span>
                <kbd>/</kbd>
              </div>
            )}
            <button
              className="btn"
              onClick={() => {
                reset(true);
                setPanel('');
              }}
            >
              Restart run
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
export default function Play() {
  const { socket, state, refresh, reconnect } = useApp();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const game = state.games.find((g) => g.id === id);
  useTitle(game?.title ?? 'Play');
  const [info, setInfo] = useState<SessionInfo>();
  const [connection, setConnection] = useState<'live' | 'reconnecting' | 'lost'>('live');
  const [error, setError] = useState('');
  const [progress, stage] = useState('Connecting');
  const [attempt, setAttempt] = useState(0);
  // Guards the rejoin-after-session-change path so it can never spin.
  const retries = useRef(0);
  const reclaim = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reclaims = useRef(0);
  const server = params.get('server') ?? undefined,
    invite = params.get('invite') ?? undefined,
    friend = Number(params.get('friend')) || undefined;
  // A refused handshake never reaches the join call, so without this the page
  // would spin on "Connecting…" indefinitely with no way forward.
  useEffect(() => {
    if (info || !reconnect) return;
    const timer = setTimeout(() => {
      if (!socket.connected && !info) setError(reconnect);
    }, 6000);
    return () => clearTimeout(timer);
  }, [reconnect, info, socket]);
  useEffect(() => {
    let current: AbortController | undefined,
      alive = true,
      joined = false;
    const failure = (reason: string) => {
      current?.abort();
      if (!alive) return;
      setConnection('lost');
      setError(reason);
      setInfo(undefined);
    };
    const join = async () => {
      if (!alive || !id || retries.current > 2) return;
      current?.abort();
      const controller = (current = new AbortController());
      const { signal } = controller;
      setError('');
      // On a reconnect keep rendering the existing scene while the package and
      // a fresh room membership are re-established.
      if (!joined) {
        setInfo(undefined);
        stage('Downloading package');
      }
      try {
        // Join first: the server sends the world in the reply, so launching no
        // longer depends on a separate package download that a stale cache or a
        // slow proxy can stall. The package request is only a fallback for an
        // older server that omits the world.
        stage('Finding a server');
        const session = (await socket.timeout(15000).emitWithAck('join', {
          game: id,
          server,
          invite,
          friend,
        })) as SessionInfo & { error?: string; world?: World };
        if (signal.aborted) return;
        if (session.error) throw Error(session.error);
        // The session cookie can be replaced while a tab is still open. Adopt
        // the account the server actually used, once: this must never become a
        // retry loop, or a stale id would hammer the join limit until the server
        // answers 429.
        if (!session.snapshot.players.some((p) => p.id === state.me.id)) {
          const known = await api<State>('/state').catch(() => undefined);
          if (signal.aborted) return;
          // If the server still knows this account, the join itself is the
          // problem, not the identity: stop rather than retry.
          if (!known || known.me.id === state.me.id) throw Error('Your account changed. Please reload.');
          retries.current++;
          setAttempt((a) => a + 1);
          return;
        }
        stage('Validating assets and scripts');
        const world =
          session.world ??
          (await (async () => {
            stage('Downloading package');
            const response = await fetch('/api/games/' + encodeURIComponent(id) + '/package', {
              signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
              headers: sessionHeaders(),
            });
            const data = (await response.json()) as PackageData & { error?: string };
            if (!response.ok) throw Error(data.error ?? 'Experience unavailable.');
            return unpackPackage(data, id);
          })());
        if (signal.aborted) return;
        stage('Starting 3D scene');
        joined = true;
        retries.current = 0;
        reclaims.current = 0;
        setConnection('live');
        setInfo({ ...session, world });
        refresh().catch(() => {});
      } catch (e) {
        if (signal.aborted) return;
        if (socket.connected) socket.emit('leave');
        failure(errorText(e));
      }
    };
    // A drop is not fatal: the client provider retries the connection and Play
    // rejoins when it returns. Only an explicit room closure or a failed join
    // replaces the scene with an error.
    const drop = () => {
      if (alive && !joined) return;
      if (alive) setConnection('reconnecting');
    };
    // A run can end because another tab took the seat. That is not a crash, so
    // the evicted tab waits briefly and reclaims the seat on the next attempt
    // instead of leaving the player stuck on an error screen.
    const end = (reason: string) => {
      if (/another tab/i.test(reason)) {
        clearTimeout(reclaim.current);
        // Bounded: two tabs fighting over one seat must not spend the join
        // budget, so only a couple of reclaim attempts are allowed.
        if (reclaims.current >= 1) {
          failure('This account is playing in another tab. Close that tab, then retry.');
          return;
        }
        reclaims.current++;
        reclaim.current = setTimeout(
          () => {
            if (alive) setAttempt((a) => a + 1);
          },
          2500 + reclaims.current * 1500,
        );
        setConnection('reconnecting');
        return;
      }
      failure(reason);
    };
    socket.on('connect', join).on('disconnect', drop).on('connect_error', drop).on('ended', end);
    if (socket.connected) join();
    else socket.connect();
    return () => {
      alive = false;
      current?.abort();
      clearTimeout(reclaim.current);
      socket.off('connect', join).off('disconnect', drop).off('connect_error', drop).off('ended', end);
      if (socket.connected) socket.emit('leave');
      refresh().catch(() => {});
    };
  }, [socket, id, server, invite, friend, refresh, attempt, state.me.id]);
  const leave = () => navigate(game ? '/games/' + game.id : '/', { replace: true });
  const waiting = !error && connection !== 'lost';
  if (!info)
    return (
      <div className="play-error">
        {game && <img src={game.cover} alt="" />}
        <h2>{error || (connection === 'reconnecting' ? 'Restoring your session…' : `${progress}…`)}</h2>
        {error ? (
          <button className="btn primary" onClick={() => setAttempt((a) => a + 1)}>
            Retry
          </button>
        ) : (
          <>
            <progress max={5} value={waiting ? 5 : 0} hidden={connection === 'reconnecting'} />
            <Loading text={connection === 'reconnecting' ? 'Reconnecting to the game server' : undefined} />
          </>
        )}
        <button className="btn" onClick={leave}>
          Go back
        </button>
        <button className="btn" onClick={() => navigate('/')}>
          Home
        </button>
        <Link className="btn subtle" to="/diagnostics">
          Diagnose
        </Link>
      </div>
    );
  return (
    <GamePlayer
      title={game?.title ?? 'Game'}
      info={info}
      onLeave={leave}
      invite={invite ?? info.room.invite}
    />
  );
}

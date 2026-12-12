import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useApp } from '../client';
import { useTitle } from '../components/common';

// A support page that performs the same steps as Play and reports the literal
// result of each one. It exists so a failure in someone else's browser can be
// quoted back verbatim instead of guessed at.
type Step = { name: string; state: 'run' | 'ok' | 'fail'; detail: string };

export default function Diagnostics() {
  useTitle('Diagnostics');
  const { state, socket, refresh } = useApp();
  const [steps, setSteps] = useState<Step[]>([]);
  const [game, setGame] = useState('sky');
  const [running, setRunning] = useState(false);
  const push = (step: Step) => setSteps((list) => [...list, step]);
  const update = (name: string, patch: Partial<Step>) =>
    setSteps((list) => list.map((s) => (s.name === name ? { ...s, ...patch } : s)));

  const run = async () => {
    setSteps([]);
    setRunning(true);
    const online = navigator.onLine;
    push({
      name: 'Network',
      state: online ? 'ok' : 'fail',
      detail: online ? 'Online' : 'Browser reports offline',
    });

    const secure = location.protocol;
    push({
      name: 'Page origin',
      state: 'ok',
      detail: `${secure}//${location.host}${location.pathname}`,
    });

    let cookie: Step;
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      const body = await res.json();
      cookie = {
        name: 'Session',
        state: res.ok ? 'ok' : 'fail',
        detail: res.ok ? `HTTP ${res.status} · ${body.me?.display} (${body.me?.role})` : `HTTP ${res.status}`,
      };
    } catch (e) {
      cookie = { name: 'Session', state: 'fail', detail: String(e) };
    }
    push(cookie);

    let ticket: Step;
    try {
      const res = await fetch('/api/socket-ticket', { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      ticket = {
        name: 'Socket ticket',
        state: res.ok ? 'ok' : 'fail',
        detail: res.ok ? 'Issued' : `HTTP ${res.status} ${body.error ?? ''}`,
      };
    } catch (e) {
      ticket = { name: 'Socket ticket', state: 'fail', detail: String(e) };
    }
    push(ticket);

    let pack: Step;
    try {
      const res = await fetch('/api/games/' + encodeURIComponent(game) + '/package', {
        cache: 'no-store',
      });
      const body = await res.json().catch(() => ({}));
      pack = {
        name: 'Game package',
        state: res.ok ? 'ok' : 'fail',
        detail: res.ok
          ? `${body.revision?.slice(0, 12) ?? 'no revision'} · ${body.objects?.length ?? '?'} parts`
          : `HTTP ${res.status} ${body.error ?? ''}`,
      };
    } catch (e) {
      pack = { name: 'Game package', state: 'fail', detail: String(e) };
    }
    push(pack);

    const socketStep: Step = {
      name: 'Socket connection',
      state: socket.connected ? 'ok' : 'fail',
      detail: socket.connected ? `Connected via ${socket.io.engine.transport.name}` : 'Not connected',
    };
    push(socketStep);
    if (!socket.connected) {
      await new Promise((ok) => {
        const timer = setTimeout(ok, 6000);
        socket.once('connect', () => {
          clearTimeout(timer);
          ok(undefined);
        });
      });
      update('Socket connection', {
        state: socket.connected ? 'ok' : 'fail',
        detail: socket.connected
          ? `Connected via ${socket.io.engine.transport.name}`
          : 'Still not connected after 6s',
      });
    }

    if (socket.connected) {
      const name = 'Join ' + game;
      push({ name, state: 'run', detail: 'Waiting for the server…' });
      try {
        const result = (await socket.timeout(12000).emitWithAck('join', { game })) as {
          room?: { id: string; players: unknown[] };
          world?: unknown;
          error?: string;
        };
        update(name, {
          state: result.error ? 'fail' : 'ok',
          detail: result.error
            ? result.error
            : `room ${result.room?.id} · ${result.room?.players.length} players · world ${result.world ? 'received' : 'missing'}`,
        });
        socket.emit('leave');
      } catch (e) {
        update(name, { state: 'fail', detail: String(e) });
      }
    }

    refresh().catch(() => {});
    setRunning(false);
  };

  useEffect(() => {
    run();
    // Run once on open; the button re-runs it on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const failing = steps.filter((s) => s.state === 'fail');
  return (
    <div className="page stack">
      <h2>Connection diagnostics</h2>
      <p className="muted">
        This performs the same steps a game launch does and reports exactly what happens. If a game will not
        start, open this page and quote the lines that are red.
      </p>
      <div className="row wrap">
        <label className="row">
          Experience
          <select value={game} onChange={(e) => setGame(e.target.value)}>
            {state.games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" onClick={run} disabled={running}>
          {running ? 'Running…' : 'Run again'}
        </button>
      </div>
      <div className="panel stack">
        {steps.map((step) => (
          <div key={step.name} className="row spread">
            <span className="row">
              {step.state === 'ok' ? (
                <Check size={17} color="#34d881" />
              ) : step.state === 'fail' ? (
                <CircleAlert size={17} color="#ff7279" />
              ) : (
                <LoaderCircle size={17} className="spin" />
              )}
              <strong>{step.name}</strong>
            </span>
            <small className={step.state === 'fail' ? 'error-text' : 'muted'}>{step.detail}</small>
          </div>
        ))}
      </div>
      {!running && (
        <p className={failing.length ? 'error-text' : 'muted'}>
          {failing.length
            ? `${failing.length} step${failing.length === 1 ? '' : 's'} failed: ${failing
                .map((s) => s.name)
                .join(', ')}.`
            : 'Every step passed, so this browser can join a game right now.'}
        </p>
      )}
      <p className="muted">
        Try{' '}
        <Link className="text-link" to={'/play/' + game}>
          launching {game}
        </Link>{' '}
        afterwards.
      </p>
    </div>
  );
}

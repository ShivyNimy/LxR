import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp, useLoad } from '../client';
import { Modal } from './common';
import type { Person } from '../../shared/types';

export function Messages() {
  const { state, mutate, socket } = useApp();
  const [params, change] = useSearchParams();
  const friends = state.friends.filter((f) => f.role !== 'guide' && f.role !== 'official');
  const peer = friends.find((p) => p.id === Number(params.get('with'))) ?? friends[0];
  const [text, set] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const path = peer ? `/messages/${peer.id}` : null;
  const { data, reload, error } = useLoad<{ id: number; text: string; sender: number; created: number }[]>(
    path,
    state.notices[0]?.id,
  );
  useEffect(() => {
    socket.on('connect', reload);
    return () => {
      socket.off('connect', reload);
    };
  }, [socket, reload]);
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [data]);
  return (
    <section className="panel stack">
      <h3>Friend messages</h3>
      {!peer ? (
        <Link to="/friends?tab=Find" className="text-link">
          Find a friend to message
        </Link>
      ) : (
        <>
          <select
            aria-label="Conversation"
            value={peer.id}
            onChange={(e) => {
              set('');
              change({ tab: 'Messages', with: e.target.value });
            }}
          >
            {friends.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display} • @{p.username}
              </option>
            ))}
          </select>
          <div ref={end} className="thread stack-tight">
            {error ||
              data?.map((m) => (
                <div key={m.id} className={m.sender === state.me.id ? 'sent' : ''}>
                  <small>
                    {m.sender === state.me.id ? 'You' : peer.display} · {new Date(m.created).toLocaleString()}
                  </small>
                  <p>{m.text}</p>
                </div>
              ))}
            {!data?.length && !error && (
              <small>Messages are visible to the two participants. Never share private information.</small>
            )}
          </div>
          {state.preferences.allowMessages ? (
            <form
              className="row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await mutate(path!, { text })) {
                  set('');
                  reload();
                }
              }}
            >
              <input
                value={text}
                placeholder="Send a message"
                maxLength={600}
                onChange={(e) => set(e.target.value)}
              />
              <button className="btn primary" disabled={!text.trim()}>
                Send
              </button>
            </form>
          ) : (
            <Link className="text-link" to="/settings">
              Enable messages in Settings
            </Link>
          )}
        </>
      )}
    </section>
  );
}
export function Safety({ person }: { person: Person }) {
  const { state, mutate } = useApp();
  const [report, open] = useState(false);
  if (person.role === 'guide' || person.role === 'official' || state.me.id === person.id) return null;
  const blocked = state.blocked.some((p) => p.id === person.id);
  return (
    <div className="row wrap">
      <button
        className="btn small"
        onClick={() => {
          if (blocked || confirm('Remove this connection and block communication?'))
            mutate(
              '/safety/' + person.id,
              { action: blocked ? 'unblock' : 'block' },
              blocked ? 'Unblocked' : 'Blocked',
            );
        }}
      >
        {blocked ? 'Unblock' : 'Block'}
      </button>
      <button className="btn small" onClick={() => open(true)}>
        Report
      </button>
      {report && (
        <Modal title={'Report ' + person.display} close={() => open(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await mutate(
                  '/safety/' + person.id,
                  { action: 'report', reason: new FormData(e.currentTarget).get('reason') },
                  'Report recorded for the server operator.',
                )
              )
                open(false);
            }}
          >
            <label>
              What happened?
              <textarea name="reason" required maxLength={600} />
            </label>
            <button className="btn primary">Submit report</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

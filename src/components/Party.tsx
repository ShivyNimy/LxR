import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { PartyState } from '../../shared/types';
import { useApp } from '../client';
export function Party() {
  const { state, mutate } = useApp(),
    { current, invites } = state.party;
  const navigate = useNavigate();
  const [game, select] = useState(state.games[0]?.id ?? '');
  const act = (action: string, body: object = {}) => mutate<PartyState>('/party', { action, ...body });
  const host = current?.host === state.me.id;
  return (
    <div className="stack">
      {invites.map((i) => (
        <div className="panel row wrap" key={i.id}>
          {i.display} invited you to a party
          <button className="btn primary" onClick={() => act('accept', { party: i.id })}>
            Accept
          </button>
          <button className="btn" onClick={() => act('decline', { party: i.id })}>
            Decline
          </button>
        </div>
      ))}
      <div className="panel stack">
        {!current ? (
          <>
            <h3>Play together</h3>
            <p className="muted">Invite friends, choose an experience and join the same private server.</p>
            <button className="btn primary" onClick={() => act('create')}>
              Create party
            </button>
          </>
        ) : (
          <>
            <div className="row spread">
              <h3>Your party · {current.people.length}/12</h3>
              <button className="btn danger" onClick={() => act('leave')}>
                {host ? 'Disband' : 'Leave party'}
              </button>
            </div>
            {current.people.map((p) => (
              <div className="row spread" key={p.id}>
                <Link to={'/profile/' + p.id}>{p.display}</Link>
                <small>{p.id === current.host ? 'Host' : p.accepted ? 'Member' : 'Invited'}</small>
              </div>
            ))}
            {current.game && (
              <Link className="btn primary" to={`/play/${current.game}?server=${current.server}`}>
                Join {state.games.find((g) => g.id === current.game)?.title ?? 'game'}
              </Link>
            )}
            {host && (
              <>
                <label>
                  Experience
                  <select value={game} onChange={(e) => select(e.target.value)}>
                    {state.games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn primary"
                  onClick={async () => {
                    const p = await act('start', { game });
                    if (p?.current?.server) navigate(`/play/${game}?server=${p.current.server}`);
                  }}
                >
                  {current.game ? 'Replace party server' : 'Start party server'}
                </button>
                <h3>Invite friends</h3>
                {state.friends
                  .filter(
                    (p) =>
                      p.role !== 'guide' &&
                      p.role !== 'official' &&
                      !current.people.some((m) => m.id === p.id),
                  )
                  .map((p) => (
                    <div className="row spread" key={p.id}>
                      {p.display}
                      <button className="btn small" onClick={() => act('invite', { other: p.id })}>
                        Invite
                      </button>
                    </div>
                  ))}
                {!state.friends.some((p) => p.role !== 'guide') && (
                  <Link className="text-link" to="/friends?tab=Find">
                    Find friends to invite
                  </Link>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

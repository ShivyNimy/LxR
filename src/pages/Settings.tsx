import { Controls } from '../components/Controls';
import { ApplicationSettings } from '../application';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Shirt } from 'lucide-react';
import { api, useApp } from '../client';
import { Portrait } from '../components/Portrait';
import { Modal, PageTitle, useTitle } from '../components/common';

export default function Settings() {
  const { state, auth, logout, mutate, refresh, resetConnection } = useApp();
  const { me } = state;
  const [changing, setChanging] = useState(false);
  // Touch devices have no drag look: cap the default camera speed and let the
  // stored preference take over once the player adjusts it in Settings.
  const [physical] = useState(
    () => matchMedia('(any-pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches,
  );
  useEffect(() => {
    if (!physical || localStorage.getItem('lxr.touch')) return;
    localStorage.setItem('lxr.touch', '1');
    // A custom saved value is never overwritten; the mutation is silent so it
    // doesn't interrupt the player with a toast on their first visit.
    api<{ ok: boolean }>('/preferences', { sensitivity: 0.7 })
      .then(refresh)
      .catch(() => {});
  }, [physical, mutate]);
  const navigate = useNavigate();
  useTitle('Settings');
  const profile = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    mutate('/account', Object.fromEntries(new FormData(e.currentTarget)), 'Profile saved');
  };
  const change = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await mutate('/password', Object.fromEntries(new FormData(e.currentTarget)), 'Password updated')) {
      resetConnection();
      setChanging(false);
    }
  };
  return (
    <div className="settings-page">
      <PageTitle title="Settings" />
      <div className="stack">
        <section className="panel stack">
          <div className="row spread wrap">
            <Link className="row" to={'/profile/' + me.id}>
              <Portrait person={me} size={61} />
              <div>
                <h3>{me.display}</h3>
                <span className="muted">@{me.username}</span>
              </div>
            </Link>
            <Link className="btn" to="/avatar">
              <Shirt size={18} />
              Edit avatar
            </Link>
          </div>
          <hr />
          {me.role === 'guest' ? (
            <div className="stack">
              <div>
                <h3>Guest account</h3>
                <p className="muted">Sign up to keep your own progress, purchases and creations.</p>
              </div>
              <div className="row">
                <button className="btn primary" onClick={() => auth('register')}>
                  Sign up
                </button>
                <button className="btn" onClick={() => auth('login')}>
                  Log in
                </button>
              </div>
            </div>
          ) : (
            <div className="row wrap">
              <button className="btn" onClick={() => setChanging(true)}>
                <KeyRound size={17} />
                Change password
              </button>
              <button
                className="btn danger"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
              >
                <LogOut size={17} />
                Log out
              </button>
            </div>
          )}
        </section>
        <form key={me.id} className="panel stack" onSubmit={profile}>
          <h3>Public profile</h3>
          <label>
            Display name
            <input name="display" maxLength={30} required defaultValue={me.display} />
          </label>
          <label>
            About
            <textarea
              name="bio"
              maxLength={320}
              defaultValue={me.bio}
              placeholder="Tell people a little about yourself…"
            />
          </label>
          <div className="row">
            <button className="btn primary">Save changes</button>
            <Link className="btn" to={'/profile/' + me.id}>
              View profile
            </Link>
          </div>
        </form>
        <section className="panel stack">
          <h3>Privacy & safety</h3>
          {(
            [
              ['allowMessages', 'Messages from friends'],
              ['allowInvites', 'Party invitations'],
              ['showActivity', 'Show online status, friend joins and recent games'],
              ['gameChat', 'In-game chat'],
            ] as const
          ).map(([k, label]) => (
            <label className="row" key={k}>
              <input
                type="checkbox"
                checked={state.preferences[k]}
                onChange={(e) => mutate('/preferences', { [k]: e.target.checked })}
              />
              {label}
            </label>
          ))}
          <small>
            Players in a room can still see each other. Block or report someone from their profile.
          </small>
          {state.blocked.map((p) => (
            <div className="row spread" key={p.id}>
              {p.display}
              <button className="btn small" onClick={() => mutate('/safety/' + p.id, { action: 'unblock' })}>
                Unblock
              </button>
            </div>
          ))}
        </section>
        <Controls />
        <ApplicationSettings />
      </div>
      {changing && (
        <Modal title="Change password" close={() => setChanging(false)}>
          <form className="stack" onSubmit={change}>
            <label>
              Current password
              <input required type="password" minLength={8} name="current" autoComplete="current-password" />
            </label>
            <label>
              New password
              <input
                required
                type="password"
                minLength={8}
                maxLength={128}
                name="password"
                autoComplete="new-password"
              />
            </label>
            <p className="muted">This will log out your other sessions.</p>
            <button className="btn primary">Update password</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

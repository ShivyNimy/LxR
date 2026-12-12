import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api, errorText, useApp, type AuthMode } from '../client';
import { Modal } from './common';

export function AuthDialog({ initial, close }: { initial: AuthMode; close: () => void }) {
  const [mode, setMode] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const { refresh, resetConnection, notify } = useApp();
  const navigate = useNavigate();
  const signup = mode === 'register';
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await api('/auth/' + mode, fields);
      await refresh();
      resetConnection();
      close();
      navigate('/');
      notify(signup ? 'Account created!' : 'Welcome back!');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={signup ? 'Create an account' : 'Log in to LXR'} close={close}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">
          {signup
            ? 'Keep your games, purchases and avatar across devices.'
            : 'Use your LXR username and password to continue.'}
        </p>
        <label>
          Username
          <input
            autoComplete="username"
            required
            minLength={3}
            maxLength={24}
            name="username"
            placeholder="Your username"
            pattern="[a-zA-Z0-9_]+"
          />
        </label>
        <label>
          Password
          <div className="password-input">
            <input
              type={show ? 'text' : 'password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
              required
              minLength={8}
              maxLength={128}
              name="password"
              placeholder="At least 8 characters"
            />
            <button
              className="icon-btn"
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? 'Hide password' : 'Show password'}
            >
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary large" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}
        </button>
        <div className="text-center muted">
          {signup ? 'Already have an account?' : 'New to LXR?'}{' '}
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setError('');
              setMode(signup ? 'login' : 'register');
            }}
          >
            {signup ? 'Log in' : 'Sign up'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

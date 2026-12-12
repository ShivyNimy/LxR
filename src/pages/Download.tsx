import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Apple,
  Check,
  CircleAlert,
  Download,
  Globe,
  Monitor,
  ShieldCheck,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { useApp } from '../client';
import { useTitle } from '../components/common';
import { version } from '../../package.json';

type File = { name: string; size: number; sha: string };

const bytes = (n: number) =>
  n > 1_000_000_000
    ? (n / 1_000_000_000).toFixed(1) + ' GB'
    : n > 1_000_000
      ? Math.round(n / 1_000_000) + ' MB'
      : Math.round(n / 1000) + ' KB';

// The download page reads its own release directory, so the checksums and sizes
// shown here are the files actually on disk rather than numbers typed by hand.
export default function DownloadPage() {
  useTitle('Download LXR');
  const { notify } = useApp();
  const [files, setFiles] = useState<File[]>();
  const [failed, setFailed] = useState('');
  useEffect(() => {
    fetch('/api/downloads', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((data: { files: File[] }) => setFiles(data.files))
      .catch((e) => setFailed(String(e.message ?? e)));
  }, []);
  const find = (match: string) => files?.find((f) => f.name.includes(match));
  const install = async () => {
    if (!('serviceWorker' in navigator)) {
      notify('Install from your browser menu: Add to Home Screen.', true);
      return;
    }
    notify('Use your browser menu → Install app, or Share → Add to Home Screen.');
  };

  const platforms = [
    {
      key: 'windows',
      icon: <Monitor size={22} />,
      title: 'Windows',
      note: 'Windows 10 and 11, 64-bit',
      match: 'Setup-x64.exe',
      package: 'Installer',
      verified: 'Static inspection only — not run on Windows hardware, unsigned.',
    },
    {
      key: 'linux',
      icon: <Terminal size={22} />,
      title: 'Linux',
      note: 'AppImage, no installation needed',
      match: 'AppImage',
      package: 'AppImage',
      verified: 'Launched and verified on Linux x86-64.',
    },
    {
      key: 'deb',
      icon: <Terminal size={22} />,
      title: 'Linux (Debian/Ubuntu)',
      note: 'System package for apt-based distributions',
      match: '.deb',
      package: 'Debian package',
      verified: 'Launched and verified on Linux x86-64.',
    },
    {
      key: 'macos',
      icon: <Apple size={22} />,
      title: 'macOS',
      note: 'Apple silicon (arm64), archive',
      match: 'macOS',
      package: 'Archive',
      verified: 'Static inspection only — not run on macOS hardware, unsigned.',
    },
  ];

  return (
    <div className="page stack download">
      <header className="stack-tight">
        <h1>Get LXR v{version}</h1>
        <p className="muted">
          Install the app on desktop, or play in any browser with nothing to download. One account works
          across all of them on the same server.
        </p>
      </header>

      <section className="panel stack">
        <div className="row spread wrap">
          <div className="row">
            <Globe size={22} />
            <div>
              <strong>Play in the browser</strong>
              <div className="muted">Nothing to install · works on phone, tablet and desktop</div>
            </div>
          </div>
          <div className="row wrap">
            <button className="btn" onClick={install}>
              <Download size={17} />
              Add to device
            </button>
            <Link className="btn primary" to="/">
              Play now
            </Link>
          </div>
        </div>
        <small className="muted">
          Adding it to your home screen caches the shell so it opens full-screen. Offline you can still use{' '}
          <strong>Offline play</strong> for a local practice world.
        </small>
      </section>

      <section className="stack">
        <h3>Desktop apps</h3>
        {failed && (
          <p className="error-text">
            <CircleAlert size={16} /> Could not read the release folder: {failed}
          </p>
        )}
        {!files && !failed && <div className="loader" />}
        <div className="download-grid">
          {platforms.map((p) => {
            const file = find(p.match);
            return (
              <article key={p.key} className="panel stack-tight">
                <div className="row">
                  {p.icon}
                  <strong>{p.title}</strong>
                </div>
                <small className="muted">{p.note}</small>
                {file ? (
                  <>
                    <a className="btn primary" href={'/downloads/' + encodeURIComponent(file.name)} download>
                      <Download size={17} />
                      {p.package} · {bytes(file.size)}
                    </a>
                    <small className="muted mono">SHA-256 {file.sha.slice(0, 24)}…</small>
                  </>
                ) : (
                  <small className="muted">Not built yet — run the desktop build.</small>
                )}
                <small className={/verified on Linux/.test(p.verified) ? 'row muted' : 'row muted'}>
                  <ShieldCheck size={14} /> {p.verified}
                </small>
              </article>
            );
          })}
        </div>
      </section>

      <section className="panel stack">
        <div className="row">
          <ShieldCheck size={20} />
          <strong>Verify your download</strong>
        </div>
        <p className="muted">
          Every file below is listed with its SHA-256 hash. Compare it before running an installer —
          especially for the Windows and macOS builds, which are unsigned.
        </p>
        <pre className="checksums">{files?.map((f) => `${f.sha}  ${f.name}`).join('\n') ?? 'Loading…'}</pre>
        <small className="muted">
          Windows and macOS packages are built and inspected but have never been run on that hardware, and
          none of the builds are code-signed. Expect a “unknown publisher” warning on Windows and Gatekeeper
          on macOS.
        </small>
      </section>

      <section className="stack">
        <h3>Phones and tablets</h3>
        <div className="panel stack-tight">
          <div className="row">
            <Smartphone size={20} />
            <strong>Install as a web app</strong>
          </div>
          <ul className="muted">
            <li>
              <strong>iPhone / iPad:</strong> in Safari, tap the Share button, then Add to Home Screen.
            </li>
            <li>
              <strong>Android:</strong> in Chrome, open the menu and tap Install app, or Add to Home screen.
            </li>
            <li>Touch controls appear automatically, with joystick size and side in Settings.</li>
            <li>Accounts and creations need the server; offline practice mode is local only.</li>
          </ul>
        </div>
      </section>

      <section className="panel stack-tight">
        <div className="row">
          <Check size={18} />
          <strong>Self-host it</strong>
        </div>
        <small className="muted">
          LXR runs on a long-lived Node host: <code>npm install &amp;&amp; npm run build</code>, then{' '}
          <code>npm start</code>. It needs a writable SQLite file and a proxy that forwards WebSocket
          upgrades. Serverless hosts such as Vercel cannot run it.
        </small>
      </section>
    </div>
  );
}

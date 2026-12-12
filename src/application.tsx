import { useState } from 'react';
import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { useApp } from './client';
import { version } from '../package.json';

let installer: (Event & { prompt: () => Promise<void> }) | undefined;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installer = event as typeof installer;
});
window.addEventListener('appinstalled', () => (installer = undefined));
const native = location.hostname === 'app.lxr.invalid';
if (import.meta.env.PROD && 'serviceWorker' in navigator && !native) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  // A cached shell from an older build would otherwise keep serving removed
  // chunk files and stall on requests the new server no longer matches. Check
  // for a new build on load and whenever the tab is brought back, and adopt it
  // without asking: LXR is a game client, not a document editor.
  navigator.serviceWorker.ready.then((registration) => {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    const adopt = (worker: ServiceWorker | null) => {
      // `waiting` means a newer worker is installed and idle: activate it.
      if (worker) worker.postMessage('APPLY');
    };
    const check = () => {
      registration
        .update()
        .then(() => adopt(registration.waiting))
        .catch(() => {});
      // A first install has no controller yet; taking over is safe here.
      if (registration.waiting) adopt(registration.waiting);
    };
    check();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    setInterval(check, 10 * 60 * 1000);
  });
}
export function ApplicationSettings() {
  const { socket, refresh, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const install = async () => {
    if (installer) {
      const event = installer;
      installer = undefined;
      await event.prompt();
    } else notify('Use your browser menu → Install app or Share → Add to Home Screen.');
  };
  const check = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (!registration) {
        notify('Updates require an installed web app on a secure connection.');
        return;
      }
      await registration.update();
      const worker = registration.installing;
      if (worker)
        await new Promise<void>((resolve) =>
          worker.addEventListener('statechange', () => {
            if (['installed', 'redundant'].includes(worker.state)) resolve();
          }),
        );
      if (!registration.waiting) {
        notify('No pending updates.');
        return;
      }
      if (confirm('Apply the new version and reload LXR?')) {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
        registration.waiting.postMessage('APPLY');
      }
    } catch {
      notify('Cannot check for updates while offline.', true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel stack">
      <h3>Application · v{version}</h3>
      <small>
        {socket.connected ? 'Connected' : 'Connecting'} • {location.host} — sign in on this server to access
        your account on other devices.
      </small>
      <div className="row wrap">
        <button
          className="btn"
          onClick={() =>
            refresh()
              // An expired session already shows its own explanation.
              .then((ok) => ok && notify('Account synchronized'))
              .catch(() => notify('Sync failed', true))
          }
        >
          <RefreshCw size={17} />
          Sync now
        </button>
        {!matchMedia('(display-mode: standalone)').matches && (
          <button className="btn" onClick={install}>
            <Download size={17} />
            Install app
          </button>
        )}
        {import.meta.env.PROD && 'serviceWorker' in navigator && (
          <button className="btn" disabled={busy} onClick={check}>
            Check for updates
          </button>
        )}
        <a className="btn" href="/practice">
          <WifiOff size={16} />
          Offline play
        </a>
      </div>
    </section>
  );
}

// Native packages bundle this entry, the simulation worker, Node, licenses and the compiled app.
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createApp } from './app';
import { frontend } from './frontend';

process.umask(0o077);
const flags = process.argv.slice(2),
  serve = flags.includes('--serve');
const data =
  process.env.LXR_HOME ||
  join(
    process.platform === 'win32'
      ? process.env.LOCALAPPDATA || homedir()
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support')
        : process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'),
    'LXR',
  );
mkdirSync(data, { recursive: true });
function log(message: string) {
  console.log(message);
  appendFileSync(join(data, 'launcher.log'), new Date().toISOString() + ' ' + message + '\n');
}
function open(url: string) {
  if (serve || flags.includes('--no-browser')) return;
  // No shell, no developer environment or shell interpolation. Prefer a standalone app window.
  const win = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
    .filter((s): s is string => !!s)
    .flatMap((root) => [
      join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ]);
  const choices =
    process.platform === 'win32'
      ? win
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          ]
        : [
            '/usr/bin/chromium',
            '/usr/bin/google-chrome',
            '/usr/bin/chromium-browser',
            '/usr/bin/brave-browser',
          ];
  const browser = choices.find((p) => existsSync(p));
  const cmd =
    browser ??
    (process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open');
  const child = spawn(cmd, browser ? ['--app=' + url] : [url], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => log('Unable to open a WebGL 2 browser automatically.'));
  child.unref();
}
function launch() {
  const remote = flags.find((f) => f.startsWith('--server='))?.slice(9) ?? process.env.LXR_ORIGIN;
  if (remote && !serve) {
    const url = new URL(remote);
    if (url.protocol !== 'https:' || url.username || url.password || url.href !== url.origin + '/')
      throw Error('A server must be an HTTPS origin.');
    open(url.href);
    return;
  }
  const port = Number(process.env.LXR_PORT ?? 17481);
  const { http, app, rooms, store } = createApp(join(data, 'lxr.sqlite'), !serve);
  const url = 'http://localhost:' + port;
  app.get('/launcher.json', (_req, res) => res.json({ app: 'LXR', version: 2, local: !serve }));
  frontend(app, join(__dirname, 'web'));
  let last = Date.now(),
    closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    rooms.close();
    http.closeAllConnections();
    store.db.close();
    log('LXR stopped');
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  http.on('error', async (e) => {
    if ('code' in e && e.code === 'EADDRINUSE' && !serve) {
      try {
        const res = await fetch(url + '/launcher.json', {
          signal: AbortSignal.timeout(2000),
          redirect: 'error',
        });
        const app = (await res.json()) as { app: string; local: boolean };
        if (app.app === 'LXR' && app.local) {
          open(url);
          shutdown();
          return;
        }
      } catch {
        /* Report the port collision below. */
      }
    }
    log('Unable to start. Check LXR_PORT: ' + e.message);
    process.exit(1);
  });
  http.listen(port, '0.0.0.0', () => {
    log('LXR ' + (serve ? 'shared host' : 'local session') + ' on port ' + port);
    open(url);
    if (!serve && !flags.includes('--no-browser'))
      setInterval(() => {
        if (rooms.io.engine.clientsCount) last = Date.now();
        else if (Date.now() - last > 120000) shutdown();
      }, 10000);
  });
}
launch();

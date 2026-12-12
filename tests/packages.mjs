import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
const root = mkdtempSync(join(tmpdir(), 'lxr-packages-'));
const dir = resolve(process.env.LXR_OUT ?? 'release');
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' });
const portServer = createServer().listen(0, '0.0.0.0');
await once(portServer, 'listening');
const port = portServer.address().port;
portServer.close();
const url = 'http://localhost:' + port;
async function launch(cmd, args) {
  let s, b;
  const child = spawn(cmd, [...args, '--no-browser'], {
    cwd: root,
    env: {
      ...process.env,
      LXR_HOME: root + '/db',
      LXR_PORT: String(port),
      NODE_PATH: '',
      PATH: '/usr/bin:/bin',
    },
  });
  const gone = once(child, 'exit');
  child.stderr.on('data', (b) => console.error(String(b).slice(-550)));
  try {
    await new Promise((ok, fail) => {
      const t = setTimeout(() => fail(Error('No startup log')), 20000);
      child.stdout.on('data', (data) => {
        if (String(data).includes('on port')) {
          clearTimeout(t);
          ok();
        }
      });
      gone.then(() => {
        clearTimeout(t);
        fail(Error('Process exited'));
      });
    });
    const response = await fetch(url + '/api/state');
    const state = await response.json();
    const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.ok(state.games.length >= 11);
    s = io(url, { transports: ['websocket'], extraHeaders: { cookie, origin: url }, reconnection: false });
    const joined = await s.timeout(5000).emitWithAck('join', { game: 'sky' });
    assert.ok(joined.snapshot.players.some((p) => p.id === state.me.id));
    s.close();
    if (process.env.CHROMIUM) {
      const { chromium } = await import('playwright-core');
      b = await chromium.launch({
        executablePath: process.env.CHROMIUM,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      });
      const p = await b.newPage({ viewport: { width: 700, height: 500 } });
      p.setDefaultTimeout(15000);
      await p.goto(url + '/play/prism');
      await p.waitForSelector('canvas');
      await p.keyboard.press('e');
      await p.locator('.scoreboard').filter({ hasText: '1 / 9' }).waitFor();
      await p.locator('.leave-game').click();
      await p.waitForSelector('.detail-image');
    }
    console.log('Launched', cmd, 'with account, socket worker' + (b ? ' and rendered 3D action' : ''));
  } finally {
    s?.close();
    await b?.close();
    child.kill('SIGTERM');
    await gone;
  }
}
try {
  const image = join(dir, 'LXR-x86_64.AppImage');
  const deb = join(dir, 'lxr_2.0.0_amd64.deb');
  assert.ok(Number(run(image, '--appimage-offset')) > 1000);
  await launch(image, []);
  run('dpkg-deb', '-x', deb, root + '/deb');
  assert.ok(readFileSync(root + '/deb/usr/bin/lxr', 'utf8').includes('/opt/lxr/launch.cjs'));
  await launch(root + '/deb/opt/lxr/node', [root + '/deb/opt/lxr/launch.cjs']);
  run('unzip', '-tq', dir + '/LXR-Setup-x64.exe');
  run('unzip', '-q', dir + '/LXR-Setup-x64.exe', '-d', root + '/win');
  for (const exe of [dir + '/LXR-Setup-x64.exe', root + '/win/node.exe', root + '/win/LXR.exe']) {
    const bytes = readFileSync(exe);
    assert.equal(bytes.toString('ascii', 0, 2), 'MZ');
    assert.equal(bytes.readUInt16LE(bytes.readUInt32LE(60) + 4), 0x8664);
  }
  run('tar', 'xf', dir + '/LXR-macOS-arm64.tar.xz');
  const mac = readFileSync(root + '/LXR.app/Contents/Resources/node');
  assert.equal(mac.readUInt32LE(0), 0xfeedfacf);
  assert.equal(mac.readUInt32LE(4), 0x0100000c);
  console.log('Static inspection only: Windows x64 PE/ZIP and macOS arm64 Mach-O');
} finally {
  rmSync(root, { recursive: true, force: true });
}

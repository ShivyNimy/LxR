import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offline-shell',
      apply: 'build',
      writeBundle(options) {
        const dir = options.dir!;
        const files = readdirSync(dir, { recursive: true, encoding: 'utf8' })
          .filter((f) => /\.(?:js|css|html|woff2|webp|svg|png|webmanifest)$/.test(f) && f !== 'sw.js')
          .map((f) => '/' + f.replaceAll('\\', '/'))
          .sort();
        const hash = createHash('sha256');
        for (const file of files) hash.update(readFileSync(dir + file));
        const worker = readFileSync('tools/worker.js', 'utf8');
        writeFileSync(
          dir + '/sw.js',
          `const CACHE="lxr-shell-${hash.update(worker).digest('hex').slice(0, 16)}",FILES=${JSON.stringify(files)};\n` +
            worker,
        );
      },
    },
  ],
  server: {
    allowedHosts: ['.e2b.app'],
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/*.sqlite*', '**/server/**'],
    },
  },
  build: {
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
    chunkSizeWarningLimit: 650,
  },
});

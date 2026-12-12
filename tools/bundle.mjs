import { build } from 'esbuild';
import { rmSync, readFileSync, cpSync, mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const dir = 'build/core';
rmSync(dir, { force: true, recursive: true });
mkdirSync(dir, { recursive: true });
for (const [entry, file] of [
  ['desktop', 'launch'],
  ['simulation-worker', 'worker'],
])
  await build({
    entryPoints: [`server/${entry}.ts`],
    outfile: `${dir}/${file}.cjs`,
    platform: 'node',
    target: 'node22',
    bundle: true,
    format: 'cjs',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.url': 'bundleURL' },
    banner: { js: `var bundleURL = require('node:url').pathToFileURL(__filename).href;` },
    external: ['bufferutil', 'utf-8-validate'],
    legalComments: 'eof',
  });
writeFileSync(dir + '/load-worker.mjs', "import './worker.cjs';\n");
cpSync('dist', dir + '/web', { recursive: true });
// Include transitive notices for production code, including browser code and fonts.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
let licenses = 'LXR • third-party notices\n';
for (const [source, meta] of Object.entries(lock.packages)) {
  if (!source || meta.dev || !existsSync(source)) continue;
  const list = readdirSync(source).filter((f) => /^(licen[cs]e|ofl|copying|notice)([.\-].*)?$/i.test(f));
  licenses += `\n${source} ${meta.version} (${meta.license})\n`;
  for (const f of list) licenses += readFileSync(join(source, f), 'utf8') + '\n';
}
writeFileSync(dir + '/THIRD-PARTY.txt', licenses);

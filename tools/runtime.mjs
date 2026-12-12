import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const runtimes = {
  'node-bin-darwin-arm64':
    'J2YrVGj0/LythtY6/W9J9bZFF+kuvbPnyMhvQt6qibCQVhySAzlAU2HZUMYTT36bInRYNdmi2bblTDpO9wLvLw==',
  'node-linux-x64':
    'vZYPlB3Ivt4JXaj4/JyQy3FOgL8BrEwEoNMhjDA5NgzfkuuoYq3alI41jqdAMjOXbTp1Uc4mLtkU4YJFeVkKIw==',
  'node-win-x64': 'kcGI+31u7rooH/vOQqZI5LE3VgMqc9HtShJFJUS66gOHkkQtA15jDr0ZTKKdRRQh0U8UMFr3pTEhtyLyb855RA==',
};
const cwd = '.cache/deps';
mkdirSync(cwd, { recursive: true });
for (const [name, sha] of Object.entries(runtimes)) {
  const dir = `${name}-22.24.0`,
    archive = dir + '.tgz';
  if (!existsSync(cwd + '/' + archive))
    execFileSync('npm', ['pack', name + '@22.24.0', '--ignore-scripts', '--silent'], { cwd });
  if (
    createHash('sha512')
      .update(readFileSync(cwd + '/' + archive))
      .digest('base64') !== sha
  )
    throw Error('Unexpected Node archive: ' + archive);
  mkdirSync(cwd + '/' + dir, { recursive: true });
  execFileSync('tar', ['xzf', archive, '--strip-components=1', '-C', dir], { cwd });
}

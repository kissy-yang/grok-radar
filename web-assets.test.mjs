import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');

test('all bundled modules parse before the native app loads them', () => {
  for (const name of read('mac/web-assets.txt').trim().split(/\r?\n/)) {
    if (!name.endsWith('.mjs')) continue;
    assert.match(name, /^[a-z0-9-]+\.mjs$/);
    const file = fileURLToPath(new URL(name, import.meta.url));
    const check = spawnSync(process.execPath, ['--check', file], {encoding: 'utf8'});
    assert.equal(check.status, 0, check.stderr);
  }
});

test('the Mac allowlist contains exactly the resources reachable from the workbench', () => {
  const manifest = read('mac/web-assets.txt').trim().split(/\r?\n/);
  const reachable = new Set(['index.html']);
  for (const file of reachable) {
    const source = read(file);
    const imports = file.endsWith('.html') ? /(?:href|src)="(?:\.\/)?([^"#]+\.(?:css|mjs))"/g :
      /(?:from|import)\s*['"]\.\/([^'"]+)['"]/g;
    for (const [, name] of source.matchAll(imports)) reachable.add(name);
  }
  for (const file of manifest) assert.match(file, /^[a-z0-9-]+\.(html|css|mjs)$/);
  assert.deepEqual(manifest.sort(), [...reachable].sort());
});

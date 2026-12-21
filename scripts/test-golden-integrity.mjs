import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'golden-integrity-'));
const src = join(dir, 'input.md'), dst = join(dir, 'cases.json');
const script = fileURLToPath(new URL('./recette/golden-cases.py', import.meta.url));
const input = `### Phase A · Test
| ID | Étape | Attendu | À regarder | Source | Qui |
| --- | --- | --- | --- | --- | --- |
| A.1 | One | Yes | OK | A.22 | MILED |
### Phase K · Test
| ID | Étape | Attendu | Qui |
| --- | --- | --- | --- |
| K.1 | Two | Yes | PROD-LECTURE |
### Phase M · Test
| Groupe | Page | Points propres à regarder |
| --- | --- | --- |
| General | Home | OK |`;
function run(text, error) {
  writeFileSync(src, text);
  const res = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', script, src, dst], { encoding: 'utf8' });
  if (res.error) throw res.error;
  if (error) {
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, error);
  } else assert.equal(res.status, 0, res.stderr);
  return readFileSync(dst, 'utf8');
}
const baseline = run(input);
assert.deepEqual(JSON.parse(baseline).cases.map(c => [c.id, c.runner]), [['A.1','owner'], ['K.1','prod-read'], ['M.1','agent']]);
assert.equal(run(input.replace('MILED', 'Unknown'), /invalid Qui/), baseline);
assert.equal(run(input.replace('A.1', 'A.2'), /G-LOSS/), baseline);
assert.equal(run(input.replace('Home', 'Other'), /positional ID/), baseline);
console.log('Golden: routing, headers, loss and positional ID checks passed');

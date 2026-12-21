import assert from 'node:assert/strict';
import {prepare} from './recette/golden-kpm.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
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
| ID | Étape | Attendu | Qui |
| --- | --- | --- | --- |
| M.1 | Home | OK | AUTO |`;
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
assert.equal(run(input.replace('A.1','K.2'), /misplaced/), baseline);
assert.equal(run(input.replace('Two | Yes', 'Two | '), /incomplete/), baseline);
assert.equal(run(input.replace('One | Yes', 'One | Retiré le 19-12'), /non-executable/), baseline);
assert.equal(run(input.replace('One | Yes', 'One | Yes | Additional'), /Column count/), baseline);
assert.equal(run(input.replace('### Phase K', '| A.1 | One | Yes | OK | A.22 | MILED |\n### Phase K'), /Duplicate/), baseline);
const root = fileURLToPath(new URL('../', import.meta.url));
const docs = join(root, 'docs/recette');
const target = join(dir, 'fresh.json');
const fresh = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', script, join(docs, 'golden-source.md'), target], {encoding:'utf8'});
assert.equal(fresh.status, 0, fresh.stderr);
const text = readFileSync(target, 'utf8');
assert.ok(text === readFileSync(join(docs, 'cases-golden.json'), 'utf8'), 'Regenerate the checked-in catalogue');
const suite = JSON.parse(text), all = [...suite.cases, ...suite.backlog];
const byId = new Map(all.map(c => [c.id, c]));
assert.equal(byId.size, suite.total);
assert.ok(suite.cases.every(c => c.lifecycle === 'active' && c.who !== 'ABSENT'));
assert.ok(suite.backlog.every(c => c.lifecycle !== 'active'));
assert.ok(suite.cases.every(c => !/\[(ATTENTE|À CONSTRUIRE)\]|Ne pas jouer/i.test(c.step+' '+c.expect)));
assert.equal(new Set(suite.cases.map(c => JSON.stringify([c.step,c.expect]))).size, suite.count);
assert.ok(all.every(c => !c.step.includes('Étape (ID)')));
const history = JSON.parse(readFileSync(join(docs, 'golden-legacy-map.json'), 'utf8'));
assert.equal(Object.keys(history.old_to_canonical).length, 965);
const mapped = Object.values(history.old_to_canonical).filter(Boolean);
assert.equal(new Set(mapped).size, 962);
assert.ok(mapped.every(id => byId.has(id)));
assert.equal(history.old_to_canonical['M.22'], 'M.21');
for (const id of history.archive_ids) assert.ok(byId.has(id), `G-LOSS: ${id}`);
assert.equal(new Set(history.archive_ids).size, 1640);
for (const key of ['K.18','K.30','M.4','M.10','M.18','M.20','E.14','E.15','H.43','G.25k','A.30']) assert.equal(byId.get(key).lifecycle, 'retired');
const proposals = all.filter(c => c.proposal);
assert.equal(new Set(proposals.map(c => c.proposal)).size, 48);
assert.ok(proposals.every(c => c.lifecycle === 'pending_env'));
assert.ok(proposals.every(c => c.condition?.includes('not approved for execution')));
assert.equal(proposals.filter(c => c.origin.startsWith('suite-kpm-07 /')).length, 39);
assert.equal(proposals.filter(c => c.origin === 'KPM / case_proposal').length, 2);
assert.equal(proposals.filter(c => c.origin === 'KPM / golden_demande').length, 7);
assert.equal(proposals.filter(c => c.condition.endsWith('governance only')).length, 4);
const packages = new Set(suite.cases.filter(c => c.phase === 'K').map(c => c.package));
for (const id of ['K.1201','K.1202','K.1203','K.1204','Z.1201','Z.1202','Z.1203','Z.1204','Z.1205','Z.1206']) {
  const c = byId.get(id);
  assert.equal(c?.origin, 'USB acceptance', id);
  assert.ok(c.condition, id);
  if (id.startsWith('Z.') || id === 'K.1204') {
    assert.equal(c.who, 'MILED');
    assert.equal(c.lifecycle, 'pending_env');
  }
}
for (const entry of readdirSync(join(root, 'packages'), {withFileTypes:true})) {
  if (entry.isDirectory() && !entry.name.startsWith('.')) assert.ok(packages.has(entry.name), `Uncovered package: ${entry.name}`);
}
console.log(`Golden: ${byId.size} unique cases, ${suite.count} active, ${proposals.length} proposals`);
console.log('Golden: routing, headers, loss and positional ID checks passed');
const sample = {campaign:'fixture', golden_case:suite.cases[0].id, verdict:'pass', sha_plugins:'a'.repeat(40), sha_server:'b'.repeat(40), proof_sha256:'c'.repeat(64)};
const check = (...test_run) => prepare(suite, {test_run});
assert.equal(check(sample).campaigns[0].pass, 1);
assert.equal(check(sample).golden_case.length, suite.total);
const links = prepare(suite).golden_case.filter(row => row.source_ref?.startsWith('R21-'));
assert.equal(links.length, 30);
for (const [kind, base, size] of [['PLG',1000,23], ['IMP',1100,7]]) {
  for (let i=1; i<=size; i++) {
    const ref = `R21-${kind}-${String(i).padStart(2,'0')}`;
    const id = `K.${base+i}`, item = byId.get(id);
    assert.equal(item.origin, ref);
    assert.equal(links.find(row => row.ref === id)?.source_ref, ref);
    assert.ok(!item.proposal);
    if (kind === 'IMP') {
      assert.equal(item.lifecycle, 'roadmap');
      assert.throws(() => check({...sample, golden_case:id}), /inactive/);
    } else {
      assert.ok(item.look.startsWith(i<=6 ? 'P1;' : i<=21 ? 'P2;' : 'P3;'));
      assert.equal(check({...sample, golden_case:id}).campaigns[0].pass, 1);
    }
  }
}
assert.throws(() => check(sample, sample), /Duplicate/);
assert.throws(() => check({...sample, golden_case:'K.18'}), /inactive/);
assert.throws(() => check({...sample, proof_sha256:''}), /evidence/);
assert.throws(() => prepare(suite,{case_proposal:[{ref:'test'}]}), /proposal/);
assert.throws(() => prepare(suite,{bug:[{ref:'test',nature:'ux',severity:'p1',status:'open',golden_case:sample.golden_case}]}), /UX/);

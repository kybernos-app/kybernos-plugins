// Recette status: the right-pane model reads ALM runs, live activity, open bugs and the loop heartbeat without writing.
//   node packages/kybernos-db/test-recette-status.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { installAlm, recordResult, startRun } from './modules/alm.mjs'
import { withActivity } from './modules/alm-live.mjs'
import { pathsOf } from './modules/host.mjs'
import { readRecetteStatus } from './modules/recette-status.mjs'

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }

test('readRecetteStatus models the latest recette runs, the live current case and the loop heartbeat', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'kb-recette-status-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const paths = pathsOf(service.dir)
  const put = ok(installAlm(service, { id: 'alm-fixes', lang: 'fr', snapshots: paths.snapshots }))
  const db = service.byId(put.db).db
  const add = (object, values) => ok(db.create(object, values, 'me')).record.id
  const project = add('project', { title: 'Kybernos' })
  const version = add('alm_version', { title: 'recette@1234567890ab', project })
  const scenario = add('test_scenario', { title: 'Recette continue · parcours-client', project })
  const c1 = add('test_case', { title: 'Cas un', ref: 'REC-CLI-01', scenario, state: 'ready', source: 'recette-continue' })
  const c2 = add('test_case', { title: 'Cas deux', ref: 'REC-CLI-02', scenario, state: 'ready', source: 'recette-continue' })
  const plan = add('test_plan', { title: 'Parcours client : admin et membre', project, scenarios: [scenario], notes: 'recette-pack:parcours-client' })
  const run = ok(startRun(db, { title: 'Parcours client · 1234567', version, plans: [plan], platform: 'desktop', environment: 'local-isolated', commits: 'a'.repeat(40), again: true }, 'me')).run
  const reserved = ok((await import('./modules/alm.mjs')).claim(db, { run, scenario, hours: 1 }, 'recette-continue', 'agent')).items
  const first = reserved.find((r) => r.case === c1)
  const second = reserved.find((r) => r.case === c2)
  ok(recordResult(db, { result: first.id, verdict: 'passed', evidence: 'Cas un · aaaa · exit 0 · sha256:' + 'b'.repeat(64) }, 'recette-continue', 'agent'))
  const row = db.get('test_result', second.id)
  const now = Date.now()
  mkdirSync(join(paths.root, 'recette'), { recursive: true })
  writeFileSync(join(paths.root, 'recette', 'loop.json'), JSON.stringify({ v: 1, state: 'running', packId: 'parcours-client', intervalMs: 30000, updatedAt: now, nextAt: null }))

  await withActivity(paths.root, { db: put.db, run, commits: 'a'.repeat(40), result: second.id, rev: row.rev }, async () => {
    const s = readRecetteStatus({ service, q: { db: put.db }, root: paths.root })
    assert.equal(s.ok, true)
    assert.equal(s.db, put.db)
    assert.equal(s.runs.length, 1)
    const r = s.runs[0]
    assert.deepEqual(r.packIds, ['parcours-client'])
    assert.deepEqual(r.packTitles, ['Parcours client : admin et membre'])
    assert.equal(r.status, 'running')
    assert.deepEqual(r.count, { total: 2, passed: 1, failed: 0, blocked: 0, not_run: 1, reused: 0 })
    assert.equal(r.current.resultId, second.id)
    assert.equal(r.current.ref, 'REC-CLI-02')
    assert.equal(r.current.title, 'Cas deux')
    assert.equal(s.loop.state, 'running')
    assert.equal(s.loop.packTitle, 'Parcours client : admin et membre')
    // Through the guarded owner API, the same shape is what the right-pane tab polls.
    const api = makeApi({ service, ports: { paths } })
    const viaApi = api.recette({ db: put.db })
    assert.equal(viaApi.ok, true)
    assert.equal(viaApi.runs[0].current.ref, 'REC-CLI-02')
  })
  // Once the live pulse is gone, the previous current case is no longer announced.
  const after = readRecetteStatus({ service, q: { db: put.db }, root: paths.root })
  assert.equal(after.runs[0].current, null)
  assert.equal(after.runs[0].count.not_run, 1)
  // A stale heartbeat is reported as idle, never as a running loop.
  writeFileSync(join(paths.root, 'recette', 'loop.json'), JSON.stringify({ v: 1, state: 'sleeping', packId: 'parcours-client', intervalMs: 30000, updatedAt: now - 3600000, nextAt: now - 3540000 }))
  const stale = readRecetteStatus({ service, q: { db: put.db }, root: paths.root, now })
  assert.equal(stale.loop.state, 'idle')
  assert.equal(stale.loop.stale, true)
})

test('readRecetteStatus reports a missing or unknown base without inventing a run', () => {
  const root = mkdtempSync(join(tmpdir(), 'kb-recette-status-empty-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  try {
    assert.equal(readRecetteStatus({ service }).ok, false)
    assert.equal(readRecetteStatus({ service, q: { db: '01ARZ3NDEKTSV4RRFFQ69G5FAV' } }).ok, false)
  } finally { service.close(); rmSync(root, { recursive: true, force: true }) }
})

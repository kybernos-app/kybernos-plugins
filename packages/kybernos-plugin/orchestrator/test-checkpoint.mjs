// Contract checks for the orchestrator checkpoint store: create-only saves,
// compare-and-swap updates, scope isolation, concurrent handles (including two real
// worker threads racing on one file), and persistence across reopen.
// Synthetic data only, in a throwaway temp directory. No network, no profile access.
//   node packages/kybernos-plugin/orchestrator/test-checkpoint.mjs   (exit 0 = all passed)
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { openCheckpointStore } from './checkpoint.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const baseScope = Object.freeze({ tenant: 'tenant-a', workspace: 'workspace-a', user: 'user-a', machine: 'machine-a' })
const scopeWith = (overrides = {}) => ({ ...baseScope, ...overrides })
const expectConflict = (fn) => {
  try {
    fn()
  } catch (error) {
    assert.ok(error instanceof Error, 'conflict is an Error')
    assert.equal(error.code, 'CONFLICT')
    return error
  }
  assert.fail('expected a CONFLICT')
}
const isClosed = (error) => error instanceof Error && error.code === 'CLOSED'

// A CommonJS eval worker so plain `require` is available, then a dynamic import of the ESM store.
// Both workers open their own handle, meet at a barrier, then race create and update together.
const RACE_WORKER = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');

function barrier(ctl, round) {
  const arrival = round * 2;
  const release = arrival + 1;
  const arrived = Atomics.add(ctl, arrival, 1) + 1;
  if (arrived === 2) {
    Atomics.store(ctl, release, 1);
    Atomics.notify(ctl, release);
    return;
  }
  const deadline = Date.now() + 10000;
  while (Atomics.load(ctl, release) === 0) {
    if (Date.now() > deadline) throw new Error('race barrier timed out');
    Atomics.wait(ctl, release, 0, 25);
  }
}

(async () => {
  const { openCheckpointStore } = await import(workerData.moduleUrl);
  const store = openCheckpointStore(workerData.file);
  const ctl = new Int32Array(workerData.sab);
  const results = [];
  try {
    barrier(ctl, 0);
    try {
      results.push({ ok: true, version: store.save(workerData.scope, workerData.runId, 0, { winner: workerData.index, round: 0 }) });
    } catch (error) {
      results.push({ ok: false, code: error && error.code });
    }
    barrier(ctl, 1);
    try {
      results.push({ ok: true, version: store.save(workerData.scope, workerData.runId, 1, { winner: workerData.index, round: 1 }) });
    } catch (error) {
      results.push({ ok: false, code: error && error.code });
    }
    parentPort.postMessage({ index: workerData.index, results });
  } catch (error) {
    parentPort.postMessage({ index: workerData.index, failed: String(error && error.stack ? error.stack : error) });
  } finally {
    store.close();
  }
})();
`

function runRaceWorker(workerData) {
  return new Promise((resolve, reject) => {
    // Keep the worker in CommonJS eval mode even if this file is launched with --input-type=module.
    const worker = new Worker(RACE_WORKER, { eval: true, workerData, execArgv: [] })
    let message
    worker.on('message', (value) => { message = value })
    worker.on('error', reject)
    worker.on('exit', (code) => {
      if (code !== 0) { reject(new Error(`checkpoint race worker exited with code ${code}`)); return }
      if (message === undefined) { reject(new Error('checkpoint race worker returned no result')); return }
      resolve(message)
    })
  })
}

const temporary = mkdtempSync(join(tmpdir(), 'dsh040-checkpoint-'))
const opened = []
const open = (path) => {
  const store = openCheckpointStore(path)
  opened.push(store)
  return store
}

try {
  const dbFile = join(temporary, 'nested', 'checkpoints.sqlite')

  // ── create, read, JSON snapshot, and private file permissions ──────────────────────────────────
  const a = open(dbFile)
  assert.equal(a.read(baseScope, 'run-1'), null, 'an unknown run reads as null')

  const firstState = { step: 1, items: ['alpha', 'beta'], nested: { ready: false } }
  assert.equal(a.save(baseScope, 'run-1', 0, firstState), 1)
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 1, state: firstState })

  const readOnce = a.read(baseScope, 'run-1')
  firstState.items.push('changed-after-save')
  readOnce.state.nested.ready = true
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 1, state: { step: 1, items: ['alpha', 'beta'], nested: { ready: false } } }, 'saved and read states are independent snapshots')

  if (process.platform !== 'win32') {
    assert.equal(statSync(dbFile).mode & 0o777, 0o600, 'the database file is owner-only')
    assert.equal(statSync(dirname(dbFile)).mode & 0o777, 0o700, 'a newly created parent directory is owner-only')
  }
  ok('creates a run with version 1, reads a JSON snapshot back, and keeps file and new parent directory private')

  // ── expectedVersion rules: create only at 0, CAS on update, CONFLICT on any mismatch ───────────
  assert.equal(a.save(baseScope, 'run-1', 1, { step: 2 }), 2)
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 2, state: { step: 2 } })

  const staleError = expectConflict(() => a.save(baseScope, 'run-1', 1, { step: 'stale', marker: 'synthetic-private-payload' }))
  assert.equal(staleError.message.includes('synthetic-private-payload'), false, 'conflict errors do not echo state')
  expectConflict(() => a.save(baseScope, 'run-1', 0, { step: 'create-again' }))
  expectConflict(() => a.save(baseScope, 'run-missing', 1, { step: 'update-missing' }))
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 2, state: { step: 2 } }, 'a refused save changes nothing')
  assert.equal(a.save(baseScope, 'run-1', 2, { step: 3 }), 3)
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 3, state: { step: 3 } }, 'a correct expected version still updates after conflicts')
  ok('expectedVersion=0 creates only; updates are compare-and-swap; stale or missing versions throw CONFLICT')

  // ── JSON values round-trip; non-JSON states are rejected before touching the row ───────────────
  for (const [index, value] of [null, 0, false, 'text', [1, { two: 2 }]].entries()) {
    const runId = `run-value-${index}`
    assert.equal(a.save(baseScope, runId, 0, value), 1)
    assert.deepEqual(a.read(baseScope, runId), { version: 1, state: value })
  }
  const beforeBadStates = a.read(baseScope, 'run-1')
  assert.throws(() => a.save(baseScope, 'run-1', beforeBadStates.version, undefined), TypeError)
  assert.throws(() => a.save(baseScope, 'run-1', beforeBadStates.version, 10n), TypeError)
  assert.throws(() => a.save(baseScope, 'run-1', beforeBadStates.version, () => {}), TypeError)
  const circular = {}
  circular.self = circular
  assert.throws(() => a.save(baseScope, 'run-1', beforeBadStates.version, circular), TypeError)
  assert.deepEqual(a.read(baseScope, 'run-1'), beforeBadStates, 'rejected states leave the version untouched')
  ok('JSON values round-trip; undefined, BigInt, functions and cycles are rejected without writing')

  // ── mandatory scope fields, runId and expectedVersion validation ───────────────────────────────
  const missingField = scopeWith()
  delete missingField.machine
  for (const badScope of [null, undefined, 'scope', [], {}, scopeWith({ tenant: '' }), scopeWith({ workspace: '   ' }), scopeWith({ user: 42 }), scopeWith({ machine: null }), missingField]) {
    assert.throws(() => a.read(badScope, 'run-1'), TypeError)
    assert.throws(() => a.save(badScope, 'run-1', 0, { ignored: true }), TypeError)
  }
  for (const badRunId of ['', '   ', null, 7, undefined, {}]) {
    assert.throws(() => a.read(baseScope, badRunId), TypeError)
    assert.throws(() => a.save(baseScope, badRunId, 0, { ignored: true }), TypeError)
  }
  for (const badVersion of [-1, 0.5, NaN, Infinity, '0', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => a.save(baseScope, 'run-version-check', badVersion, { ignored: true }), TypeError)
  }
  assert.equal(a.read(baseScope, 'run-version-check'), null, 'invalid calls never create a row')
  assert.equal(a.read(baseScope, 'run-1').version, 3, 'invalid calls never change a row')
  ok('scope.tenant/workspace/user/machine, runId and expectedVersion are validated strictly')

  // ── isolation across every scope field and across run ids ──────────────────────────────────────
  const variants = [
    baseScope,
    scopeWith({ tenant: 'tenant-b' }),
    scopeWith({ workspace: 'workspace-b' }),
    scopeWith({ user: 'user-b' }),
    scopeWith({ machine: 'machine-b' }),
  ]
  variants.forEach((scope, index) => assert.equal(a.save(scope, 'shared-run', 0, { scope: index }), 1))
  variants.forEach((scope, index) => assert.deepEqual(a.read(scope, 'shared-run'), { version: 1, state: { scope: index } }))
  variants.forEach((scope, index) => assert.equal(a.save(scope, 'shared-run', 1, { scope: `next-${index}` }), 2))
  variants.forEach((scope, index) => assert.deepEqual(a.read(scope, 'shared-run'), { version: 2, state: { scope: `next-${index}` } }))

  assert.equal(a.read(baseScope, 'run-2'), null)
  assert.equal(a.save(baseScope, 'run-2', 0, { separate: true }), 1)
  assert.deepEqual(a.read(baseScope, 'run-2'), { version: 1, state: { separate: true } })
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 3, state: { step: 3 } })
  ok('tenant, workspace, user, machine and runId isolate rows even when runIds or states look alike')

  // ── two open handles on one file: shared visibility and cross-handle CAS refusal ───────────────
  const b = open(dbFile)
  assert.deepEqual(b.read(baseScope, 'run-1'), { version: 3, state: { step: 3 } })
  assert.equal(b.save(baseScope, 'run-1', 3, { step: 'from-b' }), 4)
  assert.deepEqual(a.read(baseScope, 'run-1'), { version: 4, state: { step: 'from-b' } }, 'a sees the commit made through b')
  expectConflict(() => a.save(baseScope, 'run-1', 3, { step: 'stale-from-a' }))
  assert.equal(a.save(baseScope, 'run-1', 4, { step: 'from-a' }), 5)
  assert.deepEqual(b.read(baseScope, 'run-1'), { version: 5, state: { step: 'from-a' } }, 'b sees the commit made through a')

  assert.equal(a.save(baseScope, 'cross-handle-create', 0, { by: 'a' }), 1)
  expectConflict(() => b.save(baseScope, 'cross-handle-create', 0, { by: 'b' }))
  assert.deepEqual(b.read(baseScope, 'cross-handle-create'), { version: 1, state: { by: 'a' } })
  ok('two open handles share committed versions and only one can win a create or a stale update')

  // ── two real worker threads race on the same file: one winner per round ────────────────────────
  const moduleUrl = new URL('./checkpoint.mjs', import.meta.url).href
  const sab = new SharedArrayBuffer(4 * Int32Array.BYTES_PER_ELEMENT)
  const outcomes = await Promise.all([0, 1].map((index) => runRaceWorker({
    index,
    file: dbFile,
    scope: baseScope,
    runId: 'race-run',
    moduleUrl,
    sab,
  })))
  for (const outcome of outcomes) assert.equal(outcome.failed, undefined, outcome.failed)

  const createRound = outcomes.map((outcome) => outcome.results[0])
  assert.equal(createRound.filter((result) => result.ok).length, 1, 'exactly one worker creates')
  assert.equal(createRound.find((result) => result.ok).version, 1, 'the creator gets version 1')
  assert.equal(createRound.filter((result) => !result.ok).length, 1, 'the other worker is refused')
  assert.equal(createRound.find((result) => !result.ok).code, 'CONFLICT')

  const updateRound = outcomes.map((outcome) => outcome.results[1])
  assert.equal(updateRound.filter((result) => result.ok).length, 1, 'exactly one worker updates')
  assert.equal(updateRound.find((result) => result.ok).version, 2, 'the updater gets version 2')
  assert.equal(updateRound.filter((result) => !result.ok).length, 1, 'the other worker is refused')
  assert.equal(updateRound.find((result) => !result.ok).code, 'CONFLICT')

  const secondWinner = outcomes.find((outcome) => outcome.results[1].ok).index
  assert.deepEqual(a.read(baseScope, 'race-run'), { version: 2, state: { winner: secondWinner, round: 1 } }, 'the surviving state belongs to the single updater')
  assert.equal(a.save(baseScope, 'race-run', 2, { winner: 'main', round: 2 }), 3)
  ok('two worker threads racing on one file produce exactly one create winner and one update winner')

  // ── an in-memory store supports the same contract for standalone tests ─────────────────────────
  const memory = open(':memory:')
  assert.equal(memory.read(baseScope, 'run-1'), null)
  assert.equal(memory.save(baseScope, 'run-1', 0, { memory: true }), 1)
  expectConflict(() => memory.save(baseScope, 'run-1', 0, { memory: 'again' }))
  assert.deepEqual(memory.read(baseScope, 'run-1'), { version: 1, state: { memory: true } })
  memory.close()
  ok('an in-memory store follows the same contract')

  // ── close semantics, reopen persistence, and invalid paths ─────────────────────────────────────
  a.close()
  b.close()
  assert.equal(a.close(), undefined, 'close is idempotent')
  assert.throws(() => a.read(baseScope, 'run-1'), isClosed)
  assert.throws(() => a.save(baseScope, 'run-1', 5, { step: 'after-close' }), isClosed)

  const c = open(dbFile)
  assert.deepEqual(c.read(baseScope, 'run-1'), { version: 5, state: { step: 'from-a' } })
  assert.deepEqual(c.read(baseScope, 'race-run'), { version: 3, state: { winner: 'main', round: 2 } })
  expectConflict(() => c.save(baseScope, 'run-1', 4, { step: 'stale-across-reopen' }))
  assert.equal(c.save(baseScope, 'run-1', 5, { step: 'after-reopen' }), 6)
  c.close()

  const d = open(dbFile)
  assert.deepEqual(d.read(baseScope, 'run-1'), { version: 6, state: { step: 'after-reopen' } })
  for (const badPath of ['', '   ', null, undefined, 42, {}, 'file:checkpoints.sqlite', 'no\0ul']) {
    assert.throws(() => openCheckpointStore(badPath), TypeError)
  }
  d.close()
  ok('closed handles refuse work; a reopened store resumes versions and CAS; bad paths are rejected')

  console.log(`\ncheckpoint store: ${pass} groups passed`)
} finally {
  for (const store of opened) {
    try { store.close() } catch { /* already closed or never opened */ }
  }
  rmSync(temporary, { recursive: true, force: true })
}

#!/usr/bin/env node
// Context optimization of the lessons block: exact rendered-line deduplication, role/mission adaptive budget,
// and the stat-validated cache of the memory switch reads. Real files in a temp folder, never ~/.dsh.
//
//   node packages/kybernos-memory/test-context-optimization.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'kybernos-memory-context-'))
const kybers = join(root, 'kybers')
mkdirSync(join(kybers, '.active'), { recursive: true })
const settingsA = join(root, 'kybernos-memory.json')
const settingsB = join(root, 'other-home', 'kybernos-memory.json')
mkdirSync(join(root, 'other-home'), { recursive: true })
process.env.DSH_HOME = root
process.env.KYBERNOS_MEMORY_KYBERS = kybers
process.env.KYBERNOS_MEMORY_SETTINGS = settingsA
writeFileSync(settingsA, JSON.stringify({ lessons: true, context: true, relevant: true }) + '\n')
delete globalThis[Symbol.for('kybernos.space')]

let pass = 0
const ok = (label) => { pass += 1; console.log('  \u2713 ' + label) }
const put = (kyber, lessons) => {
  mkdirSync(join(kybers, kyber, 'memory'), { recursive: true })
  writeFileSync(join(kybers, kyber, 'memory', 'lessons.jsonl'), lessons.map((l) => JSON.stringify(l)).join('\n') + '\n')
}
const L = (text, over = {}) => ({ ts: '2026-10-01T10:00:00Z', text, tags: [], uses: 0, lastUsed: null, ...over })
const human = (text) => ({ source: { kind: 'user' }, content: [{ type: 'text', text }] })
const active = (name, row) => writeFileSync(join(kybers, '.active', name), JSON.stringify(row))
const route = (path) => mod.ROUTES.find((r) => r.path === path)
const call = (path, body) => route(path).run({ url: path }, body === undefined ? null : body)

const mod = await import('./index.js')
const store = await import('./lessons-store.mjs')

const RECORD = 'Record a new lesson with lesson_write only when an expectation was contradicted: one falsifiable sentence. lesson_write is the only door: never a file or a script.'
const NOTE = 'The other lessons, one line each (id title : summary). Before you rely on one, read its full text with lesson_read (up to 5 ids per call).'
const mandatory = (text) => text.startsWith('[KYBERNOS LESSONS] Lessons learned') && text.includes(NOTE) && text.includes(RECORD)

try {
  console.log('kybernos-memory \u2014 context optimization')

  // ── 1. identical rendered lines are emitted once ───────────────────────────
  {
    const S = 'sess-context-dup-0001'
    const duplicate = 'Duplicate guidance: verify the rendered line before trusting the string and keep the frame intact.'
    const rows = []
    for (let i = 0; i < 20; i++) rows.push(L(duplicate))
    for (let i = 0; i < 30; i++) rows.push(L('Unique lesson ' + String(i) + ': keep every mandatory line and verify the budget after the change with a temp fixture.', { ts: new Date(Date.UTC(2026, 9, 1, 10, 0, i)).toISOString(), uses: 2 }))
    put('team-dup', rows)
    put('default', [L('Default lesson: say what was verified and what was not.', { uses: 3 })])
    active(S, { kyber: 'team-dup', ts: '2026-10-01T10:00:00Z' })
    const rendered = mod.renderLessonsChunk({ agent: { session: { id: S } } })
    const nonEmpty = rendered.split('\n').filter((line) => line !== '')
    assert.equal(nonEmpty.length - new Set(nonEmpty).size, 0, 'no identical rendered line is repeated')
    assert.equal(rendered.split('\n').filter((line) => line.includes('Duplicate guidance')).length, 1, 'the duplicated row renders once')
    assert.equal(rendered.split('\n').filter((line) => line.includes('Unique lesson')).length, 30, 'all unique lessons still have their index line')
    assert.ok(mandatory(rendered), 'the mandatory frame (note and one door) is preserved')
    assert.ok(rendered.length <= mod.CHUNK_BUDGETS.main.general, 'the deduplicated block stays inside the budget')

    // A pinned row wins over an identical unpinned row when both would be written in full.
    const SP = 'sess-context-pin-0001'
    const pinnedText = 'Pinned rule: verify the render before trusting the string and keep the pinned guidance.'
    put('team-pin', [
      L(pinnedText, { ts: '2026-10-01T08:00:00Z' }),
      L(pinnedText, { ts: '2026-10-01T09:00:00Z', pinned: true }),
    ])
    active(SP, { kybers: [{ id: 'team-pin' }] })
    mod.sessionQuery.clear(); mod.sessionPick.clear()
    mod.noteUserTurn(SP, human('verify the render before trusting the string and keep the pinned guidance'), 1)
    const plan = mod.planLessons(SP, { relevant: true })
    assert.equal(plan.full.length, 1, 'only one full line for the two identical rows')
    assert.equal(plan.full[0].pinned, true, 'the pinned row is the one kept')
    const pinnedOut = mod.renderLessonsChunk({ agent: { session: { id: SP } } })
    assert.equal(pinnedOut.split('\n').filter((line) => line === '- [team-pin] ' + pinnedText).length, 1, 'the pinned guidance appears once in full')
    assert.ok(pinnedOut.includes(pinnedText), 'the pinned guidance is preserved')
    ok('dedupe: identical rendered lines collapse to one, unique lessons keep their place, mandatory and pinned guidance stay')
  }

  // ── 2. budget adapts to role and mission, no extra I/O for the mission ─────
  {
    const S = 'sess-context-budget-0001'
    const team = Array.from({ length: 50 }, (_, i) => L('Team lesson ' + String(i) + ': keep commit messages short and in the imperative mood, never in the past tense, and verify the render.', { ts: new Date(Date.UTC(2026, 9, 1, 9, 0, i)).toISOString(), uses: 1 + (i % 3) }))
    const general = Array.from({ length: 10 }, (_, i) => L('General lesson ' + String(i) + ': say what you verified and what you did not verify in the answer.', { ts: new Date(Date.UTC(2026, 9, 1, 8, 0, i)).toISOString(), uses: 1 }))
    put('team-budget', team)
    put('default', general)
    // A mission written on disk in kyber.yml is NOT read: only the active registry scope already read matters.
    writeFileSync(join(kybers, 'team-budget', 'kyber.yml'), 'id: team-budget\nmission: A kyber.yml mission that the budget must not read from disk.\n')
    active(S, { kybers: [{ id: 'team-budget' }] })
    const mainGeneral = mod.renderLessonsChunk({ agent: { session: { id: S } } })
    const planGeneral = mod.planLessons(S)
    assert.equal(planGeneral.cap, mod.CHUNK_BUDGETS.main.general)
    assert.equal(planGeneral.cap, mod.CHUNK_MAX_CHARS, 'the default stays the historical cap')
    assert.ok(mainGeneral.length <= mod.CHUNK_BUDGETS.main.general)
    assert.ok(mandatory(mainGeneral))

    active(S, { kybers: [{ id: 'team-budget', scope: 'Kaby Studio: product review' }] })
    const mainMission = mod.renderLessonsChunk({ agent: { session: { id: S } } })
    assert.equal(mod.planLessons(S).cap, mod.CHUNK_BUDGETS.main.mission)
    assert.ok(mainMission.length <= mod.CHUNK_BUDGETS.main.mission)
    assert.ok(mainMission.length < mainGeneral.length, 'a mission-scoped main chat spends less than the main default')
    assert.ok(mandatory(mainMission))
    assert.ok(mainMission.split('\n').some((line) => /^- [a-z-]+:[0-9a-f]{12} /.test(line)), 'lessons are still injected')
    assert.equal(mod.renderLessonsChunk({ agent: { session: { id: S } } }), mainMission, 'byte-identical across assemblies')

    active(S, { kybers: [{ id: 'team-budget' }] })
    const workerHeader = { origin: 'subagent', delegationDepth: 1, agentPreset: 'code-worker' }
    const workerGeneral = mod.renderLessonsChunk({ agent: { session: { id: S, header: workerHeader } } })
    assert.equal(mod.planLessons(S, { role: 'worker' }).cap, mod.CHUNK_BUDGETS.worker.general)
    assert.ok(workerGeneral.length <= mod.CHUNK_BUDGETS.worker.general)
    assert.ok(workerGeneral.length < mainGeneral.length, 'a delegated worker gets a leaner block')
    assert.ok(mandatory(workerGeneral))

    active(S, { kybers: [{ id: 'team-budget', scope: 'Kaby Studio: product review' }] })
    const workerMission = mod.renderLessonsChunk({ agent: { session: { id: S, header: workerHeader } } })
    assert.equal(mod.planLessons(S, { role: 'worker' }).cap, mod.CHUNK_BUDGETS.worker.mission)
    assert.ok(workerMission.length <= mod.CHUNK_BUDGETS.worker.mission)
    assert.ok(mandatory(workerMission))
    assert.ok(workerMission.split('\n').some((line) => /^- [a-z-]+:[0-9a-f]{12} /.test(line)))
    assert.equal(mod.renderLessonsChunk({ agent: { session: { id: S, header: workerHeader } } }), workerMission)

    assert.equal(mod.roleOfContext({ agent: { session: { header: { origin: 'subagent' } } } }), 'worker')
    assert.equal(mod.roleOfContext({ agent: { session: { header: { delegationDepth: 2 } } } }), 'worker')
    assert.equal(mod.roleOfContext({ agent: { session: { header: { agentPreset: 'code-worker' } } } }), 'worker')
    assert.equal(mod.roleOfContext({ agent: { session: { header: { agentPreset: 'standard' } } } }), 'main')
    assert.equal(mod.roleOfContext({}), 'main')
    assert.equal(mod.lessonBudget({ role: 'worker', mission: '' }), mod.CHUNK_BUDGETS.worker.general)
    assert.equal(mod.lessonBudget({ role: 'main', mission: 'review' }), mod.CHUNK_BUDGETS.main.mission)
    const explicit = mod.renderLessonsChunk({ agent: { session: { id: S } }, role: 'worker', mission: 'explicit mission' })
    assert.ok(explicit.length <= mod.CHUNK_BUDGETS.worker.mission, 'explicit role/mission on the context also adapt the budget')
    assert.ok(mandatory(explicit))
    ok('budget: main/worker and mission/general tiers apply from the session header and active scope only, mandatory lines intact')
  }

  // ── 3. memory switch reads are cached with safe invalidation ────────────────
  {
    const first = mod.readSettings()
    assert.deepEqual(first, { lessons: true, context: true, relevant: true })
    first.lessons = false
    assert.deepEqual(mod.readSettings(), { lessons: true, context: true, relevant: true }, 'mutating the returned copy never poisons the cache')
    // Same length, different content, written immediately: the stat signature must catch it.
    writeFileSync(settingsA, JSON.stringify({ lessons: false, context: true, relevant: true }) + '\n')
    assert.equal(mod.readSettings().lessons, false, 'an external write is seen at once (same-size replacement)')
    writeFileSync(settingsA, JSON.stringify({ lessons: true, context: false, relevant: true }) + '\n')
    assert.deepEqual(mod.readSettings(), { lessons: true, context: false, relevant: true })

    // No cross-home / cross-path sharing, even for the same file name.
    writeFileSync(settingsB, JSON.stringify({ lessons: true, context: false, relevant: false }) + '\n')
    process.env.KYBERNOS_MEMORY_SETTINGS = settingsB
    const b = mod.readSettings()
    process.env.KYBERNOS_MEMORY_SETTINGS = settingsA
    const a = mod.readSettings()
    assert.deepEqual(b, { lessons: true, context: false, relevant: false }, 'the other settings path has its own entry')
    assert.deepEqual(a, { lessons: true, context: false, relevant: true }, 'switching path back never returns the other file values')

    // Our own route write invalidates explicitly.
    const set = await call('/kybernos-memory/settings/set', { lessons: false, context: true })
    assert.equal(set.ok, true)
    assert.deepEqual(mod.readSettings(), { lessons: false, context: true, relevant: true })

    // A malformed or missing file returns defaults without caching that fallback.
    writeFileSync(settingsA, '{ broken')
    assert.deepEqual(mod.readSettings(), { lessons: true, context: true, relevant: true }, 'malformed file: defaults')
    writeFileSync(settingsA, JSON.stringify({ lessons: false, context: true, relevant: false }) + '\n')
    assert.deepEqual(mod.readSettings(), { lessons: false, context: true, relevant: false }, 'recovery is seen immediately, never the cached fallback')
    rmSync(settingsA)
    assert.deepEqual(mod.readSettings(), { lessons: true, context: true, relevant: true }, 'missing file: defaults')
    writeFileSync(settingsA, JSON.stringify({ lessons: false, context: false, relevant: true }) + '\n')
    assert.deepEqual(mod.readSettings(), { lessons: false, context: false, relevant: true }, 'a recreated file is read at once')
    // The switch file stays private.
    assert.equal(statSync(settingsA).isFile(), true)
    ok('config cache: repeated switch reads reuse the parsed value, stat changes and own writes invalidate, no fallback cached, paths isolated')
  }

  // ── Measured fixture summary (temp only) ───────────────────────────────────
  writeFileSync(settingsA, JSON.stringify({ lessons: true, context: true, relevant: true }) + '\n')
  const S = 'sess-context-measure-0001'
  const dupRows = Array.from({ length: 20 }, () => L('Duplicate guidance: verify the rendered line before trusting the string and keep the frame intact.'))
    .concat(Array.from({ length: 30 }, (_, i) => L('Unique lesson ' + String(i) + ': keep every mandatory line and verify the budget after the change with a temp fixture.', { ts: new Date(Date.UTC(2026, 9, 1, 10, 0, i)).toISOString(), uses: 2 })))
  put('team-measure', dupRows)
  put('default', [L('Default lesson: say what was verified and what was not.', { uses: 3 })])
  active(S, { kyber: 'team-measure', ts: '2026-10-01T10:00:00Z' })
  const measured = mod.renderLessonsChunk({ agent: { session: { id: S } } })
  const mlines = measured.split('\n').filter((line) => line !== '')
  const repeated = mlines.length - new Set(mlines).size
  assert.equal(repeated, 0)
  const readStart = performance.now()
  for (let i = 0; i < 5000; i++) mod.readSettings()
  const readMs = +(performance.now() - readStart).toFixed(1)
  console.log('  MEASURE dedupe: 20 identical rows + 30 unique -> ' + String(measured.length) + ' chars, reused lines = ' + String(repeated) + '; budgets: main general ' + String(mod.CHUNK_BUDGETS.main.general) + ', main mission ' + String(mod.CHUNK_BUDGETS.main.mission) + ', worker general ' + String(mod.CHUNK_BUDGETS.worker.general) + ', worker mission ' + String(mod.CHUNK_BUDGETS.worker.mission) + '; 5000 cached readSettings: ' + String(readMs) + ' ms')

  console.log('\n' + String(pass) + ' verifications OK')
} finally {
  rmSync(root, { recursive: true, force: true })
}

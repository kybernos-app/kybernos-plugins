// Workspace creations: exact presented-event proof, unique current session ownership, bounded reads, cache and resolver.
//   node packages/kybernos-plugin/test-workspace-creations.mjs
import assert from 'node:assert/strict'
import {
  createWorkspaceCreations,
  MAX_SESSIONS,
  MAX_SESSION_BYTES,
  MAX_TOTAL_BYTES,
  MAX_RESOLVE_CALLS,
} from './workspace-creations.mjs'

let passed = 0
const ok = (label) => { passed += 1; console.log('  ✓ ' + label) }
const presented = (...paths) => ({ type: 'deliverables/presented', data: { turn: 1, callId: 'call-1', files: paths.map((path) => ({ path })) } })
const artifact = (path, extra = {}) => ({ path, name: path.split('/').pop(), size: 10, mtimeMs: 1700000000000, ...extra })

function fakePersistence (sessions) {
  const calls = { stat: [], open: [], read: [], close: [] }
  const persistence = {
    async stat (sid) {
      calls.stat.push(sid)
      const s = sessions[sid]
      if (s === undefined) return null
      if (s.failStat === true) throw new Error('stat failed')
      if (s.statOverride !== undefined) return s.statOverride
      return {
        size: s.size === undefined ? 1000 : s.size,
        ...(s.version === undefined ? {} : { version: s.version }),
      }
    },
    async open (sid, mode) {
      calls.open.push([sid, mode])
      const s = sessions[sid]
      if (s === undefined) throw new Error('missing')
      if (s.failOpen === true) throw new Error('open failed')
      let closed = false
      return {
        header: s.header || {},
        inheritedEventCount: s.inheritedEventCount || 0,
        async read () {
          calls.read.push(sid)
          if (s.failRead === true) throw new Error('read failed')
          if (s.readOverride !== undefined) return s.readOverride
          return { events: s.events || [] }
        },
        async close () {
          if (closed) return
          closed = true
          calls.close.push(sid)
          if (s.failClose === true) throw new Error('close failed')
        },
      }
    },
  }
  return { persistence, calls }
}

// No chats: nothing is read and the result is complete.
{
  let touched = 0
  const run = createWorkspaceCreations({ persistence: { stat: async () => { touched += 1; return { size: 1 } }, open: async () => { touched += 1; return null } } })
  const r = await run({ workspaces: [{ id: 'ws-A', sessionIds: [] }], artifacts: [artifact('/work/a/out.pdf')] })
  assert.deepEqual(r, { rows: [], partial: false })
  assert.deepEqual(await run({ workspaces: [], artifacts: [] }), { rows: [], partial: false })
  assert.equal(touched, 0)
  ok('no chats: no reads, no rows, not partial')
}

// Exact absolute path from deliverables/presented only, exact metadata fields, no guesses.
{
  const { persistence, calls } = fakePersistence({
    s1: {
      size: 500,
      events: [
        { type: 'user/message', data: {} },
        presented('/work/a/out/report.pdf', 'relative/report.pdf', '/work/a/out/summary.docx'),
        { type: 'tool/call', data: { name: 'write_file', arguments: '{"path":"/work/a/out/guessed.pdf"}', files: [{ path: '/work/a/out/guessed.pdf' }] } },
      ],
    },
  })
  const run = createWorkspaceCreations({ persistence })
  const rows = await run({
    workspaces: [{ id: 'ws-A', sessionIds: ['s1'] }],
    artifacts: [
      artifact('/work/a/out/report.pdf', { name: 'report.pdf', size: 42, mtimeMs: 111 }),
      artifact('/work/a/out/summary.docx', { name: 'summary.docx', size: 7, mtimeMs: 222 }),
      artifact('/work/a/out/guessed.pdf'), // a write call is not a presented deliverable
      artifact('/work/a/out/not-presented.pdf'),
      artifact('/elsewhere/report.pdf'), // basename is not a match
      artifact('/work/a/out/report'), // prefix is not a match
      artifact('/work/a/out/report.pdf.bak'), // prefix is not a match
    ],
  })
  assert.deepEqual(rows, {
    rows: [
      { workspaceId: 'ws-A', sessionId: 's1', path: '/work/a/out/report.pdf', name: 'report.pdf', size: 42, mtimeMs: 111 },
      { workspaceId: 'ws-A', sessionId: 's1', path: '/work/a/out/summary.docx', name: 'summary.docx', size: 7, mtimeMs: 222 },
    ],
    partial: false,
  })
  assert.deepEqual(Object.keys(rows.rows[0]), ['workspaceId', 'sessionId', 'path', 'name', 'size', 'mtimeMs'])
  assert.deepEqual(calls.open, [['s1', 'read']])
  assert.deepEqual(calls.close, ['s1'])
  ok('only exact deliverables/presented absolute paths match, with exact fields and no basename/prefix guess')
}

// Inherited events and subagent sessions are ignored; a parent's presentation is not the child's creation.
{
  const { persistence } = fakePersistence({
    s1: {
      inheritedEventCount: 1,
      events: [presented('/work/a/parent.pdf'), presented('/work/a/own.pdf')],
    },
    sub1: { header: { delegationDepth: 1 }, events: [presented('/work/a/sub.pdf')] },
    sub2: { header: { origin: 'subagent' }, events: [presented('/work/a/sub2.pdf')] },
  })
  const run = createWorkspaceCreations({ persistence })
  const r = await run({
    workspaces: [{ id: 'ws-A', sessionIds: ['s1', 'sub1', 'sub2'] }],
    artifacts: ['/work/a/parent.pdf', '/work/a/own.pdf', '/work/a/sub.pdf', '/work/a/sub2.pdf'].map((p) => artifact(p)),
  })
  assert.deepEqual(r, {
    rows: [{ workspaceId: 'ws-A', sessionId: 's1', path: '/work/a/own.pdf', name: 'own.pdf', size: 10, mtimeMs: 1700000000000 }],
    partial: false,
  })
  ok('inherited events and subagent sessions are ignored')
}

// Shared folders, tags are not proof, conflicting tags, different workspace and duplicate path across spaces.
{
  const { persistence } = fakePersistence({
    sA: { events: [presented('/shared/a-ok.md', '/shared/tagged-other.md', '/shared/dup.md', '/shared/both.md', '/work/a/only-a.md')] },
    sB: { events: [presented('/shared/b-ok.md', '/shared/dup.md', '/shared/both.md')] },
  })
  const run = createWorkspaceCreations({ persistence })
  const r = await run({
    workspaces: [
      { id: 'ws-A', path: '/shared', sessionIds: ['sA'] },
      { id: 'ws-B', path: '/shared', sessionIds: ['sB'] },
    ],
    artifacts: [
      artifact('/shared/a-ok.md'), // no tag needed: ownership comes from the session
      artifact('/shared/b-ok.md'), // shared folder, but only sB presented it
      artifact('/shared/tagged-other.md', { workspaceId: 'ws-B' }), // folder tag contradicts the session's unique workspace
      artifact('/shared/dup.md', { workspaceId: 'ws-A' }),
      artifact('/shared/dup.md', { workspaceId: 'ws-B' }), // duplicate path across two space tags
      artifact('/shared/both.md'), // two sessions of different workspaces presented the same path
      artifact('/work/a/only-a.md', { workspaceId: 'ws-B' }), // different workspace tag than the owner
    ],
  })
  assert.deepEqual(r, {
    rows: [
      { workspaceId: 'ws-A', sessionId: 'sA', path: '/shared/a-ok.md', name: 'a-ok.md', size: 10, mtimeMs: 1700000000000 },
      { workspaceId: 'ws-B', sessionId: 'sB', path: '/shared/b-ok.md', name: 'b-ok.md', size: 10, mtimeMs: 1700000000000 },
    ],
    partial: false,
  })
  ok('shared folders use session ownership; conflicting tags, different workspaces and duplicate paths across spaces are refused')
}

// Missing and ambiguous ownership: ambiguous sessions are omitted and never opened.
{
  const { persistence, calls } = fakePersistence({
    dup: { events: [presented('/work/dup.pdf')] },
    ok: { events: [presented('/work/ok.pdf')] },
    badws: { events: [presented('/work/bad.pdf')] },
  })
  const run = createWorkspaceCreations({ persistence })
  const r = await run({
    workspaces: [
      { id: 'ws-A', sessionIds: ['dup', 'ok'] },
      { id: 'ws-B', sessionIds: ['dup'] },
      { id: '', sessionIds: ['badws'] },
      null,
      { id: 'ws-C' },
    ],
    artifacts: [artifact('/work/dup.pdf'), artifact('/work/ok.pdf'), artifact('/work/bad.pdf')],
  })
  assert.deepEqual(r, {
    rows: [{ workspaceId: 'ws-A', sessionId: 'ok', path: '/work/ok.pdf', name: 'ok.pdf', size: 10, mtimeMs: 1700000000000 }],
    partial: false,
  })
  assert.deepEqual(calls.open.map(([sid]) => sid), ['ok'])
  ok('ambiguous, unowned and malformed sessions are omitted without being read')
}

// Persistence failures are disclosed as partial, never thrown; every opened handle is closed.
{
  const { persistence, calls } = fakePersistence({
    badStat: { failStat: true, events: [] },
    badOpen: { failOpen: true, events: [] },
    badRead: { failRead: true, events: [] },
    badShape: { readOverride: { events: 'not-an-array' }, events: [] },
  })
  const run = createWorkspaceCreations({ persistence })
  const r = await run({
    workspaces: [{ id: 'ws-A', sessionIds: ['badStat', 'badOpen', 'badRead', 'badShape', 'missing'] }],
    artifacts: [artifact('/work/x.pdf')],
  })
  assert.deepEqual(r, { rows: [], partial: true })
  assert.deepEqual(calls.close.sort(), ['badRead', 'badShape'])
  const unavailable = await createWorkspaceCreations({ persistence: null })({
    workspaces: [{ id: 'ws-A', sessionIds: ['s1'] }],
    artifacts: [artifact('/work/x.pdf')],
  })
  assert.deepEqual(unavailable, { rows: [], partial: true })
  ok('stat/open/read/shape failures and missing persistence return partial without throwing; handles close')
}

// Bounded journal cache keyed by session id and stat signature; stale stat re-reads.
{
  const session = { statOverride: { sizeBytes: 120, revision: 'r1' }, events: [presented('/work/a.txt')] }
  const { persistence, calls } = fakePersistence({ s1: session })
  const run = createWorkspaceCreations({ persistence })
  const request = { workspaces: [{ id: 'one', sessionIds: ['s1'] }], resolveArtifact: async path => artifact(path) }
  assert.equal((await run(request)).rows.length, 1)
  await run(request)
  assert.equal(calls.open.length, 1)
  session.statOverride.revision = 'r2'; session.events = []
  assert.equal((await run(request)).rows.length, 0)
  delete session.statOverride.revision
  await run(request); session.events = [presented('/work/b.txt')]
  assert.equal((await run(request)).rows[0].name, 'b.txt')
  ok('RC1 sizeBytes and revision invalidate same-size changes; size alone never authorizes reuse')
}
{
  const { persistence, calls } = fakePersistence({
    s1: { size: 1000, version: 'v1', events: [presented('/work/one.pdf')] },
  })
  const run = createWorkspaceCreations({ persistence })
  const input = { workspaces: [{ id: 'ws-A', sessionIds: ['s1'] }], artifacts: [artifact('/work/one.pdf'), artifact('/work/two.pdf')] }
  const first = await run(input)
  assert.equal(first.rows.length, 1)
  assert.equal(first.partial, false)
  assert.equal(calls.open.length, 1)
  const second = await run(input)
  assert.deepEqual(second, first)
  assert.equal(calls.open.length, 1, 'same stat: bounded cache avoids reopening')
  // a changed reliable stat (version, even with same size) must invalidate the cache
  const session = { size: 1000, version: 'v2', events: [presented('/work/one.pdf', '/work/two.pdf')] }
  const stale = fakePersistence({ s1: session })
  const run2 = createWorkspaceCreations({ persistence: stale.persistence })
  await run2(input)
  assert.equal(stale.calls.open.length, 1)
  session.version = 'v3'
  session.events = [presented('/work/one.pdf', '/work/two.pdf')]
  const fresh = await run2(input)
  assert.deepEqual(fresh.rows.map((r) => r.path), ['/work/one.pdf', '/work/two.pdf'])
  assert.equal(stale.calls.open.length, 2, 'changed stat triggers a fresh read')
  ok('bounded cache skips unchanged reads and re-reads when the stat signature changes')
}

// A stat that changes while the journal is being read is not trusted; the next stable call reads afresh.
{
  const sessions = { s1: { size: 100, events: [presented('/work/one.pdf')] } }
  let stats = 0
  const persistence = {
    async stat (sid) {
      stats += 1
      const s = sessions[sid]
      if (s === undefined) return null
      return { size: s.size + (stats === 2 ? 1 : 0) }
    },
    async open () {
      return { header: {}, inheritedEventCount: 0, read: async () => ({ events: sessions.s1.events }), close: async () => {} }
    },
  }
  const run = createWorkspaceCreations({ persistence })
  const input = { workspaces: [{ id: 'ws-A', sessionIds: ['s1'] }], artifacts: [artifact('/work/one.pdf')] }
  const first = await run(input)
  assert.deepEqual(first, { rows: [], partial: true })
  stats = 10
  const second = await run(input)
  assert.equal(second.rows.length, 1)
  assert.equal(second.partial, false)
  ok('a stat changing during read is partial and not cached; a later stable call succeeds')
}

// Per-call session, session-byte and total-byte caps report partial.
{
  const many = {}
  const workspaces = []
  const artifacts = []
  for (let i = 0; i < MAX_SESSIONS + 2; i++) {
    const sid = 's' + i
    const path = '/work/f' + i + '.md'
    many[sid] = { events: [presented(path)] }
    workspaces.push({ id: 'ws-' + i, sessionIds: [sid] })
    artifacts.push(artifact(path))
  }
  const { persistence, calls } = fakePersistence(many)
  const r = await createWorkspaceCreations({ persistence })({ workspaces, artifacts })
  assert.equal(r.rows.length, MAX_SESSIONS)
  assert.equal(r.partial, true)
  assert.equal(calls.open.length, MAX_SESSIONS)

  const one = fakePersistence({ big: { size: MAX_SESSION_BYTES + 1, events: [presented('/work/big.md')] } })
  const rBig = await createWorkspaceCreations({ persistence: one.persistence })({
    workspaces: [{ id: 'ws-A', sessionIds: ['big'] }],
    artifacts: [artifact('/work/big.md')],
  })
  assert.deepEqual(rBig, { rows: [], partial: true })
  assert.equal(one.calls.open.length, 0)

  const bulk = {}
  const bulkWorkspaces = []
  const bulkArtifacts = []
  for (let i = 0; i < 5; i++) {
    const sid = 'b' + i
    const path = '/work/b' + i + '.md'
    bulk[sid] = { size: 30 * 1024 * 1024, events: [presented(path)] }
    bulkWorkspaces.push({ id: 'ws-A', sessionIds: [sid] })
    bulkArtifacts.push(artifact(path))
  }
  const { persistence: pBulk, calls: cBulk } = fakePersistence(bulk)
  const rBulk = await createWorkspaceCreations({ persistence: pBulk })({ workspaces: bulkWorkspaces, artifacts: bulkArtifacts })
  assert.equal(rBulk.rows.length, Math.floor(MAX_TOTAL_BYTES / (30 * 1024 * 1024)))
  assert.equal(rBulk.partial, true)
  assert.equal(cBulk.open.length, rBulk.rows.length)
  ok('session count, single-session bytes and total bytes are capped and report partial')
}

// Optional resolveArtifact alternative: called only for proven event paths, validated, deduplicated and capped.
{
  const { persistence, calls: pCalls } = fakePersistence({
    s1: { events: [presented('/work/proven.md', '/work/missing.md', '/work/bad.md', '/work/throwing.md')] },
    amb1: { events: [presented('/work/ambiguous.md')] },
    amb2: { events: [presented('/work/ambiguous.md')] },
  })
  const resolverCalls = []
  const resolveArtifact = async (path, workspaceId) => {
    resolverCalls.push([path, workspaceId])
    if (path === '/work/proven.md') return { path, name: 'proven.md', size: 5, mtimeMs: 123 }
    if (path === '/work/missing.md') return null
    if (path === '/work/bad.md') return { path: '/work/other.md', name: 'bad.md', size: 1, mtimeMs: 1 }
    throw new Error('resolver failed')
  }
  const run = createWorkspaceCreations({ persistence })
  const r = await run({
    workspaces: [{ id: 'ws-A', sessionIds: ['s1', 'amb1', 'amb2'] }, { id: 'ws-B', sessionIds: ['amb1', 'amb2'] }],
    resolveArtifact,
  })
  assert.deepEqual(r.rows, [{ workspaceId: 'ws-A', sessionId: 's1', path: '/work/proven.md', name: 'proven.md', size: 5, mtimeMs: 123 }])
  assert.equal(r.partial, true, 'invalid and throwing resolver results make the answer partial')
  assert.deepEqual(resolverCalls.map(([p]) => p), ['/work/proven.md', '/work/missing.md', '/work/bad.md', '/work/throwing.md'])
  assert.equal(resolverCalls.every(([, w]) => w === 'ws-A'), true)
  assert.equal(pCalls.open.length, 1, 'ambiguous sessions are not read')

  const big = fakePersistence({ s1: { events: [presented(...Array.from({ length: MAX_RESOLVE_CALLS + 3 }, (_, i) => '/work/r' + i + '.md'))] } })
  let calls = 0
  const rr = await createWorkspaceCreations({ persistence: big.persistence })({
    workspaces: [{ id: 'ws-A', sessionIds: ['s1'] }],
    resolveArtifact: async (path) => { calls += 1; return { path, name: path.split('/').pop(), size: 1, mtimeMs: 2 } },
  })
  assert.equal(calls, MAX_RESOLVE_CALLS)
  assert.equal(rr.rows.length, MAX_RESOLVE_CALLS)
  assert.equal(rr.partial, true)
  ok('resolveArtifact is used only for proven paths, validated, deduplicated by path/workspace and capped')
}

{
  const { persistence } = fakePersistence({ s1: { events: [presented('/work/a.md', '/work/b.md')] } })
  const resolverCalls = []
  const r = await createWorkspaceCreations({ persistence })({
    workspaces: [{ id: 'ws-A', sessionIds: ['s1'] }],
    artifacts: [artifact('/work/a.md', { name: 'from-scan.md', size: 9, mtimeMs: 99 })],
    resolveArtifact: async (path) => { resolverCalls.push(path); return { path, name: 'from-callback.md', size: 5, mtimeMs: 55 } },
  })
  assert.deepEqual(r.rows, [
    { workspaceId: 'ws-A', sessionId: 's1', path: '/work/a.md', name: 'from-scan.md', size: 9, mtimeMs: 99 },
    { workspaceId: 'ws-A', sessionId: 's1', path: '/work/b.md', name: 'from-callback.md', size: 5, mtimeMs: 55 },
  ])
  assert.deepEqual(resolverCalls, ['/work/b.md'])
  ok('scanned metadata wins when present; resolveArtifact fills only paths without a scanned row')
}

console.log(`\n${passed} workspace-creations checks passed`)

// Request attribution binding: eligibility, privacy, private bounded store, strict list and failure safety.
//   node packages/kybernos-cloud/test-workspace-attribution.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkspaceAttribution, MAX_RECORDS, MAX_AGE_MS, MAX_FILE_BYTES } from './workspace-attribution.mjs'

const ACCOUNT = '11111111-1111-4111-8111-111111111111'
const ACCOUNT2 = '22222222-2222-4222-8222-222222222222'
const BASE = 'https://server.example/v1'
const T0 = 1700000000000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const REQUEST = { provider: 'kybernos', model: 'm-fix', sessionId: 's-fix', baseURL: BASE }
const headersOf = (extra = {}) => new Headers({
  'content-type': 'application/json',
  'x-kybernos-workspace': ACCOUNT,
  'x-fixture': 'keep-me',
  ...extra,
})
const dirs = []
const newHome = () => { const d = mkdtempSync(join(tmpdir(), 'kb-ws-attr-')); dirs.push(d); return d }
const factory = (opts = {}) => createWorkspaceAttribution({
  home: newHome(),
  resolveOwner: () => 'local-ws-A',
  expectedBaseURL: () => BASE,
  now: () => T0,
  ...opts,
})
const storeFile = (home) => join(home, 'kybernos', 'workspace-attribution.json')
const statSafe = (p) => { try { statSync(p); return true } catch (e) { return false } }
const skipTo = (a, req) => {
  const h = headersOf()
  const out = a.prepare(req, h)
  assert.ok(out instanceof Headers)
  assert.equal(out.get('x-request-id'), null)
  assert.equal(out.get('x-kybernos-workspace'), ACCOUNT)
}
const validStoredRow = (requestId, at = T0, workspaceId = 'ws-x') => ({ requestId, workspaceId, billingAccountId: ACCOUNT, funding: 'plan', at })
let passed = 0
const ok = (label) => { passed += 1; console.log('  ✓ ' + label) }

// Happy path: plan and byok rows, Headers preserved, exact persisted shape, privacy, private modes.
{
  const home = newHome()
  const attr = createWorkspaceAttribution({ home, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => T0 })
  const before = headersOf({ 'x-extra': 'keep-me' })
  const out = attr.prepare(REQUEST, before)
  assert.ok(out instanceof Headers)
  assert.equal(out.get('content-type'), 'application/json')
  assert.equal(out.get('x-fixture'), 'keep-me')
  assert.equal(out.get('x-extra'), 'keep-me')
  assert.equal(out.get('x-kybernos-workspace'), ACCOUNT)
  assert.equal(before.get('x-request-id'), null, 'input Headers is not mutated')
  const requestId = out.get('x-request-id')
  assert.match(requestId, UUID_RE)
  assert.deepEqual([...out.keys()].sort(), ['content-type', 'x-extra', 'x-fixture', 'x-kybernos-workspace', 'x-request-id'])
  const file = storeFile(home)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.equal(statSync(join(home, 'kybernos')).mode & 0o777, 0o700)
  assert.deepEqual(readdirSync(join(home, 'kybernos')), ['workspace-attribution.json'], 'no temporary file remains')
  const raw = readFileSync(file, 'utf8')
  for (const secret of [REQUEST.sessionId, REQUEST.model, BASE, 'keep-me']) assert.equal(raw.includes(secret), false, 'not persisted: ' + secret)
  const doc = JSON.parse(raw)
  assert.equal(doc.version, 1)
  assert.equal(doc.rows.length, 1)
  assert.deepEqual(Object.keys(doc.rows[0]).sort(), ['at', 'billingAccountId', 'funding', 'requestId', 'workspaceId'])
  assert.deepEqual(doc.rows[0], { requestId, workspaceId: 'local-ws-A', billingAccountId: ACCOUNT, funding: 'plan', at: T0 })
  assert.deepEqual(attr.list(ACCOUNT, T0, T0 + 1), [doc.rows[0]])

  // byok/ model -> funding byok; a plain object resolver with matching account also works.
  const byok = attr.prepare({ ...REQUEST, model: 'byok/m-fix', sessionId: 's-fix-2' }, headersOf())
  assert.match(byok.get('x-request-id'), UUID_RE)
  assert.deepEqual(attr.list(ACCOUNT, T0, T0 + 1).at(-1), {
    requestId: byok.get('x-request-id'), workspaceId: 'local-ws-A', billingAccountId: ACCOUNT, funding: 'byok', at: T0,
  })
  const objAttr = createWorkspaceAttribution({ home: newHome(), resolveOwner: () => ({ workspaceId: 'local-ws-B', billingAccountId: ACCOUNT }), expectedBaseURL: () => BASE, now: () => T0 })
  assert.match(objAttr.prepare(REQUEST, headersOf()).get('x-request-id'), UUID_RE)
  // plain object headers are accepted and returned as Headers
  const plainOut = attr.prepare(REQUEST, { 'x-fixture': 'plain', 'x-kybernos-workspace': ACCOUNT })
  assert.ok(plainOut instanceof Headers)
  assert.equal(plainOut.get('x-fixture'), 'plain')
  ok('valid plan/byok bindings attach a fresh UUID after private persistence and preserve existing Headers')
}

// Unknown provider, session/owner, account and malformed owner fail closed without any attribution.
{
  let calls = 0
  const home = newHome()
  const attr = createWorkspaceAttribution({
    home,
    resolveOwner: (sid) => { calls += 1; return sid === 's-ok' ? 'local-ws-A' : null },
    expectedBaseURL: () => BASE,
    now: () => T0,
  })
  const skip = (req, h = headersOf()) => {
    const out = attr.prepare(req, h)
    assert.ok(out instanceof Headers)
    assert.equal(out.get('x-request-id'), h.has('x-request-id') ? h.get('x-request-id') : null)
    assert.equal(out.get('x-kybernos-workspace'), h.get('x-kybernos-workspace'))
  }
  skip({ ...REQUEST, provider: 'openai' })
  skip({ ...REQUEST, provider: 'Kybernos' })
  skip({ ...REQUEST, provider: undefined })
  assert.equal(calls, 0, 'ineligible requests never call the owner resolver')
  skip({ ...REQUEST, sessionId: '' })
  skip({ ...REQUEST, sessionId: ' s-bad' })
  skip({ ...REQUEST, sessionId: 's-unknown' })
  assert.equal(calls, 1, 'missing/whitespace session stopped before resolver; unknown was resolved to null')
  skip({ ...REQUEST, sessionId: 's-ok' }, headersOf({ 'x-kybernos-workspace': '' }))
  skip({ ...REQUEST, sessionId: 's-ok' }, new Headers())
  for (const badAccount of ['ws-1', '123', '11111111-1111-1111-1111-111111111111', 'not-a-uuid']) {
    skip({ ...REQUEST, sessionId: 's-ok' }, headersOf({ 'x-kybernos-workspace': badAccount }))
  }
  for (const owner of [{ workspaceId: 'local-ws-A', billingAccountId: ACCOUNT2 }, { workspaceId: '' }, { workspaceId: ' local' }, 42, undefined, null]) {
    const a = createWorkspaceAttribution({ home, resolveOwner: () => owner, expectedBaseURL: () => BASE, now: () => T0 })
    skipTo(a, REQUEST)
  }
  for (const bad of [() => { throw new Error('owner failed') }, () => ' bad-id ', () => 'bad-id ', () => '']) {
    const a = createWorkspaceAttribution({ home, resolveOwner: bad, expectedBaseURL: () => BASE, now: () => T0 })
    skipTo(a, REQUEST)
  }
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 1), [])
  assert.deepEqual(attr.list(ACCOUNT2, 0, T0 + 1), [])
  assert.equal(statSafe(storeFile(home)), false, 'no store is written when nothing is attributed')
  ok('unknown provider/session/owner/account, invalid UUID and throwing resolver never attach or persist')
}

// Endpoint security and exact match; userinfo/query/hash refused.
{
  const attr = factory()
  const mismatches = [
    'https://server.example/v2',
    'https://other.example/v1',
    'https://server.example/v1/',
    'http://server.example/v1',
    'https://user:pass@server.example/v1',
    'https://server.example/v1?x=1',
    'https://server.example/v1#frag',
  ]
  for (const baseURL of mismatches) assert.equal(attr.prepare({ ...REQUEST, baseURL }, headersOf()).get('x-request-id'), null)
  for (const expected of [
    'http://server.example/v1',
    'https://user@server.example/v1',
    'https://user:pass@server.example/v1',
    'https://server.example/v1?x=1',
    'https://server.example/v1#frag',
    ' https://server.example/v1',
    'https://server.example/v1 ',
    'ftp://server.example/v1',
  ]) {
    const a = createWorkspaceAttribution({ home: newHome(), resolveOwner: () => 'local-ws-A', expectedBaseURL: () => expected, now: () => T0 })
    assert.equal(a.prepare({ ...REQUEST, baseURL: expected }, headersOf()).get('x-request-id'), null)
  }
  const throws = createWorkspaceAttribution({ home: newHome(), resolveOwner: () => 'local-ws-A', expectedBaseURL: () => { throw new Error('no base') }, now: () => T0 })
  assert.equal(throws.prepare(REQUEST, headersOf()).get('x-request-id'), null)
  // secure local loopback http is accepted by the same convention as the server profile
  const loop = createWorkspaceAttribution({ home: newHome(), resolveOwner: () => 'local-ws-A', expectedBaseURL: () => 'http://127.0.0.1:8080/v1', now: () => T0 })
  assert.match(loop.prepare({ ...REQUEST, baseURL: 'http://127.0.0.1:8080/v1' }, headersOf()).get('x-request-id'), UUID_RE)
  ok('exact secure expectedBaseURL match only; endpoint variants, userinfo/query/hash and failures are skipped')
}

// Existing x-request-id and header preservation.
{
  let resolved = 0
  const home = newHome()
  const attr = createWorkspaceAttribution({ home, resolveOwner: () => { resolved += 1; return 'local-ws-A' }, expectedBaseURL: () => BASE, now: () => T0 })
  const h = headersOf({ 'x-request-id': 'existing-id', 'x-other': 'value' })
  const out = attr.prepare(REQUEST, h)
  assert.ok(out instanceof Headers)
  assert.equal(out.get('x-request-id'), 'existing-id')
  assert.equal(out.get('x-other'), 'value')
  assert.equal(out.get('x-kybernos-workspace'), ACCOUNT)
  assert.equal(resolved, 0)
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 1), [])
  assert.equal(statSafe(storeFile(home)), false)
  ok('an existing x-request-id is preserved, never replaced or persisted')
}

// Failed persistence: no x-request-id attached, existing headers kept, never throws.
{
  const dir = newHome()
  const notADir = join(dir, 'home-is-a-file')
  writeFileSync(notADir, 'x')
  const attr = createWorkspaceAttribution({ home: notADir, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => T0 })
  const h = headersOf({ 'x-other': 'keep' })
  const out = attr.prepare(REQUEST, h)
  assert.ok(out instanceof Headers)
  assert.equal(out.get('x-request-id'), null)
  assert.equal(out.get('x-other'), 'keep')
  assert.equal(out.get('content-type'), 'application/json')
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 1), [])
  const badNow = factory({ now: () => { throw new Error('clock') } })
  assert.equal(badNow.prepare(REQUEST, headersOf()).get('x-request-id'), null)
  ok('failed persistence/clock leaves no request id and never throws or blocks')
}

// list(): account and [start,end) isolation, boundaries, invalid arguments.
{
  let t = T0
  const home = newHome()
  const attr = createWorkspaceAttribution({ home, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => t })
  const ids = []
  const make = (account, at, model = 'm-fix') => {
    t = at
    const out = attr.prepare({ ...REQUEST, model }, headersOf({ 'x-kybernos-workspace': account }))
    assert.match(out.get('x-request-id'), UUID_RE)
    return out.get('x-request-id')
  }
  ids.push(make(ACCOUNT, T0))
  ids.push(make(ACCOUNT, T0 + 10))
  ids.push(make(ACCOUNT2, T0 + 15))
  ids.push(make(ACCOUNT, T0 + 20, 'byok/m-fix'))
  t = T0 + 30
  assert.deepEqual(attr.list(ACCOUNT, T0 + 10, T0 + 20).map((r) => r.requestId), [ids[1]], 'start inclusive, end exclusive')
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 100).map((r) => r.requestId), [ids[0], ids[1], ids[3]])
  assert.deepEqual(attr.list(ACCOUNT2, 0, T0 + 100), [{ requestId: ids[2], workspaceId: 'local-ws-A', billingAccountId: ACCOUNT2, funding: 'plan', at: T0 + 15 }])
  assert.deepEqual(attr.list(ACCOUNT, T0 + 20, T0 + 20), [])
  assert.deepEqual(attr.list(ACCOUNT, T0 + 30, T0 + 20), [])
  assert.deepEqual(attr.list('not-a-uuid', 0, T0 + 100), [])
  assert.deepEqual(attr.list(ACCOUNT, 1.5, T0 + 100), [])
  ok('list isolates account and [start,end), rejects malformed queries and never leaks across accounts')
}

// Strict corrupt/oversize/duplicate reads: null internally, never [] from invalid or overwritten.
{
  const home = newHome()
  const dir = join(home, 'kybernos')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = storeFile(home)
  const attr = createWorkspaceAttribution({ home, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => T0 })
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 1), [], 'missing store is empty')

  const cases = [
    ['corrupt JSON', '{not json'],
    ['wrong version', JSON.stringify({ version: 2, rows: [] })],
    ['invalid extra-key row', JSON.stringify({ version: 1, rows: [{ ...validStoredRow(randomUUID()), sessionId: 'leak' }] })],
    ['invalid funding row', JSON.stringify({ version: 1, rows: [{ ...validStoredRow(randomUUID()), funding: 'other' }] })],
    ['oversized file', 'x'.repeat(MAX_FILE_BYTES + 1)],
    ['oversized row count', JSON.stringify({ version: 1, rows: Array.from({ length: MAX_RECORDS + 1 }, () => validStoredRow(randomUUID())) })],
  ]
  const dupId = randomUUID()
  cases.splice(4, 0, ['duplicate request ids', JSON.stringify({ version: 1, rows: [validStoredRow(dupId), validStoredRow(dupId)] })])
  for (const [, content] of cases) {
    writeFileSync(file, content, { mode: 0o600 })
    assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 1), [])
    const out = attr.prepare(REQUEST, headersOf())
    assert.equal(out.get('x-request-id'), null, 'refuses to attach on invalid store')
    assert.equal(readFileSync(file, 'utf8'), content, 'refuses to overwrite invalid store')
  }

  // valid + stale/future rows: list filters by retention and bounds; a later prepare prunes them.
  writeFileSync(file, JSON.stringify({
    version: 1,
    rows: [
      validStoredRow('33333333-3333-4333-8333-333333333333', T0),
      validStoredRow('44444444-4444-4444-8444-444444444444', T0 - MAX_AGE_MS - 1),
      validStoredRow('55555555-5555-4555-8555-555555555555', T0 + 1),
    ],
  }), { mode: 0o600 })
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 100), [validStoredRow('33333333-3333-4333-8333-333333333333', T0)])
  const recovered = attr.prepare(REQUEST, headersOf())
  assert.match(recovered.get('x-request-id'), UUID_RE)
  assert.deepEqual(attr.list(ACCOUNT, 0, T0 + 1).map((r) => r.workspaceId), ['ws-x', 'local-ws-A'])

  // once the corrupt file is removed (ENOENT only), prepare succeeds again
  const home2 = newHome()
  mkdirSync(join(home2, 'kybernos'), { recursive: true, mode: 0o700 })
  writeFileSync(storeFile(home2), '{bad', { mode: 0o600 })
  rmSync(storeFile(home2))
  const a2 = createWorkspaceAttribution({ home: home2, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => T0 })
  assert.match(a2.prepare(REQUEST, headersOf()).get('x-request-id'), UUID_RE)
  ok('corrupt/wrong-version/invalid/duplicate/oversize stores read empty without overwrite; only ENOENT is writable empty')
}

// Symlinked store or parent is refused; no chmod/write follows the link.
{
  const parentLinkHome = newHome()
  const victimDir = newHome()
  symlinkSync(victimDir, join(parentLinkHome, 'kybernos'), 'dir')
  const a1 = createWorkspaceAttribution({ home: parentLinkHome, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => T0 })
  assert.deepEqual(a1.list(ACCOUNT, 0, T0 + 1), [])
  assert.equal(a1.prepare(REQUEST, headersOf()).get('x-request-id'), null)
  assert.equal(statSafe(join(victimDir, 'workspace-attribution.json')), false, 'nothing written through a symlinked parent')

  const fileLinkHome = newHome()
  const victimFile = join(newHome(), 'victim.json')
  writeFileSync(victimFile, '{"version":1,"rows":[]}', { mode: 0o644 })
  mkdirSync(join(fileLinkHome, 'kybernos'), { recursive: true, mode: 0o700 })
  symlinkSync(victimFile, storeFile(fileLinkHome), 'file')
  const a2 = createWorkspaceAttribution({ home: fileLinkHome, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => T0 })
  assert.deepEqual(a2.list(ACCOUNT, 0, T0 + 1), [])
  assert.equal(a2.prepare(REQUEST, headersOf()).get('x-request-id'), null)
  assert.equal(readFileSync(victimFile, 'utf8'), '{"version":1,"rows":[]}')
  assert.equal(statSync(victimFile).mode & 0o777, 0o644, 'chmod never followed the symlink')
  ok('symlinked parent/store are refused, never read, written or chmodded through')
}

// Bounds: 35-day retention prunes stale rows; 500-record cap keeps a bounded incomplete newest window.
{
  assert.equal(MAX_AGE_MS, 35 * 24 * 60 * 60 * 1000)
  let t = T0
  const home = newHome()
  const attr = createWorkspaceAttribution({ home, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => t })
  const first = attr.prepare(REQUEST, headersOf()).get('x-request-id')
  t = T0 + MAX_AGE_MS + 1
  const second = attr.prepare(REQUEST, headersOf()).get('x-request-id')
  assert.deepEqual(attr.list(ACCOUNT, 0, t + 1).map((r) => r.requestId), [second], 'stale row pruned and excluded')
  assert.notEqual(first, second)

  const home2 = newHome()
  let time = T0
  const capped = createWorkspaceAttribution({ home: home2, resolveOwner: () => 'local-ws-A', expectedBaseURL: () => BASE, now: () => time })
  const ids = []
  for (let i = 0; i < MAX_RECORDS + 5; i++) {
    time = T0 + i
    ids.push(capped.prepare(REQUEST, headersOf()).get('x-request-id'))
  }
  time = T0 + MAX_RECORDS + 5
  const rows = capped.list(ACCOUNT, T0, time + 1)
  assert.equal(rows.length, MAX_RECORDS)
  assert.equal(rows[0].requestId, ids[5])
  assert.equal(rows.at(-1).requestId, ids.at(-1))
  const doc = JSON.parse(readFileSync(storeFile(home2), 'utf8'))
  assert.equal(doc.rows.length, MAX_RECORDS)
  assert.equal(statSync(storeFile(home2)).mode & 0o777, 0o600)
  ok('35-day retention prunes stale rows and the 500-record cap keeps a bounded incomplete newest window')
}

for (const dir of dirs) { try { rmSync(dir, { recursive: true, force: true }) } catch (e) { /* cleaned */ } }
console.log(`\n${passed} workspace-attribution checks passed`)

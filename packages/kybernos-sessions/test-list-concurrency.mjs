import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Exercise the actual session-cache closure with controlled network ordering.
// The block is taken from client.js as it ships, then given a controllable
// `appelApi` so every request, failure and invalidation can be observed.
const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const helpers = source.slice(source.indexOf('const titreNu ='), source.indexOf('const appelApi ='))
const body = source.slice(source.indexOf('const projectSession ='), source.indexOf('const lireCache ='))

const pending = []
const api = (method, args) => new Promise((resolve, reject) => pending.push({ method, args, resolve, reject }))
const tick = () => new Promise((resolve) => setImmediate(resolve))
const runtime = new Function('appelApi', 'JOURNAL_LU', `
  ${helpers}
  let LISTE = { t: 0, items: [], parId: new Map(), parTitre: new Map() }
  ${body}
  return { listerSessions, lireJournalSession, readSessionPage, readSessionEvents, invalidateSessions, indexSessions, list: () => LISTE, pagePendingSize: () => SESSION_PAGE_PENDING.size, pageDoneSize: () => SESSION_PAGE_DONE.size, pendingLimit: SESSION_PAGE_PENDING_LIMIT, doneLimit: SESSION_PAGE_DONE_LIMIT, pageTtl: SESSION_PAGE_TTL }
`)(api, 400)

const realNow = Date.now
let clock = 1000000
Date.now = () => clock

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const rawItem = (sessionId, title, asOfSeq, extra = {}) => ({
  sessionId,
  cwd: '/tmp/' + sessionId,
  updatedAt: 1000 + asOfSeq,
  parentSessionId: null,
  projections: {
    asOfSeq,
    values: { title, status: 'running', model: 'some-model', tokens: 12345 },
    other: { huge: 'x'.repeat(1024) }
  },
  messages: Array.from({ length: 40 }, (_, i) => ({ role: 'user', text: 'message ' + i + ' ' + 'y'.repeat(80) })),
  ...extra
})
const take = (method) => {
  const i = pending.findIndex((x) => x.method === method)
  assert.notEqual(i, -1, 'expected a pending ' + method + ' request')
  return pending.splice(i, 1)[0]
}

// ── session/list: share in-flight requests, keep the 20 s freshness ───────
runtime.invalidateSessions()
const burst = Promise.all(Array.from({ length: 10 }, () => runtime.listerSessions(30000)))
assert.equal(pending.length, 1)
const listReq = take('session/list')
listReq.resolve({ items: [rawItem('session-a', '🎨 Alpha', 1)] })
const burstItems = await burst
for (const items of burstItems) assert.deepEqual(items.map((x) => x.sessionId), ['session-a'])
ok('10 concurrent list reads share one session/list request (before 10, after 1)')

const fresh = await runtime.listerSessions(45000)
assert.equal(pending.length, 0)
assert.equal(fresh[0].sessionId, 'session-a')
ok('list stays fresh for 20 s (no request at +15 s)')

const expired = runtime.listerSessions(50001)
take('session/list').resolve({ items: [rawItem('session-a', 'Alpha v2', 2)] })
await expired
assert.equal(runtime.list().items[0].projections.values.title, 'Alpha v2')
ok('list refreshes after 20 s')

// ── session/list: a response started before invalidation cannot win ───────
runtime.invalidateSessions()
const slow = runtime.listerSessions(60000)
const oldReq = take('session/list')
runtime.invalidateSessions()
const latest = runtime.listerSessions(62000)
const newReq = take('session/list')
newReq.resolve({ items: [rawItem('session-b', 'New', 3)] })
await latest
oldReq.resolve({ items: [rawItem('session-old', 'Old', 1)] })
await slow
assert.deepEqual((await runtime.listerSessions(63000)).map((x) => x.sessionId), ['session-b'])
ok('stale list response after invalidation does not overwrite the newer list')

// ── session/list: failure clears the shared promise so the next call retries
runtime.invalidateSessions()
const failed = runtime.listerSessions(70000)
take('session/list').reject(new Error('offline'))
await assert.rejects(failed, /offline/)
const retry = runtime.listerSessions(71000)
take('session/list').resolve({ items: [rawItem('session-c', 'C', 1)] })
assert.deepEqual((await retry).map((x) => x.sessionId), ['session-c'])
ok('list failure recovers on the next call')

// ── projection and index: only used fields survive, lookups are indexed ───
const rawList = [
  rawItem('session-1', '🎨 Alpha', 4, { huge: 'z'.repeat(4096) }),
  rawItem('2', '🎨 Alpha', 5),
  rawItem('session-3', 'Beta', 1, { parentSessionId: 'session-1' }),
  null
]
const rawBytes = JSON.stringify(rawList).length
runtime.invalidateSessions()
const projReq = runtime.listerSessions(80000)
take('session/list').resolve({ items: rawList })
await projReq
const projected = runtime.list()
assert.deepEqual(Object.keys(projected.items[0]).sort(), ['cwd', 'parentSessionId', 'projections', 'sessionId', 'updatedAt'])
assert.deepEqual(Object.keys(projected.items[0].projections).sort(), ['asOfSeq', 'values'])
assert.deepEqual(Object.keys(projected.items[0].projections.values), ['title'])
assert.equal(projected.items.length, 3, 'null entries are skipped')
assert.equal(projected.parId.get('1').sessionId, 'session-1', 'bare and prefixed ids share the index')
assert.equal(projected.parId.get('3').parentSessionId, 'session-1')
assert.equal(projected.parTitre.get('Alpha').length, 2, 'duplicate titles keep every session candidate')
assert.equal(projected.parTitre.get('Alpha')[0].sessionId, 'session-1')
assert.equal(projected.parTitre.get('Alpha')[1].sessionId, '2')
assert.equal(projected.parTitre.get('Beta')[0].sessionId, 'session-3')
const projectedBytes = JSON.stringify(projected.items).length
assert.ok(projectedBytes * 5 < rawBytes, 'projected list is far smaller than the raw payload')
console.log('    list payload bytes: before ' + rawBytes + ' → after ' + projectedBytes)
ok('session/list projection keeps every used field and drops the rest')
ok('session/list index resolves by bare/prefixed id and normalized title without scanning (before 3 items scanned per lookup, after 1 map get)')

// ── session/events: same session+sequence shares promise across callers ─────
runtime.invalidateSessions()
const now = Date.now()
const primed = runtime.listerSessions(now)
take('session/list').resolve({ items: [rawItem('session-a', 'Alpha', 7), rawItem('session-b', 'Beta', 7)] })
await primed
const reads = Promise.all([runtime.lireJournalSession('session-a'), runtime.lireJournalSession('a')])
await tick()
assert.equal(pending.filter((x) => x.method === 'session/events').length, 1)
const page7 = take('session/events')
assert.equal(page7.args.request.address.sessionId, 'session-a')
assert.equal(page7.args.request.throughSeq, 7)
page7.resolve({ records: [{ event: { type: 'one' } }] })
const [journalA, journalB] = await reads
assert.deepEqual(journalA.events, [{ type: 'one' }])
assert.deepEqual(journalB.events, [{ type: 'one' }])
assert.equal(journalB.cwd, '/tmp/session-a')
ok('duplicate session/events reads at the same sequence share one request (before 2, after 1)')

const again = await runtime.lireJournalSession('session-a')
assert.equal(pending.length, 0)
assert.deepEqual(again.events, [{ type: 'one' }])
ok('the same session+sequence is served from the completed-page cache')

clock += runtime.pageTtl + 1
const expiredPage = runtime.readSessionPage('session-a', 7)
await tick()
assert.equal(pending.filter((x) => x.method === 'session/events').length, 1)
take('session/events').resolve({ records: [{ event: { type: 'expired' } }] })
assert.deepEqual((await expiredPage).records[0].event, { type: 'expired' })
ok('a settled page expires after its short TTL')

const other = runtime.lireJournalSession('session-b')
await tick()
const pageB = take('session/events')
assert.equal(pageB.args.request.address.sessionId, 'session-b')
pageB.resolve({ records: [{ event: { type: 'two' } }] })
assert.deepEqual((await other).events, [{ type: 'two' }])
ok('sessions and sequences stay isolated in the page cache')

const nextSeq = runtime.readSessionPage('session-a', 8)
await tick()
const page8 = take('session/events')
assert.equal(page8.args.request.throughSeq, 8)
page8.resolve({ records: [{ event: { type: 'seq8' } }] })
assert.deepEqual((await nextSeq).records[0].event, { type: 'seq8' })
ok('a new sequence is read as a new page')

// ── failure recovery: rejected and empty responses are dropped ────────────
const rejected = runtime.readSessionPage('session-a', 9)
await tick()
take('session/events').reject(new Error('offline'))
await assert.rejects(rejected, /offline/)
const retried = runtime.readSessionPage('session-a', 9)
await tick()
take('session/events').resolve({ records: [] })
assert.deepEqual(await retried, { records: [] })
ok('a rejected page promise is evicted and retried')

const emptyFail = runtime.readSessionPage('session-a', 10)
await tick()
take('session/events').resolve(null)
assert.equal(await emptyFail, null)
const retriedEmpty = runtime.readSessionPage('session-a', 10)
await tick()
take('session/events').resolve({ records: [{ event: { type: 'recovered' } }] })
assert.deepEqual((await retriedEmpty).records[0].event, { type: 'recovered' })
ok('a null/failed page response is evicted and retried')

const malformed = runtime.readSessionPage('session-a', 13)
await tick()
assert.equal(pending.length, 1, 'malformed response with no records array must not be cached')
take('session/events').resolve({ notRecords: true })
assert.deepEqual(await malformed, { notRecords: true })
const retriedMalformed = runtime.readSessionPage('session-a', 13)
await tick()
assert.equal(pending.length, 1)
take('session/events').resolve({ records: [{ event: { type: 'valid' } }] })
assert.deepEqual((await retriedMalformed).records[0].event, { type: 'valid' })
ok('a malformed response without a records array is never cached')

// ── invalidation clears pages and refuses stale in-flight writes ──────────
const beforeInvalidation = runtime.readSessionPage('session-a', 11)
await tick()
take('session/events').resolve({ records: [] })
await beforeInvalidation
runtime.invalidateSessions()
const afterInvalidation = runtime.readSessionPage('session-a', 11)
await tick()
take('session/events').resolve({ records: [{ event: { v: 'new' } }] })
assert.deepEqual((await afterInvalidation).records[0].event, { v: 'new' })
ok('commit invalidation clears cached pages')

const oldCaller = runtime.readSessionPage('session-a', 12)
await tick()
const oldPage = take('session/events')
runtime.invalidateSessions()
const newCaller = runtime.readSessionPage('session-a', 12)
await tick()
const newPage = take('session/events')
newPage.resolve({ records: [{ event: { v: 'new' } }] })
assert.deepEqual((await newCaller).records[0].event, { v: 'new' })
oldPage.resolve({ records: [{ event: { v: 'old' } }] })
assert.deepEqual((await oldCaller).records[0].event, { v: 'old' })
const cached = await runtime.readSessionPage('session-a', 12)
assert.deepEqual(cached.records[0].event, { v: 'new' })
ok('an in-flight page started before invalidation cannot overwrite the cache')

// ── bounded cache: oldest entries are evicted at the limit ────────────────
runtime.invalidateSessions()
for (let i = 0; i < runtime.doneLimit + 4; i++) {
  const p = runtime.readSessionPage('s-' + i, 1)
  await tick()
  take('session/events').resolve({ records: [] })
  await p
}
assert.equal(runtime.pagePendingSize(), 0)
assert.equal(runtime.pageDoneSize(), runtime.doneLimit)
const evicted = runtime.readSessionPage('s-0', 1)
await tick()
assert.equal(pending.filter((x) => x.method === 'session/events').length, 1)
take('session/events').resolve({ records: [{ event: { evicted: true } }] })
assert.equal((await evicted).records[0].event.evicted, true)
console.log('    page cache bounds: completed ' + runtime.doneLimit + '/' + runtime.doneLimit + ' pages, ' + runtime.pageTtl + ' ms TTL; pending 0/' + runtime.pendingLimit)
ok('completed pages are bounded and the oldest evicted session is refetched')
Date.now = realNow

console.log('\n' + String(pass) + ' verifications passed')

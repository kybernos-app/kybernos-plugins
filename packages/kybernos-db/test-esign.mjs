// kybernos-db esign: the evidence store, its audit chain, verify and the outbox. Hermetic: every store lives in its own temp folder, the clock is a port.
//
//   node packages/kybernos-db/test-esign.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeDispatcher, openEvidence } from './esign/index.mjs'
import { TYPED, fixturePdf } from './lib-esign-test.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }

const root = mkdtempSync(join(tmpdir(), 'kb-esign-'))
let n = 0
const freshDir = () => join(root, 'e' + (n++))
const clock = (start = Date.UTC(2026, 11, 23, 9, 0, 0)) => { let t = start; return { now: () => t, set: (v) => { t = v }, tick: (ms) => { t += ms } } }
const open = (dir, c = clock()) => openEvidence({ dir, ports: { now: c.now } })
const PDF = await fixturePdf()
const SIGN = { signature: TYPED, consent: true }

// A fake mirror subscriber: idempotent on the event id, so a retry calls it again but changes the mirror only once.
const fakeMirror = () => {
  const seen = new Set()
  const rows = new Map()
  const log = []
  const sub = (ev) => { log.push(ev.id); if (seen.has(ev.id)) return; seen.add(ev.id); if (ev.type === 'signature.completed') rows.set(ev.payload.requestId, 'completed') }
  return { sub, seen, rows, invocations: () => log.length }
}

// ---------------------------------------------------------------- the happy path
await ok('create → send → view → sign → completed: a sealed document, one completed event delivered, the mirror updated, nothing by hand', async () => {
  const dir = freshDir()
  const store = open(dir)
  const d = makeDispatcher({ store })
  const mirror = fakeMirror()
  d.subscribe(mirror.sub)

  const r = store.createRequest({ recordId: 'rec-1', document: PDF, title: 'Quote 42' })
  assert.ok(r.ok && r.request.status === 'draft', JSON.stringify(r))
  const s = store.addSigner(r.request.id, { name: 'Dana', email: 'dana@example.com', contactId: 'c-1' })
  assert.ok(s.ok)
  const f = store.addField(r.request.id, { signerId: s.signer.id, kind: 'signature', page: 1, x: 10, y: 80, w: 30, h: 8 })
  assert.ok(f.ok)

  const sent = store.send(r.request.id)
  assert.ok(sent.ok && typeof sent.tokens[s.signer.id] === 'string')
  const token = sent.tokens[s.signer.id]
  assert.equal(store.getRequest(r.request.id).status, 'sent')

  const v = store.view(token, { ip: '203.0.113.7', userAgent: 'Firefox' })
  assert.ok(v.ok && v.request.status === 'viewed')

  const signed = await store.sign(token, { ...SIGN, ip: '203.0.113.7', userAgent: 'Firefox' })
  assert.deepEqual([signed.ok, signed.completed], [true, true])
  assert.equal(store.getRequest(r.request.id).status, 'completed')
  assert.ok(existsSync(store.finalPath(r.request.id)), 'a sealed document is produced')

  const res = d.deliver()
  assert.equal(res.failed, 0)
  assert.equal(mirror.rows.get(r.request.id), 'completed', 'the mirror row is updated with no manual step')
  const completed = [...mirror.seen].length
  assert.ok(completed >= 1)
  assert.deepEqual(store.pendingEvents(), [], 'every event is delivered')
  assert.deepEqual(store.verify(r.request.id), { ok: true })
  store.close()
})

// ---------------------------------------------------------------- verify catches tampering and names it
await ok('changing one byte of the sealed document makes verify fail and name the document', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ document: PDF })
  store.addSigner(r.request.id, { name: 'Sam' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  assert.ok((await store.sign(token, SIGN)).completed)
  assert.deepEqual(store.verify(r.request.id), { ok: true })

  const path = store.finalPath(r.request.id)
  const bytes = readFileSync(path)
  bytes[0] = bytes[0] ^ 0x01 // flip one bit of one byte
  writeFileSync(path, bytes)
  const bad = store.verify(r.request.id)
  assert.equal(bad.ok, false)
  assert.equal(bad.problem, 'document')
  store.close()
})

await ok('changing one audit row makes verify fail and name the audit line', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ document: PDF })
  store.addSigner(r.request.id, { name: 'Sam' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  assert.ok((await store.sign(token, SIGN)).completed)
  const rows = store.listAudit(r.request.id)
  const victim = rows[1] // the « sent » line, in the middle of the chain
  store.close()

  const h = new DatabaseSync(store.file)
  h.exec(`UPDATE audit SET at = '2000-01-01T00:00:00.000Z' WHERE seq = ${victim.seq}`)
  h.close()

  const again = open(dir)
  const bad = again.verify(r.request.id)
  assert.equal(bad.ok, false)
  assert.equal(bad.problem, 'audit')
  assert.equal(bad.seq, victim.seq, 'it names the line that was changed')
  again.close()
})

await ok('removing a sealed audit line breaks the chain and verify names it', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ document: PDF })
  store.addSigner(r.request.id, { name: 'Sam' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  assert.ok((await store.sign(token, SIGN)).completed)
  const sealed = store.listAudit(r.request.id).find((row) => row.type === 'all-signed') // the line the certificate pins
  store.close()

  const h = new DatabaseSync(store.file)
  h.exec(`DELETE FROM audit WHERE seq = ${sealed.seq}`)
  h.close()

  const again = open(dir)
  const bad = again.verify(r.request.id)
  assert.equal(bad.ok, false)
  assert.equal(bad.problem, 'audit')
  again.close()
})

// ---------------------------------------------------------------- tokens
await ok('an unknown, an expired and an already-used token give the very same refusal', async () => {
  const dir = freshDir()
  const c = clock()
  const store = open(dir, c)
  const same = { ok: false, code: 'invalid', message: 'this link is not valid' }

  assert.deepEqual(store.claim('not-a-real-token'), same, 'unknown')
  assert.deepEqual(store.claim(''), same)

  const a = store.createRequest({ document: PDF })
  store.addSigner(a.request.id, { name: 'A' })
  const tokA = store.send(a.request.id, { expiresInMs: 1000 }).tokens[store.getRequest(a.request.id).signers[0].id]
  c.tick(2000) // past the expiry
  assert.deepEqual(store.claim(tokA), same, 'expired')
  assert.deepEqual(store.view(tokA, {}), same)
  assert.deepEqual(await store.sign(tokA, SIGN), same)
  assert.deepEqual(store.documentFor(tokA), same)

  const b = store.createRequest({ document: PDF })
  store.addSigner(b.request.id, { name: 'B' })
  const tokB = store.send(b.request.id).tokens[store.getRequest(b.request.id).signers[0].id]
  assert.ok((await store.sign(tokB, SIGN)).completed)
  assert.deepEqual(store.claim(tokB), same, 'used')
  assert.deepEqual(await store.sign(tokB, SIGN), same)
  store.close()
})

await ok('a token appears in no read, no event, no audit line and not in the file on disk', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ document: PDF })
  store.addSigner(r.request.id, { name: 'Dana', email: 'dana@example.com' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  store.view(token, { ip: '1.2.3.4' })

  const haystacks = {
    getRequest: JSON.stringify(store.getRequest(r.request.id)),
    rawRequest: JSON.stringify(store.rawRequest(r.request.id)),
    audit: JSON.stringify(store.listAudit(r.request.id)),
    events: JSON.stringify(store.pendingEvents()),
  }
  for (const [where, text] of Object.entries(haystacks)) assert.equal(text.includes(token), false, 'the token leaks into ' + where)
  assert.equal(readFileSync(store.file).includes(Buffer.from(token)), false, 'the token is in the db file')
  // the hash is what is kept
  const h = new DatabaseSync(store.file)
  assert.ok(h.prepare('SELECT token_sha256 FROM signers LIMIT 1').get().token_sha256, 'the hash is stored')
  h.close()
  store.close()
})

// ---------------------------------------------------------------- one transaction per state change
await ok('a state change, its audit line and its event are one transaction: a failure in the event leaves nothing', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ document: PDF })
  store.addSigner(r.request.id, { name: 'A' })
  const before = store.listAudit(r.request.id).length

  const h = new DatabaseSync(store.file)
  h.exec("CREATE TRIGGER boom BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'boom'); END")
  assert.throws(() => store.send(r.request.id), /boom/)
  h.exec('DROP TRIGGER boom')
  h.close()

  assert.equal(store.getRequest(r.request.id).status, 'draft', 'the status change rolled back')
  assert.equal(store.listAudit(r.request.id).length, before, 'the audit line rolled back with it')
  assert.deepEqual(store.pendingEvents(), [])
  // and the store still works afterwards
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  assert.equal(store.getRequest(r.request.id).status, 'sent')
  assert.ok((await store.sign(token, SIGN)).completed)
  store.close()
})

await ok('a refused send (no signers) writes neither status, nor audit, nor event', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ document: PDF })
  const before = store.listAudit(r.request.id).length
  assert.equal(store.send(r.request.id).code, 'no-signers')
  assert.equal(store.getRequest(r.request.id).status, 'draft')
  assert.equal(store.listAudit(r.request.id).length, before)
  assert.deepEqual(store.pendingEvents(), [])
  store.close()
})

// ---------------------------------------------------------------- the outbox
await ok('killed between commit and delivery, the event is delivered at the next start, once in effect', async () => {
  const dir = freshDir()
  const store = open(dir)
  const r = store.createRequest({ recordId: 'rec-9', document: PDF })
  store.addSigner(r.request.id, { name: 'A' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  store.view(token, {})
  assert.ok((await store.sign(token, SIGN)).completed)
  const pending = store.pendingEvents().length
  assert.ok(pending >= 2, 'sent, viewed and completed are waiting, undelivered') // no dispatcher ran yet
  store.close() // « kill »

  const again = open(dir)
  const d = makeDispatcher({ store: again })
  const mirror = fakeMirror()
  d.subscribe(mirror.sub)
  const res = d.deliver() // « start »: replay
  assert.equal(res.delivered, pending)
  assert.equal(mirror.rows.get(r.request.id), 'completed')
  assert.equal(mirror.seen.size, pending, 'each event delivered, once in effect')
  assert.deepEqual(again.pendingEvents(), [], 'nothing left pending')
  // a second start finds nothing to do and does not touch the mirror again
  assert.deepEqual(d.deliver(), { delivered: 0, failed: 0, skipped: 0 })
  assert.equal(mirror.invocations(), pending)
  again.close()
})

await ok('a subscriber that throws is retried with backoff; at-least-once delivery, idempotent effect', async () => {
  const dir = freshDir()
  const c = clock()
  const store = open(dir, c)
  const r = store.createRequest({ document: PDF })
  store.addSigner(r.request.id, { name: 'A' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  assert.ok((await store.sign(token, SIGN)).completed) // events: sent, completed

  const d = makeDispatcher({ store, now: c.now, backoffBase: 1000, backoffMax: 8000 })
  const mirror = fakeMirror()
  let failOnce = true
  const flaky = (ev) => { if (ev.type === 'signature.completed' && failOnce) { failOnce = false; throw new Error('mirror busy') } }
  d.subscribe(flaky)
  d.subscribe(mirror.sub)

  const first = d.deliver()
  assert.equal(first.failed, 1, 'the completed event failed once')
  assert.ok(first.delivered >= 1, 'the sent event still went through')
  assert.ok(store.pendingEvents().some((e) => e.type === 'signature.completed' && e.attempts === 1), 'the failure is recorded in the row')

  const tooSoon = d.deliver() // backoff not elapsed
  assert.equal(tooSoon.skipped, 1)
  assert.equal(tooSoon.delivered, 0)

  c.tick(2000) // past the backoff
  const retry = d.deliver()
  assert.equal(retry.delivered, 1)
  assert.deepEqual(store.pendingEvents(), [])
  assert.equal(mirror.rows.get(r.request.id), 'completed')
  // the mirror saw the completed event more than once (retry) but applied it once
  const completedDeliveries = mirror.invocations()
  assert.ok(completedDeliveries >= 2, 'delivered at least once, and here more than once')
  assert.equal([...mirror.seen].length, 2, 'two distinct events, each in effect once')
  store.close()
})

// ---------------------------------------------------------------- housekeeping
await ok('the evidence file is private to its owner', async () => {
  if (process.platform === 'win32') return
  const dir = freshDir()
  const store = open(dir)
  assert.equal(statSync(store.file).mode & 0o777, 0o600)
  assert.equal(statSync(join(dir, 'evidence-key')).mode & 0o777, 0o600)
  store.close()
})

console.log('\n' + count + ' ok')

// kybernos-db esign lot 2: the module manifest, the native provider, the service that joins the evidence store / provider / mirror, the outbox subscriber that writes the
// mirror row, and the session-guarded routes. Real SQLite in a temp folder, the clock a port where it matters.
//
//   node packages/kybernos-db/test-signatures.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeService } from './agent/service.mjs'
import { ensureBusiness, readBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { MIRROR_OBJECT, signaturesDoor, signaturesManifest } from './modules/signatures.mjs'
import { validateModule } from './modules/spec.mjs'
import { makeDispatcher, openEvidence } from './esign/index.mjs'
import { makeMirrorSubscriber } from './esign/mirror.mjs'
import { makeSignatures } from './esign/service.mjs'
import { apply } from './index.js'
import { sessionSource } from './session-guard.mjs'
import { TYPED, fixturePdf } from './lib-esign-test.mjs'
import { SESSION_SECRET, browserHeaders, sessionCookie, OTHER_SECRET } from './lib-session-test.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
sessionSource.secret = () => SESSION_SECRET

const root = mkdtempSync(join(tmpdir(), 'kb-sig-'))
let n = 0
const clock = (start = Date.UTC(2026, 11, 23, 9, 0, 0)) => { let t = start; return { now: () => t, set: (v) => { t = v }, tick: (ms) => { t += ms } } }
const PDF = await fixturePdf()
const SIGN = { signature: TYPED, consent: true }
const freshService = () => makeService({ dir: join(root, 's' + (n++), 'kybernos-db', 'dbs') })
const businessOf = (service) => service.byId(readBusiness(pathsOf(service.dir).business).db).db
// The mirror row for a request, by its record id.
const rowOf = (sig, recordId) => sig.list().records.find((r) => r.id === recordId)

// ---------------------------------------------------------------- the module manifest
await ok('the signatures manifest validates against a real base and installs its table and views', async () => {
  const service = freshService()
  const sig = makeSignatures({ service, paths: pathsOf(service.dir) })
  const paths = pathsOf(service.dir)
  // the manifest validates against a base that has the core but not yet this module
  const base = ensureBusiness({ service, file: paths.business, lang: 'en', snapshotsRoot: join(paths.root, 'versions') })
  const v = validateModule(signaturesManifest(), base.db.objects({ all: true }), { lang: 'en' })
  assert.equal(v.ok, true, JSON.stringify(v.errors))
  // link installs the module
  const link = signaturesDoor(service).link({ lang: 'en' })
  assert.equal(link.ok, true, JSON.stringify(link))
  const db = businessOf(service)
  // the table, its status options and its two views are there, and the base is still consistent
  const obj = db.objects().find((o) => o.key === MIRROR_OBJECT)
  assert.ok(obj !== undefined, 'the table is installed')
  assert.deepEqual(obj.fields.find((f) => f.key === 'status').options.map((o) => o.key), ['draft', 'sent', 'viewed', 'completed', 'declined', 'cancelled'])
  assert.ok(obj.fields.find((f) => f.key === 'signers').type === 'relation' && obj.fields.find((f) => f.key === 'signers').to === 'contact')
  assert.deepEqual(db.listViews(MIRROR_OBJECT).map((x) => x.id).sort(), ['signatures-board', 'signatures-list'])
  assert.deepEqual(db.modules().map((m) => m.id + ':' + m.state), ['core:active', 'signatures:active'])
  assert.deepEqual(db.verify().problems, [])
  // a second link is a no-op (the module is already active), not a second install
  assert.deepEqual(signaturesDoor(service).link({ lang: 'en' }), { ok: true, db: db.info().id, installed: false })
  sig.close()
  service.close()
})

// ---------------------------------------------------------------- the service: create → send → complete → mirror
await ok('create → send → (signer completes) → the mirror row is updated exactly once, and a duplicate delivery changes nothing', async () => {
  const service = freshService()
  const c = clock()
  const sig = makeSignatures({ service, paths: pathsOf(service.dir), ports: { now: c.now } })

  // a real contact to link the signer to
  signaturesDoor(service).link({ lang: 'en' })
  const db = businessOf(service)
  const contact = db.create('contact', { name: 'Dana', email: 'dana@example.com' }, 'test').record.id

  const r = await sig.create({ document: PDF, title: 'Quote 42', signers: [{ contactId: contact, name: 'Dana', email: 'dana@example.com' }], fields: [{ signerIndex: 0, kind: 'signature', page: 1, x: 10, y: 80, w: 30, h: 8 }] })
  assert.deepEqual([r.ok, r.status], [true, 'draft'], JSON.stringify(r))
  const row0 = rowOf(sig, r.recordId)
  assert.equal(row0.values.status, 'draft')
  assert.equal(row0.values.request_ref, r.requestId, 'the mirror row is bridged to the evidence id')
  assert.deepEqual(row0.values.signers, [contact], 'the signer is linked to its contact')

  const sent = sig.send(r.requestId)
  assert.ok(sent.ok && typeof sent.tokens[Object.keys(sent.tokens)[0]] === 'string')
  assert.equal(rowOf(sig, r.recordId).values.status, 'sent', 'send pushed the mirror to sent through the outbox')
  assert.equal(rowOf(sig, r.recordId).values.sent_on, '2026-12-23')

  // the signer completes, through the evidence store (the surface lot 3 adds)
  const token = sent.tokens[Object.keys(sent.tokens)[0]]
  const ev = sig.evidence()
  ev.view(token, { ip: '203.0.113.7' })
  assert.equal((await ev.sign(token, SIGN)).completed, true)

  const d = sig.deliver()
  assert.equal(d.failed, 0)
  const done = rowOf(sig, r.recordId)
  assert.equal(done.values.status, 'completed')
  assert.equal(done.values.completed_on, '2026-12-23')
  // the row holds the signed copy: the very bytes the evidence store sealed
  const [copy] = done.values.signed_document
  assert.deepEqual([copy.name, copy.type, copy.hash], ['Quote 42 (signed).pdf', 'application/pdf', ev.rawRequest(r.requestId).final_sha256])

  // exactly once: a second delivery finds nothing, and no new op touched the record
  const revBefore = db.get(MIRROR_OBJECT, r.recordId).rev
  assert.deepEqual(sig.deliver(), { delivered: 0, failed: 0, skipped: 0 })
  assert.equal(db.get(MIRROR_OBJECT, r.recordId).rev, revBefore, 'a duplicate delivery does not touch the row again')
  const completedOps = db.journal().filter((o) => o.record === r.recordId && o.set && o.set.status === 'completed')
  assert.equal(completedOps.length, 1, 'the mirror was set to completed exactly once')

  assert.deepEqual(sig.verify(r.requestId), { ok: true })
  sig.close()
  service.close()
})

// ---------------------------------------------------------------- restart replay
await ok('killed between the signer completing and the delivery, the mirror is updated at the next start, once', async () => {
  const service = freshService()
  const paths = pathsOf(service.dir)
  const c = clock()
  let sig = makeSignatures({ service, paths, ports: { now: c.now } })
  signaturesDoor(service).link({ lang: 'en' })
  const db = businessOf(service)

  const r = await sig.create({ document: PDF, title: 'Contract', signers: [{ name: 'Sam', email: 'sam@example.com' }], fields: [] })
  const sent = sig.send(r.requestId)
  const token = sent.tokens[Object.keys(sent.tokens)[0]]
  assert.equal((await sig.evidence().sign(token, SIGN)).completed, true)
  sig.close() // « kill » before deliver ran for the completed event

  // « start »: a fresh service over the same files replays whatever was left undelivered
  sig = makeSignatures({ service, paths, ports: { now: c.now } })
  const res = sig.deliver()
  assert.ok(res.delivered >= 1 && res.failed === 0, JSON.stringify(res))
  assert.equal(rowOf(sig, r.recordId).values.status, 'completed')
  const completedOps = db.journal().filter((o) => o.record === r.recordId && o.set && o.set.status === 'completed')
  assert.equal(completedOps.length, 1, 'the completed event took effect once across the restart')
  assert.deepEqual(sig.deliver(), { delivered: 0, failed: 0, skipped: 0 })
  sig.close()
  service.close()
})

// ---------------------------------------------------------------- the subscriber: failure, retry, evidence untouched
await ok('a subscriber failure is retried with backoff and leaves the evidence untouched', async () => {
  const dir = join(root, 'ev' + (n++))
  const c = clock()
  const store = openEvidence({ dir, ports: { now: c.now } })
  const r = store.createRequest({ recordId: '01MAG6E21MRXEB8AG7QRGNWA9V', document: PDF })
  store.addSigner(r.request.id, { name: 'A' })
  const token = store.send(r.request.id).tokens[store.getRequest(r.request.id).signers[0].id]
  assert.equal((await store.sign(token, SIGN)).completed, true) // events: sent, completed

  // a door whose mirror refuses the completed event once, then accepts it
  let failOnce = true
  const flakyDoor = {
    mirrorApply ({ type }) {
      if (type === 'signature.completed' && failOnce) { failOnce = false; return { ok: false, error: 'not_linked', message: 'the base is not ready' } }
      return { ok: true, applied: true }
    },
  }
  const d = makeDispatcher({ store, now: c.now, backoffBase: 1000, backoffMax: 8000 })
  d.subscribe(makeMirrorSubscriber(flakyDoor))

  const first = d.deliver()
  assert.equal(first.failed, 1, 'the completed event failed once')
  assert.ok(first.delivered >= 1, 'the sent event still went through')
  assert.ok(store.pendingEvents().some((e) => e.type === 'signature.completed' && e.attempts === 1), 'the failure is recorded on the event row')
  // the failure never touched the evidence store
  assert.deepEqual(store.verify(r.request.id), { ok: true }, 'a failed delivery leaves the evidence intact')

  assert.equal(d.deliver().skipped, 1, 'the backoff holds the retry back')
  c.tick(2000)
  assert.equal(d.deliver().delivered, 1, 'past the backoff it is delivered')
  assert.deepEqual(store.pendingEvents(), [])
  assert.deepEqual(store.verify(r.request.id), { ok: true })
  store.close()
})

// ---------------------------------------------------------------- stale events never regress a finished request
await ok('a stale event never moves a completed request backwards (the mirror and the door guard it)', async () => {
  const service = freshService()
  const door = signaturesDoor(service)
  door.link({ lang: 'en' })
  const made = door.createMirror({ title: 'Deal', by: 'test' })
  const id = made.record.id

  // drive it to completed through the door's mirrorApply (as the subscriber would)
  const at = '2026-12-23T09:00:00.000Z'
  assert.equal(door.mirrorApply({ recordId: id, eventId: '01MAH21YM04DZGRJP3SMSEBN01', type: 'signature.sent', at }).applied, true)
  assert.equal(door.mirrorApply({ recordId: id, eventId: '01MAH21YM04DZGRJP3SMSEBN02', type: 'signature.completed', at }).applied, true)
  assert.equal(door.get(id).record.values.status, 'completed')

  // now a late 'viewed' and a late 'sent' arrive: neither changes the row
  assert.equal(door.mirrorApply({ recordId: id, eventId: '01MAH21YM04DZGRJP3SMSEBN03', type: 'signature.viewed', at }).applied, false)
  assert.equal(door.mirrorApply({ recordId: id, eventId: '01MAH21YM04DZGRJP3SMSEBN04', type: 'signature.sent', at }).applied, false)
  assert.equal(door.get(id).record.values.status, 'completed', 'completed is never regressed')

  // a gone row (the person deleted it) is accepted, not retried forever
  businessOf(service).remove(MIRROR_OBJECT, id, 'person')
  assert.deepEqual(door.mirrorApply({ recordId: id, eventId: '01MAH21YM04DZGRJP3SMSEBN05', type: 'signature.completed', at }), { ok: true, gone: true, applied: false })
  service.close()
})

// ---------------------------------------------------------------- cancel reaches the mirror; a service read never carries a token
await ok('cancel moves the mirror to cancelled through the outbox, and a service read never carries a token', async () => {
  const service = freshService()
  const sig = makeSignatures({ service, paths: pathsOf(service.dir), ports: { now: clock().now } })
  const r = await sig.create({ document: PDF, title: 'To cancel', signers: [{ name: 'A', email: 'a@b.co' }], fields: [] })
  const sent = sig.send(r.requestId)
  const token = sent.tokens[Object.keys(sent.tokens)[0]]
  assert.equal(sig.cancel(r.requestId).ok, true)
  assert.equal(rowOf(sig, r.recordId).values.status, 'cancelled')

  const reads = JSON.stringify({ status: sig.status(r.requestId), list: sig.list() })
  assert.equal(reads.includes(token), false, 'no read exposes the token')
  sig.close()
  service.close()
})

// ---------------------------------------------------------------- the evidence file is private and sits beside the dbs
await ok('the evidence store sits in the paths helper’s esign folder, its db private to the owner', async () => {
  if (process.platform === 'win32') return
  const service = freshService()
  const paths = pathsOf(service.dir)
  const sig = makeSignatures({ service, paths, ports: { now: clock().now } })
  await sig.create({ document: PDF, title: 'x', signers: [{ name: 'A' }], fields: [] })
  const file = join(paths.esign, 'evidence.sqlite')
  assert.ok(existsSync(file), 'the evidence db is in paths.esign')
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.equal(statSync(join(paths.esign, 'evidence-key')).mode & 0o777, 0o600)
  sig.close()
  service.close()
})

// ---------------------------------------------------------------- a refused draft leaves nothing, and never touches what was there
await ok('a draft whose signer or field is refused leaves no evidence, no file and no mirror row, and earlier evidence is untouched', async () => {
  const service = freshService()
  const paths = pathsOf(service.dir)
  const sig = makeSignatures({ service, paths })
  const kept = await sig.create({ document: PDF, title: 'Kept', signers: [{ name: 'A' }] })
  const docs = () => readdirSync(join(paths.esign, 'docs')).sort()
  const before = docs()
  const box = { page: 1, x: 10, y: 10, w: 20, h: 5 }

  const refused = [
    await sig.create({ document: PDF, signers: [{ name: 'A' }], fields: [{ signerIndex: 0, kind: 'signature', ...box }, { kind: 'stamp', ...box }] }), // the second field, after the request, a signer and a field were written
    await sig.create({ document: PDF, signers: [{ name: 'A' }], fields: [{ signerId: 'nobody', kind: 'text', ...box }] }),
    await sig.create({ document: PDF, signers: [{ name: 'A' }], fields: [{ signerIndex: 0, kind: 'text', ...box, page: 2 }] }),
    await sig.create({ document: PDF, signers: [{ name: 'A' }], fields: [{ signerIndex: 0, kind: 'text', ...box, x: 90 }] }),
    await sig.create({ document: Buffer.from('%PDF-1.4 not really'), signers: [{ name: 'A' }] }),
    await sig.create({ document: Buffer.from('hello'), signers: [{ name: 'A' }] }),
  ]
  assert.deepEqual(refused.map((r) => [r.ok, r.code]), [[false, 'kind'], [false, 'signer'], [false, 'field'], [false, 'field'], [false, 'document'], [false, 'document']])
  assert.equal((await sig.create({ document: PDF, signers: [{ name: { not: 'a text' } }] })).code, 'signer')
  assert.throws(() => sig.evidence().createDraft({ document: PDF, signers: [{ name: { not: 'a text' } }] })) // SQLite refuses the value: a throw, not a refusal
  assert.deepEqual(docs(), before, 'no document is left behind, and the first one is still there')
  assert.deepEqual(sig.list().records.map((r) => r.id), [kept.recordId], 'no mirror row is left behind')
  const db = new DatabaseSync(sig.evidence().file)
  for (const table of ['requests', 'signers']) assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 1, table)
  assert.deepEqual(db.prepare('SELECT DISTINCT request_id AS id FROM audit').all().map((r) => r.id), [kept.requestId], 'no audit line of a request that does not exist')
  db.close()
  assert.deepEqual(sig.verify(kept.requestId), { ok: true })
  sig.close()
  service.close()
})

// ---------------------------------------------------------------- the routes, behind DSH's signed session
function door () {
  const routes = {}
  const home = join(root, 'home' + (n++))
  const ports = { now: () => Date.now(), random: (len) => Uint8Array.from({ length: len }, (_, k) => (k * 7 + 1) & 255) }
  const ctx = { get: (name) => (name === 'webServer' ? { register: (r) => { routes[r.path] = r; return () => { delete routes[r.path] } } } : undefined), effect: () => {}, inject: () => {}, on: () => {} }
  apply(ctx, { home, ports })
  return { routes, home }
}
/** One http call into a route's handler, as DSH makes it. */
async function hit (routes, path, method, headers, body, query = '') {
  const raw = body === undefined ? undefined : JSON.stringify(body)
  const req = {
    method, url: path + query,
    headers: { host: '127.0.0.1:3080', ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...headers },
    socket: { localPort: 3080 },
    on (ev, fn) { if (ev === 'data' && raw !== undefined) fn(Buffer.from(raw)); if (ev === 'end') fn() },
  }
  const out = { code: 200, body: '', headers: {} }
  await routes[path.split('?')[0]].handler(req, { setHeader () {}, writeHead (c, h) { out.code = c; out.headers = h || {} }, end (b) { out.body = String(b === undefined ? '' : b) } })
  out.json = (() => { try { return JSON.parse(out.body) } catch (e) { return null } })()
  return out
}
const ESIGN = '/kybernos-db/esign/'
const body64 = { title: 'Quote', document: PDF.toString('base64'), signers: [{ name: 'Dana', email: 'dana@example.com' }], fields: [{ signerIndex: 0, kind: 'signature', page: 1, x: 10, y: 80, w: 30, h: 8 }] }

await ok('every e-signature route refuses a request without DSH’s signed session, and the right pair is let through', async () => {
  const { routes } = door()
  // create: no Origin (a write with no Origin is refused there) · a foreign Origin with the real cookie · the right Origin and no cookie · a forged cookie · an expired one · another authority's secret
  assert.equal((await hit(routes, ESIGN + 'create', 'POST', {}, body64)).code, 403)
  assert.equal((await hit(routes, ESIGN + 'create', 'POST', { origin: 'http://evil.example', cookie: sessionCookie() }, body64)).code, 403)
  assert.equal((await hit(routes, ESIGN + 'create', 'POST', { origin: 'http://127.0.0.1:3080' }, body64)).code, 401)
  assert.equal((await hit(routes, ESIGN + 'create', 'POST', { origin: 'http://127.0.0.1:3080', cookie: 'dsh-auth-x=v1.a.b' }, body64)).code, 401)
  assert.equal((await hit(routes, ESIGN + 'create', 'POST', { origin: 'http://127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080', { expiresAt: Date.now() - 1000 }) }, body64)).code, 401)
  assert.equal((await hit(routes, ESIGN + 'create', 'POST', { origin: 'http://127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080', { secret: OTHER_SECRET }) }, body64)).code, 401)
  // a Host that is not this listener's is refused before the session is even looked at
  assert.equal((await hit(routes, ESIGN + 'list', 'GET', { ...browserHeaders(), host: 'evil.example' })).code, 403)
  // reads need the session too
  assert.equal((await hit(routes, ESIGN + 'list', 'GET', {})).code, 401)
  assert.equal((await hit(routes, ESIGN + 'status', 'GET', {}, undefined, '?requestId=01MAH21YM04DZGRJP3SMSEBNV5')).code, 401)

  // the real pair: create, list, status, cancel all work
  const made = await hit(routes, ESIGN + 'create', 'POST', browserHeaders(), body64)
  assert.equal(made.code, 200, made.body)
  assert.equal(made.json.ok, true)
  const requestId = made.json.requestId
  const listed = await hit(routes, ESIGN + 'list', 'GET', browserHeaders())
  assert.equal(listed.code, 200)
  assert.ok(listed.json.records.some((r) => r.id === made.json.recordId && r.values.status === 'draft'))
  const st = await hit(routes, ESIGN + 'status', 'GET', browserHeaders(), undefined, '?requestId=' + encodeURIComponent(requestId))
  assert.equal(st.code, 200)
  assert.equal(st.json.request.status, 'draft')
  const cancelled = await hit(routes, ESIGN + 'cancel', 'POST', browserHeaders(), { requestId })
  assert.equal(cancelled.code, 200)
  assert.equal(cancelled.json.ok, true)
})

await ok('the create route refuses a body with no document, and a wrong method is a 405', async () => {
  const { routes } = door()
  const noDoc = await hit(routes, ESIGN + 'create', 'POST', browserHeaders(), { title: 'x', signers: [{ name: 'A' }] })
  assert.equal(noDoc.code, 400)
  assert.equal(noDoc.json.error, 'document')
  assert.equal((await hit(routes, ESIGN + 'create', 'GET', browserHeaders())).code, 405)
  assert.equal((await hit(routes, ESIGN + 'list', 'POST', browserHeaders(), {})).code, 405)
})

console.log('\nkybernos-db signatures: ' + count + ' checks passed')

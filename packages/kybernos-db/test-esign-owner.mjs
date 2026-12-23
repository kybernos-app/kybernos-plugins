// kybernos-db esign lot 4: the owner's routes (a draft, its places, the approval, the links), the original on the row, each signer's copy, the PDFs that are refused, and what an agent may
// and may not do. Invented documents and people only, made in memory; no server is asked anything outside this file.
//
//   node packages/kybernos-db/test-esign-owner.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { ESIGN_NAMES, esignGate, esignTools } from './agent/esign-tools.mjs'
import { makeService } from './agent/service.mjs'
import { COPY_TTL_MS } from './esign/store.mjs'
import { openEvidence } from './esign/index.mjs'
import { draftOf, payloadOf, within } from './esign/page/owner.mjs'
import { openPdf } from './esign/pdf.mjs'
import { mountSignatureRoutes } from './esign/routes.mjs'
import { makeSignatures } from './esign/service.mjs'
import { mountSigningRoutes, signHandlers } from './esign/sign-routes.mjs'
import { apply } from './index.js'
import { readBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { sessionSource } from './session-guard.mjs'
import { TYPED, fixturePdf } from './lib-esign-test.mjs'
import { SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
import { PDFDocument, PDFHexString, PDFName, PDFString } from './vendor/pdf-lib.esm.min.js'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
sessionSource.secret = () => SESSION_SECRET
const root = mkdtempSync(join(tmpdir(), 'kb-owner-'))
let n = 0
const PDF = await fixturePdf({ pages: 2 })
const SIGN = { signature: TYPED, consent: true }
const BOX = { page: 1, x: 10, y: 70, w: 30, h: 6 }

/** The two sets of routes over a fresh service, called as DSH calls them. */
function desk (ports) {
  const service = makeService({ dir: join(root, 'd' + (n++), 'kybernos-db', 'dbs') })
  const signatures = makeSignatures({ service, paths: pathsOf(service.dir), ports })
  const routes = new Map()
  const web = { register: (r) => { routes.set(r.path, r); return () => {} } }
  mountSignatureRoutes(web, signatures)
  mountSigningRoutes(web, signatures)
  const hit = async (path, { body, query = '', headers = browserHeaders(), peer = '127.0.0.1' } = {}) => {
    const raw = body === undefined ? undefined : JSON.stringify(body)
    const req = { method: body === undefined ? 'GET' : 'POST', url: '/kybernos-db/esign/' + path + query, headers: { host: '127.0.0.1:3080', ...(raw === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, socket: { localPort: 3080, remoteAddress: peer }, on (ev, fn) { if (ev === 'data' && raw !== undefined) fn(Buffer.from(raw)); if (ev === 'end') fn() } }
    const out = { code: 0, headers: {}, bytes: null }
    await routes.get('/kybernos-db/esign/' + path).handler(req, { setHeader () {}, writeHead (c, h) { out.code = c; out.headers = h }, end (b) { out.bytes = b === undefined ? Buffer.alloc(0) : Buffer.from(b) } })
    try { out.json = JSON.parse(out.bytes.toString('utf8')) } catch (e) { out.json = null }
    return out
  }
  const make = async (input = {}) => { const r = await hit('create', { body: { title: 'Quote 42', document: PDF.toString('base64'), ...input } }); assert.equal(r.code, 200, JSON.stringify(r.json)); return r.json }
  const draft = async (id) => (await hit('requests')).json.requests.find((r) => r.id === id)
  const row = (id) => signatures.list().records.find((r) => r.id === id).values
  const db = () => service.byId(readBusiness(pathsOf(service.dir).business).db).db
  return { service, signatures, routes, hit, make, draft, row, db, close: () => { signatures.close(); service.close() } }
}
const TWO = [{ name: 'Dana Example', email: 'dana@example.com' }, { name: 'Sam Sample', email: 'sam@example.com' }]
const tokenOf = (link) => new URLSearchParams(link.path.split('#')[1]).get('t')

await ok('a draft is made with the document alone, then its signers and places; the row holds the original and follows', async () => {
  const d = desk()
  const m = await d.make()
  const [file] = d.row(m.recordId).document
  assert.deepEqual([file.name, file.type, file.size], ['Quote 42.pdf', 'application/pdf', PDF.length])
  assert.equal(file.hash, d.signatures.evidence().rawRequest(m.requestId).doc_sha256, 'the row holds the very document of the evidence')
  const contact = d.db().create('contact', { name: 'Ana Contact', email: 'ana@example.com' }, 'test').record.id
  const saved = await d.hit('save', { body: { requestId: m.requestId, title: 'Quote 43', signers: [{ contactId: contact }, TWO[1]], fields: [{ signerIndex: 1, kind: 'signature', ...BOX }, { signerIndex: 0, kind: 'date', ...BOX, page: 2 }] } })
  assert.equal(saved.code, 200, JSON.stringify(saved.json))
  const r = saved.json.request
  assert.deepEqual(r.signers.map((s) => [s.name, s.email]), [['Ana Contact', 'ana@example.com'], ['Sam Sample', 'sam@example.com']], 'a contact’s name and e-mail are read in the base')
  assert.deepEqual(r.fields.map((f) => [f.kind, r.signers.findIndex((s) => s.id === f.signerId), f.page]).sort(), [['date', 0, 2], ['signature', 1, 1]])
  assert.deepEqual([d.row(m.recordId).title, d.row(m.recordId).signers], ['Quote 43', [contact]])
  // saved again as the page holds it: the signers keep their ids, the content its digest
  const again = await d.hit('save', { body: { requestId: m.requestId, ...payloadOf(draftOf(r)) } })
  assert.deepEqual(again.json.request.signers.map((s) => s.id), r.signers.map((s) => s.id))
  assert.equal(d.signatures.evidence().listAudit(m.requestId).filter((l) => l.type !== 'created').length, 0, 'a draft being arranged is not evidence')
  for (const [bad, code] of [[{ fields: [{ signerIndex: 5, kind: 'text', ...BOX }] }, 'signer'], [{ fields: [{ kind: 'stamp', ...BOX }] }, 'kind'], [{ fields: [{ kind: 'text', ...BOX, page: 3 }] }, 'field'], [{ signers: [{ name: ' ' }] }, 'signer'], [{ signers: [{ contactId: m.requestId }] }, 'signer']]) {
    const x = await d.hit('save', { body: { requestId: m.requestId, title: 'x', signers: TWO, ...bad } })
    assert.deepEqual([x.code >= 400, x.json.code || x.json.error], [true, code])
  }
  assert.equal((await d.draft(m.requestId)).title, 'Quote 43', 'a refused change changed nothing')
  d.close()
})

await ok('nothing is sent without the person’s approval of exactly what they were shown', async () => {
  const d = desk()
  const m = await d.make({ signers: TWO, fields: [{ signerIndex: 0, kind: 'signature', ...BOX }] })
  const shown = await d.draft(m.requestId)
  const send = (body, options) => d.hit('send', { body: { requestId: m.requestId, ...body }, ...options })
  for (const body of [{}, { confirm: true }, { approve: shown.digest }, { approve: shown.digest, confirm: 'true' }, { approve: '', confirm: true }]) assert.deepEqual([(await send(body)).code, (await d.draft(m.requestId)).status], [400, 'draft'])
  // no session, another site, the phone link, another machine, a public name
  const yes = { approve: shown.digest, confirm: true }
  assert.equal((await send(yes, { headers: {} })).code, 403)
  assert.equal((await send(yes, { headers: { origin: 'http://127.0.0.1:3080' } })).code, 401)
  assert.equal((await send(yes, { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } })).code, 403)
  assert.equal((await send(yes, { peer: '192.168.1.20' })).json.error, 'local-only')
  // the draft moves after it was shown: a place, a signer, the title
  await d.hit('save', { body: { requestId: m.requestId, ...payloadOf(draftOf(shown)), title: 'Another price' } })
  const stale = await send(yes)
  assert.deepEqual([stale.code, stale.json.code, (await d.draft(m.requestId)).status], [409, 'changed', 'draft'])

  const now = await d.draft(m.requestId)
  const sent = await send({ approve: now.digest, confirm: true })
  assert.equal(sent.code, 200, JSON.stringify(sent.json))
  assert.deepEqual(sent.json.links.map((l) => l.signerId).sort(), now.signers.map((s) => s.id).sort())
  assert.ok(sent.json.links.every((l) => /^\/kybernos-db\/esign\/sign#t=[\w-]{43}$/.test(l.path)))
  assert.equal(d.row(m.recordId).status, 'sent')
  const line = JSON.parse(d.signatures.evidence().listAudit(m.requestId).find((l) => l.type === 'sent').data_json)
  assert.deepEqual([line.approved, line.by, line.content_sha256], [true, 'person', now.digest], 'the evidence keeps that it was approved, and what')
  assert.equal((await send({ approve: now.digest, confirm: true })).code, 409, 'once')
  assert.equal((await d.hit('save', { body: { requestId: m.requestId, title: 'late', signers: TWO, fields: [] } })).json.code, 'status', 'what was sent is no longer changed')
  // no other answer carries a link or a token
  const tokens = sent.json.links.map(tokenOf)
  for (const [path, query] of [['requests', ''], ['list', ''], ['status', '?requestId=' + m.requestId], ['verify', '?requestId=' + m.requestId]]) { const r = await d.hit(path, { query }); assert.equal(r.code, 200); for (const t of tokens) assert.equal(r.bytes.includes(t), false, path) }
  d.close()
})

await ok('a new link kills the one before; whoever signed never gets one', async () => {
  const d = desk()
  const m = await d.make({ signers: TWO })
  const r = await d.draft(m.requestId)
  const { links } = (await d.hit('send', { body: { requestId: m.requestId, approve: r.digest, confirm: true } })).json
  const [first, second] = links
  const next = (await d.hit('renew', { body: { requestId: m.requestId, signerId: first.signerId } })).json.links[0]
  assert.notEqual(tokenOf(next), tokenOf(first))
  assert.equal(d.signatures.signer.open(tokenOf(first)).code, 'invalid')
  assert.equal(d.signatures.signer.open(tokenOf(next)).ok, true)
  assert.equal((await d.signatures.signer.sign(tokenOf(next), SIGN)).ok, true)
  assert.equal((await d.hit('renew', { body: { requestId: m.requestId, signerId: first.signerId } })).code, 409)
  assert.equal(d.signatures.signer.open(tokenOf(next)).code, 'invalid', 'the spent token stays spent')
  assert.equal((await d.hit('renew', { body: { requestId: m.requestId, signerId: 'nobody' } })).code, 400)
  assert.equal((await d.hit('renew', { body: { requestId: m.requestId, signerId: second.signerId }, peer: '10.0.0.4' })).code, 403)
  assert.equal(d.signatures.evidence().listAudit(m.requestId).filter((l) => l.type === 'link-renewed').length, 1)
  assert.deepEqual(d.signatures.verify(m.requestId), { ok: true })
  d.close()
})

await ok('each signer gets the sealed copy with a key of their own, only once everybody has signed, and for thirty days', async () => {
  let t = Date.UTC(2026, 11, 23, 9)
  const d = desk({ now: () => t })
  const m = await d.make({ signers: TWO })
  const sent = d.signatures.send(m.requestId)
  const tokens = m.signers.map((s) => sent.tokens[s.id])
  const { signer } = d.signatures
  const a = await signer.sign(tokens[0], SIGN)
  assert.equal(a.completed, false)
  assert.notEqual(a.copy, tokens[0])
  const waiting = signer.copy(a.copy, { take: true })
  assert.deepEqual(waiting, { ok: true, ready: false, title: 'Quote 42' }, 'not before the others: no byte of it')
  const spent = signer.open(tokens[0])
  assert.equal(spent.code, 'invalid')
  // a copy key opens nothing else, and a signing token gives no copy
  for (const call of [signer.open(a.copy), signer.document(a.copy), await signer.sign(a.copy, SIGN), signer.decline(a.copy, {}), signer.copy(tokens[0]), signer.copy(tokens[1]), signer.copy(''), signer.copy('x')]) assert.deepEqual(call, spent)

  const b = await signer.sign(tokens[1], SIGN)
  assert.equal(b.completed, true)
  const sealed = d.signatures.sealed(m.requestId).bytes
  for (const key of [a.copy, b.copy]) { const c = signer.copy(key, { take: true, ip: '127.0.0.1' }); assert.ok(c.ready && c.bytes.equals(sealed)) }
  signer.copy(a.copy, { take: true })
  assert.equal(d.signatures.evidence().listAudit(m.requestId).filter((l) => l.type === 'copy-taken').length, 2, 'the first time of each signer is evidence')
  assert.equal(signer.open(tokens[0]).code, 'invalid', 'and the signing token is still spent')
  assert.deepEqual(d.signatures.verify(m.requestId), { ok: true })
  // over the surface: the same, as a download, and « not ready » says it without the document
  const handlers = Object.fromEntries(signHandlers(signer))
  assert.ok('/copy' in handlers && '/copy/file' in handlers)
  const got = await d.hit('sign/copy/file', { headers: { 'x-kybernos-signing-token': a.copy } })
  assert.ok(got.code === 200 && got.bytes.equals(sealed) && /attachment/.test(got.headers['content-disposition']))
  const raw = readFileSync(d.signatures.evidence().file, 'latin1')
  for (const key of [a.copy, b.copy]) assert.equal(raw.includes(key), false, 'only its hash is kept')
  t += COPY_TTL_MS
  assert.deepEqual(signer.copy(a.copy), spent)
  d.close()
})

await ok('no copy of a request that was declined or cancelled, nor of one whose evidence does not match', async () => {
  const d = desk()
  const go = async (end) => {
    const m = await d.make({ signers: TWO })
    const sent = d.signatures.send(m.requestId)
    const [a, b] = m.signers.map((s) => sent.tokens[s.id])
    const { copy } = await d.signatures.signer.sign(a, SIGN)
    await end(m.requestId, b)
    return d.signatures.signer.copy(copy, { take: true })
  }
  assert.equal((await go((id, b) => d.signatures.signer.decline(b, {}))).code, 'invalid')
  assert.equal((await go((id) => d.signatures.cancel(id))).code, 'invalid')
  const bad = await go(async (id, b) => { await d.signatures.signer.sign(b, SIGN); const f = d.signatures.evidence().finalPath(id); const bytes = readFileSync(f); bytes[200] ^= 1; writeFileSync(f, bytes) })
  assert.deepEqual([bad.ok, bad.code, bad.bytes], [false, 'evidence', undefined])
  const waiting = await d.make({ signers: TWO })
  const sent = d.signatures.send(waiting.requestId)
  const { copy } = await d.signatures.signer.sign(sent.tokens[waiting.signers[0].id], SIGN)
  assert.deepEqual((await d.hit('sign/copy/file', { headers: { 'x-kybernos-signing-token': copy } })).json, { ok: false, error: 'not-ready' })
  d.close()
})

await ok('the owner’s two downloads need the session, are never shown in this origin, and are the exact files', async () => {
  const d = desk()
  const m = await d.make({ title: 'Devis d’été / 2', signers: [TWO[0]] })
  const query = '?requestId=' + m.requestId
  for (const path of ['original', 'final', 'verify', 'requests', 'owner.mjs']) assert.equal((await d.hit(path, { query, headers: {} })).code, 401, path)
  const orig = await d.hit('original', { query })
  assert.ok(orig.code === 200 && orig.bytes.equals(PDF))
  assert.deepEqual([orig.headers['content-type'], orig.headers['content-security-policy'], orig.headers['content-disposition']], ['application/pdf', "default-src 'none'; sandbox", "attachment; filename*=UTF-8''" + encodeURIComponent('Devis d’été 2.pdf')])
  assert.equal((await d.hit('final', { query })).code, 409, 'no signed copy before everybody signed')
  const sent = d.signatures.send(m.requestId)
  await d.signatures.signer.sign(Object.values(sent.tokens)[0], SIGN)
  assert.ok((await d.hit('final', { query })).bytes.equals(d.signatures.sealed(m.requestId).bytes))
  assert.deepEqual((await d.hit('verify', { query })).json, { ok: true, intact: true })
  // a signer’s name changed in the evidence after sending is named
  const h = new DatabaseSync(d.signatures.evidence().file)
  h.exec("UPDATE signers SET name = 'Somebody Else'")
  h.close()
  assert.deepEqual((await d.hit('verify', { query })).json, { ok: true, intact: false, problem: 'signers' })
  assert.equal((await d.hit('final', { query })).code, 409)
  assert.equal((await d.hit('original', { query: '?requestId=nope' })).code, 404)
  assert.ok((await d.hit('owner.mjs')).bytes.equals(readFileSync(new URL('./esign/page/owner.mjs', import.meta.url))))
  d.close()
})

await ok('a PDF that already carries a digital signature or a time stamp is refused, whole; an empty signature box is not', async () => {
  const signed = async (dict, wrap = (doc, sig) => doc.context.register(sig)) => {
    const doc = await PDFDocument.load(PDF)
    const v = wrap(doc, doc.context.obj(dict))
    const field = doc.context.register(doc.context.obj({ FT: 'Sig', T: PDFString.of('Signature1'), ...(v === null ? {} : { V: v }) }))
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [field], SigFlags: v === null ? 0 : 3 }))
    return Buffer.from(await doc.save({ updateFieldAppearances: false }))
  }
  const SIG = { Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached', ByteRange: [0, 100, 200, 100], Contents: PDFHexString.of('00') }
  const d = desk()
  d.signatures.start()
  for (const [label, bytes] of [['a signature', await signed(SIG)], ['one written inside its field', await signed(SIG, (doc, sig) => sig)], ['a time stamp', await signed({ ...SIG, Type: 'DocTimeStamp', SubFilter: 'ETSI.RFC3161' })], ['one with no declared type', await signed({ ByteRange: [0, 1, 2, 3] })]]) {
    assert.equal((await openPdf(bytes)).code, 'already-signed', label)
    const r = await d.hit('create', { body: { document: bytes.toString('base64'), signers: TWO } })
    assert.deepEqual([r.code, r.json.code], [409, 'already-signed'], label)
  }
  assert.deepEqual([d.signatures.requests().requests, d.signatures.list().records], [[], []], 'nothing of it is kept')
  assert.equal((await openPdf(await signed({}, () => null))).ok, true, 'a box nobody signed yet')
  // one that got in before this check is still never stamped
  const store = openEvidence({ dir: join(root, 'old' + (n++)) })
  const r = store.createDraft({ document: await signed(SIG), signers: [{ name: 'A' }] })
  const token = Object.values(store.send(r.request.id).tokens)[0]
  assert.equal((await store.sign(token, SIGN)).code, 'document')
  store.close()
  d.close()
})

await ok('an evidence store made before this lot opens, keeps what it holds, and gains the copies', async () => {
  const dir = join(root, 'before' + (n++))
  let store = openEvidence({ dir })
  const r = store.createDraft({ document: PDF, signers: [{ name: 'A' }] })
  const token = Object.values(store.send(r.request.id).tokens)[0]
  store.close()
  const h = new DatabaseSync(join(dir, 'evidence.sqlite'))
  h.exec('DROP TABLE copies')
  h.close()
  store = openEvidence({ dir })
  assert.deepEqual(store.verify(r.request.id), { ok: true })
  const s = await store.sign(token, SIGN)
  assert.equal(store.copyFor(s.copy).ready, true)
  store.close()
})

// ---------------------------------------------------------------- the agent
const agentDesk = () => {
  const d = desk()
  const folder = join(root, 'chat' + (n++))
  mkdirSync(join(folder, 'docs'), { recursive: true })
  writeFileSync(join(folder, 'docs', 'quote.pdf'), PDF)
  const tools = Object.fromEntries(esignTools(d.signatures).map((t) => [t.name, t]))
  const exec = { agent: { session: { header: { cwd: folder } } } }
  return { ...d, folder, tools, exec }
}
await ok('Kaby prepares a draft and reads where requests stand; the first draft asks, then the person approves on their screen', async () => {
  const d = agentDesk()
  assert.deepEqual(Object.keys(d.tools), ESIGN_NAMES)
  assert.deepEqual(await d.tools.signature_status.execute({}), { ok: true, requests: [] })
  const card = esignGate(d.signatures, { name: 'signature_draft', arguments: {} })
  assert.equal(card.kind, 'ask')
  assert.ok(/copie de la base/.test(card.displayReason.fr) && /copy of the base/.test(card.displayReason.en))
  d.signatures.start()
  assert.equal(esignGate(d.signatures, { name: 'signature_draft', arguments: {} }), null)
  assert.equal(esignGate(d.signatures, { name: 'signature_status' }), null)
  const contact = d.db().create('contact', { name: 'Ana Contact', email: 'ana@example.com' }, 'test').record.id
  const r = await d.tools.signature_draft.execute({ path: 'docs/quote.pdf', title: 'Quote 42', signers: [{ contact }, { name: 'Sam Sample', email: 'sam@example.com' }], fields: [{ signer: 0, kind: 'signature', ...BOX }] }, d.exec)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual([r.request.status, r.request.signers], ['draft', [{ name: 'Ana Contact', signed: false }, { name: 'Sam Sample', signed: false }]])
  const kept = await d.draft(r.request.id)
  assert.equal(kept.signers[0].email, 'ana@example.com', 'the host read the contact')
  assert.equal(JSON.stringify(r).includes('ana@example.com'), false, 'the agent is not handed the e-mail of a contact')
  assert.match(d.tools.signature_draft.output.render({}, r)[0].text, /only they can send it/)

  const sent = d.signatures.send(r.request.id)
  const secrets = Object.values(sent.tokens)
  const one = await d.signatures.signer.sign(secrets[0], { ...SIGN, ip: '127.0.0.1' })
  const status = await d.tools.signature_status.execute({ id: r.request.id })
  assert.deepEqual(status.requests[0].signers.map((s) => s.signed).sort(), [false, true])
  const said = JSON.stringify([status, await d.tools.signature_status.execute({}), d.tools.signature_status.output.render({}, status)])
  for (const hidden of [...secrets, one.copy, 'example.com', 'esign/sign', '127.0.0.1', 'typed', 'digest']) assert.equal(said.includes(hidden), false, hidden)
  d.close()
})

await ok('Kaby reads a document in the chat’s folder and nowhere else', async () => {
  const d = agentDesk()
  d.signatures.start()
  const outside = join(root, 'private.pdf')
  writeFileSync(outside, PDF)
  symlinkSync(outside, join(d.folder, 'shortcut.pdf'))
  const ask = async (path, exec = d.exec) => (await d.tools.signature_draft.execute({ path, signers: [{ name: 'A' }] }, exec)).error
  assert.deepEqual([await ask('../private.pdf'), await ask(outside), await ask('shortcut.pdf'), await ask('missing.pdf'), await ask('docs'), await ask(''), await ask('docs/quote.pdf', {}), await ask('.')], ['outside', 'outside', 'outside', 'path', 'path', 'path', 'no_folder', 'outside'])
  assert.equal((await d.tools.signature_draft.execute({ path: 'docs/quote.pdf', signers: [] }, d.exec)).error, 'signers')
  assert.equal(await ask(join(d.folder, 'docs', 'quote.pdf')), undefined)
  assert.equal(d.signatures.requests().requests.length, 1)
  d.close()
})

await ok('no tool of this bundle sends, renews, opens, signs or hands over a link', () => {
  const names = []
  const ctx = { get: (s) => (s === 'tools' ? { register: (t) => { names.push(t); return () => {} } } : undefined), effect () {}, inject () {}, on () {} }
  const log = console.log
  console.log = () => {}
  try { apply(ctx, { home: join(root, 'home' + (n++)) }) } finally { console.log = log }
  assert.deepEqual(names.map((t) => t.name).filter((x) => /sign/.test(x)), ESIGN_NAMES)
  for (const t of names.filter((x) => ESIGN_NAMES.includes(x.name))) for (const key of ['send', 'token', 'link', 'approve', 'signature', 'consent']) assert.equal(key in t.parameters.properties, false, t.name + ' ' + key)
  const source = readFileSync(new URL('./agent/esign-tools.mjs', import.meta.url), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
  assert.deepEqual([...new Set([...source.matchAll(/signatures\.(\w+)/g)].map((m) => m[1]))].sort(), ['create', 'request', 'requests', 'started'], 'the only calls an agent’s tools make')
})

// ---------------------------------------------------------------- the page's own arithmetic
await ok('a place stays inside its page, and a draft goes to the host and back unchanged', () => {
  assert.deepEqual(within({ x: 95, y: -4, w: 30, h: 7 }), { x: 70, y: 0, w: 30, h: 7 })
  assert.deepEqual(within({ x: 0, y: 0, w: 400, h: 0 }), { x: 0, y: 0, w: 100, h: 1.6 })
  const r = { title: 'T', signers: [{ id: 'a', contactId: null, name: 'A', email: null }], fields: [{ id: 'f', signerId: 'a', ...BOX, kind: 'text' }, { id: 'g', signerId: null, ...BOX, kind: 'date' }] }
  assert.deepEqual(payloadOf(draftOf(r)), { title: 'T', signers: [{ id: 'a', name: 'A', email: '' }], fields: [{ signerIndex: 0, kind: 'text', ...BOX }, { kind: 'date', ...BOX }] })
})

console.log('\nkybernos-db esign owner: ' + count + ' checks passed')
process.exit(0)

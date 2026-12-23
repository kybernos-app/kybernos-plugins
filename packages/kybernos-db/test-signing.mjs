// kybernos-db esign lot 3: the rules of a signature, the stamped PDF and its certificate, and the token-only surface over a real HTTP server on the loopback. Every document, name and
// signature is invented and made in memory (lib-esign-test.mjs); the PDF is read back with the vendored pdf.js, the reader the signing page uses.
//
//   node packages/kybernos-db/test-signing.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeService } from './agent/service.mjs'
import { pathsOf } from './modules/host.mjs'
import { openEvidence } from './esign/index.mjs'
import { placeInk, readSignature } from './esign/ink.mjs'
import { signedName } from './esign/mirror.mjs'
import { openForSigning } from './esign/pdf.mjs'
import { makeSignatures } from './esign/service.mjs'
import { ASSETS, LIMITS, SIGN_ROUTE, SUBMIT_MAX, TOKEN_HEADER, fromThisComputer, makeLimiter, mountSigningRoutes, signingPath } from './esign/sign-routes.mjs'
import { DRAWN, TYPED, fixturePdf } from './lib-esign-test.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-signing-'))
let n = 0
const PDF = await fixturePdf()
const SIGN = { signature: TYPED, consent: true }

// ---- reading a PDF back
const pdfjs = await import('./vendor/pdf.min.mjs')
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href
const readPdf = (bytes) => pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, isEvalSupported: false }).promise
/** The texts of a page with where each starts, in percent of the page as it is seen. */
const textsOf = async (pdf, number) => {
  const page = await pdf.getPage(number)
  const view = page.getViewport({ scale: 1 })
  return (await page.getTextContent()).items.filter((i) => i.str.trim() !== '').map((i) => { const [x, y] = view.convertToViewportPoint(i.transform[4], i.transform[5]); return { text: i.str, x: x / view.width * 100, y: y / view.height * 100 } })
}
const wordsOf = async (pdf, number) => (await textsOf(pdf, number)).map((t) => t.text).join(' ')

// ---- a request, sent
const evidence = (ports) => openEvidence({ dir: join(root, 'e' + (n++)), ports })
const draft = (store, { document = PDF, signers = [{ name: 'Dana Example', email: 'dana@example.com' }], fields = [], title = 'Quote 42' } = {}) => { const r = store.createDraft({ document, title, signers, fields }); assert.ok(r.ok, JSON.stringify(r)); return r }
const sent = (store, options) => { const r = draft(store, options); const s = store.send(r.request.id); return { id: r.request.id, tokens: r.signers.map((x) => s.tokens[x.id]) } }
const BOX = { x: 10, y: 70, w: 40, h: 6 }

// ---------------------------------------------------------------- the rules of a signature
await ok('a signature is a typed name or a real drawing, bounded, and nothing else', () => {
  assert.deepEqual(readSignature({ mode: 'typed', text: '  Dana\n Example ', extra: 1 }), { mode: 'typed', text: 'Dana Example' })
  assert.deepEqual(readSignature(DRAWN), DRAWN)
  for (const bad of [null, 'x', [], {}, { mode: 'typed', text: ' ' }, { mode: 'typed', text: 'a'.repeat(81) }, { mode: 'image', data: 'x' }, { mode: 'drawn', ratio: 2.5, strokes: [] }, { ...DRAWN, ratio: 0 },
    { ...DRAWN, ratio: NaN }, { ...DRAWN, strokes: [[0.1, 0.2, 0.3]] }, { ...DRAWN, strokes: [[0.1, 1.2, 0.3, 0.4]] }, { ...DRAWN, strokes: [['0', 0.2, 0.3, 0.4]] }, { ...DRAWN, strokes: [[0.5, 0.5]] },
    { ...DRAWN, strokes: Array.from({ length: 201 }, () => [0, 0, 1, 1]) }, { ...DRAWN, strokes: [Array.from({ length: 8002 }, (_, i) => i % 2)] }]) assert.equal(readSignature(bad), null, JSON.stringify(bad).slice(0, 80))
  const placed = placeInk(DRAWN, 120, 40).flat()
  placed.forEach((v, i) => assert.ok(v >= 0 && v <= (i % 2 === 0 ? 120 : 40), 'the ink stays in its box'))
})

// ---------------------------------------------------------------- stamping
await ok('each value is stamped where the reader sees its box, on a page turned any way and on a cropped one', async () => {
  for (const shape of [{}, { rotate: 90 }, { rotate: 180 }, { rotate: 270 }, { crop: [40, 60, 400, 600] }, { rotate: 90, crop: [40, 60, 400, 600] }]) {
    const store = evidence()
    const { id, tokens } = sent(store, { document: await fixturePdf({ pages: 2, ...shape }), fields: [{ signerIndex: 0, kind: 'text', page: 2, x: 10, y: 20, w: 40, h: 5 }, { signerIndex: 0, kind: 'signature', page: 2, x: 55, y: 80, w: 35, h: 8 }, { signerIndex: 0, kind: 'date', page: 2, x: 10, y: 80, w: 25, h: 5 }] })
    const field = store.view(tokens[0]).request.fields.find((f) => f.kind === 'text')
    const r = await store.sign(tokens[0], { ...SIGN, values: { [field.id]: 'Agreed as is' } })
    assert.ok(r.ok && r.completed, JSON.stringify([shape, r.code]))
    const pdf = await readPdf(readFileSync(store.finalPath(id)))
    assert.equal(pdf.numPages, 3, 'the two pages and the certificate')
    const texts = await textsOf(pdf, 2)
    const at = (text, box) => { const t = texts.find((x) => x.text === text); assert.ok(t !== undefined && t.x >= box.x && t.x <= box.x + box.w && t.y >= box.y && t.y <= box.y + box.h, text + ' ' + JSON.stringify([shape, t])) }
    at('Agreed as is', { x: 10, y: 20, w: 40, h: 5 })
    at('Dana Example', { x: 55, y: 80, w: 35, h: 8 })
    at(store.rawRequest(id).completed_at.slice(0, 10), { x: 10, y: 80, w: 25, h: 5 })
    assert.equal((await wordsOf(pdf, 1)).includes('Agreed as is'), false)
    assert.deepEqual(store.verify(id), { ok: true })
    store.close()
  }
})

await ok('the certificate names the signers, times, address, document hash, last audit line and whose key it is, in both languages, and carries the exact record', async () => {
  const store = evidence()
  const { id, tokens } = sent(store, { title: 'Devis Łódź 東京', signers: [{ name: 'Dana Example', email: 'dana@example.com' }, { name: '東京 太郎', email: 'taro@example.com' }], fields: [{ signerIndex: 0, kind: 'signature', page: 1, ...BOX }] })
  assert.equal((await store.sign(tokens[0], { signature: DRAWN, consent: true, lang: 'fr', ip: '127.0.0.1', userAgent: 'Sample Browser' })).completed, false)
  assert.equal((await store.sign(tokens[1], { signature: DRAWN, consent: true, ip: '127.0.0.1' })).completed, true)
  const pdf = await readPdf(readFileSync(store.finalPath(id)))
  let words = ''
  for (let p = 2; p <= pdf.numPages; p += 1) words += ' ' + await wordsOf(pdf, p)
  const raw = store.rawRequest(id)
  const sealedLine = store.listAudit(id).find((l) => l.type === 'all-signed')
  for (const part of ['Signature certificate', 'Certificat de signature', raw.doc_sha256, sealedLine.hash, 'Dana Example', 'dana@example.com', 'taro@example.com', raw.completed_at, '127.0.0.1', 'Sample Browser', 'not to a certification authority', 'pas à une autorité de certification', 'simple electronic signature']) assert.ok(words.includes(part), 'missing on the certificate: ' + part)
  assert.equal(/qualified|advanced|qualifiée|avancée/i.test(words), false, 'no claim above a simple signature')
  const attached = Object.values(await pdf.getAttachments())[0]
  const cert = JSON.parse(Buffer.from(attached.content).toString('utf8'))
  assert.equal(cert.title, 'Devis Łódź 東京')
  assert.deepEqual(cert.signers.map((s) => s.name), ['Dana Example', '東京 太郎'], 'a name the page cannot print stands exactly in the record')
  assert.deepEqual(cert.signers[0].signature, DRAWN)
  assert.ok(/^J’ai lu/.test(cert.signers[0].consent) && /^I have read/.test(cert.signers[1].consent), 'the consent kept is the one each signer read')
  assert.equal(cert.last_audit_hash, sealedLine.hash)
  for (const t of tokens) assert.equal(Buffer.from(readFileSync(store.finalPath(id))).includes(t) || JSON.stringify(cert).includes(t), false)
  store.close()
})

await ok('many signers make as many certificate pages as they need', async () => {
  const store = evidence()
  const { id, tokens } = sent(store, { signers: Array.from({ length: 9 }, (_, i) => ({ name: 'Signer ' + i, email: 's' + i + '@example.com' })) })
  for (const t of tokens) assert.ok((await store.sign(t, { ...SIGN, userAgent: 'x'.repeat(300) })).ok)
  const pdf = await readPdf(readFileSync(store.finalPath(id)))
  assert.ok(pdf.numPages >= 4)
  for (let p = 2; p <= pdf.numPages; p += 1) for (const t of await textsOf(pdf, p)) assert.ok(t.y > 0 && t.y < 97 && t.x > 0 && t.x < 97, 'inside the page: ' + t.text)
  store.close()
})

// ---------------------------------------------------------------- refusals change nothing
await ok('no consent, no signature, an empty, foreign, unprintable or overlong value: refused by name, nothing written, the link still good', async () => {
  const store = evidence()
  const { id, tokens: [token, other] } = sent(store, { signers: [{ name: 'A' }, { name: 'B' }], fields: [{ signerIndex: 0, kind: 'text', page: 1, x: 10, y: 20, w: 10, h: 3 }, { signerIndex: 1, kind: 'text', page: 1, ...BOX }, { signerIndex: 0, kind: 'date', page: 1, x: 1, y: 1, w: 1, h: 1 }] })
  const [mine] = store.view(token).request.fields.filter((f) => f.kind === 'text')
  const [theirs] = store.view(other).request.fields
  assert.notEqual(mine.id, theirs.id)
  const lines = store.listAudit(id).length
  const events = store.pendingEvents().length
  const said = async (input) => { const r = await store.sign(token, { ...SIGN, values: { [mine.id]: 'yes' }, ...input }); return [r.ok, r.code, r.fields] }
  assert.deepEqual(await said({ consent: false }), [false, 'consent', undefined])
  assert.deepEqual(await said({ consent: 'true' }), [false, 'consent', undefined])
  assert.deepEqual(await said({ signature: null }), [false, 'signature', undefined])
  assert.deepEqual(await said({ values: {} }), [false, 'values', [mine.id]])
  assert.deepEqual(await said({ values: { [mine.id]: 'yes', [theirs.id]: 'forged' } }), [false, 'values', undefined])
  assert.deepEqual(await said({ values: { [mine.id]: '東京' } }), [false, 'characters', [mine.id]])
  assert.deepEqual(await said({ values: { [mine.id]: 'far too long for a box that small, by any measure' } }), [false, 'too-long', [mine.id]])
  assert.deepEqual(await said({ signature: { mode: 'typed', text: '東京' } }).then((r) => r.slice(0, 2)), [false, 'characters'])
  assert.deepEqual([store.listAudit(id).length, store.pendingEvents().length, store.getRequest(id).status], [lines, events, 'viewed'])
  assert.deepEqual(await said({}), [true, undefined, undefined], 'the same link then signs')
  store.close()
})

await ok('a tampered original or journal is never signed, and a value changed after signing is named by verify', async () => {
  const store = evidence()
  const a = sent(store, {})
  writeFileSync(store.originalPath(a.id), await fixturePdf({ pages: 2 }))
  assert.equal(store.documentFor(a.tokens[0]).code, 'evidence')
  assert.equal((await store.sign(a.tokens[0], SIGN)).code, 'evidence')

  const b = sent(store, { signers: [{ name: 'A' }, { name: 'B' }], fields: [{ signerIndex: 0, kind: 'text', page: 1, ...BOX }] })
  const [f] = store.view(b.tokens[0]).request.fields
  assert.ok((await store.sign(b.tokens[0], { ...SIGN, values: { [f.id]: '1 500' } })).ok)
  const h = new DatabaseSync(store.file)
  h.prepare('UPDATE fields SET value = ? WHERE id = ?').run('9 500', f.id)
  assert.equal(store.verify(b.id).problem, 'fields')
  assert.equal((await store.sign(b.tokens[1], SIGN)).code, 'evidence', 'the last signer does not seal over a changed value')
  h.prepare('UPDATE fields SET value = ? WHERE id = ?').run('1 500', f.id)
  h.close()
  assert.equal((await store.sign(b.tokens[1], SIGN)).completed, true)
  store.close()
})

await ok('two signers at the same moment, a double click, and a cancel during the stamping: one seal, one completed event, nothing half done', async () => {
  const store = evidence()
  const both = sent(store, { signers: [{ name: 'A' }, { name: 'B' }] })
  const r = await Promise.all(both.tokens.map((t) => store.sign(t, SIGN)))
  assert.deepEqual(r.map((x) => x.ok), [true, true])
  assert.equal(r.filter((x) => x.completed).length, 1)
  assert.deepEqual(store.verify(both.id), { ok: true })

  const twice = sent(store, {})
  const d = await Promise.all([store.sign(twice.tokens[0], SIGN), store.sign(twice.tokens[0], SIGN)])
  assert.deepEqual(d.map((x) => x.code ?? 'signed').sort(), ['invalid', 'signed'])
  assert.deepEqual(store.verify(twice.id), { ok: true })

  const late = sent(store, {})
  const going = store.sign(late.tokens[0], SIGN)
  assert.equal(store.cancel(late.id).ok, true)
  assert.equal((await going).code, 'invalid')
  assert.equal(store.getRequest(late.id).status, 'cancelled')
  assert.throws(() => readFileSync(store.finalPath(late.id)), 'no sealed copy of a cancelled request')
  assert.equal(store.pendingEvents().filter((e) => e.type === 'signature.completed').length, 2)
  store.close()
})

await ok('a signer sees their own part only: no other signer, no address, no id of the request; what is already filled is shown', async () => {
  const store = evidence()
  const { id, tokens } = sent(store, { signers: [{ name: 'Dana Example', email: 'dana@example.com' }, { name: 'Sam Sample', email: 'sam@example.com' }], fields: [{ signerIndex: 0, kind: 'signature', page: 1, ...BOX }, { signerIndex: 1, kind: 'signature', page: 1, ...BOX, x: 55 }, { kind: 'text', page: 1, x: 10, y: 50, w: 40, h: 4 }] })
  const first = store.view(tokens[0]).request
  assert.deepEqual(first.fields.map((f) => f.kind).sort(), ['signature', 'text'])
  const said = JSON.stringify(first)
  for (const hidden of ['Sam', 'example.com', id, tokens[0]]) assert.equal(said.includes(hidden), false, hidden)
  const free = first.fields.find((f) => f.kind === 'text')
  assert.ok((await store.sign(tokens[0], { ...SIGN, values: { [free.id]: 'Blue paint' } })).ok)
  const second = store.view(tokens[1]).request
  assert.deepEqual(second.fields.map((f) => f.kind), ['signature'], 'a field anyone may fill belongs to who filled it')
  assert.deepEqual(second.filled.map((f) => f.kind).sort(), ['signature', 'text'])
  assert.equal(store.listAudit(id).filter((l) => l.type === 'viewed').length, 2, 'each signer’s first opening is evidence')
  store.close()
})

await ok('a document that cannot be stamped is said before anybody signs; the name of a signed copy is safe', async () => {
  assert.equal(await openForSigning(Buffer.from('%PDF-1.4\n%%EOF')), null)
  assert.equal(await openForSigning(Buffer.from('not a pdf')), null)
  assert.equal(signedName('../a/b: "quote".pdf'), '.. a b quote (signed).pdf')
  assert.equal(signedName(null), 'document (signed).pdf')
})

// ---------------------------------------------------------------- the surface, over a real server
const logged = []
const realLog = console.log
const quiet = async (fn) => { for (const k of ['log', 'warn', 'error', 'info']) console[k] = (...a) => logged.push(a.map(String).join(' ')); try { return await fn() } finally { for (const k of ['log', 'warn', 'error', 'info']) console[k] = realLog } }
async function surface (options = {}) {
  const service = makeService({ dir: join(root, 'w' + (n++), 'kybernos-db', 'dbs') })
  const signatures = makeSignatures({ service, paths: pathsOf(service.dir), log: (t) => logged.push(t), ...options.make })
  const routes = new Map()
  mountSigningRoutes({ register: (r) => { routes.set(r.path, r); return () => routes.delete(r.path) } }, signatures, { log: (t) => logged.push(t), ...options.mount })
  const server = createServer((req, res) => { const r = routes.get(new URL(req.url, 'http://x').pathname); if (r === undefined) { res.writeHead(404); res.end(); return } r.handler(req, res) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const host = '127.0.0.1:' + port
  const hit = (suffix, { method = 'GET', token, body, headers = {}, raw } = {}) => new Promise((resolve, reject) => {
    const data = raw !== undefined ? raw : body === undefined ? null : JSON.stringify(body)
    const req = httpRequest({ host: '127.0.0.1', port, path: SIGN_ROUTE + suffix, method, headers: { host, ...(method === 'POST' ? { origin: 'http://' + host, 'content-type': 'application/json' } : {}), ...(token === undefined ? {} : { [TOKEN_HEADER]: token }), ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => { const bytes = Buffer.concat(chunks); let json = null; try { json = JSON.parse(bytes.toString('utf8')) } catch (e) { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, bytes, text: bytes.toString('utf8'), json }) })
    })
    req.on('error', (e) => (e.code === 'EPIPE' || e.code === 'ECONNRESET' ? resolve({ status: 0 }) : reject(e)))
    if (data !== null) req.write(data)
    req.end()
  })
  const make = async (input = {}) => { const r = await signatures.create({ document: PDF, title: 'Quote 42', signers: [{ name: 'Dana Example', email: 'dana@example.com' }], fields: [{ signerIndex: 0, kind: 'signature', page: 1, ...BOX }], ...input }); assert.ok(r.ok, JSON.stringify(r)); const s = signatures.send(r.requestId, input.send); return { ...r, tokens: r.signers.map((x) => s.tokens[x.id]) } }
  const row = (id) => signatures.list().records.find((x) => x.id === id).values
  return { signatures, service, routes, hit, make, row, port, host, close: () => { server.close(); signatures.close(); service.close() } }
}
const POST = (token, body = {}) => ({ method: 'POST', token, body })

await ok('open, read, sign through the surface: the evidence checks and the row says « signed » with the sealed copy, with no step by the owner', () => quiet(async () => {
  const s = await surface()
  const r = await s.make()
  const opened = await s.hit('/open', POST(r.tokens[0]))
  assert.equal(opened.status, 200, opened.text)
  assert.deepEqual(Object.keys(opened.json.request).sort(), ['expiresAt', 'fields', 'filled', 'signer', 'status', 'title'])
  assert.ok(opened.json.consent.en && opened.json.consent.fr)
  assert.equal(s.row(r.recordId).status, 'viewed')
  const doc = await s.hit('/document', { token: r.tokens[0] })
  assert.ok(doc.status === 200 && doc.bytes.equals(PDF) && doc.headers['content-type'] === 'application/pdf')
  const done = await s.hit('/submit', POST(r.tokens[0], { signature: DRAWN, values: {}, consent: true, lang: 'fr' }))
  assert.deepEqual([Object.keys(done.json).sort(), done.json.completed], [['completed', 'copy', 'ok'], true])
  assert.deepEqual(s.signatures.verify(r.requestId), { ok: true })
  const row = s.row(r.recordId)
  assert.equal(row.status, 'completed')
  assert.equal(row.signed_document[0].hash, s.signatures.evidence().rawRequest(r.requestId).final_sha256)
  const line = s.signatures.evidence().listAudit(r.requestId).find((l) => l.type === 'signed')
  assert.equal(line.ip, '127.0.0.1')
  s.close()
}))

await ok('declining through the surface: the row says « declined », the link is dead, the reason is evidence', () => quiet(async () => {
  const s = await surface()
  const r = await s.make({ signers: [{ name: 'A' }, { name: 'B' }] })
  assert.deepEqual((await s.hit('/decline', POST(r.tokens[0], { reason: ' Too\u0000 dear ' + 'x'.repeat(900) }))).json, { ok: true })
  assert.equal(s.row(r.recordId).status, 'declined')
  const said = JSON.parse(s.signatures.evidence().listAudit(r.requestId).at(-1).data_json).reason
  assert.ok(said.startsWith('Too dear') || said.startsWith('Too  dear'))
  assert.ok(said.length <= 500)
  for (const t of r.tokens) assert.equal((await s.hit('/open', POST(t))).status, 404, 'no link of a declined request opens')
  s.close()
}))

await ok('unknown, malformed, missing, expired, used and cancelled tokens get one answer, to the byte, on every call', () => quiet(async () => {
  let t = Date.now()
  const s = await surface({ make: { ports: { now: () => t } }, mount: { limits: { calls: 1e6, refused: 1e6, submit: 1e6 } } })
  s.signatures.start()
  const expired = await s.make({ send: { expiresInMs: 1000 } })
  const used = await s.make()
  const cancelled = await s.make()
  assert.ok((await s.hit('/submit', POST(used.tokens[0], { signature: TYPED, consent: true }))).json.ok)
  s.signatures.cancel(cancelled.requestId)
  t += 5000
  const seen = new Set()
  for (const token of ['A'.repeat(43), 'short', '', undefined, 'A'.repeat(5000), expired.tokens[0], used.tokens[0], cancelled.tokens[0]]) {
    for (const [suffix, options] of [['/open', POST(token)], ['/document', { token }], ['/submit', POST(token, { signature: TYPED, consent: true })], ['/submit', POST(token, {})], ['/decline', POST(token)], ['/copy', { token }], ['/copy/file', { token }]]) {
      const r = await s.hit(suffix, options)
      const { date, ...headers } = r.headers
      seen.add(JSON.stringify([r.status, headers, r.text]))
    }
  }
  assert.equal(seen.size, 1, [...seen].join('\n'))
  assert.ok([...seen][0].startsWith('[404,'))
  s.close()
}))

await ok('only this computer’s own browser gets in: a foreign Host, a trusted public Host, the phone link, a proxy, another site’s Origin and a wrong method are refused', () => quiet(async () => {
  const s = await surface()
  const { tokens: [token] } = await s.make()
  globalThis[Symbol.for('kybernos.trustedAuthority')] = () => true // an instance opened to a public name: this lot stays local all the same
  try {
    for (const suffix of s.routes.keys()) {
      for (const headers of [{ host: 'evil.example' }, { host: '127.0.0.1:1' }, { host: 'dsh.example.com', origin: 'http://dsh.example.com' }, { 'x-kybernos-tunnel': '1' }, { 'x-forwarded-for': '203.0.113.7' }]) {
        for (const method of ['GET', 'POST']) assert.equal((await s.hit(suffix.slice(SIGN_ROUTE.length), { method, token, headers, ...(method === 'POST' ? { body: {} } : {}) })).status, 403, suffix)
      }
    }
  } finally { delete globalThis[Symbol.for('kybernos.trustedAuthority')] }
  for (const origin of ['http://evil.example', 'null', 'https://' + s.host, '']) assert.equal((await s.hit('/open', { ...POST(token), headers: { origin } })).status, 403, origin)
  assert.equal((await s.hit('/open', { token })).status, 405)
  assert.equal((await s.hit('/document', POST(token))).status, 405)
  assert.equal((await s.hit('', { method: 'DELETE' })).status, 405)
  const peer = (remoteAddress) => fromThisComputer({ headers: { host: '127.0.0.1:80' }, socket: { localPort: 80, remoteAddress } })
  assert.deepEqual([peer('127.0.0.1'), peer('::1'), peer('::ffff:127.0.0.1'), peer('192.168.1.20'), peer(undefined)], [true, true, true, false, false])
  assert.equal(fromThisComputer({ headers: {} }), false)
  s.close()
}))

await ok('bodies are capped and shaped: too large, not JSON, not an object, another type', () => quiet(async () => {
  const s = await surface()
  const { tokens: [token] } = await s.make()
  const big = JSON.stringify({ x: 'a'.repeat(SUBMIT_MAX) })
  assert.equal((await s.hit('/submit', { method: 'POST', token, raw: big, headers: { 'content-length': String(big.length) } })).status, 413, 'announced')
  assert.ok([413, 0].includes((await s.hit('/submit', { method: 'POST', token, raw: big, headers: { 'transfer-encoding': 'chunked' } })).status), 'not announced')
  assert.equal((await s.hit('/decline', { method: 'POST', token, raw: JSON.stringify({ reason: 'a'.repeat(5000) }), headers: { 'content-length': '5013' } })).status, 413)
  assert.equal((await s.hit('/submit', { method: 'POST', token, raw: '{' })).status, 400)
  assert.equal((await s.hit('/submit', { method: 'POST', token, raw: '[]' })).status, 400)
  assert.equal((await s.hit('/submit', { method: 'POST', token, raw: '{}', headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await s.hit('/open', POST(token))).status, 200, 'none of that used the link')
  s.close()
}))

await ok('the limits: refused tokens, calls and signatures each stop at theirs, say when to come back, and open again after a minute', () => quiet(async () => {
  let t = 0
  const limiter = makeLimiter({ now: () => t })
  const s = await surface({ mount: { limiter } })
  const { tokens: [token] } = await s.make()
  for (let i = 0; i < LIMITS.refused; i += 1) assert.equal((await s.hit('/open', POST('B'.repeat(43)))).status, 404)
  const stopped = await s.hit('/open', POST('B'.repeat(43)))
  assert.deepEqual([stopped.status, stopped.headers['retry-after'], stopped.json], [429, '60', { ok: false, error: 'slow-down' }])
  assert.equal((await s.hit('/open', POST(token))).text, stopped.text, 'a good link gets the same answer: a 429 says nothing about a token')
  t = 60001
  assert.equal((await s.hit('/open', POST(token))).status, 200)
  for (let i = 0; i < LIMITS.submit; i += 1) assert.equal((await s.hit('/submit', POST(token, {}))).json.error, 'consent')
  assert.equal((await s.hit('/submit', POST(token, { signature: TYPED, consent: true }))).status, 429)
  t = 120002
  let last = 200
  for (let i = 0; i <= LIMITS.calls && last === 200; i += 1) last = (await s.hit('/document', { token })).status
  assert.equal(last, 429)
  for (let i = 0; i < 5000; i += 1) limiter.take('calls', 'address ' + i, 10)
  assert.ok(limiter.size <= 1000, 'the counters cannot fill the memory')
  s.close()
}))

await ok('the page and its files: a closed policy, no inline code, no other host, only the named files', () => quiet(async () => {
  const s = await surface()
  const page = await s.hit('')
  const csp = page.headers['content-security-policy']
  for (const part of ["default-src 'none'", "script-src 'self'", "frame-ancestors 'none'", "form-action 'none'", "connect-src 'self'"]) assert.ok(csp.includes(part), part)
  assert.equal(/unsafe/.test(csp), false)
  assert.deepEqual([page.headers['referrer-policy'], page.headers['cache-control'], page.headers['x-frame-options'], page.headers['x-content-type-options']], ['no-referrer', 'no-store', 'DENY', 'nosniff'])
  assert.equal(/<script(?![^>]* src=)|<style| style=| on[a-z]+=|https?:\/\//i.test(page.text), false)
  for (const name of Object.keys(ASSETS)) { const r = await s.hit('/' + name); assert.equal(r.status, 200, name); assert.ok(r.bytes.equals(readFileSync(ASSETS[name][0])), name) }
  assert.equal([...s.routes.values()].every((r) => r.kind === 'exact' && r.auth === 'anonymous'), true)
  assert.deepEqual([...s.routes.keys()].sort(), ['', '/open', '/document', '/submit', '/decline', '/copy', '/copy/file',...Object.keys(ASSETS).map((a) => '/' + a)].map((x) => SIGN_ROUTE + x).sort())
  const app = readFileSync(ASSETS['app.mjs'][0], 'utf8')
  assert.equal(/localStorage|sessionStorage|document\.cookie|innerHTML|console\.|https?:/.test(app), false, 'the page stores nothing, writes no markup, logs nothing, names no other host')
  s.close()
}))

await ok('the two languages of the page say the same things', () => {
  const app = readFileSync(ASSETS['app.mjs'][0], 'utf8')
  const words = new Function('return ' + /const WORDS = (\{[\s\S]*?\n\})\n/.exec(app)[1])()
  assert.deepEqual(Object.keys(words.fr).sort(), Object.keys(words.en).sort())
  for (const k of Object.keys(words.en)) assert.equal(typeof words.fr[k], typeof words.en[k], k)
  const used = new Set([...app.matchAll(/\bw\('([A-Za-z]+)'\)/g)].map((m) => m[1]))
  for (const k of used) assert.ok(k in words.en, k)
})

await ok('a token is in the link after the #, and in no log, no answer and no file of the evidence', () => quiet(async () => {
  const s = await surface()
  const r = await s.make({ signers: [{ name: 'A' }, { name: 'B' }] })
  const [token] = r.tokens
  assert.equal(signingPath(token), SIGN_ROUTE + '#t=' + token)
  assert.equal(new URL(signingPath(token), 'http://127.0.0.1').pathname.includes(token), false)
  const answers = []
  for (const [suffix, options] of [['', {}], ['/open', POST(token)], ['/document', { token }], ['/submit', POST(token, {})], ['/submit', POST(token, { signature: TYPED, consent: true })], ['/open', POST(token)]]) { const a = await s.hit(suffix, options); answers.push(a.text + JSON.stringify(a.headers)) }
  // a store that breaks in the middle of a call: the failure is logged by its name only
  const h = new DatabaseSync(s.signatures.evidence().file)
  h.exec("CREATE TRIGGER boom BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT, 'boom'); END")
  const broken = await s.hit('/open', POST(r.tokens[1]))
  h.close()
  assert.deepEqual([broken.status, broken.json], [500, { ok: false, error: 'failed' }])
  answers.push(JSON.stringify(s.signatures.status(r.requestId)), JSON.stringify(s.signatures.list()), JSON.stringify(s.signatures.evidence().pendingEvents()), JSON.stringify(s.signatures.evidence().listAudit(r.requestId)), readFileSync(s.signatures.evidence().file, 'latin1'))
  assert.ok(logged.some((l) => l.includes('signing page:')), 'the failure was logged')
  for (const t of r.tokens) for (const text of [...logged, ...answers]) assert.equal(text.includes(t), false)
  s.close()
}))

console.log('\nkybernos-db signing: ' + count + ' checks passed')
process.exit(0)

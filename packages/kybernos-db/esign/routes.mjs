// kybernos-db — the person-facing routes of the e-signature (lot 2). A narrow surface: create a request, read where one stands, cancel one, list them.
//
//   POST /kybernos-db/esign/create   { title?, document (base64 of the PDF), signers: [{ contactId?, name?, email? }], fields?: [{ signerIndex?, kind, page, x, y, w, h }], lang? }
//   GET  /kybernos-db/esign/status?requestId=   where a request stands (no token)
//   GET  /kybernos-db/esign/list                the mirror rows the person reads (no token)
//   POST /kybernos-db/esign/cancel   { requestId, reason? }
//
// and, for the owner's screen (lot 4, page/owner.mjs):
//
//   GET  /kybernos-db/esign/requests            the requests, read from the evidence (never a token, never a drawing), and whether the module is on
//   POST /kybernos-db/esign/start    { lang? }  turn the module on in the business base
//   POST /kybernos-db/esign/save     { requestId, title, signers, fields }   change a draft; the answer has the `digest` of what it is now
//   POST /kybernos-db/esign/send     { requestId, approve, confirm: true }   the person's approval: `approve` is the digest of what they were shown, and anything else is refused.
//                                    Answers one local link per signer, the only time they are seen
//   POST /kybernos-db/esign/renew    { requestId, signerId }                 a new link for a signer who has not signed; the one before is dead
//   GET  /kybernos-db/esign/verify?requestId=   whether the evidence checks, and the first thing that does not
//   GET  /kybernos-db/esign/original?requestId= · /final?requestId=          the two PDFs, as downloads
//   GET  /kybernos-db/esign/owner.mjs           the screen itself
//
// SENDING IS THE PERSON'S. No agent tool sends, renews or reads a link (agent/esign-tools.mjs), and `send` and `renew` answer this computer's own browser only: the links they give open
// nowhere else (sign-routes.mjs).
//
// There is NO signing-page route and NO token-only route here: a signer signs through sign-routes.mjs, not through this door. Every route, reads included, carries
// the same two guards as the Tables page (this listener's Host, DSH's signed session — session-guard.mjs): the person's browser sends the cookie, and nothing else passes.
// The actor of a write is `person`, never read from the request. These routes answer in the same `{ ok, … }` shape as the service, so the page needs no translation.

import { readFileSync } from 'node:fs'
import { MAX_ATTACHMENT_BYTES } from '../core/index.mjs'
import { hostOk } from '../routes.mjs'
import { writeGuard } from '../session-guard.mjs'
import { originalName, signedName } from './mirror.mjs'
import { fromThisComputer, signingPath } from './sign-routes.mjs'

export const ESIGN_ROUTE = '/kybernos-db/esign/'
// A base64 PDF is bigger than the 64 KB a Tables write carries, so this door reads a larger body — about a third more than a 25 MB attachment, for the base64 overhead.
export const ESIGN_BODY_MAX = Math.ceil(MAX_ATTACHMENT_BYTES * 4 / 3) + 4096

const STATUS = { missing: 404, not_linked: 409, status: 409, 'no-signers': 409, consent: 409, document: 400, invalid: 400, kind: 400, field: 400, 'already-signed': 409, changed: 409, evidence: 409, 'too-big': 413, 'local-only': 403, approve: 400, signer: 400, unsupported: 400, failed: 500 }
const codeOf = (answer) => answer.error || answer.code
const statusOf = (answer) => (answer.ok === true ? 200 : (STATUS[codeOf(answer)] || 400))

const sendJson = (res, status, payload) => {
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(payload))
  } catch (e) { try { res.end() } catch (e2) { /* socket closed */ } }
}
const refuse = (res, status, error) => sendJson(res, status, { ok: false, error })

const jsonContent = (req) => { const t = req.headers !== null && req.headers !== undefined && typeof req.headers['content-type'] === 'string' ? req.headers['content-type'].toLowerCase() : ''; return t.indexOf('application/json') === 0 }
const queryOf = (req) => { try { return Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams) } catch (e) { return {} } }

/** The JSON body of a POST, or null once the answer (413, 400, 415) has been sent. Capped at `ESIGN_BODY_MAX` so a document fits but nothing runaway does. */
const readBody = (req, res) => new Promise((resolve) => {
  const chunks = []
  let size = 0
  let done = false
  const finish = (v) => { if (done) return; done = true; chunks.length = 0; resolve(v) }
  req.on('data', (d) => {
    if (done) return
    const part = typeof d === 'string' ? Buffer.from(d) : d
    size += part.length
    if (size > ESIGN_BODY_MAX) { refuse(res, 413, 'request body too large'); finish(null); return }
    chunks.push(part)
  })
  req.on('end', () => {
    if (done) return
    const raw = chunks.length === 0 ? '' : Buffer.concat(chunks).toString('utf8')
    try {
      const parsed = raw === '' ? {} : JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) { refuse(res, 400, 'the body is a JSON object'); finish(null); return }
      finish(parsed)
    } catch (e) { refuse(res, 400, 'body is not JSON'); finish(null) }
  })
  req.on('error', () => finish(null))
})

/** The PDF bytes a create body names, or null when the `document` field is missing or not base64. */
const documentOf = (body) => {
  if (typeof body.document !== 'string' || body.document === '') return null
  try { const b = Buffer.from(body.document, 'base64'); return b.length > 0 ? b : null } catch (e) { return null }
}

/** The signers/fields a create body names, each a plain object; anything else is dropped so a bad item never reaches the store as a surprise. */
const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && typeof x === 'object' && !Array.isArray(x)) : [])

const idOf = (v) => (typeof v.requestId === 'string' ? v.requestId : '')
/** Links open on this computer only, so they are given to this computer only. */
const LOCAL_ONLY = { ok: false, error: 'local-only', message: 'a signing link opens on this computer only: send from Kybernos on the computer itself' }
const pdfOf = (r, nameOf) => (r.ok ? { ok: true, pdf: r.bytes, name: nameOf(r.title) } : r)

/** One row per route: the method and what it does with the parsed query (GET) or body (POST). `signatures` is the service (esign/service.mjs). */
export const esignRouteTable = (signatures) => ({
  requests: { method: 'GET', run: () => ({ ...signatures.requests(), started: signatures.started() }) },
  start: { method: 'POST', run: (b) => signatures.start({ lang: b.lang === 'fr' ? 'fr' : 'en', by: 'person' }) },
  save: { method: 'POST', run: (b) => signatures.save(idOf(b), { title: b.title, signers: listOf(b.signers), fields: listOf(b.fields) }, 'person') },
  send: {
    method: 'POST',
    run: (b, req) => {
      if (!fromThisComputer(req)) return LOCAL_ONLY
      if (b.confirm !== true || typeof b.approve !== 'string' || b.approve === '') return { ok: false, error: 'approve', message: 'a request is sent once a person has approved what it holds' }
      const r = signatures.send(idOf(b), { by: 'person', approve: b.approve })
      return r.ok ? { ok: true, links: Object.entries(r.tokens).map(([signerId, token]) => ({ signerId, path: signingPath(token) })) } : r
    },
  },
  renew: {
    method: 'POST',
    run: (b, req) => {
      if (!fromThisComputer(req)) return LOCAL_ONLY
      const r = signatures.renew(idOf(b), typeof b.signerId === 'string' ? b.signerId : '', { by: 'person' })
      return r.ok ? { ok: true, links: [{ signerId: b.signerId, path: signingPath(r.token) }] } : r
    },
  },
  verify: { method: 'GET', run: (q) => { const r = signatures.verify(idOf(q)); return { ok: true, intact: r.ok, ...(r.ok ? {} : { problem: r.problem }) } } },
  original: { method: 'GET', run: (q) => pdfOf(signatures.original(idOf(q)), originalName) },
  final: { method: 'GET', run: (q) => pdfOf(signatures.sealed(idOf(q)), signedName) },
  create: {
    method: 'POST',
    run: (b) => {
      const document = documentOf(b)
      if (document === null) return { ok: false, error: 'document', message: 'a document is the base64 of a PDF' }
      return signatures.create({ document, title: typeof b.title === 'string' ? b.title : null, signers: listOf(b.signers), fields: listOf(b.fields), lang: typeof b.lang === 'string' ? b.lang : 'en', by: 'person' })
    },
  },
  status: { method: 'GET', run: (q) => signatures.status(typeof q.requestId === 'string' ? q.requestId : '') },
  list: { method: 'GET', run: () => signatures.list() },
  cancel: { method: 'POST', run: (b) => signatures.cancel(typeof b.requestId === 'string' ? b.requestId : '', { by: 'person', reason: typeof b.reason === 'string' ? b.reason : null }) },
})

const handlerFor = (route) => async (req, res) => {
  try {
    if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
    if (String(req.method || 'GET').toUpperCase() !== route.method) { res.setHeader && res.setHeader('allow', route.method); return refuse(res, 405, 'method not allowed') }
    const denied = writeGuard(req)
    if (denied !== null) return refuse(res, denied.status, denied.error)
    let input = {}
    if (route.method === 'POST') {
      if (!jsonContent(req)) return refuse(res, 415, 'application/json content-type expected')
      input = await readBody(req, res)
      if (input === null) return undefined
    } else input = queryOf(req)
    const answer = await route.run(input, req)
    if (answer.ok === true && answer.pdf !== undefined) {
      // a person's document is handed over, never shown in this origin (the rule of serve-user-file.mjs)
      res.writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store', 'content-length': String(answer.pdf.length), 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(answer.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()) })
      return res.end(answer.pdf)
    }
    return sendJson(res, statusOf(answer), answer)
  } catch (e) {
    console.log('[kybernos-db] esign route failed: ' + String((e && e.message) || e).slice(0, 200))
    return refuse(res, 500, 'failed')
  }
}

/** The owner's screen, a module the Apps page imports when it is opened. Behind the same guards; read again at each load, so an update shows. */
const ownerScreen = async (req, res) => {
  if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
  if (String(req.method || 'GET').toUpperCase() !== 'GET') { res.setHeader && res.setHeader('allow', 'GET'); return refuse(res, 405, 'method not allowed') }
  const denied = writeGuard(req)
  if (denied !== null) return refuse(res, denied.status, denied.error)
  try {
    const text = readFileSync(new URL('./page/owner.mjs', import.meta.url), 'utf8')
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' })
    return res.end(text)
  } catch (e) { return refuse(res, 500, 'failed') }
}

/** Mounts the e-signature routes on the web server service; answers what `register` gave back so the caller can take them off again. */
export function mountSignatureRoutes (webServer, signatures) {
  const screen = webServer.register({ kind: 'exact', path: ESIGN_ROUTE + 'owner.mjs', handler: ownerScreen })
  const off = typeof screen === 'function' ? [screen] : []
  for (const [name, route] of Object.entries(esignRouteTable(signatures))) {
    const retrait = webServer.register({ kind: 'exact', path: ESIGN_ROUTE + name, handler: handlerFor(route) })
    if (typeof retrait === 'function') off.push(retrait)
  }
  return off
}

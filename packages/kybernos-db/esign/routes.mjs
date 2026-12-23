// kybernos-db — the person-facing routes of the e-signature (lot 2). A narrow surface: create a request, read where one stands, cancel one, list them.
//
//   POST /kybernos-db/esign/create   { title?, document (base64 of the PDF), signers: [{ contactId?, name?, email? }], fields?: [{ signerIndex?, kind, page, x, y, w, h }], lang? }
//   GET  /kybernos-db/esign/status?requestId=   where a request stands (no token)
//   GET  /kybernos-db/esign/list                the mirror rows the person reads (no token)
//   POST /kybernos-db/esign/cancel   { requestId, reason? }
//
// There is NO signing-page route and NO token-only route here: a signer signs through sign-routes.mjs, not through this door. Every route, reads included, carries
// the same two guards as the Tables page (this listener's Host, DSH's signed session — session-guard.mjs): the person's browser sends the cookie, and nothing else passes.
// The actor of a write is `person`, never read from the request. These routes answer in the same `{ ok, … }` shape as the service, so the page needs no translation.

import { MAX_ATTACHMENT_BYTES } from '../core/index.mjs'
import { hostOk } from '../routes.mjs'
import { writeGuard } from '../session-guard.mjs'

export const ESIGN_ROUTE = '/kybernos-db/esign/'
// A base64 PDF is bigger than the 64 KB a Tables write carries, so this door reads a larger body — about a third more than a 25 MB attachment, for the base64 overhead.
export const ESIGN_BODY_MAX = Math.ceil(MAX_ATTACHMENT_BYTES * 4 / 3) + 4096

const STATUS = { missing: 404, not_linked: 409, status: 409, 'no-signers': 409, consent: 409, document: 400, invalid: 400, kind: 400, field: 400, signer: 400, unsupported: 400, failed: 500 }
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

/** One row per route: the method and what it does with the parsed query (GET) or body (POST). `signatures` is the service (esign/service.mjs). */
export const esignRouteTable = (signatures) => ({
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
    return sendJson(res, statusOf(answer), answer)
  } catch (e) {
    console.log('[kybernos-db] esign route failed: ' + String((e && e.message) || e).slice(0, 200))
    return refuse(res, 500, 'failed')
  }
}

/** Mounts the e-signature routes on the web server service; answers what `register` gave back so the caller can take them off again. */
export function mountSignatureRoutes (webServer, signatures) {
  const off = []
  for (const [name, route] of Object.entries(esignRouteTable(signatures))) {
    const retrait = webServer.register({ kind: 'exact', path: ESIGN_ROUTE + name, handler: handlerFor(route) })
    if (typeof retrait === 'function') off.push(retrait)
  }
  return off
}

// kybernos-db — the signer's surface of the e-signature (the spec, §4.7): the only routes of this feature with no DSH session. The token is the whole fence.
//
//   GET  /kybernos-db/esign/sign                 the page, the same for everybody: it holds no data and does not know whether a link is good
//   GET  /kybernos-db/esign/sign/<asset>         its script, its style, the rules of a signature (ink.mjs) and pdf.js: the names of ASSETS, nothing else
//   POST /kybernos-db/esign/sign/open            what the token's signer may see of their request (marks it opened)
//   GET  /kybernos-db/esign/sign/document        the PDF to read
//   POST /kybernos-db/esign/sign/submit          { signature, values, consent: true, lang }
//   POST /kybernos-db/esign/sign/decline         { reason? }
//   GET  /kybernos-db/esign/sign/copy            whether the sealed copy is ready, for a signer who signed
//   GET  /kybernos-db/esign/sign/copy/file       the sealed copy itself, once everybody has signed
//
// THE COPY has a key of its own (`#c=<key>`), given in the answer to a signature. The token that signed is spent and stays so; the key opens nothing but these two routes.
//
// WHERE THE TOKEN GOES. A signing link is `…/esign/sign#t=<token>`: a browser never sends what follows the `#`, so the token is in no request line, no access log and no Referer.
// The page takes it out of the address bar, keeps it in memory and sends it in one header (TOKEN_HEADER). Nothing here logs a request, a header or a message: a failure is logged as
// the name of its error only.
//
// WHO GETS IN. This lot is a LOCAL link: this computer's own browser, and nobody else. The fence is narrower than the bundle's other routes: the Host is the loopback at this
// listener's port (a `--trusted-host` name is refused here), the peer is the loopback, and a request replayed by the phone link is refused. A POST also needs this page's own Origin.
//
// WHAT A STRANGER LEARNS. Nothing: an unknown, an expired and a used token are one answer, to the byte. The limits are counted before a token is looked at, so a 429 says nothing either.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONSENT } from './consent.mjs'

export const SIGN_ROUTE = '/kybernos-db/esign/sign'
export const TOKEN_HEADER = 'x-kybernos-signing-token'
/** A drawing at its largest is about 60 KB of JSON; the rest is short texts. */
export const SUBMIT_MAX = 128 * 1024
export const SMALL_MAX = 4 * 1024
export const REASON_MAX = 500
/** The address a signer opens. The one place a token is put in a link; what it answers is shown to the owner once and never logged. */
export const signingPath = (token) => SIGN_ROUTE + '#t=' + encodeURIComponent(token)

const HERE = dirname(fileURLToPath(import.meta.url))
const JS = 'text/javascript; charset=utf-8'
/** What the page may load: `name: [file, type]`. */
export const ASSETS = {
  'app.mjs': [join(HERE, 'page', 'app.mjs'), JS],
  'page.css': [join(HERE, 'page', 'page.css'), 'text/css; charset=utf-8'],
  'ink.mjs': [join(HERE, 'ink.mjs'), JS],
  'pdf.min.mjs': [join(HERE, '..', 'vendor', 'pdf.min.mjs'), JS],
  'pdf.worker.min.mjs': [join(HERE, '..', 'vendor', 'pdf.worker.min.mjs'), JS],
}

const COMMON = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin' }
// No inline script or style, no other host, no frame around it, nowhere to post a form. pdf.js makes the document's own fonts and pictures from its bytes (blob:, data:).
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src 'self'; img-src 'self' blob: data:; font-src blob: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
// A worker follows the policy of its own file: pdf.js decodes one kind of picture (JPEG 2000) with WebAssembly it carries inside.
const WORKER_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'"
const CLOSED_CSP = "default-src 'none'; frame-ancestors 'none'"

const reply = (res, status, headers, body) => {
  try { res.writeHead(status, { ...COMMON, ...headers }); res.end(body) } catch (e) { try { res.end() } catch (e2) { /* socket closed */ } }
}
const sendJson = (res, status, payload, headers = {}) => reply(res, status, { 'content-type': 'application/json; charset=utf-8', 'content-security-policy': CLOSED_CSP, ...headers }, JSON.stringify(payload))
const refuse = (res, status, error, headers) => sendJson(res, status, { ok: false, error }, headers)

const LOOPBACK = /^(?:::1|(?:::ffff:)?127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/
/** Whether a request comes from this computer's own browser, at this listener's own address. What cannot be judged is refused. */
export function fromThisComputer (req) {
  try {
    if (req.headers['x-kybernos-tunnel'] !== undefined || req.headers['x-forwarded-for'] !== undefined || req.headers.forwarded !== undefined) return false
    const { localPort, remoteAddress } = req.socket
    if (typeof localPort !== 'number' || !LOOPBACK.test(String(remoteAddress))) return false
    return ['127.0.0.1:' + localPort, 'localhost:' + localPort, '[::1]:' + localPort].includes(req.headers.host)
  } catch (e) { return false }
}
const ownOrigin = (req) => req.headers.origin === 'http://' + req.headers.host

/**
 * Counts by minute, in memory: `take(name, key, max)` answers 0 when the call may go on, else the seconds to wait. At most `size` counters are held; past that the oldest go, so a flood
 * of addresses cannot fill the memory.
 */
export function makeLimiter ({ now = Date.now, windowMs = 60000, size = 1000 } = {}) {
  const seen = new Map()
  const slot = (name, key) => {
    const id = name + ' ' + key
    let c = seen.get(id)
    if (c === undefined || now() >= c.until) {
      c = { n: 0, until: now() + windowMs }
      seen.delete(id)
      if (seen.size >= size) seen.delete(seen.keys().next().value)
      seen.set(id, c)
    }
    return c
  }
  const wait = (c) => Math.max(1, Math.ceil((c.until - now()) / 1000))
  return {
    take (name, key, max) { const c = slot(name, key); c.n += 1; return c.n > max ? wait(c) : 0 },
    /** Whether a counter is already full, without counting. */
    full (name, key, max) { const c = slot(name, key); return c.n >= max ? wait(c) : 0 },
    get size () { return seen.size },
  }
}
/** Per minute and per address: calls in all, tokens that opened nothing, signatures sent (each may cost a PDF). */
export const LIMITS = Object.freeze({ calls: 120, refused: 20, submit: 10 })

/** The JSON object of a small POST, or null once the answer (413, 415, 400) has been sent. */
const readJson = (req, res, max) => new Promise((resolve) => {
  const type = String(req.headers['content-type'] || '').toLowerCase()
  if (type.indexOf('application/json') !== 0) { refuse(res, 415, 'type'); resolve(null); return }
  if (Number(req.headers['content-length']) > max) { refuse(res, 413, 'too-big', { connection: 'close' }); resolve(null); return }
  const chunks = []
  let size = 0
  let done = false
  const finish = (v) => { if (done) return; done = true; chunks.length = 0; resolve(v) }
  req.on('data', (d) => {
    if (done) return
    const part = typeof d === 'string' ? Buffer.from(d) : d
    size += part.length
    if (size > max) { refuse(res, 413, 'too-big', { connection: 'close' }); finish(null); return }
    chunks.push(part)
  })
  req.on('end', () => {
    if (done) return
    try {
      const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('shape')
      finish(v)
    } catch (e) { refuse(res, 400, 'body'); finish(null) }
  })
  req.on('error', () => finish(null))
})

const STATUS = { invalid: 404, consent: 400, signature: 400, values: 400, characters: 400, 'too-long': 400, evidence: 409, document: 409, busy: 409, 'not-ready': 409 }
const answer = (res, r) => (r.ok
  ? sendJson(res, 200, r)
  // the refusal of a token is this one object, whatever the reason; the others go to a signer whose link is good and name only their own fields
  : sendJson(res, STATUS[r.code] || 400, { ok: false, error: r.code, ...(Array.isArray(r.fields) ? { fields: r.fields } : {}) }))

const plainText = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, max) : '')
/** Where a signature comes from, as the evidence keeps it. */
const traceOf = (req) => ({ ip: String(req.socket.remoteAddress).replace(/^::ffff:/, ''), userAgent: plainText(req.headers['user-agent'], 300) || null })

/** The handlers by route suffix: `[suffix, handler]`. `signer` is the service's `signer` (esign/service.mjs). */
export function signHandlers (signer, { limiter = makeLimiter(), limits = LIMITS, log = (t) => console.log(t) } = {}) {
  const fenced = (method, run) => async (req, res) => {
    try {
      if (!fromThisComputer(req)) return refuse(res, 403, 'local-only')
      const asked = String(req.method || 'GET').toUpperCase()
      if (asked !== method && !(method === 'GET' && asked === 'HEAD')) return refuse(res, 405, 'method', { allow: method })
      if (method === 'POST' && !ownOrigin(req)) return refuse(res, 403, 'origin')
      return await run(req, res, asked)
    } catch (e) {
      log('[kybernos-db] signing page: ' + String((e && (e.code || e.name)) || 'error').slice(0, 60)) // never the message: only the name of what failed
      return refuse(res, 500, 'failed')
    }
  }
  const file = ([path, type], csp) => fenced('GET', (req, res, asked) => {
    const bytes = readFileSync(path)
    return reply(res, 200, { 'content-type': type, 'content-length': String(bytes.length), 'content-security-policy': csp }, asked === 'HEAD' ? undefined : bytes)
  })
  /** A route that takes the token: the limits first, then the body, then the token, and a refused token is counted. */
  const withToken = (method, max, run) => fenced(method, async (req, res) => {
    const from = String(req.socket.remoteAddress)
    const wait = limiter.take('calls', from, limits.calls) || limiter.full('refused', from, limits.refused) || (run.costly ? limiter.take('submit', from, limits.submit) : 0)
    if (wait > 0) return refuse(res, 429, 'slow-down', { 'retry-after': String(wait) })
    const body = method === 'POST' ? await readJson(req, res, max) : {}
    if (body === null) return undefined
    const raw = req.headers[TOKEN_HEADER]
    const token = typeof raw === 'string' && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : ''
    const r = await run(token, body, traceOf(req))
    if (!r.ok && r.code === 'invalid') limiter.take('refused', from, Infinity)
    if (r.ok && r.bytes !== undefined) return reply(res, 200, { 'content-type': 'application/pdf', 'content-length': String(r.bytes.length), 'content-disposition': 'attachment; filename="document.pdf"', 'content-security-policy': CLOSED_CSP }, r.bytes)
    return answer(res, r)
  })
  const submit = async (token, b, trace) => {
    const r = await signer.sign(token, { signature: b.signature, values: b.values, consent: b.consent, lang: b.lang, ...trace })
    return r.ok ? { ok: true, completed: r.completed, copy: r.copy } : r
  }
  const copyFile = (key, _, trace) => {
    const r = signer.copy(key, { take: true, ...trace })
    return !r.ok ? r : r.ready ? { ok: true, bytes: r.bytes } : { ok: false, code: 'not-ready' }
  }
  submit.costly = true
  return [
    ['', file([join(HERE, 'page', 'index.html'), 'text/html; charset=utf-8'], PAGE_CSP)],
    ...Object.entries(ASSETS).map(([name, asset]) => ['/' + name, file(asset, name === 'pdf.worker.min.mjs' ? WORKER_CSP : CLOSED_CSP)]),
    ['/open', withToken('POST', SMALL_MAX, (token, b, trace) => { const r = signer.open(token, trace); return r.ok ? { ok: true, request: r.request, consent: CONSENT } : r })],
    ['/document', withToken('GET', 0, (token) => signer.document(token))],
    ['/submit', withToken('POST', SUBMIT_MAX, submit)],
    ['/copy', withToken('GET', 0, (key) => { const r = signer.copy(key); return r.ok ? { ok: true, ready: r.ready, title: r.title } : r })],
    ['/copy/file', withToken('GET', 0, copyFile)],
    ['/decline', withToken('POST', SMALL_MAX, (token, b, trace) => signer.decline(token, { reason: plainText(b.reason, REASON_MAX) || null, ...trace }))],
  ]
}

/** Mounts the signer's surface, open to a caller with no DSH session (`auth: 'anonymous'`, scripts/route-auth-table.mjs); answers what takes it off. */
export function mountSigningRoutes (webServer, signatures, options) {
  const off = []
  for (const [suffix, handler] of signHandlers(signatures.signer, options)) {
    const gone = webServer.register({ kind: 'exact', path: SIGN_ROUTE + suffix, auth: 'anonymous', handler })
    if (typeof gone === 'function') off.push(gone)
  }
  return off
}

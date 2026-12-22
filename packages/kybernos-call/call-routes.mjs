// kybernos-call: the HTTP routes of a call, testable with a fake web server.
//
// DSH before 0.2.3 serves plugin routes BEFORE its own authentication, so every route that acts checks the request itself.
// An Origin header alone is forgeable by any local program, so it is not a login (L1-01 and L3-03 of the audit
// measured exactly that). Two kinds of caller, two rules:
//   - a PAGE (the room token, the worker's start and stop, keys, engine, clone, test, the avatars list,
//     the health check): the strict same-origin request AND DSH's signed session cookie (`writeGuard`,
//     session-guard.mjs);
//   - the WORKER (agent/agent.py, a program with no cookie), on `utterance` and `speech` only: the strict
//     same-origin request AND either the one-run secret the host gave it at its start (worker-token.mjs) or the
//     signed session cookie. A forged Origin alone is refused on all of them.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeGuard } from './session-guard.mjs'
import { workerOrSession } from './worker-token.mjs'
import { localProgram } from './route-auth.mjs'

const errText = (e) => (e && e.message ? String(e.message) : String(e))
const str = (v) => (typeof v === 'string' ? v : null)
// Hosted instance: also accept the authorities declared to DSH with --trusted-host (published by the core bundle; absent or failing, false).
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs). DSH before 0.2.3 serves plugin routes BEFORE its own authentication, and a page that rebinds its own name to this machine
// (DNS rebinding) reaches them with its own name as Host, no cookie and, on a same-origin GET, no Origin (a browser sends none): a guard that looks at the
// Origin alone lets every read through. Every route of this bundle refuses a Host that is not this listener's (the port the socket is bound to, on
// 127.0.0.1 / localhost / [::1], or an authority declared with --trusted-host) before its own guard runs. A request with no socket (a test) is not judged.
const kbHostOK = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch (e) { return false }
}
const kbFenced = (service) => {
  if (service === null || service === undefined || typeof service.register !== 'function') return service
  const fence = (route) => (route !== null && typeof route === 'object' && typeof route.handler === 'function'
    ? Object.assign({}, route, {
      handler: (req, res, ...rest) => {
        if (kbHostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"origin refused"}') } catch (e) { /* closed */ }
          return undefined
        }
        return route.handler(req, res, ...rest)
      },
    })
    : route)
  return new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => target.register(fence(route)) : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) })
}

export const ROUTES = {
  status: '/kybernos-call/status',
  token: '/kybernos-call/token',
  agent: '/kybernos-call/agent',
  agentSession: '/kybernos-call/agent-session',
  agentEnd: '/kybernos-call/agent-end',
  agentTool: '/kybernos-call/agent-tool',
  voiceSaid: '/kybernos-call/voice-said',
  faceSession: '/kybernos-call/face-session',
  faceWake: '/kybernos-call/face-wake',
  utterance: '/kybernos-call/utterance',
  speech: '/kybernos-call/speech',
  settings: '/kybernos-call/settings',
  keys: '/kybernos-call/keys',
  test: '/kybernos-call/test',
  clone: '/kybernos-call/clone',
  avatars: '/kybernos-call/avatars',
  photoFace: '/kybernos-call/photo-face',
  health: '/kybernos-call/health',
  engine: '/kybernos-call/engine',
  meeting: '/kybernos-call/meeting',
  vendor: '/kybernos-call/vendor/livekit-client.js'
}

export const sendJson = (res, status, payload) => {
  try {
    const body = JSON.stringify(payload === undefined ? null : payload)
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body)
  } catch (e) { try { res.writeHead(500); res.end('{}') } catch (e2) { /* socket closed */ } }
}

/**
 * Strict origin check, for the routes that act. A request WITHOUT an Origin is refused (any local
 * process could otherwise act); a browser always sends Origin on a same-origin POST, Referer is
 * the fallback. The origin is compared to the socket's REAL listening address, never to the Host
 * header (the client controls it).
 */
export const sameOriginStrict = (req) => {
  try {
    const headers = (req !== null && req !== undefined && req.headers !== null && req.headers !== undefined) ? req.headers : {}
    const source = str(headers.origin) ?? str(headers.referer)
    if (source === null) return false
    const u = new URL(source)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const sock = (req !== null && req.socket !== null && req.socket !== undefined) ? req.socket : null
    const port = (sock !== null && typeof sock.localPort === 'number') ? ':' + sock.localPort : ''
    const hosts = ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port]
    return hosts.indexOf(u.host) >= 0 || kbTrusted(u.host)
  } catch (e) { return false }
}

/** The page's routes that act: the strict Origin and the signed session. `null` lets the request go on, otherwise `{ status, error }` is the refusal. */
const pageRefusal = (req) => (sameOriginStrict(req) === false ? { status: 403, error: 'origin refused' } : writeGuard(req))
/**
 * The routes that open, carry and end a call: a paired phone may use them too (R19-MOB-01). The phone already talks to the agent by text, under DSH's own approvals; a call is
 * the same conversation by voice. What a call is made with (settings, keys, voices, the meeting assistant) stays the computer's: those keep `pageRefusal`.
 * `phoneMayRead` is the guard's word for « checked by the caller »; scripts/test-tunnel-routes.mjs lists these routes one by one.
 */
const callRefusal = (req) => (sameOriginStrict(req) === false ? { status: 403, error: 'origin refused' } : writeGuard(req, { phoneMayRead: true }))
/** The routes the worker calls: the strict Origin, then the worker's one-run secret or the signed session. */
const workerRefusal = (call, req) => (sameOriginStrict(req) === false ? { status: 403, error: 'origin refused' } : workerOrSession(req, call !== null && call !== undefined && typeof call.workerAccepts === 'function' ? call.workerAccepts : null))

export const readJsonBody = async (req, maxBytes) => {
  const cap = typeof maxBytes === 'number' ? maxBytes : 65536
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > cap) throw new Error('request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  try { return JSON.parse(text) } catch (e) { return {} }
}

/** Serves a file of vendor/ as is (GET and HEAD only). */
export const serveVendor = (pluginDir, file, mime) => (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { ok: false, error: 'GET expected' })
  try {
    const bytes = readFileSync(join(pluginDir, 'vendor', file))
    res.writeHead(200, { 'content-type': mime, 'cache-control': 'no-store', 'content-length': String(bytes.length) })
    res.end(req.method === 'HEAD' ? '' : bytes)
  } catch (e) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('not found: ' + file)
  }
}

/**
 * Registers the routes. `effect(fn, label)` wraps each registration so it is undone when the
 * plugin stops (ctx.effect in DSH, a plain call in tests).
 */
export function mountCallRoutes (webServer, call, pluginDir, effect, feed = null, admin = null, meetings = null) {
  webServer = kbFenced(webServer)
  // `auth` is only given for the two routes the worker calls (route-auth.mjs); every other route keeps DSH's default, its browser session.
  const reg = (path, handler, label, auth) => effect(() => webServer.register({ kind: 'exact', path: path, ...(auth === undefined ? {} : { auth: auth }), handler: handler }), 'kybernos-call: route ' + label)

  // A call that started is counted for the page's usage chart (counts only); never waited for, never a reason to fail.
  const countCall = (body) => {
    if (admin === null || admin === undefined || typeof admin.recordCall !== 'function') return
    const agent = body !== null && typeof body === 'object' && typeof body.agent === 'string' ? body.agent : null
    Promise.resolve().then(() => admin.recordCall(agent)).catch(() => {})
  }
  // First what is true of the chain (never a secret)…
  reg(ROUTES.status, async (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'GET expected' })
    // `?agent=<id>`: the call is for that agent, so what it sets for itself (mode, face, language) is what the page is told.
    let agent = null
    try { agent = new URL(String(req.url ?? ''), 'http://x').searchParams.get('agent') } catch (e) { agent = null }
    try { return sendJson(res, 200, await call.status(agent)) } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
  }, 'status')

  // …then the room token, which is only handed to the person's own page (it also wakes the worker and dispatches it: LiveKit's, not free).
  reg(ROUTES.token, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    const out = await call.mint(body)
    if (out.ok === true) countCall(body)
    return sendJson(res, (out.ok === true ? 200 : 503), out)
  }, 'token')

  // The "full agent" mode: the page asks for ONE session of the speech agent, which the Kybernos server hands to the signed-in person (call-agent.mjs). The key never comes here;
  // the session is short and is only given to the person's own page (it is what a call costs).
  reg(ROUTES.agentSession, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    try {
      const out = await call.agentSession(body)
      if (out.ok === true) countCall(body)
      return sendJson(res, out.ok === true ? 200 : (out.code === 'not-signed-in' ? 401 : 503), out)
    } catch (e) { return sendJson(res, 500, { ok: false, code: 'server-error', error: errText(e) }) }
  }, 'agent-session')

  // « This call is over »: the page says it at every end of a full-agent call (hang-up, error, the cap, and the page closing: a `keepalive` request or a beacon), so the server stops the bill
  // at the real duration. Same origin and the signed session, like the route that opened it; the answer is not waited for by a page that is leaving.
  reg(ROUTES.agentEnd, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req, 4096) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    try {
      const out = await call.agentEnd(body !== null && typeof body === 'object' ? body : {})
      return sendJson(res, out.ok === true ? 200 : (out.code === 'not-signed-in' ? 401 : (out.code === 'bad-call-id' ? 400 : 503)), out)
    } catch (e) { return sendJson(res, 500, { ok: false, code: 'server-error', error: errText(e) }) }
  }, 'agent-end')

  // The client tool of the full-agent call: what the speech agent asks for (`ask_agent`) is run as a turn of the call's session, which has the person's tools and skills (call-tool.mjs).
  // It makes the session work, so it is the person's own page's alone, like the route that opened the call. It can take a minute: the answer is `{ ok, text }` or `{ ok: false, code, error }`.
  reg(ROUTES.agentTool, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req, 16384) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    try {
      const out = await call.agentTool(body !== null && typeof body === 'object' ? body : {})
      return sendJson(res, out.ok === true ? 200 : (out.code === 'bad-request' ? 400 : 502), out)
    } catch (e) { return sendJson(res, 500, { ok: false, code: 'not-sent', error: errText(e) }) }
  }, 'agent-tool')

  // What the person said after a question was read out to them, or « stop » (voice-asks.mjs). It may allow a step, like the tap on its card: the person's own page only.
  reg(ROUTES.voiceSaid, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req, 4096) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    try { return sendJson(res, 200, await call.voiceSaid(body)) } catch (e) { return sendJson(res, 500, { ok: false, code: 'server-error', error: errText(e) }) }
  }, 'voice-said')

  // The meeting assistant (meeting.mjs): start, stop and follow the listening of a meeting, and ask the meeting's chat a private question.
  // It starts a program, spends the Groq key and runs turns of the session: the person's own page only (same origin and the signed session).
  reg(ROUTES.meeting, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = pageRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    if (meetings === null || meetings === undefined) return sendJson(res, 503, { ok: false, code: 'off', error: 'the meeting assistant is not loaded' })
    let body = null
    try { body = await readJsonBody(req, 16384) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    const b = body !== null && typeof body === 'object' ? body : {}
    try {
      let out = null
      if (b.action === 'start') out = await meetings.start(b)
      else if (b.action === 'stop') out = await meetings.stop()
      else if (b.action === 'ask') out = await meetings.ask(b)
      else if (b.action === 'dismiss') out = meetings.dismiss()
      else if (b.action === 'privacy' && typeof meetings.privacy === 'function') out = await meetings.privacy(b)
      else if (b.action === 'status') out = meetings.status(b.after)
      else if (b.action === 'consent' && typeof meetings.consent === 'function') out = meetings.consent(b)
      else return sendJson(res, 400, { ok: false, code: 'bad-request', error: 'action: start, stop, ask, dismiss, privacy or status' })
      return sendJson(res, 200, out)
    } catch (e) { return sendJson(res, 500, { ok: false, code: 'server-error', error: errText(e) }) }
  }, 'meeting')

  // The Kybernos face of the full agent call (call-face.mjs): the address of the face service and a short token, and the wake-up of its card. Both cost (a card that runs is billed),
  // so both are the person's own page's alone: same origin and the signed session. The quality is never taken from the request: only from the settings.
  const faceRoute = (path, label, run) => reg(path, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req, 8192) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    try {
      const out = await run(body !== null && typeof body === 'object' ? body : {})
      return sendJson(res, out.ok === true ? 200 : (out.code === 'not-signed-in' ? 401 : 503), out)
    } catch (e) { return sendJson(res, 500, { ok: false, code: 'server-error', error: errText(e) }) }
  }, label)
  faceRoute(ROUTES.faceSession, 'face-session', (b) => call.faceSession(b))
  faceRoute(ROUTES.faceWake, 'face-wake', (b) => call.faceWake(b))

  // The call agent: started by the host, never by the client blindly. It starts and stops a process, so it is the page's alone (the worker never calls it).
  reg(ROUTES.agent, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = callRefusal(req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    const action = (body !== null && typeof body === 'object' && typeof body.action === 'string') ? body.action : 'status'
    try {
      if (action === 'start') return sendJson(res, 200, await call.agentStart(body))
      if (action === 'stop') return sendJson(res, 200, await call.agentStop())
      if (action === 'status') return sendJson(res, 200, await call.agentState())
      return sendJson(res, 400, { ok: false, error: 'unknown action (start, stop, status)' })
    } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
  }, 'agent')

  // What is heard on the call enters the session: a real DSH turn, run with the machine's own signed session (call.utterance builds the cookie),
  // so the caller has to prove who it is: the worker with its one-run secret, a page with the session cookie. An Origin alone proves nothing (L3-03).
  reg(ROUTES.utterance, async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
    const refused = workerRefusal(call, req)
    if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
    let body = null
    try { body = await readJsonBody(req) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
    const out = await call.utterance(body)
    return sendJson(res, (out.ok === true ? 200 : 400), out)
  }, 'utterance', localProgram)

  // The settings page. Reading says what is set (never a secret); everything that changes something needs the same origin.
  if (admin !== null) {
    const post = (path, label, run) => reg(path, async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
      const refused = pageRefusal(req)
      if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
      let body = null
      try { body = await readJsonBody(req, 32768) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
      try { const out = await run(body !== null && typeof body === 'object' ? body : {}); return sendJson(res, out.ok === true ? 200 : 400, out) } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
    }, label)
    reg(ROUTES.settings, async (req, res) => {
      if (req.method === 'GET') { try { return sendJson(res, 200, await admin.everything()) } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) } }
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'GET or POST expected' })
      // The settings write is a page's too (its tab sends the cookie): it chooses the providers a call sends the voice to, and whether a recording may be cloned at one.
      const refused = pageRefusal(req)
      if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
      let body = null
      try { body = await readJsonBody(req, 32768) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
      try { const out = await admin.patchSettings(body !== null && typeof body === 'object' ? body.patch : null); return sendJson(res, out.ok === true ? 200 : 400, out) } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
    }, 'settings')
    post(ROUTES.keys, 'keys', (b) => admin.setKeys(b.patch))
    post(ROUTES.test, 'test', (b) => admin.test(b.service))
    post(ROUTES.avatars, 'avatars', () => admin.avatars())
    post(ROUTES.engine, 'engine', (b) => admin.engine(b.action))
    // The health check asks this DSH's own voice engine, so it needs the address the request came in on (the socket's, never a header).
    // It makes the voice engine speak and probes the listening model (the owner's keys), through core routes that want the signed session: the page's own cookie, checked here, is handed on.
    // DSH 0.2.3-alpha.2 and later check it against the address that is called, so a page open under another name (`localhost`) gets one signed for the loopback address instead.
    reg(ROUTES.health, async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
      const refused = pageRefusal(req)
      if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
      const port = req.socket && typeof req.socket.localPort === 'number' ? req.socket.localPort : null
      if (port === null) return sendJson(res, 500, { ok: false, error: 'no local port' })
      try {
        const authority = '127.0.0.1:' + String(port)
        const elsewhere = typeof req.headers.host === 'string' && req.headers.host !== authority
        const signed = elsewhere ? await call.sessionCookie(authority) : null
        const cookie = signed === null ? (typeof req.headers.cookie === 'string' ? req.headers.cookie : '') : signed.cookie
        // `{ setup }`: the setup to check (its blocks); none = the default one. A body that cannot be read is no setup.
        let body = null
        try { body = await readJsonBody(req, 4096) } catch (e) { body = null }
        const setup = body !== null && typeof body === 'object' && typeof body.setup === 'string' ? body.setup : null
        return sendJson(res, 200, await admin.runHealth('http://' + authority, { cookie, setup }))
      } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
    }, 'health')
    // An agent's photo face at Anam: the portrait rides in the body (a JPEG or PNG of at most 4.5 MB, as base64), so its limit is its own.
    reg(ROUTES.photoFace, async (req, res) => {
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST expected' })
      const refused = pageRefusal(req)
      if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
      let body = null
      try { body = await readJsonBody(req, 7 * 1024 * 1024) } catch (e) { return sendJson(res, 400, { ok: false, error: errText(e) }) }
      try { const out = await admin.photoFace(body !== null && typeof body === 'object' ? body : {}); return sendJson(res, out.ok === true ? 200 : 400, out) } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
    }, 'photo-face')
    post(ROUTES.clone, 'clone', (b) => (b.action === 'delete' ? admin.deleteClone(b.voiceId) : admin.cloneSample({ rootId: b.rootId, voiceId: b.voiceId, name: b.name })))
  }

  // What the session's assistant wrote for this call, for the worker to speak: a long poll. It is the
  // session's own text, so it is only given to the worker (its one-run secret, like for utterance) or to a page with the signed session.
  if (feed !== null) {
    reg(ROUTES.speech, async (req, res) => {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'GET expected' })
      const refused = workerRefusal(call, req)
      if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
      let q = null
      try { q = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams } catch (e) { return sendJson(res, 400, { ok: false, error: 'bad url' }) }
      const room = q.get('room') ?? ''
      if (/^[A-Za-z0-9_-]{3,64}$/.test(room) === false) return sendJson(res, 400, { ok: false, error: 'room required' })
      const after = Math.max(0, Number.parseInt(q.get('after') ?? '0', 10) || 0)
      const wait = Math.max(0, Number.parseInt(q.get('wait') ?? '0', 10) || 0)
      try { return sendJson(res, 200, await feed.poll(room, after, wait)) } catch (e) { return sendJson(res, 500, { ok: false, error: errText(e) }) }
    }, 'speech', localProgram)
  }

  // LiveKit client 2.22.3 (Apache-2.0): the browser's room join. A UMD build, not ESM: the ESM
  // build imports bare specifiers (@livekit/protocol…) a browser without a bundler cannot resolve.
  // Loaded on demand, at the first call.
  reg(ROUTES.vendor, serveVendor(pluginDir, 'livekit-client.js', 'text/javascript; charset=utf-8'), 'vendor livekit-client')
}

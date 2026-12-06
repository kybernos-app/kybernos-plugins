// kybernos-call: the "full agent" way of calling (Cartesia), host half.
//
// In this mode ONE agent listens, thinks and speaks by itself, and the page talks to it directly over a websocket. The key of that
// service never reaches this computer: Kybernos's own server holds it, and gives the signed-in person a short session
// `{ url, token }` that the page uses once. This file is the one place that asks for it.
//
//   page --POST /kybernos-call/agent-session--> host --seam `kybernos.cloud`--> the active Kybernos server
//                                                          POST /v1/calls/agent-sessions   (the account token is added by kybernos-cloud)
//
// The contract (what the server answers, what it refuses) is docs/dev/call-agent-contract.md. Nothing here reads a key, writes a file or
// starts a process; the cloud seam is injected, so the tests stand in a fake server for it. Nothing at all is asked until a call starts.

export const AGENT_SESSION_PATH = '/v1/calls/agent-sessions'
export const CLOUD_SEAM = Symbol.for('kybernos.cloud')
export const DEFAULT_VERSION = '2026-08-14'

const str = (v) => (typeof v === 'string' ? v : null)
const errText = (e) => (e && e.message ? String(e.message) : String(e))
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{8,4096}$/
const VERSION_RE = /^\d{4}-\d{2}-\d{2}$/
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/
const CODE_RE = /^[a-z0-9_.-]{1,64}$/
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * Where the page may connect: the speech service's own sockets (`wss://…cartesia.ai`), or a loopback `ws://` (a stand-in server in a test or on a
 * development machine). Nothing else: the answer comes from a server, and a page must not be sent to an address the server (or whoever sits
 * between) made up. No credentials, no query: the page adds its own.
 */
export const socketUrlOk = (value) => {
  try {
    const u = new URL(String(value))
    if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '') return false
    if (u.protocol === 'wss:') return u.hostname === 'cartesia.ai' || u.hostname.endsWith('.cartesia.ai')
    if (u.protocol === 'ws:') return LOOPBACK.has(u.hostname)
    return false
  } catch (e) { return false }
}

/** What the server answered, checked field by field: only what the page needs, each one cut to its shape. `null` if the session is unusable. */
export const cleanSession = (body) => {
  const b = (body !== null && typeof body === 'object' && !Array.isArray(body)) ? body : null
  if (b === null || str(b.url) === null || socketUrlOk(b.url) !== true || str(b.token) === null || !TOKEN_RE.test(b.token)) return null
  const out = { url: String(b.url), token: String(b.token), version: (str(b.version) !== null && VERSION_RE.test(b.version)) ? b.version : DEFAULT_VERSION }
  if (str(b.call_id) !== null && ID_RE.test(b.call_id)) out.callId = b.call_id
  if (str(b.voice_id) !== null && ID_RE.test(b.voice_id)) out.voiceId = b.voice_id
  if (str(b.introduction) !== null) { const t = b.introduction.replace(CONTROL, ' ').trim().slice(0, 400); if (t !== '') out.introduction = t }
  if (Number.isInteger(b.max_seconds) && b.max_seconds >= 30 && b.max_seconds <= 3600) out.maxSeconds = b.max_seconds
  if (Number.isInteger(b.expires_in) && b.expires_in >= 10 && b.expires_in <= 3600) out.expiresIn = b.expires_in
  return out
}

/** The sentence and the stable code for what went wrong, from what the seam answered. The page words each code in the person's language. */
export const refusal = (r) => {
  const code = (c, error, extra) => Object.assign({ ok: false, code: c, error }, extra ?? {})
  const said = (r.body !== null && typeof r.body === 'object' && str(r.body.error) !== null && CODE_RE.test(r.body.error)) ? r.body.error : null
  const extra = said === null ? {} : { serverCode: said }
  if (r.error === 'not_connected' || r.status === 401) return code('not-signed-in', 'sign in to Kybernos to call with the agent', extra)
  if (r.error === 'path_refused' || r.error === 'method_refused') return code('cloud-too-old', 'the Kybernos cloud plugin of this computer is too old for agent calls')
  if (r.status === 0) return code('server-unreachable', 'the Kybernos server cannot be reached' + (typeof r.error === 'string' ? ' (' + r.error.slice(0, 60) + ')' : ''))
  if (r.status === 402) return code('no-budget', 'the call budget of this account is used up', extra)
  if (r.status === 403) return code('not-in-plan', 'agent calls are not part of this account’s plan', extra)
  if (r.status === 404) return code('server-too-old', 'this Kybernos server does not offer agent calls yet')
  if (r.status === 429) {
    const wait = (r.body !== null && typeof r.body === 'object' && Number.isInteger(r.body.retry_after)) ? r.body.retry_after : null
    return code('too-many', 'too many calls today, try again later', Object.assign({}, extra, wait === null ? {} : { retryAfter: Math.max(1, Math.min(86400, wait)) }))
  }
  if (r.status === 503) return code('not-configured', 'the call service is not set up on this Kybernos server', extra)
  return code('server-error', 'the Kybernos server answered HTTP ' + String(r.status), extra)
}

/**
 * deps (all optional): `cloud()` → the kybernos-cloud seam `{ call, workspace }` or null (default: the process-global slot of that bundle),
 * `store` → call-store.mjs (the language setting).
 */
export function createAgentSessions (deps = {}) {
  const cloud = deps.cloud ?? (() => { try { return globalThis[CLOUD_SEAM] ?? null } catch (e) { return null } })
  const store = deps.store ?? null
  let inFlight = null

  /** Is the person signed in to a Kybernos server (so a session can be asked for)? An answer, never an error; no network. */
  const signedIn = () => {
    try {
      const seam = cloud()
      return seam !== null && seam !== undefined && typeof seam.call === 'function' && typeof seam.workspace === 'function' && seam.workspace() !== null
    } catch (e) { return false }
  }

  const ask = async (asked) => {
    const seam = cloud()
    if (seam === null || seam === undefined || typeof seam.call !== 'function') return { ok: false, code: 'no-cloud', error: 'the Kybernos cloud plugin is not running: agent calls need it to sign in' }
    const settings = store !== null ? await store.readSettings() : null
    const wanted = str(asked.language)
    const language = (wanted !== null && (wanted === 'auto' || LANG_RE.test(wanted))) ? wanted : (settings !== null && (settings.language === 'auto' || LANG_RE.test(settings.language)) ? settings.language : 'auto')
    const name = str(asked.name) === null ? '' : String(asked.name).replace(CONTROL, ' ').trim().slice(0, 60)
    const body = { language: language, purpose: asked.purpose === 'test' ? 'test' : 'call' }
    if (name !== '') body.name = name
    let r = null
    try { r = await seam.call(AGENT_SESSION_PATH, { method: 'POST', body: body }) } catch (e) { return { ok: false, code: 'server-unreachable', error: 'the Kybernos server cannot be reached (' + errText(e).slice(0, 60) + ')' } }
    if (r === null || typeof r !== 'object') return { ok: false, code: 'server-error', error: 'no answer from the Kybernos server' }
    if (r.status !== 200 && r.status !== 201) return refusal(r)
    const session = cleanSession(r.body)
    if (session === null) return { ok: false, code: 'bad-session', error: 'the Kybernos server gave a session this computer will not use' }
    return Object.assign({ ok: true }, session)
  }

  /**
   * Asks the server for ONE session. Two clicks at once share one answer (one session, one bill). Never throws: `{ ok: false, code, error }` says why,
   * with a `code` the page words in the person's language (not-signed-in, no-cloud, cloud-too-old, server-unreachable, no-budget, not-in-plan,
   * server-too-old, too-many, not-configured, server-error, bad-session).
   */
  const mint = (asked) => {
    if (inFlight !== null) return inFlight
    const a = (asked !== null && typeof asked === 'object') ? asked : {}
    const run = ask(a).catch((e) => ({ ok: false, code: 'server-error', error: errText(e).slice(0, 120) }))
    inFlight = run
    const free = () => { if (inFlight === run) inFlight = null }
    run.then(free, free)
    return run
  }

  return { signedIn, mint }
}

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

import { AGENT_ID_RE, effectiveAgent } from './call-store.mjs'

export const AGENT_SESSION_PATH = '/v1/calls/agent-sessions'
export const CALL_END_PATH = '/v1/calls/end'
export const CLOUD_SEAM = Symbol.for('kybernos.cloud')
export const DEFAULT_VERSION = '2026-08-14'

const str = (v) => (typeof v === 'string' ? v : null)
const errText = (e) => (e && e.message ? String(e.message) : String(e))
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{8,4096}$/
const VERSION_RE = /^\d{4}-\d{2}-\d{2}$/
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/ // the server's own rule for `language`: a longer tag is a 400 there
const CODE_RE = /^[a-z0-9_.-]{1,64}$/
const SESSION_RE = /^session-[A-Za-z0-9-]{6,80}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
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
  // The managed-agent endpoint (the one with client tools) is told by its path; the stream endpoint is the default and says nothing.
  try { if (new URL(out.url).pathname.startsWith('/v1/agents/websocket/')) { out.protocol = 'v1'; if (Array.isArray(b.tools) && b.tools.includes('ask_agent')) out.tools = ['ask_agent'] } } catch (e) { /* socketUrlOk already parsed it */ }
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
  if (r.status === 403) {
    // Only the server's own plan refusal (`call_not_in_plan`, kybernos-server calls/service.ts) is `not-in-plan`:
    // every other 403 keeps the real server code (`serverCode`, in `extra`) instead of being flattened to the plan.
    if (said === 'call_not_in_plan') return code('not-in-plan', 'agent calls are not part of this account’s plan', extra)
    if (said === 'workspace_not_allowed') return code('workspace-refused', 'this account is not in the team workspace the call was billed to', extra)
    return code('server-refused', 'the Kybernos server refused the call (403' + (said === null ? '' : ': ' + said) + ')', extra)
  }
  if (r.status === 404) return code('server-too-old', 'this Kybernos server does not offer agent calls yet')
  if (r.status === 409) {
    const wait = (r.body !== null && typeof r.body === 'object' && Number.isInteger(r.body.retry_after)) ? r.body.retry_after : null
    return code('call-in-progress', 'a call is already open on this account', Object.assign({}, extra, wait === null ? {} : { retryAfter: Math.max(1, Math.min(86400, wait)) }))
  }
  if (r.status === 429) {
    const wait = (r.body !== null && typeof r.body === 'object' && Number.isInteger(r.body.retry_after)) ? r.body.retry_after : null
    // `call_daily_cap`: the day's count is reached, it comes back at midnight (UTC). `call_throttled`: a short limit of the plan, it comes back by itself in a moment.
    return code(said === 'call_throttled' ? 'throttled' : 'too-many', said === 'call_throttled' ? 'a limit of the plan is reached for the moment' : 'too many calls today, try again later', Object.assign({}, extra, wait === null ? {} : { retryAfter: Math.max(1, Math.min(86400, wait)) }))
  }
  if (r.status === 503) {
    if (said === 'agent_unavailable') return code('agent-unavailable', 'the speech service did not answer; nothing was billed', extra)
    if (said === 'face_busy') return code('face-busy', 'every face is in a call right now', extra)
    return code('not-configured', 'the call service is not set up on this Kybernos server', extra)
  }
  return code('server-error', 'the Kybernos server answered HTTP ' + String(r.status), extra)
}

/**
 * deps (all optional): `cloud()` → the kybernos-cloud seam `{ call, workspace }` or null (default: the process-global slot of that bundle),
 * `store` → call-store.mjs (the language setting), `persona` → call-persona.mjs (the call's own prompt and first sentence).
 */
export function createAgentSessions (deps = {}) {
  const cloud = deps.cloud ?? (() => { try { return globalThis[CLOUD_SEAM] ?? null } catch (e) { return null } })
  const store = deps.store ?? null
  const persona = deps.persona ?? null // call-persona.mjs: who the agent is on this call (the host builds it; the server never sees it)
  const inFlight = new Map()
  // The sessions this host asked for and has not yet told the server are over, keyed by callId -> request key so a different call (e.g. test vs live) never kills an active call (lane-realtime-04).
  const opened = new Map()
  const requestKey = (a) => JSON.stringify([
    a.purpose === 'test' ? 'test' : 'call',
    str(a.agent) ?? '',
    str(a.roleId) ?? '',
    str(a.kyberId) ?? '',
    str(a.name) ?? '',
    str(a.sessionId) ?? '',
    str(a.language) ?? 'auto',
  ])

  /** Is the person signed in to a Kybernos server (so a session can be asked for)? An answer, never an error; no network. */
  const signedIn = () => {
    try {
      const seam = cloud()
      return seam !== null && seam !== undefined && typeof seam.call === 'function' && typeof seam.workspace === 'function' && seam.workspace() !== null
    } catch (e) { return false }
  }

  const ask = async (asked) => {
    const seam = cloud()
    // An agent the person paused, or whose budget is spent, takes no call (kybernos-cloud, agent-limits.mjs).
    let held = null
    try { const r = globalThis[Symbol.for('kybernos.agentLimits')]?.start(str(asked.kyberId) ?? ''); held = r?.ok === false ? r.why : null } catch (e) { held = null }
    if (held !== null) return { ok: false, code: 'agent-' + held, error: held === 'budget' ? 'this agent has used its budget for this month' : held === 'paused' ? 'this agent is paused' : held === 'manager' ? 'this agent has no human manager' : 'the limits of this agent cannot be read' }
    if (seam === null || seam === undefined || typeof seam.call !== 'function') return { ok: false, code: 'no-cloud', error: 'the Kybernos cloud plugin is not running: agent calls need it to sign in' }
    const raw = store !== null ? await store.readSettings() : null
    // The agent the call is for may set its own language (its Voice page); else the app's.
    const settings = (raw !== null && typeof asked.agent === 'string' && AGENT_ID_RE.test(asked.agent)) ? Object.assign({}, raw, { language: effectiveAgent(raw, asked.agent).language }) : raw
    const wanted = str(asked.language)
    const language = (wanted !== null && (wanted === 'auto' || LANG_RE.test(wanted))) ? wanted : (settings !== null && (settings.language === 'auto' || LANG_RE.test(settings.language)) ? settings.language : 'auto')
    const name = str(asked.name) === null ? '' : String(asked.name).replace(CONTROL, ' ').trim().slice(0, 60)
    const body = { language: language, purpose: asked.purpose === 'test' ? 'test' : 'call' }
    if (name !== '') body.name = name
    // Who the agent is on this call: built here, from the role's or Kaby's instructions. On the stream endpoint the page sends it itself (`systemPrompt`); on the managed-agent endpoint
    // (the one with client tools) only the server can set it, so it goes with the request (`instructions`, `introduction`: a server that does not know them ignores them). The version
    // sent is the one with the `ask_agent` tool, and only when the call has a session to ask; the stream answer below uses the one without.
    let who = null
    if (persona !== null) {
      const brief = { roleId: asked.roleId, kyberId: asked.kyberId, name: asked.name, language: language, uiLanguage: asked.uiLanguage }
      who = await persona.brief(brief)
      const withTool = (typeof asked.sessionId === 'string' && SESSION_RE.test(asked.sessionId)) ? await persona.brief(brief, { tools: true }) : who
      if (withTool !== null && typeof withTool === 'object' && typeof withTool.systemPrompt === 'string' && withTool.systemPrompt !== '') {
        body.instructions = withTool.systemPrompt
        if (typeof who.introduction === 'string' && who.introduction !== '') body.introduction = who.introduction
      }
    }
    const once = async () => {
      let r = null
      try { r = await seam.call(AGENT_SESSION_PATH, { method: 'POST', body: body }) } catch (e) { return { failed: { ok: false, code: 'server-unreachable', error: 'the Kybernos server cannot be reached (' + errText(e).slice(0, 60) + ')' } } }
      if (r === null || typeof r !== 'object') return { failed: { ok: false, code: 'server-error', error: 'no answer from the Kybernos server' } }
      return { r }
    }
    let got = await once()
    const key = requestKey(asked)
    // « A call is already open »: only auto-end sessions opened for the SAME request key (a dead tab retrying the same call), never another call (e.g. a test call killing a live call: lane-realtime-04).
    if (got.r !== undefined && got.r.status === 409 && opened.size > 0) {
      const same = Array.from(opened.entries()).filter(([, k]) => k === key).map(([id]) => id)
      if (same.length > 0) {
        for (const id of same) await end(id)
        got = await once()
      }
    }
    if (got.failed !== undefined) return got.failed
    const r = got.r
    if (r.status !== 200 && r.status !== 201) return refusal(r)
    const session = cleanSession(r.body)
    if (session === null) return { ok: false, code: 'bad-session', error: 'the Kybernos server gave a session this computer will not use' }
    if (session.callId !== undefined && UUID_RE.test(session.callId)) opened.set(session.callId, key)
    // The stream endpoint takes the prompt from the page: never from the server's answer (cleanSession drops any such field).
    if (who !== null && typeof who === 'object' && session.protocol !== 'v1') {
      if (typeof who.systemPrompt === 'string' && who.systemPrompt !== '') session.systemPrompt = who.systemPrompt
      if (session.introduction === undefined && typeof who.introduction === 'string' && who.introduction !== '') session.introduction = who.introduction
    }
    return Object.assign({ ok: true }, session)
  }

  /**
   * « This call is over »: `POST /v1/calls/end { call_id }` stops the bill of the session and of the face on it at the duration the SERVER measured (without it a call is billed at its
   * longest). Saying it twice is a success that changes nothing; a call that is not this person's, or an unknown one, is `404`, taken as « nothing left to end ». Never throws:
   * `{ ok: true, ended }` or `{ ok: false, code, error }` (the id stays in the list of open ones, so the next session asks again).
   */
  const end = async (asked) => {
    try {
      const id = (asked !== null && typeof asked === 'object') ? str(asked.callId) : str(asked)
      if (id === null || !UUID_RE.test(id)) return { ok: false, code: 'bad-call-id', error: 'no valid call id to end' }
      const seam = cloud()
      if (seam === null || seam === undefined || typeof seam.call !== 'function') return { ok: false, code: 'no-cloud', error: 'the Kybernos cloud plugin is not running' }
      let r = null
      try { r = await seam.call(CALL_END_PATH, { method: 'POST', body: { call_id: id } }) } catch (e) { return { ok: false, code: 'server-unreachable', error: 'the Kybernos server cannot be reached (' + errText(e).slice(0, 60) + ')' } }
      if (r === null || typeof r !== 'object') return { ok: false, code: 'server-error', error: 'no answer from the Kybernos server' }
      if (r.status === 200 || r.status === 201 || r.status === 404) {
        opened.delete(id)
        return { ok: true, ended: (r.body !== null && typeof r.body === 'object' && Number.isInteger(r.body.ended)) ? r.body.ended : 0 }
      }
      return refusal(r)
    } catch (e) { return { ok: false, code: 'server-error', error: errText(e).slice(0, 120) } }
  }

  /**
   * Asks the server for ONE session. Two clicks at once share one answer (one session, one bill). Never throws: `{ ok: false, code, error }` says why,
   * with a `code` the page words in the person's language (not-signed-in, no-cloud, cloud-too-old, server-unreachable, no-budget, not-in-plan,
   * workspace-refused, server-refused, server-too-old, too-many, not-configured, server-error, bad-session). A refusal also carries the
   * server's own code as `serverCode` when it gave a well-shaped one, so the page can show the real reason for a 403.
   */
  const mint = (asked) => {
    const a = (asked !== null && typeof asked === 'object') ? asked : {}
    // Dedupe only identical requests (lane-realtime-01): two different asks (e.g. purpose=test vs purpose=call, or different agents/sessions) must never share one server session.
    const key = requestKey(a)
    if (inFlight.has(key)) return inFlight.get(key)
    const run = ask(a).catch((e) => ({ ok: false, code: 'server-error', error: errText(e).slice(0, 120) }))
    inFlight.set(key, run)
    const free = () => { if (inFlight.get(key) === run) inFlight.delete(key) }
    run.then(free, free)
    return run
  }

  return { signedIn, mint, end, openCalls: () => Array.from(opened.keys()) }
}

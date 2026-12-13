// kybernos-call: the Kybernos face of the "full agent" call, host half.
//
// The face is a service of Kybernos (FlashHead on a rented graphics card): the page opens a websocket to it, sends it the portrait once and the agent's voice as it comes, and
// gets back the voice and the picture together. This file is the one place that asks for its address. Like the agent's session (call-agent.mjs) the address and a short token
// come from Kybernos's own server through the `kybernos.cloud` seam; nothing in the app, in the page or in a file holds a key of that service.
//
//   page --POST /kybernos-call/face-wake-----> host --seam--> POST /v1/calls/face-wake       wakes the card (a cold start takes minutes): at the click on the call button
//   page --POST /kybernos-call/face-session--> host --seam--> POST /v1/calls/face-sessions   { url, token }: the address of the face and a short token
//
// Two rules live here, because a card that is on costs money:
//   - the QUALITY comes from Settings, never from the page: « Smooth » (the small card) is the default, « High quality » (the big one) only when the person chose it, and a server that
//     answers « high » to a « smooth » request is refused (`bad-session`): the big card is never started on its own;
//   - a wake is sent at most once a minute per quality, whatever the page does.
// The contract with the server is docs/dev/call-agent-contract.md (« The face »). Nothing here reads a key or writes a file; the seam is injected so a test stands in a fake server.
import { CLOUD_SEAM } from './call-agent.mjs'
import { configOf } from './providers.mjs'
import { AGENT_ID_RE, effectiveAgent } from './call-store.mjs'

export const FACE_SESSION_PATH = '/v1/calls/face-sessions'
export const FACE_WAKE_PATH = '/v1/calls/face-wake'
/** The two qualities, and the model each one runs (Smooth = « lite » on the L40S card, High quality = « pro » on the H100). */
export const QUALITIES = Object.freeze({ smooth: 'lite', high: 'pro' })
export const DEFAULT_QUALITY = 'smooth'
/** Between two wakes of the same quality (ms). */
export const WAKE_EVERY_MS = 60000

const str = (v) => (typeof v === 'string' ? v : null)
const errText = (e) => (e && e.message ? String(e.message) : String(e))
const TOKEN_RE = /^[A-Za-z0-9._~+/=-]{8,4096}$/
const CODE_RE = /^[a-z0-9_.-]{1,64}$/
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])
const FACE_HOSTS = ['modal.run', 'kybernos.app', 'kybernos.dev']

/**
 * Where the page may open the face: a `wss://` address of the service's own hosts, or a loopback `ws://` (a stand-in in a test or on a development machine). Nothing else, no
 * credentials, no query (the page adds the token itself): the answer comes from a server, and a page must not be sent to an address that was made up on the way.
 */
export const faceUrlOk = (value) => {
  try {
    const u = new URL(String(value))
    if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '') return false
    if (u.protocol === 'wss:') return FACE_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))
    if (u.protocol === 'ws:') return LOOPBACK.has(u.hostname)
    return false
  } catch (e) { return false }
}

/** What the server answered, checked field by field. `null` if the session is unusable, or if it is for a bigger card than the one asked for. */
export const cleanFaceSession = (body, asked) => {
  const b = (body !== null && typeof body === 'object' && !Array.isArray(body)) ? body : null
  if (b === null || str(b.url) === null || faceUrlOk(b.url) !== true || str(b.token) === null || !TOKEN_RE.test(b.token)) return null
  const quality = (b.quality === 'smooth' || b.quality === 'high') ? b.quality : asked
  if (asked === 'smooth' && quality === 'high') return null // never the big card unless it was asked for
  const out = { url: String(b.url), token: String(b.token), quality: quality, model: QUALITIES[quality] }
  if (Number.isInteger(b.max_seconds) && b.max_seconds >= 30 && b.max_seconds <= 3600) out.maxSeconds = b.max_seconds
  if (Number.isInteger(b.expires_in) && b.expires_in >= 10 && b.expires_in <= 3600) out.expiresIn = b.expires_in
  return out
}

/** The stable code and the sentence for what went wrong. The page words each code in the person's language; none of them stops the call (it goes on as voice only). */
export const faceRefusal = (r) => {
  const code = (c, error, extra) => Object.assign({ ok: false, code: c, error }, extra ?? {})
  const said = (r.body !== null && typeof r.body === 'object' && str(r.body.error) !== null && CODE_RE.test(r.body.error)) ? r.body.error : null
  const extra = said === null ? {} : { serverCode: said }
  if (r.error === 'not_connected' || r.status === 401) return code('not-signed-in', 'sign in to Kybernos to use the face', extra)
  if (r.error === 'path_refused' || r.error === 'method_refused') return code('cloud-too-old', 'the Kybernos cloud plugin of this computer is too old for the face')
  if (r.status === 0) return code('server-unreachable', 'the Kybernos server cannot be reached' + (typeof r.error === 'string' ? ' (' + r.error.slice(0, 60) + ')' : ''))
  if (r.status === 402) return code('no-budget', 'the call budget of this account is used up', extra)
  if (r.status === 403) {
    // Only the server's own plan refusal (`call_not_in_plan`, kybernos-server calls/service.ts) is `not-in-plan`:
    // every other 403 keeps the real server code (`serverCode`, in `extra`) instead of being flattened to the plan.
    if (said === 'call_not_in_plan') return code('not-in-plan', 'the face is not part of this account’s plan', extra)
    if (said === 'workspace_not_allowed') return code('workspace-refused', 'this account is not in the team workspace the call was billed to', extra)
    return code('server-refused', 'the Kybernos server refused the face (403' + (said === null ? '' : ': ' + said) + ')', extra)
  }
  if (r.status === 404) return code('server-too-old', 'this Kybernos server does not offer the face yet')
  if (r.status === 409) return code('call-in-progress', 'a face is already open on this account', extra)
  if (r.status === 429) return code(said === 'call_throttled' ? 'throttled' : 'too-many', said === 'call_throttled' ? 'a limit of the plan is reached for the moment' : 'too many faces today, try again later', extra)
  if (r.status === 503) {
    if (said === 'face_busy') return code('face-busy', 'every face is in a call right now', extra)
    if (said === 'agent_unavailable') return code('agent-unavailable', 'the call service did not answer', extra)
    return code('not-configured', 'the face service is not set up on this Kybernos server', extra)
  }
  return code('server-error', 'the Kybernos server answered HTTP ' + String(r.status), extra)
}

/**
 * deps (all optional): `cloud()` → the kybernos-cloud seam `{ call }` or null (default: the process-global slot of that bundle), `store` → call-store.mjs (the quality setting),
 * `now()` → the clock (ms), for the wake limit.
 */
export function createFaceSessions (deps = {}) {
  const cloud = deps.cloud ?? (() => { try { return globalThis[CLOUD_SEAM] ?? null } catch (e) { return null } })
  const store = deps.store ?? null
  const now = deps.now ?? (() => Date.now())
  const wokeAt = new Map()
  let inFlight = null

  /** The quality of Settings › Audio & Video Calls › a setup's Kybernos face block. Only the settings can say `high`: a request never can. */
  // `agent`: the agent the call is for (its own quality, set on its Face page, wins over the app's), else the app's.
  const quality = async (agent) => {
    const settings = store !== null ? await store.readSettings() : null
    if (settings !== null && typeof agent === 'string' && AGENT_ID_RE.test(agent)) return effectiveAgent(settings, agent).faceQuality === 'high' ? 'high' : DEFAULT_QUALITY
    const q = configOf('kybernos', settings !== null ? settings.providers.kybernos : null).quality
    return q === 'high' ? 'high' : DEFAULT_QUALITY
  }

  const seamOf = () => { const seam = cloud(); return (seam !== null && seam !== undefined && typeof seam.call === 'function') ? seam : null }

  const ask = async (asked) => {
    const seam = seamOf()
    if (seam === null) return { ok: false, code: 'no-cloud', error: 'the Kybernos cloud plugin is not running: the face needs it to sign in' }
    const q = await quality(asked.agent)
    let r = null
    try { r = await seam.call(FACE_SESSION_PATH, { method: 'POST', body: { quality: q, purpose: asked.purpose === 'test' ? 'test' : 'call' } }) } catch (e) { return { ok: false, code: 'server-unreachable', error: 'the Kybernos server cannot be reached (' + errText(e).slice(0, 60) + ')' } }
    if (r === null || typeof r !== 'object') return { ok: false, code: 'server-error', error: 'no answer from the Kybernos server' }
    if (r.status !== 200 && r.status !== 201) return faceRefusal(r)
    const session = cleanFaceSession(r.body, q)
    if (session === null) return { ok: false, code: 'bad-session', error: 'the Kybernos server gave a face session this computer will not use' }
    return Object.assign({ ok: true, asked: q }, session)
  }

  /** Asks the server for the address of the face and a short token. Two asks at once share one answer. Never throws: `{ ok: false, code, error }` (with `serverCode` when the server gave a well-shaped refusal code). */
  const session = (asked) => {
    const a = (asked !== null && typeof asked === 'object') ? asked : {}
    const key = typeof a.agent === 'string' ? a.agent : ''
    if (inFlight !== null && inFlight.key === key) return inFlight.run
    const run = ask(a).catch((e) => ({ ok: false, code: 'server-error', error: errText(e).slice(0, 120) }))
    const mine = { key: key, run: run }
    inFlight = mine
    const free = () => { if (inFlight === mine) inFlight = null }
    run.then(free, free)
    return run
  }

  /**
   * Wakes the card (the server starts the container; it is billed as soon as it runs, so this is only asked at the click on the call button or when the Face page opens).
   * At most once a minute per quality: the second one answers `state: 'recent'` without reaching the server. Never throws.
   */
  const wake = async (asked) => {
    const agent = (asked !== null && typeof asked === 'object') ? asked.agent : undefined
    try {
      const seam = seamOf()
      if (seam === null) return { ok: false, code: 'no-cloud', error: 'the Kybernos cloud plugin is not running' }
      const q = await quality(agent)
      const at = now()
      const last = wokeAt.get(q)
      if (last !== undefined && at - last < WAKE_EVERY_MS) return { ok: true, quality: q, state: 'recent' }
      wokeAt.set(q, at)
      let r = null
      try { r = await seam.call(FACE_WAKE_PATH, { method: 'POST', body: { quality: q } }) } catch (e) { wokeAt.delete(q); return { ok: false, code: 'server-unreachable', error: 'the Kybernos server cannot be reached (' + errText(e).slice(0, 60) + ')' } }
      if (r === null || typeof r !== 'object') { wokeAt.delete(q); return { ok: false, code: 'server-error', error: 'no answer from the Kybernos server' } }
      if (r.status !== 200 && r.status !== 201 && r.status !== 202) { wokeAt.delete(q); return faceRefusal(r) }
      return { ok: true, quality: q, state: 'requested' }
    } catch (e) { return { ok: false, code: 'server-error', error: errText(e).slice(0, 120) } }
  }

  return { session, wake, quality }
}

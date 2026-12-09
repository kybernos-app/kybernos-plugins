// The e-mails, replies, calls and voice recordings (a call that records the person's voice for their number: the server's ADR 0083) Kaby asked to make and that wait for the person's « Allow » (the server's ADR 0071 § 5.4): the host half of the card above the message box.
// The server sends nothing a device asked for until the person answers; this reads what waits (`GET /v1/me/approvals/outbound`) and carries the answer
// (`POST /v1/me/approvals/outbound/{id}/decision`) with the person's own token. What the server says goes through field by field, as plain strings: the card shows the
// recipient, the subject and the words exactly, so the person allows what will really be sent.

import { createApprovalNonces } from './approval-guard.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu
const KINDS = Object.freeze(['email', 'reply', 'call', 'voice_capture', 'spokesperson'])
const DECISIONS = Object.freeze(['allowed', 'denied'])

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : null)

/** The files of a waiting e-mail as the card shows them: a plain name and a size in bytes (null when the server gave none), at most 10. */
export const filesOf = (list) => (Array.isArray(list) ? list : []).slice(0, 10)
  .map((f) => (f !== null && typeof f === 'object' ? { name: str(f.name, 200), size: Number.isSafeInteger(f.size) && f.size >= 0 ? f.size : null } : null))
  .filter((f) => f !== null && typeof f.name === 'string' && f.name !== '')

/** One waiting request as the card reads it, or null for anything that is not one. */
export const itemOf = (a) => {
  if (a === null || typeof a !== 'object' || typeof a.id !== 'string' || UUID.test(a.id) !== true || KINDS.indexOf(a.kind) < 0) return null
  const to = str(a.to, 320)
  const from = str(a.from, 320)
  if (to === null || to === '' || from === null) return null
  return {
    id: a.id,
    kind: a.kind,
    from,
    to,
    subject: str(a.subject, 400),
    text: str(a.text, 32000),
    language: a.language === 'fr' || a.language === 'en' ? a.language : null,
    // A call's price per minute as the person is billed it, in one sentence from the server (recette 2026-12 UC-04); null for anything else or an older server.
    priceText: a.kind === 'call' || a.kind === 'voice_capture' ? str(a.price_text, 200) : null,
    // The files an e-mail carries (recette 2026-12-08, UC-09): each name and size is shown before « Allow ».
    attachments: filesOf(a.attachments),
    expiresAt: str(a.expires_at, 40),
  }
}

/** `{ readState, isConnected, apiCall }` → the two operations of the card's routes. « Allow » needs the one-time value `list` handed the card for that request
 *  (approval-guard.mjs, recette UC-08): Kaby uses the same device token as the person, so only what drew the card may send. « Deny » needs none: it sends nothing. */
export function createOutboundApprovals ({ readState, isConnected, apiCall, nonces = createApprovalNonces() }) {
  /** `{ ok: true, approvals }`; a server without the route is an empty list (it sends at once, as it always did). */
  const list = async () => {
    const state = readState()
    if (!isConnected(state)) return { ok: true, approvals: [] }
    const res = await apiCall('/v1/me/approvals/outbound', { method: 'GET', token: state.token, timeoutMs: 15000 })
    if (res.status === 404) return { ok: true, approvals: [] }
    if (res.status !== 200 || res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.approvals)) return { ok: false, error: 'unreachable', status: res.status }
    return { ok: true, approvals: res.body.approvals.map(itemOf).filter((x) => x !== null).map((x) => Object.assign(x, { nonce: nonces.issue(x.id) })) }
  }

  /** `{ id, decision }` → `{ ok: true, state }`, or `{ ok: false, error }`: `late` (answered or ran out), `unknown`, or the code the server gave when it tried to send. */
  const decide = async (body) => {
    const state = readState()
    if (!isConnected(state)) return { ok: false, error: 'not_connected' }
    if (body === null || typeof body !== 'object' || typeof body.id !== 'string' || UUID.test(body.id) !== true || DECISIONS.indexOf(body.decision) < 0) return { ok: false, error: 'invalid_request' }
    const allow = body.decision === 'allowed'
    if (allow && nonces.take(body.id, body.nonce) !== true) return { ok: false, error: 'not_from_card' }
    let res
    try {
      res = await apiCall('/v1/me/approvals/outbound/' + encodeURIComponent(body.id) + '/decision', { method: 'POST', token: state.token, body: { decision: body.decision }, timeoutMs: 30000 })
    } catch (e) { res = { status: 0, body: null } }
    // The answer never reached the server (no network, a server error): the card keeps its value, so the person can tap again.
    if (allow && (typeof res.status !== 'number' || res.status === 0 || res.status >= 500)) nonces.giveBack(body.id, body.nonce)
    if (res.status === 200) return { ok: true, state: body.decision }
    const code = res.body !== null && typeof res.body === 'object' && typeof res.body.error === 'string' && /^[a-z_]{1,64}$/.test(res.body.error) ? res.body.error : 'refused'
    if (res.status === 404) return { ok: false, error: 'unknown' }
    return { ok: false, error: code, status: res.status }
  }

  return { list, decide }
}

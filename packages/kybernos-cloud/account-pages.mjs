// ── The Settings pages « My account » and « Referral »: the host half ────────────────────────────────────────────
//
// What a device token may read of the person's own account (profile, plan, signed-in devices, referral card) and the one thing it does there
// (use somebody's referral code). Everything that commits the account (password, second factor, signing a device out, export, deletion, payment)
// stays in the browser: the server refuses a device token for most of it, and the page only opens the web page there (the console link).
//
// Pure where it can be: the server is reached through `deps.apiCall`, and every answer is reduced to what the page shows. The token stays here.
// What is printed is checked, not trusted: a card that is missing a part, or contradicts itself, is an error and never a card with holes.

import { encodeQr } from './qr.mjs'

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** The shape of a referral code (the server's own: eight characters of its alphabet), whatever case and spaces around it; null otherwise. */
export const referralCodeOf = (text) => {
  const s = typeof text === 'string' ? text.trim() : ''
  if (s.length !== 8) return null
  let out = ''
  for (const c of s) {
    const up = c >= 'a' && c <= 'z' ? c.toUpperCase() : c
    if (REF_ALPHABET.indexOf(up) < 0) return null
    out += up
  }
  return out
}

/** A sum as the server writes it: a decimal number of dollars. */
const USD_RE = /^\d{1,12}(\.\d{1,9})?$/
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isCount = (n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1e9
const isDate = (s) => typeof s === 'string' && s.length <= 40 && Number.isFinite(Date.parse(s))
const isUsd = (s) => typeof s === 'string' && USD_RE.test(s)
/** A line of text a server wrote, flattened and cut, or null. */
const line = (v, max) => {
  if (typeof v !== 'string') return null
  const flat = v.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim()
  return flat === '' ? null : flat.slice(0, max)
}

/** The link to share: the server's, when it is a plain web address of this very code (`/r/<code>` or `/join/<code>`), else the server's own address of it. */
export const referralLink = (code, shared, base) => {
  try {
    const u = new URL(String(shared))
    if ((u.protocol === 'https:' || u.protocol === 'http:') && (u.pathname === '/r/' + code || u.pathname === '/join/' + code) && u.search === '' && u.hash === '' && u.username === '' && u.password === '') return u.href
  } catch (e) { /* not an address */ }
  try { return new URL('/r/' + code, String(base)).href } catch (e) { return null }
}

/** `GET /v1/referral` as the page shows it, or null when the answer is not a card (the same checks as the web app's: ADR 0010 § 5). The account id is not relayed. */
export const referralCardView = (b, base) => {
  if (!isPlain(b) || typeof b.code !== 'string' || referralCodeOf(b.code) !== b.code || typeof b.referred !== 'boolean') return null
  if (!isCount(b.redeemed) || !isUsd(b.earned_usd)) return null
  let offer = null
  if (b.offer !== null) {
    const o = b.offer
    if (!isPlain(o) || !isUsd(o.amount_usd)) return null
    if (o.valid_days !== null && !(isCount(o.valid_days) && o.valid_days >= 1 && o.valid_days <= 3650)) return null
    if (o.ends_at !== null && !isDate(o.ends_at)) return null
    offer = { amount_usd: o.amount_usd, valid_days: o.valid_days, ends_at: o.ends_at }
  }
  // A yes carries no reason, a no carries one (a code, never words), and a yes cannot sit next to « has used a code » or « no offer can be used ».
  if (typeof b.can_redeem !== 'boolean') return null
  if (b.can_redeem ? b.cannot_redeem !== null : !(typeof b.cannot_redeem === 'string' && /^[a-z_]{1,40}$/.test(b.cannot_redeem))) return null
  if (b.can_redeem && (b.referred || offer === null)) return null
  const left = isPlain(b.capacity) ? b.capacity.people_left : undefined
  if (!(left === null || isCount(left))) return null
  const raw = b.people === undefined ? [] : b.people
  if (!Array.isArray(raw) || raw.length > 50) return null
  const people = []
  for (const q of raw) {
    if (!isPlain(q) || !isDate(q.at) || !isUsd(q.reward_usd)) return null
    if (!(q.who === null || (typeof q.who === 'string' && q.who.length >= 1 && q.who.length <= 80))) return null
    people.push({ at: q.at, who: q.who === null ? null : line(q.who, 80), reward_usd: q.reward_usd })
  }
  const link = referralLink(b.code, b.share_url, base)
  if (link === null) return null
  return { code: b.code, share_url: link, offer, redeemed: b.redeemed, earned_usd: b.earned_usd, people, referred: b.referred, can_redeem: b.can_redeem, cannot_redeem: b.cannot_redeem, people_left: left }
}

/** The most devices the page lists; the rest is counted (« Manage » opens the whole list in the browser). */
export const DEVICES_SHOWN = 8
/** `GET /v1/sessions` as the page shows it: this device first, then the most recently used. Never an id or a digest. Null when the answer is not a list. */
export const devicesView = (b) => {
  if (!isPlain(b) || !Array.isArray(b.sessions)) return null
  const rows = []
  for (const s of b.sessions) {
    if (!isPlain(s) || (s.kind !== 'device' && s.kind !== 'browser') || typeof s.current !== 'boolean') continue
    rows.push({ kind: s.kind, label: line(s.label, 80), client: line(s.client, 80), last_used_at: isDate(s.last_used_at) ? s.last_used_at : null, created_at: isDate(s.created_at) ? s.created_at : null, current: s.current })
  }
  const stamp = (s) => Date.parse(s.last_used_at || s.created_at || '') || 0
  rows.sort((a, b2) => (a.current === b2.current ? stamp(b2) - stamp(a) : (a.current ? -1 : 1)))
  return { total: rows.length, list: rows.slice(0, DEVICES_SHOWN) }
}

/** `GET /v1/me` as the page shows it, or null. `has_password` and `mfa` are null when the server does not say (an older server): the page then states nothing. */
export const profileView = (b) => {
  if (!isPlain(b)) return null
  const email = line(b.email, 254)
  if (email === null || !email.includes('@')) return null
  return {
    email,
    name: line(b.name, 120),
    plan: line(b.plan, 40),
    mfa: typeof b.mfa === 'boolean' ? b.mfa : null,
    has_password: typeof b.has_password === 'boolean' ? b.has_password : null,
  }
}

/** The refusals of `POST /v1/referral/redeem` the page has its own words for. Any other answer is « we cannot tell ». */
export const REDEEM_REFUSALS = Object.freeze(['invalid_code', 'email_not_verified', 'email_not_accepted', 'not_new', 'already_referred', 'no_offer', 'offer_exhausted', 'daily_limit', 'cap_reached', 'same_network', 'rate_limited', 'busy'])

/**
 * The three routes. `deps`: `apiCall(path, { method, token, body })` → `{ status, body }` (status 0: no answer), `readState`, `isConnected`,
 * `sessionEndedBy(res, token)`, `serverIdentity()`, `apiBase()`, and `personalPlan(state)` → `{ label, key, usage }` or null (the person's own space).
 */
export const createAccountPages = (deps) => {
  const signedOut = () => ({ ok: false, connected: false, status: 'none' })
  const revoked = () => ({ ok: false, connected: false, status: 'revoked', error: 'session_ended' })
  /** A read that did not give what was asked: the server's silence is named (which server), anything else is a refusal with its status. */
  const failed = (res) => (res.status === 0 ? { ok: false, connected: true, error: 'injoignable', server: deps.serverIdentity() } : { ok: false, connected: true, error: 'refuse', status: res.status })

  const account = async () => {
    const state = deps.readState()
    if (deps.isConnected(state) !== true) return signedOut()
    const token = state.token
    const [me, sessions, plan] = await Promise.all([
      deps.apiCall('/v1/me', { token }),
      deps.apiCall('/v1/sessions', { token }),
      deps.personalPlan(state).catch(() => null),
    ])
    // `/v1/sessions` is the one that decides the connection is over: an older server answers `/v1/me` differently (see the profile refresh).
    if (await deps.sessionEndedBy(sessions, token)) return revoked()
    if (me.status !== 200) return failed(me)
    const profile = profileView(me.body)
    if (profile === null) return { ok: false, connected: true, error: 'refuse', status: me.status }
    // A list that could not be read is `null` (the page says so), never an empty list.
    return { ok: true, connected: true, profile, plan, devices: sessions.status === 200 ? devicesView(sessions.body) : null }
  }

  const referral = async () => {
    const state = deps.readState()
    if (deps.isConnected(state) !== true) return signedOut()
    const res = await deps.apiCall('/v1/referral', { token: state.token })
    if (await deps.sessionEndedBy(res, state.token)) return revoked()
    // A cloud computer holds a token of its own, and the server keeps the referral for the person's own sign-in: asking again changes nothing, the page sends to the web (R22-72).
    if (res.status === 403) return { ok: false, connected: true, error: 'browser' }
    if (res.status !== 200) return failed(res)
    const card = referralCardView(res.body, deps.apiBase())
    if (card === null) return { ok: false, connected: true, error: 'invalid_card' }
    // The QR code of the link, for « Share on mobile » (batch 5 item 5): modules only, drawn by the page; none when the link cannot be encoded.
    let qr = null
    try { const q = encodeQr(card.share_url, { ecc: 'M' }); qr = { size: q.size, modules: q.modules } } catch (e) { qr = null }
    return { ok: true, connected: true, card, qr }
  }

  const redeem = async (req, body) => {
    const state = deps.readState()
    if (deps.isConnected(state) !== true) return signedOut()
    const code = referralCodeOf(isPlain(body) ? body.code : '')
    // A text that cannot be a code is answered here: the server allows five tries an hour, and this one would spend one for nothing.
    if (code === null) return { ok: false, error: 'invalid_code' }
    const res = await deps.apiCall('/v1/referral/redeem', { method: 'POST', token: state.token, body: { code } })
    if (await deps.sessionEndedBy(res, state.token)) return revoked()
    const b = isPlain(res.body) ? res.body : null
    if (res.status === 200 && b !== null && b.ok === true && isUsd(b.reward_usd)) {
      // `null` is « does not expire », the server's word; an end that cannot be read is left out, never turned into that promise.
      const end = isDate(b.valid_until) ? { valid_until: b.valid_until } : (b.valid_until === null ? { valid_until: null } : {})
      return { ok: true, reward_usd: b.reward_usd, ...end }
    }
    const error = b !== null && typeof b.error === 'string' ? b.error : ''
    if (res.status >= 400 && REDEEM_REFUSALS.includes(error)) return { ok: false, error }
    // A server that wants the person's own browser session for this: the page opens the web page instead.
    if (res.status === 403 && error === 'session_required') return { ok: false, error: 'browser' }
    return { ok: false, error: 'unknown' }
  }

  return { account, referral, redeem }
}

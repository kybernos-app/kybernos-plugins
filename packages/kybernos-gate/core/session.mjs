// The gate's own session cookie: a signed, expiring token. Same shape as DSH's cookie (`v1.<body>.<hmac>`),
// but the gate's own name and secret, so one never validates the other.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// Over HTTPS the gate's cookie is `__Host-` prefixed: the browser then refuses it unless it is `Secure`, `Path=/` and has no
// `Domain`, so a sibling host of the same site (another person's computer under one registrable domain) cannot set it for us
// (cookie tossing). The plain name is kept only for plain-HTTP local use, where the prefix is impossible, and is never READ
// over HTTPS: a copy of it there may have been tossed by a sibling.
export const SESSION_COOKIE = 'kybernos_gate'
export const HOST_SESSION_COOKIE = '__Host-kybernos_gate'
/** Every name the gate's own cookie has had: none of them is ever forwarded to DSH. */
export const GATE_COOKIES = [HOST_SESSION_COOKIE, SESSION_COOKIE]
/** The only name the gate reads and writes for a request served over HTTPS (`secure`) or plain HTTP. */
export const sessionCookieName = (secure) => (secure ? HOST_SESSION_COOKIE : SESSION_COOKIE)

const b64 = (buf) => Buffer.from(buf).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '')
const unb64 = (text) => (/^[A-Za-z0-9_-]+$/u.test(text) ? Buffer.from(text.replaceAll('-', '+').replaceAll('_', '/'), 'base64') : null)
const mac = (secret, body) => createHmac('sha256', secret).update(body).digest()

/**
 * Create a session value valid for `ttlMs` from `now`. `person` is who the platform said came in (a cloud computer), `from` the
 * session this one was made from (an application's): ending that one ends this one.
 */
export function signSession (secret, { now = Date.now(), ttlMs, person, from, generation }) {
  const body = b64(Buffer.from(JSON.stringify({ v: 1, iat: now, exp: now + ttlMs, sid: b64(randomBytes(12)), ...(person === undefined ? {} : { p: person }), ...(from === undefined ? {} : { from }), ...(generation === undefined ? {} : { generation }) }), 'utf8'))
  return `v1.${body}.${b64(mac(secret, body))}`
}

/** The payload of a valid, unexpired session value; null for anything else. Constant-time on the signature. */
export function verifySession (secret, value, now = Date.now()) {
  if (typeof value !== 'string' || value.length > 512) return null
  const parts = value.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1') return null
  const given = unb64(parts[2])
  const want = mac(secret, parts[1])
  if (given === null || given.length !== want.length || !timingSafeEqual(given, want)) return null
  const raw = unb64(parts[1])
  if (raw === null) return null
  let payload
  try { payload = JSON.parse(raw.toString('utf8')) } catch (e) { return null }
  if (payload === null || typeof payload !== 'object' || payload.v !== 1 || !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp)) return null
  return payload.exp > now && payload.iat <= now + 60000 ? payload : null
}

/** `name=value; Max-Age=…; Path=/; HttpOnly; SameSite=Strict[; Secure]`. Names and values must be cookie-safe. */
export function serializeCookie (name, value, { maxAgeSeconds, secure }) {
  if (!/^[A-Za-z0-9_.-]+$/u.test(name) || !/^[A-Za-z0-9_.-]*$/u.test(value)) throw new Error('cookie name or value is not cookie-safe')
  // The browser drops a prefixed cookie that is not Secure: refuse it here rather than hand out a cookie that silently never sticks.
  if (/^__(Host|Secure)-/u.test(name) && !secure) throw new Error('a __Host- or __Secure- cookie must be Secure')
  return `${name}=${value}; Max-Age=${maxAgeSeconds}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
}

/** The header that deletes a cookie. */
export const clearCookie = (name, { secure }) => serializeCookie(name, '', { maxAgeSeconds: 0, secure })

/** Value of one cookie in a Cookie header, or undefined. */
export function readCookie (header, name) {
  if (typeof header !== 'string') return undefined
  for (const segment of header.split(';')) {
    const at = segment.indexOf('=')
    if (at > 0 && segment.slice(0, at).trim() === name) return segment.slice(at + 1).trim()
  }
  return undefined
}

/** The Cookie header without `name` (one name or a list); undefined when nothing is left (so no empty header is forwarded). */
export function stripCookie (header, name) {
  if (typeof header !== 'string') return undefined
  const names = new Set([].concat(name))
  const kept = header.split(';').filter((segment) => { const at = segment.indexOf('='); return !(at > 0 && names.has(segment.slice(0, at).trim())) }).map((s) => s.trim()).filter(Boolean)
  return kept.length === 0 ? undefined : kept.join('; ')
}

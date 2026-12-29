// Who sits at the page for local workspace reads, AFTER the caller has
// authenticated the request with writeGuard (signed DSH session cookie and
// strict origin). This module adds no cookie/auth check of its own.
//
// A paired-phone tunnel is recognised first (the local relay replays the
// computer's cookie and adds x-kybernos-tunnel), so it can never become the
// local owner here. Without a tunnel:
//  - a present x-kybernos-person must be a fresh HMAC signed with DSH's session
//    secret (the Gate protocol: v1.<id>.<at>.<hmac-sha256 base64url> over
//    "kybernos-person\n<id>\n<at>", 5 minutes). A valid id equal to the cloud
//    account id from kybernos.person is the owner; another valid id is a named
//    person; an invalid/expired/forged header is nobody and never falls back.
//  - without that header, only a direct loopback request (loopback Host and,
//    when present, loopback socket peer; no Forwarded/X-Forwarded-*/X-Real-IP/
//    Via marker) is the local owner. Everything else is null.
//
// Gate strips any incoming x-kybernos-person before forwarding and signs its
// own header. A valid signature cannot be produced by a hostile client, but it
// is a bearer value for five minutes: it does not prove the transport path
// (forwarded headers are unsigned and replay of a captured value looks valid).
import { createHmac, timingSafeEqual } from 'node:crypto'
import { sessionSource } from './session-guard.mjs'

export const PERSON_HEADER = 'x-kybernos-person'
export const TUNNEL_HEADER = 'x-kybernos-tunnel'

const LIFE_MS = 5 * 60 * 1000
const PERSON_SHAPE = /^v1\.([A-Za-z0-9-]{8,64})\.(\d{10,16})\.([A-Za-z0-9_-]{43})$/
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const FORWARDED_HEADERS = Object.freeze([
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-real-ip',
  'via',
])
const PERSON_SEAM = Symbol.for('kybernos.person')

/** Lower-case header lookup that also accepts a plain object whose keys kept their case. */
function headerOf (headers, name) {
  if (headers === null || typeof headers !== 'object') return undefined
  if (Object.hasOwn(headers, name)) return headers[name]
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) return headers[key]
  }
  return undefined
}

/**
 * The person id carried by a Gate header, or null when the value is malformed,
 * old/future beyond 5 minutes, the secret is not a non-empty Buffer, or the
 * HMAC does not match. Identical to packages/kybernos-gate/core/person-header.mjs
 * and packages/kybernos-db/page-person.mjs.
 */
export function readPersonHeader (value, secret, now) {
  const match = typeof value === 'string' ? PERSON_SHAPE.exec(value) : null
  if (match === null || !Buffer.isBuffer(secret) || secret.byteLength === 0) return null
  if (typeof now !== 'number' || !Number.isFinite(now)) return null
  if (Math.abs(now - Number(match[2])) > LIFE_MS) return null
  const want = createHmac('sha256', secret).update('kybernos-person\n' + match[1] + '\n' + match[2]).digest()
  const have = Buffer.from(match[3], 'base64url')
  return have.length === want.length && timingSafeEqual(want, have) ? match[1] : null
}

/** Cloud account id from the kybernos.person seam, or null when nobody is signed in / unreadable. */
function cloudAccountId () {
  try {
    const seam = globalThis[PERSON_SEAM]
    if (seam === null || (typeof seam !== 'object' && typeof seam !== 'function')) return null
    const id = typeof seam.id === 'function' ? seam.id() : (typeof seam.id === 'string' ? seam.id : null)
    return typeof id === 'string' && id.length > 0 ? id : null
  } catch (e) {
    return null
  }
}

/** A direct loopback request, never one carrying a forwarding marker. */
function isDirectLoopback (req, headers) {
  if (FORWARDED_HEADERS.some((name) => headerOf(headers, name) !== undefined)) return false
  const host = headerOf(headers, 'host')
  if (typeof host !== 'string' || !LOOPBACK_HOST.test(host)) return false
  const socket = req.socket
  if (socket !== null && typeof socket === 'object' && socket.remoteAddress !== undefined && socket.remoteAddress !== null) {
    if (typeof socket.remoteAddress !== 'string' || !LOOPBACK_ADDRESSES.has(socket.remoteAddress)) return false
  }
  return true
}

/**
 * Resolve who sits at an already authenticated request:
 *   { kind: 'owner' }          direct loopback local owner, or a valid Gate
 *                              header naming the signed-in cloud account
 *   { kind: 'person', id }     another valid Gate-signed person
 *   { kind: 'phone' }          a tunnelled request (checked first)
 *   null                       unknown, forwarded without a valid Gate header,
 *                              or a malformed/forged/expired header
 * Never throws.
 */
export function pageSeat (req) {
  try {
    if (req === null || typeof req !== 'object') return null
    const headers = req.headers
    if (headers === null || typeof headers !== 'object') return null
    if (headerOf(headers, TUNNEL_HEADER) !== undefined) return { kind: 'phone' }
    const given = headerOf(headers, PERSON_HEADER)
    if (given !== undefined) {
      let secret = null
      let now = null
      try {
        secret = sessionSource.secret()
        now = sessionSource.now()
      } catch (e) {
        return null
      }
      const id = readPersonHeader(given, secret, now)
      if (id === null) return null
      return cloudAccountId() === id ? { kind: 'owner' } : { kind: 'person', id }
    }
    return isDirectLoopback(req, headers) ? { kind: 'owner' } : null
  } catch (e) {
    return null
  }
}

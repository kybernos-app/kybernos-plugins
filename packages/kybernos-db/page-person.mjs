// Who is at the page, for the signature of a change made by hand (core/sign.mjs).
//
// On a cloud computer several people may open one DSH, and DSH's own cookie does not say which. Kybernos Gate knows: it was told when it redeemed the person's link. It passes the id in
// `x-kybernos-person`, signed with DSH's session secret, which both sides already hold (packages/kybernos-gate/core/person-header.mjs writes it; the two tests share one vector). A header
// that is not signed, or is old, is worth nothing, so a browser cannot name somebody else, even through a gate that does not know this header yet.
//
// Behind a gate that names nobody the person is unknown, and is left out: the account of the computer is its owner's, not proof of who is there. Only on this computer's own address
// (loopback) is the person taken to be the one signed in.

import { createHmac, timingSafeEqual } from 'node:crypto'
import { accountPerson } from './agent/signer.mjs'
import { sessionSource } from './session-guard.mjs'

export const PERSON_HEADER = 'x-kybernos-person'
const LIFE_MS = 5 * 60 * 1000
const SHAPE = /^v1\.([A-Za-z0-9-]{8,64})\.(\d{10,16})\.([A-Za-z0-9_-]{43})$/

/** The person id of a header value, or null. */
export function readPersonHeader (value, secret, now) {
  const m = typeof value === 'string' ? SHAPE.exec(value) : null
  if (m === null || !Buffer.isBuffer(secret) || secret.byteLength === 0 || Math.abs(now - Number(m[2])) > LIFE_MS) return null
  const want = createHmac('sha256', secret).update('kybernos-person\n' + m[1] + '\n' + m[2]).digest()
  const have = Buffer.from(m[3], 'base64url')
  return have.length === want.length && timingSafeEqual(want, have) ? m[1] : null
}

const isLoopback = (host) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL('http://' + host).hostname) } catch (e) { return false } }

/** `{ id?, name? }` of whoever made this request, or undefined when it is not known. */
export function pagePerson (req, account = accountPerson) {
  try {
    const signedIn = account()
    const id = readPersonHeader(req.headers[PERSON_HEADER], sessionSource.secret(), sessionSource.now())
    if (id !== null) return signedIn !== undefined && signedIn.id === id ? signedIn : { id }
    return isLoopback(req.headers.host) ? signedIn : undefined
  } catch (e) { return undefined }
}

/**
 * Who is at the page, for their rights (access/): `{ owner: true, person? }` for the owner of this Kybernos, `{ owner: false, person }` for somebody else the gate names, null when nobody can
 * say. On this computer's own address it is the owner, signed in to the account or not.
 */
export function pageSeat (req, account = accountPerson) {
  try {
    const signedIn = account()
    const given = req.headers[PERSON_HEADER]
    if (given === undefined) return isLoopback(req.headers.host) ? { owner: true, ...(signedIn === undefined ? {} : { person: signedIn }) } : null
    const id = readPersonHeader(given, sessionSource.secret(), sessionSource.now())
    if (id === null) return null
    return signedIn !== undefined && signedIn.id === id ? { owner: true, person: signedIn } : { owner: false, person: { id } }
  } catch (e) { return null }
}

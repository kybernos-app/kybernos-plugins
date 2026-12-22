// Tells DSH who is at the browser. DSH's own cookie names nobody, so on a computer several people may open, what each one changes by hand would be signed alike.
//
// The id is signed with DSH's session secret (dsh-session.mjs already reads it to mint the cookie), so that the reader never has to trust a header a browser could have sent. It is set on
// the request that goes to DSH only: the browser never sees it. Read by packages/kybernos-db/page-person.mjs; the two tests share one vector.
import { createHmac } from 'node:crypto'

export const PERSON_HEADER = 'x-kybernos-person'
const PERSON = /^[A-Za-z0-9-]{8,64}$/

/** The header's value, or null when the session names nobody or the secret cannot be read. */
export function personHeader (person, secret, now) {
  if (typeof person !== 'string' || !PERSON.test(person) || !Buffer.isBuffer(secret) || secret.byteLength === 0) return null
  const at = String(now)
  return `v1.${person}.${at}.${createHmac('sha256', secret).update(`kybernos-person\n${person}\n${at}`).digest('base64url')}`
}

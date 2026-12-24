// Who may read the projects of one business base: the `lookupGrant` of `projectReadHandler` (routes.mjs), backed by a private JSON file an administrator keeps. Opt-in: a server that
// wants it names the file; nothing here looks for one, creates one or writes one.
//
//   { "version": 1, "db": "<ULID>", "grants": [{ "id": "<person id>", "kind": "member", "role": "<profile id>", "status": "active" }] }
//
// `kind` is `person` with the role `owner`, or `member` with the id of a profile of the base; `status` is `active` or `revoked`. The file is read again on every call, so a revocation
// counts from the next request. One thing wrong anywhere refuses the whole file, for everybody: a policy that can be read two ways gives no rights. A role comes from this file only,
// never from the person's role in a cloud workspace.
//
// The file belongs in a folder only the administrator writes to, away from the folder of the bases. It must be a regular file of the account this process runs as, closed to everyone
// else (0600 or 0400). Where that cannot be checked (Windows has neither the owner nor the open flags), nobody is granted anything.

import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { isPlain, isUlid, PROFILE_ID, RESERVED_IDS } from '../core/index.mjs'

/** The biggest policy file read, in bytes. */
export const GRANTS_MAX_BYTES = 64 * 1024

/** The person id PERSON_HEADER carries: keep it the same as in `SHAPE` (page-person.mjs). */
const PERSON_ID = /^[A-Za-z0-9-]{8,64}$/
const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants
const VERIFIABLE = typeof process.geteuid === 'function' && [O_NOFOLLOW, O_NONBLOCK].every((flag) => Number.isInteger(flag) && flag > 0)

const hasExactly = (value, keys) => isPlain(value) && Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k))

/** The folder that holds the file: a real one, of this account or root, that nobody else can write to. */
function trustedFolder (dir, uid) {
  const s = lstatSync(dir)
  return s.isDirectory() && (s.uid === uid || s.uid === 0) && (s.mode & 0o022) === 0
}

/** The text of the policy file, or null. Everything is checked on the open file, not on its path, so it cannot be swapped between the check and the read. */
function readPrivate (file, home) {
  const uid = process.geteuid()
  if (!trustedFolder(dirname(file), uid)) return null
  // Keep the authority outside the data it governs, including through aliases.
  const path = relative(realpathSync(home), realpathSync(dirname(file)))
  if (path !== '..' && !path.startsWith('..' + sep)) return null
  // a link is refused by O_NOFOLLOW; O_NONBLOCK keeps a FIFO from holding the process until somebody writes to it
  const fd = openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  try {
    const before = fstatSync(fd, { bigint: true })
    const mode = before.mode & 0o7777n
    if (!before.isFile() || before.nlink !== 1n || before.uid !== BigInt(uid) || (mode !== 0o600n && mode !== 0o400n) || before.size > BigInt(GRANTS_MAX_BYTES)) return null
    const bytes = Buffer.alloc(GRANTS_MAX_BYTES + 1)
    let length = 0
    while (length < bytes.length) {
      const n = readSync(fd, bytes, length, bytes.length - length, null)
      if (n === 0) break
      length += n
    }
    // changed while it was read: what was read may be half of one policy and half of another
    const after = fstatSync(fd, { bigint: true })
    if (length > GRANTS_MAX_BYTES || BigInt(length) !== after.size || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs) return null
    return bytes.toString('utf8', 0, length)
  } finally { closeSync(fd) }
}

function validGrant (g) {
  if (!hasExactly(g, ['id', 'kind', 'role', 'status'])) return false
  if (typeof g.id !== 'string' || !PERSON_ID.test(g.id) || typeof g.role !== 'string') return false
  if (g.status !== 'active' && g.status !== 'revoked') return false
  return g.kind === 'person' ? g.role === 'owner' : g.kind === 'member' && PROFILE_ID.test(g.role) && !RESERVED_IDS.includes(g.role)
}

/** The grants of a policy written for this base, or null when anything in it is unknown, missing or said twice. */
function grantsOf (text, db) {
  const policy = JSON.parse(text)
  if (!hasExactly(policy, ['version', 'db', 'grants']) || policy.version !== 1 || policy.db !== db || !Array.isArray(policy.grants)) return null
  if (!policy.grants.every(validGrant) || new Set(policy.grants.map((g) => g.id)).size !== policy.grants.length) return null
  // JSON.parse keeps the last of two equal keys and says nothing. No valid value holds a space or needs an escape, so without its spaces the text must be exactly what was understood.
  return text.replace(/[ \t\r\n]+/g, '') === JSON.stringify(policy) ? policy.grants : null
}

/**
 * The `lookupGrant` of one base: `({ db, id }) => { db, id, kind, role, status: 'active' } | null`. Synchronous, no cache; it never throws and never logs: null is the only refusal.
 * `file` is the absolute path of the policy outside the application `home`; `db` is the business base id. All come from the server, never from a request.
 */
export function projectGrants ({ file, db, home } = {}) {
  const usable = VERIFIABLE && isUlid(db) && typeof home === 'string' && resolve(home) === home && typeof file === 'string' && resolve(file) === file
  return function lookupGrant (request) {
    try {
      const { db: asked, id } = request
      if (!usable || asked !== db || typeof id !== 'string' || !PERSON_ID.test(id)) return null
      const text = readPrivate(file, home)
      const grant = text === null ? undefined : grantsOf(text, db)?.find((g) => g.id === id)
      return grant?.status === 'active' ? { db, id, kind: grant.kind, role: grant.role, status: 'active' } : null
    } catch (e) { return null }
  }
}

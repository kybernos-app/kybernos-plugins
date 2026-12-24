// Shared authorization and one-shot approval for the isolated Project endpoints.
// Each call owns its own waiting room: a token is never valid on the other endpoint.
import { randomBytes, randomUUID } from 'node:crypto'
import { isPlain, isUlid, PROFILE_ID, RESERVED_IDS, sameJson } from '../core/index.mjs'
import { readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'

/** How long a preview can be confirmed. */
export const APPROVAL_TTL_MS = 5 * 60 * 1000
/** The most previews kept in memory: one more is refused. */
export const APPROVAL_WAITING_MAX = 1000
/** The most previews kept for one person: one more takes the place of their oldest. */
export const APPROVAL_PER_ACTOR_MAX = 20

/** The person id PERSON_HEADER carries: keep it the same as in `SHAPE` (page-person.mjs). */
const PERSON_ID = /^[A-Za-z0-9-]{8,64}$/

export const refuse = (error) => ({ ok: false, error })
export const isPerson = (v) => typeof v === 'string' && PERSON_ID.test(v)

/** What a port answers, its properties read once. An exception or a promise is no answer. */
export function ask (port, question) {
  try {
    const answer = port(question)
    if (typeof answer?.then === 'function') {
      // nobody waits for it: its failure must not become an unhandled rejection, which stops the process
      Promise.resolve(answer).catch(() => {})
      return undefined
    }
    return isPlain(answer) ? { ...answer } : answer
  } catch (e) { return undefined }
}

/** Whether an answer is exactly `expected`: the same keys, the same values. */
export const says = (answer, expected) => isPlain(answer) && Reflect.ownKeys(answer).length === Object.keys(expected).length &&
  Object.entries(expected).every(([k, v]) => Object.hasOwn(answer, k) && answer[k] === v)

export function projectApproval ({ service, db: baseId, space, lookupGrant, isPublished, now = Date.now }) {
  /** `token → { request, state, until }`, oldest first. */
  const waiting = new Map()

  /** The actor as `api.as` takes it, or null. */
  const actorOf = (id) => {
    const grant = ask(lookupGrant, { db: baseId, space, id })
    if (!says(grant, { db: baseId, space, id, kind: grant?.kind, role: grant?.role, status: 'active', write: true })) return null
    const { kind, role } = grant
    const member = kind === 'member' && typeof role === 'string' && PROFILE_ID.test(role) && !RESERVED_IDS.includes(role)
    return (kind === 'person' && role === 'owner') || member ? { kind, role, id } : null
  }

  /** The base this door is bound to, or null when it is not the live, unpublished business base. */
  const openBase = () => {
    if (!isUlid(baseId) || typeof space !== 'string' || space.trim() === '') return null
    if (readBusiness(pathsOf(service.dir).business).db !== baseId || ask(isPublished, baseId) !== false) return null
    const opened = service.byId(baseId)
    return opened.ok && opened.db.published !== true && opened.db.info().archived === null ? opened.db : null
  }

  /** Keeps a preview and gives its token, or null when there is no room. */
  const keep = (entry, t) => {
    for (const [token, e] of waiting) if (!(t < e.until)) waiting.delete(token)
    const own = [...waiting].filter(([, e]) => e.request.actor === entry.request.actor)
    if (own.length >= APPROVAL_PER_ACTOR_MAX) waiting.delete(own[0][0])
    if (waiting.size >= APPROVAL_WAITING_MAX) return null
    const token = randomBytes(32).toString('base64url')
    waiting.set(token, entry)
    return token
  }

  const hold = (request, state) => {
    const t = now()
    if (!Number.isFinite(t)) return refuse('failed')
    const until = t + APPROVAL_TTL_MS
    const token = keep({ request, state, until }, t)
    return token === null ? refuse('busy') : { ok: true, token, expiresAt: until }
  }

  const commit = (look, write, { outermost = false } = {}) => ({ actor, token, confirm }) => {
    if (confirm !== true || !isPerson(actor) || typeof token !== 'string') return refuse('invalid')
    const held = waiting.get(token)
    // somebody else's token is answered like one that does not exist, and stays good for its owner
    if (held === undefined || held.request.actor !== actor) return refuse('expired')
    // used once, whatever comes of it
    waiting.delete(token)
    const valid = t => Number.isFinite(t) && t >= held.until - APPROVAL_TTL_MS && t < held.until
    if (!valid(now())) return refuse('expired')
    const db = openBase()
    if (db === null) return refuse('unavailable')
    // the approval is an id of its own: the journal is read by others, the token is never written
    const sign = { person: { id: actor }, approval: randomUUID(), approver: { id: actor } }
    return db.together(() => {
      const seen = look(held.request, db)
      if (!seen.ok) return seen
      if (!sameJson(seen.state, held.state)) return refuse('changed')
      // BEGIN IMMEDIATE may have waited behind another writer. Recheck after the lock and authority reads.
      if (!valid(now())) return refuse('expired')
      return write(seen.actor, held.state, sign)
    }, { outermost })
  }

  const guarded = (fn) => (input) => { try { return fn(input) } catch (e) { return refuse('failed') } }
  return Object.freeze({
    actorOf, openBase, hold, guarded, commit,
    cancel: guarded(({ actor, token }) => {
      if (!isPerson(actor) || waiting.get(token)?.request.actor !== actor) return refuse('expired')
      waiting.delete(token)
      return { ok: true }
    }),
  })
}

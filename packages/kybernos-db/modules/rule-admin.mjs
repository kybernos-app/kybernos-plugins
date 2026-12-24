// Local only. The host resolves the actor, checks ownership and excludes publication (including in-flight publication).
// Never mount this as a generic write tool. A preview is an exact replacement for ONE table, including an empty list to disable.
import { randomBytes } from 'node:crypto'
import { evaluateRules } from '../core/rules.mjs'
import { sameJson } from '../core/index.mjs'

const denied = error => ({ ok: false, error })
const guarded = fn => request => { try { return fn(request) } catch { return denied('unavailable') } }
const ttl = 300000

export function ruleAdmin ({ db, authorize, now = Date.now }) {
  const pending = new Map()
  const allowed = actor => {
    if (typeof actor !== 'string' || !actor.trim() || actor.length > 64 || db.published || db.info().archived !== null) return false
    const result = authorize({ actor, db: db.info().id })
    if (typeof result?.then === 'function') { Promise.resolve(result).catch(() => {}); return false }
    return result === true
  }
  const preview = guarded(({ actor, object, rules, samples }) => {
    if (!allowed(actor)) return denied('forbidden')
    const expected = db.fingerprint()
    const table = db.objects().find(o => o.key === object)
    if (!table || table.log || !Array.isArray(samples) || samples.length > 32) return denied('invalid-input')
    const valid = evaluateRules({ object: table, rules, event: 'load', before: null, after: {}, readable: [] })
    if (!valid.ok) return valid
    const next = structuredClone(rules)
    const previous = db.recordRules(object)
    if (sameJson(previous, next)) return denied('unchanged')
    const results = []
    const covered = new Set()
    for (const { event, before, after } of samples) {
      const result = evaluateRules({ object: table, rules: next, event, before, after, readable: table.fields.map(f => f.key) })
      if (!result.ok) return result
      results.push({ event, effects: result.effects })
      covered.add(event)
    }
    if (next.some(rule => !covered.has(rule.event))) return denied('missing-sample')
    const time = now()
    if (!Number.isSafeInteger(time) || db.fingerprint() !== expected) return denied('changed')
    for (const [k, item] of pending) if (item.actor === actor || time >= item.expiresAt) pending.delete(k)
    if (pending.size >= 32) return denied('busy')
    const token = randomBytes(32).toString('base64url')
    const expiresAt = time + ttl
    pending.set(token, { actor, object, next, expected, expiresAt })
    return { ok: true, token, expiresAt, object, previous, next: structuredClone(next), results }
  })
  const finish = (save) => guarded(({ actor, token, confirm }) => {
    const item = pending.get(token)
    if (!item || item.actor !== actor) return denied('expired')
    pending.delete(token)
    if (!save) return { ok: true }
    if (confirm !== true) return denied('unconfirmed')
    return db.together(() => {
      if (!allowed(actor)) return denied('forbidden')
      const time = now()
      if (!Number.isSafeInteger(time) || time >= item.expiresAt || time < item.expiresAt - ttl) return denied('expired')
      return db.replaceRules(item.object, item.next, item.expected, actor)
    }, { outermost: true })
  })
  return Object.freeze({ preview, cancel: finish(false), confirm: finish(true) })
}

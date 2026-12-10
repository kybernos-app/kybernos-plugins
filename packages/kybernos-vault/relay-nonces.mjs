// kybernos-vault — one-time values for the relay card (vault lot 2). The card is handed one per request when it reads the list (a read that needs DSH's signed browser
// session), and « Allow » must carry it back: a caller that never drew the card has none. Same fence as kybernos-cloud's approval-guard.mjs (recette UC-08).
import { randomBytes, timingSafeEqual } from 'node:crypto'

export function createApprovalNonces ({ ttlMs = 30 * 60 * 1000, now = () => Date.now(), max = 200 } = {}) {
  const held = new Map()
  const sweep = () => {
    const t = now()
    for (const [id, e] of held) if (e.until <= t) held.delete(id)
    while (held.size > max) held.delete(held.keys().next().value)
  }
  return {
    issue (id) {
      if (typeof id !== 'string' || id === '') return null
      sweep()
      const have = held.get(id)
      if (have !== undefined) return have.value
      const value = randomBytes(18).toString('base64url')
      held.set(id, { value, until: now() + ttlMs })
      return value
    },
    /** True once, for the value issued for that id. */
    spend (id, value) {
      sweep()
      const have = held.get(id)
      if (have === undefined || typeof value !== 'string') return false
      const a = Buffer.from(have.value)
      const b = Buffer.from(value)
      if (a.length !== b.length || !timingSafeEqual(a, b)) return false
      held.delete(id)
      return true
    },
    forget (id) { held.delete(id) }
  }
}

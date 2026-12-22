// The sessions ended by « Sign out ». Clearing the browser's cookie is not enough: a copy of it would stay good for days
// (acceptance pass of 2026-12-22, SEC-16). Kept in a file, so that a restart or a sleep forgets nothing, until each would have expired.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const MAX = 5000

export function createRevoked (file, { now, log }) {
  let ended = new Map()
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    ended = new Map(Object.entries(saved).filter(([, exp]) => Number.isSafeInteger(exp) && exp > now()))
  } catch (e) { if (e?.code !== 'ENOENT') log('[gate] the list of ended sessions was unreadable: it starts again empty') }
  return {
    has: (sid) => ended.has(sid),
    add (sid, exp) {
      for (const [id, until] of ended) if (until <= now()) ended.delete(id)
      ended.set(sid, exp)
      while (ended.size > MAX) ended.delete(ended.keys().next().value)
      try {
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file + '.tmp', JSON.stringify(Object.fromEntries(ended)), { mode: 0o600 })
        renameSync(file + '.tmp', file)
      } catch (e) { log('[gate] an ended session could not be written down: it holds until the gate restarts') }
    }
  }
}

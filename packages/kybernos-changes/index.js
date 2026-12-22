// kybernos-changes — host half.
//
// One thing: the folders a cut engine left in the temp directory are removed a minute after the start (stale-captures.mjs).
// The rest has no host half: the chip reads the facts through the sessions client (window.__KB_SESSIONS_VIEW__) and runs its
// actions through the routes of @local/kybernos-sessions (/kybernos-sessions/state, commit, push, fetch,
// sync, pr, isolate, close), which keep their own origin guard and their dry run. This file only exists
// because a bundle needs a host entry; it must never stop DSH from starting.
import { sweepStaleCaptures } from './stale-captures.mjs'

export const name = 'kybernos-changes'
export function apply (ctx) {
  try {
    ctx.effect(() => {
      const t = setTimeout(() => {
        sweepStaleCaptures().then((names) => { if (names.length > 0) console.log('[kybernos-changes] removed ' + names.length + ' abandoned temp folder(s) of the engine') }, () => {})
      }, 60000)
      if (typeof t.unref === 'function') t.unref()
      return () => clearTimeout(t)
    }, 'kybernos-changes: abandoned temp folders')
  } catch (e) {
    console.log('[kybernos-changes] disabled: ' + String(e && e.message ? e.message : e))
  }
}

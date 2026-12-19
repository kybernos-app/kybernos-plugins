// « Recette » set on the platform (step 6): the computer's owner or an admin turned it on for this computer (create preset or the drawer's toggle), for seven days.
// The platform tells the computer in every answer about itself (`recette_until`), and the reporter writes it beside the screen's word (services/computer-image/reporter.mjs,
// /tmp/kybernos-computer/screen.json). While it lasts, and while the screen is allowed, the screen's tools (kyby-mandate.mjs `classOf` → 'screen') pass the turn gate with no
// question, up to RECETTE_SCREEN_PER_DAY a UTC day. Nothing else passes because of it: a shell command, a file written, a connected app, a password and a payment still ask.
import { readFileSync } from 'node:fs'
import { classOf } from './kyby-mandate.mjs'

export const RECETTE_FILE = process.env.KYBERNOS_SCREEN_FILE || '/tmp/kybernos-computer/screen.json'
export const RECETTE_SCREEN_PER_DAY = 1000

/** The end of « Recette » in ms, or 0 when it is off, over, or the screen is not allowed. */
export function recetteEnd (file = RECETTE_FILE, nowMs = Date.now()) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'))
    if (j === null || typeof j !== 'object' || j.screen !== true || typeof j.recette_until !== 'string') return 0
    const end = Date.parse(j.recette_until)
    return Number.isFinite(end) && end > nowMs ? end : 0
  } catch (e) { return 0 }
}

/** A gate with its own day's count: `allows(name)` is true for a screen tool while « Recette » lasts and the day's count is not reached. */
export function createRecetteGate ({ file = RECETTE_FILE, now = () => Date.now(), perDay = RECETTE_SCREEN_PER_DAY } = {}) {
  let day = ''
  let used = 0
  return {
    /** Whether it would pass now, without counting a use. */
    lasts () { const t = now(); return recetteEnd(file, t) !== 0 && (new Date(t).toISOString().slice(0, 10) !== day || used < perDay) },
    allows (name) {
      if (classOf(name) !== 'screen') return false
      const t = now()
      if (recetteEnd(file, t) === 0) return false
      const today = new Date(t).toISOString().slice(0, 10)
      if (today !== day) { day = today; used = 0 }
      if (used >= perDay) return false
      used += 1
      return true
    },
    usedToday: () => used,
  }
}

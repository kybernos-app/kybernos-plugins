// « Help improve Kybernos », the last step: what the page counted goes to the account's server, through the one call kybernos-cloud opens for it (`kybernos.cloud`), which adds the account
// and never hands it over. The body is checked here again, word by word: a page that is wrong, or that is not ours, cannot make this computer send anything else.
import { door } from './door.mjs'
import { check } from './src/experience.js'

export const ROUTE = '/kybernos-adaptive-ui/experience'
const PATH = '/v1/feedback/experience'

/** Off until the privacy notice that says it is published: `experience: true` in the module's settings, or this variable. */
export const offered = (config) => config?.experience === true || process.env.KYBERNOS_EXPERIENCE_SEND === '1'

export async function share (report, seam = () => globalThis[Symbol.for('kybernos.cloud')]) {
  try { check(report) } catch (e) { return { ok: false, error: 'not_fixed_words' } }
  const cloud = seam()
  if (cloud?.version !== 1) return { ok: false, error: 'not_connected' }
  const r = await cloud.call(PATH, { method: 'POST', body: { ...report, consent: true } })
  return r.status === 202 ? { ok: true } : { ok: false, error: r.error ?? 'status_' + r.status }
}

/** The page asks `state` first. A module that does not send still answers it: with no route at all, the page's question came back as a 405 error (R21-PLG-05). */
const NOT_OFFERED = { ok: false, offered: false, error: 'not_offered' }
export const shareHandler = ({ seam, guard, on = true } = {}) => door({ state: () => (on ? { ok: true } : NOT_OFFERED), send: ({ report }) => (on ? share(report, seam) : NOT_OFFERED) }, { guard, limit: 64 * 1024 })

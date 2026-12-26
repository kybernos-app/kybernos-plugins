// The modules this bundle ships that a person can ask for by name: on the Applications page, or from Kaby with `module_turn` (agent/module-tools.mjs).
// The ALM (alm.mjs) and the Creative Studio (creative.mjs) have their own way in, because they link the projects first. Any other one is its file, `<id>.json`, put in the business base with the shipped modules it requires.

import { ensureBusiness, installModule, languageOfDb } from './engine.mjs'
import { ALM, ALM_FIXES, activeIn, almManifest, installAlm } from './alm.mjs'
import { CREATIVE, installCreative } from './creative.mjs'
import { pathsOf } from './host.mjs'
import { validateModule } from './spec.mjs'

export const KNOWLEDGE = 'knowledge'
export const OFFERED = Object.freeze([ALM, ALM_FIXES, KNOWLEDGE, CREATIVE])
/** A manifest as shipped, raw. */
export const shippedManifest = almManifest
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })

/** `{ ok: true, db, installed: [ids] }`, or `{ ok: false, code, message }`. Asked again, it changes nothing; a module that was turned off comes back with its rows. */
export function installShipped (service, { id, lang = 'en', by = 'person', snapshots }) {
  if (!OFFERED.includes(id)) return no('unknown_module', 'no shipped module "' + String(id) + '"')
  if (id === ALM || id === ALM_FIXES) return installAlm(service, { id, lang, by, snapshots })
  if (id === CREATIVE) return installCreative(service, { lang, by, snapshots })
  const paths = pathsOf(service.dir)
  const base = ensureBusiness({ service, file: paths.business, lang, by, snapshotsRoot: paths.snapshots('') })
  if (!base.ok) return no(base.code, base.message)
  const installed = []
  const put = (want) => {
    if (activeIn(base.db, want)) return null
    const known = base.db.modules().some((m) => m.id === want)
    const v = validateModule(shippedManifest(want), known ? [] : base.db.objects({ all: true }), { lang: languageOfDb(base.db) })
    if (!known && !v.ok) return no('invalid', String(v.errors[0] || 'the module does not fit this base'), { errors: v.errors })
    for (const need of known ? [] : v.resolved.requires.filter((r) => OFFERED.includes(r))) { const r = put(need); if (r !== null) return r }
    const r = installModule({ db: base.db, module: known ? { id: want } : v.resolved, source: 'shipped', by, snapshots: snapshots(base.id) })
    if (!r.ok) return r
    installed.push(want)
    return null
  }
  return put(id) ?? { ok: true, db: base.id, installed }
}

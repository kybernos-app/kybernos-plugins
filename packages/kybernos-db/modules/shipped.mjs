// The modules this bundle ships that a person can ask for by name: on the Applications page, or from Kaby with `module_turn` (agent/module-tools.mjs).
// The ALM (alm.mjs) and the Creative Studio (creative.mjs) have their own way in, because they link the projects first; the products, the sales and the properties (commerce.mjs) as well, because a base may already have their tables. Any other one is its file, `<id>.json`, put in the business base with the shipped modules it requires.

import { ensureBusiness, installModule, languageOfDb } from './engine.mjs'
import { ALM, ALM_FIXES, activeIn, almManifest, installAlm } from './alm.mjs'
import { CREATIVE, installCreative } from './creative.mjs'
import { COMMERCE, installCommerce, priced } from './commerce.mjs'
import { pathsOf } from './host.mjs'
import { validateModule } from './spec.mjs'

export const KNOWLEDGE = 'knowledge'
export const HELPDESK = 'helpdesk'
export const NOTES = 'notes'
export const PEOPLE = 'people'
export const APPOINTMENTS = 'appointments'
export const WEBSITE = 'website'
export const FORMS = 'forms'
export const BLOG = 'blog'
export const SHOP = 'shop'
export const OFFERED = Object.freeze([ALM, ALM_FIXES, KNOWLEDGE, NOTES, HELPDESK, PEOPLE, APPOINTMENTS, WEBSITE, FORMS, BLOG, SHOP, CREATIVE, ...COMMERCE])
/** Shipped modules nobody asks for by name: they go in with one that needs them, never back on when the person turned them off. */
const NEEDED = Object.freeze(['crm', 'crm-activities'])
/** A manifest as shipped, raw. */
export const shippedManifest = almManifest
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })

/** `{ ok: true, db, installed: [ids] }`, or `{ ok: false, code, message }`. Asked again, it changes nothing; a module that was turned off comes back with its rows. */
export function installShipped (service, { id, lang = 'en', by = 'person', snapshots }) {
  if (!OFFERED.includes(id)) return no('unknown_module', 'no shipped module "' + String(id) + '"')
  if (id === ALM || id === ALM_FIXES) return installAlm(service, { id, lang, by, snapshots })
  if (id === CREATIVE) return installCreative(service, { lang, by, snapshots })
  if (COMMERCE.includes(id)) return installCommerce(service, { id, lang, by, snapshots })
  const paths = pathsOf(service.dir)
  const base = ensureBusiness({ service, file: paths.business, lang, by, snapshotsRoot: paths.snapshots('') })
  if (!base.ok) return no(base.code, base.message)
  const installed = []
  let copy = null // one copy of the base for the whole request, the state before it
  const put = (want) => {
    if (activeIn(base.db, want)) return null
    if (COMMERCE.includes(want)) { const r = installCommerce(service, { id: want, lang, by, snapshots }); if (!r.ok) return r; installed.push(...r.installed); return null }
    const known = base.db.modules().some((m) => m.id === want)
    // what it needs first: it is checked against the tables they add
    for (const need of known ? [] : shippedManifest(want).requires) {
      if (!OFFERED.includes(need) && (!NEEDED.includes(need) || base.db.modules().some((m) => m.id === need))) continue
      const r = put(need)
      if (r !== null) return r
    }
    const v = validateModule(shippedManifest(want), known ? [] : base.db.objects({ all: true }), { lang: languageOfDb(base.db) })
    if (!known && !v.ok) return no('invalid', String(v.errors[0] || 'the module does not fit this base'), { errors: v.errors })
    const r = installModule({ db: base.db, module: known ? { id: want } : want === SHOP ? priced(base.db, v.resolved) : v.resolved, source: 'shipped', by, snapshots: snapshots(base.id), taken: copy })
    if (!r.ok) return r
    if (!known) copy = r.entry.snapshot
    installed.push(want)
    return null
  }
  return put(id) ?? { ok: true, db: base.id, installed }
}

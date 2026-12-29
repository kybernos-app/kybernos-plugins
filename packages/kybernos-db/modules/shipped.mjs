// The modules this bundle ships that a person can ask for by name: on the Applications page, or from Kaby with `module_turn` (agent/module-tools.mjs).
// The ALM (alm.mjs) and the Creative Studio (creative.mjs) have their own way in, because they link the projects first; the products, the sales and the properties (commerce.mjs) as well, because a base may already have their tables. Any other one is its file, `<id>.json`, put in the business base with the shipped modules it requires.

import { isUlid } from '../core/index.mjs'
import { ensureBusiness, installModule, languageOfDb, readBusiness } from './engine.mjs'
import { ALM, ALM_FIXES, activeIn, almManifest, installAlm } from './alm.mjs'
import { CREATIVE, installCreative } from './creative.mjs'
import { COMMERCE, PROPERTIES, installCommerce, priced } from './commerce.mjs'
import { PRODUCTS_MODULE } from './products.mjs'
import { pathsOf } from './host.mjs'
import { projectTasksDoor } from './project-tasks.mjs'
import { projectsDoor } from './projects.mjs'
import { validateModule } from './spec.mjs'
import { upgradeModule } from './module-upgrade.mjs'
import { CALLS, COURSES, DISCUSSIONS, EVENTS } from './meet-rows.mjs'
import { CONTRACTS, FLEET, RECRUITING, RESOURCES } from './office-rows.mjs'
import { SIGNATURES_MODULE } from './signatures.mjs'
import { LEAVE, PAYROLL, PROJECT_WORK, TIME } from './team-rows.mjs'
import { LOGS, PLACE } from './supply.mjs'

export const KNOWLEDGE = 'knowledge'
export const HELPDESK = 'helpdesk'
export const NOTES = 'notes'
export const PEOPLE = 'people'
export const APPOINTMENTS = 'appointments'
export const WEBSITE = 'website'
export const FORMS = 'forms'
export const BLOG = 'blog'
export const SHOP = 'shop'
export const INVENTORY = 'inventory'
export const PURCHASES = 'purchases'
export const MANUFACTURING = 'manufacturing'
export const QUALITY = 'quality'
export const MAINTENANCE = 'maintenance'
export const POS = 'pos'
export const INVOICING = 'invoicing'
export const EXPENSES = 'expenses'
export const BANK = 'bank'
export const BOOKS = 'books'
/** The modules of the money, over the company, the rates and the payments of `finance`. */
export const MONEY = Object.freeze([INVOICING, EXPENSES, BANK, BOOKS])
/** The modules that move goods, over the places and the lots of `supply`. */
export const GOODS = Object.freeze([INVENTORY, PURCHASES, MANUFACTURING, QUALITY, MAINTENANCE, POS])
/** The work of a team (team-rows.mjs). */
export const TEAM = Object.freeze([PROJECT_WORK, TIME, LEAVE, PAYROLL, CONTRACTS, RECRUITING, DISCUSSIONS, CALLS, RESOURCES, FLEET, EVENTS, COURSES])
export const OFFERED = Object.freeze([ALM, ALM_FIXES, KNOWLEDGE, NOTES, HELPDESK, PEOPLE, APPOINTMENTS, WEBSITE, FORMS, BLOG, SHOP, ...GOODS, ...MONEY, ...TEAM, CREATIVE, ...COMMERCE])
/** Modules with amounts: they take the currency the base already uses. */
const PRICED = Object.freeze([SHOP, PAYROLL, CONTRACTS, FLEET, RESOURCES, EVENTS])
/** Shipped modules nobody asks for by name: they go in with one that needs them, never back on when the person turned them off. */
const NEEDED = Object.freeze(['crm', 'crm-activities', SIGNATURES_MODULE])
/** Two that go in, are brought up to date and come back on through their own door. */
const DOORS = Object.freeze({ projects: projectsDoor, 'project-tasks': projectTasksDoor })
/** Those that have no switch of their own: they come back on with the first module that needs them. */
const UNDER = Object.freeze(['supply', 'workshop', 'finance'])
/** Those whose tables follow the currency of the base, and that something is written in once installed. */
const OURS = Object.freeze([...GOODS, ...MONEY, ...UNDER])
const PLACES = Object.freeze({ en: [['Main stock', 'store'], ['On the way', 'transit'], ['Refused', 'refused']], fr: [['Stock principal', 'store'], ['En route', 'transit'], ['Refusés', 'refused']] })
/** The VAT rates of a new base: `[title, rate, scope, first, words on the invoice]`. */
const RATES = Object.freeze({
  fr: [['TVA 20 %', 20, 'both', true, ''], ['TVA 10 %', 10, 'both', false, ''], ['TVA 5,5 %', 5.5, 'both', false, ''], ['TVA 2,1 %', 2.1, 'both', false, ''], ['Franchise de TVA', 0, 'sale', false, 'TVA non applicable, art. 293 B du CGI'], ['Client hors de France', 0, 'sale', false, 'TVA non applicable, client établi hors de France']],
  en: [['VAT 20%', 20, 'both', true, ''], ['VAT 10%', 10, 'both', false, ''], ['VAT 5.5%', 5.5, 'both', false, ''], ['VAT 2.1%', 2.1, 'both', false, ''], ['Exempt from VAT', 0, 'sale', false, 'VAT not applicable, art. 293 B of the French tax code'], ['Customer outside France', 0, 'sale', false, 'VAT not applicable, customer established outside France']],
})
/** A manifest as shipped, raw. */
export const shippedManifest = almManifest
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })

/** The money of a module in the currency of the base; a price for one gram keeps its decimals. */
function sameMoney (db, mod) {
  const fields = [...mod.objects, ...mod.extends].flatMap((o) => o.fields).filter((f) => f.type === 'money')
  const precision = new Map(fields.map((f) => [f, f.precision ?? 0]))
  priced(db, mod)
  for (const f of fields) f.precision = Math.max(f.precision ?? 0, precision.get(f))
  return mod
}
/** What a manifest cannot say: the journals that are only added to, the first places and the first rates. */
function finish (db, id, by) {
  for (const key of shippedManifest(id).objects.map((o) => o.key).filter((k) => LOGS.includes(k))) { const r = db.updateObject(key, { log: true }, by); if (!r.ok) return r }
  if (id === 'supply' && db.count(PLACE) === 0) for (const [i, [title, kind]] of PLACES[languageOfDb(db) === 'fr' ? 'fr' : 'en'].entries()) { const r = db.create(PLACE, { title, kind, main: i === 0 }, by); if (!r.ok) return r }
  if (id === 'finance' && db.count('tax') === 0) for (const [title, rate, scope, usual, note] of RATES[languageOfDb(db) === 'fr' ? 'fr' : 'en']) { const r = db.create('tax', { title, rate, scope, usual, note: note || null }, by); if (!r.ok) return r }
  return { ok: true }
}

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
    for (const need of shippedManifest(want).requires) {
      if (Object.hasOwn(DOORS, need)) { const r = DOORS[need](service).link({ lang, by }); if (!r.ok) return no(r.error, r.message); continue }
      if (known && !OURS.includes(want)) continue
      if (UNDER.includes(need)) { const r = put(need); if (r !== null) return r; continue }
      if (!OFFERED.includes(need) && (!NEEDED.includes(need) || base.db.modules().some((m) => m.id === need))) continue
      const r = put(need)
      if (r !== null) return r
    }
    const v = validateModule(shippedManifest(want), known ? [] : base.db.objects({ all: true }), { lang: languageOfDb(base.db) })
    if (!known && !v.ok) return no('invalid', String(v.errors[0] || 'the module does not fit this base'), { errors: v.errors })
    const r = installModule({ db: base.db, module: known ? { id: want } : PRICED.includes(want) ? priced(base.db, v.resolved) : OURS.includes(want) ? sameMoney(base.db, v.resolved) : v.resolved, source: 'shipped', by, snapshots: snapshots(base.id), taken: copy })
    if (!r.ok) return r
    if (!known) {
      copy = r.entry.snapshot
      if (OURS.includes(want)) { const f = finish(base.db, want, by); if (!f.ok) return f }
    }
    installed.push(want)
    return null
  }
  const failure = put(id)
  if (failure) return failure
  if (id === INVOICING && !installed.includes(id)) {
    const r = upgradeModule({ db: base.db, manifest: shippedManifest(id), snapshots: snapshots?.(base.id), by })
    if (!r.ok) return r
    if (r.upgraded) return { ok: true, db: base.id, installed, upgraded: r.upgraded }
  }
  return { ok: true, db: base.id, installed }
}

/** The name of a shipped module, in both languages, for what the page shows before an install. */
const nameOf = (id) => {
  let name = {}
  try { name = shippedManifest(id).name || {} } catch (e) { /* a module without its file keeps its id */ }
  return { en: String(name.en || id), fr: String(name.fr || name.en || id) }
}
const entryOfShipped = (id) => ({ id, name: nameOf(id) })

/**
 * What turning `id` on would add, in the order it would, without writing anything: `{ ok: true, id, adds: [{ id, name: { en, fr } }] }`.
 * It follows the installers above: the generic path walks `requires` (an already active module is left out; a needed module the base already knows is not brought back),
 * ALM and the Creative Studio bring the Projects module they link first (and Project tasks for the fix campaigns), the shop's modules bring Products.
 */
export function planShipped (service, { id }) {
  if (!OFFERED.includes(id)) return no('unknown_module', 'no shipped module "' + String(id) + '"')
  const known = readBusiness(pathsOf(service.dir).business)
  const found = isUlid(known.db) ? service.byId(known.db) : null
  const db = found !== null && found.ok ? found.db : null
  const active = (want) => db !== null && activeIn(db, want)
  const inBase = (want) => db !== null && db.modules().some((m) => m.id === want)
  const out = []
  const push = (want) => { if (!active(want)) out.push(entryOfShipped(want)) }
  if (id === ALM || id === ALM_FIXES) {
    push('projects')
    if (id === ALM_FIXES) push('project-tasks')
    for (const want of id === ALM ? [ALM] : [ALM, ALM_FIXES]) push(want)
  } else if (id === CREATIVE) {
    push('projects')
    push(CREATIVE)
  } else if (COMMERCE.includes(id)) {
    if (id !== PROPERTIES && id !== PRODUCTS_MODULE) push(PRODUCTS_MODULE)
    push(id)
  } else {
    const seen = new Set()
    const put = (want, asked) => {
      if (want === 'core' || seen.has(want) || active(want)) return
      seen.add(want)
      if (asked && !OFFERED.includes(want) && (!NEEDED.includes(want) || inBase(want))) return
      let requires = []
      try { requires = Array.isArray(shippedManifest(want).requires) ? shippedManifest(want).requires : [] } catch (e) { /* no manifest, no needs */ }
      for (const need of requires) put(need, true)
      out.push(entryOfShipped(want))
    }
    put(id, false)
  }
  return { ok: true, id, adds: out }
}

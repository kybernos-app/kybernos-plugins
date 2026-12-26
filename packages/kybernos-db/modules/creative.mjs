// The Creative Studio module (creative.json): the creations of a project, the assets they share, their exported versions and their campaign.
//
// A project is the shared one (projects.json), never a second table of projects. A campaign is one table for the whole company, so that a marketing module links to the same one.
// The link from a project to a product is there only when the base sells products: the module does not bring a shop with it.
//
// A creation names its edit in the video editor (`studio_project`) and an asset its media (`studio_media`) by their id; the edit itself stays in kybernos-studio, the only one that writes it.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findObject } from '../store/catalog.mjs'
import { activeIn } from './alm.mjs'
import { installModule, languageOfDb } from './engine.mjs'
import { projectsDoor } from './projects.mjs'
import { validateModule } from './spec.mjs'

export const CREATIVE = 'creative'
const HERE = dirname(fileURLToPath(import.meta.url))
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })

/** The manifest as shipped, raw. */
export const creativeManifest = () => JSON.parse(readFileSync(join(HERE, 'creative.json'), 'utf8'))

/** The manifest without the links to tables this base does not have (the products). */
export function creativeFor (objects) {
  const m = creativeManifest()
  const product = findObject(objects, 'product')
  if (product !== undefined && product.archived === undefined) return m
  return { ...m, extends: m.extends.map((e) => ({ ...e, fields: e.fields.filter((f) => f.to !== 'product') })) }
}

/** Puts the module in the business base, with the projects it needs: `{ ok: true, db, installed: [ids] }`. Asked again, it changes nothing. */
export function installCreative (service, { lang = 'en', by = 'person', snapshots }) {
  const p = projectsDoor(service).link({ lang, by })
  if (!p.ok) return no(p.error, p.message)
  const db = service.byId(p.db).db
  if (activeIn(db, CREATIVE)) return { ok: true, db: p.db, installed: [] }
  const known = db.modules().some((m) => m.id === CREATIVE)
  let module = { id: CREATIVE }
  if (!known) {
    const objects = db.objects({ all: true })
    const v = validateModule(creativeFor(objects), objects, { lang: languageOfDb(db) })
    if (!v.ok) return no('invalid', String(v.errors[0] || 'the module does not fit this base'), { errors: v.errors })
    module = v.resolved
  }
  const r = installModule({ db, module, source: 'shipped', by, snapshots: snapshots(p.db) })
  return r.ok ? { ok: true, db: p.db, installed: [CREATIVE] } : r
}

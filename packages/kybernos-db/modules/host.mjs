// What the host does with modules on its own: install a shipped template as a module of the business base (the seam the Themes page calls), and bring the apps
// the templates made before modules existed into that base, once, at start (owner decision 2026-12-07: no real users yet, so everything moves in one go; each old app is
// archived untouched, so it stays the copy to go back to).

import { dirname, join } from 'node:path'
import { MARKER_FILE, readMarkers, writeSample } from '../instantiate.mjs'
import { buildStructure, languagesOf, validateSample, validateTemplate } from '../template.mjs'
import { isPlain, isUlid } from '../core/index.mjs'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { BUSINESS_FILE, convertApp, ensureBusiness, installModule, languageOfDb, markMigrated, readBusiness, rollbackModule } from './engine.mjs'
import { upgradeProducts } from './products.mjs'
import { splitStructure } from './spec.mjs'

/** The tables several modules share: a theme that has one of its own adds to the one already there. */
const SHARED = ['contact', 'note', 'product']
const fail = (error, detail, errors) => ({ ok: false, error, ...(detail !== undefined ? { detail } : {}), ...(errors !== undefined ? { errors } : {}) })

/** The files of the modules beside the dbs folder: `{ business, markers, snapshots(id), trial, esign }`. `esign` is the e-signature evidence store, its own folder beside the dbs (its db mode 0600, written only by the signature service — esign/store.mjs). */
export function pathsOf (dbsDir) {
  const root = dirname(dbsDir)
  return { root, business: join(root, BUSINESS_FILE), markers: join(root, MARKER_FILE), snapshots: (id) => join(root, 'versions', id), trial: join(root, 'trial'), esign: join(root, 'esign') }
}

function setMarker (file, templateId, dbId) {
  const all = { ...readMarkers(file), [templateId]: dbId }
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, file)
}

/**
 * The seam's `install`: a shipped template becomes a module of the business base, with its sample rows. Same answer as `installTemplate` (instantiate.mjs) so the Themes page
 * needs no change: `{ ok: true, db, name, lang, counts }`, `{ ok: true, skipped: true, db }` when the module is already on, or `{ ok: false, error, … }`.
 */
export function installTemplateModule ({ service, template, sample, lang, photo, by = 'template' }) {
  const t = validateTemplate(template, isPlain(template) ? template.id : undefined)
  if (!t.ok) return fail('template', undefined, t.errors)
  const s = sample === undefined || sample === null ? { ok: true, value: { rows: {} } } : validateSample(sample, t.value)
  if (!s.ok) return fail('sample', undefined, s.errors)
  const language = languagesOf(t.value).includes(lang) ? lang : 'en'
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: language, snapshotsRoot: join(paths.root, 'versions') })
  if (!b.ok) return fail('failed', b.message || b.code)
  const db = b.db
  const there = db.modules().find((m) => m.id === t.value.id)
  if (there !== undefined && there.state === 'active') { setMarker(paths.markers, t.value.id, b.id); return { ok: true, skipped: true, db: b.id } }
  const built = buildStructure(t.value, language)
  const core = db.objects().filter((o) => SHARED.includes(o.key))
  const mod = splitStructure(built, core, { id: t.value.id, name: built.name })
  const r = installModule({ db, module: mod, source: 'shipped', by, snapshots: paths.snapshots(b.id) })
  if (!r.ok) return fail(r.code === 'invalid' ? 'template' : 'failed', r.message, r.errors)
  let counts = { objects: r.entry.objects ? r.entry.objects.length : 0, views: r.entry.views ? r.entry.views.length : 0, rows: 0, photos: 0 }
  if (r.installed) {
    try {
      const w = writeSample({ db, objects: db.objects(), sample: s.value, by, photo })
      counts = { ...counts, rows: w.rows, photos: w.photos }
    } catch (e) {
      rollbackModule({ db, id: t.value.id, by, cascade: true })
      return fail('failed', String((e && e.message) || e).slice(0, 300))
    }
  }
  setMarker(paths.markers, t.value.id, b.id)
  upgradeProducts({ service, paths, by })
  return { ok: true, db: b.id, name: db.info().name, lang: language, counts }
}

/**
 * Brings every app a template made (templates.json) into the business base, once each: its structure becomes a module, its rows are copied, the old app is archived.
 * `{ service, log? }` → `[{ template, ok, counts? | error }]`. Nothing happens when no template app exists.
 */
export function migrateTemplateApps ({ service, log = () => {} }) {
  const paths = pathsOf(service.dir)
  const markers = readMarkers(paths.markers)
  const out = []
  for (const [templateId, dbId] of Object.entries(markers)) {
    if (typeof dbId !== 'string' || !isUlid(dbId)) continue
    const known = readBusiness(paths.business)
    if (dbId === known.db) continue
    if (Array.isArray(known.migrated) && known.migrated.includes(templateId)) continue
    const s = service.byId(dbId)
    if (!s.ok) continue
    if (s.db.info().archived !== null) continue
    const lang = languageOfDb(s.db)
    const b = ensureBusiness({ service, file: paths.business, lang, snapshotsRoot: join(paths.root, 'versions') })
    if (!b.ok) { out.push({ template: templateId, ok: false, error: b.message || b.code }); break }
    // a module already there (installed from the Themes page) is kept as it is: the old app's rows still come in under it
    const r = convertApp({ service, business: b.db, sourceId: dbId, moduleId: templateId, by: 'migration', snapshots: paths.snapshots(b.id) })
    if (!r.ok) { out.push({ template: templateId, ok: false, error: r.message || r.code }); log('migration of ' + templateId + ' failed: ' + (r.message || r.code)); continue }
    setMarker(paths.markers, templateId, b.id)
    markMigrated(paths.business, templateId)
    log('app ' + templateId + ' moved into the business base: ' + JSON.stringify(r.counts))
    out.push({ template: templateId, ok: true, counts: r.counts })
  }
  upgradeProducts({ service, paths, log })
  return out
}

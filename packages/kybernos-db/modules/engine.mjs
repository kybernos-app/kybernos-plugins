// The modules of the business base, on the host: install one, turn it off and on, take it back, try one in a copy first, and bring an older app (a template's
// own database) into the business base.
//
// Every write goes through the store's own calls (addObject, addField, updateField, saveView, setProfiles, archiveObject…), so every rule of a database still holds and the
// journal says who did it. Nothing is ever deleted: a module turned off has its tables archived; a module taken back (« rollback ») is turned off and its views removed. The
// fields a module added to a shared table (Contacts) stay, empty, because the engine never removes a field. Before a module goes in, a consistent copy of the whole base is
// kept (`snapshots`), the last five per base.
//
// The list of modules lives in the base itself (`db.modules()`): `{ id, version, name, description, source, state, objects, fields, views, requires, by, at, snapshot, from? }`
// where `source` is `core` | `shipped` | `app` (made from an older app) | `kaby`, and `state` is `active` | `archived` | `removed`.

import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPlain, isUlid } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'
import { openDb } from '../store/index.mjs'
import { languagesOf, pick } from '../template.mjs'
import { BUSINESS_NAMES } from './labels.mjs'
import { createRow } from './stock.mjs'
import { checkModule, mergeProfiles, splitStructure, validateModule } from './spec.mjs'

export const CORE_ID = 'core'
export const BUSINESS_FILE = 'business.json'
export const KEEP_SNAPSHOTS = 5
const HERE = dirname(fileURLToPath(import.meta.url))
const fail = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const stampOf = (now) => new Date(now).toISOString()

/** The core module as shipped (`modules/core.json`), raw (labels in pairs). */
export function coreManifest () { return JSON.parse(readFileSync(join(HERE, 'core.json'), 'utf8')) }

/** The business base's file: `{ db, migrated: [template ids] }`, `{}` when missing or unreadable. */
export function readBusiness (file) {
  try { const v = JSON.parse(readFileSync(file, 'utf8')); return isPlain(v) ? v : {} } catch (e) { return {} }
}
function writeBusiness (file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, file)
}

/** The live objects a module of this base owns, from the list. */
const entryOf = (db, id) => db.modules().find((m) => m.id === id)
const saveEntry = (db, entry, by) => {
  // in place, so the modules keep the order they came in
  const list = db.modules()
  const at = list.findIndex((m) => m.id === entry.id)
  const r = db.setModules(at < 0 ? [...list, entry] : list.map((m, i) => (i === at ? entry : m)), by)
  if (!r.ok) throw new Error('modules: ' + r.message)
}

// Local profile directories only: a PID is meaningful within the same host and PID namespace.
function reapSnapshot (dir, name, prefix) {
  if (!name.startsWith(prefix)) return
  const match = /^([1-9]\d{0,9})-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.tmp$/.exec(name.slice(prefix.length))
  if (!match) return
  const pid = Number(match[1])
  if (pid === process.pid || pid > 2147483647) return
  try { process.kill(pid, 0); return } catch (error) { if (error.code !== 'ESRCH') return }
  const file = join(dir, name)
  try { if (lstatSync(file).isFile()) rmSync(file) } catch { /* leave uncertain entries alone */ }
}

const publishedSnapshots = entries => entries.filter(n => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[a-z0-9-]*\.sqlite$/.test(n)).sort()

function snapshotName (dir, label, now, token) {
  // Keep the filename clock monotonic even on retries or clock rollback. The module's actual time is unchanged.
  let time = new Date(now).getTime()
  for (const old of publishedSnapshots(readdirSync(dir))) {
    const stamp = Date.parse(old.slice(0, 24).replace(/T(\d\d)-(\d\d)-(\d\d)-/, 'T$1:$2:$3.'))
    if (stamp >= time) time = stamp + 1
  }
  return stampOf(time).replace(/[:.]/g, '-') + '-' + String(label).replace(/[^a-z0-9-]/g, '').slice(0, 40) + '-' + token + '.sqlite'
}

/** A consistent copy of the base before a change, in `dir`; keeps the last `KEEP_SNAPSHOTS`. Answers the file name, or null when there is no folder to keep it in. */
export function snapshot (db, dir, label, now = Date.now()) {
  if (typeof dir !== 'string' || dir === '') return null
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const prefix = '.snapshot-' + createHash('sha256').update(hostname()).digest('hex').slice(0, 16) + '-'
  // VACUUM INTO needs a new path. A failed or interrupted copy must never enter retention.
  const token = randomUUID()
  const pending = join(dir, prefix + process.pid + '-' + token + '.tmp')
  let name
  try {
    db.backup(pending)
    // Include commits made during the copy. The token separates writers that still pick the same time.
    name = snapshotName(dir, label, now, token)
    renameSync(pending, join(dir, name))
  } catch (error) {
    try { rmSync(pending, { force: true }) } catch { /* ignored by retention */ }
    throw error
  }
  // Prune from a fresh common ordering, not the list seen before publication.
  let entries
  try { entries = readdirSync(dir) } catch { return name }
  for (const entry of entries) reapSnapshot(dir, entry, prefix)
  for (const old of publishedSnapshots(entries).slice(0, -KEEP_SNAPSHOTS)) {
    if (old === name) continue
    try { rmSync(join(dir, old), { force: true }) } catch { /* kept */ }
  }
  return name
}

/**
 * Installs a resolved module (spec.mjs) into a base. `{ db, module, source, by, snapshots?, now? }`. A module already active at this version answers `skipped`; one that was turned off
 * or taken back is turned on again (`reactivated`). `taken` names a copy the caller already made. Answers `{ ok: true, installed | reactivated | skipped, entry }` or `{ ok: false, code, message, errors? }`. On a write that fails
 * half way, the tables it made are archived again and the list of modules is left as it was.
 */
export function installModule ({ db, module: mod, source = 'shipped', by = 'kybernos', snapshots, taken = null, now = Date.now(), from }) {
  const there = entryOf(db, mod.id)
  if (there !== undefined && there.state === 'active') return { ok: true, skipped: true, entry: there }
  if (there !== undefined) return setModuleState({ db, id: mod.id, on: true, by, now })
  const entries = db.modules()
  const missing = (mod.requires || []).filter((r) => !entries.some((e) => e.id === r && e.state === 'active'))
  if (missing.length > 0) return fail('requires', 'this module needs ' + missing.join(', ') + ' first', { missing })
  const check = checkModule(mod, db.objects({ all: true }), { custom: source === 'kaby' })
  if (!check.ok) return fail('invalid', 'the module does not fit this base', { errors: check.errors })
  const plan = check.plan
  let snap = taken
  try { if (snap === null) snap = snapshot(db, snapshots, mod.id + '-' + mod.version, now) } catch (e) { return fail('snapshot', 'the copy of the base could not be made: nothing was changed') }
  const made = []
  const views = []
  try {
    for (const { object, field } of plan.fields) { const r = db.addField(object, field, by); if (!r.ok) throw new Error(object + '.' + field.key + ': ' + r.message) }
    for (const { object, field, options } of plan.options) {
      const r = db.updateField(object, field, { options }, by)
      if (!r.ok) throw new Error(object + '.' + field + ': ' + r.message)
    }
    for (const obj of plan.create) { const r = db.addObject(obj, by); if (!r.ok) throw new Error(obj.key + ': ' + r.message); made.push(obj.key) }
    for (const { object, field } of plan.deferred) { const r = db.addField(object, field, by); if (!r.ok) throw new Error(object + '.' + field.key + ': ' + r.message) }
    for (const { object, view } of plan.views) {
      if (db.getView(object, view.id) !== null) continue
      const r = db.saveView(object, view, by)
      if (!r.ok) throw new Error('view ' + view.id + ': ' + r.message)
      views.push({ object, id: view.id })
    }
    if (plan.profiles.length > 0) {
      const r = db.setProfiles(mergeProfiles(db.profiles(), plan.profiles), by)
      if (!r.ok) throw new Error('profiles: ' + r.message)
    }
    const entry = {
      id: mod.id, version: mod.version, name: mod.name, description: mod.description || '', source, state: 'active',
      objects: made, fields: plan.fields.map((f) => f.object + '.' + f.field.key), views, requires: mod.requires || [], by, at: stampOf(now), snapshot: snap,
      ...(from !== undefined ? { from } : {}),
    }
    saveEntry(db, entry, by)
    return { ok: true, installed: true, entry }
  } catch (e) {
    for (const key of made) { try { db.archiveObject(key, by) } catch (e2) { /* left as it is */ } }
    for (const v of views) { try { db.removeView(v.object, v.id) } catch (e2) { /* left */ } }
    return fail('failed', String((e && e.message) || e).slice(0, 300), { snapshot: snap })
  }
}

/** The modules that need this one and are on. */
export const dependentsOf = (db, id) => db.modules().filter((m) => m.state === 'active' && (m.requires || []).includes(id))

/**
 * Turns a module off (`on: false`: its tables are archived, nothing is deleted) or on again (`on: true`). The core never turns off; a module others need is refused unless
 * `cascade` turns those off too. `{ ok: true, applied, entry, also? }` or `{ ok: false, code, message }`.
 */
export function setModuleState ({ db, id, on, by = 'kybernos', cascade = false, now = Date.now(), removed = false }) {
  const entry = entryOf(db, id)
  if (entry === undefined) return fail('unknown_module', 'no module "' + String(id) + '" in this base')
  if (!on && entry.source === 'core') return fail('core', 'the core holds what every module shares: it stays on')
  const also = []
  if (!on) {
    const deps = dependentsOf(db, id)
    if (deps.length > 0 && !cascade) return fail('required_by', 'other modules need it: ' + deps.map((d) => d.name).join(', '), { dependents: deps.map((d) => d.id) })
    for (const d of deps) { const r = setModuleState({ db, id: d.id, on: false, by, cascade: true, now }); if (!r.ok) return r; also.push(d.id) }
    for (const key of entry.objects) { const r = db.archiveObject(key, by); if (!r.ok && r.code !== 'unknown-object') return fail(r.code, r.message) }
    if (removed) for (const v of entry.views || []) { try { db.removeView(v.object, v.id) } catch (e) { /* the table is gone */ } }
    const next = { ...entry, state: removed ? 'removed' : 'archived', by, at: stampOf(now) }
    saveEntry(db, next, by)
    return { ok: true, applied: entry.state === 'active' || removed, entry: next, ...(also.length ? { also } : {}) }
  }
  const missing = (entry.requires || []).filter((r) => !db.modules().some((e) => e.id === r && e.state === 'active'))
  if (missing.length > 0) return fail('requires', 'turn on ' + missing.join(', ') + ' first', { missing })
  for (const key of entry.objects) { const r = db.restoreObject(key, by); if (!r.ok && r.code !== 'unknown-object') return fail(r.code, r.message) }
  const next = { ...entry, state: 'active', by, at: stampOf(now) }
  saveEntry(db, next, by)
  return { ok: true, applied: entry.state !== 'active', reactivated: true, entry: next }
}

/** Takes a module back: turned off, its views removed, marked `removed`. Its tables stay archived (the person can still delete them for good from « Archived »). */
export const rollbackModule = ({ db, id, by, cascade, now }) => setModuleState({ db, id, on: false, by, cascade, now, removed: true })

/**
 * Tries a module in a copy of the base and throws the copy away: `{ ok: true, would: { tables, fields, options, views }, counts? }` or the same refusal `installModule` would give.
 * `sample` rows (a module Kaby made can carry a few) are written into the copy to prove they fit. The base itself is never written.
 */
export function dryRun ({ db, module: mod, source = 'kaby', tmpDir, sample, writeSample }) {
  mkdirSync(tmpDir, { recursive: true, mode: 0o700 })
  const file = join(tmpDir, 'try-' + process.pid + '-' + Date.now() + '.sqlite')
  let copy = null
  try {
    db.backup(file)
    const o = openDb(file)
    if (!o.ok) return fail('copy', 'the copy of the base could not be opened')
    copy = o.db
    const r = installModule({ db: copy, module: mod, source, by: 'trial' })
    if (!r.ok) return r
    let rows = 0
    if (sample !== undefined && typeof writeSample === 'function') rows = writeSample({ db: copy, objects: copy.objects(), sample, by: 'trial' }).rows
    const check = copy.verify()
    return { ok: true, would: { tables: r.entry.objects, fields: r.entry.fields, views: r.entry.views.map((v) => v.id) }, rows, verified: check.ok !== false }
  } catch (e) {
    return fail('trial', String((e && e.message) || e).slice(0, 300))
  } finally {
    if (copy !== null) { try { copy.close() } catch (e) { /* closed */ } }
    for (const f of [file, file + '-wal', file + '-shm', file + '-journal']) { try { rmSync(f, { force: true }) } catch (e) { /* removed later */ } }
    try { rmSync(join(dirname(file), 'blobs'), { recursive: true, force: true }) } catch (e) { /* none */ }
  }
}

/** The language a base speaks, guessed from the labels of its Contacts against the core's pairs ('en' when nothing tells). */
export function languageOfDb (db, core = coreManifest()) {
  const contact = findObject(db.objects({ all: true }), 'contact')
  if (contact === undefined) return 'en'
  const base = core.objects.find((o) => o.key === 'contact')
  let best = 'en'
  let score = -1
  for (const lang of languagesOf(core)) {
    let n = 0
    for (const f of base.fields) { const mine = contact.fields.find((x) => x.key === f.key); if (mine !== undefined && mine.label === pick(f.label, lang)) n += 1 }
    if (pick(base.label, lang) === contact.label) n += 1
    if (n > score) { best = lang; score = n }
  }
  return best
}

/**
 * The business base: the one `business.json` names, else a new one made with the core module. `{ service, file, lang, by, snapshots? }` → `{ ok: true, db, id, made }`.
 */
export function ensureBusiness ({ service, file, lang = 'en', by = 'kybernos', snapshotsRoot, preserveArchive = false }) {
  const known = readBusiness(file)
  if (isUlid(known.db)) {
    const r = service.byId(known.db)
    if (r.ok) {
      if (r.db.info().archived !== null) {
        if (preserveArchive) return fail('archived', 'restore the archived business base explicitly before adding a module')
        r.db.unarchive()
      }
      return { ok: true, db: r.db, id: known.db, made: false }
    }
  }
  const core = coreManifest()
  const v = validateModule(core, [], { lang })
  if (!v.ok) return fail('core', 'the core module does not check: ' + v.errors[0])
  const name = BUSINESS_NAMES[lang] ?? BUSINESS_NAMES.en
  const made = service.create({ name, by })
  if (!made.ok) return fail('failed', made.message || made.code)
  const id = made.db.info().id
  const r = installModule({ db: made.db, module: v.resolved, source: 'core', by, snapshots: snapshotsRoot ? join(snapshotsRoot, id) : undefined })
  if (!r.ok) { try { service.discard(id) } catch (e) { /* left */ } return r }
  writeBusiness(file, { ...known, db: id })
  return { ok: true, db: made.db, id, made: true }
}

/** Remembers that an older app has been brought in (so the migration never runs twice for it). */
export function markMigrated (file, key) {
  const b = readBusiness(file)
  const migrated = Array.isArray(b.migrated) ? b.migrated : []
  if (!migrated.includes(key)) writeBusiness(file, { ...b, migrated: [...migrated, key] })
}

/** A live db's whole structure, as `splitStructure` takes it. */
export function structureOf (db) {
  const objects = db.objects()
  const views = []
  for (const o of objects) for (const v of db.listViews(o.key)) views.push({ object: o.key, ...v })
  return { objects, views, profiles: db.profiles() }
}

/**
 * Copies the live rows of `from` into `to`, table by table where both have the table, field by field where both have the field with the same type. Contacts with the same e-mail
 * (any case) become one: the one already there keeps its values, takes the ones it lacks and the union of its tags. Links are remapped, files copied. `{ rows, merged, files }`.
 */
export function copyRows ({ from, to, by }) {
  const ids = new Map()
  const later = []
  let rows = 0
  let merged = 0
  let files = 0
  const dst = to.objects()
  const copyFiles = (list, field) => {
    const out = []
    for (const f of Array.isArray(list) ? list : []) {
      const bytes = from.blobs.get(f.hash)
      if (bytes === null) continue
      const r = to.attach(bytes, { name: f.name, type: f.type }, field.maxBytes)
      if (!r.ok) throw new Error('file ' + f.name + ': ' + r.message)
      out.push(r.file)
      files += 1
    }
    return out
  }
  const emailKey = (v) => (typeof v === 'string' && v.includes('@') ? v.trim().toLowerCase() : null)
  for (const src of from.objects()) {
    const target = findObject(dst, src.key)
    if (target === undefined) continue
    const shared = src.fields.filter((f) => { const t = target.fields.find((x) => x.key === f.key); return t !== undefined && t.type === f.type && (f.type !== 'relation' || t.to === f.to) })
    const byEmail = new Map()
    if (src.key === 'contact' && target.fields.some((f) => f.key === 'email')) {
      for (const rec of to.list('contact')) { const k = emailKey(rec.values.email); if (k !== null) byEmail.set(k, rec) }
    }
    for (const rec of from.list(src.key)) {
      const values = {}
      const links = {}
      for (const f of shared) {
        const v = rec.values[f.key]
        if (v === undefined || v === null || (Array.isArray(v) && v.length === 0)) continue
        const t = target.fields.find((x) => x.key === f.key)
        if (f.type === 'relation') links[f.key] = v
        else if (f.type === 'attachment') { const list = copyFiles(v, t); if (list.length) values[f.key] = list } else values[f.key] = v
      }
      const twin = src.key === 'contact' ? byEmail.get(emailKey(rec.values.email)) : undefined
      if (twin !== undefined) {
        const fill = {}
        for (const [k, v] of Object.entries(values)) {
          const have = twin.values[k]
          if (Array.isArray(v) && Array.isArray(have) && target.fields.find((x) => x.key === k).type === 'multichoice') { const u = [...new Set([...have, ...v])]; if (u.length !== have.length) fill[k] = u } else if (have === undefined || have === null || (Array.isArray(have) && have.length === 0)) fill[k] = v
        }
        if (Object.keys(fill).length > 0) { const r = to.update('contact', twin.id, fill, by); if (!r.ok) throw new Error('contact ' + twin.id + ': ' + (r.message || r.code)) }
        ids.set(src.key + '/' + rec.id, twin.id)
        merged += 1
      } else {
        const r = createRow(to, src.key, values, by)
        if (!r.ok) throw new Error(src.key + ' ' + rec.id + ': ' + (r.message || r.code))
        ids.set(src.key + '/' + rec.id, r.record.id)
        const k = src.key === 'contact' ? emailKey(rec.values.email) : null
        if (k !== null) byEmail.set(k, r.record)
        rows += 1
      }
      if (Object.keys(links).length > 0) later.push({ object: src.key, from: rec.id, links, fields: shared })
    }
  }
  for (const item of later) {
    const changes = {}
    for (const [k, v] of Object.entries(item.links)) {
      const f = item.fields.find((x) => x.key === k)
      const mapped = (Array.isArray(v) ? v : [v]).map((id) => ids.get(f.to + '/' + id)).filter((x) => x !== undefined)
      if (mapped.length === 0) continue
      changes[k] = f.many ? mapped : mapped[0]
    }
    if (Object.keys(changes).length === 0) continue
    const id = ids.get(item.object + '/' + item.from)
    const cur = to.get(item.object, id)
    const keep = {}
    for (const [k, v] of Object.entries(changes)) { const have = cur.values[k]; if (have === undefined || have === null || (Array.isArray(have) && have.length === 0)) keep[k] = v }
    if (Object.keys(keep).length === 0) continue
    const r = to.update(item.object, id, keep, by)
    if (!r.ok) throw new Error('link ' + item.object + ': ' + (r.message || r.code))
  }
  return { rows, merged, files }
}

/**
 * Brings an older app (a database a template made) into the business base: its structure becomes a module over the core, its rows are copied (contacts merged by e-mail), then the old
 * app is archived, untouched, as the copy to go back to. `{ service, business, sourceId, moduleId, by, snapshots? }` → `{ ok: true, module, counts }` or a refusal; a source that fails half
 * way leaves the old app as it was (not archived) and the module taken back.
 */
export function convertApp ({ service, business, sourceId, moduleId, by = 'migration', snapshots, now = Date.now() }) {
  const s = service.byId(sourceId)
  if (!s.ok) return s
  const src = s.db
  if (src.info().archived !== null) return fail('archived', 'that app is already archived')
  const coreEntry = entryOf(business, CORE_ID)
  if (coreEntry === undefined) return fail('core', 'the business base has no core')
  const core = business.objects().filter((o) => ['contact', 'note', 'product'].includes(o.key))
  const mod = splitStructure(structureOf(src), core, { id: moduleId, name: src.info().name })
  const inst = installModule({ db: business, module: mod, source: 'app', by, snapshots, now, from: sourceId })
  if (!inst.ok) return inst
  try {
    const counts = copyRows({ from: src, to: business, by })
    const a = src.archive(by)
    if (!a.ok) throw new Error('archive: ' + a.message)
    return { ok: true, module: inst.entry, counts }
  } catch (e) {
    if (inst.installed) rollbackModule({ db: business, id: moduleId, by, cascade: true })
    return fail('failed', String((e && e.message) || e).slice(0, 300), { snapshot: inst.entry && inst.entry.snapshot })
  }
}

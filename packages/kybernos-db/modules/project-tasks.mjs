// The Project tasks module (project-tasks.json), an optional addition to Projects: the tasks of each project, and the person responsible for it.
//
// This door only puts the module in, when asked. The tasks are read and written through the screens' own API (api.mjs), which asks the rights: no second way in is opened here.
// A person (`responsible`, `assignee`) is a member id and nothing else: no name is copied, and being named on a project or a task gives no right. The module ships no profile.
//
// It never makes a base, never upgrades Projects and never takes over a table or a field that is already there, whatever its type. Everything is checked before the copy of the base
// is made, then again inside the ONE transaction that writes, so two calls at once install it once, and a failure half way leaves the base as it was.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPlain, isUlid } from '../core/index.mjs'
import { MAX_FIELDS, MAX_OBJECTS, findObject } from '../store/catalog.mjs'
import { installModule, languageOfDb, readBusiness, setModuleState, snapshot } from './engine.mjs'
import { pathsOf } from './host.mjs'
import { CORE_MODULE, PROJECT, PROJECTS_MODULE } from './projects.mjs'
import { resolveModule, validateModule } from './spec.mjs'

export const PROJECT_TASKS_MODULE = 'project-tasks'
export const PROJECT_TASK = 'project_task'
/** The versions of Projects this module fits. One that keeps the projects table compatible adds itself here. */
const PROJECTS_VERSIONS = Object.freeze(['1.1.0'])
const HERE = dirname(fileURLToPath(import.meta.url))
const fail = (error, message, extra) => ({ ok: false, error, message, ...(extra || {}) })
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const troubles = (db) => db.verify().problems.map((p) => [p.code, p.object, p.record, p.field, p.view, p.op].join('/'))

/** The Project tasks module as shipped (`modules/project-tasks.json`), raw. */
export const projectTasksManifest = () => JSON.parse(readFileSync(join(HERE, 'project-tasks.json'), 'utf8'))

/** What `link` would do, read only: `{ ok: true, step: null | 'install' | 'restore', module, entry? }`, or why it cannot be done. */
function planOf (db, manifest) {
  const list = db.modules()
  const active = (id) => list.find((m) => m.id === id && m.state === 'active')
  if (active(CORE_MODULE) === undefined) return no('not_linked', 'the business base has no core')
  const projects = active(PROJECTS_MODULE)
  if (projects === undefined || projects.source !== 'shipped') return no('not_linked', 'the business base has no active Projects module')
  if (!PROJECTS_VERSIONS.includes(projects.version)) return no('incompatible_version', 'the tasks need Projects ' + PROJECTS_VERSIONS.join(' or ') + ', this base has ' + String(projects.version) + ': nothing was changed')
  const objects = db.objects({ all: true })
  const project = findObject(objects, PROJECT)
  if (project === undefined || !(projects.objects || []).includes(PROJECT)) return no('unexpected_shape', 'the projects table is not the one the module made: nothing was changed')
  if (project.archived !== undefined) return no('archived', 'the projects table is archived: restore it first')

  const module = resolveModule(manifest, languageOfDb(db))
  const table = findObject(objects, PROJECT_TASK)
  const added = module.extends.find((e) => e.object === PROJECT).fields
  const entry = list.find((m) => m.id === manifest.id)
  if (entry !== undefined) {
    if (entry.source !== 'shipped') return no('module_collision', 'the base already has another module named "' + manifest.id + '": nothing was changed')
    if (entry.version !== manifest.version) return no('incompatible_version', 'the base has version ' + String(entry.version) + ' of the project tasks, this one is ' + manifest.version + ': nothing was changed')
    if (table === undefined || !(entry.objects || []).includes(PROJECT_TASK)) return no('unexpected_shape', 'the tasks table is not the one the module made: nothing was changed')
    const missing = (fields, there) => fields.filter((f) => !there.fields.some((x) => x.key === f.key && x.type === f.type && x.to === f.to && x.required === (f.required === true))).map((f) => there.key + '.' + f.key)
    const shipped = module.objects.find((o) => o.key === PROJECT_TASK).fields
    const changed = [...missing(shipped, table), ...missing(added, project)]
    if (changed.length > 0) return no('unexpected_shape', 'the base does not have the fields of the module (' + changed.join(', ') + '): nothing was changed', { fields: changed })
    if (entry.state !== 'active') return { ok: true, step: 'restore', module, entry }
    if (table.archived !== undefined) return no('archived', 'the tasks table is archived: restore it first')
    return { ok: true, step: null, module, entry }
  }

  if (table !== undefined) return no('table_collision', 'the base already has a table "' + PROJECT_TASK + '": nothing was changed', { tables: [PROJECT_TASK] })
  const taken = added.filter((f) => project.fields.some((x) => x.key === f.key)).map((f) => f.key)
  if (taken.length > 0) return no('field_collision', 'the projects already have a field of their own named ' + taken.join(', ') + ': nothing was changed', { fields: taken })
  const views = objects.flatMap((o) => db.listViews(o.key)).map((v) => v.id).filter((id) => module.views.some((v) => v.id === id))
  if (views.length > 0) return no('view_collision', 'the base already has a view named ' + views.join(', ') + ': nothing was changed', { views })
  if (project.fields.length + added.length > MAX_FIELDS) return no('too_many_fields', 'the projects table has no room for the new field: nothing was changed')
  if (objects.length + module.objects.length > MAX_OBJECTS) return no('too_many_tables', 'the base has no room for another table: nothing was changed')
  const v = validateModule(manifest, objects, { lang: languageOfDb(db) })
  return v.ok ? { ok: true, step: 'install', module: v.resolved } : no('invalid', String(v.errors[0] || 'the module does not fit'))
}

/** Turns the module on again. Taking a module back (« rollback ») removed its views, so those come back too; views the person removed from a module only turned off stay removed. */
function restore (db, { module, entry }, by, now) {
  const r = setModuleState({ db, id: entry.id, on: true, by, now })
  if (!r.ok || entry.state !== 'removed') return r
  for (const { object, ...view } of module.views) {
    if (db.getView(object, view.id) !== null) continue
    const saved = db.saveView(object, view, by)
    if (!saved.ok) return no('failed', 'view ' + view.id + ': ' + saved.message)
  }
  return r
}

/** Puts the module in an open, unpublished base, or turns it on again: `{ ok: true, installed, reactivated? }`, or a refusal with the base as it was. Without a copy nothing is written. */
function put (db, manifest, snapshots, by) {
  const first = planOf(db, manifest)
  if (!first.ok) return first
  if (first.step === null) return { ok: true, installed: false }
  const now = Date.now()
  let taken = null
  try { taken = snapshot(db, snapshots, manifest.id + '-' + manifest.version, now) } catch (e) { /* refused just below */ }
  if (taken === null) return no('snapshot', 'the copy of the base could not be made: nothing was changed')
  try {
    return db.together(() => {
      const plan = planOf(db, manifest)
      if (!plan.ok) return plan
      if (plan.step === null) return { ok: true, installed: false }
      const known = new Set(troubles(db))
      const r = plan.step === 'restore' ? restore(db, plan, by, now) : installModule({ db, module: plan.module, source: 'shipped', by, taken, now })
      if (!r.ok) return r
      const added = troubles(db).filter((p) => !known.has(p))
      if (added.length > 0) return no('unsound', 'the base would not check: ' + added.slice(0, 3).join(', '))
      return plan.step === 'restore' ? { ok: true, installed: false, reactivated: true } : { ok: true, installed: true }
    })
  } catch (e) { return no('failed', String((e && e.message) || e).slice(0, 300)) }
}

/**
 * `{ link }` over the business base. `options.db` (optional) binds the door to one business base: a workspace whose business base is another one is refused (`wrong_base`).
 * `service` is the dbs service (deferred is fine).
 */
export function projectTasksDoor (service, options = {}) {
  const bound = isPlain(options) && typeof options.db === 'string' && options.db !== '' ? options.db : null

  return Object.freeze({
    /**
     * Puts the module in the business base, which must exist with Projects 1.1.0 active: `{ ok: true, db, installed, reactivated? }`. Asked again, it changes nothing (`installed: false`).
     * A refusal is `{ ok: false, error, message }` with the base as it was: `not_linked`, `wrong_base`, `archived`, `published`, `incompatible_version`, `field_collision` (names the
     * `fields`), `table_collision` (names the `tables`), `view_collision`, `module_collision`, `unexpected_shape`, `snapshot`…
     */
    link ({ by = PROJECT_TASKS_MODULE } = {}) {
      const paths = pathsOf(service.dir)
      const known = readBusiness(paths.business)
      if (!isUlid(known.db)) return fail('not_linked', 'there is no business base yet')
      if (bound !== null && bound !== known.db) return fail('wrong_base', 'this door is not bound to the business base of this workspace')
      const b = service.byId(known.db)
      if (!b.ok) return fail('not_linked', 'the business base cannot be opened')
      if (b.db.info().archived !== null) return fail('archived', 'the business base is archived')
      if (b.db.published === true) return fail('published', 'the app is published: its structure is locked')
      const { ok, code, message, ...rest } = put(b.db, projectTasksManifest(), paths.snapshots(known.db), by)
      return ok ? { ok: true, db: known.db, ...rest } : fail(code || 'failed', message || 'the base refused it', rest)
    },
  })
}

// kybernos-db — the agent's tools for the modules of the business base (« Mon entreprise »):
//
//   module_list       the modules of the base, their state, and the drafts waiting                         (read)
//   module_turn       turn a module on or off (off = its tables archived, nothing deleted)                 (the person approves a card)
//   module_draft      write a new module (data only: tables, fields, views), check it, try it in a copy     (free: the base is not written)
//   module_apply      put a checked draft into the base; a copy of the base is kept first                  (card)
//   module_rollback   take a module back: off, its views removed; its tables stay archived                 (card)
//
// A module Kaby writes is data checked by modules/spec.mjs before anything is written: a closed list of field types, limits, its tables named after it, no code, no address.
// It is tried in a throw-away copy of the base (`dryRun`) when drafted and again when applied. Deleting for good stays the person's alone.

import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isUlid } from '../core/index.mjs'
import { writeSample } from '../instantiate.mjs'
import { dryRun, installModule, languageOfDb, readBusiness, rollbackModule, setModuleState } from '../modules/engine.mjs'
import { OFFERED, installShipped, shippedManifest } from '../modules/shipped.mjs'
import { MODULE_ID, validateModule } from '../modules/spec.mjs'

export const MODULE_NAMES = ['module_list', 'module_turn', 'module_draft', 'module_apply', 'module_rollback']
const BY = 'agent'
const TEXT = (text) => [{ type: 'text', text }]
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const problem = (error, detail, extra) => ({ ok: false, error, detail, ...(extra || {}) })
const MAX_DRAFT = 64 * 1024

/** The business base, or `{ err }`. */
export function businessOf (service, paths) {
  const b = readBusiness(paths.business)
  if (!isUlid(b.db)) return { err: problem('no_business', 'There is no business base yet: it is made when the first trade theme is added or an older app is brought in.') }
  const r = service.byId(b.db)
  if (!r.ok) return { err: problem(r.code, r.message) }
  if (r.db.published === true) return { err: problem('published', 'The business base is published: its structure is locked until it is unpublished.') }
  return { db: r.db, id: b.db }
}

const draftsDir = (paths) => join(paths.root, 'module-drafts')
const draftFile = (paths, id) => join(draftsDir(paths), id + '.json')
export function readDraft (paths, id) {
  if (typeof id !== 'string' || !MODULE_ID.test(id)) return null
  try { return JSON.parse(readFileSync(draftFile(paths, id), 'utf8')) } catch (e) { return null }
}
function listDrafts (paths) {
  try { return readdirSync(draftsDir(paths)).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).filter((id) => MODULE_ID.test(id)).sort() } catch (e) { return [] }
}

const langOf = (db) => { try { return languageOfDb(db) } catch (e) { return 'en' } }

/** `ports.paths` is modules/host.mjs `pathsOf(dbs dir)`. */
export function moduleTools (service, ports = {}) {
  const paths = ports.paths

  const listTool = {
    name: 'module_list',
    description: 'Lists the modules of the business base (« Mon entreprise »): the core, the trades (shop, real estate…) and the ones you made, with their state (active, archived = turned off, removed = taken back), their tables and version; the shipped ones that can be added with module_turn (`available`), and the drafts you wrote that wait for module_apply.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, modules: { type: 'array' } }, required: ['ok'] },
      render: (args, v) => TEXT(v.ok ? v.modules.map((m) => m.name + ' (' + m.id + ' ' + m.version + '): ' + m.state).join('\n') + (v.available.length ? '\nAvailable: ' + v.available.join(', ') : '') + (v.drafts.length ? '\nDrafts: ' + v.drafts.join(', ') : '') : 'No modules: ' + v.detail),
    },
    async execute () {
      const t = businessOf(service, paths)
      if (t.err) return t.err
      return { ok: true, db: t.id, modules: t.db.modules().map((m) => ({ id: m.id, name: m.name, version: m.version, state: m.state, source: m.source, tables: m.objects, requires: m.requires, at: m.at })), available: OFFERED.filter((id) => !t.db.modules().some((m) => m.id === id)), drafts: listDrafts(paths) }
    },
  }

  const turnTool = {
    name: 'module_turn',
    description: 'Turns a module of the business base on or off. Off puts its tables away (archived: hidden, nothing deleted) and turns off the modules that need it; on brings them back, or adds a shipped module the base does not have yet (alm: versions, test runs and bugs of a project; alm-fixes: fix campaigns and deliveries; knowledge: articles for the team or the customers; helpdesk: tickets, with the calls, e-mails and chats of the customers; creative: the Creative Studio, with creations, shared assets, exports and campaigns). The core never turns off. The person approves a card.',
    parameters: { type: 'object', additionalProperties: false, properties: { id: { type: 'string', description: 'The module id (module_list).' }, on: { type: 'boolean' } }, required: ['id', 'on'] },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (a, v) => TEXT(v.ok ? (a.on ? 'Turned on: ' : 'Turned off: ') + v.module : 'Not changed: ' + v.error + (v.detail ? ' — ' + v.detail : '')),
    },
    async execute (args) {
      const a = plain(args) ? args : {}
      const t = businessOf(service, paths)
      if (a.on === true && OFFERED.includes(a.id) && (!t.err || t.err.error === 'no_business')) {
        const r = installShipped(service, { id: a.id, by: BY, snapshots: paths.snapshots })
        if (r.ok && typeof ports.added === 'function') ports.added(a.id)
        return r.ok ? { ok: true, module: a.id, state: 'active', installed: r.installed } : problem(r.code, r.message)
      }
      if (t.err) return t.err
      const r = setModuleState({ db: t.db, id: String(a.id), on: a.on === true, by: BY, cascade: true })
      return r.ok ? { ok: true, module: r.entry.name, state: r.entry.state, ...(r.also ? { also: r.also } : {}) } : problem(r.code, r.message)
    },
  }

  const draftTool = {
    name: 'module_draft',
    description: 'Writes a NEW module for the business base as data (never code), checks it and tries it in a throw-away copy of the base: nothing in the base changes. '
      + 'Shape: { id, version: "1.0.0", name: { en, fr }, description?: { en, fr }, requires?: ["core", …], objects: [{ key, label: { en, fr }, title?, fields: [{ key, type, label: { en, fr }, options?, to?, many?, … }] }], '
      + 'extends?: [{ object: "contact", fields?: [...], options?: { <choice field>: [options] } }], views?: [{ object, id, name: { en, fr }, kind: "table"|"board"|"cards"|"calendar"|"map", by?, date? }], sample?: { rows: { <table>: [{ ref?, values }] } } }. '
      + 'Every table you add is called by the module id (id "repairs" → tables "repairs" or "repairs_…"). A link may point at the core\'s contact or note, or at the tables of a module it requires. '
      + 'Then show the person what it adds and call module_apply when they agree.',
    parameters: { type: 'object', additionalProperties: false, properties: { module: { type: 'object', description: 'The module, as described.' } }, required: ['module'] },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (a, v) => TEXT(v.ok ? 'Draft ' + v.id + ' checked and tried in a copy: tables ' + v.would.tables.join(', ') + (v.rows ? ', ' + v.rows + ' sample rows' : '') + '. Apply it with module_apply.' : 'Draft refused: ' + v.error + (v.errors ? ' — ' + v.errors.slice(0, 4).join('; ') : v.detail ? ' — ' + v.detail : '')),
    },
    async execute (args) {
      const a = plain(args) ? args : {}
      const t = businessOf(service, paths)
      if (t.err) return t.err
      const raw = plain(a.module) ? a.module : null
      if (raw === null) return problem('shape', 'module is an object')
      const { sample, ...manifest } = raw
      const text = JSON.stringify(raw)
      if (text.length > MAX_DRAFT) return problem('too_big', 'a module is at most 64 KB')
      if (t.db.modules().some((m) => m.id === manifest.id)) return problem('exists', 'the base already has a module "' + String(manifest.id) + '": pick another id')
      const v = validateModule(manifest, t.db.objects({ all: true }), { custom: true, lang: langOf(t.db) })
      if (!v.ok) return problem('invalid', 'the module does not check', { errors: v.errors })
      const tried = dryRun({ db: t.db, module: v.resolved, source: 'kaby', tmpDir: paths.trial, sample, writeSample })
      if (!tried.ok) return problem(tried.code, tried.message, tried.errors ? { errors: tried.errors } : undefined)
      mkdirSync(draftsDir(paths), { recursive: true, mode: 0o700 })
      const file = draftFile(paths, manifest.id)
      const tmp = file + '.' + process.pid + '.tmp'
      writeFileSync(tmp, JSON.stringify(raw, null, 2) + '\n', { mode: 0o600 })
      renameSync(tmp, file)
      return { ok: true, id: manifest.id, would: tried.would, rows: tried.rows }
    },
  }

  const applyTool = {
    name: 'module_apply',
    description: 'Puts a draft module (module_draft) into the business base: a copy of the base is kept first, then its tables, fields and views are added, and its sample rows if it has some. The person approves a card.',
    parameters: { type: 'object', additionalProperties: false, properties: { id: { type: 'string', description: 'The id of the draft.' }, sample: { type: 'boolean', description: 'Also write the sample rows of the draft (default false).' } }, required: ['id'] },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (a, v) => TEXT(v.ok ? 'Module ' + v.module + ' added to the base: ' + v.tables.join(', ') : 'Not applied: ' + v.error + (v.errors ? ' — ' + v.errors.slice(0, 4).join('; ') : v.detail ? ' — ' + v.detail : '')),
    },
    async execute (args) {
      const a = plain(args) ? args : {}
      const t = businessOf(service, paths)
      if (t.err) return t.err
      const raw = readDraft(paths, a.id)
      if (raw === null) return problem('no_draft', 'no draft "' + String(a.id) + '": write it with module_draft first')
      const { sample, ...manifest } = raw
      const v = validateModule(manifest, t.db.objects({ all: true }), { custom: true, lang: langOf(t.db) })
      if (!v.ok) return problem('invalid', 'the draft no longer fits the base', { errors: v.errors })
      const r = installModule({ db: t.db, module: v.resolved, source: 'kaby', by: BY, snapshots: paths.snapshots(t.id) })
      if (!r.ok) return problem(r.code, r.message, r.errors ? { errors: r.errors } : undefined)
      let rows = 0
      if (a.sample === true && plain(sample)) {
        try { rows = writeSample({ db: t.db, objects: t.db.objects(), sample, by: BY }).rows } catch (e) { return { ok: true, module: r.entry.name, tables: r.entry.objects, rows: 0, warning: 'the sample rows were refused: ' + String(e.message).slice(0, 200) } }
      }
      try { rmSync(draftFile(paths, a.id), { force: true }) } catch (e) { /* kept */ }
      return { ok: true, module: r.entry.name, tables: r.entry.objects, rows }
    },
  }

  const rollbackTool = {
    name: 'module_rollback',
    description: 'Takes a module back, the way it came: it is turned off (its tables archived, nothing deleted), its views are removed and it is marked removed. Modules that need it are turned off too. The person approves a card. To use it again, install it again.',
    parameters: { type: 'object', additionalProperties: false, properties: { id: { type: 'string' } }, required: ['id'] },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (a, v) => TEXT(v.ok ? 'Taken back: ' + v.module : 'Not taken back: ' + v.error + (v.detail ? ' — ' + v.detail : '')),
    },
    async execute (args) {
      const a = plain(args) ? args : {}
      const t = businessOf(service, paths)
      if (t.err) return t.err
      const r = rollbackModule({ db: t.db, id: String(a.id), by: BY, cascade: true })
      return r.ok ? { ok: true, module: r.entry.name } : problem(r.code, r.message)
    },
  }

  const guarded = (tool) => ({
    ...tool,
    output: { ...tool.output, render: (args, value) => { try { return tool.output.render(args, value) } catch (e) { return TEXT(String(JSON.stringify(value)).slice(0, 300)) } } },
  })
  return [listTool, turnTool, draftTool, applyTool, rollbackTool].map(guarded)
}

/** The words of the cards, a `{ en, fr }` pair each (the French lives only in this table). */
const SAY = {
  apply: { en: 'Add the module « ', fr: 'Ajouter le module « ' },
  applyTables: { en: ' » to your base: tables ', fr: ' » à ta base : tables ' },
  applyCopy: { en: '. A copy of the base is kept first.', fr: '. Une copie de la base est gardée avant.' },
  on: { en: 'Turn the module « ', fr: 'Réactiver le module « ' },
  onBack: { en: ' » back on: its tables come back as they were.', fr: ' » : ses tables reviennent telles quelles.' },
  off: { en: 'Turn off the module « ', fr: 'Ranger le module « ' },
  offKept: { en: ' »: its tables are archived, nothing is deleted.', fr: ' » : ses tables sont archivées, rien n’est effacé.' },
  back: { en: 'Take back the module « ', fr: 'Retirer le module « ' },
  backKept: { en: ' »: its tables are archived and its views removed, nothing is deleted.', fr: ' » : ses tables sont archivées et ses vues retirées, rien n’est effacé.' },
  also: { en: ' Also turned off: ', fr: ' Rangés aussi : ' },
}
const both = (fn) => ({ en: fn('en'), fr: fn('fr') })
const alsoOf = (deps, l) => (deps ? SAY.also[l] + deps + '.' : '')
const CARD = {
  apply: (en, fr, tables) => both((l) => SAY.apply[l] + (l === 'fr' ? fr : en) + SAY.applyTables[l] + tables + SAY.applyCopy[l]),
  on: (name) => both((l) => SAY.on[l] + name + SAY.onBack[l]),
  off: (name, deps) => both((l) => SAY.off[l] + name + SAY.offKept[l] + alsoOf(deps, l)),
  back: (name, deps) => both((l) => SAY.back[l] + name + SAY.backKept[l] + alsoOf(deps, l)),
}

/** The card for the module calls that ask (`tools/pre-execute`), or null. Plain words, both languages. */
export function moduleGate (service, exec, paths) {
  if (!plain(exec) || !['module_turn', 'module_apply', 'module_rollback'].includes(exec.name)) return null
  const a = plain(exec.arguments) ? exec.arguments : {}
  const t = businessOf(service, paths)
  let words = null
  if (exec.name === 'module_turn' && a.on === true && OFFERED.includes(a.id) && (t.err ? t.err.error === 'no_business' : !t.db.modules().some((m) => m.id === a.id))) {
    const m = shippedManifest(a.id)
    const { en, fr } = CARD.apply(m.name.en, m.name.fr, m.objects.map((o) => o.label.fr).join(', '))
    return { kind: 'ask', reason: en, displayReason: { en, fr } }
  }
  if (t.err) return null
  if (exec.name === 'module_apply') {
    const raw = readDraft(paths, a.id)
    if (raw === null) return null
    const tables = (Array.isArray(raw.objects) ? raw.objects : []).map((o) => (plain(o.label) ? o.label.fr || o.label.en : o.key)).join(', ')
    const name = plain(raw.name) ? raw.name : { en: String(a.id) }
    words = CARD.apply(name.en, name.fr || name.en, tables)
  } else {
    const m = t.db.modules().find((x) => x.id === a.id)
    if (m === undefined) return null
    if (exec.name === 'module_turn' && a.on === true) words = CARD.on(m.name)
    else {
      const deps = t.db.modules().filter((x) => x.state === 'active' && (x.requires || []).includes(m.id)).map((x) => x.name)
      words = (exec.name === 'module_rollback' ? CARD.back : CARD.off)(m.name, deps.join(', '))
    }
  }
  const { en, fr } = words
  return { kind: 'ask', reason: en, displayReason: { en, fr } }
}


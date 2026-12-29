// kybernos-db — what the page asks the host, over the service of dbs (agent/service.mjs). Pure: no http, no clock but the one injected.
//
// The page is the person: its writes are journalled as « person », never as what the request says, and it sees every field in clear (`can()` allows a person
// everything). It reads whole tables and does its search, filter and sort in the browser with the same core the agent uses, so the two always agree.
//
// `api.as(actor)` is the same door for someone else. The owner (`{ kind: 'person', role: 'owner' }`) gets the door above. A team member (`{ kind: 'member', role: <profile id>, id }`)
// gets a door that asks `can()` before every answer, from the profile the app itself holds (core/profiles.mjs): a table without a grant is not listed, a hidden field is not in
// any answer, a write that touches a field the profile gives only to read is refused, a member never deletes, restores, changes a view or the structure, and their writes are
// journalled as « member:<id> ». Anyone else gets a door that refuses everything (`forbidden`). The decision is made here, on every call, never in the page.
//
//   state({ lang? })                     the dbs (apps) with their objects, fields and views, a fingerprint to poll, the archived apps, and « today »; on a host that can publish, each db also says
//                                        `published` (null, or { slug, url, since, lastSync, syncError, host: { id, name, region } | null, hostGone }) and the state says `hosting` ({ available, name }): no secret
//   app({ db, object?, op, confirm? })   op: archive | restore | delete, for an app or (with `object`) one of its tables; delete only what is archived, and asks the name back
//   impact({ db, object? })              what deleting an app or a table would take: tables, rows, links cut, files
//   records({ db, object, deleted?, limit?, q?, flt?, sorts? })   the records of one object: up to `limit` (default and ceiling 50,000, the most an import loads; the Tables page asks for 5,000),
//                                       narrowed first by a search `q`, a filter `flt` and `sorts` (JSON, a view's) when given, so a big table is searched whole; `total` is the table, `matched` what the query keeps
//   links({ db, object, id })            what points at a record, from the other tables: one group per link field, with the first records of each
//   write({ db, object, op, id?, values? })   op: create | update | delete | restore
//   upload({ db, object, field, name, type, bytes })   stores a file for an attachment field and gives the value to write (the file waits, unheld, until a row holds it)
//   file({ db, object, id, field, hash })     one file a row holds, with its bytes
//   till({ db, archive? })              whether each ticket of the till is still the one that was paid (modules/supply-acts.mjs)
//   products({ db })                     the products with their variants, the price of today, the margin and the state of the stock (modules/stock.mjs)
//   stock({ db, op, product | variant, quantity, reason?, document? })   op: count | adjust; a movement is added, nothing is overwritten
//   view({ db, object, op, view?, id? })      op: save | remove
//   module({ db, id, op })                op: on | off | rollback; sample | unsample puts the made-up rows of a module in or out (modules/sample-data.mjs); the state says `samples`, how many each put in

import { can, fieldAccess, grantOf, grantUpdates, isGroup, profileOf, queryRecords } from './core/index.mjs'
import { findObject } from './store/catalog.mjs'
import { appNameIn, fieldIn, langOf, moduleIn, objectIn, sameApp, sameWord, word } from './modules/labels.mjs'
import { planUndo, readHistory } from './history.mjs'
import { rollbackModule, setModuleState, snapshot } from './modules/engine.mjs'
import { eraseSample, loadSample, samplesOf } from './modules/sample-data.mjs'
import { installShipped, planShipped } from './modules/shipped.mjs'
import { businessOf } from './agent/module-tools.mjs'
import { CHAT_FIELD, MOVE, PRODUCT, TICKET, VARIANT, adjustStock, countStock, readProducts, watched } from './modules/supply.mjs'
import { ACTS, act, isAct } from './modules/acts.mjs'
import { checkTill, tillArchive } from './modules/supply-acts.mjs'
import { hasTalk } from './modules/record-chat.mjs'
import { readActivity } from './modules/alm-live.mjs'
import { readRecetteStatus } from './modules/recette-status.mjs'
import { ACTS as TEAM_ACTS, act as teamAct, isAct as isTeamAct } from './modules/team-acts.mjs'
import { changeRow, createRow, freeSlots, nowHere, removeRow, restoreRow } from './modules/appointments.mjs'

/** The most records one answer holds, and what it holds when the caller does not say (a dashboard reads a whole sales file: 50,000 is what an import may load). A caller may ask for fewer with `limit`. */
export const RECORDS_MAX = 50000
/** How many records a call asks for: `limit`, a whole number from 1 to RECORDS_MAX, else RECORDS_MAX. */
const limitOf = (a) => { const n = typeof a.limit === 'number' ? a.limit : (typeof a.limit === 'string' && /^\d{1,6}$/.test(a.limit) ? Number(a.limit) : NaN); return Number.isInteger(n) && n >= 1 ? Math.min(n, RECORDS_MAX) : RECORDS_MAX }
/** The longest search text, and the longest filter or sorts (JSON), a `records` call takes. */
const SEARCH_MAX = 200
const QUERY_JSON_MAX = 20000
/** What narrows a `records` call before the cut: `{ q, flt, sorts }` from the search text and the two JSON texts, null when none is given, `{ err }` when one is not understood. */
const narrowing = (a) => {
  const q = typeof a.q === 'string' ? a.q.slice(0, SEARCH_MAX) : ''
  const parse = (text, ok) => {
    if (typeof text !== 'string' || text === '') return undefined
    const v = text.length <= QUERY_JSON_MAX ? JSON.parse(text) : null
    if (!ok(v)) throw new Error('shape')
    return v
  }
  let flt
  let sorts
  try { flt = parse(a.flt, isGroup); sorts = parse(a.sorts, Array.isArray) } catch (e) { return { err: fail('bad_query', 'the filter or the sorts could not be read') } }
  return q.trim() === '' && flt === undefined && sorts === undefined ? null : { q, flt, sorts }
}
export const LINKS_MAX = 50
const OWNER_BY = 'person'
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (error, message, extra) => ({ ok: false, error, message, ...(extra || {}) })
const fromStore = (r) => fail(r.code || 'failed', r.message || 'the engine refused it', Array.isArray(r.errors) ? { errors: r.errors.slice(0, 8) } : r.rule !== undefined ? { rule: r.rule } : undefined)
const localDay = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

/** Every row of every table of a db, deleted ones included: what an app weighs. */
const sumRows = (db) => db.objects({ all: true }).reduce((n, o) => n + db.list(o.key, { deleted: 'all' }).length, 0)

/** A record the way the page reads it. */
const shape = (rec) => ({ id: rec.id, values: rec.values, rev: rec.rev, created: rec.created, modified: rec.modified, deleted: rec.deleted })

const PUBLISHED_MESSAGE = 'This app is published: its rows are written through the web app. Unpublish it first to change its structure or its views.'

/**
 * `service` is agent/service.mjs; `ports.today()` gives « today » as YYYY-MM-DD, `ports.markers()` `{ <template id>: <db id> }` (which template made which database).
 * `ports.remote` (DSH only) is `{ info(dbId) → published | null, hosting() → { available, … } }`: the page learns from it which apps are published. A published app's rows are
 * written through the host's forwarding (routes.mjs), never by this door: if a write or an upload reaches it for a published db, it is refused.
 * `ports.hold` (held.mjs `call`) keeps what somebody's rights only let them do with an approval: `service` gives them an app seen with their rights (access/), whose handle says `limited`.
 */
export function makeApi ({ service, ports = {} }) {
  const today = typeof ports.today === 'function' ? ports.today : localDay
  const remote = plain(ports.remote) ? ports.remote : null
  const publishedOf = (id) => { try { const p = remote.info(id); return plain(p) ? p : null } catch (e) { return null } }
  const hostingOf = () => { try { const h = remote.hosting(); return plain(h) ? h : { available: false } } catch (e) { return { available: false } } }
  /** `Map<db id, template id[]>`; empty when the markers cannot be read. Since the business base (2026-12-07) one db can hold several templates, one module each. */
  const templates = () => {
    const out = new Map()
    try { const m = typeof ports.markers === 'function' ? ports.markers() : {}; if (plain(m)) for (const [t, id] of Object.entries(m)) if (typeof id === 'string') out.set(id, [...(out.get(id) || []), t]) } catch (e) { /* no markers: no template names */ }
    return out
  }
  /** `template` (the first, as before) and `templates` (all) of a db, for the page and the dashboards. */
  const madeOf = (made, id) => { const list = made.get(id) || []; return { template: list.length > 0 ? list[0] : null, templates: list } }

  /** The db and object a request means, or `{ err }`. */
  const aim = (q) => {
    const a = plain(q) ? q : {}
    const r = service.resolve(typeof a.db === 'string' && a.db !== '' ? a.db : undefined)
    if (!r.ok) return { err: fail(r.code, r.message) }
    const obj = findObject(r.db.objects(), a.object)
    if (!obj) return { err: fail('unknown_object', 'no such table in this database') }
    return { db: r.db, obj, a }
  }

  /** The db a request about the journal means, whatever the table. */
  const base = (q) => {
    const a = plain(q) ? q : {}
    const r = service.resolve(typeof a.db === 'string' && a.db !== '' ? a.db : undefined)
    return r.ok ? { db: r.db, a } : { err: fail(r.code, r.message) }
  }
  /** A gesture on an app: made at once, unless the rights of who asks say no, or say that it waits for an approval (then `{ ok: false, error: 'waiting' }`, with nothing written). */
  const within = (db, change, by, sign, reason, go) => {
    if (db.limited !== true || typeof ports.hold !== 'function') return go()
    const held = ports.hold(db, sign ?? {}, reason, by)
    const kept = held.take(change)
    if (kept === null) return go()
    if (kept.held !== true) return fail(kept.error, kept.detail)
    const r = held.close()
    return r.waiting === undefined ? fail('failed', r.waitingError) : fail('waiting', 'Sent to « To approve »: nothing changes until somebody who may answer says yes.', { waiting: r.waiting })
  }
  /** What belongs to an administrator once there are rights. */
  const reserved = (db) => (db.limited === true ? fail('forbidden', 'only an administrator changes this', { reason: 'admin-only' }) : null)

  /** Takes one change back with an ordinary write through `door`, so whoever asks needs the right to make that write. */
  const undoBy = (door, may) => (body, sign) => {
    const t = base(body)
    if (t.err) return t.err
    if (t.db.published === true) return fail('published', PUBLISHED_MESSAGE)
    const plan = planUndo({ db: t.db, id: t.a.id, ...(may === undefined ? {} : { may: may(t.db) }) })
    return plan.ok ? door.write({ ...plan.write, db: t.a.db }, { ...sign, undoes: t.a.id }) : plan
  }

  const stockBy = (by) => (body, sign) => {
    const t = base(body)
    if (t.err) return t.err
    if (t.db.published === true) return fail('published', PUBLISHED_MESSAGE)
    const { op, product, variant, quantity, reason, document, warehouse, lot } = t.a
    const go = { count: countStock, adjust: adjustStock }[op]
    if (go === undefined) return fail('invalid', 'op is count or adjust')
    const about = { product, variant, document, ...(warehouse === undefined ? {} : { warehouse }), ...(lot === undefined ? {} : { lot }) }
    const r = within(t.db, { op, about, quantity }, by, sign, reason, () => go(t.db, { ...about, quantity, reason }, by, { ...sign, reason }))
    if (r.error !== undefined) return r
    return r.ok ? { ok: true, move: shape(r.move), variant: r.variant, before: r.before, after: r.after } : { ...fromStore(r), ...(r.variants === undefined ? {} : { variants: r.variants }), ...(r.cells === undefined ? {} : { cells: r.cells }) }
  }
  /** One gesture of the goods or of the money: it changes several rows (modules/acts.mjs). */
  const supplyBy = (by) => (body, sign) => {
    const t = base(body)
    if (t.err) return t.err
    if (t.db.published === true) return fail('published', PUBLISHED_MESSAGE)
    const { db: _, reason, ...about } = t.a
    if (!isAct(about.op)) return fail('invalid', 'no such gesture')
    // a payment taken on a reader counts only when it went through, for this very amount, and once (pay/cards.mjs)
    const taken = []
    if (about.op === 'till_sell' && Array.isArray(about.payments)) {
      for (const p of about.payments.filter((x) => plain(x) && x.card !== undefined)) { const c = ports.cards?.paid(p.card, p.amount) ?? fail('card_not_paid', 'no reader is connected'); if (!c.ok || taken.includes(p.card)) return c.ok ? fail('card_used', 'the same card payment is there twice') : c; taken.push(p.card) }
      about.payments = about.payments.map((p) => (!plain(p) ? p : p.card === undefined ? { ...p, ref: /^pi_/.test(p.ref) ? null : p.ref } : { method: 'card', amount: p.amount, ref: ports.cards.paid(p.card, p.amount).ref }))
    }
    // the same for an invoice; what a test account says is never noted on a real one
    if (about.op === 'pay' && about.card !== undefined) {
      if (ports.cards?.read().mode === 'test') return fail('test_card', 'this payment was made with a test account: it is not noted')
      const c = ports.cards?.paid(about.card, about.amount) ?? fail('card_not_paid', 'no reader is connected')
      if (!c.ok) return c
      taken.push(about.card)
      Object.assign(about, { method: 'in_person', ref: c.ref })
      delete about.card
    }
    const r = within(t.db, { op: 'supply', object: ACTS[about.op].object, about }, by, sign, reason, () => act(t.db, about, by, { ...sign, reason }))
    if (r.ok) for (const id of taken) ports.cards.used(id, r.title ?? r.id)
    if (r.ok || r.error !== undefined) return r
    const { ok, code, message, ...more } = r
    return { ...fromStore(r), ...more }
  }

  /** The owner's door, writing as `by`. */
  const ownerDoor = (by) => ({
    journal (q) { const t = base(q); return t.err ? t.err : readHistory({ db: t.db, q: t.a }) },
    undo (body, sign) { return undoBy(this)(body, sign) },

    /** The products with their variants, and what is worked out from them (modules/stock.mjs `readProducts`). */
    products (q) { const t = base(q); if (t.err) return t.err; const r = readProducts({ db: t.db, today: today() }); return r.ok ? { ...r, fingerprint: t.db.fingerprint() } : fromStore(r) },
    /** The free times for a service (modules/appointments.mjs `freeSlots`): `{ db, service, staff?, from?, days? }`. */
    slots (q) { const t = base(q); if (t.err) return t.err; const { service: of, staff, from, days } = t.a; const r = freeSlots(t.db, { service: of, staff, from, ...(days === undefined ? {} : { days: Number(days) }) }, nowHere()); return r.ok ? r : fromStore(r) },
    /** The tickets read again one after the other: `{ db, archive? }`, `archive` for everything a control asks for (modules/supply-acts.mjs `checkTill`). */
    till (q) {
      const t = base(q)
      if (t.err) return t.err
      if (!watched(t.db, 'till_sale')) return fail('no_module', 'the till is not on in this app')
      // somebody who does not see every ticket whole would find a chain that looks broken
      if (t.db.limited === true && !['till_sale', 'till_line', 'till_payment', 'till_session'].every((k) => t.db.rights(k).see.every((n) => n > 0))) return fail('forbidden', 'you may not do that here', { reason: 'no-access' })
      const { ok, ...found } = checkTill(t.db)
      return { ok: true, sound: ok, ...found, ...(t.a.archive === undefined ? {} : { archive: tillArchive(t.db) }) }
    },
    /** The stock counted or adjusted: `{ db, op: count|adjust, product | variant, quantity, reason?, document? }`. */
    stock: stockBy(by),
    /** A gesture of the team modules that writes several rows: `{ db, op, … }` (modules/team-acts.mjs). */
    team (body, sign) {
      const t = base(body)
      if (t.err) return t.err
      if (t.db.published === true) return fail('published', PUBLISHED_MESSAGE)
      const { db: _, ...about } = t.a
      const r = teamAct(t.db, about, by, sign)
      if (r.ok) return r
      const { ok, code, message, ...more } = r
      return { ...fromStore(r), ...more }
    },
    /** A gesture that changes several rows: `{ db, op, … }`. */
    supply: supplyBy(by),

    state (q) {
      const lang = langOf(plain(q) ? q.lang : undefined)
      const dbs = []
      const archived = []
      const unreadable = []
      const made = templates()
      for (const d of service.list()) {
        const r = service.byId(d.id)
        // (one read of the db for its hundreds of small ones)
        const told = () => {
          if (d.archived !== null) {
            if (r.ok && r.db.limited === true) return
            if (r.ok) { try { archived.push({ id: d.id, name: appNameIn(d.name, lang), archived: d.archived, tables: r.db.objects({ all: true }).length, objects: r.db.objects({ all: true }).map((o) => ({ key: o.key, fields: o.fields.map((f) => ({ key: f.key, ...(f.total === undefined ? {} : { total: f.total }) })) })), rows: sumRows(r.db) }) } catch (e) { /* a db that fails here is not listed */ } }
            return
          }
          if (!r.ok) { unreadable.push({ id: d.id, name: d.name, error: r.code, message: r.message }); return }
          let fingerprint = ''
          try { fingerprint = r.db.fingerprint() } catch (e) { unreadable.push({ id: d.id, name: d.name, error: 'failed', message: 'the database could not be read' }); return }
          dbs.push({
            id: d.id, name: appNameIn(d.name, lang), ...madeOf(made, d.id), modules: typeof r.db.modules === 'function' ? r.db.modules().map((m) => moduleIn(m, lang)) : [], ...(typeof r.db.samples === 'function' ? { samples: samplesOf(r.db) } : {}), version: r.db.info().version, fingerprint, ...(remote === null ? {} : { published: publishedOf(d.id) }),
            objects: r.db.objects().map((o) => ({ ...objectIn({ ...o, views: r.db.listViews(o.key) }, lang), count: r.db.count(o.key), stamps: r.db.viewStamps(o.key), ...(r.db.limited === true ? { rights: r.db.rights(o.key) } : {}) })),
            archivedObjects: r.db.objects({ all: true }).filter((o) => o.archived !== undefined).map((o) => ({ key: o.key, label: word(o.key, o.label, lang), archived: o.archived, count: r.db.count(o.key) })),
          })
        }
        if (r.ok && typeof r.db.reading === 'function') r.db.reading(told); else told()
      }
      return { ok: true, dbs, archived, unreadable, today: today(), ...(remote === null ? {} : { hosting: hostingOf() }) }
    },

    app (body) {
      const a = plain(body) ? body : {}
      if (!['archive', 'restore', 'delete'].includes(a.op)) return fail('invalid', 'op is archive, restore or delete')
      const found = typeof a.db === 'string' ? service.list().find((d) => d.id === a.db) : undefined
      if (found === undefined) return fail('unknown_db', 'no such app')
      if (a.object === undefined) {
        if (a.op === 'delete' && !sameApp(found.name, a.confirm)) return fail('confirm', 'type the name of the app to confirm')
        const r = a.op === 'archive' ? service.archive(a.db, by) : a.op === 'restore' ? service.unarchive(a.db) : service.remove(a.db)
        return r.ok ? { ok: true, applied: r.applied !== false } : fromStore(r)
      }
      const t = service.byId(a.db)
      if (!t.ok) return fromStore(t)
      if (reserved(t.db)) return reserved(t.db)
      const obj = findObject(t.db.objects({ all: true }), a.object)
      if (!obj) return fail('unknown_object', 'no such table in this app')
      if (a.op === 'delete' && !sameWord(obj.key, obj.label, a.confirm)) return fail('confirm', 'type the name of the table to confirm')
      const r = a.op === 'archive' ? t.db.archiveObject(obj.key, by) : a.op === 'restore' ? t.db.restoreObject(obj.key, by) : t.db.deleteObject(obj.key, by)
      return r.ok ? { ok: true, applied: r.applied !== false } : fromStore(r)
    },

    /** A module this bundle ships, put in the business base by the person's own click: `{ op: 'add', id, lang }`. The base is made when there is none; a copy of it is kept first. */
    addModule ({ id, lang }) {
      if (!plain(ports.paths)) return fail('unavailable', 'no module can be added from here')
      const t = businessOf(service, ports.paths)
      if (t.err && t.err.error !== 'no_business') return fail(t.err.error, t.err.detail)
      if (!t.err && reserved(t.db)) return reserved(t.db)
      const r = installShipped(service, { id, lang: lang === 'fr' ? 'fr' : 'en', by, snapshots: ports.paths.snapshots })
      if (!r.ok) return fail(r.code, r.message)
      if (typeof ports.added === 'function') ports.added(id)
      return { ok: true, db: r.db, installed: r.installed }
    },

    /** What adding a shipped module would add, without writing: `{ op: 'plan', id }` → `{ ok, id, adds: [{ id, name: { en, fr } }] }`. */
    planModule ({ id }) {
      if (!plain(ports.paths)) return fail('unavailable', 'no module can be added from here')
      const r = planShipped(service, { id })
      return r.ok ? { ok: true, id: r.id, adds: r.adds } : fail(r.code, r.message)
    },

    /** Sample data put in a module, or taken out (modules/sample-data.mjs): `{ db, id, op: sample|unsample }` → `{ ok, rows, kept?, samples }`. A copy of the base is kept first. */
    sampleData (db, { op, id }) {
      if (db.limited === true) return fail('forbidden', 'only an administrator does this')
      const keep = (label) => (plain(ports.paths) ? snapshot(db, ports.paths.snapshots(db.info().id), label) : null)
      // the deals of the CRM are not rows of the base: who they are about is needed all the same
      const needed = op === 'sample' || typeof ports.deals !== 'function' ? [] : ports.deals().flatMap((d) => [d.contactId, d.companyId])
      const r = op === 'sample' ? loadSample(db, { id: String(id), snapshot: keep, today: today() }) : eraseSample(db, { id: String(id), by, snapshot: keep, needed })
      return r.ok ? { ...r, samples: samplesOf(db) } : fromStore(r)
    },

    /** A module of the business base turned on or off, or taken back, by the person on the Modules tab: `{ db, id, op: on|off|rollback }`. Off and back also put away the modules that need it. */
    module (body) {
      const a = plain(body) ? body : {}
      if (a.op === 'add') return this.addModule(a)
      if (a.op === 'plan') return this.planModule(a)
      if (!['on', 'off', 'rollback', 'sample', 'unsample'].includes(a.op)) return fail('invalid', 'op is on, off, rollback, sample or unsample')
      const t = service.byId(typeof a.db === 'string' ? a.db : '')
      if (!t.ok) return fromStore(t)
      if (reserved(t.db)) return reserved(t.db)
      if (t.db.published === true) return fail('published', PUBLISHED_MESSAGE)
      if (a.op === 'sample' || a.op === 'unsample') return this.sampleData(t.db, a)
      const r = a.op === 'rollback'
        ? rollbackModule({ db: t.db, id: String(a.id), by, cascade: true })
        : setModuleState({ db: t.db, id: String(a.id), on: a.op === 'on', by, cascade: true })
      return r.ok ? { ok: true, module: r.entry, ...(r.also ? { also: r.also } : {}), modules: t.db.modules() } : fail(r.code, r.message)
    },

    impact (q) {
      const a = plain(q) ? q : {}
      const t = service.byId(typeof a.db === 'string' ? a.db : '')
      if (!t.ok) return fromStore(t)
      if (reserved(t.db)) return reserved(t.db)
      const objects = t.db.objects({ all: true })
      const rowsOf = (o, only) => t.db.list(o.key, { deleted: 'all' }).filter(only || (() => true))
      const filesOf = (o, rows) => rows.reduce((n, r) => n + o.fields.filter((f) => f.type === 'attachment').reduce((m, f) => m + (Array.isArray(r.values[f.key]) ? r.values[f.key].length : 0), 0), 0)
      if (a.object === undefined) {
        let rows = 0, files = 0, links = 0, views = 0
        for (const o of objects) {
          const list = rowsOf(o)
          rows += list.length
          files += filesOf(o, list)
          links += list.reduce((n, r) => n + o.fields.filter((f) => f.type === 'relation').reduce((m, f) => m + (Array.isArray(r.values[f.key]) ? r.values[f.key].length : (r.values[f.key] ? 1 : 0)), 0), 0)
          views += t.db.listViews(o.key).length
        }
        return { ok: true, tables: objects.length, rows, links, files, views, cut: [] }
      }
      const obj = findObject(objects, a.object)
      if (!obj) return fail('unknown_object', 'no such table in this app')
      const own = rowsOf(obj)
      const cut = []
      let links = 0
      for (const o of objects) {
        if (o.key === obj.key) continue
        for (const f of o.fields) {
          if (f.type !== 'relation' || f.to !== obj.key) continue
          const n = rowsOf(o).reduce((m, r) => m + (Array.isArray(r.values[f.key]) ? r.values[f.key].length : (r.values[f.key] ? 1 : 0)), 0)
          links += n
          cut.push({ object: o.key, objectLabel: word(o.key, o.label, langOf(a.lang)), field: f.key, fieldLabel: fieldIn(o.key, f, langOf(a.lang)).label, links: n })
        }
      }
      return { ok: true, tables: 1, rows: own.length, fields: obj.fields.length, links, files: filesOf(obj, own), views: t.db.listViews(obj.key).length, cut }
    },

    records (q) {
      const t = aim(q)
      if (t.err) return t.err
      const deleted = t.a.deleted === true || t.a.deleted === '1'
      const all = t.db.list(t.obj.key, deleted ? { deleted: true } : {})
      const limit = limitOf(t.a)
      const n = deleted ? null : narrowing(t.a)
      if (n !== null && n.err) return n.err
      const rows = n === null ? all : queryRecords(all, { fields: t.obj.fields, ...n }, { today: today() })
      return { ok: true, object: t.obj.key, total: all.length, matched: rows.length, truncated: rows.length > limit, records: rows.slice(0, limit).map(shape), fingerprint: t.db.fingerprint() }
    },

    links (q) {
      const t = aim(q)
      if (t.err) return t.err
      const id = typeof t.a.id === 'string' ? t.a.id : ''
      if (t.db.get(t.obj.key, id) === null) return fail('missing', 'no such record')
      const objects = t.db.objects()
      const groups = t.db.backlinks(t.obj.key, id, { limit: LINKS_MAX }).map((g) => {
        const from = findObject(objects, g.object)
        const lang = langOf(t.a.lang)
        const field = fieldIn(from.key, from.fields.find((f) => f.key === g.field), lang)
        const titled = g.ids.map((rid) => t.db.get(g.object, rid)).filter((r) => r !== null).map((r) => ({ id: r.id, title: r.values[from.title] === null || r.values[from.title] === undefined ? '' : String(r.values[from.title]) }))
        return { object: g.object, objectLabel: word(from.key, from.label, lang), field: g.field, fieldLabel: field.label, inverse: field.inverse === undefined ? null : field.inverse, many: field.many === true, count: g.count, records: titled }
      })
      return { ok: true, object: t.obj.key, id, groups }
    },

    upload (q) {
      const t = aim(q)
      if (t.err) return t.err
      if (t.db.published === true) return fail('published', PUBLISHED_MESSAGE)
      const field = t.obj.fields.find((f) => f.key === t.a.field)
      if (!field || field.type !== 'attachment') return fail('invalid', 'there is no attachment field of that name in this table')
      if (!(t.a.bytes instanceof Uint8Array)) return fail('invalid', 'a file is bytes')
      const r = t.db.attach(t.a.bytes, { name: t.a.name, type: t.a.type }, field.maxBytes)
      return r.ok ? { ok: true, file: r.file } : fromStore(r)
    },

    file (q) {
      const t = aim(q)
      if (t.err) return t.err
      const rec = typeof t.a.id === 'string' ? t.db.get(t.obj.key, t.a.id) : null
      if (rec === null) return fail('missing', 'no such row')
      const held = rec.values[t.a.field]
      const file = Array.isArray(held) && typeof t.a.hash === 'string' ? held.find((f) => f.hash === t.a.hash) : undefined
      if (file === undefined) return fail('missing', 'that row holds no such file')
      const bytes = t.db.blobs.get(file.hash)
      if (bytes === null) return fail('missing', 'the file is not on this computer any more')
      return { ok: true, file, bytes }
    },

    // `sign` is who is at the page (core/sign.mjs), told by the host beside the request: nothing in the body is ever read as one
    write (body, sign) {
      const t = aim(body)
      if (t.err) return t.err
      const { db, obj, a } = t
      if (db.published === true) return fail('published', PUBLISHED_MESSAGE)
      if (!['create', 'update', 'delete', 'restore'].includes(a.op)) return fail('invalid', 'op is create, update, delete or restore')
      const values = plain(a.values) ? a.values : {}
      if ((obj.key === TICKET || hasTalk(obj.key)) && CHAT_FIELD in values) return fail('forbidden', 'the chat of a record is chosen by the host')
      const make = () => {
        switch (a.op) {
          case 'create': return createRow(db, obj.key, values, by, sign)
          case 'update': return changeRow(db, obj.key, a.id, values, by, sign)
          case 'delete': return removeRow(db, obj.key, a.id, by, sign)
          default: return restoreRow(db, obj.key, a.id, by, sign)
        }
      }
      const change = { op: a.op, object: obj.key, ...(a.op === 'create' ? {} : { id: a.id }), ...(a.op === 'create' || a.op === 'update' ? { values } : {}) }
      const r = within(db, change, by, sign, undefined, make)
      if (r.error !== undefined) return r
      return r.ok ? { ok: true, record: shape(r.record), ...(a.op === 'create' ? {} : { applied: r.applied !== false }) } : fromStore(r)
    },

    view (body) {
      const t = aim(body)
      if (t.err) return t.err
      const { db, obj, a } = t
      if (a.op === 'save') {
        // a view sent back under the name the page showed keeps the one the base holds
        const kept = plain(a.view) && typeof a.view.id === 'string' ? db.getView(obj.key, a.view.id) : null
        const view = kept !== null && a.view.name !== kept.name && sameWord(obj.key + '/' + kept.id, kept.name, a.view.name) ? { ...a.view, name: kept.name } : a.view
        const r = db.saveView(obj.key, view, by)
        return r.ok ? { ok: true, view: r.view, created: r.created, applied: r.applied } : fromStore(r)
      }
      if (a.op === 'remove') { const r = db.removeView(obj.key, a.id); return r.ok ? { ok: true, removed: r.removed } : fromStore(r) }
      return fail('invalid', 'op is save or remove')
    },
  })

  const forbidden = (reason) => fail('forbidden', 'you may not do that here', { reason })
  /** A door that refuses everything: for an actor that is neither the owner nor a member. */
  const closedDoor = () => {
    const no = () => forbidden('not-allowed')
    return { state: no, app: no, module: no, impact: no, journal: no, undo: no, products: no, slots: no, till: no, stock: no, supply: no, team: no, records: no, links: no, upload: no, file: no, write: no, view: no }
  }

  /** The door of a team member: every call is asked of `can()`, from the profile the app holds for their role. */
  const memberDoor = (actor) => {
    const by = ('member:' + String(actor.id === undefined ? '' : actor.id)).slice(0, 64)
    const owner = ownerDoor(by)
    const who = { kind: 'member', role: actor.role }
    /** `{ db, profile }` for the app a request means, or `{ err }`: no profile for this role in that app is a refusal, not a guess. */
    const within = (q) => {
      const t = aim(q)
      if (t.err) return t
      const profile = profileOf(t.db.profiles(), actor.role)
      if (profile === undefined) return { err: forbidden('no-profile') }
      return { ...t, who: { ...who, profile } }
    }
    const ask = (t, action, field) => can(t.who, action, { object: t.obj.key, ...(field === undefined ? {} : { field }) })
    const denied = (verdict) => forbidden(verdict.reason)
    /** The fields of an object this profile may see, with what each allows. */
    const seen = (profile, obj) => obj.fields.map((f) => ({ field: f, access: fieldAccess(profile, obj.key, f) })).filter((x) => x.access !== 'hidden')
    const values = (profile, obj, record) => { const out = {}; for (const { field } of seen(profile, obj)) out[field.key] = record.values[field.key]; return out }
    const shapeFor = (profile, obj, rec) => ({ ...shape(rec), values: values(profile, obj, rec) })

    /** What of the journal this profile may see: the tables it reads, the fields it sees. Null without a profile in that app. */
    const mayRead = (db) => {
      const profile = profileOf(db.profiles(), actor.role)
      if (profile === undefined) return null
      return { object: (o) => can({ ...who, profile }, 'record.read', { object: o.key }).effect === 'allow', field: (o, f) => fieldAccess(profile, o.key, f) !== 'hidden' }
    }

    return {
      journal (q) {
        const t = base(q)
        if (t.err) return t.err
        const may = mayRead(t.db)
        return may === null ? forbidden('no-profile') : readHistory({ db: t.db, q: t.a, may })
      },
      undo (body, sign) {
        const t = base(body)
        if (t.err) return t.err
        return mayRead(t.db) === null ? forbidden('no-profile') : undoBy(this, mayRead)(body, sign)
      },

      products (q) {
        const t = base(q)
        if (t.err) return t.err
        const may = mayRead(t.db)
        if (may === null) return forbidden('no-profile')
        if (![PRODUCT, VARIANT].every((key) => may.object({ key }))) return forbidden('no-access')
        const r = readProducts({ db: t.db, today: today(), may })
        return r.ok ? { ...r, fingerprint: t.db.fingerprint() } : fromStore(r)
      },
      // the free times say who is busy, not with whom: whoever reads the appointments may have them
      slots (q) {
        const t = within({ ...(plain(q) ? q : {}), object: 'appointment' })
        if (t.err) return t.err
        const v = ask(t, 'record.read')
        return v.effect === 'allow' ? owner.slots(q) : denied(v)
      },
      till (q) {
        const t = within({ ...(plain(q) ? q : {}), object: 'till_sale' })
        if (t.err) return t.err
        const v = ask(t, 'record.read')
        return v.effect === 'allow' ? owner.till(q) : denied(v)
      },
      // a gesture on the stock adds a movement: whoever may add one may count and adjust
      stock (body, sign) {
        const t = within({ ...(plain(body) ? body : {}), object: MOVE })
        if (t.err) return t.err
        const v = ask(t, 'record.create')
        if (v.effect !== 'allow') return denied(v)
        const r = owner.stock(body, sign)
        return r.ok ? { ...r, move: { ...r.move, values: values(t.who.profile, t.obj, r.move) } } : r
      },

      // a gesture asks for the right on the table it is about
      team (body, sign) {
        const { op } = plain(body) ? body : {}
        if (!isTeamAct(op)) return fail('invalid', 'no such gesture')
        const t = within({ ...body, object: TEAM_ACTS[op].object })
        if (t.err) return t.err
        const v = ask(t, 'record.' + TEAM_ACTS[op].right)
        return v.effect === 'allow' ? owner.team(body, sign) : denied(v)
      },
      supply (body, sign) {
        const { op } = plain(body) ? body : {}
        if (!isAct(op)) return fail('invalid', 'no such gesture')
        const t = within({ ...body, object: ACTS[op].object })
        if (t.err) return t.err
        const v = ask(t, 'record.' + ACTS[op].right)
        return v.effect === 'allow' ? owner.supply(body, sign) : denied(v)
      },

      state (q) {
        const lang = langOf(plain(q) ? q.lang : undefined)
        const dbs = []
        const made = templates()
        for (const d of service.list()) {
          if (d.archived !== null) continue
          const r = service.byId(d.id)
          if (!r.ok) continue
          const profile = profileOf(r.db.profiles(), actor.role)
          if (profile === undefined) continue
          const objects = r.db.objects().filter((o) => can({ ...who, profile }, 'record.read', { object: o.key }).effect === 'allow').map((o) => {
            const grant = grantOf(profile, o.key)
            return {
              key: o.key, label: word(o.key, o.label, lang), title: seen(profile, o).some((x) => x.field.key === o.title) ? o.title : null, count: r.db.count(o.key),
              can: { create: grant.do.includes('create'), update: grantUpdates(grant) },
              fields: seen(profile, o).map((x) => ({ ...fieldIn(o.key, x.field, lang), access: x.access })),
            }
          })
          dbs.push({ id: d.id, name: appNameIn(d.name, lang), ...madeOf(made, d.id), fingerprint: r.db.fingerprint(), profile: { id: profile.id, label: profile.label }, objects })
        }
        return { ok: true, dbs, today: today() }
      },

      app: () => forbidden('owner-only'),
      module: () => forbidden('owner-only'),
      impact: () => forbidden('owner-only'),
      view: () => forbidden('owner-only'),

      records (q) {
        const t = within(q)
        if (t.err) return t.err
        const v = ask(t, 'record.read')
        if (v.effect !== 'allow') return denied(v)
        const all = t.db.list(t.obj.key, {})
        const limit = limitOf(plain(q) ? q : {})
        const n = narrowing(plain(q) ? q : {})
        if (n !== null && n.err) return n.err
        const seenBy = (r) => shapeFor(t.who.profile, t.obj, r)
        // the query runs on what this profile sees, so a search or a sort cannot tell anything about a field it may not read
        const rows = n === null ? all : queryRecords(all.map(seenBy), { fields: t.obj.fields, ...n }, { today: today() })
        return { ok: true, object: t.obj.key, total: all.length, matched: rows.length, truncated: rows.length > limit, records: n === null ? rows.slice(0, limit).map(seenBy) : rows.slice(0, limit), fingerprint: t.db.fingerprint() }
      },

      links (q) {
        const t = within(q)
        if (t.err) return t.err
        const v = ask(t, 'record.read')
        if (v.effect !== 'allow') return denied(v)
        const r = owner.links(q)
        if (!r.ok) return r
        const objects = t.db.objects()
        const groups = []
        for (const g of r.groups) {
          const from = findObject(objects, g.object)
          const field = from.fields.find((f) => f.key === g.field)
          if (can({ ...who, profile: t.who.profile }, 'record.read', { object: g.object }).effect !== 'allow' || fieldAccess(t.who.profile, g.object, field) === 'hidden') continue
          const titleSeen = fieldAccess(t.who.profile, g.object, from.fields.find((f) => f.key === from.title)) !== 'hidden'
          groups.push({ ...g, records: g.records.map((x) => (titleSeen ? x : { ...x, title: '' })) })
        }
        return { ...r, groups }
      },

      upload (q) {
        const t = within(q)
        if (t.err) return t.err
        const field = t.obj.fields.find((f) => f.key === t.a.field)
        if (field === undefined) return fail('invalid', 'there is no attachment field of that name in this table')
        const v = ask(t, 'field.write', field)
        if (v.effect !== 'allow') return denied(v)
        return owner.upload(q)
      },

      file (q) {
        const t = within(q)
        if (t.err) return t.err
        const field = t.obj.fields.find((f) => f.key === t.a.field)
        if (field === undefined) return fail('missing', 'that row holds no such file')
        const v = ask(t, 'field.read', field)
        if (v.effect !== 'allow') return denied(v)
        const row = ask(t, 'record.read')
        if (row.effect !== 'allow') return denied(row)
        return owner.file(q)
      },

      write (body, sign) {
        const t = within(body)
        if (t.err) return t.err
        const op = t.a.op
        if (op !== 'create' && op !== 'update' && op !== 'delete' && op !== 'restore') return fail('invalid', 'op is create or update')
        const v = ask(t, op === 'create' ? 'record.create' : op === 'update' ? 'record.update' : 'record.delete')
        if (v.effect !== 'allow') return denied(v)
        if (op === 'create' || op === 'update') {
          const given = plain(t.a.values) ? t.a.values : {}
          for (const key of Object.keys(given)) {
            const field = t.obj.fields.find((f) => f.key === key)
            if (field === undefined) return fail('invalid', 'no such field in this table: ' + key)
            const f = ask(t, 'field.write', field)
            if (f.effect !== 'allow') return denied(f)
          }
        }
        const r = owner.write(body, sign)
        return r.ok && r.record !== undefined ? { ...r, record: { ...r.record, values: values(t.who.profile, t.obj, r.record) } } : r
      },
    }
  }

  const owners = ownerDoor(OWNER_BY)
  owners.almLive = q => readActivity(ports.paths?.root, service, q)
  owners.recette = q => readRecetteStatus({ service, q, root: ports.paths?.root ?? null })
  /** The door for an actor: the owner's, a member's, or one that refuses everything. */
  owners.as = (actor) => {
    if (plain(actor) && actor.kind === 'person' && actor.role === 'owner') return owners
    if (plain(actor) && actor.kind === 'member' && typeof actor.role === 'string' && actor.role !== '') return memberDoor(actor)
    return closedDoor()
  }
  return owners
}

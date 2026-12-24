// Local only, like rule-admin.mjs. The host resolves the actor, checks ownership and excludes publication (including in-flight publication).
// Suggestions only add views. Separate opt-in management can rename, duplicate or pin a compatible view. Neither path writes records or changes the fallback view.
//
//   view = { name, kind: 'table' | 'cards', columns: [key], filter: { conj: 'and', items: [{ k, op, v }] }, sorts: [{ k, dir: 'asc' | 'desc' }] }
//
// The filter and the sorts are the store's own (core/filter.mjs, core/sort.mjs): equality is `is` on a text or a choice and `eq` on a number. The store keeps the hidden fields
// and no column order, so `columns` comes back in the order of the table.
import { randomBytes } from 'node:crypto'
import { fold, isPlain, isUlid, normalizeValue, normalizeView, queryRecords, sameJson } from '../core/index.mjs'
import { PROJECT_RULES } from './project-rules.mjs'
import { projectApproval, isPerson } from './project-approval.mjs'
import { PROJECT, PROJECTS_MODULE, projectsManifest } from './projects.mjs'

const VERSION = '1.1.0'
const KEYS = ['title', 'health', 'status', 'progress', 'budget', 'currency']
const MAX_RECORDS = 500
const ttl = 300000
const UNSAFE_NAME = /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u

const denied = error => ({ ok: false, error })
const guarded = fn => request => { try { return fn(request) } catch { return denied('unavailable') } }
const only = (value, keys) => isPlain(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k))
const caseless = name => name.normalize('NFKC').toLowerCase()
/** What a field is, its label and the ones of its options left out: the owner may translate them. */
const shape = f => [f.type, f.required === true, f.protection || 'normal', (f.options || []).map(o => o.key), f.total || null, f.unique || null]

/** The projects table when it is the one the shipped module made and the fields offered here are still as shipped, else null. */
function officialTable (db) {
  const entry = db.modules().find(m => m.id === PROJECTS_MODULE)
  if (!entry || entry.source !== 'shipped' || entry.state !== 'active' || entry.version !== VERSION || !(entry.objects || []).includes(PROJECT)) return null
  const table = db.objects().find(o => o.key === PROJECT)
  if (!table || table.log || table.title !== 'title') return null
  const shipped = projectsManifest().objects.find(o => o.key === PROJECT).fields
  const find = (fields, key) => fields.find(f => f.key === key)
  return KEYS.every(key => find(table.fields, key) && sameJson(shape(find(table.fields, key)), shape(find(shipped, key)))) ? table : null
}

function validCondition (item, fields) {
  if (!only(item, ['k', 'op', 'v']) || !KEYS.includes(item.k)) return false
  const field = fields.find(f => f.key === item.k)
  if (item.op !== (field.type === 'number' ? 'eq' : 'is')) return false
  const value = normalizeValue(field, item.v)
  // A text that folds to nothing would match the empty cells.
  if (!value.ok || value.value === null || (field.type === 'text' && fold(value.value).trim() === '')) return false
  const rule = PROJECT_RULES.fields[item.k]
  return !rule || rule(value.value) === null
}

/** The view in the store's own form, without an id, or null when anything in it is not allowed. */
function nativeView (view, table) {
  if (!only(view, ['name', 'kind', 'columns', 'filter', 'sorts']) || !['table', 'cards'].includes(view.kind)) return null
  const { name, kind, columns, filter, sorts } = view
  if (typeof name !== 'string' || UNSAFE_NAME.test(name)) return null
  if (!Array.isArray(columns) || !columns.includes('title') || !columns.every(k => KEYS.includes(k)) || new Set(columns).size !== columns.length) return null
  if (columns.includes('budget') && !columns.includes('currency')) return null
  if (!only(filter, ['conj', 'items']) || filter.conj !== 'and' || !Array.isArray(filter.items) || !filter.items.every(item => validCondition(item, table.fields))) return null
  if (!Array.isArray(sorts) || !sorts.every(s => only(s, ['k', 'dir']) && KEYS.includes(s.k))) return null
  const hidden = table.fields.map(f => f.key).filter(k => !columns.includes(k))
  // The store's own check holds the rest: length of the name, number of conditions and sorts, repeated sorts, directions.
  const result = normalizeView({ id: 'preview', name, kind, owner: 'me', fav: false, state: { flt: filter, sorts, hidden } }, table)
  if (!result.ok) return null
  const { id, ...native } = result.view
  return native
}

/** Amounts are compared only in one known currency: every budget the filter or a sort would look at must carry the same code. None is ever assumed. */
function comparableBudgets (records, { flt, sorts }, fields) {
  if (![...flt.items, ...sorts].some(x => x.k === 'budget')) return true
  const scope = { conj: 'and', items: flt.items.filter(c => c.k !== 'budget') }
  const codes = new Set(queryRecords(records, { fields, flt: scope }, {}).filter(r => r.values.budget !== null).map(r => r.values.currency))
  return codes.size <= 1 && [...codes].every(code => typeof code === 'string' && PROJECT_RULES.fields.currency(code) === null)
}

/** Everything a view needs to be shown or saved, read from the base as it is now: `{ ok: true, view, native, ids }`. */
function evaluate (db, given, existingId) {
  const table = officialTable(db)
  if (!table) return denied('unsupported-schema')
  const native = nativeView(given, table)
  if (!native) return denied('invalid-view')
  if (db.listViews(PROJECT).some(v => v.id !== existingId && caseless(v.name) === caseless(native.name))) return denied('name-taken')
  if (db.count(PROJECT) > MAX_RECORDS) return denied('too-many-records')
  const records = db.list(PROJECT)
  if (!comparableBudgets(records, native.state, table.fields)) return denied('mixed-currencies')
  const ids = queryRecords(records, { fields: table.fields, flt: native.state.flt, sorts: native.state.sorts }, {}).map(r => r.id)
  const columns = table.fields.map(f => f.key).filter(k => given.columns.includes(k))
  return { ok: true, view: { name: native.name, kind: native.kind, columns, filter: native.state.flt, sorts: native.state.sorts }, native, ids }
}

// Only list views that round-trip without dropping a field, cover, filter or other setting.
function compatible (db) {
  const table = officialTable(db)
  if (!table) return null
  const result = new Map()
  for (const { id, ...native } of db.listViews(PROJECT)) {
    const { name, kind, state } = native
    const columns = table.fields.map(f => f.key).filter(k => !state.hidden.includes(k))
    const view = { name, kind, columns, filter: state.flt, sorts: state.sorts }
    if (sameJson(nativeView(view, table), { ...native, fav: false })) result.set(id, view)
  }
  return result
}

// Tables opens the first pinned view, otherwise the first view in creation order.
const fallback = views => (views.find(v => v.fav) ?? views[0])?.id

function managementPlan (db, { id, revision, op, name }) {
  if (!isUlid(id) || !Number.isSafeInteger(revision) || revision < 1 || !['rename', 'duplicate', 'pin', 'unpin'].includes(op)) return denied('invalid')
  const spec = compatible(db)?.get(id)
  if (!spec || db.viewStamps(PROJECT)[id]?.rev !== revision) return denied('changed')
  const all = db.listViews(PROJECT)
  const current = all.find(v => v.id === id)
  const before = { name: current.name, pinned: current.fav }
  const after = { ...before }
  const copy = op === 'duplicate'
  if (copy || op === 'rename') {
    if (typeof name !== 'string' || UNSAFE_NAME.test(name) || !name.trim() || name.trim().length > 60) return denied('invalid-view')
    after.name = name.trim()
    if (copy) after.pinned = false
  } else after.pinned = op === 'pin'
  if (!copy && sameJson(before, after)) return denied('unchanged')
  const result = evaluate(db, { ...spec, name: after.name }, copy ? undefined : id)
  if (!result.ok) return result
  const native = { ...result.native, fav: after.pinned, ...(copy ? {} : { id }) }
  if (!copy && fallback(all.map(v => v.id === id ? native : v)) !== fallback(all)) return denied('default-protected')
  return { ...result, native, impact: { id, op, before, after } }
}

export function makeProjectViews ({ db, authorize, now = Date.now, manage = false }) {
  const pending = new Map()
  const allowed = actor => {
    if (typeof actor !== 'string' || !actor.trim() || actor.length > 64 || db.published || db.info().archived !== null) return false
    const result = authorize({ actor, db: db.info().id })
    if (typeof result?.then === 'function') { Promise.resolve(result).catch(() => {}); return false }
    return result === true
  }
  const reset = actor => {
    for (const [k, item] of pending) if (item.actor === actor) pending.delete(k)
  }
  const simulate = (actor, view, request) => {
    if (!allowed(actor)) return denied('forbidden')
    // A new simulation replaces the previous one, even when it is refused.
    reset(actor)
    const expected = db.fingerprint()
    // With no persisted views Tables uses a synthetic default, displaced by the first save.
    if (!request && !db.listViews(PROJECT).length) return denied('default-protected')
    const result = request ? managementPlan(db, request) : evaluate(db, structuredClone(view))
    if (!result.ok) return result
    const time = now()
    if (!Number.isSafeInteger(time)) return denied('unavailable')
    if (db.fingerprint() !== expected) return denied('changed')
    for (const [k, item] of pending) if (time >= item.expiresAt) pending.delete(k)
    if (pending.size >= 32) return denied('busy')
    const token = randomBytes(32).toString('base64url')
    const expiresAt = time + ttl
    pending.set(token, { actor, expected, expiresAt, view: result.view, native: result.native, ids: result.ids, request, impact: result.impact })
    return { ok: true, token, expiresAt, view: structuredClone(result.view), ids: result.ids.slice(), ...(request ? { impact: structuredClone(result.impact) } : {}) }
  }
  const preview = guarded(({ actor, view }) => simulate(actor, view))
  const management = guarded(({ actor, id, revision, op, name }) => {
    if (manage !== true) return denied('forbidden')
    return simulate(actor, null, { id, revision, op, name })
  })
  const take = (actor, token) => {
    const item = pending.get(token)
    if (!item || item.actor !== actor) return null
    pending.delete(token)
    return item
  }
  const cancel = guarded(({ actor, token }) => (take(actor, token) ? { ok: true } : denied('expired')))
  const confirm = guarded(({ actor, token, confirm: yes }) => {
    const item = take(actor, token)
    if (!item) return denied('expired')
    if (yes !== true) return denied('unconfirmed')
    const saved = db.together(() => {
      if (!allowed(actor)) return denied('forbidden')
      const time = now()
      if (!Number.isSafeInteger(time) || time >= item.expiresAt || time < item.expiresAt - ttl) return denied('expired')
      if (db.fingerprint() !== item.expected) return denied('changed')
      const fresh = item.request ? managementPlan(db, item.request) : evaluate(db, item.view)
      if (!fresh.ok) return fresh
      if (!sameJson(fresh.native, item.native) || !sameJson(fresh.ids, item.ids)) return denied('changed')
      if (item.request && !sameJson(fresh.impact, item.impact)) return denied('changed')
      const original = fallback(db.listViews(PROJECT))
      const result = db.saveView(PROJECT, item.native, actor)
      if (!result.ok || !result.applied || result.created !== !item.native.id) return denied('not-saved')
      if (fallback(db.listViews(PROJECT)) !== original) return denied('default-protected')
      return { ok: true, view: result.view }
    }, { outermost: true })
    // The store refuses with a `code` (a nested transaction).
    return saved.ok ? saved : denied(saved.error || saved.code || 'unavailable')
  })
  const open = guarded(({ actor, id }) => {
    if (!allowed(actor)) return denied('forbidden')
    const expected = db.fingerprint()
    const spec = compatible(db)?.get(id)
    if (!spec) return denied('invalid-view')
    const result = evaluate(db, spec, id)
    if (!result.ok) return result
    const management = manage === true && isUlid(id) ? { revision: db.viewStamps(PROJECT)[id]?.rev, pinned: db.listViews(PROJECT).find(v => v.id === id)?.fav } : null
    if (db.fingerprint() !== expected) return denied('changed')
    return { ok: true, view: result.view, ids: result.ids, ...(management ? { management } : {}) }
  })
  return Object.freeze({ preview, manage: management, cancel, confirm, open, reset })
}

// The host supplies the model port, never the body. The browser has no operation to submit a view definition.
export function projectViewSession (ports) {
  const { actorOf, openBase } = projectApproval(ports)
  const running = new Map()
  let base, service
  function authorized (actor) {
    if (!isPerson(actor) || actorOf(actor)?.role !== 'owner') return null
    const db = openBase()
    if (!db || !officialTable(db)) return null
    if (base !== db) {
      base = db
      service = makeProjectViews({ db, manage: ports.manage, authorize: q => actorOf(q.actor)?.role === 'owner' && openBase() === db })
    }
    return service
  }
  const capabilities = actor => {
    if (!authorized(actor)) return {}
    return { viewSuggestions: true, savedViews: [...compatible(base)].map(([id, v]) => ({ id, name: v.name })) }
  }
  async function preview ({ actor, text, signal }) {
    const door = authorized(actor)
    if (!door) return denied('forbidden')
    if (typeof text !== 'string' || !text.trim() || text.length > 700) return denied('invalid')
    if (signal.aborted) return denied('aborted')
    if (running.has(actor)) return denied('busy')
    door.reset(actor)
    const release = () => { if (running.get(actor) === signal) running.delete(actor) }
    running.set(actor, signal); signal.addEventListener('abort', release, { once: true })
    try {
      const result = await ports.propose({ text: text.trim(), signal })
      if (signal.aborted) return denied('aborted')
      if (authorized(actor) !== door) return denied('forbidden')
      if (result?.ok !== true) return denied(['unsupported', 'timeout', 'no-model', 'no-router'].includes(result?.error) ? result.error : 'failed')
      return door.preview({ actor, view: result.view })
    } catch { return denied('failed') } finally { signal.removeEventListener('abort', release); release() }
  }
  return { capabilities, preview,
    manage: q => running.has(q.actor) ? denied('busy') : authorized(q.actor)?.manage(q) ?? denied('forbidden'),
    open: q => authorized(q.actor)?.open(q) ?? denied('forbidden'),
    cancel: q => service?.cancel(q) ?? denied('expired'),
    confirm (q) {
      const result = service?.confirm(q) ?? denied('expired')
      return result.ok ? { ok: true, id: result.view.id } : result
    } }
}

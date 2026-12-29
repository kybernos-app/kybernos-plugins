// An app seen by somebody whose rights are limited: the same calls as the store's handle (store/db.mjs), each answered from the rights (core/roles.mjs).
//
// It is the one place where rights are enforced on rows. The page, the tools of the agents, the stock, the test runs and whatever comes next all go through a handle, so none of them has to
// remember to ask. The names are listed, there is no Proxy: a call added to the store and not thought about here does not exist for a limited person, instead of being open.
//
//   reads     a table that cannot be seen is not there, a record that cannot be seen is missing, and a count is a count of what is seen. A secret value is never given
//   writes    each one is checked, those made inside a bigger gesture included. A write that needs an approval is refused here (`needs_approval`): held.mjs keeps the whole gesture and asks
//   the rest  the structure, the views, the modules and the app itself belong to an administrator
//
// `rights(object)` gives the levels on a table; `mine` says who « own » is about: `{ id, names, owner }`, or null when nobody can say who is asking (nothing is then anybody's own).

import { answerOf, isPlain } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'
import { RULE_TABLES } from '../modules/rule-check.mjs'

const no = (code, message) => ({ ok: false, code, message })
export const forbidden = (message = 'your rights do not allow this') => no('forbidden', message)
export const NEEDS_APPROVAL = 'this needs an approval: it cannot be done as a part of this gesture'
/** What changes the structure, the views or the app itself. */
export const ADMIN_CALLS = Object.freeze(['setProfiles', 'replaceRules', 'addObject', 'archiveObject', 'restoreObject', 'deleteObject', 'archive', 'unarchive', 'setModules', 'addField', 'updateObject', 'updateField', 'saveView', 'removeView', 'apply'])
const OPS = Object.freeze({ create: 'create', update: 'edit', delete: 'delete', restore: 'delete' })
const JOURNAL_PAGE = 1000
/** Tables whose records can be kept by their maker: while the choice holds this value nobody else sees the record, whatever the rights on the table say. */
export const KEPT_ROWS = Object.freeze({ note: ['scope', 'me'], note_board: ['scope', 'me'] })

export function guardDb ({ db, rights, mine }) {
  /** While a gesture is rehearsed: what it touches, and whether a part of it needs an approval. */
  let trial = null
  const seen = (key) => { const r = rights(key); return r.see[0] > 0 || r.see[1] > 0 }
  const objects = (opts) => db.objects(opts).filter((o) => seen(o.key))
  const objectOf = (key) => findObject(objects({ all: true }), key)
  /** A table where own records and the others' do not have the same rights is the only one where it matters whose a record is. */
  const splits = (key) => keeps(key) || Object.values(rights(key)).some(([own, others]) => own !== others)
  const keeps = (key) => Object.hasOwn(KEPT_ROWS, key)
  /** A record its maker keeps, and the maker is somebody else. */
  const closed = (key, rec, own) => keeps(key) && !own && rec.values[KEPT_ROWS[key][0]] === KEPT_ROWS[key][1]

  const isMine = (obj, rec, maker) => {
    if (mine === null) return false
    if (maker !== undefined) {
      if (mine.id !== undefined && (maker.person === mine.id || maker.by === 'member:' + mine.id)) return true
      // what was made on this computer before changes were signed is its owner's
      if (mine.owner && maker.person === null && (maker.by === 'person' || maker.by === 'agent')) return true
    }
    return obj.fields.some((f) => f.type === 'person' && typeof rec.values[f.key] === 'string' && (rec.values[f.key] === mine.id || mine.names.includes(rec.values[f.key].trim().toLowerCase())))
  }
  const ownership = (obj, rec) => splits(obj.key) && isMine(obj, rec, db.makers(obj.key, rec.id).get(rec.id))
  const visible = (obj, rec) => { const own = ownership(obj, rec); return !closed(obj.key, rec, own) && answerOf(rights(obj.key), 'see', own) === 'allow' }

  const secrets = (obj) => obj.fields.filter((f) => f.protection === 'secret').map((f) => f.key)
  const clean = (obj, rec) => {
    const hidden = secrets(obj)
    return rec === null || hidden.length === 0 ? rec : { ...rec, values: { ...rec.values, ...Object.fromEntries(hidden.map((k) => [k, null])) } }
  }
  /** The record if it may be seen, else null. */
  const reach = (key, id) => {
    const obj = objectOf(key)
    const rec = obj === undefined ? null : db.get(obj.key, id)
    return rec !== null && visible(obj, rec) ? { obj, rec } : null
  }

  /** `allow`, `ask`, or the refusal, for one write. */
  const verdict = (op, key, id, values) => {
    if (RULE_TABLES.includes(key)) return forbidden('only an administrator writes the rules')
    const obj = objectOf(key)
    if (op === 'create') {
      const r = answerOf(rights(typeof key === 'string' ? key : ''), 'create', true)
      if (r === 'deny') return forbidden('your rights do not let you add to this table')
      const full = findObject(db.objects({ all: true }), key)
      return touchesSecret(full, isPlain(values) ? Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined)) : undefined) ?? r
    }
    if (obj === undefined) return no('unknown-object', 'no such object')
    const at = reach(key, id)
    if (at === null) return no('missing', 'no such record')
    const r = answerOf(rights(obj.key), OPS[op], ownership(obj, at.rec))
    return r === 'deny' ? forbidden(op === 'update' ? 'your rights do not let you change this record' : 'your rights do not let you delete or bring back this record') : (touchesSecret(obj, values) ?? r)
  }
  const touchesSecret = (obj, values) => (obj !== undefined && isPlain(values) && secrets(obj).some((k) => k in values) ? forbidden('a secret value is for an administrator') : null)

  const write = (op, key, id, values, go) => {
    const v = verdict(op, key, id, values)
    if (typeof v === 'object') return v
    if (trial !== null) { trial.objects.add(key); if (v === 'ask') trial.asks = true }
    else if (v === 'ask') return no('needs_approval', NEEDS_APPROVAL)
    const obj = findObject(db.objects({ all: true }), key)
    const done = (r) => (r.ok && r.record !== undefined ? { ...r, record: clean(obj, r.record) } : r)
    const r = go()
    // an app published on the web answers later
    return r !== null && typeof r === 'object' && typeof r.then === 'function' ? r.then(done) : done(r)
  }

  const list = (key, opts) => {
    const obj = objectOf(key)
    if (obj === undefined) return []
    const all = db.list(obj.key, opts)
    const [own, others] = rights(obj.key).see
    const kept = own === others && !keeps(obj.key) ? all : (() => { const by = db.makers(obj.key); return all.filter((r) => { const me = isMine(obj, r, by.get(r.id)); return !closed(obj.key, r, me) && (me ? own : others) > 0 }) })()
    return secrets(obj).length === 0 ? kept : kept.map((r) => clean(obj, r))
  }

  /** The journal of what may be seen. The pages are filled again after what is left out, so that a short page still means the end. */
  const journal = (opts = {}) => {
    const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? Math.min(opts.limit, 10000) : 1000
    const out = []
    const known = new Map()
    const may = (op) => {
      const k = op.object + '/' + op.record
      if (!known.has(k)) known.set(k, seen(op.object) && (!splits(op.object) || reach(op.object, op.record) !== null))
      return known.get(k)
    }
    let at = opts
    for (;;) {
      const size = Math.max(limit, JOURNAL_PAGE)
      const page = db.journal({ ...at, limit: size })
      for (const op of page) { if (may(op)) out.push(op); if (out.length === limit) return out }
      if (page.length < size) return out
      at = opts.newest === true ? { ...opts, before: page.at(-1).seq } : { ...opts, after: page.at(-1).seq }
    }
  }

  const out = {
    /** What tells this handle from the store's own. */
    limited: true,
    rights,
    /** Would this one write go through? `allow`, `ask`, or the refusal. */
    may: verdict,
    /** Makes a gesture and takes it back: `{ r, asks, objects }`, what it answered, whether a part of it needs an approval, and the tables it writes in. */
    rehearse (fn) {
      const t = trial = { asks: false, objects: new Set() }
      let r = null
      // a gesture refused half-way leaves its refusal as the answer of the whole
      try { const end = db.together(() => { r = fn(); return no('rehearsal', '') }); r ??= end } finally { trial = null }
      return { r, asks: t.asks, objects: [...t.objects] }
    },
    objects,
    get: (key, id) => { const at = reach(key, id); return at === null ? null : clean(at.obj, at.rec) },
    list,
    count: (key) => { const obj = objectOf(key); if (obj === undefined) return 0; const [own, others] = rights(obj.key).see; return own === others && !keeps(obj.key) ? db.count(obj.key) : list(obj.key).length },
    makers: (key, id) => (objectOf(key) === undefined ? new Map() : db.makers(key, id)),
    backlinks (key, id, opts) {
      if (reach(key, id) === null) return []
      return db.backlinks(key, id, opts).filter((g) => seen(g.object)).map((g) => {
        const [own, others] = rights(g.object).see
        if (own === others && !keeps(g.object)) return g
        // the count the store gives is of every link: it is counted again on what is seen
        const field = objectOf(g.object).fields.find((f) => f.key === g.field)
        const ids = list(g.object).filter((r) => [r.values[field.key]].flat().includes(id)).map((r) => r.id)
        return { ...g, count: ids.length, ids: ids.slice(0, Number.isInteger(opts?.limit) && opts.limit > 0 ? Math.min(opts.limit, 200) : 50) }
      })
    },
    journal,
    recordActivity: (key, id, keys) => (reach(key, id) === null ? [] : db.recordActivity(key, id, keys)),
    listViews: (key) => (objectOf(key) === undefined ? [] : db.listViews(key)),
    getView: (key, id) => (objectOf(key) === undefined ? null : db.getView(key, id)),
    reading: (fn) => (typeof db.reading === 'function' ? db.reading(fn) : fn()),
    viewStamps: (key) => (objectOf(key) === undefined ? {} : db.viewStamps(key)),
    recordRules: (key) => (typeof db.recordRules === 'function' ? db.recordRules(key) : []),
    create: (key, values, by, sign) => write('create', key, undefined, values, () => db.create(key, values, by, sign, ...(key === 'bug' ? [{ create: out.create, update: out.update }] : []))),
    update: (key, id, values, by, sign) => write('update', key, id, values, () => db.update(key, id, values, by, sign, ...(key === 'bug' ? [{ create: out.create, update: out.update }] : []))),
    remove: (key, id, by, sign) => write('delete', key, id, undefined, () => db.remove(key, id, by, sign)),
    restore: (key, id, by, sign) => write('restore', key, id, undefined, () => db.restore(key, id, by, sign)),
    // a file waits, held by nothing, until a record takes it: whoever may write somewhere in this app may put one down
    attach: (...args) => (objects().some((o) => { const r = rights(o.key); return Math.max(...r.create, ...r.edit) > 0 }) ? db.attach(...args) : forbidden()),
    blobs: { get: (hash) => db.blobs.get(hash), has: (hash) => db.blobs.has(hash), stat: (hash) => db.blobs.stat(hash) },
    close () {},
  }
  for (const name of ['info', 'fingerprint', 'profiles', 'modules', 'together', 'businessRules']) if (typeof db[name] === 'function') out[name] = (...args) => db[name](...args)
  for (const name of ADMIN_CALLS) out[name] = () => forbidden('only an administrator changes this')
  if (db.published === true) out.published = true
  return out
}

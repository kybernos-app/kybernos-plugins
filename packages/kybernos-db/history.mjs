// The journal as a person reads it (the Journal tab of an app, the history in a row's drawer), and what taking one change back means. No route and no right is decided here:
// api.mjs says who asks (`may`) and does the writing.
//
//   readHistory({ db, q, may })   `{ ok, entries, next }`, newest first
//   planUndo({ db, id, may })     `{ ok, write }`: the ordinary write that puts things back, or a refusal that says why
//
// An undo never touches the journal: it is one more change, signed by who asked for it (`undoes` names the change it takes back). It is refused when the row has moved on since, so it
// can never wipe somebody else's work. The value of a secret field is never sent, old ones included. After JOURNAL_VALUES_DAYS an entry only says who, when and what:
// its values are not shown and it cannot be undone. (They stay in the file, which `verify()` replays: erasing them needs a new starting point for the journal.)
import { sameJson } from './core/index.mjs'

export const JOURNAL_VALUES_DAYS = 365
export const HISTORY_MAX = 100
const HISTORY_DEFAULT = 40
/** Operations read at most for one answer: a filter that matches nothing must not read a whole year on a click. The answer's `next` goes on from there. */
const SCAN_MAX = 5000
const PAGE = 250
/** Changes of one call shown before the rest are counted (an import is one line of thought, not five thousand). */
const BATCH_SHOWN = 3
const DAY_MS = 86400000

export const WHO = Object.freeze(['person', 'agent', 'feed', 'other'])
/** What kind of author an operation has. Raw SQL writes its own `created_by`, so what it claims is not believed. */
const whoOf = (op) => (op.source === 'sql' ? 'other' : op.by === 'agent' || op.by === 'kaby' ? 'agent' : op.by === 'person' || op.by.startsWith('member:') ? 'person' : /^(feed|link):|^crm$/.test(op.by) ? 'feed' : 'other')
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const words = (v) => (typeof v === 'string' && v !== '' ? v.split(',').slice(0, 40) : null)
const whole = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null }
const blank = (v) => v === undefined || v === null

/** Everything may be read: the owner's own door. */
const ALL = Object.freeze({ object: () => true, field: () => true })
const keysOf = (op) => Object.keys(op.set || {})
/** The rows of the tables `only` that point at `record` through a field this person may see. */
const pointing = (db, objects, may, only, record) => {
  const home = objects.find((o) => db.get(o.key, record) !== null)
  if (home === undefined) return []
  return db.backlinks(home.key, record, { limit: 200 }).filter((g) => {
    const from = objects.find((o) => o.key === g.object)
    return from !== undefined && (only === null || only.includes(from.key)) && may.field(from, from.fields.find((f) => f.key === g.field))
  }).flatMap((g) => g.ids)
}
const isAged = (op, now) => now - Date.parse(op.at) > JOURNAL_VALUES_DAYS * DAY_MS

/** Whether a change can still be taken back: null when it can, else why not. */
function blocked (db, obj, op, now) {
  if (obj.log === true) return 'log'
  if (isAged(op, now)) return 'aged'
  const rec = db.get(obj.key, op.record)
  if (rec === null) return 'gone'
  if (op.kind === 'update') {
    const same = rec.deleted === null && keysOf(op).every((k) => { const f = obj.fields.find((x) => x.key === k); return f !== undefined && sameJson(rec.values[k] ?? null, op.set[k] ?? null) })
    return same ? null : 'changed'
  }
  // a row that came, went or came back: only while that is the last thing that happened to it
  return db.journal({ object: obj.key, record: op.record, newest: true, limit: 1 })[0]?.id === op.id ? null : 'changed'
}

export function readHistory ({ db, q, may = ALL, now = Date.now() }) {
  const objects = db.objects().filter(may.object)
  const byKey = new Map(objects.map((o) => [o.key, o]))
  const only = words(q.object)
  const who = words(q.who)
  const days = whole(q.days)
  const limit = Math.min(whole(q.limit) ?? HISTORY_DEFAULT, HISTORY_MAX)
  const text = typeof q.q === 'string' ? fold(q.q.slice(0, 200).trim()) : ''
  const batch = typeof q.batch === 'string' && q.batch !== '' ? q.batch : null
  const record = typeof q.record === 'string' && q.record !== '' ? q.record : undefined
  // `linked`: the history of a row told with that of the rows that point at it (a product, its variants and its stock movements)
  const about = record !== undefined && (q.linked === '1' || q.linked === true) ? { ids: [record, ...pointing(db, objects, may, only, record)], names: record } : undefined
  const around = about === undefined ? null : new Set(about.ids)
  const published = db.published === true

  const titleOf = (obj, id) => {
    const f = obj.fields.find((x) => x.key === obj.title)
    if (f === undefined || f.protection === 'secret' || !may.field(obj, f)) return ''
    const v = db.get(obj.key, id)?.values[f.key]
    return blank(v) ? '' : String(v)
  }
  const nameOf = (field, id) => { const to = byKey.get(field.to); return to === undefined || db.get(to.key, id) === null ? null : titleOf(to, id) }

  const entryOf = (op) => {
    const obj = byKey.get(op.object)
    const aged = isAged(op, now)
    const names = {}
    const changes = []
    let hidden = false
    for (const key of keysOf(op)) {
      if (key === 'crm_ref') continue // how the CRM finds its row again: nothing a person changed
      const f = obj.fields.find((x) => x.key === key)
      if (f === undefined || !may.field(obj, f)) { hidden = true; continue }
      const from = op.prev?.[key] ?? null
      const to = op.set[key] ?? null
      if (op.kind === 'create' && to === null) continue
      const bare = { field: key }
      if (aged) { changes.push(bare); continue }
      if (f.protection === 'secret') { changes.push({ ...bare, secret: true, had: !blank(from), has: !blank(to) }); continue }
      if (f.type === 'relation') for (const id of [from, to].flat()) if (id !== null && !(id in names)) names[id] = nameOf(f, id)
      changes.push({ ...bare, from, to })
    }
    // a change made only of what this person may not see is not theirs to know about
    if (op.kind === 'update' && changes.length === 0) return null
    const s = op.sign
    const sign = s === undefined ? null : { via: s.via, agent: s.agent, person: s.person, reason: s.reason, batch: s.batch, undo: s.undoes !== undefined, approved: s.approval !== undefined, approver: s.approver }
    return {
      id: op.id, seq: op.seq, at: op.at, kind: op.kind, object: obj.key, record: op.record, title: titleOf(obj, op.record), who: whoOf(op), sign: sign ?? (op.by === 'kaby' ? { agent: { id: 'main', name: 'Kaby' } } : null), changes, names, aged,
      undone: op.undone === true, stuck: published ? 'published' : hidden ? 'hidden' : blocked(db, obj, op, now),
    }
  }
  const matches = (op) => {
    const obj = byKey.get(op.object)
    if (obj === undefined || (only !== null && !only.includes(op.object)) || (who !== null && !who.includes(whoOf(op)))) return false
    if (around !== null && !around.has(op.record) && !obj.fields.some((f) => f.type === 'relation' && may.field(obj, f) && [op.set?.[f.key]].flat().includes(record))) return false
    return batch === null || op.sign?.batch === batch
  }
  const found = (e) => {
    if (text === '') return true
    const obj = byKey.get(e.object)
    const said = [e.title, obj.label, e.sign?.reason, e.sign?.agent?.name, e.sign?.person?.name, ...e.changes.map((c) => obj.fields.find((f) => f.key === c.field).label)]
    return said.some((w) => typeof w === 'string' && fold(w).includes(text))
  }

  const entries = []
  let before = whole(q.before) ?? undefined
  let run = { batch: null, n: 0 }
  for (let scanned = 0; scanned < SCAN_MAX;) {
    const ops = db.journal({ newest: true, before, ...(about === undefined ? { record } : { about }), limit: PAGE })
    for (const op of ops) {
      if (days !== null && now - Date.parse(op.at) > days * DAY_MS) return { ok: true, entries, next: null }
      if (matches(op)) {
        const same = batch === null && record === undefined && op.sign?.batch !== undefined && op.sign.batch === run.batch
        const e = same && run.n >= BATCH_SHOWN && text === '' ? 'more' : entryOf(op)
        if (e === 'more') { if (entries.length > 0) entries[entries.length - 1].more = (entries[entries.length - 1].more ?? 0) + 1 } else if (e !== null && found(e)) {
          if (entries.length === limit) return { ok: true, entries, next: before ?? null }
          entries.push(e)
          run = { batch: op.sign?.batch ?? null, n: same ? run.n + 1 : 1 }
        }
      }
      before = op.seq
    }
    scanned += ops.length
    if (ops.length < PAGE) return { ok: true, entries, next: null }
  }
  return { ok: true, entries, next: before }
}

const no = (error, message) => ({ ok: false, error, message })
const WHY = {
  changed: 'the row has changed since: undoing this would lose what came after',
  gone: 'the row no longer exists',
  log: 'a line of this table is never taken back: add another one that puts it right',
  aged: 'this change is too old to be undone',
}

export function planUndo ({ db, id, may = ALL, now = Date.now() }) {
  const op = typeof id === 'string' ? db.journal({ op: id, limit: 1 })[0] : undefined
  const obj = op === undefined ? undefined : db.objects().find((o) => o.key === op.object && may.object(o))
  const mine = obj !== undefined && keysOf(op).every((k) => { const f = obj.fields.find((x) => x.key === k); return f === undefined || may.field(obj, f) })
  if (!mine) return no('missing', 'no such change')
  const why = blocked(db, obj, op, now)
  if (why !== null) return no(why, WHY[why])
  const at = { object: obj.key, id: op.record }
  if (op.kind === 'update') return { ok: true, write: { ...at, op: 'update', values: Object.fromEntries(keysOf(op).map((k) => [k, op.prev?.[k] ?? null])) } }
  return { ok: true, write: { ...at, op: op.kind === 'delete' ? 'restore' : 'delete' } }
}

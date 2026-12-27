// Local review queue. Never call a model or mutate a business record from a journal entry.
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { APP_SUBJECTS } from '../core/business-rules.mjs'

const fail = error => ({ ok: false, error })
const head = db => db.journal({ newest: true, limit: 1 })[0]?.seq ?? 0
const table = app => app === 'crm' ? 'contact' : APP_SUBJECTS[app][0]
const events = app => [...(['products', 'shop'].includes(app) ? ['low'] : []), ...(['sales', 'shop'].includes(app) ? ['paid'] : []), ...(app === 'crm' ? ['company'] : []), 'create', 'update']
const reference = (object, record) => `${object} / ${record}`

// Walk stock deltas in commit order, even when several movements land in one heartbeat.
function match (db, item, op) {
  const { object, record, kind, prev } = op
  const set = op.set ?? {}
  if (!['create', 'update'].includes(kind)) return
  if (item.event === 'low') {
    if (object === 'product' && Object.hasOwn(set, 'reorder_at')) {
      const p = item.levels[record] ??= { stock: 0 }; p.threshold = set.reorder_at
    }
    if (object !== 'stock_move' || kind !== 'create' || set.kind === 'transfer' || !Number.isFinite(set.quantity)) return
    const id = set.product || (set.variant && db.get('product_variant', set.variant)?.values.product)
    if (!id) return
    const p = item.levels[id] ??= { stock: 0 }, before = p.stock
    p.stock += set.quantity
    if (Number.isFinite(p.threshold) && before > p.threshold && p.stock <= p.threshold) return reference('product', id)
  } else if (item.event === 'paid') {
    if (object === 'orders' && set.stage === 'paid' && prev?.stage !== 'paid') return reference(object, record)
  } else if (item.event === 'company') {
    if (object === 'contact' && (set.kind ?? db.get(object, record)?.values.kind) === 'company') return reference(object, record)
  } else if (object === table(item.app) && item.event === kind) return reference(object, record)
}

export function moduleActions ({ base, file, mayWrite }) {
  function load () {
    try {
      const s = JSON.parse(readFileSync(file, 'utf8'))
      if (s.version !== 1 || !Array.isArray(s.items)) throw Error('Invalid module queue')
      return s
    } catch (e) { if (e.code === 'ENOENT') return { version: 1, items: [] }; throw e }
  }
  function save (state) {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = file + '.' + randomUUID()
    writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: 'wx' }); renameSync(tmp, file)
  }
  function tick () {
    const s = load(), active = s.items.filter(i => i.active)
    if (!active.length) return
    const t = base(); if (!t || t.db.published) return
    const end = head(t.db)
    let changed = false
    const pages = new Map()
    for (const i of active) {
      if (i.db !== t.id || end === i.seq) continue
      if (end < i.seq) { i.active = false; delete i.levels; changed = true; continue }
      if (!pages.has(i.seq)) pages.set(i.seq, t.db.journal({ after: i.seq, limit: 500 }))
      let count = s.items.filter(x => x.db === t.id && x.app === i.app && x.kind === 'draft').length
      for (const op of pages.get(i.seq)) {
        if (count >= 200) break // Back pressure: never discard pending work.
        const ref = match(t.db, i, op)
        if (ref) {
          s.items.unshift({ id: randomUUID(), app: i.app, db: i.db, kind: 'draft', text: i.text, event: i.event, ref, at: op.at })
          count++
        }
        i.seq = op.seq
        changed = true
      }
    }
    if (changed) save(s) // Cursor and drafts survive a restart together.
  }
  function act (b, person) {
    if (!mayWrite(person)) return fail('forbidden')
    const t = base(), app = b?.app
    if (!t || t.db.published || b.db !== t.id || typeof app !== 'string' || !Object.hasOwn(APP_SUBJECTS, app) || app === 'skills') return fail('invalid')
    const s = load(), mine = i => i.app === app && i.db === t.id, items = s.items.filter(mine)
    const i = items.find(row => row.id === b.id), text = typeof b.text === 'string' ? b.text.trim() : ''
    if (b.action === 'create' || b.action === 'edit') {
      if (!text || text.length > 1500 || !['automation', 'task'].includes(b.kind) || (b.kind === 'automation' && !events(app).includes(b.event))) return fail('invalid')
      if (b.action === 'edit' && (!i || i.kind !== b.kind || i.active)) return fail('stale')
      if (b.action === 'create' && items.filter(x => x.kind !== 'draft').length >= 50) return fail('limit')
      const row = { id: randomUUID(), app, db: t.id, kind: b.kind, text, event: b.kind === 'automation' ? b.event : '', active: false }
      if (b.action === 'edit') s.items[s.items.indexOf(i)] = row
      else s.items.unshift(row)
    } else if (b.action === 'toggle' && i?.kind === 'automation' && typeof b.active === 'boolean' && i.active !== b.active) {
      i.active = b.active; i.seq = head(t.db); delete i.levels
      if (i.active && i.event === 'low') i.levels = Object.fromEntries(t.db.list('product').map(({ id, values: v }) => [id, { stock: v.stock ?? 0, threshold: v.reorder_at }]))
    } else if (b.action === 'remove' && i && !i.active) s.items.splice(s.items.indexOf(i), 1)
    else if (b.action !== 'list') return fail('stale')
    if (b.action !== 'list') save(s)
    return { ok: true, events: events(app), object: table(app), items: s.items.filter(mine).map(({ levels, seq, db, ...row }) => row) }
  }
  return { act, tick }
}

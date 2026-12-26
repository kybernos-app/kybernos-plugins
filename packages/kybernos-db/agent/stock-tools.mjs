// kybernos-db — the agent's two gestures on the stock of the products (modules/stock.mjs):
//
//   stock_count    « there are 12 »: what somebody counted                      (free: a line is added, nothing is lost)
//   stock_adjust   « 2 broken »: units added or taken off, with the reason      (free, and refused without a reason)
//
// They are two tools because they are two different things to say, and because writing the figure itself is refused everywhere: the stock is the sum of its movements.

import { DEFAULT_VARIANT, PRODUCT, VARIANT, adjustStock, countStock } from '../modules/supply.mjs'
import { makeSigner } from './signer.mjs'
import { NOT_HELD, WAITING } from './tools.mjs'

export const STOCK_NAMES = ['stock_count', 'stock_adjust']
const LINES_MAX = 50
const BY = 'agent'
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const problem = (error, detail) => ({ ok: false, error, detail })
const DB = { type: 'string', description: 'The id of the database (db_list). Leave it out when there is only one.' }
const LINE = (quantity) => ({
  type: 'object', additionalProperties: false, required: ['quantity'],
  properties: {
    product: { type: 'string', description: 'The record id of the product: enough when it has one variant.' },
    variant: { type: 'string', description: 'The record id of the variant, when the product has several.' },
    quantity: { type: 'number', description: quantity },
    document: { type: 'string', description: 'The number of the paper it comes from, if there is one.' },
    warehouse: { type: 'string', description: 'The record id of the location, when the product is in several.' },
    lot: { type: 'string', description: 'The record id of the lot, when it has several.' },
  },
})

/** What a line was about, in words: « Mug », « T-shirt, red M ». */
function named (db, variant) {
  const v = db.get(VARIANT, variant)
  const p = v.values.product === null ? null : db.get(PRODUCT, v.values.product)
  return p === null ? v.values.title : v.values.title === DEFAULT_VARIANT ? p.values.title : p.values.title + ', ' + v.values.title
}

export function stockTools (service, ports = {}) {
  const signer = typeof ports.signer === 'function' ? ports.signer : makeSigner()
  const hold = typeof ports.hold === 'function' ? ports.hold : () => NOT_HELD
  const tool = (name, description, quantity, required, gesture, act) => ({
    name,
    description,
    parameters: {
      type: 'object', additionalProperties: false, required: ['lines', ...required],
      properties: { db: DB, lines: { type: 'array', items: LINE(quantity), description: 'Up to ' + LINES_MAX + ' lines.' }, reason: { type: 'string', description: 'Why, in a few of the person’s words. It stays in the movements and in the Journal.' } },
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, done: { type: 'array' }, failed: { type: 'array' } }, required: ['ok'] },
      render: (args, v) => [{ type: 'text', text: v.done === undefined ? 'Stock not changed: ' + v.error + (v.detail ? ' — ' + v.detail : '')
        : [...v.done.map((d) => d.name + ': ' + (d.before ?? 'not counted yet') + ' → ' + d.after), ...v.failed.map((f) => 'line ' + (f.index + 1) + ' refused: ' + f.detail + (f.variants ? ' (' + f.variants.map((x) => x.title + ' = ' + x.id).join(', ') + ')' : '') + (f.cells ? ' ' + JSON.stringify(f.cells) : ''))].join('\n') + WAITING(v) }],
    },
    async execute (args, exec) {
      const a = plain(args) ? args : {}
      const t = service.resolve(a.db)
      if (!t.ok) return problem(t.code, t.message)
      if (t.db.published === true) return problem('published', 'This app is published: its stock is counted in the web app.')
      if (!Array.isArray(a.lines) || a.lines.length < 1 || a.lines.length > LINES_MAX) return problem('invalid', '`lines` is a list of 1 to ' + LINES_MAX)
      const sign = signer(exec, a.reason)
      const held = hold(t.db, sign, a.reason)
      const done = []
      const failed = []
      for (const [index, line] of a.lines.entries()) {
        const { quantity: units, ...about } = plain(line) ? line : {}
        const kept = held.take({ op: gesture, about, quantity: units })
        if (kept !== null) { if (!kept.held) failed.push({ index, ...kept }); continue }
        const r = act(t.db, { ...(plain(line) ? line : {}), reason: a.reason }, BY, sign)
        if (r.ok) done.push({ variant: r.variant, name: named(t.db, r.variant), before: r.before, after: r.after })
        else failed.push({ index, error: r.code, detail: r.message, ...(r.variants ? { variants: r.variants } : {}), ...(r.cells ? { cells: r.cells } : {}) })
      }
      return { ok: failed.length === 0, done, failed, ...held.close() }
    },
  })
  return [
    tool('stock_count', 'Records what somebody COUNTED: the stock of each line becomes `quantity`, and the difference is kept as a movement. Use it only for a count (« there are 12 left »), never to correct a guess. The stock of a product is never written with records_update: it is the sum of its movements.',
      'How many there are.', [], 'count', countStock),
    tool('stock_adjust', 'Adds units to the stock, or takes some off (a minus sign), for a REASON the person gave: broken, lost, given, found. Without a reason it is refused: ask for it, never make one up. Movements are never changed: a wrong one is put right by another.',
      'Units to add, or to take off with a minus sign (-2).', ['reason'], 'adjust', adjustStock),
  ]
}

// Server-only, opt-in count approval. No generic row edits, new variants or implicit product selection.
import { can, isUlid, profileOf, sameJson } from '../core/index.mjs'
import { projectApproval, refuse, says, isPerson } from './project-approval.mjs'
import { tableOf, officialField } from './project-read.mjs'
import { PRODUCT, VARIANT, MOVE, typeOf } from './stock.mjs'

const fields = [
  [PRODUCT, [['title', 'text'], ['product_type', 'choice']]],
  [VARIANT, [['title', 'text'], ['product', 'relation', PRODUCT], ['stock', 'number']]],
  [MOVE, [['reason', 'text'], ['kind', 'choice'], ['quantity', 'number'], ['counted', 'number'], ['product', 'relation', PRODUCT], ['variant', 'relation', VARIANT]]],
]
const round = n => Math.round(n * 1e6) / 1e6

/** Host supplies a dedicated count grant, authenticated actor id, and the API over the same service. */
export function stockApproval ({ service, db: id, api, space, lookupCountGrant, isPublished, now }) {
  const { actorOf, openBase, hold, commit, cancel, guarded } = projectApproval({ service, db: id, space, lookupGrant: lookupCountGrant, isPublished, now })
  function look ({ actor: person, product, variant, quantity }, locked) {
    const actor = actorOf(person)
    if (!actor) return refuse('forbidden')
    const db = openBase()
    if (!db || (locked && locked !== db)) return refuse('unavailable')
    const version = db.fingerprint()
    const profile = actor.kind === 'member' ? profileOf(db.profiles(), actor.role) : null
    if (profile === undefined) return refuse('forbidden')
    const modules = db.modules()
    for (const [object, required] of fields) {
      const table = tableOf(db, modules, { id: 'products', version: '1.1.0', object })
      if (!table || (object === MOVE && table.log !== true)) return refuse('unavailable')
      const may = (action, field) => can({ ...actor, profile }, action, { object, field }).effect === 'allow'
      if (!may('record.read') || (object === MOVE && !may('record.create'))) return refuse('forbidden')
      for (const spec of required) {
        const field = officialField(table, ...spec)
        if (!field || (spec[0] === 'stock' && !sameJson(field.total, { of: MOVE, field: 'quantity', by: 'variant' }))) return refuse('unavailable')
        if (!may('field.read', field) || (object === MOVE && !may('field.write', field))) return refuse('forbidden')
      }
    }
    const p = db.get(PRODUCT, product), v = db.get(VARIANT, variant)
    if (p?.deleted !== null || v?.deleted !== null || v.values.product !== product || typeOf(p.values) !== 'goods') return refuse('invalid')
    const before = v.values.stock
    if (before !== null && (!Number.isFinite(before) || Math.abs(before) > 1e9 || round(before) !== before)) return refuse('invalid')
    const delta = round(quantity - (before ?? 0))
    if (version !== db.fingerprint()) return refuse('changed')
    return { ok: true, actor, state: { actor, version, impact: { product, variant, title: p.values.title, variantTitle: v.values.title, before, delta, after: quantity } } }
  }
  const preview = guarded(input => {
    const { actor, product, variant, quantity } = input ?? {}
    const request = { actor, product, variant, quantity }
    if (!says(input, request) || !isPerson(actor) || !isUlid(product) || !isUlid(variant) || !Number.isFinite(quantity) || quantity < 0 || quantity > 1e9 || round(quantity) !== quantity) return refuse('invalid')
    const seen = look(request)
    if (!seen.ok) return seen
    const ticket = hold(request, seen.state)
    return ticket.ok ? { ...ticket, impact: { ...seen.state.impact } } : ticket
  })
  const confirm = guarded(commit(look, (actor, { impact }, sign) => {
    const { product, variant, before, delta, after } = impact
    const result = api.as(actor).stock({ db: id, op: 'count', product, variant, quantity: after }, sign)
    if (!result.ok || result.variant !== variant || result.before !== before || result.after !== after || result.move.values.quantity !== delta) return refuse('changed')
    return { ok: true, id: result.move.id }
  }, { outermost: true }))
  return Object.freeze({ preview, confirm, cancel })
}

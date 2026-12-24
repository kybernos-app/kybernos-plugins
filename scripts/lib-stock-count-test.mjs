import { makeApi } from '../packages/kybernos-db/api.mjs'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { pathsOf } from '../packages/kybernos-db/modules/host.mjs'
import { installProducts } from '../packages/kybernos-db/modules/products.mjs'
import { createRow, adjustStock } from '../packages/kybernos-db/modules/stock.mjs'
import { stockApproval } from '../packages/kybernos-db/modules/stock-approval.mjs'
import { businessLab, exact, ok, refuse } from './lib-business-lab.mjs'

export function stockLab () {
  return businessLab('stock-count', ({ service, db, id, active }) => {
    const paths = pathsOf(service.dir)
    ok(installProducts({ db, trial: paths.trial, snapshots: paths.snapshots(id) }))
    const project = ok(db.create('project', { title: 'Winter' }, 'fixture')).record
    const make = values => ok(createRow(db, 'product', values, 'person')).record.id
    const cup = make({ title: 'Mug en grès', price: 18, cost: 7, stock: 10 })
    const standard = db.list('product_variant')[0].id
    ok(createRow(db, 'product_variant', { product: cup, title: 'Bleu nuit', stock: 4 }, 'person'))
    make({ title: 'Carnet <A5>', price: 5 })
    make({ title: 'Installation', product_type: 'service' })
    const actor = 'fixture-member'
    const api = makeApi({ service, ports: { today: () => '2027-01-01' } })
    const member = api.as({ kind: 'member', role: 'member', id: actor })
    let offset = 0
    const door = stockApproval({ db: id, service, api, space: 'fixture', now: () => Date.now() + offset, isPublished: key => key !== id,
      lookupCountGrant: q => active() && q.id === actor ? { ...q, kind: 'member', role: 'member', status: 'active', write: true } : null })
    const items = () => ok(member.products({ db: id })).products.filter(p => p.type === 'goods').flatMap(p => p.variants.map(v => ({
      product: p.id, variant: v.id, title: p.title, variantTitle: v.title, stock: v.stock,
    })))
    const run = (_, input) => {
      if (input?.action === 'preview' && exact(input, ['action', 'product', 'variant', 'quantity'])) {
        const { product, variant, quantity } = input
        if (!items().some(row => row.product === product && row.variant === variant)) return refuse('invalid')
        return door.preview({ actor, product, variant, quantity })
      }
      if (input?.action === 'cancel' && exact(input, ['action', 'token'])) return door.cancel({ actor, token: input.token })
      if (input?.action === 'confirm' && exact(input, ['action', 'token', 'confirm']) && input.confirm === true) {
        const result = door.confirm({ actor, token: input.token, confirm: true })
        return result.ok ? { ok: true } : result
      }
      return refuse('invalid')
    }
    // Test controls stay in-process, never accessible through HTTP.
    const inspect = command => {
      if (command === 'expire') offset += 301000
      const peer = makeService({ dir: service.dir })
      try {
        const base = ok(peer.byId(id)).db
        if (command === 'adjust') ok(adjustStock(base, { variant: standard, quantity: -1, reason: 'Broken' }, 'person'))
        return { count: base.count('stock_move'), stock: base.get('product_variant', standard).values.stock,
          total: base.get('product', cup).values.stock, projectUnchanged: JSON.stringify(base.get('project', project.id)) === JSON.stringify(project) }
      } finally { peer.close() }
    }
    return { get: { '/items': () => ({ ok: true, items: items() }) }, post: ['/count'], run, controls: { inspect } }
  })
}

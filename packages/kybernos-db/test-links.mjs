// kybernos-db — live links (live/links*.mjs, agent/link-tools.mjs): a table kept in step with another app through a connector, with no model once set up.
// What a link may say, a row of the other app becoming a row here, a read that adds the new rows and updates only what changed, the call back when a person moves a status
// (never for the link's own writes, never twice), a failing app that waits longer each time, Kaby's tools and card, and the Composio seam's answer read right.
//
//   node packages/kybernos-db/test-links.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { linkGate, linkTools } from './agent/link-tools.mjs'
import { at, checkLink, coerce, fill, listOf, rowOf } from './live/links-core.mjs'
import { LINKS_FILE, makeLinks } from './live/links.mjs'
import { ORDERS, makeLive } from './live/service.mjs'
import { readBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { makeConnectorCall } from '../kybernos-composio/index.js'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-links-'))
let n = 0
let clock = Date.UTC(2026, 11, 12, 9, 30, 0)

const SHOP = [
  { id: 501, name: '#1001', total_price: '42.50', email: 'lea@example.com', customer: { first_name: 'Léa', last_name: 'Dubois' }, line_items: [{ title: 'Mug', quantity: 2 }] },
  { id: 502, name: '#1002', total_price: '8,90', email: 'hugo@example.com', customer: { first_name: 'Hugo', last_name: 'Bernard' }, line_items: [{ title: 'Savon', quantity: 1 }] },
  { id: 503, total_price: '1' },
]
const LINK = (db) => ({
  db, object: ORDERS, app: 'shopify', label: 'Shopify · commandes',
  read: { tool: 'SHOPIFY_GET_ORDERS_WITH_FILTERS', args: { limit: 50 }, list: 'orders' },
  key: { from: 'name', to: 'number' },
  map: { amount: 'total_price', customer_email: 'email', customer_name: 'customer', items: 'line_items', tracking: 'id' },
  defaults: { status: 'new' },
  back: [{ field: 'status', to: 'shipped', tool: 'SHOPIFY_CREATE_FULFILLMENT', args: { order_id: '{{tracking}}', notify_customer: true, note: 'Commande {{number}}' } }],
})

const fresh = () => {
  const service = makeService({ dir: join(root, 'h' + (n++), 'kybernos-db', 'dbs') })
  const live = makeLive({ service, now: () => clock })
  assert.equal(live.setup({ shop: 'shopify', lang: 'fr' }).ok, true)
  const dbId = readBusiness(pathsOf(service.dir).business).db
  const db = service.byId(dbId).db
  db.id = dbId
  const calls = []
  const answers = { SHOPIFY_GET_ORDERS_WITH_FILTERS: () => ({ ok: true, data: { orders: JSON.parse(JSON.stringify(SHOP)) } }), SHOPIFY_CREATE_FULFILLMENT: () => ({ ok: true, data: { id: 9 } }) }
  const call = async (tool, args) => { calls.push({ tool, args }); return answers[tool] ? answers[tool](args) : { ok: false, error: 'unknown tool' } }
  const links = makeLinks({ service, call, now: () => clock })
  return { service, db, links, calls, answers }
}
const settle = async (links) => { await Promise.all(links.tick()) }

// ---------------------------------------------------------------- pure
await ok('paths, lists and values: a dot path, the one list of an answer, numbers with a comma, dates, choices, line items', () => {
  assert.equal(at({ a: { b: [{ c: 3 }] } }, 'a.b.0.c'), 3)
  assert.deepEqual(listOf({ data: { orders: [1] } }, ''), [1], 'the only list is found without a path')
  assert.equal(listOf({ a: [1], b: [2] }, ''), null, 'two lists: a path is needed')
  assert.deepEqual(listOf({ a: [1], b: [2] }, 'b'), [2])
  assert.equal(coerce({ type: 'money' }, '8,90'), 8.9)
  assert.equal(coerce({ type: 'number' }, 'abc'), undefined)
  assert.equal(coerce({ type: 'date' }, '2026-12-12T10:00:00Z'), '2026-12-12')
  assert.equal(coerce({ type: 'choice', options: [{ key: 'shipped', label: { en: 'Shipped', fr: 'Expédiée' } }] }, 'Shipped'), 'shipped')
  assert.equal(coerce({ type: 'longtext' }, [{ title: 'Mug', quantity: 2 }, { name: 'Savon' }]), '2 × Mug, Savon')
  assert.equal(coerce({ type: 'text' }, { first_name: 'Léa', last_name: 'Dubois' }), 'Léa Dubois')
  assert.deepEqual(fill({ id: '{{n}}', note: 'n° {{n}}', list: ['{{x}}'] }, { n: 7 }), { id: 7, note: 'n° 7', list: [null] })
})

await ok('a link says only what it may: known fields, no secret one, a key that is text or a number, calls back on a choice option', () => {
  const { db } = fresh()
  const obj = db.objects().find((o) => o.key === ORDERS)
  assert.equal(checkLink(LINK('x'), obj).ok, true)
  const bad = (patch) => checkLink({ ...LINK('x'), ...patch }, obj)
  assert.match(bad({ read: { tool: 'lower_case' } }).error, /read\.tool/)
  assert.match(bad({ key: { from: 'id', to: 'amount' } }).error, /key\.to/)
  assert.match(bad({ map: { nope: 'x' } }).error, /not a field/)
  assert.match(bad({ map: { customer: 'x' } }).error, /relation/, 'a relation is not filled by a link')
  assert.match(bad({ map: {} }).error, /at least one/)
  assert.match(bad({ every: 5 }).error, /every/)
  assert.match(bad({ defaults: { status: 'lost' } }).error, /defaults/)
  assert.match(bad({ back: [{ field: 'status', to: 'lost', tool: 'X_Y_Z' }] }).error, /option/)
  assert.match(bad({ back: [{ field: 'status', to: 'shipped', tool: 'X_Y_Z', args: { a: '{{nope}}' } }] }).error, /\{\{nope\}\}/)
  assert.match(bad({ read: { tool: 'X_Y_Z', args: { big: 'x'.repeat(9000) } } }).error, /8 KB/)
})

// ---------------------------------------------------------------- the running part
await ok('a test reads once and writes nothing: the rows as the table would get them, and the ones without an id', async () => {
  const { db, links } = fresh()
  const t = await links.test(LINK(db.id))
  assert.equal(t.ok, true, t.detail)
  assert.equal(t.count, 3)
  assert.equal(t.noKey, 1)
  assert.deepEqual(t.preview[1], { number: '#1002', amount: 8.9, customer_email: 'hugo@example.com', customer_name: 'Hugo Bernard', items: '1 × Savon', tracking: '502' })
  assert.equal(db.list(ORDERS).length, 0, 'nothing written')
  assert.equal((await links.test({ ...LINK(db.id), read: { tool: 'SHOPIFY_GET_ORDERS_WITH_FILTERS', list: 'nope' } })).error, 'no_list')
})

await ok('saved, it reads on its own: new rows created by the link, a second read changes nothing, a changed row is updated, a row moved here keeps its status', async () => {
  const { db, links, calls } = fresh()
  const s = links.save(LINK(db.id))
  assert.equal(s.ok, true, s.detail)
  assert.equal(links.save(LINK(db.id)).error, 'exists', 'one link per table and tool')
  await settle(links)
  let rows = db.list(ORDERS)
  assert.equal(rows.length, 2, 'the row without an id is skipped')
  assert.equal(rows.find((r) => r.values.number === '#1001').values.amount, 42.5)
  assert.equal(rows.find((r) => r.values.number === '#1001').values.status, 'new', 'a new row gets the defaults: first column of the board')
  assert.equal(calls.filter((c) => c.tool === 'SHOPIFY_GET_ORDERS_WITH_FILTERS').length, 1)
  await settle(links)
  assert.equal(calls.length, 1, 'not due yet: no second read within the minute')
  clock += 61 * 1000
  const before = db.journal({ after: 0, object: ORDERS, limit: 1000 }).length
  await settle(links)
  assert.equal(db.journal({ after: 0, object: ORDERS, limit: 1000 }).length, before, 'nothing changed, nothing written')
  SHOP[0].total_price = '45.00'
  const r1 = rows.find((r) => r.values.number === '#1001')
  assert.equal(db.update(ORDERS, r1.id, { status: 'prepared' }, 'person').ok, true)
  clock += 61 * 1000
  await settle(links)
  rows = db.list(ORDERS)
  const after = rows.find((r) => r.values.number === '#1001')
  assert.equal(after.values.amount, 45)
  assert.equal(after.values.status, 'prepared', 'the link never maps status here, so the person\'s move stays')
  const l = links.list().links[0]
  assert.equal(l.lastOk, true)
  assert.equal(l.events[0].updated, 1)
  SHOP[0].total_price = '42.50'
})

await ok('a person moves a row to Shipped: the other app is called once, with the record\'s values; the link\'s own writes call nothing', async () => {
  const { db, links, calls } = fresh()
  links.save(LINK(db.id))
  await settle(links)
  assert.equal(calls.some((c) => c.tool === 'SHOPIFY_CREATE_FULFILLMENT'), false, 'rows the link wrote call nothing')
  const r = db.list(ORDERS).find((x) => x.values.number === '#1002')
  db.update(ORDERS, r.id, { status: 'shipped' }, 'person')
  await settle(links)
  const back = calls.filter((c) => c.tool === 'SHOPIFY_CREATE_FULFILLMENT')
  assert.equal(back.length, 1)
  assert.deepEqual(back[0].args, { order_id: '502', notify_customer: true, note: 'Commande #1002' })
  await settle(links)
  db.update(ORDERS, r.id, { items: 'changed' }, 'person')
  await settle(links)
  assert.equal(calls.filter((c) => c.tool === 'SHOPIFY_CREATE_FULFILLMENT').length, 1, 'still shipped: not called again')
  const ev = links.list().links[0].events.find((e) => e.kind === 'back')
  assert.equal(ev.ok, true)
  assert.equal(ev.key, '#1002')
})

await ok('an app that fails: the error is on the link, the next read waits longer each time, and a pause stops it', async () => {
  const { db, links, calls, answers, service } = fresh()
  answers.SHOPIFY_GET_ORDERS_WITH_FILTERS = () => ({ ok: false, error: 'connection expired' })
  links.save(LINK(db.id))
  await settle(links)
  let l = links.list().links[0]
  assert.equal(l.lastOk, false)
  assert.equal(l.lastError, 'connection expired')
  clock += 61 * 1000
  await settle(links)
  assert.equal(calls.length, 1, 'after a failure it waits twice the minute')
  clock += 70 * 1000
  await settle(links)
  assert.equal(calls.length, 2)
  l = links.list().links[0]
  assert.equal(l.failures, 2)
  assert.equal(l.events.filter((e) => e.ok === false).length, 1, 'the same error is noted once')
  links.pause({ id: l.id, paused: true })
  clock += 3600 * 1000
  await settle(links)
  assert.equal(calls.length, 2, 'paused: no read')
  assert.equal(statSync(join(pathsOf(service.dir).root, LINKS_FILE)).mode & 0o777, 0o600, 'the links file is the person\'s alone')
})

await ok('no connector on this computer: the link says so and writes nothing', async () => {
  const service = makeService({ dir: join(root, 'h' + (n++), 'kybernos-db', 'dbs') })
  const live = makeLive({ service, now: () => clock })
  live.setup({ shop: 'shopify', lang: 'fr' })
  const dbId = readBusiness(pathsOf(service.dir).business).db
  const db = { id: dbId }
  const links = makeLinks({ service, now: () => clock })
  delete globalThis[Symbol.for('kybernos.connectorCall')]
  assert.equal((await links.test(LINK(db.id))).error, 'no_connector')
  assert.equal(links.list().connector, false)
})

// ---------------------------------------------------------------- Kaby
await ok('Kaby\'s tools: test and list are free, save asks the person with a card that says what is read and what is sent back', async () => {
  const { db, links, service } = fresh()
  const tools = Object.fromEntries(linkTools(links).map((t) => [t.name, t]))
  assert.deepEqual(Object.keys(tools), ['live_link_test', 'live_link_save', 'live_link_list', 'live_link_remove'])
  assert.equal((await tools.live_link_test.execute(LINK(db.id))).count, 3)
  assert.equal(linkGate(service, { name: 'live_link_test', arguments: LINK(db.id) }), null)
  const card = linkGate(service, { name: 'live_link_save', arguments: LINK(db.id) })
  assert.equal(card.kind, 'ask')
  assert.match(card.displayReason.fr, /Shopify · commandes/)
  assert.match(card.displayReason.fr, /toutes les 60 s/)
  assert.match(card.displayReason.fr, /SHOPIFY_CREATE_FULFILLMENT/)
  const saved = await tools.live_link_save.execute(LINK(db.id))
  assert.equal(saved.ok, true)
  assert.equal((await tools.live_link_list.execute({})).links.length, 1)
  assert.equal((await tools.live_link_remove.execute({ id: saved.link.id })).ok, true)
  assert.equal(links.list().links.length, 0)
  for (const t of Object.values(tools)) assert.equal(typeof t.output.render(t.name === 'live_link_remove' ? {} : {}, { ok: false, error: 'x' })[0].text, 'string')
})

// ---------------------------------------------------------------- custom UI states (HubSpot leads)
// The custom UI over a leads table reads only these mapped values: an empty answer is an
// empty list (never an error), one contact lands in the right fields, and each later row
// keeps its own lead_status/lifecycle_stage — the fields the UI counters group by.
await ok('custom UI states: HubSpot leads empty, one contact, then several rows keep their grouping fields', () => {
  const F = (key, type) => ({ key, type })
  const obj = { key: 'leads_hubspot', fields: [F('first_name', 'text'), F('last_name', 'text'), F('source_id', 'text'), F('email', 'email'), F('phone', 'phone'), F('company', 'text'), F('lead_status', 'text'), F('lifecycle_stage', 'text'), F('source', 'text'), F('date_creation', 'date')] }
  const link = {
    key: { from: 'id', to: 'source_id' },
    map: { first_name: 'properties.firstname', last_name: 'properties.lastname', email: 'properties.email', phone: 'properties.phone', company: 'properties.company', lead_status: 'properties.hs_lead_status', lifecycle_stage: 'properties.lifecyclestage', source: 'properties.hs_analytics_source', date_creation: 'properties.createdAt' },
  }
  assert.deepEqual(listOf({ results: [] }, 'results'), [], 'empty leads: the UI shows an empty state, not an error')
  const one = rowOf({ id: '270401163151', properties: { firstname: 'Adam', lastname: 'Smith', email: 'miled@yopamil.com', createdAt: '2026-12-15T10:00:00Z' } }, link, obj)
  assert.deepEqual(one.values, { source_id: '270401163151', first_name: 'Adam', last_name: 'Smith', email: 'miled@yopamil.com', date_creation: '2026-12-15' })
  const rows = [
    { id: '1', properties: { firstname: 'A', hs_lead_status: 'NEW', lifecyclestage: 'lead' } },
    { id: '2', properties: { firstname: 'B', hs_lead_status: 'NEW', lifecyclestage: 'lead' } },
    { id: '3', properties: { firstname: 'C', hs_lead_status: 'CONTACTED', lifecyclestage: 'salesqualifiedlead' } },
  ].map((r) => rowOf(r, link, obj).values)
  const byStatus = {}
  for (const r of rows) byStatus[r.lead_status] = (byStatus[r.lead_status] || 0) + 1
  assert.deepEqual(byStatus, { NEW: 2, CONTACTED: 1 }, 'counters by lead_status group the mapped values as saved')
  assert.equal(rows[2].lifecycle_stage, 'salesqualifiedlead')
})

// ---------------------------------------------------------------- the Composio seam
await ok('the Composio seam runs one tool through COMPOSIO_MULTI_EXECUTE_TOOL and answers its data, or its error', async () => {
  const seen = []
  const ctx = { get: (name) => (name === 'credentials' ? { resolve: async () => ({ value: 'ck_test_key', source: 'store' }) } : undefined) }
  // Name-aware fake transport: manage-connections answers for itself, multi-execute answers
  // the payload, the direct slug call fails bare (the multi error is the one that must surface).
  const answer = (payload) => async (key, name, args) => {
    seen.push({ key, name, args })
    const p = name === 'COMPOSIO_MANAGE_CONNECTIONS' ? { successful: true, data: { results: {} } } : name === 'COMPOSIO_MULTI_EXECUTE_TOOL' ? payload : { successful: false, data: null, error: null }
    return { content: [{ type: 'text', text: JSON.stringify(p) }] }
  }
  let c = makeConnectorCall(ctx, answer({ successful: true, data: { results: [{ index: 0, tool_slug: 'SHOPIFY_GET_ORDERS_WITH_FILTERS', response: { successful: true, data: { orders: [{ id: 1 }] } } }] } }))
  assert.deepEqual(await c('SHOPIFY_GET_ORDERS_WITH_FILTERS', { limit: 5 }), { ok: true, data: { orders: [{ id: 1 }] } })
  assert.equal(seen[0].name, 'COMPOSIO_MANAGE_CONNECTIONS', 'the active account is resolved first (15/12/2026)')
  const multi = seen.find((s) => s.name === 'COMPOSIO_MULTI_EXECUTE_TOOL')
  assert.deepEqual(multi.args.tools, [{ tool_slug: 'SHOPIFY_GET_ORDERS_WITH_FILTERS', arguments: { limit: 5 } }])
  c = makeConnectorCall(ctx, answer({ successful: false, data: { results: [{ index: 0, tool_slug: 'X_Y', error: 'No connected account for shopify' }] } }))
  assert.deepEqual(await c('X_Y', {}), { ok: false, error: 'No connected account for shopify' })
  c = makeConnectorCall(ctx, answer({ successful: true, data: { results: [{ index: 0, tool_slug: 'X_Y', response: { successful: false, error: 'Not found' } }] } }))
  assert.equal((await c('X_Y', {})).error, 'Not found')
  assert.equal((await c('not a slug', {})).ok, false)
  c = makeConnectorCall(ctx, async () => { throw Object.assign(new Error('x'), { mcpCode: '401' }) })
  assert.deepEqual(await c('X_Y', {}), { ok: false, error: 'call failed: 401' })
})

console.log(count + ' checks passed')

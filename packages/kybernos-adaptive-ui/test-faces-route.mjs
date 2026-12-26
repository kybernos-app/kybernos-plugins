// The widgets of the Applications page: drawn from the person's Tables, behind DSH's signed session, with nothing of a page inside them.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { FACES_ROUTE, facesHandler, openSnapshot } from './snapshot.mjs'
import { recipeOf } from './widgets.mjs'

sessionSource.secret = () => SESSION_SECRET
const db = { id: '01ARZ3NDEKTSV4RRFFQ69G5FAV', name: 'Shop', fingerprint: 'a', objects: [{ key: 'orders', label: 'Orders', fields: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'total', label: 'Total', type: 'money', currency: 'EUR' }] }] }
const records = [{ id: 'r1', values: { name: '<img src=x onerror=alert(1)>', total: 40 } }, { id: 'r2', values: { name: 'Plaid', total: 60 } }]
let reads = 0
const read = () => ({ state: () => ({ today: '2026-12-22', dbs: [db] }), records: () => { reads++; return { ok: true, fingerprint: 'a', records } } })
const make = (id, args, more) => ({ ...recipeOf({ title: id, ...args }, [db]).view, id, base: db.id, size: 'large', kept: true, ...more })
const list = { table: 'orders', columns: ['name', 'total'] }
const kept = [make('mine:one', { list }), make('mine:two', { numbers: [{ label: 'Sales', table: 'orders', sum: 'total' }] }, { style: 'curve' }), make('mine:draft', { list }, { kept: false })]
const offered = [make('theme', { list }, { kept: undefined, base: '01ARZ3NDEKTSV4RRFFQ69G5FAX' })]
const server = createServer(facesHandler({ kept: () => kept, offered: () => offered, open: ({ list: l }) => openSnapshot({ list: l, read }) }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = '127.0.0.1:' + server.address().port
const origin = 'http://' + host
const call = async (query, headers, method = 'GET') => { const r = await fetch(origin + FACES_ROUTE + query, { method, headers }); return { status: r.status, body: await r.json() } }
try {
  const signed = { origin, cookie: sessionCookie(host) }
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(host) }, { origin, cookie: sessionCookie(host, { secret: OTHER_SECRET }) }]) assert.ok([401, 403].includes((await call('', headers)).status))
  assert.equal((await call('', signed, 'POST')).status, 405)
  const { body } = await call('', signed)
  assert.deepEqual(body.widgets.map((w) => [w.id, w.status]), [['mine:one', 'ready'], ['mine:two', 'ready'], ['theme', 'missing']], 'a draft stays out')
  assert.ok(body.widgets[0].html.includes('Plaid') && !body.widgets[0].html.includes('<img'), 'a row is text, never a tag')
  assert.ok(!body.widgets[0].html.includes('%FOOT%'))
  assert.ok(body.widgets[1].html.includes('data-style="number"'), 'a style that no longer suits gives way to one that does')
  assert.equal(body.widgets[2].html, undefined)
  assert.ok(body.css.includes('.kf'))
  assert.deepEqual((await call('?ids=mine:two,mine:draft', signed)).body.widgets.map((w) => w.id), ['mine:two'])
  assert.equal(reads, 1, 'a table that did not change is read once')
  // somebody the rights limit (kybernos-db/access) never gets what was read for another
  globalThis[Symbol.for('kybernos.db')] = { rights: { closed: () => true } }
  await call('', signed)
  assert.equal(reads, 2)
  delete globalThis[Symbol.for('kybernos.db')]
} finally { server.close() }
console.log('test-faces-route: ok')

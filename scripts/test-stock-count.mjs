import test from 'node:test'
import assert from 'node:assert/strict'
import { stockLab } from './lib-stock-count-test.mjs'

test('Stock count lab: only session-scoped, explicitly confirmed variant counts change stock', async t => {
  const lab = await stockLab(); t.after(lab.close)
  const { origin, session, inspect } = lab
  const headers = { origin, cookie: 'editor=' + session, 'content-type': 'application/json' }
  const post = (body, extra = {}) => fetch(origin + '/count', { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) })
  assert.equal((await fetch(origin + '/items')).status, 403)
  assert.equal((await fetch(origin + '/adjust', { headers })).status, 404)
  const response = await fetch(origin + '/items', { headers })
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const { items } = await response.json()
  assert.equal(items.length, 3)
  for (const row of items) assert.deepEqual(Object.keys(row).sort(), ['product', 'stock', 'title', 'variant', 'variantTitle'])
  const { product, variant } = items.find(row => row.stock === 10)
  const input = { action: 'preview', product, variant, quantity: 8 }
  const confirm = token => post({ action: 'confirm', token, confirm: true })
  for (const extra of [{ origin: 'https://example.invalid' }, { origin: '' }, { cookie: '' }, { 'content-type': 'text/plain' }]) assert.equal((await post(input, extra)).status, 403)
  for (const extra of [{ actor: 'owner' }, { price: 2 }, { variant: items.find(row => row.stock === null).variant }, { quantity: -1 }]) assert.equal((await post({ ...input, ...extra })).status, 409)
  const plan = async () => (await post(input)).json()
  const first = await plan()
  assert.equal(first.impact.delta, -2)
  assert.equal((await post({ action: 'confirm', token: first.token, confirm: false })).status, 409)
  assert.ok((await post({ action: 'cancel', token: first.token })).ok)
  assert.equal((await confirm(first.token)).status, 409)
  assert.deepEqual(inspect(), { count: 2, stock: 10, total: 14, projectUnchanged: true })
  const stale = await plan(); inspect('adjust')
  assert.equal((await (await confirm(stale.token)).json()).error, 'changed')
  const { token } = await plan()
  assert.deepEqual((await Promise.all([confirm(token), confirm(token)])).map(r => r.status).sort(), [200, 409])
  const pending = await plan(); lab.revoke()
  assert.equal((await confirm(pending.token)).status, 403)
  assert.deepEqual(inspect(), { count: 4, stock: 8, total: 12, projectUnchanged: true })
})

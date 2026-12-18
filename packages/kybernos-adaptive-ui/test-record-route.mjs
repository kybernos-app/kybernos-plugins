// The route of the HubSpot card with the real write guard: nobody reads or prepares anything without DSH's signed session, from this very origin.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { createHubspot } from './hubspot.mjs'
import { createRecords } from './records.mjs'
import { recordHandler, ROUTE } from './record-host.mjs'
import { fakeHubspot } from './lib-hubspot-test.mjs'

sessionSource.secret = () => SESSION_SECRET
const crm = fakeHubspot()
const records = createRecords({ hubspot: createHubspot(() => crm.call) })
const { handle } = await records.open({ chat: 'chat', object: 'deal', id: '9001' })
const server = createServer(recordHandler({ records }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = '127.0.0.1:' + server.address().port
const call = async (headers, method = 'GET') => {
  const r = await fetch('http://' + host + ROUTE + (method === 'GET' ? '?id=' + handle : ''), { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' ? { body: JSON.stringify({ id: handle, op: 'prepare', rev: 0, values: { amount: '5' } }) } : {}) })
  return { status: r.status, text: await r.text() }
}
try {
  const origin = 'http://' + host
  for (const method of ['GET', 'POST']) {
    for (const [name, headers] of [
      ['no cookie', { origin }],
      ['a foreign origin', { origin: 'https://example.com', cookie: sessionCookie(host) }],
      ['a forged cookie', { origin, cookie: sessionCookie(host, { secret: OTHER_SECRET }) }]
    ]) {
      const r = await call(headers, method)
      assert.ok([401, 403].includes(r.status), method + ' ' + name + ' answered ' + r.status)
      assert.doesNotMatch(r.text, /Nacre|4200/)
    }
    assert.equal(records.view(handle).state, 'read')
    assert.equal((await call({ origin, cookie: sessionCookie(host) }, method)).status, 200)
  }
  assert.equal(records.view(handle).state, 'prepared')
  assert.equal(crm.writes().length, 0)
  console.log('record route: guarded by the signed session, ALL GOOD')
} finally { server.closeAllConnections(); server.close() }

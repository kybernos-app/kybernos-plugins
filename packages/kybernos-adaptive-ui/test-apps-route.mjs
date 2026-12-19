// The route of the Apps with the real write guard: only the signed page of this computer creates, changes, opens to others or removes one, never the phone tunnel.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { APPS_ROUTE, appsHandler } from './apps.mjs'

sessionSource.secret = () => SESSION_SECRET
const asked = []
const server = createServer(appsHandler({ apps: { list: () => [{ id: 'app:a1' }], act: (b) => { asked.push(b); return b.id === 'app:a1' ? null : 'unknown_app' } } }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = '127.0.0.1:' + server.address().port
const origin = 'http://' + host
const call = async (headers, body = '{"op":"create","id":"app:a1","pages":[]}', method = 'POST') => {
  const r = await fetch(origin + APPS_ROUTE, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' ? { body } : {}) })
  return { status: r.status, body: await r.json() }
}
try {
  const signed = { origin, cookie: sessionCookie(host) }
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(host) }, { origin, cookie: sessionCookie(host, { secret: OTHER_SECRET }) }]) assert.ok([401, 403].includes((await call(headers)).status))
  assert.equal((await call({ ...signed, 'x-kybernos-tunnel': '1' })).body.error, 'refused_on_phone')
  assert.equal(asked.length, 0, 'nothing was read or changed by a refused call')
  assert.deepEqual((await call(signed)).body, { ok: true, views: [{ id: 'app:a1' }] })
  assert.deepEqual((await call(signed, '{"op":"remove","id":"app:a2"}')).body, { ok: false, error: 'unknown_app' })
  for (const bad of ['', 'null', '[]', '{"op":"publish"}', '{"op":"constructor"}']) assert.equal((await call(signed, bad)).status, 400)
  assert.equal((await call(signed, '"' + 'a'.repeat(5000) + '"')).status, 413)
  assert.deepEqual((await call(signed, '', 'GET')).body, { ok: true, views: [{ id: 'app:a1' }] })
  assert.ok([401, 403].includes((await call({}, '', 'GET')).status), 'the recipes are read by the signed page only')
  console.log('apps route: guarded by the signed session, ALL GOOD')
} finally { server.closeAllConnections(); server.close() }

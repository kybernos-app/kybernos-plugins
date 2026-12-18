// The route of the pins and presentations with the real write guard: only the signed page of this computer reads or changes them, never the phone tunnel.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { KEPT_ROUTE, keptHandler } from './kept.mjs'

sessionSource.secret = () => SESSION_SECRET
const asked = []
const server = createServer(keptHandler({ kept: { sync: (b) => { asked.push(b); return { ok: true, pins: [], looks: {}, left: [] } } } }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = '127.0.0.1:' + server.address().port
const origin = 'http://' + host
const call = async (headers, body = '{"op":"sync"}', method = 'POST') => {
  const r = await fetch(origin + KEPT_ROUTE, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' ? { body } : {}) })
  return { status: r.status, body: await r.json() }
}
try {
  const signed = { origin, cookie: sessionCookie(host) }
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(host) }, { origin, cookie: sessionCookie(host, { secret: OTHER_SECRET }) }]) assert.ok([401, 403].includes((await call(headers)).status))
  assert.equal((await call({ ...signed, 'x-kybernos-tunnel': '1' })).body.error, 'refused_on_phone')
  assert.equal(asked.length, 0, 'nothing was read or changed by a refused call')
  assert.deepEqual((await call(signed)).body, { ok: true, pins: [], looks: {}, left: [] })
  assert.equal((await call(signed, JSON.stringify({ op: 'sync', pins: ['a'.repeat(1500000)] }))).status, 200, '24 full pins fit')
  for (const bad of ['', 'null', '[]', '{"op":"keep"}']) assert.equal((await call(signed, bad)).status, 400)
  assert.equal((await call(signed, '"' + 'a'.repeat(2100000) + '"')).status, 413)
  assert.equal((await call(signed, '', 'GET')).status, 405)
  console.log('kept route: guarded by the signed session, ALL GOOD')
} finally { server.closeAllConnections(); server.close() }

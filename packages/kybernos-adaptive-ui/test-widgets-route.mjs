// The route of the person's own widgets with the real write guard: nobody keeps, changes or removes one without DSH's signed session, from this very origin, on this computer.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { WIDGETS_ROUTE, widgetsHandler } from './widgets.mjs'

sessionSource.secret = () => SESSION_SECRET
const asked = []
const server = createServer(widgetsHandler({ shape: () => [], widgets: { add: (code) => (code === 'good' ? null : code === 'other' ? { error: 'other_tables', tables: ['quote'] } : { error: 'not_a_widget' }), act: (b) => { asked.push(b); return b.op === 'keep' ? null : b.op === 'full' ? 'full' : 'bad_request' } }, views: () => [{ id: 'mine:w1' }] }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = '127.0.0.1:' + server.address().port
const origin = 'http://' + host
const call = async (headers, body = '{"id":"mine:w1","op":"keep"}', method = 'POST') => {
  const r = await fetch(origin + WIDGETS_ROUTE, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' ? { body } : {}) })
  return { status: r.status, body: await r.json() }
}
try {
  const signed = { origin, cookie: sessionCookie(host) }
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(host) }, { origin, cookie: sessionCookie(host, { secret: OTHER_SECRET }) }]) assert.ok([401, 403].includes((await call(headers)).status))
  assert.equal((await call({ ...signed, 'x-kybernos-tunnel': '1' })).body.error, 'refused_on_phone')
  assert.equal(asked.length, 0, 'nothing was changed by a refused call')
  assert.deepEqual((await call(signed)).body, { ok: true, views: [{ id: 'mine:w1' }] })
  assert.equal((await call(signed, '{"id":"mine:w1","op":"full"}')).status, 409)
  for (const bad of ['', 'null', '[]', '{"op":"keep"}', '{"id":"x","op":"zap"}']) assert.equal((await call(signed, bad)).status, 400)
  assert.equal((await call(signed, '"' + 'a'.repeat(25000) + '"')).status, 413)
  assert.equal((await call(signed, '', 'GET')).status, 405)
  assert.equal((await call(signed, JSON.stringify({ op: 'add', code: 'good' }))).status, 200)
  assert.deepEqual((await call(signed, JSON.stringify({ op: 'add', code: 'other' }))).body, { ok: false, error: 'other_tables', tables: ['quote'] })
  assert.equal((await call(signed, '{"op":"add"}')).status, 400)
  console.log('widgets route: guarded by the signed session, ALL GOOD')
} finally { server.closeAllConnections(); server.close() }

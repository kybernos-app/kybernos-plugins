// « Help improve Kybernos »: only the page's signed session may send, and only the fixed words leave, through kybernos-cloud's one call.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { ROUTE, offered, shareHandler } from './share.mjs'

assert.equal(offered({}), false, 'off unless the module says otherwise')
assert.equal(offered({ experience: true }), true)
const calls = []
let answer = { status: 202, body: { ok: true } }
let cloud = { version: 1, call: async (path, o) => { calls.push([path, o]); return answer } }
sessionSource.secret = () => SESSION_SECRET
const server = createServer(shareHandler({ seam: () => cloud }))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
try {
  const at = '127.0.0.1:' + server.address().port
  const origin = 'http://' + at
  const signed = { origin, cookie: sessionCookie(at) }
  const ask = async (headers, body) => (await fetch(origin + ROUTE, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }))
  const counts = Object.fromEntries(['Chart', 'Table', 'Metric'].flatMap((t) => ['shown', 'kept', 'removed', 'down_look', 'pinned'].map((e) => [`${e}:${t}`, 100000])))
  const report = { schema: 2, plugin: '1.12.0-rc.1', days: Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, counts })), widgets: [{ size: 'small', style: 'ring' }] }
  assert.equal((await ask(signed, { op: 'state' })).status, 200)
  assert.equal((await ask(signed, { op: 'send', report })).status, 200, 'a month of counts fits')
  assert.deepEqual(calls, [['/v1/feedback/experience', { method: 'POST', body: { ...report, consent: true } }]])
  for (const bad of [{ ...report, title: 'Dupont' }, { ...report, widgets: [{ size: 'small', title: 'Dupont' }] }, null])
    assert.equal((await (await ask(signed, { op: 'send', report: bad })).json()).error, 'not_fixed_words')
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(at) }]) assert.ok((await ask(headers, { op: 'send', report })).status >= 401)
  assert.equal(calls.length, 1, 'none of those left')
  answer = { status: 503, body: { error: 'not_enabled' } }
  assert.equal((await ask(signed, { op: 'send', report })).status, 502)
  cloud = undefined
  assert.equal((await (await ask(signed, { op: 'send', report })).json()).error, 'not_connected')
  // R21-PLG-05: a module that does not send says so, and sends nothing whatever it is asked
  cloud = { version: 1, call: async (path, o) => { calls.push([path, o]); return answer } }
  const before = calls.length
  const closed = createServer(shareHandler({ seam: () => cloud, on: false }))
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve))
  const there = '127.0.0.1:' + closed.address().port
  for (const body of [{ op: 'state' }, { op: 'send', report }]) {
    const r = await fetch('http://' + there + ROUTE, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://' + there, cookie: sessionCookie(there) }, body: JSON.stringify(body) })
    assert.deepEqual([r.status, await r.json()], [200, { ok: false, offered: false, error: 'not_offered' }])
  }
  assert.equal(calls.length, before)
  closed.closeAllConnections(); closed.close()
  console.log('help improve Kybernos: fixed words, signed session, one address, ALL GOOD')
} finally { server.closeAllConnections(); server.close() }

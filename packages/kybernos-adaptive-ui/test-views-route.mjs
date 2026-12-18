// The route of the ready trade cards with the real write guard: what themes are installed is told to nobody without DSH's signed session, from this very origin.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { ROUTE, viewsHandler } from './views.mjs'

sessionSource.secret = () => SESSION_SECRET
const server = createServer(viewsHandler({ list: () => [{ id: 'shop:today' }] }))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const host = '127.0.0.1:' + server.address().port
const origin = 'http://' + host
const call = async (headers) => { const r = await fetch(origin + ROUTE, { headers }); return { status: r.status, text: await r.text() } }
try {
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(host) }, { origin, cookie: sessionCookie(host, { secret: OTHER_SECRET }) }]) {
    const r = await call(headers)
    assert.ok([401, 403].includes(r.status), 'answered ' + r.status)
    assert.doesNotMatch(r.text, /shop/)
  }
  const r = await call({ origin, cookie: sessionCookie(host) })
  assert.equal(r.status, 200)
  assert.match(r.text, /shop:today/)
  console.log('views route: guarded by the signed session, ALL GOOD')
} finally { server.closeAllConnections(); server.close() }

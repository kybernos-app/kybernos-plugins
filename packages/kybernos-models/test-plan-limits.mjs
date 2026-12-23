// What is left of the ChatGPT and Claude plans: read from what the providers already send, for that host only, nothing stored.
//   node packages/kybernos-models/test-plan-limits.mjs
import assert from 'node:assert/strict'
import http from 'node:http'
import crypto from 'node:crypto'
import { claudeLimits, codexEvent, codexHeaders, planLimits } from './plan-limits.mjs'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const soon = NOW / 1000 + 3600

assert.deepEqual(codexHeaders({ 'x-codex-primary-used-percent': '12.4', 'x-codex-primary-window-minutes': '300', 'x-codex-primary-reset-at': String(soon), 'x-codex-secondary-used-percent': '69', 'x-codex-secondary-window-minutes': '10080', 'x-codex-secondary-reset-after-seconds': '60' }, NOW),
  [{ minutes: 300, leftPct: 88, resetAt: soon * 1000 }, { minutes: 10080, leftPct: 31, resetAt: NOW + 60000 }])
assert.deepEqual(codexHeaders({ 'x-codex-primary-used-percent': '5', 'x-codex-primary-window-minutes': '10080' }, NOW), [{ minutes: 10080, leftPct: 95, resetAt: null }], 'a weekly window in the first slot is still the weekly one')
assert.deepEqual(codexHeaders({}), [])
assert.deepEqual(codexHeaders({ 'x-codex-primary-used-percent': 'n/a', 'x-codex-primary-window-minutes': '300' }), [], 'a figure that does not read is never guessed')

const event = { type: 'codex.rate_limits', rate_limits: { primary: { used_percent: 100, window_minutes: 300, reset_at: soon }, secondary: null } }
assert.deepEqual(codexEvent(JSON.stringify(event), NOW), [{ minutes: 300, leftPct: 0, resetAt: soon * 1000 }])
for (const other of [JSON.stringify({ type: 'response.output_text.delta', delta: 'codex.rate_limits' }), '{oops codex.rate_limits', '', null, new Uint8Array(2)]) assert.deepEqual(codexEvent(other, NOW), [])

assert.deepEqual(claudeLimits({ status: 'allowed', rateLimitType: 'five_hour', resetsAt: soon, unifiedWindows: { five_hour: { utilization: 0.36, resetsAt: soon }, seven_day: { utilization: 0.5, resetsAt: soon + 9 } } }),
  [{ minutes: 300, leftPct: 64, resetAt: soon * 1000 }, { minutes: 10080, leftPct: 50, resetAt: (soon + 9) * 1000 }])
assert.deepEqual(claudeLimits({ status: 'allowed', rateLimitType: 'five_hour', resetsAt: soon }), [], 'an older client gives no share: nothing is shown')
assert.equal(claudeLimits({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: soon })[0].leftPct, 0)
assert.deepEqual(claudeLimits({ status: 'allowed', rateLimitType: 'overage', utilization: 0.2 }), [])
assert.deepEqual(claudeLimits(null), [])

{
  let clock = NOW
  const l = planLimits({ now: () => clock })
  assert.deepEqual(l.read('claude'), { at: null, windows: [] })
  l.claude({ rateLimitType: 'five_hour', utilization: 0.1, resetsAt: soon })
  l.claude({ rateLimitType: 'seven_day', utilization: 0.2, resetsAt: soon + 86400 })
  assert.deepEqual(l.read('claude').windows.map((w) => [w.minutes, w.leftPct]), [[300, 90], [10080, 80]], 'the window an answer does not name is kept')
  clock += 2 * 3600 * 1000
  assert.deepEqual(l.read('claude').windows.map((w) => w.minutes), [10080], 'a window whose reset is past is not shown as known')
}

// The channel is Node's own: only chatgpt.com's model route is read. Driven with fake messages, then the real shapes are checked against this Node.
{
  const subs = new Map()
  const channels = { subscribe: (n, f) => subs.set(n, f), unsubscribe: (n) => subs.delete(n) }
  const l = planLimits({ now: () => NOW, channels })
  const off = l.listen()
  const headers = ['X-Codex-Primary-Used-Percent', '20', 'x-codex-primary-window-minutes', '300', 'set-cookie', 'secret'].map((x) => Buffer.from(x))
  const send = (origin, path) => subs.get('undici:request:headers')({ request: { origin, path }, response: { headers } })
  send('https://example.com', '/backend-api/codex/responses'); send('https://chatgpt.com', '/other'); send('https://chatgpt.com.evil.test', '/backend-api/codex/responses')
  assert.equal(l.read('chatgpt').at, null, 'another host or path is not read')
  send('https://chatgpt.com', '/backend-api/codex/responses')
  assert.deepEqual(l.read('chatgpt').windows, [{ minutes: 300, leftPct: 80, resetAt: null }])
  let heard = 0, hear
  const socket = (url) => ({ url, addEventListener: (type, f) => { heard += 1; hear = f } })
  subs.get('undici:websocket:open')({ websocket: socket('wss://example.com/backend-api/codex/responses') })
  assert.equal(heard, 0)
  subs.get('undici:websocket:open')({ websocket: socket('wss://chatgpt.com/backend-api/codex/responses') })
  hear({ data: JSON.stringify(event) })
  assert.equal(l.read('chatgpt').windows[0].leftPct, 0)
  subs.get('undici:request:headers')({}); subs.get('undici:websocket:open')({}) // an unknown shape never throws
  off()
  assert.equal(subs.size, 0)
}
{
  const { default: dc } = await import('node:diagnostics_channel')
  const got = []
  const onHeaders = (m) => got.push(typeof m.request.origin + typeof m.request.path + Array.isArray(m.response.headers))
  const onSocket = (m) => got.push(m.websocket.url.slice(0, 5) + typeof m.websocket.addEventListener)
  dc.subscribe('undici:request:headers', onHeaders); dc.subscribe('undici:websocket:open', onSocket)
  const server = http.createServer((q, r) => r.end('ok'))
  server.on('upgrade', (q, s) => { s.on('error', () => {}); s.write('HTTP/1.1 101 X\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n') })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const at = '127.0.0.1:' + server.address().port
  await (await fetch('http://' + at)).text()
  const ws = new WebSocket('ws://' + at)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  dc.unsubscribe('undici:request:headers', onHeaders); dc.unsubscribe('undici:websocket:open', onSocket)
  assert.ok(got.includes('stringstringtrue'), 'this Node publishes the response headers as read here')
  assert.ok(got.includes('ws://function'), 'this Node publishes the opened socket as read here')
}
console.log('OK plan limits')
process.exit(0)

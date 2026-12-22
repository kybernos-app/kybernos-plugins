// The phone link after a cut (R22-54): while it is recent some link tries every 5 s or so, within the server's 30 tickets a minute whatever the number of phones, and the
// first phone that is back wakes the others. No relay, no network.
//   node packages/kybernos-mobile/test-remote-retry.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRemote, REMOTE_TUNING, retryAfter } from './remote-host.mjs'

for (const count of [1, 2, 3, 8]) {
  const at = []
  for (let place = 0; place < count; place++) {
    let last = 0; let down = 0; let first = 0
    while (down < 6 * 60000) { last = retryAfter({ last, downFor: down, place, count }, REMOTE_TUNING); down += last; at.push(down); first = first || down }
    assert.equal(last, 60000, 'after a long cut, one attempt a minute')
  }
  at.sort((a, b) => a - b)
  const recent = at.filter((t) => t <= 60000)
  assert.ok(recent.length <= 13, count + ' phones: ' + recent.length + ' tickets in the first minute')
  for (let i = 1; i < recent.length; i++) assert.ok(recent[i] - recent[i - 1] <= 5000, count + ' phones: a gap of ' + (recent[i] - recent[i - 1]))
}
console.log('✓ 1 to 8 phones: 13 tickets at most in the first minute, never more than 5 s without a try')

const dir = mkdtempSync(join(tmpdir(), 'kb-mobile-retry-'))
writeFileSync(join(dir, 'devices.json'), JSON.stringify({ v: 1, devices: [1, 2, 3].map((n) => ({ id: 'd_' + n, sid: 'sid-' + n, phoneId: 'phone-' + n, label: 'Phone ' + n, createdAt: 1, lastSeenAt: 1 })) }), { mode: 0o600 })
const sockets = []
class FakeSocket { constructor () { this.readyState = 0; sockets.push(this) } send () {} close () { this.readyState = 3 } }
const remote = createRemote({
  dir, WebSocket: FakeSocket, fetch: globalThis.fetch, local: () => ({ base: 'http://127.0.0.1:1', cookie: 'x=y' }), label: () => 'Test',
  cloud: () => ({ call: async (path) => (/\/ticket$/u.test(path) ? { status: 200, body: { host_ticket: 't', relay_ws: 'ws://relay.test' } } : { status: 200, body: { devices: [] } }) }),
  tuning: { retryMinMs: 60, retrySoonMaxMs: 2000 },
})
const until = async (fn, what) => { for (const end = Date.now() + 5000; Date.now() < end;) { if (fn()) return; await new Promise((r) => setTimeout(r, 15)) } assert.fail(what) }
try {
  await remote.start?.()
  await until(() => sockets.length === 3, 'three links open, got ' + sockets.length)
  for (const s of sockets.slice()) s.onclose({})
  await until(() => sockets.length === 4, 'the first phone tries again by itself')
  const cut = Date.now()
  sockets[3].onmessage({ data: JSON.stringify({ t: 'auth-ok' }) })
  await until(() => sockets.length === 6, 'the two others follow')
  assert.ok(Date.now() - cut < 1200, 'without waiting for their turn: ' + (Date.now() - cut) + ' ms')
  console.log('✓ the first phone back wakes the others')
} finally { await remote.stop?.(); rmSync(dir, { recursive: true, force: true }) }
process.exit(0)

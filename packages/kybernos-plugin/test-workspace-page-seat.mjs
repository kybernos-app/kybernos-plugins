// Workspace page seat after writeGuard: phone first, verified Gate identity,
// direct loopback owner only without forwarding markers, fail closed on
// missing/forged/expired identities. Uses the real shared Gate test vector.
//   node packages/kybernos-plugin/test-workspace-page-seat.mjs
import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { PERSON_HEADER, TUNNEL_HEADER, pageSeat, readPersonHeader } from './workspace-page-seat.mjs'
import { sessionSource } from './session-guard.mjs'

const SECRET = Buffer.alloc(32, 7)
const OTHER_SECRET = Buffer.alloc(32, 8)
const AT = 1766422800000
const TOLD = 'v1.person-0001.1766422800000.1F8gIkDHvw5XNGy-I5m2T7oXjNPDH8_iWY7-nht6_h4'
const PERSON_ID = 'person-0001'
const OWNER_ID = 'owner-0001'
const SEAM = Symbol.for('kybernos.person')
const previousSeam = globalThis[SEAM]
const hadSeam = Object.hasOwn(globalThis, SEAM)
const previousSecret = sessionSource.secret
const previousNow = sessionSource.now

const sign = (person, at = AT, secret = SECRET) => `v1.${person}.${at}.${createHmac('sha256', secret).update('kybernos-person\n' + person + '\n' + at).digest('base64url')}`
const reqOf = (headers, socket = { remoteAddress: '127.0.0.1' }) => ({ headers, ...(socket === undefined ? {} : { socket }) })
const setAccount = (id) => {
  if (id === undefined) delete globalThis[SEAM]
  else globalThis[SEAM] = Object.freeze({
    version: 1,
    read: () => ({ name: 'Account' }),
    id: typeof id === 'function' ? id : () => id,
  })
}

beforeEach(() => {
  sessionSource.secret = () => SECRET
  sessionSource.now = () => AT
  setAccount(OWNER_ID)
})

after(() => {
  sessionSource.secret = previousSecret
  sessionSource.now = previousNow
  if (hadSeam) globalThis[SEAM] = previousSeam
  else delete globalThis[SEAM]
})

test('real Gate vector and protocol verification: signature, freshness, malformed values', () => {
  assert.equal(sign(PERSON_ID, AT), TOLD, 'the test signer reproduces the real Gate/db shared vector')
  assert.equal(readPersonHeader(TOLD, SECRET, AT), PERSON_ID)
  assert.equal(readPersonHeader(TOLD, SECRET, AT - 5 * 60 * 1000), PERSON_ID, 'exactly 5 minutes early is accepted')
  assert.equal(readPersonHeader(TOLD, SECRET, AT + 5 * 60 * 1000), PERSON_ID, 'exactly 5 minutes late is accepted')
  assert.equal(readPersonHeader(TOLD, SECRET, AT + 5 * 60 * 1000 + 1), null, 'one millisecond past the window is refused')
  assert.equal(readPersonHeader(TOLD, SECRET, AT - 5 * 60 * 1000 - 1), null)
  assert.equal(readPersonHeader(TOLD, OTHER_SECRET, AT), null, 'another secret')
  assert.equal(readPersonHeader(TOLD.replace('0001', '0002'), SECRET, AT), null, 'another person id with the same signature')
  assert.equal(readPersonHeader(TOLD, null, AT), null)
  assert.equal(readPersonHeader(TOLD, Buffer.alloc(0), AT), null)
  assert.equal(readPersonHeader(TOLD, SECRET, NaN), null)
  assert.equal(readPersonHeader(TOLD, SECRET, undefined), null)
  assert.equal(readPersonHeader(TOLD.slice(0, -1), SECRET, AT), null)
  assert.equal(readPersonHeader(TOLD + 'x', SECRET, AT), null)
  for (const junk of [undefined, null, '', PERSON_ID, 'v1.person-0001.1.x', ['a'], 42, {}, 'v1.' + PERSON_ID + '.' + AT + '.' + 'a'.repeat(42), 'v1.short.' + AT + '.' + 'a'.repeat(43)]) {
    assert.equal(readPersonHeader(junk, SECRET, AT), null, 'malformed header ' + String(JSON.stringify(junk)))
  }
})

test('direct loopback local owner is the default only without forwarding markers and from a loopback peer', () => {
  assert.deepEqual(pageSeat(reqOf({ host: '127.0.0.1:3080' })), { kind: 'owner' })
  assert.deepEqual(pageSeat(reqOf({ host: 'localhost:3080' })), { kind: 'owner' })
  assert.deepEqual(pageSeat(reqOf({ host: '[::1]:3080' })), { kind: 'owner' })
  assert.deepEqual(pageSeat(reqOf({ host: 'LOCALHOST:3080' }, { remoteAddress: '::1' })), { kind: 'owner' })
  assert.deepEqual(pageSeat(reqOf({ host: '127.0.0.1' }, { remoteAddress: '::ffff:127.0.0.1' })), { kind: 'owner' })
  assert.deepEqual(pageSeat({ headers: { host: '127.0.0.1:3080' } }), { kind: 'owner' }, 'host-only test requests have no socket to contradict them')

  // A non-loopback peer is not a direct local owner even if it spoofs a loopback Host.
  assert.equal(pageSeat(reqOf({ host: '127.0.0.1:3080' }, { remoteAddress: '203.0.113.9' })), null)
  assert.equal(pageSeat(reqOf({ host: 'localhost:3080' }, { remoteAddress: '192.0.2.4' })), null)

  for (const marker of ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'x-real-ip', 'via']) {
    assert.equal(pageSeat(reqOf({ host: '127.0.0.1:3080', [marker]: 'proxy' })), null, 'forwarded marker ' + marker + ' refuses implicit local owner')
    assert.equal(pageSeat(reqOf({ host: 'localhost:3080', [marker]: 'proxy', [PERSON_HEADER]: 'forged' })), null)
  }
  for (const req of [undefined, null, {}, { headers: null }, { headers: {} }, { headers: { host: 'desk.example.com' } }, { headers: { host: '127.0.0.1.evil.example' } }, { headers: { host: '127.0.0.1:3080@evil.example' } }, { headers: { host: 'evil@127.0.0.1:3080' } }, { headers: { host: ['127.0.0.1:3080'] } }]) {
    assert.equal(pageSeat(req), null, 'unknown/invalid request ' + String(JSON.stringify(req)))
  }
})

test('the phone tunnel is recognised first, whatever the host, forwarding markers or person headers say', () => {
  assert.deepEqual(pageSeat(reqOf({ host: '127.0.0.1:3080', [TUNNEL_HEADER]: '1' })), { kind: 'phone' })
  assert.deepEqual(pageSeat(reqOf({ host: 'desk.example.com', [TUNNEL_HEADER]: '1', [PERSON_HEADER]: sign(OWNER_ID) })), { kind: 'phone' })
  assert.deepEqual(pageSeat(reqOf({ host: '127.0.0.1:3080', [TUNNEL_HEADER]: '0', forwarded: 'for=1.2.3.4', [PERSON_HEADER]: 'forged' })), { kind: 'phone' })
  assert.deepEqual(pageSeat({ headers: { [TUNNEL_HEADER]: '1' } }), { kind: 'phone' }, 'tunnel before host/identity')
  assert.deepEqual(pageSeat({ headers: { Host: '127.0.0.1:3080', 'X-Kybernos-Tunnel': '1' } }), { kind: 'phone' }, 'header names are case-insensitive')
})

test('a valid signed Gate header names the cloud account owner or another person; a missing account identity never grants owner', () => {
  // The real vector names person-0001 while the signed-in cloud account is owner-0001.
  assert.deepEqual(pageSeat(reqOf({ host: 'desk.example.com', [PERSON_HEADER]: TOLD })), { kind: 'person', id: PERSON_ID })
  // A Gate signature for the account id is the owner, even from a public Host.
  assert.deepEqual(pageSeat(reqOf({ host: 'desk.example.com', [PERSON_HEADER]: sign(OWNER_ID) })), { kind: 'owner' })
  // The signed header wins over the loopback implicit owner in both directions.
  assert.deepEqual(pageSeat(reqOf({ host: '127.0.0.1:3080', [PERSON_HEADER]: TOLD })), { kind: 'person', id: PERSON_ID })
  assert.deepEqual(pageSeat(reqOf({ host: '127.0.0.1:3080', [PERSON_HEADER]: sign(OWNER_ID) })), { kind: 'owner' })
  assert.deepEqual(pageSeat({ headers: { Host: 'desk.example.com', 'X-Kybernos-Person': sign(OWNER_ID) } }), { kind: 'owner' }, 'header names are case-insensitive')

  // Missing, null, throwing or non-string cloud identity: a verified Gate person is never promoted to owner.
  for (const missing of [undefined, () => null, () => { throw new Error('seam unavailable') }, () => 42, () => '']) {
    setAccount(missing)
    assert.deepEqual(pageSeat(reqOf({ host: 'desk.example.com', [PERSON_HEADER]: sign(OWNER_ID) })), { kind: 'person', id: OWNER_ID })
  }
  setAccount(OWNER_ID)
})

test('forged, malformed, stale or unverifiable Gate headers are null and never fall back to owner, even on loopback', () => {
  const badHeaders = [
    PERSON_ID,
    'v1.' + OWNER_ID + '.1.x',
    TOLD.replace('0001', '0002'),
    sign(OWNER_ID, AT, OTHER_SECRET),
    sign(OWNER_ID, AT + 6 * 60 * 1000),
    sign(OWNER_ID, AT - 6 * 60 * 1000),
    'v1.' + OWNER_ID + '.' + AT + '.' + 'a'.repeat(43),
    '',
    ['a'],
    {},
  ]
  for (const value of badHeaders) {
    for (const host of ['127.0.0.1:3080', 'localhost:3080', 'desk.example.com']) {
      assert.equal(pageSeat(reqOf({ host, [PERSON_HEADER]: value })), null, 'bad header on ' + host + ': ' + String(JSON.stringify(value)))
    }
  }
  // No secret / secret or clock source failing: a present header cannot be verified, so nobody (never local owner).
  const unstubbable = (secret, now) => {
    sessionSource.secret = secret
    sessionSource.now = now
  }
  unstubbable(() => null, () => AT)
  assert.equal(pageSeat(reqOf({ host: '127.0.0.1:3080', [PERSON_HEADER]: TOLD })), null)
  unstubbable(() => { throw new Error('no secret') }, () => AT)
  assert.equal(pageSeat(reqOf({ host: '127.0.0.1:3080', [PERSON_HEADER]: TOLD })), null)
  unstubbable(() => SECRET, () => { throw new Error('no clock') })
  assert.equal(pageSeat(reqOf({ host: '127.0.0.1:3080', [PERSON_HEADER]: TOLD })), null)
})

test('forwarded paths: markers cannot create an owner, while a validly signed Gate identity remains verifiable (not proof of the path)', () => {
  // No valid signature: forwarded paths are unknown, even from a loopback peer with a loopback Host.
  for (const marker of ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'x-real-ip', 'via']) {
    const headers = { host: '127.0.0.1:3080', [marker]: 'for=203.0.113.7' }
    assert.equal(pageSeat(reqOf(headers)), null)
    assert.equal(pageSeat(reqOf({ ...headers, [PERSON_HEADER]: 'forged' })), null)
    assert.equal(pageSeat(reqOf({ ...headers, [PERSON_HEADER]: TOLD.replace('0001', '0002') })), null)
  }
  // A valid HMAC is verifiable regardless of forwarding markers (as when Gate sits behind an edge proxy).
  assert.deepEqual(pageSeat(reqOf({ host: 'desk.example.com', 'x-forwarded-for': '198.51.100.7', [PERSON_HEADER]: sign(OWNER_ID) })), { kind: 'owner' })
  assert.deepEqual(pageSeat(reqOf({ host: 'desk.example.com', forwarded: 'for=198.51.100.7', [PERSON_HEADER]: TOLD })), { kind: 'person', id: PERSON_ID })
  // But a forwarded request carrying someone else's wrong-secret signature is still nobody.
  assert.equal(pageSeat(reqOf({ host: 'desk.example.com', 'x-forwarded-for': '198.51.100.7', [PERSON_HEADER]: sign(OWNER_ID, AT, OTHER_SECRET) })), null)
})

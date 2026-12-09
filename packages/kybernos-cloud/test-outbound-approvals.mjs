// The card's host half (ADR 0071 § 5.4 of the server): what waits is passed through field by field, and an answer goes to the server with the person's token.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createOutboundApprovals, itemOf } from './outbound-approvals.mjs'

const ID = '01a2f000-0000-7000-8000-000000000001'
const state = { token: 'kyd_test' }

const host = (answer) => {
  const calls = []
  const api = createOutboundApprovals({
    readState: () => state,
    isConnected: (s) => s !== null && typeof s.token === 'string',
    apiCall: async (path, options) => { calls.push({ path, options }); return answer(path, options) },
  })
  return { api, calls }
}

test('a waiting request is shown word for word, anything else is dropped', () => {
  const item = itemOf({ id: ID, kind: 'email', from: 'quotes@kaby.app', to: 'client@example.org', subject: 'Quote', text: 'Tuesday 10am', language: null, expires_at: '2026-12-05T12:00:00Z' })
  assert.deepEqual(item, { id: ID, kind: 'email', from: 'quotes@kaby.app', to: 'client@example.org', subject: 'Quote', text: 'Tuesday 10am', language: null, priceText: null, attachments: [], expiresAt: '2026-12-05T12:00:00Z' })
  // The files of an e-mail reach the card by name and size (recette 2026-12-08, UC-09); anything else in the list is dropped.
  assert.deepEqual(itemOf({ id: ID, kind: 'email', from: 'quotes@kaby.app', to: 'client@example.org', subject: 'Quote', text: 'Here', attachments: [{ name: 'devis.pdf', content_type: 'application/pdf', size: 84000 }, { name: '' }, null, { name: 'plan.png', size: -1 }] }).attachments,
    [{ name: 'devis.pdf', size: 84000 }, { name: 'plan.png', size: null }])
  assert.equal(itemOf({ id: 'x', kind: 'email', from: 'a', to: 'b' }), null)
  assert.equal(itemOf({ id: ID, kind: 'sms', from: 'a', to: 'b' }), null)
  // The recording of the person's voice on a call (server ADR 0083): a number to call, no words.
  assert.deepEqual(itemOf({ id: ID, kind: 'voice_capture', from: '+33189319188', to: '+33612345678', subject: null, text: null, language: 'fr', expires_at: '2026-12-05T12:00:00Z' }), { id: ID, kind: 'voice_capture', from: '+33189319188', to: '+33612345678', subject: null, text: null, language: 'fr', priceText: null, attachments: [], expiresAt: '2026-12-05T12:00:00Z' })
  assert.equal(itemOf({ id: ID, kind: 'call', from: '+33100000001', to: '' }), null)
  // A call's billed price per minute, as the server words it (recette 2026-12 UC-04); an e-mail never carries one.
  assert.equal(itemOf({ id: ID, kind: 'call', from: '+33100000001', to: '+33612345678', price_text: '0.03 USD per minute, at most 30 minutes.' }).priceText, '0.03 USD per minute, at most 30 minutes.')
  assert.equal(itemOf({ id: ID, kind: 'email', from: 'a@kaby.app', to: 'b@x.org', price_text: '1 USD' }).priceText, null)
})

test('lists with the person\'s token; a server without the route has nothing waiting', async () => {
  const { api, calls } = host(() => ({ status: 200, body: { approvals: [{ id: ID, kind: 'call', from: '+33100000001', to: '+33612345678', subject: null, text: 'Confirm', language: 'fr', expires_at: 'x' }, { bad: true }] } }))
  const out = await api.list()
  assert.equal(out.ok, true)
  assert.equal(out.approvals.length, 1)
  assert.equal(calls[0].path, '/v1/me/approvals/outbound')
  assert.equal(calls[0].options.token, 'kyd_test')
  const old = host(() => ({ status: 404, body: { error: 'not_found' } }))
  assert.deepEqual(await old.api.list(), { ok: true, approvals: [] })
})

const WAITING = { approvals: [{ id: ID, kind: 'email', from: 'quotes@kaby.app', to: 'client@example.org', subject: 'Quote', text: 'Hi' }] }

test('an answer is carried once, checked first, and the server\'s refusal comes back as its code', async () => {
  const { api, calls } = host((path) => (path.endsWith('/decision') ? { status: 200, body: { state: 'allowed' } } : { status: 200, body: WAITING }))
  const nonce = (await api.list()).approvals[0].nonce
  calls.length = 0
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed', nonce }), { ok: true, state: 'allowed' })
  assert.equal(calls[0].path, '/v1/me/approvals/outbound/' + ID + '/decision')
  assert.deepEqual(calls[0].options.body, { decision: 'allowed' })
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed_turn' }), { ok: false, error: 'invalid_request' })
  assert.deepEqual(await api.decide({ id: 'nope', decision: 'denied' }), { ok: false, error: 'invalid_request' })
  assert.equal(calls.length, 1)
  const late = host(() => ({ status: 409, body: { error: 'late' } }))
  assert.deepEqual(await late.api.decide({ id: ID, decision: 'denied' }), { ok: false, error: 'late', status: 409 })
  const gone = host(() => ({ status: 404, body: { error: 'not_found' } }))
  assert.deepEqual(await gone.api.decide({ id: ID, decision: 'denied' }), { ok: false, error: 'unknown' })
})

// Recette UC-08: Kaby uses the same device token as the person, so « Allow » must come from the card that was drawn. The list hands each request a
// one-time value; an Allow without it, with another request's, or a second time, never reaches the server. « Deny » sends nothing and needs none.
test('« Allow » needs the card\'s one-time value, once; « Deny » does not', async () => {
  const OTHER = '01a2f000-0000-7000-8000-000000000002'
  const two = { approvals: [WAITING.approvals[0], { ...WAITING.approvals[0], id: OTHER }] }
  const { api, calls } = host((path) => (path.endsWith('/decision') ? { status: 200, body: { state: 'allowed' } } : { status: 200, body: two }))
  const listed = (await api.list()).approvals
  assert.equal(typeof listed[0].nonce, 'string')
  assert.ok(listed[0].nonce.length >= 32)
  assert.notEqual(listed[0].nonce, listed[1].nonce)
  // the card reads again every 10 s: the same value, so a tap after a refresh still counts
  assert.equal((await api.list()).approvals[0].nonce, listed[0].nonce)
  calls.length = 0
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed' }), { ok: false, error: 'not_from_card' })
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed', nonce: 'x'.repeat(listed[0].nonce.length) }), { ok: false, error: 'not_from_card' })
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed', nonce: listed[1].nonce }), { ok: false, error: 'not_from_card' })
  assert.equal(calls.length, 0, 'nothing reached the server')
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed', nonce: listed[0].nonce }), { ok: true, state: 'allowed' })
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed', nonce: listed[0].nonce }), { ok: false, error: 'not_from_card' }, 'used once')
  assert.equal(calls.length, 1)
  assert.deepEqual(await api.decide({ id: OTHER, decision: 'denied' }), { ok: true, state: 'denied' })
})

test('an Allow that never reached the server keeps the card\'s value for the next tap', async () => {
  let down = true
  const { api } = host((path) => (path.endsWith('/decision') ? (down ? { status: 0, body: null } : { status: 200, body: {} }) : { status: 200, body: WAITING }))
  const nonce = (await api.list()).approvals[0].nonce
  assert.equal((await api.decide({ id: ID, decision: 'allowed', nonce })).ok, false)
  down = false
  assert.deepEqual(await api.decide({ id: ID, decision: 'allowed', nonce }), { ok: true, state: 'allowed' })
})

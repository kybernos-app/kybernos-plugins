// Only fake Hands, no credentials or network. Simulate the native ask -> execute sequence.
import assert from 'node:assert/strict'
import { createVaultTools } from './vault-tools.mjs'
import { mountTools } from './host-tools.mjs'

const origin = 'https://api.scaleway.com'
const entry = { id: 'key', kind: 'apikey', status: 'ok', name: 'Test', origins: [origin], access: ['chats'], updatedAt: 1 }
const caller = { via: 'direct', workspace: 'one', teams: [], sub: false }
const hands = async () => ({ call: async op => {
  if (op === 'list') return [entry]
  assert.equal(op, 'http')
  return { status: 200 }
} })
let n = 0
let time = 0
const chat = 'chat-a'
const make = (extra = {}, id = chat) => ({ name: 'vault_http', callId: String(++n), agent: { id }, arguments: {
  entry: entry.id, url: origin + '/baremetal/v1/zones/fr-par-1/offers', inject: { where: 'header', name: 'X-Auth-Token' }, ...extra
} })
const vault = createVaultTools({ hands, chatOf: e => e.agent.id, callerOf: () => caller, now: () => time })
const run = (e, v = vault) => v.definitions.vault_http.execute(e.arguments, e)
const approve = async (e, expected, v = vault) => {
  const gate = await v.gate(e)
  assert.equal(gate?.kind ?? null, expected)
  assert.equal((await run(e, v)).status, 'done')
  return gate
}
const first = await approve(make(), 'ask')
assert.match(first.displayReason.fr, /Révoquer le coffre/)
for (let i = 0; i < 10; ++i) {
  vault.tasks.begin(chat)
  await approve(make({ url: origin + '/baremetal/v1/zones/fr-par-2/servers?page=' + (i + 1) }), null)
}
assert.equal((await vault.gate(make({}, 'other'))).kind, 'ask')
for (const extra of [{ method: 'DELETE' }, { method: 'POST' }, { method: 'PATCH' }, { method: 'PUT' },
  { headers: { 'X-HTTP-Method-Override': 'DELETE' } }, { body: 'x' }, { url: origin + '/iam/v1alpha1/api-keys' },
  { url: origin + '/account/v3/projects?_method=DELETE' }]) {
  const g = await approve(make(extra), 'ask')
  assert.match(g.reason, /this request only/)
  assert.equal((await vault.gate(make(extra))).kind, 'ask')
}
const changed = make()
assert.equal(await vault.gate(changed), null)
changed.arguments.method = 'DELETE'
assert.equal((await run(changed)).status, 'not_approved')
caller.workspace = 'two'
assert.equal((await vault.gate(make())).kind, 'ask')
caller.workspace = 'one'
time = 7 * 3600000
await approve(make(), null)
time += 3600000
await approve(make(), 'ask')
entry.updatedAt++
await approve(make(), 'ask')
const pending = make()
assert.equal(await vault.gate(pending), null)
vault.tasks.revoke(chat)
assert.equal((await run(pending)).status, 'not_approved')
assert.equal((await vault.gate(make())).kind, 'ask')
const stale = make()
await vault.gate(stale)
vault.tasks.begin(chat)
assert.equal((await run(stale)).status, 'not_approved')
const hooks = {}
let asks = 0, sent = 0, answer = () => 'allowed-once'
const ctx = { on: (name, fn) => { hooks[name] = fn }, get: name => name === 'approval' ? { request: req => { asks++; return answer(req) } } : undefined }
const mounted = mountTools(ctx, { dir: '.', hands: async () => ({ call: async op => { if (op === 'http') sent++; return (await hands()).call(op) } }) }, { callerOf: () => caller, defineTool: null, log: () => {} }).vault
for (const event of [
  { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Révoquer le coffre' }] } },
  { type: 'turn/end', data: { reason: { kind: 'aborted' } } }
]) {
  const before = asks
  await approve(make(), null, mounted)
  assert.equal(asks, before + 1)
  hooks['session/event']({ id: chat }, { type: 'user/message', data: { source: { kind: 'user' }, content: 'continue' } })
  await approve(make(), null, mounted)
  assert.equal(asks, before + 1)
  hooks['session/event']({ id: chat }, event)
}
await approve(make(), null, mounted)
assert.equal(asks, 3)
console.log('11 inventory reads across 11 turns: 1 card. Writes, expiry, rotation, Stop and revocation checked.')

// Reproduce a repeated provider call ID without using a real API or a credential.
const post = (who = chat) => ({ ...make({ method: 'POST', body: '{}' }, who), callId: 'same', token: Symbol('execution') })
const a = post(), b = post('other'), c = post()
for (const e of [a, b, c]) assert.equal((await vault.gate(e)).kind, 'ask')
assert.equal((await run(post())).code, 'grant_missing')
for (const e of [b, a, c]) {
  assert.equal((await run({ ...e })).status, 'done')
  assert.equal((await run(e)).code, 'grant_missing')
}
for (const [change, code] of [
  [e => { e.arguments.body = '{"changed":true}' }, 'grant_request_changed'],
  [e => { e.agent.id = 'other' }, 'grant_context_changed'],
  [e => { e.callId = 'changed' }, 'grant_context_changed'],
  [() => vault.tasks.revoke(chat), 'grant_invalidated'],
  [() => { time += 3600001 }, 'grant_expired']
]) {
  const e = post()
  assert.equal((await vault.gate(e)).kind, 'ask')
  change(e)
  assert.equal((await run(e)).code, code)
  assert.equal((await run(e)).code, 'grant_missing')
}
console.log('Concurrent POST grants isolated; replay, changed requests, context drift, revocation and expiry rejected.')
const before = sent
for (const outcome of ['cancelled', 'rejected', 'unavailable', 'allow', undefined, new Error('test')]) {
  answer = () => { if (outcome instanceof Error) throw outcome; return outcome }
  assert.equal((await run(post(), mounted)).status, 'not_approved')
}
answer = () => { mounted.tasks.revoke(chat); return 'allowed-once' }
assert.equal((await run(post(), mounted)).code, 'grant_invalidated')
answer = () => { entry.updatedAt++; return 'allowed-once' }
assert.equal((await run(post(), mounted)).code, 'grant_invalidated')
assert.equal(sent, before)
const write = post()
answer = req => { assert.equal(req.agent, write.agent); assert.equal(req.callId, write.callId); assert.match(req.displayReason.fr, /POST/); return 'allowed-once' }
assert.equal((await run(write, mounted)).status, 'done')
assert.equal((await run(write, mounted)).code, 'invalid_execution')
assert.equal(sent, before + 1)
assert.equal(mounted.pending(), 0)
console.log('Native dispatch: one allowed write, no pre-grant; refusal, replay, rotation and revocation sent nothing.')

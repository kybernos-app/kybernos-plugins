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
const ctx = { on: (name, fn) => { hooks[name] = fn }, get: () => undefined }
const mounted = mountTools(ctx, { hands }, { callerOf: () => caller, defineTool: null, log: () => {} }).vault
for (const event of [
  { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Révoquer le coffre' }] } },
  { type: 'turn/end', data: { reason: { kind: 'aborted' } } }
]) {
  await approve(make(), 'ask', mounted)
  hooks['session/event']({ id: chat }, { type: 'user/message', data: { source: { kind: 'user' }, content: 'continue' } })
  await approve(make(), null, mounted)
  hooks['session/event']({ id: chat }, event)
}
assert.equal((await mounted.gate(make())).kind, 'ask')
console.log('11 inventory reads across 11 turns: 1 card. Writes, expiry, rotation, Stop and revocation checked.')

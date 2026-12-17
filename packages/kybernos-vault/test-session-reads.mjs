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

// Host hooks and dispatch need not carry the same token. A command must get
// its own native decision in dispatch, never recover another execution's grant.
const commands = []
const runner = mountTools(ctx, { dir: '.', hands: async () => ({ call: async (op, params) => {
  if (op === 'list') return [entry]
  assert.equal(op, 'run')
  commands.push(params.argv)
  return { exitCode: 0 }
} }) }, { env: {}, callerOf: () => caller, defineTool: null, log: () => {} }).vault
const command = (arg = 'first') => ({ name: 'vault_run', agent: { id: chat }, callId: String(++n), token: Symbol(), arguments: { entry: entry.id, argv: ['fake', arg] } })
const execute = e => runner.definitions.vault_run.execute(e.arguments, e)
const pre = command()
const dispatch = { ...pre, token: Symbol() }
const beforeRun = asks
answer = req => {
  assert.equal(req.toolName, 'vault_run')
  assert.equal(req.agent, dispatch.agent)
  assert.equal(req.callId, dispatch.callId)
  assert.match(req.reason, /fake first/)
  return 'allowed-once'
}
let guards = 0
const guard = await hooks['tools/pre-execute'](pre, () => { guards++; return { kind: 'allow' } })
assert.equal((await execute(dispatch)).status, 'done')
assert.equal(guard.kind, 'allow')
assert.equal(guards, 1)
assert.equal(runner.pending(), 0)
assert.equal((await execute(dispatch)).code, 'invalid_execution')
assert.equal(asks, beforeRun + 1)
assert.deepEqual(commands, [['fake', 'first']])
answer = () => 'rejected'
assert.equal((await execute(command())).code, 'approval_rejected')
assert.equal(asks, beforeRun + 2)
assert.equal((await execute(command('different'))).code, 'approval_rejected')
for (const extra of [{ cwd: '/other' }, { env: { TEST: 'value' } }]) {
  const changed = command()
  Object.assign(changed.arguments, extra)
  assert.equal((await execute(changed)).code, 'approval_rejected')
}
runner.tasks.begin(chat)
assert.equal((await execute(command())).code, 'approval_rejected')
for (const mutate of [a => { a.argv[1] = 'other' }, a => { a.env.TEST = 'other' }, a => { a.cwd = '/other' }]) {
  const changed = command()
  Object.assign(changed.arguments, { env: { TEST: 'value' }, cwd: '/test' })
  answer = async () => { await Promise.resolve(); mutate(changed.arguments); return 'allowed-once' }
  assert.equal((await execute(changed)).code, 'grant_invalidated')
}
const stop = new AbortController()
answer = () => { stop.abort(); return 'allowed-once' }
assert.equal((await execute({ ...command(), signal: stop.signal })).code, 'grant_invalidated')
answer = () => { runner.tasks.revoke(chat); return 'allowed-once' }
assert.equal((await execute(command())).code, 'grant_invalidated')
answer = () => { entry.updatedAt++; return 'allowed-once' }
assert.equal((await execute(command())).code, 'grant_invalidated')
caller.sub = true
const beforeSub = asks
assert.equal((await execute(command())).code, 'own_chat_only')
assert.equal(asks, beforeSub)
assert.equal(commands.length, 1)
console.log('Command dispatch: one card despite distinct tokens; replay, rejection, Stop, rotation and sub-agents blocked.')

// Browser actions must never depend on the hook's execution token.
caller.sub = false
const login = { ...entry, kind: 'login' }
const opened = []
const browserVault = mountTools(ctx, { dir: '.', browser: {
  ownerOpen: async ({ url }) => { opened.push(url); return { origin } },
  status: async () => ({ browserUse: {} }),
  connect: async () => ({ browserUse: 'on' })
}, hands: async () => ({ call: async op => {
  if (op === 'list') return [login]
  assert.equal(op, 'browserSignin')
  opened.push(op)
  return {}
} }) }, { env: {}, callerOf: () => caller, defineTool: null, log: () => {} }).vault
for (const name of ['vault_owner_signin', 'vault_signin']) {
  const makeBrowser = () => ({ name, agent: { id: chat }, callId: String(++n), token: Symbol(), arguments: { url: origin + '/login' } })
  const invoke = e => browserVault.definitions[name].execute(e.arguments, e)
  const initial = opened.length
  const e = makeBrowser()
  const before = asks
  assert.equal(await browserVault.gate(e), null)
  const actual = { ...e, token: Symbol() }
  answer = req => { assert.equal(req.toolName, name); assert.match(req.reason, /api.scaleway.com/); return 'allowed-once' }
  assert.equal((await invoke(actual)).status, 'done')
  assert.equal(asks, before + 1)
  assert.equal(browserVault.pending(), 0)
  assert.equal((await invoke(actual)).code, 'invalid_execution')
  assert.equal((await invoke(makeBrowser())).status, 'done')
  assert.equal(asks, before + 1)
  browserVault.tasks.begin(chat)
  for (const decision of ['rejected', 'cancelled']) {
    answer = () => decision
    assert.equal((await invoke(makeBrowser())).code, 'approval_' + decision)
  }
  const changed = makeBrowser()
  answer = () => { changed.arguments.url += '/other'; return 'allowed-once' }
  assert.equal((await invoke(changed)).code, 'grant_invalidated')
  answer = () => { browserVault.tasks.revoke(chat); return 'allowed-once' }
  assert.equal((await invoke(makeBrowser())).code, 'grant_invalidated')
  const controller = new AbortController()
  answer = () => { controller.abort(); return 'allowed-once' }
  assert.equal((await invoke({ ...makeBrowser(), signal: controller.signal })).code, 'grant_invalidated')
  assert.equal(opened.length, initial + 2)
}
assert.deepEqual(opened, [origin + '/login', origin + '/login', 'browserSignin', 'browserSignin'])
console.log('Both sign-ins: distinct tokens, single card, no replay, no action after cancellation, changed URL, revocation or Stop.')

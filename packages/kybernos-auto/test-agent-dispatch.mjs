import assert from 'node:assert/strict'
import { mkdtempSync, statSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAgentAccessStore } from './agent-access.mjs'
import { creerRoutage, monterRoutesRoutage } from './index.js'
import { createChatRouting } from './chat.mjs'
import { sessionSource } from './session-guard.mjs'
import { browserHeaders, SESSION_SECRET } from './lib-session-test.mjs'

const fixture = t => {
  const home = mkdtempSync(join(tmpdir(), 'kb-model-permissions-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const directory = join(home, 'kybernos')
  const store = createAgentAccessStore(directory)
  return { home, directory, store, file: join(directory, 'agent-access.json') }
}
const grants = { providers: { a: ['desk/editor'] }, models: { 'a/org/one': ['desk/writer'] } }

function accessFixture (t) {
  const { home, store, file } = fixture(t)
  const original = sessionSource.secret
  sessionSource.secret = () => SESSION_SECRET
  t.after(() => { sessionSource.secret = original })
  const routes = new Map()
  const routing = creerRoutage({ home, lecteurLocal: null })
  monterRoutesRoutage({ register: r => routes.set(r.path, r.handler) }, routing, { home })
  const url = '/kybernos-auto/routing/access'
  const call = async (edit, headers = browserHeaders()) => {
    const result = {}
    await routes.get(url)({ url, method: edit ? 'POST' : 'GET', headers, socket: { localPort: 3080 },
      on (ev, cb) { if (ev === 'data') cb(JSON.stringify(edit)); if (ev === 'end') cb() }
    }, { writeHead (s) { result.status = s }, end (body) { result.body = body === 'origin refused' ? body : JSON.parse(body) } })
    return result
  }
  return { call, store, file, chat: routing.chat }
}

test('individual grants bind to a host child, not its name, and cannot widen the parent', async t => {
  const { call, chat } = accessFixture(t)
  const seen = []
  const register = async id => {
    const header = { origin: 'subagent', parentSession: 'parent' }
    const parent = { session: { ownEvents: () => [{ type: 'subagent/catalog', data: { childId: id, name: 'writer' } }] } }
    const agent = { id, session: { id, header }, ctx: { agents: { get: () => parent } } }
    await chat.onPreStep({ agent, messages: [], step: 2 }, async () => ({}))
  }
  const run = async sessionId => {
    const stream = chat.onLlmStream({ sessionId, provider: 'a', model: 'org/one', messages: [] }, async function * () {
      seen.push(sessionId)
      yield { type: 'finish', reason: { kind: 'stop' } }
    })
    for await (const chunk of stream) assert.equal(chunk.type, 'finish')
  }
  await register('child-first')
  await register('child-second')
  const view = (await call()).body
  assert.equal(view.agents.length, 2)
  assert.equal(view.agents[0].name, 'writer')
  assert.ok(!JSON.stringify(view).includes('child-first'))
  const [first, second] = view.agents.map(item => item.id)
  assert.notEqual(first, second)
  const edit = async (selected, scope = 'providers', key = 'a') => call({ scope, key, selected, revision: (await call()).body.revision })
  assert.equal((await edit(['forged'])).status, 400)
  assert.equal((await edit([first, first])).status, 400)
  assert.equal((await edit([first])).status, 200)
  assert.equal((await edit([second], 'models', 'a/org/one')).status, 409)
  assert.equal((await edit([first], 'models', 'a/org/one')).status, 200)
  await run('child-first')
  await assert.rejects(run('child-second'), /access denied/)
  await register('child-new')
  await assert.rejects(run('child-new'), /access denied/)
  assert.equal((await edit([second])).status, 200)
  await assert.rejects(run('child-first'), /access denied/)
  await assert.rejects(run('child-second'), /access denied/)
  assert.deepEqual(seen, ['child-first'])
  const inherit = { scope: 'models', key: 'a/org/one', inherit: true, revision: (await call()).body.revision }
  assert.equal((await call({ ...inherit, scope: 'providers', key: 'a' })).status, 400)
  assert.equal((await call(inherit)).status, 200)
  await run('child-second')
  await assert.rejects(run('child-first'), /access denied/)
  assert.deepEqual(seen, ['child-first', 'child-second'])
})

test('access route authenticates, refuses stale edits, and preserves parent and managed rules', async t => {
  const { call, store, file } = accessFixture(t)
  assert.equal((await call(undefined, {})).status, 401)
  const edit = { scope: 'providers', key: 'a', blocked: true, revision: (await call()).body.revision }
  assert.equal((await call(edit, { ...browserHeaders(), origin: 'https://other.invalid' })).status, 403)
  assert.equal((await call(edit, { origin: 'http://127.0.0.1:3080' })).status, 401)
  assert.equal((await call({ ...edit, key: '__proto__' })).status, 400)
  assert.equal((await call(edit)).body.providers.a, 'blocked')
  assert.equal((await call(edit)).body.code, 'changed')
  edit.revision = (await call()).body.revision
  assert.equal((await call({ ...edit, scope: 'models', key: 'a/org/one', blocked: false })).body.code, 'inherited')
  assert.deepEqual(store.read().providers, { a: [] })
  assert.equal((await call({ ...edit, blocked: false })).status, 200)
  assert.deepEqual(store.read().providers, {})
  store.write(grants)
  const view = (await call()).body
  assert.equal(view.providers.a, 'managed')
  assert.ok(!JSON.stringify(view).includes('desk/'))
  assert.equal((await call({ ...edit, revision: view.revision })).body.code, 'managed')
  assert.deepEqual(store.read(), grants)
  writeFileSync(file, '{')
  assert.equal((await call(edit)).status, 503)
})

test('grants survive reopening and invalid replacements leave the file intact', t => {
  const { directory, store, file } = fixture(t)
  assert.deepEqual(store.read(), { providers: {}, models: {} })
  store.write(grants)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  for (const bad of [null, {}, { ...grants, extra: true }, { ...grants, models: { a: [] } },
    ...['__proto__', 'a/b', 'constructor', '..'].map(key => ({ ...grants, providers: { [key]: [] } })),
    ...[['a/b', 'a/b'], ['a'], ['a/b/c'], 'all', null].map(list => ({ ...grants, providers: { a: list } }))]) {
    assert.throws(() => store.write(bad), TypeError)
  }
  assert.deepEqual(createAgentAccessStore(directory).read(), grants)
})

test('host checks provider, model and revocation immediately before dispatch', async t => {
  const { home, store, file } = fixture(t)
  store.write(grants)
  const { chat, fichiers } = creerRoutage({ home, lecteurLocal: null })
  writeFileSync(fichiers.decisionsFichier, JSON.stringify({ child: { team: 'desk', role: 'writer', routed: false } }))
  let calls = 0
  const dispatch = async (sessionId = 'child') => {
    const stream = chat.onLlmStream({ sessionId, provider: 'a', model: 'org/one', messages: [] }, async function * () {
      calls++
      yield { type: 'finish', reason: { kind: 'stop' } }
    })
    for await (const chunk of stream) assert.equal(chunk.type, 'finish')
  }
  await assert.rejects(dispatch(), /access denied/)
  store.write({ providers: {}, models: { 'a/org/one': [] } })
  await assert.rejects(dispatch(), /access denied/)
  assert.equal(calls, 0)
  store.write({ ...grants, providers: {} })
  // Even a matching display name in the routing journal cannot grant access.
  await assert.rejects(dispatch(), /access denied/)
  store.write({ models: {}, providers: {} })
  await dispatch()
  store.write(grants)
  await assert.rejects(dispatch(), /access denied/)
  writeFileSync(file, '{')
  await assert.rejects(dispatch(), /access denied/)
  await assert.rejects(dispatch('unrecorded'), /access denied/)
  assert.equal(calls, 1)
})

test('pre-step distinguishes owner and unnamed children even without auto routing', async t => {
  const { home, store } = fixture(t)
  store.write(grants)
  const { chat } = creerRoutage({ home, lecteurLocal: null })
  const calls = []
  const run = async (id, header, provider = 'a') => {
    const agent = { id, session: { id, header } }
    await chat.onPreStep({ agent, messages: [], step: 2 }, async () => ({}))
    for await (const chunk of chat.onLlmStream({ sessionId: id, provider, model: 'org/one', messages: [] }, async function * () {
      calls.push(id)
      yield { type: 'finish', reason: { kind: 'stop' } }
    })) assert.equal(chunk.type, 'finish')
  }
  await run('main', { origin: 'user' })
  await assert.rejects(run('anonymous', { origin: 'subagent' }), /access denied/)
  await assert.rejects(run('nested', { delegationDepth: 2 }), /access denied/)
  await assert.rejects(run('manual', { parentSession: 'main' }), /access denied/)
  await run('open', { origin: 'subagent' }, 'b')
  assert.deepEqual(calls, ['main', 'open'])
})

test('a budget failure skips restricted fallbacks and rechecks grants after ranking', async () => {
  const calls = []
  const chain = ['start/chat', 'restricted/chat', 'alternate/private', 'alternate/chat', 'last/chat']
  const decision = { routed: true, task: true, pick: chain[0], chain }
  const policy = { providers: { restricted: [] }, models: { 'alternate/private': [] } }
  const chat = createChatRouting({
    decisions: () => ({ child: decision }), reglagesBruts: () => ({ routingDecider: 'rules' }),
    agentAccess: () => policy, sessionOff: () => false, sains: keys => keys,
    log () {}, note () {}, now: Date.now,
    llm: () => ({
      resolveModelInfo: async () => ({}),
      async * stream ({ provider, model }) {
        calls.push(`${provider}/${model}`)
        if (provider === 'alternate') {
          // A separate edit removes the remaining candidate while this attempt is in flight.
          policy.providers.last = []
          yield { type: 'finish', reason: { kind: 'error', failure: { code: 'SERVER', message: 'Unavailable' } } }
          return
        }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    })
  })
  const failure = { type: 'finish', reason: { kind: 'error', failure: { code: 'INVALID_REQUEST', message: 'Team budget exceeded' } } }
  const chunks = []
  for await (const chunk of chat.onLlmStream({ sessionId: 'child', provider: 'start', model: 'chat', messages: [] }, async function * () { yield failure })) chunks.push(chunk)
  assert.deepEqual(calls, ['alternate/chat'])
  assert.deepEqual(chunks, [failure])
})

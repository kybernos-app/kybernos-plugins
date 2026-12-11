// Agent Team members on their own model: the DSH subagent model selection setting is kept in step with the teams' kyber.yml.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { routesOfKyber, teamRoutes, plan, syncTeamModelRoutes, createSubagentRouteGate, NS } from './team-model-routes.mjs'

let pass = 0
const t = async (name, fn) => { await fn(); pass += 1; console.log('ok - ' + name) }

const KYBER = `id: colis-test
specVersion: 1
roles:
  - id: triager
    provider: kybernos
    model: ling-3.0-flash
    prompt: "Sort it."
  - id: writer
    provider: "ollama-cloud"
    model: 'glm-5.3'
    needs:
      model: not-a-route
  - id: checker
    prompt: "no route"
  - provider: kybernos
    model: ling-3.0-flash
    id: dup
stages:
  - id: triage
    provider: nope
    model: nope
`

/** A settings service like DSH's: describe() serves the namespace, mutate() applies set ops. */
const fakeSettings = (value) => {
  const state = { value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)), mutations: 0 }
  return {
    state,
    describe: () => [{ ns: 'llm-pi-ai', value: {} }, { ns: NS, value: state.value === undefined ? { enabled: false, allowedModels: [] } : state.value }],
    mutate: async (ns, ops) => {
      assert.equal(ns, NS)
      state.mutations += 1
      const v = state.value === undefined ? { enabled: false, allowedModels: [] } : state.value
      for (const op of ops) { assert.equal(op.op, 'set'); v[op.path[0]] = op.value }
      state.value = v
    },
  }
}

const home = () => {
  const h = mkdtempSync(join(tmpdir(), 'kyb-team-routes-'))
  mkdirSync(join(h, 'kybers', 'colis-test'), { recursive: true })
  writeFileSync(join(h, 'kybers', 'colis-test', 'kyber.yml'), KYBER)
  return h
}

await t('reads the role routes of a kyber.yml, not nested or stage keys', async () => {
  assert.deepEqual(routesOfKyber(KYBER), [
    { provider: 'kybernos', model: 'ling-3.0-flash' },
    { provider: 'ollama-cloud', model: 'glm-5.3' },
    { provider: 'kybernos', model: 'ling-3.0-flash' },
  ])
  assert.deepEqual(routesOfKyber('id: x\n'), [])
})

await t('team routes: once each, bad folder names skipped', async () => {
  const h = home()
  mkdirSync(join(h, 'kybers', 'Bad Name'), { recursive: true })
  writeFileSync(join(h, 'kybers', 'Bad Name', 'kyber.yml'), KYBER.replace('glm-5.3', 'other'))
  assert.deepEqual(teamRoutes(h), [{ provider: 'kybernos', model: 'ling-3.0-flash' }, { provider: 'ollama-cloud', model: 'glm-5.3' }])
  rmSync(h, { recursive: true, force: true })
})

await t('setting off (the shipped default): turned on with the team routes, then left alone', async () => {
  const h = home()
  const s = fakeSettings()
  const r = await syncTeamModelRoutes({ settings: s, home: h })
  assert.equal(r.ok, true)
  assert.equal(r.wrote, true)
  assert.equal(s.state.value.enabled, true)
  assert.deepEqual(s.state.value.allowedModels, [{ provider: 'kybernos', model: 'ling-3.0-flash' }, { provider: 'ollama-cloud', model: 'glm-5.3' }])
  const mark = JSON.parse(readFileSync(join(h, 'kybernos', 'team-model-routes.json'), 'utf8'))
  assert.equal(mark.enabledByUs, true)
  assert.equal(mark.added.length, 2)
  const again = await syncTeamModelRoutes({ settings: s, home: h })
  assert.equal(again.wrote, false)
  assert.equal(s.state.mutations, 1)
  rmSync(h, { recursive: true, force: true })
})

await t('the person\'s own routes are kept; only ours that no team names are removed', async () => {
  const h = home()
  const s = fakeSettings({ enabled: true, allowedModels: [{ provider: 'mine', model: 'm1' }] })
  await syncTeamModelRoutes({ settings: s, home: h })
  assert.equal(s.state.value.allowedModels.length, 3)
  // The team drops ollama-cloud/glm-5.3.
  writeFileSync(join(h, 'kybers', 'colis-test', 'kyber.yml'), KYBER.replace('"ollama-cloud"', 'kybernos').replace("'glm-5.3'", 'ling-3.0-flash'))
  await syncTeamModelRoutes({ settings: s, home: h })
  assert.deepEqual(s.state.value.allowedModels, [{ provider: 'mine', model: 'm1' }, { provider: 'kybernos', model: 'ling-3.0-flash' }])
  assert.equal(s.state.value.enabled, true)
  // No team at all: the setting was the person's (on before us): it stays on with their route.
  rmSync(join(h, 'kybers', 'colis-test'), { recursive: true, force: true })
  await syncTeamModelRoutes({ settings: s, home: h })
  assert.deepEqual(s.state.value, { enabled: true, allowedModels: [{ provider: 'mine', model: 'm1' }] })
  rmSync(h, { recursive: true, force: true })
})

await t('turned on here and no team left: turned off again, never on with an empty list', async () => {
  const h = home()
  const s = fakeSettings()
  await syncTeamModelRoutes({ settings: s, home: h })
  rmSync(join(h, 'kybers', 'colis-test'), { recursive: true, force: true })
  await syncTeamModelRoutes({ settings: s, home: h })
  assert.deepEqual(s.state.value, { enabled: false, allowedModels: [] })
  const p = plan({ enabled: true, allowedModels: [] }, { added: [], enabledByUs: false }, [])
  assert.equal(p.enabled, false)
  rmSync(h, { recursive: true, force: true })
})

await t('no settings service or no namespace: nothing written, no throw', async () => {
  const h = home()
  assert.equal((await syncTeamModelRoutes({ settings: undefined, home: h })).ok, false)
  assert.equal((await syncTeamModelRoutes({ settings: { describe: () => [], mutate: async () => { throw new Error('no') } }, home: h })).ok, false)
  assert.equal((await syncTeamModelRoutes({ settings: { describe: () => [{ ns: NS, value: {} }], mutate: async () => { throw new Error('refused') } }, home: h })).reason, 'refused')
  assert.equal(existsSync(join(h, 'kybernos', 'team-model-routes.json')), false)
  rmSync(h, { recursive: true, force: true })
})

await t('gate: a subagent call naming a team route edited since boot is authorized before it runs', async () => {
  const h = home()
  const s = fakeSettings()
  await syncTeamModelRoutes({ settings: s, home: h })
  writeFileSync(join(h, 'kybers', 'colis-test', 'kyber.yml'), KYBER.replace("'glm-5.3'", 'glm-6'))
  const gate = createSubagentRouteGate({ settings: () => s, home: () => h })
  let passed = 0
  await gate({ name: 'subagent', arguments: { provider: 'ollama-cloud', model: 'glm-6', prompt: 'x' }, agent: { model: { current: () => ({ provider: 'kybernos', model: 'lead' }) } } }, async () => { passed += 1 })
  assert.equal(passed, 1)
  assert.ok(s.state.value.allowedModels.some((r) => r.provider === 'ollama-cloud' && r.model === 'glm-6'))
  assert.ok(!s.state.value.allowedModels.some((r) => r.model === 'glm-5.3'))
  rmSync(h, { recursive: true, force: true })
})

await t('gate: setting on, the caller passes its own model: still works; a stranger route is left to DSH', async () => {
  const h = home()
  const s = fakeSettings()
  await syncTeamModelRoutes({ settings: s, home: h })
  const gate = createSubagentRouteGate({ settings: () => s, home: () => h })
  const agent = { model: { current: () => ({ provider: 'kybernos', model: 'chat-model' }) } }
  await gate({ name: 'subagent', arguments: { provider: 'kybernos', model: 'chat-model' }, agent }, async () => {})
  assert.ok(s.state.value.allowedModels.some((r) => r.model === 'chat-model'))
  await gate({ name: 'subagent', arguments: { provider: 'evil', model: 'x' }, agent }, async () => {})
  assert.ok(!s.state.value.allowedModels.some((r) => r.provider === 'evil'))
  // Other tools and a call with no route pass untouched.
  const before = s.state.mutations
  await gate({ name: 'read', arguments: { provider: 'a', model: 'b' } }, async () => {})
  await gate({ name: 'subagent', arguments: { prompt: 'x' }, agent }, async () => {})
  assert.equal(s.state.mutations, before)
  // A broken settings service never blocks the call.
  let ran = false
  await createSubagentRouteGate({ settings: () => { throw new Error('x') }, home: () => h })({ name: 'subagent', arguments: { provider: 'kybernos', model: 'ling-3.0-flash' } }, async () => { ran = true })
  assert.equal(ran, true)
  rmSync(h, { recursive: true, force: true })
})

console.log('test-team-model-routes: ' + pass + ' passed')

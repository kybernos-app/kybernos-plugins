// Team coordinator, replacement route authorization and the AI Agent / Team screen controls.
// node packages/kybernos-plugin/test-agent-coordination.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTeamsSeam } from './agent-teams-host.mjs'
import { NS, routesOfKyber, syncTeamModelRoutes } from './team-model-routes.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const read = (relative) => readFileSync(join(root, relative), 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'kb-agent-coordination-'))

try {
  // ── `fallback` is authorized exactly like the primary role route ────────────
  const KYBER = `id: shop
roles:
  - id: writer
    provider: kybernos
    model: ling-3.0-flash
    fallback: ollama-cloud/glm-5.3
  - id: checker
    provider: "anthropic"
    model: claude-sonnet
    fallback: claude-haiku
  - id: same
    provider: p
    model: m
    fallback: p/m
  - id: bad
    provider: p
    model: m
    fallback: "bad model"
`
  assert.deepEqual(routesOfKyber(KYBER), [
    { provider: 'kybernos', model: 'ling-3.0-flash' },
    { provider: 'ollama-cloud', model: 'glm-5.3' },
    { provider: 'anthropic', model: 'claude-sonnet' },
    { provider: 'anthropic', model: 'claude-haiku' },
    { provider: 'p', model: 'm' },
    { provider: 'p', model: 'm' },
  ], 'fallback routes are added, bare on the role provider; same, malformed and nested keys are ignored')

  const home = join(dir, 'home')
  mkdirSync(join(home, 'kybers', 'shop'), { recursive: true })
  writeFileSync(join(home, 'kybers', 'shop', 'kyber.yml'), KYBER)
  const state = { value: { enabled: false, allowedModels: [] } }
  const settings = {
    describe: () => [{ ns: NS, value: state.value }],
    mutate: async (ns, ops) => { assert.equal(ns, NS); for (const op of ops) state.value[op.path[0]] = op.value },
  }
  const synced = await syncTeamModelRoutes({ settings, home })
  assert.equal(synced.ok, true)
  assert.deepEqual(state.value.allowedModels.map((r) => r.provider + '/' + r.model), [
    'kybernos/ling-3.0-flash', 'ollama-cloud/glm-5.3', 'anthropic/claude-sonnet', 'anthropic/claude-haiku', 'p/m',
  ], 'the setting receives the declared primary and replacement routes only')
  assert.ok(!state.value.allowedModels.some((r) => r.model === 'bad model'), 'a malformed replacement is never authorized')

  writeFileSync(join(home, 'kybers', 'shop', 'kyber.yml'), KYBER.replace('    fallback: ollama-cloud/glm-5.3\n', ''))
  await syncTeamModelRoutes({ settings, home })
  assert.ok(!state.value.allowedModels.some((r) => r.model === 'glm-5.3'), 'a removed replacement loses its authorization')
  assert.ok(state.value.allowedModels.some((r) => r.model === 'claude-haiku'), 'another team role keeps its own fallback')
  console.log('ok - replacement routes go through the team route setting, not around it')

  // ── the Team host seam exposes the chosen coordinator ────────────────────────
  const tRoot = join(dir, 'teams')
  mkdirSync(join(tRoot, 'shop'), { recursive: true })
  writeFileSync(join(tRoot, 'shop', 'kyber.yml'), 'id: shop\nmission: Sell\n')
  writeFileSync(join(tRoot, '.kyber-ui.json'), JSON.stringify({ shop: { name: 'Shop', coordinator: 'writer' } }))
  const parse = () => ({ id: 'shop', mission: 'Sell', topology: 'pipeline', skills: [], roles: [{ id: 'boss', kind: 'lead' }, { id: 'writer', kind: 'writer' }], stages: [] })
  let now = 0
  const seam = createTeamsSeam({ roots: () => [tRoot], parse, now: () => now })
  assert.equal(seam.resolve('shop').coordinator, 'writer')
  assert.deepEqual(seam.list()[0].roles, ['boss', 'writer'], 'the list keeps its shape')
  writeFileSync(join(tRoot, '.kyber-ui.json'), JSON.stringify({ shop: { name: 'Shop' } }))
  now += 5000
  assert.equal(seam.resolve('shop').coordinator, null, 'no chosen coordinator reads as null; the runtime falls back to the lead role')
  console.log('ok - host seam carries the coordinator chosen on the Team page')

  // ── host saveUi keeps, clears and validates the coordinator without clobbering ──
  {
    const host = read('packages/kybernos-plugin/index.js')
    assert.match(host, /k\.ui = \{[^\n]*coordinator: typeof u\.coordinator === 'string' \? u\.coordinator : null/, 'the profile rereads the coordinator after a save')
    const start = host.indexOf('    const saveUi = async (args) => {')
    const end = host.indexOf('    // H-10 :', start)
    assert.ok(start > 0 && end > start, 'saveUi is found')
    const files = new Map()
    const fsp = {
      resolve: async (p) => p,
      readText: async (p) => { if (!files.has(p)) throw new Error('missing'); return files.get(p) },
      writeText: async (p, text) => { files.set(p, text) },
    }
    const writeTextScoped = async (base, p, text) => { files.set(p, text) }
    const joinPath = (...p) => p.join('/')
    const saveUi = new Function('fs', 'rootsFor', 'joinPath', 'writeTextScoped', 'cleanWorkflowList', 'kbStartersSanitize', 'kbRoleNamesRead', 'errText', 'str',
      host.slice(start, end) + '\nreturn saveUi')(
      fsp, async () => [{ id: 'installed', path: '/roots/installed' }], joinPath, writeTextScoped,
      () => ({ ok: true, workflows: [] }), () => ({ list: [] }), (x) => x || {}, (e) => String(e?.message ?? e), (v) => (typeof v === 'string' ? v : null),
    )
    const uiPath = '/roots/installed/.kyber-ui.json'
    assert.deepEqual(await saveUi({ rootId: 'installed', kyberId: 'shop', name: 'Shop', coordinator: 'writer' }), { ok: true, path: uiPath })
    let saved = JSON.parse(files.get(uiPath))
    assert.equal(saved.shop.coordinator, 'writer')
    assert.equal(saved.shop.name, 'Shop')
    assert.deepEqual(await saveUi({ rootId: 'installed', kyberId: 'shop', name: 'Shop 2' }), { ok: true, path: uiPath })
    saved = JSON.parse(files.get(uiPath))
    assert.equal(saved.shop.coordinator, 'writer', 'a later ui-save without coordinator keeps it')
    assert.deepEqual(await saveUi({ rootId: 'installed', kyberId: 'shop', name: 'Shop 2', coordinator: '' }), { ok: true, path: uiPath })
    saved = JSON.parse(files.get(uiPath))
    assert.equal(saved.shop.coordinator, null, 'an empty coordinator clears it')
    assert.deepEqual(await saveUi({ rootId: 'unknown', kyberId: 'shop', name: 'Shop' }), { ok: false, error: 'unknown root' })
    files.clear()
    await saveUi({ rootId: 'installed', kyberId: 'shop', name: '', coordinator: 'writer' })
    assert.equal(JSON.parse(files.get(uiPath)).shop.coordinator, 'writer', 'a coordinator alone makes a non-empty ui entry')
    // A team with only a coordinator is not an empty ui entry; clearing it removes the empty entry.
    files.clear()
    await saveUi({ rootId: 'installed', kyberId: 'shop', name: 'Shop', coordinator: 'writer' })
    await saveUi({ rootId: 'installed', kyberId: 'shop', name: '', coordinator: '' })
    assert.deepEqual(JSON.parse(files.get(uiPath)), {}, 'no empty ui entry is left behind once everything is cleared')
  }
  console.log('ok - host saveUi persists, preserves and clears the coordinator')

  // ── the real screens expose both controls in EN and FR, with safe writes ──
  {
    const pages = read('packages/kybernos-db/screens/agents-pages.js')
    for (const part of [
      'data-ae="fallback"', 'Modèle de secours', 'Fallback', 'Choisis un autre modèle que le modèle principal.',
      'Pick a model other than the main one.', "provider ? provider + '/' + model : model",
      'data-ae="coordinator"', 'Coordinateur d’équipe', 'Team coordinator',
      'Coordinateur enregistré.', 'Coordinator saved.', "agHost('save', { key: r.t.key, coordinator: v || '' })",
    ]) assert.ok(pages.includes(part), 'agents-pages.js: ' + part)
    const connect = read('sources/kybernos-plugin-client/10-agent-connect.js')
    for (const part of ['coordinator: typeof ui.coordinator', 'unknown coordinator', 'coordinator: v.coordinator']) assert.ok(connect.includes(part), '10-agent-connect.js: ' + part)
    const built = read('packages/kybernos-plugin/client.js')
    for (const part of ['coordinator: typeof ui.coordinator', 'unknown coordinator']) assert.ok(built.includes(part), 'client.js was rebuilt from sources: ' + part)
    const record = read('sources/kybernos-plugin-client/10a-agent-record.js')
    for (const part of ['fallbackProvider', 'backupAt']) assert.ok(record.includes(part), '10a-agent-record.js: ' + part)
  }
  console.log('ok - AI Agent fallback and Team coordinator controls are present in both languages and wired')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log('agent coordination: all ok')

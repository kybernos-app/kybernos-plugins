// kybernos-call: setups (2026-12-06). The model (call-setups.mjs), what the store keeps of it and lays over the settings a call
// reads, what the page is sent (call-admin.mjs), and the Calls page that draws it (client.js, in a fake browser). No DSH, no network.
//
//   node packages/kybernos-call/test-setups.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createAdmin } from './call-admin.mjs'
import { LEGACY_SETUP_ID, MANAGED_SETUPS, applySetup, blockChoices, channelsOf, checkSetup, costOf, legacySetup, modeOf } from './call-setups.mjs'
import { createStore, effectiveAgent, settingsForAgent } from './call-store.mjs'
import { providerById } from './providers.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const plain = (x) => JSON.parse(JSON.stringify(x))
const voiceOf = (v) => (v !== null && typeof v === 'object' && typeof v.engine === 'string' && typeof v.voice === 'string' ? { engine: v.engine, voice: v.voice, lang: String(v.lang || '') } : null)
const stagesSetup = (over = {}) => Object.assign({ id: 's-test1', name: 'Test', blocks: { listen: 'groq', think: 'session', speak: 'edge', face: 'none' }, line: ['livekit'], voice: null }, over)
const freshHome = (settings) => {
  const home = mkdtempSync(join(tmpdir(), 'kybernos-call-setups-'))
  if (settings !== undefined) { mkdirSync(join(home, 'kybernos/kybernos-call'), { recursive: true }); writeFileSync(join(home, 'kybernos/kybernos-call/settings.json'), JSON.stringify(settings)) }
  return home
}

console.log('kybernos-call setups: the model')
{
  assert.deepEqual(MANAGED_SETUPS.map((s) => [s.id, s.managed, s.price]), [['kybernos-voice', true, null], ['kybernos-video', true, null]])
  for (const s of MANAGED_SETUPS) {
    assert.equal(modeOf(s), 'agent', s.id)
    for (const id of Object.values(s.blocks).concat(s.line)) assert.ok(providerById(id) !== null && (id === 'none' || ['server'].includes(providerById(id).source) || id === 'kybernos'), s.id + ': ' + id + ' is a Kybernos block')
    assert.equal(costOf(s), null, 'no price is made up: a Kybernos setup has one only when the catalogue gives it')
  }
  ok('two Kybernos setups, every block the Kybernos agent\'s, no price until Kybernos gives one')

  assert.equal(modeOf(stagesSetup()), 'stages')
  assert.equal(modeOf(stagesSetup({ blocks: { listen: 'kybernos-listen', think: 'session', speak: 'edge', face: 'none' } })), 'mixed')
  assert.equal(blockChoices('speak').includes('elevenlabs'), false, 'the clone provider speaks cloned voices of a chain: it is not a block')
  assert.deepEqual(blockChoices('line'), ['livekit', 'kybernos-web', 'kybernos-phone'])
  ok('a setup calls by the Kybernos agent, by stages, or not at all (mixed); the clone provider is not a block')

  assert.deepEqual(checkSetup(stagesSetup(), voiceOf).setup, stagesSetup())
  for (const [bad, why] of [[stagesSetup({ id: 'nope' }), /id/], [stagesSetup({ name: '' }), /name/], [stagesSetup({ blocks: { listen: 'deepgram', think: 'session', speak: 'edge', face: 'none' } }), /blocks.listen/],
    [stagesSetup({ blocks: { listen: 'groq', think: 'session', speak: 'elevenlabs', face: 'none' } }), /blocks.speak/], [stagesSetup({ line: [] }), /line/], [stagesSetup({ line: ['telnyx'] }), /line/], [stagesSetup({ voice: 'x' }), /voice/]]) {
    assert.match(checkSetup(bad, voiceOf).why, why, JSON.stringify(bad))
  }
  assert.deepEqual(checkSetup(stagesSetup({ line: ['livekit', 'livekit'] }), voiceOf).setup.line, ['livekit'])
  ok('a setup of the person\'s own is checked block by block: an unknown or planned provider, an empty line, a bad voice are refused')

  const live = channelsOf(stagesSetup(), {})
  assert.deepEqual(Object.keys(live), ['live', 'web', 'widget', 'phone', 'whatsapp', 'telegram'])
  assert.equal(live.live.state, 'ok')
  assert.equal(live.web.state, 'warn')
  assert.match(live.web.text.en, /runs on this computer/)
  assert.equal(live.phone.state, 'no')
  assert.match(live.phone.text.en, /goes through the Kybernos agent/)
  assert.equal(live.telegram.state, 'no')
  const missing = channelsOf(stagesSetup(), { ready: (id) => id !== 'groq' })
  assert.equal(missing.live.state, 'warn')
  assert.match(missing.live.text.en, /Key missing: Groq Whisper/)
  const kyb = MANAGED_SETUPS[1]
  assert.deepEqual(Object.values(channelsOf(kyb, { signedIn: true })).map((c) => c.state), ['ok', 'ok', 'ok', 'ok', 'ok', 'no'])
  assert.match(channelsOf(kyb, { signedIn: false }).phone.text.en, /Sign in to Kybernos/)
  const webOnly = Object.assign({}, kyb, { line: ['kybernos-web'] })
  assert.equal(channelsOf(webOnly, {}).phone.fix, 'kybernos-phone', 'a missing transport is offered as a fix')
  assert.equal(channelsOf(stagesSetup({ line: ['kybernos-web'] }), {}).web.fix, 'livekit')
  assert.match(channelsOf(stagesSetup({ blocks: { listen: 'groq', think: 'session', speak: 'edge', face: 'kybernos' } }), {}).live.text.en, /voice only/)
  assert.match(channelsOf(stagesSetup({ blocks: { listen: 'groq', think: 'session', speak: 'edge', face: 'liveavatar' } }), { livekitHost: 'lk.my-office.lan' }).live.text.en, /LiveKit Cloud/)
  assert.equal(channelsOf(stagesSetup({ blocks: { listen: 'kybernos-listen', think: 'session', speak: 'edge', face: 'none' } }), {}).live.state, 'no')
  ok('the channels are worked out from the blocks, each with its reason: keys, sign-in, this computer, a face that cannot go, a transport to add')

  const base = { language: 'fr', use: { listen: 'groq', face: 'kybernos', agent: 'cartesia' }, defaultVoice: null, providers: {} }
  const applied = applySetup(base, stagesSetup({ blocks: { listen: 'app-dictation', think: 'session', speak: 'piper', face: 'none' }, voice: { engine: 'piper', voice: 'fr_FR-siwis', lang: 'fr' } }))
  assert.deepEqual(applied.use, { listen: 'app-dictation', face: 'none', agent: 'stages' })
  assert.deepEqual(applied.defaultVoice, { engine: 'piper', voice: 'fr_FR-siwis', lang: 'fr' })
  assert.equal(applied.language, 'fr')
  assert.equal(applySetup(base, stagesSetup({ blocks: { listen: 'groq', think: 'session', speak: 'say', face: 'none' }, voice: { engine: 'piper', voice: 'x', lang: '' } })).defaultVoice, null, 'a voice of another engine is not used')
  assert.deepEqual(applySetup(Object.assign({}, base, { use: { listen: 'models-asr', face: 'none', agent: 'stages' } }), kyb).use, { listen: 'models-asr', face: 'kybernos', agent: 'cartesia' })
  ok('a setup is laid over the fields a call already reads: the way of calling, the face, and for a chain the listening provider and the voice')
}

console.log('kybernos-call setups: the store')
{
  // A working chain from before setups: LiveKit + Groq + Piper.
  const before = { use: { listen: 'groq', face: 'none', agent: 'stages' }, defaultVoice: { engine: 'piper', voice: 'fr_FR-siwis-medium', lang: 'fr' } }
  const home = freshHome(before)
  const store = createStore({ dshHome: async () => home })
  let s = await store.readSettings()
  assert.deepEqual(plain(s.setups), [{ id: LEGACY_SETUP_ID, name: 'Ma chaîne', blocks: { listen: 'groq', think: 'session', speak: 'piper', face: 'none' }, line: ['livekit'], voice: before.defaultVoice }])
  assert.equal(s.defaultSetup, LEGACY_SETUP_ID)
  assert.deepEqual(s.use, before.use)
  assert.deepEqual(s.defaultVoice, before.defaultVoice)
  await store.writeSettings({ silenceMinutes: 7 })
  const disk = JSON.parse(readFileSync(join(home, 'kybernos/kybernos-call/settings.json'), 'utf8'))
  assert.equal('setups' in disk || 'defaultSetup' in disk, false, 'nothing about setups is written until the person saves one')
  assert.deepEqual(legacySetup(Object.assign({}, s, { use: { listen: 'kybernos-listen', face: 'kybernos', agent: 'stages' } })).blocks, { listen: 'groq', think: 'session', speak: 'piper', face: 'none' })
  ok('settings from before setups show their working chain as the first setup and its default; a call reads exactly what it read before')

  const fresh = createStore({ dshHome: async () => freshHome() })
  assert.equal((await fresh.readSettings()).defaultSetup, 'kybernos-video', 'a new install calls with the Kybernos agent and its face, as before setups')

  let r = await store.writeSettings({ setups: [stagesSetup({ id: LEGACY_SETUP_ID, name: 'Ma chaîne', blocks: { listen: 'groq', think: 'session', speak: 'edge', face: 'none' }, voice: { engine: 'edge', voice: 'fr-FR-DeniseNeural', lang: 'fr' } })] })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(r.settings.defaultSetup, LEGACY_SETUP_ID)
  assert.deepEqual(r.settings.defaultVoice, { engine: 'edge', voice: 'fr-FR-DeniseNeural', lang: 'fr' }, 'the saved default setup decides the voice now')
  r = await store.writeSettings({ defaultVoice: null })
  assert.equal(r.ok, false)
  assert.match(r.refused.defaultVoice, /default setup/)
  assert.equal((await store.writeSettings({ use: { listen: 'groq' } })).ok, false)
  ok('once a setup is saved the default setup decides the chain; a write of the old fields is refused, not silently undone')

  r = await store.writeSettings({ agents: { kaby: { setup: 'kybernos-voice', callMode: null, face: null } } })
  assert.equal(r.ok, true)
  assert.deepEqual(effectiveAgent(r.settings, 'kaby'), { setup: 'kybernos-voice', language: 'auto', callMode: 'cartesia', face: 'none', faceQuality: 'smooth' })
  assert.deepEqual(effectiveAgent(r.settings, 'spokesperson').setup, LEGACY_SETUP_ID)
  const kaby = settingsForAgent(r.settings, 'kaby')
  assert.deepEqual(kaby.use, { listen: 'groq', face: 'none', agent: 'cartesia' })
  const other = settingsForAgent(r.settings, 'spokesperson')
  assert.deepEqual(other.use, { listen: 'groq', face: 'none', agent: 'stages' })
  r = await store.writeSettings({ agents: { kaby: { callMode: 'stages' } } })
  assert.equal(effectiveAgent(r.settings, 'kaby').callMode, 'stages', 'what the agent set for itself still wins over its setup')
  assert.equal((await store.writeSettings({ agents: { kaby: { setup: 'not a setup' } } })).ok, false)
  ok('an agent linked to a setup calls with it; the others follow the default; what an agent set for itself still wins')

  r = await store.writeSettings({ setups: [stagesSetup({ id: 's-other' })] })
  assert.equal(r.ok, true)
  assert.equal(r.settings.defaultSetup, 's-other', 'a default setup that is gone falls back to one that is there')
  assert.equal((await store.writeSettings({ setups: [stagesSetup(), stagesSetup()] })).ok, false, 'two setups cannot share an id')
  assert.equal((await store.writeSettings({ setups: Array.from({ length: 25 }, (_, i) => stagesSetup({ id: 's-n' + i })) })).ok, false)
  assert.equal((await store.writeSettings({ defaultSetup: 'kybernos-video' })).settings.use.agent, 'cartesia')
  ok('the list is written whole and checked whole; a deleted default falls back; a Kybernos setup can be the default')

  const admin = createAdmin({ store, services: {}, call: { agentSignedIn: () => false } })
  const all = await admin.everything()
  assert.deepEqual(all.setups.map((x) => [x.id, x.managed, x.mode]), [['kybernos-voice', true, 'agent'], ['kybernos-video', true, 'agent'], ['s-other', false, 'stages']])
  assert.equal(all.setups[0].cost, null)
  assert.equal(typeof all.setups[2].cost, 'number')
  assert.match(all.setups[0].channels.phone.text.en, /Sign in to Kybernos/)
  assert.deepEqual(all.channels.map((c) => c.id), ['live', 'web', 'widget', 'phone', 'whatsapp', 'telegram'])
  assert.equal(all.effective.kaby.setup, 'kybernos-voice')
  assert.equal(all.providers.find((p) => p.id === 'kybernos-agent').ready, false, 'a Kybernos block is ready when the person is signed in')
  assert.equal('presets' in all, false)
  ok('the page gets every setup with its way of calling, channels and estimate, and what each known agent really uses')
}

console.log('kybernos-call setups: the Calls page')
{
  const source = readFileSync(join(here, 'client.js'), 'utf8')
  const makeEnv = () => {
    const loaded = []
    const win = { __KB_LANG_RESOLVE__: () => 'en', __ModuleLoader__: { load: (def) => { loaded.push(def) } }, addEventListener: () => {}, removeEventListener: () => {}, confirm: () => true, localStorage: { getItem: () => null, setItem: () => {} } }
    const doc = { documentElement: { lang: 'en' }, body: {}, head: { appendChild: () => {} }, createElement: (tag) => ({ tag, setAttribute () {}, remove () {} }) }
    const React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.length === 1 ? children[0] : children }), useReducer: () => [0, () => {}], useEffect: () => {}, useState: (init) => [init, () => {}], useRef: () => ({ current: null }) }
    const ctx = vm.createContext({ window: win, document: doc, fetch: async () => ({ json: async () => null }), console, setInterval, clearInterval, setTimeout, clearTimeout, setImmediate, Date, Promise, String, Number, Math, JSON, Object, Array, Set, Map, Error, Intl, undefined })
    vm.runInContext(source, ctx)
    return loaded[0].factory((name) => { if (name === 'react') return React; throw new Error('no ' + name) }).__test
  }
  const find = (node, pred) => {
    if (node === null || node === undefined || typeof node !== 'object') return null
    if (Array.isArray(node)) { for (const k of node) { const f = find(k, pred); if (f !== null) return f } return null }
    if (node.props !== undefined && pred(node.props, node) === true) return node
    return find(node.children, pred)
  }
  const findAll = (node, pred, out = []) => {
    if (node === null || node === undefined || typeof node !== 'object') return out
    if (Array.isArray(node)) { for (const k of node) findAll(k, pred, out); return out }
    if (node.props !== undefined && pred(node.props) === true) out.push(node)
    return findAll(node.children, pred, out)
  }
  const t = makeEnv()
  const home = freshHome({ use: { listen: 'groq', face: 'none', agent: 'stages' }, defaultVoice: { engine: 'piper', voice: 'fr_FR-siwis-medium', lang: 'fr' } })
  const store = createStore({ dshHome: async () => home })
  const data = plain(await createAdmin({ store, services: {}, call: { agentSignedIn: () => true } }).everything())
  const saves = []
  const said = []
  const calls = { data, voices: { engines: [{ id: 'piper', ready: true, voices: [{ id: 'fr_FR-siwis-medium', lang: 'fr' }] }] }, models: [], busy: false, save: async (p) => { saves.push(plain(p)); return true }, say: (bad, text) => said.push(text), setNotice: () => {} }

  const page = t.Setups({ calls })
  assert.deepEqual(findAll(page, (p) => typeof p['data-act'] === 'string' && /^setup-(kybernos|s-)/.test(p['data-act'])).map((n) => n.props['data-act']), ['setup-kybernos-voice', 'setup-kybernos-video', 'setup-s-mine'])
  const detail = find(page, (p, n) => n.type === t.SetupDetail)
  assert.equal(detail.props.setup.id, 's-mine', 'the page opens on the default setup')
  assert.equal(find(page, (p) => p['data-field'] === 'callMode'), null, 'no « call mode » choice: a setup is the way of calling')
  ok('the page lists the Kybernos setups, then the person\'s own, and opens the default one')

  await detail.props.onDuplicate()
  const dup = saves.pop().setups
  assert.equal(dup.length, 2)
  assert.match(dup[1].id, /^s-[a-z0-9]+$/)
  assert.equal(dup[1].name, 'Ma chaîne (copy)')
  const kybDetail = find(t.Setups({ calls: Object.assign({}, calls, { data: Object.assign({}, data, { settings: Object.assign({}, data.settings, { defaultSetup: 'kybernos-video' }) }) }) }), (p, n) => n.type === t.SetupDetail)
  await kybDetail.props.onDuplicate()
  const fromK = saves.pop().setups[1]
  assert.equal(fromK.from, 'kybernos-video')
  assert.deepEqual(fromK.blocks, { listen: 'kybernos-listen', think: 'kybernos-agent', speak: 'kybernos-voice', face: 'kybernos' })
  await detail.props.onLink('kaby', 's-mine')
  assert.deepEqual(saves.pop(), { agents: { kaby: { setup: 's-mine', callMode: null, face: null } } })
  ok('duplicating keeps the blocks (a Kybernos one remembers where it came from); linking an agent hands the way of calling to the setup')

  const managed = t.SetupDetail(Object.assign({}, kybDetail.props))
  const picks = findAll(managed, (p) => typeof p['data-act'] === 'string' && p['data-act'].startsWith('pick-'))
  assert.ok(picks.length >= 5 && picks.every((n) => n.props['aria-disabled'] === 'true'))
  picks[0].props.onClick()
  assert.match(said.pop(), /duplicate this setup/)
  assert.equal(find(managed, (p) => p['data-act'] === 'setup-delete'), null)
  assert.match(JSON.stringify(find(managed, (p) => p['data-act'] === 'setup-duplicate')), /Duplicate to customise/)
  assert.match(JSON.stringify(find(managed, (p) => p['data-kb'] === 'kybernos-call-setup-bill')), /Billed by Kybernos per minute/)
  assert.doesNotMatch(JSON.stringify(find(managed, (p) => p['data-kb'] === 'kybernos-call-setup-bill')), /\d ¢|\$\d/, 'no price is shown when Kybernos gives none')
  ok('a Kybernos setup is locked (a click says to duplicate it), cannot be deleted, and shows no made-up price')

  const own = t.SetupDetail(Object.assign({}, detail.props))
  const chans = findAll(own, (p) => typeof p['data-channel'] === 'string')
  assert.deepEqual(chans.map((n) => [n.props['data-channel'], n.props['data-state']]), [['live', 'warn'], ['web', 'warn'], ['widget', 'warn'], ['phone', 'no'], ['whatsapp', 'no'], ['telegram', 'no']])
  assert.match(JSON.stringify(chans[0]), /Key missing/)
  assert.ok(find(own, (p) => p['data-kb'] === 'kybernos-call-cost') !== null)
  const voice = find(own, (p) => p['data-field'] === 'setup-voice')
  assert.equal(voice.props.value, 'fr_FR-siwis-medium')
  voice.props.onChange({ target: { value: '' } })
  assert.equal(saves.pop().setups[0].voice, null)
  ok('the person\'s own setup shows its channels with their reasons, its estimate, and its voice on the Speak engine')

  const picker = t.BlockPicker({ calls, setup: data.setups.find((x) => x.id === 's-mine'), target: 'speak', onSave: (n) => saves.push({ one: plain(n) }), onClose: () => {} })
  const rows = findAll(picker, (p) => typeof p['data-pick'] === 'string').map((n) => n.props['data-pick'])
  assert.ok(rows.includes('piper') && rows.includes('kybernos-voice') && !rows.includes('elevenlabs'))
  find(picker, (p) => p['data-pick'] === 'edge').props.onDoubleClick()
  const picked = saves.pop().one
  assert.equal(picked.blocks.speak, 'edge')
  assert.equal(picked.voice, null, 'a voice of another engine is dropped with its block')
  const linePicker = t.BlockPicker({ calls, setup: data.setups.find((x) => x.id === 's-mine'), target: 'line:+', onSave: (n) => saves.push({ one: plain(n) }), onClose: () => {} })
  find(linePicker, (p) => p['data-pick'] === 'kybernos-phone').props.onDoubleClick()
  assert.deepEqual(saves.pop().one.line, ['livekit', 'kybernos-phone'])
  ok('the block picker lists every block of the slot (the clone provider is not one) and a choice is saved into the setup')

  const opts = t.CallOptions({ calls })
  for (const f of ['silenceMinutes', 'maxMinutes', 'faceWaitSeconds', 'sounds']) assert.ok(find(opts, (p) => p['data-field'] === f) !== null, f)
  assert.ok(find(own, (p, n) => n.type === t.CallOptions) !== null, 'the call options sit at the bottom of a setup')
  assert.ok(find(picker, (p, n) => n.props.provider !== undefined && n.props.provider.id === 'elevenlabs') !== null, 'cloned voices are set up in the Speak block')
  assert.equal(find(linePicker, (p, n) => n.props.provider !== undefined && n.props.provider.id === 'elevenlabs'), null, 'and only there')
  ok('nothing of the old « Shared settings » is lost: sounds, limits and the face wait at the bottom of a setup, cloned voices in the Speak block')

  // Every key in one place (2026-12-07): Settings › AI Providers and Models › Your keys. A block says whether its key is there and links to it.
  const prov = (id) => data.providers.find((p) => p.id === id)
  const groqBlock = t.ProviderForm({ provider: prov('groq'), calls, compact: true })
  assert.equal(find(groqBlock, (p) => p['data-field'] === 'GROQ_API_KEY'), null, 'no key field in a block')
  assert.ok(find(groqBlock, (p) => p['data-field'] === 'model') !== null, 'the block keeps its own settings')
  assert.match(JSON.stringify(find(groqBlock, (p) => p['data-kb'] === 'kybernos-call-keyline')), /No key yet.*Add it in Your keys/)
  assert.ok(find(groqBlock, (p) => p['data-act'] === 'open-keys') !== null)
  const groqKeys = t.ProviderForm({ provider: prov('groq'), calls, compact: true, mode: 'keys' })
  assert.ok(find(groqKeys, (p) => p['data-field'] === 'GROQ_API_KEY') !== null, 'the key is on the Your keys tab')
  assert.equal(find(groqKeys, (p) => p['data-field'] === 'model'), null, 'and only the key')
  const lkKeys = t.ProviderForm({ provider: prov('livekit'), calls, compact: true, mode: 'keys' })
  assert.deepEqual(findAll(lkKeys, (p) => typeof p['data-field'] === 'string').map((n) => n.props['data-field']), ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'])
  const faceBlock = t.ProviderForm({ provider: prov('liveavatar'), calls, compact: true })
  assert.ok(find(faceBlock, (p) => p['data-field'] === 'LIVEAVATAR_AVATAR_ID') !== null, 'the face picked stays a block choice')
  assert.equal(find(faceBlock, (p) => p['data-field'] === 'LIVEAVATAR_API_KEY'), null)
  ok('keys live on the Your keys tab only; a block keeps its settings and says whether its key is there')
}

{
  // The usage strip: calls counted day by day (local dates), with their setup, 30 days kept, anything malformed dropped.
  const uhome = mkdtempSync(join(tmpdir(), 'kybernos-call-usage-'))
  let day = new Date(2026, 11, 6, 10)
  const us = createStore({ dshHome: async () => uhome, today: () => day })
  assert.deepEqual(await us.readUsage(), { days: {} })
  assert.equal(await us.recordCall('s-mine'), true)
  await us.recordCall('kybernos-video')
  await us.recordCall(null)
  assert.deepEqual((await us.readUsage()).days['2026-12-06'], { calls: 3, setups: { 's-mine': 1, 'kybernos-video': 1 } })
  day = new Date(2027, 0, 20, 10)
  await us.recordCall('../x')
  assert.deepEqual(Object.keys((await us.readUsage()).days), ['2027-01-20'], 'a day older than 30 days is dropped')
  assert.deepEqual((await us.readUsage()).days['2027-01-20'].setups, {}, 'a setup id that is not one is not kept')
  // The admin counts a call under the setup the agent really uses, and the page gets the counts.
  const adm = createAdmin({ store: us, services: {}, call: { agentSignedIn: () => false } })
  await adm.recordCall('kaby')
  assert.equal((await us.readUsage()).days['2027-01-20'].calls, 2)
  assert.deepEqual((await adm.everything()).usage, await us.readUsage())
  ok('the calls are counted day by day with their setup, for the strip under the title; 30 days kept')
}

{
  // The strip under the title: four small figures with their charts, the « i » help, and no big tiles left in the setups tab.
  const src = readFileSync(join(here, 'client.js'), 'utf8')
  assert.ok(src.includes("h(CallStats, { key: 'stats', calls: c })") && src.indexOf("h(CallStats, { key: 'stats'") < src.indexOf("h(Setups, { key: 'setups'"), 'the strip sits between the title and the setups')
  for (const k of ['kbcl-hbar', 'kbcl-adots', 'kbcl-spark']) assert.ok(src.includes("className: '" + k + "'"), k)
  assert.ok(!src.includes('kbcl-tiles'), 'the old tiles are gone')
  ok('the strip under the title has the setups\' health bar, the default\'s channels, the agents\' dots and 14 days of calls')
  // Health lives in each setup: a dot per block, « Check this setup » asks the host for that setup only; no tabs left.
  assert.ok(src.includes("className: 'kbcl-bdot'") && src.includes("post('/health', { setup: st.id })") && src.includes("h(Health, { key: 'x', setup: st, onResult: setChecks })"), 'a dot per block, a check per setup')
  assert.ok(!src.includes("'data-act': 'open-options'") && !src.includes('Settings shared by every setup') && !src.includes("role: 'tablist'"), 'no « Shared settings » button or panel (2026-12-07)')
  ok('each setup carries its own health (a dot per block, a check of its own); no tabs, no « Shared settings » panel')
}

console.log('\nkybernos-call setups: ' + pass + ' checks')

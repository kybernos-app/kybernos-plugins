// kybernos-call: what ONE agent sets for its own calls (Settings › Audio & Video Calls was split on 2026-12-06: language, mode and face moved into each agent's own pages).
// The store keeps them per agent (`agents`), each falls back to the app default when the agent leaves it out, and the host tells the page (status),
// the face service (quality) and the speech agent (language) what the agent chose. Fake cloud seam, a temporary DSH_HOME; nothing leaves this computer.
//
//   node packages/kybernos-call/test-agents.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createAdmin } from './call-admin.mjs'
import { AGENT_SESSION_PATH, createAgentSessions } from './call-agent.mjs'
import { FACE_SESSION_PATH, FACE_WAKE_PATH, createFaceSessions } from './call-face.mjs'
import { createCall } from './call-host.mjs'
import { mountCallRoutes, ROUTES } from './call-routes.mjs'
import { DEFAULT_SETTINGS, createStore, effectiveAgent } from './call-store.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const home = mkdtempSync(join(tmpdir(), 'kybernos-call-agents-'))
const put = (rel, text) => { const f = join(home, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text) }
const store = createStore({ dshHome: async () => home })

try {
  console.log('kybernos-call agents: the store')
  assert.deepEqual((await store.readSettings()).agents, {})
  assert.deepEqual(effectiveAgent(await store.readSettings(), 'kaby'), { setup: 'kybernos-video', language: 'auto', callMode: 'cartesia', face: 'kybernos', faceQuality: 'smooth' })
  ok('with nothing set, an agent follows the app: language by what is spoken, the full agent, the Kybernos face, smooth')

  let r = await store.writeSettings({ agents: { kaby: { language: 'fr' }, 'role:team1:lea': { callMode: 'stages', face: 'none' } } })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.settings.agents, { kaby: { language: 'fr' }, 'role:team1:lea': { callMode: 'stages', face: 'none' } })
  assert.deepEqual(effectiveAgent(r.settings, 'kaby'), { setup: 'kybernos-video', language: 'fr', callMode: 'cartesia', face: 'kybernos', faceQuality: 'smooth' })
  assert.deepEqual(effectiveAgent(r.settings, 'role:team1:lea'), { setup: 'kybernos-video', language: 'auto', callMode: 'stages', face: 'none', faceQuality: 'smooth' })
  assert.deepEqual(effectiveAgent(r.settings, 'spokesperson'), effectiveAgent(r.settings, null), 'an agent that set nothing follows the app, as does no agent at all')
  ok('an agent keeps its own values; the others (and an unknown agent) follow the app')

  r = await store.writeSettings({ agents: { kaby: { faceQuality: 'high' } } })
  assert.deepEqual(r.settings.agents.kaby, { language: 'fr', faceQuality: 'high' })
  r = await store.writeSettings({ agents: { kaby: { language: null } } })
  assert.deepEqual(r.settings.agents.kaby, { faceQuality: 'high' }, 'a field set to null follows the app again, the others stay')
  r = await store.writeSettings({ agents: { kaby: { faceQuality: null } } })
  assert.equal('kaby' in r.settings.agents, false, 'an agent with nothing left is forgotten')
  r = await store.writeSettings({ agents: { 'role:team1:lea': null } })
  assert.deepEqual(r.settings.agents, {})
  assert.deepEqual((await store.readSettings()).agents, {})
  ok('patches merge one agent at a time: a field set to null falls back to the app default, an agent set to null is forgotten')

  // An agent's quality overrides the app's; the app's own setting is the fall-back.
  r = await store.writeSettings({ providers: { kybernos: { quality: 'high' } }, agents: { kaby: { faceQuality: 'smooth' } } })
  assert.equal(effectiveAgent(r.settings, 'kaby').faceQuality, 'smooth')
  assert.equal(effectiveAgent(r.settings, 'other').faceQuality, 'high')
  await store.writeSettings({ providers: { kybernos: { quality: 'smooth' } }, agents: { kaby: null } })
  ok('the face quality of the app is the fall-back of an agent that did not choose one')

  for (const bad of [
    { agents: [] }, { agents: 'kaby' }, { agents: { '': {} } }, { agents: { '../x': {} } }, { agents: { kaby: 'fr' } }, { agents: { kaby: [] } },
    { agents: { kaby: { language: 'French' } } }, { agents: { kaby: { language: 7 } } }, { agents: { kaby: { callMode: 'openai' } } }, { agents: { kaby: { face: 'anam' } } },
    { agents: { kaby: { face: 'nope' } } }, { agents: { kaby: { faceQuality: 'ultra' } } }, { agents: { kaby: { silenceMinutes: 3 } } }
  ]) {
    const out = await store.writeSettings(bad)
    assert.equal(out.ok, false, JSON.stringify(bad))
    assert.ok(Object.keys(out.refused).some((k) => k.startsWith('agents')), JSON.stringify(out))
  }
  assert.deepEqual((await store.readSettings()).agents, {}, 'nothing refused is ever written')
  const many = {}
  for (let i = 0; i < 65; i += 1) many['role:t:r' + i] = { language: 'fr' }
  assert.equal((await store.writeSettings({ agents: many })).ok, false)
  ok('every bad value is named and refused (an id that is not an id, a mode or face that is not offered, a field an agent does not have, more than 64 agents)')

  put('kybernos/kybernos-call/settings.json', JSON.stringify({ agents: { kaby: { language: 'fr', callMode: 'weird', hack: 1 }, '../etc': { language: 'de' } } }))
  assert.deepEqual((await store.readSettings()).agents, { kaby: { language: 'fr' } })
  put('kybernos/kybernos-call/settings.json', '{}')
  ok('a hand-edited file cannot slip a bad agent value in')

  // The agent sheet's Calls page (mockup v9): a setup per channel, channels turned off, languages also understood, the member who speaks for a team.
  r = await store.writeSettings({ agents: { 'role:team1:lea': { channels: { live: 'kybernos-voice', phone: 'kybernos-video', web: null }, off: ['telegram', 'telegram'], understands: ['en', 'es'] }, 'team:team1': { speaker: 'lea' } } })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.settings.agents['role:team1:lea'], { channels: { live: 'kybernos-voice', phone: 'kybernos-video' }, off: ['telegram'], understands: ['en', 'es'] })
  assert.deepEqual(r.settings.agents['team:team1'], { speaker: 'lea' })
  assert.equal(effectiveAgent(r.settings, 'role:team1:lea').setup, 'kybernos-voice', 'a call made in the app takes the setup of the live channel')
  r = await store.writeSettings({ agents: { 'role:team1:lea': { channels: null, off: [], understands: null }, 'team:team1': null } })
  assert.deepEqual(r.settings.agents, {}, 'null (or an empty list) gives each field back to the app, and an agent with nothing left is forgotten')
  for (const bad of [
    { agents: { kaby: { channels: [] } } }, { agents: { kaby: { channels: { fax: 'kybernos-voice' } } } }, { agents: { kaby: { channels: { live: 'no such/setup' } } } },
    { agents: { kaby: { off: ['fax'] } } }, { agents: { kaby: { off: 'phone' } } }, { agents: { kaby: { understands: ['French'] } } }, { agents: { kaby: { speaker: '../x' } } }
  ]) {
    const out = await store.writeSettings(bad)
    assert.equal(out.ok, false, JSON.stringify(bad))
  }
  ok('the Calls page keeps a setup per channel (the live one drives a call made here), channels off, languages understood and a team\'s speaker; bad values are refused')

  console.log('kybernos-call agents: what the host tells the page')
  await store.writeSettings({ language: 'es', agents: { kaby: { language: 'fr', callMode: 'stages', face: 'none', faceQuality: 'high' } } })
  const seen = []
  const cloud = () => ({ workspace: () => 'ws_1', call: async (path, options) => { seen.push({ path, body: options.body }); return { status: 200, body: { url: 'wss://face.kybernos.app/ws', token: 'face-' + 'z'.repeat(30), quality: options.body.quality } } } })
  const call = createCall({ env: {}, dshHome: async () => home, store, cloud })
  const own = await call.status('kaby')
  assert.deepEqual([own.callMode, own.faceProvider, own.faceQuality, own.language], ['stages', 'none', 'high', 'fr'])
  const app = await call.status()
  assert.deepEqual([app.callMode, app.faceProvider, app.faceQuality, app.language], ['cartesia', 'kybernos', 'smooth', 'es'])
  const other = await call.status('role:team1:lea')
  assert.deepEqual([other.callMode, other.faceProvider, other.faceQuality, other.language], ['cartesia', 'kybernos', 'smooth', 'es'])
  assert.deepEqual((await call.status('../../etc/passwd')).language, 'es', 'an id that is not one is the app')
  ok('status tells the page the agent\'s own mode, face, quality and language, and the app\'s for everyone else')

  // The route reads `?agent=`.
  const registered = new Map()
  mountCallRoutes({ register: (r) => { registered.set(r.path, r); return () => {} } }, call, dirname(new URL(import.meta.url).pathname), (fn) => fn())
  const route = (url) => new Promise((resolve) => {
    const res = { writeHead: (s) => { res.status = s }, end: (b) => resolve({ status: res.status, body: JSON.parse(b) }) }
    registered.get(ROUTES.status).handler({ method: 'GET', url, headers: {}, socket: { localPort: 3080 } }, res)
  })
  assert.equal((await route(ROUTES.status + '?agent=kaby')).body.callMode, 'stages')
  assert.equal((await route(ROUTES.status)).body.callMode, 'cartesia')
  ok('the status route reads ?agent=')

  console.log('kybernos-call agents: the face service and the speech agent')
  const faces = createFaceSessions({ cloud, store })
  assert.equal((await faces.session({ purpose: 'test', agent: 'kaby' })).ok, true)
  assert.equal(seen.at(-1).path, FACE_SESSION_PATH)
  assert.equal(seen.at(-1).body.quality, 'high', 'the agent\'s own quality goes to the face service')
  assert.equal((await faces.session({ purpose: 'test' })).ok, true)
  assert.equal(seen.at(-1).body.quality, 'smooth', 'without an agent it is the app\'s')
  const w = await faces.wake({ agent: 'kaby' })
  assert.equal(seen.at(-1).path, FACE_WAKE_PATH)
  assert.equal(seen.at(-1).body.quality, 'high')
  assert.equal(w.quality, 'high')
  assert.equal((await faces.session({ purpose: 'test', agent: 'x'.repeat(200) })).ok, true)
  assert.equal(seen.at(-1).body.quality, 'smooth', 'an id that is not one is the app')
  ok('the quality asked of the face service is the agent\'s own, never the page\'s: the page only says which agent')

  const sessions = createAgentSessions({ cloud, store })
  await sessions.mint({ agent: 'kaby', name: 'Kaby' })
  const sent = seen.filter((s) => s.path === AGENT_SESSION_PATH).at(-1)
  assert.equal(sent.body.language, 'fr', 'the agent\'s language')
  await sessions.mint({ name: 'Kaby' })
  assert.equal(seen.filter((s) => s.path === AGENT_SESSION_PATH).at(-1).body.language, 'es', 'the app\'s language')
  await sessions.mint({ agent: 'kaby', language: 'de' })
  assert.equal(seen.filter((s) => s.path === AGENT_SESSION_PATH).at(-1).body.language, 'de', 'a language the surface names for this call comes first')
  ok('the speech agent is asked in the agent\'s language, else the app\'s; a language named for the call wins')

  // A call by stages for an agent: its language and its « no face » reach the room's metadata.
  put('kybernos/livekit.env', 'LIVEKIT_URL=wss://x.example\nLIVEKIT_API_KEY=abc123\nLIVEKIT_API_SECRET=' + 's'.repeat(30) + '\n')
  const staged = createCall({ env: {}, dshHome: async () => home, store, cloud, execFile: (c, a, o, cb) => cb(null, '', ''), spawn: () => ({ pid: 1, unref() {}, on() {} }), fetch: async () => ({ ok: false, status: 0, text: async () => '' }) })
  const m = await staged.mint({ agent: 'kaby', mode: 'video', sessionId: null })
  assert.equal(m.ok, true, JSON.stringify(m))
  assert.equal(m.meta.language, 'fr')
  assert.equal(m.meta.mode, 'voice', 'an agent without a face makes a voice call, even if a video call was asked')
  ok('a call by stages for the agent takes its language and its « no face »')

  console.log('kybernos-call agents: the settings page route keeps them')
  const admin = createAdmin({ store, services: {}, call })
  assert.equal((await admin.everything()).settings.agents.kaby.language, 'fr')
  assert.equal((await admin.patchSettings({ agents: { kaby: { language: 'it' } } })).settings.agents.kaby.language, 'it')
  ok('the settings the page reads include the agents, and a patch from the page writes them')
  assert.equal(JSON.stringify(DEFAULT_SETTINGS.agents), '{}')
} finally {
  rmSync(home, { recursive: true, force: true })
}
console.log(pass + ' checks passed')

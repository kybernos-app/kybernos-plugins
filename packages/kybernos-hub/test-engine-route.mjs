// POST /kybernos-hub/engine: the DSH engine put back inside the zone this plugin was tested with, in one click (no terminal).
// Every side effect is injected (the robot, the zone, the hosting): nothing here installs anything.
//   node packages/kybernos-hub/test-engine-route.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { suiteDeps } from './index.js'
import { monterSuite } from './hub-host.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { comparerVersions, versionDansZone } from './suite-host.mjs'

const ICI = dirname(fileURLToPath(import.meta.url))
const embarque = JSON.parse(readFileSync(join(ICI, 'catalog.json'), 'utf8'))
// The route needs the signed session as well as the Origin (L3-14): the Suite panel's own request carries both.
sessionSource.secret = () => SESSION_SECRET
let echecs = 0
let total = 0
const ok = (nom, cond, detail) => { total += 1; if (cond) console.log('  ✓ ' + nom); else { echecs += 1; console.log('  ✗ ' + nom + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) } }
const ZONE = { min: '0.1.6-alpha.2', max: '0.2.1-alpha.2' }
const PINNED = {
  min: '0.1.6-alpha.2',
  defaultMax: '0.3.0-rc.3',
  max: '0.4.0-alpha.1',
  testees: ['0.1.6-alpha.2', '0.2.2-rc.5', '0.3.0-rc.1', '0.3.0-rc.3', '0.4.0-alpha.1']
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms))

console.log('the zone check')
ok('versions compare segment by segment, a pre-release comes before its release', comparerVersions('0.1.10', '0.1.7') > 0 && comparerVersions('0.2.1-alpha.2', '0.2.1-alpha.4') < 0 && comparerVersions('0.2.0', '0.2.0-rc.2') > 0)
ok('a tested version is inside', versionDansZone('0.2.1-alpha.2', ZONE) && versionDansZone('0.1.7-rc.2', ZONE) && versionDansZone('0.1.6-alpha.2', ZONE))
ok('anything above the max or below the min is outside', !versionDansZone('0.2.1-alpha.4', ZONE) && !versionDansZone('0.3.0', ZONE) && !versionDansZone('0.1.5', ZONE))
ok('anything that is not a plain version is refused, and an unknown zone refuses everything',
  !versionDansZone('', ZONE) && !versionDansZone('latest', ZONE) && !versionDansZone('0.2.1-alpha.2; rm -rf /', ZONE) && !versionDansZone('../0.2.1', ZONE) && !versionDansZone(null, ZONE) &&
  !versionDansZone('0.2.1-alpha.2', null) && !versionDansZone('0.2.1-alpha.2', {}) && !versionDansZone('0.2.1-alpha.2', { min: 1, max: 2 }))
ok('defaultMax is inclusive from min and still accepts the legacy range when absent',
  versionDansZone('0.1.6-alpha.2', PINNED) && versionDansZone('0.2.2-rc.5', PINNED) && versionDansZone('0.3.0-rc.3', PINNED) &&
  versionDansZone('0.2.1-alpha.2', ZONE) && versionDansZone('0.2.0', ZONE))
ok('above defaultMax only exact literal tested pins through max are accepted',
  versionDansZone('0.4.0-alpha.1', PINNED) && !versionDansZone('0.3.0-rc.4', PINNED) && !versionDansZone('0.3.0-rc.5', PINNED) &&
  !versionDansZone('0.4.0-alpha.2', PINNED) && !versionDansZone('0.4.0-rc.1', PINNED))
ok('a pin above defaultMax needs an explicit target, never an automatic one',
  !versionDansZone('0.4.0-alpha.1', PINNED, { explicit: false }) && !versionDansZone('0.4.0-alpha.1', PINNED, false) &&
  versionDansZone('0.4.0-alpha.1', PINNED, { explicit: true }) && versionDansZone('0.3.0-rc.1', PINNED, { explicit: false }))
ok('tags, build metadata, malformed pre-releases and pins outside either bound are refused',
  !versionDansZone('latest', PINNED) && !versionDansZone('alpha', PINNED) && !versionDansZone('next', PINNED) &&
  !versionDansZone('v0.4.0-alpha.1', PINNED) && !versionDansZone('0.4.0-alpha', PINNED) && !versionDansZone('0.4.0-alpha.1+build', PINNED) &&
  !versionDansZone('0.4.0-alpha.1 ', PINNED) && !versionDansZone('0.4.0-alpha.1; rm -rf /', PINNED) &&
  !versionDansZone('0.4.0-alpha.2', { ...PINNED, testees: [...PINNED.testees, '0.4.0-alpha.2'] }) &&
  !versionDansZone('0.1.5', { ...PINNED, testees: [...PINNED.testees, '0.1.5'] }))
ok('an invalid defaultMax zone refuses every version rather than opening the old continuous range',
  [
    { ...PINNED, defaultMax: '0.5.0' },
    { ...PINNED, defaultMax: '0.1.0' },
    { ...PINNED, defaultMax: '0.3.0-rc.x' },
    { ...PINNED, defaultMax: null },
    { ...PINNED, defaultMax: 3 },
    { ...PINNED, min: 'latest' },
  ].every((z) => !versionDansZone('0.3.0-rc.3', z) && !versionDansZone('0.4.0-alpha.1', z)))
{
  const home = mkdtempSync(join(tmpdir(), 'kb-hub-zone-'))
  try {
    const zone = suiteDeps(home, { etat: () => ({}) }).zoneMoteur()
    ok('the host exposes defaultMax and testees from dsh-compat.json',
      zone !== null && zone.defaultMax === '0.3.0-rc.3' && zone.max === '0.4.0-rc.1' &&
      Array.isArray(zone.testees) && zone.testees.includes('0.4.0-alpha.1') && zone.testees.includes('0.4.0-rc.1') &&
      !zone.testees.includes('0.3.0-rc.4'))
    ok('the host accepts RC1 only by explicit selection and keeps the intermediate releases closed',
      versionDansZone('0.4.0-rc.1', zone, { explicit: true }) && !versionDansZone('0.4.0-rc.1', zone, { explicit: false }) &&
      ['0.4.0-alpha.2', '0.4.0-alpha.3', '0.4.0-rc.2'].every(v => !versionDansZone(v, zone)))
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

console.log('the route')
{
  let lancements = []
  let issue = { code: 0, sortie: 'ok' }
  let attente = null
  const deps = (over = {}) => ({
    catalogue: embarque, hub: { etat: () => ({ ok: true }) },
    lireActivation: () => null, ecrireActivation: () => {}, relancer: async () => ({ ok: true }),
    executer: async (argv) => { lancements.push(argv); if (attente !== null) await attente; return issue },
    zoneMoteur: () => ZONE, hebergement: () => ({ heberge: false, raison: null }), ...over
  })
  const monter = (d) => { const r = {}; monterSuite({ register: (x) => { r[x.path] = x.handler } }, d); return r }
  const faux = (methode, corps, entetes = {}) => {
    const req = Object.assign((async function * () { if (corps !== undefined) yield Buffer.from(JSON.stringify(corps)) })(), { method: methode, headers: { origin: 'http://127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080'), 'content-type': 'application/json', ...entetes }, socket: { localPort: 3080 } })
    return { req, res: { code: null, body: null, writeHead (c) { this.code = c }, end (b) { this.body = b === undefined ? null : JSON.parse(b) } } }
  }
  const appeler = async (r, chemin, methode, corps, entetes) => { const { req, res } = faux(methode, corps, entetes); await r[chemin](req, res); return res }
  const E = '/kybernos-hub/engine'

  let r = monter(deps())
  ok('the route is registered', typeof r[E] === 'function')
  ok('it needs an explicit confirmation', (await appeler(r, E, 'POST', { version: '0.2.1-alpha.2' })).code === 400)
  ok('it is strict same-origin', (await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' }, { origin: 'http://evil.example' })).code === 403)
  ok('it takes a POST only', (await appeler(r, E, 'GET')).code === 405)
  ok('it takes JSON only', (await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' }, { 'content-type': 'text/plain' })).code === 415)
  for (const v of [undefined, '', 'latest', '0.2.1-alpha.2; rm -rf /', '../x', 42]) {
    const x = await appeler(r, E, 'POST', { confirm: true, version: v })
    ok('a bad version is a 400 and nothing runs (' + JSON.stringify(v) + ')', x.code === 400 && x.body.error === 'bad-version' && lancements.length === 0, x.body)
  }
  for (const v of ['0.2.1-alpha.4', '0.3.0', '0.1.5']) {
    const x = await appeler(r, E, 'POST', { confirm: true, version: v })
    ok('a version outside the tested zone is a 409 and nothing runs (' + v + ')', x.code === 409 && x.body.error === 'outside-tested-zone' && lancements.length === 0, x.body)
  }
  r = monter(deps({ zoneMoteur: () => null }))
  ok('an unknown zone refuses every version', (await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })).body.error === 'outside-tested-zone' && lancements.length === 0)
  r = monter(deps({ zoneMoteur: () => { throw new Error('unreadable') } }))
  ok('a zone that cannot be read refuses, it does not throw', (await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })).code === 409 && lancements.length === 0)
  r = monter({ catalogue: embarque, hub: { etat: () => ({ ok: true }) }, lireActivation: () => null, ecrireActivation: () => {}, executer: async () => ({ code: 0 }), relancer: async () => ({ ok: true }) })
  ok('a hub without a zone answers 404 (not available)', (await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })).code === 404)
  r = monter(deps({ hebergement: () => ({ heberge: true, raison: 'coolify' }) }))
  let x = await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })
  ok('a hosted instance is rebuilt, never patched: 409 hosted-instance and nothing runs', x.code === 409 && x.body.error === 'hosted-instance' && lancements.length === 0, x.body)

  // The previous policy fixture: automatic ceiling rc.3, only the literal tested alpha.1 beyond it.
  r = monter(deps({ zoneMoteur: () => PINNED }))
  for (const v of ['0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.2']) {
    x = await appeler(r, E, 'POST', { confirm: true, version: v })
    ok('a version in the hole or an implicit alpha is a 409 and runs nothing (' + v + ')', x.code === 409 && x.body.error === 'outside-tested-zone' && lancements.length === 0, x.body)
  }
  for (const [v, attendu] of [['latest', 400], ['next', 400], ['v0.4.0-alpha.1', 400], ['0.4.0-alpha', 409], ['0.4.0-alpha.1+build', 400], ['0.4.0-alpha.1; rm -rf /', 400]]) {
    x = await appeler(r, E, 'POST', { confirm: true, version: v })
    ok('a tag or malformed target is refused and runs nothing (' + v + ')', x.code === attendu && x.body.error === (attendu === 400 ? 'bad-version' : 'outside-tested-zone') && lancements.length === 0, x.body)
  }
  x = await appeler(r, E, 'POST', { confirm: true, version: '0.4.0-alpha.1' })
  await attendre(20)
  ok('the explicitly selected literal tested alpha.1 is accepted and upgraded', x.code === 202 && lancements.length === 1 && JSON.stringify(lancements[0]) === JSON.stringify(['upgrade', '0.4.0-alpha.1']), { code: x.code, lancements })
  lancements = []

  // the happy path, followed on the shared status route
  r = monter(deps())
  let gate = null
  attente = new Promise((res) => { gate = res })
  x = await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })
  ok('a tested version is accepted: 202 and the robot is told exactly « upgrade <version> »', x.code === 202 && x.body.ok === true && lancements.length === 1 && JSON.stringify(lancements[0]) === JSON.stringify(['upgrade', '0.2.1-alpha.2']), { code: x.code, lancements })
  let st = await appeler(r, '/kybernos-hub/update/status', 'GET')
  ok('while it runs the status says installing, for the engine', st.body.etat === 'installation' && st.body.moteur === true && st.body.version === '0.2.1-alpha.2', st.body)
  x = await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })
  ok('a second click while it runs is a 409 busy and runs nothing more', x.code === 409 && x.body.error === 'busy' && lancements.length === 1)
  gate(); await attendre(20)
  st = await appeler(r, '/kybernos-hub/update/status', 'GET')
  ok('when the robot succeeds the status says done and asks for the restart', st.body.etat === 'termine' && st.body.relanceRequise === true && st.body.moteur === true && st.body.version === '0.2.1-alpha.2', st.body)

  // failure: the robot's own rollback leaves the machine as it was; the answer says so and does not leak a stack
  attente = null
  issue = { code: 1, sortie: 'x'.repeat(2000) + 'boot failed' }
  r = monter(deps())
  await appeler(r, E, 'POST', { confirm: true, version: '0.1.7-rc.2' })
  await attendre(20)
  st = await appeler(r, '/kybernos-hub/update/status', 'GET')
  ok('a failed robot is reported as a failure with a short detail', st.body.etat === 'echec' && st.body.erreur === 'engine-update-failed' && st.body.detail.length <= 400 && st.body.detail.endsWith('boot failed'), st.body)
  x = await appeler(r, E, 'POST', { confirm: true, version: '0.1.7-rc.2' })
  ok('and the route is free again after a failure', x.code === 202)
  await attendre(20)
  r = monter(deps({ executer: async () => { throw new Error('robot missing') } }))
  await appeler(r, E, 'POST', { confirm: true, version: '0.2.1-alpha.2' })
  await attendre(20)
  st = await appeler(r, '/kybernos-hub/update/status', 'GET')
  ok('a robot that cannot even start is a failure, not a crash', st.body.etat === 'echec' && /robot missing/.test(st.body.detail), st.body)
}

console.log('\n' + (total - echecs) + '/' + total + (echecs === 0 ? ' ✓' : ' ✗ ' + echecs + ' failure(s)'))
process.exit(echecs === 0 ? 0 : 1)

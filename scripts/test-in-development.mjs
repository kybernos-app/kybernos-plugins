#!/usr/bin/env node
// What is « in development » (docs/dev/plugins-in-development.md): a satellite or a switch of the core that is off for everyone (a locked
// « Experimental » card in the Suite), switched on by name only, and on for everyone once marked « actif ». Played with the REAL robot on a throw-away copy of the repo (so the
// manifest can be changed under it), then with the real Suite, About page, release and core routes. Hermetic: temp folders, a short PATH,
// no DSH is started and nothing of the real home is read.   node scripts/test-in-development.mjs
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import * as moteur from './lifecycle-engine.mjs'
import { catalogueDuDepot } from './build-catalog.mjs'
import * as suite from '../packages/kybernos-hub/suite-host.mjs'
import { assemblerRelease } from '../packages/kybernos-hub/catalogue-publication.mjs'
import { manifesteDuCatalogue, nomsVoulus } from '../packages/kybernos-maintenance/voulus.mjs'
import { featureOn } from '../packages/kybernos-plugin/feature-switch.mjs'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let total = 0
let echecs = 0
const ok = (nom, cond, detail) => { total++; if (cond) console.log('  ✓ ' + nom); else { echecs++; console.log('  ✗ ' + nom + (detail === undefined ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400))) } }
const lire = (chemin) => JSON.parse(readFileSync(chemin, 'utf8'))
const jetables = []
const temporaire = (prefixe) => { const d = mkdtempSync(join(tmpdir(), prefixe)); jetables.push(d); return d }

const SATS = lire(join(REPO, 'docs', 'beta', 'satellites.json'))
const FEATURES = lire(join(REPO, 'packages', 'kybernos-plugin', 'features.json')).features
const PAQUETS = lire(join(REPO, 'scripts', 'lifecycle-packages.json')).packages.filter((p) => p.nom)
const SOCLE = SATS.socle.bundles.map((b) => b.nom)

console.log('── who is in development today ──')
{
  const dirs = SATS.satellites.bundles.filter((s) => s.defaut === 'developpement').map((s) => s.dir).sort()
  ok('Auto Routing, Knowledge Base, the Widget and Studio (edit this line when one is promoted or added)', JSON.stringify(dirs) === '["kybernos-auto","kybernos-knowledge","kybernos-pulse","kybernos-studio"]', dirs)
  ok('Templates too, a switch of the core', FEATURES.templates?.defaut === 'developpement', FEATURES)
  ok('docs/dev/plugins-in-development.md names each of them', (() => { const doc = readFileSync(join(REPO, 'docs', 'dev', 'plugins-in-development.md'), 'utf8'); return [...dirs, ...Object.keys(FEATURES)].every((d) => doc.includes('`' + d + '`')) })())
}

// ── The real robot, on a copy of the repository whose manifests the test rewrites ─────────────
const COPIE = temporaire('kb-dev-repo-')
for (const dossier of ['scripts', 'docs/beta', 'packages/kybernos-hub', 'packages/kybernos-maintenance']) cpSync(join(REPO, dossier), join(COPIE, dossier), { recursive: true })
mkdirSync(join(COPIE, 'packages', 'kybernos-plugin'), { recursive: true })
for (const f of ['feature-switch.mjs', 'features.json']) cpSync(join(REPO, 'packages', 'kybernos-plugin', f), join(COPIE, 'packages', 'kybernos-plugin', f))
cpSync(join(REPO, 'dsh-compat.json'), join(COPIE, 'dsh-compat.json'))

const AUTO = '@local/kybernos-auto'
const PULSE = '@local/kybernos-pulse'
const KNOW = '@local/kybernos-knowledge'
const DEV = [AUTO, KNOW, PULSE]
// The manifests are set to a known state for the rules, whatever the repository says today: the three satellites and Templates in development, or promoted.
const manifestes = (statut) => {
  const m = structuredClone(SATS)
  for (const s of m.satellites.bundles) if (DEV.includes(s.nom)) s.defaut = statut
  writeFileSync(join(COPIE, 'docs', 'beta', 'satellites.json'), JSON.stringify(m, null, 2))
  writeFileSync(join(COPIE, 'packages', 'kybernos-plugin', 'features.json'), JSON.stringify({ features: { templates: { ...FEATURES.templates, defaut: statut } } }))
  return m
}

/** A machine: its own DSH home and a profile that holds every package, as an older install left it. `fichier` = the activation file, or null. */
const machine = (fichier = null) => {
  const home = temporaire('kb-dev-home-')
  const dsh = join(home, '.dsh')
  const profil = join(dsh, 'profiles', 'web')
  mkdirSync(profil, { recursive: true })
  mkdirSync(join(dsh, 'kybernos'), { recursive: true })
  writeFileSync(join(profil, 'package.json'), JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies: Object.fromEntries(PAQUETS.map((p) => [p.nom, 'link:' + join(COPIE, 'packages', p.dir)])), dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', ...PAQUETS.map((p) => p.nom)] } } }))
  writeFileSync(join(profil, 'pnpm-lock.yaml'), '# fake\n')
  writeFileSync(join(profil, 'cordis.patch.yml'), '[]\n')
  const activation = join(dsh, 'kybernos', 'satellites-actives.json')
  if (fichier !== null) writeFileSync(activation, JSON.stringify(fichier))
  const robot = (...args) => {
    const r = spawnSync(process.execPath, [join(COPIE, 'scripts', 'dsh-lifecycle.mjs'), ...args], { env: { HOME: home, DSH_HOME: dsh, PATH: '/usr/bin:/bin' }, encoding: 'utf8', timeout: 60000 })
    return { code: r.status, out: String(r.stdout) + String(r.stderr) }
  }
  const brut = () => (existsSync(activation) ? lire(activation) : null)
  // What the next install or update would link: the robot's own rule over the file (no file: everything but inactifsParDefaut).
  const aLUpdate = () => {
    const m = lire(join(COPIE, 'docs', 'beta', 'satellites.json')).satellites.bundles
    const liste = moteur.activesResolues({ brut: brut(), satellites: m, socle: SOCLE })
    return new Set(liste ?? PAQUETS.map((p) => p.nom).filter((n) => !moteur.inactifsParDefaut(m).has(n)))
  }
  const ligne = (nom, ...args) => (robot('satellites', '--liste', ...args).out.split('\n').find((l) => l.includes(' ' + nom + ' ')) ?? '')
  return { robot, brut, aLUpdate, ligne, charges: () => new Set(lire(join(profil, 'package.json')).dsh.profile.bundles), fonction: (id) => featureOn({ features: lire(join(COPIE, 'packages', 'kybernos-plugin', 'features.json')).features, brut: brut(), id }) }
}
const aucun = (ensemble) => DEV.every((n) => !ensemble.has(n))
const tousLes = (ensemble) => DEV.every((n) => ensemble.has(n))
const ANCIEN = { actives: [...DEV, '@local/kybernos-modeleur'], maj: 'written by an older robot' }

console.log('── in development: off, whatever the machine had ──')
{
  manifestes('developpement')
  const neuf = machine()
  ok('fresh install: none of them is linked', aucun(neuf.aLUpdate()) && neuf.aLUpdate().has('@local/kybernos-modeleur'))
  ok('fresh install: Templates is off', neuf.fonction('templates') === false)
  const liste = neuf.robot('satellites', '--liste')
  ok('the list does not name them, nor Templates', liste.code === 0 && DEV.every((n) => !liste.out.includes(n + ' ')) && !/templates/i.test(liste.out), liste.out)
  const avecDev = neuf.robot('satellites', '--liste', '--dev')
  ok('--dev names them, off and marked', DEV.every((n) => new RegExp(n.replace(/[/@]/g, '.') + '\\s+tier \\d+\\s+inactive \\(in development\\)').test(avecDev.out)) && /templates\s+core\s+inactive \(in development\)/.test(avecDev.out), avecDev.out)
  ok('listing writes nothing', neuf.brut() === null)

  for (const [quoi, fichier] of [['a plain list of an old file', ANCIEN.actives], ['an old {actives} file', ANCIEN]]) {
    const vieux = machine(fichier)
    ok(quoi + ' that lists them: the update leaves them out', aucun(vieux.aLUpdate()) && vieux.aLUpdate().has('@local/kybernos-modeleur'))
    const r = vieux.robot('satellites', '--desactiver', 'kybernos-modeleur')
    ok(quoi + ': the first order takes them out of the profile', r.code === 0 && aucun(vieux.charges()) && vieux.brut().developpement === undefined, r.out)
  }

  const tout = machine(ANCIEN)
  ok('--tout switches everything on but them', tout.robot('satellites', '--tout').code === 0 && aucun(tout.charges()) && aucun(tout.aLUpdate()) && tout.charges().has('@local/kybernos-modeleur'))
  ok('--tout leaves Templates off', tout.fonction('templates') === false)

  // Safe mode saved the list BEFORE an update put them in development: coming back must not bring them.
  manifestes('actif')
  const refuge = machine(ANCIEN)
  refuge.robot('safe-mode', 'on')
  manifestes('developpement')
  const retour = refuge.robot('safe-mode', 'off')
  ok('safe mode off, after they went into development: they stay off', retour.code === 0 && aucun(refuge.charges()) && aucun(refuge.aLUpdate()) && refuge.charges().has('@local/kybernos-modeleur'), retour.out)
}

console.log('── switched on by name: the developer\'s choice is kept ──')
{
  manifestes('developpement')
  const dev = machine()
  const r = dev.robot('satellites', '--activer', 'kybernos-auto')
  ok('--activer links it', r.code === 0 && dev.charges().has(AUTO) && !dev.charges().has(KNOW), r.out)
  ok('the choice is written apart from the list', JSON.stringify(dev.brut().developpement) === JSON.stringify([AUTO]), dev.brut())
  ok('the next update keeps it on', dev.aLUpdate().has(AUTO))
  ok('the list shows it, still marked', /ACTIVE \(in development\)/.test(dev.ligne(AUTO)) && dev.ligne(KNOW) === '')
  dev.robot('satellites', '--desactiver', 'kybernos-modeleur')
  ok('another switch keeps it', dev.aLUpdate().has(AUTO) && dev.charges().has(AUTO))
  dev.robot('satellites', '--tout')
  ok('--tout keeps it, and adds no other', dev.aLUpdate().has(AUTO) && !dev.aLUpdate().has(KNOW))
  dev.robot('safe-mode', 'on')
  ok('safe mode sets it aside like the others', !dev.charges().has(AUTO) && !dev.aLUpdate().has(AUTO))
  dev.robot('safe-mode', 'off')
  ok('and brings it back', dev.charges().has(AUTO) && dev.aLUpdate().has(AUTO))
  const eteint = dev.robot('satellites', '--desactiver', 'kybernos-auto')
  ok('--desactiver forgets the choice', eteint.code === 0 && !dev.aLUpdate().has(AUTO) && dev.brut().developpement === undefined, dev.brut())
}

console.log('── a switch of the core (Templates) ──')
{
  manifestes('developpement')
  const dev = machine()
  const r = dev.robot('satellites', '--activer', 'templates')
  ok('--activer templates switches it on', r.code === 0 && dev.fonction('templates') === true, r.out)
  ok('without freezing the list of satellites: no file before means everything is still on', dev.brut().actives === undefined && dev.aLUpdate().has('@local/kybernos-modeleur') && aucun(dev.aLUpdate()), dev.brut())
  dev.robot('satellites', '--desactiver', 'kybernos-modeleur')
  dev.robot('safe-mode', 'on'); dev.robot('safe-mode', 'off'); dev.robot('satellites', '--tout')
  ok('switches of satellites, safe mode and --tout keep it', dev.fonction('templates') === true, dev.brut())
  ok('the list shows it', /ACTIVE \(in development\)/.test(dev.ligne('templates')), dev.ligne('templates'))
  dev.robot('satellites', '--desactiver', 'templates')
  ok('--desactiver templates switches it off', dev.fonction('templates') === false)
  const inconnu = dev.robot('satellites', '--activer', 'nothing-of-the-kind')
  ok('an unknown name is refused', inconnu.code === 1)
}

console.log('── back to « actif »: on at the next update, except where switched off ──')
{
  manifestes('actif')
  const choisiEteint = machine()
  choisiEteint.robot('satellites', '--desactiver', 'kybernos-knowledge', 'templates') // switched off while it was released
  manifestes('developpement')
  const neuf = machine()
  const vieux = machine(ANCIEN)
  const ecritPendant = machine(); ecritPendant.robot('satellites', '--desactiver', 'kybernos-modeleur'); ecritPendant.robot('safe-mode', 'on'); ecritPendant.robot('safe-mode', 'off')
  const sansEux = machine({ actives: ['@local/kybernos-modeleur'] })
  const refuse = machine(); refuse.robot('satellites', '--desactiver', 'kybernos-pulse', 'templates') // switched off by name while in development
  choisiEteint.robot('satellites', '--desactiver', 'kybernos-modeleur') // a file written again while in development
  manifestes('actif')
  for (const [quoi, m] of [['no activation file', neuf], ['an old file that listed them', vieux], ['a file written while they were in development', ecritPendant], ['an old file that never listed them', sansEux]]) {
    ok(quoi + ': all on', tousLes(m.aLUpdate()) && m.fonction('templates') === true, [m.brut(), [...m.aLUpdate()].filter((n) => DEV.includes(n))])
  }
  ok('switched off while released, then in development: it stays off', !choisiEteint.aLUpdate().has(KNOW) && choisiEteint.aLUpdate().has(AUTO) && choisiEteint.fonction('templates') === false, choisiEteint.brut())
  ok('switched off by name while in development: it stays off', !refuse.aLUpdate().has(PULSE) && refuse.aLUpdate().has(AUTO) && refuse.fonction('templates') === false, refuse.brut())
}

console.log('── the Suite, the About page and the published release ──')
{
  const catalogue = catalogueDuDepot()
  const dev = catalogue.modules.filter((m) => m.defaut === 'developpement')
  const ids = dev.map((m) => m.id)
  ok('the catalogue carries the state', dev.length >= 1 && ids.includes('kybernos-auto'), ids)
  const nomsDev = dev.map((m) => m.nom)
  for (const [quoi, brut] of [['no file', null], ['an old file', { actives: nomsDev }], ['a developer\'s file', { actives: nomsDev, developpement: nomsDev }]]) {
    const p = suite.charge({ catalogue, brut, etatHub: null })
    const cartes = p.modules.filter((m) => m.experimental === true)
    ok('the Suite lists them as experimental cards, Templates with them (' + quoi + ')', cartes.map((m) => m.id).sort().join() === [...ids, 'templates'].sort().join() && p.modules.length === catalogue.modules.length + catalogue.fonctions.length, cartes.map((m) => m.id))
    ok('...on only where a developer chose them (' + quoi + ')', cartes.filter((m) => m.fonction !== true).every((m) => m.voulu === (Array.isArray(brut?.developpement))) && cartes.find((m) => m.id === 'templates').voulu === false)
  }
  // A signed release from before this state still lists them, as « actif ».
  const ancienne = { ...catalogue, source: 'signe', suite: { version: '9.9.9', plusRecent: true }, modules: catalogue.modules.map((m) => (ids.includes(m.id) ? { ...m, defaut: 'actif' } : m)) }
  ok('they stay locked when the signed release shown still calls them « actif »', suite.charge({ catalogue, brut: null, etatHub: null, effectif: ancienne }).modules.filter((m) => ids.includes(m.id)).every((m) => m.experimental === true && m.voulu === false))
  ok('no file: the Suite does not count them as on', suite.lireActivation({ catalogue, brut: null }).actifs.every((n) => !nomsDev.includes(n)))
  ok('the panel cannot switch one on or install it', ['kybernos-auto', 'templates'].every((id) => suite.basculer({ catalogue, brut: null, id, actif: true }).error === 'in-development') &&
    (await suite.installer({ catalogue, brut: null, id: 'kybernos-auto', ecrire: () => { throw new Error('written') }, executer: () => { throw new Error('run') } })).error === 'in-development')
  const autre = suite.basculer({ catalogue, brut: null, id: 'kybernos-modeleur', actif: false })
  ok('switching another module with no file does not list them', autre.ok === true && autre.ecrit.actives.every((n) => !nomsDev.includes(n)), autre.ecrit)
  const garde = suite.basculer({ catalogue, brut: { actives: nomsDev, developpement: [AUTO, 'templates'] }, id: 'kybernos-modeleur', actif: false })
  ok('and keeps a developer\'s choices', garde.ecrit.actives.includes(AUTO) && !garde.ecrit.actives.includes(KNOW) && JSON.stringify(garde.ecrit.developpement) === JSON.stringify([AUTO, 'templates']), garde.ecrit)

  const noms = PAQUETS.map((p) => p.nom)
  const manifeste = manifesteDuCatalogue(catalogue)
  for (const brut of [null, { actives: nomsDev }]) ok('the About page does not report them missing (' + (brut === null ? 'no file' : 'old file') + ')', nomsDev.every((n) => !nomsVoulus({ noms, manifeste, brut }).has(n)))
  ok('but expects one a developer switched on', nomsVoulus({ noms, manifeste, brut: { actives: [AUTO], developpement: [AUTO] } }).has(AUTO))
  const release = assemblerRelease({ catalogue, versionSuite: '1.0.0', archives: {} })
  ok('the published release does not list them', release.catalogue.modules.every((m) => !ids.includes(m.id)) && release.catalogue.modules.length === catalogue.modules.length - dev.length)
}

console.log('── Templates on the core host: the real routes ──')
{
  const home = temporaire('kb-dev-core-')
  process.env.HOME = home
  process.env.DSH_HOME = home
  process.env.PATH = '/usr/bin:/bin' // nothing the boot may look for is the machine's own engine
  process.env.KYBERNOS_AUTOMATION_LOAD_GUARD = 'off'
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  const attendre = globalThis.setTimeout
  globalThis.setTimeout = (fn, ms, ...a) => (ms === 5000 || ms === 30000 ? { unref () {}, ref () {} } : attendre(fn, ms, ...a))
  const routes = {}
  const services = { fs: {}, webServer: { register: (r) => { routes[r.path] = r.handler; return () => {} } }, workspaceRegistry: { list: () => [] }, sessions: { get: () => undefined } }
  const dit = { log: console.log, error: console.error, warn: console.warn }
  console.log = console.error = console.warn = () => {}
  const coeur = await import('../packages/kybernos-plugin/index.js')
  coeur.apply({ get: (n) => services[n], inject: () => {}, effect: (fn) => { try { return fn() } catch (e) { return undefined } }, on: () => () => {}, scope: {} })
  await new Promise((r) => attendre(r, 50))
  Object.assign(console, dit)
  const appeler = async (chemin, origine = 'http://127.0.0.1:3081') => {
    const req = Readable.from([])
    Object.assign(req, { method: 'GET', url: chemin, headers: { origin: origine }, socket: { localPort: 3081 } })
    const res = { status: null, body: null }
    const fini = new Promise((resolveFin) => { res.end = (b) => { res.body = b; resolveFin() }; res.writeHead = (s) => { res.status = s } })
    await Promise.race([Promise.resolve(routes[chemin.split('?')[0]](req, res)).catch(() => {}), fini, new Promise((r) => attendre(r, 3000))])
    let json = null
    try { json = JSON.parse(res.body) } catch (e) { /* not JSON */ }
    return { status: res.status, json }
  }
  const idTheme = lire(join(REPO, 'packages', 'kybernos-plugin', 'themes', 'ecommerce', 'plugin.json')).id
  const couverture = () => appeler('/kybernos/themes/cover?id=' + encodeURIComponent(idTheme))
  const eteint = await appeler('/kybernos/features')
  ok('the host says Templates is off', eteint.status === 200 && eteint.json?.features?.templates === false, eteint)
  const liste = await appeler('/kybernos/themes')
  ok('its route answers 404 « templates-off »', liste.status === 404 && liste.json?.error === 'templates-off', liste)
  ok('so do its pictures', (await couverture()).status === 404)
  ok('a foreign page is refused as before', (await appeler('/kybernos/themes', 'http://evil.example')).status === 403 && (await appeler('/kybernos/features', 'http://evil.example')).status === 403)
  writeFileSync(join(home, 'kybernos', 'satellites-actives.json'), JSON.stringify({ developpement: ['templates'] }))
  ok('switched on by name, the host says so', (await appeler('/kybernos/features')).json?.features?.templates === true)
  const rendu = await appeler('/kybernos/themes')
  ok('and the route answers', rendu.status === 200 && rendu.json?.ok === true, rendu)
  const photo = await couverture()
  ok('and the pictures are served', photo.status === 200, [idTheme, photo.status])
}

console.log('── the page asks before it draws ──')
{
  const client = readFileSync(join(REPO, 'packages', 'kybernos-plugin', 'client.js'), 'utf8')
  const debut = client.indexOf('let kbFeaturesAsked = null')
  const fin = client.indexOf('/** The templates gallery, only where Templates is on', debut)
  const fabrique = new Function('fetch', client.slice(debut, fin) + '\nreturn kbFeatureOn')
  const repond = (corps) => fabrique(async () => ({ json: async () => corps }))
  ok('on only when the host says so', await repond({ ok: true, features: { templates: true } })('templates') === true && await repond({ ok: true, features: { templates: false } })('templates') === false && await repond({ ok: false })('templates') === false)
  let essais = 0
  const instable = fabrique(async () => { essais++; if (essais === 1) throw new Error('down'); return { json: async () => ({ features: { templates: true } }) } })
  ok('no answer reads as off, and the next question asks again', await instable('templates') === false && await instable('templates') === true && essais === 2)
  ok('the Settings section is registered only then', /kbFeatureOn\('templates'\)\.then\(\(on\) => \{\s*if \(on !== true \|\| gone\) return\s*leave = slots\.inject\('settings\.section'[\s\S]{0,200}id: 'kybernos-themes-market'/.test(client))
  ok('the gallery view goes through the same question', /s\.view === 'themes'\) return h\(KbThemesGate, props\)/.test(client) && !/s\.view === 'themes'\) return h\(KbThemesView/.test(client))
}

for (const d of jetables) rmSync(d, { recursive: true, force: true })
console.log(`\nIN DEVELOPMENT — ${total} checks, ${echecs} failure(s)`)
process.exit(echecs === 0 ? 0 : 1)

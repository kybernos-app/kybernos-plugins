#!/usr/bin/env node
// kybernos-maintenance — the About page, without a browser and without
// dependency: the REAL client.js is run against a tiny React stand-in (state,
// effects, error boundary) and its element tree is inspected.
//
//   node test-about.mjs
//
// What stays pinned:
//  - the section keeps its id (stored state and tests depend on it) and only the
//    label changed (About / À propos), in both languages;
//  - in Simple mode the state, version line, Check now and tiles are inside the
//    disclosure, closed at every visit;
//  - above the fold: wordmark (brand component or text fallback), version line,
//    Check now, ONE status block, three tiles, a links row — nothing else;
//  - everything the old page showed (stat cards, last operation, journal,
//    contract, compatibility matrix, engine surfaces, update procedure) sits in
//    ONE collapsed disclosure whose choice is remembered, and the old
//    Simple/Advanced toggle is gone;
//  - nothing here may throw: absent or broken brand component, storage that
//    throws, a host answer that is not a state;
//  - the host reads the shipped VERSION and never makes a version up.
//
// Optional last stage: with react + react-dom on NODE_PATH, the same tree is
// rendered by the real React (renderToStaticMarkup). Without them it is skipped.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lireVersion } from './version.mjs'
import { fakeHelp } from '../kybernos-hub/fake-help.mjs'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}

const ICI = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(ICI, '..', '..')
const SOURCE = readFileSync(join(ICI, 'client.js'), 'utf8')
const HOST = readFileSync(join(ICI, 'index.js'), 'utf8')

// ── a tiny React stand-in: elements, hooks, class boundary ─────────────────
const FRAGMENT = Symbol('fragment')
class Component { constructor (props) { this.props = props; this.state = {} } }
const createElement = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) })

const session = { hooks: new Map(), insts: new Map(), effects: [], path: '', i: 0, rendering: false, dirty: false, tree: null, root: null }
const slotOf = () => {
  if (!session.hooks.has(session.path)) session.hooks.set(session.path, [])
  const hk = session.hooks.get(session.path)
  const idx = session.i++
  return { hk, idx }
}
const useState = (init) => {
  const { hk, idx } = slotOf()
  if (!(idx in hk)) hk[idx] = { v: typeof init === 'function' ? init() : init }
  const slot = hk[idx]
  return [slot.v, (n) => { slot.v = typeof n === 'function' ? n(slot.v) : n; demander() }]
}
const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i])
const useEffect = (fn, deps) => {
  const { hk, idx } = slotOf()
  if (!(idx in hk) || !sameDeps(hk[idx].deps, deps)) { hk[idx] = { deps }; session.effects.push(fn) }
}
const useCallback = (fn, deps) => {
  const { hk, idx } = slotOf()
  if (!(idx in hk) || !sameDeps(hk[idx].deps, deps)) hk[idx] = { deps, fn }
  return hk[idx].fn
}
const FAKE_REACT = { createElement, Fragment: FRAGMENT, Component, useState, useEffect, useCallback }

const rendre = (node, path) => {
  if (node === null || node === undefined || typeof node === 'boolean') return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  const { type, props, children } = node
  const kids = () => children.map((c, i) => rendre(c, path + '/' + i)).filter((x) => x !== null)
  if (type === FRAGMENT) return { tag: '#frag', props, kids: kids() }
  if (typeof type === 'string') return { tag: type, props, kids: kids() }
  const propsC = { ...props, children: children.length === 0 ? undefined : (children.length === 1 ? children[0] : children) }
  if (type.prototype instanceof Component) {
    let inst = session.insts.get(path)
    if (inst === undefined) { inst = new type(propsC); session.insts.set(path, inst) }
    inst.props = propsC
    try { return rendre(inst.render(), path + '/c') } catch (e) {
      if (typeof type.getDerivedStateFromError !== 'function') throw e
      inst.state = { ...inst.state, ...type.getDerivedStateFromError(e) }
      return rendre(inst.render(), path + '/c')
    }
  }
  session.path = path
  session.i = 0
  return rendre(type(propsC), path + '/f')
}
function demander () { if (session.rendering) { session.dirty = true } else passe() }
function passe () {
  session.rendering = true
  try {
    for (let n = 0; n < 20; n += 1) {
      session.dirty = false
      session.effects = []
      session.tree = rendre(session.root, 'r')
      const effets = session.effects
      session.effects = []
      for (const fx of effets) fx()
      if (session.dirty !== true) break
    }
  } finally { session.rendering = false }
}
const monter = (element) => { session.hooks = new Map(); session.insts = new Map(); session.root = element; passe(); return session }
const tick = () => new Promise((r) => setTimeout(r, 0))

const walk = (n, fn) => { if (n === null || typeof n === 'string') return; fn(n); n.kids.forEach((k) => walk(k, fn)) }
const trouver = (n, pred) => { const out = []; walk(n, (x) => { if (pred(x)) out.push(x) }); return out }
const parKb = (n, kb) => trouver(n, (x) => x.props['data-kb'] === kb)
const parClasse = (n, c) => trouver(n, (x) => typeof x.props.className === 'string' && x.props.className.split(' ').includes(c))
const texte = (n) => (typeof n === 'string' ? n : n === null ? '' : n.kids.map(texte).join(''))

// ── the environment the client script expects ──────────────────────────────
const stock = new Map()
let stockageCasse = false
const fakeStorage = {
  getItem: (k) => { if (stockageCasse) throw new Error('SecurityError'); return stock.has(k) ? stock.get(k) : null },
  setItem: (k, v) => { if (stockageCasse) throw new Error('QuotaExceededError'); stock.set(k, String(v)) },
}
let lang = 'en'
let definition
const win = { __ModuleLoader__: { load: (def) => { definition = def } }, __KB_LANG_RESOLVE__: () => lang, localStorage: fakeStorage }
let reponse = null
let appels = 0 // calls to /state (the switch of the automatic check has its own route, counted apart)
let reglageReponse = { ok: true, autoCheck: true }
let liberer = null
const appelsReglage = []
globalThis.fetch = (url, init) => {
  if (String(url) === '/kybernos-maintenance/settings') {
    const post = init !== undefined && init !== null && init.method === 'POST'
    appelsReglage.push(post ? 'POST ' + init.body : 'GET')
    if (reglageReponse === 'reseau-ko') return Promise.reject(new Error('offline'))
    // the host refusing an origin answers 403 with an EMPTY body: the answer is there, it is not JSON
    // an answer the test holds back until it lets it go (what the page shows WHILE it waits)
    if (reglageReponse === 'en-attente') return new Promise((fini) => { liberer = () => fini({ json: async () => ({ ok: false, erreur: 'boom' }) }) })
    if (reglageReponse === 'vide-403') return Promise.resolve({ status: 403, json: async () => { throw new SyntaxError('Unexpected end of JSON input') } })
    return Promise.resolve({ json: async () => (post && reglageReponse.ok === true ? { ok: true, autoCheck: JSON.parse(init.body).autoCheck } : reglageReponse) })
  }
  appels += 1
  return reponse === 'reseau-ko' ? Promise.reject(new Error('offline')) : Promise.resolve({ json: async () => reponse })
}
new Function('window', SOURCE)(win)
const modele = definition.factory((nom) => { if (nom === 'react') return FAKE_REACT; throw new Error('no ' + nom) })
const T = modele.__test

// ── fixtures ───────────────────────────────────────────────────────────────
const ETAT = {
  global: '0.2.0-rc.2', plugin: 'a1b2c3d', version: '1.0.0-beta.1', problemes: [], couleur: 'verte',
  compat: { min: '0.1.6-alpha.2', max: '0.2.0-rc.2', horsZone: false }, testee: '0.2.0-rc.2', niveau: 'Perfect', direction: 'same',
  maj: { niveau: 'None', cible: null, note: 'Installed engine = newest published version, all channels.' },
  distant: { ok: true, latest: '0.1.7', alpha: null, next: '0.2.0-rc.2', derniere: '0.2.0-rc.2', canal: 'next', note: 'up to date with the newest published (next 0.2.0-rc.2)' },
  versions: [
    { v: '0.2.0-rc.2', niveau: 'Perfect', detail: 'Tested together, patches applied.', repere: 'tested · installed · npm next', ici: true },
    { v: '0.1.7', niveau: 'Partial', detail: 'Would start, with fewer patches.', repere: 'npm latest', ici: false },
  ],
  surfaces: {
    conformes: 10, total: 11, mesureesSurVierge: 4, ruptures: [], aVerifier: [],
    doublons: ['kybernos-slash overlaps the native “local dictation” (dsh-voice).'],
    natifs: [{ id: 'voix', quoi: 'local dictation (SenseVoice ONNX), optional “Voice input” bundle', paquet: 'dsh-voice', livre: true }],
  },
  serveur: { perime: false, demarrageServeur: 1, installation: 2 },
  journal: [
    { date: '2026-10-03T10:00:00.000Z', quoi: 'moteur', de: '0.1.7', vers: '0.2.0-rc.2', resultat: 'reussi' },
    { date: '2026-10-01T09:30:00.000Z', quoi: 'plugin', de: 'aaaaaaa', vers: 'bbbbbbb', resultat: 'echec', raison: 'boot échoué, photo remise' },
    { date: '2026-09-30T08:00:00.000Z', quoi: 'plugin', de: '—', vers: 'aaaaaaa', resultat: 'reussi', raison: 'installation' },
  ],
}
const avec = (extra) => ({ ...ETAT, ...extra })
const DEPASSE = avec({
  problemes: ['2 Kybernos packages of the profile are pinned to a different version than the engine.', 'Package @local/kybernos-flow is not linked to the profile.'],
  niveau: 'Partial', maj: { niveau: 'Recommended', cible: '0.2.0-rc.2', note: 'A newer engine version would re-enable the patches that are not applied.' },
})
const HORS_ZONE = avec({
  compat: { min: '0.1.6-alpha.2', max: '0.2.0-rc.2', horsZone: true }, niveau: 'Out of range',
  problemes: ['Engine version (0.3.0) has never been tested with this plugin.'], global: '0.3.0',
  maj: { niveau: 'Recommended', cible: '0.2.0-rc.2', note: 'Engine outside the supported range — go back to the tested version or wait for a matching plugin.' },
})

const rendrePage = (etat, langue = 'en', props = {}) => {
  lang = langue
  return monter(createElement(T.Page, { etat, onRafraichir: () => {}, charge: false, ...props })).tree
}
const panneau = (tree) => parKb(tree, 'maintenance-details')[0]
const dansPanneau = (tree, kb) => parKb(panneau(tree), kb).length

console.log('── host: the shipped version ──')
{
  const lu = (contenu) => lireVersion('VERSION', () => contenu)
  check('a semver is read, trimmed', lu('1.0.0-beta.1\n') === '1.0.0-beta.1')
  check('a stable semver', lu('2.3.4') === '2.3.4')
  check('build metadata is a semver too (the packager writes 0.0.0-dev+<date> when there is no VERSION)', lu('0.0.0-dev+2026-10-04\n') === '0.0.0-dev+2026-10-04')
  check('an empty file is not a version', lu('\n') === null)
  check('garbage is not a version', lu('hello') === null && lu('1.0') === null && lu('v1.0.0') === null && lu('1.0.0 beta') === null)
  check('an unreadable file gives null, never throws', lireVersion('/nope', () => { throw new Error('ENOENT') }) === null)
  const reel = lireVersion(join(REPO, 'VERSION'))
  check('the repo-root VERSION (shipped in the archive root) is a semver', reel !== null, reel)
  check('the host state exposes it as `version`, next to the git hash `plugin`', /const version = lireVersion\(VERSION_CHEMIN\)/.test(HOST) && /global, plugin, version,/.test(HOST) && /VERSION_CHEMIN = join\(REPO, 'VERSION'\)/.test(HOST))
  check('the host measures, and its only write is the one switch of the automatic check (one atomic file, nothing else deleted or appended)', /req\.method !== 'GET'/.test(HOST) && !/appendFile|unlink|rmSync/.test(HOST) && (HOST.match(/writeFileSync\(/g) || []).length === 1 && /FICHIER_REGLAGE = join\(DSH_HOME, 'kybernos', 'update-check\.json'\)/.test(HOST) && /renameSync\(tmp, fichier\)/.test(HOST))
  check('a write needs a browser\'s Origin, and a body of { autoCheck: boolean } only', /req\.headers\.origin \|\| ''\) === ''\) \{ envoyer\(res, 403/.test(HOST) && /typeof demande\.autoCheck !== 'boolean'/.test(HOST))
}

console.log('── pure logic ──')
{
  lang = 'en'
  // One release, one spelling (audit 2026-10-16: the line said « 1.0.0 · beta 9 », the tile « 1.0.0-beta.9 », the details a git hash).
  check('line: the exact version, as the tile says it (« Version 1.0.0-beta.1 »), not a rewritten one', T.ligneVersion('1.0.0-beta.1') === 'Version 1.0.0-beta.1', T.ligneVersion('1.0.0-beta.1'))
  check('line: a stable version, a release candidate and a dev build are shown as they are', T.ligneVersion('2.0.0') === 'Version 2.0.0' && T.ligneVersion('0.2.0-rc.2') === 'Version 0.2.0-rc.2' && T.ligneVersion('0.0.0-dev+2026-10-04') === 'Version 0.0.0-dev+2026-10-04')
  check('line: a hash is shown as it is, the host\'s « unknown » reads « unknown »', T.ligneVersion('a1b2c3d') === 'Version a1b2c3d' && T.ligneVersion('unknown') === 'Version unknown')
  lang = 'fr'
  check('line (fr): the host\'s English « unknown » is shown in French', T.ligneVersion('unknown') === 'Version inconnu')
  check('Kybernos number: the semver when the host read one', T.versionPlugin({ version: '1.0.0-beta.1', plugin: 'a1b2c3d' }) === '1.0.0-beta.1')
  check('Kybernos number: else the git hash the state already has', T.versionPlugin({ version: null, plugin: 'a1b2c3d' }) === 'a1b2c3d' && T.versionPlugin({ plugin: 'a1b2c3d' }) === 'a1b2c3d')
  check('Kybernos number: nothing is invented', T.versionPlugin({}) === 'unknown' && T.versionPlugin({ version: '', plugin: '' }) === 'unknown')
  {
    const APP = 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36 KybernosHost/0.1.0 (android) KybernosCaps/where'
    check('in the phone app, with no version file and no hash, the page shows the app\'s version (it read « Version unknown »)', T.versionPlugin({ version: null, plugin: 'unknown' }, APP) === '0.1.0' && T.versionPlugin({}, APP) === '0.1.0')
    check('...but the shipped semver and the git hash still come first', T.versionPlugin({ version: '1.0.0', plugin: 'a1b2c3d' }, APP) === '1.0.0' && T.versionPlugin({ plugin: 'a1b2c3d' }, APP) === 'a1b2c3d')
    check('outside the app nothing is invented', T.versionPlugin({ version: null, plugin: 'unknown' }, 'Mozilla/5.0 Chrome/130') === 'unknown' && T.versionApp('KybernosHost/9.9.9 (ios)') === '9.9.9' && T.versionApp('') === null)
  }
  check('tested zone text: min → max, min only, absent', T.zoneTexte({ min: '0.1.6', max: '0.2.0' }) === '0.1.6 → 0.2.0' && T.zoneTexte({ min: '0.1.6', max: null }) === '0.1.6' && T.zoneTexte(null) === '—' && T.zoneTexte({ min: null, max: null }) === '—')
  const s = (e) => { const r = T.statutDe(e); return r.tone + '/' + r.cle }
  check('status: in sync is green', s(ETAT) === 'ok/ok')
  check('status: engine ahead is blue, partial is orange', s(avec({ niveau: 'Compatible' })) === 'info/avancer' && s(avec({ niveau: 'Partial' })) === 'warn/partielle')
  check('status: out of range with its problem is red', s(HORS_ZONE) === 'bad/action')
  check('status: a problem turns it orange (to check), whatever the level', s(DEPASSE) === 'warn/afaire' && s(avec({ niveau: 'Perfect', problemes: ['x'] })) === 'warn/afaire')
  check('status: a problem with horsZone set is red', s(avec({ niveau: 'Compatible', problemes: ['x'], compat: { min: '1', max: '2', horsZone: true } })) === 'bad/afaire')
  check('status: unknown level is « to check » (tone unchanged from the old hero: green)', s(avec({ niveau: 'Unknown' })) === 'ok/inconnu')
  check('status: a state without problems array does not throw', T.statutDe({}).cle === 'inconnu')
  check('a host answer is a state only with problems[] and global', T.etatValide(ETAT) === true && T.etatValide({ erreur: 'boom' }) === false && T.etatValide(null) === false && T.etatValide({ problemes: [] }) === false && T.etatValide('x') === false)
  const st = new Map()
  const bon = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, v) }
  const casse = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
  check('disclosure memory: closed by default', T.lireOuvert(bon) === false)
  T.ecrireOuvert(bon, true)
  check('disclosure memory: open is remembered, closed too', T.lireOuvert(bon) === true && st.get(T.CLE_DETAILS) === '1' && (T.ecrireOuvert(bon, false), T.lireOuvert(bon) === false) && st.get(T.CLE_DETAILS) === '0')
  check('disclosure memory: storage that throws, or none, never throws', T.lireOuvert(casse) === false && T.lireOuvert(null) === false && (T.ecrireOuvert(casse, true), T.ecrireOuvert(null, true), true))
}

console.log('── the section ──')
{
  const enregistre = []
  const slots = { inject: (nom, fn) => { enregistre.push({ nom, ...fn() }) }, register: (meta, comp) => ({ meta, comp }) }
  lang = 'en'
  modele.apply({ slots })
  check('one section, same id and slot as before, same order', enregistre.length === 1 && enregistre[0].nom === 'settings.section' && enregistre[0].meta.id === 'kybernos-maintenance' && enregistre[0].meta.order === 13 && enregistre[0].meta.name === 'settings.section', enregistre.map((e) => e.meta))
  check('the label is « About » in English', enregistre[0].meta.label() === 'About', enregistre[0].meta.label())
  lang = 'fr'
  modele.apply({ slots })
  check('the label is « À propos » in French, for a section registered before the language changed too', enregistre[1].meta.label() === 'À propos' && enregistre[0].meta.label() === 'À propos', enregistre[1].meta.label())
  lang = 'de'
  modele.apply({ slots })
  check('any language but French falls back to English, like kbt', enregistre[2].meta.label() === 'About')
  check('inject: slots only', JSON.stringify(modele.inject) === JSON.stringify(['slots']))
  const sans = []
  const log = console.error
  console.error = (m) => sans.push(m)
  check('without the slots service nothing throws', (modele.apply({ slots: undefined }), true))
  console.error = log
  check('… and says so', sans.length === 1 && /slots service unavailable/.test(sans[0]))
  check('the label is the page title too', rendrePage(ETAT, 'en').kids.some((k) => typeof k !== 'string' && k.tag === 'h1' && texte(k) === 'About') && rendrePage(ETAT, 'fr').kids.some((k) => typeof k !== 'string' && k.tag === 'h1' && texte(k) === 'À propos'))
  check('the full-width rule of the page is still there', /\[data-slot="settings\.section"\]:has\(\.kbmz-page\)\{width:100%;max-width:none\}/.test(SOURCE))
}

console.log('── the page title: one head with the Suite, and no style of its own ──')
{
  win.__KB_HELP__ = { version: 1, ...fakeHelp(FAKE_REACT, (p) => createElement('i', { 'data-help-id': p.id })) }
  const withSuite = rendrePage(ETAT, 'en')
  delete win.__KB_HELP__
  const first = withSuite.kids.find((k) => typeof k !== 'string')
  check('with the Suite the first child is the head: the h1 in the shared class, then the « ? » of this bundle, in one line', first.props.className === 'kbhp-head' && first.kids[0].tag === 'h1' && first.kids[0].props.className === 'kbhp-title' && texte(first.kids[0]) === 'About' && first.kids[1].props['data-help-id'] === 'kybernos-maintenance')
  check('the page draws its head through pageHead, and no rule of the bundle sizes or weighs the title (the Settings frame sets it)', /pageHead\(\{ id: 'kybernos-maintenance', title: t\('titre'\), as: 'h1' \}\)/.test(SOURCE) && !/kbmz-titre/.test(SOURCE))
  check('the page that could not read its state keeps the same title (through pageHead, without the button)', /pageHead\(\{ title: t\('titre'\), as: 'h1' \}\)/.test(SOURCE))
}

console.log('── above the fold ──')
{
  const tree = rendrePage(ETAT, 'en')
  const horsPanneau = (kb) => parKb(tree, kb).filter((n) => parKb(panneau(tree), kb).indexOf(n) === -1)
  check('the page is the .kbmz-page root', tree.props.className === 'kbmz-page')
  const direct = tree.kids.filter((k) => typeof k !== 'string').map((k) => k.props.className || '')
  check('top level: title, identity, status, tiles, links, disclosure — in that order', JSON.stringify(direct) === JSON.stringify(['kbhp-title', 'kbmz-haut', 'kbmz-status', 'kbmz-tuiles', 'kbmz-liens', '']), direct)
  const marque = texte(parKb(tree, 'maintenance-brand')[0])
  check('without the brand component the wordmark is a plain « Kybernos » (30 px, bold)', marque === 'Kybernos' && parKb(tree, 'maintenance-brand')[0].kids[0].props.style.fontSize === 30 && parKb(tree, 'maintenance-brand')[0].kids[0].props.style.fontWeight === 700)
  check('version line under the wordmark: the exact version, the same string as the Kybernos tile', texte(parKb(tree, 'maintenance-version')[0]) === 'Version 1.0.0-beta.1' && texte(parClasse(tree, 'kbmz-tuile-v').find((t) => texte(t) === '1.0.0-beta.1') || '') === '1.0.0-beta.1')
  const verifier = parKb(tree, 'maintenance-refresh')
  check('exactly one « Check now », in the identity block, enabled', verifier.length === 1 && texte(verifier[0]) === 'Check now' && verifier[0].props.disabled === false && parClasse(tree, 'kbmz-haut')[0].kids.includes(verifier[0]))
  check('« Check now » is a real button of type button', verifier[0].tag === 'button' && verifier[0].props.type === 'button')
  check('while loading it is disabled and says …', (() => { const t2 = rendrePage(ETAT, 'en', { charge: true }); const b = parKb(t2, 'maintenance-refresh')[0]; return b.props.disabled === true && texte(b) === '…' })())
  const statut = parKb(tree, 'maintenance-status')
  check('ONE status block, green, with state and one-line verdict', statut.length === 1 && statut[0].props['data-tone'] === 'ok' && texte(parClasse(statut[0], 'kbmz-kicker')[0]) === 'In sync' && texte(parClasse(statut[0], 'kbmz-verdict')[0]) === 'All good — engine and plugin in sync')
  check('green and nothing to do: no action hint', parKb(tree, 'maintenance-copy-upgrade').length === 0)
  const tuiles = parClasse(tree, 'kbmz-tuile')
  check('three tiles: Engine, Kybernos (Suite), Tested zone', tuiles.length === 3 && tuiles.map((x) => texte(parClasse(x, 'kbmz-tuile-l')[0])).join('|') === 'Engine|Kybernos (Suite)|Tested zone', tuiles.map(texte))
  check('tile values: engine version, shipped semver, min → max', tuiles.map((x) => texte(parClasse(x, 'kbmz-tuile-v')[0])).join('|') === '0.2.0-rc.2|1.0.0-beta.1|0.1.6-alpha.2 → 0.2.0-rc.2')
  // Batch 5 item 11 (owner, 2026-12-08): each part says when it was made; a dash when the host does not know, never a made-up date.
  const dateDe = (tr, cle) => texte(parKb(tr, 'maintenance-tile-' + cle + '-date')[0] || { kids: [] })
  check('dates: unknown → a dash under the engine and Kybernos', dateDe(tree, 'engine') === 'installed —' && /built —$/.test(dateDe(tree, 'kybernos')))
  {
    const avecDates = rendrePage(avec({ faitLe: { moteur: '2026-12-05T20:56:36.716Z', kybernos: '2026-12-08T20:26:14.000Z', kybernosSource: 'commit', promue: '2026-12-08T19:52:39.738Z' } }), 'en')
    check('dates: the engine\'s install date, Kybernos\'s commit and build date, and when it was put in the app', /^installed \d/.test(dateDe(avecDates, 'engine')) && /^a1b2c3d · built \d.*2026.* · put in your app \d/.test(dateDe(avecDates, 'kybernos')), [dateDe(avecDates, 'engine'), dateDe(avecDates, 'kybernos')])
    const archive = rendrePage(avec({ plugin: 'unknown', faitLe: { kybernos: '2026-12-08T20:26:14.000Z', kybernosSource: 'version-file' } }), 'en')
    check('dates: an archive says the date of its VERSION file, not « built »', /^file of \d/.test(dateDe(archive, 'kybernos')), dateDe(archive, 'kybernos'))
    const avant = win.navigator
    win.navigator = { userAgent: 'Mozilla/5.0 (Macintosh) kybernos-desktop/0.1.0 Chrome/156 Electron/45.1.0' }
    const bureau = rendrePage(ETAT, 'en')
    win.navigator = avant
    check('desktop app: its own tile with the version from its user agent, and no tile in a browser', texte(parClasse(parKb(bureau, 'maintenance-tile-desktop')[0], 'kbmz-tuile-v')[0]) === '0.1.0' && parKb(tree, 'maintenance-tile-desktop').length === 0)
  }
  const liens = texte(parKb(tree, 'maintenance-links')[0])
  check('links row: licence, trademark policy, modules', liens === 'License Apache-2.0Trademark policyModules: Kybernos Suite', liens)
  check('links are plain text: no anchor, no button, no handler', trouver(parKb(tree, 'maintenance-links')[0], (x) => x.tag === 'a' || x.tag === 'button' || x.props.onClick !== undefined || x.props.href !== undefined).length === 0)
  check('none of the technical cards leaks above the fold', ['maintenance-engine-card', 'maintenance-plugin-card', 'maintenance-compat-card', 'maintenance-update-card', 'maintenance-last-op', 'maintenance-journal', 'maintenance-contract-card', 'maintenance-compat-matrix', 'maintenance-surfaces', 'maintenance-copy'].every((kb) => horsPanneau(kb).length === 0), ['maintenance-last-op'].map(horsPanneau).map((x) => x.length))
  check('no old Simple/Advanced toggle anywhere (hook, pressed state, words)', parKb(tree, 'maintenance-vue-simple').length === 0 && parKb(tree, 'maintenance-vue-avance').length === 0 && trouver(tree, (x) => x.props['aria-pressed'] !== undefined).length === 0 && !/Simple|Advanced/.test(texte(tree)))
  const fr = rendrePage(ETAT, 'fr')
  check('French: title, tiles, links, status', texte(fr.kids[0]) === 'À propos' && parClasse(fr, 'kbmz-tuile').map((x) => texte(parClasse(x, 'kbmz-tuile-l')[0])).join('|') === 'Moteur|Kybernos (Suite)|Zone testée' && texte(parKb(fr, 'maintenance-links')[0]) === 'Licence Apache-2.0Politique de marqueModules : Kybernos Suite' && texte(parClasse(fr, 'kbmz-kicker')[0]) === 'Synchronisé')
  check('French: the check button and the disclosure', texte(parKb(fr, 'maintenance-refresh')[0]) === 'Vérifier maintenant' && texte(parKb(fr, 'maintenance-details-toggle')[0]).startsWith('Détails techniques'))
}

console.log('── the version when the host has no semver ──')
{
  const tree = rendrePage(avec({ version: null }), 'en')
  check('the line and the tile fall back to the git hash the state has', texte(parKb(tree, 'maintenance-version')[0]) === 'Version a1b2c3d' && parKb(tree, 'maintenance-version')[0].props.title === undefined && texte(parClasse(tree, 'kbmz-tuile-v')[1]) === 'a1b2c3d')
  check('… and an unknown plugin reads « unknown », not a made-up number', texte(parKb(rendrePage(avec({ version: null, plugin: 'unknown' }), 'en'), 'maintenance-version')[0]) === 'Version unknown')
  check('a missing compatibility range shows a dash in the tile', texte(parClasse(rendrePage(avec({ compat: null }), 'en'), 'kbmz-tuile-v')[2]) === '—')
}

console.log('── the status block: problems and the action hint ──')
{
  const tree = rendrePage(DEPASSE, 'en')
  const statut = parKb(tree, 'maintenance-status')[0]
  check('orange, state « To check », the first problem is the verdict', statut.props['data-tone'] === 'warn' && texte(parClasse(statut, 'kbmz-kicker')[0]) === 'To check' && texte(parClasse(statut, 'kbmz-verdict')[0]) === '2 Kybernos packages of the profile are pinned to a different version than the engine.')
  check('the other problems stay visible, in the status block', texte(parClasse(statut, 'kbmz-problemes')[0]) === 'Package @local/kybernos-flow is not linked to the profile.')
  const copier = parKb(statut, 'maintenance-copy-upgrade')
  check('« Copy the command » is the action hint when an update is advised, inside the status block', copier.length === 1 && texte(copier[0]) === 'Copy the command' && copier[0].props['data-primaire'] === 'true')
  const hz = parKb(rendrePage(HORS_ZONE, 'en'), 'maintenance-status')[0]
  check('out of range: red, « Action required », the problem as verdict, no empty list', hz.props['data-tone'] === 'bad' && texte(parClasse(hz, 'kbmz-kicker')[0]) === 'Action required' && texte(parClasse(hz, 'kbmz-verdict')[0]) === 'Engine version (0.3.0) has never been tested with this plugin.' && parClasse(hz, 'kbmz-problemes').length === 0)
  const sansCible = parKb(rendrePage(avec({ maj: { niveau: 'Possible', cible: null, note: 'x' } }), 'en'), 'maintenance-copy-upgrade')
  check('no target, no hint', sansCible.length === 0)
  check('partial level without problems: orange with its own sentence', texte(parClasse(rendrePage(avec({ niveau: 'Partial' }), 'en'), 'kbmz-verdict')[0]) === 'It starts, but some patches are not applied on this engine: updating is recommended.')
  check('unknown level no longer says « All good » next to « discrepancies »', texte(parClasse(rendrePage(avec({ niveau: 'Unknown' }), 'en'), 'kbmz-verdict')[0]) === 'Compatibility could not be measured: the compatibility range is missing from the repository.')
  const fr = parKb(rendrePage(DEPASSE, 'fr'), 'maintenance-status')[0]
  check('French: the host sentence is shown in French (the host speaks English)', texte(parClasse(fr, 'kbmz-verdict')[0]) === '2 paquets Kybernos du profil sont épinglés à une autre version que le moteur.' && texte(parKb(fr, 'maintenance-copy-upgrade')[0]) === 'Copier la commande')
}

console.log('── Technical details: ONE collapsed disclosure ──')
{
  stock.clear()
  const tree = rendrePage(ETAT, 'en')
  const bouton = parKb(tree, 'maintenance-details-toggle')
  const pan = parKb(tree, 'maintenance-details')
  check('exactly one disclosure button and one panel', bouton.length === 1 && pan.length === 1)
  check('a real button, collapsed by default', bouton[0].tag === 'button' && bouton[0].props.type === 'button' && bouton[0].props['aria-expanded'] === 'false' && pan[0].props.hidden === true)
  check('aria-controls points at the panel id', bouton[0].props['aria-controls'] === pan[0].props.id && pan[0].props.id === T.ID_DETAILS)
  check('label and hint text', texte(bouton[0]) === 'Technical detailscompatibility, last operation, journal', texte(bouton[0]))
  check('a chevron that rotates through CSS on aria-expanded, hidden from assistive tech', trouver(bouton[0], (x) => x.tag === 'svg' && x.props.className === 'kbmz-chev' && x.props['aria-hidden'] === 'true').length === 1 && /\.kbmz-toggle\[aria-expanded="true"\] \.kbmz-chev\{transform:rotate\(90deg\)\}/.test(SOURCE))
  check('the chevron respects reduced motion and right-to-left', /prefers-reduced-motion:reduce\)\{\.kbmz-chev\{transition:none\}/.test(SOURCE) && /html\[dir="rtl"\] \.kbmz-chev/.test(SOURCE))
  check('the hidden panel is really hidden by CSS (display:flex would override [hidden])', /\.kbmz-panel\[hidden\]\{display:none\}/.test(SOURCE))
  check('only ONE disclosure on the page: no native <details>, no other aria-expanded', trouver(tree, (x) => x.tag === 'details' || x.tag === 'summary').length === 0 && trouver(tree, (x) => x.props['aria-expanded'] !== undefined).length === 1)
  check('nothing was written to storage just by showing the page', stock.size === 0)

  // click: open, remembered; reopen: stays open; click again: closed, remembered
  const s = monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
  parKb(s.tree, 'maintenance-details-toggle')[0].props.onClick()
  check('click opens it: aria-expanded, panel visible', parKb(s.tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'true' && parKb(s.tree, 'maintenance-details')[0].props.hidden === false)
  check('… and the choice is remembered', stock.get(T.CLE_DETAILS) === '1')
  check('a new visit opens it right away', parKb(monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false })).tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'true')
  const s2 = monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
  parKb(s2.tree, 'maintenance-details-toggle')[0].props.onClick()
  check('click again closes it and remembers that too', parKb(s2.tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'false' && parKb(s2.tree, 'maintenance-details')[0].props.hidden === true && stock.get(T.CLE_DETAILS) === '0')
  check('then a new visit is closed', parKb(monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false })).tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'false')

  // storage that throws: closed, and the click still works
  stockageCasse = true
  const s3 = monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
  check('storage that throws: closed by default, no crash', parKb(s3.tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'false')
  parKb(s3.tree, 'maintenance-details-toggle')[0].props.onClick()
  check('… and the click still opens it for this visit', parKb(s3.tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'true')
  stockageCasse = false
  const sans = win.localStorage
  delete win.localStorage
  const s4 = monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
  parKb(s4.tree, 'maintenance-details-toggle')[0].props.onClick()
  check('no storage at all: still works', parKb(s4.tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'true')
  win.localStorage = sans
  stock.clear()
}

console.log('── Simple mode: the state, the versions and the tested range are inside « Technical details », closed ──')
{
  const racine = (classes, attributs = []) => ({ classList: { contains: (c) => classes.includes(c) }, hasAttribute: (a) => attributs.includes(a) })
  check('Simple is the display mode, or the app\'s Kaby mode while no mode is set (the Theme plugin\'s rule)', T.modeSimple(racine(['kb-simple'], ['data-kb-mode'])) === true && T.modeSimple(racine(['kb-kaby'])) === true && T.modeSimple(racine(['kb-simple'])) === true)
  check('… never in Complete, even in the Kaby app, nor with no class, nor with no page', T.modeSimple(racine(['kb-kaby'], ['data-kb-mode'])) === false && T.modeSimple(racine([])) === false && T.modeSimple(null) === false)
  stock.clear()
  stock.set(T.CLE_DETAILS, '1') // opened once in the full view: Simple still opens closed
  globalThis.document = { documentElement: racine(['kb-simple'], ['data-kb-mode']) }
  try {
    const s = monter(createElement(T.Page, { etat: DEPASSE, onRafraichir: () => {}, charge: false }))
    const direct = s.tree.kids.filter((k) => typeof k !== 'string').map((k) => k.props.className || '')
    check('top level: title, wordmark, links, disclosure: no status block, no tile', JSON.stringify(direct) === JSON.stringify(['kbhp-title', 'kbmz-haut', 'kbmz-liens', '']), direct)
    const bouton = parKb(s.tree, 'maintenance-details-toggle')[0]
    check('closed, whatever the full view remembered, and the button says « Technical details » alone', bouton.props['aria-expanded'] === 'false' && panneau(s.tree).props.hidden === true && texte(bouton) === 'Technical details', texte(bouton))
    check('the state, the version line, « Check now » and the three tiles are there once each, all inside the closed panel', ['maintenance-status', 'maintenance-version', 'maintenance-refresh', 'maintenance-tiles', 'maintenance-tile-zone'].every((kb) => parKb(s.tree, kb).length === 1 && dansPanneau(s.tree, kb) === 1))
    check('the wordmark stays on the page', parKb(s.tree, 'maintenance-brand').length === 1 && dansPanneau(s.tree, 'maintenance-brand') === 0)
    bouton.props.onClick()
    check('a tap opens it, without touching what the full view remembers', parKb(s.tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'true' && panneau(s.tree).props.hidden === false && stock.get(T.CLE_DETAILS) === '1')
    const avant = win.navigator
    win.navigator = { userAgent: 'Chrome/130 KybernosHost/0.1.0 (android)' }
    const ligne = (e) => texte(parKb(rendrePage(e, 'en'), 'maintenance-version')[0])
    check('in the phone app the folded line says the app\'s version too, once', ligne(ETAT) === 'Version 1.0.0-beta.1 · app 0.1.0' && ligne(avec({ version: null, plugin: 'unknown' })) === 'Version 0.1.0', [ligne(ETAT), ligne(avec({ version: null, plugin: 'unknown' }))])
    win.navigator = avant
    check('the next visit is closed again', parKb(monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false })).tree, 'maintenance-details-toggle')[0].props['aria-expanded'] === 'false')
  } finally { delete globalThis.document }
  stock.clear()
}

console.log('── nothing is lost: everything the old page showed is in the panel ──')
{
  const tree = rendrePage(ETAT, 'en')
  const kbs = ['maintenance-engine-card', 'maintenance-plugin-card', 'maintenance-compat-card', 'maintenance-update-card', 'maintenance-last-op', 'maintenance-journal', 'maintenance-contract-card', 'maintenance-compat-matrix', 'maintenance-surfaces']
  check('the 4 stat cards, last operation, earlier updates, contract, matrix and surfaces are all inside the panel', kbs.every((kb) => dansPanneau(tree, kb) === 1), kbs.map((kb) => kb + ':' + dansPanneau(tree, kb)))
  check('the update procedure (3 copy buttons) is inside the panel', dansPanneau(tree, 'maintenance-copy') === 3)
  const pan = texte(panneau(tree))
  check('engine card: version, registry note; plugin card: hash and range', pan.includes('0.2.0-rc.2') && pan.includes('up to date with the newest published (next 0.2.0-rc.2)') && pan.includes('a1b2c3d') && pan.includes('Supported engine range : 0.1.6-alpha.2 → 0.2.0-rc.2'))
  const carte = texte(parKb(tree, 'maintenance-plugin-card')[0])
  const contratCarte = texte(parKb(tree, 'maintenance-contract-card')[0])
  check('plugin card: the same version as the line and the tile; the build hash next to it, never instead of it', carte.includes('1.0.0-beta.1') && carte.includes('build a1b2c3d') && contratCarte.includes('1.0.0-beta.1') && !/Contract[^≥]*a1b2c3d/.test(contratCarte), carte)
  check('compatibility card: level, tested version', pan.includes('Perfect') && pan.includes('tested with the plugin: 0.2.0-rc.2'))
  check('update card: level and note', pan.includes('None') && pan.includes('Installed engine = newest published version, all channels.'))
  const dernier = texte(parKb(tree, 'maintenance-last-op')[0])
  check('last operation: the newest entry, from → to, result', dernier.includes('Last operation') && dernier.includes('2026-10-03 10:00') && dernier.includes('0.1.7 → 0.2.0-rc.2') && dernier.includes('✓ succeeded'))
  const avant = texte(parKb(tree, 'maintenance-journal')[0])
  check('earlier updates: every other journal entry, with its reason', avant.includes('Earlier updates') && avant.includes('aaaaaaa → bbbbbbb — boot échoué, photo remise') && avant.includes('✗ failed') && avant.includes('— → aaaaaaa — installation'))
  check('…and the newest entry is not repeated there', !avant.includes('0.1.7 → 0.2.0-rc.2'))
  const contrat = texte(parKb(tree, 'maintenance-contract-card')[0])
  check('contract: range, tested version, surfaces ratio, legend', contrat.includes('≥ 0.1.6-alpha.2  < 0.2.0-rc.2') && contrat.includes('10/11') && contrat.includes('tested together') && contrat.includes('must not run'))
  const mat = texte(parKb(tree, 'maintenance-compat-matrix')[0])
  check('matrix: every version row with level, detail and markers; the installed one is marked', mat.includes('0.2.0-rc.2  ●') && mat.includes('0.1.7') && mat.includes('Tested together, patches applied.') && mat.includes('Would start, with fewer patches.') && mat.includes('tested · installed · npm next') && parClasse(tree, 'kbmz-mat-ligne').filter((x) => x.props['data-here'] === 'true').length === 1)
  const surf = texte(parKb(tree, 'maintenance-surfaces')[0])
  check('surfaces: ratio, clean-backup count, native capabilities, overlaps', surf.includes('10/11 engine contracts compliant (4 measured on a clean backup)') && surf.includes('dsh-voice — local dictation (SenseVoice ONNX), optional “Voice input” bundle') && surf.includes('kybernos-slash overlaps the native “local dictation” (dsh-voice).'))
  check('the engine arrow keeps the registry tooltip', parClasse(tree, 'kbmz-fleche')[0].props.title === 'latest 0.1.7 · next 0.2.0-rc.2 · alpha —')
  check('an empty journal says so, once, and shows no earlier-updates card', (() => { const t2 = rendrePage(avec({ journal: [] }), 'en'); return texte(parKb(t2, 'maintenance-last-op')[0]).includes('No update recorded yet.') && parKb(t2, 'maintenance-journal').length === 0 })())
  check('a single entry: no earlier-updates card', parKb(rendrePage(avec({ journal: [ETAT.journal[0]] }), 'en'), 'maintenance-journal').length === 0)
  // A record whose « from » equals its « to » changed nothing: it must not be sold as an update (seen live on
  // 2026-10-21: « 0.2.0-rc.2 → 0.2.0-rc.2 ✓ succeeded »). A same-version entry WITH a reason is a re-touch, kept.
  {
    const noop = { date: '2026-10-03T14:29:00.000Z', de: '0.2.0-rc.2', vers: '0.2.0-rc.2', quoi: 'moteur', resultat: 'reussi', photo: null }
    const retouche = { date: '2026-10-02T10:00:00.000Z', de: '0.2.0-rc.2', vers: '0.2.0-rc.2', quoi: 'moteur', resultat: 'annule', raison: 'retouche(s) non posable(s)' }
    const t = rendrePage(avec({ journal: [ETAT.journal[0], noop, retouche] }), 'en')
    const bloc = parKb(t, 'maintenance-journal').length > 0 ? texte(parKb(t, 'maintenance-journal')[0]) : ''
    check('a journal line that changed nothing (from == to, no reason) is not shown as an update', !/0\.2\.0-rc\.2 → 0\.2\.0-rc\.2(?! — )/.test(bloc), bloc.slice(0, 240))
    check('a same-version line WITH a reason (a re-touch) is kept', /0\.2\.0-rc\.2 → 0\.2\.0-rc\.2 — retouche/.test(bloc), bloc.slice(0, 240))
  }
  check('a failed audit is reported, not hidden', texte(parKb(rendrePage(avec({ surfaces: { erreur: 'boom', ruptures: [], aVerifier: [], doublons: [], natifs: [] } }), 'en'), 'maintenance-surfaces')[0]).includes('Audit failed: boom'))
  const fr = texte(panneau(rendrePage(ETAT, 'fr')))
  // Every sentence the host writes is ENGLISH (decision D1); a French page shows it through the client's French tables. A sentence with no
  // entry would stay English in a French page. The frames are read from the host sources, so a new sentence fails here until it has its entry.
  const SURFACES = readFileSync(join(ICI, 'surfaces.mjs'), 'utf8')
  const PHRASES = [
    [' Kybernos packages of the profile are pinned to a different version than the engine.', HOST, '2 Kybernos packages of the profile are pinned to a different version than the engine.'],
    ['A Kybernos package of the profile is pinned to a different version than the engine.', HOST, 'A Kybernos package of the profile is pinned to a different version than the engine.'],
    [' is not linked to the profile.', HOST, 'Package @local/x is not linked to the profile.'],
    [' is not declared.', HOST, 'Bundle @local/x is not declared.'],
    ['has never been tested with this plugin.', HOST, 'Engine version (0.3.0) has never been tested with this plugin.'],
    ['The server started before the last update: it is still serving the old engine. Restart Kybernos.', HOST, 'The server started before the last update: it is still serving the old engine. Restart Kybernos.'],
    ['The installed engine cannot be found: the surface audit is not possible.', SURFACES, 'The installed engine cannot be found: the surface audit is not possible.'],
    ['is no longer true in the installed engine', SURFACES, 'Our patch: “a form” is no longer true in the installed engine (path/file.js).'],
    ['OVERLAP — ', SURFACES, 'OVERLAP — Our patch: the engine now carries “a form” (measured on the clean backup file.js.orig).'],
    ['measured on ${mesure}', SURFACES, 'OVERLAP — Our patch: the engine now carries “a form” (measured on the bare bench /x).'],
    ['found in the live engine, but no clean backup beside it', SURFACES, 'Our patch: “a form” found in the live engine, but no clean backup beside it — it may come from our own patch. To be confirmed on a bare 0.1.x.'],
    [' overlaps the native “', SURFACES, 'Our patch overlaps the native “a capability” (dsh-x).'],
  ]
  const hors = PHRASES.filter(([frame, source]) => !source.includes(frame)).map(([frame]) => frame)
  check('the sentences this test covers are still the ones the host writes', hors.length === 0, hors)
  const ANGLAIS = /is no longer true|OVERLAP|cannot be found|found in the live engine|is not declared|is not linked|has never been tested|started before|pinned to|overlaps the native/
  const dedans = (phrase, langue) => texte(parClasse(rendrePage(avec({ problemes: [phrase], couleur: 'orange' }), langue), 'kbmz-status')[0])
  check('in English a host sentence is shown as the host wrote it', PHRASES.every(([, , phrase]) => dedans(phrase, 'en').includes(phrase)), PHRASES.filter(([, , phrase]) => !dedans(phrase, 'en').includes(phrase)).map(([, , phrase]) => phrase.slice(0, 50)))
  const restes = PHRASES.map(([, , phrase]) => [phrase, dedans(phrase, 'fr')]).filter(([, vu]) => ANGLAIS.test(vu)).map(([phrase]) => phrase.slice(0, 50))
  check('in French, none of the host sentences stays English (problems list and the engine surfaces)', restes.length === 0, restes)
  check('French: the plural and the singular of the pinned packages, « tu » for the restart', dedans('A Kybernos package of the profile is pinned to a different version than the engine.', 'fr').includes('Un paquet Kybernos du profil est épinglé à une autre version que le moteur.') && dedans('The server started before the last update: it is still serving the old engine. Restart Kybernos.', 'fr').includes('Redémarre Kybernos.'))
  check('French: a quoted piece of the audit is translated inside its frame', dedans('Our patch: “the session host accepts edit / remove / steer” is no longer true in the installed engine (x.js).', 'fr').includes('« l’hôte de session accepte edit / remove / steer » n’est plus vrai dans le moteur installé (x.js).') && dedans('queue-move patch: “no native queue move (no "move" case)” is no longer true in the installed engine (x.js).', 'fr').includes('retouche queue-move : « aucun déplacement de file natif (pas de case "move") »'))
  check('French: the clean-backup and bare-bench variants of the overlap', dedans(PHRASES[8][2], 'fr').includes('DOUBLON — ') && dedans(PHRASES[8][2], 'fr').includes('sauvegarde vierge file.js.orig') && dedans(PHRASES[9][2], 'fr').includes('banc nu /x'))
  // Everything the audit module can quote (a probe, a native capability) has a French twin in the client: no English piece stays in a French sentence.
  const { SONDES, NATIFS } = await import('./surfaces.mjs')
  const pieces = [...SONDES.flatMap((p) => [p.quoi, p.notre]), ...NATIFS.flatMap((n) => [n.quoi, n.notre])]
  const identiques = (piece) => piece === 'kybernos-skills' || /^(?:sessionVisible|deriveFlat)\(/.test(piece) // code, the same in both languages
  const sansFrancais = pieces.filter((piece) => !identiques(piece)).filter((piece) => dedans(`${piece} overlaps the native “x” (p).`, 'fr').includes(piece))
  check('every probe and capability the audit can quote is translated in French', sansFrancais.length === 0, sansFrancais)
  check('French panel: titles and host sentences', fr.includes('Mises à jour précédentes') && fr.includes('Surfaces du moteur') && fr.includes('Plage de moteurs supportée') && fr.includes('à jour de la plus récente publiée (next 0.2.0-rc.2)'))
  // The levels are data (the tones, the notch bar and the badge colours read them): the host sends English words, a French page shows these.
  const niveaux = ['Perfect', 'Compatible', 'Partial', 'Out of range', 'Unknown', 'None', 'Possible', 'Recommended', 'Required']
  check('the host speaks English: no French level word is left in the host', !/Parfaite|Partielle|Hors zone|Inconnue|Aucune|Recommandée|Requise/.test(HOST) && niveaux.every((n) => HOST.includes("'" + n + "'")), niveaux.filter((n) => !HOST.includes("'" + n + "'")))
  const FR_ATTENDU = { Perfect: 'Parfaite', Compatible: 'Compatible', Partial: 'Partielle', 'Out of range': 'Hors zone', Unknown: 'Inconnue', None: 'Aucune', Possible: 'Possible', Recommended: 'Recommandée', Required: 'Requise' }
  const badge = (n, langue) => texte(parClasse(parKb(rendrePage(avec({ versions: [{ v: '9.9.9', niveau: n, detail: '', repere: 'tested' }] }), langue), 'maintenance-compat-matrix')[0], 'kbmz-badge')[0])
  check('a level is shown as the host sent it in English, in French from the table', niveaux.every((n) => badge(n, 'en') === n && badge(n, 'fr') === FR_ATTENDU[n]), niveaux.map((n) => badge(n, 'en') + '/' + badge(n, 'fr')))
  const css = SOURCE.slice(SOURCE.indexOf('const CSS = `'), SOURCE.indexOf('`', SOURCE.indexOf('const CSS = `') + 14))
  const sansCouleur = [...niveaux, 'reussi', 'echec', 'retour-arriere'].filter((n) => !css.includes('data-niveau="' + n + '"'))
  check('every level and every journal result has a badge colour in the CSS (the selectors read the values the markup carries)', sansCouleur.length === 0, sansCouleur)
}

console.log('── the wordmark: shared brand component, never a throw ──')
{
  const wm = (props) => createElement('b', { 'data-wordmark': String(props.size) }, 'WM')
  win.__KB_BRAND__ = { Wordmark: wm, Mark: () => null }
  let tree = rendrePage(ETAT, 'en')
  const marque = parKb(tree, 'maintenance-brand')[0]
  check('with the brand component: it is rendered with size 30', trouver(marque, (x) => x.props['data-wordmark'] === '30').length === 1 && texte(marque) === 'WM')
  win.__KB_BRAND__ = { Wordmark: () => { throw new Error('broken wordmark') } }
  let jete = null
  try { tree = rendrePage(ETAT, 'en') } catch (e) { jete = e }
  check('a wordmark that throws is caught: text fallback, page intact', jete === null && texte(parKb(tree, 'maintenance-brand')[0]) === 'Kybernos' && parKb(tree, 'maintenance-status').length === 1, String(jete))
  win.__KB_BRAND__ = {}
  check('a brand object without Wordmark: text fallback', texte(parKb(rendrePage(ETAT, 'en'), 'maintenance-brand')[0]) === 'Kybernos')
  win.__KB_BRAND__ = null
  check('a null brand: text fallback', texte(parKb(rendrePage(ETAT, 'en'), 'maintenance-brand')[0]) === 'Kybernos')
  Object.defineProperty(win, '__KB_BRAND__', { get () { throw new Error('getter') }, configurable: true })
  jete = null
  try { tree = rendrePage(ETAT, 'en') } catch (e) { jete = e }
  check('a throwing getter is caught too', jete === null && texte(parKb(tree, 'maintenance-brand')[0]) === 'Kybernos', String(jete))
  delete win.__KB_BRAND__
  check('the page only ever uses the contract, never draws a logo (no svg besides the chevron, no image)', trouver(rendrePage(ETAT, 'en'), (x) => x.tag === 'svg').length === 1 && trouver(rendrePage(ETAT, 'en'), (x) => x.tag === 'img').length === 0)
}

console.log('── the parts other bundles file under About (item 28) ──')
{
  const A = () => createElement('p', { 'data-kb': 'part-a' }, 'Part A')
  const B = () => createElement('p', { 'data-kb': 'part-b' }, 'Part B')
  const Boom = () => { throw new Error('boom') }
  const blocs = (tree) => parKb(tree, 'about-extras')
  check('no list on the window: no block, the page is as it was', blocs(rendrePage(ETAT, 'en')).length === 0)
  win.__KB_ABOUT_EXTRA__ = []
  check('an empty list: no block either', blocs(rendrePage(ETAT, 'en')).length === 0)
  win.__KB_ABOUT_EXTRA__ = [{ id: 'b', order: 30, component: B }, { id: 'a', order: 20, component: A }, null, 'x', { id: '', component: A }, { id: 'no-component' }, { id: 'boom', order: 25, component: Boom }]
  const tree = rendrePage(ETAT, 'en')
  const direct = tree.kids.filter((k) => typeof k !== 'string').map((k) => k.props.className || '')
  check('one block, right after the links row and before the disclosure (the rest of the order is the page\'s own)', blocs(tree).length === 1 && JSON.stringify(direct) === JSON.stringify(['kbhp-title', 'kbmz-haut', 'kbmz-status', 'kbmz-tuiles', 'kbmz-liens', 'kbmz-extras', '']), direct)
  check('the parts come in their order (20 before 30), an entry that is not an object, has no id or has no component is left out, and the one that throws draws nothing', blocs(tree)[0].kids.map(texte).join('|') === 'Part A|Part B', blocs(tree)[0].kids.map(texte))
  check('a part that throws is cut off by the boundary: the others and the page stay', parKb(tree, 'part-a').length === 1 && parKb(tree, 'part-b').length === 1 && parKb(tree, 'maintenance-status').length === 1)
  // a part filed AFTER the page opened is drawn when the event is heard (load order is not promised)
  const entendus = []
  win.addEventListener = (ev, fn) => { entendus.push({ ev, fn }) }
  win.removeEventListener = () => {}
  win.__KB_ABOUT_EXTRA__ = []
  const s2 = monter(createElement(T.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
  const ecoute = entendus.find((e) => e.ev === 'kb-about-extra')
  check('the page listens to kb-about-extra', ecoute !== undefined && blocs(s2.tree).length === 0)
  win.__KB_ABOUT_EXTRA__.push({ id: 'a', order: 1, component: A })
  ecoute.fn()
  check('a part filed after the page opened is drawn once the event is heard', parKb(s2.tree, 'part-a').length === 1)
  win.__KB_ABOUT_EXTRA__.length = 0
  ecoute.fn()
  check('...and gone once it is taken back', parKb(s2.tree, 'part-a').length === 0 && blocs(s2.tree).length === 0)
  // the state that cannot be read must not hide account and help
  win.__KB_ABOUT_EXTRA__ = [{ id: 'a', order: 1, component: A }]
  modele.apply({ slots: { inject: (nom, fn) => { entendus.push({ page: fn() }) }, register: (meta, comp) => ({ meta, comp }) } })
  const Section2 = entendus.filter((e) => e.page !== undefined).pop().page.comp
  reponse = 'reseau-ko'
  lang = 'en'
  const s3 = monter(createElement(Section2))
  await tick(); await tick()
  check('when the engine\'s state cannot be read, the page says so AND still draws the parts (account, help stay reachable)', texte(parKb(s3.tree, 'maintenance-status')[0]).includes('Status unavailable') && parKb(s3.tree, 'part-a').length === 1)
  check('the seam is documented where it is read', /window\.__KB_ABOUT_EXTRA__/.test(SOURCE) && /kb-about-extra/.test(SOURCE))
  delete win.__KB_ABOUT_EXTRA__
  delete win.addEventListener
  delete win.removeEventListener
  reponse = null
}

console.log('── the container: loading, failing, refreshing ──')
{
  const enregistre = []
  modele.apply({ slots: { inject: (nom, fn) => { enregistre.push(fn()) }, register: (meta, comp) => ({ meta, comp }) } })
  const Section = enregistre[0].comp
  lang = 'en'
  stock.clear()
  reponse = ETAT; appels = 0
  let s = monter(createElement(Section))
  check('first paint is the .kbmz-page placeholder (keeps the full-width rule working while loading)', s.tree.props.className === 'kbmz-page' && texte(s.tree) === '…')
  await tick(); await tick()
  check('the state is fetched once on mount, then the page shows it', appels === 1 && s.tree.props.className === 'kbmz-page' && parKb(s.tree, 'maintenance-status').length === 1)
  parKb(s.tree, 'maintenance-refresh')[0].props.onClick()
  await tick(); await tick()
  check('« Check now » fetches again', appels === 2 && parKb(s.tree, 'maintenance-status').length === 1)
  // the switch of the automatic check (A6-14): shown once the host answered, written on a press, never invented
  const carte = () => parKb(s.tree, 'maintenance-auto-update')
  const interrupteur = () => parKb(s.tree, 'maintenance-auto-switch')[0]
  check('the card of the automatic check is there, with a switch that reads ON (the host\'s default)', carte().length === 1 && interrupteur() !== undefined && interrupteur().props.role === 'switch' && interrupteur().props['aria-checked'] === 'true' && appelsReglage[0] === 'GET', appelsReglage)
  check('it says what is asked, of whom, and that nothing of the work goes', /GitHub/.test(texte(carte()[0])) && /npm registry/.test(texte(carte()[0])) && /Nothing about your work is sent/.test(texte(carte()[0])) && /every 6 hours/.test(texte(carte()[0])))
  // R-A6-05: the switch stops THREE requests (docs/privacy.md lists them: VERSION, `npm view`, the signed catalogue); the sentence under it names all three.
  // (docs/ is not in the bundle's archive: the list is compared with the page only where the repository is around.)
  let privacy = null
  try { privacy = readFileSync(new URL('../../docs/privacy.md', import.meta.url), 'utf8') } catch (e) { privacy = null }
  if (privacy !== null) {
    const asked = privacy.slice(privacy.indexOf('| Asked |')).split('\n').filter((l) => /^\| (The latest|The signed)/.test(l))
    check('docs/privacy.md lists three requests behind the switch', asked.length === 3, asked.length)
  }
  check('the sentence under the switch names the same three: the suite version, the engine version, the signed catalogue', /which suite version/.test(texte(carte()[0])) && /which engine version/.test(texte(carte()[0])) && /signed catalogue/.test(texte(carte()[0])) && /none of the three/.test(texte(carte()[0])), texte(carte()[0]))
  interrupteur().props.onClick()
  await tick(); await tick()
  check('pressing it posts { autoCheck: false } and then reads OFF, from what the host answered', appelsReglage[appelsReglage.length - 1] === 'POST {"autoCheck":false}' && interrupteur().props['aria-checked'] === 'false', appelsReglage)
  reglageReponse = { ok: false, erreur: 'boom' }
  interrupteur().props.onClick()
  await tick(); await tick()
  check('a refused write puts the switch back where it was (it never shows a state the host did not keep)', interrupteur().props['aria-checked'] === 'false', interrupteur().props['aria-checked'])
  // L3-03: the switch used to go back alone. Refused, lost and broken now each say so, under the switch, with the reason.
  const alerte = () => parKb(s.tree, 'maintenance-settings-error')
  check('...and says why: a visible alert under the switch with the host\'s own reason', alerte().length === 1 && alerte()[0].props.role === 'alert' && texte(alerte()[0]) === 'Setting not saved: boom', alerte().map(texte))
  reglageReponse = 'en-attente'
  interrupteur().props.onClick()
  await tick()
  check('...the next press clears the reason while it waits (it is not left under a switch that is working again)', alerte().length === 0 && interrupteur().props.disabled === true, alerte().map(texte))
  liberer()
  await tick(); await tick()
  check('...and a refusal again puts it back', alerte().length === 1)
  reglageReponse = 'reseau-ko'
  interrupteur().props.onClick()
  await tick(); await tick()
  check('the network down: the switch is back and the alert says the Kybernos server did not answer', interrupteur().props['aria-checked'] === 'false' && alerte().length === 1 && texte(alerte()[0]) === 'Setting not saved: the Kybernos server did not answer', alerte().map(texte))
  reglageReponse = 'vide-403'
  interrupteur().props.onClick()
  await tick(); await tick()
  check('an answer that is not JSON (an origin refused, empty body): the alert names its HTTP status', alerte().length === 1 && texte(alerte()[0]) === 'Setting not saved: unexpected answer from the server (HTTP 403)', alerte().map(texte))
  lang = 'fr'
  interrupteur().props.onClick()
  await tick(); await tick()
  check('in French the alert is French', alerte().length === 1 && texte(alerte()[0]) === 'Réglage non enregistré : réponse inattendue du serveur (HTTP 403)', alerte().map(texte))
  lang = 'en'
  reglageReponse = { ok: true, autoCheck: true }
  interrupteur().props.onClick()
  await tick(); await tick()
  check('a write that goes through leaves no alert behind and shows what the host kept', alerte().length === 0 && interrupteur().props['aria-checked'] === 'true', interrupteur().props['aria-checked'])
  reglageReponse = { ok: true, autoCheck: true }

  reglageReponse = { erreur: 'not found' }
  reponse = ETAT; appels = 0
  s = monter(createElement(Section))
  await tick(); await tick()
  check('a host without the route (an older one) shows the page and no card, no switch', parKb(s.tree, 'maintenance-status').length === 1 && carte().length === 0)
  reglageReponse = { ok: true, autoCheck: true }

  reponse = { erreur: 'boom' }; appels = 0
  s = monter(createElement(Section))
  await tick(); await tick()
  check('a host 500 ({ erreur }) shows « Status unavailable » with Check now — no crash', texte(parKb(s.tree, 'maintenance-status')[0]).includes('Status unavailable') && parKb(s.tree, 'maintenance-refresh').length === 1, texte(s.tree))
  reponse = ETAT
  parKb(s.tree, 'maintenance-refresh')[0].props.onClick()
  await tick(); await tick()
  check('… and Check now recovers the page once the host answers', parClasse(s.tree, 'kbmz-tuile').length === 3)

  reponse = 'reseau-ko'
  s = monter(createElement(Section))
  await tick(); await tick()
  check('a network failure shows the same message', texte(parKb(s.tree, 'maintenance-status')[0]).includes('Status unavailable'))
  lang = 'fr'
  s = monter(createElement(Section))
  await tick(); await tick()
  check('French: « État indisponible » and « Vérifier maintenant »', texte(parKb(s.tree, 'maintenance-status')[0]).includes('État indisponible') && texte(parKb(s.tree, 'maintenance-refresh')[0]) === 'Vérifier maintenant')
  lang = 'en'
  reponse = ETAT
  const sansFetch = globalThis.fetch
  globalThis.fetch = () => { throw new Error('fetch is not defined') }
  s = monter(createElement(Section))
  await tick()
  check('fetch that throws synchronously is caught', texte(parKb(s.tree, 'maintenance-status')[0]).includes('Status unavailable'))
  globalThis.fetch = sansFetch
}

console.log('── the language: French only for French, English for everything else (decision D1) ──')
{
  const motsDans = (resolver, extra = {}) => {
    const reel = {}
    const w = { __ModuleLoader__: { load: (def) => { reel.def = def } }, localStorage: fakeStorage, ...extra }
    if (resolver !== undefined) w.__KB_LANG_RESOLVE__ = resolver
    new Function('window', SOURCE)(w)
    const m = reel.def.factory((n) => { if (n === 'react') return FAKE_REACT; throw new Error('no ' + n) })
    return m.__test.motMaj({ etat: 'extraction' })
  }
  const FR = 'Extraction…'
  const EN = 'Extracting…'
  check('« kybernos » (the product\'s own French) and every fr tag read French', ['kybernos', 'fr', 'fr-CA', 'fr_FR', 'FR'].every((l) => motsDans(() => l) === FR), ['kybernos', 'fr', 'fr-CA', 'fr_FR', 'FR'].map((l) => motsDans(() => l)))
  check('English and every other language read English, translated or not', ['en', 'es', 'ar', 'zh', 'de', 'pt-BR'].every((l) => motsDans(() => l) === EN) && motsDans(() => 'es', { __KB_I18N_ACTIVE__: { lang: 'es', dict: { [FR]: 'Extrayendo…' } } }) === EN)
  check('a resolver that throws reads English, never French', motsDans(() => { throw new Error('not ready') }) === EN)
  check('no resolver at all (the main plugin is off) reads English', motsDans(undefined) === EN && motsDans(() => undefined) === EN && motsDans(() => '') === EN)
  check('the French register is « tu »: no « vous », no imperative in -ez', !/\b(?:vous|votre|vos)\b/i.test(SOURCE) && !/Redémarrez|Redéployez|Téléchargez|Récupérez|récupérez|lancez|Lancez|Réessayez|rechargez|Gardez|forcez|décompressez/.test(SOURCE))
}

console.log('── source guards ──')
{
  const dico = (nom) => { const i = SOURCE.indexOf('    const ' + nom + ' = {'); const j = SOURCE.indexOf('\n    }\n', i); return new Set([...SOURCE.slice(i, j).matchAll(/^ {6}([A-Za-z][A-Za-z0-9_.]*): '/gm)].map((m) => m[1])) }
  const fr = dico('FR')
  const en = dico('EN')
  check('FR and EN dictionaries have the same keys', fr.size > 40 && [...fr].every((k) => en.has(k)) && [...en].every((k) => fr.has(k)), [...fr].filter((k) => !en.has(k)).concat([...en].filter((k) => !fr.has(k))))
  const utilisees = new Set([...SOURCE.matchAll(/\bt\('([A-Za-z][A-Za-z0-9_.]*)'\)/g)].map((m) => m[1]))
  utilisees.add('moteur'); utilisees.add('plugin') // t(e.quoi): the journal says « moteur » or « plugin »
  check('every t(\'key\') exists in the dictionaries', [...utilisees].every((k) => fr.has(k)), [...utilisees].filter((k) => !fr.has(k)))
  check('no dead key left in the dictionaries', [...fr].every((k) => utilisees.has(k)), [...fr].filter((k) => !utilisees.has(k)))
  check('the old toggle left nothing behind', !/vueSimple|vueAvance|setVue|kbmz-seg|maintenance-vue/.test(SOURCE))
  const css = SOURCE.slice(SOURCE.indexOf('const CSS = `'), SOURCE.indexOf('`', SOURCE.indexOf('const CSS = `') + 14))
  const code = SOURCE.replace(css, '')
  const classes = new Set([...css.matchAll(/\.(kbmz-[a-z0-9-]+)/g)].map((m) => m[1]))
  const mortes = [...classes].filter((c) => !code.includes(c))
  check('no dead CSS class (each .kbmz-* rule is used by the markup)', mortes.length === 0, mortes)
  const manque = [...code.matchAll(/className: '(kbmz-[a-z0-9-]+)'/g)].map((m) => m[1]).filter((c) => !classes.has(c))
  check('every class the markup uses is styled', manque.length === 0, [...new Set(manque)])
  // The page reads /state; the update notice (own feature, same bundle) reads /update, asks the Suite's signed catalogue and, only
  // when the user presses "Update now", starts and follows the Suite's own update. Nothing else leaves the page.
  // `fetch('…')` and the `.appel('…')` of the click flows (the same call, with the fetch handed in as a seam for the tests): both are audited.
  const appelsReseau = [...SOURCE.matchAll(/(?:fetch|\.appel)\('([^']+)'/g)].map((m) => m[1].split('?')[0])
  const attendus = ['/kybernos-cloud/computer/update', '/kybernos-cloud/computer/update/start', '/kybernos-hub/catalogue/refresh', '/kybernos-hub/engine', '/kybernos-hub/update', '/kybernos-hub/update/status', '/kybernos-hub/update/status', '/kybernos-maintenance/settings', '/kybernos-maintenance/settings', '/kybernos-maintenance/stable', '/kybernos-maintenance/stable', '/kybernos-maintenance/state', '/kybernos-maintenance/update']
  check('the module only touches the page: no engine patch, and the only network calls are the maintenance reads and the Suite\'s own routes', !/XMLHttpRequest|WebSocket|eval\(|new Function/.test(SOURCE) && appelsReseau.slice().sort().join() === attendus.join(), appelsReseau)
  // A6-14: the scheduled check (launch, every 6 h, back to the tab) is `auto`; the person's own is not; a « disabled » answer ends it before the hub is asked
  check('the scheduled check says so (auto=1), the person\'s own never does, and « disabled » stops it before the Suite\'s catalogue is asked', /updFetch\(force, manual !== true\)/.test(SOURCE) && /'\?auto=1' \+ \(force === true/.test(SOURCE) && SOURCE.indexOf("if (j.desactive === true) return null") > 0 && SOURCE.indexOf("if (j.desactive === true) return null") < SOURCE.indexOf("fetch('/kybernos-hub/catalogue/refresh'"))
  check('the writes (refresh, update, engine fix) are POSTs to the Suite, and "Update now" asks for an explicit confirm', /fetch\('\/kybernos-hub\/catalogue\/refresh', \{ method: 'POST'/.test(SOURCE) && /\.appel\('\/kybernos-hub\/update', \{ method: 'POST'/.test(SOURCE) && /\.appel\('\/kybernos-hub\/engine', \{ method: 'POST'/.test(SOURCE) && /confirm: true/.test(SOURCE))
  // The About page keeps ONE key (the disclosure). The update notice keeps three more: snooze and skip in localStorage
  // (its own lsGet/lsSet helpers) and the once-per-session card flag in sessionStorage; no other code reaches storage.
  const cles = [...new Set([...SOURCE.matchAll(/'(kybernos\.(?:maintenance|update)\.[a-z]+)'/g)].map((m) => m[1]))].sort()
  check('storage keys are the disclosure one and the three of the update notice, nothing else', cles.join() === 'kybernos.maintenance.details,kybernos.update.card,kybernos.update.skip,kybernos.update.snooze' && T.CLE_DETAILS === 'kybernos.maintenance.details', cles)
  check('localStorage is reached from exactly three places (disclosure helper, update get and set)', (SOURCE.match(/window\.localStorage/g) || []).length === 3)
}

console.log('── optional: the same tree through the real React ──')
{
  let React = null
  let serveur = null
  try {
    const req = createRequire(import.meta.url)
    React = req('react')
    serveur = req('react-dom/server')
  } catch (e) { React = null }
  if (React === null || serveur === null) {
    console.log('SKIPPED: the About page through the real React — react and react-dom are not on NODE_PATH')
  } else {
    const reel = {}
    const w2 = { __ModuleLoader__: { load: (def) => { reel.def = def } }, __KB_LANG_RESOLVE__: () => 'en', localStorage: undefined }
    new Function('window', SOURCE)(w2)
    const m2 = reel.def.factory((n) => React)
    const html = serveur.renderToStaticMarkup(React.createElement(m2.__test.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
    check('real React: renders without throwing, title About', html.includes('>About</h1>'))
    check('real React: the disclosure is a collapsed button controlling a hidden panel', /<button[^>]*aria-expanded="false"[^>]*aria-controls="kbmz-details"/.test(html) || /<button[^>]*aria-controls="kbmz-details"[^>]*aria-expanded="false"/.test(html))
    check('real React: the panel is hidden', /id="kbmz-details"[^>]*hidden=""/.test(html) || /hidden=""[^>]*id="kbmz-details"/.test(html))
    check('real React: wordmark fallback, version line and three tiles', html.includes('>Kybernos</span>') && html.includes('Version 1.0.0-beta.1') && (html.match(/class="kbmz-tuile"/g) || []).length === 3)
    w2.__KB_BRAND__ = { Wordmark: ({ size }) => React.createElement('i', { 'data-size': size }, 'KB'), Mark: () => null }
    const html2 = serveur.renderToStaticMarkup(React.createElement(m2.__test.Page, { etat: ETAT, onRafraichir: () => {}, charge: false }))
    check('real React: the shared Wordmark is used with size 30', html2.includes('<i data-size="30">KB</i>'))
  }
}

// ── the notification follows the signed release ────────────────────────────
console.log('update notification: the signed release decides')
{
  const hote = { ok: true, checkedAt: 'T', pack: { installee: '1.0.0-beta.2', latest: '1.0.0-beta.2', disponible: false, joignable: true, depot: 'https://example.test/r', git: false }, moteur: {}, pending: null }
  const signee = (o) => ({ cle: true, evaluation: 'ok', suite: '1.0.0-beta.3', plusRecent: true, miseAJour: { possible: true, raison: null }, ...o })
  const f = T.fusionnerSigne(hote, signee({}))
  check('a newer signed release is announced as a Kybernos update', f.pending !== null && f.pending.kind === 'kybernos' && f.pending.cible === '1.0.0-beta.3' && f.pending.installee === '1.0.0-beta.2' && f.pending.requis === false, f.pending)
  check('and the pack says it is signed and that this install can apply it', f.pack.signe === true && f.pack.applicable === true && f.pack.disponible === true && f.pack.latest === '1.0.0-beta.3', f.pack)
  const dev = T.fusionnerSigne(hote, signee({ miseAJour: { possible: false, raison: 'development-checkout' } }))
  check('a development checkout is told it cannot apply it (git steps stay)', dev.pending !== null && dev.pack.applicable === false && dev.pack.raison === 'development-checkout', dev.pack)
  check('nothing newer: the host answer is returned untouched', T.fusionnerSigne(hote, signee({ plusRecent: false })) === hote)
  check('no key / no release: untouched', T.fusionnerSigne(hote, { cle: false, evaluation: 'aucune', suite: null, plusRecent: false }) === hote)
  check('no distant block: untouched', T.fusionnerSigne(hote, null) === hote && T.fusionnerSigne(hote, undefined) === hote)
  check('suite version not a string: untouched', T.fusionnerSigne(hote, signee({ suite: 3 })) === hote)
  const sansVersion = { ...hote, pack: { ...hote.pack, installee: null } }
  check('installed version unknown: nothing is made up', T.fusionnerSigne(sansVersion, signee({})) === sansVersion)
  check('the host announcement of a newer engine is not hidden by an up-to-date signed suite', (() => { const m = { ...hote, pending: { kind: 'moteur', cible: '0.2.1', installee: '0.2.0', requis: false, note: '' } }; return T.fusionnerSigne(m, signee({ plusRecent: false })).pending.kind === 'moteur' })())
  check('the words of each step (fr/en) never print "undefined"', ['telechargement', 'extraction', 'installation', 'termine', 'echec'].every((e) => { const t = T.motMaj({ etat: e, version: '1.0.0-beta.3', erreur: 'x' }); return t.length > 0 && !/undefined|null/.test(t) }))
  check('idle says nothing', T.motMaj({ etat: 'idle' }) === '' && T.motMaj(null) === '')
}

// ── hosted instances, and "Update now" that also restarts ───────────────────
console.log('update: hosted instance and one-click restart')
{
  const hote = { ok: true, checkedAt: 'T', pack: { installee: '1.0.0-beta.4', latest: '1.0.0-beta.4', disponible: false, joignable: true, depot: 'https://github.com/kybernos-app/kybernos-plugins', git: false }, moteur: {}, pending: null }
  const signee = (o) => ({ cle: true, evaluation: 'ok', suite: '1.0.0-beta.5', plusRecent: true, miseAJour: { possible: true, raison: null }, hebergement: { heberge: false, raison: null }, ...o })
  const hebergee = { heberge: true, raison: 'coolify' }

  const local = T.fusionnerSigne(hote, signee({}))
  check('MODE: a local install the Suite can update from here is "suite" (one click)', T.modeMiseAJour(local) === 'suite')
  const heb = T.fusionnerSigne(hote, signee({ hebergement: hebergee, miseAJour: { possible: false, raison: 'hosted-instance' } }))
  check('MODE: a hosted instance with a newer signed release is "heberge" (rebuild it), not a git or archive procedure', T.modeMiseAJour(heb) === 'heberge' && heb.pack.heberge === true && heb.pack.applicable === false && heb.pack.raison === 'hosted-instance', JSON.stringify(heb.pack))
  const hebGit = T.fusionnerSigne({ ...hote, pack: { ...hote.pack, git: true } }, signee({ hebergement: hebergee, miseAJour: { possible: false, raison: 'hosted-instance' } }))
  check('MODE: hosted wins over a git checkout (the image of a hosted instance is often built from a clone)', T.modeMiseAJour(hebGit) === 'heberge')
  const dev = T.fusionnerSigne({ ...hote, pack: { ...hote.pack, git: true } }, signee({ miseAJour: { possible: false, raison: 'development-checkout' } }))
  check('MODE: a development checkout stays "git" (its steps are unchanged)', T.modeMiseAJour(dev) === 'git')
  check('MODE: an unpacked archive that cannot be updated from here stays "archive"', T.modeMiseAJour({ ...local, pack: { ...local.pack, applicable: false } }) === 'archive')
  check('MODE: an engine update is "moteur", nothing pending is null', T.modeMiseAJour({ ...hote, pending: { kind: 'moteur', cible: '0.2.1' } }) === 'moteur' && T.modeMiseAJour(hote) === null && T.modeMiseAJour(null) === null)
  // hosted is known from the hub even when nothing newer is signed (the host's own VERSION check can announce one)
  const annonce = { ...hote, pack: { ...hote.pack, latest: '1.0.0-beta.5', disponible: true }, pending: { kind: 'kybernos', cible: '1.0.0-beta.5', installee: '1.0.0-beta.4', requis: false, note: '' } }
  const marque = T.fusionnerSigne(annonce, signee({ plusRecent: false, hebergement: hebergee }))
  check('hosted is flagged even when the signed release has nothing newer', marque.pack.heberge === true && marque.pending === annonce.pending && T.modeMiseAJour(marque) === 'heberge')
  check('not hosted and nothing newer: the host answer is still returned untouched (same object)', T.fusionnerSigne(hote, signee({ plusRecent: false })) === hote)

  // the restart that follows the install
  const reponse = (statut, corps) => async () => ({ status: statut, json: async () => corps })
  check('RESTART: the hub confirms (200, ok:true) → true', await T.updRelancer(reponse(200, { ok: true })) === true)
  check('RESTART: no relaunch tool on this machine (500) → false, the dialog keeps saying "restart Kybernos"', await T.updRelancer(reponse(500, { ok: false, error: 'relaunch-tool-missing' })) === false)
  check('RESTART: a refusal (400/403/409) → false', await T.updRelancer(reponse(400, { ok: false })) === false && await T.updRelancer(reponse(403, { ok: false })) === false && await T.updRelancer(reponse(409, { ok: false })) === false)
  check('RESTART: a 200 that does not say ok → false', await T.updRelancer(reponse(200, {})) === false && await T.updRelancer(reponse(200, null)) === false)
  check('RESTART: a network error or a non-JSON answer → false, never a throw', await T.updRelancer(async () => { throw new Error('offline') }) === false && await T.updRelancer(async () => ({ status: 200, json: async () => { throw new Error('html') } })) === false)
  const vu = []
  await T.updRelancer(async (url, opts) => { vu.push([url, opts.method, JSON.parse(opts.body)]); return { status: 200, json: async () => ({ ok: true }) } })
  check('RESTART: it posts the explicit confirmation to the hub route', vu.length === 1 && vu[0][0] === '/kybernos-hub/relaunch' && vu[0][1] === 'POST' && vu[0][2].confirm === true, JSON.stringify(vu))
  const mots = T.motMaj({ etat: 'relance', version: '1.0.0-beta.5' })
  check('RESTART: the words say it is installed and restarting, in both languages, without "undefined"', /1\.0\.0-beta\.5/.test(mots) && !/undefined/.test(mots) && /(redémarre|restarting)/i.test(mots), mots)
}

console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)

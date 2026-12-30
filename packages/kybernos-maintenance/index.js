// ═══════════════════════════════════════════════════════════════════════════
// kybernos-maintenance — host. Measures; its one switch is the automatic update
// check. It also mounts the host-level memory/lesson janitor (janitor.mjs), which
// is SCAN-ONLY until the user approves a real cleaning run.
//
// Routes exposed (webServer):
//   GET  /kybernos-maintenance/state
//   GET/POST /kybernos-maintenance/stable   the one-click update of a promoted copy (stable-update.mjs)
//   GET  /kybernos-maintenance/update   (?auto=1 = the scheduled check: it asks nothing while the switch below is off)
//   GET|POST /kybernos-maintenance/settings   the switch « Check for updates automatically »: { autoCheck }, nothing else
//
// Answers the lifecycle state — the SAME reads as `doctor`: versions (engine,
// plugin), pin alignment, missing links/bundles, applied patches,
// compatibility, update journal. The GUI invents nothing, it shows what the
// robot measures. The sentences and the level words that reach the client are
// ENGLISH (decision D1: English is the base); a French page shows them through
// the client's French tables (FR_HOST / FR_HOST_RX / FR_LEVEL). The levels are
// Perfect, Compatible, Partial, Out of range, Unknown (compatibility) and
// None, Possible, Recommended, Required, Unknown (advised update).
// ═══════════════════════════════════════════════════════════════════════════

import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditerSurfaces } from './surfaces.mjs'
import { writeGuard } from './session-guard.mjs'
import { stableRoot, traiterStable } from './stable-update.mjs'
import { lireVersion } from './version.mjs'
import { manifesteDuCatalogue, manquants, nomsVoulus } from './voulus.mjs'
import { createJanitor } from './janitor.mjs'
// Hosted instance: also accept the authorities declared to DSH with --trusted-host. The core bundle publishes the predicate
// (kybernos-plugin/trusted-authority.mjs); absent or failing, it answers false and the guard stays loopback-only.
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs). DSH before 0.2.3 serves plugin routes BEFORE its own authentication, and a page that rebinds its own name to this machine
// (DNS rebinding) reaches them with its own name as Host, no cookie and, on a same-origin GET, no Origin (a browser sends none): a guard that looks at the
// Origin alone lets every read through. Every route of this bundle refuses a Host that is not this listener's (the port the socket is bound to, on
// 127.0.0.1 / localhost / [::1], or an authority declared with --trusted-host) before its own guard runs. A request with no socket (a test) is not judged.
const kbHostOK = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch (e) { return false }
}
// What `register` hands back takes the route off again. It is kept here and given to `ctx.effect` by `apply`, so that unloading the plugin removes every route it
// added: without it a hot reload met « duplicate exact route », logged « routes not mounted » and went on serving the OLD handlers (audit L4-05, L6-04).
const kbRetraits = []
const kbRetirerRoutes = () => { for (const retrait of kbRetraits.splice(0).reverse()) { try { retrait() } catch (e) { /* already gone */ } } }
const kbFenced = (service) => {
  if (service === null || service === undefined || typeof service.register !== 'function') return service
  const fence = (route) => (route !== null && typeof route === 'object' && typeof route.handler === 'function'
    ? Object.assign({}, route, {
      handler: (req, res, ...rest) => {
        if (kbHostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"origin refused"}') } catch (e) { /* closed */ }
          return undefined
        }
        return route.handler(req, res, ...rest)
      },
    })
    : route)
  return new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => { const retrait = target.register(fence(route)); if (typeof retrait === 'function') kbRetraits.push(retrait); return retrait } : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) })
}

const ICI = dirname(fileURLToPath(import.meta.url))
// bundles live in <repo>/packages/<name>: the repo root is two levels up
const REPO = resolve(ICI, '..', '..')
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const PROFIL_DIR = join(DSH_HOME, 'profiles', 'web')
const CYCLE_DIR = join(DSH_HOME, 'lifecycle')
const JOURNAL = join(CYCLE_DIR, 'journal.jsonl')
const PACKAGES = (() => { try { return JSON.parse(readFileSync(join(REPO, 'scripts', 'lifecycle-packages.json'), 'utf8')).packages } catch (e) { return [] } })()
const COMPAT_CHEMIN = join(REPO, 'dsh-compat.json')
// Written at the archive root by scripts/paquet.mjs, so it ships with the plugin.
const VERSION_CHEMIN = join(REPO, 'VERSION')

const run = (cmd, cwd) => new Promise((res) => {
  execFile(cmd[0], cmd.slice(1), { cwd, encoding: 'utf8', timeout: 60000 }, (err, stdout) =>
    res({ ok: !err, sortie: String(stdout || '') }))
})

// The same rule as the robot's gate (`scripts/lifecycle-engine.mjs`): an
// alphabetical comparison would make the Settings page say "inside the range"
// for a version the robot refuses (0.1.10 is later than 0.1.7, not the other
// way round). Duplicated on purpose: this plugin reads on its own, with no
// cross import.
export function comparerVersions (a, b) {
  const decouper = (v) => {
    const [noyau, ...reste] = String(v).split('-')
    return { nombres: noyau.split('.').map((x) => parseInt(x, 10) || 0), pre: reste.join('-') }
  }
  const x = decouper(a)
  const y = decouper(b)
  const n = Math.max(x.nombres.length, y.nombres.length)
  for (let i = 0; i < n; i += 1) {
    const dx = x.nombres[i] ?? 0
    const dy = y.nombres[i] ?? 0
    if (dx !== dy) return dx < dy ? -1 : 1
  }
  if (x.pre === y.pre) return 0
  if (x.pre === '') return 1
  if (y.pre === '') return -1
  const px = x.pre.split('.')
  const py = y.pre.split('.')
  const m = Math.max(px.length, py.length)
  for (let i = 0; i < m; i += 1) {
    if (px[i] === undefined) return -1
    if (py[i] === undefined) return 1
    const nx = /^\d+$/.test(px[i])
    const ny = /^\d+$/.test(py[i])
    if (nx && ny) { if (Number(px[i]) !== Number(py[i])) return Number(px[i]) < Number(py[i]) ? -1 : 1; continue }
    if (nx !== ny) return nx ? -1 : 1
    if (px[i] !== py[i]) return px[i] < py[i] ? -1 : 1
  }
  return 0
}

// `defaultMax`, when present and valid, separates the default stable ceiling
// from opt-in versions up to `max`. Above defaultMax only an exact `testees`
// string is supported. Without the field every earlier rule stays unchanged.
function plafondStableCompat (compat) {
  const dsh = compat !== null && typeof compat === 'object' && compat.dsh !== null && typeof compat.dsh === 'object' ? compat.dsh : null
  if (dsh === null) return null
  const plafond = dsh.defaultMax
  if (typeof plafond !== 'string' || plafond.trim() === '') return null
  if (dsh.min !== undefined && comparerVersions(plafond, dsh.min) < 0) return null
  if (dsh.max !== undefined && comparerVersions(plafond, dsh.max) > 0) return null
  return plafond
}

function horsZoneCompat (v, compat, plafond) {
  const dsh = compat !== null && typeof compat === 'object' && compat.dsh !== null && typeof compat.dsh === 'object' ? compat.dsh : null
  if (dsh === null) return false
  if (dsh.min !== undefined && comparerVersions(v, dsh.min) < 0) return true
  if (dsh.max !== undefined && comparerVersions(v, dsh.max) > 0) return true
  if (plafond === null || comparerVersions(v, plafond) <= 0) return false
  return !(Array.isArray(dsh.testees) && dsh.testees.includes(v))
}

/** Pure host measure of compatibility, update advice and the version matrix. */
export function evaluerCompatibilite ({ global, compat, distant }) {
  const dsh = compat !== null && typeof compat === 'object' && compat.dsh !== null && typeof compat.dsh === 'object' ? compat.dsh : null
  const aCompat = compat !== null && typeof compat === 'object' && compat.dsh !== undefined && compat.dsh !== null && typeof compat.dsh === 'object'
  const dist = distant !== null && typeof distant === 'object'
    ? distant
    : { ok: false, latest: null, alpha: null, next: null, derniere: null, canal: null }
  const plafond = plafondStableCompat(compat)
  const testees = dsh !== null && Array.isArray(dsh.testees) ? dsh.testees : []
  const triees = testees.filter((v) => typeof v === 'string').sort(comparerVersions)
  const testeeTous = triees.length > 0 ? triees[triees.length - 1] : null
  const testee = plafond === null
    ? testeeTous
    : (triees.filter((v) => comparerVersions(v, plafond) <= 0).pop() ?? plafond)
  const horsZoneV = (v) => aCompat && horsZoneCompat(v, compat, plafond)
  const horsZone = horsZoneV(global)
  const optInSupporte = plafond !== null && comparerVersions(global, plafond) > 0 && !horsZone

  let niveau = 'Unknown'
  if (!aCompat) niveau = 'Unknown'
  else if (horsZone) niveau = 'Out of range'
  else if (optInSupporte) niveau = 'Compatible'
  else if (testee !== null && comparerVersions(global, testee) === 0) niveau = 'Perfect'
  else if (testee !== null && comparerVersions(global, testee) > 0) niveau = 'Compatible'
  else niveau = 'Partial'

  const distantNote = (() => {
    if (!dist.ok || dist.derniere === null || dist.derniere === undefined) return null
    const c = comparerVersions(global, dist.derniere)
    if (c === 0) return dist.canal === 'latest'
      ? `up to date — latest published: ${dist.derniere}`
      : `up to date with the newest published (${dist.canal} ${dist.derniere})`
    if (c < 0) return `newest published: ${dist.derniere} (channel ${dist.canal} — ${horsZoneV(dist.derniere) ? 'outside the supported range' : 'within the range'})`
    return `ahead of the newest published (${dist.derniere})`
  })()

  let maj
  if (aCompat && dsh.min !== undefined && comparerVersions(global, dsh.min) < 0) {
    maj = { niveau: 'Required', cible: testee, note: `Minimum required by the plugin: ${dsh.min}.` }
  } else if (horsZone) {
    maj = { niveau: 'Recommended', cible: testee, note: 'Engine outside the supported range — go back to the tested version or wait for a matching plugin.' }
  } else if (optInSupporte) {
    maj = { niveau: 'None', cible: null, note: `Engine ${global} is a supported opt-in version above the default stable ceiling ${plafond}; no change is advised.` }
  } else if (!dist.ok || dist.derniere === null || dist.derniere === undefined) {
    maj = { niveau: 'Unknown', cible: null, note: 'npm registry unreachable — cannot tell whether an update exists.' }
  } else if (plafond !== null) {
    const candidates = [dist.latest, dist.next, dist.alpha, dist.derniere]
      .filter((v) => typeof v === 'string' && v !== '' && comparerVersions(v, plafond) <= 0 && !horsZoneV(v))
      .sort(comparerVersions)
    const publiee = candidates.length > 0 ? candidates[candidates.length - 1] : null
    if (publiee === null) {
      const plusRecente = comparerVersions(dist.derniere, plafond) > 0
        ? ` (newest published is ${dist.derniere}, channel ${dist.canal}, above it)`
        : ''
      maj = { niveau: 'None', cible: null, note: `No supported update at or below the default stable ceiling ${plafond}${plusRecente}.` }
    } else {
      const c = comparerVersions(global, publiee)
      if (c < 0) {
        if (niveau === 'Partial') maj = { niveau: 'Recommended', cible: publiee, note: 'A newer engine version would re-enable the patches that are not applied.' }
        else if (niveau === 'Compatible') maj = { niveau: 'Possible', cible: publiee, note: 'Published version ready; within the supported range, no rush.' }
        else maj = { niveau: 'Possible', cible: publiee, note: 'Published version within the supported range, same contract.' }
      } else if (c > 0) {
        maj = { niveau: 'None', cible: null, note: 'Engine newer than the newest supported published version (local install).' }
      } else if (niveau === 'Compatible') {
        maj = { niveau: 'Possible', cible: testee, note: 'Engine newer than the tested version — the next test run will validate it.' }
      } else {
        const auDessus = comparerVersions(dist.derniere, plafond) > 0
        maj = {
          niveau: 'None',
          cible: null,
          note: auDessus
            ? `Installed engine is at the default stable ceiling (${plafond}); newer versions above it are not advised.`
            : 'Installed engine = newest published version, all channels.',
        }
      }
    }
  } else {
    const c = comparerVersions(global, dist.derniere)
    if (c < 0) {
      if (horsZoneV(dist.derniere)) {
        maj = { niveau: 'None', cible: null, note: `A newer version exists (${dist.derniere}, channel ${dist.canal}) but it is outside the supported range — wait for a matching plugin.` }
      } else if (niveau === 'Partial') maj = { niveau: 'Recommended', cible: dist.derniere, note: 'A newer engine version would re-enable the patches that are not applied.' }
      else if (niveau === 'Compatible') maj = { niveau: 'Possible', cible: dist.derniere, note: 'Published version ready; within the supported range, no rush.' }
      else maj = { niveau: 'Possible', cible: dist.derniere, note: 'Published version within the supported range, same contract.' }
    } else if (c > 0) {
      maj = { niveau: 'None', cible: null, note: 'Engine newer than the newest published version (local install).' }
    } else if (niveau === 'Compatible') {
      maj = { niveau: 'Possible', cible: testee, note: 'Engine newer than the tested version — the next test run will validate it.' }
    } else {
      maj = { niveau: 'None', cible: null, note: 'Installed engine = newest published version, all channels.' }
    }
  }

  const reperes = []
  const pousser = (v, niv, detail, repere) => {
    const deja = reperes.find((r) => r.v === v)
    if (deja !== undefined) { if (deja.repere.indexOf(repere) === -1) deja.repere += ' · ' + repere; return }
    if (v && v !== 'unknown') reperes.push({ v, niveau: niv, detail, repere })
  }
  for (const v of testees) {
    const optIn = plafond !== null && typeof v === 'string' && comparerVersions(v, plafond) > 0
    if (optIn && dsh.max !== undefined && comparerVersions(v, dsh.max) > 0) pousser(v, 'Out of range', 'Newer than the supported maximum — must not run.', 'tested')
    else if (optIn) pousser(v, 'Compatible', 'Tested opt-in version; supported above the default stable ceiling.', 'tested')
    else pousser(v, 'Perfect', 'Tested together, patches applied.', 'tested')
  }
  pousser(global, null, '', 'installed')
  pousser(dist.latest, null, '', 'npm latest')
  pousser(dist.alpha, null, '', 'npm alpha')
  pousser(dist.next, null, '', 'npm next')
  for (const r of reperes) {
    if (r.niveau !== null) continue
    if (!aCompat) { r.niveau = 'Unknown'; r.detail = 'Compatibility range missing from the repository.'; continue }
    const infMin = dsh.min !== undefined && comparerVersions(r.v, dsh.min) < 0
    const supMax = dsh.max !== undefined && comparerVersions(r.v, dsh.max) > 0
    if (infMin || supMax) {
      r.niveau = 'Out of range'
      r.detail = infMin ? 'Older than the supported minimum.' : 'Newer than the supported maximum — must not run.'
    } else if (horsZoneV(r.v)) {
      r.niveau = 'Out of range'
      r.detail = 'Not an eligible opt-in version above the default stable ceiling.'
    } else if (plafond !== null && comparerVersions(r.v, plafond) > 0) {
      r.niveau = 'Compatible'
      r.detail = 'Supported opt-in version above the default stable ceiling.'
    } else if (testee !== null && comparerVersions(r.v, testee) > 0) {
      r.niveau = 'Compatible'
      r.detail = 'Within range, not yet tested with this plugin.'
    } else {
      r.niveau = 'Partial'
      r.detail = 'Would start, with fewer patches.'
    }
  }
  reperes.sort((a, b) => comparerVersions(b.v, a.v))

  return {
    horsZone,
    testee,
    niveau,
    maj,
    distantNote,
    versions: reperes.slice(0, 7).map((r) => ({ ...r, ici: r.v === global })),
    compat: compat !== null ? {
      min: dsh?.min ?? null,
      // The client renders one continuous interval. Separate pins belong in the matrix.
      max: plafond ?? dsh?.max ?? null,
      horsZone: Boolean(horsZone),
      ...(plafond !== null ? { defaultMax: plafond } : {}),
    } : null,
  }
}

// ── published versions: the npm registry says what exists BEYOND the ────────
// installed one (request of 30/09: "the system should detect the latest
// harness versions and the compatibility"). Best effort with a 10 min cache:
// the Settings page must not run an `npm view` every time it opens.
let CACHE_REGISTRE = null
async function lireRegistre () {
  if (CACHE_REGISTRE !== null && Date.now() - CACHE_REGISTRE.quand < 600000) return CACHE_REGISTRE.valeur
  const r = await run(['npm', 'view', '@deepseek-ai/dsh', 'version', 'dist-tags', '--json'], REPO)
  let valeur
  try {
    const j = JSON.parse(r.sortie)
    const tags = j['dist-tags'] || j
    // The "latest version" reference = the newest across ALL CHANNELS
    // (latest, next, alpha) — the `latest` tag alone misses 0.2.0-rc.2
    // published under `next` (seen 30/09: the page said "up to date" wrongly).
    const paires = [['latest', tags.latest], ['next', tags.next], ['alpha', tags.alpha]].filter(([, v]) => Boolean(v))
    paires.sort((a, b) => comparerVersions(b[1], a[1]))
    valeur = {
      ok: r.ok && Boolean(tags.latest),
      latest: tags.latest || null,
      alpha: tags.alpha || null,
      next: tags.next || null,
      derniere: paires.length > 0 ? paires[0][1] : null,
      canal: paires.length > 0 ? paires[0][0] : null,
      erreur: null
    }
  } catch (e) {
    valeur = { ok: false, latest: null, alpha: null, next: null, derniere: null, canal: null, erreur: 'npm registry unreachable' }
  }
  CACHE_REGISTRE = { quand: Date.now(), valeur }
  return valeur
}

// ── update available? (04/10) ────────────────────────────────────────────────
// Two sources, a single answer for the GUI:
//   · the Kybernos PACK: installed `VERSION` against the `VERSION` published on
//     the public repo's main branch (no release is tagged, the branch is
//     authoritative) — cached for 1 h, never blocking;
//   · the DSH ENGINE: the same measure as the Maintenance page (`maj`).
// The client decides when to ask (at launch, then regularly) and how to
// notify; the host only measures, read-only.
const VERSION_DISTANTE = process.env.KYBERNOS_VERSION_URL || 'https://raw.githubusercontent.com/kybernos-app/kybernos-plugins/main/VERSION'
const DEPOT_URL = process.env.KYBERNOS_REPO_URL || 'https://github.com/kybernos-app/kybernos-plugins'
const FORME_VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/
let CACHE_PACK = null
export async function lirePackDistant (force) {
  if (force !== true && CACHE_PACK !== null && Date.now() - CACHE_PACK.quand < 3600000) return CACHE_PACK.valeur
  let valeur
  const ctl = new AbortController()
  const minuteur = setTimeout(() => ctl.abort(), 6000)
  try {
    const res = await fetch(VERSION_DISTANTE, { signal: ctl.signal, headers: { 'cache-control': 'no-cache' } })
    const texte = String(await res.text()).trim()
    valeur = res.ok && FORME_VERSION.test(texte) ? { joignable: true, latest: texte } : { joignable: false, latest: null }
  } catch (e) { valeur = { joignable: false, latest: null } } finally { clearTimeout(minuteur) }
  CACHE_PACK = { quand: Date.now(), valeur }
  return valeur
}
function lireVersionPack () {
  try {
    const v = readFileSync(join(REPO, 'VERSION'), 'utf8').trim()
    return FORME_VERSION.test(v) ? v : null
  } catch (e) { return null }
}
// ── the switch « Check for updates automatically » (A6-14, A6-26) ────────────
// The page asks for an update ~15 s after it opens, then every 6 h: the published VERSION on GitHub (raw.githubusercontent.com), the
// latest DSH on the npm registry (`npm view`), and the signed catalogue of the Suite (github.com release asset, asked through the hub).
// Nothing about the person's work goes with those requests, but their address and the standard headers of a web request do: so there
// is a switch, ON by default (a security fix has to be announced), kept next to the other Kybernos state. OFF, the scheduled check
// answers at once and asks nobody; « Check now » and the Suite's own button are the person's action and always ask. See docs/privacy.md.
const FICHIER_REGLAGE = join(DSH_HOME, 'kybernos', 'update-check.json')
export function lireReglage (fichier = FICHIER_REGLAGE) {
  try { return { autoCheck: JSON.parse(readFileSync(fichier, 'utf8')).autoCheck !== false } } catch (e) { return { autoCheck: true } }
}
export function ecrireReglage (autoCheck, fichier = FICHIER_REGLAGE) {
  mkdirSync(dirname(fichier), { recursive: true })
  const tmp = fichier + '.tmp-' + process.pid
  writeFileSync(tmp, JSON.stringify({ autoCheck: autoCheck === true }, null, 2) + '\n')
  renameSync(tmp, fichier)
  return { autoCheck: autoCheck === true }
}
/** The answer of GET /update, from its query. `dep` lets a test stand in for the switch and the measure. A scheduled check (`auto=1`)
 *  never reaches the network while the switch is off; a manual one (no `auto`) always does. */
export async function repondreMaj (url, dep = {}) {
  const requete = String(url || '')
  const auto = /[?&]auto=1(?:&|$)/.test(requete)
  const force = /[?&]force=1(?:&|$)/.test(requete)
  if (auto && (dep.reglage ?? lireReglage)().autoCheck !== true) return { ok: true, desactive: true }
  return (dep.mesurer ?? mesurerMaj)(force)
}
/** Builds the response: pure, so testable without network or DSH. `pending` =
 *  what the GUI must announce (null = nothing to do): a new pack version
 *  first, otherwise a RECOMMENDED engine upgrade (never a version outside the
 *  supported range: the robot's gate would refuse it). */
export function composerMaj ({ pack, installee, etat, git, quand }) {
  const dispo = installee !== null && pack.latest !== null && comparerVersions(installee, pack.latest) < 0
  const maj = (etat && etat.maj) || { niveau: 'Unknown', cible: null, note: '' }
  const plafond = etat && etat.compat && typeof etat.compat.defaultMax === 'string' ? etat.compat.defaultMax : null
  const majCible = maj.cible && (plafond === null || comparerVersions(maj.cible, plafond) <= 0) ? maj.cible : null
  let pending = null
  if (dispo) pending = { kind: 'kybernos', cible: pack.latest, installee, requis: false, note: '' }
  else if (majCible && ['Required', 'Recommended', 'Possible'].indexOf(maj.niveau) >= 0) {
    pending = { kind: 'moteur', cible: majCible, installee: etat.global, requis: maj.niveau === 'Required', note: maj.note || '' }
  }
  return {
    ok: true,
    checkedAt: quand,
    pack: { installee, latest: pack.latest, disponible: dispo, joignable: pack.joignable, depot: DEPOT_URL, git: git === true },
    moteur: { installee: etat ? etat.global : null, latest: etat && etat.distant ? etat.distant.derniere : null, niveau: maj.niveau, cible: majCible, note: maj.note || '' },
    pending
  }
}
/** `dep.etat` lets a test stand in for the engine measure (it runs `dsh` and asks npm); everything else is the real path. */
export async function mesurerMaj (force, dep = {}) {
  if (force === true) CACHE_REGISTRE = null
  const [pack, etat] = await Promise.all([lirePackDistant(force), (dep.etat ?? mesurerEtat)()])
  return composerMaj({ pack, installee: lireVersionPack(), etat, git: existsSync(join(REPO, '.git')), quand: new Date().toISOString() })
}

// ── when each part was made (Batch 5 item 11, owner 2026-12-08) ─────────────
// No part carries a build stamp today, so each date says what it is: the engine's is when its package was installed on this machine (npm
// gives every file of a package the same 1985 date, so the folder's own date is the one that means something), Kybernos's is the date of the
// commit it was built from (a git copy) or of its VERSION file (an archive), and a copy promoted into the owner's app also says when.
// Null when unknown: the page then shows a dash, never a made-up date. Pure but for the reads it is handed.
export function datesDeBuild ({ racine, binDsh, commitDate, lire = (f) => readFileSync(f, 'utf8'), stat = statSync, vrai = realpathSync }) {
  const iso = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) && d.getFullYear() > 1990 ? d.toISOString() : null)
  let moteur = null
  try {
    // …/node_modules/@deepseek-ai/dsh/<bin>: walk up to the folder that holds the package's package.json.
    let dir = dirname(vrai(binDsh))
    for (let i = 0; i < 6 && moteur === null; i += 1, dir = dirname(dir)) {
      if (existsSync(join(dir, 'package.json'))) { const s = stat(dir); moteur = iso(s.birthtime) || iso(s.mtime) }
    }
  } catch (e) { moteur = null }
  const parse = (s) => { const d = new Date(String(s || '').trim()); return iso(d) }
  let kybernos = parse(commitDate)
  let source = kybernos !== null ? 'commit' : null
  if (kybernos === null) { try { kybernos = iso(stat(join(racine, 'VERSION')).mtime); source = kybernos !== null ? 'version-file' : null } catch (e) { kybernos = null } }
  let promue = null
  try { promue = parse(lire(join(racine, '.kb-ready'))) } catch (e) { promue = null }
  return { moteur, kybernos, kybernosSource: source, promue }
}
const cheminDsh = async () => {
  const r = await run(['/bin/sh', '-c', 'command -v dsh'])
  return r.ok ? r.sortie.trim().split('\n')[0] : ''
}

async function mesurerEtat () {
  const global = (await run(['dsh', '--version'])).sortie.trim().split('\n').pop() || 'unknown'
  const plugin = (await run(['git', 'rev-parse', '--short', 'HEAD'], REPO)).sortie.trim() || 'unknown'
  const commitDate = (await run(['git', 'log', '-1', '--format=%cI', 'HEAD'], REPO)).sortie.trim()
  const faitLe = datesDeBuild({ racine: REPO, binDsh: await cheminDsh(), commitDate })
  // The shipped semver (null when VERSION is missing or not a semver). `plugin`
  // stays the git hash: a tester who unpacked an archive has no checkout, so
  // there it reads 'unknown' and the semver is what the page shows instead.
  const version = lireVersion(VERSION_CHEMIN)
  const compat = (() => { try { return JSON.parse(readFileSync(COMPAT_CHEMIN, 'utf8')) } catch (e) { return null } })()
  const distant = await lireRegistre()
  const evaluation = evaluerCompatibilite({ global, compat, distant })
  let pkg = null
  try { pkg = JSON.parse(readFileSync(join(PROFIL_DIR, 'package.json'), 'utf8')) } catch (e) { /* unreadable profile */ }
  const deps = pkg?.dependencies || {}
  const bundles = pkg?.dsh?.profile?.bundles || []
  const pins = Object.entries(deps).filter(([k]) => k.startsWith('@deepseek-ai/'))
  const pinsDivergents = pins.filter(([, v]) => v !== global).map(([k, v]) => `${k} ${v}`)
  // Only what this machine is MEANT to have (voulus.mjs): a module switched off in the Suite, or a package that is no bundle, is not a problem.
  const lireJson = (chemin) => { try { return JSON.parse(readFileSync(chemin, 'utf8')) } catch (e) { return null } }
  const voulus = nomsVoulus({ noms: PACKAGES.map((p) => p.nom), manifeste: manifesteDuCatalogue(lireJson(join(REPO, 'packages', 'kybernos-hub', 'catalog.json'))), brut: lireJson(join(DSH_HOME, 'kybernos', 'satellites-actives.json')) })
  const { liens: liensManquants, bundles: bundlesManquants } = manquants({ packages: PACKAGES, voulus, deps, bundles, lirePackage: (dir) => lireJson(join(REPO, 'packages', dir, 'package.json')) })
  const horsZone = evaluation.horsZone
  const problemes = []
  if (pinsDivergents.length === 1) problemes.push('A Kybernos package of the profile is pinned to a different version than the engine.')
  else if (pinsDivergents.length > 1) problemes.push(`${pinsDivergents.length} Kybernos packages of the profile are pinned to a different version than the engine.`)
  for (const l of liensManquants) problemes.push(`Package ${l} is not linked to the profile.`)
  for (const b of bundlesManquants) problemes.push(`Bundle ${b} is not declared.`)
  if (horsZone) problemes.push(`Engine version (${global}) has never been tested with this plugin.`)
  const journal = (() => {
    try {
      return readFileSync(JOURNAL, 'utf8').split('\n').filter((l) => l.trim() !== '')
        .map((l) => JSON.parse(l)).reverse().slice(0, 12)
    } catch (e) { return [] }
  })()
  // ── is the server serving the engine that is ON DISK? ───────────────────
  // On 22/09, a server started 4 h before the 0.1.7 upgrade kept serving the
  // old engine from memory: "Failed to load plugins — 1 entry did not
  // activate · …-jobs: waiting for service: jobs". We compare the age of the
  // current process (it knows it, no subprocess) with the last write of the
  // installation. Same rule as the robot's gate.
  const mtime = (chemin) => { try { return statSync(chemin).mtimeMs } catch (e) { return null } }
  const demarrageServeur = Date.now() - Math.round(process.uptime() * 1000)
  // `npm root -g` says where the installed engine is: that is the package
  // `npm i -g` rewrites on a version upgrade.
  const racineGlobale = (await run(['npm', 'root', '-g'], REPO)).sortie.trim()
  const dates = [
    racineGlobale === '' ? null : mtime(join(racineGlobale, '@deepseek-ai', 'dsh', 'package.json')),
    mtime(join(PROFIL_DIR, 'node_modules', '.modules.yaml')),
    mtime(join(PROFIL_DIR, 'pnpm-lock.yaml'))
  ].filter((d) => d !== null)
  const installation = dates.length === 0 ? null : Math.max(...dates)
  const serveurPerime = installation !== null && installation - demarrageServeur > 10000
  if (serveurPerime) {
    problemes.push('The server started before the last update: it is still serving the old engine. Restart Kybernos.')
  }
  // ── the engine SURFACES: what the installed version breaks or takes over ──
  // Same lesson as the 0.1.6 → 0.1.7 upgrade: "applied" patches do not say
  // their anchors still exist. We audit the contracts our patches and plugins
  // read, and flag native capabilities that overlap one of our features. A
  // failing audit does not take the page down: the error is returned apart.
  let surfaces = null
  try {
    const a = auditerSurfaces(racineGlobale)
    surfaces = {
      conformes: a.sondes.filter((s) => s.ok).length,
      total: a.sondes.length,
      mesureesSurVierge: a.sondes.filter((s) => s.sur === 'vierge').length,
      ruptures: a.ruptures,
      aVerifier: a.aVerifier,
      doublons: a.doublons,
      natifs: a.natifs
    }
    for (const r of a.ruptures) problemes.push(r)
  } catch (e) {
    surfaces = { erreur: String(e && e.message ? e.message : e), ruptures: [], aVerifier: [], doublons: [], natifs: [] }
  }
  // Direction of the installed engine vs the NEWEST published across all
  // channels: up = the installed one is newer (local checkout), down = a newer
  // one exists (even under `next`), same = aligned.
  const direction = !distant.ok || distant.derniere === null || global === 'unknown'
    ? 'same'
    : (comparerVersions(global, distant.derniere) > 0 ? 'up' : comparerVersions(global, distant.derniere) < 0 ? 'down' : 'same')
  // ── compatibility LEVEL, advice and matrix (incl. defaultMax policy) ──────
  distant.note = evaluation.distantNote
  return {
    global, plugin, version, faitLe, problemes, surfaces,
    couleur: problemes.length === 0 ? 'verte' : 'orange',
    compat: evaluation.compat,
    testee: evaluation.testee,
    niveau: evaluation.niveau,
    direction,
    maj: evaluation.maj,
    distant,
    versions: evaluation.versions,
    serveur: { perime: serveurPerime, demarrageServeur, installation },
    journal
  }
}

// ── the memory and lesson janitor (janitor.mjs) ─────────────────────────────
// ONE host-level scheduler for the whole machine, mounted here so that no chat
// owns a timer. It is SCAN-ONLY until the user approves a real cleaning run
// (KYBERNOS_JANITOR=apply or {"apply":true} in <DSH home>/kybernos/janitor/state.json);
// KYBERNOS_JANITOR=off does not even mount it. The mount never throws: a janitor
// that cannot start is a log line, never a DSH that does not start.
let kbJanitorArret = null
const monterJanitor = () => {
  try {
    const flag = String(process.env.KYBERNOS_JANITOR || '').trim().toLowerCase()
    if (flag === 'off') return () => {}
    const janitor = createJanitor({})
    const arret = janitor.start()
    kbJanitorArret = arret
    return () => {
      try { arret() } catch (e) { /* already stopped */ }
      if (kbJanitorArret === arret) kbJanitorArret = null
    }
  } catch (e) {
    console.error('[kybernos-maintenance] janitor: ' + String((e && e.message) || e))
    return () => {}
  }
}

const envoyer = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(obj))
}

const origineOK = (req) => {
  // 2026-10 review (M-02/S-03): EXACT host of the socket's real listening
  // address, never a prefix ("localhost.evil.example" used to pass).
  const o = String(req.headers.origin || '')
  if (o === '') return true
  try {
    const u = new URL(o)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const port = (req.socket && typeof req.socket.localPort === 'number') ? ':' + req.socket.localPort : ''
    return (['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(u.host) >= 0 || kbTrusted(u.host))
  } catch { return false }
}

export function apply (ctx) {
  if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => kbRetirerRoutes, 'kybernos-maintenance: routes')
  // The janitor is host-level: its own effect, so unloading the bundle stops its timers.
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => monterJanitor(), 'kybernos-maintenance: memory and lesson janitor')
  } catch (e) { console.error('[kybernos-maintenance] janitor mount: ' + String((e && e.message) || e)) }
  const demarrer = (hostCtx) => {
    // `get`, not `hostCtx.webServer`: with the plugin's own context a property read of a service it did not inject throws.
    const webServer = kbFenced(hostCtx.get('webServer'))
    webServer.register({ kind: 'exact', path: '/kybernos-maintenance/state', handler: async (req, res) => {
      if (req.method !== 'GET') { res.writeHead(405); res.end(); return }
      if (!origineOK(req)) { res.writeHead(403); res.end(); return }
      try { envoyer(res, 200, await mesurerEtat()) }
      catch (e) { envoyer(res, 500, { erreur: String(e && e.message ? e.message : e) }) }
    } })
    webServer.register({ kind: 'exact', path: '/kybernos-maintenance/update', handler: async (req, res) => {
      if (req.method !== 'GET') { res.writeHead(405); res.end(); return }
      if (!origineOK(req)) { res.writeHead(403); res.end(); return }
      try { envoyer(res, 200, await repondreMaj(req.url)) } catch (e) { envoyer(res, 500, { ok: false, erreur: String(e && e.message ? e.message : e) }) }
    } })
    webServer.register({ kind: 'exact', path: '/kybernos-maintenance/settings', handler: async (req, res) => {
      if (!origineOK(req)) { res.writeHead(403); res.end(); return }
      try {
        if (req.method === 'GET') { envoyer(res, 200, { ok: true, ...lireReglage() }); return }
        if (req.method !== 'POST') { res.writeHead(405); res.end(); return }
        // A write needs a browser's Origin (already checked above when there is one): a bare request from another program is refused.
        if (String(req.headers.origin || '') === '') { envoyer(res, 403, { ok: false, erreur: 'origin required' }); return }
        let corps = ''
        for await (const morceau of req) { corps += morceau; if (corps.length > 2000) { envoyer(res, 413, { ok: false, erreur: 'too large' }); return } }
        let demande = null
        try { demande = JSON.parse(corps) } catch (e) { demande = null }
        if (demande === null || typeof demande !== 'object' || typeof demande.autoCheck !== 'boolean') { envoyer(res, 400, { ok: false, erreur: '{ autoCheck: boolean } expected' }); return }
        envoyer(res, 200, { ok: true, ...ecrireReglage(demande.autoCheck) })
      } catch (e) { envoyer(res, 500, { ok: false, erreur: String(e && e.message ? e.message : e) }) }
    } })
    // The one-click update of a PROMOTED copy (the owner's own app): GET says what this copy is, POST starts `stable.mjs promote` detached (see stable-update.mjs).
    webServer.register({ kind: 'exact', path: '/kybernos-maintenance/stable', handler: async (req, res) => {
      if (!origineOK(req)) { res.writeHead(403); res.end(); return }
      // The POST replaces the code the app runs and restarts it: the right Origin is not enough (any local program can send one), it also needs DSH's signed session (session-guard.mjs, the terminal's rule).
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const refus = writeGuard(req)
        if (refus !== null) { envoyer(res, refus.status, { ok: false, error: refus.error }); return }
      }
      try {
        let corps = null
        if (req.method === 'POST') {
          let texte = ''
          for await (const morceau of req) { texte += morceau; if (texte.length > 2000) { envoyer(res, 413, { ok: false, error: 'too large' }); return } }
          try { corps = JSON.parse(texte) } catch (e) { corps = null }
        }
        const runSeul = /[?&]run=1(?:&|$)/.test(String(req.url || ''))
        const r = await traiterStable({ method: req.method, origin: String(req.headers.origin || ''), corps, root: stableRoot(), racine: REPO, port: req.socket && typeof req.socket.localPort === 'number' ? req.socket.localPort : 3080, runSeul })
        envoyer(res, r.status, r.body)
      } catch (e) { envoyer(res, 500, { ok: false, error: String(e && e.message ? e.message : e) }) }
    } })
    console.log('[kybernos-maintenance] webServer routes /kybernos-maintenance/state, /update, /settings and /stable registered')
  }
  if (ctx.get('webServer') !== undefined) demarrer(ctx)
  else ctx.inject(['webServer'], demarrer)
}

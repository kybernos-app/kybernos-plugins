// ═══════════════════════════════════════════════════════════════════════════
// lifecycle-engine — the PURE core of the garage robot.
//
// No direct disk/network access: `fs` (lire/ecrire/existe/creerRep/copier),
// `exec` (async (cmd) => {code, sortie}) and the clock are INJECTED. The unit
// harness (test-lifecycle-engine.mjs) tests these functions on fixtures;
// the CLI (dsh-lifecycle.mjs) hands them the real disk.
//
// Invariants (DESIGN.md): compatibility = first gesture; photo before any write;
// journal after every operation; the profile file always follows the global; boot
// failure → automatic rollback.
// ═══════════════════════════════════════════════════════════════════════════

import { join } from 'node:path'
import { dossierBundle } from './bundles.mjs'

export const DEPUIS_VERS = { obligatoire: true } // every journal line says « from X to Y »

// ── canonical timestamp (injectable for tests) ──────────────────────────
export const maintenant = (horloge) => new Date(horloge ? horloge() : Date.now())

// ── 1. compatibility (the first gesture of EVERY operation) ───────────────

export function lireCompat ({ fs, chemin }) {
  try { return JSON.parse(fs.lire(chemin)) } catch (e) { return { dsh: {} } }
}

// Version comparison SEGMENT BY SEGMENT, never alphabetical: « 0.1.10 »
// is later than « 0.1.7 », whereas string comparison says the opposite — a gate
// that refuses the right version (or worse, lets a never-tested version through)
// is a time bomb. Rules: numeric segments are compared as numbers, a version
// without a prefix (`rc`) comes after the same one with a prefix (`alpha`), and
// otherwise the prefixes are compared alphabetically (alpha < beta < rc, the
// usual semver order).
export function comparerVersions (a, b) {
  const decouper = (v) => {
    const [noyau, ...reste] = String(v).split('-')
    return { nombres: noyau.split('.').map((n) => parseInt(n, 10) || 0), pre: reste.join('-') }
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
  const seg = (p) => p.split('.')
  const px = seg(x.pre)
  const py = seg(y.pre)
  const m = Math.max(px.length, py.length)
  for (let i = 0; i < m; i += 1) {
    const sx = px[i]
    const sy = py[i]
    if (sx === undefined) return -1
    if (sy === undefined) return 1
    const nx = /^\d+$/.test(sx)
    const ny = /^\d+$/.test(sy)
    if (nx && ny) { if (Number(sx) !== Number(sy)) return Number(sx) < Number(sy) ? -1 : 1; continue }
    if (nx !== ny) return nx ? -1 : 1 // a numeric prefix comes before a word
    if (sx !== sy) return sx < sy ? -1 : 1
  }
  return 0
}

// ── 1bis. is the server OLDER than the installation? ───────────────────────
// The blind spot measured on 2026-09-22: after a version upgrade, the server that
// is already running keeps serving the OLD engine from its memory while the
// files are new. The mix gives « Failed to load plugins — 1 entry did not activate
// · …-jobs: waiting for service: jobs », and nothing in the robot said so: neither
// the doctor (it only looked at the disk) nor the Settings page (it read
// `dsh --version`, that is, the disk too).
//
// The rule is pure here — compare two instants — and the caller supplies the
// measurements (start of the process that holds the port, last write of the
// installation). A tolerance absorbs the few seconds between the files being
// written and the legitimate start of the server.
export function inspecterFraicheur ({ demarrageServeur, installation, toleranceMs = 10000 }) {
  if (!Number.isFinite(demarrageServeur)) return { verdict: 'inconnu', perime: false, raison: 'server unreadable (no process on the port?)' }
  if (!Number.isFinite(installation)) return { verdict: 'inconnu', perime: false, raison: 'installation date unreadable' }
  const retardMs = installation - demarrageServeur
  if (retardMs > toleranceMs) {
    return {
      verdict: 'perime', perime: true, retardMs,
      raison: `the server started BEFORE the last installation (${Math.round(retardMs / 1000)} s earlier): it is still serving the old engine from memory — restart DSH`
    }
  }
  return { verdict: 'frais', perime: false, retardMs, raison: 'the server started after the last installation' }
}

export function testerCompatibilite ({ cible, compat, force = false }) {
  const zone = compat.dsh || {}
  const min = zone.min
  const max = zone.max
  const testees = Array.isArray(zone.testees) ? zone.testees : []
  if (min === undefined && max === undefined) return { verdict: 'inconnu', bloquant: false, raison: 'no compatibility range declared — installation allowed' }
  if (cible === undefined || cible === null || cible === '') return { verdict: 'refuse', bloquant: true, raison: 'target version unknown' }
  const horsZone = (min !== undefined && comparerVersions(cible, min) < 0) || (max !== undefined && comparerVersions(cible, max) > 0)
  if (!horsZone) return { verdict: 'ok', bloquant: false, raison: `DSH ${cible} is inside the tested range (${min} … ${max})` }
  if (force) return { verdict: 'force', bloquant: false, raison: `DSH ${cible} has never been tested with this plugin (range ${min} … ${max}) — forced by --force`, avertissement: true }
  return {
    verdict: 'refuse', bloquant: true,
    raison: `DSH ${cible} has never been tested with this plugin (tested range: ${min} … ${max}). Nothing was changed. Run again with --force to try anyway.`
  }
}

/**
 * Pure. The Node range that DSH declares for this engine, when `compat.dsh.node.ranges` has one, else null. From 0.2.3-alpha.1 DSH
 * writes a range, not a floor (`engines.node` is "^24.22.3 || >=26.13.1": the 26 line needs 26.13.1). One floor cannot say that: with
 * `min` 24.22.3 a Node 26.7.0 would pass the gate and the engine would then refuse to start. The newest entry whose `from` the target
 * has reached wins, whatever the order of the list.
 */
export function plageDeNoeud (exigence, cible) {
  const liste = Array.isArray(exigence?.ranges) ? exigence.ranges : []
  let retenue = null
  for (const r of liste) {
    if (typeof r?.from !== 'string' || typeof r?.node !== 'string' || comparerVersions(cible, r.from) < 0) continue
    if (retenue === null || comparerVersions(r.from, retenue.from) > 0) retenue = r
  }
  return retenue === null ? null : retenue.node
}

/**
 * Pure. Does this Node satisfy an `engines.node` string? Only `^x.y.z` and `>=x.y.z` joined by `||` are read (that is all DSH writes).
 * true or false, or null when a part has any other form: what cannot be read never blocks.
 */
export function noeudRepond (noeud, plage) {
  const lu = String(noeud ?? '').trim().replace(/^v/, '').split('.').concat(['0', '0']).slice(0, 3).join('.')
  const majeur = Number(lu.split('.')[0])
  let illisible = false
  for (const brut of String(plage ?? '').split('||')) {
    const m = /^\s*(\^|>=)\s*(\d+)\.(\d+)\.(\d+)\s*$/.exec(brut)
    if (m === null) { illisible = true; continue }
    if (comparerVersions(lu, m[2] + '.' + m[3] + '.' + m[4]) < 0) continue
    if (m[1] === '^' && Number(m[2]) !== majeur) continue
    return true
  }
  return illisible ? null : false
}

/**
 * Pure. Is the Node that runs the engine recent enough for this engine version? `compat.dsh.node` is `{ min, from, ranges? }`: an engine at or
 * above `from` needs Node `min` or later (DSH declares it in its own `engines`; the older lines declare none, so nothing is asked of
 * them), unless a `ranges` entry applies to it (see `plageDeNoeud`): then the range is the requirement. `noeud` is `process.versions.node`
 * or the output of `node --version` ("22.23.4" or "v22.23.4"). A fact that cannot be read never blocks: the robot only refuses on what it
 * measured.
 */
export function testerNoeud ({ cible, compat, noeud, force = false }) {
  const exigence = compat?.dsh?.node
  const min = exigence?.min
  if (typeof min !== 'string' || min === '') return { verdict: 'ok', bloquant: false, raison: 'no Node requirement declared' }
  if (typeof cible !== 'string' || cible === '') return { verdict: 'inconnu', bloquant: false, raison: 'target version unknown: Node not checked' }
  if (typeof exigence.from === 'string' && exigence.from !== '' && comparerVersions(cible, exigence.from) < 0) {
    return { verdict: 'ok', bloquant: false, raison: `DSH ${cible} declares no Node requirement` }
  }
  const lu = String(noeud ?? '').trim().replace(/^v/, '')
  if (!/^\d+\.\d+/.test(lu)) return { verdict: 'inconnu', bloquant: false, raison: 'the Node version could not be read: not checked' }
  const plage = plageDeNoeud(exigence, cible)
  const accepte = plage === null ? comparerVersions(lu, min) >= 0 : noeudRepond(lu, plage)
  if (accepte === null) return { verdict: 'inconnu', bloquant: false, raison: `the Node requirement of DSH ${cible} (${plage}) could not be read: not checked` }
  if (accepte === true) return { verdict: 'ok', bloquant: false, raison: `Node ${lu} fits DSH ${cible} (needs ${plage === null ? min + ' or later' : plage})` }
  const phrase = plage === null
    ? `Node ${lu} is too old for DSH ${cible}, which needs Node ${min} or later.`
    : `Node ${lu} does not fit DSH ${cible}, which needs Node ${plage}.`
  if (force) {
    return { verdict: 'force', bloquant: false, avertissement: true, raison: phrase + ' Going on because of --force: it may start, but it is not supported.' }
  }
  const conseil = plage === null
    ? 'Install Node 24 (https://nodejs.org/en/download, `brew install node@24` or `nvm install 24`)'
    : 'Update Node (https://nodejs.org/en/download, `brew upgrade node` or `nvm install 24`)'
  return {
    verdict: 'refuse', bloquant: true,
    raison: phrase + ' ' + conseil + ', open a new terminal and run this again. ' +
      'Nothing was changed. To try anyway, run again with --force.'
  }
}

/**
 * Pure. Why a patch is NO LONGER applied on this engine, or null when it is.
 * Two forms in `patches.json`:
 *   · `retire: "reason"` — removed everywhere (the robot undoes it wherever it lingers);
 *   · `retire_depuis_moteur: "0.2.0-rc.2"` (+ `retire_motif`) — removed only from
 *     that engine version on: older engines of the compatibility range keep it,
 *     because the migration to the plugin was not measured there.
 * Unknown engine version (null): nothing is removed, no guessing.
 */
export function motifDeRetrait (entree, versionMoteur) {
  if (entree === null || typeof entree !== 'object') return null
  if (entree.retire !== undefined) return String(entree.retire)
  const seuil = entree.retire_depuis_moteur
  if (typeof seuil === 'string' && typeof versionMoteur === 'string' && versionMoteur !== '' && comparerVersions(versionMoteur, seuil) >= 0) {
    return typeof entree.retire_motif === 'string' && entree.retire_motif !== '' ? entree.retire_motif : 'no longer needed since engine ' + seuil
  }
  return null
}

// ── 2. versions ───────────────────────────────────────────────────────────

export async function versionDuGlobal ({ exec }) {
  const r = await exec(['dsh', '--version'])
  const v = String(r.sortie || '').trim().split('\n').pop() || ''
  // `dsh` absent => the command fails: return NULL, never an empty string.
  // Measured on 23/09/2026: an empty string is a false « installed » for any
  // `=== null` test, so `bootstrap` believed DSH was present on a bare machine and
  // NEVER put the engine in place — scenario B was undetectable.
  if (r.code !== 0 || v === '') return null
  return v
}

export async function versionDuPlugin ({ exec, repoDir }) {
  const r = await exec(['git', 'rev-parse', '--short', 'HEAD'], repoDir)
  return String(r.sortie || '').trim() || 'inconnu'
}

// ── 3. doctor — read without writing ──────────────────────────────────────

export async function etatDoctor ({ fs, exec, profilDir, repoDir, packages = [], patches = [], compatChemin, noeud }) {
  const global = await versionDuGlobal({ exec })
  const plugin = await versionDuPlugin({ exec, repoDir })
  const compat = lireCompat({ fs, chemin: compatChemin })
  // A profile that does not exist yet is NOT an error: it is the exact state
  // of a bare machine, or one where DSH has just been put in place but has never
  // run. Reading it without a guard made the doctor crash on `node:fs:539`
  // (ENOENT package.json) — measured on 23/09/2026 on a throwaway profile.
  const profilAbsent = typeof fs.existe === 'function' && !fs.existe(join(profilDir, 'package.json'))
  // `global === null` = no reachable engine. Declared early: the pins, the
  // compatibility AND the problems all use it.
  const moteurAbsent = global === null
  const pkgProfil = profilAbsent ? { dependencies: {}, dsh: {} } : JSON.parse(fs.lire(join(profilDir, 'package.json')))
  const deps = pkgProfil.dependencies || {}
  const bundles = pkgProfil.dsh?.profile?.bundles || []

  // @deepseek-ai pins: all at the same version as the global?
  const pins = Object.entries(deps).filter(([k]) => k.startsWith('@deepseek-ai/'))
  const pinsDivergents = pins.filter(([, v]) => v !== global).map(([k, v]) => `${k} ${v} ≠ ${global}`)
  const alignePins = pinsDivergents.length === 0

  // @local/* links: present and declared as a bundle?
  const attends = packages.map((p) => p.nom)
  const liensManquants = attends.filter((n) => !(deps[n] || '').startsWith('link:'))
  const bundlesManquants = attends.filter((n) => !bundles.includes(n))

  // Without a readable engine, compatibility has no target: we do not make a
  // comparator say what it cannot know.
  const compatVerdict = moteurAbsent ? { verdict: 'inconnu', bloquant: false, raison: 'engine absent' } : testerCompatibilite({ cible: global, compat })

  const problemes = []
  if (moteurAbsent) {
    problemes.push('the DSH engine is not reachable (`dsh` is not on the PATH): run `./kybernos-install`, it puts it in place and checks it')
  } else if (profilAbsent) {
    // A single sentence, the one for the gesture to make — not eleven « package not linked ».
    problemes.push('no DSH profile: run `dsh web` once (it creates it), then run doctor again')
  }
  // Without a profile, these three findings are ALL true and none is useful: they
  // would drown the only sentence that says what to do (ten lines for one gesture).
  if (!profilAbsent && !moteurAbsent) {
    if (!alignePins) problemes.push(`the profile pins the DSH packages to another version than the engine (${pinsDivergents[0] || 'divergence'})`)
    for (const l of liensManquants) problemes.push(`the package ${l} is not linked to the profile`)
    for (const b of bundlesManquants) problemes.push(`the bundle ${b} is not declared in the profile`)
  }
  if (compatVerdict.verdict === 'refuse') problemes.push(compatVerdict.raison)
  // The Node that starts `dsh` must fit the engine installed (a Node too old gives a DSH that half starts). Only when the caller measured it.
  const noeudVerdict = moteurAbsent || noeud === undefined ? null : testerNoeud({ cible: global, compat, noeud })
  if (noeudVerdict !== null && noeudVerdict.verdict === 'refuse') problemes.push(noeudVerdict.raison.replace(' To try anyway, run again with --force.', '').replace(' Nothing was changed.', ''))

  const couleur = problemes.length === 0 ? 'verte' : 'orange'
  return { global, plugin, moteur: moteurAbsent ? 'absent' : 'present', profil: profilAbsent ? 'absent' : 'present', alignePins, pinsDivergents, liensManquants, bundlesManquants, compatVerdict, problemes, couleur, patches }
}

// ── 4. the plan (the order of the gestures, written in black and white) ───

export function planUpgrade ({ cible, depuis, compatVerdict, aDesBundles }) {
  if (compatVerdict === 'refuse') return ['compatibilite']
  const plan = ['compatibilite', 'photo']
  if (cible !== depuis) plan.push('remplacer-moteur', 'aligner-fiche')
  else plan.push('aligner-fiche')
  plan.push('re-patcher')
  if (aDesBundles) plan.push('ajouter-bundles')
  plan.push('verifier-boot')
  plan.push('journal')
  return plan
}

// ── 5. photo / restore ───────────────────────────────────────────────────

export async function photographier ({ fs, profilDir, photosDir, horodatage, versions, exec, horloge }) {
  const dossier = join(photosDir, horodatage)
  fs.creerRep(dossier)
  const fichiers = ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml']
  for (const f of fichiers) {
    try { fs.copier(join(profilDir, f), join(dossier, f)) } catch (e) { /* absent: the photo invents nothing */ }
  }
  fs.ecrire(join(dossier, 'versions.txt'), `engine ${versions.global}\nplugin ${versions.plugin}\ndate ${maintenant(horloge).toISOString()}\n`)
  fs.ecrire(join(dossier, 'README.txt'), ecrireLisezMoi({ photo: dossier, versions, date: maintenant(horloge).toISOString() }))
  return { dossier, fichiers }
}

export function ecrireLisezMoi ({ photo, versions, date }) {
  return [
    `Safety photo taken on ${date}.`,
    `DSH engine: ${versions.global} · Plugin: ${versions.plugin}`,
    '',
    'To come back to this state (one command, from the folder you installed Kybernos from):',
    `  node scripts/dsh-lifecycle.mjs rollback --photo ${photo}`,
    '',
    'Or by hand: copy package.json, pnpm-lock.yaml and cordis.patch.yml from this',
    'folder to ~/.dsh/profiles/web/, then: dsh plugin --profile web install',
    'then replay the patches (scripts/patch-dsh-*.mjs).'
  ].join('\n')
}

export async function restaurerPhoto ({ fs, photosDir, photoDossier, profilDir }) {
  const dossier = photoDossier || photoLaPlusRecente({ fs, photosDir })
  if (dossier === null) throw new Error('no photo to restore in ' + photosDir)
  const fichiers = ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml']
  const recopies = []
  for (const f of fichiers) {
    try {
      const contenu = fs.lire(join(dossier, f))
      fs.ecrire(join(profilDir, f), contenu)
      recopies.push(f)
    } catch (e) { /* absent from the photo: do not overwrite what exists */ }
  }
  return { dossier, recopies, moteur: moteurDeLaPhoto({ fs, dossier }) }
}

/** The engine version a photo was taken on (its versions.txt `engine` line), or null when the photo does not say. The rollback puts
 *  that engine back BEFORE pnpm: measured on 2026-12-05 (rehearsal of 0.2.3-alpha.4), the newer engine still linked refuses every
 *  restored @deepseek-ai pin as incompatible and `dsh plugin install` fails, so the profile came back but pnpm did not. */
export function moteurDeLaPhoto ({ fs, dossier }) {
  try {
    const m = /^engine ([0-9][^\s]*)\s*$/m.exec(fs.lire(join(dossier, 'versions.txt')))
    return m === null ? null : m[1]
  } catch (e) { return null }
}

export function photoLaPlusRecente ({ fs, photosDir }) {
  try {
    const dossiers = fs.lister(photosDir).sort()
    return dossiers.length === 0 ? null : join(photosDir, dossiers[dossiers.length - 1])
  } catch (e) { return null }
}

// ── 6. journal — each operation says FROM → TO and the result ─────────────

export async function journaliser ({ fs, journal, op }) {
  const ligne = JSON.stringify({
    date: op.date, quoi: op.quoi, de: op.de ?? '—', vers: op.vers ?? '—',
    resultat: op.resultat, raison: op.raison ?? '', photo: op.photo ?? ''
  })
  const existant = (() => { try { return fs.lire(journal) } catch (e) { return '' } })()
  fs.ecrire(journal, (existant.length > 0 ? existant.replace(/\n$/, '') + '\n' : '') + ligne + '\n')
}

export function lireJournal ({ fs, journal, limite = 20 }) {
  try {
    const brut = fs.lire(journal)
    return brut.split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l)).reverse().slice(0, limite)
  } catch (e) { return [] }
}

// ── 7. aligning the profile file (THE gesture that was missed on 2026-09-22) ──

// `disponibles`: { '@deepseek-ai/<package>': ['0.1.6-alpha.2', …] } — the versions
// ACTUALLY published, measured by the caller (npm view). Without this
// measurement, the alignment pinned the target on packages that do not exist:
// on 2026-09-22, `dsh-experimental-agent-team-web-profile` (last version
// 0.1.6-alpha.2, merged upstream into `dsh-experimental-agent-team-profile`)
// made the profile's pnpm fail with ERR_PNPM_NO_MATCHING_VERSION — the whole
// upgrade went to rollback for a package that should not have been pinned.
//
// Rule: it publishes the target → pin the target; it does not → REMOVE the
// dependency AND its bundle (keeping it at an earlier version brings back exactly
// the inconsistent client graph that broke the morning's boot). A package with no
// measurement (`disponibles[nom]` absent) keeps the historical behaviour: pinned
// to the target.
export function alignerPins ({ fs, profilDir, cible, disponibles = {} }) {
  const pkg = JSON.parse(fs.lire(join(profilDir, 'package.json')))
  const deps = pkg.dependencies || {}
  const alignes = []
  const retires = []
  for (const k of Object.keys(deps)) {
    if (!k.startsWith('@deepseek-ai/')) continue
    const versions = disponibles[k]
    if (Array.isArray(versions) && !versions.includes(cible)) {
      delete deps[k]
      retires.push({ nom: k, derniere: versions.length > 0 ? versions[versions.length - 1] : null })
      continue
    }
    deps[k] = cible
    alignes.push(k)
  }
  const bundles = pkg.dsh && pkg.dsh.profile ? pkg.dsh.profile.bundles : null
  const bundlesRetires = []
  if (Array.isArray(bundles)) {
    for (const r of retires) {
      const i = bundles.indexOf(r.nom)
      if (i >= 0) { bundles.splice(i, 1); bundlesRetires.push(r.nom) }
    }
  }
  fs.ecrire(join(profilDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  return { pkg, alignes, retires, bundlesRetires }
}

// A hand-edited cordis.patch.yml carried `- id: tools` with a single `config.mode` key (a hand edit of 2026-09-17 that switched the
// code-running mode on). DSH 0.2.2 split the native and PTC executors into their own plugins and `tools` takes no `mode`: the server
// stops at boot with « 2 required plugins did not activate ($.mode expected nullable but got native) » (measured 2026-10-30 on
// 0.2.2-alpha.2). On 0.2.1 the row is harmless, so it is dropped only for a target at or above the first measured version. The photo
// taken before the upgrade holds the file, so a rollback puts the row back. A `tools` row that carries anything else is left alone.
const PREMIERE_SANS_MODE = '0.2.2-alpha.2'
// Second case, measured 2026-11-18 on 0.2.2-rc.5: the `agent-team` row raised the member cap (`maxMembers: 16`, a hand edit of
// 2026-09-18). From 0.2.2-rc.2 the team service (`@deepseek-ai/dsh-agent-team`) accepts only `maxTasks` and `defaultEnabled`: a row
// that still carries `maxMembers`, `maxMessageBytes`, `disposalTimeoutMs` or `maxPendingMessagesPerMember` does not activate and dsh
// stops with « agent-team: maxMembers is no longer supported; teammates are subagents ». The member cap is now the `subagent` row's
// `maxActiveSubagents`, which is a different row: this migration never writes it, it only drops the keys the engine refuses.
const PREMIERE_EQUIPE_SOUS_AGENTS = '0.2.2-rc.2'
const CLES_EQUIPE_REFUSEES = ['maxMembers', 'maxMessageBytes', 'disposalTimeoutMs', 'maxPendingMessagesPerMember']

// Fourth case, read in the 0.3.0-rc.1 sources on 2026-12-12: `@deepseek-ai/dsh-agent-loop` declares `agents` as `z.never()` (« Removed.
// Create and resume Agents through ctx.agents »), so a row that still carries `agents:`, even `agents: []` (the real profile has it, a
// leftover of the declarative config), stops the agent loop from loading and no chat answers. Only the empty list is dropped; a row
// that declares real agents is left and named: those agents need code (`ctx.agents.create`), not a deleted line.
const PREMIERE_SANS_AGENTS = '0.3.0-alpha.1'

// Third case, seen on a real profile on 2026-11-30 (0.2.3-alpha.3): `@deepseek-ai/dsh-subagent-claude-code` and `-codex` are
// bundles that mount their own rows (`subagent-<id>`, `tool-subagent-<id>`). Rows Kybernos wrote under its own ids load beside
// them, and DSH refuses the second at every start ('tool "subagent_claude_code" is already registered'). Under the bundle's id
// ours replaces the bundle's. Renamed only when the profile selects that bundle: without it nothing collides.
const RANGEES_DE_BUNDLE = ['claude-code', 'codex'].flatMap((id) => {
  const bundle = '@deepseek-ai/dsh-subagent-' + id
  return [
    { ancien: 'kybernos-workers-' + id, nouveau: 'tool-subagent-' + id, paquet: '@deepseek-ai/dsh-tool-subagent', bundle },
    { ancien: id, nouveau: 'subagent-' + id, paquet: bundle, bundle }
  ]
})

// The loader rows of a patch: the top-level `- id:` lines and the items of a top-level `- insert:` list, each with the `name:`
// it loads. A `- id:` nested deeper is something else (a model in a provider's list, for instance).
function rangeesDuPatch (lignes) {
  const rangees = []
  let retrait = null // indent of the items of the `- insert:` list being read: null outside one, -1 before its first item
  lignes.forEach((l, i) => {
    if (/^[^\s#]/.test(l)) retrait = /^- insert:\s*(#.*)?$/.test(l) ? -1 : null
    const m = /^( *)- id:\s*(['"]?)([^'"\s#]+)\2\s*(?:#.*)?$/.exec(l)
    if (m === null) return
    const indent = m[1].length
    if (retrait === -1 && indent > 0) retrait = indent
    if (indent !== 0 && indent !== retrait) return
    let nom = null
    for (let k = i + 1; k < lignes.length && nom === null; k += 1) {
      if (/^\s*(#|$)/.test(lignes[k])) continue
      if (/^ */.exec(lignes[k])[0].length <= indent) break
      const n = /^( *)name:\s*(['"]?)([^'"\s#]+)\2/.exec(lignes[k])
      if (n !== null && n[1].length === indent + 2) nom = n[3]
    }
    rangees.push({ ligne: i, id: m[3], nom })
  })
  return rangees
}

// Renames in place, with every entry aimed at the old id (a `disabled: true` keeps its effect). When the file already names the
// new id, renaming could undo that entry, so the row is left and named.
function renommerRangeesDeBundle (lignes, bundles, rapport) {
  for (const r of RANGEES_DE_BUNDLE) {
    if (!bundles.includes(r.bundle)) continue
    const rangees = rangeesDuPatch(lignes)
    if (!rangees.some((x) => x.id === r.ancien && x.nom === r.paquet)) continue
    if (rangees.some((x) => x.id === r.nouveau)) { rapport.gardes.push(r.ancien); continue }
    for (const x of rangees) if (x.id === r.ancien) lignes[x.ligne] = lignes[x.ligne].replace(r.ancien, r.nouveau)
    rapport.renommes.push({ ancien: r.ancien, nouveau: r.nouveau })
  }
}

function bundlesDuProfil (fs, profilDir) {
  try { return JSON.parse(fs.lire(join(profilDir, 'package.json'))).dsh.profile.bundles.filter((b) => typeof b === 'string') } catch { return [] }
}

// The row that starts at `lignes[i]`: this line and every following line indented under it.
function finDeRangee (lignes, i) {
  let fin = i + 1
  while (fin < lignes.length && /^( {2,}|\t)\S/.test(lignes[fin])) fin += 1
  return fin
}

export function migrerProfil ({ fs, profilDir, cible }) {
  const rapport = { retires: [], gardes: [], nettoyes: [], renommes: [] }
  if (typeof cible !== 'string' || cible === '') return rapport
  const chemin = join(profilDir, 'cordis.patch.yml')
  if (!fs.existe(chemin)) return rapport
  const sansMode = comparerVersions(cible, PREMIERE_SANS_MODE) >= 0
  const equipe = comparerVersions(cible, PREMIERE_EQUIPE_SOUS_AGENTS) >= 0
  const sansAgents = comparerVersions(cible, PREMIERE_SANS_AGENTS) >= 0
  const lignes = fs.lire(chemin).split('\n')
  renommerRangeesDeBundle(lignes, bundlesDuProfil(fs, profilDir), rapport)
  const sortie = []
  for (let i = 0; i < lignes.length; i += 1) {
    if (sansMode && /^- id: tools\s*$/.test(lignes[i])) {
      const fin = finDeRangee(lignes, i)
      const corps = lignes.slice(i + 1, fin).filter((l) => l.trim() !== '')
      const soloMode = corps.length === 2 && /^ {2}config:\s*$/.test(corps[0]) && /^ {4}mode:/.test(corps[1])
      if (!soloMode) { rapport.gardes.push('tools'); sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
      sortie.push('# (removed by dsh-lifecycle: `tools` takes no `mode` since DSH 0.2.2)')
      rapport.retires.push('tools')
      i = fin - 1
      continue
    }
    if (equipe && /^- id: agent-team\s*$/.test(lignes[i])) {
      const fin = finDeRangee(lignes, i)
      const corps = lignes.slice(i + 1, fin)
      // Only the plain layout is edited (`  config:` then `    key: scalar` lines); anything else is left as it is and named.
      const plat = corps.filter((l) => l.trim() !== '').every((l, k) => (k === 0 ? /^ {2}config:\s*$/.test(l) : /^ {4}[A-Za-z]\w*:\s*\S/.test(l)))
      const cle = (l) => { const m = /^ {4}([A-Za-z]\w*):/.exec(l); return m === null ? null : m[1] }
      const refusees = corps.filter((l) => CLES_EQUIPE_REFUSEES.includes(cle(l)))
      if (refusees.length === 0) { sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
      if (!plat) { rapport.gardes.push('agent-team'); sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
      const reste = corps.filter((l) => cle(l) !== null && !CLES_EQUIPE_REFUSEES.includes(cle(l)))
      const noms = refusees.map((l) => cle(l))
      if (reste.length === 0) {
        sortie.push('# (removed by dsh-lifecycle: `agent-team` takes no ' + noms.join(', ') + ' since DSH ' + PREMIERE_EQUIPE_SOUS_AGENTS + '; the member cap is `maxActiveSubagents` on the `subagent` row)')
      } else {
        sortie.push(lignes[i], '  config:', ...reste)
      }
      rapport.nettoyes.push({ rangee: 'agent-team', cles: noms, supprimee: reste.length === 0 })
      i = fin - 1
      continue
    }
    if (sansAgents && /^- id: agent-loop\s*$/.test(lignes[i])) {
      const fin = finDeRangee(lignes, i)
      const corps = lignes.slice(i + 1, fin)
      const k = corps.findIndex((l) => /^ {4}agents:/.test(l))
      if (k < 0) { sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
      if (!/^ {4}agents:\s*\[\s*\]\s*(#.*)?$/.test(corps[k])) { rapport.gardes.push('agent-loop'); sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
      const reste = corps.filter((_, j) => j !== k)
      const cfg = reste.findIndex((l) => /^ {2}config:\s*$/.test(l))
      // `config:` left with nothing under it would be `config: null`: drop it too.
      const vide = cfg >= 0 && !reste.slice(cfg + 1).some((l) => /^ {4}\S/.test(l))
      sortie.push(lignes[i], ...(vide ? reste.filter((_, j) => j !== cfg) : reste))
      rapport.nettoyes.push({ rangee: 'agent-loop', cles: ['agents'], supprimee: false })
      i = fin - 1
      continue
    }
    sortie.push(lignes[i])
  }
  if (rapport.retires.length > 0 || rapport.nettoyes.length > 0 || rapport.renommes.length > 0) fs.ecrire(chemin, sortie.join('\n'))
  return rapport
}

/**
 * Pure. Is this existing `link:` worth re-pointing at the folder being installed? Two cases, both measured on 2026-10-08:
 *   · the link points at a folder that no longer exists (an update that ran from a temp folder and cleaned it up): nothing
 *     is left to protect, and keeping it makes `dsh plugin install` crash for good;
 *   · the link points into a folder extracted from an EARLIER Kybernos archive (its root carries the archive's manifest.json
 *     and no .git): an update is exactly the act of moving to the new folder. Before this, the update printed "success" and
 *     28 of 30 bundles kept loading from the old folder.
 * A developer's checkout (a git tree, or any folder that is not an archive extraction) is never touched.
 */
export function lienReprenable ({ fs, actuel, dir }) {
  if (typeof actuel !== 'string' || !actuel.startsWith('link:') || typeof dir !== 'string' || dir === '') return false
  const cible = actuel.slice('link:'.length)
  const fin = new RegExp('[\\\\/](?:packages[\\\\/])?' + dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$').exec(cible)
  if (fin === null) return false
  const racine = cible.slice(0, fin.index)
  if (typeof fs.existe !== 'function') return false
  if (!fs.existe(cible)) return true
  if (racine === '' || fs.existe(join(racine, '.git'))) return false
  try { return JSON.parse(fs.lire(join(racine, 'manifest.json'))).nom === 'kybernos-dsh' } catch (e) { return false }
}

// A bundle that is gone from the repository (its folder deleted) must also go from the profiles that still carry it: a `link:` to a missing
// folder makes the install stop, and its row in cordis.patch.yml names an entry that no longer exists. `retires` is the list kept in
// lifecycle-packages.json: `{ dir, nom, patchId? }`. Only a row that holds nothing but `disabled:` is removed from cordis.patch.yml; any other
// row is left and named (returned in `gardees`), like the other profile migrations above.
// The ids that cordis.patch.yml switches off: a top-level row `- id: <id>` whose own body says `disabled: true`. Such a bundle can be linked
// and named in the activation file and still never load, which is what the Suite showed as « on » for seven bundles (2026-12-07). A row
// nested under an `insert:` is not a switch and is not read. kybernos-hub/suite-host.mjs keeps a copy (a bundle cannot import scripts/);
// test-suite-host.mjs checks the two agree.
export function idsCoupes (texte) {
  const lignes = String(texte ?? '').split('\n')
  const ids = []
  for (let i = 0; i < lignes.length; i += 1) {
    const m = /^- id: (\S+)\s*$/.exec(lignes[i])
    if (m === null) continue
    const fin = finDeRangee(lignes, i)
    if (lignes.slice(i + 1, fin).some((l) => /^ {2}disabled:\s*true\s*$/.test(l))) ids.push(m[1].replace(/^['"]|['"]$/g, ''))
    i = fin - 1
  }
  return [...new Set(ids)]
}

export function retirerRangeesPatch ({ fs, profilDir, ids }) {
  const rapport = { retirees: [], gardees: [] }
  const liste = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x !== '')
  if (liste.length === 0) return rapport
  const chemin = join(profilDir, 'cordis.patch.yml')
  if (!fs.existe(chemin)) return rapport
  const lignes = fs.lire(chemin).split('\n')
  const sortie = []
  for (let i = 0; i < lignes.length; i += 1) {
    const m = /^- id: (\S+)\s*$/.exec(lignes[i])
    if (m === null || !liste.includes(m[1])) { sortie.push(lignes[i]); continue }
    const fin = finDeRangee(lignes, i)
    const corps = lignes.slice(i + 1, fin).filter((l) => l.trim() !== '')
    if (!corps.every((l) => /^ {2}disabled:\s*(true|false)\s*$/.test(l))) { rapport.gardees.push(m[1]); sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
    rapport.retirees.push(m[1])
    i = fin - 1
    // the blank line that separated this row from the next goes with it
    if (lignes[i + 1] !== undefined && lignes[i + 1].trim() === '' && sortie.length > 0 && sortie[sortie.length - 1].trim() === '') i += 1
  }
  if (rapport.retirees.length > 0) fs.ecrire(chemin, sortie.join('\n'))
  return rapport
}

export function alignerLiens ({ fs, profilDir, repoDir, packages, actives = null, anciensDepots = [], reprendre = false, rapporter = null, retires = [] }) {
  const pkg = JSON.parse(fs.lire(join(profilDir, 'package.json')))
  pkg.dependencies = pkg.dependencies || {}
  pkg.dsh = pkg.dsh || {}
  pkg.dsh.profile = pkg.dsh.profile || {}
  pkg.dsh.profile.bundles = pkg.dsh.profile.bundles || []
  // `actives` (Model 3): if given, ONLY the packages whose name is in this list
  // are linked. `null` = historical behaviour (link everything), so as not to
  // break existing calls. A disabled satellite is neither linked nor pushed
  // into dsh.profile.bundles — it will not be loaded at boot.
  // An entry without a `nom` cannot be linked: skip it. It used to push `undefined`,
  // which JSON turned into a `null` in dsh.profile.bundles — DSH logged
  // "skipping profile bundle null" at every boot.
  // Profiles written before this fix may already carry a null: drop non-strings.
  pkg.dsh.profile.bundles = (pkg.dsh.profile.bundles ?? []).filter((b) => typeof b === 'string')
  const nommes = packages.filter((p) => typeof p.nom === 'string' && p.nom !== '')
  const aLier = actives === null ? nommes : nommes.filter((p) => actives.includes(p.nom))
  for (const p of aLier) {
    const attendu = 'link:' + dossierBundle(repoDir, p.dir)
    const actuel = pkg.dependencies[p.nom]
    // Missing or non-link entry: set it. A link that is exactly the old flat
    // layout (`<repo>/<dir>`) is re-pointed to `<repo>/packages/<dir>`, otherwise
    // a profile installed before the move would break on update. Any other link
    // (a developer's own checkout, say) is left alone unless its repo is listed
    // in `anciensDepots`.
    // `anciensDepots`: checkouts we MIGRATE from on explicit request (--migrer-depuis).
    // A link to one of them (flat or in packages/) is re-pointed to this repository;
    // without that request it stays intact — never a silent migration.
    const ancienLien = actuel === 'link:' + join(repoDir, p.dir) ||
      anciensDepots.some((d) => actuel === 'link:' + join(d, p.dir) || actuel === 'link:' + join(d, 'packages', p.dir))
    // `reprendre` : install/upgrade only (the act of moving to this folder). `satellites` and `safe-mode` only toggle bundles.
    const perime = reprendre === true && ancienLien === false && actuel !== attendu && lienReprenable({ fs, actuel, dir: p.dir })
    if (perime && typeof rapporter === 'function') rapporter(p.nom, actuel, attendu)
    if (!actuel || !actuel.startsWith('link:') || ancienLien || perime) pkg.dependencies[p.nom] = attendu
    if (!pkg.dsh.profile.bundles.includes(p.nom)) pkg.dsh.profile.bundles.push(p.nom)
  }
  // A satellite REMOVED from the activation is also taken out of dsh.profile.bundles
  // and of dependencies, otherwise it stays loaded at boot when we want it
  // unplugged. We only touch the names we know (in `packages`).
  if (actives !== null) {
    const connus = new Set(packages.map((p) => p.nom))
    const actifsSet = new Set(aLier.map((p) => p.nom))
    pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((n) => !connus.has(n) || actifsSet.has(n))
    for (const nom of connus) {
      if (!actifsSet.has(nom) && pkg.dependencies[nom] !== undefined) delete pkg.dependencies[nom]
    }
  }
  const partis = new Set((Array.isArray(retires) ? retires : []).map((r) => r?.nom).filter((n) => typeof n === 'string' && n !== ''))
  if (partis.size > 0) {
    pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((n) => !partis.has(n))
    for (const nom of partis) if (typeof pkg.dependencies[nom] === 'string' && pkg.dependencies[nom].startsWith('link:')) delete pkg.dependencies[nom]
  }
  fs.ecrire(join(profilDir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  if (partis.size > 0) retirerRangeesPatch({ fs, profilDir, ids: retires.map((r) => r?.patchId) })
  return pkg
}

export function verifierBundles ({ fs, profilDir, packages }) {
  const pkg = JSON.parse(fs.lire(join(profilDir, 'package.json')))
  const deps = pkg.dependencies || {}
  const bundles = pkg.dsh?.profile?.bundles || []
  return packages.filter((p) => !bundles.includes(p.nom) || !(deps[p.nom] || '').startsWith('link:'))
}
// ── Satellite activation: new ones arrive ON ────────────────────────────────
// The file `satellites-actives.json` only lists the ACTIVE satellites. A
// satellite added to the manifest AFTER the file was written is therefore not in it,
// and would be read as « disabled »: that is what unplugged kybernos-flow (and
// eight others) for the first user who already had a file.
// Rule: a satellite marked `"defaut": "actif"` in the manifest is active
// UNLESS it was explicitly disabled (the file's `desactives` list).
//
// `"defaut": "developpement"` is a satellite that is not ready for users: off for
// everyone, whatever an older file lists, until someone switches it on by name. That
// choice is kept apart, in the file's `developpement` list (an old `actives` list is
// never one), and the satellite is on when it is in BOTH lists. Marked `actif` again,
// it comes on everywhere, except where it was switched off.
// Returns null if the file is unreadable or absent (the caller then keeps its
// « everything active » behaviour, see inactifsParDefaut for the exceptions).
const noms = (x) => Array.isArray(x) ? x : []
export function enDeveloppement (satellites) {
  return new Set(noms(satellites).filter((s) => s && s.defaut === 'developpement').map((s) => s.nom))
}

export function activesResolues ({ brut, satellites, socle }) {
  const liste = Array.isArray(brut) ? brut : Array.isArray(brut?.actives) ? brut.actives : null
  if (liste === null) return null
  const desactives = new Set(noms(brut?.desactives))
  const parDefaut = satellites.filter((s) => s.defaut === 'actif' && !desactives.has(s.nom)).map((s) => s.nom)
  const dev = enDeveloppement(satellites)
  const choisis = new Set(noms(brut?.developpement))
  return [...new Set([...socle, ...liste, ...parDefaut])].filter((n) => !dev.has(n) || choisis.has(n))
}

// The satellites a fresh profile must NOT switch on: those the manifest marks `"defaut": "inactif"` (the phone-only bundle, which swaps the real program launcher for an
// in-app one: loaded on a computer it misses `@deepseek-ai/dsh-subprocess`, leaves nine entries inactive and the installer rolls the whole install back, UJ-39),
// and those in development. An absent activation file means « everything is active » EXCEPT these. Returns a Set of names.
export function inactifsParDefaut (satellites) {
  return new Set([...noms(satellites).filter((s) => s && s.defaut === 'inactif').map((s) => s.nom), ...enDeveloppement(satellites)])
}

// What the activation file holds once `liste` (the satellites now on) was decided. `avant` is the file as it was read (any shape, or
// null), `allumes` / `eteints` the names switched on / off BY NAME just now.
//   desactives     the « actif » satellites left off (without it, the next read would turn them back on), and the earlier switch-offs
//                  of what is in development (so that being marked « actif » later does not undo them);
//   developpement  what was switched on by name while in development. Never deduced from `liste`: a list saved before a satellite
//                  went into development (an old file, what safe mode set aside) is not a choice.
// A name that is not a satellite (a switch of the core, see basculerFonction) is carried over untouched.
export function activationAEcrire ({ liste, satellites, avant = null, allumes = [], eteints = [] }) {
  const actifs = new Set(liste)
  const dev = enDeveloppement(satellites)
  const modules = new Set(satellites.map((s) => s.nom))
  const horsRegle = (n) => dev.has(n) || !modules.has(n)
  const desactives = new Set([
    ...satellites.filter((s) => s.defaut === 'actif' && !actifs.has(s.nom)).map((s) => s.nom),
    ...[...noms(avant?.desactives), ...eteints].filter((n) => horsRegle(n) && !allumes.includes(n))
  ])
  const developpement = [...new Set([...noms(avant?.developpement), ...allumes.filter((n) => dev.has(n))])].filter((n) => !eteints.includes(n))
  return { actives: liste, desactives: [...desactives], ...(developpement.length > 0 ? { developpement } : {}) }
}

// A switch of the core (packages/kybernos-plugin/features.json: a part of the main bundle that is not a satellite) in the same file.
// Only the two lists that concern it move: a machine with no `actives` list keeps « everything active ».
export function basculerFonction ({ brut, id, actif }) {
  const avant = Array.isArray(brut) ? { actives: brut } : (brut !== null && typeof brut === 'object' ? brut : {})
  const sans = (x) => noms(x).filter((n) => n !== id)
  const developpement = actif ? [...sans(avant.developpement), id] : sans(avant.developpement)
  const { developpement: ancien, ...reste } = avant
  return {
    ...reste,
    desactives: actif ? sans(avant.desactives) : [...sans(avant.desactives), id],
    ...(developpement.length > 0 ? { developpement } : {})
  }
}

// ── boot check: which failure lines are OURS ───────────────────────────────
// What a failing boot looks like in DSH's output. A line that matches is a failure of THIS boot; whether it is the suite's doing is
// decided by comparing with the same check made before anything was written (`avant`): a warning that was already there (a third-party
// plugin, a provider registered twice: the owner's own profile prints one at every start) is not ours and must not roll an install back.
export const MOTIF_ECHEC_BOOT = /did not activate|startup failed|Error:/i
// « dsh: warning: 3 entries did not activate »: the summary carries a COUNT, so its text changes when fewer entries fail.
const RESUME_ENTREES = /(\d+)\s+entr(?:y|ies) did not activate/i

export const lignesEnEchec = (sortie) => [...new Set(String(sortie).split('\n').map((l) => l.trim()).filter((l) => l !== '' && MOTIF_ECHEC_BOOT.test(l)))]

/** The failure lines that were not there before. A summary line (« N entries did not activate ») is new only when N is HIGHER than
 *  before, not when its text differs: measured on 2026-12-04 on the owner's profile, an update that fixed two of three entries made it
 *  read « 1 entry did not activate », a « new » line, and the whole install was rolled back (the Vault bundle was not involved). */
export function echecsNouveaux (echecs, avant) {
  if (avant === null || avant === undefined) return echecs
  const compte = (lignes) => [...lignes].reduce((t, l) => { const m = RESUME_ENTREES.exec(l); return m === null ? t : t + Number(m[1]) }, 0)
  const avantResume = compte(avant)
  return echecs.filter((l) => {
    const m = RESUME_ENTREES.exec(l)
    return m === null ? !avant.has(l) : Number(m[1]) > avantResume
  })
}

// ── CLI option validation (V9-B1) ───────────────────────────────────────────
// Every flag accepted by dsh-lifecycle.mjs must appear in one of these two sets.
// Anything else starting with `-` is rejected with exit 64 BEFORE any install or
// bootstrap runs, so a typo (`--dry-run`, `--dry=1`) or `--foo` can never mutate a profile.
export const OPTIONS_SANS_VALEUR = new Set([
  '--help', '-h',
  '--version', '-V',
  '--force', '--dry', '--json',
  '--restart', '--relancer',
  '--autostart', '--no-autostart',
  '--security',
  '--liste', '--dev', '--tout', '--activer', '--desactiver'
])
export const OPTIONS_AVEC_VALEUR = new Set([
  '--source', '--port', '--photo', '--url', '--ref', '--migrer-depuis', '--bundle'
])

/** Validates CLI flags against the strict allowlist. Returns `{ ok: true }` or `{ ok: false, option, raison }`. */
export function validerOptions (args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (typeof a !== 'string' || !a.startsWith('-')) continue
    if (OPTIONS_SANS_VALEUR.has(a)) continue
    if (OPTIONS_AVEC_VALEUR.has(a)) {
      const next = args[i + 1]
      if (next === undefined || next === '' || next.startsWith('-')) {
        return { ok: false, option: a, raison: `missing value for option: ${a}` }
      }
      i += 1
      continue
    }
    const hint = a === '--dry-run' || a.startsWith('--dry=') ? ' (use --dry)' : ''
    return { ok: false, option: a, raison: `unknown option: ${a}${hint}` }
  }
  return { ok: true }
}

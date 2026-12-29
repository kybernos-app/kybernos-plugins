// ── Suite panel, host half ──────────────────────────────────────────────────
// Pure logic with every side effect injected (file I/O, process spawn, clock), so
// test-suite-host.mjs can play it without DSH, a disk or a network.
//
//   · the catalogue ships inside this bundle (catalog.json) — the first launch works
//     offline; an online, signed catalogue is a later step;
//   · activation intent lives in ~/.dsh/kybernos/satellites-actives.json, the SAME
//     file the lifecycle robot reads, so a switch made here survives `install`;
//   · installing a module = the robot (`dsh-lifecycle.mjs`), which takes the safety
//     snapshot, links the bundle, checks the boot and rolls back on failure. This file
//     never edits the DSH profile itself.

import { archivePour, evaluer, TAILLE_MAX_DOC } from './catalogue-distant.mjs'

const NOM_MODULE = /^[a-z0-9][a-z0-9-]*$/

// Same rule as scripts/lifecycle-engine.mjs (enDeveloppement / activesResolues /
// activationAEcrire, explained there); test-suite-host.mjs checks the two copies agree.
// A bundle cannot import from scripts/ because the packaged archive ships bundles one by one.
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

// The copy of the robot's rule for a switch of the core (lifecycle-engine.mjs, basculerFonction): only the two lists that concern it move.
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

// What is in development is listed, so that it is not forgotten, but the panel never switches it on: only the robot does (`satellites --activer`).
// A switch of the core (catalogue `fonctions`) is such a card with no bundle; it is on when the developer's list names it.
const enDev = (m) => m.defaut === 'developpement'
const fonctionsDe = (catalogue) => noms(catalogue.fonctions)
const fonctionChoisie = (brut, id) => noms(brut?.developpement).includes(id)

const parties = (catalogue) => ({
  socle: catalogue.modules.filter((m) => m.socle).map((m) => m.nom),
  satellites: catalogue.modules.filter((m) => !m.socle).map((m) => ({ nom: m.nom, defaut: m.defaut }))
})

/**
 * Which modules the activation file switches on. No file = everything is on, except what is in development.
 * @returns {{ file: boolean, actifs: string[] }}
 */
export function lireActivation ({ catalogue, brut }) {
  const { socle, satellites } = parties(catalogue)
  const liste = activesResolues({ brut, satellites, socle })
  if (liste === null) return { file: false, actifs: catalogue.modules.filter((m) => !enDev(m)).map((m) => m.nom) }
  return { file: true, actifs: liste }
}

/**
 * Pure. What the panel lists when the signed release is the catalogue shown. A release describes the suite as it was published; a copy
 * of the suite can be AHEAD of it (a development checkout, a build made after the release) and then holds modules the release does not
 * know yet. Those modules are installed, they can be switched (activation is read from the shipped catalogue) and they have their own
 * Settings page, so hiding them made the Suite say less than the machine had. They are appended after the release's own, marked
 * `local: true`. Only when the release is NOT strictly newer than this copy: a newer release is what an update would bring, and a
 * module it dropped must not come back from the old copy.
 */
export function avecLesModulesDeCetteCopie ({ catalogue, effectif, profilBundles = null }) {
  if (effectif === null || typeof effectif !== 'object' || effectif.source !== 'signe') return effectif
  const plusRecent = effectif.suite !== null && typeof effectif.suite === 'object' && effectif.suite.plusRecent === true
  const installes = new Set((Array.isArray(profilBundles) ? profilBundles : []).filter((x) => x !== null && typeof x === 'object' && x.installed === true).map((x) => x.name))
  const connus = new Set(effectif.modules.map((m) => m.id))
  // Always surface local modules that are actually installed on disk (lane-plugins-01), even when the signed release is newer.
  const en_plus = catalogue.modules.filter((m) => !connus.has(m.id) && (!plusRecent || installes.has(m.nom))).map((m) => ({ ...m, local: true }))
  return en_plus.length === 0 ? effectif : { ...effectif, modules: effectif.modules.concat(en_plus) }
}

/** The payload of GET /kybernos-hub/suite. `effectif` is the catalogue to show (the signed online one when there is one, else the shipped
 *  one); activation is always resolved against the SHIPPED catalogue, which decides what can be switched. `distant` says what the online
 *  catalogue amounts to (see etatDistant). */
/**
 * Pure. The ids that the profile's cordis.patch.yml switches off: a top-level row `- id: <id>` whose own body says `disabled: true`. DSH's
 * plugin manager reports such a bundle as enabled (it only reads `dsh.profile.bundles`), so the Suite said « Active » for a Mermaid that never
 * loaded (K.41, 2026-12-11: the owner's « light mode » hand edit of 2026-10-27 left `dsh-mermaid` and `dsh-media-player` off). A copy of
 * `idsCoupes` of scripts/lifecycle-engine.mjs (a bundle cannot import scripts/); test-suite-host.mjs checks the two agree.
 */
export function idsCoupes (texte) {
  const lignes = String(texte ?? '').split('\n')
  const ids = []
  for (let i = 0; i < lignes.length; i += 1) {
    const m = /^- id: (\S+)\s*$/.exec(lignes[i])
    if (m === null) continue
    let fin = i + 1
    while (fin < lignes.length && /^( {2,}|\t)\S/.test(lignes[fin])) fin += 1
    if (lignes.slice(i + 1, fin).some((l) => /^ {2}disabled:\s*true\s*$/.test(l))) ids.push(m[1].replace(/^['"]|['"]$/g, ''))
    i = fin - 1
  }
  return [...new Set(ids)]
}

/**
 * Pure. The text of cordis.patch.yml without the rows that switch `ids` off, when such a row holds nothing but `disabled:` (the same rule as
 * `retirerRangeesPatch` of scripts/lifecycle-engine.mjs, which `satellites --activer` uses). A row that carries settings too is kept and named.
 * @returns {{ texte: string, retirees: string[], gardees: string[] }}
 */
export function sansRangeesCoupees (texte, ids) {
  const lignes = String(texte ?? '').split('\n')
  const liste = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x !== '')
  const sortie = []
  const rapport = { retirees: [], gardees: [] }
  for (let i = 0; i < lignes.length; i += 1) {
    const m = /^- id: (\S+)\s*$/.exec(lignes[i])
    if (m === null || !liste.includes(m[1].replace(/^['"]|['"]$/g, ''))) { sortie.push(lignes[i]); continue }
    let fin = i + 1
    while (fin < lignes.length && /^( {2,}|\t)\S/.test(lignes[fin])) fin += 1
    const corps = lignes.slice(i + 1, fin).filter((l) => l.trim() !== '')
    if (!corps.every((l) => /^ {2}disabled:\s*(true|false)\s*$/.test(l))) { rapport.gardees.push(m[1]); sortie.push(...lignes.slice(i, fin)); i = fin - 1; continue }
    rapport.retirees.push(m[1])
    i = fin - 1
  }
  return { texte: sortie.join('\n'), ...rapport }
}

/**
 * Pure. Reads installed bundles and enabled state from a profile's package.json (`dependencies` + `dsh.profile.bundles`),
 * used as a host-side fallback when the browser's `remote.pluginManager.listBundles` RPC is unavailable or fails (V2-B1/V8-B4).
 */
export function bundlesDuProfil (pkg) {
  if (pkg === null || pkg === undefined || typeof pkg !== 'object') return null
  const deps = pkg.dependencies !== null && typeof pkg.dependencies === 'object' ? Object.keys(pkg.dependencies) : []
  const actifs = Array.isArray(pkg.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles.filter((x) => typeof x === 'string' && x !== '') : []
  const actifSet = new Set(actifs)
  const tous = [...new Set([...deps, ...actifs])]
  if (tous.length === 0) return []
  return tous.map((name) => ({ name, enabled: actifSet.has(name), installed: true }))
}

export function charge ({ catalogue, brut, etatHub, effectif, distant, coupes = [], profilBundles = null }) {
  const act = lireActivation({ catalogue, brut })
  const actifs = new Set(act.actifs)
  const vu = avecLesModulesDeCetteCopie({ catalogue, effectif: effectif ?? { ...catalogue, source: 'embarque' }, profilBundles })
  // The help of a module ships with the suite and describes the code that RUNS: the signed online catalogue carries the versions and the
  // promises, and its help only fills a module this copy does not hold (A6-26: the release described an older Ollama page than the checkout).
  const aides = new Map(catalogue.modules.filter((m) => m.aide !== undefined).map((m) => [m.id, m.aide]))
  // So does its name (R-A5-01): the release published before a rename kept calling Kaby « Kyber », in the module list and in the card of the « ? How it works » pill.
  const titres = new Map(catalogue.modules.filter((m) => typeof m.titre === 'string' && m.titre !== '').map((m) => [m.id, m.titre]))
  // A module this copy holds is judged by this copy (activation is resolved against it); one only the release knows, by the release.
  const ici = new Map(catalogue.modules.map((m) => [m.id, m]))
  // What is in development shows whatever catalogue is on screen: the signed release leaves it out, so this copy adds its own, even
  // under a newer release (which cannot have dropped what it never lists).
  const affiches = new Set(vu.modules.map((m) => m.id))
  const modules = vu.modules.concat(catalogue.modules.filter((m) => enDev(m) && !affiches.has(m.id)).map((m) => ({ ...m, local: true }))).map((m) => {
    const livree = aides.get(m.id)
    const aide = livree !== undefined ? livree : m.aide
    const experimental = enDev(ici.get(m.id) ?? m)
    // The group too is this copy's (2026-12-07): a release published before Kybernos Essentials lists the members one by one.
    const groupe = ici.has(m.id) ? ici.get(m.id).groupe : m.groupe
    const { groupe: _g, ...sans } = m
    return { ...sans, ...(typeof groupe === 'string' ? { groupe } : {}), ...(aide === undefined ? {} : { aide }), ...(titres.has(m.id) ? { titre: titres.get(m.id) } : {}), ...(experimental ? { experimental: true } : {}), voulu: m.socle ? true : actifs.has(m.nom) }
  })
  const fonctions = fonctionsDe(catalogue).map((f) => ({ ...f, nom: f.id, socle: false, fonction: true, experimental: true, voulu: fonctionChoisie(brut, f.id) }))
  return {
    ok: true,
    catalogue: { schema: vu.schema, familles: vu.familles, groupes: Array.isArray(catalogue.groupes) ? catalogue.groupes : [], source: vu.source, suite: vu.suite ?? null },
    // The experimental cards close the list, together.
    modules: [...modules.filter((m) => m.experimental !== true), ...modules.filter((m) => m.experimental === true), ...fonctions],
    activationFichier: act.file,
    hub: etatHub ?? null,
    distant: distant ?? null,
    // The package names of the modules the profile switches off by a `disabled: true` row (the patch id is the catalogue id): the panel shows them
    // off whatever DSH's manager says, and switching one on goes through the manager, which lifts the row.
    coupes: catalogue.modules.filter((m) => Array.isArray(coupes) && coupes.includes(m.id)).map((m) => m.nom),
    ...(Array.isArray(profilBundles) ? { profilBundles } : {})
  }
}

/**
 * Is this instance a server or container deployment (Coolify, Docker, a VPS template)? Such an instance is updated by REBUILDING it, not
 * by replacing files inside a running container: the replacement would be lost at the next redeploy, and there may be no process manager
 * to restart it. Pure: `env` (process.env) and `existe(path)` are injected.
 * `KYBERNOS_HOSTED` decides when it is set (1 / true / yes = hosted, 0 / false / no = not: a local DSH that happens to run in a
 * container). Otherwise: the Kybernos gate's own variables, the `COOLIFY_*` variables Coolify puts in every container it builds, and
 * the marker file Docker creates.
 * @returns {{ heberge: boolean, raison: 'env' | 'gate' | 'coolify' | 'container' | null }}
 */
export function detecterHebergement ({ env, existe }) {
  const e = env !== null && typeof env === 'object' ? env : {}
  const texte = (k) => (typeof e[k] === 'string' ? e[k].trim() : '')
  const force = texte('KYBERNOS_HOSTED').toLowerCase()
  if (['1', 'true', 'yes'].includes(force)) return { heberge: true, raison: 'env' }
  if (['0', 'false', 'no'].includes(force)) return { heberge: false, raison: null }
  if (texte('KYBERNOS_PUBLIC_HOST') !== '' || texte('KYBERNOS_GATE_PASSWORD') !== '') return { heberge: true, raison: 'gate' }
  if (Object.keys(e).some((k) => /^COOLIFY_/.test(k))) return { heberge: true, raison: 'coolify' }
  try { if (typeof existe === 'function' && existe('/.dockerenv') === true) return { heberge: true, raison: 'container' } } catch (x) { /* unreadable: not a container */ }
  return { heberge: false, raison: null }
}

/** The platform key a release names its archives by. */
export const plateformeDe = (processPlatform) => (processPlatform === 'darwin' ? 'mac' : processPlatform === 'win32' ? 'windows' : 'linux')

/**
 * What the online catalogue amounts to, for the panel. `evaluation` = evaluer(...) of the cached release (or null), `cle` = a trusted key is
 * installed, `urlConfiguree`, `plateforme`, `racineDev` = this is a development checkout (a git working tree: it is updated with git).
 * `miseAJour.possible` is true only when an update can really be applied from here.
 */
export function etatDistant ({ evaluation, cle, urlConfiguree, plateforme, racineDev, racinePromue, derniere, hebergement }) {
  const ok = evaluation !== null && evaluation !== undefined && evaluation.ok === true
  let raison = null
  if (!cle) raison = 'no-key'
  else if (!ok) raison = 'no-release'
  else if (!evaluation.plusRecent) raison = 'up-to-date'
  // A hosted instance is rebuilt, not patched in place. Checked BEFORE the development checkout: the image of a hosted instance is often
  // built from a git clone, so it would otherwise be told to run `git pull` inside a container.
  else if (hebergement !== undefined && hebergement !== null && hebergement.heberge === true) raison = 'hosted-instance'
  else if (archivePour(evaluation.doc, plateforme) === null) raison = 'no-archive-for-platform'
  else if (racineDev === true && racinePromue === true) raison = 'promoted-copy'
  else if (racineDev === true) raison = 'development-checkout'
  return {
    cle: Boolean(cle),
    urlConfiguree: Boolean(urlConfiguree),
    evaluation: evaluation === null || evaluation === undefined ? 'aucune' : (ok ? 'ok' : evaluation.erreur),
    suite: ok ? evaluation.doc.suite.version : null,
    publieLe: ok ? evaluation.doc.publieLe : null,
    plusRecent: ok && evaluation.plusRecent === true,
    miseAJour: { possible: raison === null, raison },
    hebergement: { heberge: hebergement?.heberge === true, raison: hebergement?.raison ?? null },
    derniere: derniere ?? null
  }
}

/**
 * Ask the online catalogue. Nothing is downloaded without a trusted key to check it with, and nothing reaches the cache unless it
 * verifies: a refused answer leaves the cache (and so the panel) exactly as it was.
 * `telecharger(url, { max })` resolves the bytes. @returns {{ ok, etat?, erreur?, suite?, publieLe? }}
 */
export async function rafraichir ({ url, cles, versionSuite, telecharger, ecrireCache }) {
  if (!Array.isArray(cles) || cles.length === 0) return { ok: false, erreur: 'pas-de-cle' }
  if (typeof url !== 'string' || !/^https:\/\/[^\s]+$/.test(url)) return { ok: false, erreur: 'url' }
  let octets
  let signature
  try {
    octets = await telecharger(url, { max: TAILLE_MAX_DOC })
    signature = (await telecharger(url + '.sig', { max: 1024 })).toString('utf8')
  } catch (e) { return { ok: false, erreur: 'reseau', detail: String(e?.message ?? e) } }
  const v = evaluer({ octets, signature, cles, versionSuite })
  if (!v.ok) return { ok: false, erreur: v.erreur, detail: v.detail }
  try { ecrireCache({ octets, signature }) } catch (e) { return { ok: false, erreur: 'cache', detail: String(e?.message ?? e) } }
  return { ok: true, etat: v.plusRecent ? 'nouveau' : 'a-jour', suite: v.doc.suite.version, publieLe: v.doc.publieLe }
}

/** The cached release, re-verified every time it is used (a cache file that was edited stops verifying). */
export function evaluerCache ({ lireCache, cles, versionSuite }) {
  let c = null
  try { c = lireCache() } catch (e) { c = null }
  if (c === null || c === undefined) return null
  return evaluer({ octets: c.octets, signature: c.signature, cles, versionSuite })
}

/**
 * Update the WHOLE suite from the verified release: download the archive for this platform, check its SHA-256 and size against the signed
 * document, extract it, then let the lifecycle robot that ships INSIDE the archive do the install (it checks the manifest of every file,
 * takes the safety snapshot, verifies the boot and rolls back on failure). DSH is not restarted here.
 * Everything with a side effect is injected. `progres(etat)` is told: telechargement | extraction | installation.
 * @returns {{ ok: boolean, error?: string, detail?: string, relanceRequise?: boolean, version?: string }}
 */
export async function mettreAJour ({ evaluation, plateforme, racineDev, hebergement, telechargerVers, extraire, executer, nettoyer, progres }) {
  if (hebergement?.heberge === true) return { ok: false, error: 'hosted-instance' }
  if (racineDev === true) return { ok: false, error: 'development-checkout' }
  if (evaluation === null || evaluation === undefined || evaluation.ok !== true || evaluation.plusRecent !== true) return { ok: false, error: 'nothing-to-update' }
  const archive = archivePour(evaluation.doc, plateforme)
  if (archive === null) return { ok: false, error: 'no-archive-for-platform' }
  try {
    progres('telechargement')
    const recu = await telechargerVers(archive.url, { max: archive.taille })
    if (recu.taille !== archive.taille || recu.sha256 !== archive.sha256) return { ok: false, error: 'digest-mismatch' }
    progres('extraction')
    const racine = await extraire(recu.fichier)
    progres('installation')
    const r = await executer(racine)
    // A robot that exits non-zero has said it put everything back (« back to how it was »). One that was KILLED (a signal: its time limit, `kill`, the machine going down) said
    // nothing: the page must not promise that the current install is intact (L3-88).
    if (r.code !== 0) return { ok: false, error: r.signal ? 'robot-stopped' : 'robot-refused', detail: String(r.sortie ?? '').split('\n').slice(-6).join('\n') }
    return { ok: true, relanceRequise: true, version: evaluation.doc.suite.version }
  } catch (e) {
    return { ok: false, error: String(e?.code ?? 'update-failed'), detail: String(e?.message ?? e) }
  } finally {
    try { await nettoyer() } catch (e) { /* a temp folder left behind is not worth failing for */ }
  }
}

const idConnu = (catalogue, id) => (typeof id === 'string' && NOM_MODULE.test(id)) ? (catalogue.modules.find((m) => m.id === id) ?? null) : null

/**
 * Switch a satellite, or a switch of the core, in the activation file. The socle cannot be switched. What is in development can be
 * switched off here, never on: unless a developer already switched it on by command, `activer` answers `in-development`.
 * @returns {{ ok: boolean, error?: string, ecrit?: object }}
 */
export function basculer ({ catalogue, brut, id, actif }) {
  const f = fonctionsDe(catalogue).find((x) => x.id === id)
  if (f !== undefined) {
    if (actif === true && !fonctionChoisie(brut, f.id)) return { ok: false, error: 'in-development' }
    return { ok: true, ecrit: basculerFonction({ brut, id: f.id, actif: actif === true }) }
  }
  const m = idConnu(catalogue, id)
  if (m === null) return { ok: false, error: 'unknown-module' }
  if (m.socle) return { ok: false, error: 'socle-cannot-be-switched' }
  const { satellites } = parties(catalogue)
  const cible = new Set(lireActivation({ catalogue, brut }).actifs)
  if (actif === true && enDev(m) && !cible.has(m.nom)) return { ok: false, error: 'in-development' }
  if (actif === true) cible.add(m.nom); else cible.delete(m.nom)
  const geste = actif === true ? { allumes: [m.nom] } : { eteints: [m.nom] }
  return { ok: true, ecrit: activationAEcrire({ liste: [...cible], satellites, avant: brut, ...geste }) }
}

/**
 * Install = activate + run the robot. `executer(argv)` resolves { code, sortie }.
 * The robot never restarts DSH here (no --restart): the panel shows "relaunch to apply".
 *
 * The activation is written BEFORE the robot runs (the robot links the bundles the file names), so when the robot cannot start or refuses, it is written back to what
 * it was: `brut`, the file as it was read, or `null` for « there was no file » (`ecrire(null)` removes it; with no file everything is on). Before this, a module whose
 * install failed stayed « wanted » and the file appeared with the full list (L3-95). `activationRestauree` says whether the previous state is back.
 */
export async function installer ({ catalogue, effectif, brut, lire, lireBrut, id, ecrire, ecrireBrut, executer }) {
  const m = idConnu(catalogue, id)
  if (m === null) {
    // Module announced by the signed release but not in this shipped copy (lane-hub-03): say suite update required instead of 404 unknown-module.
    if (effectif !== undefined && effectif !== null && idConnu(effectif, id) !== null) {
      return { ok: false, error: 'suite-update-required', detail: 'Update the Kybernos Suite before installing this module.' }
    }
    return { ok: false, error: 'unknown-module' }
  }
  let ecritIci = null
  let ecritTexte = null
  let avantTexte
  if (!m.socle) {
    const b = basculer({ catalogue, brut, id, actif: true })
    if (!b.ok) return b
    try {
      if (typeof lireBrut === 'function') avantTexte = lireBrut()
      if (typeof ecrireBrut === 'function' && (typeof avantTexte === 'string' || avantTexte === null)) {
        // Keep the file's own bytes: a rollback must put back exactly what was there, not a pretty-printed copy (R25-52).
        ecritTexte = JSON.stringify(b.ecrit, null, 2) + '\n'
        ecrireBrut(ecritTexte)
      } else {
        ecrire(b.ecrit)
      }
    } catch (e) { return { ok: false, error: 'activation-write-failed', detail: String(e?.message ?? e) } }
    ecritIci = b.ecrit
  }
  const defaire = () => {
    if (ecritIci === null) return {}
    try {
      // Re-read activation before rollback so switches made by another window while the robot ran are preserved (lane-hub-01). Compared with what
      // WE wrote: against `brut` it always differed, so the file never came back as it was (R21-PLG-01).
      if (typeof lire === 'function') {
        const actuel = lire()
        if (actuel !== null && typeof actuel === 'object' && JSON.stringify(actuel) !== JSON.stringify(ecritIci)) {
          if (lireActivation({ catalogue, brut }).actifs.includes(m.nom)) return { activationRestauree: true } // it was already wanted before this install
          const b2 = basculer({ catalogue, brut: actuel, id, actif: false })
          if (b2.ok) { ecrire(b2.ecrit); return { activationRestauree: true } }
        }
      }
      if (typeof ecrireBrut === 'function' && ecritTexte !== null) {
        const actuelTexte = typeof lireBrut === 'function' ? lireBrut() : undefined
        if (actuelTexte === ecritTexte) {
          ecrireBrut(avantTexte ?? null)
          return { activationRestauree: true }
        }
        if (actuelTexte === null && avantTexte === null) return { activationRestauree: true }
        // Another window changed or removed the file meanwhile: keep its change, never write our old bytes over it.
        return { activationRestauree: false, conflit: true }
      }
      ecrire(brut ?? null)
      return { activationRestauree: true }
    } catch (e) { return { activationRestauree: false } }
  }
  let r
  try { r = await executer(['install']) } catch (e) { return { ok: false, error: 'robot-failed', detail: String(e?.message ?? e), ...defaire() } }
  if (r.code !== 0) return { ok: false, error: r.signal ? 'robot-stopped' : 'robot-refused', detail: String(r.sortie ?? '').split('\n').slice(-6).join('\n'), ...defaire() }
  return { ok: true, relanceRequise: true }
}

/** Version order, the robot's own rule (scripts/lifecycle-engine.mjs): segment by segment, so 0.1.10 is later than 0.1.7, and a
 *  pre-release comes before its release. Duplicated on purpose: this bundle reads on its own, with no cross import. */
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

/** The shape of an engine version the one-click engine fix accepts: an exact DSH release, with an optional alpha/beta/rc pre-release. */
export const FORME_VERSION_MOTEUR = /^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/

/**
 * Is `version` eligible in the engine zone? `zone` = dsh-compat.json's `dsh` range (null = unknown: never).
 * With an optional `defaultMax`, min..defaultMax is the automatic range and only an exact literal `testees`
 * pin up to max is accepted beyond it, for an explicit target (the default for the one-click route; pass
 * false, `{ explicit: false }` or `{ automatic: true }` to refuse those pins). An invalid zone refuses all.
 */
export function versionDansZone (version, zone, options = {}) {
  if (typeof version !== 'string' || FORME_VERSION_MOTEUR.test(version) !== true) return false
  if (zone === null || zone === undefined || typeof zone !== 'object' || typeof zone.min !== 'string' || typeof zone.max !== 'string') return false
  if (FORME_VERSION_MOTEUR.test(zone.min) !== true || FORME_VERSION_MOTEUR.test(zone.max) !== true || comparerVersions(zone.min, zone.max) > 0) return false
  let defaultMax
  if (zone.defaultMax !== undefined) {
    if (typeof zone.defaultMax !== 'string' || FORME_VERSION_MOTEUR.test(zone.defaultMax) !== true ||
        comparerVersions(zone.defaultMax, zone.min) < 0 || comparerVersions(zone.defaultMax, zone.max) > 0) return false
    defaultMax = zone.defaultMax
  }
  if (comparerVersions(version, zone.min) < 0 || comparerVersions(version, zone.max) > 0) return false
  if (defaultMax === undefined || comparerVersions(version, defaultMax) <= 0) return true
  const explicit = typeof options === 'boolean'
    ? options
    : options === null || options === undefined
      ? true
      : options.explicit !== false && options.automatic !== true
  if (explicit !== true) return false
  return Array.isArray(zone.testees) && zone.testees.some((pin) => typeof pin === 'string' && pin === version)
}

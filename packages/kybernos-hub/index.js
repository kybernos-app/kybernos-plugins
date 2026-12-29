// ═══════════════════════════════════════════════════════
// kybernos-hub — host half.
//
// Tracks whether DSH boots lead to a working GUI (see boot-guard.mjs) and serves
// two routes:
//   GET  /kybernos-hub/state    → boot verdict + recommendation
//   POST /kybernos-hub/beacon   → {type: 'loading' | 'alive', bootId}
//
// It never edits the profile. If it sees repeated failed boots it LOGS the exact
// command to run: `node scripts/dsh-lifecycle.mjs safe-mode on`.
//
// The whole apply() is guarded: a failure here must never stop DSH from starting.
// No @deepseek-ai/* import: a plugin linked as @local/… cannot resolve them.
// ═══════════════════════════════════════════════════════

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { FICHIER_ETAT } from './boot-guard.mjs'
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { creerHub, monterRoutes, monterSuite } from './hub-host.mjs'
import { URL_PAR_DEFAUT } from './catalogue-distant.mjs'
import { bundlesDuProfil, charge, detecterHebergement, idsCoupes, plateformeDe, sansRangeesCoupees } from './suite-host.mjs'
import { balayerOrphelins, creerTelechargeurs } from './telechargement.mjs'
import { ecrirePaire, lirePaire } from './cache-paire.mjs'
import { fichierVerrou, lireVerrou } from './install-lock.mjs'
import { sweepStaleCaptures } from './stale-captures.mjs'

export const name = 'kybernos-hub'

const FICHIER_ACTIVATION = 'satellites-actives.json'

// The real I/O of the Suite panel. Kept here (not in suite-host.mjs) so the logic stays testable.
const FICHIER_CATALOGUE_DISTANT = 'catalogue-distant.json'

/**
 * Where the relaunch tool is: `<DSH home>/tools/dsh-relance.mjs` when it exists (the person's own copy, found first), else `scripts/dsh-relance.mjs` of the suite
 * (`racine`), which the release archive carries (scripts/paquet.mjs) but nothing copies into `tools/`; `null` when neither exists.
 */
export const outilRelance = (dshHome, racine, existe = existsSync) => {
  const chezLaPersonne = join(dshHome, 'tools', 'dsh-relance.mjs')
  if (existe(chezLaPersonne)) return chezLaPersonne
  const livre = join(racine, 'scripts', 'dsh-relance.mjs')
  return existe(livre) ? livre : null
}


/** The signal that ended a child (its time limit sends SIGTERM and sets `killed`, a `kill` sets `signal`), or null when it exited by itself: a robot that exits says it put everything back, one that was killed said nothing (L3-88). */
export const signalDe = (erreur) => (erreur !== null && erreur !== undefined && typeof erreur.signal === 'string' ? erreur.signal : (erreur !== null && erreur !== undefined && erreur.killed === true ? 'SIGTERM' : null))

export function suiteDeps (dshHome, hub) {
  const ici = dirname(fileURLToPath(import.meta.url))
  const racineDepot = join(ici, '..', '..')
  const dossierKb = join(dshHome, 'kybernos')
  const cache = join(dossierKb, FICHIER_CATALOGUE_DISTANT)
  const telechargeurs = creerTelechargeurs()
  const catalogue = JSON.parse(readFileSync(join(ici, 'catalog.json'), 'utf8'))
  const fichier = join(dshHome, 'kybernos', FICHIER_ACTIVATION)
  const dossierProfil = process.env.KBLIFE_PROFIL || join(dshHome, 'profiles', 'web')
  const patchProfil = join(dossierProfil, 'cordis.patch.yml')
  const pkgProfil = join(dossierProfil, 'package.json')
  const robot = join(ici, '..', '..', 'scripts', 'dsh-lifecycle.mjs')
  // The relaunch tool: the copy under <DSH home>/tools if the person has one (an older hand-made copy keeps working), else the one the suite carries.
  const outilDeRelance = () => outilRelance(dshHome, racineDepot)
  const ecrireActivationTexte = (texte) => {
    if (texte === null) { rmSync(fichier, { force: true }); return }
    if (typeof texte !== 'string') throw new Error('the activation text must be a string or null')
    mkdirSync(dirname(fichier), { recursive: true })
    const tmp = fichier + '.tmp-' + process.pid
    writeFileSync(tmp, texte)
    renameSync(tmp, fichier)
  }
  return {
    catalogue,
    hub,
    lireActivation: () => { try { return JSON.parse(readFileSync(fichier, 'utf8')) } catch { return null } },
    // The activation file as bytes: a rollback puts the exact original text back (R25-52). ENOENT alone means « no file »; another read error means unknown.
    lireActivationTexte: () => { try { return readFileSync(fichier, 'utf8') } catch (e) { return e?.code === 'ENOENT' ? null : undefined } },
    // What the profile's cordis.patch.yml switches off by hand (`disabled: true`): DSH's manager still calls those bundles enabled (K.41).
    lireCoupes: () => { try { return idsCoupes(readFileSync(patchProfil, 'utf8')) } catch { return [] } },
    // Profile's installed/enabled bundles from package.json as host fallback when the browser RPC fails (V2-B1/V8-B4).
    lireProfilBundles: () => { try { return bundlesDuProfil(JSON.parse(readFileSync(pkgProfil, 'utf8'))) } catch { return null } },
    leverCoupe: (id) => {
      const r = sansRangeesCoupees(readFileSync(patchProfil, 'utf8'), [id])
      if (r.retirees.length > 0) { const tmp = patchProfil + '.tmp-' + process.pid; writeFileSync(tmp, r.texte); renameSync(tmp, patchProfil) }
      return r
    },
    // ── the online (signed) catalogue and the suite update: see catalogue-distant.mjs and suite-host.mjs ──
    // The public key(s) this bundle trusts. None installed = the online catalogue is never asked for.
    cles: () => { try { const j = JSON.parse(readFileSync(join(ici, 'catalog-pubkey.json'), 'utf8')); return Array.isArray(j.cles) ? j.cles : [] } catch { return [] } },
    versionSuite: () => { try { return readFileSync(join(racineDepot, 'VERSION'), 'utf8').trim() } catch { return '0.0.0' } },
    // The setting `catalogueUrl` of ~/.dsh/kybernos/settings.json overrides the default (an empty string turns the online catalogue off).
    urlCatalogue: () => {
      try {
        const v = JSON.parse(readFileSync(join(dossierKb, 'settings.json'), 'utf8')).catalogueUrl
        if (typeof v === 'string') return v.trim()
      } catch { /* the default applies */ }
      return URL_PAR_DEFAUT
    },
    lireCache: () => lirePaire(cache),
    // The bytes and their signature only mean something together: written as a pair that can never be left half-replaced (cache-paire.mjs).
    ecrireCache: (paire) => ecrirePaire(cache, paire),
    telecharger: telechargeurs.telecharger,
    telechargerVers: telechargeurs.telechargerVers,
    extraire: telechargeurs.extraire,
    nettoyer: telechargeurs.nettoyer,
    // The installation lock the robot writes (install-lock.mjs): the hub only reads it, which also removes a stale one (dead pid).
    lireVerrou: () => lireVerrou({ fichier: fichierVerrou(dshHome) }),
    // The temp folders (up to 300 MB) of an update whose DSH was killed before its clean-up: removed at start and when an installer that outlived its DSH ends.
    // A folder an installer still runs from, or whose maker is alive, is kept.
    balayer: () => { const v = lireVerrou({ fichier: fichierVerrou(dshHome) }); return balayerOrphelins({ verrou: v.etat === 'tenu' ? v.verrou : null }) },
    // The robot that ships INSIDE the verified archive installs it (the same contract as running ./kybernos-update by hand).
    executerArchive: (racine) => new Promise((resolve) => {
      execFile(process.execPath, [join(racine, 'scripts', 'dsh-lifecycle.mjs'), 'upgrade', '--source', racine], { env: { ...process.env, DSH_HOME: dshHome }, timeout: 20 * 60 * 1000, maxBuffer: 8 * 1024 * 1024 },
        (erreur, sortie, err) => resolve({ code: erreur ? (typeof erreur.code === 'number' ? erreur.code : 1) : 0, signal: signalDe(erreur), sortie: String(sortie ?? '') + String(err ?? '') }))
    }),
    // The engine zone this plugin was tested with (dsh-compat.json next to the bundle). With defaultMax, the route
    // accepts min..defaultMax and, above it, only exact testees through max. Invalid optional fields are passed through
    // so the zone check refuses the whole zone rather than silently reopening the continuous range.
    zoneMoteur: () => {
      try {
        const d = JSON.parse(readFileSync(join(racineDepot, 'dsh-compat.json'), 'utf8')).dsh
        if (d === null || typeof d !== 'object' || typeof d.min !== 'string' || typeof d.max !== 'string') return null
        const zone = { min: d.min, max: d.max }
        if (Object.prototype.hasOwnProperty.call(d, 'defaultMax')) zone.defaultMax = d.defaultMax
        if (Object.prototype.hasOwnProperty.call(d, 'testees')) zone.testees = d.testees
        return zone
      } catch { return null }
    },
    // A git working tree is a development checkout: it is updated with git, never by replacing it with an archive.
    racineDev: () => existsSync(join(racineDepot, '.git')),
    // A copy promoted into the owner's app (scripts/stable.mjs leaves .kb-ready in it) is a git tree too, but it is updated by promotion
    // (About › « Update and restart »), not with git in that folder: the panel says so instead of « development checkout ».
    racinePromue: () => existsSync(join(racineDepot, '.kb-ready')),
    // A server or container deployment is rebuilt, not updated in place (see detecterHebergement).
    hebergement: () => detecterHebergement({ env: process.env, existe: existsSync }),
    plateforme: plateformeDe(process.platform),
    ecrireActivation: (obj) => {
      // `null` puts the file back to « there is none » (= everything on): what a failed install does when the person had no activation file before it.
      if (obj === null) { rmSync(fichier, { force: true }); return }
      ecrireActivationTexte(JSON.stringify(obj, null, 2) + '\n')
    },
    ecrireActivationTexte,
    executer: (argv) => new Promise((resolve, reject) => {
      if (!existsSync(robot)) { reject(new Error('lifecycle robot not found next to this bundle (' + robot + ')')); return }
      execFile(process.execPath, [robot, ...argv], { env: { ...process.env, DSH_HOME: dshHome }, timeout: 10 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 },
        (erreur, sortie, err) => resolve({ code: erreur ? (typeof erreur.code === 'number' ? erreur.code : 1) : 0, signal: signalDe(erreur), sortie: String(sortie ?? '') + String(err ?? '') }))
    }),
    // Detached, like the relaunch tool: DSH stops itself, the child survives and brings it back.
    // The tool restarts the instance on the port it is given (3080 when none): the page's own port is passed, so a DSH that listens elsewhere
    // restarts itself and not whatever sits on 3080. The route reads it from the socket; DSH_PORT is the fallback (as in kybernos-relance).
    relancer: async (instance) => {
      const relance = outilDeRelance()
      if (relance === null) return { ok: false, error: 'relaunch-tool-missing' }
      const envPort = Number(process.env.DSH_PORT)
      const port = Number.isInteger(instance?.port) && instance.port > 0 ? instance.port : (Number.isInteger(envPort) && envPort > 0 ? envPort : null)
      const argv = [relance, 'relance', '--avec-autres', ...(port !== null ? ['--port', String(port)] : [])]
      const enfant = spawn(process.execPath, argv, { detached: true, stdio: 'ignore', env: { ...process.env, DSH_HOME: dshHome } })
      enfant.unref()
      return { ok: true }
    }
  }
}

const dire = (message) => console.log('[kybernos-hub] ' + message)

/** Who the agent says it works in: the product's name, not the engine's. */
export const identitySection = (systemPrompt) => ({ name: 'harness:identity', order: systemPrompt.getSectionOrder('HARNESS_IDENTITY'), interpolate: false, text: 'You are an AI agent of Kybernos.' })

/**
 * What the agent is told of the modules that are off: someone who asks for a presentation while Slides is off got no word about it (R22-57). `state` is what the
 * Suite's panel reads (`charge`). Empty when nothing is off. What is in development is not offered.
 */
export const offModulesText = (state) => {
  const cut = new Set(state?.coupes ?? [])
  // the profile says what is really loaded; the wish is only read when it cannot be
  const loaded = Array.isArray(state?.profilBundles) && state.profilBundles.length > 0 ? new Set(state.profilBundles.filter((b) => b.enabled).map((b) => b.name)) : null
  const off = (state?.modules ?? []).filter((m) => m.socle !== true && m.experimental !== true && m.id !== 'kybernos-no-process' && ((loaded === null ? m.voulu !== true : !loaded.has(m.nom)) || cut.has(m.nom)))
  if (off.length === 0) return ''
  return 'Kybernos modules that are switched off on this computer, so their tools are missing here:\n' +
    off.map((m) => '- ' + m.titre + ': ' + String(m.promesse?.en ?? '').trim()).join('\n') +
    '\nWhen the person asks for what one of them does, say in one sentence that the module is off and that they can switch it on in Settings › Kybernos Suite (Kybernos then asks to restart), and offer what you can do without it. Never switch one on yourself, and do not mention them otherwise.'
}

export function apply (ctx) {
  try {
    const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
    const fichier = join(dshHome, 'kybernos', FICHIER_ETAT)
    const hub = creerHub({
      lire: () => { try { return JSON.parse(readFileSync(fichier, 'utf8')) } catch { return null } },
      ecrire: (etat) => {
        mkdirSync(dirname(fichier), { recursive: true })
        const tmp = fichier + '.tmp-' + process.pid
        writeFileSync(tmp, JSON.stringify(etat, null, 2) + '\n')
        renameSync(tmp, fichier)
      },
      maintenant: () => new Date().toISOString(),
      nouvelId: () => randomUUID()
    })
    const verdict = hub.demarrer()
    if (verdict.mode === 'safe') dire('safe mode is ON — only the socle is loaded. To leave it: node scripts/dsh-lifecycle.mjs safe-mode off')
    else if (verdict.mode === 'safe-recommande') {
      dire('⚠ ' + verdict.raison + '.')
      dire('  See the exact action with:  node scripts/dsh-lifecycle.mjs safe-mode status')
    }
    const liens = { effect: (fn, etiquette) => ctx.effect(fn, etiquette) }
    // The folders a cut engine left in the temp directory (up to several GB), a minute after the start.
    ctx.effect(() => {
      const t = setTimeout(() => {
        sweepStaleCaptures().then((names) => { if (names.length > 0) dire('removed ' + names.length + ' abandoned temp folder(s) of the engine') }, () => {})
      }, 60000)
      if (typeof t.unref === 'function') t.unref()
      return () => clearTimeout(t)
    }, 'kybernos-hub: abandoned temp folders')
    // The engine opens every prompt with « You are an AI agent powered by DeepSeek Harness », and the agent repeats it to the person (R22-52). The same section
    // registered again by its name wins (the engine's own rule); taken away with this bundle, the engine's words come back.
    try {
      ctx.inject(['systemPrompt'], (scope) => {
        try { scope.systemPrompt.section(identitySection(scope.systemPrompt)) } catch (erreur) { dire('identity not set: ' + String(erreur?.message ?? erreur)) }
      })
    } catch (erreur) { dire('identity not set: ' + String(erreur?.message ?? erreur)) }
    try {
      ctx.inject(['systemPrompt'], (scope) => {
        try {
          const deps = suiteDeps(dshHome, hub)
          // read once: a switch takes effect at the next start, and the prompt must not change in the middle of a chat
          const text = offModulesText(charge({ catalogue: deps.catalogue, brut: deps.lireActivation(), coupes: deps.lireCoupes(), profilBundles: deps.lireProfilBundles() }))
          if (text !== '') scope.systemPrompt.section({ name: 'kybernos:modules-off', order: 142, interpolate: false, text: () => text })
        } catch (erreur) { dire('modules that are off not told: ' + String(erreur?.message ?? erreur)) }
      })
    } catch (erreur) { dire('modules that are off not told: ' + String(erreur?.message ?? erreur)) }
    const monter = (webServer) => {
      try { monterRoutes(webServer, hub, liens); dire('routes mounted') } catch (erreur) { dire('routes not mounted: ' + String(erreur?.message ?? erreur)) }
      // The Suite panel is separate from the boot guard: if it cannot start, the guard above still runs.
      try { monterSuite(webServer, suiteDeps(dshHome, hub), liens); dire('suite routes mounted') } catch (erreur) { dire('suite routes not mounted: ' + String(erreur?.message ?? erreur)) }
    }
    if (ctx.get('webServer') !== undefined) monter(ctx.get('webServer'))
    else ctx.inject(['webServer'], (hote) => monter(hote.webServer))
  } catch (erreur) {
    dire('hub disabled: ' + String(erreur?.message ?? erreur))
  }
}

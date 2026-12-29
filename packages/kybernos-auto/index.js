// ═══════════════════════════════════════════════════════════════════════════
// kybernos-auto — host half.
//
// Auto mode, in ONE dedicated bundle (02/10/2026, user decision):
//   • state PER SESSION   → <DSH home>/kybernos/auto-sessions.json  (~/.dsh by default)
//   • whitelist/classifier (global) → <DSH home>/kybernos/settings.json
//     (the same keys as the first iteration: autoRouting* stay readable there,
//     the bundle's own Settings page now writes them)
//   • health per model    → <DSH home>/kybernos/auto-health.json (local counters
//     written at each routing: calls, errors, last latency)
//   • the router itself (rules → optional local classifier, empty by default → whitelist)
//
// The router is a faithful COPY of the CLI `~/.dsh/tools/auto-router.mjs`
// (same contract, same classes chat|code|vision|media|agent-task). The CLI
// stays standalone for the agent; the host serves the page and the composer's chip.
// ═══════════════════════════════════════════════════════════════════════════

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, realpathSync, renameSync, chmodSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { DELAI_DEFAUT, normaliserListe, sonderUn } from './sonde.mjs'
import { TTL_SONDE_MS, apresIssue, issueDeRapport, plafondEssais, resoudre, triCandidats, vueModele } from './resilience.mjs'
import { createFailover } from './failover.mjs'
import { SCOPES, cleDeRoute, etendre, modelesConnus, refuserListe, scopeEnVigueur } from './modeles.mjs'
import { creerClesRefusees, empreinteDeCle } from './cles.mjs'
import { installerGarde } from './garde-prive.mjs'
import { writeGuard } from './session-guard.mjs'
import { createAgentAccessStore, createDelegationDirectory, validateAgentAccess } from './agent-access.mjs'
import { createHash as accessHash } from 'node:crypto'
import { localProgram } from './route-auth.mjs'
import { catalogue as catalogueRoutage, creationGpu, lecteurJson, maxima, scoresTexte } from './scores.mjs'
import { createLocalReader } from './local-reader.mjs'
import { TEAM_ID, TOURS_MAX, createChatRouting, creationsMaj, decideursDecision, decideursNuage, lireObjet, modelesOllama, lireReglagesRoutage, recommandes, triangleOk, vueWorkers } from './chat.mjs'
import { createKeyPool } from '../kybernos-models/key-pool.mjs'
import { lecteurEquipes, nomDuMembre } from './equipes.mjs'
import { lecteurNotes } from './memoire.mjs'
import { DEMO_NOMS, listeScenarios } from './demo.mjs'
import { FIELDS, LEVELS, MODES, pourquoiChoix, phrasePourquoi } from './routing.mjs'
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

/** A route that WRITES (the switches, the whitelist, a probe that spends tokens) needs DSH's signed session as well as the right Origin (session-guard.mjs,
 *  the terminal's rule): DSH before 0.2.3 serves plugin routes before its own login and an Origin header is forgeable by any local program. Sends the refusal. */
const ecritureAutorisee = (req, res) => {
  const refus = writeGuard(req)
  if (refus === null) return true
  res.writeHead(refus.status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ ok: false, error: refus.error }))
  return false
}

export const name = 'kybernos-auto'

/**
 * The DSH home, resolved the way DSH does (@deepseek-ai/dsh-home-paths): a non-blank $DSH_HOME
 * (trimmed, a leading ~ expanded), else <os home>/.dsh. Resolved at each use, never cached.
 * DSH_HOME IS the DSH folder: the default used to be join(DSH_HOME || homedir(), '.dsh'), which
 * is $DSH_HOME/.dsh (a second, empty folder) as soon as DSH_HOME is set.
 */
export const dshHome = (env = process.env, osHome = homedir) => {
  const raw = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (raw === '') return join(osHome(), '.dsh')
  if (raw === '~') return osHome()
  return resolve(raw.startsWith('~/') || raw.startsWith('~\\') ? join(osHome(), raw.slice(2)) : raw)
}

const OLLAMA = process.env.AUTO_ROUTER_OLLAMA || 'http://127.0.0.1:11434'
const CLASSES = ['chat', 'code', 'vision', 'media', 'agent-task']
/** The most models « Check now » asks in one run (each is a real, tiny call). */
export const SONDE_MAX = 20

// ── settings.json is SHARED (the core reads pairingToken, gatewayBase, wsAdminKey; the
// sessions bundle writes its own keys): a save merges, never replaces, is atomic, and
// never overwrites a file it cannot read as a JSON object. ───────────────────────────
// KB-SETTINGS-FILE-BEGIN — the SAME text lives in packages/kybernos-sessions/index.js and
// packages/kybernos-auto/index.js (bundles ship one by one and cannot import each other);
// packages/kybernos-sessions/test-reglages.mjs fails if the two copies differ.
const CORRUPT_COPY_SUFFIX = '.corrupt-'
const CORRUPT_COPIES_MAX = 5

/** The raw object on disk: `{ raw }` (a missing or empty file is an empty object),
 *  `{ corrupt, text }` (present but not a JSON object) or `{ error }` (present but
 *  unreadable). */
function readRawSettings (file) {
  let text
  try { text = readFileSync(file, 'utf8') } catch (e) {
    if (e !== null && e !== undefined && e.code === 'ENOENT') return { raw: {} }
    return { error: 'settings.json cannot be read (' + (e && e.code ? e.code : 'unknown error') + '), so nothing was saved' }
  }
  if (text.trim() === '') return { raw: {} }
  let value
  try { value = JSON.parse(text) } catch (e) { return { corrupt: true, text } }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { corrupt: true, text }
  return { raw: value }
}

/** Keep a copy of a corrupt settings file next to it. A copy with the same content is
 *  reused, and there are never more than CORRUPT_COPIES_MAX copies, so repeated saves
 *  do not pile up files. Returns the copy's path or null. */
function keepCorruptCopy (file, text) {
  try {
    const folder = dirname(file)
    const prefix = basename(file) + CORRUPT_COPY_SUFFIX
    const copies = readdirSync(folder).filter((name) => name.startsWith(prefix))
    for (const name of copies) {
      try { if (readFileSync(join(folder, name), 'utf8') === text) return join(folder, name) } catch (e) { /* unreadable copy: ignored */ }
    }
    if (copies.length >= CORRUPT_COPIES_MAX) return null
    // Exclusive create ('wx'): two copies made in the same millisecond must never
    // overwrite each other, so a name that is taken gets a counter.
    const base = join(folder, prefix + Date.now())
    for (let i = 0; i < CORRUPT_COPIES_MAX; i += 1) {
      const copy = i === 0 ? base : base + '-' + i
      try { writeFileSync(copy, text, { mode: 0o600, flag: 'wx' }); return copy } catch (e) { if (!(e && e.code === 'EEXIST')) return null }
    }
    return null
  } catch (e) { return null }
}

/** Write `text` to `file` atomically, keeping an existing file's permissions (0600 for
 *  a new one). A symlinked settings.json stays a symlink: the target is replaced, not
 *  the link. Throws on failure, after removing its temp file. */
function writeFileAtomically (file, text) {
  let target = file
  try { target = realpathSync(file) } catch (e) { /* new file */ }
  let mode = 0o600
  try { mode = statSync(target).mode & 0o777 } catch (e) { /* new file: private by default */ }
  mkdirSync(dirname(target), { recursive: true })
  const temp = join(dirname(target), '.' + basename(target) + '.tmp-' + process.pid + '-' + Date.now())
  try {
    writeFileSync(temp, text, { mode })
    chmodSync(temp, mode) // the mode given to writeFileSync is masked by the umask
    renameSync(temp, target)
  } catch (e) {
    try { rmSync(temp, { force: true }) } catch (e2) { /* nothing left to clean */ }
    throw e
  }
}

/** The error to give back when the file on disk must NOT be overwritten (unreadable, or
 *  present but not a JSON object: a copy of it is kept), or null when writing is safe. */
function settingsFileBlocked (read, file) {
  if (read.error !== undefined) return read.error
  if (read.corrupt !== true) return null
  const copy = keepCorruptCopy(file, read.text)
  return 'settings.json is not a valid JSON object, so nothing was saved' +
    (copy === null ? '' : ' (a copy is kept as ' + basename(copy) + ')') +
    '. Fix or remove the file, then save again.'
}
// KB-SETTINGS-FILE-END

// ── settings (the models Auto may use + classifier): same keys as settings.json ───────
/** How many models the typed list may hold: 200 since the composer's picker selects them all at once (« Select all », 2026-12-18; 64 before). */
export const WHITELIST_MAX = 200
/** How many models may be left out of « every model » or « the free models » (the A badge turned off in the picker). A connected profile counts
 *  600 and more models (owner, 2026-12-18: turning one A off among 598 was refused, as a typed list of 597 was over WHITELIST_MAX). */
export const EXCLUDE_MAX = 5000
const listeValide = (l, max) => Array.isArray(l) && l.length <= max && l.every((x) => typeof x === 'string' && x.length <= 200) && new Set(l).size === l.length
export function lireReglagesAuto (fichier) {
  let brut = {}
  try { brut = JSON.parse(readFileSync(fichier, 'utf8')) } catch { brut = {} }
  const whitelistValide = Array.isArray(brut.autoWhitelist) &&
    brut.autoWhitelist.length <= WHITELIST_MAX &&
    brut.autoWhitelist.every((x) => typeof x === 'string' && x.length <= 200) &&
    new Set(brut.autoWhitelist).size === brut.autoWhitelist.length
  const liste = whitelistValide === true ? brut.autoWhitelist : []
  return {
    whitelist: liste,
    // Which models Auto may pick from: every connected one (the default), only the free ones, or the typed list above. A list
    // saved before scopes existed stays the list (modeles.mjs scopeEnVigueur).
    scope: scopeEnVigueur(brut.autoScope, liste),
    // The models left out of « every model » or « the free models » (their A badge off); a typed list has no need of it.
    exclus: listeValide(brut.autoExclude, EXCLUDE_MAX) ? brut.autoExclude : [],
    classifier: typeof brut.autoClassifier === 'string' ? brut.autoClassifier : '',
    global: brut.autoRouting === true,
    // Opt-in: the chat itself moves to the next whitelist model when its own cannot answer (failover.mjs).
    failover: brut.autoFailover === true
  }
}

// ── the models Auto may pick from (the scope resolved against what the host knows) ─────────────────────────────────────
/** The configured models, read through `modeles()` (the host's settings and credentials services) and kept `ttlMs`: Auto asks for the
 *  list on every request, the services are asked once in a while. Never throws; `lire()` answers null when nothing is known. */
export function creerUnivers ({ modeles, horloge = () => Date.now(), ttlMs = 15000 } = {}) {
  let derniere = null
  let enCours = null
  const lire = () => {
    if (typeof modeles !== 'function') return Promise.resolve(null)
    // An empty answer is kept 2 s only: right after the app starts the host's services answer « no model » for a few seconds, and that was
    // kept 15 s, so the first chats after a restart had no model to route among (sandbox, 2026-12-18: « aucun » for ~10 s after each start).
    const vide = derniere !== null && (!Array.isArray(derniere.liste) || derniere.liste.length === 0)
    if (derniere !== null && horloge() - derniere.at < (vide ? Math.min(ttlMs, 2000) : ttlMs)) return Promise.resolve(derniere.liste)
    if (enCours === null) {
      enCours = Promise.resolve().then(() => modeles())
        .then((l) => { derniere = { at: horloge(), liste: Array.isArray(l) ? l : null } }, () => { derniere = { at: horloge(), liste: null } })
        .then(() => { enCours = null })
    }
    return enCours.then(() => (derniere === null ? null : derniere.liste))
  }
  return { lire, cache: () => (derniere === null ? null : derniere.liste), oublier: () => { derniere = null } }
}
/** The list Auto routes among right now: the typed one, or the connected (free) models. */
const sansExclus = (reg, l) => (reg.scope === 'custom' || !Array.isArray(reg.exclus) || reg.exclus.length === 0 || !Array.isArray(l) ? l : l.filter((c) => reg.exclus.indexOf(c) < 0))
export const listeEffective = async (reg, univers) => sansExclus(reg, etendre(reg.scope, reg.whitelist, await univers.lire()))
/** The same from what was last read, for the callers that cannot wait (the chat failover). */
export const listeEffectiveCache = (reg, univers) => sansExclus(reg, etendre(reg.scope, reg.whitelist, univers.cache()))
/** The models the host's services can name, for the host to build with `modelesConnus` at call time. */
const servicesDeLHote = (ctx) => {
  const service = (nom) => {
    try { const svc = ctx.get(nom); if (svc !== undefined && svc !== null) return svc } catch (e) { /* read from the root below */ }
    try { const svc = ctx.root[nom]; return svc === null ? undefined : svc } catch (e) { return undefined }
  }
  return { settings: service('settings'), credentials: service('credentials'), llm: service('llm'), clePool: createKeyPool({ file: join(dshHome(), 'kybernos-models', 'provider-keys.json') }) }
}
const modelesDeLHote = (ctx) => async () => modelesConnus(servicesDeLHote(ctx))

// ── PER-SESSION state ──────────────────────────────────────────────────
export function lireSessions (fichier) {
  let brut = {}
  try { brut = JSON.parse(readFileSync(fichier, 'utf8')) } catch { brut = {} }
  return (brut !== null && typeof brut === 'object' && !Array.isArray(brut)) ? brut : {}
}

export function ecrireSession (fichier, sessionId, on) {
  const id = String(sessionId || '').trim()
  if (id === '' || id.length > 200) return { ok: false, erreur: 'sessionId expected' }
  // Never overwrite a damaged auto-sessions.json from an empty map (lane-misc-03): save a .corrupt copy and refuse.
  let sessions = {}
  if (existsSync(fichier)) {
    let raw = ''
    try {
      raw = readFileSync(fichier, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid-shape')
      sessions = parsed
    } catch (e) {
      const backup = fichier + '.corrupt-' + String(Date.now())
      try { writeFileSync(backup, raw, 'utf8') } catch { /* best effort */ }
      return { ok: false, erreur: 'sessions file corrupt', backup }
    }
  }
  // true: the old per-session switch of delegations; false: Auto Mode is off for this chat (the person picked a model);
  // null: back to the default (Auto Mode on, delegations by the global switch).
  if (on === true) sessions[id] = true
  else if (on === false) sessions[id] = false
  else delete sessions[id]
  try {
    mkdirSync(dirname(fichier), { recursive: true })
    writeFileAtomically(fichier, JSON.stringify(sessions, null, 2) + '\n')
    return { ok: true, on: on === true, sessions }
  } catch (e) {
    return { ok: false, erreur: String(e && e.message ? e.message : e) }
  }
}

// ── health: one record per model, written by probes and by the delegations' reports ───
export function lireSante (fichier) {
  let brut = {}
  try { brut = JSON.parse(readFileSync(fichier, 'utf8')) } catch { brut = {} }
  return (brut !== null && typeof brut === 'object' && !Array.isArray(brut)) ? brut : {}
}

/** Record one outcome. A probe (`rapport` false) updates the breaker and the last probe; a delegation's report
 *  (`rapport` true) also counts as a call, with its latency and cache usage. Routing itself records nothing: a model
 *  that was merely chosen has not yet done anything. */
export function noterIssue (fichier, modele, issue, { rapport = false, latenceMs = null, usage = null, maintenant = Date.now() } = {}) {
  if (typeof modele !== 'string' || modele === '' || modele.length > 200) return null
  const sante = lireSante(fichier)
  const m = apresIssue(sante[modele], issue, maintenant)
  if (rapport === true) {
    m.calls += 1
    if (issue.etat !== 'ok') m.errors += 1
    if (typeof latenceMs === 'number' && latenceMs >= 0) m.lastLatencyMs = Math.round(latenceMs)
    // cache: the report carries the input tokens and those read from the cache
    if (usage !== null && Number.isFinite(usage.inputTokens) && usage.inputTokens > 0 &&
        Number.isFinite(usage.cacheReadTokens) && usage.cacheReadTokens >= 0 && usage.cacheReadTokens <= usage.inputTokens) {
      m.cacheInput = (m.cacheInput || 0) + usage.inputTokens
      m.cacheRead = (m.cacheRead || 0) + usage.cacheReadTokens
    }
  } else {
    m.probes += 1
    m.lastProbe = { at: maintenant, etat: issue.etat, ms: Number.isFinite(issue.ms) ? Math.round(issue.ms) : null, code: String(issue.code || '') }
  }
  sante[modele] = m
  try {
    writeFileAtomically(fichier, JSON.stringify(sante, null, 2) + '\n')
  } catch { /* a lost counter never breaks a routing */ }
  return m
}

/** The page's view: for each whitelist model, its record and what the breaker says now. */
export function vueSante (sante, whitelist, maintenant = Date.now()) {
  return whitelist.map((modele) => vueModele(modele, sante[modele], maintenant))
}

// ── the router: rules → local classifier → whitelist → probe-first chain ──────────────
// Same classes and rules as the CLI `~/.dsh/tools/auto-router.mjs` (the agent's reflex before a delegation), which asks
// this host first and keeps its own copy only as a fallback when the host does not answer.
// The request is read in lower case and without accents ("génère", "genere" and "GÉNÈRE" are one word), in French and in
// English. The first rule used to be `vi[ée]deo`, which matches neither "vidéo" nor "video", and the others needed the accents or French words,
// so "generate a video of a cat", "draw an image of a lighthouse" or "write a python function" all fell through to chat.
// Order: the words that only mean media, then what is looked at, then design, then code, and only then a request to MAKE an
// image, so "a python function that generates an image" stays code.
const normaliser = (t) => String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase()
const REGLES = [
  ['media', /\b(videos?|tts|text.?to.?speech|speech.?to.?text|voix de synth|voice.?over|doublag|dubbing|sous.?titr|subtitl)/],
  ['vision', /\b(regarde[rsz]?|decris|decrire|analyse[rz]?|inspecte[rz]?|lis|lire|look at|describe|analy[sz]e|inspect|read|check)\s+(?:l'|la |le |les |ce |cet |cette |ces |this |these |that |the |my |ma |mon |mes )?(?:ecran|image|capture|photo|screenshot|png|jpe?g|picture)/,
    /\b(capture d'?ecran|planche contact|what(?:'s| is) (?:in|on|shown in) (?:this|the|that) (?:image|picture|photo|screenshot))/],
  // "design" class (user decision 03/10/2026): mock-ups, templates, visual consistency, UI reviews, sites. Measured
  // 03/10: without website|landing|site web the brief of the kybernos.app site was classed "code".
  ['design', /\b(design|maquette|mock.?up|wireframe|gabarit|homogeneite (visuelle|de bord|des bords)|integration (css|ui|interface)|harmonisation|revue (ui|visuelle|vision)|parite (ui|spot)|ui\b|(site|page) web|website|landing|front.?end)/],
  ['code', /\b(bug|refactor|corrige|patch|compile|tests? unitaires?|unit tests?|migration|typescript|javascript|python|rust|golang|java\b|c\+\+|sql|regex|lint|pagination|feature|composant|component|function|fonction|script|endpoint|stack.?trace|debug|deboguer|implement|fix (?:the |this |a |my )?(?:bug|error|issue|crash|test|build|lint)|ecris (?:une?|le|la) (?:fonction|classe|script|programme)|write (?:a |an |the |some )?(?:\w+ )?(?:function|class|script|program))/],
  ['media', /\b(genere[rsz]?|cree[rz]?|fais|produis|dessine[rz]?|make|create|generate|render|draw|paint|produce|illustrate)(?:[\s-]+(?:moi|me))?\s+(?:(?:une?|des|the|an?|some)\s+)?(?:\w+\s+){0,2}(?:images?|icones?|icons?|illustrations?|photos?|logos?|dessins?|pictures?|animations?|clips?)\b/]
]
const regle = (demande) => {
  const t = normaliser(demande)
  for (const [classe, ...res] of REGLES) if (res.some((re) => re.test(t))) return classe
  return null
}
// Exported for the tests: the rules without the rest of the routing.
export { regle as classerParRegles }

/** Which whitelist models may serve a class. No metadata per model: the class is read on the id. */
export function candidats (whitelist, classe) {
  const indices = {
    media: /(wan|image|video|happyhorse|tts|audio|asr)/i,
    vision: /(vision|5v|-vl|glm-5\.3-flash)/i,
    // design: Claude first (user opinion: best at design and integration), then the other text models
    design: /(claude|sonnet|anthropic)/i,
    code: /(deepseek-chat|code|devstral|qwen-coder)/i
  }
  const re = indices[classe]
  const surprise = whitelist.filter((m) => re && re.test(m))
  if (surprise.length > 0) return surprise
  if (classe === 'chat' || classe === 'agent-task' || classe === 'code' || classe === 'design') {
    // Any non-media model can serve text: a wan2.7 does not write code.
    const texte = whitelist.filter((m) => !indices.media.test(m))
    if (texte.length > 0) return texte
  }
  return []
}

export async function classifie (demande, modele, ollama = OLLAMA) {
  const reponse = await fetch(ollama + '/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modele.includes('/') ? modele.split('/').pop() : modele,
      stream: false, think: false, options: { temperature: 0 },
      prompt: 'Classify into exactly one class among chat|code|vision|media|agent-task. Reply with only the class.\nRequest: ' + JSON.stringify(demande.slice(0, 400))
    }),
    signal: AbortSignal.timeout(20000)
  })
  if (!reponse.ok) throw new Error('ollama ' + reponse.status)
  const j = await reponse.json()
  const brut = String(j.response || '').trim().toLowerCase()
  return CLASSES.find((cl) => brut === cl || brut.startsWith(cl)) || null
}

/** Routing: rules → classifier → whitelist, then the chain. `opts.sante` is the raw health map (the breaker's state),
 *  `opts.sonder(modele)` probes one model (absent = no probing: the chain is the eligible candidates, unverified),
 *  `opts.noter(modele, issue)` records a probe's outcome, `opts.exclure` lists models that just failed for this very
 *  delegation. Answers { actif, classe, via, modele, verifie, candidats, chaine, ecartes, sondes, sonde, plafond, raison }:
 *  `modele` is the first model to try (null = keep the session model), `candidats` the ordered fallbacks, never more
 *  than the retry cap. */
export async function router (demande, opts = {}) {
  const reg = opts.reglages || { whitelist: [], classifier: '', global: false }
  const whitelist = reg.whitelist
  if (reg.global !== true) return { actif: false, raison: 'autoRouting off' }
  if (whitelist.length === 0) return { actif: true, classe: null, modele: null, raison: 'whitelist empty' }

  let classe = regle(demande)
  let via = 'regle'
  if (classe === null && reg.classifier) {
    try {
      classe = await classifie(demande, reg.classifier, opts.ollama)
      via = 'classifieur'
    } catch (e) {
      via = 'classifier failed (' + (e && e.message ? e.message : e) + ')'
    }
  }
  if (classe === null) classe = 'chat'
  const horloge = opts.horloge || (() => Date.now())
  const plafond = opts.plafond !== undefined ? opts.plafond : plafondEssais()
  const tous = candidats(whitelist, classe)
  const tri = triCandidats(tous, opts.sante || {}, horloge(), { exclure: Array.isArray(opts.exclure) ? opts.exclure : [], max: plafond })
  let chaine = []
  let echecs = []
  let sondes = 0
  let delai = false
  let sonde = 'indisponible'
  if (typeof opts.sonder === 'function') {
    const r = await resoudre({ eligibles: tri.eligibles, sonder: opts.sonder, cache: opts.cache || new Map(), noter: opts.noter || (() => {}), horloge, delaiMs: opts.delaiMs })
    chaine = r.chaine
    echecs = r.echecs
    sondes = r.sondes
    delai = r.delai
    sonde = r.sondes > 0 ? 'fraiche' : (chaine.some((c) => c.verifie === true) ? 'cache' : 'aucune')
  } else {
    chaine = tri.eligibles.map((modele) => ({ modele, verifie: false, source: 'unprobed' }))
  }
  const tete = chaine.length > 0 ? chaine[0] : null
  const ecartes = tri.ecartes.concat(echecs)
  let raison
  if (tete !== null && tete.verifie === true) raison = 'class ' + classe + ' → ' + tete.modele + ' answered a probe' + (ecartes.length > 0 ? ' (' + ecartes.length + ' skipped)' : '')
  else if (tete !== null) raison = 'class ' + classe + ' → ' + tete.modele + ' (not probed: ' + (sonde === 'indisponible' ? 'the llm service is not available' : 'the probe deadline passed') + ')'
  else if (tous.length > 0) raison = 'class ' + classe + ': every candidate is paused or did not answer — keep the session model'
  else raison = 'no ' + classe + ' candidate — keep the session model'
  return {
    actif: true, classe, via,
    modele: tete === null ? null : tete.modele,
    verifie: tete !== null && tete.verifie === true,
    candidats: chaine.map((c) => c.modele),
    chaine, ecartes, sondes, sonde, delai, plafond, raison
  }
}

// ── mounting the routes ─────────────────────────────────────────────────────
const envoyer = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(obj))
}
/** The strict variant for a route that answers every method alike: a WRITE on it (any method but GET/HEAD) must NAME this listener's
 *  Origin, the way docs/dev/route-origin-rule.md asks; an absent header is refused. Reads keep the rule of `origineOK` (the Host fence
 *  is what stops a rebound page there, and a browser sends no Origin on a same-origin GET). A-16 of the platform audit, 2026-10-20. */
const origineStricte = (req) => {
  const source = String(req.headers.origin || req.headers.referer || '')
  return source !== '' && origineOK(req)
}
const origineOK = (req) => {
  // 2026-10 acceptance (M-02/S-03): the EXACT host of the socket's real listener,
  // never a prefix (« localhost.evil.example » used to pass).
  const o = String(req.headers.origin || '')
  if (o === '') return true
  try {
    const u = new URL(o)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    const port = (req.socket && typeof req.socket.localPort === 'number') ? ':' + req.socket.localPort : ''
    return (['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(u.host) >= 0 || kbTrusted(u.host))
  } catch { return false }
}
// The body of a POST, counted as it arrives: the rule of `readBody(req, cap)` in kybernos-search/guard.mjs (bundles read on their own, so the small
// function is copied, not imported), over events because the tests of this bundle drive the routes with a request stand-in that has `on()` only.
// Past `cap` bytes nothing more is kept, the caller gets 413 with `Connection: close` and the request is destroyed once the answer is out; the
// promise then resolves `null` and the route stops (the answer is already sent). Before, the body was added to a string without any limit: one POST
// of more than 512 MB threw `RangeError: Invalid string length` inside the 'data' listener, which nobody catches, and DSH ended with all its sessions
// (recette L3-43). A request that ends badly (aborted, reset) resolves `null` too: nobody is left to answer.
// 64 KiB: the largest legitimate body is `settings` with 64 model ids of 200 characters (about 14 KiB); `report` and `router` carry a model id, a code
// and one sentence or one delegation request (the router reads the first 400 characters of it).
const CORPS_MAX = 64 * 1024
const lireCorps = (req, res, cap = CORPS_MAX) => new Promise((resoudre) => {
  const morceaux = []
  let taille = 0
  let fini = false
  const finir = (valeur) => { if (fini) return; fini = true; morceaux.length = 0; resoudre(valeur) }
  req.on('data', (d) => {
    if (fini) return
    const octets = typeof d === 'string' ? Buffer.from(d) : d
    taille += octets.length
    if (taille > cap) {
      try { res.setHeader?.('Connection', 'close') } catch { /* a stand-in */ }
      try { res.once?.('finish', () => req.destroy?.()) } catch { /* a stand-in */ }
      envoyer(res, 413, { ok: false, code: 'corps-trop-gros', erreur: 'request body too large (' + Math.round(cap / 1024) + ' KiB at most)' })
      finir(null)
      return
    }
    morceaux.push(octets)
  })
  req.on('end', () => {
    if (fini) return
    const brut = morceaux.length === 0 ? '' : Buffer.concat(morceaux).toString('utf8')
    // `null` is the "already answered" signal of this function, so a body that is the JSON text `null` reads as an empty one.
    try { finir(JSON.parse(brut || '{}') ?? {}) } catch { finir({}) }
  })
  req.on('error', () => finir(null))
  req.on('close', () => finir(null))
})

/** The main-session failover (failover.mjs) wired to the files of this DSH home: the switch is `autoFailover` in
 *  settings.json, the breaker is the delegations' (auto-health.json), the fallbacks are the whitelist's text models. */
export function creerFailover (opts = {}) {
  const univers = opts.univers !== undefined ? opts.univers : creerUnivers({})
  const home = opts.home || dshHome()
  const reglagesFichier = opts.reglagesPath || join(home, 'kybernos', 'settings.json')
  const santeFichier = opts.santePath || join(home, 'kybernos', 'auto-health.json')
  const horloge = opts.horloge || (() => Date.now())
  return createFailover({
    settings: () => ({ enabled: lireReglagesAuto(reglagesFichier).failover === true }),
    health: () => lireSante(santeFichier),
    note: (modele, issue) => { noterIssue(santeFichier, modele, issue, { rapport: true, maintenant: horloge() }) },
    fallbacks: () => {
      univers.lire() // refresh for the next failure: this call cannot wait
      return candidats(listeEffectiveCache(lireReglagesAuto(reglagesFichier), univers), 'agent-task')
    },
    skip: opts.skip || (() => false),
    now: horloge,
    log: opts.log || ((ligne) => console.log('[kybernos-auto] ' + ligne))
  })
}


// ── AI Routing (routing.mjs, scores.mjs, chat.mjs): the files it reads and the pool it chooses among ─────────────────────────
/** The cache of the routed chats, by day: input tokens and tokens read from the provider's cache, and what that saved. */
export const CACHE_JOURS = 35
export function noterCache (fichier, cle, entree, lus, prixEntree, maintenant = Date.now()) {
  if (!(entree > 0) || lus < 0) return
  const d = lireObjet(fichier)
  const jour = new Date(maintenant).toISOString().slice(0, 10)
  const j = d[jour] !== null && typeof d[jour] === 'object' ? d[jour] : { input: 0, read: 0, saved: 0, paid: 0 }
  // `inputTokens` counts the whole prompt and `cacheReadTokens` the part of it read from the cache (the convention of the
  // workers' runs.json); a provider that counts them apart gives a read larger than the input, which is taken as the whole.
  const total = lus > entree ? entree + lus : entree
  j.input += total
  j.read += lus
  if (typeof prixEntree === 'number' && prixEntree > 0) {
    // A cached token costs about a tenth of a fresh one at the providers Kybernos Cloud serves; the page says « about ».
    j.saved = Math.round((j.saved + lus * prixEntree * 0.9 / 1e6) * 1e6) / 1e6
    j.paid = Math.round((j.paid + total * prixEntree / 1e6) * 1e6) / 1e6
  }
  d[jour] = j
  for (const k of Object.keys(d).sort().slice(0, Math.max(0, Object.keys(d).length - CACHE_JOURS))) delete d[k]
  try { writeFileAtomically(fichier, JSON.stringify(d) + '\n') } catch { /* a lost counter never breaks a chat */ }
}
/** The size of the last requests of the chats (input, part read from the cache, output), to tell what one question costs on each model. */
export const REQUETES_MAX = 40
export function noterRequete (fichier, entree, lus, sortie) {
  if (!(entree > 0)) return
  const d = lireObjet(fichier)
  const l = Array.isArray(d.recent) ? d.recent : []
  l.push([Math.round(entree), Math.max(0, Math.round(lus) || 0), Math.max(0, Math.round(sortie) || 0)])
  try { writeFileAtomically(fichier, JSON.stringify({ recent: l.slice(-REQUETES_MAX) }) + '\n') } catch { /* a lost counter never breaks a chat */ }
}
/** The median request: measured on this computer's chats, else a typical first message of a Kybernos chat (its context is about 60,000 tokens). */
export function vueRequete (d) {
  const l = d !== null && typeof d === 'object' && Array.isArray(d.recent) ? d.recent.filter((x) => Array.isArray(x) && x[0] > 0) : []
  if (l.length === 0) return { input: 60000, cached: 0, output: 300, n: 0 }
  const med = (k) => { const v = l.map((x) => Number(x[k]) || 0).sort((a, b) => a - b); return v[Math.floor(v.length / 2)] }
  return { input: med(0), cached: Math.min(med(0), med(1)), output: med(2), n: l.length }
}
/** The « Cache first » figures: hit rate and input saving over 30 days, dollars saved this month, a daily series. */
export function vueCache (d, maintenant = Date.now()) {
  const jours = Object.keys(d || {}).sort()
  const depuis = new Date(maintenant - 30 * 86400000).toISOString().slice(0, 10)
  const mois = new Date(maintenant).toISOString().slice(0, 7)
  let input = 0, read = 0, saved = 0, paid = 0, mensuel = 0
  const serie = []
  for (const k of jours) {
    const j = d[k]
    if (j === null || typeof j !== 'object') continue
    if (k >= depuis) { input += j.input || 0; read += j.read || 0; saved += j.saved || 0; paid += j.paid || 0; serie.push({ jour: k, hit: j.input > 0 ? Math.round(j.read / j.input * 100) : 0 }) }
    if (k.slice(0, 7) === mois) mensuel += j.saved || 0
  }
  return {
    hitPct: input > 0 ? Math.round(read / input * 100) : null,
    savingPct: paid > 0 ? Math.round(saved / paid * 100) : null,
    savedMonth: Math.round(mensuel * 100) / 100,
    serie: serie.slice(-14),
    tokens: input
  }
}

/** The connection file of the active Kybernos server, as kybernos-cloud names it: kybernos-cloud.json for the built-in one,
 *  kybernos-cloud-<id>.json for another (each server keeps its own catalogue). Read from <home>/kybernos/servers.json. */
export const fichierNuage = (home) => {
  let id = ''
  try { const r = JSON.parse(readFileSync(join(home, 'kybernos', 'servers.json'), 'utf8')); id = r !== null && typeof r === 'object' && typeof r.active === 'string' ? r.active : '' } catch (e) { /* no registry: the built-in server */ }
  return join(home, id === '' || id === 'kybernos-cloud' || !/^[a-z0-9-]{1,120}$/.test(id) ? 'kybernos-cloud.json' : 'kybernos-cloud-' + id + '.json')
}

/** The pool AI Routing chooses among: the models the page allows (the scope), with their field scores and prices. Kept 60 s. */
/** The keys the engine can reach (`resolveModelInfo` answers), remembered a minute; with no engine to ask, all of them. A « no » is
 *  remembered 5 s only: just after a start the engine has not loaded its providers yet, and a minute of « no » left the pool empty
 *  (« No scored model » for about a minute after a restart, 2026-12-08). */
const filtreJoignable = (llm, horloge) => {
  const vu = new Map()
  return async (cles) => {
    let l = null
    try { l = llm() } catch (e) { l = null }
    if (l === null || l === undefined || typeof l.resolveModelInfo !== 'function') return cles
    const out = []
    for (const c of cles) {
      const m = vu.get(c)
      let ok
      if (m !== undefined && horloge() - m.at < (m.ok ? 60000 : 5000)) ok = m.ok
      else {
        const coupe = c.indexOf('/')
        try { await l.resolveModelInfo(c.slice(0, coupe), c.slice(coupe + 1)); ok = true } catch (e) { ok = false }
        vu.set(c, { at: horloge(), ok })
      }
      if (ok) out.push(c)
    }
    return out
  }
}

export function creerPoolRoutage ({ home, univers, reglagesFichier, horloge = () => Date.now(), llm = () => null }) {
  const joignable = filtreJoignable(llm, horloge)
  // How many models of a typed list the engine reached at the last read (null: not a typed list, or not read yet).
  let joignablesListe = null
  const scores = lecteurJson(() => join(home, 'kybernos-models', 'scores.json'))
  const nuage = lecteurJson(() => fichierNuage(home))
  let memo = null
  // Only while the app starts: once a list was read, an empty one is an answer (every model removed), not a wait.
  let attendreDemarrage = true
  const lire = async () => {
    const reg = lireReglagesAuto(reglagesFichier)
    const rr = lireReglagesRoutage(lireObjet(reglagesFichier))
    // A typed list whose routes the engine no longer reaches (a provider removed since) is not a list: Auto works among the connected models then.
    let cles = await joignable(await listeEffective(reg, univers))
    // Nothing known yet (the app is starting): the host's list is asked again for up to 6 s before the routing says « no model ».
    for (let essai = 0; cles.length === 0 && essai < 4 && attendreDemarrage && typeof univers.oublier === 'function'; essai++) {
      await new Promise((r) => setTimeout(r, 1500))
      univers.oublier()
      cles = await joignable(await listeEffective(reg, univers))
    }
    if (cles.length > 0) attendreDemarrage = false
    joignablesListe = reg.scope === 'custom' ? reg.whitelist.filter((c) => cles.indexOf(c) >= 0).length : null
    if (joignablesListe === 0) cles = await joignable(await listeEffective({ scope: 'all', whitelist: [] }, univers))
    const snap = scores()
    const cle = cles.join('|') + '#' + (snap && snap.at) + '#' + rr.zdr.join(',') + '#' + (nuage() && nuage().models && nuage().models.imported_at) + '#' + (nuage() && nuage().gpu_blocked === true)
    if (memo !== null && memo.cle === cle && horloge() - memo.at < 60000) return memo.cat
    const cat = catalogueRoutage({ cles, connus: univers.cache(), snap, nuage: nuage(), zdr: rr.zdr })
    memo = { cle, at: horloge(), cat }
    return cat
  }
  // Every connected model, whatever the scope of the list: the decision models are a tool of the routing, not a pick of it
  // (a list of 2 models typed for the old Auto mode left « none: connect Kybernos Cloud », seen on 2026-12-08).
  let memoTout = null
  const lireTout = async () => {
    const cles = await listeEffective({ scope: 'all', whitelist: [] }, univers)
    const snap = scores()
    const cle = cles.join('|') + '#' + (snap && snap.at)
    if (memoTout !== null && memoTout.cle === cle && horloge() - memoTout.at < 60000) return memoTout.cat
    const cat = catalogueRoutage({ cles, connus: univers.cache(), snap, nuage: nuage(), zdr: [] })
    memoTout = { cle, at: horloge(), cat }
    return cat
  }
  // What the composer's model picker needs of each connected model to filter it (Free, On my machines, No data kept, Hosted in Europe): read
  // from the routing's own catalogue, the person's ZDR routes included, so the list and Auto Mode agree on what a model is.
  const drapeaux = async () => {
    const rr = lireReglagesRoutage(lireObjet(reglagesFichier))
    const cles = await listeEffective({ scope: 'all', whitelist: [] }, univers)
    return catalogueRoutage({ cles, connus: univers.cache(), snap: scores(), nuage: nuage(), zdr: rr.zdr })
      .filter((m) => !m.media)
      .map((m) => ({ cle: m.cle, free: m.prix === 0, local: m.local === true || m.gpu === true, zdr: m.zdr === true, europe: m.europe === true }))
  }
  const portee = () => { const reg = lireReglagesAuto(reglagesFichier); return { scope: reg.scope, count: reg.scope === 'custom' ? reg.whitelist.length : null, ...(reg.scope === 'custom' && joignablesListe !== null ? { reachable: joignablesListe } : {}) } }
  // The list Auto Mode routes among now (the typed one, or every connected / free model), for the picker's « A » badge.
  const effective = async () => listeEffective(lireReglagesAuto(reglagesFichier), univers)
  return { lire, lireTout, portee, scores, nuage, drapeaux, effective }
}

/** The maps kept: the chats a person may still open « Why » on. */
export const CARTES_FICHIERS_MAX = 300
const nomCarte = (id) => String(id).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) + '.json'
/** Keeps the map of one turn of a chat (its last TOURS_MAX turns), and the most recent CARTES_FICHIERS_MAX chats. */
export function ecrireCarte (dossier, id, at, carte) {
  if (typeof id !== 'string' || id === '' || !Number.isFinite(at) || carte === null || typeof carte !== 'object') return
  mkdirSync(dossier, { recursive: true })
  const f = join(dossier, nomCarte(id))
  const o = lireObjet(f)
  const tours = o.tours !== null && typeof o.tours === 'object' ? o.tours : {}
  tours[String(at)] = carte
  const cles = Object.keys(tours).sort((a, b) => Number(a) - Number(b))
  for (const k of cles.slice(0, Math.max(0, cles.length - TOURS_MAX))) delete tours[k]
  writeFileAtomically(f, JSON.stringify({ id, tours }) + '\n')
  try {
    const tous = readdirSync(dossier).filter((n) => n.endsWith('.json'))
    if (tous.length > CARTES_FICHIERS_MAX) {
      tous.map((n) => ({ n, t: statSync(join(dossier, n)).mtimeMs })).sort((a, b) => a.t - b.t).slice(0, tous.length - CARTES_FICHIERS_MAX).forEach((x) => rmSync(join(dossier, x.n), { force: true }))
    }
  } catch (e) { /* an old map stays */ }
}
/** The maps of a chat's turns, keyed by the turn's time. */
export const lireCartes = (dossier, id) => { const o = typeof id === 'string' && id !== '' ? lireObjet(join(dossier, nomCarte(id))) : {}; return o.tours !== null && typeof o.tours === 'object' ? o.tours : {} }

/** The routing of the chats (chat.mjs) wired to the files of this DSH home. */
export function creerRoutage ({ home = dshHome(), univers, llm = () => null, defaut = () => null, horloge = () => Date.now(), ollama, decide, politique, lecteurLocal = ollama || decide ? null : createLocalReader(), log, cleActuelle = async () => null } = {}) {
  const reglagesFichier = join(home, 'kybernos', 'settings.json')
  const sessionsFichier = join(home, 'kybernos', 'auto-sessions.json')
  const decisionsFichier = join(home, 'kybernos', 'routing-decisions.json')
  const cacheFichier = join(home, 'kybernos', 'routing-cache.json')
  const requetesFichier = join(home, 'kybernos', 'routing-requests.json')
  const santeFichier = join(home, 'kybernos', 'auto-health.json')
  const recettesFichier = join(home, 'kybernos', 'routing-recipes.json')
  // The score × price map of each decision (the « Why » pane): one file per chat, the most recent ones kept.
  const cartesDossier = join(home, 'kybernos', 'routing-maps')
  const kybersRacine = typeof process.env.KYBERNOS_MEMORY_KYBERS === 'string' && process.env.KYBERNOS_MEMORY_KYBERS.trim() !== '' ? process.env.KYBERNOS_MEMORY_KYBERS.trim() : join(home, 'kybers')
  const notesMemoire = lecteurNotes(kybersRacine)
  const pool = creerPoolRoutage({ home, univers, reglagesFichier, horloge, llm })
  const journal = log || ((l) => console.log('[kybernos-auto] ' + l))
  // Several keys per provider (kybernos-models/key-pool.mjs): read at each routing decision; outcomes are noted from the chat hooks.
  const clePool = createKeyPool({ file: join(home, 'kybernos-models', 'provider-keys.json'), now: horloge, log: journal })
  // The providers whose key was refused, for every chat, the tasks and the teams (cles.mjs).
  const refuseesFichier = join(home, 'kybernos', 'refused-keys.json')
  const cles = creerClesRefusees({ lire: () => lireObjet(refuseesFichier), ecrire: (o) => writeFileAtomically(refuseesFichier, JSON.stringify(o) + '\n'), empreinte: async (route) => empreinteDeCle(route, await cleActuelle(route)), now: horloge, log: journal })
  const delegations = createDelegationDirectory()
  const chat = createChatRouting({
    observeDelegation: delegations.observe,
    verifiedRole: delegations.resolve,
    agentAccess: createAgentAccessStore(join(home, 'kybernos')).read,
    clesRefusees: () => cles.routes(),
    refuserCle: (route) => cles.refuser(route),
    cleMarche: (route) => cles.marche(route),
    clePool,
    reglagesBruts: () => lireObjet(reglagesFichier),
    catalogue: pool.lire,
    catalogueDecideurs: pool.lireTout,
    llm,
    defaut,
    sessionOff: (id) => lireSessions(sessionsFichier)[id] === false,
    // The external worker chosen in the Composer for a chat (kybernos-workers): Auto stands down while it is bound.
    workerActif: () => { try { return lireObjet(join(home, 'kybernos-workers', 'active-worker.json')) } catch (e) { return null } },
    decisions: () => lireObjet(decisionsFichier),
    ecrireCarte: (id, at, carte) => ecrireCarte(cartesDossier, id, at, carte),
    ecrireDecisions: (d) => writeFileAtomically(decisionsFichier, JSON.stringify(d) + '\n'),
    note: (cle, issue) => { noterIssue(santeFichier, cle, issue, { rapport: true, maintenant: horloge() }) },
    sains: (chain) => triCandidats(chain, lireSante(santeFichier), horloge(), {}).eligibles,
    cache: (cle, entree, lus, sortie) => {
      noterRequete(requetesFichier, entree, lus, sortie)
      const n = pool.nuage()
      const coupe = cle.indexOf('/')
      const p = n && n.models && n.models.prices && cle.slice(0, coupe) === 'kybernos' ? n.models.prices[cle.slice(coupe + 1)] : null
      noterCache(cacheFichier, cle, entree, lus, Array.isArray(p) ? Number(p[0]) : null, horloge())
    },
    ollama,
    modelesOllama: ollama ? null : () => modelesOllama(),
    lecteurLocal,
    // The decision models (Jev…) of Kybernos Cloud, and the seam of kybernos-cloud that asks one (absent: a language model reads instead).
    decideursDecision: () => decideursDecision(pool.nuage()),
    // The owner's AI Routing policy, through kybernos-cloud's seam (absent: the app's own questions and every model).
    politique: politique !== undefined ? politique : () => { const f = globalThis[Symbol.for('kybernos.routingPolicy')]; return typeof f === 'function' ? f() : Promise.resolve(null) },
    // Whether the account's budget turns paid calls away now (kybernos-cloud's seam; absent or unreadable: null, nothing changes).
    budgetVide: () => { const f = globalThis[Symbol.for('kybernos.budget')]; return typeof f === 'function' ? f() : Promise.resolve(null) },
    // The text goes to the cloud: kybernos-pii, when it is on, hides the personal data first (a failure there sends nothing: the rules decide).
    demanderDecision: decide !== undefined ? decide : async (body) => {
      const f = globalThis[Symbol.for('kybernos.decide')]
      if (typeof f !== 'function') return null
      const masquer = globalThis[Symbol.for('kybernos.pii.mask')]
      return f(typeof masquer === 'function' ? { ...body, input: await masquer(body.input) } : body)
    },
    now: horloge,
    // The memory's #privacy rules and #routing recipes (kybernos-memory's lessons), and the recipes' use counts.
    notesMemoire,
    recetteUtilisee: (id) => {
      const c = lireObjet(recettesFichier)
      c[id] = (Number.isFinite(c[id]) ? c[id] : 0) + 1
      writeFileAtomically(recettesFichier, JSON.stringify(c) + '\n')
    },
    // The Agent Teams in AI Routing: the teammate's name, and its role in <home>/kybers/<team>/kyber.yml.
    nomDuMembre,
    roleDeLEquipe: lecteurEquipes(home),
    // « 100 % privé »: is this provider route one of the person's machines (a model of this computer, « Mon GPU »)? Read from the engine's
    // own profiles (a loopback address, Ollama), 15 s at most old. Unknown is not private.
    routePrivee: async (route) => {
      let liste = univers.cache()
      if (!Array.isArray(liste) && typeof univers.lire === 'function') { try { liste = await univers.lire() } catch (e) { liste = null } }
      return Array.isArray(liste) && liste.some((x) => x !== null && typeof x === 'object' && x.route === route && x.locale === true)
    },
    log: journal
  })
  /** The memory's routing notes as the picker and the Memory page show them, each recipe with its use count. */
  const vueMemoire = () => {
    const n = notesMemoire()
    const c = lireObjet(recettesFichier)
    return {
      regles: n.regles.map((x) => ({ id: x.id, text: x.text, rule: x.rule, pending: x.pending === true })),
      recettes: n.recettes.map((x) => ({ id: x.id, text: x.text, recipe: x.recipe, pending: x.pending === true, uses: Number.isFinite(c[x.id]) ? c[x.id] : 0 }))
    }
  }
  return { chat, pool, cles, vueMemoire, delegations, fichiers: { reglagesFichier, sessionsFichier, decisionsFichier, cacheFichier, requetesFichier, recettesFichier, cartesDossier } }
}

/** The workers (external coding agents) as the page shows them: plan usage, next-task model, tasks this week. Read-only. */
export function vueWorkersRoutage (home, pool, maintenant = Date.now()) {
  const harness = lireObjet(join(home, 'kybernos-workers', 'harness.json'))
  const runs = lireObjet(join(home, 'kybernos-workers', 'runs.json'))
  const snap = pool.scores()
  const mx = maxima(snap)
  const scorer = (id) => { const s = scoresTexte(snap, mx, id); return s === null ? null : s.scores.coding }
  const base = vueWorkers(harness, scorer)
  const quotas = runs.quotas !== null && typeof runs.quotas === 'object' ? runs.quotas : {}
  const semaine = maintenant - 7 * 86400000
  const liste = Array.isArray(runs.runs) ? runs.runs : []
  return base.map((w) => {
    const q = quotas[w.id] || {}
    const fen = Array.isArray(q.windows) ? q.windows.filter((x) => x && typeof x.usedPct === 'number') : []
    const pire = fen.sort((a, b) => b.usedPct - a.usedPct)[0]
    return {
      ...w,
      billing: typeof q.billingMode === 'string' ? q.billingMode : 'unknown',
      usedPct: pire ? Math.round(pire.usedPct) : null,
      resetAt: pire && pire.resetAt ? pire.resetAt : null,
      cooldownUntil: typeof q.cooldownUntil === 'string' ? q.cooldownUntil : null,
      authRequired: q.authRequired === true,
      tasksWeek: liste.filter((r) => r && r.workerId === w.id && Date.parse(r.startedAt) >= semaine).length
    }
  })
}

// The coding assistants a worker runs, by model family (a Claude model runs in Claude Code, a Gemini one in Antigravity…).
const FAMILLES_WORKER = [[/claude|fable|opus|sonnet|haiku/i, /claude/i], [/gemini/i, /antigravity|gemini/i], [/gpt|codex|openai/i, /codex|openai/i]]
/** The worker that would run a long coding task on the picked model, on the person's own plan; null when none fits or the one
 *  that fits is near its limit (85 % of a window used), paused or signed out. */
export function workerPour (pick, workers, maintenant = Date.now()) {
  if (typeof pick !== 'string' || !Array.isArray(workers)) return null
  const fam = FAMILLES_WORKER.find(([m]) => m.test(pick))
  if (fam === undefined) return null
  const w = workers.find((x) => fam[1].test(x.id + ' ' + x.label))
  if (w === undefined) return null
  const pret = !(typeof w.usedPct === 'number' && w.usedPct >= 85) && !(w.cooldownUntil && Date.parse(w.cooldownUntil) > maintenant) && w.authRequired !== true
  return { id: w.id, label: w.label, model: w.model, usedPct: w.usedPct, billing: w.billing, ready: pret }
}

/** Mount the routes of the « AI Routing » page on the web server. */
export function monterRoutesRoutage (webServerSvc, routage, opts = {}) {
  const home = opts.home || dshHome()
  const { chat, pool, fichiers } = routage
  const horloge = opts.horloge || (() => Date.now())
  const lireOrigine = (req, res) => { if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return false } return true }
  // Seam for creation tools (create_image / create_video): the model ids AI Routing ranks for a media kind and a prompt, the best first: three unless `limit` says more. `among` (keys
  // « route/model ») keeps the ranking inside the models Auto may use for creations; `extra` ({ id, name, model }) adds GPU models, which the catalogue does not hold.
  try {
    globalThis[Symbol.for('kybernos.recommendMedia')] = async (kind, prompt, options) => {
      try {
        const field = kind === 'video' ? 'video' : 'image'
        const o = options !== null && typeof options === 'object' ? options : {}
        const media = {
          among: Array.isArray(o.among) ? new Set(o.among) : null,
          extra: (Array.isArray(o.extra) ? o.extra : []).map((m) => creationGpu(pool.scores(), field, m))
        }
        const d = await chat.decide(String(prompt || '').slice(0, 1000), { sig: { field, level: 'normal', style: 'agent', sensible: false }, media })
        const vue = d && d.vue ? d.vue : null
        if (vue === null) return null
        const ids = []
        const add = (m) => {
          const raw = typeof m === 'string' ? m : (m && typeof m.id === 'string' ? m.id : (m && typeof m.model === 'string' ? m.model : ''))
          const clean = raw.replace(/^kybernos\//u, '')
          if (clean !== '' && !ids.includes(clean)) ids.push(clean)
        }
        add(vue.pick)
        // The ranked chain the decision keeps (`vueDecision`): `fallbacks` / `candidates` are older names, kept for an older decide().
        for (const k of ['chain', 'fallbacks', 'candidates']) if (Array.isArray(vue[k])) for (const f of vue[k]) add(f)
        const top = ids.slice(0, Number.isInteger(o.limit) && o.limit > 0 ? Math.min(o.limit, 200) : 3)
        // Why each one, in one sentence the creation tool hands to the agent (owner, 2026-12-10). An array property: a caller that reads ids only is unchanged.
        const why = {}
        for (const id of top) {
          const cle = (vue.list || []).map((l) => l.cle).find((c) => c === id || c === 'kybernos/' + id) || id
          const w = phrasePourquoi(pourquoiChoix(vue, cle))
          if (w !== '') why[id] = w
        }
        top.why = why
        return top
      } catch (e) { return null }
    }
  } catch (e) { /* optional seam */ }

  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('GET expected'); return }
    const cat = await pool.lire()
    const snap = pool.scores()
    envoyer(res, 200, {
      ok: true,
      reglages: chat.reglages(),
      decideurs: decideursNuage(typeof pool.lireTout === 'function' ? await pool.lireTout() : cat),
      // The decision model of this computer that reads first when nothing else was chosen (none: null).
      ici: typeof chat.lecteurIci === 'function' ? await chat.lecteurIci() : null,
      decisions: decideursDecision(typeof pool.nuage === 'function' ? pool.nuage() : null),
      portee: typeof pool.portee === 'function' ? pool.portee() : null,
      ollama: opts.ollamaModeles ? await opts.ollamaModeles() : await modelesOllama(),
      // The text models of « Mon GPU » (kybernos-cloud gpu-route.mjs), a decision model that keeps the request private.
      gpu: (typeof pool.lireTout === 'function' ? await pool.lireTout() : cat).filter((m) => m.gpu === true && !m.media).map((m) => ({ cle: m.cle, nom: m.nom })),
      cache: vueCache(lireObjet(fichiers.cacheFichier), horloge()),
      requete: vueRequete(lireObjet(fichiers.requetesFichier)),
      workers: vueWorkersRoutage(home, pool, horloge()),
      scores: { sources: snap && snap.sources && typeof snap.sources === 'object' ? snap.sources : null, at: snap && typeof snap.at === 'number' ? snap.at : null, aa: snap && snap.aa ? Object.keys(snap.aa).length : 0, benchlm: snap && snap.benchlm ? Object.keys(snap.benchlm).length : 0, image: snap && snap.image ? Object.keys(snap.image).length : 0 },
      pool: { total: cat.length, notes: cat.filter((m) => m.scores && Object.keys(m.scores).length > 0).length },
      routes: Array.from(new Set(cat.map((m) => m.route))).sort(),
      fields: FIELDS, levels: LEVELS
    })
  } })

  // The composer's model picker (Auto Mode lot 2, 2026-12-18): which models Auto Mode may use (the « A » badge: the list it routes among now,
  // and the typed one), the four constraints its filter chips set, and the facts each chip filters on. Read-only; the badge writes through
  // /kybernos-auto/settings (autoWhitelist, autoScope) and the chips through /kybernos-auto/routing/settings.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/seat', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('GET expected'); return }
    const reg = lireReglagesAuto(fichiers.reglagesFichier)
    const rr = chat.reglages()
    let models = []
    try { models = typeof pool.drapeaux === 'function' ? await pool.drapeaux() : [] } catch (e) { models = [] }
    envoyer(res, 200, {
      ok: true, scope: reg.scope, explicite: reg.whitelist, exclus: reg.exclus, whitelist: typeof pool.effective === 'function' ? await pool.effective() : reg.whitelist, max: WHITELIST_MAX,
      contraintes: { free: rr.gratuitSeul === true, local: rr.machinesSeul === true, zdr: rr.zdrTout === true, europe: rr.europe === true },
      // Level 2 (lot 5): who picks the models of the tasks of a chat on a model picked by hand.
      taches: rr.taches,
      // Who picks the model of a picture, a video or a sound (read by kybernos-cloud, creations.mjs).
      creations: rr.creations,
      // The routing's own settings, for the priority: the picker shows it at once, without the slow reads of /kybernos-auto/routing.
      reglages: rr,
      memoire: typeof routage.vueMemoire === 'function' ? routage.vueMemoire() : { regles: [], recettes: [] },
      models
    })
  } })

  // The memory's #privacy rules and #routing recipes as AI Routing applies them (the Memory page's « How Kaby uses it », the counts).
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/memory', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('GET expected'); return }
    envoyer(res, 200, { ok: true, ...(typeof routage.vueMemoire === 'function' ? routage.vueMemoire() : { regles: [], recettes: [] }) })
  } })

  // The screen can toggle one delegated-chat restriction, never replace team grants.
  const grants = createAgentAccessStore(join(home, 'kybernos'))
  const revision = policy => accessHash('sha256').update(JSON.stringify(policy)).digest('hex')
  const managed = roles => roles?.some(role => !/^session\/[a-f0-9]{64}$/.test(role))
  const scopes = table => Object.fromEntries(Object.entries(table).map(([id, roles]) =>
    [id, !roles.length ? 'blocked' : managed(roles) ? 'managed' : roles.map(role => role.slice(8))]))
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/access', handler: async (req, res) => {
    res.setHeader?.('Cache-Control', 'no-store')
    if (!lireOrigine(req, res) || !ecritureAutorisee(req, res)) return
    const reject = (status, code) => envoyer(res, status, { ok: false, code })
    if (!['GET', 'POST'].includes(req.method)) return reject(405, 'method')
    const edit = req.method === 'POST' ? await lireCorps(req, res, 16384) : undefined
    if (edit === null) return
    try {
      const policy = grants.read()
      const agents = routage.delegations?.list() || []
      if (edit !== undefined) {
        const { scope, key, blocked, selected } = edit
        const fields = Object.keys(edit).sort().join(',')
        const individual = fields === 'key,revision,scope,selected'
        const inherit = fields === 'inherit,key,revision,scope' && edit.inherit === true && scope === 'models'
        if (!['providers', 'models'].includes(scope) || typeof key !== 'string' ||
            (!individual && !inherit && (fields !== 'blocked,key,revision,scope' || typeof blocked !== 'boolean'))) return reject(400, 'invalid')
        try { validateAgentAccess({ providers: {}, models: {}, [scope]: { [key]: [] } }) } catch { return reject(400, 'invalid') }
        if (edit.revision !== revision(policy)) return reject(409, 'changed')
        if (managed(policy[scope][key])) return reject(409, 'managed')
        const parent = scope === 'models' ? policy.providers[key.split('/')[0]] : undefined
        if (individual) {
          const known = new Set(agents.map(a => a.id))
          if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length ||
              selected.some(id => !known.has(id))) return reject(400, 'invalid')
          const roles = selected.map(id => `session/${id}`)
          if (parent && roles.some(role => !parent.includes(role))) return reject(409, 'inherited')
          policy[scope][key] = roles
        } else if (inherit) {
          if (!parent?.length || managed(parent)) return reject(409, 'inherited')
          delete policy.models[key]
        } else if (blocked) policy[scope][key] = []
        else if (parent) return reject(409, 'inherited')
        else delete policy[scope][key]
        grants.write(policy)
      }
      envoyer(res, 200, { ok: true, revision: revision(policy), agents, providers: scopes(policy.providers), models: scopes(policy.models) })
    } catch { return reject(503, 'unavailable') }
  } })

  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/settings', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const c = await lireCorps(req, res)
    if (c === null) return
    const maj = {}
    const refus = (code) => { envoyer(res, 400, { ok: false, code, erreur: code + ': bad value' }) }
    if (c.routingDecider !== undefined) { if (['cloud', 'local', 'gpu', 'rules'].indexOf(c.routingDecider) < 0) return refus('decider'); maj.routingDecider = c.routingDecider }
    if (c.routingDeciderModel !== undefined) { if (typeof c.routingDeciderModel !== 'string' || c.routingDeciderModel.length > 200) return refus('decider-model'); maj.routingDeciderModel = c.routingDeciderModel }
    if (c.routingLocalModel !== undefined) { if (typeof c.routingLocalModel !== 'string' || !/^[A-Za-z0-9._:/-]{1,120}$/.test(c.routingLocalModel)) return refus('local-model'); maj.routingLocalModel = c.routingLocalModel }
    if (c.routingTriangle !== undefined) { if (!triangleOk(c.routingTriangle)) return refus('triangle'); maj.routingTriangle = c.routingTriangle.slice() }
    if (c.routingBias !== undefined) { if (!Number.isInteger(c.routingBias) || c.routingBias < -2 || c.routingBias > 2) return refus('bias'); maj.routingBias = c.routingBias }
    if (c.routingMode !== undefined) { if (MODES.indexOf(c.routingMode) < 0) return refus('mode'); maj.routingMode = c.routingMode }
    if (c.routingTasks !== undefined) { if (c.routingTasks !== 'auto' && c.routingTasks !== 'same') return refus('tasks'); maj.routingTasks = c.routingTasks }
    if (c.routingComplexReviewer !== undefined) {
      if (!['', 'claude-local/claude-opus-5-6'].includes(c.routingComplexReviewer)) return refus('complex-reviewer')
      maj.routingComplexReviewer = c.routingComplexReviewer
    }
    if (c.routingCreations !== undefined) {
      const creations = creationsMaj(lireObjet(fichiers.reglagesFichier).routingCreations, c.routingCreations)
      if (creations === null) return refus('creations')
      maj.routingCreations = creations
    }
    const cleModele = (v) => typeof v === 'string' && v.length <= 200 && /^[^/\s]+\/\S+$/.test(v)
    if (c.routingPrimary !== undefined) { if (c.routingPrimary !== '' && !cleModele(c.routingPrimary)) return refus('primary'); maj.routingPrimary = c.routingPrimary }
    if (c.routingFallback !== undefined) { if (c.routingFallback !== 'auto' && c.routingFallback !== 'none' && !cleModele(c.routingFallback)) return refus('fallback'); maj.routingFallback = c.routingFallback }
    if (c.routingGpuModel !== undefined) { if (typeof c.routingGpuModel !== 'string' || c.routingGpuModel.length > 200) return refus('gpu-model'); maj.routingGpuModel = c.routingGpuModel }
    for (const k of ['routingPrivate', 'routingAskPaidMedia', 'routingAuto', 'routingZdrAll', 'routingEuOnly', 'routingPrivateAll', 'routingFreeOnly', 'routingLocalOnlyAuto']) if (c[k] !== undefined) { if (typeof c[k] !== 'boolean') return refus(k); maj[k] = c[k] }
    for (const k of ['routingZdr', 'routingPrivateList']) if (c[k] !== undefined) {
      if (!Array.isArray(c[k]) || c[k].length > 200 || !c[k].every((x) => typeof x === 'string' && x.length > 0 && x.length <= 120)) return refus(k)
      maj[k] = Array.from(new Set(c[k]))
    }
    if (c.routingPins !== undefined) {
      if (c.routingPins === null || typeof c.routingPins !== 'object' || Array.isArray(c.routingPins)) return refus('pins')
      const ok = Object.keys(c.routingPins).every((k) => { const [f, l] = k.split('/'); const v = c.routingPins[k]; return FIELDS.indexOf(f) >= 0 && LEVELS.indexOf(l) >= 0 && (v === null || (typeof v === 'string' && v.length <= 200)) })
      if (!ok) return refus('pins')
      const avant = lireReglagesRoutage(lireObjet(fichiers.reglagesFichier)).pins
      const pins = { ...avant }
      for (const k of Object.keys(c.routingPins)) { if (c.routingPins[k] === null) delete pins[k]; else pins[k] = c.routingPins[k] }
      maj.routingPins = pins
    }
    // One Agent Team's Model page: `{ id, roles: ['*'] | [role ids] | [], biais }`; no role = the team is no longer routed.
    if (c.routingTeam !== undefined) {
      const t = c.routingTeam
      if (t === null || typeof t !== 'object' || !TEAM_ID.test(String(t.id || '')) || !Array.isArray(t.roles) || t.roles.length > 64) return refus('team')
      if (!t.roles.every((r) => typeof r === 'string' && (r === '*' || /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(r)))) return refus('team')
      if (t.biais !== undefined && (!Number.isInteger(t.biais) || t.biais < -2 || t.biais > 2)) return refus('team')
      const equipes = { ...lireReglagesRoutage(lireObjet(fichiers.reglagesFichier)).teams }
      if (t.roles.length === 0) delete equipes[t.id]
      else equipes[t.id] = { roles: t.roles.indexOf('*') >= 0 ? ['*'] : Array.from(new Set(t.roles)), biais: t.biais === undefined ? 0 : t.biais }
      maj.routingTeams = equipes
    }
    const lu = readRawSettings(fichiers.reglagesFichier)
    const bloque = settingsFileBlocked(lu, fichiers.reglagesFichier)
    if (bloque !== null) { envoyer(res, 500, { ok: false, code: 'settings-illisible', erreur: bloque }); return }
    try {
      writeFileAtomically(fichiers.reglagesFichier, JSON.stringify({ ...lu.raw, ...maj }, null, 2) + '\n')
      envoyer(res, 200, { ok: true, reglages: chat.reglages() })
    } catch (e) { envoyer(res, 500, { ok: false, code: 'ecriture', erreur: String(e && e.message ? e.message : e) }) }
  } })

  // « Try it »: the decision for a typed request. It may call the decision model (a real, tiny call): the page's own session only.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/try', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const c = await lireCorps(req, res)
    if (c === null) return
    const texte = typeof c.texte === 'string' ? c.texte.slice(0, 4000) : ''
    if (texte.trim() === '' && (c.sig === undefined || c.sig === null)) { envoyer(res, 400, { ok: false, code: 'texte', erreur: 'a request is expected' }); return }
    const opts = {}
    if (c.sig !== undefined && c.sig !== null && typeof c.sig === 'object') opts.sig = { field: FIELDS.indexOf(c.sig.field) >= 0 ? c.sig.field : 'generic', level: LEVELS.indexOf(c.sig.level) >= 0 ? c.sig.level : 'normal', style: ['direct', 'thinking', 'agent'].indexOf(c.sig.style) >= 0 ? c.sig.style : 'agent', sensible: c.sig.sensible === true }
    if (Number.isInteger(c.biais)) opts.biais = c.biais
    if (MODES.indexOf(c.mode) >= 0) opts.mode = c.mode
    const d = await chat.decide(texte, opts)
    const worker = d.sig.field === 'coding' ? workerPour(d.vue.pick, vueWorkersRoutage(home, pool, horloge()), horloge()) : null
    envoyer(res, 200, { ok: true, sig: d.sig, via: d.via, trace: d.trace, decision: d.vue, worker })
  } })

  // « Recommended models » of an agent or a role: its instructions read like a request, then the best answer and the best
  // value. Kept 30 minutes per text and settings, so a team page with several members does not ask the decision model again.
  const recos = new Map()
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/recommend', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const c = await lireCorps(req, res)
    if (c === null) return
    const texte = typeof c.texte === 'string' ? c.texte.slice(0, 4000) : ''
    if (texte.trim() === '') { envoyer(res, 400, { ok: false, code: 'texte', erreur: 'instructions are expected' }); return }
    const reg = chat.reglages()
    const snap = pool.scores()
    const cle = [texte, reg.biais, reg.vite, reg.mode, reg.decider, reg.deciderModel, snap && snap.at].join('\u0000')
    const vu = recos.get(cle)
    if (vu !== undefined && horloge() - vu.at < 30 * 60 * 1000) { envoyer(res, 200, vu.corps); return }
    const d = await chat.decide(texte)
    const corps = { ok: true, sig: d.sig, via: d.via, bar: d.vue.bar, ...recommandes(d.vue) }
    recos.set(cle, { at: horloge(), corps })
    if (recos.size > 200) recos.delete(recos.keys().next().value)
    envoyer(res, 200, corps)
  } })

  // « Why this model » (lot 6): what Auto Mode recorded for a chat (its turns, its private-data holds) and for the children the Session panel
  // shows (subagents, team members), with the texts of the memory notes they name. Only what is on disk: nothing is recomputed or guessed.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/why', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('GET expected'); return }
    const u = new URL(req.url, 'http://x')
    const id = u.searchParams.get('sessionId') || ''
    const enfantsIds = (u.searchParams.get('children') || '').split(',').filter((x) => x !== '' && x.length <= 200).slice(0, 40)
    const toutes = lireObjet(fichiers.decisionsFichier)
    const rec = id === '' ? null : (toutes[id] || null)
    const enfants = {}
    for (const e of enfantsIds) {
      const r = toutes[e]
      if (r !== null && typeof r === 'object') enfants[e] = { routed: r.routed, cause: r.cause, pick: r.pick, from: r.from, sig: r.sig, raison: r.raison, pourquoi: r.pourquoi, memoire: r.memoire, recette: r.recette, task: r.task, team: r.team, role: r.role, candidats: r.candidats, bar: r.bar, filtres: r.filtres, at: r.at }
    }
    const mem = typeof routage.vueMemoire === 'function' ? routage.vueMemoire() : { regles: [], recettes: [] }
    const notes = {}
    for (const x of mem.regles) notes[x.id] = { tag: '#privacy', text: x.text }
    for (const x of mem.recettes) notes[x.id] = { tag: '#routing', text: x.text }
    // The models' own names (« Gemini 4 Neon », not « gemini-4-neon »), for the keys the record names.
    const noms = { ...DEMO_NOMS }
    const tarifs = {}
    let total = null
    try {
      const voulues = new Set()
      const ajoute = (r) => { if (r === null || typeof r !== 'object') return; for (const k of [r.pick, r.from].concat(Array.isArray(r.chain) ? r.chain : [])) if (typeof k === 'string') voulues.add(k); for (const t of Array.isArray(r.tours) ? r.tours : []) { if (t && typeof t.pick === 'string') voulues.add(t.pick); if (t && typeof t.from === 'string') voulues.add(t.from) } }
      ajoute(rec)
      for (const k of Object.keys(enfants)) ajoute(enfants[k])
      for (const q of rec !== null && Array.isArray(rec.questions) ? rec.questions : []) if (q && typeof q.model === 'string') voulues.add(q.model)
      if (voulues.size > 0 && pool !== null && typeof pool === 'object' && typeof pool.lire === 'function') {
        for (const m of await pool.lire()) {
          if (!m || !voulues.has(m.cle)) continue
          if (typeof m.nom === 'string' && m.nom.trim() !== '' && noms[m.cle] === undefined) noms[m.cle] = m.nom
          // The price of the models that answered (input, output, cache), for what each question cost.
          if (m.tarif !== null && typeof m.tarif === 'object') tarifs[m.cle] = { ...m.tarif, nom: m.nom, fournisseur: m.fournisseur || '', unite: m.unite || 'M', prix: m.prix }
        }
      }
      if (pool !== null && typeof pool === 'object' && typeof pool.lireTout === 'function') total = (await pool.lireTout()).filter((m) => m && !m.media).length
    } catch (e) { /* the keys stand in */ }
    const cartes = id === '' ? {} : lireCartes(fichiers.cartesDossier, id)
    const cartesEnfants = {}
    for (const e of enfantsIds) { const c = lireCartes(fichiers.cartesDossier, e); if (Object.keys(c).length > 0) cartesEnfants[e] = c }
    envoyer(res, 200, { ok: true, auto: chat.reglages().auto, decision: rec, enfants, notes, noms, tarifs, cartes, cartesEnfants, total, requete: vueRequete(lireObjet(fichiers.requetesFichier)) })
  } })

  // The provider keys Auto Mode was refused: the ones the person has not been told about yet (GET), and « told » (POST). Never a key.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/refused-keys', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    const cles = routage.cles
    if (req.method === 'GET' || req.method === 'HEAD') { envoyer(res, 200, { ok: true, keys: cles === undefined ? [] : await cles.aDire() }); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('GET or POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const c = await lireCorps(req, res)
    if (c === null) return
    envoyer(res, 200, { ok: cles !== undefined && typeof c.route === 'string' && cles.dit(c.route) })
  } })

  // « ▶ Watch Auto Mode in a chat » (lot 6): the recorded scenarios, and the one armed for the next new chat.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/demo', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method === 'GET' || req.method === 'HEAD') {
      const lang = new URL(req.url, 'http://x').searchParams.get('lang') === 'fr' ? 'fr' : 'en'
      envoyer(res, 200, { ok: true, scenarios: listeScenarios(lang) })
      return
    }
    if (req.method !== 'POST') { res.writeHead(405); res.end('GET or POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const c = await lireCorps(req, res)
    if (c === null) return
    const a = typeof chat.armerDemo === 'function' ? chat.armerDemo(typeof c.scenario === 'string' ? c.scenario : '', c.lang) : null
    if (a === null) { envoyer(res, 400, { ok: false, code: 'scenario', erreur: 'unknown scenario' }); return }
    envoyer(res, 200, { ok: true, ...a })
  } })

  // The composer: what Auto Mode did in this chat (the pick, a switch after a failure), and whether it is off here.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/routing/session', handler: async (req, res) => {
    if (!lireOrigine(req, res)) return
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('GET expected'); return }
    const params = new URL(req.url, 'http://x').searchParams
    const id = params.get('sessionId') || ''
    if (params.has('view')) {
      res.setHeader('Cache-Control', 'no-store')
      envoyer(res, 200, { work: params.get('view') === 'work' ? chat.workStatus(id) : null })
      return
    }
    const rec = id === '' ? null : (lireObjet(fichiers.decisionsFichier)[id] || null)
    envoyer(res, 200, { ok: true, auto: chat.reglages().auto, privateAll: chat.reglages().privateAll === true, off: id !== '' && lireSessions(fichiers.sessionsFichier)[id] === false, decision: rec })
  } })
}

// DSH 0.4 delivers all outcomes. Never turn success or user cancellation into a retry.
const onFinishError = target => (payload, next) => {
  if (payload?.reason?.kind !== 'error' || !payload.reason.failure || payload.signal?.aborted) return next()
  return target.onRequestError({ ...payload, provider: payload.config?.provider, failure: payload.reason.failure }, next)
}

/** The events of Auto Mode in the chat. Each registration is guarded on its own. */
export function mountRouting (ctx, chat) {
  try {
    if (chat.workContext) {
      // Cordis schedules injection after the current stack. Assembly can start immediately,
      // so cover that gap, then hand ownership to the replaceable service scope.
      let release
      try {
        if (ctx.get?.('systemPrompt')) release = ctx.systemPrompt.context(chat.workContext)
      } catch { /* The service may only be accessible inside injection. */ }
      ctx.inject?.(['systemPrompt'], scope => {
        try {
          if (typeof release === 'function') release()
          release = undefined
          scope.systemPrompt.context(chat.workContext)
        } catch { /* Optional on older hosts. */ }
      })
    }
  } catch { /* Model routing also works without dynamic context. */ }
  // The pre-step runs OUTSIDE the other listeners (prepend): when it switches model it ends the first step with no message, and a
  // listener wrapped around it that adds its context whatever the step (the time context of DSH 0.2.3-alpha.4 does) turned that empty
  // step into a real one, run on the OLD model with no request in it (owner, 2026-12-08: « I see this is a fresh session… » before « hello »).
  const hooks = [
    ['agent/pre-step', (payload, next) => chat.onPreStep(payload, next), { prepend: true }],
    ['tools/pre-execute', async (exec, next) => {
      const result = chat.workDenial?.(exec?.agent, exec?.name, exec?.arguments, exec?.signal)
      const reason = result instanceof Promise ? await result : result
      if (reason) return { kind: 'deny', reason }
      if (exec?.name === 'subagent') chat.watchStart?.(exec)
      return next()
    }],
    ['tools/post-execute', async (exec, result, next) => {
      const decision = await next()
      if (exec?.name === 'subagent') chat.confirmStart?.(exec, result, decision)
      return decision
    }, { prepend: true }],
    ['session/event', (session, event) => chat.endWork?.(session, event)],
    ['agent/request-error', (payload, next) => chat.onRequestError(payload, next)],
    ['agent/request-finish', onFinishError(chat)],
    ['agent/assistant-stream', (payload) => chat.onStream(payload)],
    ['kybernos/text-model', () => chat.selectTextModel],
    ['kybernos/work-location', () => chat.workLocation],
    ['llm/stream', (options, next) => chat.onLlmStream(options, next)]
  ]
  for (const [event, handler, options] of hooks) {
    try { ctx.effect(() => (options === undefined ? ctx.on(event, handler) : ctx.on(event, handler, options)), 'kybernos-auto: routing ' + event) } catch (e) { console.error('[kybernos-auto] routing: ' + event + ' not hooked', e) }
  }
}

export function monterRoutes (webServerSvc, opts = {}) {
  webServerSvc = kbFenced(webServerSvc)
  const home = opts.home || dshHome()
  const reglagesFichier = opts.reglagesPath || join(home, 'kybernos', 'settings.json')
  const sessionsFichier = opts.sessionsAutoPath || join(home, 'kybernos', 'auto-sessions.json')
  const santeFichier = opts.santePath || join(home, 'kybernos', 'auto-health.json')
  // The llm service, read at call time (DSH may publish it after this plugin mounts); `opts.llm` is a test double.
  const llm = opts.llm !== undefined ? opts.llm : null
  // The configured models (for « all models », « free models » and the check of a typed list); absent = nothing is known.
  const univers = opts.univers !== undefined ? opts.univers : creerUnivers({ modeles: opts.modeles, horloge: opts.horloge })
  const llmDispo = () => llm !== null && typeof llm.stream === 'function'
  const delaiSonde = Number.isFinite(opts.delaiSondeMs) ? opts.delaiSondeMs : parseInt(process.env.KB_AUTO_DELAI || String(DELAI_DEFAUT), 10)
  const horloge = opts.horloge || (() => Date.now())
  /** Probe verdicts, kept for a minute: "always probe first" without asking the same model twice in a breath. */
  const cacheSondes = new Map()
  /** One probe per model at a time: two requests that need the same model share the call instead of making two. */
  const enVol = new Map()
  const sonder = (modele) => {
    if (enVol.has(modele)) return enVol.get(modele)
    const p = sonderUn(llm, modele, delaiSonde, horloge).finally(() => { enVol.delete(modele) })
    enVol.set(modele, p)
    return p
  }
  const noter = (modele, issue) => noterIssue(santeFichier, modele, issue, { maintenant: horloge() })
  let sondeToutEnCours = null
  let derniereSonde = 0

  // Main-session failover (opt-in, `autoFailover`), see creerFailover. `apply` makes it and mounts its hooks before
  // there is a web server (a profile without one, headless or TUI, gets the failover too); the page only reads its view.
  const failover = opts.failover !== undefined && opts.failover !== null
    ? opts.failover
    : creerFailover({ reglagesPath: reglagesFichier, santePath: santeFichier, horloge, univers })

  /** The saved settings with the list Auto really uses in `whitelist` (`explicite` keeps the typed one). */
  const reglagesEffectifs = async () => {
    const reg = lireReglagesAuto(reglagesFichier)
    return { ...reg, explicite: reg.whitelist, whitelist: await listeEffective(reg, univers) }
  }
  const etatComplet = async (sessionId) => {
    const reg = await reglagesEffectifs()
    const sessions = lireSessions(sessionsFichier)
    const on = sessionId ? sessions[String(sessionId)] === true : false
    const maintenant = Date.now()
    const sante = vueSante(lireSante(santeFichier), reg.whitelist, maintenant)
    // "warm cache": the healthy model whose cache hit rate is the highest (≥ 50 %)
    const sains = sante.filter((v) => v.etat !== 'down' && v.cacheHitPct !== null && v.cacheHitPct >= 50)
    sains.sort((a, b) => b.cacheHitPct - a.cacheHitPct)
    return {
      ok: true, global: reg.global, whitelist: reg.whitelist, scope: reg.scope, explicite: reg.explicite, classifier: reg.classifier,
      sessionOn: on, sante,
      total: sante.length, disponibles: sante.filter((v) => v.etat !== 'down').length,
      chaud: sains.length > 0 ? sains[0].modele : null,
      failover: failover.view(),
      sondeEnCours: sondeToutEnCours !== null, sondeMax: SONDE_MAX, plafond: plafondEssais(), ttlSondeS: Math.round(TTL_SONDE_MS / 1000),
      checkedAt: maintenant, intervalS: 60
    }
  }

  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/state', handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    // A-16: this route answers every method, but only a READ is open behind the Host fence; a write must name this listener.
    if (req.method !== 'GET' && req.method !== 'HEAD' && !origineStricte(req)) { res.writeHead(403); res.end('origin refused'); return }
    envoyer(res, 200, await etatComplet(new URL(req.url, 'http://x').searchParams.get('sessionId') || ''))
  } })

  // The configured models, for the picker of the typed list (read-only: `route/id` and whether the provider is connected).
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/models', handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    // A-16: same rule as /state above (the picker only reads; a local program with no Origin may not drive any other method).
    if (req.method !== 'GET' && req.method !== 'HEAD' && !origineStricte(req)) { res.writeHead(403); res.end('origin refused'); return }
    univers.oublier()
    const connus = await univers.lire()
    envoyer(res, 200, { ok: true, models: (connus === null ? [] : connus).map((x) => ({ cle: x.cle, route: x.route, id: x.id, connecte: x.connecte === true, locale: x.locale === true })) })
  } })

  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/session', handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const corps = await lireCorps(req, res)
    if (corps === null) return
    const r = ecrireSession(sessionsFichier, corps.sessionId, corps.on === null ? null : corps.on === true)
    if (r.ok === true && corps.on !== false && opts.routage !== undefined && opts.routage !== null) opts.routage.chat.reprendre(corps.sessionId)
    envoyer(res, r.ok === true ? 200 : 400, r.ok === true
      ? { ...(await etatComplet(corps.sessionId)), on: r.on }
      : { ok: false, erreur: r.erreur })
  } })

  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/settings', handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const corps = await lireCorps(req, res)
    if (corps === null) return
    // Whitelist and classifier: the same global keys as settings.json — the
    // dedicated page is their main writer. Validate first, touch the disk after.
    const maj = {}
    // Every refusal of this route carries a CODE: the host keeps the code and an English sentence, the page words the code in the
    // person's language (client.js, refusTxt). A refusal without a code reaches the page as English text in a French interface.
    if (corps.autoWhitelist !== undefined) {
      // The shape (an array of strings) and the count (64 at most, no duplicate) are two causes, so two codes.
      const forme = Array.isArray(corps.autoWhitelist) && corps.autoWhitelist.every((x) => typeof x === 'string' && x.length <= 200)
      if (forme !== true) {
        envoyer(res, 400, { ok: false, code: 'liste-type', erreur: 'autoWhitelist: an array of strings (200 characters at most each) was expected' }); return
      }
      if (corps.autoWhitelist.length > WHITELIST_MAX || new Set(corps.autoWhitelist).size !== corps.autoWhitelist.length) {
        envoyer(res, 400, { ok: false, code: 'liste', erreur: 'autoWhitelist: at most ' + WHITELIST_MAX + ' unique ids were expected' }); return
      }
      // A list of models is a list of `provider/model` the profile knows (A3-24): « model-only », « a b/c d » or « <script>/x »
      // used to be saved and then « really asked » by the health check. The existence is judged only when the host can read the
      // profile; the form always.
      univers.oublier()
      const connus = await univers.lire()
      const refus = refuserListe(corps.autoWhitelist, connus === null ? null : new Set(connus.map((x) => x.cle)))
      if (refus !== null) {
        envoyer(res, 400, { ok: false, code: 'liste-' + refus.code, cles: refus.cles.slice(0, 5), erreur: (refus.code === 'forme'
          ? 'autoWhitelist: “' + refus.cles[0] + '” is not a provider/model name'
          : 'autoWhitelist: “' + refus.cles[0] + '” is not a configured model') }); return
      }
      maj.autoWhitelist = corps.autoWhitelist
    }
    if (corps.autoExclude !== undefined) {
      if (!listeValide(corps.autoExclude, EXCLUDE_MAX)) { envoyer(res, 400, { ok: false, code: 'exclus', erreur: 'autoExclude: at most ' + EXCLUDE_MAX + ' unique ids (200 characters at most each) were expected' }); return }
      maj.autoExclude = corps.autoExclude
    }
    if (corps.autoScope !== undefined) {
      if (SCOPES.indexOf(corps.autoScope) < 0) { envoyer(res, 400, { ok: false, code: 'scope', erreur: 'autoScope: all, free or custom expected' }); return }
      maj.autoScope = corps.autoScope
    }
    if (corps.autoRouting !== undefined) {
      // Inherited GLOBAL breaker: true forces Auto on every session.
      if (typeof corps.autoRouting !== 'boolean') { envoyer(res, 400, { ok: false, code: 'routage', erreur: 'autoRouting: a boolean was expected' }); return }
      maj.autoRouting = corps.autoRouting
    }
    if (corps.autoFailover !== undefined) {
      if (typeof corps.autoFailover !== 'boolean') { envoyer(res, 400, { ok: false, code: 'failover', erreur: 'autoFailover: a boolean was expected' }); return }
      maj.autoFailover = corps.autoFailover
    }
    if (corps.autoClassifier !== undefined) {
      if (typeof corps.autoClassifier !== 'string' || corps.autoClassifier.length > 200) {
        envoyer(res, 400, { ok: false, code: 'classifieur', erreur: 'autoClassifier: a string (200 characters at most) was expected' }); return
      }
      maj.autoClassifier = corps.autoClassifier
    }
    const lu = readRawSettings(reglagesFichier)
    const bloque = settingsFileBlocked(lu, reglagesFichier)
    if (bloque !== null) { envoyer(res, 500, { ok: false, code: 'settings-illisible', erreur: bloque }); return }
    try {
      writeFileAtomically(reglagesFichier, JSON.stringify({ ...lu.raw, ...maj }, null, 2) + '\n')
      envoyer(res, 200, await etatComplet(''))
    } catch (e) {
      envoyer(res, 500, { ok: false, code: 'ecriture', erreur: String(e && e.message ? e.message : e) })
    }
  } })

  // Report of a delegation's outcome: real latency, error, cache usage.
  // It is the caller (workflow, kyber, CLI) that knows the outcome — the router
  // alone does not see it. Feeds the Latency / Errors / Cache hit columns.
  // LEFT OPEN ON PURPOSE (no session cookie, an Origin is only refused when it is foreign): the caller is `cli/auto-router.mjs` (--report), copied to
  // ~/.dsh/tools/ for the agent, a Node program that sends no Origin and has no browser session. `/router` below has the same caller.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/report', auth: localProgram, handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    const c = await lireCorps(req, res)
    if (c === null) return
    if (typeof c.modele !== 'string' || c.modele === '' || c.modele.length > 200) { envoyer(res, 400, { ok: false, erreur: 'model expected' }); return }
    if (c.latenceMs !== undefined && !(Number.isFinite(c.latenceMs) && c.latenceMs >= 0)) { envoyer(res, 400, { ok: false, erreur: 'latenceMs: a number >= 0 was expected' }); return }
    if (c.code !== undefined && (typeof c.code !== 'string' || c.code.length > 100)) { envoyer(res, 400, { ok: false, erreur: 'code: a string of 100 characters at most was expected' }); return }
    if (c.message !== undefined && typeof c.message !== 'string') { envoyer(res, 400, { ok: false, erreur: 'message: a string was expected' }); return }
    // The outcome keeps its reason (code, message, when): the page says WHY a model is skipped, and the breaker learns from it.
    const issue = issueDeRapport({ erreur: c.erreur === true, code: c.code, message: c.message })
    noterIssue(santeFichier, c.modele, issue, { rapport: true, latenceMs: c.latenceMs, usage: { inputTokens: c.inputTokens, cacheReadTokens: c.cacheReadTokens }, maintenant: horloge() })
    envoyer(res, 200, { ...(await etatComplet('')), issue: { etat: issue.etat, code: issue.code } })
  } })

  // "Re-check now": probe the whitelist (or the models named) for real, bypassing the verdict cache. A success closes a
  // model's breaker, a failure counts against it. One run at a time: a second call waits for the first.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/probe', handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    if (!ecritureAutorisee(req, res)) return
    const corps = await lireCorps(req, res)
    if (corps === null) return
    if (!llmDispo()) { envoyer(res, 503, { ok: false, code: 'llm-indisponible', erreur: 'llm service unavailable: nothing can be probed' }); return }
    const reg = await reglagesEffectifs()
    // Only whitelist models are ever probed: on some engines this route needs no login (DSH before 0.2.3 serves plugin routes before its own
    // authentication), so they must not become a way to make the server call arbitrary models.
    // With « all models » the list can be long: a run asks the first SONDE_MAX, in the order Auto would try them (a real call each).
    const liste = corps.models === undefined ? reg.whitelist.slice(0, SONDE_MAX) : normaliserListe(corps.models).filter((m) => reg.whitelist.indexOf(m) >= 0)
    // …nor a way to burn tokens: a run that ended less than five seconds ago answers again with its result.
    if (sondeToutEnCours === null && horloge() - derniereSonde >= 5000) {
      sondeToutEnCours = (async () => {
        let curseur = 0
        const ouvriers = Array.from({ length: Math.max(1, Math.min(4, liste.length)) }, async () => {
          for (;;) {
            const k = curseur
            curseur += 1
            if (k >= liste.length) return
            const issue = await sonder(liste[k])
            cacheSondes.set(liste[k], { at: horloge(), issue })
            noter(liste[k], issue)
          }
        })
        await Promise.all(ouvriers)
      })().finally(() => { sondeToutEnCours = null; derniereSonde = horloge() })
    }
    if (sondeToutEnCours !== null) await sondeToutEnCours
    envoyer(res, 200, await etatComplet(''))
  } })

  // LEFT OPEN ON PURPOSE, like /report: `cli/auto-router.mjs` (the agent's reflex before a delegation) calls it with no Origin and no cookie.
  webServerSvc.register({ kind: 'exact', path: '/kybernos-auto/router', auth: localProgram, handler: async (req, res) => {
    if (!origineOK(req)) { res.writeHead(403); res.end('origin refused'); return }
    if (req.method !== 'POST') { res.writeHead(405); res.end('POST expected'); return }
    const corps = await lireCorps(req, res)
    if (corps === null) return
    const demande = String(corps.demande || '').trim()
    if (demande === '') { envoyer(res, 400, { ok: false, erreur: 'request expected' }); return }
    const sessionId = String(corps.sessionId || '')
    const sessions = lireSessions(sessionsFichier)
    const reg = await reglagesEffectifs()
    // Activation: PER SESSION (the composer's chip) — the global inherited from the
    // first iteration stays a breaker (ON forces every session,
    // the CLI with no sessionId included).
    const actifPourSession = reg.global === true || (sessionId !== '' && sessions[sessionId] === true)
    if (actifPourSession === false) { envoyer(res, 200, { actif: false, raison: 'auto off for this session' }); return }
    // The caller may name models that just failed for this very delegation: the answer is then the NEXT ones.
    const exclure = corps.exclure === undefined ? [] : corps.exclure
    if (!Array.isArray(exclure) || exclure.length > 64 || !exclure.every((x) => typeof x === 'string' && x.length <= 200)) {
      envoyer(res, 400, { ok: false, erreur: 'exclure: an array of 64 ids at most was expected' }); return
    }
    // The route has already decided the activation: the router must not veto it again. A caller that cannot wait for
    // probes says `sonde: false`; with no llm service nothing can be probed, and the chain is told so.
    const r = await router(demande, {
      reglages: { ...reg, global: true }, sante: lireSante(santeFichier), ollama: opts.ollama, exclure, horloge,
      sonder: corps.sonde !== false && llmDispo() ? sonder : undefined, noter, cache: cacheSondes, delaiMs: opts.delaiTotalMs
    })
    envoyer(res, 200, r)
  } })

  // AI Routing: the page's routes, on the same fenced server (the routing itself is made by `apply`, or by a test).
  if (opts.routage !== undefined && opts.routage !== null) monterRoutesRoutage(webServerSvc, opts.routage, { home, horloge })
  return { failover }
}

/** The events of the main-session failover (failover.mjs). Each registration is guarded on its own: a DSH
 *  that lacks one of them goes without the feature, and nothing here can stop it from starting. */
export function mountFailover (ctx, failover) {
  const hooks = [
    // First in line: the transient failures are handed on with `next()` to the engine's own retries, the immediate ones are not.
    ['agent/request-error', (payload, next) => failover.onRequestError(payload, next), { prepend: true }],
    ['agent/request-finish', onFinishError(failover), { prepend: true }],
    ['agent/assistant-stream', (payload) => failover.onStream(payload), undefined]
  ]
  for (const [event, handler, options] of hooks) {
    try {
      ctx.effect(() => (options === undefined ? ctx.on(event, handler) : ctx.on(event, handler, options)), 'kybernos-auto: failover ' + event)
    } catch (e) {
      console.error('[kybernos-auto] failover: ' + event + ' not hooked', e)
    }
  }
}

/** « 100 % privé » under every plugin's own `fetch` (garde-prive.mjs): on while `routingPrivateAll` is in this DSH's settings. Never throws. */
function monterGardePrivee (ctx) {
  try {
    const fichier = join(dshHome(), 'kybernos', 'settings.json')
    let lu = { at: 0, on: false }
    const actif = () => {
      if (Date.now() - lu.at < 1000) return lu.on
      let on = false
      try { on = JSON.parse(readFileSync(fichier, 'utf8')).routingPrivateAll === true } catch (e) { on = existsSync(fichier) }   // unreadable but there: held
      lu = { at: Date.now(), on }
      return on
    }
    const retirer = installerGarde({ actif, log: (l) => console.log('[kybernos-auto] ' + l) })
    if (typeof ctx.effect === 'function') ctx.effect(() => retirer, 'kybernos-auto: 100 % private net')
  } catch (e) { console.error('[kybernos-auto] 100 % private net not mounted', e) }
}

export function apply (ctx) {
  if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => kbRetirerRoutes, 'kybernos-auto: routes')
  if (ctx !== null && ctx !== undefined) monterGardePrivee(ctx)
  // The failover needs no web server: its hooks are mounted first, and guarded on their own.
  let failover = null
  let routage = null
  // One reading of the configured models for the failover and the routes: « all models » means what is connected NOW.
  const univers = creerUnivers({ modeles: modelesDeLHote(ctx) })
  for (const event of ['llm/adapters-updated', 'llm/models-updated']) {
    try { ctx.on?.(event, univers.oublier) } catch { /* Older hosts rely on the normal cache expiry. */ }
  }
  try {
    // A chat that Auto Mode routed has its own chain (chat.mjs): the failover leaves it alone.
    failover = creerFailover({ univers, skip: (id) => { try { return routage !== null && lireObjet(routage.fichiers.decisionsFichier)[id]?.routed === true } catch (e) { return false } } })
    univers.lire() // first reading in the background, so the first failover already knows the list
    mountFailover(ctx, failover)
  } catch (e) {
    failover = null
    console.error('[kybernos-auto] failover non monte', e)
  }
  // AI Routing (Auto Mode in the chat): its hooks need no web server either.
  try {
    const service = (nom) => { try { const v = ctx.get(nom); return v === undefined ? null : v } catch (e) { return null } }
    routage = creerRoutage({
      univers,
      cleActuelle: (route) => cleDeRoute(servicesDeLHote(ctx), route),
      llm: () => service('llm'),
      defaut: () => { const s = service('agentDefaultModel'); try { return s !== null && typeof s.currentSelection === 'function' ? s.currentSelection() : null } catch (e) { return null } }
    })
    mountRouting(ctx, routage.chat)
  } catch (e) {
    routage = null
    console.error('[kybernos-auto] routing non monte', e)
  }
  try {
    const monter = (hostCtx) => {
      // The llm service is read AT CALL TIME, as a getter, not at mount: DSH may publish it after this plugin, and a plugin
      // that refused to mount would lose all its routes. `typeof llm.stream` is how the probe says "service unavailable".
      const llmParesseux = {
        get stream () {
          let svc = null
          try { svc = ctx.get('llm') } catch (e) { svc = null }
          return svc === null || svc === undefined || typeof svc.stream !== 'function' ? undefined : svc.stream.bind(svc)
        }
      }
      // `get`, not `hostCtx.webServer`: with the plugin's own context a property read of a service it did not inject throws.
      monterRoutes(hostCtx.get('webServer'), { llm: llmParesseux, failover, univers, routage })
      console.log('[kybernos-auto] routes /kybernos-auto/* enregistrees (state, session, settings, router, report, probe)')
    }
    if (ctx.get('webServer') !== undefined) monter(ctx)
    else ctx.inject(['webServer'], monter)
  } catch (e) {
    console.error('[kybernos-auto] demarrage impossible', e)
  }
}

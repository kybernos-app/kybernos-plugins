// AI Routing in the chat: « Auto Mode ».
//
// A new chat on the default model is routed at its first message: Kaby reads the request (decision model) and picks a model with
// the scores (routing.mjs). Every later message is read again: the chat moves up when the request is too hard for its model, moves when its
// model may not read it (#privacy, the filters), and otherwise keeps it while its cache is warm (`suiteDuChat`).
// A chat whose model the person picked is left alone: picking a model turns Auto Mode off for that chat only.
//
// The engine (DSH 0.2.3-alpha.4) fixes a step's model BEFORE `agent/pre-step` runs and refuses a model change in
// `agent/request`. So the first message is caught in `agent/pre-step` (the one async seam that sees it): when the pick is not
// the model the step was prepared with, Kaby selects the pick (`agent.model.select`), gives the message back to the inbox
// under a new id and lets this empty step end with no model call; the engine opens the next turn at once, on the picked model.
// The message is written to the chat only once, by that next turn.
//
// When the routed model fails (a refused key, a quota, an outage that the engine's own retries did not fix), the next model of
// the chain is selected for the next message, the failed one is paused (the breaker of auto-health.json) and the chat says so
// (`notice`, drawn by the page under the composer). The engine does not let a failed step change model, so the switch shows
// from the next message.
//
// Every effect is injected (files, llm, clock): the tests drive it with fakes.
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { scenarioDe, texteDe } from './demo.mjs'
import { workStrategies } from './work-strategy.mjs'
import { empreinte } from './memoire.mjs'
import { nomRoute, refusAcces, refusCle } from './cles.mjs'
import { ollamaBase, remote } from './local-reader.mjs'
import { modelePool, notePool, entryOf, slotPick, statusOfFailure, providerSlot } from './pool-routing.mjs'
import { isSiblingRoute, logicalRoute } from '../kybernos-models/key-pool.mjs'
import { LEVELS, FIELDS, STYLES, pourquoiChoix, decider, lireDemande, lectureSure, promptDecision, questionsDecision, lectureDecision, jsonDansTexte, vueDecision, reglesApplicables, recetteApplicable, reglesDuChat, conforme, suiteDuChat, plusDeReflexion } from './routing.mjs'
import { detecterPrivees } from './detection-privee.mjs'

/** On a masked call, the real one it stands for (kybernos-pii, protect.mjs). */
const APPEL_REEL = Symbol.for('kybernos.pii.original')
/** On the same call: to be told when it is held here, so « 2 details hidden » is never said of a message that did not leave. */
const APPEL_RETENU = Symbol.for('kybernos.pii.held')
const appelsJuges = new WeakSet()

/** The most chats remembered in the decisions file. */
export const DECISIONS_MAX = 300
/** The turns kept per chat for « Why this model » (lot 6): the last ones, each a decision as it was taken. */
export const TOURS_MAX = 30
/** What one turn keeps of a decision (the « Why this model » pane reads it, nothing else). */
const CLES_TOUR = ['routed', 'cause', 'pick', 'from', 'sig', 'via', 'raison', 'pourquoi', 'memoire', 'recette', 'task', 'team', 'role', 'budget', 'candidats', 'bar', 'filtres', 'sansCle', 'suite', 'effort', 'priveAvant', 'retour', 'membres', 'demo', 'parentModel']
export const tourDe = (patch, at) => {
  const t = { at }
  for (const k of CLES_TOUR) if (patch[k] !== undefined) t[k] = patch[k]
  return t
}
/** The code of a call the supplier behind Kybernos Cloud turned away (kybernos-cloud words it: `cloud-unavailable.mjs`). */
const CODE_INDISPONIBLE = 'CLOUD_UNAVAILABLE'
/** The failure code of a provider key that was refused: the page's card knows it. */
export const CODE_CLE = 'KEY_REFUSED'

/** The questions kept per chat for « Why this model » (Q1, Q2…): what each cost, read from the provider's own usage. */
export const QUESTIONS_MAX = 30
/** The models a turn's score × price map keeps (the « Why » pane draws the AI Routing chart from it): the pick, its chain, the models above
 *  the bar, then an even sample of the rest. A whole catalogue (600 models) per turn would weigh the disk for nothing. */
export const CARTE_MAX = 90
const LIGNE_CARTE = ['cle', 'nom', 'fournisseur', 'prix', 'unite', 'local', 'abonnement', 'score', 'estime', 'prixEstime', 'tarif', 'vitesse', 'auDessus']
/** The score × price map of one decision, as the « Why » pane draws it (the same `Carte` as Settings › AI Routing). Pure. */
export const carteDe = (vue, pick, chain) => {
  if (vue === null || typeof vue !== 'object' || !Array.isArray(vue.list)) return null
  const lignes = Array.isArray(vue.bulles) && vue.bulles.length > 0 ? vue.bulles : vue.list
  const protegees = [pick].concat(Array.isArray(chain) ? chain : []).filter((c) => typeof c === 'string')
  const garde = []
  const prendre = (x) => { if (x && garde.indexOf(x) < 0 && garde.length < CARTE_MAX) garde.push(x) }
  for (const c of protegees) prendre(lignes.find((x) => x.cle === c) || vue.list.find((x) => x.cle === c))
  lignes.filter((x) => x.auDessus).sort((a, b) => (a.prix ?? Infinity) - (b.prix ?? Infinity)).slice(0, 40).forEach(prendre)
  const reste = lignes.filter((x) => garde.indexOf(x) < 0).sort((a, b) => b.score - a.score)
  const place = CARTE_MAX - garde.length
  if (reste.length <= place) reste.forEach(prendre)
  else for (let i = 0; i < place; i++) prendre(reste[Math.floor(i * reste.length / place)])
  const rows = garde.map((x) => { const o = {}; for (const k of LIGNE_CARTE) if (x[k] !== undefined) o[k] = x[k]; return o })
  return { field: vue.field, level: vue.level, bar: vue.bar, pick, chain: Array.isArray(chain) ? chain.slice(0, 10) : [], n: vue.n, vite: vue.vite || 0, weighed: vue.list.length, list: rows }
}
/** How long a decision model may think before the rules decide. */
export const DELAI_DECISION_MS = 4000
/** Who reads a request: a Kybernos Cloud decision model, a model of this computer (Ollama), a text model of « Mon GPU », or the simple rules. */
export const DECIDERS = ['cloud', 'local', 'gpu', 'rules']
/** The route of « Mon GPU » (kybernos-cloud gpu-route.mjs). */
export const ROUTE_GPU = 'kybernos-gpu'
const PETIT = /(flash|lite|mini|nano|haiku|small|fast|instant|\bair\b|micro|turbo)/i

/** A routing triangle as stored: three whole percents (Better, Cheaper, Faster) that add up to 100. */
export const triangleOk = (t) => Array.isArray(t) && t.length === 3 && t.every((v) => Number.isInteger(v) && v >= 0 && v <= 100) && t[0] + t[1] + t[2] === 100

/** Who picks the model of a picture, a video or a sound, kind by kind: `ask` (Kaby shows the best ones and waits), `auto` (among `models`, those with the « A »; null while none was ever
 *  set: the two best) or `one` (always that model). */
export const CREATIONS = ['image', 'video', 'audio']
const CREATION_MODES = ['ask', 'auto', 'one']
const CLE_CREATION = /^(?:kybernos|kybernos-gpu)\/[^\s"'<>]{1,180}$/
export const lireCreations = (v) => {
  const o = v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {}
  return Object.fromEntries(CREATIONS.map((k) => {
    const r = o[k] !== null && typeof o[k] === 'object' && !Array.isArray(o[k]) ? o[k] : {}
    const one = typeof r.one === 'string' && CLE_CREATION.test(r.one) ? r.one : ''
    const mode = CREATION_MODES.indexOf(r.mode) >= 0 && (r.mode !== 'one' || one !== '') ? r.mode : 'ask'
    return [k, { mode, models: Array.isArray(r.models) ? Array.from(new Set(r.models.filter((x) => typeof x === 'string' && CLE_CREATION.test(x)))).slice(0, 200) : null, one }]
  }))
}
/** A change of some kinds laid over what is stored; null when a value is wrong. A kind that is not named keeps its choice. */
export const creationsMaj = (avant, maj) => {
  if (maj === null || typeof maj !== 'object' || Array.isArray(maj)) return null
  const out = lireCreations(avant)
  for (const k of Object.keys(maj)) {
    const r = maj[k]
    if (CREATIONS.indexOf(k) < 0 || r === null || typeof r !== 'object' || Array.isArray(r)) return null
    if (r.mode !== undefined && CREATION_MODES.indexOf(r.mode) < 0) return null
    if (r.models !== undefined && r.models !== null && !(Array.isArray(r.models) && r.models.length <= 200 && r.models.every((x) => typeof x === 'string' && CLE_CREATION.test(x)))) return null
    if (r.one !== undefined && r.one !== '' && !(typeof r.one === 'string' && CLE_CREATION.test(r.one))) return null
    const suite = { ...out[k], ...r }
    if (suite.mode === 'one' && suite.one === '') return null
    out[k] = { mode: suite.mode, models: suite.models === null ? null : Array.from(new Set(suite.models)), one: suite.one }
  }
  // « Never set » is written as an absent list, so that a file read again says the same.
  return Object.fromEntries(CREATIONS.map((k) => [k, { mode: out[k].mode, ...(out[k].models !== null ? { models: out[k].models } : {}), ...(out[k].one !== '' ? { one: out[k].one } : {}) }]))
}

/** The settings of AI Routing, read from the shared settings.json (keys `routing*`), with their defaults. */
export const lireReglagesRoutage = (brut) => {
  const b = brut !== null && typeof brut === 'object' ? brut : {}
  const liste = (v, max) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x !== '' && x.length <= 120).slice(0, max) : [])
  const pins = {}
  if (b.routingPins !== null && typeof b.routingPins === 'object' && !Array.isArray(b.routingPins)) {
    for (const k of Object.keys(b.routingPins)) {
      const [f, l] = k.split('/')
      if (FIELDS.indexOf(f) >= 0 && LEVELS.indexOf(l) >= 0 && typeof b.routingPins[k] === 'string' && b.routingPins[k].length <= 200) pins[k] = b.routingPins[k]
    }
  }
  return {
    auto: b.routingAuto !== false,
    decider: DECIDERS.indexOf(b.routingDecider) >= 0 ? b.routingDecider : 'cloud',
    deciderModel: typeof b.routingDeciderModel === 'string' ? b.routingDeciderModel : '',
    localModel: typeof b.routingLocalModel === 'string' && b.routingLocalModel !== '' ? b.routingLocalModel : 'qwen3.5:2b',
    // The routing triangle (Better, Cheaper, Faster, in percent, summing to 100): Better against Cheaper sets the bar as the old slider did,
    // Faster is the share speed takes in the choice among the models above it. Without it, the old slider (`routingBias`) and no speed.
    triangle: triangleOk(b.routingTriangle) ? b.routingTriangle.slice() : null,
    biais: triangleOk(b.routingTriangle) ? Math.max(-2, Math.min(2, Math.round((b.routingTriangle[0] - b.routingTriangle[1]) / 25))) : (Number.isFinite(b.routingBias) ? Math.max(-2, Math.min(2, Math.round(b.routingBias))) : 0),
    vite: triangleOk(b.routingTriangle) ? b.routingTriangle[2] / 100 : 0,
    // « 100 % privé » (owner, 2026-12-11): fail-closed. Every model call that would leave the person's machines (this computer, « Mon GPU ») is held,
    // and AI Routing works in « Private » mode, read by a private model or the rules.
    privateAll: b.routingPrivateAll === true,
    mode: b.routingPrivateAll === true ? 'private' : (['best', 'free', 'local', 'private'].indexOf(b.routingMode) >= 0 ? b.routingMode : 'best'),
    gpuModel: typeof b.routingGpuModel === 'string' && b.routingGpuModel.length <= 200 ? b.routingGpuModel : '',
    prive: b.routingPrivate !== false,
    askMedia: b.routingAskPaidMedia !== false,
    creations: lireCreations(b.routingCreations),
    zdr: liste(b.routingZdr, 64),
    zdrTout: b.routingZdrAll === true,
    europe: b.routingEuOnly === true,
    // « Free » in the composer's model picker, as a constraint of Auto Mode (2026-12-18): only models that cost nothing more (free, a subscription
    // the person has, their own machines). Hard, unlike the « Free first » mode, which only prefers them.
    gratuitSeul: b.routingFreeOnly === true,
    // Level 2 of Auto Mode, the tasks (subagents and team members) of a chat on a model picked by hand (lot 5, 2026-12-18): 'same' keeps the rule
    // of 2026-12-09 (a delegation runs on the model it was given), 'auto' routes them by Auto Mode. A chat on Auto Mode always routes its tasks.
    taches: b.routingTasks === 'auto' ? 'auto' : 'same',
    complexReviewer: b.routingComplexReviewer === 'claude-local/claude-opus-5-6' ? b.routingComplexReviewer : '',
    // « On my machines » in the model picker (owner's decision, 2026-12-18): Auto Mode picks only a model of this computer or « My GPU ». A model
    // the person picks by hand still works: that is « 100 % private » (routingPrivateAll), a separate, stricter setting this one never touches.
    machinesSeul: b.routingLocalOnlyAuto === true,
    privateList: liste(b.routingPrivateList, 200),
    pins,
    // Kaby's Model page: '' = Auto Mode picks; 'route/model' = always that model (routed the same way, with no decision call).
    primary: typeof b.routingPrimary === 'string' && /^[^/\s]+\/\S+$/.test(b.routingPrimary) && b.routingPrimary.length <= 200 ? b.routingPrimary : '',
    // 'auto' = the routing's next models; 'none' = no fallback; 'route/model' = always that one.
    fallback: b.routingFallback === 'none' ? 'none' : (typeof b.routingFallback === 'string' && /^[^/\s]+\/\S+$/.test(b.routingFallback) && b.routingFallback.length <= 200 ? b.routingFallback : 'auto'),
    teams: lireEquipes(b.routingTeams)
  }
}

/** The Agent Teams whose models AI Routing picks at run time, as their Model page set them: `{ <team>: { roles: ['*'] | [ids], biais } }`. */
export const TEAM_ID = /^[a-z0-9][a-z0-9-]{0,62}$/
export const lireEquipes = (v) => {
  const out = {}
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return out
  for (const k of Object.keys(v).slice(0, 64)) {
    const e = v[k]
    if (!TEAM_ID.test(k) || e === null || typeof e !== 'object') continue
    const roles = Array.isArray(e.roles) ? e.roles.filter((r) => typeof r === 'string' && (r === '*' || /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(r))).slice(0, 64) : []
    if (roles.length === 0) continue
    out[k] = { roles: roles.indexOf('*') >= 0 ? ['*'] : roles, biais: Number.isFinite(e.biais) ? Math.max(-2, Math.min(2, Math.round(e.biais))) : 0 }
  }
  return out
}

/** Which team and role a teammate's name stands for: the Team Lead names each member `<team>-<role>` (`-2`, `-3`… for a second
 *  run). The longest team id that prefixes the name wins; `roleIds(team)` lists the team's roles, so a role id with a dash is kept whole. */
export const membreDuNom = (nom, equipes, roleIds) => {
  const n = String(nom || '').split('/').pop().trim().toLowerCase()
  if (n === '') return null
  const ids = Object.keys(equipes).filter((t) => n.indexOf(t + '-') === 0).sort((a, b) => b.length - a.length)
  for (const team of ids) {
    const reste = n.slice(team.length + 1)
    const roles = (roleIds(team) || []).map((r) => String(r))
    const exact = roles.find((r) => r.toLowerCase() === reste)
    if (exact !== undefined) return { team, role: exact }
    const sansN = reste.replace(/-\d+$/, '')
    const deux = roles.find((r) => r.toLowerCase() === sansN)
    if (deux !== undefined) return { team, role: deux }
  }
  return null
}
export const roleRoute = (cfg, role) => cfg !== undefined && cfg !== null && (cfg.roles.indexOf('*') >= 0 || cfg.roles.indexOf(role) >= 0)

/** The Kybernos Cloud language models fit to decide (small, fast, cheap: at most $1 per million tokens), the cheapest first, then the best
 *  general score. No family comes first (Miled, 2026-12-08: no Claude preference); the decision models (Jev…) come before them all. */
export const decideursNuage = (cat, routeNuage = 'kybernos') => cat
  .filter((m) => m.route === routeNuage && !m.media && PETIT.test(m.id) && !/batch|vision|-vl|omni|embed|guard|safeguard|coder|code/i.test(m.id))
  .filter((m) => typeof m.prix === 'number' && m.prix > 0 && m.prix <= 1 && m.scores !== null && Number.isFinite(m.scores.generic))
  .sort((a, b) => a.prix - b.prix || b.scores.generic - a.scores.generic)
  .slice(0, 12)
  .map((m) => ({ cle: m.cle, id: m.id, nom: m.nom || m.id, prix: m.prix, score: m.scores.generic }))

/** The pick and the chain of a chat once Kaby's Model page is applied: a fixed primary first, then the fallback asked for
 *  (the routing's next models, one fixed model, or none). `vue` is the routing's decision, or null when none was needed. */
export const chaineAvecChoix = (reg, vue) => {
  const routee = vue !== null && vue !== undefined && Array.isArray(vue.chain) ? vue.chain : []
  const pick = reg.primary !== '' ? reg.primary : (vue !== null && vue !== undefined ? vue.pick : null)
  if (pick === null || pick === undefined) return { pick: null, chain: [] }
  const suite = reg.fallback === 'none' ? [] : (reg.fallback === 'auto' ? routee.filter((c) => c !== pick) : (reg.fallback !== pick ? [reg.fallback] : []))
  return { pick, chain: [pick].concat(suite) }
}

/** The two « Recommended models » of a request (an agent's instructions, a role's prompt): the best answer (the highest score
 *  of the field, the cheaper one on a tie) and the best value (the routing's own pick). Never twice the same model. */
export const recommandes = (vue) => {
  const list = vue !== null && vue !== undefined && Array.isArray(vue.list) ? vue.list : []
  const value = list.find((x) => x.cle === vue.pick) || null
  const parScore = list.filter((x) => x.score !== null && Number.isFinite(x.score)).slice().sort((a, b) => b.score - a.score || a.prix - b.prix)
  const best = parScore.find((x) => value === null || x.cle !== value.cle) || null
  const court = (x) => x === null ? null : { cle: x.cle, nom: x.nom, fournisseur: x.fournisseur, score: Math.round(x.score), prix: x.prix, unite: x.unite, estime: x.estime === true, local: x.local === true, zdr: x.zdr === true }
  // When the best answer is the pick itself, the pick stays « best value » and the best answer is the next highest score.
  return { best: court(best), value: court(value) }
}

/** How long a provider keeps a chat's cache after its last answer (Anthropic's and OpenAI's default; the Session panel counts the same). */
export const CACHE_CHAUD_MS = 5 * 60_000
/**
 * Whether a model is known to serve no cache: the last time it answered two messages in a row of one chat, minutes apart, the second one read
 * the whole chat again at full price (measured 2026-12-19: Claude Sonnet through DeepInfra, 0 token from the cache, « its cache is warm » said for
 * nothing). Never seen twice in a row: unknown, taken as serving one. Pure.
 * @param {object} decisions the chats' records, each with its `questions` (model, input, cached, at, fin)
 */
export const sansCache = (decisions, cle) => {
  let vu = null
  for (const r of Object.values(decisions !== null && typeof decisions === 'object' ? decisions : {})) {
    const qs = r !== null && typeof r === 'object' && Array.isArray(r.questions) ? r.questions : []
    for (let i = 1; i < qs.length; i++) {
      const [a, b] = [qs[i - 1], qs[i]]
      if (!a || !b || a.model !== cle || b.model !== cle || !Number.isFinite(a.fin) || !Number.isFinite(b.fin) || !(b.at - a.fin < CACHE_CHAUD_MS)) continue
      // Under a few thousand tokens no provider keeps a cache: it says nothing.
      if (!(a.input >= 5000 && b.input > 0)) continue
      if (vu === null || b.fin > vu.fin) vu = { fin: b.fin, lu: b.cached > 0 }
    }
  }
  return vu !== null && !vu.lu
}
/** The messages a person (or their automation, their linked chat app) wrote, among what opens a turn: not a job's notice, not a context snapshot. */
export const messagesDeLaPersonne = (messages) => (Array.isArray(messages) ? messages : []).filter((m) => m !== null && typeof m === 'object' && m.role === 'user' && (m.source === null || typeof m.source !== 'object' || m.source.kind === undefined || ['user', 'connector', 'schedule'].indexOf(m.source.kind) >= 0))

/** The text of the person's messages (context snapshots left out). */
export const texteDesMessages = (messages) => (Array.isArray(messages) ? messages : [])
  .filter((m) => m !== null && typeof m === 'object' && !(m.source !== null && typeof m.source === 'object' && m.source.form === 'snapshot'))
  .map((m) => (Array.isArray(m.content) ? m.content.filter((c) => c !== null && c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n') : (typeof m.content === 'string' ? m.content : '')))
  .join('\n').trim()

/** One call to a model through DSH's llm service, its text, bounded in time; null on any failure. */
export async function demanderTexte (llm, cle, prompt, delaiMs) {
  if (llm === null || llm === undefined || typeof llm.stream !== 'function') return null
  const coupe = cle.indexOf('/')
  if (coupe <= 0) return null
  const ctl = new AbortController()
  let minuteur
  // The wait is the delay, whatever the engine does with the abort: seen live 2026-12-08, a held budget kept the stream retrying ~19 s.
  const attente = new Promise((resolve) => { minuteur = setTimeout(() => { ctl.abort(); resolve(null) }, delaiMs) })
  const lecture = (async () => {
    let texte = ''
    const flux = llm.stream({
      provider: cle.slice(0, coupe), model: cle.slice(coupe + 1), maxTokens: 60, purpose: 'kybernos-routing', signal: ctl.signal,
      messages: [{ id: randomUUID(), role: 'user', content: [{ type: 'text', text: prompt }], source: { kind: 'kybernos-routing' } }]
    })
    for await (const c of flux) if (c !== null && typeof c === 'object' && c.type === 'text-delta' && typeof c.text === 'string') texte += c.text
    // An empty answer is no answer (seen live 2026-12-08: the account's budget held gave ''): the rules decide, and say so.
    return texte.trim() === '' ? null : texte
  })().catch(() => null)
  try { return await Promise.race([lecture, attente]) } finally { clearTimeout(minuteur) }
}

/** The decision models of Kybernos Cloud (kind `decision` in the server's catalogue, `POST /v1/decisions`): made to classify, not to write.
 *  Jev first (zero data retention, the cheapest), then by price. `nuage` is the imported catalogue (kybernos-cloud.json). */
export const decideursDecision = (nuage) => {
  const c = nuage !== null && typeof nuage === 'object' && nuage.models !== null && typeof nuage.models === 'object' && Array.isArray(nuage.models.creation) ? nuage.models.creation : []
  // A decision model whose provider waits for this workspace's acceptance (`blocked`) would answer 403 provider_not_accepted: left out.
  return c.filter((x) => x !== null && typeof x === 'object' && x.kind === 'decision' && x.blocked !== true && typeof x.id === 'string' && x.id !== '')
    .map((x) => ({ cle: 'kybernos/' + x.id, id: x.id, nom: typeof x.name === 'string' && x.name !== '' ? x.name : x.id, prix: Number.isFinite(Number(x.usd)) && x.usd !== null ? Number(x.usd) : null, decision: true }))
    .sort((a, b) => ((b.id === 'jev') - (a.id === 'jev')) || ((a.prix === null ? 1e9 : a.prix) - (b.prix === null ? 1e9 : b.prix)) || a.id.localeCompare(b.id))
}

/** One request read by a decision model, through the seam kybernos-cloud publishes (the token stays there). The answer body, or null. */
/** The owner's AI Routing policy (`GET /v1/routing/policy` on Kybernos Cloud), made safe: `questions` only when every question names field,
 *  level or style once and offers exactly the app's values (only the words may differ); `allowed` the model ids Auto may pick. Null keeps the app's own. */
export const politiqueSure = (body) => {
  const out = { questions: null, allowed: null }
  if (body === null || typeof body !== 'object') return out
  const VALEURS = { field: FIELDS, level: LEVELS, style: STYLES }
  const q = body.questions
  if (Array.isArray(q) && q.length >= 1 && q.length <= 3) {
    const vus = new Set()
    const ok = q.every((x) => {
      if (x === null || typeof x !== 'object' || x.type !== 'choice' || VALEURS[x.name] === undefined || vus.has(x.name) || typeof x.instructions !== 'string' || !Array.isArray(x.choices)) return false
      vus.add(x.name)
      const v = x.choices.map((c) => (c !== null && typeof c === 'object' ? c.value : null))
      return v.length === VALEURS[x.name].length && VALEURS[x.name].every((w) => v.indexOf(w) >= 0) && x.choices.every((c) => c.description === undefined || typeof c.description === 'string')
    })
    if (ok) out.questions = q.map((x) => ({ type: 'choice', name: x.name, instructions: x.instructions.slice(0, 500), choices: x.choices.map((c) => ({ value: c.value, ...(typeof c.description === 'string' ? { description: c.description.slice(0, 500) } : {}) })) }))
  }
  const a = body.allowed_models
  if (Array.isArray(a) && a.length >= 1 && a.length <= 500 && a.every((x) => typeof x === 'string' && x !== '' && x.length <= 200)) out.allowed = Array.from(new Set(a))
  return out
}

/** The catalogue Auto may pick from under the owner's list: a plain id is a Kybernos Cloud model (`kybernos/<id>`), « route/model » that exact
 *  route. This computer's models stay (nothing leaves it). A list that names none of the connected models is not applied (logged), so a list
 *  typed for other accounts never leaves Auto with nothing. */
export const catalogueAutorise = (cat, allowed) => {
  if (!Array.isArray(allowed) || allowed.length === 0) return { cat, applique: false }
  const permis = new Set()
  for (const a of allowed) { permis.add(a); permis.add('kybernos/' + a) }
  const garde = cat.filter((m) => m.local === true || m.media || permis.has(m.cle))
  const nommes = garde.filter((m) => m.local !== true && !m.media).length
  return nommes === 0 ? { cat, applique: false } : { cat: garde, applique: true }
}

/** `echec`, when given, is filled with why there is no answer: { status, code } (the server's error code), status 0 for a timeout or no seam. */
export async function demanderDecision (demander, modele, texte, delaiMs, questions = questionsDecision(), echec = null) {
  const note = (status, code) => { if (echec !== null && typeof echec === 'object') { echec.status = status; echec.code = code } }
  if (typeof demander !== 'function') { note(0, 'no-seam'); return null }
  try {
    const r = await Promise.race([
      demander({ model: modele, input: String(texte).slice(0, 4000), questions }),
      new Promise((resolve) => setTimeout(() => resolve(null), delaiMs))
    ])
    if (r !== null && typeof r === 'object' && r.status === 200 && r.body !== null && typeof r.body === 'object') return r.body
    const err = r !== null && typeof r === 'object' && r.body !== null && typeof r.body === 'object' && r.body.error !== null && typeof r.body.error === 'object' ? r.body.error : null
    note(r !== null && typeof r === 'object' && typeof r.status === 'number' ? r.status : 0, err !== null && typeof err.code === 'string' ? err.code.slice(0, 60) : (r === null ? 'timeout' : 'error'))
    return null
  } catch (e) { note(0, 'error'); return null }
}

/** The local decision model, through Ollama's HTTP API (nothing leaves the machine). */
export async function demanderOllama (base, modele, prompt, delaiMs, faire = fetch) {
  try {
    const r = await faire(base + '/api/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modele, stream: false, think: false, format: 'json', options: { temperature: 0 }, prompt }),
      signal: AbortSignal.timeout(delaiMs)
    })
    if (!r.ok) return null
    const j = await r.json()
    return typeof j.response === 'string' ? j.response : null
  } catch (e) { return null }
}

/** The effort a style asks for, among the ids a model offers (in its order, lowest first), or undefined. */
const BAS = ['off', 'none', 'minimal', 'low']
const HAUT = ['high', 'xhigh', 'max', 'medium']
export const effortDuStyle = (style, ids) => {
  if (!Array.isArray(ids) || ids.length === 0) return undefined
  if (style === 'direct') return BAS.find((x) => ids.indexOf(x) >= 0)
  if (style === 'thinking') return HAUT.find((x) => ids.indexOf(x) >= 0)
  return undefined
}

/** The models Ollama has on this computer (names), or null when it does not answer. */
export async function modelesOllama (base = ollamaBase(), faire = fetch) {
  try {
    const r = await faire(base + '/api/tags', { signal: AbortSignal.timeout(1500) })
    if (!r.ok) return null
    const j = await r.json()
    // A model Ollama runs on its own servers is not one of this computer.
    return Array.isArray(j && j.models) ? j.models.filter((m) => m && !remote(m)).map((m) => m.name).filter((x) => typeof x === 'string' && x !== '') : null
  } catch (e) { return null }
}

/** The workers (external coding agents) and the model each would run, ranked by coding score, for a coding request. */
export const vueWorkers = (harness, scorer) => {
  const inst = harness !== null && typeof harness === 'object' && Array.isArray(harness.instances) ? harness.instances : []
  const out = []
  for (const w of inst) {
    if (w === null || typeof w !== 'object' || w.enabled !== true || w.active === false) continue
    const models = Array.isArray(w.models) ? w.models.map((m) => (m !== null && typeof m === 'object' ? m.id : m)).filter((x) => typeof x === 'string') : []
    let best = null
    for (const id of models) { const s = scorer(id); if (s !== null && (best === null || s > best.score)) best = { id, score: s } }
    out.push({ id: String(w.id), label: String(w.label || w.id), model: best !== null ? best.id : (models[0] || null), score: best !== null ? best.score : null })
  }
  return out.sort((a, b) => (b.score === null ? -1 : b.score) - (a.score === null ? -1 : a.score)).slice(0, 6)
}

/**
 * @param {object} io
 * @param {() => object} io.reglagesBruts     settings.json as an object
 * @param {() => Promise<Array>} io.catalogue the routing pool (scores.mjs catalogue)
 * @param {() => object} io.llm               DSH's llm service, read at call time (or null)
 * @param {() => {provider,model}|null} io.defaut the default model of a new chat
 * @param {(id: string) => boolean} io.sessionOff the person picked a model for this chat
 * @param {() => object} io.decisions / io.ecrireDecisions  the decisions file
 * @param {(cle: string, issue: object) => void} io.note  the breaker
 * @param {(chain: string[]) => string[]} io.sains  the chain minus the paused models
 */
export function createChatRouting (io) {
  const now = io.now || (() => Date.now())
  const log = io.log || (() => {})
  const enCours = new Map()

  const reglages = () => lireReglagesRoutage(io.reglagesBruts())
  // A #routing recipe that picked a chat's (or a teammate's) model: counted for the Memory page's « recipe · N× ».
  const recetteUtilisee = (id) => { try { if (typeof io.recetteUtilisee === 'function') io.recetteUtilisee(id) } catch (e) { /* a count never breaks a chat */ } }

  // The owner's policy, read at most every 10 minutes; a slow or failed read keeps the last one (or the app's own) and never holds a chat up.
  let politique = { at: -Infinity, v: { questions: null, allowed: null } }
  let lecturePolitique = null
  const lirePolitique = async () => {
    if (typeof io.politique !== 'function') return politique.v
    if (now() - politique.at < 600000) return politique.v
    if (lecturePolitique === null) {
      lecturePolitique = Promise.resolve().then(() => io.politique()).then((r) => {
        politique = { at: now(), v: r !== null && typeof r === 'object' && r.status === 200 ? politiqueSure(r.body) : politique.v }
      }, () => { politique = { at: now(), v: politique.v } }).finally(() => { lecturePolitique = null })
    }
    await Promise.race([lecturePolitique, new Promise((resolve) => setTimeout(resolve, 1500))])
    return politique.v
  }

  /** A request read by a decision model of this computer, or null (absent, late, failed): the reader set before takes over, and `trace.ici` says why. */
  const lireIci = async (modele, texte, reg, base, regles, trace, offline = false) => {
    const questions = (offline ? politique.v : await lirePolitique()).questions || questionsDecision()
    const t0 = now()
    const r = await io.lecteurLocal.ask(modele, texte, { questions, priv: reg.prive, ...(offline ? { waitMs: 900 } : {}) })
    const o = r.body === undefined ? null : lectureDecision(r.body)
    if (o === null) { trace.ici = { model: modele, code: r.code || 'unreadable', ms: Math.max(0, now() - t0) }; return null }
    // It hesitates between « anything else » and the field the plain words name (a balance sheet: 0.60 and 0.35): the words settle it. Never for a
    // picture or a video, where a wrong field changes who answers.
    const champ = r.body.answers.find((a) => a.name === 'field')
    const chance = champ === undefined ? undefined : champ.probabilities.find((p) => p.value === regles.field)
    if (o.field === 'generic' && ['generic', 'image', 'video'].indexOf(regles.field) < 0 && chance !== undefined && chance.probability >= 0.25) o.field = regles.field
    const s = lectureSure(o, regles)
    // It can only add private data to what the rules saw, never take any away.
    const prive = regles.sensible ? regles.prive : (reg.prive ? r.body.private : null)
    const sensible = regles.sensible || prive !== null
    return {
      sig: { ...base, field: s.field, level: s.level, style: sensible && s.style === 'direct' ? 'agent' : s.style, sensible, prive },
      via: 'local:' + modele,
      trace: { ...trace, model: 'local:' + modele, request: { model: modele, input: String(texte).slice(0, 4000), questions }, ms: Math.max(0, now() - t0), answer: { answers: r.body.answers, usage: r.body.usage } }
    }
  }

  /** Read a request: private data first, on this computer; then the decision model (never sent private data); else the rules. */
  async function lire (texte, reg, cat, mem = null, offline = false) {
    const regles = lireDemande(texte, { prives: reg.privateList })
    const base = { field: regles.field, level: regles.level, style: regles.style, sensible: regles.sensible, prive: regles.prive }
    // The trace: what each reader said, shown as JSON on the « Try it » of the AI Routing page.
    const trace = { rules: { field: regles.field, level: regles.level, style: regles.style, sensible: regles.sensible }, model: null, request: null, ms: null, answer: null, raw: null }
    // A #privacy rule of the memory covers this request: it is read here only, never sent to a decision model in the cloud.
    if (mem !== null) trace.memoire = mem.notes
    if (reg.decider === 'rules') return { sig: base, via: mem !== null ? 'memoire' : (regles.sensible && reg.prive ? 'prive' : 'rules'), trace }
    // Advice alone must not launch a GPU, query cloud policy or send text off-device.
    if (offline) {
      try {
        const reader = io.lecteurLocal
        const model = reader && (reg.decider === 'local' && await reader.decides(reg.localModel) ? reg.localModel : await reader.reader())
        if (model) {
          const local = await lireIci(model, texte, reg, base, regles, trace, true)
          if (local) return local
        }
      } catch { /* Local inference is optional. */ }
      return { sig: base, via: 'rules-fallback', trace }
    }
    // A decision model of this computer reads first when nothing else was chosen (owner, 2026-12-19): private data too, since nothing leaves.
    const ici = reg.decider === 'cloud' && reg.deciderModel === '' && io.lecteurLocal ? await io.lecteurLocal.reader() : null
    if (ici !== null) {
      const lu = await lireIci(ici, texte, reg, base, regles, trace)
      if (lu !== null) return lu
    }
    if (mem !== null) return { sig: base, via: 'memoire', trace }
    if (regles.sensible && reg.prive) return { sig: base, via: 'prive', trace }
    const delai = io.delaiMs || DELAI_DECISION_MS
    let brut = null
    let via = 'rules'
    const t0 = now()
    // In « Private » mode (and « 100 % privé ») the request is never sent to a cloud decision model: « Mon GPU » reads it, else this computer.
    const gpus = (Array.isArray(cat) ? cat : []).filter((m) => m !== null && typeof m === 'object' && m.gpu === true && !m.media)
    const decideur = reg.mode === 'private' && reg.decider === 'cloud' ? (gpus.length > 0 ? 'gpu' : 'local') : reg.decider
    if (decideur === 'gpu') {
      const voulu = gpus.find((m) => m.cle === reg.gpuModel) || gpus[0]
      if (voulu === undefined) {
        trace.model = 'gpu:'
        return { sig: base, via: 'rules-fallback', trace }
      }
      // A GPU asleep does not answer within the delay: the rules read this request while the call goes on waking it for the next.
      trace.model = 'gpu:' + voulu.cle
      trace.request = { prompt: promptDecision(texte) }
      brut = await demanderTexte(io.llm(), voulu.cle, promptDecision(texte), delai)
      if (brut !== null) via = 'gpu:' + voulu.cle
    } else if (decideur === 'local' || reg.mode === 'local') {
      // The model set for it when Ollama has it, else the first one Ollama has: a default never installed is no decider.
      const installes = typeof io.modelesOllama === 'function' ? await io.modelesOllama() : null
      const local = Array.isArray(installes) && installes.length > 0 && installes.indexOf(reg.localModel) < 0 ? installes[0] : reg.localModel
      // A model that labels cannot answer a prompt: it is asked its own way.
      if (io.lecteurLocal && await io.lecteurLocal.decides(local)) return await lireIci(local, texte, reg, base, regles, trace) || { sig: base, via: 'rules-fallback', trace }
      trace.model = 'local:' + local
      trace.request = { prompt: promptDecision(texte) }
      brut = await (io.ollama || ((m, p, d) => demanderOllama(ollamaBase(), m, p, d)))(local, promptDecision(texte), delai)
      if (brut !== null) via = 'local:' + local
    } else {
      // A decision model (Jev and the others) when the one set is one, or when none is set and Kybernos Cloud has some; else a language model.
      const decisions = typeof io.decideursDecision === 'function' ? io.decideursDecision() : []
      const dec = reg.deciderModel !== '' ? decisions.find((x) => x.cle === reg.deciderModel) : decisions[0]
      if (dec !== undefined) {
        trace.model = 'decision:' + dec.cle
        // What the decision model is sent, shown under « Details »: the request and the questions it answers, never a model name to push.
        const questions = (await lirePolitique()).questions || questionsDecision()
        trace.request = { model: dec.id, input: String(texte).slice(0, 4000), questions }
        const echec = {}
        let corps = await demanderDecision(io.demanderDecision, dec.id, texte, delai, questions, echec)
        let lecteur = dec
        // The decision model set was refused at once (its provider not accepted by the workspace, an unknown model…): Jev, the default one,
        // reads the request in its place, instead of the simple rules (owner, 2026-12-09: Liquid d1.3 Ultra answered 403 provider_not_accepted).
        const jev = decisions.find((x) => x.id === 'jev')
        if (corps === null && [400, 403, 404, 422].indexOf(echec.status) >= 0 && jev !== undefined && jev !== dec && now() - t0 < delai) {
          trace.repli = { from: dec.cle, status: echec.status, code: echec.code }
          corps = await demanderDecision(io.demanderDecision, jev.id, texte, Math.max(500, delai - (now() - t0)), questions)
          lecteur = jev
        } else if (corps === null) trace.echec = { status: echec.status, code: echec.code }
        trace.ms = Math.max(0, now() - t0)
        const o = corps === null ? null : lectureDecision(corps)
        trace.answer = corps === null ? null : { answers: corps.answers, usage: corps.usage }
        if (o === null) return { sig: base, via: 'rules-fallback', trace }
        const s = lectureSure(o, regles)
        return { sig: { ...base, field: s.field, level: s.level, style: s.style }, via: 'decision:' + lecteur.cle, trace }
      }
      const tous = typeof io.catalogueDecideurs === 'function' ? await io.catalogueDecideurs() : cat
      const choix = reg.deciderModel !== '' ? reg.deciderModel : ((decideursNuage(tous)[0] || {}).cle || '')
      if (choix !== '') {
        trace.model = 'cloud:' + choix
        trace.request = { prompt: promptDecision(texte) }
        brut = await demanderTexte(io.llm(), choix, promptDecision(texte), delai)
        if (brut !== null) via = 'cloud:' + choix
      }
    }
    trace.ms = Math.max(0, now() - t0)
    const o = brut === null ? null : jsonDansTexte(brut)
    trace.answer = o
    if (o === null && brut !== null) trace.raw = String(brut).slice(0, 2000)
    if (o === null) return { sig: base, via: brut === null ? 'rules-fallback' : 'rules-unreadable', trace }
    const s = lectureSure(o, regles)
    return { sig: { ...base, field: s.field, level: s.level, style: s.style }, via, trace }
  }

  // The same intersection applies to ranking and each identified teammate dispatch.
  async function agentCandidates (models, member) {
    if (!member || io.agentAccess === undefined) return models
    try {
      const policy = await io.agentAccess()
      const valid = value => typeof value === 'string' && value.trim() !== '' && !value.includes('/')
      const table = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
        [Object.prototype, null].includes(Object.getPrototypeOf(value))
      if (!table(policy) ||
          !table(policy.providers) || !table(policy.models)) return []
      const agent = valid(member.team) && valid(member.role) ? `${member.team}/${member.role}` : null
      // Missing entries inherit. An empty allowlist excludes every agent.
      const permits = (rules, key) => !Object.hasOwn(rules, key) ||
        (agent !== null && Array.isArray(rules[key]) && rules[key].includes(agent))
      return models.filter(model => {
        const key = model?.cle
        if (typeof key !== 'string') return false
        const slash = key.indexOf('/')
        return slash > 0 && slash < key.length - 1 && permits(policy.providers, key.slice(0, slash)) && permits(policy.models, key)
      })
    } catch { return [] }
  }

  /** The whole decision for one request: what was read, by whom, the pick and its chain. */
  async function decide (texte, opts = {}) {
    const reg = reglages()
    const pol = await lirePolitique()
    const permis = catalogueAutorise(await io.catalogue(), pol.allowed)
    if (pol.allowed !== null && !permis.applique) log('routing: the owner\'s list of models names none of this computer\'s, it is not applied')
    const refusees = await clesRefusees()
    const bas = new Set([...routesEnPanne(), ...refusees])
    // The providers of this list whose key was refused: « Why » names them.
    const sansCle = [...refusees].filter((r) => permis.cat.some((m) => m && typeof m.cle === 'string' && m.cle.indexOf(r + '/') === 0))
    const horsPanne = bas.size === 0 ? permis.cat : permis.cat.filter((m) => !(m && typeof m.cle === 'string' && bas.has(m.cle.slice(0, m.cle.indexOf('/')))))
    // Every model on a route that is down: the catalogue is kept as it is (no model at all would answer either).
    const texteCat = horsPanne.length > 0 ? horsPanne : permis.cat
    // A picture or a video: only the models the panel gives the « A » for creations, and the GPU's beside the catalogue's.
    const media = opts.media !== null && typeof opts.media === 'object' ? opts.media : null
    const candidates = media === null ? texteCat : texteCat.concat(media.extra || []).filter((m) => !m.media || !(media.among instanceof Set) || media.among.has(m.cle))
    const cat = await agentCandidates(candidates, opts.member)
    // The memory's notes (kybernos-memory): the #privacy rules this request falls under, and the #routing recipe of its field.
    let notes = { regles: [], recettes: [] }
    try { if (typeof io.notesMemoire === 'function') notes = io.notesMemoire() || notes } catch (e) { /* an unreadable memory changes nothing */ }
    const mem = reglesApplicables(texte, notes.regles, reg.privateList)
    const rulesOnly = opts.textOnly && (reg.primary !== '' || reg.machinesSeul || ['local', 'private'].includes(reg.mode))
    const offline = opts.sensible === true || opts.couvert?.length > 0 || (reg.decider === 'cloud' && (reg.machinesSeul || reg.zdrTout || reg.europe))
    const lu = opts.sig !== undefined ? { sig: opts.sig, via: 'person', trace: null } : await lire(texte, rulesOnly ? { ...reg, decider: 'rules' } : reg, cat, mem, offline)
    // A card layout can look like an image request. Keep the privacy signal, but require a text model.
    if (opts.textOnly && ['image', 'video'].includes(lu.sig.field)) lu.sig = { ...lu.sig, field: 'generic' }
    const recette = recetteApplicable(lu.sig.field, notes.recettes, opts.aide === true)
    // What an earlier message of this chat put under a rule stays under it: the next model reads that message too.
    const memChat = reglesDuChat(mem, notes.regles, opts.couvert)
    const sigChat = opts.sensible === true ? { ...lu.sig, sensible: true } : lu.sig
    const r = decider(sigChat, cat, { eligible: opts.eligible, memoire: memChat, recette, biais: opts.biais !== undefined ? opts.biais : reg.biais, vite: opts.biais !== undefined ? opts.biais : reg.vite, mode: opts.mode !== undefined ? opts.mode : reg.mode, budgetVide: opts.budgetVide === true, epingles: reg.pins, prive: reg.prive, zdrTout: reg.zdrTout, europe: reg.europe, gratuitSeul: reg.gratuitSeul, machinesSeul: reg.machinesSeul })
    return { sig: lu.sig, via: lu.via, trace: lu.trace, vue: vueDecision(lu.sig, r), r, cat, reg, sansCle, mem, memChat, privee: sigChat.sensible === true && reg.prive !== false }
  }

  // Whether the account's budget refuses paid calls right now, asked of kybernos-cloud at most once a minute (a refusal seen by a chat counts too).
  // A used-up quota routes a new chat among the free models: a paid pick would only lose the turn (recette 2026-12-12, I.14).
  let budget = { vide: null, at: -Infinity }
  // A route whose provider turns every call away whatever the model (the Kybernos Cloud gateway's own budget spent, seen on the owner's real
  // profile 2026-12-18: « Team budget exceeded. Current spend: $50.01, limit: $50.00 », a 400 on every kybernos/* model): new chats route
  // around it for ROUTE_BAS_MS, and a chat whose model failed so moves to another route, not to the next model of the same one.
  const ROUTE_BAS_MS = 10 * 60_000
  const ROUTE_BAS = /team budget exceeded|ai gateway budget|budgets? & spend|upstream_account_refused/i
  const routesBas = new Map()
  const routesEnPanne = () => { const t = now(); const out = new Set(); for (const [r, jusque] of routesBas) { if (jusque > t) out.add(r); else routesBas.delete(r) } return out }
  const BUDGET_TTL_MS = 60_000
  const budgetVide = async () => {
    if (now() - budget.at < BUDGET_TTL_MS) return budget.vide
    let v = null
    try {
      if (typeof io.budgetVide === 'function') {
        const r = await Promise.race([Promise.resolve(io.budgetVide()), new Promise((resolve) => setTimeout(() => resolve(null), 3000))])
        v = r === true ? true : (r === false ? false : null)
      }
    } catch (e) { v = null }
    budget = { vide: v, at: now() }
    return v
  }

  /** The filters a decision is taken under: the picker's chips, the mode. */
  const filtresDe = (reg) => ({ free: reg.gratuitSeul === true, local: reg.machinesSeul === true, zdr: reg.zdrTout === true, europe: reg.europe === true, mode: reg.mode, privateAll: reg.privateAll === true, ...(Array.isArray(reg.triangle) ? { triangle: reg.triangle.slice() } : {}) })
  /** How many models of the « A » list the decision weighed, and its quality bar. */
  const etendue = (d) => (d !== null && d !== undefined && d.vue !== null && typeof d.vue === 'object' ? { candidats: Array.isArray(d.vue.list) ? d.vue.list.length : null, bar: Number.isFinite(d.vue.bar) ? d.vue.bar : null } : {})

  const memoire = (id, patch) => {
    try {
      const d = io.decisions()
      const avant = d[id] || {}
      const at = now()
      // A decision (routed or not) also goes to the chat's turns, with the filters it was taken under: the « Why » pane shows them as they were.
      const decision = Object.prototype.hasOwnProperty.call(patch, 'routed')
      const p = decision && patch.filtres === undefined ? { ...patch, filtres: filtresDe(reglages()) } : patch
      d[id] = { ...avant, ...p, at }
      if (decision) d[id].tours = (Array.isArray(avant.tours) ? avant.tours : []).concat([tourDe(p, at)]).slice(-TOURS_MAX)
      const ids = Object.keys(d)
      if (ids.length > DECISIONS_MAX) ids.sort((a, b) => (d[a].at || 0) - (d[b].at || 0)).slice(0, ids.length - DECISIONS_MAX).forEach((k) => { delete d[k] })
      io.ecrireDecisions(d)
      return at
    } catch (e) { /* a lost note never breaks the chat */ }
    return null
  }
  /** The map of a decision, beside the decisions file (one file per chat: the pane reads it, the chat never does). */
  const garderCarte = (id, at, vue, pick, chain) => {
    try { if (at !== null && typeof io.ecrireCarte === 'function') { const c = carteDe(vue, pick, chain); if (c !== null) io.ecrireCarte(id, at, c) } } catch (e) { /* the pane shows no map */ }
  }
  /** A new question of a routed chat (Q1, Q2…): its first words (none when they hold private data) and, as the provider reports it, the
   *  tokens it took. Step 1 of the same message again (the switch to the routed model sends it once more) is not a new question. */
  const nouvelleQuestion = (id, messages, priveRegle, neuve = false, tour = undefined) => {
    try {
      const d = io.decisions()
      const r = d[id]
      // Only a chat Auto Mode gave a model: a request nothing could take (« local only » with no local model) has no cost to show.
      // A later message of such a chat counts whatever became of it (nothing may answer it, a model picked by hand): « Why » says that too.
      if (r === undefined || (!Number.isFinite(tour) && (r.routed !== true || typeof r.pick !== 'string' || r.pick === ''))) return
      // A demo chat (lot 6) has its recorded turns, one per question already: « Why » walks those.
      if (r.demo !== null && typeof r.demo === 'object') return
      const perso = (Array.isArray(messages) ? messages : []).filter((m) => m !== null && typeof m === 'object' && m.role === 'user' && !(m.source !== null && typeof m.source === 'object' && m.source.form === 'snapshot'))
      if (perso.length === 0) return
      const texte = texteDesMessages([perso[perso.length - 1]])
      const cle = empreinte(texte) + ':' + perso.length
      const qs = Array.isArray(r.questions) ? r.questions : []
      if (!neuve && qs.length > 0 && qs[qs.length - 1].cle === cle) return
      let prive = false
      try { prive = lireDemande(texte, { prives: priveRegle }).sensible === true || (Number.isFinite(tour) && r.sig !== null && typeof r.sig === 'object' && r.sig.sensible === true) } catch (e) { prive = true }
      // A call whose text is not kept (kybernos-call, « Call history »): none of its words here either.
      if ((globalThis[Symbol.for('kybernos.temporarySessions')]?.keep?.(id) ?? null) !== null) prive = true
      const court = texte.replace(/\s+/g, ' ').trim()
      const dernier = messagesDeLaPersonne(perso).at(-1)?.id // what the app calls this message: « Why » opened from it finds its question
      r.questions = qs.concat([{ at: now(), cle, ...(typeof dernier === 'string' && dernier !== '' ? { message: dernier } : {}), texte: prive ? null : (court.length > 80 ? court.slice(0, 79) + '…' : court), model: null, input: 0, cached: 0, output: 0, ...(Number.isFinite(tour) ? { tour } : {}) }]).slice(-QUESTIONS_MAX)
      io.ecrireDecisions(d)
    } catch (e) { /* a lost question never breaks the chat */ }
  }

  /** Move a first step to `pick`: select the model, send the same messages again for the next turn, and reject this step. An empty
   *  `enter` still opens a step (« Enter supplies the complete message batch appended after step/start »): on alpha.4 it ran a ghost
   *  turn with no user message, on the old model and with every tool (recette AR-01, 2026-12-08). `reject` opens no step, but it ends the
   *  driver: a message sent while it runs is never claimed (the turn ends « blocked » and the chat waits forever, measured on dev
   *  2026-12-08). So the messages are sent again once the agent is idle, which wakes a new turn on the picked model. */
  /** The messages Kaby sent again for the picked model: read already. */
  const renvoyes = new Set()
  const dejaLu = (messages) => { const p = messagesDeLaPersonne(messages); return p.length > 0 && p.every((m) => renvoyes.has(m.id)) }
  const basculer = (agent, payload, pick, effort) => {
    // Provider key pool: the logical pick runs on the slot of the key this chat is sticky to (unchanged when the provider has no pool).
    const actuel = slotPick(io.clePool, pick, agent && agent.id)
    const coupe = actuel.indexOf('/')
    agent.model.select({ provider: actuel.slice(0, coupe), model: actuel.slice(coupe + 1), ...(typeof effort === 'string' ? { reasoningEffort: effort } : {}) })
    const renvoyer = () => {
      const miens = (Array.isArray(payload.messages) ? payload.messages : []).filter((m) => m !== null && typeof m === 'object' && !(m.source !== null && typeof m.source === 'object' && m.source.form === 'snapshot')).map((m) => ({ ...m, id: randomUUID() }))
      for (const m of miens) { renvoyes.add(m.id); if (renvoyes.size > 500) renvoyes.delete(renvoyes.values().next().value) }
      // What the person wrote meanwhile comes after this message, not before.
      const file = agent.inbox !== null && typeof agent.inbox === 'object' && typeof agent.inbox.remove === 'function' && Array.isArray(agent.inbox.nextTurn) ? agent.inbox.nextTurn.slice() : []
      const apres = file.filter((m) => agent.inbox.remove(m.id) === true)
      // A turn takes one queued message and everything steered into it: what came with the message goes back with it.
      miens.slice(0, -1).forEach((m) => agent.send(m, 'next-step', false))
      if (miens.length > 0) agent.send(miens[miens.length - 1], 'next-turn', apres.length === 0)
      apres.forEach((m, i) => agent.send(m, 'next-turn', i === apres.length - 1))
    }
    if (typeof agent.whenIdle !== 'function') { renvoyer(); return { kind: 'enter', messages: [] } }
    agent.whenIdle().then(renvoyer, (e) => log('routing: the message could not be sent again: ' + String(e && e.message ? e.message : e)))
    return { kind: 'reject' }
  }
  /** The reasoning effort for a style, among those the model offers (never one it refuses): direct → off (or the lowest),
   *  thinking → high (or the highest), agent → none named (the model's default). Undefined when the model has no reasoning control. */
  const effortPour = async (pick, style) => {
    if (style !== 'direct' && style !== 'thinking') return undefined
    try {
      const llm = io.llm()
      if (llm === null || llm === undefined || typeof llm.resolveModelInfo !== 'function') return undefined
      const coupe = pick.indexOf('/')
      const info = await llm.resolveModelInfo(pick.slice(0, coupe), pick.slice(coupe + 1))
      return effortDuStyle(style, info && info.reasoning ? info.reasoning.efforts.map((e) => e.id) : [])
    } catch (e) { return undefined }
  }
  /** Whether two efforts are the same level on this model: none named is the model's default. */
  const memeEffort = async (pick, a, b) => {
    if (a === b) return true
    if (a !== null && b !== null) return false
    try { const coupe = pick.indexOf('/'); const info = await io.llm().resolveModelInfo(pick.slice(0, coupe), pick.slice(coupe + 1)); return info.reasoning.defaultEffort === (a ?? b) } catch (e) { return false }
  }
  /** The chain less the models the engine cannot reach: a route a list still names after its provider was removed (« no adapter registered
   *  for provider ») fails the whole turn when switched to (owner, 2026-12-08). Asked of the engine itself; when it cannot be asked the
   *  chain stays as it is. Never empty when the chain was not: nothing reachable keeps the session's model (pick null). */
  const joignables = async (chain) => {
    const toutes = Array.isArray(chain) ? chain.filter((c) => typeof c === 'string' && c.indexOf('/') > 0) : []
    // A provider whose key was refused is not a pick either when a list or a pinned model names it, unless nothing else is left.
    const refusees = await clesRefusees()
    const avecCle = refusees.size === 0 ? toutes : toutes.filter((c) => !refusees.has(c.slice(0, c.indexOf('/'))))
    const liste = avecCle.length > 0 ? avecCle : toutes
    let llm = null
    try { llm = io.llm() } catch (e) { llm = null }
    if (llm === null || llm === undefined || typeof llm.resolveModelInfo !== 'function') return liste
    const out = []
    for (const c of liste) {
      const coupe = c.indexOf('/')
      try { await llm.resolveModelInfo(c.slice(0, coupe), c.slice(coupe + 1)); out.push(c) } catch (e) { /* not reachable from this engine */ }
    }
    return out
  }
  /** The routes whose key was refused (cles.mjs); none when it cannot be read. */
  async function clesRefusees () { try { return typeof io.clesRefusees === 'function' ? await io.clesRefusees() : new Set() } catch (e) { return new Set() } }
  const NOT_A_MEMBER = Symbol('not a team member')
  const estMembre = (agent) => {
    try { const h = agent.session.header; return h !== null && typeof h === 'object' && (h.origin === 'subagent' || (typeof h.delegationDepth === 'number' && h.delegationDepth > 0)) } catch (e) { return false }
  }

  /** A teammate of an Agent Team whose Model page says « AI Routing »: its role's prompt and its task are read like a request, and
   *  the teammate starts on the pick; its fallbacks are the routing's next models, as for Kaby. Any doubt keeps the Lead's choice.
   *  Returns NOT_A_MEMBER when the child is no teammate of such a team: it is then a plain delegation, handled as before. */
  async function onPreStepMembre (payload, next, agent, id) {
    const reg = reglages()
    if (Object.keys(reg.teams).length === 0 || typeof io.nomDuMembre !== 'function' || typeof io.roleDeLEquipe !== 'function') return NOT_A_MEMBER
    if (enCours.has(id) || io.decisions()[id] !== undefined) return next()
    if (agent.model === null || agent.model === undefined || typeof agent.model.select !== 'function' || typeof agent.send !== 'function') return NOT_A_MEMBER
    enCours.set(id, true)
    try {
      const nom = await io.nomDuMembre(agent)
      const m = membreDuNom(nom, reg.teams, (t) => { const r = io.roleDeLEquipe(t, null); return r === null ? [] : r.ids })
      if (m === null || !roleRoute(reg.teams[m.team], m.role)) return NOT_A_MEMBER
      const role = io.roleDeLEquipe(m.team, m.role)
      if (role === null || (role.modality !== null && role.modality !== undefined && role.modality !== 'text')) { memoire(id, { routed: false, cause: 'role', team: m.team, role: m.role }); return next() }
      const texte = [role.prompt || '', texteDesMessages(payload.messages)].filter((x) => x !== '').join('\n\n').slice(0, 4000)
      if (texte === '') return next()
      const d = await decide(texte, { biais: reg.teams[m.team].biais, aide: true, member: verifiedRole(id) })
      const sel = payload.modelSelection
      const from = sel !== null && sel !== undefined ? sel.provider + '/' + sel.model : null
      const chaineM = d.vue.pick === null ? [] : await joignables(d.vue.chain && d.vue.chain.length > 0 ? d.vue.chain : [d.vue.pick])
      const pickM = chaineM.length > 0 ? chaineM[0] : null
      if (d.sig.field === 'image' || d.sig.field === 'video' || pickM === null) { memoire(id, { routed: false, cause: pickM === null && d.sig.field !== 'image' && d.sig.field !== 'video' ? 'none' : 'media', team: m.team, role: m.role, sig: d.sig, via: d.via, from }); return next() }
      memoire(id, { routed: true, team: m.team, role: m.role, sig: d.sig, via: d.via, pick: pickM, chain: chaineM, raison: d.vue.raison, pourquoi: pourquoiChoix(d.vue, pickM), notice: null, from, ...etendue(d), ...(d.r.recette ? { recette: d.r.recette } : {}), ...(d.r.memoire ? { memoire: d.r.memoire } : {}) })
      if (d.r.recette && pickM === d.vue.pick) recetteUtilisee(d.r.recette)
      log('routing: teammate ' + m.team + '/' + m.role + ' (' + id + ') → ' + pickM + ' (' + d.sig.field + '/' + d.sig.level + ', ' + d.via + ')')
      if (pickM === from) return next()
      return basculer(agent, payload, pickM)
    } finally { enCours.delete(id) }
  }

  /** The model the parent chat runs on, as its agent says (`provider/model`), or null when it cannot be read. */
  const modeleDuParent = (agent) => {
    try {
      const h = agent.session.header
      const parent = h !== null && typeof h === 'object' && typeof h.parentSession === 'string' ? h.parentSession : ''
      const pa = parent !== '' && agent.ctx && agent.ctx.agents && typeof agent.ctx.agents.get === 'function' ? agent.ctx.agents.get(parent) : undefined
      const pm = pa && pa.model && typeof pa.model.current === 'function' ? pa.model.current() : null
      return pm !== null && pm !== undefined && typeof pm.provider === 'string' ? pm.provider + '/' + pm.model : null
    } catch (e) { return null }
  }
  /** Is this child (a subagent, a team member) a task Auto Mode routes? Only when it runs on the model its parent gave it (a route a team's role
   *  or the Lead named on purpose is kept), and when its parent chat is on Auto Mode or « Tasks » says Auto Mode. */
  const tacheAuto = (agent, payload) => {
    try {
      const reg = reglages()
      if (reg.auto !== true) return false
      const h = agent.session.header
      const parent = h !== null && typeof h === 'object' && typeof h.parentSession === 'string' ? h.parentSession : ''
      if (!parent || payload.signal?.aborted || io.sessionOff(agent.id)) return false
      // History alone cannot establish inheritance after a manual switch or a detached parent.
      const pc = modeleDuParent(agent)
      const sel = payload.modelSelection
      const live = agent.model.current()
      if (!sel || !live || pc !== sel.provider + '/' + sel.model || pc !== live.provider + '/' + live.model || live.reasoningEffort !== sel.reasoningEffort) return false
      if (reg.taches === 'auto') return true
      const dp = io.decisions()[parent]
      return dp?.routed === true && dp.pick === pc && !io.sessionOff(parent)
    } catch (e) { return false }
  }

  /** A task routed by Auto Mode (lot 5): its messages read like a request, with the « A » list, the chips, the memory's #privacy rules and the
   *  helpers' side of a #routing recipe. Any doubt keeps the model it was given. */
  async function onPreStepTache (payload, next, agent, id) {
    if (enCours.has(id) || io.decisions()[id] !== undefined) return next()
    if (agent.model === null || agent.model === undefined || typeof agent.model.select !== 'function' || typeof agent.send !== 'function') { memoire(id, { routed: false, cause: 'delegation' }); return next() }
    const texte = texteDesMessages(payload.messages)
    if (texte === '') { memoire(id, { routed: false, cause: 'delegation' }); return next() }
    enCours.set(id, true)
    try {
      const reg = reglages()
      const vide = reg.mode === 'local' || reg.mode === 'private' ? null : await budgetVide()
      if (!tacheAuto(agent, payload)) return next()
      const d = await decide(texte, { aide: true, member: verifiedRole(id), ...(vide === true ? { budgetVide: true } : {}) })
      const sel = payload.modelSelection
      const from = sel !== null && sel !== undefined ? sel.provider + '/' + sel.model : null
      const chaine = d.vue.pick === null ? [] : await joignables(d.vue.chain && d.vue.chain.length > 0 ? d.vue.chain : [d.vue.pick])
      const pick = chaine.length > 0 ? chaine[0] : null
      if (!tacheAuto(agent, payload)) return next()
      if (d.sig.field === 'image' || d.sig.field === 'video' || pick === null) { memoire(id, { routed: false, cause: pick === null && d.sig.field !== 'image' && d.sig.field !== 'video' ? 'none' : 'media', task: true, sig: d.sig, via: d.via, from, ...(d.r.memoire ? { memoire: d.r.memoire } : {}), raison: d.vue.raison }); return next() }
      const atTache = memoire(id, { routed: true, task: true, sig: d.sig, via: d.via, pick, chain: chaine, raison: d.vue.raison, pourquoi: pourquoiChoix(d.vue, pick), notice: null, from, ...etendue(d), ...(d.r.recette ? { recette: d.r.recette } : {}), ...(d.r.memoire ? { memoire: d.r.memoire } : {}) })
      garderCarte(id, atTache, d.vue, pick, chaine)
      nouvelleQuestion(id, payload.messages, reg.privateList)
      if (d.r.recette && pick === d.vue.pick) recetteUtilisee(d.r.recette)
      log('routing: task ' + id + ' → ' + pick + ' (' + d.sig.field + '/' + d.sig.level + ', ' + d.via + ')')
      if (pick === from) return next()
      return basculer(agent, payload, pick)
    } finally { enCours.delete(id) }
  }

  const { begin: strategyFor, context: workContext, location: workLocation, admitted, status, clearStatus, finish, workDenial, inheritHome, watchStart, confirmStart } = workStrategies(text => {
    const r = reglages()
    return r.privateAll || r.machinesSeul || r.zdrTout || r.europe || r.gratuitSeul || ['local', 'private', 'free'].includes(r.mode) ||
      (!!text && (lireDemande(text, { prives: r.privateList }).sensible || !!reglesApplicables(text, io.notesMemoire?.()?.regles, r.privateList)))
  }, () => reglages().complexReviewer === 'claude-local/claude-opus-5-6')
  /** `agent/pre-step`: keep work advice independent of permission to select a model. */
  async function onPreStep (payload, next) {
    const child = payload?.agent
    io.observeDelegation?.(child)
    if (estMembre(child)) {
      const id = child.session.header.parentSession
      const parent = agentsVus.get(id)?.deref()
      inheritHome(child, id && parent?.session?.id === id && parent !== child ? parent : null, payload.turn)
    }
    clearStatus(payload?.agent)
    const decision = await prepareStep(payload, next)
    admitted(payload?.agent, decision, payload?.turn, payload?.signal)
    return decision
  }
  async function prepareStep (payload, next) {
    let agent = null
    try {
      agent = payload !== null && typeof payload === 'object' ? payload.agent : null
      const id = agent !== null && agent !== undefined && typeof agent.id === 'string' ? agent.id : ''
      voir(agent)
      if (id === '') return next()
      // Provider key pool (kybernos-models/key-pool.mjs): a chat on a pooled provider is moved to the slot of its sticky key, so
      // manual chats and Auto chats both use the pool. Auto reasons in logical routes: a sibling provider in the step's selection
      // is read as its logical provider from here on.
      try {
        const liveNow = agent.model && typeof agent.model.current === 'function' ? agent.model.current() : null
        const moved = modelePool(io.clePool, liveNow, id)
        if (moved !== null && typeof agent.model.select === 'function') agent.model.select({ provider: moved.provider, model: moved.model })
        if (payload.modelSelection && typeof payload.modelSelection.provider === 'string' && isSiblingRoute(payload.modelSelection.provider)) {
          payload.modelSelection = { ...payload.modelSelection, provider: logicalRoute(payload.modelSelection.provider) }
        }
      } catch (e) { log('routing: provider key pool remap failed: ' + String(e && e.message ? e.message : e)) }
      if (payload.step !== 1 && (estMembre(agent) || !messagesDeLaPersonne(payload.messages).some(m => m.source?.form !== 'snapshot'))) return next()
      if (estMembre(agent)) {
        const r = await onPreStepMembre(payload, next, agent, id)
        if (r !== NOT_A_MEMBER) return r
        // Level 2 (lot 5): a task of a chat on Auto Mode, or of any chat when « Tasks » says Auto Mode, is routed like a request.
        if (tacheAuto(agent, payload)) return onPreStepTache(payload, next, agent, id)
        // A plain delegation (a subagent the chat spawned) keeps the model it was given: the chat's own choice holds for its
        // children. Routing it on the first step put five free-model subagents on a paid model and spent the 5 h budget (owner, 2026-12-09).
        // Started on another model than its chat's (the chat named it, or a preset): the record says that, not « Same as main chat » (R23-84).
        if (io.decisions()[id] === undefined) {
          const sien = payload.modelSelection ? payload.modelSelection.provider + '/' + payload.modelSelection.model : null
          const parentModel = modeleDuParent(agent)
          memoire(id, sien !== null && parentModel !== null && sien !== parentModel ? { routed: false, cause: 'given', from: sien, parentModel } : { routed: false, cause: 'delegation' })
        }
        return next()
      }
      // The armed demo (lot 6): this new chat plays it, whatever Auto Mode says. It calls no model and is never routed.
      // « Auto Mode » confirmed in the picker leaves a note on the empty chat (reprendre): no decision yet, so still a new chat.
      const dejaLa = io.decisions()[id]
      if (payload.step === 1 && (dejaLa === undefined || (dejaLa.routed === undefined && dejaLa.demo === undefined))) {
        const demo = demoPourPremierMessage(texteDesMessages(payload.messages))
        if (demo !== null) { memoire(id, { demo, adopter: undefined }); log('routing: ' + id + ' plays the demo ' + demo.scenario); return next() }
      }
      const reg = reglages()
      if (enCours.has(id)) return next()
      const rec = io.decisions()[id]
      if (rec?.demo || dejaLu(payload.messages)) {
        if (payload.step === 1 && reg.auto && !io.sessionOff(id)) nouvelleQuestion(id, payload.messages, reg.privateList)
        return next()
      }
      const requests = messagesDeLaPersonne(payload.messages).filter(m => m.source?.form !== 'snapshot')
      const human = requests.filter(m => !m.source?.kind || m.source.kind === 'user' || m.source.kind === 'connector')
      const text = texteDesMessages(human)
      let strategy
      try {
        if (payload.step === 1 || human.length) strategy = strategyFor(agent, human, text, texteDesMessages(human.filter(m => m.source?.kind === 'user')), payload.turn)
      } catch { /* A missing prompt service must not affect model routing. */ }
      if (strategy?.duplicate) { await strategy.ready; return next() }
      const advise = async (decision) => {
        if (!strategy) return
        const ready = (async () => {
          const result = decision || await lire(text, reg, [], null, true)
          if (!payload.signal?.aborted) strategy.publish(result.memChat || result.privee || rec?.sensible ? { ...result.sig, sensible: true } : result.sig)
        })().catch(() => {})
        strategy.wait(ready)
        await ready
      }
      const manual = async () => { await advise(); return next() }
      if (payload.step !== 1) return manual()
      if (!requests.length) return next()
      if (reg.auto !== true || io.sessionOff(id)) { aLaMain(id, payload, rec, reg); return manual() }
      // A worker picked in the Composer for this chat (Codex, Claude Code…) keeps the chat's model: routing would select a
      // model, and that model/selection event clears the worker binding (kybernos-workers), so the lead model answered
      // alone instead of delegating (measured 2026-12-15, session afdb6401…, "tu es quel modèle ?" by muse-ember-1.1).
      try {
        const w = typeof io.workerActif === 'function' ? io.workerActif() : null
        if (w !== null && typeof w === 'object' && typeof w.workerId === 'string' && w.workerId !== '') {
          const wSid = typeof w.sessionId === 'string' ? w.sessionId : ''
          if (wSid === '' || wSid === id) { log('routing: ' + id + ' keeps its model: Composer worker ' + w.workerId); return manual() }
        }
      } catch (e) { /* a missing worker state never blocks the routing */ }
      if (agent.session === null || agent.session === undefined || typeof agent.session.requestHeader !== 'function') return manual()
      if (agent.model === null || agent.model === undefined || typeof agent.model.select !== 'function' || typeof agent.send !== 'function') return manual()
      const sel = payload.modelSelection
      const def = io.defaut()
      if ((rec !== undefined && rec.routed !== undefined) || agent.session.requestHeader() !== undefined) return await onPreStepSuite(payload, next, agent, id, rec, reg, sel, def, advise)
      // A model the person (or a delegation) chose is never replaced.
      if (sel === null || sel === undefined || ((rec === undefined || rec.adopter !== true) && (def === null || sel.provider !== def.provider || sel.model !== def.model))) { memoire(id, { routed: false, cause: 'chosen' }); return manual() }
      const texte = texteDesMessages(requests)
      if (texte === '') return next()
      enCours.set(id, true)
      let d = null
      // Fixed routes need only local work advice, not a ranked catalogue.
      const lecture = reg.primary === '' || reg.fallback === 'auto'
      let vide = null
      try {
        if (lecture) {
          vide = reg.mode === 'local' || reg.mode === 'private' ? null : await budgetVide()
          d = await decide(texte, vide === true ? { budgetVide: true } : {})
        }
        await advise(d)
      } finally { enCours.delete(id) }
      // A picture or a video is made by Kaby's creation tools from the chat's own model: the chat model is not swapped for a creation model.
      if (d !== null && (d.sig.field === 'image' || d.sig.field === 'video')) { memoire(id, { routed: false, cause: 'media', sig: d.sig, via: d.via, from: sel.provider + '/' + sel.model, suggested: d.vue.pick, pourquoi: d.vue.pick === null ? null : pourquoiChoix(d.vue, d.vue.pick), ...sousRegles(d) }); return next() }
      const voulu = chaineAvecChoix(reg, d === null ? null : d.vue)
      const chain = voulu.pick === null ? voulu.chain : await joignables(voulu.chain && voulu.chain.length > 0 ? voulu.chain : [voulu.pick])
      const pick = voulu.pick === null || chain.length === 0 ? null : chain[0]
      if (d !== null && d.r.recette && pick !== null && pick === d.vue.pick && reg.primary === '') recetteUtilisee(d.r.recette)
      // How to answer (Jev's third question): a plain reply without thinking, thinking on, or the default effort for an agent turn.
      const effort = pick === null || d === null ? undefined : await effortPour(pick, d.sig.style)
      const atTour = memoire(id, { routed: true, adopter: undefined, ...(d !== null && d.sansCle.length > 0 ? { sansCle: d.sansCle } : {}), ...(vide === true ? { budget: 'used_up' } : {}), ...(d !== null && d.r.recette ? { recette: d.r.recette } : {}), ...(d !== null && d.r.memoire ? { memoire: d.r.memoire } : {}), sig: d === null ? null : d.sig, via: d === null ? 'fixed' : d.via, pick, chain, raison: reg.primary !== '' ? 'fixed' : (d === null ? null : d.vue.raison), pourquoi: d === null || pick === null || reg.primary !== '' ? null : pourquoiChoix(d.vue, pick), notice: null, from: sel.provider + '/' + sel.model, effort: effort ?? (pick === null || pick === sel.provider + '/' + sel.model ? sel.reasoningEffort ?? null : null), styleEffort: d === null ? null : d.sig.style, ...(d === null ? {} : sousRegles(d)), ...(d === null ? {} : etendue(d)) })
      if (d !== null && pick !== null) garderCarte(id, atTour, d.vue, pick, chain)
      if (pick !== null) nouvelleQuestion(id, payload.messages, reg.privateList, false, atTour)
      if (pick === null || (pick === sel.provider + '/' + sel.model && (effort === undefined || effort === sel.reasoningEffort))) return next()
      log('routing: ' + id + ' → ' + pick + (effort !== undefined ? ' [' + effort + ']' : '') + (d === null ? ' (fixed)' : ' (' + d.sig.field + '/' + d.sig.level + '/' + d.sig.style + ', ' + d.via + ')'))
      return basculer(agent, payload, pick, effort)
    } catch (e) {
      log('routing: pre-step failed, the chat keeps its model: ' + String(e && e.message ? e.message : e))
      return next()
    }
  }

  /** The rules on private data this chat is under from now on. */
  const sousRegles = (d) => ({ couvert: d.memChat === null ? [] : d.memChat.notes, sensible: d.privee })
  /** A message answered by a model picked by hand in a chat Auto Mode answered before: a question of its own, so « Why » neither shows the last
   *  decision under it nor adds its cost to the question before. False when the chat has no question yet (nothing is kept). */
  const aLaMain = (id, payload, rec, reg) => {
    if (rec === undefined || rec === null || rec.demo || !Array.isArray(rec.questions) || rec.questions.length === 0 || messagesDeLaPersonne(payload.messages).length === 0) return false
    const sel = payload.modelSelection
    const from = sel !== null && sel !== undefined ? sel.provider + '/' + sel.model : null
    const dernier = Array.isArray(rec.tours) ? rec.tours[rec.tours.length - 1] : undefined
    const at = rec.cause === 'chosen' && dernier !== undefined && dernier.from === from ? dernier.at : memoire(id, { routed: false, cause: 'chosen', from })
    nouvelleQuestion(id, payload.messages, reg.privateList, true, at)
    return true
  }
  /** Where a chat goes when its route is down and no scored model is left: a model it came from, else the default one. Null: it stays. */
  const modeleDeSecours = async (courant, ancien, def, d) => {
    const route = (c) => c.slice(0, c.indexOf('/'))
    const bas = new Set([...routesEnPanne(), ...(await clesRefusees())])
    if (!bas.has(route(courant))) return null
    const avant = (Array.isArray(ancien.tours) ? ancien.tours : []).map((t) => t && t.from).concat(def === null ? [] : [def.provider + '/' + def.model])
    const permis = (c) => { if (d.memChat === null && !d.privee) return true; const m = d.cat.find((x) => x && x.cle === c); return m !== undefined && conforme(m, d.memChat) && (!d.privee || m.local === true || m.zdr === true) }
    const ok = await joignables(io.sains([...new Set(avant)].filter((c) => typeof c === 'string' && c.indexOf('/') > 0 && c !== courant && !bas.has(route(c)) && permis(c))))
    return ok.length > 0 ? ok[0] : null
  }
  /** A message of a chat that already has a model: read again, then moved up, moved away or kept (routing.mjs, `suiteDuChat`). A model
   *  picked by hand since Auto Mode's last choice is never replaced, until the person turns Auto Mode on again for the chat. */
  async function onPreStepSuite (payload, next, agent, id, rec, reg, sel, def, advise) {
    const perso = messagesDeLaPersonne(payload.messages)
    const texte = texteDesMessages(perso)
    // A job's notice or a goal's round is no request of the person; a picture alone says nothing to read.
    if (perso.length === 0) return next()
    const ancien = rec !== undefined && rec !== null ? rec : {}
    if (sel === null || sel === undefined || ancien.cause === 'delegation' || ancien.cause === 'given') return next()
    const courant = logicalRoute(sel.provider) + '/' + sel.model
    const effortIci = sel.reasoningEffort ?? null
    const reprise = ancien.adopter === true
    if (!reprise) {
      if (ancien.cause === 'chosen') { aLaMain(id, payload, rec, reg); await advise(); return next() }
      const attendu = typeof ancien.pick === 'string' ? ancien.pick : (typeof ancien.from === 'string' ? ancien.from : (def === null ? null : def.provider + '/' + def.model))
      if (courant !== attendu) { if (!aLaMain(id, payload, rec, reg)) memoire(id, { routed: false, cause: 'chosen', from: courant }); await advise(); return next() }
    }
    if (texte === '') { nouvelleQuestion(id, payload.messages, reg.privateList, true); return next() }
    const fixe = reg.primary !== ''
    const couvert = [...new Set([].concat(Array.isArray(ancien.couvert) ? ancien.couvert : [], Array.isArray(ancien.memoire) ? ancien.memoire : [], ancien.prive && Array.isArray(ancien.prive.notes) ? ancien.prive.notes : []))]
    enCours.set(id, true)
    let d = null
    let vide = null
    try {
      if (!fixe || reg.fallback === 'auto') {
        vide = reg.mode === 'local' || reg.mode === 'private' ? null : await budgetVide()
        d = await decide(texte, { couvert, sensible: ancien.sensible === true, ...(vide === true ? { budgetVide: true } : {}) })
      }
      await advise(d)
    } finally { enCours.delete(id) }
    if (d === null) { nouvelleQuestion(id, payload.messages, reg.privateList, true); return next() }
    const commun = { adopter: undefined, retour: undefined, cause: undefined, suggested: undefined, tried: [], notice: null, sig: d.sig, via: d.via, from: courant, ...sousRegles(d), sansCle: d.sansCle.length > 0 ? d.sansCle : undefined, budget: vide === true ? 'used_up' : undefined, memoire: d.mem !== null ? d.mem.notes : undefined, recette: undefined, priveAvant: d.mem === null && d.sig.sensible !== true && (d.memChat !== null || d.privee) ? true : undefined }
    const media = d.sig.field === 'image' || d.sig.field === 'video'
    const recent = (Array.isArray(ancien.questions) ? ancien.questions : []).filter((q) => q !== null && typeof q === 'object' && typeof q.model === 'string' && Number.isFinite(q.fin) && now() - q.fin < CACHE_CHAUD_MS).reverse()
    const muets = new Set([...new Set(recent.map((q) => q.model))].filter((c) => sansCache(io.decisions(), c)))
    const fiche = d.cat.find((m) => m && m.cle === courant)
    const interdit = (d.memChat !== null || d.privee) && !(fiche !== undefined && conforme(fiche, d.memChat) && (!d.privee || fiche.local === true || fiche.zdr === true))
    let s = { pick: courant, suite: media ? 'media' : 'fixed' }
    // A picture is made by the creation tools from the chat's own model, unless that model may not read this chat.
    if (!media && !fixe) s = suiteDuChat({ vue: d.vue, courant, chaud: recent.some((q) => q.model === courant) && !muets.has(courant), muet: muets.has(courant), avant: ancien.sig || null, deja: [...new Set(recent.map((q) => q.model))].filter((c) => !muets.has(c)), prive: interdit, sansNote: d.r.sansNote !== undefined && d.r.sansNote.indexOf(courant) >= 0 })
    else if (media && !fixe && interdit) {
      const parole = await decide(texte, { sig: { ...d.sig, field: 'generic' }, couvert, sensible: d.privee })
      d = { ...parole, sig: d.sig, via: d.via, mem: d.mem, memChat: d.memChat, privee: d.privee }
      s = { pick: d.vue.pick, suite: d.vue.pick === null ? 'none' : 'privacy' }
    }
    const rien = (raison) => nouvelleQuestion(id, payload.messages, reg.privateList, true, memoire(id, { ...commun, routed: true, suite: 'none', pick: null, chain: [], raison, pourquoi: null, effort: effortIci, ...etendue(d) }))
    if (s.pick === null) {
      rien(d.vue.raison)
      // Nothing scored can answer and the chat stands on a route that turns every call away: it goes back to a model it had, or to the
      // default one, rather than failing at every message. Never when a filter or a privacy rule is what left nothing.
      const secours = d.vue.raison === 'aucun' && !interdit && !media ? await modeleDeSecours(courant, ancien, def, d) : null
      if (secours === null) return next()
      memoire(id, { pick: secours, suite: 'stuck' })
      log('routing: ' + id + ' ' + courant + ' → ' + secours + ' (its route is down, nothing else is scored)')
      return basculer(agent, payload, secours)
    }
    const suivants = (Array.isArray(d.vue.chain) && !media ? d.vue.chain : (media && s.suite === 'privacy' ? d.vue.chain : [])).filter((c) => c !== s.pick)
    let chain = [s.pick].concat(suivants)
    let pick = s.pick
    if (pick !== courant) {
      // A model paused after a failure is not moved to while another one can answer.
      const sains = io.sains(chain)
      chain = await joignables(sains.length > 0 ? sains : chain)
      pick = chain.length > 0 ? chain[0] : courant
      if (pick === courant && interdit) pick = null
    }
    if (pick === null) { rien(d.memChat !== null ? 'memoire-aucun' : 'prive-aucun'); return next() }
    const bouge = pick !== courant
    if (!bouge && fixe) chain = chaineAvecChoix({ ...reg, primary: courant }, d.vue).chain
    // The effort follows the model when it changes; on the same model it only goes up (a change would cost the cache). One the person set stays.
    const effortMain = !reprise && ancien.effort !== undefined && ancien.effort !== effortIci
    let effort = effortIci
    let styleEffort = ancien.styleEffort ?? (ancien.sig ? ancien.sig.style : null)
    let suite = pick === s.pick || bouge ? s.suite : 'stuck'
    if (bouge || (!media && !effortMain && plusDeReflexion(styleEffort, d.sig.style))) {
      effort = (await effortPour(pick, d.sig.style)) ?? null
      styleEffort = d.sig.style
      if (!bouge && await memeEffort(pick, effort, effortIci)) effort = effortIci
      if (!bouge && effort !== effortIci) suite = 'effort'
    }
    const change = bouge || effort !== effortIci
    const recette = bouge && d.r.recette && pick === d.vue.pick ? d.r.recette : undefined
    if (recette !== undefined) recetteUtilisee(recette)
    const lus = recent.find((q) => q.model === pick)
    const at = memoire(id, { ...commun, routed: true, suite, pick, chain: chain.slice(0, 8), raison: fixe ? 'fixed' : d.vue.raison, pourquoi: media || fixe ? null : pourquoiChoix(d.vue, pick), recette, effort: effortMain && !bouge ? ancien.effort : effort, styleEffort, ...(bouge && s.retour === pick ? { retour: { model: pick, ...(lus && lus.input > 0 ? { tokens: lus.input } : {}) } } : {}), ...etendue(d) })
    if (!media) garderCarte(id, at, d.vue, pick, chain)
    nouvelleQuestion(id, payload.messages, reg.privateList, true, at)
    log('routing: ' + id + ' ' + (change ? courant + ' → ' + pick + (effort !== null ? ' [' + effort + ']' : '') : 'keeps ' + courant) + ' (' + suite + ', ' + d.sig.field + '/' + d.sig.level + '/' + d.sig.style + ', ' + d.via + ')')
    return change ? basculer(agent, payload, pick, effort ?? undefined) : next()
  }
  /** The person turned Auto Mode on again for this chat: whatever model it is on, Auto Mode takes it from there at the next message. */
  const reprendre = (id) => {
    try { const d = io.decisions(); if (typeof id !== 'string' || id === '') return; d[id] = { ...(d[id] || {}), adopter: true, at: now() }; io.ecrireDecisions(d) } catch (e) { /* the chat stays as it was */ }
  }

  const IMMEDIATE = ['AUTH', CODE_CLE, 'UNKNOWN_MODEL', 'INVALID_MODEL', 'NO_ADAPTER', 'MODEL_GONE', CODE_INDISPONIBLE]
  /** The engine holds a route but nothing signs it in: no retry helps, and nothing was sent. */
  const NON_BRANCHE = /provider is not configured/i
  /** The account's own budget refused the call: another model of the route may cost less, a retry never helps. */
  const COMPTE = /budget_held|budget for the last|insufficient_quota/i
  /** Failures in a row of one model in one chat (a call with tools: the chat's own turn), forgotten after two minutes or at its first answer. */
  const pannes = new Map()
  const encoreEnPanne = (options, route) => {
    const id = typeof options.sessionId === 'string' && Array.isArray(options.tools) && options.tools.length > 0 ? options.sessionId : ''
    if (id === '') return 0
    const de = route + '/' + options.model
    const p = pannes.get(id)
    const n = p !== undefined && p.de === de && now() - p.at < 120_000 ? p.n + 1 : 1
    pannes.delete(id); pannes.set(id, { de, n, at: now() })
    if (pannes.size > 200) pannes.delete(pannes.keys().next().value)
    return n
  }
  const TRANSIENT = ['RATE_LIMIT', 'QUOTA', 'PROVIDER_QUOTA', 'OVERLOADED', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'NETWORK']

  /** `agent/request-error`: a routed chat whose model failed moves to the next model of its chain, from the next message. */
  async function onRequestError (payload, next) {
    const agent = payload !== null && typeof payload === 'object' ? payload.agent : null
    const id = agent !== null && agent !== undefined && typeof agent.id === 'string' ? agent.id : ''
    const code = payload !== null && typeof payload === 'object' && payload.failure !== null && payload.failure !== undefined && typeof payload.failure.code === 'string' ? payload.failure.code : 'UNKNOWN'
    let rec
    try {
      rec = id === '' ? undefined : io.decisions()[id]
      if (rec === undefined || rec.routed !== true || (payload.signal && payload.signal.aborted === true)) return next()
      const m0 = payload.failure && typeof payload.failure.message === 'string' ? payload.failure.message : ''
      if (IMMEDIATE.indexOf(code) < 0 && TRANSIENT.indexOf(code) < 0 && !ROUTE_BAS.test(m0) && !NON_BRANCHE.test(m0)) return next()
    } catch (e) { return next() }
    const downstream = await next()
    if (downstream !== undefined && downstream !== null && downstream.kind === 'retry') return downstream
    try {
      const courant = agent.model.current()
      const failed = courant ? logicalRoute(courant.provider) + '/' + courant.model : rec.pick
      if (payload.signal?.aborted || (payload.config?.model && logicalRoute(payload.config.provider) + '/' + payload.config.model !== failed)) return downstream
      io.note(failed, { etat: 'bascule', code, message: payload.failure && typeof payload.failure.message === 'string' ? payload.failure.message.slice(0, 300) : '' })
      const tried = Array.isArray(rec.tried) ? rec.tried.concat([failed]) : [failed]
      // Provider key pool: a failing key of a pooled provider moves the chat to the next healthy key of the SAME provider and
      // model before another model is tried. The chosen key is selected for the next message (the engine fixes a step's model).
      try {
        if (courant && io.clePool) {
          const logRoute = logicalRoute(courant.provider)
          const entries = io.clePool.list().pools[logRoute]
          if (Array.isArray(entries) && entries.length > 0) {
            const pf = payload.failure && typeof payload.failure === 'object' ? payload.failure : {}
            const pstatus = statusOfFailure(pf)
            notePool(io.clePool, courant.provider, { ...(pstatus === null ? {} : { status: pstatus }), code, message: typeof pf.message === 'string' ? pf.message : '' })
            const nextSlot = providerSlot(io.clePool, logRoute, id)
            if (nextSlot !== null && nextSlot !== courant.provider) {
              agent.model.select({ provider: nextSlot, model: courant.model })
              memoire(id, { tried, pick: failed, notice: null })
              log('routing: ' + id + ' ' + failed + ' → next key slot ' + nextSlot + ' (' + code + ')')
              return downstream
            }
          }
        }
      } catch (e) { /* fall through to the usual failover */ }
      // The account's own budget refused the call (Kybernos Cloud: « budget_held », or « insufficient_quota » when the call's worst case
      // does not fit in what is left): a DEARER model of that route would be refused the same way (seen live 2026-12-08: sonnet → opus), but a
      // CHEAPER one may fit (golden recette 2026-12-09, K.27: a Free account refused Sonnet with Kaby's long prompt while Haiku answered). So
      // another route may take over, and on the same route only a model that costs less than the one that failed.
      const msg = payload.failure && typeof payload.failure.message === 'string' ? payload.failure.message : ''
      const route = failed.slice(0, failed.indexOf('/'))
      const compte = COMPTE.test(msg)
      const enPanne = ROUTE_BAS.test(msg) || NON_BRANCHE.test(msg) || code === CODE_INDISPONIBLE
      if (enPanne) { routesBas.set(route, now() + ROUTE_BAS_MS); log('routing: route ' + route + ' turns every call away (its provider budget is spent): new chats avoid it for ' + Math.round(ROUTE_BAS_MS / 60_000) + ' min') }
      let prix = null
      if (compte) {
        try { prix = new Map((await io.catalogue()).filter((m) => m && typeof m.prix === 'number').map((m) => [m.cle, m.prix])) } catch (e) { prix = null }
      }
      const moinsCher = (c) => prix !== null && prix.has(c) && prix.has(failed) && prix.get(c) < prix.get(failed)
      // A budget refusal also tells the next new chats: they route among the free models for a minute (then the account is asked again).
      if (compte) budget = { vide: true, at: now() }
      // After the chain, the free models: a used-up quota never refuses them (I.14: a free model answered in the same chat at once).
      const gratuits = compte && prix !== null ? [...prix.entries()].filter(([, p]) => p === 0).map(([c]) => c) : []
      const candidats = (rec.chain || []).concat(gratuits.filter((c) => (rec.chain || []).indexOf(c) < 0))
      const refusees = await clesRefusees()
      const selected = agent.model.current()
      if (payload.signal?.aborted || (selected && logicalRoute(selected.provider) + '/' + selected.model !== failed)) return downstream
      const suite = io.sains(candidats.filter((c) => !refusees.has(c.slice(0, c.indexOf('/'))) && tried.indexOf(c) < 0 && !(enPanne && c.slice(0, c.indexOf('/')) === route) && !(compte && c.slice(0, c.indexOf('/')) === route && !moinsCher(c))))
      const to = suite[0]
      if (to === undefined) { memoire(id, { tried, notice: { from: failed, to: null, code, at: now() } }); return downstream }
      const choisi = slotPick(io.clePool, to, id)
      const coupe = choisi.indexOf('/')
      agent.model.select({ provider: choisi.slice(0, coupe), model: choisi.slice(coupe + 1) })
      memoire(id, { tried, pick: to, effort: null, notice: { from: failed, to, code, at: now() } })
      log('routing: ' + id + ' ' + failed + ' → ' + to + ' (' + code + ')')
    } catch (e) { log('routing: request-error hook failed: ' + String(e && e.message ? e.message : e)) }
    return downstream
  }

  /** `agent/assistant-stream`: the cache of a routed chat (tokens read from the provider's cache), for the page's « cache hit ». */
  function onStream (payload) {
    try {
      const f = payload !== null && typeof payload === 'object' ? payload.frame : null
      if (f === null || f === undefined || f.type !== 'chunk' || f.chunk === null || typeof f.chunk !== 'object' || f.chunk.type !== 'usage') return
      const u = f.chunk.usage
      const agent = payload.agent
      if (u === null || typeof u !== 'object' || agent === null || agent === undefined) return
      const c = typeof agent.model === 'object' && agent.model !== null && typeof agent.model.current === 'function' ? agent.model.current() : null
      if (c === null || c === undefined) return
      if (typeof io.cache === 'function') io.cache(logicalRoute(c.provider) + '/' + c.model, Number(u.inputTokens) || 0, Number(u.cacheReadTokens) || 0, Number(u.outputTokens) || 0)
      // What this question cost, as the provider counted it (the « Why » pane's « This question »).
      try {
        const d = io.decisions()
        const r = typeof agent.id === 'string' ? d[agent.id] : undefined
        const qs = r !== undefined && Array.isArray(r.questions) ? r.questions : []
        if (qs.length > 0) {
          const q = qs[qs.length - 1]
          q.model = c.provider + '/' + c.model
          q.input += Number(u.inputTokens) || 0
          q.cached += Number(u.cacheReadTokens) || 0
          q.output += Number(u.outputTokens) || 0
          q.fin = now()
          io.ecrireDecisions(d)
        }
      } catch (e) { /* the pane shows an estimate */ }
    } catch (e) { /* never breaks the chat */ }
  }

  /** The words a chat gets instead of a model's answer when nothing may answer it (recette AR-12, 2026-12-08). */
  const MOTS_BLOQUE = {
    'prive-aucun': {
      fr: 'Ce message contient des données privées, et aucun modèle de cet ordinateur ni aucun fournisseur sans conservation (ZDR) ne peut le traiter : rien n’a été envoyé. Installe un modèle local (Ollama) ou déclare un fournisseur ZDR dans Routage IA.',
      en: 'This message holds private data, and no model on this computer nor any zero-retention (ZDR) provider can take it: nothing was sent. Install a local model (Ollama) or declare a ZDR provider in AI Routing.',
    },
    'zdr-aucun': {
      fr: 'Option « ZDR seulement » : aucun modèle de cet ordinateur ni aucun fournisseur sans conservation (ZDR) ne peut répondre, et rien n’a été envoyé. Déclare un fournisseur ZDR ou coupe l’option dans Routage IA.',
      en: '“ZDR only” option: no model on this computer nor any zero-retention (ZDR) provider can answer, and nothing was sent. Declare a ZDR provider or turn the option off in AI Routing.',
    },
    'europe-aucun': {
      fr: 'Option « Hébergé en Europe » : aucun modèle de cet ordinateur ni aucun fournisseur hébergé en Europe ne peut répondre, et rien n’a été envoyé. Connecte un fournisseur européen (Mistral, Scaleway…) ou coupe l’option dans Routage IA.',
      en: '“Hosted in Europe” option: no model on this computer nor any provider hosted in Europe can answer, and nothing was sent. Connect a European provider (Mistral, Scaleway…) or turn the option off in AI Routing.',
    },
    'machines-aucun': {
      fr: 'Filtre « Sur mes machines » d’Auto Mode : ni cet ordinateur ni « Mon GPU » n’a de modèle autorisé à Auto Mode qui puisse répondre, et rien n’a été envoyé ailleurs. Ajoute un modèle de tes machines à Auto Mode (pastille A), choisis un modèle à la main, ou coupe le filtre dans le sélecteur de modèles.',
      en: '“On my machines” filter of Auto Mode: neither this computer nor “My GPU” has a model allowed to Auto Mode that can answer, and nothing was sent anywhere else. Add a model of your machines to Auto Mode (the A badge), pick a model by hand, or turn the filter off in the model picker.',
    },
    'memoire-aucun': {
      fr: 'Une note #privacy de ta mémoire couvre ce message, et aucun modèle qu’elle permet (cet ordinateur, « Mon GPU », un fournisseur sans conservation ou hébergé en Europe, selon la note) ne peut répondre : rien n’a été envoyé. Installe un modèle local, déclare un fournisseur ZDR, ou change la note dans Mémoire.',
      en: 'A #privacy note of your memory covers this message, and no model it allows (this computer, “My GPU”, a provider that keeps nothing or hosted in Europe, as the note says) can answer: nothing was sent. Install a local model, declare a ZDR provider, or change the note in Memory.',
    },
    'gratuit-aucun': {
      fr: 'Filtre « Gratuit » d’Auto Mode : aucun modèle gratuit autorisé à Auto Mode ne peut répondre, et rien n’a été envoyé. Ajoute un modèle gratuit à Auto Mode (pastille A) ou coupe le filtre dans le sélecteur de modèles.',
      en: '“Free” filter of Auto Mode: no free model allowed to Auto Mode can answer, and nothing was sent. Add a free model to Auto Mode (the A badge) or turn the filter off in the model picker.',
    },
    'private-aucun': {
      fr: 'Mode « Privé » : ni « Mon GPU » ni un modèle de cet ordinateur ne peut répondre, et rien n’a été envoyé ailleurs. Ajoute un modèle texte à tes GPU, installe un modèle local (Ollama), ou repasse Routage IA sur « Meilleure réponse ».',
      en: '“Private” mode: neither “My GPU” nor a model on this computer can answer, and nothing was sent anywhere else. Add a text model to your GPUs, install a local model (Ollama), or set AI Routing back to “Best answer”.',
    },
    'tout-prive': {
      fr: '« 100 % privé » : ce modèle sort de tes machines, rien n’a été envoyé. Choisis un modèle de « Mon GPU » ou de cet ordinateur, ou coupe « 100 % privé » dans Routage IA.',
      en: '“100 % private”: this model leaves your machines, nothing was sent. Pick a model of “My GPU” or of this computer, or turn “100 % private” off in AI Routing.',
    },
    'local-aucun': {
      fr: 'Mode « Local seulement » : aucun modèle de cet ordinateur ne peut répondre, et rien n’a été envoyé au cloud. Installe un modèle local (Ollama) ou repasse Routage IA sur « Meilleure réponse ».',
      en: '“Local only” mode: no model on this computer can answer, and nothing was sent to the cloud. Install a local model (Ollama) or set AI Routing back to “Best answer”.',
    },
  }
  const motBloque = (raison) => { const m = MOTS_BLOQUE[raison] || MOTS_BLOQUE['local-aucun']; return m.fr + '\n\n' + m.en }
  /** Why this chat must not reach any model, or null: Local only with no local model, or private data with no local or ZDR model. */
  const bloque = (id) => {
    if (typeof id !== 'string' || id === '') return null
    let rec
    try { rec = io.decisions()[id] } catch (e) { return null }
    if (rec === undefined || rec === null || rec.routed !== true || rec.pick !== null) return null
    if (rec.raison === 'local-aucun' && reglages().mode === 'local') return rec.raison
    if (rec.raison === 'prive-aucun' || rec.raison === 'memoire-aucun') return rec.raison
    if (rec.raison === 'private-aucun' && reglages().mode === 'private') return rec.raison
    if (rec.raison === 'zdr-aucun' && reglages().zdrTout === true) return rec.raison
    if (rec.raison === 'europe-aucun' && reglages().europe === true) return rec.raison
    if (rec.raison === 'gratuit-aucun' && reglages().gratuitSeul === true) return rec.raison
    if (rec.raison === 'machines-aucun' && reglages().machinesSeul === true) return rec.raison
    return null
  }
  // A routing label is a hint, never a credential. Unknown children inherit open routes only.
  function verifiedRole (id) {
    try { return io.verifiedRole?.(id) || {} } catch { return {} }
  }

  async function allowedDispatch (id, provider, model) {
    if (io.agentAccess === undefined || !id) return true
    const header = agentsVus.get(id)?.deref()?.session?.header
    const child = header?.origin === 'subagent' || header?.delegationDepth > 0 || !!header?.parentSession
    const record = io.decisions()[id]
    if (!child && !record?.team && !record?.role && !record?.task && header) return true
    if (typeof provider !== 'string' || provider.includes('/') || !model || typeof model !== 'string') return false
    return (await agentCandidates([{ cle: `${provider}/${model}` }], verifiedRole(id))).length === 1
  }

  function onLlmStream (options, downstream) {
    const request = options
    const next = io.agentAccess === undefined ? downstream : async function * () {
      const id = request?.sessionId || request?.[APPEL_REEL]?.sessionId
      if (!await allowedDispatch(id, request?.provider, request?.model)) {
        throw new Error('Model access denied for this team role. Nothing was sent.')
      }
      yield * downstream()
    }
    // A call whose personal data kybernos-pii hid comes through here a second time, with tags for names. It is judged on the REAL words, carried
    // by the call: already done when that call passed here first; done now when the masking plugin stands outside this one.
    const reel = options !== null && typeof options === 'object' ? options[APPEL_REEL] : undefined
    const masque = options
    const retenu = () => { try { if (reel !== undefined && typeof masque[APPEL_RETENU] === 'function') masque[APPEL_RETENU]() } catch (e) { /* the hold comes first */ } }
    if (reel !== null && typeof reel === 'object') { if (appelsJuges.has(reel)) return next(); options = reel }
    if (options !== null && typeof options === 'object') appelsJuges.add(options)
    // A demo chat (lot 6) calls no model: its recorded answers are handed back, turn by turn.
    try {
      const sid = options !== null && typeof options === 'object' ? options.sessionId : undefined
      const rec = typeof sid === 'string' && sid !== '' ? io.decisions()[sid] : undefined
      if (rec !== undefined && rec !== null && rec.demo !== null && typeof rec.demo === 'object') return rejouer(sid, rec, options)
    } catch (e) { /* not a demo: the call goes on below */ }
    // « 100 % privé »: every streaming model call, the chat's turns, a teammate's, a title or a summary alike, goes only to a private route (this
    // computer's own models, « Mon GPU »). Anything else is held before it is sent: the chat reads why; any other call fails.
    let tout = false
    try { tout = reglages().privateAll === true } catch (e) { tout = true }
    if (tout) {
      const provider = options !== null && typeof options === 'object' && typeof options.provider === 'string' ? options.provider : ''
      const outils = Array.isArray(options && options.tools) && options.tools.length > 0
      return (async function * () {
        let prive = false
        try { prive = provider !== '' && typeof io.routePrivee === 'function' && (await io.routePrivee(provider)) === true } catch (e) { prive = false }
        if (prive) { yield * next(); return }
        retenu()
        log('routing: 100 % private: a call to ' + (provider || '?') + ' was held, nothing sent')
        if (!outils) throw new Error('100 % private: ' + (provider || 'this route') + ' leaves your machines; nothing was sent')
        const text = motBloque('tout-prive')
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    }
    // A #privacy rule of the memory holds everywhere (owner, 2026-12-18: « Oui, partout »): a call whose person's messages it covers goes
    // only to a model it allows, a model picked by hand and a task's included. Anything else is held: the chat reads why and which models fit.
    // Private data itself holds the same way with no note at all (owner, 2026-12-19), while « Private data » is on.
    if (protege()) {
      return (async function * () {
        let g = null
        try { g = await gardeMemoire(options) } catch (e) { g = null }
        if (g === null) { yield * suite(options, next); return }
        retenu()
        const cible = (options && options.provider ? options.provider + '/' + options.model : '?')
        log('routing: ' + (g.defaut ? 'private data' : 'a #privacy rule of the memory') + ' held a call to ' + cible + ', nothing sent (' + g.conformes.length + ' model(s) that fit: ' + g.conformes.join(', ') + ')')
        // The chat's count of held messages and the notes that held them (the Session panel's « Private data » row).
        try {
          // One message is counted once: the chat's own turn (with tools) counts it, not its side calls (title, recap), and the same
          // message held again (a retry) is not counted twice (real profile, 2026-12-18: one patient message read « 3 blocked »).
          const sid = options && typeof options.sessionId === 'string' ? options.sessionId : ''
          const tour = Array.isArray(options && options.tools) && options.tools.length > 0
          const perso = (Array.isArray(options && options.messages) ? options.messages : []).filter((m) => m !== null && typeof m === 'object' && m.role === 'user')
          const dernier = perso.length > 0 ? empreinte(texteDesMessages([perso[perso.length - 1]])) + ':' + perso.length : ''
          if (sid !== '' && tour) {
            const p = (io.decisions()[sid] || {}).prive || {}
            if (dernier === '' || p.msg !== dernier) {
              const notesAvant = Array.isArray(p.notes) ? p.notes : []
              memoire(sid, { prive: { held: (Number.isFinite(p.held) ? p.held : 0) + 1, notes: notesAvant.concat(g.mem.notes.filter((n) => notesAvant.indexOf(n) < 0)).slice(0, 8), last: now(), to: cible, msg: dernier, categories: g.mem.categories.slice(0, 8) } })
            }
          }
        } catch (e) { /* a lost count never stops the hold */ }
        if (!(Array.isArray(options && options.tools) && options.tools.length > 0)) throw new Error((g.defaut ? 'private data: ' : '#privacy rule of your memory: ') + cible + ' is not allowed for this data; nothing was sent')
        const text = motMemoire(g, cible)
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    }
    return suite(options, next)
  }

  // ── The demo (lot 6): « ▶ Watch Auto Mode in a chat » arms a scenario; the next new chat whose first message is its first question
  // plays it. Armed for five minutes, one chat at a time.
  const MOTS_DEMO = { fin: { fr: 'La démo est finie : ce chat ne rejoue que ses questions enregistrées.', en: 'The demo is over: this chat only replays its recorded questions.' } }
  let demoArmee = null
  const DEMO_ARME_MS = 5 * 60 * 1000
  const armerDemo = (scenario, lang) => {
    const sc = scenarioDe(scenario)
    if (sc === null) return null
    const l = lang === 'fr' ? 'fr' : 'en'
    demoArmee = { scenario: sc.id, lang: l, at: now() }
    return { scenario: sc.id, lang: l, first: texteDe(sc.turns[0].q, l), steps: sc.turns.length, questions: sc.turns.map((t) => texteDe(t.q, l)) }
  }
  /** A new chat whose first message is the armed scenario's first question becomes that demo. */
  const demoPourPremierMessage = (texte) => {
    if (demoArmee === null || now() - demoArmee.at > DEMO_ARME_MS) { demoArmee = null; return null }
    const sc = scenarioDe(demoArmee.scenario)
    if (sc === null) return null
    const q = texteDe(sc.turns[0].q, demoArmee.lang).trim()
    if (String(texte || '').trim().indexOf(q) !== 0) return null
    const d = { scenario: sc.id, lang: demoArmee.lang, step: 0 }
    demoArmee = null
    return d
  }
  /** The recorded turn of a demo chat: its answer, streamed, and its decision written like a real one. */
  const rejouer = (sid, rec, options) => {
    const sc = scenarioDe(rec.demo.scenario)
    const lang = rec.demo.lang === 'fr' ? 'fr' : 'en'
    const outils = Array.isArray(options && options.tools) && options.tools.length > 0
    // The turn is the last recorded question the person sent (the chat's own context messages are user messages too: they are not counted).
    const personne = (Array.isArray(options && options.messages) ? options.messages : []).filter((m) => m !== null && typeof m === 'object' && m.role === 'user')
    const quel = (m) => (sc === null ? 0 : sc.turns.findIndex((t) => texteDesMessages([m]).indexOf(texteDe(t.q, lang).trim()) >= 0) + 1)
    let n = 0
    for (let i = personne.length - 1; i >= 0 && n === 0; i--) n = quel(personne[i])
    // Every question played and the last message is none of them: the person typed something else, the demo is over.
    const fait = Number.isFinite(rec.demo.step) ? rec.demo.step : 0
    if (sc !== null && fait >= sc.turns.length && personne.length > 0 && quel(personne[personne.length - 1]) === 0) n = 0
    const tour = n >= 1 ? sc.turns[n - 1] : null
    let text
    let usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
    if (!outils) text = 'Demo · ' + (sc !== null ? texteDe(sc.title, lang) : 'Auto Mode')
    else if (tour === null) text = MOTS_DEMO.fin[lang]
    else {
      text = texteDe(tour.a, lang)
      const dd = tour.d
      const notes = sc.note ? [{ tag: sc.note.tag, text: texteDe(sc.note.text, lang) }] : []
      memoire(sid, { routed: true, via: 'demo', pick: dd.pick, chain: [dd.pick], sig: dd.sig, raison: dd.raison, pourquoi: dd.pourquoi, candidats: dd.candidats, bar: dd.bar, filtres: { free: false, local: false, zdr: false, europe: false, mode: 'best', privateAll: false },
        ...(dd.retour ? { retour: dd.retour } : {}), ...(dd.membres ? { membres: dd.membres } : {}), ...(dd.note && sc.note ? (sc.note.tag === '#privacy' ? { memoire: ['demo'] } : { recette: 'demo' }) : {}),
        demo: { ...rec.demo, step: n, steps: sc.turns.length, notes, usage: tour.usage } })
      const u = tour.usage
      usage = { inputTokens: u.in, outputTokens: u.out, totalTokens: u.in + u.out, cacheReadTokens: u.cacheRead, uncachedInputTokens: u.in - u.cacheRead }
    }
    return (async function * () {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      // Word by word, a little apart: the demo reads like a chat, not a paste.
      const mots = text.split(/(\s+)/)
      for (let i = 0; i < mots.length; i += 6) {
        yield { type: 'text-delta', index: 0, text: mots.slice(i, i + 6).join('') }
        if (outils) await new Promise((r) => setTimeout(r, 40))
      }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'usage', usage }
      yield { type: 'finish', reason: { kind: 'stop' } }
    })()
  }

  /** Does the memory hold a #privacy rule at all? (No rule: nothing is read, nothing changes.) */
  const aDesReglesMemoire = () => {
    try { const n = typeof io.notesMemoire === 'function' ? io.notesMemoire() : null; return n !== null && typeof n === 'object' && Array.isArray(n.regles) && n.regles.length > 0 } catch (e) { return false }
  }
  /** Whether a call is read at all before it goes: « Private data » is on, or the memory holds a #privacy rule. */
  const protege = () => { let on = true; try { on = reglages().prive === true } catch (e) { /* unreadable settings protect */ } return on || aDesReglesMemoire() }
  // The messages the app writes beside the person's: the project's instructions, the date, a folder, a tool's result. No one typed them.
  const DE_L_APP = ['runtime-context', 'time-context', 'agent-instructions', 'working-directory', 'system-prompt', 'skill', 'context', 'tool', 'tool-registry']
  /** The private data the person's messages hold by the default rules, each message read by itself: a name here and an illness there make nobody. */
  const priveesDe = (messages, prives) => {
    const out = new Set()
    for (const m of Array.isArray(messages) ? messages : []) {
      if (m === null || typeof m !== 'object' || m.role !== 'user' || (m.source !== null && typeof m.source === 'object' && DE_L_APP.indexOf(m.source.kind) >= 0)) continue
      for (const c of detecterPrivees(texteDesMessages([m]), prives)) out.add(c)
    }
    return Array.from(out)
  }
  /** The text the person wrote in a call (their own messages: not the system prompt, not tool results). */
  const texteDeLaPersonne = (messages) => texteDesMessages((Array.isArray(messages) ? messages : []).filter((m) => m !== null && typeof m === 'object' && m.role === 'user'))
  /** Null when the call may go: no rule covers the person's messages, or the model meets every rule that does. Else the rules and the models
   *  that would meet them (the best two of the routing's own choice). */
  const gardeMemoire = async (options) => {
    const o = options !== null && typeof options === 'object' ? options : {}
    if (typeof o.provider !== 'string' || typeof o.model !== 'string') return null
    const texte = texteDeLaPersonne(o.messages)
    if (texte === '') return null
    const reg = reglages()
    let notes = null
    try { notes = typeof io.notesMemoire === 'function' ? io.notesMemoire() : null } catch (e) { /* an unreadable memory leaves the default rule */ }
    const regles = notes !== null && typeof notes === 'object' && Array.isArray(notes.regles) ? notes.regles : []
    const dites = reglesApplicables(texte, regles, reg.privateList)
    const vues = reg.prive ? priveesDe(o.messages, reg.privateList) : []
    if (dites === null && vues.length === 0) return null
    // The default rule: this computer, My GPU or a provider that keeps nothing. A note only adds to it.
    const mem = dites === null ? { local: false, zdr: true, eu: false, notes: [], categories: vues } : { ...dites, zdr: dites.zdr || vues.length > 0 }
    const cle = o.provider + '/' + o.model
    let cat = []
    try { cat = await io.catalogue() } catch (e) { cat = [] }
    const m = (Array.isArray(cat) ? cat : []).find((x) => x && x.cle === cle)
    let local = m !== undefined && m.local === true
    if (!local && typeof io.routePrivee === 'function') { try { local = (await io.routePrivee(o.provider)) === true } catch (e) { local = false } }
    const ok = (!mem.local || local) && (!mem.zdr || local || (m !== undefined && m.zdr === true)) && (!mem.eu || local || (m !== undefined && m.europe === true))
    if (ok) return null
    const lu = lireDemande(texte, { prives: reg.privateList })
    const r = decider({ field: lu.field, level: lu.level, style: lu.style, sensible: true }, cat, { memoire: mem })
    const conformes = r.chain.slice(0, 2).map((x) => x.m.nom || x.m.cle)
    const textes = regles.filter((x) => mem.notes.indexOf(x.id) >= 0).map((x) => x.text)
    return { mem, conformes, textes, defaut: dites === null }
  }
  /** One plain paragraph in French and English: which note, nothing sent, the models that fit. */
  const MOTS_MEMOIRE = {
    local: { fr: 'cet ordinateur ou « Mon GPU »', en: 'this computer or “My GPU”' },
    zdr: { fr: 'cet ordinateur, « Mon GPU » ou un fournisseur sans conservation (ZDR)', en: 'this computer, “My GPU” or a zero-retention (ZDR) provider' },
    eu: { fr: 'hébergé en Europe', en: 'hosted in Europe' },
    defaut: { fr: 'Ce message contient des données privées ({quoi}) : rien n’a été envoyé à {cible}. Par défaut, elles ne vont que vers {ou}.', en: 'This message holds private data ({quoi}): nothing was sent to {cible}. By default it only goes to {ou}.' },
    reglage: { fr: ' Ce réglage est « Données privées », dans Réglages › Routage IA.', en: ' This is the “Private data” setting, in Settings › AI Routing.' },
    quoi: { identity: { fr: 'identité', en: 'identity' }, bank: { fr: 'banque', en: 'bank' }, payslip: { fr: 'salaire ou emploi', en: 'pay or employment' }, social: { fr: 'sécurité sociale', en: 'social security' }, tax: { fr: 'impôts', en: 'tax' }, health: { fr: 'santé', en: 'health' }, contact: { fr: 'adresse ou téléphone', en: 'address or phone' }, password: { fr: 'mot de passe', en: 'password' }, list: { fr: 'ta liste privée', en: 'your private list' } },
    phrase: { fr: 'Ta note #privacy {note} couvre ce message : rien n’a été envoyé à {cible}. Ces données ne vont que vers {ou}.', en: 'Your #privacy note {note} covers this message: nothing was sent to {cible}. This data only goes to {ou}.' },
    choix: { fr: ' Choisis par exemple {liste}, ou Auto Mode.', en: ' Pick for example {liste}, or Auto Mode.' },
    aucun: { fr: ' Aucun modèle conforme n’est disponible : installe un modèle local ou déclare un fournisseur ZDR.', en: ' No model that fits is available: install a local model or declare a ZDR provider.' }
  }
  const motMemoire = (g, cible) => {
    const note = g.textes.length > 0 ? '« ' + (g.textes[0].length > 140 ? g.textes[0].slice(0, 139) + '…' : g.textes[0]) + ' »' : ''
    const liste = g.conformes.join(', ')
    const une = (lang) => {
      const ou = []
      if (g.mem.local) ou.push(MOTS_MEMOIRE.local[lang]); else if (g.mem.zdr) ou.push(MOTS_MEMOIRE.zdr[lang])
      if (g.mem.eu) ou.push(MOTS_MEMOIRE.eu[lang])
      const quoi = g.mem.categories.map((c) => (MOTS_MEMOIRE.quoi[c] ? MOTS_MEMOIRE.quoi[c][lang] : c)).join(', ')
      return (g.defaut ? MOTS_MEMOIRE.defaut : MOTS_MEMOIRE.phrase)[lang].replace('{quoi}', quoi).replace('{note}', note).replace('{cible}', cible).replace('{ou}', ou.join(' + ')) + (liste !== '' ? MOTS_MEMOIRE.choix[lang].replace('{liste}', liste) : MOTS_MEMOIRE.aucun[lang]) + (g.defaut ? MOTS_MEMOIRE.reglage[lang] : '')
    }
    return une('fr') + '\n\n' + une('en')
  }

  // The agents seen by the pre-step, to move a chat's model from inside its model call (held weakly: a closed chat is forgotten).
  const agentsVus = new Map()
  const workStatus = id => {
    const agent = agentsVus.get(id)?.deref()
    return agent?.session?.id === id && id ? status(agent) : null
  }
  const endWork = (session, event) => {
    if (event?.type !== 'turn/end') return
    const agent = agentsVus.get(session?.id)?.deref()
    if (agent && agent.session === session) finish(agent, event.data?.turn)
  }
  const voir = (agent) => { try { if (agent !== null && typeof agent === 'object' && typeof agent.id === 'string') { agentsVus.delete(agent.id); agentsVus.set(agent.id, new WeakRef(agent)); if (agentsVus.size > 500) agentsVus.delete(agentsVus.keys().next().value) } } catch (e) { /* only the next message keeps the old model */ } }
  const MAX_RELEVES = 3
  const estFinEnErreur = (c) => c !== null && typeof c === 'object' && c.type === 'finish' && c.reason !== null && typeof c.reason === 'object' && c.reason.kind === 'error'
  const estContenu = (c) => c === null || typeof c !== 'object' || (c.type !== 'usage' && c.type !== 'finish')
  /** The models of an Auto Mode chat that may take over a call its route turned away: its own chain, on the routes that answer, reachable,
   *  and allowed by the memory's #privacy rules for these very messages. A chat whose model was picked by hand has none. */
  const releveurs = async (options, route, memeRoute = false) => {
    const id = typeof options.sessionId === 'string' ? options.sessionId : ''
    const rec = id === '' ? undefined : io.decisions()[id]
    if (rec === undefined || rec === null || rec.routed !== true || !Array.isArray(rec.chain)) return []
    const appele = route + '/' + options.model
    if (reglages().auto !== true || io.sessionOff(id) || (rec.pick !== appele && rec.chain.indexOf(appele) < 0)) return []
    const bas = routesEnPanne()
    const deja = Array.isArray(rec.tried) ? rec.tried : []
    const ok = []
    for (const c of await joignables(io.sains(rec.chain.filter((x) => { const r = x.slice(0, x.indexOf('/')); return (memeRoute ? x !== appele : r !== route) && !bas.has(r) && deja.indexOf(x) < 0 })))) {
      const coupe = c.indexOf('/')
      if (!await allowedDispatch(id, c.slice(0, coupe), c.slice(coupe + 1))) continue
      if (protege() && (await gardeMemoire({ ...options, provider: c.slice(0, coupe), model: c.slice(coupe + 1) })) !== null) continue
      ok.push(c)
      if (ok.length >= MAX_RELEVES) break
    }
    return ok
  }
  /** A model call of an Auto Mode chat whose route's own budget is spent, with nothing written yet, is answered by the next model of its chain
   *  in the SAME turn (owner, 2026-12-18: the chat moved, but only for the next message, and this one ended in red). The engine's retry
   *  replays the same model, so it cannot do it. What nobody could answer keeps its failure: kybernos-cloud says it in plain words. */
  async function * releve (options, next) {
    const route = options !== null && typeof options === 'object' && typeof options.provider === 'string' ? options.provider : ''
    if (route === '') { yield * next(); return }
    const attente = []
    let ecrit = false
    for await (const c of next()) {
      if (!estFinEnErreur(c)) {
        if (ecrit) { yield c; continue }
        attente.push(c)
        if (estContenu(c)) { ecrit = true; pannes.delete(options.sessionId); if (typeof io.cleMarche === 'function') io.cleMarche(route); try { notePool(io.clePool, route, null) } catch (e) { /* pool state is best effort */ } yield * attente.splice(0) }
        continue
      }
      const f = c.reason.failure !== null && typeof c.reason.failure === 'object' ? c.reason.failure : {}
      const msg = typeof f.message === 'string' ? f.message : ''
      // « My GPU » that does not start (no free card, credits, the server) turns away every call the same way: the next model the request
      // allows answers (routing recette, 2026-12-18: a patient message waited for five retries, then ended in red).
      // Access refused. A key: its provider is left out of Auto Mode until the key changes, and whoever picked the model reads one plain
      // sentence. One model only (403, a plan that does not hold it): another model answers, of the same provider too.
      const acces = refusAcces(f)
      const cleKo = acces && refusCle(route, f)
      // A pooled provider keeps its other keys: the refused key is noted (401/403 -> disabled softly) and the logical route is
      // not put aside. A provider without a pool keeps the old behaviour (the whole route is left out until its key changes).
      let pooled = false
      try { pooled = entryOf(io.clePool, route) !== null } catch (e) { pooled = false }
      if (pooled) {
        try {
          const status = statusOfFailure(f)
          notePool(io.clePool, route, { ...(status === null ? {} : { status }), code: typeof f.code === 'string' ? f.code : '', message: typeof f.message === 'string' ? f.message : '' })
        } catch (e) { /* the call keeps its own failure */ }
      }
      if (cleKo && !pooled && typeof io.refuserCle === 'function') await io.refuserCle(route)
      // (A probe, which has no chat, keeps the engine's own code: the health of the models reads it.)
      const fin = cleKo && options.sessionId ? { ...c, reason: { ...c.reason, failure: { ...f, code: CODE_CLE, message: 'The ' + nomRoute(route) + ' key was refused. Check it in AI Providers and Models.' } } } : c
      // Out of order for a moment (500, 429, no network): the engine tries the same model again by itself. At the third failure in a row of the
      // same model in a chat, the next model of its chain answers this very message rather than letting the turn end in red.
      const passager = !acces && !ROUTE_BAS.test(msg) && f.code !== CODE_INDISPONIBLE && route !== ROUTE_GPU
      if (passager && !(TRANSIENT.indexOf(f.code) >= 0 && !COMPTE.test(msg) && encoreEnPanne(options, route) >= 3)) { yield * attente.splice(0); yield c; continue }
      const de = route + '/' + options.model
      log('routing: ' + (options.sessionId || 'a call') + ': ' + de + ' was turned away' + (acces ? ' (access refused): ' : passager ? ' (three failures in a row): ' : ', its route is set aside: ') + msg.slice(0, 400))
      if (passager) { io.note(de, { etat: 'bascule', code: f.code, message: msg.slice(0, 300) }) } else if (!acces) routesBas.set(route, now() + ROUTE_BAS_MS)
      else if (!cleKo) io.note(de, { etat: 'bascule', code: 'AUTH', message: msg.slice(0, 300) })
      if (!ecrit && !(options.signal && options.signal.aborted === true)) {
        let suivants = []
        try { suivants = await releveurs(options, route, passager || (acces && !cleKo)) } catch (e) { suivants = [] }
        for (const vers of suivants) {
          if (options.signal && options.signal.aborted === true) break
          if (yield * relever(options, de, vers, cleKo ? CODE_CLE : (acces ? 'AUTH' : passager ? f.code : CODE_INDISPONIBLE))) return
        }
      }
      yield * attente.splice(0)
      yield fin
    }
    yield * attente
  }
  /** One model of the chain answers in place of the one turned away: true once it wrote something (its answer is then the turn's), false when it failed first. */
  async function * relever (options, de, vers, code = CODE_INDISPONIBLE) {
    const id = options.sessionId
    const coupe = vers.indexOf('/')
    const provider = vers.slice(0, coupe)
    const model = vers.slice(coupe + 1)
    // The limits of the first model are not the second's: its own defaults apply, and the effort is asked again for the style of the request.
    const { maxTokens, reasoningEffort, ...reste } = options
    const rec = io.decisions()[id]
    const effort = await effortPour(vers, rec && rec.sig ? rec.sig.style : undefined)
    if (!await allowedDispatch(id, provider, model)) return false
    const attente = []
    let ecrit = false
    try {
      for await (const c of io.llm().stream({ ...reste, provider, model, ...(effort === undefined ? {} : { reasoningEffort: effort }) })) {
        if (!ecrit && estFinEnErreur(c)) {
          const f = c.reason.failure || {}
          io.note(vers, { etat: 'bascule', code: typeof f.code === 'string' ? f.code : 'UNKNOWN', message: String(f.message || '').slice(0, 300) })
          log('routing: ' + id + ': ' + vers + ' could not take over (' + (f.code || 'UNKNOWN') + ')')
          return false
        }
        if (ecrit) { yield c; continue }
        attente.push(c)
        if (!estContenu(c) && c.type !== 'finish') continue
        ecrit = true
        // Only the chat's own turn (with tools) moves the chat; a title written by another model does not.
        if (Array.isArray(options.tools) && options.tools.length > 0) {
          try {
            const ref = agentsVus.get(id)
            const agent = ref === undefined ? undefined : ref.deref()
            if (agent !== undefined) {
              const actuel = slotPick(io.clePool, vers, id)
              const pc = actuel.indexOf('/')
              agent.model.select({ provider: actuel.slice(0, pc), model: actuel.slice(pc + 1), ...(effort === undefined ? {} : { reasoningEffort: effort }) })
            }
          } catch (e) { log('routing: ' + id + ': the next message could not be moved to ' + vers + ': ' + String(e && e.message ? e.message : e)) }
          memoire(id, { pick: vers, effort: effort ?? null, tried: [...new Set((rec && Array.isArray(rec.tried) ? rec.tried : []).concat([de]))], notice: { from: de, to: vers, code, at: now() } })
          log('routing: ' + id + ' ' + de + ' → ' + vers + ' (same turn)')
        }
        yield * attente.splice(0)
      }
    } catch (e) {
      if (ecrit) throw e
      log('routing: ' + id + ': ' + vers + ' could not take over: ' + String(e && e.message ? e.message : e))
      return false
    }
    return ecrit
  }

  /** The rest of `llm/stream`: a chat that nothing may answer gets one plain line (see `bloque`). */
  function suite (options, next) {
    try {
      const id = options !== null && typeof options === 'object' ? options.sessionId : undefined
      const raison = Array.isArray(options && options.tools) && options.tools.length > 0 ? bloque(id) : null
      if (raison === null) return releve(options, next)
      const text = motBloque(raison)
      log('routing: ' + id + ' → no model may answer (' + raison + '), nothing sent')
      return (async function * () {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'usage', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    } catch (e) { return next() }
  }

  // Standalone tools have no parent chat, so a manual chat selection cannot be inferred.
  async function selectTextModel (text, defaultFallback, { signal } = {}) {
    if (signal?.aborted) return null
    const reg = reglages()
    if (!reg.auto) return null
    const exhausted = !['local', 'private'].includes(reg.mode) && await budgetVide() === true
    if (signal?.aborted) return null
    const allowed = new Set()
    const d = await decide(text, { textOnly: true, budgetVide: exhausted, eligible: allowed })
    if (signal?.aborted || !d.reg.auto) return null
    const { chain, pick } = chaineAvecChoix(d.reg, d.vue)
    // Choose at most one reachable backup from the caller's ordered routes. A fixed choice or opt-out wins.
    const backups = d.reg.fallback === 'auto' ? [defaultFallback].flat() : [d.reg.fallback]
    const candidates = defaultFallback ? [...new Set([pick, ...backups])] : chain
    // Even an explicit primary or fallback must pass this request's privacy and catalogue filters.
    const [key, next] = await joignables(io.sains(candidates.filter(key => allowed.has(key))))
    if (signal?.aborted || !key) return null
    const model = id => ({ provider: id.slice(0, id.indexOf('/')), model: id.slice(id.indexOf('/') + 1) })
    return defaultFallback && next ? { ...model(key), fallback: model(next) } : model(key)
  }

  /** The model of this computer that reads the requests when nothing else was chosen, or null. */
  const lecteurIci = async () => (io.lecteurLocal ? io.lecteurLocal.reader() : null)
  return { workContext, workLocation, workStatus, workDenial, watchStart, confirmStart, endWork, decide, selectTextModel, lecteurIci, reprendre, onPreStep, onRequestError, onStream, onLlmStream, reglages, armerDemo }
}

/** Read a JSON object file, `{}` when absent or broken. */
export const lireObjet = (chemin) => {
  try { const v = JSON.parse(readFileSync(chemin, 'utf8')); return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch (e) { return {} }
}

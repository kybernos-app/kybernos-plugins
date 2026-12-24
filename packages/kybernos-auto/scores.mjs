// AI Routing: the score of each model in each field, and its price.
//
// The scores come from the snapshot the Models page keeps (`<DSH home>/kybernos-models/scores.json`, refreshed once a day by
// kybernos-models): Artificial Analysis' ranking (its intelligence index and, per model, the evaluations of a field: Harvey
// for legal, HealthBench for medical (both with AA-Omniscience accuracy), Analyst Agent and τ³ Banking for finance, Terminal-Bench, SciCode and LiveCodeBench for
// coding, IFBench for writing), BenchLM's category indices (coding, instruction following, multilingual) and AA's text-to-image
// arena (Elo) for pictures, and Epoch AI's own runs (SimpleQA Verified for legal and medical knowledge, MirrorCode for coding; CC BY 4.0). Bundles cannot import each other, so this file reads the snapshot itself.
//
// One scale for every field: each evaluation is divided by the best value any model has on it (×100), and a field is the mean
// of the evaluations a model has. A model with no evaluation in a field gets its general score there, marked `estime` (the page
// says « estimated from the general score »). A model with no general score either has no score: it is not ranked, never
// guessed. Prices: what Kybernos Cloud bills (its catalogue), 0 for a local or free model, else AA's list price marked
// `prixEstime`, else unknown (ranked after every known price).

import { readFileSync, statSync } from 'node:fs'
import { SUBSCRIPTION_ADAPTERS } from './modeles.mjs'

export const kbNorm = (v) => String(v === null || v === undefined ? '' : v)
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/** Where each field's score comes from: AA evaluation keys (`@x` = a top-level number of the entry), BenchLM categories (`@x` idem). */
export const SOURCES = {
  generic: { aa: ['@intelligenceIndex'], bl: ['@displayScore'], ep: [] },
  coding: { aa: ['terminalbench-4-1', 'terminalbench-4-0', 'scicode', 'livecodebench', 'frontiercode-2-0'], bl: ['coding'], ep: ['mirrorcode'] },
  finance: { aa: ['aa-analyst-agent', 'tau3-banking'], bl: [], ep: [] },
  // Legal and medical answers rest on knowledge: AA-Omniscience's accuracy counts beside the field's own test (Harvey, HealthBench).
  legal: { aa: ['harvey-lab-aa', 'omniscience-accuracy'], bl: [], ep: ['simpleqa-verified'] },
  medical: { aa: ['healthbench', 'healthbench-professional', 'omniscience-accuracy'], bl: [], ep: ['simpleqa-verified'] },
  writing: { aa: ['ifbench'], bl: ['instructionFollowing', 'multilingual'], ep: [] }
}
export const TEXT_FIELDS = Object.keys(SOURCES)

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const aaVal = (e, k) => (k.charAt(0) === '@' ? num(e[k.slice(1)]) : (e.evals !== null && typeof e.evals === 'object' ? num(e.evals[k]) : null))
const blVal = (e, k) => {
  if (k.charAt(0) === '@') { const v = num(e[k.slice(1)]); return v !== null ? v : num(e.provisionalDisplayScore) }
  const c = e.verifiedCategories !== null && typeof e.verifiedCategories === 'object' && num(e.verifiedCategories[k]) !== null ? e.verifiedCategories : e.categories
  return c !== null && typeof c === 'object' ? num(c[k]) : null
}

/** The best value of every source key over the whole snapshot (the ×100 scale). */
export const maxima = (snap) => {
  const out = { aa: {}, bl: {}, ep: {} }
  const ep = snap !== null && snap !== undefined && snap.epoch !== null && typeof snap.epoch === 'object' ? Object.values(snap.epoch) : []
  const aa = snap !== null && snap !== undefined && snap.aa !== null && typeof snap.aa === 'object' ? Object.values(snap.aa) : []
  const bl = snap !== null && snap !== undefined && snap.benchlm !== null && typeof snap.benchlm === 'object' ? Object.values(snap.benchlm) : []
  for (const f of TEXT_FIELDS) {
    for (const k of SOURCES[f].aa) for (const e of aa) { const v = e === null ? null : aaVal(e, k); if (v !== null && v > (out.aa[k] || 0)) out.aa[k] = v }
    for (const k of SOURCES[f].bl) for (const e of bl) { const v = e === null ? null : blVal(e, k); if (v !== null && v > (out.bl[k] || 0)) out.bl[k] = v }
    for (const k of SOURCES[f].ep) for (const e of ep) { const v = e === null || e.evals === null || typeof e.evals !== 'object' ? null : num(e.evals[k]); if (v !== null && v > (out.ep[k] || 0)) out.ep[k] = v }
  }
  return out
}

/** The names a model id can be known by: its last segment, with and without its `:tag`, the tag joined with a dash. */
export const cibles = (id, nom) => {
  // A model of « Mon GPU » on one of the workspace's instances is `<model>@<instance id>` (kybernos-cloud gpu-route.mjs): the model is the same one.
  const brut = String(id === undefined || id === null ? '' : id).replace(/@[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, '')
  const dernier = brut.split('/').filter((s) => s !== '').pop() || brut
  const sansTag = dernier.replace(/:[A-Za-z0-9._-]+$/, '')
  const out = [kbNorm(dernier), kbNorm(sansTag), kbNorm(dernier.replace(':', '-'))]
  // A Kybernos Cloud or provider suffix that names the same model served otherwise.
  out.push(kbNorm(sansTag.replace(/-(batch|fast|ultrafast|highspeed|thinking|instruct|it|preview)$/i, '')))
  if (typeof nom === 'string' && nom !== '') out.push(kbNorm(nom.replace(/\([^)]*\)/g, ' ')))
  return Array.from(new Set(out.filter((x) => x !== '')))
}

// Build once per catalogue. Bucket positions preserve snapshot order on ties,
// even if a model matches several aliases or two entries share a name.
const addAlias = (index, alias, row) => {
  if (!index.has(alias)) index.set(alias, [])
  index.get(alias).push(row)
}
const indexAa = (aa) => {
  const index = new Map()
  let position = 0
  for (const slug of Object.keys(aa || {})) {
    const e = aa[slug]
    if (e === null || typeof e !== 'object' || e.deprecated === true) continue
    const rel = typeof e.release === 'string' ? kbNorm(e.release) : ''
    const row = { e, position: position++ }
    addAlias(index, slug, row)
    if (rel !== '') addAlias(index, rel, row)
    addAlias(index, kbNorm(String(e.name || '').replace(/\([^)]*\)/g, ' ')), row)
  }
  return index
}
const indexBl = (bl) => {
  const index = new Map()
  for (const e of Object.values(bl || {})) if (e !== null && typeof e === 'object') addAlias(index, kbNorm(e.name), e)
  return index
}
export const matchAa = (aa, ids, index = indexAa(aa)) => {
  const rows = new Set(ids.flatMap(id => index.get(id) || []))
  const trouves = [...rows].sort((a, b) => a.position - b.position).map(row => row.e)
  if (trouves.length === 0) return null
  const defaut = trouves.filter((e) => /default/i.test(String(e.suffix || '')))
  const pool = defaut.length > 0 ? defaut : trouves
  pool.sort((a, b) => (num(b.intelligenceIndex) || -1) - (num(a.intelligenceIndex) || -1))
  return pool[0]
}
export const matchBl = (bl, ids, index) => {
  for (const id of ids) if (bl !== null && bl !== undefined && bl[id] !== undefined && bl[id] !== null) return bl[id]
  const names = index || indexBl(bl)
  const trouves = [...new Set(ids)].flatMap(id => names.get(id) || [])
  return trouves.length === 1 ? trouves[0] : null
}

/** The field scores of one text model: `{ scores: { field: 0..100 }, estimes: { field: true } }`, or null when nothing is known. */
export const scoresTexte = (snap, mx, id, nom, indexes) => {
  const ids = cibles(id, nom)
  const a = matchAa(snap && snap.aa, ids, indexes?.aa)
  const b = matchBl(snap && snap.benchlm, ids, indexes?.bl)
  const ep = snap && snap.epoch !== null && typeof snap.epoch === 'object' ? (ids.map((i) => snap.epoch[i]).find((x) => x !== undefined && x !== null) || null) : null
  if (a === null && b === null) return null
  const scores = {}
  const estimes = {}
  // Each evaluation on the ×100 scale, kept per field so that `calibrer` can fill the ones a model was not measured on.
  const detail = {}
  for (const f of TEXT_FIELDS) {
    const d = {}
    if (a !== null) for (const k of SOURCES[f].aa) { const v = aaVal(a, k); if (v !== null && mx.aa[k] > 0) d['aa:' + k] = v / mx.aa[k] * 100 }
    if (b !== null) for (const k of SOURCES[f].bl) { const v = blVal(b, k); if (v !== null && mx.bl[k] > 0) d['bl:' + k] = v / mx.bl[k] * 100 }
    if (ep !== null && ep.evals) for (const k of SOURCES[f].ep) { const v = num(ep.evals[k]); if (v !== null && mx.ep && mx.ep[k] > 0) d['ep:' + k] = v / mx.ep[k] * 100 }
    const vals = Object.values(d)
    if (vals.length > 0) { scores[f] = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length * 10) / 10; detail[f] = d }
  }
  if (scores.generic === undefined) return null
  for (const f of TEXT_FIELDS) if (scores[f] === undefined) { scores[f] = scores.generic; estimes[f] = true }
  // 0 and 0 at Artificial Analysis is a model it found no paid host for, not a free model: the price is unknown (it sorts last), never
  // « free » (Miled, 2026-12-08: « Cheaper » picked Gemma 4 31B on DeepInfra, 30 tokens a second, for its 0/0 there).
  const aaPrixConnu = a !== null && num(a.price1mInputTokens) !== null && num(a.price1mOutputTokens) !== null && (a.price1mInputTokens > 0 || a.price1mOutputTokens > 0)
  const prixAa = aaPrixConnu ? (3 * a.price1mInputTokens + a.price1mOutputTokens) / 4 : null
  // How fast it writes (Artificial Analysis: median tokens per second), for the « Faster » corner of the routing triangle; null when not measured.
  const vitesse = a === null ? null : num(a.medianOutputTokensPerSecond)
  // The full price at Artificial Analysis, per million tokens: input, output, input read from the provider's cache.
  const tarifAa = !aaPrixConnu ? null : { in: a.price1mInputTokens, out: a.price1mOutputTokens, cache: num(a.cacheHitPrice) }
  return { scores, estimes, detail, prixAa, tarifAa, vitesse: vitesse !== null && vitesse > 0 ? Math.round(vitesse) : null, aa: a === null ? null : a.slug, benchlm: b === null ? null : b.slug, epoch: ep === null ? null : ep.slug }
}

/**
 * A field score that was not measured is the general score brought onto the field's own scale. The general score (intelligence index,
 * BenchLM's overall) sits high and close together, a field's evaluation (Harvey for legal…) much lower and spread: taken as it is, any model
 * with no field evaluation outranked every model that has one (owner, 2026-12-09: « legal » picked GPT-6.1 Sol, never measured there, over
 * GPT-6.2 Sol, measured). The scale is the median ratio field ÷ general of the models measured in both, among those listed; an estimate
 * never rises above the median measured score of its field: a model proven good there ranks before one only guessed to be. Fewer than 3 measured models: the estimate is left as it was. In place.
 */
export const calibrer = (liste) => {
  const vus = new Set()
  const uniques = liste.filter((m) => { const k = m.sources === null || m.sources === undefined ? null : (m.sources.aa || '') + '|' + (m.sources.benchlm || ''); if (k === null || vus.has(k)) return false; vus.add(k); return true })
  for (const f of TEXT_FIELDS) {
    if (f === 'generic') continue
    // A field read from several evaluations: a model measured on only some of them gets the others at its general score × the usual ratio of
    // that evaluation (a hard test such as Harvey sits far lower than SimpleQA): otherwise a model with only the easy test outranks one with both.
    const cles = new Set()
    for (const m of uniques) if (m.detail && m.detail[f]) for (const k of Object.keys(m.detail[f])) cles.add(k)
    if (cles.size > 1) {
      const ratio = {}
      for (const k of cles) {
        const r = uniques.filter((m) => m.detail && m.detail[f] && typeof m.detail[f][k] === 'number' && typeof m.scores.generic === 'number' && m.scores.generic > 0).map((m) => m.detail[f][k] / m.scores.generic).sort((x, y) => x - y)
        if (r.length >= 3) ratio[k] = r.length % 2 === 1 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2
      }
      for (const m of liste) {
        const d = m.detail && m.detail[f]
        if (!d || typeof m.scores.generic !== 'number' || (m.estimes && m.estimes[f])) continue
        const vals = []
        for (const k of cles) { if (typeof d[k] === 'number') vals.push(d[k]); else if (ratio[k] !== undefined) vals.push(Math.min(100, m.scores.generic * ratio[k])) }
        if (vals.length > 0) m.scores[f] = Math.round(vals.reduce((x, y) => x + y, 0) / vals.length * 10) / 10
      }
    }
    const mesures = uniques.filter((m) => m.scores && typeof m.scores[f] === 'number' && !(m.estimes && m.estimes[f]) && typeof m.scores.generic === 'number' && m.scores.generic > 0)
    if (mesures.length < 3) continue
    const r = mesures.map((m) => m.scores[f] / m.scores.generic).sort((a, b) => a - b)
    const mediane = r.length % 2 === 1 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2
    const vals = mesures.map((m) => m.scores[f]).sort((a, b) => a - b)
    const plafond = vals.length % 2 === 1 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2
    for (const m of liste) if (m.estimes && m.estimes[f] === true && typeof m.scores.generic === 'number') m.scores[f] = Math.round(Math.min(plafond, m.scores.generic * mediane) * 10) / 10
  }
  return liste
}

/** The arena score of a picture model: Elo mapped onto 0..100 over [best − 400, best]. */
export const scoreImage = (snap, nom, id) => {
  const arena = snap !== null && snap !== undefined && snap.image !== null && typeof snap.image === 'object' ? snap.image : {}
  const entrees = Object.values(arena).filter((e) => e !== null && typeof e === 'object' && num(e.elo) !== null)
  if (entrees.length === 0) return null
  const best = Math.max(...entrees.map((e) => e.elo))
  const ids = cibles(id, nom)
  const e = entrees.find((x) => ids.indexOf(kbNorm(x.slug)) >= 0 || ids.indexOf(kbNorm(String(x.name).replace(/\([^)]*\)/g, ' '))) >= 0)
  if (e === undefined) return null
  return Math.max(0, Math.round((100 - (best - e.elo) / 4) * 10) / 10)
}

/** A picture or video model of a GPU, as a row the routing can weigh: its score when the public rankings know it, and no price (a GPU is billed by the time it works). */
export const creationGpu = (snap, media, m) => {
  const sc = media === 'image' ? scoreImage(snap, m.name, m.model) : null
  return { cle: m.id, route: ROUTE_GPU, id: m.model, nom: m.name, fournisseur: ROUTE_GPU, local: true, zdr: true, europe: true, media, unite: media === 'video' ? 'second' : 'image', prix: null, prixEstime: false, scores: sc === null ? {} : { [media]: sc }, estimes: {}, sources: null }
}

/** A file read again only when it changed (mtime + size), parsed once. */
export const lecteurJson = (chemin) => {
  let cle = null
  let valeur = null
  return () => {
    try {
      const s = statSync(chemin())
      const k = s.mtimeMs + ':' + s.size
      if (k !== cle) { valeur = JSON.parse(readFileSync(chemin(), 'utf8')); cle = k }
      return valeur
    } catch (e) { cle = null; valeur = null; return null }
  }
}

const PRIX_RE = /^\d{1,6}(?:\.\d{1,9})?$/
const LIBRE = /(:free|-free)$/i
/** The routes paid by a subscription the person already has (Claude Code, Ollama Cloud, Codex…): a call costs nothing more, so the
 *  pick counts them at $0, « in your plan », and never as an unknown price that would sort after a dear one. */
export const ABONNEMENTS = [...SUBSCRIPTION_ADAPTERS, 'claude-code', 'ollama-cloud', 'codex', 'openai-codex', 'gemini-cli', 'github-copilot', 'copilot', 'zai-coding-plan', 'kimi-coding']

/**
 * The models AI Routing chooses among, with their field scores and prices.
 * @param {object} o
 * @param {string[]} o.cles the `route/id` the person allows (the scope of the page: all connected models by default)
 * @param {Array<{cle,route,id,locale}>|null} o.connus what the host knows of them (local or not)
 * @param {object|null} o.snap the scores snapshot
 * @param {object|null} o.nuage the Kybernos Cloud state (`models.prices`, `models.creation`)
 * @param {string[]} o.zdr the provider routes the person declared « zero data retention »
 * @param {string} [o.routeNuage] the Kybernos Cloud route (`kybernos`)
 */
/** The provider routes whose models are hosted in Europe (their own data centres, in the EU or Switzerland). A Kybernos Cloud model counts
 *  when the server says its provider's region is « eu ». */
/** The route of « Mon GPU » (kybernos-cloud gpu-route.mjs). */
export const ROUTE_GPU = 'kybernos-gpu'
export const ROUTES_EUROPE = ['mistral', 'scaleway', 'ovhcloud', 'ionos', 'infomaniak', 'regolo', 'berget']
export const catalogue = ({ cles, connus, snap, nuage, zdr = [], routeNuage = 'kybernos', gratuite = 'opencode-free' }) => {
  const mx = maxima(snap)
  const indexes = { aa: indexAa(snap && snap.aa), bl: indexBl(snap && snap.benchlm) }
  const parCle = new Map((Array.isArray(connus) ? connus : []).map((x) => [x.cle, x]))
  const prixNuage = nuage !== null && nuage !== undefined && nuage.models !== null && typeof nuage.models === 'object' && nuage.models.prices !== null && typeof nuage.models.prices === 'object' ? nuage.models.prices : {}
  // What Kybernos Cloud says of each model's provider (zero retention, region), when it says it (kybernos-cloud `chatFacts`).
  const faitsNuage = nuage !== null && nuage !== undefined && nuage.models !== null && typeof nuage.models === 'object' && nuage.models.facts !== null && typeof nuage.models.facts === 'object' ? nuage.models.facts : {}
  const out = []
  for (const cle of Array.isArray(cles) ? cles : []) {
    const coupe = cle.indexOf('/')
    if (coupe <= 0) continue
    const route = cle.slice(0, coupe)
    const id = cle.slice(coupe + 1)
    // A « -batch » model is made for asynchronous batch jobs, behind a provider that keeps the data and that a workspace must accept first
    // (403 provider_not_accepted, seen live 2026-12-09 on claude-sonnet-5.5-batch): never a chat's pick, though it is half the price.
    if (/-batch$/i.test(id)) continue
    // A Kybernos Cloud model whose provider this workspace has not accepted yet (kybernos-cloud `chatFacts`, `blocked`): every call is refused
    // 403 provider_not_accepted, so it is never a pick until the acceptance (golden recette H.2 and K.27, 2026-12-09: gpt-6.2-sol, gemini-4-neon).
    if (route === routeNuage && faitsNuage[id] !== null && typeof faitsNuage[id] === 'object' && faitsNuage[id].blocked === true) continue
    const k = parCle.get(cle) || {}
    const local = k.locale === true
    // « Mon GPU » (kybernos-cloud's route at this DSH's own address): private like this computer, paid by the credits by the second, and never
    // a pick of an ordinary request (routing.mjs: only in « Private » mode or for private data).
    const gpu = route === ROUTE_GPU
    // The Kybernos GPU while the space's balance cannot start a task (kybernos-cloud `noteGpuBlocked`): every call is refused, so it is no pick. A GPU
    // the space rents itself (`<model>@<instance>`) is not concerned.
    if (gpu && !id.includes('@') && nuage !== null && nuage !== undefined && nuage.gpu_blocked === true) continue
    const s = scoresTexte(snap, mx, id, k.nom, indexes)
    let prix = null
    let prixEstime = false
    const pn = route === routeNuage ? prixNuage[id] : undefined
    const abonnement = !local && ABONNEMENTS.indexOf(route) >= 0
    if (local || route === gratuite || LIBRE.test(id) || abonnement) prix = 0
    else if (Array.isArray(pn) && PRIX_RE.test(String(pn[0])) && PRIX_RE.test(String(pn[1]))) prix = Math.round((3 * Number(pn[0]) + Number(pn[1])) / 4 * 1000) / 1000
    else if (s !== null && s.prixAa !== null) { prix = Math.round(s.prixAa * 1000) / 1000; prixEstime = true }
    // The full price (input, output, cache read), per million tokens: Kybernos Cloud's billed price when it has one (its cache price, not sent yet, is
    // taken at the share Artificial Analysis gives), else Artificial Analysis's; free and local models cost nothing. `source` says where it comes from.
    const aa = s === null ? null : s.tarifAa
    let tarif = null
    if (prix === 0) tarif = { in: 0, out: 0, cache: 0, source: gpu ? 'gpu' : (local ? 'local' : 'free') }
    else if (Array.isArray(pn) && PRIX_RE.test(String(pn[0])) && PRIX_RE.test(String(pn[1]))) {
      const i = Number(pn[0])
      const c = pn[2] !== undefined && PRIX_RE.test(String(pn[2])) ? Number(pn[2]) : (aa !== null && aa.cache !== null && aa.in > 0 ? Math.round(i * aa.cache / aa.in * 10000) / 10000 : null)
      tarif = { in: i, out: Number(pn[1]), cache: c, cacheEstime: pn[2] === undefined && c !== null, source: 'kybernos' }
    } else if (aa !== null) tarif = { in: aa.in, out: aa.out, cache: aa.cache, source: 'aa' }
    out.push({
      cle, route, id, nom: id, fournisseur: route, local, gpu, abonnement,
      zdr: zdr.indexOf(route) >= 0 || (route === routeNuage && faitsNuage[id] !== undefined && faitsNuage[id].zdr === true),
      europe: local || ROUTES_EUROPE.indexOf(route) >= 0 || (route === routeNuage && faitsNuage[id] !== undefined && faitsNuage[id].region === 'eu'),
      media: null, unite: 'M',
      prix, prixEstime, tarif, vitesse: s === null ? null : s.vitesse, scores: s === null ? {} : s.scores, estimes: s === null ? {} : s.estimes, detail: s === null ? {} : s.detail, sources: s === null ? null : { aa: s.aa, benchlm: s.benchlm }
    })
  }
  calibrer(out)
  // The picture and video models of Kybernos Cloud, while its route is allowed: priced per image and per second of video.
  const creation = nuage !== null && nuage !== undefined && nuage.models !== null && typeof nuage.models === 'object' && Array.isArray(nuage.models.creation) ? nuage.models.creation : []
  const nuageAutorise = (Array.isArray(cles) ? cles : []).some((c) => c.indexOf(routeNuage + '/') === 0)
  if (nuageAutorise) {
    const videos = creation.filter((c) => c !== null && c.kind === 'video' && PRIX_RE.test(String(c.usd)))
    // No public arena for video was readable: a video model has no measured score, so the page ranks them by price and says so.
    const prixMax = videos.length > 0 ? Math.max(...videos.map((c) => Number(c.usd))) : 0
    for (const c of creation) {
      if (c === null || typeof c !== 'object' || (c.kind !== 'image' && c.kind !== 'video') || c.blocked === true || !PRIX_RE.test(String(c.usd))) continue
      const sc = c.kind === 'image' ? scoreImage(snap, c.name, c.id) : (prixMax > 0 ? Math.round((40 + 60 * Number(c.usd) / prixMax) * 10) / 10 : null)
      out.push({
        cle: routeNuage + '/' + c.id, route: routeNuage, id: c.id, nom: c.name || c.id, fournisseur: routeNuage, local: false, zdr: zdr.indexOf(routeNuage) >= 0 || c.zdr === true, europe: ROUTES_EUROPE.indexOf(routeNuage) >= 0 || c.region === 'eu',
        media: c.kind, unite: c.kind === 'video' ? 'second' : 'image', prix: Number(c.usd), prixEstime: false,
        scores: sc === null ? {} : { [c.kind]: sc }, estimes: c.kind === 'video' && sc !== null ? { video: true } : {}, sources: null
      })
    }
  }
  return out
}

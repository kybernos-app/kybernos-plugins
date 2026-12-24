// AI Routing: how Kaby reads a request and picks a model with the benchmark scores (mock-up v8, validated 2026-12-08).
//
//   1. read the request: its FIELD (general, finance, legal, medical, coding, writing, image, video), its LEVEL (draft,
//      normal, expert) and whether it carries PRIVATE data (an ID, bank details, a payslip, a word of the private list);
//   2. the BAR: the best score of that field among the models allowed, minus a margin that depends on the level
//      (draft 28, normal 12, expert 3) and on the « Cheaper ↔ Better » slider (each step moves it by 4);
//   3. the PICK: the cheapest model whose score clears the bar (private data: this computer first, else a provider the
//      person declared « zero data retention »; « Free first »: a free one when one clears the bar);
//   4. the FALLBACKS: the other models above the bar, cheapest first, then the best ones below the bar; after them Kaby
//      asks the person.
//
// Pure: no file, no network, no clock. The host feeds it the models (with their field scores and prices, scores.mjs) and
// the settings; the page draws what it answers.

import { detecterPrivees } from './detection-privee.mjs'

export const FIELDS = ['generic', 'finance', 'legal', 'medical', 'coding', 'writing', 'image', 'video']
export const LEVELS = ['draft', 'normal', 'expert']
/** How the answer is made: direct (a plain reply, no thinking), thinking (reasoning on), agent (the tools, as today). */
export const STYLES = ['direct', 'thinking', 'agent']
/** best, free first, this computer only, or private: this computer and « Mon GPU » (the person's or the team's own GPUs). */
export const MODES = ['best', 'free', 'local', 'private']
export const MARGIN = { draft: 28, normal: 12, expert: 3 }
/** From this price, in dollars per million tokens, a model is dear: being alone ahead is not enough for it to take an ordinary request. */
export const CHER = 5
/** The bar of a plain reply: an absolute score any decent model clears. */
export const BAR_DIRECT = 35
/** How many models the chain keeps (the pick and its fallbacks). */
export const CHAIN_MAX = 10

const norm = (t) => String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").toLowerCase()

// ── Private data, read on this computer before anything leaves it ────────────────────────────────────────────────────────────
// The default rules are in detection-privee.mjs; the wider reading of a #privacy note is `categoriesPrivees`, below.
/** Does the request carry private data? `prives` is the person's private list (names, words). Answers the kinds found (« identity,health »; 'liste'
 *  when only a word of that list is there), or null. */
export const donneesPrivees = (texte, prives = []) => {
  const c = detecterPrivees(texte, prives)
  return c.length === 0 ? null : (c.length === 1 && c[0] === 'list' ? 'liste' : c.join())
}

// ── The memory's #privacy rules and #routing recipes (Auto Mode lot 4, 2026-12-18) ───────────────────────────────────────────
// A #privacy note is read ONCE into a rule (kybernos-memory/routing-notes.mjs) and kept with the note; here it is only applied,
// with the same plain-words detection as above: no model reads the note or the message for it. The categories are kybernos-memory's
// own (a test pins the two lists together).
export const PRIVATE_CATEGORIES = ['identity', 'bank', 'payslip', 'social', 'tax', 'health', 'contact', 'password', 'list']
export const REQUIRES = ['local', 'zdr', 'local_or_zdr', 'eu']
const MOTS_CATEGORIE = {
  // A birth date counts too (real profile, 2026-12-18: « Mme Test, née le 01/01/1970, diabète » went to a cloud model).
  identity: /\b(carte d'?identite|piece d'?identite|id card|identity card|passeports?|passports?|permis de conduire|driving licen[cs]e|date de naissance|date of birth|nee? le \d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|born on \d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\b/,
  bank: /\b(iban|rib|releve d'?identite bancaire|bank details|coordonnees bancaires|numero de carte|card number|compte bancaire|bank account)\b/,
  payslip: /\b(fiches? de paie|bulletins? de (?:salaire|paie)|payslips?|pay slips?)\b/,
  social: /\b(securite sociale|carte vitale|social security|numero de secu)\b/,
  tax: /\b(numero fiscal|avis d'?imposition|tax return|declaration d'?impots?|impots?)\b/,
  health: /\b(patient(?:e|s|es)?|dossiers? medica\w*|medical records?|diagnos\w*|ordonnances?|maladies?|symptomes?|symptoms?|posologie|antecedents?|pathologies?|hospitali\w*|therapies?|diabet\w*|cancers?|tumeurs?|tumou?rs?|hypertension|asthme|asthma|epilepsie|epilepsy|alzheimer|parkinson|vih|hiv|sida|aids|hepatites?|hepatitis|avc|infarctus|chimiotherapie|chemotherapy|insuline|insulin|grossesse|enceinte|pregnan\w*|allergies?|allergy|medicaments?|medications?|prescriptions?|illness(?:es)?|diseases?)\b/,
  password: /\b(mots? de passe|passwords?|mdp)\b/
}

// As wide as a note needs: a wrong IBAN is still one for it.
const IBAN = /\b[a-z]{2}\d{2}(?:\s?[a-z0-9]{4}){2,7}\s?[a-z0-9]{1,4}\b/
const CARTE = /\b(?:\d[ -]?){13,19}\b/
const SECU = /\b[12]\s?\d{2}\s?\d{2}\s?(?:\d{2}|2a|2b)\s?\d{3}\s?\d{3}\s?\d{2}\b/
/** Every category of private data the plain words see in a request (an IBAN, a card or a social security number count too). */
export const categoriesPrivees = (texte, prives = []) => {
  const t = norm(texte)
  const out = new Set()
  for (const c of Object.keys(MOTS_CATEGORIE)) if (MOTS_CATEGORIE[c].test(t)) out.add(c)
  if (IBAN.test(t) || CARTE.test(t.replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ''))) out.add('bank')
  if (SECU.test(t)) out.add('social')
  // A note only makes things stricter: what the default rules see counts for it too.
  for (const c of detecterPrivees(texte, prives)) out.add(c)
  return Array.from(out)
}

/** A rule as stored, made safe: anything unreadable is the strictest rule, « to check ». */
export const regleSure = (r) => {
  const o = r !== null && typeof r === 'object' ? r : {}
  const when = o.when === 'any' ? 'any' : (Array.isArray(o.when) ? o.when.filter((c) => PRIVATE_CATEGORIES.indexOf(c) >= 0) : [])
  const require = Array.isArray(o.require) ? o.require.filter((x) => REQUIRES.indexOf(x) >= 0) : []
  const sure = (when === 'any' || when.length > 0) && require.length > 0
  return sure ? { when, require, check: o.check === true } : { when: 'any', require: ['local_or_zdr'], check: true }
}

/**
 * The #privacy rules a request falls under, merged: `{ local, zdr, eu, notes: [ids], categories }` (each one a constraint that only
 * REMOVES models: local = this computer or My GPU; zdr = local or a provider that keeps nothing; eu = local or hosted in Europe), or null.
 * `regles`: `[{ id, rule }]` as kybernos-memory froze them.
 */
export const reglesApplicables = (texte, regles, prives = []) => {
  if (!Array.isArray(regles) || regles.length === 0) return null
  const cats = categoriesPrivees(texte, prives)
  if (cats.length === 0) return null
  const out = { local: false, zdr: false, eu: false, notes: [], categories: cats }
  for (const x of regles) {
    if (x === null || typeof x !== 'object') continue
    const r = regleSure(x.rule)
    if (r.when !== 'any' && !r.when.some((c) => cats.indexOf(c) >= 0)) continue
    out.notes.push(x.id)
    for (const q of r.require) {
      if (q === 'local') out.local = true
      if (q === 'zdr' || q === 'local_or_zdr') out.zdr = true
      if (q === 'eu') out.eu = true
    }
  }
  return out.notes.length === 0 ? null : out
}

/** The #privacy rules a CHAT is under: those of this message (`mem`, as reglesApplicables gives them) and those an earlier message of the
 *  chat fell under (`ids`). The next model reads the whole chat, so the rule of one message holds for every message after it. */
export const reglesDuChat = (mem, regles, ids) => {
  const avant = (Array.isArray(regles) ? regles : []).filter((x) => x !== null && typeof x === 'object' && Array.isArray(ids) && ids.indexOf(x.id) >= 0 && !(mem !== null && mem.notes.indexOf(x.id) >= 0))
  if (avant.length === 0) return mem
  const out = mem === null ? { local: false, zdr: false, eu: false, notes: [], categories: [] } : { ...mem, notes: mem.notes.slice() }
  for (const x of avant) {
    const q = regleSure(x.rule).require
    out.notes.push(x.id)
    if (q.indexOf('local') >= 0) out.local = true
    if (q.indexOf('zdr') >= 0 || q.indexOf('local_or_zdr') >= 0) out.zdr = true
    if (q.indexOf('eu') >= 0) out.eu = true
  }
  return out
}
/** Whether a model may read what those rules cover. Pure. */
export const conforme = (m, mem) => mem === null || m.local === true || (!mem.local && (!mem.zdr || m.zdr === true) && (!mem.eu || m.europe === true))

/** The model families a #routing recipe prefers for this field, for the chat (`aide` false) or its helpers (subagents, team members). */
export const recetteApplicable = (field, recettes, aide = false) => {
  if (!Array.isArray(recettes)) return null
  for (const x of recettes) {
    const r = x !== null && typeof x === 'object' && x.recipe !== null && typeof x.recipe === 'object' ? x.recipe : null
    if (r === null) continue
    const champs = Array.isArray(r.fields) ? r.fields : []
    if (champs.length > 0 && champs.indexOf(field) < 0) continue
    const fam = (aide ? r.tasks : r.main)
    if (!Array.isArray(fam) || fam.length === 0) continue
    return { id: x.id, familles: fam.filter((f) => typeof f === 'string' && /^[a-z0-9.-]{2,20}$/.test(f)) }
  }
  return null
}

// ── Field and level, in French and English (the « Simple rules » decision model) ────────────────────────────────────────────
const R = {
  video: /\b(videos?|clips?|anim(?:ation|e|er)?s?|reels?|tiktok|court metrage|short film|motion)\b/,
  image: /\b(logos?|images?|illustrations?|dessins?|dessine|photos? de|pictures?|affiches?|posters?|icones?|icons?|visuels?|banniere|banner|miniature|thumbnail)\b/,
  finance: /\b(bilan|financ\w*|ratio|bfr|tresorerie|ifrs|bourse|invest\w*|impots?|tax(?:es)?|marges?|compta\w*|ebitda|budget|cash.?flow|bilan comptable|valuation|valorisation|dcf|p&l|compte de resultat)\b/,
  legal: /\b(contrats?|bail|juridi\w*|clauses?|rgpd|gdpr|legal|droit|litiges?|avocat|lawyer|contract|lease|cgv|statuts|mise en demeure|prud'?hom\w*)\b/,
  medical: /\b(medic\w*|symptomes?|symptoms?|diagnos\w*|sante|health|doses?|posologie|ordonnance|maladie|disease|traitement|treatment|patient(?:e|es|s)?|diabet\w*|allerg\w*|cancer|infirmi\w*|hopital|hospital)\b/,
  coding: /\b(code|bugs?|projet|repo|tests?|api|scripts?|fonctions?|functions?|refactor\w*|debug\w*|typescript|javascript|python|rust|sql|regex|compile|deploy\w*|endpoint|stack ?trace)\b/,
  writing: /\b(redige|rediger|ecris|ecrire|articles?|posts?|newsletter|write|e-?mails?|courriers?|lettres?|letter|texte|blog|resume|traduis|translate|reformule|rewrite)\b/,
}
const DRAFT = /\b(brouillon|draft|rapide|rapidement|quick|idees?|ideas?|esquisse|sketch|vite|simple|petit|basique|test)\b/
const EXPERT = /\b(haute qualite|high quality|final|definiti\w*|impression|print|expert|pointu|precis|precise|ratio|bfr|ifrs|clauses?|risques?|4k|hd|professionnel|professional|approfondi|in.?depth|audit|analyse detaillee|detailed)\b/

/** What « Simple rules » read in a request: `{ field, level }`. */
export const lireParRegles = (texte) => {
  const t = norm(texte)
  let field = 'generic'
  for (const f of ['video', 'image', 'finance', 'legal', 'medical', 'coding', 'writing']) if (R[f].test(t)) { field = f; break }
  let level = 'normal'
  if (DRAFT.test(t)) level = 'draft'
  else if (EXPERT.test(t)) level = 'expert'
  else if (field === 'generic' && t.length < 60) level = 'draft'
  const style = styleParRegles(t, field, level)
  // `agentSur`: the rules SAW an action (a file, a call, code…), not their default « agent » for whatever is left (recette AR-04).
  return { field, level, style, agentSur: style === 'agent' && actionVue(t, field) }
}

const SALUT = /^(bonjour|bonsoir|salut|coucou|hello|hi|hey|merci|thanks|thank you|ok|d'accord|ca va|cava|comment ca va|how are you)\b/
const ACTION = /\b(fichiers?|files?|dossiers?|folders?|cree|creer|create|ecris dans|write to|envoie|envoyer|send|ouvre|open|lance|run|execute|installe|install|cherche sur|search|telecharge|download|planifie|schedule|rappelle|remind|code|bug|script|deploie|deploy|commit|mail|e-mail|calendrier|calendar|site|page|app|appelle|appeler|appelez|telephone|call|phone|sms|whatsapp|telegram|contacts?|messages? a)\b/
/** Where the rules look for an action: the whole of a short request, only its two ends in a long one (a pasted text is read, not obeyed:
 *  its own words « page », « site » or « mail » are no order; recette AR-04, 2026-12-08). */
const zoneAction = (t) => (t.length <= 600 ? t : t.slice(0, 240) + ' \n ' + t.slice(-240))
const actionVue = (t, field) => ACTION.test(zoneAction(t)) || field === 'coding' || field === 'image' || field === 'video'
/** The rules' guess of how to answer: a greeting or a short plain question → direct; expert work → thinking; else agent (the tools, as before). */
export const styleParRegles = (t, field, level) => {
  if (actionVue(t, field)) return 'agent'
  // A greeting is small talk only when nothing follows it (« bonjour, appelle tous mes contacts » is an order: recette AR-05).
  if ((SALUT.test(t) && t.length <= 40) || (field === 'generic' && level === 'draft')) return 'direct'
  if (level === 'expert') return 'thinking'
  return 'agent'
}

/** The whole reading of a request with the rules: field, level and private data. */
export const lireDemande = (texte, { prives = [] } = {}) => {
  const r = lireParRegles(texte)
  const p = donneesPrivees(texte, prives)
  // A document with private data in it is work on that document, never small talk.
  return { field: r.field, level: r.level, style: p !== null && r.style === 'direct' ? 'agent' : r.style, agentSur: r.agentSur === true || p !== null, sensible: p !== null, prive: p }
}

/** What a decision model answered, made safe: an unknown field or level is replaced by the rules' one. */
export const lectureSure = (brut, regles) => {
  const o = brut !== null && typeof brut === 'object' ? brut : {}
  const field = FIELDS.indexOf(o.field) >= 0 ? o.field : regles.field
  let level = LEVELS.indexOf(o.level) >= 0 ? o.level : regles.level
  // A short, plain question the rules read as a draft stays one unless the model says it is expert work (a small model reads « normal » by habit).
  if (regles.level === 'draft' && level === 'normal') level = 'draft'
  // Acting needs the tools: an action the rules SAW (a file, a call, code…) is never turned into a plain reply. Their default « agent » is only
  // a default: the decision model's « direct » wins over it (recette AR-04: « correct the mistakes » in a long text went to an agent).
  let style = STYLES.indexOf(o.style) >= 0 ? o.style : (regles.style || 'agent')
  if (regles.style === 'agent' && style === 'direct' && regles.agentSur !== false) style = 'agent'
  return { field, level, style }
}

/** The prompt sent to a decision model. It never sees anything but the request (the first 1,200 characters). */
export const promptDecision = (texte) => 'You route requests to AI models. Read the request and answer ONLY one line of JSON: ' +
  '{"field": one of ' + JSON.stringify(FIELDS) + ', "level": one of ' + JSON.stringify(LEVELS) + ', "style": one of ' + JSON.stringify(STYLES) + '}. ' +
  'style: direct = a plain reply is enough (greeting, small talk, a quick fact); thinking = it needs careful reasoning; agent = it needs to act (files, tools, the web, code, mail). ' +
  'field: what the request is about (image or video = the person wants a picture or a clip made). ' +
  'level: draft = a quick or rough result is fine; expert = a pointed, high-stakes or final-quality answer; normal otherwise.\n' +
  'Request: ' + JSON.stringify(String(texte).slice(0, 1200))

/** The questions put to a decision model (`POST /v1/decisions`): a choice of field and a choice of level, with what each one means. */
const SENS_FIELD = {
  generic: 'anything not in another field', finance: 'money, accounting, sales figures, prices, leads and deals', legal: 'law, contracts, compliance',
  medical: 'health, medicine', coding: 'software, code, bugs, scripts', writing: 'texts to write or rewrite: e-mails, articles, posts',
  image: 'the person wants a picture made', video: 'the person wants a video clip made'
}
const SENS_STYLE = { direct: 'a plain reply is enough: a greeting, small talk, a quick fact', thinking: 'it needs careful step-by-step reasoning before answering', agent: 'it needs to act: files, tools, the web, code, e-mail, an app' }
const SENS_LEVEL = { draft: 'a quick or rough result is fine', normal: 'an ordinary request', expert: 'pointed, high-stakes or final-quality work' }
export const questionsDecision = () => [
  { type: 'choice', name: 'field', instructions: 'What is the request about?', choices: FIELDS.map((v) => ({ value: v, description: SENS_FIELD[v] })) },
  { type: 'choice', name: 'level', instructions: 'How demanding is the request?', choices: LEVELS.map((v) => ({ value: v, description: SENS_LEVEL[v] })) },
  { type: 'choice', name: 'style', instructions: 'How should it be answered?', choices: STYLES.map((v) => ({ value: v, description: SENS_STYLE[v] })) }
]

/** A decision model's answers as `{ field, level }` (what the rules' safe reading takes), or null when neither reads. */
export const lectureDecision = (body) => {
  const answers = body !== null && typeof body === 'object' && Array.isArray(body.answers) ? body.answers : []
  const o = {}
  for (const a of answers) {
    if (a === null || typeof a !== 'object') continue
    if (a.name === 'field' && typeof a.choice === 'string') o.field = a.choice
    if (a.name === 'level' && typeof a.choice === 'string') o.level = a.choice
    if (a.name === 'style' && typeof a.choice === 'string') o.style = a.choice
  }
  return o.field === undefined && o.level === undefined && o.style === undefined ? null : o
}

/** The JSON object inside a model's answer, or null. */
export const jsonDansTexte = (texte) => {
  const s = String(texte === undefined || texte === null ? '' : texte)
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try { const o = JSON.parse(s.slice(a, b + 1)); return o !== null && typeof o === 'object' ? o : null } catch (e) { return null }
}

// ── The pick ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const media = (f) => (f === 'image' || f === 'video' ? f : null)
/** A price that is not known sorts after every known one (never taken for free). */
/** Tokens a second under which a model is « slow » (about the median at Artificial Analysis is 60). */
export const LENT = 50
const prixTri = (m) => (typeof m.prix === 'number' && Number.isFinite(m.prix) ? m.prix : Number.POSITIVE_INFINITY)

/**
 * @param {{ field: string, level: string, sensible?: boolean }} sig what was read
 * @param {Array<{ cle: string, prix: number|null, local?: boolean, zdr?: boolean, media?: string|null, scores: object }>} modeles
 * @param {{ biais?: number, vite?: number, mode?: string, epingles?: object, prive?: boolean }} opts biais -2..2 (Cheaper..Better); vite 0..1 (the Faster weight); prive false
 *        turns the private-data rule off (the switch of the page)
 * @returns {{ list, bar, pick, ok, chain, raison, n }}
 */
export const decider = (sig, modeles, opts = {}) => {
  const biais = Number.isFinite(opts.biais) ? Math.max(-2, Math.min(2, Math.round(opts.biais))) : 0
  const mode = MODES.indexOf(opts.mode) >= 0 ? opts.mode : 'best'
  const level = LEVELS.indexOf(sig.level) >= 0 ? sig.level : 'normal'
  const f = FIELDS.indexOf(sig.field) >= 0 ? sig.field : 'generic'
  const privee = sig.sensible === true && opts.prive !== false
  // A #privacy rule of the memory this request falls under (reglesApplicables): it only takes models away, whatever else is set.
  const mem = opts.memoire !== null && typeof opts.memoire === 'object' && (opts.memoire.local || opts.memoire.zdr || opts.memoire.eu) ? opts.memoire : null
  const avantOptions = (Array.isArray(modeles) ? modeles : [])
    .filter((m) => m !== null && typeof m === 'object' && typeof m.cle === 'string')
    .filter((m) => (media(f) ? m.media === f : !m.media))
    .filter((m) => !privee || m.local === true || m.zdr === true)
    .filter((m) => (mode === 'local' ? m.local === true && m.gpu !== true : true))
    .filter((m) => (mode === 'private' ? m.local === true : true))
    // « Mon GPU » is paid by the credits and wakes a GPU: only a private request (the mode, or private data) goes there.
    .filter((m) => m.gpu !== true || mode === 'private' || privee || opts.machinesSeul === true || mem !== null)
  const pool = avantOptions
    // The two options of the page (Miled, 2026-12-08, both off by default): only providers that keep no data, only hosting in Europe.
    // This computer's own models count for both: nothing leaves it.
    .filter((m) => opts.zdrTout !== true || m.local === true || m.zdr === true)
    .filter((m) => opts.europe !== true || m.local === true || m.europe === true)
    // « Free » as a constraint of Auto Mode (the model picker's chip): nothing that costs more, a model of the person's machines included.
    .filter((m) => opts.gratuitSeul !== true || m.prix === 0)
    // « On my machines » as a constraint of Auto Mode only: this computer or « My GPU » (a model picked by hand is not routed, so not held).
    .filter((m) => opts.machinesSeul !== true || m.local === true)
    .filter((m) => conforme(m, mem))
  // An explicit choice needs permission, not a benchmark score.
  if (opts.eligible instanceof Set) for (const model of pool) opts.eligible.add(model.cle)
  const list = pool
    // A private model the rankings do not know (a GPU's open model, a local one) still answers a private request, after every scored one.
    .map((m) => ({ m, sc: m.scores !== null && typeof m.scores === 'object' && Number.isFinite(m.scores[f]) ? m.scores[f] : ((mode === 'private' || privee || mem !== null) && m.local === true ? 0 : null) }))
    .filter((x) => x.sc !== null)
    .sort((a, b) => b.sc - a.sc || prixTri(a.m) - prixTri(b.m) || (a.m.cle < b.m.cle ? -1 : 1))
  // The best model the two options left out, when it scores above every one kept: the page says so (Miled, 2026-12-09: « ZDR only » hid
  // every GPT-6.2 and the card gave no reason).
  const score = (m) => (m.scores !== null && typeof m.scores === 'object' && Number.isFinite(m.scores[f]) ? m.scores[f] : null)
  const horsOptions = avantOptions.filter((m) => pool.indexOf(m) < 0 && score(m) !== null).sort((a, b) => score(b) - score(a) || prixTri(a) - prixTri(b) || a.cle.length - b.cle.length)[0]
  const ecarte = horsOptions === undefined || (list.length > 0 && score(horsOptions) <= list[0].sc) ? null
    : { cle: horsOptions.cle, nom: horsOptions.nom || horsOptions.cle, score: Math.round(score(horsOptions) * 10) / 10, cause: opts.zdrTout === true && horsOptions.local !== true && horsOptions.zdr !== true ? 'zdr' : (opts.europe === true && horsOptions.local !== true && horsOptions.europe !== true ? 'europe' : (opts.gratuitSeul === true && horsOptions.prix !== 0 ? 'gratuit' : (opts.machinesSeul === true && horsOptions.local !== true ? 'machines' : 'memoire'))) }
  if (list.length === 0) return { ecarte, list, bar: 0, pick: null, ok: [], chain: [], raison: mem !== null ? 'memoire-aucun' : privee ? 'prive-aucun' : (mode === 'local' ? 'local-aucun' : mode === 'private' ? 'private-aucun' : (opts.zdrTout === true ? 'zdr-aucun' : (opts.europe === true ? 'europe-aucun' : (opts.gratuitSeul === true ? 'gratuit-aucun' : (opts.machinesSeul === true ? 'machines-aucun' : 'aucun'))))), n: 0, sansScore: pool.length }
  // One model alone ahead must not make itself the only choice of an ordinary request: seen on 2026-12-22, the dearest model of the list ($19 per million
  // tokens, 13 points ahead) took « add this contact » and spent 0.6 $ a message. The next score then sets the bar, when it is close enough (within twice
  // the margin). Only for a dear model (CHER); an expert request, or a preference for « Better », keeps the best.
  let top = list[0].sc
  const marge = Math.max(1, MARGIN[level] - biais * 4)
  const second = list.find((x) => x.sc < top)
  if (level !== 'expert' && biais <= 0 && prixTri(list[0].m) >= CHER && second !== undefined && top - second.sc > marge && top - second.sc <= 2 * marge) top = second.sc
  // A plain reply (a greeting, small talk, a quick fact) needs no strong model: any decent one clears the bar, and the cheapest wins
  // (Miled, 2026-12-08: « bonjour » must not go to Haiku when many models cost far less).
  const barRelative = Math.max(0, Math.round((top - marge) * 10) / 10)
  const bar = sig.style === 'direct' ? Math.min(barRelative, BAR_DIRECT + biais * 5) : barRelative
  let ok = list.filter((x) => x.sc >= bar)
  const assezBons = ok
  if (privee || mem !== null) { const l = ok.filter((x) => x.m.local === true); if (l.length > 0) ok = l }
  if (mode === 'free') { const g = ok.filter((x) => x.m.prix === 0); if (g.length > 0) ok = g }
  // The account's budget turns paid calls away (kybernos-cloud's seam): only a free model can answer, so the free ones are the choice whatever
  // the bar, the best of them first; a paid pick would only lose the turn (recette 2026-12-12, I.14). No free model: unchanged.
  const budgetVide = opts.budgetVide === true && list.some((x) => x.m.prix === 0)
  if (budgetVide) ok = list.filter((x) => x.m.prix === 0)
  // At the same price, the lightest model that clears the bar: a subscription's quota or a free model's limits are kept for what needs more.
  // With a « Faster » weight (the routing triangle), price and speed share the choice by rank: the cheaper and the faster, the better;
  // a model with no speed measured counts as the middle one.
  const vite = Number.isFinite(opts.vite) ? Math.max(0, Math.min(1, opts.vite)) : 0
  // A model measured slower than LENT tokens a second comes after every other one, whatever the corner: cheap must not mean a long wait
  // (Miled, 2026-12-08: Gemma 4 31B at 30 tokens a second for a « bonjour »). With nothing else above the bar it still answers.
  const lent = (x) => Number.isFinite(x.m.vitesse) && x.m.vitesse > 0 && x.m.vitesse < LENT
  let parPrix = (a, b) => (lent(a) ? 1 : 0) - (lent(b) ? 1 : 0) || prixTri(a.m) - prixTri(b.m) || a.sc - b.sc
  if (vite > 0 && ok.length > 1) {
    const rangDe = (cmp) => { const r = new Map(); ok.slice().sort(cmp).forEach((x, i) => r.set(x, ok.length > 1 ? i / (ok.length - 1) : 0)); return r }
    const rp = rangDe(parPrix)
    const mesures = ok.filter((x) => Number.isFinite(x.m.vitesse))
    const rv = new Map()
    mesures.slice().sort((a, b) => b.m.vitesse - a.m.vitesse).forEach((x, i) => rv.set(x, mesures.length > 1 ? i / (mesures.length - 1) : 0))
    const cout = (x) => (1 - vite) * rp.get(x) + vite * (rv.has(x) ? rv.get(x) : 0.5)
    const avant = parPrix
    parPrix = (a, b) => (lent(a) ? 1 : 0) - (lent(b) ? 1 : 0) || cout(a) - cout(b) || avant(a, b)
  }
  const epingle = opts.epingles !== null && typeof opts.epingles === 'object' ? opts.epingles[f + '/' + level] : undefined
  const pin = typeof epingle === 'string' && !budgetVide ? list.find((x) => x.m.cle === epingle) : undefined
  if (budgetVide) parPrix = (a, b) => (lent(a) ? 1 : 0) - (lent(b) ? 1 : 0) || b.sc - a.sc
  // A #routing recipe of the memory (« for code, Opus leads »): among the models left (the « A » list and every constraint), the best
  // one of the families it names, when one scores; never over a pin, an empty budget or private data kept on this computer.
  const rec = opts.recette !== null && typeof opts.recette === 'object' && Array.isArray(opts.recette.familles) && opts.recette.familles.length > 0 ? opts.recette : null
  const deLaRecette = (x) => rec !== null && rec.familles.some((fa) => new RegExp('(^|[^a-z0-9])' + fa.replace(/[.]/g, '\\.') + '([^a-z0-9]|$)').test(norm(x.m.cle + ' ' + (x.m.nom || ''))))
  const parRecette = pin === undefined && !budgetVide && !(privee && ok.some((x) => x.m.local === true)) ? list.filter(deLaRecette).sort((a, b) => b.sc - a.sc || parPrix(a, b))[0] : undefined
  const pick = pin !== undefined ? pin : (parRecette !== undefined ? parRecette : ok.slice().sort(parPrix)[0])
  const rest = ok.filter((x) => x !== pick).sort(parPrix)
  // Private data narrowed the choice to this computer's models: the others good enough come next, the cheapest first, before the rest by score
  // (routing recette, 2026-12-18: the dearest model of all was the first fallback of a one-line patient message).
  const ecartes = assezBons.filter((x) => ok.indexOf(x) < 0 && x !== pick).sort(parPrix)
  const below = ecartes.concat(list.filter((x) => ok.indexOf(x) < 0 && x !== pick && ecartes.indexOf(x) < 0))
  // What comes after a recipe's model is first another one the recipe names.
  const memeRecette = parRecette === undefined ? [] : list.filter((x) => x !== pick && deLaRecette(x)).sort((a, b) => b.sc - a.sc || parPrix(a, b))
  const apres = (l) => l.filter((x) => memeRecette.indexOf(x) < 0)
  const chain = [pick].concat(memeRecette, apres(rest), apres(below)).slice(0, CHAIN_MAX)
  const raison = pin !== undefined ? 'epingle' : (parRecette !== undefined ? 'recette' : (mem !== null ? 'memoire' : (privee ? 'prive' : (budgetVide ? 'budget' : level))))
  return { list, bar, pick, ok, chain, raison, n: ok.length, vite, sansScore: pool.length - list.length, sansNote: pool.filter((m) => !list.some((x) => x.m === m)).map((m) => m.cle), ecarte, memoire: mem === null ? null : mem.notes, recette: parRecette !== undefined ? rec.id : null, famille: parRecette !== undefined ? list.filter(deLaRecette).map((x) => x.m.cle) : [] }
}

const RANG_STYLE = { direct: 0, agent: 1, thinking: 2 }
/** Whether the second style asks for more thinking than the first. Pure. */
export const plusDeReflexion = (avant, style) => (RANG_STYLE[style] ?? 1) > (RANG_STYLE[avant] ?? 1)

/**
 * What a chat already answered by `courant` does with a new message (owner, 2026-12-19: « Auto reads each message again and changes model
 * when the request gets harder »). It moves up when its model is under this request's bar; for anything easier it keeps the model while the
 * provider's cache is warm: a change reads the whole chat again at full price. Pure.
 * @param {object} o.vue     this message's decision (vueDecision)
 * @param {string} o.courant the model the chat is on
 * @param {boolean} o.chaud  whether its cache is still warm
 * @param {boolean} o.muet  whether its provider is known to serve no cache at all: nothing is lost by moving
 * @param {object|null} o.avant the reading the chat was under before this message
 * @param {string[]} o.deja  the chat's other models whose cache is still warm, the latest first: one good enough is better than a new one
 * @param {boolean} o.prive  whether the rules on private data are what keeps `courant` out
 * @param {boolean} o.sansNote whether `courant` is allowed but has no score for this field
 * @returns {{ pick: string|null, suite: string, retour?: string }} `suite`: none, privacy, left-out, unscored, budget, pinned, recipe, harder, below
 *          (it moves), warm, same (it stays), cold, uncached (its cache is gone, or it never had one, and another model suits better)
 */
export const suiteDuChat = ({ vue, courant, chaud = false, muet = false, avant = null, deja = [], prive = false, sansNote = false }) => {
  if (vue.pick === null) return { pick: null, suite: 'none' }
  const ligne = (c) => vue.list.find((l) => l.cle === c)
  const la = ligne(courant)
  const assez = (l) => l !== undefined && l.score >= vue.bar
  const rang = (l) => LEVELS.indexOf(l)
  const plusDur = avant === null || rang(vue.level) > rang(avant.level) || vue.field !== avant.field
  const bouger = (suite) => {
    const r = suite === 'budget' || suite === 'pinned' || suite === 'recipe' ? undefined : deja.find((c) => c !== courant && assez(ligne(c)))
    return r === undefined || r === vue.pick ? { pick: vue.pick, suite } : { pick: r, suite, retour: r }
  }
  if (la === undefined) return bouger(prive ? 'privacy' : (sansNote ? 'unscored' : 'left-out'))
  if (vue.pick === courant) return { pick: courant, suite: chaud ? 'warm' : 'same' }
  if (vue.raison === 'budget' && la.prix !== 0) return bouger('budget')
  // A pin or a #routing recipe holds in the middle of a chat too, but not for a question easier than the one before: no back and forth.
  const voulu = vue.field !== 'generic' && (plusDur || rang(vue.level) >= rang(avant.level))
  if (voulu && vue.raison === 'epingle') return bouger('pinned')
  if (voulu && vue.raison === 'recette' && (vue.famille || []).indexOf(courant) < 0) return bouger('recipe')
  if (!assez(la)) return bouger(plusDur ? 'harder' : 'below')
  return chaud ? { pick: courant, suite: 'warm' } : bouger(muet ? 'uncached' : 'cold')
}

/** The model a decision row names, as its last segment (`anthropic/claude-opus-5-5` and `claude-opus-5-5` are one model), tag and GPU instance stripped. */
const cleModele = (x) => {
  const brut = String((x !== null && typeof x === 'object' && x.nom) || (x !== null && typeof x === 'object' && x.cle) || '')
    .replace(/@[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, '')
  const dernier = brut.split('/').filter((s) => s !== '').pop() || brut
  return norm(dernier.replace(/:[A-Za-z0-9._-]+$/, '')).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/**
 * One bubble per model for the score × price map (lot 2026-12-13, 1b): the same model served by several providers drew
 * several bubbles. Per model, the best score wins, then the cheapest offer at equal score (an unknown price sorts last);
 * the order of first appearance is kept. A protected key — the pick, then the chain, in that order — always represents
 * its model, so the bubble the map labels as the pick never becomes a different provider's offer. The full list stays
 * the decision's `list` (ranking, fallbacks); this only changes what the map draws.
 */
export const bullesParModele = (list, protegees = []) => {
  const garde = new Map()
  const ordre = []
  const prixDe = (x) => (typeof x.prix === 'number' && Number.isFinite(x.prix) ? x.prix : Number.POSITIVE_INFINITY)
  const scoreDe = (x) => (typeof x.score === 'number' && Number.isFinite(x.score) ? x.score : Number.NEGATIVE_INFINITY)
  const mieux = (a, b) => {
    if (scoreDe(a) !== scoreDe(b)) return scoreDe(a) > scoreDe(b)
    if (prixDe(a) !== prixDe(b)) return prixDe(a) < prixDe(b)
    return String(a.cle || '') < String(b.cle || '')
  }
  const rangProtege = (x) => protegees.indexOf(x.cle)
  ;(Array.isArray(list) ? list : []).forEach((x, i) => {
    if (x === null || typeof x !== 'object') return
    const k = cleModele(x) || ('#' + i)
    const cur = garde.get(k)
    if (cur === undefined) { garde.set(k, x); ordre.push(k); return }
    const rpCur = rangProtege(cur)
    const rpNouveau = rangProtege(x)
    if (rpNouveau >= 0 && (rpCur < 0 || rpNouveau < rpCur)) garde.set(k, x)
    else if (rpCur < 0 && rpNouveau < 0 && mieux(x, cur)) garde.set(k, x)
  })
  return ordre.map((k) => garde.get(k))
}

/** The decision as the page and the files carry it (no model object, only what is shown). */
export const vueDecision = (sig, r) => {
  const ligne = (x) => ({ cle: x.m.cle, nom: x.m.nom || x.m.cle, fournisseur: x.m.fournisseur || '', prix: x.m.prix, unite: x.m.unite || 'M', local: x.m.local === true, abonnement: x.m.abonnement === true, zdr: x.m.zdr === true, europe: x.m.europe === true, score: Math.round(x.sc * 10) / 10, estime: x.m.estimes !== undefined && x.m.estimes !== null && x.m.estimes[sig.field] === true, prixEstime: x.m.prixEstime === true, tarif: x.m.tarif || null, vitesse: Number.isFinite(x.m.vitesse) ? x.m.vitesse : null, sources: x.m.sources || null, auDessus: r.ok.indexOf(x) >= 0 })
  const lignes = r.list.map(ligne)
  return {
    field: sig.field, level: sig.level, sensible: sig.sensible === true,
    memoire: r.memoire || null, recette: r.recette || null, famille: r.famille || [],
    bar: r.bar, raison: r.raison, n: r.n, vite: r.vite || 0, sansScore: r.sansScore || 0, ecarte: r.ecarte || null,
    pick: r.pick ? r.pick.m.cle : null,
    chain: r.chain.map((x) => x.m.cle),
    list: lignes,
    bulles: bullesParModele(lignes, [r.pick ? r.pick.m.cle : null].concat(r.chain.map((x) => x.m.cle)))
  }
}

/**
 * Why AI Routing put `cle` where it is, in a few facts the pages and the tools turn into one sentence (owner, 2026-12-10: « the router
 * must say briefly why it used that model, above all for pictures and videos »). Read from the decision as it is kept (`vueDecision`),
 * so a decision on disk explains itself without the scores at hand. Null when the decision does not list that model.
 * `code`: pinned (pinned on the page), private (private data: local or no-retention only), top-cheapest (best score and lowest price of
 * those above the bar), cheapest (the lowest price above the bar), top (the best score), balance (above the bar, chosen for price and speed),
 * below (under the quality bar: a fallback). `score` and `best` are the field's scores out of 100; `prix` and `unite` the price as listed.
 */
export const pourquoiChoix = (vue, cle) => {
  if (vue === null || typeof vue !== 'object' || !Array.isArray(vue.list)) return null
  const x = vue.list.find((l) => l !== null && typeof l === 'object' && l.cle === cle)
  if (x === undefined) return null
  const ok = vue.list.filter((l) => l.auDessus === true)
  const best = vue.list.reduce((m, l) => (Number.isFinite(l.score) && l.score > m ? l.score : m), -Infinity)
  const prixOk = ok.map((l) => l.prix).filter((p) => typeof p === 'number' && Number.isFinite(p))
  const moinsCher = prixOk.length > 0 && typeof x.prix === 'number' && x.prix <= Math.min(...prixOk)
  const top = Number.isFinite(x.score) && x.score >= best
  const code = vue.pick === cle && vue.raison === 'epingle' ? 'pinned'
    : (vue.pick === cle && vue.raison === 'prive' ? 'private'
      : vue.pick === cle && vue.raison === 'budget' ? 'budget'
      : (x.auDessus !== true ? 'below' : (top && moinsCher ? 'top-cheapest' : (moinsCher ? 'cheapest' : (top ? 'top' : 'balance')))))
  return { code, field: vue.field || null, level: vue.level || null, score: Number.isFinite(x.score) ? x.score : null, best: Number.isFinite(best) ? best : null, prix: typeof x.prix === 'number' ? x.prix : null, unite: x.unite || 'M', n: ok.length }
}

/** The same facts as one short English sentence, for a tool's answer (the agent says it in the person's language). */
export const phrasePourquoi = (w) => {
  if (w === null || typeof w !== 'object') return ''
  const prix = typeof w.prix === 'number' ? (w.prix === 0 ? 'free' : '$' + (w.prix >= 0.1 ? Number(w.prix.toFixed(2)) : Number(w.prix.toPrecision(2))) + (w.unite === 'M' ? ' per million tokens' : (w.unite ? ' per ' + w.unite : ''))) : 'price unknown'
  const sc = w.score !== null ? 'quality ' + Math.round(w.score) + '/100' : 'quality not scored'
  const quoi = w.code === 'pinned' ? 'pinned in AI Routing'
    : (w.code === 'private' ? 'private data: only a local or no-retention model may see it'
      : w.code === 'budget' ? 'the plan\'s quota is used up: the best free model answers'
      : (w.code === 'top-cheapest' ? 'best quality and lowest price'
        : (w.code === 'cheapest' ? 'lowest price among the ' + w.n + ' models good enough for this request' + (w.best !== null ? ' (best quality is ' + Math.round(w.best) + '/100)' : '')
          : (w.code === 'top' ? 'best quality for this request'
            : (w.code === 'below' ? 'a fallback, below the quality bar' : 'good enough for this request, chosen for price and speed')))))
  return quoi + ' — ' + sc + ', ' + prix
}

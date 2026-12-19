// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// routing-notes — what a tagged lesson tells AI Routing (Auto Mode lot 4, 2026-12-18).
//
// Two tags steer the routing:
//   · #privacy — a FIXED rule. When the tag is put on a lesson, its text is read ONCE, here, with plain words (no model), into
//     `privacyRule: { when, require, check, of, at }`, written on the lesson's own line. The routing (kybernos-auto) applies it as it
//     is, with its own private-data detection: nothing reads the text again at each message. The rule changes only when the text
//     changes (`of` is the text's fingerprint) or the tag goes.
//       when    'any' (any private data the routing detects) or a list of PRIVATE_CATEGORIES
//       require a list among REQUIRES: 'local' (this computer or My GPU), 'zdr' (a provider that keeps nothing, or local),
//               'local_or_zdr' (the same, the strict default), 'eu' (hosted in Europe, or local)
//       check   true when the words were not clear: the rule is then the strictest (local_or_zdr), « to check » on the page
//     A rule can only make the routing stricter: it removes models, it never adds one.
//   · #routing — a RECIPE, read once the same way into `routingRecipe: { fields, main, tasks, of, at }`: the fields it is about
//     (empty = any), the model names the main chat should prefer, the ones its helpers (subagents, team members) should prefer.
//     The routing prefers them among the models good enough for the request, inside the « A » list and every constraint.
//
// The categories must stay the routing's own (kybernos-auto/routing.mjs `categoriePrivee`): a test pins the two lists together.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
import { createHash } from 'node:crypto'

export const PRIVATE_CATEGORIES = ['identity', 'bank', 'payslip', 'social', 'tax', 'health', 'contact', 'password', 'list']
export const REQUIRES = ['local', 'zdr', 'local_or_zdr', 'eu']
export const RECIPE_FIELDS = ['finance', 'legal', 'medical', 'coding', 'writing', 'image', 'video']

const norm = (t) => String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").toLowerCase()

/** The fingerprint of a note's text: the rule read from it is kept while it is the same (spaces and case do not count). */
export const empreinte = (text) => createHash('sha1').update(norm(text).replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12)

// What the note is about: the routing's categories, in French and English.
const QUOI = {
  health: /\b(patient(?:e|s|es)?|sante|health|medic\w*|dossiers? medica\w*|ordonnances?|maladies?|diagnostics?|soins?|hopital|hospital|therap\w*)\b/,
  bank: /\b(banque|bancaires?|bank\w*|iban|rib|cartes? bancaires?|credit cards?|comptes? bancaires?)\b/,
  identity: /\b(identite|identity|passeports?|passports?|permis de conduire|driving licen[cs]e|pieces? d'?identite|id cards?)\b/,
  payslip: /\b(fiches? de paie|bulletins? de (?:salaire|paie)|payslips?|salaires?|salary|salaries)\b/,
  social: /\b(securite sociale|carte vitale|social security|numeros? de secu)\b/,
  tax: /\b(impots?|fiscal\w*|tax(?:es)?|avis d'?imposition)\b/,
  contact: /\b(adresses? (?:postales?|personnelles?)|coordonnees(?! bancaires)|numeros? de telephone|telephones?|phone numbers?|home address(?:es)?|postal address(?:es)?|contact details)\b/,
  password: /\b(mots? de passe|passwords?|secrets?|identifiants?|credentials?)\b/,
  list: /\b(liste privee|private list)\b/
}
const TOUT = /\b(donnees? (?:personnelles|privees|sensibles|clients?)|personal data|private data|sensitive data|client data|customer data|toutes? (?:mes|les) donnees|all (?:my|the) data|rien de prive)\b/
// What the note asks for.
const LOCAL = /\b((?:sur|hors de) (?:mes|nos) machines|(?:on|off|outside) my machines|cet ordinateur|this computer|mon gpu|my gpu|en local|localement|locally|on[- ]device|ne (?:doit|doivent) (?:jamais )?(?:sortir|quitter)|never leaves?|must not leave|stay on my)\b/
const ZDR = /\b(zdr|zero data retention|sans conservation|no data kept|(?:jamais|never|pas|aucun\w*|no|not) (?:\w+ ){0,3}(?:gard\w*|conserv\w*|kept|keep|stor\w*|retain\w*|retention|enregistr\w*))\b/
const EU = /\b(europe\w*|en ue|dans l'?ue|in the eu|\beu\b|rgpd|gdpr|heberg\w* en france|hosted in france)\b/

/** A #privacy note's words, read once into a rule. Unclear words give the strictest rule, marked « to check ». */
export const traduirePrivacy = (text) => {
  const t = norm(text)
  const cats = PRIVATE_CATEGORIES.filter((c) => QUOI[c].test(t))
  const when = cats.length === 0 || TOUT.test(t) ? 'any' : cats
  const local = LOCAL.test(t)
  const zdr = ZDR.test(t)
  const eu = EU.test(t)
  const require = []
  if (local && zdr) require.push('local_or_zdr')
  else if (local) require.push('local')
  else if (zdr) require.push('zdr')
  if (eu) require.push('eu')
  // Nothing clear about where the data may go, or about what data: the strictest rule, to be checked by the person.
  const check = require.length === 0 || (cats.length === 0 && !TOUT.test(t))
  return { when, require: require.length === 0 ? ['local_or_zdr'] : require, check }
}

// The models a recipe names, by family (lower case, as they appear in a model's id).
const FAMILLES = ['opus', 'sonnet', 'haiku', 'fable', 'claude', 'gpt', 'codex', 'deepseek', 'qwen', 'mistral', 'magistral', 'codestral', 'llama', 'gemini', 'gemma', 'kimi', 'glm', 'flint', 'liquid', 'grok', 'minimax', 'jev']
const FAMILLE = new RegExp('\\b(' + FAMILLES.join('|') + ')\\b', 'g')
const CHAMPS = {
  coding: /\b(code|coder|coding|bugs?|dev\w*|programm\w*|scripts?|tests?|refactor\w*)\b/,
  image: /\b(images?|logos?|illustrations?|photos?|dessins?|pictures?|visuels?)\b/,
  video: /\b(videos?|clips?|animations?)\b/,
  writing: /\b(redaction|rediger|ecrire|textes?|articles?|e-?mails?|writing|write|posts?|newsletter)\b/,
  finance: /\b(financ\w*|compta\w*|bilan|budget|invest\w*)\b/,
  legal: /\b(juridi\w*|contrats?|legal|droit|clauses?|contracts?)\b/,
  medical: /\b(medic\w*|sante|health|patients?)\b/
}
// Where the helpers' models start: « des workers DeepSeek », « subagents on Qwen », « l'équipe sur GLM ».
const AIDES = /\b(workers?|sous-agents?|subagents?|agents? secondaires?|helpers?|membres?|members?|equipes?|teams?|taches?|tasks?)\b/

/** A #routing note's words, read once into a recipe: the fields it is about and the model names to prefer, for the chat and its helpers. */
export const traduireRecette = (text) => {
  const t = norm(text)
  const fields = RECIPE_FIELDS.filter((f) => CHAMPS[f].test(t))
  const aide = AIDES.exec(t)
  const coupe = aide === null ? t.length : aide.index
  const noms = (s) => { const out = []; for (const m of s.matchAll(FAMILLE)) if (out.indexOf(m[1]) < 0) out.push(m[1]); return out }
  const main = noms(t.slice(0, coupe))
  const tasks = aide === null ? [] : noms(t.slice(coupe))
  return { fields, main, tasks, check: main.length === 0 && tasks.length === 0 }
}

/**
 * Puts on a lesson (in place) what its tags make of it, read from its text only when that text is new: `privacyRule` for #privacy,
 * `routingRecipe` for #routing; a tag gone takes its rule away. Returns true when the lesson changed.
 */
export const figerRegles = (lesson, now = new Date()) => {
  if (lesson === null || typeof lesson !== 'object' || typeof lesson.text !== 'string') return false
  const tags = Array.isArray(lesson.tags) ? lesson.tags : []
  const of = empreinte(lesson.text)
  let change = false
  const at = now.toISOString()
  if (tags.indexOf('privacy') >= 0) {
    const r = lesson.privacyRule
    if (r === null || typeof r !== 'object' || r.of !== of) { lesson.privacyRule = { ...traduirePrivacy(lesson.text), of, at }; change = true }
  } else if (lesson.privacyRule !== undefined) { delete lesson.privacyRule; change = true }
  if (tags.indexOf('routing') >= 0) {
    const r = lesson.routingRecipe
    if (r === null || typeof r !== 'object' || r.of !== of) { lesson.routingRecipe = { ...traduireRecette(lesson.text), of, at }; change = true }
  } else if (lesson.routingRecipe !== undefined) { delete lesson.routingRecipe; change = true }
  return change
}

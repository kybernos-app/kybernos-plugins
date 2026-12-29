// The rules a person writes in a sentence (« If a deal is over 2,000 €, schedule a call »): how one is kept, read, said and judged. Pure: no storage, no clock, no model.
//
//   spec = { on, ev, conds, eff, who, act, kind }
//     on      what it is about: product | deal | company | contact | support_ticket, skill, or a table of rule-subjects.mjs (`SUBJECTS`)
//     ev      'save' (created or changed) or 'create'
//     conds   all of them must hold:  { k, op, v } a measure · { f } a state or a gesture · { n, v, l } a field that says this value (`l`: how it is shown)
//     eff     block  the write is refused, whoever makes it
//             ask    an agent's write waits for the person (held.mjs)
//             act    once it is written, something is done, once per record (rules.mjs)
//             guide  words the agents read; nothing enforces them
//     who     all | agents
//     act     for `act`: the person's own words; kind: call | message | task, or person (a ticket handed to somebody)
//
// A view of a record (`view`) is a flat row the host makes: { row, was, moved: { drop, gap }, did: ['sell'|'gone'], made }. `drop` and `gap` only exist while a price or a stock changes, so they
// are never true of a record at rest; the other conditions can be, and a rule plays when a change MAKES them true: a record already outside a rule can still be corrected.
//
// The reader is a small grammar, French and English. What it does not understand it says (`unread`) and never guesses; a rule with something unread is not switched on.

import { WORK, isWork } from './rule-subjects.mjs'
import { isPlain } from './text.mjs'

export const EFFECTS = Object.freeze(['block', 'ask', 'act', 'guide'])
export const STATES = Object.freeze(['draft', 'active', 'paused'])
export const KINDS = Object.freeze(['call', 'message', 'task', 'person'])
/** Only a ticket is handed to a person. */
export const kindOf = (on, kind) => (KINDS.includes(kind) && (kind !== 'person' || on === 'support_ticket') ? kind : 'task')
export const OPS = Object.freeze(['>', '>=', '<'])
export const PHRASE_MAX = 400
const ACT_MAX = 200
const CONDS_MAX = 6

const m = (k, unit, re, en, fr, more) => ({ k, unit, re, label: { en, fr }, ...more })
const f = (k, re, en, fr, more) => ({ k, re, label: { en, fr }, ...more })
const PEOPLE = m('people', 'contact', /contacts?|people/, 'Contacts', 'Contacts')

/** What a rule can be about. `m`: what is measured (`moves`: only while it changes). `f`: states of the record, or gestures (`does`). `n`: fields compared with a word. */
export const SUBJECTS = Object.freeze({
  product: {
    app: 'products', one: { en: 'a product', fr: 'un produit' }, re: /produits?|products?|articles?|items?|stocks?|photos?|marges?|margins?|prix|prices?/,
    m: [
      m('drop', '%', /baiss\w*|remises?|reductions?|lower\w*|drops?|cut\w*|discounts?/, 'Price drop', 'Baisse du prix', { moves: true }),
      m('gap', 'unit', /(ecart|comptage|corrig\w+|ajust\w+|change)(?=.*stock)|stock( \w+)? (change|bouge|moves)\w*|(count\w*|correct\w*|adjust\w*|moves?|changes?)(?=.*stock)/, 'Stock gap', 'Écart de stock', { moves: true }),
      m('margin', '%', /marges?|margins?/, 'Margin', 'Marge'),
      m('stock', 'unit', /stocks?|il reste|left/, 'Stock', 'Stock'),
      m('cost', 'money', /couts?|costs?/, 'Cost', 'Coût'),
      m('price', 'money', /prix|prices?/, 'Price', 'Prix'),
    ],
    f: [
      f('sell', /(mis\w*|met\w*)( (un|le|ce) produit)? en vente|publi\w+|\b(put\w*|goes?)( (a|the) product)? on sale|sold online/, 'put on sale', 'mis en vente', { does: true }),
      f('gone', /(retir\w+|supprim\w+|archiv\w+)( ou (retir\w+|supprim\w+))?|(remov\w+|delet\w+|tak\w+ (off|away))( or (remov\w+|delet\w+))?/, 'taken off or deleted', 'retiré ou supprimé', { does: true }),
      f('nophoto', /(sans|pas de|aucune) photos?|(without|no) (a )?(photo|picture)s?/, 'without a photo', 'sans photo'),
    ],
    n: ['category', 'status'],
  },
  deal: {
    app: 'crm', one: { en: 'a deal', fr: 'une affaire' }, re: /affaires?|deals?|opportunites?|opportunit(y|ies)/,
    m: [
      m('silent', 'day', /(n a |n est )?(pas|sans|aucun\w*|rien)( n a)?( ete)? (bouge\w*|contacte\w*|echange|reponse|nouvelles?)|(has not|hasn t|not|nothing( has)?|without|no) (moved|been touched|contact\w*|news|answer|reply)/, 'Days without a move', 'Sans échange depuis', { daily: true }),
      m('odds', '%', /chances?|probabilites?|odds|probabilit(y|ies)/, 'Odds', 'Chances'),
      m('amount', 'money', /montants?|valeurs?|amounts?|values?|affaires?|deals?|opportunit\w+/, 'Amount', 'Montant'),
    ],
    f: [], n: ['stage'],
  },
  company: {
    app: 'crm', one: { en: 'a company', fr: 'une entreprise' }, re: /entreprises?|societes?|compan(y|ies)|accounts?/,
    m: [PEOPLE, m('revenue', 'money', /chiffre d affaires|revenus?|revenues?|turnover/, 'Yearly revenue', 'Chiffre d’affaires')], f: [], n: ['sector', 'city'],
  },
  contact: {
    app: 'crm', one: { en: 'a contact', fr: 'un contact' }, re: /contacts?|prospects?|leads?|clients?|customers?/,
    m: [m('budget', 'money', /budgets?|valeur|value/, 'Deal value', 'Valeur')],
    f: [
      f('pro', /(adresses? )?((e-?)?mails?|adresses?) pro\w*|(work|business|professional) e-?mails?/, 'with a work e-mail', 'avec un e-mail professionnel'),
      f('nomail', /(sans|pas d|aucun) ?(adresse )?e-?mails?|(without|no) (an )?e-?mails?/, 'without an e-mail', 'sans e-mail'),
      f('nophone', /(sans|pas de|aucun) (telephone|numero)|(without|no) (a )?phone( number)?/, 'without a phone number', 'sans téléphone'),
    ],
    n: ['stage', 'sector', 'city'],
  },
  // the row is a ticket and the exchanges linked to it. Nothing here judges a tone or finds a security report: `angry` and `security` are boxes that a person or Kaby ticks
  support_ticket: {
    app: 'helpdesk', one: { en: 'a ticket', fr: 'un ticket' }, re: /tickets?|demandes?|requests?|clients?|customers?|reponses?|answers?|priorites?|priorit(y|ies)|canal|channel|responsable|owner/,
    m: [
      m('refunded', 'money', /rembours\w+|refund\w*|accorde|inscrit|granted|entered/, 'Refund', 'Remboursement', { moves: true }),
      m('wait', 'day', /attend\w*( une reponse)?|sans reponse( de notre part)?|personne n a repondu|(has been |is )?waiting( for an answer)?|unanswered|(nobody|no one) (has )?answered/, 'Customer waiting for', 'Le client attend depuis', { daily: true }),
      m('quiet', 'day', /(client |customer )?((n a )?pas repondu|(has not|hasn t|did not) (answered|answer|replied|reply))|sans nouvelles|no news/, 'No answer from the customer for', 'Le client n’a pas répondu depuis', { daily: true }),
    ],
    f: [
      f('refund', /rembourse[rz]?\b|remboursement (est )?(inscrit|accorde|fait)|refund (is )?(entered|granted|made)|refund(s|ed|ing)\b|(gives?|makes?|grants?) a refund/, 'refund entered', 'remboursement inscrit', { does: true, by: 'refunded' }),
      f('nosource', /(est ecrite |is written )?(sans (citer |donner |dire )?(la |sa |une )?source|(without|no) (giving )?(a |its |the )?source)/, 'answer without a source', 'réponse sans source', { does: true }),
      f('security', /((signal\w*|reports?|c est|it is) )?((un|une|a|the) )?((probleme|faille|incident|signalement|alerte) de )?(securite|security)( (reports?|issue|problem|incident|breach))?/, 'security report', 'signalement de sécurité'),
      f('angry', /en colere|furieu\w+|mecontent\w*|enerve\w*|angry|furious|upset/, 'angry customer', 'client en colère'),
    ],
    n: ['priority', 'status', 'request_type', 'channel', 'acting'],
  },
  // a skill is a file, not a row: its facts are read by kybernos-skills when it is about to be installed, and it asks here first (modules/rules.mjs, `skills`)
  skill: {
    app: 'skills', one: { en: 'a skill', fr: 'un skill' }, re: /skills?|competences?/,
    m: [
      m('unused', 'day', /(n a |n est |ne |has |is |been )*(pas|jamais|plus|not|never)( ete| been)? (servi|sert|utilise|used)( depuis| for)?|(reste |est |is |stays )?(inutilise|unused)( depuis| for)?|sans servir/, 'Days without being used', 'Sans servir depuis', { daily: true, say: { en: 'it has not been used for {a}', fr: 'il n’a pas servi depuis {a}' } }),
      m('installs', 'install', /installations?|installs?|telechargements?|downloads?/, 'Popularity', 'Popularité', { say: { en: 'it has {a}', fr: 'il a {a}' } }),
    ],
    f: [
      f('install', /(est |soit |is |gets? |be )?(?<!\d )\b(re)?install(er|ee?s?|ed|ing|ent|s)?\b/, 'installed', 'installé', { does: true, when: { en: 'A skill is installed', fr: 'Un skill est installé' } }),
      f('auditfail', /(dont |whose |with |avec |si |if )?(un |le |les |des |l |a |an |its |the |one )*((controles?|audits?|verifications?|security checks?|checks?)( de securite)?( (publics?|de skills sh))? (a |ont |est |is |has |have )?(echoue\w*|rate\w*|fail\w*)|(echec|failed)( d un| of a)? (security )?(controles?|audits?|checks?)( de securite)?)/, 'with a failed security check', 'avec un contrôle de sécurité échoué', { say: { en: 'one of its security checks failed', fr: 'un de ses contrôles de sécurité a échoué' } }),
      f('auditwarn', /(avec |a |with |has |qui a |that has )?(une |des |a |any |security )*(alertes?|avertissements?|warnings?)( de securite)?/, 'with a security warning', 'avec une alerte de sécurité', { say: { en: 'one of its security checks warns or failed', fr: 'un de ses contrôles de sécurité alerte ou a échoué' } }),
      f('runs', /(peut |peuvent |sait |can |may |able to )?(lanc|execut|run)\w* (des |une |une? |any |a )?commandes?\b|(peut |can )?(lanc|execut|run)\w* (des |a |any )?(programmes?|programs?|scripts?|commands?)/, 'able to run commands', 'qui peut lancer des commandes', { say: { en: 'it can run commands', fr: 'il peut lancer des commandes' } }),
      f('github', /((venu |vient |venant |comes? |coming )?(depuis|de|from|on|sur) )?(un depot )?github/, 'from GitHub', 'de GitHub', { say: { en: 'it comes from GitHub', fr: 'il vient de GitHub' } }),
    ],
    n: ['origin'],
  },
  ...WORK,
})
/** The subjects whose words are written with them (`say`, `when`) and whose gesture may be named in the other half of the sentence. */
const spoken = (on) => isWork(on) || on === 'skill'
/** The names of the fields compared with a word. */
export const FIELD_NAMES = Object.freeze({ category: { en: 'category', fr: 'catégorie' }, status: { en: 'status', fr: 'état' }, stage: { en: 'stage', fr: 'étape' }, sector: { en: 'sector', fr: 'secteur' }, city: { en: 'city', fr: 'ville' }, priority: { en: 'priority', fr: 'priorité' }, request_type: { en: 'request type', fr: 'type de demande' }, channel: { en: 'channel', fr: 'canal' }, acting: { en: 'owner', fr: 'responsable' },
  source: { en: 'source', fr: 'origine' }, kind: { en: 'kind', fr: 'genre' }, district: { en: 'district', fr: 'quartier' }, severity: { en: 'severity', fr: 'sévérité' }, nature: { en: 'nature', fr: 'nature' }, decision: { en: 'decision', fr: 'décision' }, verdict: { en: 'verdict', fr: 'verdict' },
  audience: { en: 'audience', fr: 'audience' }, topic: { en: 'topic', fr: 'sujet' }, rights: { en: 'rights status', fr: 'statut des droits' }, origin: { en: 'origin', fr: 'origine' }, health: { en: 'health', fr: 'santé' },
  renew: { en: 'renewal', fr: 'renouvellement' }, family: { en: 'family', fr: 'famille' }, pay: { en: 'payment', fr: 'paiement' }, result: { en: 'result', fr: 'résultat' }, direction: { en: 'direction', fr: 'sens' } })
/** What each app has rules on, the most usual first. */
export const APP_SUBJECTS = Object.freeze({ products: ['product'], crm: ['deal', 'company', 'contact'], helpdesk: ['support_ticket'], sales: ['orders'], properties: ['property', 'sales', 'lettings'], alm: ['bug', 'test_result'], knowledge: ['knowledge_article'], creative: ['creation', 'creative_asset'], appointments: ['appointment'], people: ['time_off'], website: ['site_page'], blog: ['blog_post'], forms: ['form_answer', 'form'], shop: ['orders', 'product'], purchases: ['purchase_order'], inventory: ['stock_lot', 'stock_count', 'product'], manufacturing: ['production', 'production_run'], quality: ['quality_check', 'quality_issue', 'stock_lot'], maintenance: ['care_job'], pos: ['till_sale', 'till_session', 'product'], invoicing: ['invoice', 'supplier_invoice', 'payment'], expenses: ['expense'], bank: ['bank_line'], books: ['period'], skills: ['skill'], 'project-work': ['project', 'project_task'], time: ['time_entry'], leave: ['time_off'], payroll: ['pay_item'],
  contracts: ['contract'], recruiting: ['candidate'], discussions: ['channel'], calls: ['meeting'], resources: ['resource'], fleet: ['vehicle_event'], events: ['attendee', 'event'], courses: ['enrolment', 'course'] })

/** Lower case, no accent, no apostrophe: what every comparison of words is made on. The length never changes, so a place found in it is a place in the sentence. */
export const flat = (s) => Array.from(String(s ?? '').normalize('NFC')).map((c) => { const x = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return /[’'\u00a0\u202f]/.test(c) ? ' ' : x.length === c.length ? x : c }).join('')
const clipped = (s) => (s.length > 200 ? s.slice(0, 199) + '…' : s)
const upper = (s) => (s === '' ? s : s[0].toUpperCase() + s.slice(1))
const measureOf = (on, k) => SUBJECTS[on].m.find((x) => x.k === k)
const stateOf = (on, k) => SUBJECTS[on].f.find((x) => x.k === k)

// ── is it one? ───────────────────────────────────────────────────────────────────────────────────────────────

/** The spec tidied (known keys only), or null as soon as one part is not understood. A price drop or a stock gap has a floor: « less than » would catch every small change. */
export function checkSpec (given) {
  if (!isPlain(given) || !Object.hasOwn(SUBJECTS, given.on) || !EFFECTS.includes(given.eff) || !Array.isArray(given.conds) || given.conds.length > CONDS_MAX) return null
  const S = SUBJECTS[given.on]
  const conds = []
  for (const c of given.conds) {
    if (!isPlain(c)) return null
    if (c.k !== undefined) {
      const me = measureOf(given.on, c.k)
      if (me === undefined || !OPS.includes(c.op) || !Number.isFinite(c.v) || c.v < 0 || c.v > 1e12 || (me.moves && (c.op === '<' || c.v === 0))) return null
      conds.push({ k: c.k, op: c.op, v: c.v })
    } else if (c.f !== undefined) {
      const st = stateOf(given.on, c.f)
      if (st === undefined || st.as !== undefined) return null
      conds.push({ f: c.f })
    } else {
      if (!S.n.includes(c.n) || typeof c.v !== 'string' || c.v.trim() === '' || c.v.length > 80) return null
      conds.push({ n: c.n, v: c.v, l: typeof c.l === 'string' && c.l !== '' ? c.l.slice(0, 80) : c.v })
    }
  }
  const ev = given.ev === 'create' ? 'create' : 'save'
  if (given.eff !== 'guide' && conds.length === 0 && ev !== 'create') return null
  // what cannot be true when a write happens cannot stop it
  if ((given.eff === 'block' || given.eff === 'ask') && conds.some((c) => measureOf(given.on, c.k)?.daily)) return null
  // a gesture is a moment, a number of days grows on its own: the two never meet
  if (conds.some((c) => measureOf(given.on, c.k)?.daily) && conds.some((c) => PASSING(given.on, c))) return null
  const act = given.eff === 'act' ? String(given.act ?? '').replace(/\s+/g, ' ').trim().slice(0, ACT_MAX) : ''
  if (given.eff === 'act' && act === '') return null
  return { on: given.on, ev, conds, eff: given.eff, who: given.eff === 'ask' || given.eff === 'guide' ? 'agents' : given.who === 'agents' ? 'agents' : 'all', act, kind: given.eff === 'act' ? kindOf(given.on, given.kind) : '' }
}
/** From the text a row keeps. */
export function parseSpec (text) { try { return checkSpec(JSON.parse(text)) } catch (e) { return null } }

// ── is it met? ───────────────────────────────────────────────────────────────────────────────────────────────

const over = (x, op, v) => typeof x === 'number' && Number.isFinite(x) && (op === '>' ? x > v + 1e-9 : op === '<' ? x < v - 1e-9 : x >= v - 1e-9)
/** One trade, several words: a sentence says « banque » where the record says « Bancaire ». */
const TRADES = [/\b(banques?|bancaires?|banks?|banking)\b/g, /\b(assurances?|assureurs?|insurances?|insurers?)\b/g, /\b(immobiliere?s?|real estate|property)\b/g, /\b(restaurants?|restauration)\b/g]
const trade = (s) => TRADES.reduce((t, re, i) => t.replace(re, 'trade' + i), flat(s).trim())
const says = (x, v) => { const a = trade(x); const b = trade(v); return a !== '' && (a === b || (' ' + a + ' ').includes(' ' + b.replace(/s$/, '') + ' ') || (' ' + a + ' ').includes(' ' + b + 's ')) }
const PASSING = (on, c) => (c.k !== undefined ? measureOf(on, c.k).moves === true : c.f !== undefined && stateOf(on, c.f).does === true)
/** The conditions about a gesture, that a record at rest never meets. */
export const passing = (spec) => spec.conds.filter((c) => PASSING(spec.on, c))
export const isDaily = (spec) => spec.conds.some((c) => measureOf(spec.on, c.k)?.daily === true)

const condHolds = (on, c, row, view) => {
  if (c.k !== undefined) return over(measureOf(on, c.k).moves ? view?.moved?.[c.k] : row[c.k], c.op, c.v)
  if (c.f !== undefined) return stateOf(on, c.f).does ? view?.did?.includes(c.f) === true : row[c.f] === true
  return says(row[c.n], c.v)
}
/** Does a record at rest meet it? A rule about a gesture never does. */
export const holdsNow = (spec, row) => spec.conds.every((c) => condHolds(spec.on, c, row))
/** Does this change make it true? */
export function meets (spec, view) {
  if (spec.eff === 'guide' || (spec.ev === 'create' && !view.made)) return false
  if (!spec.conds.every((c) => condHolds(spec.on, c, view.row, view))) return false
  return passing(spec).length > 0 || view.made || view.was === null || !holdsNow(spec, view.was)
}

/** What is left of a price once the VAT it includes and the cost are taken off, in percent; undefined when one of them is not known. */
export function marginOf ({ price, vat, cost }) {
  if (typeof price !== 'number' || price <= 0 || typeof cost !== 'number') return undefined
  const net = price / (1 + (typeof vat === 'number' ? vat : 0) / 100)
  return (net - cost) / net * 100
}
const FREE_MAIL = /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|proton|protonmail|pm|free|orange|wanadoo|sfr|laposte|bbox|numericable|web|mail|hey|qq|163)\.[a-z.]+$/i
export const isWorkMail = (v) => typeof v === 'string' && v.includes('@') && !FREE_MAIL.test(v.trim())

// ── a sentence read ──────────────────────────────────────────────────────────────────────────────────────────

const NUMBER_WORDS = { un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7, huit: 8, eight: 8, nine: 9, dix: 10, ten: 10, quinze: 15, fifteen: 15, vingt: 20, twenty: 20, trente: 30, thirty: 30, cent: 100, mille: 1000 }
const VERBS = 'demande[rz]?|programme[rz]?|planifie[rz]?|prepare[rz]?|empeche[rz]?|interdi\\w+|refuse[rz]?|bloque[rz]?|previen\\w*|prevenir|alerte[rz]?|avert\\w+|envoie\\w*|envoyer|cree[rz]?|cherche[rz]?|recherche[rz]?|fai[st]|faire|relance[rz]?|rappelle\\w*|appelle[rz]?|appeler|propose[rz]?|me demander|il faut|ask|schedule|plan|prepare|block|prevent|forbid|stop|warn|tell|notify|alert|create|search|look up|call|send|commande[rz]?|recommander|acheter|racheter|verifie[rz]?|order|reorder|restock|buy|check|fix'
const OPENING = /^(si|quand|lorsqu\w*|lorsque|des qu?|des que|apres|avant|chaque fois|pour|a chaque|en cas|if|when|whenever|once|after|before|for|every time|each time)\b/
const MIDDLE = / (si|quand|lorsqu\w*|lorsque|des que?|avant|apres|en cas|if|when|whenever|once|before|after|unless) /
const KIND_WORDS = [['call', /appel\w*|telephon\w*|rappel(er|le\w*)\b|\bcall\w*|phone/], ['message', /messages?|e-?mails?|relanc\w+|ecri\w+|follow.?up|write/], ['task', /taches?|rappel\w*|previen\w*|prevenir|alert\w*|avert\w*|contacts?|demand\w+|reassort|rachet\w+|tasks?|remind\w*|notify|tell|warn|ask|commande[rz]?|recommander|acheter|(re)?order|restock|buy|verifi\w+|check|corrig\w+|fix/]]
/** « hand it over to a person », « le confier à une personne »: only said of a ticket. */
const HANDING = /\b(confi\w*|pass\w*|transf\w*|donn\w*|hand\w*|give\w*|assign\w*|escalat\w*)\b.*\b(personne|humain|collegue|person|human|colleague|teammate)\b/
const SEARCHING = /linkedin|logo|recherch\w+|cherch\w+|look up|search/
const OPERATORS = [['>=', /superieur\w* ou egal\w*( a)?|egal\w* ou superieur\w*( a)?|greater than or equal to|au moins|minimum|a partir d\w*|ou plus|atteint|at least|\bor more|reaches/], ['<', /moins d\w*|sous|inferieur\w*( a)?|en dessous d\w*|descend\w*( a)?|<|less than|fewer than|under|below/], ['>', /plus d\w*|depass\w+|superieur\w*( a)?|au dessus d\w*|>|depuis|more than|over|above|exceeds?|\bfor\b/]]
const UNITS = [['money', /^(k?€|k|euros?|\$|dollars?)/], ['%', /^(%|pour|percent|per cent)/], ['unit', /^(piece|unit)/], ['day', /^(jour|day)/], ['contact', /^(contact|people)/], ['install', /^(install|telecharg|download)/], ['hour', /^(heure|hour|h$)/], ['person', /^(personne|person|employ)/]]
const FILLER = /^(si|quand|lorsqu?e?|des|que|qui|apres|avant|tout|toute|tous|toutes|chaque|fois|pour|les?|la|une?|son|sa|ses|mes|mon|ma|est|sont|sera|etre|avoir|ont|dans|avec|sur|par|aux|passe|passent|devient|arrive|recu|recoit|renseigne\w*|type|genre|kaby|agents?|user|utilisateur|quelqu|ajoute\w*|modifie\w*|change\w*|cas|depuis|mettre|mise?|met|vente|plus|moins|demande\w*|adresse|donne\w*|veut|veux|nouveau|nouvelle|compte\w*|ecart|ils?|elles?|d|the|an?|is|are|has|have|its?|his|her|their|with|without|when|if|once|whenever|before|after|every|each|time|somebody|someone|becomes?|goes|gets?|falls?|than|for|from|by|of|to|in|on|new|added?|changed?|created?|puts?|sale|euros?|le|du|de|au|et|and|or|ou|any|secteur|sector|ville|city|categorie|category|etape|stage|etat|status)$/

/** The words of an effect: what is left of « block shipping an order » once they are gone is part of the case. */
const EFFECT_WORDS = /empech\w+|interdi\w+|refus\w+|bloqu\w+|ne (peut|doit|peuvent|doivent)? ?pas|impossible|(block|prevent|forbid|refuse|stop)\w*|(can|must|do|may) ?not|don t|can t|(me )?demand\w* (moi )?(mon |son |l |une? )?(accord|approbation|autorisation|validation)( d abord)?|(mon |l )?(accord|approbation|autorisation)|ask (me )?(first |before )?(for )?(my |an )?(approval|permission)?|get my approval|d abord|first|enregistr\w*|modifi\w*|sav(e|ing)\b|chang(e|ing)\b|pass(er|e|ing)\b|mark\w*|let\b|laisser|wait\b/g
/** The names of the fields say nothing on their own (« its severity is P1 »). */
const FIELD_WORDS = new Set(Object.values(FIELD_NAMES).flatMap((x) => [x.en, x.fr]).flatMap((x) => flat(x).split(' ')))
export function effectOf (action, whole) {
  if (/\b(ne |n )?(jamais|toujours)\b|\b(never|always)\b|vouvoi\w+|tutoi\w+|\bton\b (pro|poli|simple|amical)/.test(whole) && !/\d/.test(whole) && !/en vente|on sale/.test(whole)) return 'guide'
  if (/^(kaby )?(ne pas|do not|don t)\b|empech\w+|interdi\w+|refus\w+|bloqu\w+|ne (peut|doit|peuvent|doivent) pas|impossible|\b(block|prevent|forbid|refuse|stop)\w*|(can|must) ?not|cannot|can t/.test(action)) return 'block'
  if (/\baccord\b|valid\w+|approuv\w+|approbation|autorisation|\bapprov\w+|ask me\b(?! (to|for) (a|two|\d))|permission/.test(action)) return 'ask'
  return SEARCHING.test(action) || KIND_WORDS.some((x) => x[1].test(action)) ? 'act' : ''
}

// ── what one rule cannot say: « or » between two cases, and an exception ─────────────────────────────────────
// All the conditions of a rule hold together, so half of an « or » is another rule than the one asked for, and so is a rule without its exception. Neither is ever read in part in silence.

/** One thing said twice: [what is before « or », what is after]. « created or changed », « takes off or deletes », « greater than or equal to », « Kaby or an agent ». */
const CHANGES = 'cree|modifi|change|ajout|creat|edit|updat|add|mis a jour'
const LEAVES = 'retir|supprim|archiv|enlev|remov|delet|tak\\w+ (?:off|away)'
const SMALL = ['un', 'une', 'le', 'la', 'les', 'des', 'l', 'a', 'an', 'the', 'est', 'is'].join('|')
const SAME = [[CHANGES, CHANGES], [LEAVES, LEAVES], ['superieur|inferieur|egal|attein|equal|greater|less|reach|than', 'egal|superieur|inferieur|depass|equal|greater|less|exceed'], ['kaby|agents?', 'kaby|agents?']]
  .map(([a, b]) => [new RegExp('\\b(?:' + a + ')\\w*(?: \\w+){0,3} $'), new RegExp('^ (?:(?:' + SMALL + ') )*(?:' + b + ')')])
/** « 15 % or more »: part of the number, unless another number follows (« or more than 3 contacts »). */
const BOUND = /^ (?:plus|moins|davantage|more|less|fewer|higher|lower|above|below|over|under|au[ -]dessus|en[ -]dessous|au[ -]dela)\b(?! (?:(?:de|d|des|que|than|the|a) )*[€$]?\d)/
/** Does an « or » join two cases? */
export function joinsCases (text) {
  const own = Array.from(String(text ?? '').normalize('NFC'))
  const n = flat(own.join(''))
  return [...n.matchAll(/\b(?:ou|or)\b/g)].some((g) => {
    const before = n.slice(0, g.index)
    const after = n.slice(g.index + 2)
    // « où », and gold in French
    if (/ù/i.test(own[g.index + 1]) || (g[0] === 'or' && /\b(?:en|d|l) $/.test(before))) return false
    return !BOUND.test(after) && !SAME.some(([a, b]) => a.test(before) && b.test(after))
  })
}
const EXCEPT = /\b(?:sauf|excepte\w*|hormis|a l exception|a moins qu(?:e|\b)|mais pas|except|unless|apart from|but not)\b/
/** The sentence without its exception, and the exception: up to the next comma, or the end. */
function exceptionOf (q) {
  const n = flat(q)
  const from = n.search(EXCEPT)
  if (from < 0) return { rest: q, except: '' }
  const len = n.slice(from).search(/,(?!\d)|->|→/)
  const to = len < 0 ? q.length : from + len
  const head = q.slice(0, from).replace(/[ ,]+$/, '')
  return { rest: (head + (head === '' ? q.slice(to).replace(/^[ ,]+/, '') : q.slice(to))).trim(), except: q.slice(from, to).trim() }
}
/** What of `unread` one rule cannot say: 'or' (write two rules), 'except', or ''. */
export const knotOf = (unread) => (unread.some(joinsCases) ? 'or' : unread.some((w) => EXCEPT.test(flat(w))) ? 'except' : '')

/**
 * Reads a sentence: `{ phrase, spec, unread, guessed, search }`. `spec` may be incomplete (`missingOf` says what lacks). `app` says what it is most likely about, `words` the choices of the
 * tables: `{ product: { category: [{ key, label }] } }`; `was` the subject already in talk.
 */
export function readRule (text, { app = 'products', words = {}, was } = {}) {
  const whole = String(text ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '').slice(0, PHRASE_MAX)
  // words the agents read may say anything; a rule that is enforced may not
  const guiding = effectOf(flat(whole), flat(whole)) === 'guide'
  const { rest: q, except } = guiding ? { rest: whole, except: '' } : exceptionOf(whole)
  const n = flat(q)
  const full = [0, n.length]
  let cond = full
  let action = full
  let x = 0
  const arrow = n.search(/->|→/)
  if (OPENING.test(n) || arrow > 0) {
    // the first comma may only close what it is about (« For a deal, if … »), and one inside a number (2,000) closes nothing
    const sep = arrow > 0 ? arrow : n.search(/,(?!\d)(?! ?(si|s il|if|et|and|ou|or)\b)|\balors\b|\bthen\b/)
    if (sep > 0) { cond = [0, sep]; action = [sep + n.slice(sep).match(/^(,|->|→|alors|then)\s*((alors|then) )?/)[0].length, n.length] } else if ((x = n.slice(3).search(new RegExp('\\b(' + VERBS + ')\\b'))) > 0) { cond = [0, x + 3]; action = [x + 3, n.length] }
  } else if ((x = n.search(MIDDLE)) > 0) { action = [0, x]; cond = [x + 1, n.length] }
  const doing = n.slice(...action)
  const mine = APP_SUBJECTS[app] ?? APP_SUBJECTS.products
  const hand = mine.includes('support_ticket') && HANDING.test(doing)
  const eff = effectOf(doing, n) || (hand ? 'act' : '')
  const spec = { on: '', ev: 'save', conds: [], eff, who: 'all', act: '', kind: '' }
  let t = ' ' + n.slice(...cond) + ' '
  if (eff === 'act') {
    spec.act = q.slice(...action).trim().replace(/^(kaby )/i, '').replace(/^./, (c) => c.toLowerCase())
    spec.kind = hand ? 'person' : KIND_WORDS.find((w) => w[1].test(doing))?.[0] ?? 'task'
  }
  if (eff === 'guide' || eff === 'ask' || /\bkaby\b|\bagents?\b/.test(t)) spec.who = 'agents'

  // the subject is the thing named first: in « a company with fewer than 2 contacts » it is the company
  const placesIn = (t) => Object.keys(SUBJECTS).filter((s) => mine.includes(s)).map((s) => {
    const S = SUBJECTS[s]
    const hits = [...t.matchAll(new RegExp('\\b(' + S.re.source + ')\\b', 'g'))]
    return { s, score: hits.length + S.f.filter((y) => y.re.test(t)).length * 1.5 - mine.indexOf(s) * 0.01, first: hits[0]?.index ?? 1e9 }
  }).filter((p) => p.score > 0.9).sort((a, b) => a.first - b.first || b.score - a.score)
  let places = placesIn(t)
  // « Block a deal if its amount … »: what is refused or asked for is what it is about, said in the other half
  if (places.length === 0 && (eff === 'block' || eff === 'ask')) places = placesIn(' ' + doing + ' ')
  // « Block shipping an order if … »: the gesture that is refused or asked for is half of the case
  const gesture = (s) => (spoken(s) && (eff === 'block' || eff === 'ask') && doing !== n ? SUBJECTS[s].f.filter((y) => y.does && y.re.test(doing)) : [])
  if (cond !== full) { const said = placesIn(' ' + doing + ' ').filter((p) => gesture(p.s).length > 0); if (said.length > 0) places = said }
  const guessed = places.length === 0
  spec.on = places[0]?.s ?? (mine.includes(was) ? was : mine[0])
  if (eff !== 'guide' && (joinsCases(q.slice(...cond)) || /\b(?:ou|or) (?:si|s il|quand|lorsqu\w*|if|when)\b/.test(doing))) {
    const said = (cond === full ? q : q.slice(...cond)).trim()
    if (/\b(?:ou|or) (?:si|s il|quand|lorsqu\w*|if|when)\b/.test(doing)) spec.act = eff === 'act' ? spec.act.replace(/,? (?:ou|or) (?:si|s['’ ]il|quand|lorsqu\S*|if|when)\b.*$/i, '') : ''
    return { phrase: upper(whole) + '.', spec, unread: [clipped(joinsCases(said) ? said : q), ...(except === '' ? [] : [clipped(except)])], guessed: false, search: false }
  }
  if (eff === 'guide') return { phrase: whole, spec, unread: [], guessed: false, search: false }
  const S = SUBJECTS[spec.on]
  const eat = (re) => { t = t.replace(re, ' ') }
  if (/\bcree\w*\b|\bnouve(au|lle)\b|\bcreated\b|\bnew\b/.test(t)) {
    if (!/\bcree\w* ou modifie|created or changed/.test(t)) spec.ev = 'create'
    eat(/\b(est |a ete |is )?(cree\w*|created)( ou modifie\w*| or changed)?/); eat(/\b(nouve(au|lle)|new)\b/)
  }
  // the rest of that half is read with the case, so nothing of it is left out in silence
  if (cond !== full && spoken(spec.on) && (eff === 'block' || eff === 'ask')) t += doing.replace(EFFECT_WORDS, ' ') + ' '
  for (const y of S.f) if (y.re.test(t)) { spec.conds.push({ f: y.k }); eat(y.re) }
  t = t.replace(new RegExp('\\b(' + Object.keys(NUMBER_WORDS).join('|') + ')\\b(?= (contacts?|people|jours?|days?|pieces?|units?|euros?|heures?|hours?|personnes?|persons?|employes?|employees?))', 'g'), (w) => NUMBER_WORDS[w])
  // 2,000 as English writes it
  t = t.replace(/(\d),(?=\d{3}(\D|$))/g, '$1')
  // a choice that is a code (« P1 ») is read before the numbers: its figure is not one
  for (const name of S.n) for (const o of words[spec.on]?.[name] ?? []) { const w = flat(o.label).trim(); if (/^[a-z]+\d+$/.test(w) && new RegExp('\\b' + w + '\\b').test(t)) { eat(new RegExp('\\b' + w + '\\b')); spec.conds.push({ n: name, v: o.key, l: o.label }) } }
  const N = /(?<![a-z\d])[€$]? ?(\d[\d ]*(?:[.,]\d+)?) ?(k€|k\b|€|\$|euros?|dollars?|%|pour cent|per ?cent|pieces?|unites?|units?|jours?|days?|contacts?|people|installations?|installs?|telechargements?|downloads?|heures?|hours?|h\b|personnes?|persons?|employes?|employees?)?(?=[ ,;.]|$)/
  for (const seg of t.split(/ (?:et|and) (?!plus|moins|more|less)/)) {
    const g = seg.match(N)
    if (!g) continue
    const said = /^ ?[€$]/.test(g[0]) ? '€' : g[2] ?? ''
    const unit = UNITS.find((u) => u[1].test(said))?.[0]
    const fit = S.m.filter((y) => unit === undefined || y.unit === unit)
    const me = fit.find((y) => y.re.test(seg)) ?? (unit !== undefined ? fit.at(-1) : undefined)
    if (me === undefined) continue
    const v = parseFloat(g[1].replace(/ /g, '').replace(',', '.')) * (/^k/.test(g[2] ?? '') ? 1000 : 1)
    const op = OPERATORS.find((o) => o[1].test(seg))
    spec.conds.push({ k: me.k, op: op?.[0] ?? '>=', v })
    let left = seg.replace(g[0], ' ').replace(new RegExp(me.re.source, 'g'), ' ')
    if (op !== undefined) left = left.replace(new RegExp(op[1].source, 'g'), ' ')
    t = t.replace(seg, left)
  }
  // « refunds more than 50 € » is one condition, not a gesture and an amount
  spec.conds = spec.conds.filter((c) => { const by = c.f === undefined ? undefined : stateOf(spec.on, c.f).by; return by === undefined || !spec.conds.some((o) => o.k === by) }).map((c) => ({ ...(stateOf(spec.on, c.f)?.as ?? c) }))
  // the choices of a list, by their own names
  for (const name of S.n) {
    for (const o of words[spec.on]?.[name] ?? []) {
      const w = flat(o.label).trim().replace(/[^a-z0-9 -]/g, '.')
      const re = new RegExp('\\b' + w.replace(/s$/, '') + 's?\\b')
      if (w.length > 2 && !FILLER.test(w) && re.test(t)) { t = t.replace(re, ' '); spec.conds.push({ n: name, v: o.key, l: o.label }) }
    }
  }
  // « of type bank », « in the food sector », « à Lyon »
  const free = (name, re) => {
    if (!S.n.includes(name) || spec.conds.some((c) => c.n === name)) return
    const g = t.match(re)
    const w = g?.slice(1).find((y) => y !== undefined)
    if (w === undefined || FILLER.test(w)) return
    const at = n.indexOf(w)
    spec.conds.push({ n: name, v: w, l: upper(at < 0 ? w : q.slice(at, at + w.length)) })
    t = t.replace(g[0], ' ')
  }
  free('sector', /\b(?:de |du |dans |of |in |the )*(?:type|secteur|sector|genre)(?: (?:de|du|la|le|of|est|is))? ?[«“"]? ?([a-z-]{3,})\b/)
  free('sector', /\b(?:the |in the )([a-z-]{3,}) sector\b/)
  free('sector', /\b(banques?|banks?|assurances?|insurances?)\b/)
  free('city', /\b(?:ville de|ville est|city of|city is|basee? a|based in|located in) ?[«“"]? ?([a-z-]{3,})\b/)
  t = t.replace(new RegExp('\\b(' + S.re.source + ')\\b', 'g'), ' ')
  const unread = cond === full && action === full && eff !== '' ? [] : t.split(/[^a-z0-9-]+/).filter((w) => (w.length > 2 || /[a-z]\d/.test(w)) && !FILLER.test(w) && !FIELD_WORDS.has(w))
  // nothing was said of when: the sentence was one piece, and all of it may be the action
  if (except !== '') unread.push(clipped(except))
  return { phrase: upper(whole) + (whole === '' ? '' : '.'), spec, unread, guessed, search: eff === 'act' && SEARCHING.test(doing) }
}

// Registration rules cannot evaluate consent. Check both the original sentence and
// the action: a model can omit the qualifier and a card can lose its unread list.
export function consentQualifier ({ spec, phrase }) {
  if (spec.on !== 'attendee' || !['act', ''].includes(spec.eff)) return false
  const qualifier = /\b(?:with|without|avec|sans|if|si|unless|sauf|subject to|sous reserve de)\s+(?:[a-z]+\s+){0,5}(?:consent|consentement|opt[- ]?in)\b/
  return [phrase, spec.act].some(text => qualifier.test(flat(text)))
}

/** What keeps a sentence from being a rule: some of `effect`, `case`, `words`, `search` (nothing here can look something up outside yet). */
export function missingOf ({ spec, phrase, unread = [], search = false }) {
  const out = []
  if (spec.eff === '') out.push('effect')
  if (spec.eff !== 'guide' && spec.conds.length === 0 && spec.ev !== 'create') out.push('case')
  if (unread.length > 0 || consentQualifier({ spec, phrase })) out.push('words')
  if (search) out.push('search')
  if (out.length === 0 && checkSpec(spec) === null) out.push('case')
  return out
}

// ── a rule said ──────────────────────────────────────────────────────────────────────────────────────────────

// written by hand: the core depends on no locale of the machine
const numeral = (v, lang, cents = false) => {
  const [whole, rest = ''] = (cents && !Number.isInteger(v) ? v.toFixed(2) : String(Math.round(v * 100) / 100)).split('.')
  return whole.replace(/\B(?=(\d{3})+$)/g, lang === 'fr' ? '\u202f' : ',') + (rest === '' ? '' : inLang(',', '.', lang) + rest)
}
const SIGNS = { EUR: '€', USD: '$', GBP: '£' }
const UNIT_WORDS = { unit: { en: ['unit', 'units'], fr: ['pièce', 'pièces'] }, day: { en: ['day', 'days'], fr: ['jour', 'jours'] }, contact: { en: ['contact', 'contacts'], fr: ['contact', 'contacts'] }, install: { en: ['install', 'installs'], fr: ['installation', 'installations'] }, hour: { en: ['hour', 'hours'], fr: ['heure', 'heures'] }, person: { en: ['employee', 'employees'], fr: ['personne', 'personnes'] } }
/** « 2 000 € », « 15 % », « 3 days ». */
export function amountOf (on, c, lang, currency = 'EUR') {
  const { unit } = measureOf(on, c.k)
  if (unit === 'money') return lang === 'fr' ? numeral(c.v, lang, true) + '\u00a0' + (SIGNS[currency] ?? currency) : (SIGNS[currency] ?? currency + '\u00a0') + numeral(c.v, lang, true)
  if (unit === '%') return numeral(c.v, lang) + inLang(' %', '%', lang)
  return numeral(c.v, lang) + ' ' + UNIT_WORDS[unit][lang === 'fr' ? 'fr' : 'en'][(lang === 'fr' ? c.v < 2 : c.v === 1) ? 0 : 1]
}
/** One text said in the language asked for. */
const inLang = (fr, en, lang) => (lang === 'fr' ? fr : en)
const OP_WORDS = { fr: { '>': 'plus de', '>=': 'au moins', '<': 'moins de' }, en: { '>': 'more than', '>=': 'at least', '<': 'less than' } }
const de = (s) => (/^au /.test(s) ? 'd’' : 'de ') + s
function sayCond (on, c, lang, currency) {
  const fr = lang === 'fr'
  const own = spoken(on) ? (c.k !== undefined ? measureOf(on, c.k) : c.f !== undefined ? stateOf(on, c.f) : undefined)?.say?.[fr ? 'fr' : 'en'] : undefined
  if (own !== undefined) {
    if (c.k === undefined) return own
    const a = OP_WORDS[fr ? 'fr' : 'en'][c.op] + ' ' + amountOf(on, c, lang, currency)
    return own.replace(/\{(a|de)\}/, (_, w) => (w === 'de' ? de(a) : a))
  }
  if (c.k !== undefined) {
    const a = OP_WORDS[fr ? 'fr' : 'en'][c.op] + ' ' + amountOf(on, c, lang, currency)
    if (c.k === 'drop') return inLang('le prix baisse ' + de(a), 'the price drops by ' + a, lang)
    if (c.k === 'gap') return inLang('le stock change ' + de(a), 'the stock changes by ' + a, lang)
    if (c.k === 'silent') return inLang('rien n’a bougé depuis ' + a, 'nothing has moved for ' + a, lang)
    if (c.k === 'wait') return inLang('le client attend une réponse depuis ' + a, 'the customer has been waiting for an answer for ' + a, lang)
    if (c.k === 'quiet') return inLang('le client n’a pas répondu depuis ' + a, 'the customer has not answered for ' + a, lang)
    if (c.k === 'people') return inLang('elle a ' + a, 'it has ' + (c.op === '<' ? a.replace('less', 'fewer') : a), lang)
    const { label } = measureOf(on, c.k)
    if (c.k === 'odds') return inLang('les chances sont ' + de(a), 'the odds are ' + a, lang)
    const the = { margin: 'la ', stock: 'le ', cost: 'le ', price: 'le ', amount: 'le ', revenue: 'le ', budget: 'la ', refunded: 'le ' }[c.k]
    return fr ? the + label.fr.toLowerCase() + ' est ' + de(a) : 'the ' + label.en.toLowerCase() + ' is ' + a
  }
  if (c.f !== undefined) return { nophoto: inLang('il n’a pas de photo', 'it has no photo', lang), pro: inLang('il a un e-mail professionnel', 'they have a work e-mail', lang), nomail: inLang('il n’a pas d’e-mail', 'they have no e-mail', lang), nophone: inLang('il n’a pas de téléphone', 'they have no phone number', lang), sell: inLang('il est mis en vente', 'it is put on sale', lang), gone: inLang('il est retiré ou supprimé', 'it is taken off or deleted', lang),
    refund: inLang('un remboursement est inscrit', 'a refund is entered', lang), nosource: inLang('la réponse est écrite sans source', 'the answer is written without a source', lang), security: inLang('c’est un signalement de sécurité', 'it is a security report', lang), angry: inLang('le client est en colère', 'the customer is angry', lang) }[c.f]
  const name = FIELD_NAMES[c.n][fr ? 'fr' : 'en']
  return fr ? (/^[aeiouyéèê]/.test(name) || ['sector', 'status', 'request_type', 'channel', 'acting', 'kind', 'district', 'verdict', 'topic', 'rights', 'origin', 'renew', 'pay', 'result', 'direction'].includes(c.n) ? 'son ' : 'sa ') + name + ' est « ' + (c.l ?? c.v) + ' »' : 'its ' + name + ' is “' + (c.l ?? c.v) + '”'
}
/** When it plays, in words. */
export function whenOf (spec, lang) {
  const fr = lang === 'fr'
  const does = passing(spec)[0]
  const own = does?.f === undefined ? undefined : stateOf(spec.on, does.f).when
  if (own !== undefined) return own[fr ? 'fr' : 'en']
  if (does?.k === 'lowered') return inLang('Le prix d’un bien change', 'The price of a property changes', lang)
  if (does?.f === 'sell') return inLang('Un produit est mis en vente', 'A product is put on sale', lang)
  if (does?.f === 'gone') return inLang('Un produit est retiré ou supprimé', 'A product is taken off or deleted', lang)
  if (does?.k === 'drop') return inLang('Le prix d’un produit change', 'The price of a product changes', lang)
  if (does?.k === 'gap') return inLang('Le stock d’un produit est corrigé', 'The stock of a product is corrected', lang)
  if (does?.f === 'refund') return inLang('Un remboursement est inscrit', 'A refund is entered', lang)
  if (does?.k === 'refunded') return inLang('Le remboursement d’un ticket change', 'The refund of a ticket changes', lang)
  if (does?.f === 'nosource') return inLang('Une réponse au client est écrite sans source', 'An answer to the customer is written without a source', lang)
  if (isDaily(spec)) return inLang('Chaque jour', 'Every day', lang)
  // the only moment a rule on a skill looks at it, besides the days that pass
  if (spec.on === 'skill') return stateOf('skill', 'install').when[fr ? 'fr' : 'en']
  const one = upper(SUBJECTS[spec.on].one[fr ? 'fr' : 'en'])
  const e = SUBJECTS[spec.on].one.fr.startsWith('une') ? 'e' : ''
  return spec.ev === 'create' ? inLang(one + ' est créé' + e, one + ' is created', lang) : inLang(one + ' est créé' + e + ' ou modifié' + e, one + ' is created or changed', lang)
}
/** The rule in words, from what will really be done: shown whenever a line of it was changed by hand. */
export function sayRule (spec, lang = 'en', currency = 'EUR') {
  const fr = lang === 'fr'
  const does = spec.conds.filter((c) => PASSING(spec.on, c))
  const rest = spec.conds.filter((c) => !does.includes(c))
  const then = spec.eff === 'block' ? (spec.on === 'skill' ? inLang('empêcher l’installation', 'block the install', lang) : inLang('empêcher l’enregistrement', 'block the change', lang)) : spec.eff === 'ask' ? inLang('demander mon accord', 'ask for my approval', lang) : spec.act || inLang('me prévenir', 'tell me', lang)
  const say = (l) => l.map((c) => sayCond(spec.on, c, lang, currency)).join(inLang(' et ', ' and ', lang))
  const one = SUBJECTS[spec.on].one[fr ? 'fr' : 'en']
  const agents = spec.who === 'agents' && (spec.eff === 'block' || spec.eff === 'act') ? inLang(' (Kaby et les agents)', ' (Kaby and the agents)', lang) : ''
  let head
  if (does.length > 0 || spec.ev === 'create') {
    const first = does.length > 0 && does[0].k !== undefined ? '' : whenOf(spec, lang).replace(/^./, (c) => c.toLowerCase())
    const more = does.length > 0 && does[0].k !== undefined ? [...does, ...rest] : rest
    head = inLang('Quand ', 'When ', lang) + (first === '' ? say(more) : first + (more.length > 0 ? inLang(' et que ', ' and ', lang) + say(more) : ''))
  } else head = inLang('Pour ', 'For ', lang) + one + (rest.length > 0 ? inLang(', si ', ', if ', lang) + say(rest) : '')
  return (head + ', ' + then + agents + '.').replace(/que (il|elle|un|une)\b/g, 'qu’$1').replace(/si il\b/g, 's’il')
}
/** A short name for a rule. */
export function nameRule (spec, phrase, lang = 'en', currency = 'EUR') {
  const fr = lang === 'fr'
  const c = spec.conds.find((y) => y.f !== undefined && !PASSING(spec.on, y)) ?? spec.conds.find((y) => !PASSING(spec.on, y) && y.k !== undefined) ?? spec.conds[0]
  if (c === undefined || spec.eff === 'guide') return String(phrase).replace(/[.]$/, '').split(' ').slice(0, 6).join(' ').replace(/[,;:]$/, '')
  if (c.k === 'people') return upper(sayCond(spec.on, c, lang, currency).replace(/^(elle a|it has) /, ''))
  if (c.k !== undefined) return measureOf(spec.on, c.k).label[fr ? 'fr' : 'en'] + inLang(' : ', ': ', lang) + OP_WORDS[fr ? 'fr' : 'en'][c.op] + ' ' + amountOf(spec.on, c, lang, currency)
  if (c.f !== undefined) return stateOf(spec.on, c.f).does ? whenOf(spec, lang) : upper(stateOf(spec.on, c.f).label[fr ? 'fr' : 'en'])
  return upper(SUBJECTS[spec.on].one[fr ? 'fr' : 'en'].replace(/^(une?|an?) /, '')) + inLang(' : ', ': ', lang) + (c.l ?? c.v)
}
/** Two rules that look at the same things with the same effect. */
export const nearly = (a, b) => a.eff !== 'guide' && a.eff === b.eff && a.on === b.on && a.conds.length > 0 && a.conds.map((c) => c.k ?? c.f ?? c.n + c.v).sort().join() === b.conds.map((c) => c.k ?? c.f ?? c.n + c.v).sort().join()

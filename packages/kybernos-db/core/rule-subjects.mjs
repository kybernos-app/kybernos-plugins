// What the rules of Sales, Real estate, ALM, Knowledge, Creative Studio, People, Appointments, Website, Forms, Blog, Projects, Time and Payroll can be about: one subject for each table, under the name of the table. business-rules.mjs reads them with its own; the rows
// are made by `workRow` and `workTimes` below, so a subject is described in this one file. Pure.
//
//   m, f, n   as in business-rules.mjs. `say` is how a condition reads in a sentence ({a}: the measure, {de}: the same after « de »), `when` how a gesture does
//   to        a gesture that is a choice: { field, one of these values }
//   by, as    a state that is a measure said without a number: « is late » is « late by at least 1 day »
//   down      a number of days that shrinks (what is left before a date)
//   from      what a measure is worked out from, when it is not a field of its own

import { isPlain } from './text.mjs'

const DAY = 86400000
const blank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
const num = (v) => (typeof v === 'number' ? v : undefined)
const one = (v) => (Array.isArray(v) ? v[0] : v)

const amount = (re, en = 'Amount', fr = 'Montant') => ({ k: 'amount', unit: 'money', re, label: { en, fr }, say: { en: 'the ' + en.toLowerCase() + ' is {a}', fr: 'le ' + fr.toLowerCase() + ' est {de}' } })
const LATE_M = { k: 'late', unit: 'day', re: /(en )?retard|late|overdue/, label: { en: 'Delay', fr: 'Retard' }, daily: true, say: { en: 'it is late by {a}', fr: 'le retard est {de}' } }
const LATE_F = { k: 'islate', re: /(est |is )?(en retard|late|overdue)/, label: { en: 'late', fr: 'en retard' }, by: 'late', as: { k: 'late', op: '>=', v: 1 } }
const PUBLISH = (fr, en, to = 'published') => ({ k: 'publish', re: /(est|soit|is|gets?|be) (publiee?s?|published)|publier\b|publi(e|ent) (un|une|l|le|la|les|cet|cette|ce|des)\b|publish(es|ing)?\b/, label: { en: 'published', fr: 'publié' }, does: true, to: ['status', [to]], when: { en, fr } })
const DONE_F = (fr, en, whenFr, whenEn) => ({ k: 'finish', re: /(marks? ((a|the) )?(projects?|tasks?) as )?(est |soit |is |be |gets )?(termine\w*|finie?s?|finish(es|ed)?|complete[ds]?|done)\b/, label: { en, fr }, does: true, to: ['status', ['done']], when: { en: whenEn, fr: whenFr } })
const EMPTY_F = { k: 'empty', re: /(est |is )?vide\b|(sans|aucun) (texte|contenu)|(is )?empty|(without|no) (any )?(text|content)/, label: { en: 'without text', fr: 'sans texte' }, say: { en: 'it has no text', fr: 'il n’a pas de texte' } }

export const WORK = Object.freeze({
  orders: {
    app: 'sales', one: { en: 'an order', fr: 'une commande' }, re: /commandes?|orders?|colis|parcels?/, due: 'due', open: ['stage', ['new', 'paid', 'packed']], contact: true,
    m: [LATE_M, amount(/montants?|totaux|total|valeurs?|amounts?|values?|commandes?|orders?/)],
    f: [
      LATE_F,
      { k: 'noaddress', re: /(sans|pas d|aucune) ?adresse( de livraison)?|(without|no) (an? )?((delivery|shipping) )?address/, label: { en: 'without an address', fr: 'sans adresse' }, say: { en: 'it has no address', fr: 'elle n’a pas d’adresse' } },
      { k: 'notracking', re: /(sans|pas de|aucun) (numero de )?suivi|(without|no) (a )?tracking( number)?/, label: { en: 'without a tracking number', fr: 'sans numéro de suivi' }, say: { en: 'it has no tracking number', fr: 'elle n’a pas de numéro de suivi' } },
      { k: 'ship', re: /(est |soit |is |be )?(expedi\w+|ship(s|ped|ping)?\b)/, label: { en: 'shipped', fr: 'expédiée' }, does: true, to: ['stage', ['shipped', 'delivered']], when: { en: 'An order is shipped', fr: 'Une commande est expédiée' } },
      { k: 'cancel', re: /(est |soit |is |be )?(annul\w+|cancel\w*)/, label: { en: 'cancelled', fr: 'annulée' }, does: true, to: ['stage', ['cancelled']], when: { en: 'An order is cancelled', fr: 'Une commande est annulée' } },
    ],
    n: ['stage', 'source', 'priority'],
  },
  property: {
    app: 'properties', one: { en: 'a property', fr: 'un bien' }, re: /biens?|mandats?|mandates?|logements?|propriete?s?|propert(y|ies)|homes?/,
    m: [
      { k: 'lowered', unit: '%', re: /(baiss\w*|remises?|reductions?|lower\w*|drops?|cut\w*)( (le |du |the |in )?(the )?(prix|prices?))?|(prix|price) (qui )?(baisse|drops?)/, label: { en: 'Price drop', fr: 'Baisse du prix' }, moves: true, say: { en: 'the price drops by {a}', fr: 'le prix baisse {de}' } },
      { k: 'left', unit: 'day', re: /(il )?reste|mandats?|mandates?|se termine|expire\w*|ends?|left/, label: { en: 'Days left on the mandate', fr: 'Jours restants du mandat' }, daily: true, down: true, say: { en: 'the mandate ends in {a}', fr: 'le mandat se termine dans {a}' } },
      { ...amount(/prix|prices?/, 'Price', 'Prix'), k: 'price' },
    ],
    f: [
      { k: 'nophoto', re: /(sans|pas de|aucune) photos?|(without|no) (a )?(photo|picture)s?/, label: { en: 'without a photo', fr: 'sans photo' }, say: { en: 'it has no photo', fr: 'il n’a pas de photo' } },
      { k: 'noenergy', re: /(sans|pas de|aucun\w*) (dpe|diagnostic\w*|classe energie|classe energetique)|(without|no) (an )?energy (rating|class)/, label: { en: 'without an energy rating', fr: 'sans classe énergie' }, say: { en: 'it has no energy rating', fr: 'il n’a pas de classe énergie' } },
      { k: 'market', re: /(mis\w*|met\w*)( (un|le|ce) bien)? (en vente|en location|sur le marche)|(put\w*|goes?)( (a|the) property)? (on sale|on the market|up for sale)/, label: { en: 'put on the market', fr: 'mis sur le marché' }, does: true, to: ['status', ['for-sale', 'to-let']], when: { en: 'A property is put on the market', fr: 'Un bien est mis sur le marché' } },
    ],
    n: ['status', 'kind', 'district'],
  },
  sales: {
    app: 'properties', one: { en: 'a sale', fr: 'une vente' }, re: /ventes?|sales?/, due: 'due', open: ['stage', ['enquiry', 'viewing', 'offer', 'agreement']], contact: true,
    m: [LATE_M, amount(/montants?|valeurs?|prix|amounts?|values?|prices?|ventes?|sales?/)],
    f: [LATE_F], n: ['stage', 'source', 'priority'],
  },
  lettings: {
    app: 'properties', one: { en: 'a letting', fr: 'une location' }, re: /locations?|lettings?|locataires?|tenants?|loyers?|rents?|rentals?/, due: 'due', open: ['stage', ['application', 'viewing', 'lease']], contact: true,
    m: [LATE_M, amount(/loyers?|montants?|rents?|amounts?|locations?|lettings?/, 'Rent', 'Loyer')],
    f: [LATE_F], n: ['stage', 'source', 'priority'],
  },
  appointment: {
    app: 'appointments', one: { en: 'an appointment', fr: 'un rendez-vous' }, re: /rendez.vous|rdv|appointments?|bookings?|reservations?/, contact: true,
    m: [{ ...amount(/prix|prices?|montants?|amounts?|rendez.vous|rdv|appointments?/, 'Price', 'Prix'), of: 'price' }],
    f: [
      { k: 'cancel', re: /(est |soit |is |be )?(annul\w+|cancel\w*)/, label: { en: 'cancelled', fr: 'annulé' }, does: true, to: ['status', ['cancelled']], when: { en: 'An appointment is cancelled', fr: 'Un rendez-vous est annulé' } },
      { k: 'noshow', re: /((un |le |a |the )?(clients?|customers?) )?((n est |est )?pas (venue?|presente?)|ne (vient|vienn\w+|se presente) pas|(does not|did not|doesn t|didn t) (come|show up)|no.shows?)/, label: { en: 'no-show', fr: 'client pas venu' }, does: true, to: ['status', ['no_show']], when: { en: 'A customer does not come', fr: 'Un client ne vient pas' } },
      { k: 'nostaff', re: /(sans|aucun) (employe|personne)|(without|no) (an? )?(employee|staff)/, label: { en: 'without an employee', fr: 'sans employé' }, say: { en: 'nobody is given to it', fr: 'personne ne le prend' } },
    ],
    n: ['status', 'source', 'payment'],
  },
  time_off: {
    app: 'people', one: { en: 'a time off', fr: 'une absence' }, re: /absences?|conges?|vacances|time off|holidays?|leaves?/,
    m: [
      { k: 'away', unit: 'person', re: /(deja|already) (absente?s?|away|off)( (en meme temps|(le meme|ce) jour(.la)?|(on )?(the same|that) day|at the same time))?|(absente?s?|away|off) (en meme temps|(le meme|ce) jour(.la)?|(on )?(the same|that) day|at the same time)/, label: { en: 'Already off then', fr: 'Déjà absents ce jour-là' }, say: { en: '{a} are already off on one of these days', fr: '{a} sont déjà absentes un de ces jours' } },
      { k: 'length', unit: 'day', re: /dur\w+|lasts?|length|absences?|conges?|time off|holidays?|leaves?/, label: { en: 'Length', fr: 'Durée' }, say: { en: 'it lasts {a}', fr: 'la durée est {de}' } },
    ],
    f: [
      { k: 'accept', re: /(est |soit |is |be )?accept\w*/, label: { en: 'accepted', fr: 'acceptée' }, does: true, to: ['status', ['ok']], when: { en: 'A time off is accepted', fr: 'Une absence est acceptée' } },
      { k: 'refuse', re: /(est|soit|is|be|kaby) (refus\w+|declin\w+)/, label: { en: 'refused', fr: 'refusée' }, does: true, to: ['status', ['no']], when: { en: 'A time off is refused', fr: 'Une absence est refusée' } },
    ],
    n: ['status'],
  },
  project: {
    app: 'project-work', one: { en: 'a project', fr: 'un projet' }, re: /projets?|projects?|budgets?/, due: 'end_date', open: ['status', ['planned', 'in_progress']],
    m: [
      { k: 'used', unit: '%', re: /(depens\w+|consomm\w+|utilis\w+|spen[dt]\w*|used?|uses)( (plus|more|over|au moins|at least))?|budgets?/, label: { en: 'Budget spent', fr: 'Budget dépensé' }, from: (v) => (num(v.spent) !== undefined && v.budget > 0 ? v.spent / v.budget * 100 : undefined), say: { en: '{a} of its budget is spent', fr: '{a} de son budget est dépensé' } },
      LATE_M,
      { ...amount(/montants?|depenses?|spending|amounts?/, 'Amount spent', 'Montant dépensé'), of: 'spent' },
    ],
    f: [LATE_F, DONE_F('terminé', 'finished', 'Un projet est terminé', 'A project is finished')],
    n: ['status', 'health'],
  },
  project_task: {
    app: 'project-work', one: { en: 'a task', fr: 'une tâche' }, re: /taches?|tasks?/, due: 'due_date', open: ['status', ['todo', 'in_progress']],
    m: [LATE_M],
    f: [LATE_F, DONE_F('terminée', 'finished', 'Une tâche est terminée', 'A task is finished')],
    n: ['status'],
  },
  time_entry: {
    app: 'time', one: { en: 'a time entry', fr: 'un temps passé' }, re: /temps( passes?)?|heures?|semaines?|journees?|time( entr(y|ies))?|hours?|weeks?/,
    m: [{ k: 'hours', unit: 'hour', re: /temps( passes?)?|dur\w+|heures?|journees?|time( entr(y|ies))?|lasts?|hours?/, label: { en: 'Hours', fr: 'Heures' }, from: (v) => num(v.hours), say: { en: 'it is {a} long', fr: 'il dure {a}' } }],
    f: [
      { k: 'send', re: /(marks? (the )?hours as )?(est |sont |is |are )?(confirm\w+)/, label: { en: 'confirmed', fr: 'confirmé' }, does: true, to: ['status', ['sent']], when: { en: 'Hours are confirmed', fr: 'Des heures sont confirmées' } },
      { k: 'noproject', re: /(sans|aucun) projet|(without|no) (a |any )?project/, label: { en: 'without a project', fr: 'sans projet' }, say: { en: 'it has no project', fr: 'il n’a pas de projet' } },
    ],
    n: ['status'],
  },
  pay_item: {
    app: 'payroll', one: { en: 'a payroll line', fr: 'une ligne de paie' }, re: /lignes?( de paie)?|primes?|paie|remboursements?|payroll( lines?)?|lines?|bonus(es)?|refunds?/,
    m: [{ ...amount(/montants?|amounts?|primes?|bonus(es)?|remboursements?|refunds?|lignes?( de paie)?|(payroll )?lines?/), of: 'amount' }],
    f: [{ k: 'check', re: /(est |is )?(a verifier|to check)/, label: { en: 'to check', fr: 'à vérifier' }, does: true, to: ['status', ['check']], when: { en: 'A payroll line is to check', fr: 'Une ligne de paie est à vérifier' } }],
    n: ['kind', 'status'],
  },
  bug: {
    app: 'alm', one: { en: 'a bug', fr: 'un bug' }, re: /bugs?|anomalies?|defauts?|defects?/, open: ['status', ['open', 'in_fix', 'reopened']],
    m: [{ k: 'age', unit: 'day', re: /(est |reste |is |has been |stays )?(ouverte?|open|unresolved)( depuis| for)?|depuis/, label: { en: 'Age of the open bug', fr: 'Âge du bug ouvert' }, daily: true, say: { en: 'it is still open {a} after it was created', fr: 'il est encore ouvert {a} après sa création' } }],
    f: [{ k: 'nofix', re: /(le |son )?correctif (n est pas|pas) (decrit|ecrit|rempli|explique)|(the |its )?fix is not (written|described|filled in|explained)|(sans|aucune?) (dire |donner |decrire |expliquer |explication |description )*(le |la |du |de la |de )*(correctif|correction|solution)|(without|no) (saying |giving |describing |explaining )*(how |the |a )*(fix|correction|solution)/, label: { en: 'without its fix written', fr: 'sans correctif décrit' }, say: { en: 'its fix is not written', fr: 'son correctif n’est pas décrit' } }],
    n: ['severity', 'status', 'nature', 'decision'],
  },
  test_result: {
    app: 'alm', one: { en: 'a test result', fr: 'un résultat de test' }, re: /tests?|resultats?|results?|verdicts?/,
    m: [],
    f: [
      { k: 'failed', re: /(est |a |is |has )?(echou\w+|fail(s|ed)?\b)/, label: { en: 'failed', fr: 'échoué' }, say: { en: 'it failed', fr: 'il a échoué' } },
      { k: 'noproof', re: /(sans|aucune) preuve|(without|no) (a |any )?(proof|evidence)/, label: { en: 'without evidence', fr: 'sans preuve' }, say: { en: 'it has no evidence', fr: 'il n’a pas de preuve' } },
      { k: 'nobug', re: /(sans|aucun) bug( lie| associe)?|(without|no) (a |any )?(linked )?bug/, label: { en: 'without a linked bug', fr: 'sans bug lié' }, say: { en: 'no bug is linked to it', fr: 'aucun bug n’y est lié' } },
    ],
    n: ['verdict'],
  },
  knowledge_article: {
    app: 'knowledge', one: { en: 'an article', fr: 'un article' }, re: /articles?|documentations?/,
    m: [{ k: 'stale', unit: 'day', re: /(n est |n a |is |has )?(pas|sans|not|hasn t|isn t|without)( ete| been)? (mis\w* a jour|mise a jour|modifie\w*|change\w*|relue?s?|updated?|edited|reviewed|touched)|unchanged/, label: { en: 'Not changed for', fr: 'Pas modifié depuis' }, daily: true, say: { en: 'it has not changed for {a}', fr: 'il n’a pas été modifié depuis {a}' } }],
    f: [PUBLISH('Un article est publié', 'An article is published'), EMPTY_F],
    n: ['status', 'audience', 'topic'],
  },
  creation: {
    app: 'creative', one: { en: 'a creation', fr: 'une création' }, re: /creations?|visuels?|creatives?/, due: 'due_date', open: ['status', ['idea', 'in_progress', 'to_approve', 'changes_requested', 'approved']],
    m: [LATE_M],
    f: [
      LATE_F,
      PUBLISH('Une création est publiée', 'A creation is published'),
      { k: 'norights', re: /(avec |si |et |dont )?(les |des |aux )?droits( d un asset| des assets)? (ne sont pas |non |pas |restent |sont |restant )?(a verifier|verifies)|(with |its |the )?(unchecked rights|rights( of (an asset|its assets))? (are |is )?(not |still |left )?(checked|cleared|to check))/, label: { en: 'with an asset whose rights are to check', fr: 'avec un asset aux droits à vérifier' }, say: { en: 'the rights of one of its assets are to check', fr: 'les droits d’un de ses assets sont à vérifier' } },
    ],
    n: ['status', 'kind', 'channel'],
  },
  creative_asset: {
    app: 'creative', one: { en: 'an asset', fr: 'un asset' }, re: /assets?|medias?|fichiers?|files?/,
    m: [],
    f: [{ k: 'nolicence', re: /(sans|aucune) (texte de )?licence|(without|no) (a |any )?licen[cs]e/, label: { en: 'without its licence written', fr: 'sans licence écrite' }, say: { en: 'its licence is not written', fr: 'sa licence n’est pas écrite' } }],
    n: ['rights', 'kind', 'origin'],
  },
  blog_post: {
    app: 'blog', one: { en: 'an article', fr: 'un article' }, re: /articles?|posts?|billets?/,
    m: [],
    f: [
      PUBLISH('Un article est publié', 'An article is published', 'live'),
      { k: 'plan', re: /(est |soit |is |be )(programmee?|scheduled)/, label: { en: 'scheduled', fr: 'programmé' }, does: true, to: ['status', ['sched']], when: { en: 'An article is scheduled', fr: 'Un article est programmé' } },
      EMPTY_F,
      { k: 'nosummary', re: /(sans|aucun) resume|(without|no) (a |any )?summary/, label: { en: 'without a summary', fr: 'sans résumé' }, say: { en: 'it has no summary', fr: 'il n’a pas de résumé' } },
    ],
    n: ['status', 'topic', 'author'],
  },
  site_page: {
    app: 'website', one: { en: 'a page', fr: 'une page' }, re: /pages?/,
    m: [],
    f: [PUBLISH('Une page est publiée', 'A page is published', 'live'), { ...EMPTY_F, k: 'nohtml', say: { en: 'it is empty', fr: 'elle est vide' } }],
    n: ['status'],
  },
  form: {
    app: 'forms', one: { en: 'a form', fr: 'un formulaire' }, re: /formulaires?|forms?|sondages?|surveys?/,
    m: [],
    f: [PUBLISH('Un formulaire est publié', 'A form is published', 'live'), { k: 'close', re: /(est |soit |is |be )?(fermee?|closed)|\bferme (un|le|ce) (?=formulaire)|\bcloses (a|the) (?=form)/, label: { en: 'closed', fr: 'fermé' }, does: true, to: ['status', ['closed']], when: { en: 'A form is closed', fr: 'Un formulaire est fermé' } }],
    n: ['status', 'kind'],
  },
  form_answer: {
    app: 'forms', one: { en: 'an answer', fr: 'une réponse' }, re: /reponses?|answers?/, contact: true,
    m: [],
    f: [{ k: 'spam', re: /(est |is )?(un )?(indesirable|spam)/, label: { en: 'spam', fr: 'indésirable' }, does: true, to: ['status', ['spam']], when: { en: 'An answer is marked as spam', fr: 'Une réponse est marquée indésirable' } }],
    n: ['status'],
  },
})
export const isWork = (object) => Object.hasOwn(WORK, object)

const FLAGS = {
  noaddress: (v) => blank(v.address), nostaff: (v) => blank(v.staff), notracking: (v) => blank(v.tracking), nophoto: (v) => blank(v.photo), noenergy: (v) => blank(v.energy), nofix: (v) => blank(v.fix), failed: (v) => v.verdict === 'failed', noproof: (v) => blank(v.evidence),
  nobug: (v) => blank(v.bugs), empty: (v) => blank(v.body), nohtml: (v) => blank(v.html), nosummary: (v) => blank(v.summary), nolicence: (v) => blank(v.licence), noproject: (v) => blank(v.project),
  norights: (v, get) => (Array.isArray(v.assets) ? v.assets : [v.assets]).some((id) => { const a = blank(id) ? null : get('creative_asset', id); return isPlain(a) && a.deleted === null && a.values.rights === 'to_check' }),
}
/** The most people of the team already off on one of the days of this time off, beside its own. `others`: the values of the rows of the table. */
function awayWith (v, others) {
  if (blank(v.date)) return 0
  const off = others.filter((o) => o.status === 'ok' && !blank(o.date) && o.staff !== v.staff && o.date <= (v.until || v.date) && (o.until || o.date) >= v.date)
  // the count only grows on the first day of somebody's: those days are enough
  return Math.max(0, ...[v.date, ...off.map((o) => o.date).filter((d) => d > v.date)].map((d) => new Set(off.filter((o) => o.date <= d && (o.until || o.date) >= d).map((o) => o.staff)).size))
}
/** The flat row of a record. `get(object, id)` reads another one, `all(object)` the values of every row of a table. */
export function workRow (object, v, get, all = () => []) {
  const S = WORK[object]
  return {
    ...Object.fromEntries(S.n.map((n) => [n, v[n] ?? ''])),
    ...Object.fromEntries(S.f.filter((y) => FLAGS[y.k] !== undefined).map((y) => [y.k, FLAGS[y.k](v, get)])),
    ...Object.fromEntries(S.m.filter((y) => y.from !== undefined).map((y) => [y.k, y.from(v)])),
    ...(object === 'property' ? { price: num(v.price) } : S.m.some((y) => y.k === 'amount') ? { amount: num(v[S.m.find((y) => y.k === 'amount').of ?? 'value']) } : {}),
    ...(object === 'time_off' && !blank(v.date) ? { length: Math.round((Date.parse(v.until || v.date) - Date.parse(v.date)) / DAY) + 1, away: v.status === 'no' ? 0 : awayWith(v, all(object)) } : {}),
  }
}
/** The gestures of a write: the choices it has just reached. `was` is null for a new record. */
export const workGestures = (object, v, was) => WORK[object].f.filter(({ to }) => to !== undefined && to[1].includes(v[to[0]]) && (was === null || !to[1].includes(was[to[0]]))).map((y) => y.k)
/** The moments its measures of days count from, or to (`down`), in milliseconds. */
export function workTimes (object, rec) {
  const S = WORK[object]
  const v = rec.values
  const open = S.open === undefined || S.open[1].includes(v[S.open[0]])
  const at = { late: open && !blank(v[S.due]) ? Date.parse(v[S.due]) : NaN, age: open ? Date.parse(rec.created.at) : NaN, stale: Date.parse(rec.modified.at), left: object === 'property' && !['sold', 'mandate-draft'].includes(v.status) && !blank(v.mandate_until) ? Date.parse(v.mandate_until) + DAY : NaN }
  return Object.fromEntries(S.m.filter((y) => Number.isFinite(at[y.k])).map((y) => [y.k, at[y.k]]))
}
/** Those moments as numbers of days, today. A date that is over leaves nothing « left ». */
export const workDays = (object, times, now) => Object.fromEntries(WORK[object].m.filter((y) => times[y.k] !== undefined).map((y) => [y.k, Math.floor((y.down ? times[y.k] - now : now - times[y.k]) / DAY)]).filter(([, n]) => n >= 0))
/** The person of the CRM a record is about, if any. */
export const workContact = (object, v) => (WORK[object].contact ? one(v.contact) : undefined) || undefined

// What the rules of Sales, Real estate, ALM, Knowledge, Creative Studio, People, Appointments, Website, Forms, Blog, Purchases, Inventory, Manufacturing, Quality, Maintenance, the till, Invoicing, Expenses, Bank, VAT, Projects, Time, Payroll, Contracts, Recruiting, Discussions, Calls, Resources, Fleet, Events and Courses can be about: one subject for each table, under the name of the table. business-rules.mjs reads them with its own; the rows
// are made by `workRow` and `workTimes` below, so a subject is described in this one file. Pure.
//
//   m, f, n   as in business-rules.mjs. `say` is how a condition reads in a sentence ({a}: the measure, {de}: the same after « de »), `when` how a gesture does
//   to        a gesture that is a choice: { field, one of these values }
//   later     that gesture is about a record that was there: made with this choice, it is not one
//   by, as    a state that is a measure said without a number: « is late » is « late by at least 1 day »
//   down      a number of days that shrinks (what is left before a date)
//   ends      the date a number of days « left » runs to: [the date, the choice that says it is over, its values]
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
const DONE_F = (label, when) => ({ k: 'finish', re: /(marks? ((a|the) )?(projects?|tasks?) as )?(est |soit |is |be |gets )?(termine\w*|finie?s?|finish(es|ed)?|complete[ds]?|done)\b/, label, does: true, to: ['status', ['done']], when })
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
    f: [LATE_F, DONE_F({ en: 'finished', fr: 'terminé' }, { en: 'A project is finished', fr: 'Un projet est terminé' })],
    n: ['status', 'health'],
  },
  project_task: {
    app: 'project-work', one: { en: 'a task', fr: 'une tâche' }, re: /taches?|tasks?/, due: 'due_date', open: ['status', ['todo', 'in_progress']],
    m: [LATE_M],
    f: [LATE_F, DONE_F({ en: 'finished', fr: 'terminée' }, { en: 'A task is finished', fr: 'Une tâche est terminée' })],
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
  contract: {
    app: 'contracts', one: { en: 'a contract', fr: 'un contrat' }, re: /contrats?|contracts?|baux|bail|leases?|preavis|resiliations?/, ends: ['act_by', 'status', ['draft', 'ended']],
    m: [
      { k: 'left', unit: 'day', re: /(il )?reste|dernier jour|preavis|pour agir|last day|to act|notice|left/, label: { en: 'Days left to act', fr: 'Jours restants pour agir' }, daily: true, down: true, say: { en: 'the last day to act is in {a}', fr: 'le dernier jour pour agir est dans {a}' } },
      { ...amount(/montants?|prix|loyers?|amounts?|prices?|rents?|contrats?|contracts?/), of: 'amount' },
    ],
    f: [
      { k: 'sign', re: /(est |soit |is |gets )?(signe\w*|signs?|signed|en vigueur|in force)/, label: { en: 'signed', fr: 'signé' }, does: true, to: ['status', ['active']], when: { en: 'A contract comes into force', fr: 'Un contrat entre en vigueur' } },
      { k: 'end', re: /(est |soit |is |gets )?(resili\w+|terminated?|ends|ended)/, label: { en: 'ended', fr: 'résilié' }, does: true, to: ['status', ['ending', 'ended']], when: { en: 'A contract is ended', fr: 'Un contrat est résilié' } },
    ],
    n: ['kind', 'status', 'renew'],
  },
  candidate: {
    app: 'recruiting', one: { en: 'an application', fr: 'une candidature' }, re: /candidat(ure)?s?|applica(tion|nt)s?/, open: ['status', ['new']],
    m: [{ k: 'age', unit: 'day', re: /attend\w*( une reponse)?( depuis)?|sans reponse depuis|depuis|(has been |is )?wait(s|ing)?( for)?|unanswered( for)?/, label: { en: 'Waiting for', fr: 'Attend depuis' }, daily: true, say: { en: 'nobody has read it for {a}', fr: 'personne ne l’a lue depuis {a}' } }],
    f: [
      { k: 'invite', re: /(est |soit |is |be )?(invit\w+)( (un|une|le|la|a|an|the) (?=candidat|applica))?( (a|pour) (un|l) entretien| to an interview)?/, label: { en: 'invited', fr: 'invitée' }, does: true, to: ['status', ['invited']], when: { en: 'An applicant is invited to an interview', fr: 'Une personne est invitée à un entretien' } },
      { k: 'interviewed', re: /(a |has |did )?(fait|passe|termine|finished|done|had) (son|un|l|an|the|their) (entretien|interview)|entretien (est )?(fait|termine)|interview is (done|over)/, label: { en: 'interview done', fr: 'entretien fait' }, does: true, to: ['status', ['interviewed']], when: { en: 'An interview is done', fr: 'Un entretien est fait' } },
      { k: 'nocv', re: /(sans|aucun) cv|(without|no) (a |any )?(cv|resume)/, label: { en: 'without a CV', fr: 'sans CV' }, say: { en: 'it has no CV', fr: 'elle n’a pas de CV' } },
    ],
    n: ['status', 'source'],
  },
  channel: {
    app: 'discussions', one: { en: 'a channel', fr: 'un canal' }, re: /canal|canaux|channels?|discussions?/,
    m: [],
    f: [{ k: 'pause', re: /(est |soit |is )?((mis\w*|met(tre)?) ((un|le|a|the) (?=canal))?)?(en pause|paused?s?)/, label: { en: 'paused', fr: 'en pause' }, does: true, to: ['status', ['paused']], when: { en: 'A channel is paused', fr: 'Un canal est en pause' } },
      { k: 'archive', re: /(est |soit |is |be )?(archiv\w+|put away)/, label: { en: 'put away', fr: 'archivé' }, does: true, to: ['status', ['archived']], when: { en: 'A channel is put away', fr: 'Un canal est archivé' } }],
    n: ['status'],
  },
  meeting: {
    app: 'calls', one: { en: 'a call', fr: 'un appel' }, re: /appels?|visios?(conferences?)?|reunions?|calls?|meetings?/,
    m: [],
    f: [
      { k: 'missed', re: /(goal|objectif)( d un appel| of a call)? (n est pas |n a pas ete |is not |was not |not )(atteint|reached)|(ne |does not |doesn t )?(atteint|reach) pas (son|l) objectif|(misses|missed) (its|the) goal/, label: { en: 'goal not reached', fr: 'objectif pas atteint' }, does: true, to: ['result', ['no']], when: { en: 'A call does not reach its goal', fr: 'Un appel n’atteint pas son objectif' } },
      { k: 'finish', re: /(se |est |is )?(termin\w+|finie?|over|ends|finish(es|ed)?)\b/, label: { en: 'over', fr: 'terminé' }, does: true, to: ['status', ['done']], when: { en: 'A call is over', fr: 'Un appel est terminé' } },
      { k: 'nogoal', re: /(sans|aucun) objectif|(without|no) (a |any )?goal/, label: { en: 'without a goal', fr: 'sans objectif' }, say: { en: 'it has no goal', fr: 'il n’a pas d’objectif' } },
    ],
    n: ['kind', 'status', 'channel', 'result'],
  },
  resource: {
    app: 'resources', one: { en: 'a resource', fr: 'une ressource' }, re: /ressources?|appareils?|machines?|cameras?|capteurs?|portails?|resources?|devices?|sensors?|gates?/,
    m: [{ ...amount(/(prix|cout|price|cost)( (par|de l|an|per) heure| an hour| per hour)?|coutent?|costs?/, 'Cost an hour', 'Coût par heure'), of: 'cost' }],
    f: [
      { k: 'lost', re: /(ne |n )?(repond\w*) (plus|pas)|(does not|doesn t|stops?|no longer) (answer\w*|respond\w*)|not answering/, label: { en: 'not answering', fr: 'ne répond plus' }, does: true, to: ['status', ['lost']], when: { en: 'A resource no longer answers', fr: 'Une ressource ne répond plus' } },
      { k: 'start', re: /(est |soit |is )?(allum\w+|demarr\w+|turn(s|ed)? on|switch(es|ed)? on|start(s|ed)?)( (une|un|la|le|a|the) (?=machine|ressource|appareil|resource|device))?/, label: { en: 'turned on', fr: 'allumée' }, does: true, to: ['status', ['on']], when: { en: 'A resource is turned on', fr: 'Une ressource est allumée' } },
    ],
    n: ['kind', 'status', 'family'],
  },
  vehicle_event: {
    app: 'fleet', one: { en: 'a follow-up', fr: 'un suivi' }, re: /suivis?|follow.ups?|vehicules?|vehicles?|flotte|fleet|echeances?/, due: 'due_date', open: ['status', ['todo', 'booked']], ends: ['due_date', 'status', ['done']],
    m: [
      { k: 'left', unit: 'day', re: /(il )?reste|avant (un |l )?echeance|due in|before (it is |a )?due|left/, label: { en: 'Days left', fr: 'Jours restants' }, daily: true, down: true, say: { en: 'it is due in {a}', fr: 'l’échéance est dans {a}' } },
      LATE_M,
      { ...amount(/couts?|coute\w*|montants?|prix|costs?|amounts?|prices?|suivis?|follow.ups?/, 'Cost', 'Coût'), of: 'cost' },
    ],
    f: [LATE_F, { k: 'nostaff', re: /(sans|aucun) conducteur|(without|no) (a |any )?driver/, label: { en: 'without a driver', fr: 'sans conducteur' }, say: { en: 'nobody is named as the driver', fr: 'aucun conducteur n’est nommé' } }],
    n: ['kind', 'status'],
  },
  event: {
    app: 'events', one: { en: 'an event', fr: 'un évènement' }, re: /evenements?|events?|ateliers?|workshops?/,
    m: [{ ...amount(/prix|billets?|prices?|tickets?/, 'Price', 'Prix'), of: 'price' }],
    f: [
      { k: 'open', re: /(ouvre|ouvrir|opens?) (les |l |the )?(inscriptions?|registrations?)|(inscriptions?|registrations?)( (d un|of an) (evenement|event))? (est |sont |is |are )?(ouverte?s?|open(ed|s)?)/, label: { en: 'registration open', fr: 'inscriptions ouvertes' }, does: true, to: ['status', ['open']], when: { en: 'The registration of an event opens', fr: 'Les inscriptions d’un évènement ouvrent' } },
      { k: 'cancel', re: /(est |soit |is |be )?(annul\w+|cancel\w*)/, label: { en: 'cancelled', fr: 'annulé' }, does: true, to: ['status', ['cancelled']], when: { en: 'An event is cancelled', fr: 'Un évènement est annulé' } },
    ],
    n: ['status', 'pay'],
  },
  attendee: {
    app: 'events', one: { en: 'a registration', fr: 'une inscription' }, re: /inscriptions?|inscrits?|registrations?|attendees?/, contact: true,
    m: [{ k: 'filled', unit: '%', re: /(rempli\w*|prend|prennent|fill\w*|takes?)( (plus|more|over|au moins|at least))?|places?( prises)?|seats?( taken)?/, label: { en: 'Seats taken', fr: 'Places prises' }, say: { en: '{a} of the seats are taken with it', fr: '{a} des places sont prises avec elle' } }],
    f: [
      { k: 'wait', re: /(est |arrive |goes |is )?(sur |en |dans |on )?((la |the )?liste d attente|(the )?waiting list)/, label: { en: 'on the waiting list', fr: 'en liste d’attente' }, does: true, to: ['status', ['wait']], when: { en: 'Somebody is put on the waiting list', fr: 'Une personne est mise en liste d’attente' } },
      { k: 'cancel', re: /(est |soit |is |be )?(annul\w+|cancel\w*)/, label: { en: 'cancelled', fr: 'annulée' }, does: true, to: ['status', ['cancelled']], when: { en: 'A registration is cancelled', fr: 'Une inscription est annulée' } },
    ],
    n: ['status'],
  },
  enrolment: {
    app: 'courses', one: { en: 'an enrolment', fr: 'une inscription' }, re: /inscriptions?|formations?|enrolments?|trainings?/, due: 'due_date', open: ['status', ['invited', 'doing', 'failed']], ends: ['expires', 'status', ['invited', 'doing', 'failed']],
    m: [
      { k: 'left', unit: 'day', re: /(il )?reste|expire\w*|n est plus valable|(is )?no longer valid|valable|left/, label: { en: 'Days it still holds', fr: 'Jours de validité restants' }, daily: true, down: true, say: { en: 'it holds for {a} more', fr: 'elle est encore valable {a}' } },
      LATE_M,
      { k: 'score', unit: '%', re: /notes?|scores?|resultats?|results?/, label: { en: 'Score', fr: 'Note' }, from: (v) => num(v.score), say: { en: 'the score is {a}', fr: 'la note est {de}' } },
    ],
    f: [
      LATE_F,
      { k: 'pass', re: /(est |is )?(reussi\w*|pass(es|ed)?)\b/, label: { en: 'passed', fr: 'réussie' }, does: true, to: ['status', ['passed']], when: { en: 'A course is passed', fr: 'Un cours est réussi' } },
      { k: 'fail', re: /(est |is )?(ratee?s?|echou\w+|a repasser|fail(s|ed)?|to take again)\b/, label: { en: 'to take again', fr: 'à repasser' }, does: true, to: ['status', ['failed']], when: { en: 'A quiz is failed', fr: 'Un quiz est raté' } },
    ],
    n: ['status'],
  },
  course: {
    app: 'courses', one: { en: 'a course', fr: 'un cours' }, re: /cours|courses?/,
    m: [],
    f: [PUBLISH('Un cours est publié', 'A course is published', 'live'), { k: 'retire', re: /(est |soit |is |be )?(retiree?|retired?)/, label: { en: 'retired', fr: 'retiré' }, does: true, to: ['status', ['retired']], when: { en: 'A course is retired', fr: 'Un cours est retiré' } }],
    n: ['status', 'audience'],
  },
  purchase_order: {
    app: 'purchases', one: { en: 'a purchase order', fr: 'une commande d’achat' }, re: /commandes?( d achat| fournisseurs?)?|achats?|purchases?( orders?)?|orders?|livraisons?|deliver(y|ies)/, due: 'due', open: ['status', ['ordered']], contact: true,
    m: [LATE_M, amount(/montants?|totaux|total|valeurs?|amounts?|values?|commandes?|achats?|purchases?|orders?/)],
    f: [
      LATE_F,
      { k: 'send', re: /(est |soit |is |be )?(envoy\w+|envoie|sent|sends?|sending)( (au|a un|to the|to a) (fournisseur|supplier))?/, label: { en: 'sent to the supplier', fr: 'envoyée au fournisseur' }, does: true, to: ['status', ['ordered']], when: { en: 'An order is sent to a supplier', fr: 'Une commande est envoyée à un fournisseur' } },
      { k: 'cancel', re: /(est |soit |is |be )?(annul\w+|cancel\w*)/, label: { en: 'cancelled', fr: 'annulée' }, does: true, to: ['status', ['cancelled']], when: { en: 'An order is cancelled', fr: 'Une commande est annulée' } },
    ],
    n: ['status'],
  },
  stock_lot: {
    app: 'inventory', one: { en: 'a lot', fr: 'un lot' }, re: /lots?|batch(es)?/, ends: ['expires', 'status', ['blocked']],
    m: [{ k: 'left', unit: 'day', re: /peri(me\w*|ssent)|expir\w*|(il )?reste|se perime\w*|left/, label: { en: 'Days before it expires', fr: 'Jours avant sa date' }, daily: true, down: true, say: { en: 'it expires in {a}', fr: 'il périme dans {a}' } }],
    f: [
      { k: 'release', re: /(est |soit |is |be |gets? )?(liber\w+|debloqu\w+|releas\w+|unblock\w*|freed)/, label: { en: 'released', fr: 'libéré' }, does: true, later: true, to: ['status', ['free']], when: { en: 'A lot is released', fr: 'Un lot est libéré' } },
      { k: 'stop', re: /(est|soit|is|be|gets?) (bloque\w*|blocked)/, label: { en: 'blocked', fr: 'bloqué' }, does: true, to: ['status', ['blocked']], when: { en: 'A lot is blocked', fr: 'Un lot est bloqué' } },
    ],
    n: ['status'],
  },
  stock_count: {
    app: 'inventory', one: { en: 'a stock count', fr: 'un inventaire' }, re: /inventaires?|stock counts?|counts?|stocktak\w+/,
    m: [{ k: 'off', unit: 'money', re: /montre\w*|shows?|ecarts?|gaps?|differences?|\boff\b/, label: { en: 'Gap', fr: 'Écart' }, from: (v) => (typeof v.gap === 'number' ? Math.abs(v.gap) : undefined), say: { en: 'the gap is {a}', fr: 'l’écart est {de}' } }],
    f: [{ k: 'apply', re: /(est |soit |is |be )?(appliqu\w+|appl(y|ies|ied|ying))/, label: { en: 'applied', fr: 'appliqué' }, does: true, to: ['status', ['done']], when: { en: 'A stock count is applied', fr: 'Un inventaire est appliqué' } }],
    n: ['status'],
  },
  production: {
    app: 'manufacturing', one: { en: 'a work order', fr: 'une fabrication' }, re: /fabrications?|ordres?( de fabrication)?|work orders?|productions?/, due: 'due', open: ['status', ['draft', 'ready', 'doing']],
    m: [LATE_M],
    f: [
      LATE_F,
      { k: 'confirm', re: /(est |soit |is |be )?(confirm\w*|lanc(e|ee|er|ees)\b)/, label: { en: 'confirmed', fr: 'confirmée' }, does: true, to: ['status', ['ready', 'doing']], when: { en: 'A work order is confirmed', fr: 'Une fabrication est confirmée' } },
      { k: 'finish', re: /(est |soit |is |be )?(termin\w+|finish\w*)/, label: { en: 'finished', fr: 'terminée' }, does: true, to: ['status', ['done']], when: { en: 'A work order is finished', fr: 'Une fabrication est terminée' } },
      { k: 'cancel', re: /(est |soit |is |be )?(annul\w+|cancel\w*)/, label: { en: 'cancelled', fr: 'annulée' }, does: true, to: ['status', ['cancelled']], when: { en: 'A work order is cancelled', fr: 'Une fabrication est annulée' } },
    ],
    n: ['status'],
  },
  production_run: {
    app: 'manufacturing', one: { en: 'a declaration', fr: 'une déclaration' }, re: /declarations?|pieces|jetees?|thrown away|scrap(ped)?/,
    m: [{ k: 'waste', unit: '%', re: /(des |de |of )?(the )?(pieces )?(sont |est |are |is |get )?(jete\w*|thrown away|scrap(ped)?)|pertes?|waste/, label: { en: 'Thrown away', fr: 'Pièces jetées' }, from: (v) => (v.kind !== 'undo' && (v.good ?? 0) + (v.scrap ?? 0) > 0 ? (v.scrap ?? 0) / ((v.good ?? 0) + (v.scrap ?? 0)) * 100 : undefined), say: { en: '{a} of the pieces are thrown away', fr: 'la part jetée est {de}' } }],
    f: [], n: ['kind'],
  },
  quality_check: {
    app: 'quality', one: { en: 'a check', fr: 'un contrôle' }, re: /controles?|checks?/, open: ['status', ['todo']],
    m: [{ k: 'age', unit: 'day', re: /attend\w*( depuis)?|(has been |is )?waiting( for)?|depuis/, label: { en: 'Waiting for', fr: 'Attend depuis' }, daily: true, say: { en: 'it is still to do {a} after it was planned', fr: 'il attend encore {a} après avoir été prévu' } }],
    f: [{ k: 'failed', re: /(est |a |is |has )?(rate\w*|echou\w+|fail(s|ed)?\b)/, label: { en: 'failed', fr: 'raté' }, does: true, to: ['status', ['ko']], when: { en: 'A check fails', fr: 'Un contrôle est raté' } }],
    n: ['status'],
  },
  quality_issue: {
    app: 'quality', one: { en: 'an issue', fr: 'un défaut' }, re: /defauts?|problemes?|issues?|defects?/, open: ['status', ['open', 'doing']],
    m: [{ k: 'age', unit: 'day', re: /(est |reste |is |has been |stays )?(ouverte?|open|unresolved)( depuis| for)?|depuis/, label: { en: 'Age of the open issue', fr: 'Âge du défaut ouvert' }, daily: true, say: { en: 'it is still open {a} after it was found', fr: 'il est encore ouvert {a} après avoir été trouvé' } }],
    f: [], n: ['status', 'decision'],
  },
  care_job: {
    app: 'maintenance', one: { en: 'a repair or a planned care', fr: 'une intervention' }, re: /interventions?|entretiens?|pannes?|reparations?|breakdowns?|repairs?|maintenance|(planned )?care/, due: 'date', open: ['status', ['todo', 'doing']],
    m: [LATE_M, { ...amount(/couts?|coute\w*|costs?|prix|prices?/, 'Cost', 'Coût'), of: 'cost' }],
    f: [LATE_F, { k: 'down', re: /(une |a )?(panne|breakdown) (est |is )?(signale\w*|reported)|(tombe|est) en panne|breaks? down/, label: { en: 'breakdown reported', fr: 'panne signalée' }, does: true, to: ['kind', ['down']], when: { en: 'A breakdown is reported', fr: 'Une panne est signalée' } }],
    n: ['status'],
  },
  till_sale: {
    app: 'pos', one: { en: 'a ticket', fr: 'un ticket' }, re: /tickets?|ventes?|sales?|receipts?|remboursements?|refunds?|remises?|discounts?/, contact: true,
    m: [
      { k: 'cut', unit: '%', re: /remises?|reductions?|discounts?/, label: { en: 'Discount', fr: 'Remise' }, from: (v) => num(v.cut), say: { en: 'the discount is {a}', fr: 'la remise est {de}' } },
      // a refund is under zero: what counts is how much
      { ...amount(/montants?|totaux|total|amounts?|tickets?|remboursements?|refunds?/), from: (v) => (typeof v.value === 'number' ? Math.abs(v.value) : undefined) },
    ],
    f: [{ k: 'refund', re: /(un |une |a )?(rembourse\w*|refund\w*)( (est |is )?(fait|made))?/, label: { en: 'refund', fr: 'remboursement' }, does: true, to: ['kind', ['refund']], when: { en: 'A refund is made', fr: 'Un remboursement est fait' } }],
    n: ['pay'],
  },
  till_session: {
    app: 'pos', one: { en: 'a day of the till', fr: 'une journée de caisse' }, re: /caisses?|journees? de caisse|tills?|drawers?/,
    m: [{ k: 'off', unit: 'money', re: /montre\w*|shows?|ecarts?|gaps?|differences?|\boff\b/, label: { en: 'Gap', fr: 'Écart' }, from: (v) => (typeof v.gap === 'number' ? Math.abs(v.gap) : undefined), say: { en: 'the gap is {a}', fr: 'l’écart est {de}' } }],
    f: [{ k: 'close', re: /(\b(est|se|is) )?(ferm\w+|clos(e|es|ed|ing)\b)/, label: { en: 'closed', fr: 'fermée' }, does: true, to: ['status', ['closed']], when: { en: 'The till is closed', fr: 'La caisse est fermée' } }],
    n: ['status'],
  },
  invoice: {
    app: 'invoicing', one: { en: 'an invoice', fr: 'une facture' }, re: /factures?|avoirs?|acomptes?|invoices?|credit notes?|deposits?/, due: 'due_date', open: ['status', ['sent', 'partial']], contact: true,
    // a credit note is under zero: what counts is how much
    m: [LATE_M, { ...amount(/montants?|totaux|total|amounts?|factures?|invoices?|avoirs?|credit notes?/), from: (v) => (typeof v.total === 'number' ? Math.abs(v.total) : undefined) }],
    f: [
      LATE_F,
      { k: 'issue', re: /(est |soit |is |be )?(valid\w+|issu(e|es|ed|ing)\b)/, label: { en: 'validated', fr: 'validée' }, does: true, to: ['status', ['sent', 'partial', 'paid']], when: { en: 'An invoice is validated', fr: 'Une facture est validée' } },
      { k: 'pay', re: /(est |soit |is |be )?(payee?s?|paid|encaissee?s?)\b/, label: { en: 'paid', fr: 'payée' }, does: true, to: ['status', ['paid']], when: { en: 'An invoice is paid', fr: 'Une facture est payée' } },
      { k: 'reject', re: /(est |soit |is |be )?(rejet\w+|reject\w*)/, label: { en: 'rejected', fr: 'rejetée' }, does: true, to: ['network', ['rejected']], when: { en: 'An invoice is rejected by the platform', fr: 'Une facture est rejetée par la plateforme' } },
    ],
    n: ['status', 'kind'],
  },
  supplier_invoice: {
    app: 'invoicing', one: { en: 'an invoice to pay', fr: 'une facture à payer' }, re: /factures? (a payer|d achat|(d un |du |de )?fournisseurs?|recues?)|invoices? to pay|suppliers? invoices?|bills?/, due: 'due_date', open: ['status', ['check', 'ok']], contact: true,
    m: [LATE_M, { ...amount(/montants?|totaux|total|amounts?|factures?|invoices?|bills?/), of: 'total' }],
    f: [
      LATE_F,
      { k: 'accept', re: /(est |soit |is |be )?(accept\w*|bonnes? a payer|good to pay)/, label: { en: 'accepted', fr: 'acceptée' }, does: true, to: ['status', ['ok']], when: { en: 'An invoice to pay is accepted', fr: 'Une facture à payer est acceptée' } },
      { k: 'dispute', re: /(est |soit |is |be )?(contest\w+|disput\w+)/, label: { en: 'disputed', fr: 'contestée' }, does: true, to: ['status', ['dispute']], when: { en: 'An invoice to pay is disputed', fr: 'Une facture à payer est contestée' } },
    ],
    n: ['status', 'category'],
  },
  expense: {
    app: 'expenses', one: { en: 'an expense', fr: 'une dépense' }, re: /depenses?|notes? de frais|recus?|expenses?/, open: ['status', ['incomplete', 'todo']],
    m: [amount(/montants?|totaux|total|amounts?|depenses?|expenses?/), { k: 'age', unit: 'day', re: /attend\w*( depuis)?|(has been |is )?waiting( for)?|depuis/, label: { en: 'Waiting for', fr: 'Attend depuis' }, daily: true, say: { en: 'it is still to answer {a} after it was added', fr: 'elle attend encore {a} après son ajout' } }],
    f: [
      { k: 'noreceipt', re: /(sans|pas de|aucun) (recu|justificatif)|(without|no) (a )?receipt/, label: { en: 'without a receipt', fr: 'sans reçu' }, say: { en: 'it has no receipt', fr: 'elle n’a pas de reçu' } },
      { k: 'approve', re: /(est |soit |is |be )?(valid\w+|approv\w+|approuv\w+)/, label: { en: 'approved', fr: 'validée' }, does: true, to: ['status', ['ok', 'repay', 'repaid']], when: { en: 'An expense is approved', fr: 'Une dépense est validée' } },
      { k: 'refuse', re: /(est|soit|is|be|kaby) (refus\w+|declin\w+)/, label: { en: 'refused', fr: 'refusée' }, does: true, to: ['status', ['refused']], when: { en: 'An expense is refused', fr: 'Une dépense est refusée' } },
    ],
    n: ['status', 'category'],
  },
  payment: {
    app: 'invoicing', one: { en: 'a payment', fr: 'un paiement' }, re: /paiements?|payments?|reglements?|encaissements?/, contact: true,
    m: [amount(/montants?|totaux|total|amounts?|paiements?|payments?/)],
    f: [{ k: 'fail', re: /(est |soit |is |be )?(rejet\w+|reject\w*|echou\w+|fail(s|ed)?\b)/, label: { en: 'rejected', fr: 'rejeté' }, does: true, to: ['status', ['failed']], when: { en: 'A payment is rejected', fr: 'Un paiement est rejeté' } }],
    n: ['status', 'direction'],
  },
  bank_line: {
    app: 'bank', one: { en: 'a transaction', fr: 'une opération' }, re: /operations?|transactions?|virements?|prelevements?|transfers?|debits?/, open: ['status', ['todo']],
    m: [{ ...amount(/montants?|totaux|total|amounts?|operations?|transactions?|virements?|transfers?/), from: (v) => (typeof v.amount === 'number' ? Math.abs(v.amount) : undefined) }, { k: 'age', unit: 'day', re: /attend\w*( depuis)?|(has been |is )?waiting( for)?|depuis/, label: { en: 'Waiting for', fr: 'Attend depuis' }, daily: true, say: { en: 'it is still to match {a} after it came', fr: 'elle attend encore {a} après son arrivée' } }],
    f: [{ k: 'match', re: /(est |soit |is |be )?(rapproch\w+|match\w*)/, label: { en: 'matched', fr: 'rapprochée' }, does: true, to: ['status', ['done']], when: { en: 'A transaction is matched', fr: 'Une opération est rapprochée' } }],
    n: ['status'],
  },
  period: {
    app: 'books', one: { en: 'a month', fr: 'un mois' }, re: /mois|months?|cloture|closing/,
    m: [{ ...amount(/tva|vat|montants?|amounts?/, 'VAT to pay', 'TVA à payer'), from: (v) => num(v.due), say: { en: 'the VAT to pay is {a}', fr: 'la TVA à payer est {de}' } }],
    f: [
      { k: 'close', re: /(est |soit |is |be )?(clotur\w+|clos(e|es|ed|ing)\b|ferm\w+)/, label: { en: 'closed', fr: 'clôturé' }, does: true, to: ['status', ['closed']], when: { en: 'A month is closed', fr: 'Un mois est clôturé' } },
      { k: 'reopen', re: /(est |soit |is |be )?(rouv\w+|reopen\w*|open(s|ed)? again)/, label: { en: 'opened again', fr: 'rouvert' }, does: true, later: true, to: ['status', ['open']], when: { en: 'A month is opened again', fr: 'Un mois est rouvert' } },
    ],
    n: ['status'],
  },
})
export const isWork = (object) => Object.hasOwn(WORK, object)

const FLAGS = {
  noaddress: (v) => blank(v.address), nostaff: (v) => blank(v.staff), notracking: (v) => blank(v.tracking), nophoto: (v) => blank(v.photo), noenergy: (v) => blank(v.energy), nofix: (v) => blank(v.fix), failed: (v) => v.verdict === 'failed', noproof: (v) => blank(v.evidence),
  nobug: (v) => blank(v.bugs), empty: (v) => blank(v.body), nohtml: (v) => blank(v.html), nosummary: (v) => blank(v.summary), noreceipt: (v) => blank(v.receipt), nolicence: (v) => blank(v.licence), noproject: (v) => blank(v.project), nocv: (v) => blank(v.cv), nogoal: (v) => blank(v.goal),
  norights: (v, get) => (Array.isArray(v.assets) ? v.assets : [v.assets]).some((id) => { const a = blank(id) ? null : get('creative_asset', id); return isPlain(a) && a.deleted === null && a.values.rights === 'to_check' }),
}
/** The most people of the team already off on one of the days of this time off, beside its own. `others`: the values of the rows of the table. */
function awayWith (v, others) {
  if (blank(v.date)) return 0
  const off = others.filter((o) => o.status === 'ok' && !blank(o.date) && o.staff !== v.staff && o.date <= (v.until || v.date) && (o.until || o.date) >= v.date)
  // the count only grows on the first day of somebody's: those days are enough
  return Math.max(0, ...[v.date, ...off.map((o) => o.date).filter((d) => d > v.date)].map((d) => new Set(off.filter((o) => o.date <= d && (o.until || o.date) >= d).map((o) => o.staff)).size))
}
/** How full an event is with this registration, in %. `others`: the values of the rows of the table; its own is known by its code. */
function filledWith (v, event, others) {
  if (!isPlain(event) || !(event.values.seats > 0)) return undefined
  const seated = (a) => ['unpaid', 'ok', 'in'].includes(a.status)
  return (others.filter((a) => a.event === v.event && a.code !== v.code && seated(a)).length + (seated(v) ? 1 : 0)) / event.values.seats * 100
}
/** The flat row of a record. `get(object, id)` reads another one, `all(object)` the values of every row of a table. */
export function workRow (object, v, get, all = () => []) {
  const S = WORK[object]
  return {
    ...Object.fromEntries(S.n.map((n) => [n, v[n] ?? ''])),
    ...Object.fromEntries(S.f.filter((y) => FLAGS[y.k] !== undefined).map((y) => [y.k, FLAGS[y.k](v, get)])),
    ...(object === 'property' ? { price: num(v.price) } : S.m.some((y) => y.k === 'amount') ? { amount: num(v[S.m.find((y) => y.k === 'amount').of ?? 'value']) } : {}),
    ...Object.fromEntries(S.m.filter((y) => y.from !== undefined).map((y) => [y.k, y.from(v)])),
    ...(object === 'time_off' && !blank(v.date) ? { length: Math.round((Date.parse(v.until || v.date) - Date.parse(v.date)) / DAY) + 1, away: v.status === 'no' ? 0 : awayWith(v, all(object)) } : {}),
    ...(object === 'attendee' && !blank(v.event) ? { filled: filledWith(v, get('event', v.event), all(object)) } : {}),
  }
}
/** The gestures of a write: the choices it has just reached. `was` is null for a new record. */
export const workGestures = (object, v, was) => WORK[object].f.filter(({ to, later }) => to !== undefined && !(later === true && was === null) && to[1].includes(v[to[0]]) && (was === null || !to[1].includes(was[to[0]]))).map((y) => y.k)
/** The moments its measures of days count from, or to (`down`), in milliseconds. */
export function workTimes (object, rec) {
  const S = WORK[object]
  const v = rec.values
  const open = S.open === undefined || S.open[1].includes(v[S.open[0]])
  const at = { late: open && !blank(v[S.due]) ? Date.parse(v[S.due]) : NaN, age: open ? Date.parse(rec.created.at) : NaN, stale: Date.parse(rec.modified.at), left: S.ends !== undefined ? (blank(v[S.ends[0]]) || S.ends[2].includes(v[S.ends[1]]) ? NaN : Date.parse(v[S.ends[0]]) + DAY) : object === 'property' && !['sold', 'mandate-draft'].includes(v.status) && !blank(v.mandate_until) ? Date.parse(v.mandate_until) + DAY : NaN }
  return Object.fromEntries(S.m.filter((y) => Number.isFinite(at[y.k])).map((y) => [y.k, at[y.k]]))
}
/** Those moments as numbers of days, today. A date that is over leaves nothing « left ». */
export const workDays = (object, times, now) => Object.fromEntries(WORK[object].m.filter((y) => times[y.k] !== undefined).map((y) => [y.k, Math.floor((y.down ? times[y.k] - now : now - times[y.k]) / DAY)]).filter(([, n]) => n >= 0))
/** The person of the CRM a record is about, if any. */
export const workContact = (object, v) => (WORK[object].contact ? one(v.contact) : undefined) || undefined

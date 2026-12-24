// The budget review page (project-review.html): a made-up session in which Kaby may suggest a private shortcut.
//
//   GET  /state                          the whole state
//   POST /review  { action, revision }   the whole state after the action; revision is the one of the state on screen
//
// The host decides everything: phases, order of the rows, simulated days, counts and measure. The page counts nothing, stores nothing,
// and never sends a request again by itself. Every value reaches the page as text.

const TIMEOUT_MS = 20000
const DAY_MS = 86400000

const PHASES = ['off', 'manual', 'suggested', 'preview', 'active', 'stopped']
const STAGES = ['start', 'filtered', 'sorted']
const HEALTH = { on_track: 'green', at_risk: 'gold', blocked: 'red' }

/** The box to tick before an action. */
const GATES = { enable: 'consent', accept: 'agree' }
/** The next step of a review done by hand. */
const NEXT = { start: 'filter', filtered: 'sort', sorted: 'finish' }

/** Every text of the page. A notice is its tone, its title, then its text. */
const WORDS = {
  fr: {
    pageTitle: 'Revue budgétaire (bac fictif)',
    heading: 'Revue budgétaire avec Kaby',
    sandbox: 'Bac fictif',
    sandboxText: 'Projets, jours et mémoire inventés, aucun suivi réel',
    refresh: 'Relire',
    reread: 'Relire l’état',
    phase: 'Session',
    day: 'Jour simulé',
    reviews: 'Revues terminées',
    project: 'Projet',
    health: 'Santé',
    budget: 'Budget',
    noBudget: 'Non renseigné',
    unknown: 'Inconnu',
    on_track: 'En bonne voie',
    at_risk: 'À risque',
    blocked: 'Bloqué',
    phases: { off: 'Pas commencée', manual: 'Observation simulée', suggested: 'Suggestion', preview: 'Aperçu', active: 'Raccourci actif', stopped: 'Arrêtée' },
    captions: { start: 'Projets', filtered: 'Projets à risque', sorted: 'Projets à risque, budget décroissant', preview: 'Ordre proposé : à risque, budget décroissant' },
    // by phase, or by stage while a review is under way
    titles: { off: 'Essayer une suggestion', start: 'Commencer la revue', filtered: 'Trier la liste', sorted: 'Terminer la revue', suggested: 'Kaby a une suggestion', preview: 'Vérifier le raccourci', stopped: 'Session arrêtée' },
    leads: {
      off: 'Rien n’est observé pour l’instant. Avec ton accord, Kaby peut repérer une habitude inventée et proposer un raccourci.',
      start: 'Étape 1 sur 3 : garde seulement les projets à risque.',
      shortcut: 'Ouvre directement la liste filtrée et triée, ou fais les étapes à la main.',
      filtered: 'Étape 2 sur 3 : place les plus gros budgets en premier.',
      sorted: 'La liste est filtrée et triée. Relis-la, puis termine la revue.',
      suggested: 'Tu refais les mêmes gestes : filtrer les projets à risque, puis trier par budget.',
      preview: 'Voici la liste que le raccourci ouvrirait. Rien n’est encore adopté.',
      stopped: 'L’observation est finie et aucun raccourci n’est actif. Rien ne redémarre tout seul, et aucun projet n’a été modifié.',
    },
    about: {
      off: [
        ['Signal', 'Les revues terminées et leurs gestes (filtrer, trier, terminer), comptés par jour simulé sur le serveur de test. Ni le nom ni le budget des projets.'],
        ['Durée', '30 jours simulés au plus, en mémoire. Tu peux arrêter à tout moment.'],
        ['Mesure', 'Si tu adoptes le raccourci, les gestes par revue sont comparés avant et après.'],
      ],
      manual: [['Ce qui est observé', 'Seules les revues terminées comptent, avec leurs gestes. Un jour fictif passe après chacune. Après 3 jours distincts, Kaby peut faire une suggestion.']],
      suggested: [
        ['Gain attendu', 'Un raccourci remplacerait le filtre et le tri par un seul geste. Tu pourrais toujours faire la revue à la main.'],
        ['Contexte simulé', 'La mémoire « les risques d’abord » et la capacité « vues de projets » sont inventées pour ce test. Aucune vraie mémoire n’est lue.'],
        ['Portée', 'Privée, pour cette session. Aucune vue partagée n’est créée. Refuser arrête la session.'],
      ],
      preview: [
        ['Portée', 'Privée, pour cette session. Aucune vue partagée, aucun projet modifié.'],
        ['Ton choix', 'Annuler écarte cet aperçu. Refuser arrête la session. Un raccourci adopté peut être retiré à tout moment.'],
      ],
      active: [['Gestes comptés', 'Avec le raccourci : ouvrir, terminer. À la main : filtrer, trier, terminer.']],
      stopped: [],
    },
    facts: { reviews: 'Revues terminées', days: 'Jours distincts', steps: 'Gestes au total', period: 'Période simulée', window: 'Jours pris en compte, au plus' },
    measure: 'Avant et après le raccourci',
    before: 'Avant',
    after: 'Après',
    steps: 'Gestes',
    average: 'Gestes par revue',
    noEffect: 'Effet inconnu : aucune comparaison possible pour l’instant.',
    fewer: 'Gestes en moins par revue : {n}',
    more: 'Gestes en plus par revue : {n}',
    same: 'Aucun écart de gestes par revue.',
    caveat: 'Ces chiffres comparent les gestes, pas le temps passé. Ils ne suffisent pas à prouver un gain durable.',
    consent: 'J’accepte l’observation de mes revues fictives, une suggestion, et la mesure de son effet.',
    agree: 'J’ai vérifié la liste et j’accepte ce raccourci privé pour cette session.',
    enable: 'Activer l’essai',
    open: 'Ouvrir la liste prête',
    filter: 'Garder les projets à risque',
    sort: 'Trier par budget décroissant',
    finish: 'Terminer la revue',
    preview: 'Voir l’aperçu',
    accept: 'Adopter le raccourci',
    cancel: 'Annuler l’aperçu',
    decline: 'Refuser',
    stop: 'Arrêter la session',
    remove: 'Retirer le raccourci',
    notices: {
      loading: ['mut', 'Chargement', 'Lecture de l’état…'],
      finished: ['green', 'Revue terminée', 'Le serveur de test l’a comptée.'],
      cancelled: ['mut', 'Aperçu annulé', 'Aucun raccourci n’a été adopté.'],
      forbidden: ['red', 'Accès refusé', 'Les données ont été effacées de cette page.'],
      conflict: ['gold', 'L’état a changé', 'Ton action n’a pas été prise en compte. Relis l’état avant de continuer.'],
      unsure: ['gold', 'Résultat inconnu', 'Aucune réponse claire : l’action a peut-être été prise en compte. Rien n’est renvoyé. Relis l’état avant de continuer.'],
      failed: ['gold', 'Lecture impossible', 'L’état n’est pas arrivé ou n’a pas pu être lu.'],
    },
  },
  en: {
    pageTitle: 'Budget review (made-up sandbox)',
    heading: 'Budget review with Kaby',
    sandbox: 'Made-up sandbox',
    sandboxText: 'Invented projects, days and memory, no real tracking',
    refresh: 'Refresh',
    reread: 'Refresh status',
    phase: 'Session',
    day: 'Simulated day',
    reviews: 'Completed reviews',
    project: 'Project',
    health: 'Health',
    budget: 'Budget',
    noBudget: 'Not set',
    unknown: 'Unknown',
    on_track: 'On track',
    at_risk: 'At risk',
    blocked: 'Blocked',
    phases: { off: 'Not started', manual: 'Simulated observation', suggested: 'Suggestion', preview: 'Preview', active: 'Shortcut on', stopped: 'Stopped' },
    captions: { start: 'Projects', filtered: 'Projects at risk', sorted: 'Projects at risk, largest budget first', preview: 'Proposed order: at risk, largest budget first' },
    titles: { off: 'Try a suggestion', start: 'Start the review', filtered: 'Sort the list', sorted: 'Finish the review', suggested: 'Kaby has a suggestion', preview: 'Check the shortcut', stopped: 'Session stopped' },
    leads: {
      off: 'Nothing is observed for now. If you agree, Kaby can spot a made-up habit and suggest a shortcut.',
      start: 'Step 1 of 3: keep only the projects at risk.',
      shortcut: 'Open the filtered and sorted list directly, or go through the steps by hand.',
      filtered: 'Step 2 of 3: put the largest budgets first.',
      sorted: 'The list is filtered and sorted. Read it through, then finish the review.',
      suggested: 'You repeat the same steps: filter the projects at risk, then sort by budget.',
      preview: 'This is the list the shortcut would open. Nothing is adopted yet.',
      stopped: 'The observation is over and no shortcut is on. Nothing starts again by itself, and no project was changed.',
    },
    about: {
      off: [
        ['Signal', 'Completed reviews and their steps (filter, sort, finish), counted per simulated day on the test server. Neither the name nor the budget of the projects.'],
        ['Duration', '30 simulated days at most, in memory. You can stop at any time.'],
        ['Measure', 'If you adopt the shortcut, the steps per review are compared before and after.'],
      ],
      manual: [['What is observed', 'Only completed reviews count, with their steps. A made-up day passes after each one. After 3 distinct days, Kaby may make a suggestion.']],
      suggested: [
        ['Expected benefit', 'One shortcut would replace filtering and sorting. You could still review projects manually.'],
        ['Simulated context', 'The “risks first” memory and the “project views” capability are invented for this test. No real memory is read.'],
        ['Scope', 'Private, for this session. No shared view is created. Declining stops the session.'],
      ],
      preview: [
        ['Scope', 'Private, for this session. No shared view, no project changed.'],
        ['Your choice', 'Cancel discards this preview. Decline stops the session. An adopted shortcut can be removed at any time.'],
      ],
      active: [['Steps counted', 'With the shortcut: open, finish. By hand: filter, sort, finish.']],
      stopped: [],
    },
    facts: { reviews: 'Completed reviews', days: 'Distinct days', steps: 'Steps in total', period: 'Simulated period', window: 'Days considered, at most' },
    measure: 'Before and after the shortcut',
    before: 'Before',
    after: 'After',
    steps: 'Steps',
    average: 'Steps per review',
    noEffect: 'Effect unknown: nothing to compare yet.',
    fewer: 'Fewer steps per review: {n}',
    more: 'Extra steps per review: {n}',
    same: 'No difference in steps per review.',
    caveat: 'A plain observation on few reviews: neither proof nor time saved.',
    consent: 'I agree to my made-up reviews being observed, to a suggestion, and to its effect being measured.',
    agree: 'I have checked the list and I accept this private shortcut for this session.',
    enable: 'Start the trial',
    open: 'Open the ready list',
    filter: 'Keep projects at risk',
    sort: 'Sort by largest budget',
    finish: 'Finish the review',
    preview: 'Preview',
    accept: 'Adopt the shortcut',
    cancel: 'Cancel the preview',
    decline: 'Decline',
    stop: 'Stop the session',
    remove: 'Remove the shortcut',
    notices: {
      loading: ['mut', 'Loading', 'Reading the state…'],
      finished: ['green', 'Review finished', 'The test server has counted it.'],
      cancelled: ['mut', 'Preview cancelled', 'No shortcut was adopted.'],
      forbidden: ['red', 'Access refused', 'The data has been erased from this page.'],
      conflict: ['gold', 'The state has changed', 'Your action was not taken into account. Reread the state before you go on.'],
      unsure: ['gold', 'Result unknown', 'No clear answer: the action may have been taken into account. Nothing is sent again. Reread the state before you go on.'],
      failed: ['gold', 'Reading failed', 'The state did not arrive or could not be read.'],
    },
  },
}

const lang = /^fr\b/i.test(navigator.language) ? 'fr' : 'en'
const T = WORDS[lang]
const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const money = ({ budget, currency }) => new Intl.NumberFormat(lang, { style: 'currency', currency, trailingZeroDisplay: 'stripIfInteger' }).format(budget)

const $ = (id) => document.getElementById(id)
const buttons = [...$('actions').children]
const boxes = Object.values(GATES).map($)
/** Everything filled from the state, emptied with it. */
const FILLED = ['phase', 'day', 'reviews', 'caption', 'rows', 'title', 'lead', 'facts', 'measure-rows', 'effect', 'about']

// ── State ──

/** The last state the host gave, or null. */
let state = null
/** The state on screen may be out of date: nothing can be done until it is read again. */
let isStale = false
/** One request at a time. */
let isBusy = false
/** A key of `notices`, or ''. */
let notice = 'loading'

// ── What the host answers ──

const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max
const isTotal = (v) => isPlain(v) && isInt(v.reviews) && isInt(v.steps)
const isRow = (v) => isPlain(v) && typeof v.title === 'string' && Object.hasOwn(HEALTH, v.health) &&
  (v.budget === null || (Number.isFinite(v.budget) && /^[A-Z]{3}$/.test(v.currency)))
const isEvidence = (v) => isTotal(v) && isInt(v.days) && isInt(v.windowDays) && isInt(v.first) && isInt(v.last, v.first, 1e8)
const isEffect = (v) => isPlain(v) && [v.before, v.after, v.saved].every(Number.isFinite)
const isMeasure = (v) => isPlain(v) && isTotal(v.before) && isTotal(v.after) && (v.effect === null || isEffect(v.effect))

/** A state that does not have the expected shape is never shown in part, nor a suggestion without its facts. */
const isState = (v) => isPlain(v) && v.ok === true && isInt(v.revision) && PHASES.includes(v.phase) && STAGES.includes(v.stage) &&
  isInt(v.day, 1, 30) && isInt(v.reviews) && Array.isArray(v.rows) && v.rows.every(isRow) &&
  (isEvidence(v.evidence) || (v.evidence === null && v.phase !== 'suggested')) && (v.measure === null || isMeasure(v.measure))

/** What can be done now, by button id, which is also the name of the action. */
function actionsOf ({ phase, stage }) {
  if (phase === 'off') return ['enable']
  if (phase === 'manual') return [NEXT[stage], 'stop']
  if (phase === 'active') return [...(stage === 'start' ? ['open'] : []), NEXT[stage], 'stop']
  if (phase === 'suggested') return ['preview', 'decline', 'stop']
  if (phase === 'preview') return ['accept', 'cancel', 'decline', 'stop']
  return []
}

// ── Requests ──

/** `{ status, body }`, with 0 and null when nothing readable came back. */
async function ask (path, payload) {
  const answer = { status: 0, body: null }
  try {
    const response = await fetch(path, {
      method: payload === undefined ? 'GET' : 'POST',
      mode: 'same-origin',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: { accept: 'application/json', ...(payload === undefined ? {} : { 'content-type': 'application/json' }) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    answer.status = response.status
    answer.body = await response.json()
  } catch { /* no answer or no JSON: the status decides */ }
  return answer
}

/** Sends an action, or reads the state again without one. */
async function run (action) {
  if (isBusy || (action !== undefined && !isReady(action))) return
  // someone on the keyboard is taken to what changed, since the button they used goes away
  const hadFocus = document.activeElement !== document.body
  isBusy = true
  if (state !== null) notice = ''
  render()
  const { status, body } = await (action === undefined ? ask('/state') : ask('/review', { action, revision: state.revision }))
  isBusy = false
  const isAccepted = status >= 200 && status < 300 && isState(body)
  if (isAccepted) {
    state = body
    isStale = false
    notice = { finish: 'finished', cancel: 'cancelled' }[action] ?? ''
  } else if (status === 401 || status === 403) {
    state = null
    isStale = false
    notice = 'forbidden'
  } else {
    isStale = true
    notice = action === undefined ? 'failed' : status === 409 ? 'conflict' : 'unsure'
  }
  // an agreement is only ever about the state that was on screen
  for (const box of boxes) box.checked = false
  render()
  if (hadFocus) $(isAccepted ? 'title' : 'status').focus()
}

const isReady = (action) => state !== null && !isStale && !isBusy && actionsOf(state).includes(action) &&
  (GATES[action] === undefined || $(GATES[action]).checked)

// ── Render ──

function make (tag, content, props = {}) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...[content].flat())
  return node
}

const pair = ([term, text]) => make('div', [make('dt', term), make('dd', text)])
const cell = (text) => make('td', text, { className: 'number' })
const heading = (text) => make('th', text, { scope: 'row' })

function renderList ({ phase, stage, rows }) {
  const isPreview = phase === 'preview'
  $('caption').textContent = T.captions[isPreview ? 'preview' : stage]
  if (isPreview || stage === 'sorted') $('budget').setAttribute('aria-sort', 'descending')
  else $('budget').removeAttribute('aria-sort')
  $('rows').replaceChildren(...rows.map((row) => make('tr', [
    heading(row.title),
    make('td', make('span', T[row.health], { className: `health tone-${HEALTH[row.health]}` })),
    cell(row.budget === null ? T.noBudget : money(row)),
  ])))
}

function renderFacts ({ phase, evidence }) {
  const isShown = evidence !== null && (phase === 'suggested' || phase === 'preview')
  $('facts').replaceChildren(...(isShown ? [
    ...['reviews', 'days', 'steps'].map((key) => [T.facts[key], number.format(evidence[key])]),
    [T.facts.period, date.formatRange(evidence.first * DAY_MS, evidence.last * DAY_MS)],
    [T.facts.window, number.format(evidence.windowDays)],
  ].map(pair) : []))
}

function renderMeasure ({ phase, measure }) {
  $('measure').hidden = phase !== 'active'
  const effect = measure?.effect ?? null
  const show = (value) => value === undefined ? T.unknown : number.format(value)
  $('measure-rows').replaceChildren(...[
    [T.reviews, measure?.before.reviews, measure?.after.reviews],
    [T.steps, measure?.before.steps, measure?.after.steps],
    [T.average, effect?.before, effect?.after],
  ].map(([label, before, after]) => make('tr', [heading(label), cell(show(before)), cell(show(after))])))
  const key = effect === null ? 'noEffect' : effect.saved > 0 ? 'fewer' : effect.saved < 0 ? 'more' : 'same'
  $('effect').textContent = T[key].replace('{n}', () => number.format(Math.abs(effect.saved)))
}

function renderState () {
  const { phase, stage, day, reviews } = state
  const isReview = phase === 'manual' || phase === 'active'
  const key = isReview ? stage : phase
  $('phase').textContent = T.phases[phase]
  $('day').textContent = `${day} / 30`
  $('reviews').textContent = number.format(reviews)
  $('title').textContent = T.titles[key]
  $('lead').textContent = T.leads[phase === 'active' && stage === 'start' ? 'shortcut' : key]
  $('about').replaceChildren(...T.about[phase].map(pair))
  $('stop').textContent = phase === 'active' ? T.remove : T.stop
  renderList(state)
  renderFacts(state)
  renderMeasure(state)
}

function renderControls () {
  const shown = state === null ? [] : actionsOf(state)
  for (const button of buttons) {
    button.hidden = !shown.includes(button.id)
    button.disabled = !isReady(button.id)
    button.classList.toggle('primary', button.id === shown[0])
  }
  for (const [action, id] of Object.entries(GATES)) {
    $(id).closest('label').hidden = !shown.includes(action)
    $(id).disabled = isBusy || isStale
  }
  $('refresh').disabled = $('reread').disabled = isBusy
  $('reread').hidden = !isStale
}

function renderNotice () {
  if (notice === '') return $('status').replaceChildren()
  const [tone, title, text] = T.notices[notice]
  const line = make('p', [make('b', title), ` · ${text}`], { className: `notice tone-${tone}` })
  line.dataset.notice = notice
  $('status').replaceChildren(line)
}

function render () {
  for (const name of ['phase', 'stage']) {
    if (state === null) delete document.body.dataset[name]
    else document.body.dataset[name] = state[name]
  }
  $('progress').hidden = $('panel').hidden = state === null
  $('list').hidden = state === null || state.rows.length === 0
  // on the panel and not on the whole page, which would keep a screen reader from saying the status
  $('panel').setAttribute('aria-busy', String(isBusy))
  if (state === null) for (const id of FILLED) $(id).replaceChildren()
  else renderState()
  renderControls()
  renderNotice()
}

// ── Start ──

document.documentElement.lang = lang
document.title = T.pageTitle
for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = T[node.dataset.i18n]
for (const button of buttons) button.addEventListener('click', () => run(button.id))
for (const box of boxes) box.addEventListener('change', renderControls)
for (const id of ['refresh', 'reread']) $(id).addEventListener('click', () => run())
// a page the browser kept whole in memory starts again from the host
window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload() })

run()

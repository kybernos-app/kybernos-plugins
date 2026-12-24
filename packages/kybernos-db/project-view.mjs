// The read-only Projects page (project-view.html). It makes one request, GET /kybernos-db/projects, and shows what the answer of modules/project-read.mjs holds, nothing more.
//
// A field absent from a record is a field the person may not see or that has no value: its label is not shown either. No total and no cost is computed, and no currency is assumed.
// The data lives in memory only, and is dropped before each reload, on any refusal and when the page is left. Every value reaches the page as a text node.

const ENDPOINT = '/kybernos-db/projects'
const TIMEOUT_MS = 20000

const PROJECT_KEYS = ['title', 'status', 'health', 'progress', 'budget', 'currency', 'start_date', 'end_date', 'customer', 'responsible']
const TASK_KEYS = ['title', 'project', 'status', 'due_date', 'assignee']
/** The columns of the list. The customer and the person in charge are bare ids: they wait for the detail. */
const COLUMNS = ['title', 'status', 'health', 'progress', 'budget', 'end_date']
const FACTS = ['status', 'health', 'progress', 'budget', 'start_date', 'end_date']
const INFO = ['customer', 'responsible']
const SEARCHED = ['title', 'status', 'health', 'customer', 'responsible']

const TEXT = {
  en: {
    title: 'Projects', refresh: 'Refresh', back: 'Projects', backLabel: 'Back to projects', search: 'Search…', searchLabel: 'Search projects', loading: 'Loading projects…',
    fields: {
      title: 'Name', status: 'Status', health: 'Health', progress: 'Progress', budget: 'Budget', start_date: 'Start', end_date: 'End', customer: 'Customer (ID)', responsible: 'Person in charge (ID)',
      id: 'Project ID', due_date: 'Due', assignee: 'Assigned to (ID)',
    },
    untitled: 'Untitled', noTitle: 'Name not provided', unreadable: 'Unreadable value', noCurrency: 'currency not provided',
    count: (n) => `${n} ${n === 1 ? 'project' : 'projects'}`,
    none: ['No projects', 'There is no project you can see here.'],
    noMatch: ['No match', 'No project received matches this search.'],
    tasks: 'Linked tasks',
    noTasks: 'This project has no linked task.',
    noTasksPartial: 'No task was received for this project, but the answer is incomplete: some may be missing.',
    tasksHidden: 'Tasks are not available: they are not enabled here, or your access does not include them. This does not mean the project has none.',
    mirror: ['Mirror', 'These projects come from the published copy of the application.'],
    truncated: ['Incomplete list', 'The answer reached its size limit: projects or tasks may be missing. Search only covers what was received.'],
    errors: {
      forbidden: ['Access denied', 'Your session does not give access to projects. Check that you are signed in.'],
      unavailable: ['Projects unavailable', 'The project base is not available right now.'],
      failed: ['Could not load projects', 'The answer did not arrive or could not be read. Try refreshing.'],
    },
  },
  fr: {
    title: 'Projets', refresh: 'Actualiser', back: 'Projets', backLabel: 'Retour aux projets', search: 'Rechercher…', searchLabel: 'Rechercher un projet', loading: 'Chargement des projets…',
    fields: {
      title: 'Nom', status: 'Statut', health: 'Santé', progress: 'Avancement', budget: 'Budget', start_date: 'Début', end_date: 'Fin', customer: 'Client (identifiant)', responsible: 'Responsable (identifiant)',
      id: 'Identifiant du projet', due_date: 'Échéance', assignee: 'Attribuée à (identifiant)',
    },
    untitled: 'Sans titre', noTitle: 'Nom non communiqué', unreadable: 'Valeur illisible', noCurrency: 'devise non communiquée',
    count: (n) => `${n} ${n < 2 ? 'projet' : 'projets'}`,
    none: ['Aucun projet', 'Aucun projet n’est visible ici pour toi.'],
    noMatch: ['Aucun résultat', 'Aucun projet reçu ne correspond à cette recherche.'],
    tasks: 'Tâches liées',
    noTasks: 'Aucune tâche n’est liée à ce projet.',
    noTasksPartial: 'Aucune tâche reçue pour ce projet, mais la réponse est incomplète : il peut en manquer.',
    tasksHidden: 'Tâches non disponibles : elles ne sont pas activées ici, ou ton accès ne les comprend pas. Cela ne veut pas dire que le projet n’en a aucune.',
    mirror: ['Miroir', 'Ces projets viennent de la copie publiée de l’application.'],
    truncated: ['Liste incomplète', 'La réponse a atteint sa limite de taille : des projets ou des tâches peuvent manquer. La recherche ne porte que sur ce qui a été reçu.'],
    errors: {
      forbidden: ['Accès refusé', 'Ta session ne donne pas accès aux projets. Vérifie que tu es connecté.'],
      unavailable: ['Projets indisponibles', 'La base des projets n’est pas disponible pour le moment.'],
      failed: ['Chargement impossible', 'La réponse n’est pas arrivée ou n’a pas pu être lue. Essaie d’actualiser.'],
    },
  },
}

/** Usual choice keys: tone, English, French. Any other value is shown exactly as received, in a neutral tone. */
const CHOICES = {
  draft: ['mut', 'Draft', 'Brouillon'],
  planned: ['mut', 'Planned', 'Prévu'],
  todo: ['mut', 'To do', 'À faire'],
  to_do: ['mut', 'To do', 'À faire'],
  active: ['blue', 'Active', 'Actif'],
  in_progress: ['blue', 'In progress', 'En cours'],
  on_hold: ['gold', 'On hold', 'En pause'],
  paused: ['gold', 'Paused', 'En pause'],
  blocked: ['red', 'Blocked', 'Bloqué'],
  done: ['green', 'Done', 'Terminé'],
  completed: ['green', 'Completed', 'Terminé'],
  cancelled: ['mut', 'Cancelled', 'Annulé'],
  canceled: ['mut', 'Cancelled', 'Annulé'],
  on_track: ['green', 'On track', 'En bonne voie'],
  at_risk: ['gold', 'At risk', 'À risque'],
  off_track: ['red', 'Off track', 'En difficulté'],
}

const locale = (navigator.languages ?? [navigator.language]).find((l) => /^(fr|en)\b/i.test(l)) ?? 'en'
const lang = /^fr/i.test(locale) ? 'fr' : 'en'
const t = TEXT[lang]
const numbers = new Intl.NumberFormat(locale, { maximumSignificantDigits: 17 })
const percents = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
const dates = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const $ = (id) => document.getElementById(id)
const ui = Object.fromEntries(['back', 'back-label', 'title', 'count', 'refresh', 'refresh-label', 'main', 'notices', 'tools', 'search', 'content', 'live'].map((id) => [id, $(id)]))

// ── State ──

/** 'idle' (page left), 'loading', 'ready', or the name of a refusal in `t.errors`. */
let phase = 'idle'
/** `{ projects, tasks, truncated, published }` while `phase` is 'ready', else null. */
let data = null
/** The id of the open project, or null for the list. */
let selected = null
let query = ''
/** The number of the latest request: an answer that carries another one is too late, and ignored. */
let ticket = 0
let controller = null

// ── The answer ──

const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isRows = (v) => Array.isArray(v) && v.every((r) => isPlain(r) && typeof r.id === 'string' && isPlain(r.values))
const pick = (record, keys) => ({ id: record.id, values: Object.fromEntries(keys.filter((k) => Object.hasOwn(record.values, k)).map((k) => [k, record.values[k]])) })

/** The answer cut down to what the page knows, or null when it does not have the expected shape: a wrong answer is never shown in part. */
function accept ({ projects, tasks, truncated, published }) {
  if (!isRows(projects) || !(tasks === null || isRows(tasks)) || typeof truncated !== 'boolean' || typeof published !== 'boolean') return null
  return { projects: projects.map((p) => pick(p, PROJECT_KEYS)), tasks: tasks && tasks.map((r) => pick(r, TASK_KEYS)), truncated, published }
}

async function outcomeOf (response) {
  let body = null
  try { body = await response.json() } catch { /* no JSON: the status decides */ }
  if (response.ok && body?.ok === true) {
    const accepted = accept(body)
    return accepted ? { data: accepted } : { error: 'failed' }
  }
  if (body?.error === 'forbidden' || response.status === 401 || response.status === 403) return { error: 'forbidden' }
  if (body?.error === 'unavailable' || response.status === 404 || response.status === 503) return { error: 'unavailable' }
  return { error: 'failed' }
}

/** Ends the request under way, if any, and forgets everything received. */
function drop () {
  ticket += 1
  controller?.abort()
  controller = null
  data = null
}

/** Also forgets what the person opened and typed. */
function forget () {
  drop()
  selected = null
  query = ''
  ui.search.value = ''
}

async function load () {
  drop()
  const mine = ticket
  const current = new AbortController()
  controller = current
  phase = 'loading'
  render()
  const timer = setTimeout(() => current.abort(), TIMEOUT_MS)
  let outcome
  try {
    outcome = await outcomeOf(await fetch(ENDPOINT, { method: 'GET', cache: 'no-store', credentials: 'same-origin', redirect: 'error', headers: { accept: 'application/json' }, signal: current.signal }))
  } catch {
    outcome = { error: 'failed' }
  } finally {
    clearTimeout(timer)
  }
  if (mine !== ticket) return
  if (outcome.error) {
    forget()
    phase = outcome.error
  } else {
    controller = null
    data = outcome.data
    phase = 'ready'
    if (!data.projects.some((p) => p.id === selected)) selected = null
  }
  render()
}

// ── Values ──

const has = (record, key) => Object.hasOwn(record.values, key)
const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
const plain = (v) => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? numbers.format(v) : t.unreadable
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** A budget that is absent or empty has no label anywhere on the page. */
const shows = (record, key) => has(record, key) && (key !== 'budget' || !isBlank(record.values.budget))
const titleOf = (record) => !has(record, 'title') ? t.noTitle : isBlank(record.values.title) ? t.untitled : plain(record.values.title)

function choice (value) {
  const key = plain(value).toLowerCase().replace(/[\s-]+/g, '_')
  if (!Object.hasOwn(CHOICES, key)) return { tone: 'mut', label: plain(value) }
  const [tone, en, fr] = CHOICES[key]
  return { tone, label: lang === 'fr' ? fr : en }
}

function dateText (value) {
  const parts = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim()) : null
  if (parts === null) return plain(value)
  const date = new Date(`${parts[0]}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? plain(value) : dates.format(date)
}

// ── Page pieces ──

function el (tag, attributes, ...children) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes ?? {})) node.setAttribute(name, value)
  node.append(...children)
  return node
}

function icon (name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', `#i-${name}`)
  svg.append(use)
  return svg
}

function tag (value) {
  const { tone, label } = choice(value)
  return el('span', { class: `tag tone-${tone}` }, label)
}

function amount (values) {
  const { budget, currency } = values
  if (!isNumber(budget)) return plain(budget)
  if (typeof currency !== 'string' || isBlank(currency)) return el('span', { class: 'amount' }, numbers.format(budget), el('small', null, t.noCurrency))
  const unit = currency.trim()
  if (!/^[a-z]{3}$/i.test(unit)) return `${numbers.format(budget)} ${unit}`
  return new Intl.NumberFormat(locale, { style: 'currency', currency: unit, maximumSignificantDigits: 17 }).format(budget)
}

/** The bar stops at its ends, the figure beside it is the one received. */
function bar (value) {
  if (!isNumber(value)) return plain(value)
  const progress = el('progress', { max: '100', value: String(Math.min(100, Math.max(0, value))), 'aria-label': t.fields.progress })
  return el('div', { class: 'progress' }, progress, percents.format(value / 100))
}

function valueNode (record, key) {
  const value = record.values[key]
  if (isBlank(value)) return el('span', { class: 'muted' }, '—')
  if (key === 'status' || key === 'health') return tag(value)
  if (key === 'progress') return bar(value)
  if (key === 'budget') return amount(record.values)
  if (key.endsWith('_date')) return dateText(value)
  return plain(value)
}

const message = ([title, text]) => el('div', { class: 'empty' }, el('h2', null, title), el('p', null, text))
const notice = (tone, [title, text]) => el('div', { class: `notice tone-${tone}` }, el('b', null, title), ` · ${text}`)

// ── The list ──

function searchText (project) {
  const words = SEARCHED.filter((k) => !isBlank(project.values[k])).map((k) => k === 'status' || k === 'health' ? choice(project.values[k]).label : plain(project.values[k]))
  return norm(words.join('\n'))
}

function open (id) {
  selected = id
  render()
  window.scrollTo(0, 0)
  ui.title.focus({ preventScroll: true })
}

function close () {
  const id = selected
  selected = null
  render()
  const row = [...ui.content.querySelectorAll('tr[data-id]')].find((r) => r.dataset.id === id)
  const target = row?.querySelector('button') ?? ui.title
  target.focus()
}

function rowOf (project, columns) {
  const cells = columns.map((key) => {
    if (key === 'title') return el('td', { role: 'cell' }, el('button', { type: 'button', class: 'name' }, icon('folder'), el('span', null, titleOf(project))))
    // an absent value leaves the cell empty: no dash, which would say the field is there
    return el('td', { role: 'cell', 'data-label': t.fields[key] }, ...(shows(project, key) ? [valueNode(project, key)] : []))
  })
  const row = el('tr', { role: 'row', 'data-id': project.id }, ...cells)
  // the click of the button, by mouse or keyboard, comes up to the row
  row.addEventListener('click', () => open(project.id))
  return row
}

function listView () {
  const words = norm(query.trim())
  const found = words === '' ? data.projects : data.projects.filter((p) => searchText(p).includes(words))
  const total = data.projects.length
  ui.count.textContent = found.length === total ? String(total) : `${found.length} / ${total}`
  ui.live.textContent = t.count(found.length)
  if (total === 0) return message(t.none)
  if (found.length === 0) return message(t.noMatch)
  // the columns come from every project received, so that they do not move while searching
  const columns = COLUMNS.filter((key) => key === 'title' || data.projects.some((p) => shows(p, key)))
  const heads = columns.map((key) => el('th', { role: 'columnheader', scope: 'col' }, t.fields[key]))
  // roles are said again because the narrow layout changes `display`, which makes some browsers forget the table
  return el('table', { class: 'grid', role: 'table', 'aria-label': t.title },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ...heads)),
    el('tbody', { role: 'rowgroup' }, ...found.map((p) => rowOf(p, columns))))
}

// ── One project ──

function taskItem (task) {
  const { values } = task
  const about = []
  if (!isBlank(values.due_date)) about.push(`${t.fields.due_date} : ${dateText(values.due_date)}`)
  if (!isBlank(values.assignee)) about.push(`${t.fields.assignee} : ${plain(values.assignee)}`)
  const lines = about.map((line) => el('small', null, lang === 'fr' ? line : line.replace(' : ', ': ')))
  return el('li', null, el('div', { class: 'what' }, icon('task'), el('div', null, titleOf(task), ...lines)), ...(isBlank(values.status) ? [] : [tag(values.status)]))
}

function tasksOf (project) {
  const heading = (text) => el('h2', null, text)
  if (data.tasks === null) return [heading(t.tasks), el('p', { class: 'muted', 'data-tasks': 'unavailable' }, t.tasksHidden)]
  const tasks = data.tasks.filter((r) => r.values.project === project.id)
  if (tasks.length === 0) return [heading(t.tasks), el('p', { class: 'muted', 'data-tasks': 'empty' }, data.truncated ? t.noTasksPartial : t.noTasks)]
  return [heading(`${t.tasks} · ${tasks.length}${data.truncated ? '+' : ''}`), el('ul', { class: 'related', 'data-tasks': 'list' }, ...tasks.map(taskItem))]
}

function detailView (project) {
  const pair = (key, className, big) => el('div', { class: className, 'data-field': key }, el('dt', null, t.fields[key]), el('dd', big ? { class: 'big' } : null, valueNode(project, key)))
  const facts = FACTS.filter((key) => shows(project, key)).map((key) => pair(key, 'box', key === 'budget' || key.endsWith('_date')))
  const info = INFO.filter((key) => shows(project, key)).map((key) => pair(key, 'chunk', false))
  const identity = el('div', { class: 'chunk', 'data-field': 'id' }, el('dt', null, t.fields.id), el('dd', null, project.id))
  const body = el('div', null, ...(facts.length ? [el('dl', { class: 'facts' }, ...facts)] : []), el('section', { class: 'section' }, ...tasksOf(project)))
  return el('div', { class: 'detail' }, body, el('dl', { class: 'info' }, ...info, identity))
}

// ── Render ──

function render () {
  const ready = phase === 'ready'
  const project = ready && selected !== null ? data.projects.find((p) => p.id === selected) : undefined
  document.body.dataset.phase = phase
  document.body.dataset.view = project ? 'detail' : 'list'
  ui.main.setAttribute('aria-busy', String(phase === 'loading'))
  ui.refresh.setAttribute('aria-disabled', String(phase === 'loading'))
  ui.back.hidden = !project
  ui.title.textContent = project ? titleOf(project) : t.title
  ui.count.hidden = !ready || project !== undefined
  ui.count.textContent = ''
  ui.tools.hidden = !ready || project !== undefined || data.projects.length === 0
  ui.live.textContent = ''
  ui.notices.replaceChildren(...(ready && data.published ? [notice('blue', t.mirror)] : []), ...(ready && data.truncated ? [notice('gold', t.truncated)] : []))

  if (phase === 'idle') return ui.content.replaceChildren()
  if (phase === 'loading') {
    ui.live.textContent = t.loading
    return ui.content.replaceChildren(el('p', { class: 'empty muted' }, t.loading))
  }
  if (!ready) {
    ui.live.textContent = t.errors[phase].join('. ')
    return ui.content.replaceChildren(message(t.errors[phase]))
  }
  ui.content.replaceChildren(project ? detailView(project) : listView())
}

// ── Start ──

document.documentElement.lang = lang
// the name of a project never goes to the tab title, which the browser keeps in its history
document.title = t.title
ui['back-label'].textContent = t.back
ui.back.setAttribute('aria-label', t.backLabel)
ui['refresh-label'].textContent = t.refresh
ui.refresh.setAttribute('aria-label', t.refresh)
ui.refresh.title = t.refresh
ui.search.placeholder = t.search
ui.search.setAttribute('aria-label', t.searchLabel)

ui.back.addEventListener('click', close)
ui.refresh.addEventListener('click', () => { if (phase !== 'loading') load() })
ui.search.addEventListener('input', () => {
  query = ui.search.value
  if (phase === 'ready' && selected === null) ui.content.replaceChildren(listView())
})

// the browser may keep a page it leaves whole in memory: it is emptied first, and asks again if it comes back
window.addEventListener('pagehide', () => {
  forget()
  phase = 'idle'
  render()
})
window.addEventListener('pageshow', (event) => { if (event.persisted) load() })

load()

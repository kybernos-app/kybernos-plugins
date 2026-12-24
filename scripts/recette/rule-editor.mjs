// The record rules editor (rule-editor.html): the owner of a disposable base composes the rules of one table, tries them on made-up values, then replaces the whole list.
//
//   GET  /state     { ok, version, tables: [{ key, label, fields: [{ key, label, type, options? }], rules }], audit: [{ seq, version, rule, op }] }
//   POST /preview   { object, version, rules, samples }   simulates, saves nothing, and gives a token
//   POST /confirm   { token, confirm: true }              the only request that saves, sent by hand after the review
//   POST /cancel    { token }
//
// The host decides who the owner is and checks everything again: what this page refuses is only there to help. No request is ever sent twice.
// Drafts live in memory only, one per table, and are dropped when the page is left. Every value reaches the page as a text node or as the value of a control.

const TIMEOUT_MS = 20000
/** The longest delay setTimeout takes: a longer one would fire at once. */
const MAX_DELAY_MS = 2 ** 31 - 1

/** The limits of core/rules.mjs and core/types.mjs. */
const MAX_RULES = 32
const MAX_MESSAGE = 240
const MAX_TEXT = 1000
const MAX_NUMBER = 1e15
/** The host takes 32. Fewer here, so that a rule on another event always finds room for its own example. */
const MAX_SAMPLES = 24
const MAX_AUDIT_SHOWN = 50
const TYPES = ['number', 'text', 'choice', 'checkbox', 'date']

/** What each event does, in the order of the form. The action always follows from the event. */
const EVENTS = {
  load: { action: 'hint', label: 'À l’ouverture d’une fiche' },
  change: { action: 'hint', label: 'Quand le champ est modifié à l’écran', compares: true },
  beforeCreate: { action: 'block', label: 'Avant de créer une fiche' },
  beforeUpdate: { action: 'block', label: 'Avant d’enregistrer une modification', compares: true },
  afterCreate: { action: 'audit', label: 'Après la création d’une fiche' },
  afterUpdate: { action: 'audit', label: 'Après une modification enregistrée', compares: true },
}
const ACTIONS = {
  hint: { tone: 'blue', group: 'Conseiller', label: 'Affiche un conseil', help: 'Le message s’affiche dans le formulaire. Il n’empêche rien.' },
  block: { tone: 'red', group: 'Refuser', label: 'Refuse l’enregistrement', help: 'L’enregistrement est refusé. La personne voit un refus général, pas ce message.' },
  audit: { tone: 'gold', group: 'Garder une trace', label: 'Ajoute une trace', help: 'Le journal local garde le repère de la règle, pas ce message.' },
}
/** Where a rule stands between the active list and the new one: tone, wording while editing, wording in the review. */
const MARKS = {
  same: ['mut', 'Active', 'Inchangée'],
  changed: ['gold', 'À modifier', 'Modifiée'],
  new: ['green', 'À ajouter', 'Ajoutée'],
  removed: ['red', 'À retirer', 'Retirée'],
}
const EQUALS = { number: 'est égal à', text: 'est exactement', choice: 'est', checkbox: 'est', date: 'est le' }
const OPERATORS = { gt: 'est supérieur à', lt: 'est inférieur à', changed: 'a changé' }

const INVALID = {
  number: 'Saisis un nombre, par exemple 1250,50.',
  range: 'Ce nombre est trop grand.',
  date: 'Saisis une date complète.',
  choice: 'Choisis une valeur de la liste.',
  required: 'Saisis la valeur à comparer.',
  text: `Le texte est limité à ${MAX_TEXT} caractères.`,
  message: `Saisis un message de 1 à ${MAX_MESSAGE} caractères, sur une ligne.`,
}
const FAILURES = {
  forbidden: ['Accès refusé', 'Seul le propriétaire de cette base de test peut voir et changer ses règles.'],
  failed: ['Chargement impossible', 'La réponse n’est pas arrivée ou n’a pas pu être lue. Essaie d’actualiser.'],
}
/** Why the host refused, in words. Any other code gets `other`: it is never shown as received. */
const REFUSALS = {
  forbidden: 'Tu n’as pas, ou plus, le droit de changer les règles de cette base.',
  changed: 'La base a changé entre-temps. Elle a été relue, relance la simulation.',
  expired: 'La proposition a expiré. Relance la simulation.',
  unchanged: 'La nouvelle liste est identique à la liste active.',
  busy: 'Trop de propositions sont en attente. Réessaie dans quelques minutes.',
  'missing-sample': 'Il manque un exemple pour l’un des moments choisis.',
  'invalid-rules': 'Une des règles n’est pas acceptée pour cette table.',
  'invalid-input': 'Un des exemples n’est pas accepté.',
  other: 'La demande n’a pas été acceptée.',
}
const UNKNOWN = ['Résultat inconnu', 'Aucune réponse claire n’est revenue : la liste a peut-être été remplacée. Les règles ont été relues, vérifie-les avant de recommencer.']

const numbers = new Intl.NumberFormat('fr', { maximumSignificantDigits: 17 })
const dates = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const times = new Intl.DateTimeFormat('fr', { hour: '2-digit', minute: '2-digit' })

const $ = (id) => document.getElementById(id)
const ui = Object.fromEntries(['title', 'refresh', 'main', 'notices', 'content', 'live'].map((id) => [id, $(id)]))

// ── State ──

/** 'idle' (page left), 'loading', 'ready', or a key of FAILURES. */
let phase = 'idle'
/** `{ version, tables, audit }` while `phase` is 'ready', else null. */
let data = null
/** The key of the chosen table. */
let selected = ''
/** By table key: `{ table, rules, samples }`. `table` is the one the draft started from; each of `samples` is `{ event, before, after }`, two Maps from a field key to the text typed. */
const drafts = new Map()
/** The rule being composed, or null: `{ id, event, field, op, value, message }`, `id` null for a new one and `value` as typed. */
let editor = null
/** 'edit', 'previewing', 'review', 'confirming' or 'cancelling'. */
let step = 'edit'
/** What the host simulated, from 'review' on: `{ token, expiresAt, timer, table, rules, samples, results, agreed }`. */
let proposal = null
/** `[tone, [title, text]]` each. */
let notices = []
/** The number of the latest reading: an answer that belongs to an earlier one is too late, and ignored. */
let ticket = 0
let controller = null

const isBusy = () => step !== 'edit' && step !== 'review'

// ── What the host answers ──

const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isListOf = (v, check) => Array.isArray(v) && v.every((item) => isPlain(item) && check(item))
const compares = (event) => EVENTS[event].compares === true

const ruleSignature = ({ id, event, when, message }) => JSON.stringify([id, event, when.field, when.op, when.value ?? null, message])
const listSignature = (rules) => rules.map(ruleSignature).join('\n')
const tableSignature = ({ fields, rules }) => JSON.stringify([fields, listSignature(rules)])

/** Whether a rule has the shape the page can show, on a field it received. The engine checked the rest when the rule was saved. */
function isRule (rule, object, fields) {
  if (!isText(rule.id) || rule.object !== object || typeof rule.message !== 'string') return false
  if (typeof rule.event !== 'string' || !Object.hasOwn(EVENTS, rule.event) || rule.action !== EVENTS[rule.event].action) return false
  const { when } = rule
  if (!isPlain(when) || !fields.some((f) => f.key === when.field)) return false
  if (when.op === 'changed') return !Object.hasOwn(when, 'value')
  return ['eq', 'gt', 'lt'].includes(when.op) && ['string', 'number', 'boolean'].includes(typeof when.value)
}

/** The state cut down to what the page knows, or null when it does not have the expected shape: a wrong answer is never shown in part. */
function acceptState ({ version, tables, audit }) {
  if (!Number.isSafeInteger(version)) return null
  if (!isListOf(audit, (a) => Number.isSafeInteger(a.seq) && Number.isSafeInteger(a.version) && isText(a.rule) && isText(a.op))) return null
  const isField = (f) => isText(f.key) && isText(f.label) && isText(f.type) && (f.type !== 'choice' || isListOf(f.options, (o) => isText(o.key) && isText(o.label)))
  if (!isListOf(tables, (t) => isText(t.key) && isText(t.label) && isListOf(t.fields, isField) && isListOf(t.rules, () => true))) return null
  const known = tables.map(({ key, label, fields, rules }) => ({
    key,
    label,
    // no condition can read the other types
    fields: fields.filter((f) => TYPES.includes(f.type)).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.type === 'choice' ? f.options.map((o) => ({ key: o.key, label: o.label })) : [] })),
    rules,
  }))
  if (!known.every((t) => t.rules.every((rule) => isRule(rule, t.key, t.fields)))) return null
  return { version, tables: known, audit: [...audit].sort((a, b) => b.seq - a.seq) }
}

/** The rules each example triggered, or null when the preview is not exactly the change that was asked for. */
function acceptPreview (body, table, { object, rules, samples }) {
  const isList = (list, expected) => isListOf(list, (rule) => isRule(rule, object, table.fields)) && listSignature(list) === listSignature(expected)
  if (!isText(body.token) || !Number.isFinite(body.expiresAt) || body.object !== object || !isList(body.previous, table.rules) || !isList(body.next, rules)) return null
  if (!isListOf(body.results, (r) => isListOf(r.effects, () => true)) || body.results.length !== samples.length) return null
  const results = body.results.map(({ event, effects }, i) => event === samples[i].event ? effects.map((effect) => rules.find((rule) => rule.id === effect.id && rule.event === event)) : [undefined])
  return results.flat().includes(undefined) ? null : results
}

// ── Requests ──

/** A GET without a body, a POST with one. */
const send = async (path, body, options) => fetch(path, {
  method: body === undefined ? 'GET' : 'POST',
  mode: 'same-origin',
  cache: 'no-store',
  credentials: 'same-origin',
  redirect: 'error',
  headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  ...options,
})

/** `{ status, body }`, with 0 and null when nothing readable came back, or null when the answer comes too late to matter. */
async function ask (path, payload) {
  const mine = ticket
  const current = new AbortController()
  controller = current
  const timer = setTimeout(() => current.abort(), TIMEOUT_MS)
  const answer = { status: 0, body: null }
  try {
    const response = await send(path, payload, { signal: current.signal })
    answer.status = response.status
    answer.body = await response.json()
  } catch { /* no answer or no JSON: the status decides */ } finally {
    clearTimeout(timer)
  }
  return mine === ticket ? answer : null
}

const isAccepted = ({ status, body }) => status >= 200 && status < 300 && body?.ok === true
const errorOf = ({ body }) => body?.ok === false && typeof body.error === 'string' ? body.error : ''
const refusalText = (error) => Object.hasOwn(REFUSALS, error) ? REFUSALS[error] : REFUSALS.other

/** Gives back a token nobody will confirm, without waiting for the answer: it expires by itself anyway. */
const giveBack = (token) => { send('/cancel', { token }, { keepalive: true }).catch(() => {}) }

/** Ends whatever is under way. */
function settle () {
  ticket += 1
  controller?.abort()
  controller = null
  if (proposal !== null) {
    clearTimeout(proposal.timer)
    if (step === 'review') giveBack(proposal.token)
  }
  proposal = null
  step = 'edit'
}

/** Drops the drafts whose table is not the one they started from any more, and names the tables where something was lost. */
function dropStaleDrafts () {
  const lost = []
  for (const [key, draft] of drafts) {
    const table = data.tables.find((t) => t.key === key)
    if (table && tableSignature(table) === tableSignature(draft.table)) continue
    drafts.delete(key)
    const typing = key === selected && editor !== null
    if (typing) editor = null
    const isSaved = table !== undefined && listSignature(table.rules) === listSignature(draft.rules)
    if (typing || (!isSaved && isDirty(draft))) lost.push(draft.table.label)
  }
  return lost
}

/** Reads everything again. A draft stays as long as its table did not change. `said` is what the page then says about what led here. */
async function load (said = []) {
  settle()
  phase = 'loading'
  data = null
  notices = []
  render()
  say('Chargement des règles…')
  const answer = await ask('/state')
  if (answer === null) return
  data = isAccepted(answer) ? acceptState(answer.body) : null
  notices = [...said]
  if (data === null) {
    phase = errorOf(answer) === 'forbidden' || answer.status === 401 || answer.status === 403 ? 'forbidden' : 'failed'
    if (phase === 'forbidden') forgetDrafts()
  } else {
    phase = 'ready'
    const lost = dropStaleDrafts()
    if (lost.length > 0) notices.push(['gold', ['Brouillon abandonné', `Les règles ou les champs ont changé entre-temps : ${lost.join(', ')}.`]])
    if (!data.tables.some((t) => t.key === selected)) selected = data.tables[0]?.key ?? ''
  }
  render()
  say(phase === 'ready' ? 'Règles chargées.' : FAILURES[phase].join('. '))
  if (notices.length > 0) focus('notices')
  else if (document.activeElement === document.body) ui.title.focus({ preventScroll: true })
}

function forgetDrafts () {
  drafts.clear()
  editor = null
}

// ── Drafts ──

const tableOf = (key) => data.tables.find((t) => t.key === key)
const fieldOf = (table, key) => table.fields.find((f) => f.key === key)
const isDirty = ({ table, rules }) => listSignature(rules) !== listSignature(table.rules)

/** The draft of the chosen table, started from its active rules. */
function currentDraft () {
  if (!drafts.has(selected)) {
    const table = tableOf(selected)
    drafts.set(selected, { table, rules: [...table.rules], samples: [] })
  }
  return drafts.get(selected)
}

/** Where a rule stands against the other list; `missing` is the mark of the one the other list does not have. */
function markOf (rule, others, missing) {
  const twin = others.find((r) => r.id === rule.id)
  if (twin === undefined) return missing
  return ruleSignature(twin) === ruleSignature(rule) ? 'same' : 'changed'
}

/** Changes the rules of the draft: the active ones keep their order, the new ones follow. Each event in use then has at least one example, and the others have none. */
function setRules (draft, rules) {
  const active = draft.table.rules.flatMap(({ id }) => rules.filter((rule) => rule.id === id))
  draft.rules = [...active, ...rules.filter((rule) => !active.includes(rule))]
  draft.samples = eventsOf(draft.rules).flatMap((event) => {
    const kept = draft.samples.filter((sample) => sample.event === event)
    return kept.length > 0 ? kept : [newSample(event)]
  })
}

const eventsOf = (rules) => Object.keys(EVENTS).filter((event) => rules.some((rule) => rule.event === event))
const newSample = (event) => ({ event, before: new Map(), after: new Map() })
/** Every field that the rules of an event read, in the order of the table. */
const fieldsRead = (table, rules, event) => table.fields.filter((f) => rules.some((rule) => rule.event === event && rule.when.field === f.key))
const sampleId = (index, side, position) => `sample-${index}-${side}-${position}`
/** A checkbox has no empty value: it is ticked or not. */
const typedIn = (sample, side, field) => sample[side].get(field.key) ?? (field.type === 'checkbox' ? 'false' : '')

/** An id no rule has or had, as far as the page knows, since the audit names rules by it. */
function nextRuleId () {
  const ids = [...data.tables.flatMap((t) => t.rules), ...[...drafts.values()].flatMap((d) => d.rules)].map((rule) => rule.id).concat(data.audit.map((a) => a.rule))
  const used = ids.map((id) => Number(/^regle_(\d{1,9})$/.exec(id)?.[1] ?? 0))
  return `regle_${used.reduce((highest, n) => Math.max(highest, n), 0) + 1}`
}

// ── Values ──

const NUMBER = /^[+-]?(\d+|\d{1,3}(\s\d{3})+)([.,]\d+)?(e[+-]?\d{1,3})?$/i

function isDate (value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** What was typed, in the one form the engine takes: `{ value }`, where null means empty and is never 0, or `{ error }`. `id` is the control, the only one to know that a date is half typed. */
function parseValue (field, typed, id) {
  if ($(id)?.validity.badInput) return { error: INVALID.date }
  if (field.type === 'checkbox') return { value: typed === 'true' }
  if (field.type === 'number') {
    const text = typed.trim()
    if (text === '') return { value: null }
    const value = NUMBER.test(text) ? Number(text.replace(/\s/g, '').replace(',', '.')) : NaN
    if (Number.isNaN(value)) return { error: INVALID.number }
    // `|| 0` takes the sign off -0, which the engine does not keep
    return Math.abs(value) > MAX_NUMBER ? { error: INVALID.range } : { value: value || 0 }
  }
  if (typed === '') return { value: null }
  if (field.type === 'date' && !isDate(typed)) return { error: INVALID.date }
  if (field.type === 'choice' && !field.options.some((o) => o.key === typed)) return { error: INVALID.choice }
  if (typed.length > MAX_TEXT) return { error: INVALID.text }
  return { value: typed }
}

/** A value as the form shows it. */
const typedFrom = (value) => typeof value === 'number' ? String(value).replace('.', ',') : String(value ?? '')

/** A value in words. Nothing is rounded, and empty is said. */
function valueText (field, value) {
  if (value === null) return 'vide'
  if (typeof value === 'number') return numbers.format(value)
  if (typeof value === 'boolean') return value ? 'coché' : 'non coché'
  if (field.type === 'choice') return field.options.find((o) => o.key === value)?.label ?? value
  if (field.type === 'date' && isDate(value)) return dates.format(new Date(`${value}T00:00:00Z`))
  return `« ${value} »`
}

function conditionText (table, { when }) {
  const field = fieldOf(table, when.field)
  if (when.op === 'changed') return `${field.label} ${OPERATORS.changed}`
  return `${field.label} ${when.op === 'eq' ? EQUALS[field.type] : OPERATORS[when.op]} ${valueText(field, when.value)}`
}

/** The operators the engine takes for an event and a type, with their wording. */
const operatorsFor = (event, type) => [
  ['eq', EQUALS[type]],
  ...(type === 'number' ? [['gt', OPERATORS.gt], ['lt', OPERATORS.lt]] : []),
  ...(compares(event) ? [['changed', OPERATORS.changed]] : []),
]

// ── Composing a rule ──

const firstValue = (field) => field.type === 'checkbox' ? 'true' : ''

function openEditor (rule = null) {
  if (step !== 'edit' || editor !== null) return
  const [field] = currentDraft().table.fields
  editor = rule === null
    ? { id: null, event: 'load', field: field.key, op: 'eq', value: firstValue(field), message: '' }
    : { id: rule.id, event: rule.event, field: rule.when.field, op: rule.when.op, value: typedFrom(rule.when.value), message: rule.message }
  notices = []
  render()
  focus('rule-event')
}

/** A choice that decides which others are offered. */
function changeEditor (patch) {
  const { table } = currentDraft()
  Object.assign(editor, patch)
  const field = fieldOf(table, editor.field)
  if (!operatorsFor(editor.event, field.type).some(([op]) => op === editor.op)) editor.op = 'eq'
  if ('field' in patch || (editor.value === '' && field.type === 'checkbox')) editor.value = firstValue(field)
  render()
}

function saveRule () {
  if (step !== 'edit' || editor === null) return
  const draft = currentDraft()
  const { event, field: key, op } = editor
  const when = { field: key, op }
  let wrong = null
  const check = (id, error) => {
    markField(id, error)
    if (error !== undefined) wrong ??= id
  }
  if (op !== 'changed') {
    const { value, error } = parseValue(fieldOf(draft.table, key), editor.value, 'rule-value')
    const isMissing = value === null || (typeof value === 'string' && value.trim() === '')
    check('rule-value', error ?? (isMissing ? INVALID.required : undefined))
    when.value = value
  }
  const message = editor.message.trim()
  check('rule-message', message === '' || message.length > MAX_MESSAGE || /\p{Cc}/u.test(message) ? INVALID.message : undefined)
  if (wrong !== null) return $(wrong).focus()

  const id = editor.id ?? nextRuleId()
  const rule = { id, object: selected, event, when, action: EVENTS[event].action, message }
  setRules(draft, draft.rules.some((r) => r.id === id) ? draft.rules.map((r) => r.id === id ? rule : r) : [...draft.rules, rule])
  editor = null
  render()
  focus(`edit-${id}`)
  say('Règle gardée dans le brouillon. Rien n’est enregistré.')
}

function closeEditor () {
  if (step !== 'edit' || editor === null) return
  const { id } = editor
  editor = null
  render()
  focus(id === null ? 'add-rule' : `edit-${id}`)
}

function removeRule (id) {
  if (step !== 'edit' || editor !== null) return
  const draft = currentDraft()
  setRules(draft, draft.rules.filter((rule) => rule.id !== id))
  render()
  focus(draft.table.rules.some((rule) => rule.id === id) ? `restore-${id}` : 'add-rule')
  say('Règle retirée du brouillon. Rien n’est enregistré.')
}

/** Puts an active rule back as it is saved, whether it was changed or removed. */
function restoreRule (id) {
  if (step !== 'edit' || editor !== null) return
  const draft = currentDraft()
  setRules(draft, [...draft.rules.filter((rule) => rule.id !== id), draft.table.rules.find((rule) => rule.id === id)])
  render()
  focus(`edit-${id}`)
  say('Règle active rétablie dans le brouillon.')
}

function discard () {
  if (step !== 'edit' || editor !== null) return
  drafts.delete(selected)
  notices = []
  render()
  focus('add-rule')
  say('Changements abandonnés. Les règles actives n’ont pas bougé.')
}

// ── Simulating, then confirming ──

/** The examples in the form the engine takes, or null after saying in the page what prevents it. */
function readSamples ({ table, rules, samples }) {
  let wrong = null
  const read = (sample, index, side) => Object.fromEntries(fieldsRead(table, rules, sample.event).map((field, position) => {
    const id = sampleId(index, side, position)
    const { value, error } = parseValue(field, typedIn(sample, side, field), id)
    markField(id, error)
    if (error !== undefined) wrong ??= id
    return [field.key, value]
  }))
  const ready = samples.map((sample, index) => ({ event: sample.event, before: compares(sample.event) ? read(sample, index, 'before') : null, after: read(sample, index, 'after') }))
  if (wrong === null) return ready
  $(wrong).focus()
  return null
}

async function simulate () {
  if (step !== 'edit' || editor !== null) return
  const draft = currentDraft()
  const { table, rules } = draft
  if (!isDirty(draft)) return
  const samples = readSamples(draft)
  if (samples === null) return
  const request = { object: table.key, version: data.version, rules, samples }
  step = 'previewing'
  notices = []
  render()
  say('Simulation en cours…')
  const answer = await ask('/preview', request)
  if (answer === null) return
  step = 'edit'
  const results = isAccepted(answer) ? acceptPreview(answer.body, table, request) : null
  if (results === null) {
    if (isAccepted(answer) && isText(answer.body.token)) giveBack(answer.body.token)
    const error = errorOf(answer)
    const said = ['gold', ['Simulation impossible', `${error === '' ? 'Aucune réponse claire n’est revenue.' : refusalText(error)} Rien n’a été enregistré.`]]
    if (error === 'changed' || error === 'forbidden') return load([said])
    notices = [said]
    render()
    return focus('notices')
  }
  const { token, expiresAt } = answer.body
  const mine = { token, expiresAt, table, rules, samples, results, agreed: false, timer: 0 }
  mine.timer = setTimeout(() => expire(mine), Math.min(MAX_DELAY_MS, Math.max(0, expiresAt - Date.now())))
  proposal = mine
  step = 'review'
  render()
  // A long review can already intersect the viewport at the old draft's scroll position.
  $('review').focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

/** Back to the draft: the host no longer takes this proposal. */
function expire (asked) {
  if (asked !== proposal || step !== 'review') return
  clearTimeout(asked.timer)
  proposal = null
  step = 'edit'
  notices = [['gold', ['Proposition expirée', 'Rien n’a été enregistré. Ton brouillon est toujours là : relance la simulation.']]]
  render()
  focus('notices')
}

async function confirmChange (event) {
  // the second click of a double click may land here
  if (step !== 'review' || !proposal.agreed || event.detail > 1) return
  if (Date.now() >= proposal.expiresAt) return expire(proposal)
  clearTimeout(proposal.timer)
  step = 'confirming'
  render()
  say('Enregistrement…')
  const answer = await ask('/confirm', { token: proposal.token, confirm: true })
  if (answer === null) return
  if (isAccepted(answer)) {
    const text = proposal.rules.length === 0 ? 'Cette table n’a plus aucune règle active.' : 'La nouvelle liste est active.'
    drafts.delete(selected)
    return load([['green', ['Règles enregistrées', text]]])
  }
  const error = errorOf(answer)
  // after a failure of the host itself, nobody knows what was saved
  if (error === '' || error === 'unavailable' || answer.status >= 500) return load([['gold', UNKNOWN]])
  return load([['red', ['Changement refusé', `${refusalText(error)} Rien n’a été enregistré.`]]])
}

/** From the review back to the draft, with everything that was typed. */
async function backToDraft () {
  if (step !== 'review') return
  clearTimeout(proposal.timer)
  step = 'cancelling'
  render()
  say('Annulation…')
  const answer = await ask('/cancel', { token: proposal.token })
  if (answer === null) return
  proposal = null
  step = 'edit'
  // an expired proposal is as good as a cancelled one
  const isGone = isAccepted(answer) || errorOf(answer) === 'expired'
  notices = isGone ? [] : [['gold', ['Annulation sans accusé de réception', 'Tu n’as pas confirmé : rien n’a été enregistré, et la proposition expirera d’elle-même.']]]
  render()
  focus(isGone ? 'simulate' : 'notices')
  if (isGone) say('Proposition annulée. Rien n’a été enregistré.')
}

// ── Page pieces ──

/** Attributes that are null, undefined or false are left out. */
function el (tag, attributes, ...children) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes ?? {})) if (value !== null && value !== undefined && value !== false) node.setAttribute(name, value === true ? '' : value)
  node.append(...children)
  return node
}

function button (label, attributes, action) {
  const node = el('button', { type: 'button', ...attributes, class: `plain ${attributes.class ?? ''}`.trim() }, label)
  node.addEventListener('click', action)
  return node
}

function selectNode (attributes, options, value) {
  const node = el('select', { class: 'control', autocomplete: 'off', ...attributes }, ...options.map(([key, label]) => el('option', { value: key }, label)))
  node.value = value
  return node
}

const tag = (tone, label) => el('span', { class: `tag tone-${tone}` }, label)
const notice = ([tone, [title, text]]) => el('div', { class: `notice tone-${tone}` }, el('b', null, title), ` · ${text}`)
const message = ([title, text]) => el('div', { class: 'empty' }, el('h2', null, title), el('p', null, text))

function say (text) {
  ui.live.textContent = text
}

const focus = (id) => $(id)?.focus()

/** Marks a control as wrong and says why, or takes the mark away. */
function markField (id, error) {
  const line = $(`${id}-error`)
  line.textContent = error ?? ''
  line.hidden = error === undefined
  if (error === undefined) $(id).removeAttribute('aria-invalid')
  else $(id).setAttribute('aria-invalid', 'true')
}

function fieldNode (label, input, { help = null, className = '' } = {}) {
  const { id } = input
  input.setAttribute('aria-describedby', help === null ? `${id}-error` : `${id}-help ${id}-error`)
  return el('div', { class: `field ${className}`.trim() }, el('label', { for: id }, label), input,
    ...(help === null ? [] : [el('small', { id: `${id}-help` }, help)]),
    el('small', { class: 'error', id: `${id}-error`, hidden: true }))
}

/** The control that fits the type of a field. `empty` is what it says when it holds nothing, and `onInput` receives what is typed. */
function valueInput (field, attributes, typed, empty, onInput) {
  let input
  if (field.type === 'checkbox') input = selectNode(attributes, [['true', 'Coché'], ['false', 'Non coché']], typed)
  else if (field.type === 'choice') input = selectNode(attributes, [['', empty], ...field.options.map((o) => [o.key, o.label])], typed)
  else {
    const byType = { date: { type: 'date', max: '9999-12-31' }, number: { type: 'text', inputmode: 'decimal', maxlength: '40', placeholder: empty }, text: { type: 'text', maxlength: String(MAX_TEXT), placeholder: empty } }
    input = el('input', { class: 'control', autocomplete: 'off', spellcheck: 'false', ...byType[field.type], ...attributes })
    input.value = typed
  }
  input.addEventListener('input', () => {
    onInput(input.value)
    markField(input.id)
  })
  return input
}

// ── Rules, as text and as a form ──

function ruleText (table, rule, mark, label) {
  const { tone, label: effect } = ACTIONS[rule.action]
  return el('div', { class: 'what' },
    el('div', { class: 'tags' }, tag(MARKS[mark][0], label), tag(tone, effect)),
    el('b', null, EVENTS[rule.event].label),
    el('p', { class: 'exact' }, `Si ${conditionText(table, rule)}`),
    el('p', { class: 'exact muted' }, `Message : « ${rule.message} »`),
    el('small', null, `Repère : ${rule.id}`))
}

function ruleItem (draft, rule, mark) {
  const { table } = draft
  const { id } = rule
  const about = `${EVENTS[rule.event].label}, si ${conditionText(table, rule)}`
  const action = (name, label, run) => button(label, { id: `${name}-${id}`, 'data-action': name, 'aria-label': `${label} : ${about}`, disabled: editor !== null }, run)
  const actions = [
    ...(mark === 'removed' ? [] : [action('edit', 'Modifier', () => openEditor(rule))]),
    ...(mark === 'removed' || mark === 'changed' ? [action('restore', 'Rétablir', () => restoreRule(id))] : []),
    ...(mark === 'removed' ? [] : [action('remove', 'Retirer', () => removeRule(id))]),
  ]
  return el('li', { class: 'rule', 'data-rule': id, 'data-mark': mark }, ruleText(table, rule, mark, MARKS[mark][1]), el('div', { class: 'actions' }, ...actions))
}

function editorNode (table) {
  const { id, event, field: key, op, value, message: text } = editor
  const field = fieldOf(table, key)
  const { action } = EVENTS[event]

  const events = el('select', { class: 'control', id: 'rule-event', autocomplete: 'off' }, ...Object.entries(ACTIONS).map(([name, { group }]) =>
    el('optgroup', { label: group }, ...Object.entries(EVENTS).filter(([, e]) => e.action === name).map(([k, e]) => el('option', { value: k }, e.label)))))
  events.value = event
  events.addEventListener('change', () => changeEditor({ event: events.value }))
  const fields = selectNode({ id: 'rule-field' }, table.fields.map((f) => [f.key, f.label]), key)
  fields.addEventListener('change', () => changeEditor({ field: fields.value }))
  const operators = selectNode({ id: 'rule-op' }, operatorsFor(event, field.type), op)
  operators.addEventListener('change', () => changeEditor({ op: operators.value }))
  const messages = el('input', { class: 'control', id: 'rule-message', type: 'text', maxlength: String(MAX_MESSAGE), autocomplete: 'off', 'aria-required': 'true' })
  messages.value = text
  messages.addEventListener('input', () => {
    editor.message = messages.value
    markField('rule-message')
  })

  const notes = []
  if (event === 'change' && op !== 'changed') notes.push('La règle ne réagit que si ce champ vient d’être modifié.')
  if (event === 'beforeUpdate' && op !== 'changed') notes.push('Tant que la condition est vraie, toute modification de la fiche est refusée, même sur un autre champ.')
  if (op === 'gt' || op === 'lt') notes.push('Un champ vide n’est ni supérieur ni inférieur à un nombre.')

  const title = id === null ? 'Nouvelle règle' : 'Modifier la règle'
  const form = el('form', { id: 'rule-form', class: 'panel', novalidate: true, 'aria-label': title },
    el('h3', null, title),
    el('div', { class: 'fields' },
      fieldNode('Quand', events, { className: 'wide' }),
      fieldNode('Champ', fields),
      fieldNode('Condition', operators),
      ...(op === 'changed' ? [] : [fieldNode('Valeur', valueInput(field, { id: 'rule-value', 'aria-required': 'true' }, value, field.type === 'choice' ? 'Choisir une valeur' : '', (typed) => { editor.value = typed }))]),
      fieldNode('Message', messages, { className: 'wide', help: ACTIONS[action].help })),
    el('div', { class: 'tags' }, tag(ACTIONS[action].tone, ACTIONS[action].label)),
    ...notes.map((note) => el('p', { class: 'muted' }, note)),
    el('div', { class: 'actions' },
      el('button', { type: 'submit', id: 'rule-save', class: 'plain primary' }, 'Garder dans le brouillon'),
      button('Annuler', { id: 'rule-cancel' }, closeEditor)))
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    saveRule()
  })
  return form
}

function rulesSection (draft) {
  const { table, rules } = draft
  const shown = [
    ...table.rules.map((active) => {
      const kept = rules.find((rule) => rule.id === active.id)
      return kept === undefined ? [active, 'removed'] : [kept, markOf(kept, table.rules, 'new')]
    }),
    ...rules.filter((rule) => !table.rules.some((active) => active.id === rule.id)).map((rule) => [rule, 'new']),
  ]
  const items = shown.map(([rule, mark]) => editor?.id === rule.id ? el('li', null, editorNode(table)) : ruleItem(draft, rule, mark))
  if (editor !== null && editor.id === null) items.push(el('li', null, editorNode(table)))
  const isFull = rules.length >= MAX_RULES
  const count = table.rules.length
  return el('section', { class: 'stack', 'aria-labelledby': 'rules-title' },
    el('div', { class: 'head' },
      el('h2', { id: 'rules-title' }, count === 0 ? 'Aucune règle active' : count === 1 ? '1 règle active' : `${count} règles actives`),
      button('Ajouter une règle', { id: 'add-rule', disabled: editor !== null || isFull || table.fields.length === 0 }, () => openEditor())),
    ...(table.fields.length === 0 ? [el('p', { class: 'muted' }, 'Aucun champ de cette table ne peut servir de condition.')] : []),
    ...(isFull ? [el('p', { class: 'muted' }, `Une table a au plus ${MAX_RULES} règles.`)] : []),
    ...(items.length === 0 ? [el('p', { class: 'muted' }, 'Ajoute une règle pour conseiller, refuser un enregistrement ou garder une trace.')] : [el('ul', { id: 'rules', role: 'list' }, ...items)]))
}

// ── Examples ──

function sampleNode (draft, sample, index, number, isOnly) {
  const { table, rules } = draft
  const { event } = sample
  const sides = compares(event) ? [['before', 'Avant'], ['after', 'Après']] : [['after', event === 'load' ? 'Fiche ouverte' : 'Nouvelle fiche']]
  const side = ([name, label]) => el('fieldset', { class: 'side' }, el('legend', null, label), el('div', { class: 'fields' }, ...fieldsRead(table, rules, event).map((field, position) =>
    fieldNode(field.label, valueInput(field, { id: sampleId(index, name, position), 'data-side': name, 'data-field': field.key }, typedIn(sample, name, field), 'Vide', (typed) => sample[name].set(field.key, typed))))))
  const remove = () => {
    if (step !== 'edit') return
    draft.samples = draft.samples.filter((s) => s !== sample)
    render()
    focus(`add-sample-${event}`)
  }
  return el('div', { class: 'sample', role: 'group', 'aria-label': `Exemple ${number}, ${EVENTS[event].label}`, 'data-sample': String(index) },
    el('div', { class: 'head' }, el('span', { class: 'muted' }, `Exemple ${number}`), ...(isOnly ? [] : [button('Retirer', { 'data-action': 'remove-sample', 'aria-label': `Retirer l’exemple ${number}` }, remove)])),
    el('div', { class: 'sides' }, ...sides.map(side)))
}

function samplesOf (draft, event) {
  const own = draft.samples.filter((sample) => sample.event === event)
  const add = () => {
    if (step !== 'edit') return
    const added = newSample(event)
    draft.samples.splice(draft.samples.indexOf(own.at(-1)) + 1, 0, added)
    render()
    focus(sampleId(draft.samples.indexOf(added), compares(event) ? 'before' : 'after', 0))
  }
  return el('div', { class: 'box', 'data-sample-event': event },
    el('div', { class: 'stack' }, el('h3', null, EVENTS[event].label), ...draft.rules.filter((rule) => rule.event === event).map((rule) => el('small', { class: 'exact' }, `Condition : ${conditionText(draft.table, rule)}`))),
    ...own.map((sample, i) => sampleNode(draft, sample, draft.samples.indexOf(sample), i + 1, own.length === 1)),
    el('div', { class: 'actions' }, button('Ajouter un exemple', { id: `add-sample-${event}`, 'aria-label': `Ajouter un exemple : ${EVENTS[event].label}`, disabled: draft.samples.length >= MAX_SAMPLES }, add)))
}

function simulationSection (draft) {
  const events = eventsOf(draft.rules)
  const intro = events.length === 0
    ? 'La nouvelle liste est vide : aucun exemple n’est nécessaire. Vérifie les effets avant de confirmer.'
    : 'Saisis des valeurs inventées pour voir ce que feraient les règles. Un champ laissé vide compte comme vide.'
  return el('section', { class: 'stack', 'aria-labelledby': 'simulation-title' },
    el('h2', { id: 'simulation-title' }, 'Essayer avant de confirmer'),
    el('p', { class: 'muted' }, intro),
    ...events.map((event) => samplesOf(draft, event)),
    ...(editor === null ? [] : [el('p', { class: 'muted' }, 'Termine ou annule la règle en cours pour simuler.')]),
    el('div', { class: 'actions' },
      button(step === 'previewing' ? 'Simulation…' : 'Simuler et vérifier', { id: 'simulate', class: 'primary', disabled: editor !== null }, simulate),
      button('Abandonner les changements', { id: 'discard', disabled: editor !== null }, discard)))
}

// ── Review ──

function listBox (id, title, table, rules, others, missing) {
  const items = rules.map((rule) => {
    const mark = markOf(rule, others, missing)
    return el('li', { class: 'rule', 'data-rule': rule.id, 'data-mark': mark }, ruleText(table, rule, mark, MARKS[mark][2]))
  })
  return el('section', { class: 'box', id, 'aria-label': title }, el('h3', null, `${title} · ${rules.length}`), items.length === 0 ? el('p', { class: 'muted' }, 'Aucune règle.') : el('ul', { role: 'list' }, ...items))
}

function resultNode (table, { event, before, after }, triggered, index) {
  const values = Object.keys(after).map((key) => {
    const field = fieldOf(table, key)
    const now = valueText(field, after[key])
    return el('p', { class: 'exact' }, `${field.label} : ${before === null ? now : `${valueText(field, before[key])} → ${now}`}`)
  })
  const effects = triggered.length === 0
    ? [el('p', { class: 'muted' }, 'Aucune règle ne se déclenche.')]
    : triggered.map((rule) => el('div', { class: 'stack', 'data-effect': rule.id }, el('div', { class: 'tags' }, tag(ACTIONS[rule.action].tone, ACTIONS[rule.action].label)), el('p', { class: 'exact' }, `« ${rule.message} »`), el('small', null, `Repère : ${rule.id}`)))
  return el('li', { class: 'box', 'data-result': String(index), 'data-event': event }, el('h3', null, EVENTS[event].label), el('div', null, ...values), ...effects)
}

function warningsNode (rules) {
  const warnings = [
    ['red', ['Publication impossible', 'Dès qu’une règle a été active, même une seule fois, cette base ne peut plus être publiée. Désactiver toutes les règles n’y change rien.']],
    rules.length === 0
      ? ['gold', ['Écritures SQL', 'Sans règle, les écritures SQL directes sur cette table redeviennent possibles.']]
      : ['gold', ['Écritures SQL bloquées', 'Tant que cette table a une règle active, les écritures SQL directes y sont refusées.']],
    ['blue', ['Journal local', 'Les traces restent dans cette base et ne sont pas effacées quand une règle est retirée. Les anciennes listes restent aussi dans son historique.']],
  ]
  if (rules.some((rule) => rule.action === 'block')) warnings.splice(1, 0, ['red', ['Refus réels', 'Dès la confirmation, les enregistrements qui remplissent une condition de refus seront bloqués.']])
  return el('div', { class: 'warnings', id: 'warnings' }, ...warnings.map(notice))
}

function reviewView () {
  const { table, rules, samples, results, expiresAt, agreed } = proposal
  const silent = rules.filter((rule) => !results.flat().includes(rule))
  const isEmpty = rules.length === 0
  const agree = el('input', { type: 'checkbox', id: 'agree', autocomplete: 'off' })
  agree.checked = agreed
  const label = isEmpty ? 'Désactiver toutes les règles' : 'Remplacer la liste active'
  const confirm = button(step === 'confirming' ? 'Enregistrement…' : label, { id: 'confirm', class: 'primary', disabled: !agreed }, confirmChange)
  agree.addEventListener('change', () => {
    if (step !== 'review') return
    proposal.agreed = agree.checked
    confirm.disabled = !agree.checked
  })
  return el('section', { id: 'review', class: 'work', tabindex: '-1', 'aria-labelledby': 'review-title' },
    el('div', { class: 'stack' },
      el('h2', { id: 'review-title' }, `Vérifier : ${table.label}`),
      el('p', { class: 'muted' }, `Rien n’est encore enregistré. Cette proposition expire à ${times.format(expiresAt)}.`),
      el('div', { class: 'compare' },
        listBox('review-before', 'Liste actuelle', table, table.rules, rules, 'removed'),
        listBox('review-after', 'Nouvelle liste', table, rules, table.rules, 'new'))),
    el('div', { class: 'stack', id: 'results' },
      el('h2', null, 'Résultat de la simulation'),
      el('p', { class: 'muted' }, isEmpty ? 'Aucune règle : plus rien ne sera conseillé, refusé ni tracé sur cette table.' : 'Ces résultats ne valent que pour tes exemples. Les fiches déjà enregistrées n’ont pas été examinées.'),
      ...(isEmpty ? [] : [el('ul', { class: 'stack', role: 'list' }, ...samples.map((sample, i) => resultNode(table, sample, results[i], i)))]),
      ...(silent.length === 0 ? [] : [el('p', { class: 'muted', id: 'silent' }, `Jamais déclenchées par tes exemples : ${silent.map((rule) => rule.id).join(', ')}.`)])),
    el('div', { class: 'stack' }, el('h2', null, 'Ce que cela entraîne'), warningsNode(rules)),
    el('div', { class: 'stack' },
      el('label', { class: 'agree' }, agree, el('span', null, 'J’ai vérifié la nouvelle liste et j’accepte ces effets.')),
      el('div', { class: 'actions' }, confirm, button('Revenir au brouillon', { id: 'back' }, backToDraft))))
}

// ── Audit ──

function auditNode () {
  const { audit } = data
  const shown = audit.slice(0, MAX_AUDIT_SHOWN)
  const items = shown.map(({ seq, version, rule, op }) => el('li', { 'data-audit': String(seq) }, el('span', null, rule), el('small', null, `Entrée ${seq} · version ${version}`), el('small', null, `Opération ${op}`)))
  return el('aside', { class: 'audit', id: 'audit', 'aria-labelledby': 'audit-title' },
    el('h2', { id: 'audit-title' }, `Journal local · ${audit.length}`),
    el('p', { class: 'muted' }, 'Les règles de trace déclenchées, toutes tables confondues. Il reste dans cette base.'),
    items.length === 0 ? el('p', { class: 'muted' }, 'Aucune trace pour le moment.') : el('ul', { role: 'list' }, ...items),
    ...(audit.length > shown.length ? [el('p', { class: 'muted' }, `Seules les ${MAX_AUDIT_SHOWN} plus récentes sont affichées.`)] : []))
}

// ── Render ──

function editView () {
  const draft = currentDraft()
  const options = data.tables.map(({ key, label }) => [key, drafts.has(key) && isDirty(drafts.get(key)) ? `${label} (brouillon)` : label])
  const picker = selectNode({ id: 'table', disabled: editor !== null }, options, selected)
  picker.addEventListener('change', () => {
    selected = picker.value
    notices = []
    render()
  })
  const help = editor === null ? null : 'Termine ou annule la règle en cours pour changer de table.'
  return [
    fieldNode('Table', picker, { className: 'picker', help }),
    rulesSection(draft),
    ...(isDirty(draft) ? [notice(['gold', ['Brouillon', 'Rien ne change tant que tu n’as pas simulé puis confirmé.']]), simulationSection(draft)] : []),
  ]
}

/** Builds the page again. The control that had the focus gets it back when it is still there. */
function render () {
  const held = document.activeElement?.id ?? ''
  document.body.dataset.phase = phase
  document.body.dataset.step = step
  ui.main.setAttribute('aria-busy', String(phase === 'loading' || isBusy()))
  ui.refresh.disabled = phase === 'loading' || step !== 'edit'
  ui.notices.replaceChildren(...notices.map(notice))
  ui.content.replaceChildren(...contentNodes())
  if (held !== '' && document.activeElement?.id !== held) focus(held)
}

function contentNodes () {
  if (phase === 'idle') return []
  if (phase === 'loading') return [el('p', { class: 'empty muted' }, 'Chargement des règles…')]
  if (phase !== 'ready') return [message(FAILURES[phase])]
  if (data.tables.length === 0) return [message(['Aucune table', 'Cette base de test n’a aucune table à régler.'])]
  // a disabled group disables every control it holds while a request is under way
  const work = el('fieldset', { class: 'work', disabled: isBusy() }, ...(proposal === null ? editView() : [reviewView()]))
  return [el('div', { class: 'layout' }, work, auditNode())]
}

// ── Start ──

ui.refresh.addEventListener('click', () => { if (phase !== 'loading' && step === 'edit') load() })

// the browser may keep a page it leaves whole in memory: it is emptied first, and asks again if it comes back
window.addEventListener('pagehide', () => {
  settle()
  forgetDrafts()
  data = null
  notices = []
  phase = 'idle'
  render()
})
window.addEventListener('pageshow', (event) => { if (event.persisted) load() })

load()

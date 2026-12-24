// The stock count page (stock-count.html): one physical count on a disposable base, previewed by the host, then confirmed by hand.
//
//   GET  /items   { ok, items: [{ product, variant, title, variantTitle, stock }] }   stock null: never counted, which is not zero
//   POST /count   { action: 'preview', product, variant, quantity }   saves nothing, and gives { token, expiresAt, impact }
//   POST /count   { action: 'confirm', token, confirm: true }         the only request that saves, sent once
//   POST /count   { action: 'cancel', token }
//
// The host decides who may count and checks everything again: what this page refuses is only there to help. No request is ever sent twice.
// Everything lives in memory only, and is dropped when access is refused or the page is left. Every value reaches the page as text.

const TIMEOUT_MS = 20000
/** The longest delay setTimeout takes: a longer one would fire at once. */
const MAX_DELAY_MS = 2 ** 31 - 1

/** The limits of modules/stock-approval.mjs. */
const MAX_QUANTITY = 1e9
const MAX_DECIMALS = 6

/** The refusals of a confirmation after which it is certain that nothing was saved. Anything else leaves the result unknown. */
const NOT_SAVED = ['changed', 'expired', 'invalid']
/** The refusals of a preview that have their own wording. Any other code is never shown as received. */
const NO_PREVIEW = ['changed', 'expired', 'invalid', 'unavailable']

/** Every text of the page. A notice is a pair, its title then its text, and never holds a value of the base. */
const WORDS = {
  fr: {
    pageTitle: 'Comptage de stock (base fictive)',
    heading: 'Comptage de stock',
    sandbox: 'Base fictive',
    sandboxText: 'Produits et quantités inventés, aucun stock réel',
    refresh: 'Actualiser',
    variant: 'Variante comptée',
    chooseVariant: 'Choisir une variante',
    known: 'Dernier stock connu : {stock}',
    never: 'Jamais compté : le stock est inconnu, ce n’est pas zéro.',
    quantity: 'Quantité physique comptée',
    quantityHelp: 'De 0 à 1 milliard, 6 décimales au plus. La virgule et le point séparent les décimales.',
    preview: 'Voir l’aperçu',
    review: 'Vérifier avant de confirmer',
    before: 'Dernier stock connu',
    unknownStock: 'Inconnu',
    delta: 'Mouvement à ajouter',
    after: 'Stock après comptage',
    firstCount: 'Premier comptage : le stock précédent est inconnu, il ne valait pas zéro. Le mouvement ajouté reprend toute la quantité comptée.',
    moved: 'Le stock a changé depuis le chargement de la liste. Vérifie que ton comptage est toujours juste.',
    nothingYet: 'Rien n’est encore enregistré.',
    expiry: 'Cet aperçu expire à {time}.',
    agree: 'J’ai vérifié la variante et la quantité, et j’accepte ce comptage.',
    confirm: 'Enregistrer le comptage',
    cancel: 'Annuler',
    needVariant: 'Choisis la variante comptée.',
    needQuantity: 'Saisis la quantité comptée. Tape 0 s’il n’y en a plus.',
    badQuantity: 'Saisis un nombre positif ou nul, par exemple 1250,5.',
    tooPrecise: 'Il y a plus de 6 décimales. Rien n’est arrondi à ta place.',
    tooBig: 'La quantité ne peut pas dépasser 1 milliard.',
    loading: ['Chargement', 'Lecture des stocks…'],
    loaded: ['Liste à jour', 'Variantes à compter : {count}.'],
    empty: ['Aucune variante', 'Cette base fictive n’a rien à compter.'],
    previewing: ['Aperçu', 'Calcul en cours, rien n’est enregistré…'],
    confirming: ['Enregistrement', 'En attente de la réponse…'],
    cancelling: ['Annulation', 'En attente de la réponse…'],
    ready: ['Aperçu prêt', 'Vérifie-le, puis confirme ou annule.'],
    saved: ['Comptage enregistré', 'Pour le corriger, fais un nouveau comptage.'],
    cancelled: ['Aperçu annulé', 'Rien n’a été enregistré.'],
    cancelUnsure: ['Annulation sans accusé de réception', 'Tu n’as pas confirmé : rien n’a été enregistré, et l’aperçu expirera de lui-même.'],
    changed: ['La base a changé', 'Rien n’a été enregistré. Recompte si du stock a bougé, puis demande un nouvel aperçu.'],
    expired: ['Aperçu expiré', 'Rien n’a été enregistré. Demande un nouvel aperçu.'],
    invalid: ['Comptage refusé', 'Rien n’a été enregistré. Vérifie la variante et la quantité, puis demande un nouvel aperçu.'],
    unavailable: ['Comptage indisponible', 'Rien n’a été enregistré. Cette base ne peut pas être comptée pour le moment.'],
    noPreview: ['Aperçu impossible', 'Aucun aperçu fiable n’est revenu. Rien n’a été enregistré.'],
    notSaved: ['Comptage non enregistré', 'La confirmation a été refusée.'],
    forbidden: ['Accès refusé', 'Tu n’as pas, ou plus, le droit de compter ce stock. Les données ont été effacées de cette page.'],
    failed: ['Chargement impossible', 'La liste n’est pas arrivée ou n’a pas pu être lue. Actualise pour réessayer.'],
    unknown: ['Résultat inconnu', 'Aucune réponse claire n’est revenue : le comptage a peut-être été enregistré. Rien n’est renvoyé automatiquement. Vérifie le journal du stock, puis actualise avant de recommencer.'],
  },
  en: {
    pageTitle: 'Stock count (fictitious base)',
    heading: 'Stock count',
    sandbox: 'Fictitious base',
    sandboxText: 'Made-up products and quantities, no real stock',
    refresh: 'Refresh',
    variant: 'Variant counted',
    chooseVariant: 'Choose a variant',
    known: 'Last known stock: {stock}',
    never: 'Never counted: the stock is unknown, which is not zero.',
    quantity: 'Physical quantity counted',
    quantityHelp: 'From 0 to 1 billion, 6 decimals at most. Both the comma and the point mark decimals.',
    preview: 'Preview',
    review: 'Check before you confirm',
    before: 'Last known stock',
    unknownStock: 'Unknown',
    delta: 'Movement to add',
    after: 'Stock after the count',
    firstCount: 'First count: the previous stock is unknown, it was not zero. The movement added is the whole quantity counted.',
    moved: 'The stock has changed since the list was loaded. Check that your count is still right.',
    nothingYet: 'Nothing is saved yet.',
    expiry: 'This preview expires at {time}.',
    agree: 'I have checked the variant and the quantity, and I accept this count.',
    confirm: 'Save the count',
    cancel: 'Cancel',
    needVariant: 'Choose the variant you counted.',
    needQuantity: 'Enter the quantity you counted. Type 0 if none is left.',
    badQuantity: 'Enter a number, zero or more, for example 1250.5.',
    tooPrecise: 'There are more than 6 decimals. Nothing is rounded for you.',
    tooBig: 'The quantity cannot be over 1 billion.',
    loading: ['Loading', 'Reading the stock…'],
    loaded: ['List up to date', 'Variants to count: {count}.'],
    empty: ['No variant', 'This fictitious base has nothing to count.'],
    previewing: ['Preview', 'Working it out, nothing is saved…'],
    confirming: ['Saving', 'Waiting for the answer…'],
    cancelling: ['Cancelling', 'Waiting for the answer…'],
    ready: ['Preview ready', 'Check it, then confirm or cancel.'],
    saved: ['Count saved', 'To correct it, make a new count.'],
    cancelled: ['Preview cancelled', 'Nothing was saved.'],
    cancelUnsure: ['Cancellation not acknowledged', 'You did not confirm: nothing was saved, and the preview will expire by itself.'],
    changed: ['The base has changed', 'Nothing was saved. Count again if stock has moved, then ask for a new preview.'],
    expired: ['Preview expired', 'Nothing was saved. Ask for a new preview.'],
    invalid: ['Count refused', 'Nothing was saved. Check the variant and the quantity, then ask for a new preview.'],
    unavailable: ['Count unavailable', 'Nothing was saved. This base cannot be counted for now.'],
    noPreview: ['No preview', 'No reliable preview came back. Nothing was saved.'],
    notSaved: ['Count not saved', 'The confirmation was refused.'],
    forbidden: ['Access refused', 'You may not, or no longer, count this stock. The data has been erased from this page.'],
    failed: ['Loading failed', 'The list did not arrive or could not be read. Refresh to try again.'],
    unknown: ['Result unknown', 'No clear answer came back: the count may have been saved. Nothing is sent again automatically. Check the stock journal, then refresh before starting over.'],
  },
}

/** 20 decimals: a stock is shown as received, never rounded. */
const formatsOf = (locale) => ({
  number: new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }),
  signed: new Intl.NumberFormat(locale, { maximumFractionDigits: 20, signDisplay: 'exceptZero' }),
  time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
})
const FORMATS = { fr: formatsOf('fr'), en: formatsOf('en') }

const $ = (id) => document.getElementById(id)
const ui = Object.fromEntries(['lang', 'refresh', 'status', 'form', 'fields', 'variant', 'quantity', 'impact', 'agree', 'confirm', 'cancel'].map((id) => [id, $(id)]))

// ── State ──

let lang = /^fr\b/i.test(navigator.language) ? 'fr' : 'en'
/** 'idle' (page left), 'loading', 'ready', or why nothing is shown: 'forbidden', 'failed', 'unknown'. */
let phase = 'idle'
/** 'edit', 'previewing', 'review', 'confirming' or 'cancelling'. */
let step = 'edit'
let items = []
/** The id of the chosen variant, '' for none: the page never chooses one by itself. */
let chosen = ''
/** What the host previewed, from 'review' on: `{ token, expiresAt, timer, impact, moved }`. */
let proposal = null
/** `[tone, key, values?]` each, the key of a notice of WORDS. */
let notices = []
/** By control id, the key of what is wrong with it, or ''. */
const errors = { variant: '', quantity: '' }
/** The number of the latest reading: an answer that belongs to an earlier one is too late, and ignored. */
let ticket = 0
let controller = null

const isBusy = () => step !== 'edit' && step !== 'review'

// ── What the host answers ──

const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isStock = (v) => v === null || Number.isFinite(v)
const round = (n) => Math.round(n * 1e6) / 1e6

/** The items cut down to what the page knows, or null when the list does not have the expected shape: a wrong answer is never shown in part. */
function acceptItems (list) {
  const isItem = (v) => isPlain(v) && isText(v.product) && isText(v.variant) && typeof v.title === 'string' && typeof v.variantTitle === 'string' && isStock(v.stock)
  if (!Array.isArray(list) || !list.every(isItem) || new Set(list.map((v) => v.variant)).size !== list.length) return null
  return list.map(({ product, variant, title, variantTitle, stock }) => ({ product, variant, title, variantTitle, stock }))
}

/** The impact, or null when the preview is not exactly the count that was asked for, or does not add up. */
function acceptImpact ({ token, expiresAt, impact }, { product, variant, quantity }) {
  if (!isText(token) || !Number.isFinite(expiresAt) || !isPlain(impact)) return null
  const { title, variantTitle, before, delta, after } = impact
  if (impact.product !== product || impact.variant !== variant || typeof title !== 'string' || typeof variantTitle !== 'string') return null
  if (!isStock(before) || after !== quantity || delta !== round(quantity - (before ?? 0))) return null
  return { variant, title, variantTitle, before, delta, after }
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
const isForbidden = (answer) => errorOf(answer) === 'forbidden' || answer.status === 401 || answer.status === 403

/** Gives back a token nobody will confirm, without waiting for the answer: it expires by itself anyway. */
const giveBack = (token) => { send('/count', { action: 'cancel', token }, { keepalive: true }).catch(() => {}) }

/** Ends whatever is under way. */
function settle () {
  ticket += 1
  controller?.abort()
  controller = null
  if (step === 'review') giveBack(proposal.token)
  closeProposal()
}

function closeProposal () {
  clearTimeout(proposal?.timer)
  proposal = null
  step = 'edit'
}

/** Drops everything that came from the base or was typed. */
function forget () {
  items = []
  chosen = ''
  ui.quantity.value = ''
  errors.variant = errors.quantity = ''
}

/** Ends with nothing left on the page but the reason. Only the person can start again, with Refresh. */
function stop (reason, said = []) {
  settle()
  forget()
  phase = reason
  notices = [...said, [reason === 'forbidden' ? 'red' : 'gold', reason]]
  render()
  ui.status.focus()
}

/** Reads the stock again. `said` is what the page then says about what led here. */
async function load (said = []) {
  settle()
  phase = 'loading'
  items = []
  notices = [...said, ['mut', 'loading']]
  render()
  const answer = await ask('/items')
  if (answer === null) return
  const list = isAccepted(answer) ? acceptItems(answer.body.items) : null
  if (list === null) return stop(isForbidden(answer) ? 'forbidden' : 'failed', said)
  // a quantity typed for a variant that is gone must not end up on another one
  if (chosen !== '' && !list.some((v) => v.variant === chosen)) forget()
  items = list
  phase = 'ready'
  notices = [...said]
  if (items.length === 0) notices.push(['mut', 'empty'])
  else if (said.length === 0) notices.push(['mut', 'loaded', { count: items.length }])
  render()
  if (said.length > 0) ui.status.focus()
}

// ── Counting ──

const QUANTITY = /^(?:\d+|\d{1,3}(?:\s\d{3})+)(?:[.,](\d+))?$/

/** What was typed: `{ value }`, or `{ error }` with a key of WORDS. An empty field is never 0. */
function parseQuantity (typed) {
  const text = typed.trim()
  if (text === '') return { error: 'needQuantity' }
  const match = QUANTITY.exec(text)
  if (match === null) return { error: 'badQuantity' }
  if ((match[1] ?? '').length > MAX_DECIMALS) return { error: 'tooPrecise' }
  const value = Number(text.replace(/\s/g, '').replace(',', '.'))
  return value > MAX_QUANTITY ? { error: 'tooBig' } : { value }
}

async function preview () {
  if (phase !== 'ready' || step !== 'edit') return
  const item = items.find((v) => v.variant === chosen)
  const { value: quantity, error: wrong = '' } = parseQuantity(ui.quantity.value)
  errors.variant = item === undefined ? 'needVariant' : ''
  errors.quantity = wrong
  if (item === undefined || wrong !== '') {
    render()
    return (item === undefined ? ui.variant : ui.quantity).focus()
  }
  step = 'previewing'
  notices = [['mut', 'previewing']]
  render()
  const request = { action: 'preview', product: item.product, variant: item.variant, quantity }
  const answer = await ask('/count', request)
  if (answer === null) return
  step = 'edit'
  if (isForbidden(answer)) return stop('forbidden')
  const impact = isAccepted(answer) ? acceptImpact(answer.body, request) : null
  if (impact === null) {
    if (isAccepted(answer) && isText(answer.body.token)) giveBack(answer.body.token)
    const error = errorOf(answer)
    const said = [['gold', NO_PREVIEW.includes(error) ? error : 'noPreview']]
    if (error === 'changed' || error === 'invalid') return load(said)
    notices = said
    render()
    return ui.status.focus()
  }
  const { token, expiresAt } = answer.body
  const mine = { token, expiresAt, timer: 0, impact, moved: impact.before !== item.stock }
  mine.timer = setTimeout(() => expire(mine), Math.min(MAX_DELAY_MS, Math.max(0, expiresAt - Date.now())))
  proposal = mine
  step = 'review'
  notices = [['mut', 'ready']]
  // an agreement is only ever about the preview on screen
  ui.agree.checked = false
  render()
  ui.impact.focus()
}

/** Back to the form: the host no longer takes this preview. */
function expire (asked) {
  if (asked !== proposal || step !== 'review') return
  closeProposal()
  notices = [['gold', 'expired']]
  render()
  ui.status.focus()
}

async function confirmCount () {
  if (step !== 'review' || !ui.agree.checked) return
  if (Date.now() >= proposal.expiresAt) return expire(proposal)
  clearTimeout(proposal.timer)
  step = 'confirming'
  notices = [['mut', 'confirming']]
  render()
  const answer = await ask('/count', { action: 'confirm', token: proposal.token, confirm: true })
  if (answer === null) return
  if (isAccepted(answer)) {
    ui.quantity.value = ''
    return load([['green', 'saved']])
  }
  const error = errorOf(answer)
  if (isForbidden(answer)) return stop('forbidden', error === 'forbidden' ? [['gold', 'notSaved']] : [])
  // after a failure of the host itself, nobody knows what was saved: the page does nothing more by itself
  if (answer.status >= 500 || !NOT_SAVED.includes(error)) return stop('unknown')
  return load([['gold', error]])
}

/** From the review back to the form, with what was typed. */
async function cancelCount () {
  if (step !== 'review') return
  clearTimeout(proposal.timer)
  step = 'cancelling'
  notices = [['mut', 'cancelling']]
  render()
  const answer = await ask('/count', { action: 'cancel', token: proposal.token })
  if (answer === null) return
  if (isForbidden(answer)) return stop('forbidden')
  closeProposal()
  // an expired preview is as good as a cancelled one
  const isGone = isAccepted(answer) || errorOf(answer) === 'expired'
  notices = [isGone ? ['mut', 'cancelled'] : ['gold', 'cancelUnsure']]
  render()
  $('preview').focus()
}

// ── Render ──

const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, name) => typeof values[name] === 'number' ? FORMATS[lang].number.format(values[name]) : values[name])
const say = (key, values) => fill(WORDS[lang][key], values)
const nameOf = ({ title, variantTitle, variant }) => [title, variantTitle].filter(isText).join(' — ') || variant

function renderNotices () {
  // a live region written again with the same words may be read out twice
  const shown = JSON.stringify([lang, notices])
  if (ui.status.dataset.shown === shown) return
  ui.status.dataset.shown = shown
  ui.status.replaceChildren(...notices.map(([tone, key, values]) => {
    const [title, text] = WORDS[lang][key]
    const line = document.createElement('p')
    const strong = document.createElement('b')
    line.className = `notice tone-${tone}`
    line.dataset.notice = key
    strong.textContent = title
    line.append(strong, ` · ${fill(text, values)}`)
    return line
  }))
}

function renderErrors () {
  for (const [id, key] of Object.entries(errors)) {
    const line = $(`${id}-error`)
    line.textContent = key === '' ? '' : say(key)
    line.hidden = key === ''
    if (key === '') $(id).removeAttribute('aria-invalid')
    else $(id).setAttribute('aria-invalid', 'true')
  }
}

function renderStock () {
  const item = items.find((v) => v.variant === chosen)
  $('variant-stock').textContent = item === undefined ? '' : item.stock === null ? say('never') : say('known', { stock: item.stock })
}

function renderForm () {
  ui.form.hidden = phase !== 'loading' && !(phase === 'ready' && items.length > 0)
  ui.fields.disabled = phase !== 'ready' || step !== 'edit'
  ui.variant.replaceChildren(new Option(say('chooseVariant'), ''), ...items.map((v) => new Option(nameOf(v), v.variant)))
  ui.variant.value = items.some((v) => v.variant === chosen) ? chosen : ''
  renderStock()
  renderErrors()
}

/** Without a proposal, its values are emptied and not only hidden. */
function renderImpact () {
  const { number, signed, time } = FORMATS[lang]
  const impact = proposal?.impact
  const write = (id, text) => { $(id).textContent = impact === undefined ? '' : text() }
  ui.impact.hidden = impact === undefined
  write('impact-item', () => nameOf(impact))
  write('impact-before', () => impact.before === null ? say('unknownStock') : number.format(impact.before))
  write('impact-delta', () => signed.format(impact.delta))
  write('impact-after', () => number.format(impact.after))
  write('impact-expiry', () => say('expiry', { time: time.format(proposal.expiresAt) }))
  $('impact-first').hidden = impact?.before !== null
  $('impact-moved').hidden = proposal?.moved !== true
  if (impact === undefined) ui.agree.checked = false
  ui.agree.disabled = ui.cancel.disabled = step !== 'review'
  renderConfirm()
}

function renderConfirm () {
  ui.confirm.disabled = step !== 'review' || !ui.agree.checked
}

function render () {
  document.documentElement.lang = lang
  document.title = say('pageTitle')
  document.body.dataset.phase = phase
  document.body.dataset.step = step
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = say(node.dataset.i18n)
  const other = lang === 'fr' ? 'en' : 'fr'
  ui.lang.textContent = other === 'fr' ? 'Français' : 'English'
  ui.lang.lang = other
  // its text is hidden on a narrow screen
  ui.refresh.setAttribute('aria-label', say('refresh'))
  ui.refresh.title = say('refresh')
  ui.refresh.disabled = phase === 'loading' || isBusy()
  // on the form and not on the whole page, which would keep a screen reader from saying the status
  ui.form.setAttribute('aria-busy', String(phase === 'loading' || isBusy()))
  renderNotices()
  renderForm()
  renderImpact()
}

// ── Start ──

ui.lang.addEventListener('click', () => {
  lang = lang === 'fr' ? 'en' : 'fr'
  render()
})
ui.refresh.addEventListener('click', async () => {
  if (phase === 'loading' || isBusy()) return
  await load()
  // it was disabled meanwhile, which may have taken the focus away
  if (document.activeElement === document.body) ui.refresh.focus()
})
ui.form.addEventListener('submit', (event) => {
  event.preventDefault()
  preview()
})
ui.variant.addEventListener('change', () => {
  chosen = ui.variant.value
  errors.variant = ''
  renderStock()
  renderErrors()
})
ui.quantity.addEventListener('input', () => {
  errors.quantity = ''
  renderErrors()
})
ui.agree.addEventListener('change', renderConfirm)
ui.confirm.addEventListener('click', confirmCount)
ui.cancel.addEventListener('click', cancelCount)

window.addEventListener('beforeunload', (event) => { if (step === 'confirming') event.preventDefault() })
// the browser may keep a page it leaves whole in memory: it is emptied first, and asks again if it comes back
window.addEventListener('pagehide', () => {
  // a confirmation cut short has no known result, and the page must still say so if it comes back
  const isCutShort = step === 'confirming' || phase === 'unknown'
  settle()
  forget()
  phase = isCutShort ? 'unknown' : 'idle'
  notices = isCutShort ? [['gold', 'unknown']] : []
  render()
})
window.addEventListener('pageshow', (event) => { if (event.persisted && phase === 'idle') load() })

load()

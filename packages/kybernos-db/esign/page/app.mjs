// The signing page. It reads the token from the part of the address a browser never sends (`#t=…`), takes it out of the address bar at once, keeps it in this module's memory only
// (no storage, no cookie) and sends it in one header to its own host. Everything shown from the request is written as text, never as markup.
import { penWidth, placeInk, readSignature } from './ink.mjs'

const BASE = '/kybernos-db/esign/sign'
const WORDS = {
  en: {
    loading: 'Opening the document…',
    invalidT: 'This link does not work', invalid: 'It may have expired, been used already, or been copied only in part. Ask the person who sent it for a new one.',
    reopenT: 'Open your link again', reopen: 'For your safety this page does not keep the link. Open it again from where you received it.',
    failedT: 'The document could not be opened', failed: 'Nothing was signed. Try again in a moment.', retry: 'Try again',
    slowT: 'Too many tries', slow: 'Wait a minute, then try again.',
    goneT: 'This document can no longer be signed', gone: 'It has changed since it was sent, so nothing was signed. Tell the person who sent it.',
    untitled: 'Document to sign', ask: (n) => (n ? n + ', please read this document, then sign or decline.' : 'Please read this document, then sign or decline.'),
    local: 'Local link: it only opens on this computer.', docLabel: 'Document to read', page: (n, t) => 'Page ' + n + ' of ' + t, fill: 'Fill in and sign',
    name: 'Name', text: 'Text', onPage: (l, n) => l + ' (page ' + n + ')', date: 'The date is added when you sign.',
    signature: 'Your signature', modes: 'How to sign', type: 'Type', draw: 'Draw', typedName: 'Your full name', pad: 'Signature drawing area', padHint: 'Draw with your finger, pen or mouse.', clear: 'Clear',
    sign: 'Sign the document', signing: 'Signing…', decline: 'Decline to sign', declineAsk: 'If you decline, this link stops working and the sender is told.', reason: 'Reason (optional)', declineYes: 'Decline', declineNo: 'Go back',
    note: 'This is a simple electronic signature. The time, your network address and your browser are kept as evidence with the document.', go: 'Fill in and sign', here: 'Sign here', dateSpot: 'Date',
    eConsent: 'Tick the box to agree before signing.', eSignature: 'Type your name or draw your signature.', eValues: 'Fill in every field.', eCharacters: 'Some letters cannot be printed in this document. Use Latin letters here; for the signature, you can draw it.', eLong: 'This is too long for its place in the document. Shorten it.', eSlow: 'Too many tries. Wait a minute, then try again.', eFailed: 'Nothing was signed. Try again in a moment.', eInvalid: 'This link no longer works. Nothing was signed.', eLost: 'We could not confirm the result. Open the link again: if it no longer works, your answer was recorded.',
    doneT: 'Signed', done: 'Everyone has signed. Your copy, with its certificate, is ready.', waiting: 'Your signature is recorded. Your copy will be ready when the others have signed.',
    copyT: 'Your signed copy', copyReady: 'Everyone has signed. The copy comes with its certificate.', waitT: 'Not everyone has signed yet', copyWait: 'Your copy will be ready when the others have signed.', copySave: 'Download my signed copy', copyLook: 'Look again', copyLink: 'Copy my download link',
    copyKeep: 'Keep this download link: it is the only way back to your copy. It only gives the copy, once everyone has signed, and works for 30 days after that, on this computer.', copyKeepReady: 'The download link works for 30 days, on this computer. It only gives the signed copy.',
    copySaved: 'The download has started.', copyFailed: 'The copy could not be downloaded. Try again in a moment.', linkCopied: 'Link copied. Paste it somewhere safe.', linkNotCopied: 'The link could not be copied. Allow the clipboard for this page and try again.', declinedT: 'You declined to sign', declined: 'Nothing was signed. The sender is told.', close: 'You can close this page.',
  },
  fr: {
    loading: 'Ouverture du document…',
    invalidT: 'Ce lien ne fonctionne pas', invalid: 'Il a peut-être expiré, déjà servi, ou été copié en partie. Demandez-en un nouveau à la personne qui l’a envoyé.',
    reopenT: 'Ouvrez à nouveau votre lien', reopen: 'Pour votre sécurité, cette page ne garde pas le lien. Rouvrez-le là où vous l’avez reçu.',
    failedT: 'Le document n’a pas pu s’ouvrir', failed: 'Rien n’a été signé. Réessayez dans un instant.', retry: 'Réessayer',
    slowT: 'Trop d’essais', slow: 'Attendez une minute, puis réessayez.',
    goneT: 'Ce document ne peut plus être signé', gone: 'Il a changé depuis son envoi : rien n’a été signé. Prévenez la personne qui l’a envoyé.',
    untitled: 'Document à signer', ask: (n) => (n ? n + ', lisez ce document, puis signez ou refusez.' : 'Lisez ce document, puis signez ou refusez.'),
    local: 'Lien local : il ne s’ouvre que sur cet ordinateur.', docLabel: 'Document à lire', page: (n, t) => 'Page ' + n + ' sur ' + t, fill: 'Remplir et signer',
    name: 'Nom', text: 'Texte', onPage: (l, n) => l + ' (page ' + n + ')', date: 'La date s’ajoute quand vous signez.',
    signature: 'Votre signature', modes: 'Façon de signer', type: 'Taper', draw: 'Dessiner', typedName: 'Votre nom complet', pad: 'Zone de dessin de la signature', padHint: 'Dessinez au doigt, au stylet ou à la souris.', clear: 'Effacer',
    sign: 'Signer le document', signing: 'Signature en cours…', decline: 'Refuser de signer', declineAsk: 'Si vous refusez, ce lien ne fonctionnera plus et l’expéditeur en sera informé.', reason: 'Motif (facultatif)', declineYes: 'Refuser', declineNo: 'Revenir',
    note: 'Ceci est une signature électronique simple. L’heure, votre adresse réseau et votre navigateur sont gardés comme preuve avec le document.', go: 'Remplir et signer', here: 'Signer ici', dateSpot: 'Date',
    eConsent: 'Cochez la case pour donner votre accord avant de signer.', eSignature: 'Tapez votre nom ou dessinez votre signature.', eValues: 'Remplissez tous les champs.', eCharacters: 'Certaines lettres ne peuvent pas être imprimées dans ce document. Utilisez ici des lettres latines ; pour la signature, vous pouvez la dessiner.', eLong: 'C’est trop long pour sa place dans le document. Raccourcissez.', eSlow: 'Trop d’essais. Attendez une minute, puis réessayez.', eFailed: 'Rien n’a été signé. Réessayez dans un instant.', eInvalid: 'Ce lien ne fonctionne plus. Rien n’a été signé.', eLost: 'Le résultat n’a pas pu être confirmé. Rouvrez le lien : s’il ne fonctionne plus, votre réponse a été enregistrée.',
    doneT: 'Signé', done: 'Tout le monde a signé. Votre copie, avec son certificat, est prête.', waiting: 'Votre signature est enregistrée. Votre copie sera prête quand les autres auront signé.',
    copyT: 'Votre copie signée', copyReady: 'Tout le monde a signé. La copie est accompagnée de son certificat.', waitT: 'Tout le monde n’a pas encore signé', copyWait: 'Votre copie sera prête quand les autres auront signé.', copySave: 'Télécharger ma copie signée', copyLook: 'Regarder à nouveau', copyLink: 'Copier mon lien de téléchargement',
    copyKeep: 'Gardez ce lien de téléchargement : c’est le seul moyen de retrouver votre copie. Il ne donne que la copie, une fois que tout le monde a signé, et marche 30 jours après, sur cet ordinateur.', copyKeepReady: 'Le lien de téléchargement marche 30 jours, sur cet ordinateur. Il ne donne que la copie signée.',
    copySaved: 'Le téléchargement a commencé.', copyFailed: 'La copie n’a pas pu être téléchargée. Réessayez dans un instant.', linkCopied: 'Lien copié. Collez-le en lieu sûr.', linkNotCopied: 'Le lien n’a pas pu être copié. Autorisez le presse-papiers pour cette page, puis réessayez.', declinedT: 'Vous avez refusé de signer', declined: 'Rien n’a été signé. L’expéditeur en est informé.', close: 'Vous pouvez fermer cette page.',
  },
}

const $ = (id) => document.getElementById(id)
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }

// ── the address: the token, and two things the preview may ask for ──
const asked = new URLSearchParams(location.hash.slice(1))
let token = asked.get('t') || ''
let copyKey = asked.get('c') || '' // the key to the signed copy, given when they signed: it opens nothing else
if (location.hash !== '') history.replaceState(null, '', location.pathname)
if (['light', 'dark'].includes(asked.get('theme'))) document.documentElement.dataset.theme = asked.get('theme')
let lang = ['en', 'fr'].includes(asked.get('lang')) ? asked.get('lang') : (String(navigator.language).toLowerCase().startsWith('fr') ? 'fr' : 'en')
const w = (key) => WORDS[lang][key]

const state = { request: null, consent: null, pages: 0, mode: 'typed', strokes: [], busy: false, shown: { title: 'loading', text: null, retry: false }, error: null }
const RATIO = 2.5 // the drawing area's width over its height (page.css)

// ── talking to the host ──
const call = async (suffix, method, body, key = token) => {
  const r = await fetch(BASE + suffix, { method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', headers: { 'x-kybernos-signing-token': key, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (r.ok && (suffix === '/document' || suffix === '/copy/file')) return { ok: true, bytes: new Uint8Array(await r.arrayBuffer()) }
  try { return await r.json() } catch (e) { return { ok: false, error: 'failed' } }
}

// ── the full-page messages ──
function message (title, text, { retry = false } = {}) {
  state.shown = { title, text, retry, copy: null, note: null }
  $('work').hidden = true
  $('message').hidden = false
  words()
  if (title !== 'loading') $('message-title').focus()
}
const ENDS = { invalid: ['invalidT', 'invalid'], evidence: ['goneT', 'gone'], document: ['goneT', 'gone'], 'slow-down': ['slowT', 'slow'] }
const stop = (error) => { const m = ENDS[error] || ['failedT', 'failed']; message(m[0], m[1], { retry: ENDS[error] === undefined || error === 'slow-down' }) }
/** The end of the page's work: the token, the document and what was typed are let go of. */
const finish = (title, text) => { token = ''; state.request = null; $('doc').replaceChildren(); $('fields').replaceChildren(); state.strokes = []; $('typed-name').value = ''; $('reason').value = ''; message(title, text) }

// ── the signed copy: with the key given at the signature, once everybody has signed ──
/** `copy` is 'ready' (download it), 'wait' (others still sign: keep the link, look again) or null. */
const showCopy = (copy) => { state.shown.copy = copy; words() }
const copyNote = (key) => { state.shown.note = key; words() }
const saveFile = (bytes, name) => {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const a = make('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
let copyTitle = ''
async function lookForCopy () {
  let r
  try { r = await call('/copy', 'GET', undefined, copyKey) } catch (e) { r = { ok: false, error: 'failed' } }
  if (!r.ok) return r.error === 'slow-down' && state.shown.copy !== null ? copyNote('eSlow') : stop(r.error)
  copyTitle = r.title || ''
  message(r.ready ? 'copyT' : 'waitT', r.ready ? 'copyReady' : 'copyWait')
  return showCopy(r.ready ? 'ready' : 'wait')
}
$('copy-save').addEventListener('click', async () => {
  $('copy-save').disabled = true
  let r
  try { r = await call('/copy/file', 'GET', undefined, copyKey) } catch (e) { r = { ok: false, error: 'failed' } }
  $('copy-save').disabled = false
  if (r.ok) { saveFile(r.bytes, (copyTitle.replace(/[/\\:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'document') + ' (signed).pdf'); return copyNote('copySaved') }
  return r.error === 'slow-down' ? copyNote('eSlow') : r.error === 'failed' ? copyNote('copyFailed') : stop(r.error)
})
$('copy-look').addEventListener('click', lookForCopy)
$('copy-link').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.origin + BASE + '#c=' + encodeURIComponent(copyKey)); copyNote('linkCopied') } catch (e) { copyNote('linkNotCopied') }
})

// ── words ──
function words () {
  const { copy, note } = state.shown
  $('copy').hidden = !copy
  $('copy-save').hidden = copy !== 'ready'
  $('copy-look').hidden = copy !== 'wait'
  for (const [id, key] of [['copy-save', 'copySave'], ['copy-look', 'copyLook'], ['copy-link', 'copyLink'], ['copy-keep', copy === 'ready' ? 'copyKeepReady' : 'copyKeep']]) $(id).textContent = w(key)
  $('copy-note').textContent = note ? w(note) : ''
  document.documentElement.lang = lang
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang))
  const title = state.request === null ? null : (state.request.title || w('untitled'))
  document.title = (title === null ? w(state.shown.title) : title) + ' - Kybernos'
  $('message-title').textContent = w(state.shown.title)
  $('message-text').textContent = [].concat(state.shown.text || []).map(w).join(' ')
  $('retry').textContent = w('retry')
  $('retry').hidden = !state.shown.retry
  if (state.request === null) return
  const put = { title, ask: w('ask')(state.request.signer.name), local: w('local'), 'h-fill': w('fill'), 'l-signature': w('signature'), 'mode-typed': w('type'), 'mode-drawn': w('draw'), 'l-typed': w('typedName'), 'pad-hint': w('padHint'), clear: w('clear'), 'consent-text': state.consent[lang], sign: w(state.busy ? 'signing' : 'sign'), decline: w('decline'), 'decline-ask': w('declineAsk'), 'l-reason': w('reason'), 'decline-yes': w('declineYes'), 'decline-no': w('declineNo'), note: w('note'), go: w('go') }
  for (const [id, text] of Object.entries(put)) $(id).textContent = text
  $('doc').setAttribute('aria-label', w('docLabel'))
  $('modes').setAttribute('aria-label', w('modes'))
  $('pad').setAttribute('aria-label', w('pad'))
  for (const e of document.querySelectorAll('[data-page]')) e.setAttribute('aria-label', w('page')(Number(e.dataset.page), state.pages))
  for (const e of document.querySelectorAll('[data-label]')) e.textContent = w('onPage')(w(e.dataset.label), Number(e.dataset.at))
  for (const e of document.querySelectorAll('.ks-auto')) e.textContent = w('date')
  showError(state.error)
  spots()
}

const ERRORS = { consent: 'eConsent', signature: 'eSignature', values: 'eValues', characters: 'eCharacters', 'too-long': 'eLong', 'slow-down': 'eSlow', busy: 'eFailed', failed: 'eFailed', lost: 'eLost' }
function showError (error) {
  state.error = error
  $('error').hidden = error === null
  $('error').textContent = error === null ? '' : w(ERRORS[error] || 'eFailed')
}

// ── the fields ──
const own = () => state.request.fields
const inputOf = (id) => $('f-' + id)
const signature = () => readSignature(state.mode === 'typed' ? { mode: 'typed', text: $('typed-name').value } : { mode: 'drawn', ratio: RATIO, strokes: state.strokes })

function buildFields () {
  const rows = own().filter((f) => f.kind === 'name' || f.kind === 'text').map((f) => {
    const row = make('div')
    const label = make('label')
    label.htmlFor = 'f-' + f.id
    label.dataset.label = f.kind
    label.dataset.at = f.page
    const input = make('input')
    input.type = 'text'
    input.id = 'f-' + f.id
    input.maxLength = 200
    if (f.kind === 'name') { input.autocomplete = 'name'; input.value = state.request.signer.name || '' }
    input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); spots() })
    row.append(label, input)
    return row
  })
  if (own().some((f) => f.kind === 'date')) rows.push(make('p', 'ks-auto'))
  $('fields').replaceChildren(...rows)
}

function drawInk (canvas, mark, color) {
  const box = canvas.getBoundingClientRect()
  if (box.width === 0) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(box.width * dpr)
  canvas.height = Math.round(box.height * dpr)
  const g = canvas.getContext('2d')
  g.scale(dpr, dpr)
  line(g, placeInk(mark, box.width, box.height), penWidth(box.height), color)
}
function line (g, strokes, width, color) {
  g.lineWidth = width
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = color
  for (const s of strokes) {
    g.beginPath()
    g.moveTo(s[0], s[1])
    if (s.length === 2) g.lineTo(s[0] + 0.01, s[1])
    for (let i = 2; i < s.length; i += 2) g.lineTo(s[i], s[i + 1])
    g.stroke()
  }
}

/** Puts what is filled so far in its place on the pages, and what the others already filled. */
function spots () {
  const mark = signature()
  for (const spot of document.querySelectorAll('.ks-spot')) {
    const f = spot.field
    const value = spot.fixed ? (f.kind === 'signature' ? JSON.parse(f.value) : f.value) : f.kind === 'signature' ? mark : f.kind === 'date' ? null : inputOf(f.id).value.trim()
    const has = value !== null && value !== ''
    if (!spot.fixed) spot.classList.toggle('done', has)
    if (f.kind === 'signature' && has && value.mode === 'drawn') {
      const c = make('canvas')
      spot.replaceChildren(c)
      drawInk(c, value, '#121c5c')
      continue
    }
    const text = make('span', f.kind === 'signature' && has ? 'ks-hand-in' : '', has ? (f.kind === 'signature' ? value.text : value) : f.kind === 'signature' ? w('here') : f.kind === 'date' ? w('dateSpot') : w(f.kind))
    spot.replaceChildren(text)
    spot.classList.toggle('left', has && f.kind !== 'signature')
    if (!has) { spot.style.fontSize = ''; continue }
    // as large as its place allows, like the stamp on the PDF
    const h = spot.clientHeight
    const scale = spot.parentElement.clientWidth / spot.parentElement.points
    let size = Math.min(h * 0.72, (f.kind === 'signature' ? 40 : 14) * scale)
    spot.style.fontSize = size + 'px'
    const room = spot.clientWidth * 0.96
    if (text.offsetWidth > room) { size = size * room / text.offsetWidth; spot.style.fontSize = size + 'px' }
  }
}
function buildSpots (holder, number) {
  const place = (f, fixed) => {
    if (f.page !== number) return
    const spot = make(fixed || f.kind === 'date' ? 'div' : 'button', 'ks-spot' + (fixed ? ' fixed' : ''))
    if (spot.tagName === 'BUTTON') {
      spot.type = 'button'
      spot.addEventListener('click', () => { const to = f.kind === 'signature' ? (state.mode === 'typed' ? $('typed-name') : $('pad')) : inputOf(f.id); to.scrollIntoView({ block: 'center' }); to.focus({ preventScroll: true }) })
    }
    spot.field = f
    spot.fixed = fixed
    Object.assign(spot.style, { left: f.x + '%', top: f.y + '%', width: f.w + '%', height: f.h + '%' })
    holder.append(spot)
  }
  for (const f of state.request.filled) place(f, true)
  for (const f of own()) place(f, false)
}

// ── the document ──
let redraw = () => {}
async function showDocument (bytes) {
  const pdfjs = await import('./pdf.min.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = BASE + '/pdf.worker.min.mjs'
  const pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, verbosity: 0 }).promise
  state.pages = pdf.numPages
  const holders = []
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n)
    const view = page.getViewport({ scale: 1 })
    const holder = make('div', 'ks-page')
    holder.dataset.page = n
    holder.setAttribute('role', 'group')
    holder.points = view.width
    holder.style.aspectRatio = view.width + ' / ' + view.height
    const canvas = make('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    // the words of the page, for a screen reader: the picture alone says nothing
    const said = make('p', 'ks-said')
    page.getTextContent().then((t) => { said.textContent = t.items.map((i) => i.str + (i.hasEOL ? ' ' : '')).join('') }).catch(() => {})
    holder.append(canvas, said)
    buildSpots(holder, n)
    holders.push({ page, view, holder, canvas, drawn: 0, task: null })
  }
  $('doc').replaceChildren(...holders.map((h) => h.holder))
  // a page is drawn when it comes near the screen, at the size it is seen; a phone never holds a long contract in pixels
  const draw = async (h) => {
    const css = h.holder.clientWidth
    if (css === 0 || h.drawn === css) return
    h.drawn = css
    if (h.task !== null) h.task.cancel()
    const want = css * Math.min(window.devicePixelRatio || 1, 2) / h.view.width
    const viewport = h.page.getViewport({ scale: Math.min(want, Math.sqrt(8e6 / (h.view.width * h.view.height))) })
    h.canvas.width = Math.round(viewport.width)
    h.canvas.height = Math.round(viewport.height)
    h.task = h.page.render({ canvasContext: h.canvas.getContext('2d'), viewport })
    try { await h.task.promise } catch (e) { if (e && e.name !== 'RenderingCancelledException') { h.drawn = 0; throw e } }
  }
  const free = (h) => { if (h.task !== null) h.task.cancel(); h.canvas.width = h.canvas.height = 0; h.drawn = 0 }
  const near = new Set()
  const eye = new IntersectionObserver((list) => { for (const e of list) { const h = holders.find((x) => x.holder === e.target); if (e.isIntersecting) { near.add(h); draw(h).catch(() => stop('failed')) } else { near.delete(h); free(h) } } }, { rootMargin: '900px 0px' })
  for (const h of holders) eye.observe(h.holder)
  redraw = () => { for (const h of near) draw(h).catch(() => {}); spots(); paintPad() }
}

// ── the drawing area ──
const pad = $('pad')
function paintPad () {
  const box = pad.getBoundingClientRect()
  if (box.width === 0) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  pad.width = Math.round(box.width * dpr)
  pad.height = Math.round(box.height * dpr)
  const g = pad.getContext('2d')
  g.scale(dpr, dpr)
  line(g, state.strokes.map((s) => s.map((n, i) => n * (i % 2 === 0 ? box.width : box.height))), 2.4, getComputedStyle(document.documentElement).getPropertyValue('--ink').trim())
}
let pen = null
const at = (e) => { const b = pad.getBoundingClientRect(); const in01 = (n) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000; return [in01((e.clientX - b.left) / b.width), in01((e.clientY - b.top) / b.height)] }
pad.addEventListener('pointerdown', (e) => {
  if (pen !== null || (e.pointerType === 'mouse' && e.button !== 0) || state.busy || state.strokes.length >= 200) return
  pen = e.pointerId
  pad.setPointerCapture(pen)
  state.strokes.push(at(e))
  paintPad()
  e.preventDefault()
})
pad.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pen) return
  const s = state.strokes[state.strokes.length - 1]
  const [x, y] = at(e)
  if (Math.hypot(x - s[s.length - 2], (y - s[s.length - 1]) / RATIO) < 0.004 || state.strokes.reduce((n, k) => n + k.length / 2, 0) >= 4000) return
  s.push(x, y)
  paintPad()
})
const lift = (e) => { if (e.pointerId === pen) { pen = null; pad.removeAttribute('aria-invalid'); spots() } }
pad.addEventListener('pointerup', lift)
pad.addEventListener('pointercancel', lift)
$('clear').addEventListener('click', () => { state.strokes = []; paintPad(); spots() })

function hand () {
  const e = $('hand')
  const span = make('span', '', $('typed-name').value.trim())
  e.style.fontSize = ''
  e.replaceChildren(span)
  const room = e.clientWidth - 22
  if (room > 0 && span.offsetWidth > room) e.style.fontSize = Math.max(10, 34 * room / span.offsetWidth) + 'px'
}
function setMode (mode) {
  state.mode = mode
  $('mode-typed').setAttribute('aria-pressed', String(mode === 'typed'))
  $('mode-drawn').setAttribute('aria-pressed', String(mode === 'drawn'))
  $('typed').hidden = mode !== 'typed'
  $('drawn').hidden = mode !== 'drawn'
  if (mode === 'drawn') paintPad(); else hand()
  spots()
}
$('mode-typed').addEventListener('click', () => setMode('typed'))
$('mode-drawn').addEventListener('click', () => setMode('drawn'))
$('typed-name').addEventListener('input', () => { $('typed-name').removeAttribute('aria-invalid'); hand(); spots() })
$('consent').addEventListener('change', () => $('consent').removeAttribute('aria-invalid'))

// ── signing and declining ──
const busy = (on) => { state.busy = on; for (const id of ['sign', 'decline', 'decline-yes', 'decline-no']) $(id).disabled = on; $('sign').textContent = w(on ? 'signing' : 'sign') }
const wrong = (error, elements) => {
  showError(error)
  for (const e of elements) e.setAttribute('aria-invalid', 'true')
  if (elements.length > 0) { elements[0].focus({ preventScroll: true }); elements[0].scrollIntoView({ block: 'center' }) }
}
const markBox = () => (state.mode === 'typed' ? $('typed-name') : pad)

$('panel').addEventListener('submit', async (e) => {
  e.preventDefault()
  if (state.busy) return
  showError(null)
  for (const x of document.querySelectorAll('[aria-invalid]')) x.removeAttribute('aria-invalid')
  const inputs = own().filter((f) => f.kind === 'name' || f.kind === 'text').map((f) => inputOf(f.id))
  const empty = inputs.filter((x) => x.value.trim() === '')
  if (empty.length > 0) return wrong('values', empty)
  const mark = signature()
  if (mark === null) return wrong('signature', [markBox()])
  if (!$('consent').checked) return wrong('consent', [$('consent')])
  busy(true)
  let r
  try { r = await call('/submit', 'POST', { signature: mark, values: Object.fromEntries(inputs.map((x) => [x.id.slice(2), x.value])), consent: true, lang }) } catch (x) { r = { ok: false, error: 'lost' } }
  busy(false)
  if (r.ok) {
    copyTitle = state.request.title || ''
    copyKey = r.copy
    finish('doneT', r.completed ? 'done' : 'waiting')
    return showCopy(r.completed ? 'ready' : 'wait')
  }
  if (['invalid', 'evidence', 'document'].includes(r.error)) return stop(r.error)
  return wrong(r.error, (r.fields || []).map((id) => inputOf(id) || markBox()))
})

const declining = (on) => { $('declining').hidden = !on; $('decline').setAttribute('aria-expanded', String(on)); $(on ? 'reason' : 'decline').focus() }
$('decline').addEventListener('click', () => declining($('declining').hidden))
$('decline-no').addEventListener('click', () => declining(false))
$('decline-yes').addEventListener('click', async () => {
  if (state.busy) return
  busy(true)
  let r
  try { r = await call('/decline', 'POST', { reason: $('reason').value }) } catch (x) { r = { ok: false, error: 'lost' } }
  busy(false)
  if (r.ok) return finish('declinedT', ['declined', 'close'])
  if (r.error === 'invalid') return stop('invalid')
  return showError(r.error)
})

// ── start ──
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => { lang = b.dataset.lang; words() })
$('go').addEventListener('click', () => { $('panel').scrollIntoView({ block: 'start' }) })
new IntersectionObserver(([e]) => $('dock').classList.toggle('on', !e.isIntersecting)).observe($('panel'))
let resizing = 0
new ResizeObserver(() => { clearTimeout(resizing); resizing = setTimeout(() => { if (state.request !== null) { redraw(); hand() } }, 120) }).observe(document.body)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => paintPad())

async function start () {
  message('loading', null)
  if (copyKey !== '') return lookForCopy()
  if (token === '') return message('reopenT', 'reopen')
  try {
    const opened = await call('/open', 'POST', {})
    if (!opened.ok) return stop(opened.error)
    const doc = await call('/document', 'GET')
    if (!doc.ok) return stop(doc.error)
    state.request = opened.request
    state.consent = opened.consent
    buildFields()
    $('typed-name').value = opened.request.signer.name || ''
    await showDocument(doc.bytes)
    $('message').hidden = true
    $('work').hidden = false
    words()
    hand()
    redraw()
  } catch (e) { state.request = null; stop('failed') }
}
$('retry').addEventListener('click', start)
words()
start()

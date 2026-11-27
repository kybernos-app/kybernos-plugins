#!/usr/bin/env node
// The quick language choice (the account menu opens it): the list, « Same as phone / computer », « Add or finish a language »,
// the note with « Undo », and the way back to the same screen after the reload a change needs.
//
//   node test-quick-choice.mjs                                              # the logic
//   NODE_PATH=<react + react-dom> KYBERNOS_JSDOM=<jsdom/lib/api.js> node …  # + the screens
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

let pass = 0
let fail = 0
let skipped = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}
const SOURCE = readFileSync(new URL('./client.js', import.meta.url), 'utf8')

// ── React and jsdom, when the machine has them ────────────────────────────
const req = createRequire(import.meta.url)
let React = null
let ReactDOMClient = null
let dom = null
try {
  const { JSDOM } = req(process.env.KYBERNOS_JSDOM || 'jsdom')
  dom = new JSDOM('<!doctype html><html lang="en"><body></body></html>', { url: 'http://localhost/' })
} catch (e) { /* the screens are skipped below */ }

const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
const mkStorage = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) }, key: (i) => Array.from(m.keys())[i] ?? null, get length() { return m.size }, clear: () => m.clear() }
}
const local = mkStorage()
const session = mkStorage()
set('localStorage', local)
set('sessionStorage', session)
let reloads = 0
set('location', { reload: () => { reloads += 1 } })
const nav = { userAgent: 'Mozilla/5.0 (Macintosh) Safari', language: 'en-US', languages: ['en-US'] }
set('navigator', nav)
const timers = []
const win = dom !== null ? dom.window : {}
if (dom !== null) { set('document', win.document); set('IS_REACT_ACT_ENVIRONMENT', true) }
let definition
win.__ModuleLoader__ = { load: (d) => { definition = d } }
const realSetTimeout = globalThis.setTimeout
win.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length }
win.clearTimeout = () => {}
set('window', win)
try { React = req('react'); ReactDOMClient = req('react-dom/client') } catch (e) { /* the screens are skipped below */ }

let fetched = []
let jobs = []
set('fetch', async (url, init) => {
  fetched.push(String(url))
  if (String(url) === '/kybernos/i18n-models') return { ok: true, json: async () => ({ ok: true, models: [{ id: 'p/m', provider: 'p', model: 'm', name: 'M' }], default: 'p/m' }) }
  if (init && init.body) jobs.push(JSON.parse(init.body))
  return { ok: false, status: 404, json: async () => ({}) }
})
window.__KB_I18N_HOST_STORE__ = false
window.__KB_I18N_HOST_JOB__ = false
window.__KB_I18N_PSEUDO_OK__ = false

new Function('window', SOURCE)(window)
const fakeReact = { createElement: () => ({}), Fragment: 'F' }
const mod = definition.factory((name) => {
  if (name === 'react') return React !== null ? React : fakeReact
  if (name === 'react-dom/client' && ReactDOMClient !== null) return ReactDOMClient
  throw new Error('not offered: ' + name)
})
const T = mod.__test

// Ten texts of Kybernos: a language holding six of them is « 60 % translated ».
window.__KB_T__ = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['k' + i, { kybernos: 'Texte ' + i, en: 'English ' + i }]))
window.__KB_FR_EN__ = {}
const pageStrings = T.kbSources().length - 10
const hold = (lang, n) => {
  T.registryAdd(lang)
  const dict = {}
  for (const it of T.kbSources().slice(0, n)) dict[it.id] = lang + ':' + it.text
  T.__writeJson('kybernos.i18n.' + lang, dict)
}
const reset = () => { local.clear(); session.clear(); reloads = 0; fetched = []; jobs = []; timers.length = 0; nav.languages = ['en-US']; nav.userAgent = 'Mozilla/5.0 (Macintosh) Safari'; T.resetRun() }
const runTimers = () => { for (const t of timers.splice(0)) t.fn() }
const marker = () => JSON.parse(session.getItem('kybernos.theme.lang.return'))

console.log('\n— the languages that can be picked')
reset()
hold('es', 6)
T.registryAdd('de')
check('a language holding texts is counted against what there is to translate', T.progressOf('es').done === 6 && T.progressOf('es').total === 10 + pageStrings && T.progressOf('es').complete === false)
check('a language holding texts can be picked, an added one with nothing cannot', T.usable('es') === true && T.usable('de') === false && T.usable('en') === true && T.usable('kybernos') === true)
check('a language that is not added cannot be picked', T.usable('it') === false)

console.log('\n— « Same as phone / computer »')
nav.languages = ['fr-CA']
check('French is Kybernos’ own French', T.deviceLang() === 'kybernos')
nav.languages = ['es-ES']
check('the device’s language when it can be used here', T.deviceLang() === 'es')
nav.languages = ['de-DE']
check('otherwise English', T.deviceLang() === 'en')
reset()
local.setItem('kybernos.theme.lang', 'en')
nav.languages = ['fr-FR']
check('choosing it switches to the device’s language and keeps following', T.chooseLanguage('device') === true && local.getItem('kybernos.theme.lang') === 'kybernos' && T.following() === true)
runTimers()
check('…with one reload, and a marker saying where from', reloads === 1 && marker().to === 'kybernos' && marker().from === 'en' && marker().fromDevice === false)
hold('es', 6)
nav.languages = ['es-ES']
session.clear()
check('when the device’s language changes, the next load follows it, quietly', T.followDevice() === true && local.getItem('kybernos.theme.lang') === 'es' && T.following() === true && marker().quiet === true)
check('…and once: nothing more at the load after', T.followDevice() === false)
local.setItem('kybernos.theme.lang', 'en')
check('a language chosen elsewhere (DSH’s own selector) ends the following', T.followDevice() === false && T.followRead() === null && local.getItem('kybernos.theme.lang') === 'en')
reset()
local.setItem('kybernos.theme.lang', 'en')
local.setItem('kybernos.theme.lang.follow', 'en')
nav.languages = ['fr-FR']
session.setItem('kybernos.theme.lang.followed', 'kybernos')
check('never twice for the same target in a tab: no reload loop', T.followDevice() === false && local.getItem('kybernos.theme.lang') === 'en')
reset()
local.setItem('kybernos.theme.lang', 'en')
check('picking it when the language is already the device’s one only turns the following on, with no reload', T.chooseLanguage('device') === false && T.following() === true && timers.length === 0)
check('picking a language ends the following', T.chooseLanguage('kybernos') === true && T.followRead() === null)

console.log('\n— the way back after the reload')
reset()
local.setItem('kybernos.theme.lang', 'en')
T.activateLanguage('kybernos')
const m = T.returnTake()
check('the marker is read once', m !== null && m.to === 'kybernos' && m.from === 'en' && T.returnTake() === null)
session.setItem('kybernos.theme.lang.return', JSON.stringify({ at: Date.now() - 120000, to: 'kybernos', from: 'en' }))
check('an old marker is ignored', T.returnTake() === null)
session.setItem('kybernos.theme.lang.return', JSON.stringify({ at: Date.now(), to: 'es', from: 'en' }))
check('so is one about a language that is not in use', T.returnTake() === null)
reset()
local.setItem('kybernos.theme.lang', 'en')
T.activateLanguage('en')
check('activating the language already in use leaves no marker', session.getItem('kybernos.theme.lang.return') === null)

console.log('\n— the seam the account menu uses')
const seam = T.pickerSeam()
local.setItem('kybernos.theme.lang', 'en')
check('it says the current language by its own name, and offers the list and the sheet', seam.version === 1 && seam.current().id === 'en' && seam.current().name === 'English' && typeof seam.List === 'function' && typeof seam.open === 'function')
check('the module publishes it while the plugin is active, and takes it back', /ctx\.effect\(\(\) => \{\n\s+window\.__KB_LANG_PICKER__ = pickerSeam\(\)\n\s+return \(\) => \{ try \{ delete window\.__KB_LANG_PICKER__ \}/.test(SOURCE))
check('the load that follows a change reopens the page and shows the note', /const back = returnTake\(\)/.test(SOURCE) && /reopenSettings\(back\.settings\)/.test(SOURCE) && /if \(back\.quiet !== true\) showToast\(back\)/.test(SOURCE))

if (React === null || ReactDOMClient === null || dom === null) {
  skipped += 1
  console.log('\nSKIPPED: the screens of the quick choice (react, react-dom, jsdom not found). Re-run with:')
  console.log('    NODE_PATH=<a node_modules that has react + react-dom> KYBERNOS_JSDOM=<jsdom/lib/api.js> node packages/kybernos-language/test-quick-choice.mjs')
} else {
  const { act } = React
  const $ = (sel) => document.querySelector(sel)
  const $$ = (sel) => Array.from(document.querySelectorAll(sel))
  const flush = async () => { for (let i = 0; i < 6; i += 1) { await act(async () => { await new Promise((r) => realSetTimeout(r, 0)) }) } }
  const fire = async () => { await act(async () => { runTimers() }); await flush() }
  const click = async (el) => { await act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) }); await flush() }
  const open = async (page) => { await act(async () => { T.openPicker(page) }); await flush() }

  console.log('\n— the sheet and its list')
  reset()
  local.setItem('kybernos.theme.lang', 'en')
  hold('es', 6)
  hold('ar', 5)
  T.registryAdd('de')
  await open('list')
  const rows = () => $$('[data-kb="language-choices"] [data-act="pick"]')
  const textOfRow = (id) => ($('[data-kb="language-choices"] [data-lang="' + id + '"]') || { textContent: null }).textContent
  check('a sheet titled « Language »', $('[data-kb="language-sheet"] .kbln-qp-title').textContent === 'Language' && $('[role="dialog"]').getAttribute('aria-label') === 'Language')
  check('the device first, then English, French and the languages that can be used (not the empty one)', rows().map((r) => r.dataset.lang).join(',') === 'device,en,kybernos,es,ar', rows().map((r) => r.dataset.lang))
  check('on a computer it says « Same as computer », with the language under it', textOfRow('device') === 'Same as computerEnglish', textOfRow('device'))
  const pct = (id) => T.progressOf(id).pct
  check('a partial language says how far it is and what shows instead', textOfRow('es') === 'Español' + pct('es') + '% translated, the rest in English', textOfRow('es'))
  check('a right-to-left one says so', textOfRow('ar').endsWith(pct('ar') + '% translated, right to left'), textOfRow('ar'))
  check('in the sheet it is a group of radios (a `role="menu"` would be drawn by the phone’s style sheet as a sheet of its own)', $('[data-kb="language-choices"]').getAttribute('role') === 'radiogroup' && rows().every((r) => r.getAttribute('role') === 'radio'))
  check('the language in use is marked, alone', rows().filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.dataset.lang).join() === 'en')
  await click($('[data-act="qp-close"]'))
  await fire()
  check('the veil closes it', $('[data-kb="language-sheet"]') === null)
  nav.userAgent = 'Mozilla/5.0 (Linux; Android 14) Mobile KybernosHost/1.0 (android)'
  await open('list')
  check('on a phone it says « Same as phone »', textOfRow('device').startsWith('Same as phone'))
  await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  await fire()
  check('Escape closes it', $('[data-kb="language-sheet"]') === null)
  await open('list')
  timers.length = 0
  await click($('[data-kb="language-choices"] [data-lang="kybernos"]'))
  check('one tap applies and closes', local.getItem('kybernos.theme.lang') === 'kybernos' && marker().from === 'en')
  await fire()
  check('…with one reload', reloads === 1 && $('[data-kb="language-sheet"]') === null, reloads)

  console.log('\n— « Add or finish a language »')
  reset()
  local.setItem('kybernos.theme.lang', 'en')
  hold('es', 6)
  await open('list')
  await click($('[data-act="pick-add"]'))
  check('it is a second page of the sheet', $('[data-kb="language-sheet"]').dataset.page === 'add' && $('[data-kb="language-add"] h2').textContent === 'Add or finish a language')
  check('with a search, the cost said, and the way to the full page', $('[data-kb="language-add-search"]').placeholder === 'Search a language' && $('.kbln-qp-note').textContent === 'Translating uses your model credits.' && $('[data-act="qp-settings"]').textContent === 'Translation settings')
  const finish = () => $('.kbln-qp-row[data-lang="es"] button')
  check('a language to finish comes first, with how far it is', $$('.kbln-qp-row')[0].dataset.lang === 'es' && $$('.kbln-qp-row')[0].textContent.includes(pct('es') + '% translated') && finish().textContent === 'Finish')
  check('then languages to add, by their own name and the English one', $('.kbln-qp-row[data-lang="de"]').textContent === 'DeutschGermanAdd' && $('.kbln-qp-row[data-lang="fr"]') === null && $('.kbln-qp-row[data-lang="en"]') === null)
  jobs = []
  await click($('.kbln-qp-row[data-lang="de"] button'))
  check('« Add » costs nothing: it puts the language among those to finish, with no translation call', T.registryRead().includes('de') && $('.kbln-qp-row[data-lang="de"] button').textContent === 'Finish' && jobs.length === 0, jobs)
  await click($('[data-act="qp-back"]'))
  check('« Back » returns to the list', $('[data-kb="language-sheet"]').dataset.page === 'list')
  await click($('[data-act="pick-add"]'))
  await click(finish())
  await flush()
  check('« Finish » translates with the model', jobs.some((b) => b.lang === 'es' && b.provider === 'p' && b.model === 'm'), jobs)
  T.resetRun()
  await act(async () => { T.openPicker('add') })
  await fire()
  check('opened on its second page, there is one sheet only', $$('[data-kb="language-sheet"]').length === 1 && $('[data-kb="language-sheet"]').dataset.page === 'add')
  await click($('[data-act="qp-back"]'))
  await fire()
  check('…and « Back » then closes it', $('[data-kb="language-sheet"]') === null)

  console.log('\n— the note after a change')
  reset()
  local.setItem('kybernos.theme.lang', 'kybernos')
  window.__KB_LANG_RESOLVE__ = () => 'en'
  T.showToast({ to: 'kybernos', from: 'en', fromDevice: false })
  const toast = () => $('[data-kb="language-toast"]')
  check('« Now in Français », with « Undo »', toast().getAttribute('role') === 'status' && toast().textContent === 'Now in FrançaisUndo', toast().textContent)
  timers.length = 0
  await click($('[data-act="lang-undo"]'))
  check('« Undo » goes back to the language before, and asks no second « Undo »', local.getItem('kybernos.theme.lang') === 'en' && marker().undone === true && toast() === null)
  T.showToast({ to: 'en', from: 'kybernos', undone: true })
  check('the note of an undo has no button', $('[data-act="lang-undo"]') === null && toast() !== null)
  await fire()
  check('it goes away by itself', toast() === null)
  window.__KB_LANG_RESOLVE__ = () => 'kybernos'
  T.showToast({ to: 'kybernos', from: 'en' })
  check('in French: « Maintenant en Français », « Annuler »', toast().textContent === 'Maintenant en FrançaisAnnuler', toast().textContent)
  delete window.__KB_LANG_RESOLVE__

  console.log('\n— back to the Settings page that was open')
  const asked = []
  const shell = '<div data-slot="sidebar.settings"></div>'
  const settingsUp = shell + '<div role="dialog"><nav><button aria-current="true"></button></nav><div data-kb="language-page"></div></div>'
  const opensAt = (n) => { asked.length = 0; document.body.innerHTML = shell; window.__KB_SETTINGS_PAGE__ = (names) => { asked.push(names); if (asked.length === n) document.body.innerHTML = settingsUp } }
  opensAt(1)
  check('it asks the Suite to open that page', (await T.reopenSettings('kybernos-language', async () => {})) === true && asked.length === 1 && asked[0][0] === 'kybernos-language')
  opensAt(3)
  check('a shell not ready yet is asked again until the window is up', (await T.reopenSettings('kybernos-language', async () => {})) === true && asked.length === 3)
  opensAt(0)
  check('a window that never comes is given up after five asks', (await T.reopenSettings('kybernos-language', async () => {})) === false && asked.length === 5)
  opensAt(0)
  document.body.innerHTML = shell + '<div role="dialog"><nav></nav></div>'
  check('an open window is never asked for again (the same button would close it)', (await T.reopenSettings('kybernos-language', async () => {})) === false && asked.length === 0)
  document.body.innerHTML = ''
}

console.log('\n' + pass + ' ✓  ' + fail + ' ✗' + (skipped > 0 ? ', ' + skipped + ' part SKIPPED (not covered)' : ''))
process.exit(fail === 0 ? 0 : 1)

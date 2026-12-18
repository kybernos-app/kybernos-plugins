// kybernos-mobile, the display mode's browser half: the seam (`window.__KB_MODE__`) and the sheet « Display », on a minimal fake DOM.
//   node packages/kybernos-mobile/test-mode-ui.mjs
// What the page does in a real browser (the reload, the sheet on a phone, the resolver on the real user agents) is looked at by scripts/check-mode-switch-live.mjs; this file is the logic.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const SOURCE = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'client.js'), 'utf8')

// ── a fake DOM with what the sheet uses: a tree, attributes, classes, a few selectors, focus ──
const matches = (e, sel) => sel.split(',').some((one) => {
  const tag = one.trim().match(/^[a-z][a-z0-9]*/)
  if (tag !== null && tag[0] !== e.tag) return false
  const parts = one.trim().match(/(\.[\w-]+|\[[^\]]+\])/g) || []
  return (parts.length > 0 || tag !== null) && parts.every((p) => {
    if (p[0] === '.') return e.className.split(/\s+/).includes(p.slice(1))
    const m = p.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/)
    if (m === null) return false
    return m[2] === undefined ? e.attrs[m[1]] !== undefined : e.attrs[m[1]] === m[2]
  })
})
const makeDoc = () => {
  const listeners = []
  const doc = { activeElement: null, listeners }
  const el = (tag) => {
    const e = {
      tag, attrs: {}, children: [], className: '', id: '', parent: null, disabled: false, tabIndex: 0, type: '', _text: '', handlers: {},
      get textContent () { return e._text + e.children.map((c) => c.textContent).join('') },
      set textContent (v) { e._text = String(v); e.children = [] },
      get firstChild () { return e.children[0] || null },
      get isConnected () { let n = e; while (n.parent !== null) n = n.parent; return n === doc.body },
      setAttribute (k, v) { e.attrs[k] = String(v) },
      getAttribute (k) { return e.attrs[k] === undefined ? null : e.attrs[k] },
      appendChild (c) { c.parent = e; e.children.push(c); return c },
      removeChild (c) { e.children = e.children.filter((x) => x !== c); c.parent = null; return c },
      remove () { if (e.parent !== null) e.parent.removeChild(e) },
      addEventListener (ev, fn) { (e.handlers[ev] = e.handlers[ev] || []).push(fn) },
      click () { if (e.disabled) return; for (const f of e.handlers.click || []) f({ stopPropagation () {}, preventDefault () {}, target: e }) },
      focus () { doc.activeElement = e },
      querySelectorAll (sel) { const out = []; const walk = (n) => { for (const c of n.children) { if (matches(c, sel)) out.push(c); walk(c) } }; walk(e); return out },
      querySelector (sel) { return e.querySelectorAll(sel)[0] || null }
    }
    return e
  }
  doc.createElement = el
  doc.body = el('body')
  doc.addEventListener = (ev, fn) => listeners.push({ ev, fn })
  doc.removeEventListener = (ev, fn) => { const i = listeners.findIndex((l) => l.ev === ev && l.fn === fn); if (i >= 0) listeners.splice(i, 1) }
  doc.key = (key) => { let stopped = false; for (const l of listeners.slice()) if (l.ev === 'keydown') l.fn({ key, stopPropagation () { stopped = true }, preventDefault () {} }); return stopped }
  const attrs = {}; const classes = new Set()
  doc.documentElement = { attrs, classes, setAttribute: (k, v) => { attrs[k] = String(v) }, getAttribute: (k) => (attrs[k] === undefined ? null : attrs[k]), removeAttribute: (k) => { delete attrs[k] }, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } }
  return doc
}
const makeWin = ({ ua = 'Mozilla/5.0 (Macintosh)', touch = 0, coarse = false, stored = null, host = undefined, fetchImpl } = {}) => {
  const doc = makeDoc()
  const store = new Map()
  if (stored !== null) ['kybernos.mode.v1', 'kybernos.mode.phone.v1'].forEach((k) => store.set(k, JSON.stringify(stored)))
  const events = []
  const win = {
    document: doc,
    navigator: { userAgent: ua, maxTouchPoints: touch },
    matchMedia: (q) => ({ matches: /pointer: coarse/.test(q) ? coarse : false }),
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)) } },
    CustomEvent: function (type) { this.type = type },
    dispatchEvent: (e) => { events.push(e.type); return true },
    fetch: fetchImpl || ((url, init) => { win.fetched.push({ url, init }); return Promise.resolve({ ok: true }) }),
    fetched: [], events, store
  }
  if (host !== undefined) win.__KB_MODE_HOST__ = host
  return { win, doc }
}

// ── load the real client.js and take its test hooks ──
const loadClient = (lang = 'en') => {
  let def = null
  const doc = makeDoc()
  globalThis.window = { __ModuleLoader__: { load: (d) => { def = d } }, matchMedia: () => ({ matches: false }), __KB_LANG_RESOLVE__: () => lang, navigator: { userAgent: 'x' }, document: doc }
  globalThis.document = doc
  new Function('window', 'document', SOURCE)(globalThis.window, globalThis.document)
  return def.factory().__test
}
const t = loadClient('en')
const winT = globalThis.window // the window `t` was loaded with: the one its `window.__KB_APP__` reads
const tFr = loadClient('fr')
// the timers are ours so that the 1.5 s wait and the 6 s fallback are decided here
const realSetTimeout = globalThis.setTimeout
const timers = []
globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length }
const tick = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve() }
const fire = async (ms) => { const due = timers.filter((x) => x.ms === ms); for (const d of due) { timers.splice(timers.indexOf(d), 1); d.fn() } await tick() }

console.log('the hooks are exported')
{
  check('the seam, the sheet and the resolver are in __test', ['buildModeSeam', 'buildModeSheet', 'buildModeCommands', 'bootMode', 'modeText', 'shellModeRequest'].every((k) => typeof t[k] === 'function') && t.MODE_PREFS.length === 4)
  check('the choices, in order', t.MODE_PREFS.join(',') === 'auto,simple,complete,creator')
}

console.log('the seam: state')
{
  const { win } = makeWin()
  t.bootMode(win)
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => {} })
  const s = seam.state()
  check('it reads what the head resolved: a computer with no choice is Complete by default', s.mode === 'complete' && s.pref === 'auto' && s.source === 'default' && s.busy === false, s)
  check('the seam is frozen (a page cannot add a method by mistake)', Object.isFrozen(seam))
  const bare = makeWin({ touch: 5, coarse: true })
  const seam2 = t.buildModeSeam(bare.win, { shellMode: () => false, reload: () => {} })
  check('with no attributes yet it resolves on the spot: a touch device is Simple', seam2.state().mode === 'simple' && seam2.state().source === 'touch', seam2.state())
  check('wouldBe answers for a choice without touching the page', seam.wouldBe('simple').mode === 'simple' && seam.wouldBe('complete').mode === 'complete' && seam.wouldBe('auto').mode === 'complete' && win.document.documentElement.getAttribute('data-kb-mode') === 'complete')
  check('and Auto on a touch phone would be Simple', seam2.wouldBe('auto').mode === 'simple')
}

console.log('the seam: a change of mode')
{
  const { win } = makeWin()
  t.bootMode(win)
  const calls = { shell: [], reload: 0 }
  const seam = t.buildModeSeam(win, { shellMode: (m) => { calls.shell.push(m); return false }, reload: () => { calls.reload += 1 } })
  const heard = []
  const off = seam.subscribe(() => heard.push(seam.state().busy))
  const done = seam.set('simple')
  check('busy at once, and the page\'s copy is kept before anything is awaited', seam.state().busy === true && JSON.parse(win.store.get('kybernos.mode.v1')).pref === 'simple')
  check('a second choice while one is in progress is refused', await seam.set('complete') === false)
  await tick(); await fire(1500)
  check('the host is told, as a same-origin POST with the choice and its moment', win.fetched.length === 1 && win.fetched[0].url === '/kybernos-mobile/mode' && win.fetched[0].init.method === 'POST' && win.fetched[0].init.credentials === 'same-origin' && JSON.parse(win.fetched[0].init.body).pref === 'simple' && JSON.parse(win.fetched[0].init.body).at > 0, win.fetched)
  check('the shell is asked in its own words (Simple)', calls.shell.join() === 'simple', calls.shell)
  check('with no shell the page reloads itself', calls.reload === 1 && await done === true)
  check('listeners and the window event hear the start', heard.length >= 1 && win.events.includes('kb-mode-change'))
  off()
  check('a listener that left is not called any more', (() => { const n = heard.length; seam.set('complete'); return heard.length === n })())
}
{
  const { win } = makeWin({ ua: 'Mozilla/5.0 (Linux; Android 14) KybernosHost/0.1.0 (android) KabyMode/1 KybernosCaps/mode' })
  t.bootMode(win)
  const calls = { shell: [], reload: 0 }
  const seam = t.buildModeSeam(win, { shellMode: (m) => { calls.shell.push(m); return true }, reload: () => { calls.reload += 1 } })
  check('inside the app under the shell\'s Simple, Auto is Simple from the shell', seam.state().mode === 'simple' && seam.state().source === 'shell', seam.state())
  const p = seam.set('complete')
  await tick(); await fire(1500)
  await p
  check('Complete is « advanced » to the shell', calls.shell.join() === 'advanced', calls.shell)
  check('the app is a phone: its choice is kept and sent as the phones\' one, and the computers\' is left alone', JSON.parse(win.store.get('kybernos.mode.phone.v1')).pref === 'complete' && !win.store.has('kybernos.mode.v1') && JSON.parse(win.fetched[0].init.body).device === 'phone')
  check('when the shell took it, the page does not reload at once (the shell rebuilds its WebView)', calls.reload === 0)
  await fire(6000)
  check('a shell that does not rebuild is covered: the page reloads after 6 s', calls.reload === 1)
}
{
  const { win } = makeWin({ touch: 5, coarse: true })
  t.bootMode(win)
  const calls = { shell: [], reload: 0 }
  const seam = t.buildModeSeam(win, { shellMode: (m) => { calls.shell.push(m); return false }, reload: () => { calls.reload += 1 } })
  check('a touch device under Auto is Simple', seam.state().mode === 'simple')
  const p = seam.set('simple')
  await tick(); await fire(1500); await p
  check('a choice that leaves the mode as it is does not reload', calls.reload === 0)
  check('it only changes the choice and why (explicit, no longer the touch)', win.document.documentElement.getAttribute('data-kb-mode-pref') === 'simple' && win.document.documentElement.getAttribute('data-kb-mode-source') === 'choice' && seam.state().busy === false, seam.state())
  check('the shell still hears the word (it keeps its own copy)', calls.shell.join() === 'simple')
  check('a word that is not a choice is refused', await seam.set('turbo') === false && await seam.set(undefined) === false && await seam.set('') === false)
  check('the shell\'s old word works as Complete', await (async () => { const q = seam.set('advanced'); await tick(); await fire(1500); await q; return JSON.parse(win.store.get('kybernos.mode.phone.v1')).pref === 'complete' })())
}
{
  // Assistant ↔ Creator: the same mode, another menu, so the page is drawn again at once
  const { win } = makeWin({ ua: 'Mozilla/5.0 (Linux; Android 14) KybernosHost/0.1.0 (android) KabyMode/1 KybernosCaps/mode' })
  t.bootMode(win)
  const calls = { shell: [], reload: 0 }
  const seam = t.buildModeSeam(win, { shellMode: (m) => { calls.shell.push(m); return true }, reload: () => { calls.reload += 1 } })
  const p = seam.set('creator')
  await tick(); await fire(1500); await p
  check('Assistant to Creator reloads the page, though the mode stays Simple, and the shell keeps its word « simple »', calls.reload === 1 && calls.shell.join() === 'simple' && JSON.parse(win.store.get('kybernos.mode.phone.v1')).pref === 'creator', calls)
}
{
  const { win } = makeWin({ stored: { v: 1, pref: 'creator', at: 5 } })
  t.bootMode(win)
  const calls = { reload: 0 }
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => { calls.reload += 1 } })
  check('a page chosen as Creator is a Simple page that says Creator', seam.state().mode === 'simple' && seam.state().pref === 'creator', seam.state())
  const p = seam.set('simple')
  await tick(); await fire(1500); await p
  check('and Creator back to Assistant reloads too', calls.reload === 1)
}
{
  // a trade theme travels with the Simple choice: from Assistant to a trade the display is the same, so the page stays
  const { win } = makeWin({ stored: { v: 1, pref: 'simple', at: 5 } })
  t.bootMode(win)
  const calls = { reload: 0 }
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => { calls.reload += 1 } })
  const html = () => win.document.documentElement.getAttribute('data-kb-theme-id')
  const choose = async (pref, extra) => { const p = seam.set(pref, extra); await tick(); await fire(1500); return p }
  await choose('simple', { theme: 'droit' })
  check('a theme goes with a Simple choice: kept in the page, sent to the host, said on <html>, in the state, and no reload', seam.state().theme === 'droit' && html() === 'droit' && JSON.parse(win.store.get('kybernos.mode.v1')).theme === 'droit' && JSON.parse(win.fetched.at(-1).init.body).theme === 'droit' && calls.reload === 0, { state: seam.state(), calls })
  await choose('simple')
  check('a Simple choice without one takes it off', seam.state().theme === undefined && html() === null && JSON.parse(win.store.get('kybernos.mode.v1')).theme === undefined)
  await choose('simple', { theme: '<x>' })
  check('a word that is not a theme id is not kept', html() === null && !/theme/.test(win.fetched.at(-1).init.body))
  await choose('simple', { theme: 'edu' })
  await choose('complete', { theme: 'edu' })
  const kept = JSON.parse(win.store.get('kybernos.mode.v1'))
  t.bootMode(win) // what the reload does
  check('Cowork wears none, whatever is passed: nothing kept, nothing sent, nothing on the redrawn page', kept.pref === 'complete' && kept.theme === undefined && !/theme/.test(win.fetched.at(-1).init.body) && html() === null, { kept, html: html() })
}
{
  // a host that never answers does not hold the switch
  const { win } = makeWin({ fetchImpl: () => new Promise(() => {}) })
  t.bootMode(win)
  let reloaded = 0
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => { reloaded += 1 } })
  const p = seam.set('simple')
  await tick()
  check('with a host that stays silent nothing happens before 1.5 s', reloaded === 0)
  await fire(1500); await p
  check('then the switch goes on (the page\'s copy already keeps the choice)', reloaded === 1)
}
{
  // a window that refuses storage and fetch still answers
  const { win } = makeWin({ fetchImpl: () => { throw new Error('offline') } })
  win.localStorage = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
  t.bootMode(win)
  let reloaded = 0
  const seam = t.buildModeSeam(win, { shellMode: () => { throw new Error('no shell') }, reload: () => { reloaded += 1 } })
  const p = seam.set('simple')
  await tick(); await fire(1500)
  check('no storage, no fetch, no shell: it still answers and reloads, never throws', await p === true && reloaded === 1)
  check('openSheet is false when nothing opens it, and never throws', seam.openSheet() === false)
}

console.log('the words')
{
  check('the words follow the page\'s language, and the one word is « Theme »', t.modeText('title') === 'Theme' && tFr.modeText('title') === 'Thème' && t.modeText('simpleSub') === 'Simple: short menu, no thinking shown.' && tFr.modeText('completeSub') === 'Complet : menu complet, toutes les étapes.' && t.modeText('sheetTitle') === 'Theme: Simple or Complete' && tFr.modeText('sheetTitle') === 'Thème : Simple ou Complet' && tFr.modeText('all') === 'Tous les thèmes' && !/affichage|display/i.test(['title', 'note', 'refused', 'advice', 'all'].map((k) => t.modeText(k) + tFr.modeText(k)).join(' ')))
}

console.log('the sheet « Theme » without the Theme plugin')
{
  const { win, doc } = makeWin()
  t.bootMode(win)
  let reloaded = 0; let themed = 0
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => { reloaded += 1 } })
  const sheet = t.buildModeSheet(doc, win, seam, () => { themed += 1 })
  check('closed at first', sheet.isOpen() === false && doc.body.children.length === 0)
  check('open() draws a dialog in the page', sheet.open() === true && sheet.isOpen() === true && doc.body.querySelector('[role="dialog"]') !== null)
  const dialog = doc.body.querySelector('[role="dialog"]')
  check('it is modal and named by its title', dialog.attrs['aria-modal'] === 'true' && dialog.attrs['aria-labelledby'] === 'kbmob-mode-title' && dialog.querySelector('h2').textContent === 'Theme: Simple or Complete')
  const radios = dialog.querySelectorAll('[role="radio"]')
  check('two presets with no Theme list, the one on screen checked and focused', radios.length === 2 && radios.map((r) => r.attrs['aria-checked']).join() === 'false,true' && doc.activeElement === radios[1])
  check('only the checked one is in the tab order', radios.map((r) => r.tabIndex).join() === '-1,0')
  check('they are named Assistant and Work, and there is no Auto', /Assistant/.test(radios[0].textContent) && /Work/.test(radios[1].textContent) && !/Auto/.test(dialog.textContent), dialog.textContent)
  check('open() twice does not draw twice', sheet.open() === true && doc.body.querySelectorAll('[role="dialog"]').length === 1)
  check('the note says nothing is lost', /Switching theme loses nothing/.test(dialog.textContent))
  check('Escape closes it and the key goes no further', doc.key('Escape') === true && sheet.isOpen() === false && doc.body.children.length === 0)
  check('and the listener is gone with it', doc.listeners.filter((l) => l.ev === 'keydown').length === 0)
  sheet.open()
  const d2 = doc.body.querySelector('[role="dialog"]')
  d2.querySelectorAll('[role="radio"]')[0].focus()
  doc.key('ArrowDown')
  check('the arrows move the focus along the radios', doc.activeElement === d2.querySelectorAll('[role="radio"]')[1])
  doc.key('ArrowUp'); doc.key('ArrowUp')
  check('and wrap around', doc.activeElement === d2.querySelectorAll('[role="radio"]')[1])
  d2.querySelectorAll('[role="radio"]')[1].click()
  await tick(); await fire(1500); await tick()
  check('choosing the preset on screen keeps it and closes, with no reload', sheet.isOpen() === false && reloaded === 0)
  const posted = win.fetched.length
  sheet.open()
  const d3 = doc.body.querySelector('[role="dialog"]')
  d3.querySelectorAll('[role="radio"]')[0].click()
  await tick()
  check('choosing another asks the seam, and the sheet shows it is working', win.fetched.length === posted + 1 && d3.querySelectorAll('[role="radio"]').every((r) => r.disabled) && /Reloading/.test(d3.textContent))
  await fire(1500)
  check('and the page reloads (no shell here)', reloaded === 1)
  sheet.close()
  sheet.open()
  doc.body.querySelector('[data-act="mode-theme"]').click()
  check('« All themes » closes the sheet and opens the page', themed === 1 && sheet.isOpen() === false)
  check('the scrim closes it too', (() => { sheet.open(); const scrim = doc.body.querySelector('.kbmob-modescrim'); scrim.click(); return sheet.isOpen() === false })())
}

console.log('the sheet with the Theme\'s three presets, on a page chosen as Creator')
{
  const { win, doc } = makeWin({ stored: { v: 1, pref: 'creator', at: 5 } })
  t.bootMode(win)
  const before = winT.__KB_THEME_LOCKED__
  winT.__KB_THEME_LOCKED__ = { display: () => [{ mode: 'simple', name: 'Assistant' }, { mode: 'complete', name: 'Cowork' }, { mode: 'creator', name: 'Creator' }, { mode: 'turbo', name: 'No' }] }
  let reloaded = 0
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => { reloaded += 1 } })
  const sheet = t.buildModeSheet(doc, win, seam, null)
  sheet.open()
  const radios = doc.body.querySelector('[role="dialog"]').querySelectorAll('[role="radio"]')
  check('Assistant, Cowork, Creator, in that order, and only Creator is checked (not Assistant, whose mode it shares); a word this build does not know is not offered', radios.length === 3 && radios.map((r) => r.attrs['data-act']).join() === 'mode-simple,mode-complete,mode-creator' && radios.map((r) => r.attrs['aria-checked']).join() === 'false,false,true', radios.map((r) => r.attrs['data-act']))
  check('its line says what it adds', /Simple: short menu, with Creations\./.test(radios[2].textContent), radios[2].textContent)
  radios[2].click()
  await tick(); await fire(1500); await tick()
  check('a tap on the preset on screen closes with no reload', sheet.isOpen() === false && reloaded === 0)
  sheet.open()
  doc.body.querySelector('[data-act="mode-simple"]').click()
  await tick(); await fire(1500); await tick()
  check('a tap on Assistant reloads the page', reloaded === 1)
  sheet.close()
  winT.__KB_THEME_LOCKED__ = before
}

console.log('the palette commands')
{
  const { win, doc } = makeWin()
  t.bootMode(win)
  const asked = []
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => {} })
  const fake = Object.freeze({ ...seam, set: (v) => { asked.push(v); return Promise.resolve(true) } })
  const sheet = t.buildModeSheet(doc, win, seam, null)
  const cmds = t.buildModeCommands(fake, sheet, win)
  check('five commands: the sheet, one per preset, and Coding', cmds.map((c) => c.id).join() === 'display-open,display-simple,display-complete,display-creator,display-coding', cmds.map((c) => c.id))
  check('each has a label, keywords that find it by « mode » or « display », a hint and a run', cmds.every((c) => typeof c.label() === 'string' && c.label() !== '' && c.keywords.includes('mode') && c.keywords.includes('display') && typeof c.hint() === 'string' && typeof c.run === 'function'))
  check('the labels read as the sheet does, and say Simple or Complete', cmds.map((c) => c.label()).join('|') === 'Theme…|Theme: Assistant · Simple|Theme: Work · Complete|Theme: Creator · Simple|Theme: Coding · Simple', cmds.map((c) => c.label()))
  check('« theme » finds them, and « thème » with it (the search folds accents)', cmds.every((c) => c.keywords.includes('theme')))
  cmds[1].run(); cmds[2].run(); cmds[3].run()
  check('a choice\'s command sets that choice', asked.join() === 'simple,complete,creator', asked)
  cmds[0].run()
  check('the first opens the sheet', sheet.isOpen() === true)
  sheet.close()
  check('the registry is the array the search reads: the layout pushes into it and takes its own out again', /window\.__KB_COMMANDS__ = \[\]/.test(SOURCE) && /registry\.splice\(i, 1\)/.test(SOURCE) && /commands\.forEach\(\(c\) => registry\.push\(c\)\)/.test(SOURCE))
}

console.log('the sheet and the palette with the Theme plugin')
{
  const { win, doc } = makeWin({ stored: { v: 1, pref: 'simple', at: 5, theme: 'droit' } })
  t.bootMode(win)
  let reloaded = 0
  const seam = t.buildModeSeam(win, { shellMode: () => false, reload: () => { reloaded += 1 } })
  const subs = new Set()
  const used = []
  let on = 'droit'; let answer = { ok: true, field: true }; let busy = false; let release = null
  const NAMES = { assistant: 'Assistant', cowork: 'Cowork', creator: 'Creator', edu: 'Student', droit: 'Law' }
  win.__KB_THEMES__ = {
    v: 1,
    list: () => Object.keys(NAMES).map((id) => ({ id, kind: id === 'edu' || id === 'droit' ? 'trade' : 'general', name: NAMES[id] })),
    active: () => ({ id: on, kind: on === 'droit' ? 'trade' : 'general', name: NAMES[on], fullHome: false }),
    use: (id) => { used.push(id); busy = true; subs.forEach((f) => f()); return new Promise((res) => { release = () => { busy = false; if (answer.ok) on = id; subs.forEach((f) => f()); res(answer) } }) },
    busy: () => busy,
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn) } }
  }
  const sheet = t.buildModeSheet(doc, win, seam, null)
  // a Theme plugin that names its layouts (owner, 2026-12-18): those three, and Creator or a trade only while it is worn
  {
    const named = win.__KB_THEMES__
    const L = { assistant: 'Assistant', cowork: 'Work', creator: 'Creator', dev: 'Coding', droit: 'Law' }
    win.__KB_THEMES__ = { ...named, list: () => Object.keys(L).map((id) => ({ id, kind: id === 'dev' || id === 'droit' ? 'trade' : 'general', name: L[id], layout: ['assistant', 'cowork', 'dev'].includes(id) })) }
    const acts = () => { sheet.open(); const r = doc.body.querySelector('[role="dialog"]').querySelectorAll('[role="radio"]').map((x) => x.attrs['data-act']).join(); sheet.close(); return r }
    on = 'assistant'
    check('Assistant, Work, Coding: the three layouts, and no Creator', acts() === 'mode-simple,mode-complete,theme-dev', acts())
    on = 'creator'
    check('Creator is still shown to the person who wears it', acts() === 'mode-simple,mode-complete,mode-creator,theme-dev', acts())
    on = 'droit'
    win.__KB_THEMES__ = named
  }
  sheet.open()
  const radios = () => doc.body.querySelector('[role="dialog"]').querySelectorAll('[role="radio"]')
  check('the three general themes and the trade being worn, which is the checked one', radios().map((r) => r.attrs['data-act']).join() === 'mode-simple,mode-complete,mode-creator,theme-droit' && radios().map((r) => r.attrs['aria-checked']).join() === 'false,false,false,true' && /Law/.test(radios()[3].textContent), radios().map((r) => r.attrs['data-act'] + ' ' + r.attrs['aria-checked']))
  check('the other trades are left to the page of all themes', !/Student/.test(doc.body.textContent))
  radios()[3].click(); await tick()
  check('a tap on the theme on closes the sheet and asks nothing', sheet.isOpen() === false && used.length === 0)
  sheet.open(); radios()[1].click(); await tick()
  check('a choice goes to the Theme plugin, never to the display alone, and the sheet waits', used.join() === 'cowork' && win.fetched.length === 0 && sheet.isOpen() === true && radios().every((r) => r.disabled))
  release(); await tick()
  check('done: the sheet closes', sheet.isOpen() === false)
  answer = { ok: false }
  sheet.open(); radios()[0].click(); await tick(); release(); await tick()
  check('a refusal is said and the sheet stays, ready for another try', sheet.isOpen() === true && /The theme did not change\. Try again\./.test(doc.body.textContent) && radios().every((r) => !r.disabled))
  sheet.close(); sheet.open()
  check('opened again, it says its usual line', /Switching theme loses nothing/.test(doc.body.textContent))
  answer = { ok: true, field: false }
  radios()[0].click(); await tick(); release(); await tick()
  check('advice that did not change is said too', sheet.isOpen() === true && /Kaby’s advice did not change\./.test(doc.body.textContent))
  sheet.close()
  check('closing lets go of both listeners', subs.size === 0)
  const cmds = t.buildModeCommands(seam, sheet, win)
  used.length = 0; answer = { ok: true }
  cmds[3].run(); if (release !== null) release()
  check('a palette command takes the theme, and the first one names what is on', used.join() === 'creator' && /Currently: Creator/.test(cmds[0].hint()), { used, hint: cmds[0].hint() })
  win.__KB_THEMES__ = { v: 1, list: () => { throw new Error('gone') }, active: () => { throw new Error('gone') }, use: () => Promise.resolve({ ok: false }) }
  sheet.open()
  check('a plugin that does not answer leaves the displays', radios().length === 2 && sheet.isOpen() === true)
  sheet.close()
  check('nothing was reloaded here', reloaded === 0)
}

console.log('the shell\'s side')
{
  // no door at all: false (the page reloads itself)
  winT.__KB_APP__ = undefined
  check('with no shell door the request is false', t.shellModeRequest('simple') === false)
  const got = []
  winT.__KB_APP__ = { requestMode: (m) => { got.push(m); return true } }
  check('the Kaby bridge\'s door is used when it is there', t.shellModeRequest('advanced') === true && got.join() === 'advanced')
  winT.__KB_APP__ = { requestMode: () => { throw new Error('bridge') } }
  check('a door that throws is a « no »', t.shellModeRequest('simple') === false)
  winT.__KB_APP__ = undefined
}

console.log('the source')
{
  check('the wiring: mounted by the layout\'s effect, the bridge forwards the request, and no segment is drawn in the drawer (the account menu\'s row holds the choice)', /undo\.push\(mountMode\(\)\)/.test(SOURCE) && /requestMode: \(m\) => bridge\.setMode\(m\)/.test(SOURCE) && !/buildModeSegment|mode-segment/.test(SOURCE))
  check('the old « Need more? » button goes through the seam first', /seam\.set\('complete'\)/.test(SOURCE))
  check('and the full app\'s « Simple mode » card too', /seam\.set\('simple'\)/.test(SOURCE))
  check('the seam is published as window.__KB_MODE__ and removed with the layout', /window\.__KB_MODE__ = seam/.test(SOURCE) && /delete window\.__KB_MODE__/.test(SOURCE))
  check('no hex colour in the block (the sheet\'s rules arrive from the host, with system fallbacks)', !/#[0-9a-fA-F]{3,8}\b/.test((SOURCE.match(/\/\/ <kb-mode>[\s\S]*?\/\/ <\/kb-mode>/) || [''])[0]))
}

globalThis.setTimeout = realSetTimeout
console.log(failed === 0 ? '\nall passed' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)

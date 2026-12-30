#!/usr/bin/env node
// The « Update available » notice on a CLOUD COMPUTER (owner, 2026-11-21: « the notice says the computer is not up to date, but not how to update it, nor a simple way for someone who is
// not a developer »). On a cloud computer the software is the image: the registry's engine and suite say nothing there, a terminal command has no place, and the update is ONE button that
// asks the platform to move the machine onto the newest version. Also the same notice on any hosted instance: it never hands over a terminal command.
//
// The same file pins the dialog of a laptop for someone who is not a developer (owner, 2026-12-03, on the dialog that showed « git pull »): ONE button
// « Update and restart », a progress bar, the page that comes back by itself; and the developer's commands folded away.
//
// The REAL client.js runs against a tiny DOM and a tiny React stand-in; the dialog is rendered and read.   node test-computer-update.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')

// ── a tiny DOM: elements, classes, attributes, text, the few selectors the dialog uses ───────────────────────────
class El {
  constructor (tag) { this.tag = tag; this.className = ''; this.children = []; this.attrs = {}; this.listeners = {}; this.parent = null; this._text = ''; this.dataset = {}; this.style = {}; this.disabled = false; this.onclick = null }
  get textContent () { return this._text + this.children.map((c) => (c instanceof El ? c.textContent : c.data)).join('') }
  set textContent (v) { this._text = String(v); this.children = [] }
  appendChild (c) { if (c instanceof El) c.parent = this; this.children.push(c); return c }
  remove () { if (this.parent !== null) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null }
  setAttribute (k, v) { this.attrs[k] = String(v) }
  removeAttribute (k) { delete this.attrs[k] }
  addEventListener (t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn) }
  focus () {}
  click () { for (const fn of this.listeners.click || []) fn({}); if (typeof this.onclick === 'function') this.onclick({}) }
  classes () { return this.className.split(/\s+/).filter(Boolean) }
  matches (sel) {
    const m = /^([a-z0-9]*)((?:\.[\w-]+)*)(?:\[([\w-]+)="([^"]*)"\])?$/.exec(sel)
    if (m === null) return false
    if (m[1] !== '' && m[1] !== this.tag) return false
    for (const c of m[2].split('.').filter(Boolean)) if (!this.classes().includes(c)) return false
    if (m[3] !== undefined) { const v = m[3].startsWith('data-') ? this.attrs[m[3]] ?? this.dataset[m[3].slice(5)] : this.attrs[m[3]]; if (v !== m[4]) return false }
    return true
  }
  all (sel, out = []) { for (const c of this.children) if (c instanceof El) { if (c.matches(sel)) out.push(c); c.all(sel, out) } return out }
  querySelectorAll (sel) { return this.all(sel) }
  querySelector (sel) { return this.all(sel)[0] || null }
}
const body = new El('body')
const head = new El('head')
const doc = {
  body, head, activeElement: null,
  createElement: (t) => new El(t),
  createTextNode: (data) => ({ data }),
  querySelector: (sel) => body.querySelector(sel) || head.querySelector(sel),
  addEventListener () {}, removeEventListener () {}
}

let lang = 'en'
let definition
const stub = new Proxy({}, { get: (_t, k) => (k === 'Component' || k === 'PureComponent' ? class {} : k === 'useState' ? (v) => [v, () => {}] : k === 'useRef' ? (v) => ({ current: v }) : () => null) })
const win = { __ModuleLoader__: { load: (def) => { definition = def } }, __KB_LANG_RESOLVE__: () => lang, localStorage: { getItem: () => null, setItem: () => {} }, document: doc, dispatchEvent () {}, location: { reload () {} } }
new Function('window', 'document', SOURCE)(win, doc)
const T = definition.factory((nom) => { if (nom === 'react') return stub; throw new Error('no ' + nom) }).__test

const dialogue = (info) => { for (const e of body.querySelectorAll('.kbmu-scrim')) e.remove(); T.updDialog(info); return body.querySelector('.kbmu-scrim') }
const textOf = (el) => el.textContent
const mainButton = (el) => el.querySelector('.kbmu-b.main')

// What the host and the hub answer on a cloud computer today (the screenshot of 2026-11-21): the engine of the image is behind the registry's, the instance is a container.
const ENGINE = { kind: 'moteur', cible: '0.2.2-rc.5', installee: '0.2.2-alpha.2', requis: false, note: 'A newer engine version would re-enable the patches that are not applied.' }
const hosted = () => ({
  ok: true, checkedAt: 1,
  pack: { installee: '0.1.2', latest: '0.1.2', joignable: true, disponible: false, signe: false, applicable: false, heberge: true, git: false },
  moteur: { installee: '0.2.2-alpha.2', latest: '0.2.2-rc.5', cible: '0.2.2-rc.5' },
  pending: { ...ENGINE }
})
const ORD = { ok: true, applicable: true, supported: true, available: true, updating: false, target: 'a40ecd18' }

// ── the merge with the platform's answer ─────────────────────────────────────────────────────────────────────────
{
  const h = hosted()
  assert.equal(T.fusionnerOrdinateur(h, null), h, 'no answer: the host\'s own is untouched')
  assert.equal(T.fusionnerOrdinateur(h, { ok: true, applicable: false }), h, 'not a cloud computer: untouched')
  assert.equal(T.fusionnerOrdinateur(null, ORD), null)
  const a = T.fusionnerOrdinateur(h, ORD)
  assert.deepEqual(a.pending, { kind: 'ordinateur', cible: 'ordinateur-a40ecd18', installee: '', requis: false, note: '' })
  assert.deepEqual(a.ordinateur, { available: true, updating: false, supported: true, error: null })
  assert.equal(a.pack, h.pack, 'the rest of the answer is kept')
  const b = T.fusionnerOrdinateur(h, { ...ORD, available: false })
  assert.equal(b.pending, null, 'the registry\'s engine is never announced on a cloud computer: nothing newer on the platform, nothing to say')
  const c = T.fusionnerOrdinateur(h, { ...ORD, supported: false })
  assert.equal(c.pending, null, 'a platform that cannot move this machine offers nothing')
  const d = T.fusionnerOrdinateur(h, { ok: true, applicable: true, supported: false, available: false, updating: false, error: 'not_connected' })
  assert.equal(d.pending, null); assert.equal(d.ordinateur.error, 'not_connected')
  assert.equal(T.fusionnerOrdinateur(h, { ...ORD, target: null }).pending.cible, 'ordinateur-latest')
  ok('on a cloud computer the platform\'s answer replaces the registry\'s: announced only when a newer version is ready')
}

// ── the way an update is chosen ──────────────────────────────────────────────────────────────────────────────────
{
  assert.equal(T.modeMiseAJour(T.fusionnerOrdinateur(hosted(), ORD)), 'ordinateur')
  assert.equal(T.modeMiseAJour(hosted()), 'heberge', 'a hosted instance with a stale ENGINE is rebuilt too: it used to fall through to « in a terminal, from the repository »')
  const local = hosted(); local.pack.heberge = false; local.pack.git = true
  assert.equal(T.modeMiseAJour(local), 'moteur', 'a laptop keeps its own ways')
  ok('a hosted instance is « rebuilt », a cloud computer is « moved », a laptop is unchanged')
}

// ── the dialog, rendered ─────────────────────────────────────────────────────────────────────────────────────────
for (const [l, words] of [['en', { title: /Update available/, button: 'Update my cloud computer', kept: /files and settings are kept/ }], ['fr', { title: /Mise à jour disponible/, button: 'Mettre à jour mon ordinateur cloud', kept: /fichiers et réglages sont gardés/ }]]) {
  lang = l
  const d = dialogue(T.fusionnerOrdinateur(hosted(), ORD))
  const txt = textOf(d)
  assert.match(txt, words.title)
  assert.equal(mainButton(d).textContent, words.button, 'one button, in plain words (' + l + ')')
  assert.equal(mainButton(d).attrs['data-kb'], 'upd-go')
  assert.match(txt, words.kept)
  assert.equal(d.querySelectorAll('.kbmu-cmd').length, 0, 'no command to copy')
  assert.ok(!/terminal|node scripts|dsh-lifecycle|git pull|repository|dépôt|0\.2\.2/.test(txt), 'no terminal, no repository, no engine version: ' + txt)
}
ok('a cloud computer with a newer version ready: one button, what is kept, nothing to type — in both languages')

{
  lang = 'en'
  const d = dialogue(T.fusionnerOrdinateur(hosted(), { ...ORD, available: false }))
  const txt = textOf(d)
  assert.match(txt, /You are up to date/)
  assert.match(txt, /Your cloud computer/)
  assert.equal(d.querySelector('.kbmu-b.main').textContent, 'Close', 'nothing to apply: only « Close »')
  assert.ok(!/rc\.5|alpha|Engine/.test(txt), 'the registry\'s engine is not shown on a cloud computer: ' + txt)
  ok('a cloud computer already on the newest version says « up to date » and does not compare its engine with the registry')
}

{
  // The notice a hosted instance that is NOT a cloud computer got in the screenshot: the terminal command is gone.
  for (const l of ['en', 'fr']) {
    lang = l
    const d = dialogue(hosted())
    const txt = textOf(d)
    assert.equal(d.querySelectorAll('.kbmu-cmd').length, 0, 'no command to copy on a hosted instance')
    assert.ok(!/terminal|node scripts|dsh-lifecycle|git pull/.test(txt), 'no terminal vocabulary: ' + txt)
    assert.match(txt, l === 'en' ? /rebuilt|Redeploy/ : /reconstruit|Redéploie/)
  }
  ok('a hosted instance is told to redeploy it, never to type a command')
}

// ── the click: ask, follow the restart, reload ───────────────────────────────────────────────────────────────────
{
  const mk = () => ({ disabled: false, textContent: '' })
  const answers = (list) => { const calls = []; return { calls, appel: async (url, o) => { calls.push([url, o && o.method || 'GET']); const a = list.shift(); if (a instanceof Error) throw a; return { ok: a.status === undefined || a.status < 300, status: a.status || 200, json: async () => a.body } } } }
  let clock = 0
  const dep = (appel) => ({ appel, pause: async (ms) => { clock += ms }, maintenant: () => clock, recharger: () => { dep.reloaded = true } })

  // happy path: accepted, still moving, the machine goes away, comes back on the new version, the page reloads
  let a = answers([{ body: { ok: true, started: true } }, { body: { ok: true, applicable: true, available: true, updating: true } }, new Error('down'), new Error('down'), { body: { ok: true, applicable: true, available: false, updating: false } }])
  let btn = mk(); let st = mk(); let fini = 0; dep.reloaded = false
  lang = 'en'
  assert.equal(await T.updOrdinateurRun(btn, st, () => { fini += 1 }, dep(a.appel)), true)
  assert.deepEqual(a.calls[0], ['/kybernos-cloud/computer/update/start', 'POST'])
  assert.equal(a.calls.length, 5)
  assert.match(st.textContent, /^✓ Your cloud computer is up to date/)
  assert.equal(fini, 1); assert.equal(dep.reloaded, true, 'the page reloads by itself')
  ok('the click asks the platform, waits through the restart and reloads the page when the machine is back')

  // a refusal is words, the button is given back
  for (const [code, re] of [['up_to_date', /already up to date/], ['update_running', /already running/], ['not_connected', /sign in again/], ['whatever', /could not start/]]) {
    a = answers([{ body: { ok: false, error: code } }]); btn = mk(); st = mk()
    assert.equal(await T.updOrdinateurRun(btn, st, () => {}, dep(a.appel)), false)
    assert.match(st.textContent, re); assert.equal(btn.disabled, false)
    assert.ok(!st.textContent.includes(code), 'a code is never shown')
  }
  a = answers([new Error('network')]); btn = mk(); st = mk()
  assert.equal(await T.updOrdinateurRun(btn, st, () => {}, dep(a.appel)), false); assert.equal(btn.disabled, false)
  ok('a refusal is said in plain words and the button comes back; a code is never shown')

  // the move did not happen: the platform answers, nothing moves, a newer version is still ready
  a = answers([{ body: { ok: true, started: true } }, { body: { ok: true, applicable: true, available: true, updating: false } }]); btn = mk(); st = mk(); dep.reloaded = false
  assert.equal(await T.updOrdinateurRun(btn, st, () => {}, dep(a.appel)), false)
  assert.match(st.textContent, /did not complete and nothing changed/); assert.equal(btn.disabled, false); assert.equal(dep.reloaded, false)
  // gone for ten minutes: the person is told
  clock = 0
  a = answers([{ body: { ok: true, started: true } }, ...Array.from({ length: 300 }, () => new Error('down'))]); btn = mk(); st = mk()
  assert.equal(await T.updOrdinateurRun(btn, st, () => {}, dep(a.appel)), false)
  assert.match(st.textContent, /did not complete/)
  ok('a move that did not happen, or a machine that never comes back, is told and can be tried again')

  // reading the platform's answer
  assert.equal(await T.ordinateurFetch(async () => ({ ok: false })), null)
  assert.equal(await T.ordinateurFetch(async () => { throw new Error('x') }), null)
  assert.equal(await T.ordinateurFetch(async () => ({ ok: true, json: async () => ({ ok: false }) })), null)
  assert.deepEqual(await T.ordinateurFetch(async () => ({ ok: true, json: async () => ORD })), ORD)
  ok('a missing cloud plugin or an unusable answer leaves the notice as the host made it')
}

// ── one button, for a person who is not a developer ──────────────────────────────────────────────────────────────
// Owner, 2026-12-03, on the dialog that listed « git pull » and « node scripts/dsh-lifecycle.mjs upgrade »: « make it simple for a non-developer: one button, like Restart ».
// The Suite already installs and restarts from here when it can (mode « suite »); this pins what the person sees and does, and that a developer's checkout no longer
// puts its commands first.
{
  const hote = { ok: true, checkedAt: 'T', pack: { installee: '0.1.2', latest: '0.1.2', disponible: false, joignable: true, depot: 'https://github.com/kybernos-app/kybernos-plugins', git: false }, moteur: { installee: '0.2.3-alpha.3', latest: '0.2.3-alpha.3' }, pending: null }
  const signee = (o) => ({ cle: true, evaluation: 'ok', suite: '0.1.3', plusRecent: true, miseAJour: { possible: true, raison: null }, hebergement: { heberge: false, raison: null }, ...o })
  const suite = T.fusionnerSigne(hote, signee({}))
  const git = T.fusionnerSigne({ ...hote, pack: { ...hote.pack, git: true } }, signee({ miseAJour: { possible: false, raison: 'development-checkout' } }))
  const archive = { ...suite, pack: { ...suite.pack, applicable: false } }
  assert.equal(T.modeMiseAJour(suite), 'suite'); assert.equal(T.modeMiseAJour(git), 'git'); assert.equal(T.modeMiseAJour(archive), 'archive')

  for (const [l, go, plain] of [['en', 'Update and restart', /restarts by itself/], ['fr', 'Mettre à jour et redémarrer', /redémarre tout seul/]]) {
    lang = l
    const d = dialogue(suite)
    const txt = textOf(d)
    assert.equal(mainButton(d).textContent, go, 'the one button says what it does (' + l + ')')
    assert.equal(mainButton(d).attrs['data-kb'], 'upd-go')
    assert.equal(d.querySelectorAll('.kbmu-steps').length, 0, 'no numbered steps')
    assert.equal(d.querySelectorAll('.kbmu-cmd').length, 0, 'no command to copy')
    assert.ok(!/terminal|node scripts|dsh-lifecycle|git pull/.test(txt), 'no developer vocabulary: ' + txt)
    assert.match(txt, plain)
    const bar = d.querySelector('.kbmu-bar')
    assert.ok(bar !== null && bar.tag === 'progress', 'a progress bar (the native element: its role and value come with it)')
    assert.equal(bar.attrs.value, '0'); assert.equal(bar.attrs.max, '100'); assert.ok('hidden' in bar.attrs, 'hidden until the click')
  }
  ok('a laptop the Suite can update: one button « Update and restart », a progress bar, nothing to type — in both languages')

  // The button itself, clicked: it reaches the hub with the explicit confirmation (a live page caught `barreMaj` out of scope here: the render was fine, the click threw).
  {
    const vus = []
    const avant = globalThis.fetch
    globalThis.fetch = async (u, o) => { vus.push([String(u), (o && o.method) || 'GET', o && o.body ? JSON.parse(o.body) : null]); return { status: 409, ok: false, json: async () => ({ ok: false, error: 'busy' }) } }
    try {
      lang = 'en'
      const d = dialogue(suite)
      const go = mainButton(d)
      go.click()
      await new Promise((r) => setTimeout(r, 20))
      assert.deepEqual(vus[0], ['/kybernos-hub/update', 'POST', { confirm: true }])
      assert.match(textOf(d.querySelector('[data-kb="upd-status"]')), /could not start \(busy\)/)
      assert.equal(go.disabled, false, 'given back')
      assert.equal(go.textContent, 'Update and restart', 'with its own words')
    } finally { globalThis.fetch = avant }
    ok('the button of the dialog, clicked, reaches the hub with the explicit confirmation and says when it could not start')
  }

  // A developer's checkout is updated with git: its commands stay, folded, and the page no longer sends it to a download page.
  for (const [l, plain, dev] of [['en', /development checkout/i, 'For developers'], ['fr', /développement/i, 'Pour les développeurs']]) {
    lang = l
    const d = dialogue(git)
    const folded = d.querySelector('details.kbmu-dev')
    assert.ok(folded !== null, 'the commands are folded')
    assert.match(textOf(folded), new RegExp(dev))
    assert.equal(d.querySelectorAll('.kbmu-steps').length, 0, 'no numbered steps')
    assert.equal(folded.querySelectorAll('.kbmu-cmd').length, 2, 'git pull and the robot, both kept')
    assert.equal(d.querySelectorAll('.kbmu-cmd').length, 2, 'and nowhere else')
    const visible = textOf(d).replace(textOf(folded), '')
    assert.ok(!/git pull|dsh-lifecycle/.test(visible), 'nothing to type on show: ' + visible)
    assert.match(visible, plain)
    assert.equal(d.querySelector('a'), null, 'no download link for a checkout')
    assert.equal(mainButton(d).textContent, l === 'en' ? 'Close' : 'Fermer')
  }
  ok('a development checkout: one sentence on how it is updated, its commands folded under « For developers », only « Close »')

  lang = 'en'
  const da = dialogue(archive)
  assert.equal(da.querySelectorAll('.kbmu-steps').length, 1); assert.match(textOf(da), /\.\/kybernos-update/)
  ok('an unpacked archive the Suite cannot update from here keeps its steps (unchanged)')

  // the signal the menu reads: the way this install is updated
  T.updPublish(suite); assert.equal(win.__kbUpdate.mode, 'suite'); assert.equal(win.__kbUpdate.version, '0.1.3')
  T.updPublish(git); assert.equal(win.__kbUpdate.mode, 'git')
  T.updPublish(T.fusionnerOrdinateur(hosted(), ORD)); assert.equal(win.__kbUpdate.mode, 'ordinateur')
  T.updPublish(hote); assert.equal(win.__kbUpdate, null, 'nothing pending: no signal')
  ok('the signal for the menu says how this install is updated (suite, git, ordinateur…), and is null when there is nothing to do')

  // the bar
  assert.deepEqual(['telechargement', 'extraction', 'installation', 'relance', 'termine', 'echec', 'idle'].map((e) => T.progressMaj({ etat: e })), [20, 45, 70, 100, 100, 0, 0])
  assert.equal(T.progressMaj(null), 0); assert.equal(T.progressMaj({ etat: 'unknown' }), 0)
  ok('the bar fills with the real steps (download, extract, install, restart) and never invents one')
}

// ── the click, step by step: ask, follow, restart, come back ─────────────────────────────────────────────────────
{
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
  const mk = () => { const e = new El('p'); return e }
  const bar = () => new El('progress')
  // `status` is a queue (an Error = the app is down); the other routes answer by name.
  const world = (status, others = {}) => {
    const calls = []
    return {
      calls,
      appel: async (url, o) => {
        calls.push([url, (o && o.method) || 'GET', o && o.body ? JSON.parse(o.body) : null])
        if (url === '/kybernos-hub/update/status') { const a = status.shift(); if (a instanceof Error) throw a; return reply(200, a) }
        const r = others[url]
        if (r instanceof Error) throw r
        return r || reply(404, {})
      }
    }
  }
  let clock = 0
  const seen = []
  const dep = (w, barre) => ({ appel: w.appel, barre, pause: async (ms) => { clock += ms; seen.push(barre.attrs.value) }, maintenant: () => clock, recharger: () => { dep.reloaded = (dep.reloaded || 0) + 1 } })
  lang = 'en'

  // happy path: started, three steps, installed, restart accepted, the app goes away, comes back with a fresh answer, the page reloads
  let w = world([{ ok: true, etat: 'telechargement' }, { ok: true, etat: 'extraction' }, { ok: true, etat: 'installation' }, { ok: true, etat: 'termine', version: '0.1.3', relanceRequise: true }, new Error('down'), { ok: true, etat: 'idle' }],
    { '/kybernos-hub/update': reply(202, { ok: true, etat: 'telechargement' }), '/kybernos-hub/relaunch': reply(200, { ok: true }) })
  let btn = mk(); let st = mk(); let fini = 0; let b = bar(); clock = 0; dep.reloaded = 0; seen.length = 0
  assert.equal(await T.updRun(btn, st, () => { fini += 1 }, undefined, dep(w, b)), true)
  assert.deepEqual(w.calls[0], ['/kybernos-hub/update', 'POST', { confirm: true }], 'the explicit confirmation goes with the click')
  assert.deepEqual(w.calls.filter((c) => c[0] === '/kybernos-hub/relaunch').map((c) => c[2]), [{ confirm: true }], 'one restart, confirmed')
  assert.ok(['20', '45', '70', '100'].every((v) => seen.includes(v)), 'the bar showed every step: ' + seen.join(','))
  assert.equal(fini, 1); assert.equal(dep.reloaded, 1, 'the page comes back by itself')
  assert.match(st.textContent, /restarting/i)
  ok('the click asks, follows the real steps on the bar, restarts, and reloads the page once the app is back')

  // the installer says no: words, the button is given back, nothing restarts, the bar empties
  w = world([{ ok: true, etat: 'extraction' }, { ok: true, etat: 'echec', erreur: 'checksum-mismatch' }], { '/kybernos-hub/update': reply(202, { ok: true }) })
  btn = mk(); st = mk(); b = bar(); dep.reloaded = 0
  assert.equal(await T.updRun(btn, st, () => {}, undefined, dep(w, b)), false)
  assert.match(st.textContent, /failed and nothing changed/); assert.equal(btn.disabled, false); assert.equal(b.attrs.value, '0')
  assert.equal(w.calls.filter((c) => c[0] === '/kybernos-hub/relaunch').length, 0); assert.equal(dep.reloaded, 0)
  // refused at the start
  w = world([], { '/kybernos-hub/update': reply(409, { ok: false, error: 'development-checkout' }) })
  btn = mk(); st = mk(); b = bar()
  assert.equal(await T.updRun(btn, st, () => {}, undefined, dep(w, b)), false)
  assert.match(st.textContent, /could not start/); assert.equal(btn.disabled, false)
  ok('a failed or refused update says so, gives the button back, and restarts nothing')

  // no relaunch tool on this machine: the dialog says what is left to do, and the page is not reloaded
  w = world([{ ok: true, etat: 'termine', version: '0.1.3' }], { '/kybernos-hub/update': reply(202, { ok: true }), '/kybernos-hub/relaunch': reply(500, { ok: false, error: 'relaunch-tool-missing' }) })
  btn = mk(); st = mk(); b = bar(); dep.reloaded = 0
  assert.equal(await T.updRun(btn, st, () => {}, undefined, dep(w, b)), false)
  assert.match(st.textContent, /Restart the app to finish/); assert.equal(dep.reloaded, 0)
  // restart accepted but the app never went down and still says « done »: after a minute and a half the person is told, the page is not reloaded in a loop
  clock = 0
  w = world(Array.from({ length: 80 }, () => ({ ok: true, etat: 'termine', version: '0.1.3' })), { '/kybernos-hub/update': reply(202, { ok: true }), '/kybernos-hub/relaunch': reply(200, { ok: true }) })
  btn = mk(); st = mk(); b = bar(); dep.reloaded = 0
  assert.equal(await T.updRun(btn, st, () => {}, undefined, dep(w, b)), false)
  assert.match(st.textContent, /Restart the app to finish/); assert.equal(dep.reloaded, 0)
  ok('no restart tool, or a restart that never happens: the dialog says what is left, and the page is never reloaded for nothing')

  // the engine fix goes through its own route, with the version, and restarts the same way
  w = world([{ ok: true, etat: 'termine', version: '0.2.2', moteur: true }, { ok: true, etat: 'idle' }], { '/kybernos-hub/engine': reply(202, { ok: true }), '/kybernos-hub/relaunch': reply(200, { ok: true }) })
  btn = mk(); st = mk(); b = bar(); dep.reloaded = 0
  assert.equal(await T.updRun(btn, st, () => {}, '0.2.2', dep(w, b)), true)
  assert.deepEqual(w.calls[0], ['/kybernos-hub/engine', 'POST', { confirm: true, version: '0.2.2' }])
  ok('the engine fix keeps its own route and the same restart')
}

// ── the owner's own copy: a PROMOTED install gets its button too ─────────────────────────────────────────────────
// A promoted copy is a git working tree under ~/.kybernos-stable/versions/: the Suite's signed archive refuses it (on purpose) and its dialog used to list `git pull`. What it needs is
// `stable.mjs promote`, which the host starts from the page (stable-update.mjs). The announcement is then about dev, not about a published release it can never install.
{
  const hote = { ok: true, checkedAt: 'T', pack: { installee: '0.1.2', latest: '0.1.3', disponible: true, joignable: true, depot: 'https://github.com/kybernos-app/kybernos-plugins', git: true }, moteur: { installee: '0.2.3-alpha.3', latest: '0.2.3-alpha.3' },
    pending: { kind: 'kybernos', cible: '0.1.3', installee: '0.1.2', requis: false, note: '' } }
  const stable = { ok: true, promoted: true, courant: 'abc123abc123', dev: 'def456def456', retard: 7, nouveautes: ['fix(usage): a balance of zero draws no row', 'feat(maintenance): one button', 'c', 'd', 'e'], run: null }
  const promue = T.fusionnerPromue(hote, stable)

  assert.equal(T.fusionnerPromue(hote, null), hote, 'no answer: the host\'s own is untouched')
  assert.equal(T.fusionnerPromue(hote, { ok: true, promoted: false }), hote, 'not a promoted copy: untouched')
  assert.equal(T.fusionnerPromue(null, stable), null)
  assert.deepEqual(promue.pending, { kind: 'promue', cible: 'def456d', installee: 'abc123a', requis: false, note: '', retard: 7 }, 'announced against dev, short commits')
  assert.equal(promue.stable, stable); assert.equal(promue.pack, hote.pack, 'the rest is kept')
  assert.equal(T.fusionnerPromue(hote, { ...stable, retard: 0 }).pending, null, 'on the newest dev: the release the copy can never install is not announced either')
  const moteur = { ...hote, pending: { kind: 'moteur', cible: '0.2.4', installee: '0.2.3', requis: false, note: '' } }
  assert.equal(T.fusionnerPromue(moteur, stable).pending.kind, 'moteur', 'an engine fix is kept: it has its own button')
  assert.equal(T.modeMiseAJour(promue), 'promu')
  ok('on a promoted copy the notice is about dev (N changes waiting), not the published release; an engine fix is kept; nothing newer: nothing announced')

  for (const [l, go, note, nouveau, plus] of [['en', 'Update and restart', /Your data is kept/, /What.s new/, /and 2 more/], ['fr', 'Mettre à jour et redémarrer', /Tes données sont gardées/, /Les nouveautés/, /et 2 autres/]]) {
    lang = l
    const d = dialogue(promue)
    const txt = textOf(d)
    assert.equal(mainButton(d).textContent, go); assert.equal(mainButton(d).attrs['data-kb'], 'upd-go')
    assert.equal(d.querySelectorAll('.kbmu-steps').length, 0, 'no numbered steps')
    assert.ok(!/git pull|dsh-lifecycle|stable\.mjs/.test(txt), 'no developer vocabulary, not even folded')
    assert.match(txt, note); assert.match(txt, nouveau); assert.match(txt, plus, 'seven waiting, five shown')
    assert.match(txt, /abc123a\s+→\s+def456d/, 'where this copy is, and where dev is'); assert.match(txt, /7 (changes|changements)/)
    assert.equal(d.querySelector('.kbmu-new').querySelectorAll('li').length, 5); assert.match(textOf(d.querySelector('.kbmu-new')), /a balance of zero draws no row/)
    const bar = d.querySelector('.kbmu-bar'); assert.ok(bar !== null && bar.tag === 'progress' && 'hidden' in bar.attrs)
    assert.equal(d.querySelector('details.kbmu-dev'), null, 'no « For developers » box')
    assert.ok(d.querySelector('details.kbmu-whatsnew').querySelector('.kbmu-new') !== null, 'what is new and the versions are folded under « What\'s new »')
    assert.equal(d.querySelector('a'), null, 'no download page for a clone')
  }
  ok('a promoted copy\'s dialog: one button, one line, what is new and the versions folded, no command — in both languages')

  // The host counts the merges apart: two commits, one of them a merge, is one change, and nothing is « more » (owner, 2026-12-23).
  lang = 'en'
  const un = dialogue(T.fusionnerPromue(hote, { ...stable, retard: 2, nombre: 1, nouveautes: ['Embed native private conversations'] }))
  assert.match(textOf(un), /1 change is ready/); assert.doesNotMatch(textOf(un), / more/); assert.equal(un.querySelector('.kbmu-new').querySelectorAll('li').length, 1)
  ok('a merge is not announced as a hidden change')

  T.updPublish(promue); assert.equal(win.__kbUpdate.mode, 'promu'); assert.equal(win.__kbUpdate.version, 'def456d')
  T.updPublish(T.fusionnerPromue(hote, { ...stable, retard: 0 })); assert.equal(win.__kbUpdate, null)
  ok('the signal for the menu says « promu », and goes away once the copy is on the newest dev')

  // the click: start, follow through the restart, reload once the run says done
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
  const mk = () => new El('p')
  const monde = (suite, posts) => {
    const appels = []
    return { appels, appel: async (url, o) => {
      appels.push([url, (o && o.method) || 'GET', o && o.body ? JSON.parse(o.body) : null])
      if ((o && o.method) === 'POST') { const a = posts.shift(); if (a instanceof Error) throw a; return a }
      const a = suite.shift(); if (a instanceof Error) throw a; return reply(200, a)
    } }
  }
  let horloge = 0
  const vue = []
  const dep = (m, barre) => ({ appel: m.appel, barre, pause: async (ms) => { horloge += ms; if (barre !== null && barre !== undefined && vue.length < 99 && dep.suivre === true) vue.push(!('value' in barre.attrs) && !('hidden' in barre.attrs)) }, maintenant: () => horloge, recharger: () => { dep.rechargee = (dep.rechargee || 0) + 1 } })
  lang = 'en'
  const run = (state, extra) => ({ ok: true, promoted: true, retard: 7, run: { state, startedAt: 100, ...extra } })

  let m = monde([{ ok: true, promoted: true, retard: 7, run: { state: 'done', startedAt: 50 } }, run('running'), new Error('down'), new Error('down'), run('done', { why: null })], [reply(202, { ok: true, startedAt: 100 })])
  let btn = mk(); let st = mk(); let b = new El('progress'); let fini = 0; dep.rechargee = 0; horloge = 0; dep.suivre = true
  assert.equal(await T.updPromuRun(btn, st, () => { fini += 1 }, dep(m, b)), true)
  dep.suivre = false
  assert.deepEqual(m.appels[0], ['/kybernos-maintenance/stable', 'POST', { confirm: true }], 'the explicit confirmation goes with the click')
  assert.equal(dep.rechargee, 1, 'the page reloads once, when the run says done'); assert.equal(fini, 1)
  assert.ok(vue.length > 1 && vue.slice(0, -1).every(Boolean), 'the bar shows, with no value, all along the run: the steps of a promote are not known')
  assert.ok('hidden' in b.attrs, 'and goes away when the run is done, so no bar is left under the words')
  assert.match(st.textContent, /^✓/)
  ok('the click starts the run, ignores an older run\'s « done », waits through the restart, and reloads once the new run is done')

  // failures are words, the button comes back, nothing reloads
  for (const [corps, re] of [[run('failed', { why: 'busy' }), /Update blocked: some chats are running/], [run('failed', { why: 'failed' }), /did not complete and your app is as it was/], [run('failed', { why: 'interrupted' }), /did not complete/]]) {
    m = monde([corps], [reply(202, { ok: true, startedAt: 100 })]); btn = mk(); st = mk(); b = new El('progress'); dep.rechargee = 0; btn.textContent = 'Update and restart'
    assert.equal(await T.updPromuRun(btn, st, () => {}, dep(m, b)), false)
    assert.match(st.textContent, re); assert.equal(btn.disabled, false); assert.equal(btn.textContent, 'Update and restart', 'with its own words'); assert.equal(dep.rechargee, 0)
    assert.ok(!/busy|failed|interrupted|undefined/.test(st.textContent.replace(/did not complete|some chats are running/g, '')), 'a code is never shown')
  }
  m = monde([run('done', { why: 'restart-needed' })], [reply(202, { ok: true, startedAt: 100 })]); btn = mk(); st = mk(); b = new El('progress'); dep.rechargee = 0
  assert.equal(await T.updPromuRun(btn, st, () => {}, dep(m, b)), false)
  assert.match(st.textContent, /Restart the app to finish/); assert.equal(dep.rechargee, 0, 'installed but not restarted: nothing to reload'); assert.ok('hidden' in b.attrs)
  ok('a refusal because chats run, a failed or interrupted run, and a copy installed but not restarted, are each said in words; nothing reloads')

  // refusals at the start
  for (const [reponse, re] of [[reply(409, { ok: false, error: 'already-running' }), /already running/], [reply(409, { ok: false, error: 'up-to-date' }), /already up to date/], [reply(409, { ok: false, error: 'not-promoted' }), /cannot be updated from here/], [reply(500, { ok: false, error: 'launch-failed' }), /could not start/], [new Error('network'), /could not start/]]) {
    m = monde([], [reponse]); btn = mk(); st = mk(); b = new El('progress'); btn.textContent = 'Update and restart'
    assert.equal(await T.updPromuRun(btn, st, () => {}, dep(m, b)), false)
    assert.match(st.textContent, re); assert.equal(btn.disabled, false); assert.equal(btn.textContent, 'Update and restart'); assert.equal(m.appels.length, 1, 'nothing is polled after a refusal')
  }
  // a running chat refuses it before anything starts: the dialog says it is blocked, names the chat, and frames it so it is seen
  for (const [corps, re] of [
    [{ ok: false, error: 'busy', chats: ['Read only: list the'], count: 1 }, /^Update blocked: a chat is running: « Read only: list the »\. Your app never restarts in the middle of a chat\. Wait for it to finish or stop it, then try again\.$/],
    [{ ok: false, error: 'busy', chats: ['A', 'B', 'C'], count: 5 }, /^Update blocked: 5 chats are running: « A », « B », « C » and 2 more\./],
    [{ ok: false, error: 'busy', chats: [''], count: 1 }, /^Update blocked: a chat is running\. /],
    [{ ok: false, error: 'busy-unknown' }, /^Update blocked: there is no telling whether a chat is running/]
  ]) {
    m = monde([], [reply(409, corps)]); btn = mk(); st = mk(); b = new El('progress'); btn.textContent = 'Update and restart'
    assert.equal(await T.updPromuRun(btn, st, () => {}, dep(m, b)), false)
    assert.match(st.textContent, re); assert.equal(st.attrs['data-tone'], 'warn', 'framed as a refusal'); assert.equal(btn.disabled, false); assert.equal(m.appels.length, 1)
  }
  lang = 'fr'
  m = monde([], [reply(409, { ok: false, error: 'busy', chats: ['Lecture seule : liste les'], count: 1 })]); btn = mk(); st = mk(); b = new El('progress')
  await T.updPromuRun(btn, st, () => {}, dep(m, b))
  assert.match(st.textContent, /^Mise à jour bloquée : une conversation est en cours : « Lecture seule : liste les »\./)
  lang = 'en'
  ok('a chat running refuses the update at once: « Update blocked », the chats by name, framed in amber')

  // Reopening a long-running check follows it without starting another update.
  const resume = run('running', { progress: { checked: 576, total: 1117 } }).run
  m = monde([run('running', { progress: { checked: 1117, total: 1117 } }), new Error('restart'), run('done')], [])
  btn = mk(); st = mk(); b = new El('progress')
  const seen = []
  assert.equal(await T.updPromuRun(btn, st, () => {}, { ...dep(m, b), resume, pause: async () => {
    seen.push([st.textContent, b.attrs.value, b.attrs.max, btn.disabled]); horloge += seen.length === 1 ? 700000 : 3000
  } }), true)
  assert.deepEqual(seen[0], ['Tests: 576 / 1117 files checked.', '576', '1117', true])
  assert.match(seen[1][0], /1117 \/ 1117.*still in progress/)
  assert.ok(m.appels.every(([, method]) => method === 'GET'))
  ok('reopening shows measured progress and a late restart is not a timeout')

  // the app never comes back
  horloge = 0
  m = monde(Array.from({ length: 400 }, () => new Error('down')), [reply(202, { ok: true, startedAt: 100 })]); btn = mk(); st = mk(); b = new El('progress'); dep.rechargee = 0
  assert.equal(await T.updPromuRun(btn, st, () => {}, dep(m, b)), false)
  assert.match(st.textContent, /did not come back/); assert.equal(btn.disabled, false); assert.equal(dep.rechargee, 0)
  ok('a refusal at the start is said in plain words and polls nothing; an app that never comes back is told after ten minutes')

  // the dialog's button is wired to it, and the check asks for it
  assert.ok(/fusionnerPromue\(fusionnerOrdinateur\(info, await ordinateurFetch\(\)\), await stableFetch\(\)\)/.test(SOURCE), 'every check asks the host about a promoted copy')
  assert.ok(/\['suite', 'moteur', 'ordinateur', 'promu'\]\.indexOf\(modeMiseAJour\(info\)\) !== -1 \? kt\('Mettre à jour', 'Update'\)/.test(SOURCE), 'the launch card says « Update » for it too')
  ok('the check asks the host about a promoted copy, and the launch card says « Update »')
}

// ── the wiring ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  assert.ok(/fusionnerOrdinateur\(info, await ordinateurFetch\(\)\)/.test(SOURCE), 'every check asks the cloud plugin')
  assert.ok(/'\/kybernos-cloud\/computer\/update\/start', \{ method: 'POST'/.test(SOURCE), 'the click posts to the cloud plugin, which asks the platform as the person')
  assert.ok(!/kybernos-hub\/engine/.test(SOURCE.slice(SOURCE.indexOf('const updOrdinateurRun'), SOURCE.indexOf('/** The dialog: versions'))), 'the cloud computer\'s button never goes through the engine route')
  ok('the check asks the cloud plugin and the click goes through it')
  // The card at launch says « Update » wherever one click does the whole update, and « See how » only where the person has steps to follow.
  assert.ok(/\['suite', 'moteur', 'ordinateur', 'promu'\]\.indexOf\(modeMiseAJour\(info\)\) !== -1 \? kt\('Mettre à jour', 'Update'\) : kt\('Voir comment', 'See how'\)/.test(SOURCE), 'the launch card names the one-click action')
  ok('the launch card says « Update » when one click does it, « See how » when there are steps')
}

// ── the global update badge + its watcher (promoted copy) ───────────────────────────────────────────────────────
// Owner: « je n'ai aucun indicateur visuel » while a promote runs. One pill owned by maintenance, on every page; 30 s idle, 2 s during a run,
// stopped while the tab is hidden; a click opens the existing dialog in resume mode (no second POST); a stale done file never resurfaces.
{
  const resetRun = () => {
    Object.assign(T.updRunEtat, { stable: null, run: null, vu: 0, fini: 0, ack: 0, timer: null, delay: null, busy: false, reloadFait: false, contact: 0, dep: null })
    const b = body.querySelector('.kbmu-run'); if (b !== null) b.remove()
  }
  const mot = (run) => T.motRun(run)
  for (const [l, running, done, manual, busy, echec] of [
    ['en', 'Update in progress — 576 / 1217', 'Update installed', 'Update installed — restart the app', 'Update blocked — chats running', 'Update failed — your app is as it was'],
    ['fr', 'Mise à jour en cours — 576 / 1217', 'Mise à jour installée', 'Mise à jour installée — redémarre l’application', 'Mise à jour bloquée — conversations en cours', 'Mise à jour échouée — ton appli est comme avant'],
  ]) {
    lang = l
    assert.equal(mot({ state: 'running', progress: { checked: 576, total: 1217 } }), running)
    assert.equal(mot({ state: 'running', progress: { checked: 0, total: 1 } }), running.replace('576 / 1217', '0 / 1'))
    assert.equal(mot({ state: 'running', progress: { checked: 1, total: 1 } }), running.replace('576 / 1217', '1 / 1'))
    for (const p of [{ checked: 0, total: 0 }, { checked: 2, total: 1 }, { checked: 1.5, total: 2 }, { checked: 1, total: 2.5 }, { checked: -1, total: 2 }, undefined, null, {}]) {
      assert.equal(mot({ state: 'running', progress: p }), running.replace(' — 576 / 1217', '…'), 'invalid progress never shows numbers (' + l + '): ' + JSON.stringify(p))
    }
    assert.equal(mot({ state: 'done', why: null }), done)
    assert.equal(mot({ state: 'done', why: 'restart-needed' }), manual)
    assert.equal(mot({ state: 'failed', why: 'busy' }), busy)
    assert.equal(mot({ state: 'failed', why: 'failed' }), echec)
    assert.equal(mot({ state: 'failed', why: 'interrupted' }), echec)
    assert.equal(mot(null), ''); assert.equal(mot('x'), ''); assert.equal(mot({}), '')
  }
  ok('the global badge words: FR/EN progress with bounds (no N / 0, no overrun, no floats) and plain terminal labels')

  let clock = 0
  const watcher = (bodies, extra = {}) => {
    const calls = []; const plan = []
    const dep = {
      calls, plan, reload: 0,
      appel: async (url, o) => {
        calls.push([String(url), (o && o.method) || 'GET'])
        const a = bodies.shift()
        if (a instanceof Error) throw a
        if (a === null) return { ok: false, status: 500, json: async () => null }
        return { ok: true, status: 200, json: async () => a }
      },
      visible: () => true,
      planifier: (fn, ms) => { plan.push(ms); return plan.length },
      annuler: () => {},
      maintenant: () => clock,
      recharger: () => { dep.reload += 1 },
      ...extra
    }
    return dep
  }
  const full = (run) => ({ ok: true, promoted: true, courant: 'abc123abc123', dev: 'def456def456', retard: 7, nouveautes: ['x'], run })
  lang = 'en'

  // running → 2 s cadence, lightweight URL, badge appears; same count is not rewritten; idle/none → 30 s.
  resetRun(); clock = 1000
  let d = watcher([full({ state: 'running', startedAt: 100, progress: { checked: 576, total: 1217 } }),
    full({ state: 'running', startedAt: 100, progress: { checked: 600, total: 1217 } }),
    full({ state: 'running', startedAt: 100, progress: { checked: 600, total: 1217 } })])
  assert.equal(await T.updRunTick(d), true)
  assert.deepEqual(d.calls[0], ['/kybernos-maintenance/stable?run=1', 'GET'])
  assert.equal(d.plan[d.plan.length - 1], 2000, 'running: poll every 2 s')
  let badge = body.querySelector('.kbmu-run'); assert.ok(badge !== null && badge.tag === 'button', 'one real button, not a nested control')
  assert.equal(badge.querySelector('.kbmu-run-text').textContent, 'Update in progress — 576 / 1217')
  assert.equal(badge.querySelector('.kbmu-run-text').attrs['aria-live'], 'polite')
  assert.ok(badge.querySelector('.kbmu-dot') !== null, 'amber dot beside the words')
  const txt = badge.querySelector('.kbmu-run-text')
  assert.equal(await T.updRunTick(d), true)
  assert.equal(body.querySelector('.kbmu-run').querySelector('.kbmu-run-text').textContent, 'Update in progress — 600 / 1217')
  assert.equal(d.plan[d.plan.length - 1], 2000)
  assert.equal(await T.updRunTick(d), true)
  assert.equal(body.querySelectorAll('.kbmu-run').length, 1, 'never two badges')
  assert.equal(body.querySelector('.kbmu-run').querySelector('.kbmu-run-text'), txt, 'same node: unchanged text is not re-announced')
  ok('watcher: first tick at boot uses GET ?run=1; a running run shows the pill and switches the cadence to 2 s, updating in place')

  // hidden tab: no fetch, no timer; visible again: immediate tick.
  resetRun(); clock = 2000
  let visible = false
  d = watcher([full({ state: 'running', startedAt: 100, progress: { checked: 1, total: 2 } })], { visible: () => visible })
  assert.equal(await T.updRunTick(d), false)
  assert.equal(d.calls.length, 0, 'hidden: no fetch'); assert.equal(d.plan.length, 0, 'hidden: no timer')
  visible = true
  assert.equal(await T.updRunTick(d), true)
  assert.equal(d.calls.length, 1, 'visible again: immediate fetch'); assert.equal(d.plan[d.plan.length - 1], 2000)
  ok('watcher: a hidden tab neither fetches nor schedules; becoming visible ticks immediately (also wired on visibilitychange/focus)')

  // single-flight: two concurrent ticks make one GET; the second does not schedule.
  resetRun(); clock = 3000
  let liberer = null; const callsSF = []
  const dsf = { appel: (url) => { callsSF.push(url); return new Promise((r) => { liberer = () => r({ ok: true, status: 200, json: async () => full({ state: 'running', startedAt: 100 }) }) }) }, visible: () => true, planifier: (fn, ms) => ms, annuler: () => {}, maintenant: () => clock, recharger: () => {} }
  const p1 = T.updRunTick(dsf); const p2 = await T.updRunTick(dsf)
  assert.equal(p2, false); assert.equal(callsSF.length, 1, 'second concurrent tick returned before any fetch')
  liberer(); assert.equal(await p1, true)
  ok('watcher: single-flight — a second tick while a fetch is in flight does nothing and stacks no timer')

  // stale run older than one already seen running is ignored.
  resetRun(); clock = 4000
  d = watcher([full({ state: 'running', startedAt: 100 }), full({ state: 'running', startedAt: 50 })])
  assert.equal(await T.updRunTick(d), true)
  clock = 5000; assert.equal(await T.updRunTick(d), true)
  assert.equal(T.updRunEtat.run.startedAt, 100, 'older run ignored')
  assert.equal(T.updRunEtat.contact, 4000, 'older run does not count as contact')
  ok('watcher: an older run (startedAt before the run already seen running) is ignored, as in the dialog follower')

  // running → done seen here: badge cleared, reload exactly once; a next tick never reloads again.
  resetRun(); clock = 6000
  d = watcher([full({ state: 'running', startedAt: 100 }), full({ state: 'done', startedAt: 100, why: null }), full({ state: 'done', startedAt: 100, why: null })])
  assert.equal(await T.updRunTick(d), true)
  assert.ok(body.querySelector('.kbmu-run') !== null)
  assert.equal(await T.updRunTick(d), true)
  assert.equal(d.reload, 1, 'reload once when done'); assert.equal(body.querySelector('.kbmu-run'), null, 'badge cleared on done')
  clock = 7000
  assert.equal(await T.updRunTick(d), false)
  assert.equal(d.reload, 1, 'a further tick never reloads again')
  assert.equal(d.plan[d.plan.length - 1], 30000, 'back to 30 s once the run is over')
  assert.equal(body.querySelector('.kbmu-run'), null)
  ok('watcher: running → done seen here clears the pill and reloads exactly once; no further reload ever')

  // fresh page with a stale done/failed file: nothing, no reload.
  resetRun(); clock = 8000
  d = watcher([full({ state: 'done', startedAt: 99, why: null })])
  assert.equal(await T.updRunTick(d), false)
  assert.equal(d.reload, 0, 'fresh page never reloads on a stale done'); assert.equal(body.querySelector('.kbmu-run'), null)
  assert.equal(d.plan[d.plan.length - 1], 30000)
  resetRun(); clock = 8000
  d = watcher([full({ state: 'failed', startedAt: 99, why: 'failed' })])
  assert.equal(await T.updRunTick(d), false)
  assert.equal(d.reload, 0); assert.equal(body.querySelector('.kbmu-run'), null, 'a stale failure is not resurrected')
  ok('watcher: a fresh page seeing a stale done/failed run shows nothing and never reloads')

  // done + restart-needed and failed/busy/interrupted: badge shown, no reload, 30 s cadence.
  for (const [run, re] of [
    [{ state: 'done', startedAt: 100, why: 'restart-needed' }, /^Update installed — restart the app$/],
    [{ state: 'failed', startedAt: 100, why: 'busy' }, /^Update blocked — chats running$/],
    [{ state: 'failed', startedAt: 100, why: 'failed' }, /^Update failed — your app is as it was$/],
    [{ state: 'failed', startedAt: 100, why: 'interrupted' }, /^Update failed — your app is as it was$/],
  ]) {
    resetRun(); clock = 9000
    d = watcher([full({ state: 'running', startedAt: 100 }), full(run)])
    await T.updRunTick(d); clock = 11000; const res = await T.updRunTick(d)
    assert.equal(d.reload, 0, 'terminal failure/restart-needed never reloads: ' + run.why)
    assert.ok(body.querySelector('.kbmu-run') !== null)
    const t = body.querySelector('.kbmu-run').querySelector('.kbmu-run-text').textContent
    assert.match(t, re); assert.ok(!/\b(busy|interrupted)\b/.test(t) && !/failed/.test(t.replace('Update failed', '')), 'no raw code in the badge: ' + t)
    assert.equal(d.plan[d.plan.length - 1], 30000, 'terminal state falls back to the idle cadence')
    assert.equal(res, false)
  }
  ok('watcher: done+restart-needed and failed/interrupted/busy keep a plain-language badge, never reload, and slow back to 30 s')

  // ten minutes without contact during a run: « the app did not come back », cadence back to 30 s.
  resetRun(); clock = 100000
  lang = 'en'
  d = watcher([full({ state: 'running', startedAt: 100, progress: { checked: 5, total: 9 } }), null, null])
  await T.updRunTick(d); assert.equal(d.plan[d.plan.length - 1], 2000)
  clock = 100000 + 600001
  const actif = await T.updRunTick(d)
  assert.equal(actif, false, 'given up after ten minutes without contact')
  assert.match(body.querySelector('.kbmu-run').querySelector('.kbmu-run-text').textContent, /did not come back/)
  assert.equal(d.plan[d.plan.length - 1], 30000, 'falls back to the 30 s cadence')
  assert.equal(d.reload, 0)
  ok('watcher: ten minutes of failed contacts during a run switches to « the app did not come back » and back to 30 s')
}

// ── click on the badge and terminal note in the reopened dialog ─────────────────────────────────────────────────
{
  const resetRun = () => {
    Object.assign(T.updRunEtat, { stable: null, run: null, vu: 0, fini: 0, ack: 0, timer: null, delay: null, busy: false, reloadFait: false, contact: 0, dep: null })
    const b = body.querySelector('.kbmu-run'); if (b !== null) b.remove()
  }
  const hote = { ok: true, checkedAt: 'T', pack: { installee: '0.1.2', latest: '0.1.3', disponible: true, joignable: true, depot: 'https://github.com/kybernos-app/kybernos-plugins', git: true }, moteur: { installee: '0.2.3-alpha.3', latest: '0.2.3-alpha.3' }, pending: { kind: 'kybernos', cible: '0.1.3', installee: '0.1.2', requis: false, note: '' } }
  const baseStable = { ok: true, promoted: true, courant: 'abc123abc123', dev: 'def456def456', retard: 7, nouveautes: ['fix: one'], run: null }
  const avecRun = (run) => ({ ...baseStable, run })
  const promueDe = (run) => ({ ...hote, stable: avecRun(run), pending: { kind: 'promue', cible: 'def456d', installee: 'abc123a', requis: false, note: '', retard: 7 } })
  const reply = (body) => ({ ok: true, status: 200, json: async () => body })
  const avantFetch = globalThis.fetch
  const tick = () => new Promise((r) => setTimeout(r, 10))

  // Click while running, with no prior update check (upd.info === null): opens the dialog in resume mode, bar visible, no POST.
  resetRun(); T.updPublish(null)
  const running = avecRun({ state: 'running', startedAt: 100, progress: { checked: 576, total: 1117 } })
  const appels = []
  const dep = {
    appel: async (url, o) => { appels.push([String(url), (o && o.method) || 'GET']); return reply(running) },
    pause: () => new Promise(() => {}),
    maintenant: () => 5000,
    recharger: () => { throw new Error('must not reload while running') },
    visible: () => true
  }
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) })
  try {
    await T.updRunOuvrir(dep)
    await tick()
  } finally { globalThis.fetch = avantFetch }
  assert.ok(appels.length >= 1 && appels.every(([, m]) => m === 'GET'), 'click on the badge: GET only, never a POST')
  assert.ok(appels.every(([u]) => u === '/kybernos-maintenance/stable'), 'one full GET /stable, no update POST: ' + JSON.stringify(appels))
  let scrim = body.querySelector('.kbmu-scrim'); assert.ok(scrim !== null, 'the existing dialog is opened')
  let txt = textOf(scrim)
  assert.match(txt, /Mise à jour en cours|Update in progress/, 'title says a run is going, not « Tu es à jour »')
  assert.ok(!/You are up to date|Tu es à jour/.test(txt))
  const bar = scrim.querySelector('.kbmu-bar'); assert.ok(bar !== null && bar.tag === 'progress')
  assert.equal(bar.attrs.value, '576'); assert.equal(bar.attrs.max, '1117')
  assert.ok(!('hidden' in bar.attrs), 'progress bar is visible')
  assert.match(txt, /Tests: 576 \/ 1117 files checked\./, 'resume shows measured progress from the run, without any POST')
  assert.ok(body.querySelector('.kbmu-run') !== null, 'badge is mounted behind the dialog too')
  T.arreterSuivi()
  for (const e of body.querySelectorAll('.kbmu-scrim')) e.remove()
  ok('click on the running badge: opens the dialog on the existing run (resume, visible bar with measured progress), GET only, no second POST')

  // Terminal notes when reopened: failed/busy/restart-needed, in both languages, never a raw code; button stays usable to retry.
  for (const [l, run, re, go] of [
    ['en', { state: 'failed', why: 'busy' }, /Update blocked: some chats are running/, 'Update and restart'],
    ['fr', { state: 'failed', why: 'busy' }, /Mise à jour bloquée : des conversations/, 'Mettre à jour et redémarrer'],
    ['en', { state: 'failed', why: 'failed' }, /did not complete/, 'Update and restart'],
    ['en', { state: 'failed', why: 'interrupted' }, /did not complete/, 'Update and restart'],
    ['en', { state: 'done', why: 'restart-needed' }, /Restart the app to finish/, 'Update and restart'],
    ['fr', { state: 'done', why: 'restart-needed' }, /Redémarre l’appli/, 'Mettre à jour et redémarrer'],
  ]) {
    lang = l
    T.updRunEtat.vu = 100
    const dd = dialogue(promueDe({ startedAt: 100, ...run }))
    const note = dd.querySelector('[data-kb="upd-run-note"]')
    assert.ok(note !== null, 'terminal note is shown for ' + run.state + '/' + run.why + ' (' + l + ')')
    assert.match(note.textContent, re)
    assert.ok(!/busy|failed|interrupted|undefined/.test(note.textContent), 'note has no raw code: ' + note.textContent)
    assert.equal(mainButton(dd).textContent, go)
    assert.equal(mainButton(dd).disabled, false, 'the retry button stays usable')
    // A fresh page (run not seen here) shows no note.
    T.updRunEtat.vu = 0
    const frais = dialogue(promueDe({ startedAt: 100, ...run }))
    assert.equal(frais.querySelector('[data-kb="upd-run-note"]'), null, 'never a stale terminal note on a fresh page')
  }
  ok('reopened dialog after failed/busy/interrupted or restart-needed: plain-language note FR/EN, retry button usable, never shown for a run not seen here')

  // Click on a failed badge: acknowledges it (badge removed), opens the dialog with the note; no POST, no reload.
  lang = 'en'; resetRun(); T.updRunEtat.vu = 100
  T.updRunEtat.run = { state: 'failed', startedAt: 100, why: 'busy' }
  T.updRunEtat.contact = 9000
  T.updRunDessiner()
  assert.ok(body.querySelector('.kbmu-run') !== null, 'failed badge is shown')
  T.updPublish(promueDe({ state: 'failed', startedAt: 100, why: 'busy' }))
  const apre = []
  const depFin = {
    appel: async (url, o) => { apre.push([String(url), (o && o.method) || 'GET']); return reply(avecRun({ state: 'failed', startedAt: 100, why: 'busy' })) },
    pause: () => new Promise(() => {}),
    maintenant: () => 9000,
    recharger: () => { throw new Error('must not reload on failure') }
  }
  await T.updRunOuvrir(depFin)
  assert.equal(T.updRunEtat.ack, 100, 'clicking the failed badge acknowledges that run')
  assert.equal(body.querySelector('.kbmu-run'), null, 'acknowledged failure badge is removed')
  scrim = body.querySelector('.kbmu-scrim'); assert.ok(scrim !== null)
  assert.match(textOf(scrim.querySelector('[data-kb="upd-run-note"]')), /Update blocked: some chats are running/)
  assert.ok(apre.every(([, m]) => m === 'GET'), 'no POST on a terminal click')
  for (const e of body.querySelectorAll('.kbmu-scrim')) e.remove()
  ok('click on a failed badge acknowledges it (badge gone), opens the dialog with the plain note, never posts or reloads')

  // Wiring and placement: CSS layers, mobile pill, launch card suspended while a run shows, click wired to the opener.
  const css = SOURCE.slice(SOURCE.indexOf('const upCss = () => {'))
  assert.ok(/\.kbmu-run\{position:fixed;right:16px;bottom:16px;z-index:2147482500;/.test(css), 'desktop pill bottom-right, below the dialog scrim')
  assert.ok(/\.kbmu-scrim\{position:fixed;inset:0;z-index:2147483000;/.test(css) && /\.kbmu-card\{position:fixed;right:16px;bottom:16px;z-index:2147482000;/.test(css), 'layers: card < badge < scrim')
  assert.ok(/@media \(max-width:760px\)\{\.kbmu-run\{top:calc\(env\(safe-area-inset-top,0px\) \+ 8px\);bottom:auto;left:50%;right:auto;transform:translateX\(-50%\);/.test(css), 'phone: one-line pill at the top centre, clear of the composer')
  assert.ok(/\.kbmu-run-text\{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/.test(css), 'long labels ellipsise')
  assert.ok(/addEventListener\('click', \(\) => \{ void updRunOuvrir\(\) \}\)/.test(SOURCE), 'the badge click opens the dialog')
  assert.ok(/const runBadge = updVeille\.run/.test(SOURCE) && /runBadge\.state === 'running' \? updVeille\.contact > 0/.test(SOURCE) && /runBadge\.state === 'failed'/.test(SOURCE), 'the launch card never collides with the global badge (running or terminal reminder)')
  assert.ok(/try \{ updRunVeiller\(\) \}/.test(SOURCE), 'the watcher starts with the plugin boot')
  const veille = SOURCE.slice(SOURCE.indexOf('const updRunVeiller = (dep) => {'), SOURCE.indexOf('const updRunOuvrir = async'))
  assert.ok(/void updRunTick\(d\)/.test(veille) && /visibilitychange/.test(veille) && /'focus'/.test(veille) && /'pagehide'/.test(veille), 'first tick at boot and catch-up on visible/focus, timer stopped on pagehide')
  ok('the badge is wired: layered CSS, mobile pill, ellipsis, boot tick, visibility/focus catch-up, no card collision, click → opener')
}

console.log('\n' + pass + ' checks passed')

#!/usr/bin/env node
/** Client harness of kybernos-auto: module parse + surface guards, aligned on the models-routing v9 mock-up
 *  (« Auto Mode » first in the composer's model menu, the « AI Routing » page, the delegations folded under it). */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeHelp } from '../kybernos-hub/fake-help.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(HERE, 'client.js'), 'utf8')

let ok0 = 0
let ko = 0
const ok = (nom, cond, detail) => {
  if (cond === true) { ok0 += 1; console.log('  ✓ ' + nom) } else { ko += 1; console.log('  ✗ ' + nom + (detail !== undefined ? ' → ' + String(detail).slice(0, 160) : '')) }
}
const aDataKb = (id) => src.indexOf("'data-kb': '" + id + "'") !== -1 || src.indexOf("setAttribute('data-kb', '" + id + "')") !== -1

const IDS = ['auto-popover', 'auto-chip-toggle', 'auto-mode-line', 'routing-page', 'routing-decider', 'routing-triangle', 'routing-mode', 'routing-cache', 'routing-try', 'routing-try-btn', 'routing-result', 'routing-ranking', 'routing-pick', 'routing-fallbacks', 'routing-worker', 'routing-source', 'routing-refresh', 'auto-settings', 'auto-whitelist-chips', 'auto-whitelist-add', 'auto-health', 'auto-health-recheck', 'auto-last-check', 'auto-warm-cache', 'auto-global-toggle', 'routing-map-detail']
ok('data-kb in English on every surface (composer row, AI Routing page, Try it, delegations, health)', IDS.every(aDataKb), IDS.filter((i) => !aDataKb(i)).join(','))
ok('no hard-coded colors (only --dsw-alias tokens)', !/#[0-9a-fA-F]{6}\b/.test(src), (src.match(/#[0-9a-fA-F]{6}\b/g) || []).slice(0, 4))
ok('titles translated with kt() (no untranslated French in title attributes)', !/title:\s*'[^']*[éèàêç][^']*'/.test(src) && !/\.title = '[^']*[éèàêç]/.test(src))
ok('Auto Mode uses the model seat and its label, never a floating overlay',
  src.indexOf("document.querySelector('.kbmsl-menu')") !== -1 &&
  src.indexOf("[data-kb=\"model-seat\"] .kbmsl-label") !== -1 && src.indexOf('z-index:1200') === -1 && src.indexOf('document.body.appendChild') === -1)
{
  // Run the placement code from the shipped plugin, including consecutive updates of an already open seat.
  const panel = { parentElement: null, hidden: false }
  const code = src.slice(src.indexOf('const estSeat ='), src.indexOf('const dansMenu ='))
  let visibilityChange
  let disconnected = false
  class Observer {
    constructor (callback) { this.callback = callback }
    observe (node, opts) { if (node === seat && opts.attributes && opts.attributeFilter.includes('data-show-auto')) visibilityChange = this.callback }
    disconnect () { disconnected = true }
  }
  const place = new Function('panneau', 'MutationObserver', code + '\nreturn placer')(panel, Observer)
  let writes = 0
  const search = { nextSibling: {} }
  const mid = {
    querySelector: (selector) => selector === '.kbmsl-search' ? search : null,
    insertBefore (el, anchor) {
      writes++
      if (anchor !== search.nextSibling) return
      el.parentElement = this
      el.previousSibling = search
      search.nextSibling = el
    }
  }
  const seat = {
    classList: { contains: (name) => ['kbmsl-menu', 'kbmsl-v5'].includes(name) },
    dataset: { showAuto: 'true' },
    querySelector: (selector) => selector === '.kbmsl-mid' ? mid : null
  }
  place(seat)
  ok('V5 mounts Auto immediately below search', search.nextSibling === panel && !panel.hidden)
  seat.dataset.showAuto = 'false'
  visibilityChange?.()
  ok('filtering hides Auto without mounting a second panel', panel.hidden === true && writes === 1)
  seat.dataset.showAuto = 'true'
  visibilityChange?.()
  ok('clearing filters restores the same Auto panel', !panel.hidden && writes === 1)
  place(seat)
  ok('repeated placement leaves the DOM untouched', writes === 1)
  const first = {}
  const native = { classList: { contains: () => false }, firstChild: first,
    insertBefore (el, anchor) { if (anchor === first) this.firstChild = el } }
  place(native)
  ok('the engine menu still receives Auto before its first item and stops watching V5', native.firstChild === panel && disconnected)
}
{
  const listeners = src.slice(src.indexOf('const EFFORT ='), src.indexOf('const tictacComposer ='))
  const writes = []
  const { surChoixModele, modelConfirmed } = new Function('ecrireSessionAuto', `
    const panneau = null, etatPanneau = {}, etatChip = null, sessionIdCourante = () => 'chat', autoIci = () => true
    ${listeners}
    return { surChoixModele, modelConfirmed }`)((on) => writes.push(on))
  const item = { textContent: 'Test model', getAttribute: () => null, closest: () => ({}) }
  surChoixModele({ target: { closest: () => item } })
  ok('previewing a V5 row does not disable Auto', writes.length === 0)
  modelConfirmed()
  ok('a successful manual choice disables Auto once', writes.length === 1 && writes[0] === false)
  const nativeClick = () => surChoixModele({ target: { closest: (selector) => selector.includes('.kbmsl-v5') ? null : item } })
  item.textContent = 'High'
  nativeClick()
  item.textContent = 'Test model'
  item.getAttribute = (name) => name === 'aria-haspopup' ? 'menu' : null
  nativeClick()
  ok('native effort and submenu clicks leave Auto on', writes.length === 1)
  item.getAttribute = () => null
  nativeClick()
  ok('a native model click still disables Auto', writes.length === 2 && writes[1] === false)
  ok('V5 confirmation and settings events are subscribed and cleaned up',
    [['kbmsl:model-confirmed', 'modelConfirmed'], ['kbmsl:auto-settings', 'openAutoSettings']].every(([event, handler]) =>
      ['add', 'remove'].every((verb) => src.includes(`document.${verb}EventListener?.('${event}', ${handler})`))))
}
ok('choosing a model opts out for this chat only; enabling Auto restores the default', src.includes('on: on ? null : false'))
ok('Model and Effort are no longer locked: Auto Mode does not grey the native menu out', src.indexOf("it.style.pointerEvents = on ? 'none'") === -1)
ok('the menu is lifted only by its measured overlap with the trigger (DSH 0.2.1-rc.2 already repositions it)',
  src.indexOf("translateY(") !== -1 && src.indexOf('button[aria-label^="Select model"]') !== -1 && src.indexOf('const recouvre = m.top < b.top ? m.bottom - b.top + 8 : 0') !== -1)
ok('read the session ID from localStorage « dsh.sessions.current », not just the URL', src.indexOf("'dsh.sessions.current'") !== -1)
ok('state per session: POST /kybernos-auto/session with the current session ID', src.indexOf("'/kybernos-auto/session'") !== -1 && src.indexOf('sessionId: sessionIdCourante()') !== -1)
ok('the chip reads « Auto » for as long as Auto Mode is on, also after Kaby picked (owner 2026-12-08)', src.indexOf('routed === true))') === -1 && src.indexOf('appliquerChipAuto(autoIci(st), st)') !== -1)
ok('« Auto » is a label of its own beside the seat\'s, never written into it (recette AR-14: the label showed the previous pick)', src.indexOf("lab.setAttribute('data-kb', 'auto-seat-label')") !== -1 && src.indexOf('kbAutoOriginal') === -1 && src.indexOf("seat.style.display = 'none'") !== -1)
ok('the model Kaby picked is said small after « Auto » (AR-19)', src.indexOf("m.setAttribute('data-kb', 'auto-seat-model')") !== -1 && src.indexOf("m.textContent = '· ' + fin") !== -1 && src.indexOf('const nomSiege') !== -1)
// Routing recette, 2026-12-18: the chip kept « thinking high », the first level it ever read, for a chat that answered with thinking off.
ok('the chip reads the level shown now before the one it kept', src.indexOf("(eff.textContent || eff.getAttribute('data-kb-eff') || '')") !== -1)
// Lot 7: the chip always names the model AND its thinking mode, even before Kaby picked (it used to vanish).
ok('the Auto chip shows the model and the thinking mode, with the reason of the pick in its title', src.indexOf("[nomModele, reflexion].filter((x) => x !== '').join(' · ')") !== -1 && src.indexOf("kt('sans réflexion', 'no thinking')") !== -1 && src.indexOf('raisonChoixTxt(d.pourquoi)') !== -1)
ok('the chip applies only the state of the chat on screen (a stale state from another chat no longer wipes the model)', src.indexOf('etatChip') !== -1 && src.indexOf('lireChip(sessionIdCourante())') !== -1)
ok('the composer line says what Kaby did in this chat (picked, switched after a failure, off here, off in Settings)', ['d.notice.to', "d.routed === true && d.pick", 'etat.off === true', 'etat.auto !== true'].every((x) => src.indexOf(x) !== -1))
ok('the composer reads /kybernos-auto/routing/session', src.indexOf("'/kybernos-auto/routing/session?sessionId='") !== -1)
ok('Model / Latency / Errors / Cache hit columns and warm cache badge', src.indexOf("'Cache hit'") !== -1 && src.indexOf("'warm cache'") !== -1 && src.indexOf("'Latency'") !== -1)
ok('automatic refresh every 60 s and a live Check now action (POST /kybernos-auto/probe)', src.indexOf('setInterval(lire, 60000)') !== -1 && src.indexOf("'Check now'") !== -1 && src.indexOf("'/kybernos-auto/probe'") !== -1)
ok('a host missing /probe (404) gets a helpful message, not a JSON parse error', src.indexOf('r.status === 404 ? Promise.reject') !== -1)
ok('the page and composer explain model status (cause, expected return, last error)', src.indexOf('const statutTxt') !== -1 && src.indexOf("'data-kb': 'auto-health-why'") !== -1 && (src.match(/statutTxt\(/g) || []).length >= 1)
// V1-21: the add field of the allowed list says what it does in the room it has (the placeholder was cut at « pick from the »); the whole hint is its tooltip.
ok('the add field: a placeholder that fits (≤ 28 characters) and the full hint as its title', (() => { const m = /placeholder: kt\('([^']*)', '([^']*)'\),\s*title: kt\('([^']*)', '([^']*)'\)/.exec(src); return m !== null && m[1].length <= 28 && m[2].length <= 28 && m[4].length > m[2].length })())
ok('a click inside the panel does not close the native menu (pointerdown stopped)', src.indexOf("'pointerdown'") !== -1 && src.indexOf('stopPropagation') !== -1)
// What a person reads on the page is a sentence (audit 2026-10-16): no HTTP route inside a paragraph, no debug « scope: session » line,
// and one spelling of the page's name, the one of the Settings menu.
ok('the page shows no HTTP route and no debug line (« POST /kybernos-auto/report », « scope: session »)', !/\(POST \/kybernos-auto/.test(src) && !/scope: session/.test(src) && src.indexOf('kaa-foot') === -1)
ok('the page title is « AI Routing », as the Settings menu says it', src.indexOf("title: kt('Routage IA', 'AI Routing') })") !== -1 && src.indexOf("label: () => kt('Routage IA', 'AI Routing') }") !== -1)
ok('Try it reads the request only on the button, Enter or an example (not while typing)', src.indexOf("onKeyDown: (e) => { if (e.key === 'Enter') lancer(texte) }") !== -1 && src.indexOf("onClick: () => lancer(texte)") !== -1 && src.indexOf("onClick: () => lancer(e)") !== -1 && src.indexOf("onChange: (e) => setTexte(e.target.value)") !== -1)
ok('« Refresh now » asks the scores route for a fresh reading', src.indexOf("fetch('/kybernos-models/scores/sync'") !== -1 && src.indexOf('JSON.stringify({ force: true })') !== -1)
ok('the cache is one muted line inside the « Cache first » rule, not a stats box', src.indexOf("h('span', { className: 'kar-cmini', 'data-kb': 'routing-cache' }, cacheTxt)") !== -1 && src.indexOf('kpi') === -1)

// ── the page of V-30 / A3-24: one plain switch, three scopes, the rest under one fold ─────────────────────────────────
ok('the page opens with a sentence, a single Auto Routing switch and the model scope: all / free / my list',
  aDataKb('auto-global-toggle') && aDataKb('auto-scope') && src.indexOf("'data-kb': 'auto-scope-' + x[0]") !== -1 && src.indexOf("['all', kt('Tous les modèles', 'All models')]") !== -1 && src.indexOf("['free', kt('Modèles gratuits', 'Free models')]") !== -1 && src.indexOf("['custom', kt('Ma liste', 'My list')]") !== -1)
ok('the host receives autoScope; the default is all', src.indexOf('ecrire({ autoScope: s })') !== -1 && src.indexOf("etat.scope === 'free' || etat.scope === 'custom' ? etat.scope : 'all'") !== -1)
ok('only My list shows chips, a field and a list of profile models', src.indexOf("scope === 'custom'\n              ? h(React.Fragment, null,\n                h('div', { className: 'kaa-chips'") !== -1 && src.indexOf("h('datalist', { id: 'kaa-modeles' }") !== -1)
ok('chat fallback, classifier and model health share one Advanced settings section, initially closed',
  aDataKb('auto-advanced') && aDataKb('auto-advanced-body') && src.indexOf('React.useState(false)') !== -1 && /h\('div', \{ className: 'kaa-avance', 'data-kb': 'auto-advanced-body' \}[\s\S]*auto-failover-toggle[\s\S]*auto-classifier-input[\s\S]*auto-health'/.test(src) && src.indexOf('avance ? h(KbAutoSettings, { embedded: true }) : null') !== -1)
ok('no technical wording at the top: neither « scope: session » nor a « session » label', src.indexOf("'scope: session'") === -1 && src.indexOf("h('span', { className: 'kaa-tag' }, 'session')") === -1 && src.indexOf('kaa-foot') === -1 && src.indexOf('kaa-tag') === -1)
ok('the host rejection is translated and shown below the field, not in the bottom banner', aDataKb('auto-whitelist-error') && src.indexOf("code === 'liste-forme'") !== -1 && src.indexOf("code === 'liste-inconnu'") !== -1 && src.indexOf('setRefus(refusTxt(j))') !== -1)
ok('missing profile models are reported before contacting the host', src.indexOf("modeles.every((x) => x.cle !== m)") !== -1)
ok('the health table shows eight rows and offers to show more', src.indexOf('const SANTE_VISIBLE = 8') !== -1 && aDataKb('auto-health-more'))
ok('the field exposes ARIA validation and message states', src.indexOf("'aria-invalid': refus !== '' ? 'true' : 'false'") !== -1 && src.indexOf("'aria-describedby': refus !== '' ? 'kaa-refus' : undefined") !== -1)

// ── A3-34: the Settings page when the host half does not answer ─────────────
// It used to stay on a bare « … » for ever. The client is run in a sandbox with a fake React whose first hooks are set.
{
  const vm = await import('node:vm')
  let loaded = null
  const noop = () => {}
  const fakeEl = () => ({ dataset: {}, style: {}, remove: noop, append: noop, appendChild: noop, setAttribute: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], classList: { add: noop, remove: noop, toggle: noop, contains: () => false } })
  const sandbox = {
    window: { __KB_LANG_RESOLVE__: () => 'en', __ModuleLoader__: { load: (m) => { loaded = m } }, addEventListener: noop },
    document: { ...fakeEl(), createElement: fakeEl, head: fakeEl(), body: fakeEl(), documentElement: fakeEl(), documentElement_: null, readyState: 'complete' },
    localStorage: { getItem: () => null, setItem: noop },
    location: { hash: '' },
    setInterval: () => 0, clearInterval: noop, setTimeout: () => 0, clearTimeout: noop,
    fetch: () => new Promise(() => {}), // never answers: the page's own reads are not what is under test
    MutationObserver: class { observe () {} disconnect () {} },
    console
  }
  vm.createContext(sandbox)
  vm.runInContext(src, sandbox)
  const walk = (node, hit, out = []) => {
    if (node === null || typeof node !== 'object') return out
    if (hit(node)) out.push(node)
    for (const c of [].concat(node.children || [])) walk(c, hit, out)
    return out
  }
  const textOf = (node) => (node === null || node === undefined ? '' : (Array.isArray(node) ? node.map(textOf).join('') : (typeof node === 'object' ? [].concat(node.children || []).map(textOf).join('') : String(node))))
  const renderSettings = (over, which) => {
    let n = 0
    const React = {
      createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      useState: (v) => { const i = n; n += 1; return [i in over ? over[i] : v, noop] },
      useEffect: noop
    }
    const plugin = loaded.factory((name) => (name === 'react' ? React : null))
    let reg = null
    try {
      plugin.apply({ slots: { inject: (name, fn) => { if (name === 'settings.section') reg = fn(); return noop }, register: (meta, render) => ({ meta, render }) }, effect: (fn) => fn() })
    } catch (e) { /* the composer part of apply needs a real DOM: the settings section is registered before it */ }
    if (which === 'delegations') return plugin.pages.delegations({ embedded: true })
    return reg === null ? null : reg.render().type()
  }
  const SENTENCE = 'This page’s helper is not answering. If the app was just updated, restart it, then press Retry.'
  // the hook that holds « the state could not be read »: counted in the source, so a new hook above it does not break this
  const echecIndex = 1 // KbRoutingPage: [info, echec, …]
  const failed = renderSettings({ [echecIndex]: true })
  ok('Settings › AI Routing: the page is registered and renders', failed !== null)
  if (failed !== null) {
    const panel = walk(failed, (nd) => nd.props && nd.props['data-kb'] === 'auto-down')
    ok('state unreadable → a panel with the sentence (not a bare « … »)', panel.length === 1 && textOf(panel[0]).includes(SENTENCE), panel.length && textOf(panel[0]))
    ok('…and a Retry', walk(failed, (nd) => nd.type === 'button' && nd.props['data-kb'] === 'auto-retry' && textOf(nd) === 'Retry').length === 1)
    ok('…under the page\'s own title; with no Suite the description stays under it (the fallback)', walk(failed, (nd) => nd.type === 'h2' && textOf(nd) === 'AI Routing').length === 1 && walk(failed, (nd) => nd.props && nd.props.className === 'kaa-intro').length === 1)
    ok('…and the placeholder « … » is gone', textOf(failed).indexOf('…') === -1 || textOf(failed).indexOf('…') > 0)
  }
  const loading = renderSettings({})
  ok('first read still pending → « … », no failure panel yet', loading !== null && textOf(loading) === '…' && walk(loading, (nd) => nd.props && nd.props['data-kb'] === 'auto-down').length === 0)
  const fixture = { ok: true, reglages: { auto: true, decider: 'cloud', deciderModel: '', localModel: 'qwen3.5:2b', biais: 0, mode: 'best', prive: true, askMedia: true, zdr: [], privateList: [], pins: {} }, decideurs: [{ cle: 'kybernos/claude-haiku-5.5', id: 'claude-haiku-5.5', nom: 'claude-haiku-5.5', prix: 0.8, score: 60 }], cache: { hitPct: 68, savingPct: 41 }, workers: [], scores: { at: 1792163152877, aa: 294, benchlm: 120, image: 84 }, pool: { total: 3, notes: 3 } }
  const tried = { ok: true, sig: { field: 'coding', level: 'normal', sensible: false }, via: 'cloud:kybernos/claude-haiku-5.5', worker: { id: 'cc', label: 'Claude Code', ready: true }, decision: { field: 'coding', level: 'normal', sensible: false, bar: 70, raison: 'normal', n: 2, sansScore: 0, pick: 'kybernos/claude-sonnet-5.5', chain: ['kybernos/claude-sonnet-5.5', 'kybernos/claude-fable-5.2'], list: [{ cle: 'kybernos/claude-fable-5.2', nom: 'claude-fable-5.2', fournisseur: 'kybernos', prix: 12, unite: 'M', score: 90, auDessus: true }, { cle: 'kybernos/claude-sonnet-5.5', nom: 'claude-sonnet-5.5', fournisseur: 'kybernos', prix: 4, unite: 'M', score: 80, auDessus: true }, { cle: 'x/old', nom: 'old', fournisseur: 'x', prix: 0, unite: 'M', score: 40, auDessus: false }] } }
  const normal = renderSettings({ 0: fixture, 4: tried, 11: 'cloud:kybernos/claude-haiku-5.5' })
  if (normal !== null) {
    const pick = walk(normal, (nd) => nd.props && nd.props['data-kb'] === 'routing-pick')
    ok('Try it: the pick card names the model, and the worker that would run a long coding task on the plan', pick.length === 1 && textOf(pick[0]).includes('claude-sonnet-5.5') && textOf(pick[0]).includes('Claude Code') && textOf(pick[0]).includes('$0 extra'), pick[0] && textOf(pick[0]))
    ok('Try it: the fallbacks are numbered from 2 and end with « then Kaby asks you »', walk(normal, (nd) => nd.props && nd.props['data-kb'] === 'routing-fallbacks').some((nd) => textOf(nd).includes('2') && textOf(nd).includes('then Kaby asks you')))
    ok('Try it: the ranking lists every model with its score', walk(normal, (nd) => nd.props && nd.props['data-kb'] === 'routing-ranking').some((nd) => nd.children[0].length === 3))
    ok('the cache line reads « 68 % cache hit · −41 % on input »', walk(normal, (nd) => nd.props && nd.props['data-kb'] === 'routing-cache').some((nd) => textOf(nd) === '68 % cache hit · −41 % on input'))
    const triedGpu = { ...tried, via: 'gpu:kybernos-gpu/qwen', decision: { ...tried.decision, pick: 'kybernos-gpu/qwen', chain: ['kybernos-gpu/qwen'], list: [{ cle: 'kybernos-gpu/qwen', nom: 'qwen', fournisseur: 'kybernos-gpu', prix: 0, unite: 'M', score: 50, auDessus: true, tarif: { source: 'gpu' } }] } }
    const gpuPage = renderSettings({ 0: fixture, 4: triedGpu, 11: 'gpu:kybernos-gpu/qwen' })
    const cost = gpuPage === null ? [] : walk(gpuPage, (nd) => nd.props && nd.props['data-kb'] === 'routing-pick-cost')
    ok('a « Mon GPU » pick says it is billed by the second, never « $0 »', cost.length === 1 && /by the second/.test(textOf(cost[0])) && !/\$0/.test(textOf(cost[0])), cost[0] && textOf(cost[0]))
    ok('the decision model drop-down lists My GPU, Kybernos Cloud, this computer and the simple rules', walk(normal, (nd) => nd.type === 'optgroup').length === 4)
  }
  const deleg = renderSettings({ 0: { ok: true, global: false, whitelist: [], classifier: '', sessionOn: false, sante: [], total: 0, disponibles: 0, chaud: null, failover: { enabled: false, last: null }, sondeEnCours: false, plafond: 10, ttlSondeS: 60, checkedAt: 1792163152877, intervalS: 60 } }, 'delegations')
  ok('the delegations part renders folded under the page, with no title of its own and its advanced rows open', deleg !== null && walk(deleg, (nd) => nd.type === 'h2').length === 0 && walk(deleg, (nd) => nd.props && nd.props['data-kb'] === 'auto-advanced-body').length === 1)
  ok('a readable state still renders the whole page, head included (no Suite: the description under the title)', normal !== null && walk(normal, (nd) => nd.type === 'h2').length === 1 && walk(normal, (nd) => nd.props && nd.props.className === 'kaa-intro').length === 1 && walk(normal, (nd) => nd.props && nd.props['data-kb'] === 'auto-down').length === 0)
  ok('no Suite → no « ? » button at all', walk(normal, (nd) => nd.props && nd.props.lead !== undefined).length === 0)

  // With the Suite: the description moves into the « ? » card (`lead`) and is no longer drawn under the title, in the page and in its failure state.
  const Help = function Help () { return null }
  const fake = fakeHelp({ createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }, Help)
  sandbox.window.__KB_HELP__ = { version: 1, ...fake }
  const DESCRIPTION = 'Auto Mode picks the model of each new chat: it reads the request (field, level, private data), keeps the models good enough for it and takes the cheapest. The chat then keeps that model, for the cache.'
  for (const [label, tree] of [['the page', renderSettings({ 0: fixture })], ['its failure state', renderSettings({ [echecIndex]: true })]]) {
    const helps = tree === null ? [] : walk(tree, (nd) => nd.type === fake.Title)
    ok('with the Suite, ' + label + ' draws its head through Title and passes its description as `lead` and its name as `title`', helps.length === 1 && helps[0].props.id === 'kybernos-auto' && helps[0].props.lead === DESCRIPTION && helps[0].props.title === 'AI Routing', helps[0] && helps[0].props)
    ok('…and no longer draws that description under the title', tree !== null && walk(tree, (nd) => nd.props && nd.props.className === 'kaa-intro').length === 0 && textOf(tree).indexOf(DESCRIPTION) === -1)
  }
  delete sandbox.window.__KB_HELP__
}

ok('the page title has no style of its own: it comes through the shared head, with no rule or inline size on the old heading', /const pageHead = \(props\) => \{ try \{ if \(window\.__KB_HELP__ && window\.__KB_HELP__\.Title\) return h\(window\.__KB_HELP__\.Title, props\)/.test(src) && /pageHead\(\{ id: 'kybernos-auto', lead: intro, title: kt\('Routage IA', 'AI Routing'\) \}\)/.test(src) && !/\.kaa-page h4\{/.test(src) && !/fontSize: '26px'/.test(src))

// Found by the dead-click probe (2026-10-23): « Add » of the allowed list did nothing, in silence, with an empty field.
ok('Add is greyed with its reason while the field is empty (it used to look pressable and do nothing)', /className: 'kaa-ajout-btn', 'data-kb': 'auto-whitelist-add-btn', onClick: ajouterModele, disabled: ajouter\.trim\(\) === '',\s*title: ajouter\.trim\(\) === '' \? kt\('Choisis ou tape un modèle d’abord', 'Pick or type a model first'\) : undefined/.test(src) && src.indexOf("'.kaa-ajout-btn:disabled{opacity:.5;cursor:default}'") !== -1)

// Lot 2026-12-13 (1b): the score × price map draws one bubble per model (d.bulles, decided host-side in routing.mjs),
// and the provider is named on hover. A decision without `bulles` falls back to its whole list.
ok('the map draws d.bulles when present (one bubble per model), the detail reads the bubble then the list', src.indexOf("const bulles = (Array.isArray(d.bulles) === true && d.bulles.length > 0 ? d.bulles : d.list)") !== -1 && src.indexOf("const ordre = bulles.map((x, i) => ({ x, i }))") !== -1 && src.indexOf("bulles.find((m) => m.cle === cle) || d.list.find((m) => m.cle === cle)") !== -1)
ok('the provider is named on hover: the bubble title and aria label carry the model, its provider, its score and its price', src.indexOf("const survol = [x.nom, x.fournisseur, Math.round(x.score), prixTxt(x)]") !== -1 && src.indexOf("h('title', null, survol)") !== -1 && src.indexOf("'aria-label': survol") !== -1)
ok('the ranking still lists every offer (d.list), not the deduplicated bubbles', src.indexOf("essais.concat(d.list.filter((x) => essais.indexOf(x) < 0))") !== -1)

// The picker's « Auto Mode settings » pane (lot 3, 2026-12-18): drawn by this bundle inside the seat, with the routing's own triangle and
// decision model. Rendered with a fake React.
{
  const vm = await import('node:vm')
  let loaded = null
  const noop = () => {}
  const fakeEl = () => ({ dataset: {}, style: {}, remove: noop, append: noop, appendChild: noop, setAttribute: noop, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], classList: { add: noop, remove: noop, toggle: noop, contains: () => false } })
  const sandbox = {
    window: { __KB_LANG_RESOLVE__: () => 'en', __ModuleLoader__: { load: (m) => { loaded = m } }, addEventListener: noop },
    document: { ...fakeEl(), createElement: fakeEl, head: fakeEl(), body: fakeEl(), documentElement: fakeEl(), readyState: 'complete' },
    localStorage: { getItem: () => null, setItem: noop }, location: { hash: '' },
    setInterval: () => 0, clearInterval: noop, setTimeout: () => 0, clearTimeout: noop,
    fetch: () => new Promise(() => {}), MutationObserver: class { observe () {} disconnect () {} }, console
  }
  vm.createContext(sandbox)
  vm.runInContext(src, sandbox)
  const walk = (node, hit, out = []) => { if (node === null || typeof node !== 'object') return out; if (Array.isArray(node)) { node.forEach((c) => walk(c, hit, out)); return out } if (hit(node)) out.push(node); for (const c of [].concat(node.children || [])) walk(c, hit, out); return out }
  const textOf = (node) => (node === null || node === undefined || node === false ? '' : (Array.isArray(node) ? node.map(textOf).join('') : (typeof node === 'object' ? [].concat(node.children || []).map(textOf).join('') : String(node))))
  const React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }), useState: (v) => [v, noop], useEffect: noop, useRef: (v) => ({ current: v }), Fragment: 'frag' }
  const plugin = loaded.factory((name) => (name === 'react' ? React : null))
  const P = plugin.autoPane
  ok('the pane and its pure pieces are exported', typeof plugin.pages.autoPane === 'function' && P && typeof P.phraseAuto === 'function')
  ok('presets: Better, Balanced, Cheaper, Faster, on the triangle\'s own weights (better, cheaper, faster)', P.PENCHANTS.map(([k]) => k).join() === 'better,balanced,cheaper,faster' && P.PENCHANTS.every(([, w]) => w.length === 3 && w[0] + w[1] + w[2] === 100))
  ok('the lean is the preset the cursor sits on', P.penchantDe([10, 80, 10]) === 'cheaper' && P.penchantDe([80, 10, 10]) === 'better' && P.penchantDe([34, 33, 33]) === 'balanced')
  ok('...else the weight that leads, balanced when all are close', P.penchantDe([20, 20, 60]) === 'faster' && P.penchantDe([40, 30, 30]) === 'balanced' && P.penchantDe([60, 35, 5]) === 'better' && P.penchantDe([5, 60, 35]) === 'cheaper')
  ok('a profile with only the old slider starts from its position (as the AI Routing page)', P.triangleDe({ biais: 2 }).join() === '100,0,0' && P.triangleDe({ biais: -2 }).join() === '0,100,0' && P.triangleDe({ triangle: [1, 2, 97] }).join() === '1,2,97')
  ok('the sentence: the count, the constraints, the lean, every chat', P.phraseAuto(12, { free: true, europe: true, zdr: false }, 'cheaper') === 'Auto Mode picks among 12 models with the A badge (free, hosted in Europe), and leans to cheaper. For every chat.', P.phraseAuto(12, { free: true, europe: true }, 'cheaper'))
  ok('the sentence follows the cursor itself: 50/50/0 leans to better and cheaper, 47/31/22 to better, 34/33/33 is balanced', /leans to better and cheaper\./.test(P.phraseAuto(3, {}, [50, 50, 0])) && /leans to better\./.test(P.phraseAuto(3, {}, [47, 31, 22])) && /leans to balanced\./.test(P.phraseAuto(3, {}, [34, 33, 33])), P.phraseAuto(3, {}, [50, 50, 0]))
  ok('...one model, no constraint, or a count not known', P.phraseAuto(1, {}, 'better') === 'Auto Mode picks among 1 model with the A badge, and leans to better. For every chat.' && P.phraseAuto(null, null, 'balanced') === 'Auto Mode picks among the models with the A badge, and leans to balanced. For every chat.')
  {
    // Lot 4 (2026-12-18): « From memory » shows the rules and recipes AI Routing applies (/kybernos-auto/routing/memory), in plain words.
    const n = P.notesRoutage({ regles: [{ id: 'k:1', text: 'Les données de mes patients ne doivent jamais être gardées', rule: { when: ['health'], require: ['zdr'], check: false } }, { text: 7 }],
      recettes: [{ id: 'k:2', text: 'Pour le code, Opus pilote des workers DeepSeek', recipe: { fields: ['coding'], main: ['opus'], tasks: ['deepseek'] }, uses: 52 }, { id: 'k:3', text: 'pas lue', recipe: null, uses: 0 }] })
    ok('« From memory »: the rules first, then the recipes, a broken row left out', n.length === 3 && n[0].tag === '#privacy' && n[1].tag === '#routing' && n[1].uses === 52 && n[0].uses === null, JSON.stringify(n))
    ok('...a rule reads as where the data may go, and that a chat cannot loosen it', n[0].how === 'Health data → this computer, My GPU or ZDR only. A chat cannot loosen it.', n[0].how)
    ok('...a recipe reads as who leads and who helps', n[1].how === 'Coding → Claude Opus leads, DeepSeek for subagents and team members.', n[1].how)
    ok('...a recipe not read yet says so; an unclear rule says « to check »', /not read yet/.test(n[2].how) && n[2].check === true && /To check/.test(P.regleTxt({ when: 'any', require: ['local_or_zdr'], check: true })))
    ok('...nothing to read is an empty list', P.notesRoutage(null).length === 0 && P.notesRoutage({ ok: false }).length === 0)
  }
  ok('« Watch Auto Mode in a chat » is on (lot 6)', P.AUTO_REGARDER === true)
  {
    // Lot 6: « Why this model » reads only what a turn holds.
    const W = plugin.why
    const en = (fr, e) => e
    const t = { routed: true, pick: 'kybernos/claude-opus-5-5', sig: { field: 'coding', level: 'expert', style: 'agent' }, raison: 'score', pourquoi: { code: 'cheapest', score: 90, best: 97, n: 4, prix: 3, unite: 'M' }, candidats: 12, bar: 85, filtres: { free: true, local: false, zdr: false, europe: false } }
    const v = W.whyVue(t, { noms: {}, notes: {} }, en)
    ok('why: what Kaby read, in words', JSON.stringify(v.lu) === JSON.stringify([['Field', 'coding'], ['Level', 'expert'], ['Answer', 'agent, with tools'], ['Private data', 'no']]), JSON.stringify(v.lu))
    ok('...the filters and the A list as recorded', v.filtres.chips === 'Free' && v.filtres.liste === '12 models of the A list weighed · bar 85', JSON.stringify(v.filtres))
    // The mock-up's « Kaby picks » (2026-12-18): what THIS question cost, from the provider's tokens, with its cache and at list price.
    const tarif = { in: 3, out: 15, cache: 0.3 }
    const c1 = W.whyCout({ input: 100000, cached: 90000, output: 1000 }, tarif)
    ok('why: the cost of a question with its warm cache, and at list price', Math.abs(c1.reel - 0.072) < 1e-9 && Math.abs(c1.liste - 0.315) < 1e-9 && c1.lus === 90000, c1)
    ok('...no tokens or no price: no cost (never invented)', W.whyCout({ input: 0, output: 0 }, tarif) === null && W.whyCout({ input: 10, output: 1 }, { in: null, out: 2 }) === null)
    const carteT = { bar: 96, n: 2, list: [{ cle: 'k/astra', auDessus: true, tarif }, { cle: 'k/opus', auDessus: true, tarif: { in: 1, out: 5 } }] }
    ok('...a warm cache that makes it the cheapest is said so', W.whyChaud({ model: 'k/astra', input: 100000, output: 1000 }, c1, carteT, 'Astra', en) === '2 model(s) above the bar (96): with its warm cache, Astra is now the cheapest of them.')
    ok('...else the chat keeps it for its cache', /keeps Astra for its warm cache \(90k tokens read/.test(W.whyChaud({ model: 'k/astra', input: 100000, output: 1000 }, c1, { ...carteT, list: carteT.list.concat([{ cle: 'k/flash', auDessus: true, tarif: { in: 0.1, out: 0.4 } }]) }, 'Astra', en)))
    ok('...no cache read: no sentence', W.whyChaud({ model: 'k/astra' }, { reel: 1, liste: 1, lus: 0 }, carteT, 'Astra', en) === '')
    ok('...a question is answered under the last decision taken before it', W.whyTourDe([{ at: 10 }, { at: 5000 }], { at: 2000 }).at === 10 && W.whyTourDe([{ at: 10 }, { at: 5000 }], { at: 9000 }).at === 5000 && W.whyQuestions({ questions: [{ at: 1 }, null] }).length === 1)
    // Routing recette, 2026-12-18: « capital of Spain? » after a coding question read « coding, normal » with nothing to say why.
    const tr = [{ at: 10 }, { at: 9000 }]
    ok('...a later question on the same reading is said so, the first one and a new reading are not', W.whySuite(tr, [{ at: 10 }, { at: 4000 }, { at: 9000 }], 1, true) === true && W.whySuite(tr, [{ at: 10 }], 0, true) === false && W.whySuite(tr, [{ at: 10 }, { at: 9000 }], 1, true) === false)
    // « 2 données masquées » under a message opens the pane on its own question (2026-12-19).
    const qs = [{ at: 1, message: 'a' }, { at: 2, message: 'b' }]
    ok('why: opened from a message, the pane shows its question; walked elsewhere, that one; unknown message, none', W.whyIndex(-1, 2, qs, 'a') === 0 && W.whyIndex(1, 2, qs, 'a') === 1 && W.whyIndex(-1, 2, qs, 'z') === -1 && W.whyIndex(-1, 2, qs, '') === 1 && W.whyIndex(-1, 0, [], '') === -1)
    const mk = { ok: true, total: 2, partial: true, model: 'k/m', all: [{ value: 'A' }, { value: 'B' }], messages: { a: { items: [{ value: 'A' }], partial: false, model: 'k/n' } } }
    ok('...what was hidden is the message’s, or the whole chat’s; nothing known, nothing said', W.whyMasque(mk, 'a', false).items.length === 1 && W.whyMasque(mk, 'a', false).model === 'k/n' && W.whyMasque(mk, '', true).items.length === 2 && W.whyMasque(mk, '', true).partial === true && W.whyMasque(mk, 'b', false) === null && W.whyMasque(null, 'a', false) === null && W.whyMasque({ ok: true, total: null, messages: {} }, '', true) === null)
    const im = (...states) => W.whyMasque({ ok: true, messages: { a: { items: [], pictures: states.map((state) => ({ state })) } } }, 'a', false).image
    ok('...a picture that left unread is told from one that was read', im('read') === '' && im('read', 'unread') === 'unread' && im('none') === 'none' && im('unread', 'withheld') === 'withheld' && W.whyMasque(mk, 'a', false).image === '')
    // Every message is read again (owner, 2026-12-19): each question says what was done with it, and why.
    const suite = (s, x) => W.whySuiteTxt({ suite: s, from: 'k/haiku', pick: 'k/opus', ...x }, {}, en)
    ok('why: up, kept and forced are said, each with its reason', /^Moved up from .*haiku.* to .*opus.*: harder request\.$/i.test(suite('harder')) && /cache is warm/.test(suite('warm', { pick: 'k/haiku' })) && /^Forced to .*this message holds private data/.test(suite('privacy')) && /an earlier message holds private data/.test(suite('privacy', { priveAvant: true })) && /more thinking/.test(suite('effort')), suite('harder'))
    ok('...a first message or an unknown reason says nothing', W.whySuiteTxt({ pick: 'a/b' }, {}, en) === '' && suite('later') === '')
    ok('...a move is told from a kept model', W.whyBouge({ suite: 'harder', from: 'a/b', pick: 'a/c' }) === true && W.whyBouge({ suite: 'warm', from: 'a/b', pick: 'a/b' }) === false && W.whyBouge({ suite: 'none', from: 'a/b', pick: null }) === false)
    ok('...a question that names its decision shows that one, even when the next came at once', W.whyTourDe([{ at: 10 }, { at: 1000 }], { at: 12, tour: 10 }).at === 10)
    ok('...a message covered by a #privacy note never reads « Private data: no »', W.whyVue({ ...t, raison: 'memoire', sig: { field: 'generic', level: 'draft', style: 'direct', sensible: false } }, { noms: {}, notes: {} }, en).lu.some((x) => x[0] === 'Private data' && x[1] === 'as your note says'))
    // Owner's app, 2026-12-18: a dead key must be named where the pick is explained.
    ok('why: a provider whose key was refused is named, once, at the pick or during the turn', W.whyCles({ sansCle: ['anthropic'] }, { notice: { code: 'KEY_REFUSED', from: 'anthropic/haiku', to: 'k/luna' } }, en).join() === 'Anthropic key refused, skipped' && W.whyCles({}, { notice: { code: 'KEY_REFUSED', from: 'opencode-go/x' } }, en).join() === 'Opencode Go key refused, skipped' && W.whyCles({}, { notice: { code: 'SERVER', from: 'a/b' } }, en).length === 0 && W.whyCles(null, null, en).length === 0)
    // The record's filters carry the slider the bar came from (owner, 2026-12-18: « bar 91.4 » with nothing to say why).
    const vt = W.whyVue({ ...t, filtres: { free: false, local: false, zdr: false, europe: false, triangle: [47, 31, 22] } }, { noms: {}, notes: {} }, en)
    ok('...the slider the bar came from is shown with the filters', vt.filtres.triangle === 'Better 47 · Cheaper 31 · Faster 22', JSON.stringify(vt.filtres))
    ok('...the pick, its list price and why', v.pick.nom === 'claude-opus-5-5' && v.pick.prix === '$3 / M tokens (list price, 3 parts input to 1 output)' && v.pick.phrase === 'The cheapest of the 4 models good enough (quality bar 85); score 90/100, the best was 97.', JSON.stringify(v.pick))
    const nu = W.whyVue({ routed: true, pick: 'x/y' }, {}, en)
    ok('...a record without them draws none: no reading, no filters, no price, no sentence', nu.lu === null && nu.filtres === null && nu.pick.prix === '' && nu.pick.phrase === '' && nu.note === null && nu.retour === null && nu.membres === null)
    const n = W.whyVue({ routed: true, pick: 'z/m', raison: 'memoire', memoire: ['k:1'] }, { notes: { 'k:1': { tag: '#privacy', text: 'patients' } } }, en)
    ok('...the #privacy note used, by its text', n.note.tag === '#privacy' && n.note.text === 'patients' && /#privacy note/.test(n.pick.phrase))
    const r = W.whyVue({ routed: true, pick: 'demo/strong-coder', raison: 'cache', retour: { model: 'demo/strong-coder', tokens: 18900 } }, { noms: { 'demo/strong-coder': 'Strong coder (demo)' } }, en)
    ok('...the return to model 1 for its warm cache, only when recorded', r.retour === 'Back to model 1 (Strong coder (demo)) for its warm cache: 18900 tokens read from the cache.' && W.whyVue(t, {}, en).retour === null, r.retour)
    ok('...a model picked by hand says Auto Mode did not choose', W.whyVue({ routed: false, cause: 'chosen' }, {}, en).cause === 'Model picked by hand: Auto Mode did not choose.')
    const g = W.whyVue({ routed: false, cause: 'given', from: 'a/flash', parentModel: 'b/astra' }, {}, en)
    ok('...a subagent started on another model than its chat never reads « Same as main chat » (R23-84)', g.from === 'flash' && /not the main chat’s \(astra\)/.test(g.cause) && W.whyCourt({ routed: false, cause: 'given' }, en) === 'Picked when the task started', JSON.stringify(g))
    ok('a member\'s « why »: Auto Mode, Same as main chat, team role, with a note', W.whyCourt({ routed: true, memoire: ['a'] }, en) === 'Auto Mode · #privacy' && W.whyCourt({ routed: false, cause: 'delegation' }, en) === 'Same as main chat' && W.whyCourt({ routed: false, cause: 'role', team: 't' }, en) === 'Team role' && W.whyCourt(null, en) === '')
    ok('a free pick reads free; no price, nothing', W.whyPrix({ prix: 0 }, en) === 'free' && W.whyPrix(null, en) === '')
  }
  let used = 0
  const wait = plugin.pages.autoPane({ n: 3, contraintes: { free: true }, onUse: () => { used += 1 } })
  ok('while the routing settings load: levels, sentence, scope, memory slot and the button, no triangle yet', walk(wait, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-levels').length === 1 && walk(wait, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-use').length === 1 && walk(wait, (nd) => nd.props && nd.props['data-kb'] === 'routing-triangle').length === 0)
  walk(wait, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-use')[0].props.onClick()
  ok('« Use Auto Mode » calls the seat', used === 1)
  const scope = walk(wait, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-scope-chat')[0]
  ok('« This chat » is shown but not offered, and says why', scope.props.disabled === true && /Not yet/.test(scope.props.title))
  // With the settings read: the triangle and the decision model, as on the AI Routing page.
  let k = 0
  const fixture = { ok: true, reglages: { decider: 'rules', mode: 'best', triangle: [10, 80, 10], localModel: 'qwen3.5:2b' }, decideurs: [], decisions: [], ollama: [], gpu: [] }
  const React2 = { ...React, useState: (v) => { const i = k; k += 1; return [i === 0 ? fixture : (i === 4 ? [] : v), noop] } }
  const plugin2 = loaded.factory((name) => (name === 'react' ? React2 : null))
  const full = plugin2.pages.autoPane({ n: 7, contraintes: {}, onUse: noop })
  ok('with the settings: the AI Routing triangle, the presets (Cheaper on), the decision model menu', walk(full, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-lean').length === 1 && walk(full, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-lean-cheaper' && nd.props['aria-checked'] === 'true').length === 1 && walk(full, (nd) => nd.type === 'select' && nd.props['data-kb'] === 'routing-decider').length === 1)
  ok('the sentence follows the triangle', textOf(walk(full, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-summary')[0]) === 'Auto Mode picks among 7 models with the A badge, and leans to cheaper. For every chat.')
  ok('no routing notes yet: the empty state and « Open Memory »', walk(full, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-memory-empty').length === 1 && walk(full, (nd) => nd.props && nd.props['data-kb'] === 'auto-pane-open-memory').length === 1)
  ok('no Mode, Sensitive data, paid image or Chat fallback in the pane (they keep their values elsewhere)', !/Best answer|Free first|Private data|Sensitive data|paid image|Chat fallback/.test(textOf(full)))
  const paneSrc = src.slice(src.indexOf('const KbAutoPane = '), src.indexOf('const KbRoutingPage = '))
  ok('the pane uses the page\'s own Triangle and decision model menu, and writes the routing settings', /h\(Triangle, \{ valeur: tri/.test(paneSrc) && /decideurVue\(info, reg, ecrire\)\.select/.test(paneSrc) && /fetch\('\/kybernos-auto\/routing\/settings'/.test(paneSrc) && src.indexOf("const { select: decSelect, ligne: decLigne } = decideurVue(info, reg, ecrire)") !== -1)
  ok('the seat gets the pane from here, and loses it when the plugin goes', src.indexOf('window.__KB_AUTO_PANE__ = KbAutoPane') !== -1 && src.indexOf('if (typeof window !== \'undefined\' && window.__KB_AUTO_PANE__ === KbAutoPane) delete window.__KB_AUTO_PANE__') !== -1)
  ok('the Auto row\'s sliders open the pane in a seat that has one, Settings otherwise', /observedMenu\.dataset\.autoPane === 'true'\) \{\n\s*observedMenu\.dispatchEvent\(new CustomEvent\('kbmsl:auto-pane'/.test(src))
  ok('« Use Auto Mode » is a click on the Auto Mode row', src.indexOf("const autoUse = () => { ecrireSessionAuto(true) }") !== -1 && src.indexOf("document.addEventListener?.('kbmsl:auto-use', autoUse)") !== -1 && src.indexOf("document.removeEventListener?.('kbmsl:auto-use', autoUse)") !== -1)
}

console.log('\n' + (ko === 0 ? 'CLIENT HARNESS PASSED — ' + ok0 + ' checks ✓' : ko + ' failure(s)'))
process.exit(ko === 0 ? 0 : 1)

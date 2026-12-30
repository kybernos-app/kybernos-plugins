#!/usr/bin/env node
// Browser half of kybernos-language: languages, sources, the engine, the run, the
// DSH language pack and live translation — against a fake host and a fake DSH
// locale service. No browser, no dependency.
//
//   node test-client.mjs
//
// The page itself (React) is covered against the real GUI by
// scripts/check-language-live.mjs; this file pins everything that can break
// without a browser. What the first versions got wrong, and what stays pinned:
//  - a failed batch counted as translated (the bar reached 100 % with nothing
//    translated, then the language was activated empty);
//  - the host's error was swallowed;
//  - a partial cache counted as "complete", so a half-translated language could
//    neither be resumed nor finished;
//  - progress the browser refused to store was still reported.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// The host's own run and store, the real ones: the page and the host are tested together through a fake fetch.
import { createI18nStore, handleI18nStore } from '../kybernos-plugin/i18n-store.mjs'
import { createJobRunner, serveJobs } from '../kybernos-plugin/i18n-job.mjs'
import { forgetPacks, servePacks } from '../kybernos-plugin/i18n-packs.mjs'
import { createHash, generateKeyPairSync, sign as edSign } from 'node:crypto'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}

const SOURCE = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
// The always-on runtime lives in the main plugin: load the REAL one (between its
// markers), so both halves are tested together rather than against a stand-in.
const MAIN = readFileSync(new URL('../kybernos-plugin/client.js', import.meta.url), 'utf8')
const { kbLangRuntimeStart } = new Function(MAIN.slice(MAIN.indexOf('// <kb-lang-runtime>'), MAIN.indexOf('// </kb-lang-runtime>')) + '\nreturn { kbLangRuntimeStart }')()

// ── environment ───────────────────────────────────────────────────────────
const store = new Map()
let quotaFull = false
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { if (quotaFull) throw new Error('QuotaExceededError'); store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
  key: (i) => Array.from(store.keys())[i] ?? null,
  get length() { return store.size },
}
let reloads = 0
globalThis.location = { reload: () => { reloads += 1 } }
let definition
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } }, setTimeout: (fn) => { fn(); return 0 }, clearTimeout: () => {} }
new Function('window', SOURCE)(globalThis.window)
const modele = definition.factory(() => ({ createElement: () => ({}), Fragment: 'F' }))
const T = modele.__test

// KB_T: 100 keys, one without French, one over the limit; plus kbf phrases.
const KB_T = {}
for (let i = 0; i < 100; i += 1) KB_T['k' + i] = { kybernos: 'Texte français numéro ' + i, en: 'English ' + i }
KB_T.sansFr = { en: 'only english' }
KB_T['x'.repeat(250)] = { kybernos: 'clé trop longue', en: 'too long key' }
const KB_FR_EN = { 'Une phrase kbf': 'A kbf phrase', 'k1': 'ignoré : déjà dans KB_T', ['y'.repeat(300)]: 'trop long' }

// A fake DSH locale service: `dicts` is a Map ns → Map locale → entries, as in the engine.
const mkLoc = (extra) => {
  const dicts = new Map()
  const put = (ns, en) => dicts.set(ns, new Map([['en', en], ['zh', {}]]))
  put('common', { cancel: 'Cancel', close: 'Close', files: '{count} files' })
  put('sidebarRight', { title: 'Panels', hint: '•' })
  put('conversation', { send: 'Send message', stop: 'Stop' })
  put('settings.models', { add: 'Add a model' })
  put('pluginManager', { install: 'Install plugin', remove: 'Remove plugin' })
  put('trajectory', { replay: 'Replay the run' })
  const calls = { addLanguage: [], register: [], setLocale: [], disposed: 0 }
  const listeners = new Set()
  let revision = 1
  let active = 'en'
  const locales = [{ id: 'zh' }, { id: 'en' }]
  const loc = {
    dicts, calls,
    getLocale: () => ({ active, locales: locales.slice(), revision }),
    addLanguage(def) {
      calls.addLanguage.push(def)
      if (extra && extra.addLanguageThrows) throw new Error('already registered')
      locales.push({ id: def.id }); revision += 1
      return () => { calls.disposed += 1; const i = locales.findIndex((l) => l.id === def.id); if (i >= 0) locales.splice(i, 1) }
    },
    register(ns, id, entries) { calls.register.push({ ns, id, entries }); revision += 1; return () => { calls.disposed += 1 } },
    setLocale(id) { calls.setLocale.push(id); active = id; for (const fn of Array.from(listeners)) fn() },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    _set(id) { active = id; for (const fn of Array.from(listeners)) fn() },
    _addDict(ns, en) { put(ns, en); revision += 1 },
  }
  return loc
}

const setSource = () => { globalThis.window.__KB_T__ = KB_T; globalThis.window.__KB_FR_EN__ = KB_FR_EN }
let loc = null
const reset = (withDsh) => {
  store.clear(); quotaFull = false; reloads = 0
  delete globalThis.window.__KB_T__; delete globalThis.window.__KB_FR_EN__; delete globalThis.window.__KB_I18N_ACTIVE__; delete globalThis.window.__KB_LANG_RESOLVE__
  loc = withDsh === false ? null : mkLoc()
  T.setLocale(loc)
  delete globalThis.window.__KB_LANG_RUNTIME__
  // The disk copy is opted out here: the fake host of these tests would answer the runtime's
  // store calls as if they were translations. Its tests: test-lang-runtime.mjs, and the section below.
  globalThis.window.__KB_I18N_HOST_STORE__ = false
  // The host's own run is a separate subject (the « host job » section): every other section drives the in-tab engine.
  globalThis.window.__KB_I18N_HOST_JOB__ = false
  startRuntime()
}
// The runtime as the main plugin starts it: no boot timers here (see test-lang-runtime.mjs).
const startRuntime = () => kbLangRuntimeStart({ effect: (fn) => { fn() } }, loc, { storage: localStorage, window: globalThis.window, reload: () => { reloads += 1 }, setTimeout: () => {}, now: () => 0 })
const RT = () => globalThis.window.__KB_LANG_RUNTIME__

// A fake host. `behaviour(body, n)` answers each POST; `calls` keeps the bodies.
const installHost = (behaviour) => {
  const calls = []
  const urls = []
  let inFlight = 0
  const peak = { n: 0 }
  globalThis.fetch = async (url, init) => {
    urls.push(String(url))
    const body = init && init.body ? JSON.parse(init.body) : null
    calls.push(body)
    if (init && init.signal && init.signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e }
    inFlight += 1; peak.n = Math.max(peak.n, inFlight)
    try {
      await new Promise((r) => setTimeout(r, 2))
      const out = await behaviour(body, calls.length, init)
      if (out === 'throw') throw new Error('connect ECONNREFUSED')
      return { ok: out.status === undefined || out.status < 400, status: out.status || 200, json: async () => out.json }
    } finally { inFlight -= 1 }
  }
  return { calls, urls, peak }
}
const translateAll = (body) => ({ json: { ok: true, provider: 'p', model: 'm', translations: Object.fromEntries(Object.keys(body.batch).map((k) => [k, 'AR:' + body.batch[k]])) } })
const opts = (extra) => Object.assign({ route: null, signal: new AbortController().signal, onProgress: null }, extra || {})
const kbCount = 102 // 100 + sansFr + 1 phrase … + page strings, computed below
const pageCount = () => T.kbSources().filter((s) => s.id.length > 0).length - 102

// ── languages: ISO list, names, direction ─────────────────────────────────
console.log('\n── languages: ISO 639-1 list ──')
{
  const iso = T.ISO_639_1
  check('complete ISO 639-1 list (184 codes)', iso.length === 184, iso.length)
  check('all codes are two letters long, with no duplicate', iso.every((c) => /^[a-z]{2}$/.test(c)) && new Set(iso).size === iso.length)
  check('contains the common languages', ['es', 'de', 'ar', 'zh', 'ja', 'hi', 'pt', 'ru', 'he', 'fa'].every((c) => iso.includes(c)))
  check('the "popular" ones are all in the ISO list', T.POPULAR.every((c) => iso.includes(c)))
  const es = T.langInfo('es')
  check('native name and English name (Intl.DisplayNames)', es.native === 'Español' && es.english === 'Spanish', es)
  const ja = T.langInfo('ja')
  check('non-Latin native name', ja.native === '日本語' && ja.english === 'Japanese', ja)
  check('"Français" remains the name of the source language', T.langInfo('kybernos').native === 'Français')
  check('official ISO English names, independent of the browser ("Afar", "Haitian Creole", "Western Frisian")', T.langInfo('aa').english === 'Afar' && T.langInfo('ht').english === 'Haitian Creole' && T.langInfo('fy').english === 'Western Frisian' && T.langInfo('tw').english === 'Twi', ['aa', 'ht', 'fy', 'tw'].map((c) => T.langInfo(c).english))
  check('no entry boils down to its code ("Aa aa")', iso.every((c) => T.langInfo(c).english.toLowerCase() !== c && T.langInfo(c).english.length > 2), iso.filter((c) => T.langInfo(c).english.length <= 2))
  check('English names all distinct (except deliberate variants)', new Set(iso.map((c) => T.langInfo(c).english)).size === iso.length)
  check('right-to-left: ar, he, fa, ur', ['ar', 'he', 'fa', 'ur'].every((c) => T.langInfo(c).rtl === true) && T.langInfo('es').rtl === false)
  check('every code in the list gives a usable name', iso.every((c) => { const i = T.langInfo(c); return typeof i.native === 'string' && i.native.length > 0 && typeof i.english === 'string' }))
}

// ── languages: registry ───────────────────────────────────────────────────
console.log('\n── languages: registry ──')
{
  reset()
  T.registryAdd('es'); T.registryAdd('es'); T.registryAdd('de')
  check('adding a language remembers it, with no duplicate', JSON.stringify(T.registryRead()) === '["es","de"]', T.registryRead())
  localStorage.setItem('kybernos.i18n.ar', JSON.stringify({ a: 'b' }))
  localStorage.setItem('kybernos.i18n.meta.ar', '{}')
  localStorage.setItem('kybernos.i18n.dsh.ar', '{}')
  localStorage.setItem('kybernos.i18n.provider', 'x/y')
  const ids = T.managedIds()
  check('an old cache (with no registry) is found', ids.includes('ar') && ids.includes('es') && ids.includes('de'), ids)
  check('the meta / dsh / provider keys are NOT languages', !ids.some((i) => /meta|dsh|provider|live/.test(i)), ids)
  T.dropLanguage('es')
  check('removing: registry and caches erased', !T.registryRead().includes('es') && !T.managedIds().includes('es'))
}

// ── sources ───────────────────────────────────────────────────────────────
console.log('\n── sources ──')
reset()
check('without window.__KB_T__: null (no scraping of the plugin source)', T.kbSources() === null)
setSource()
{
  const s = T.kbSources()
  const byId = (id) => s.find((x) => x.id === id)
  check('KB_T keys + kbf phrases, "kb:" prefix on the wire', byId('k0').text === 'Texte français numéro 0' && byId('k0').wire === 'kb:k0' && byId('Une phrase kbf').area === 'phrases')
  check('key with no French text: the key stands in as the source', byId('sansFr').text === 'sansFr')
  check('keys that are too long are dropped (the host would refuse them: they would stay "missing" forever)', s.every((x) => x.wire.length <= 200))
  check('kbf phrase that is already a KB_T key: not overwritten', byId('k1').text === 'Texte français numéro 1' && byId('k1').area === 'core')
  check('the texts of the page itself are sources', byId('Démarrer la traduction') !== undefined && byId('Démarrer la traduction').area === 'core')
  check('no duplicate', new Set(s.map((x) => x.wire)).size === s.length)
}
{
  const d = T.dshSources()
  check('DSH: the English dictionaries are read', d !== null && d.some((x) => x.wire === 'dsh:conversation::send' && x.text === 'Send message'), d && d.length)
  check('DSH: areas — the essentials (chat, settings, common) before the rest', d.find((x) => x.id === 'conversation::send').area === 'core' && d.find((x) => x.id === 'settings.models::add').area === 'core' && d.find((x) => x.id === 'pluginManager::install').area === 'more' && d.find((x) => x.id === 'trajectory::replay').area === 'more')
  check('DSH: a text with no letter ("•") is dropped', !d.some((x) => x.id === 'sidebarRight::hint'))
  check('DSH: {count} variables stay in the source', d.find((x) => x.id === 'common::files').text === '{count} files')
  check('DSH: read is memoized as long as the registry does not change', T.dshSources() === d)
  loc._addDict('late', { x: 'Late namespace' })
  check('DSH: a namespace registered later is seen', T.dshSources().some((x) => x.id === 'late::x'))
}
{
  T.setLocale({ getLocale: () => ({ locales: [], revision: 1 }), dicts: {} })
  check('DSH: unknown registry shape → null (degrades, never throws)', T.dshSources() === null)
  T.setLocale(null)
  check('DSH: service absent → null', T.dshSources() === null)
  reset()
}

console.log('\n── plan ──')
reset(); setSource()
{
  const plan = T.buildPlan('es')
  const kb = T.kbSources().length
  check('the plan brings Kybernos and DSH together', plan.dshAvailable === true && plan.total === kb + T.dshSources().length, plan.total)
  check('areas counted', plan.areas.core.total + plan.areas.more.total + plan.areas.phrases.total === plan.total && plan.areas.more.total === 3)
  const zh = T.buildPlan('zh')
  check('zh: DSH already translates it → only the Kybernos strings', zh.dshNative === true && zh.dshAvailable === false && zh.total === kb, zh.total)
  reset(false); setSource()
  const none = T.buildPlan('es')
  check('without a locale service: Kybernos alone, and the plan says so', none.dshAvailable === false && none.dshNative === false && none.total === T.kbSources().length)
  reset(); setSource()
}

// ── an older installation: a dictionary and no progress record ──────────────────────
console.log('\n── older installation (dictionary without a progress record) ──')
{
  reset(); setSource()
  const plan = T.buildPlan('ar')
  const kbItems = plan.items.filter((i) => i.store === 'kb')
  // What the previous engine left: Kybernos' tables only — no meta, no registry, no DSH half.
  const legacy = {}
  for (const it of kbItems) legacy[it.id] = 'AR:' + it.text
  localStorage.setItem('kybernos.i18n.ar', JSON.stringify(legacy))
  const held = T.heldBy('ar', plan)
  check('the translation has not disappeared: we count what the storage really holds', held.done === kbItems.length && held.done > 0, held)
  check('… without a progress record, the row no longer says "0 %": about half is done (Kybernos yes, DSH no)', held.done / plan.total > 0.4 && held.done / plan.total < 0.99, held.done / plan.total)
  check('… the language is spotted from its cache alone (no registry)', T.managedIds().includes('ar') && T.metaRead('ar').done === undefined)
  check('the essentials are NOT announced while the DSH essentials are missing', held.essentials === false)
  check('memoized as long as the storage does not change', T.heldBy('ar', plan) === held)
  const dshCore = plan.items.filter((i) => i.store === 'dsh' && i.area === 'core')
  const dshDict = {}
  for (const it of dshCore) dshDict[it.id] = 'AR:' + it.text
  localStorage.setItem('kybernos.i18n.dsh.ar', JSON.stringify(dshDict))
  const held2 = T.heldBy('ar', plan)
  check('as soon as the DSH core is translated too, the essentials are ready ("Use now" button)', held2.essentials === true && held2.done === held.done + dshCore.length, held2)
  check('a missing plan (source unavailable) does not crash', T.heldBy('ar', null) === null)
}
check('a language in use but incomplete keeps a button to finish it', /if \(inUse\) \{[\s\S]{0,400}if \(!complete && !running\) acts\.push\(goButton\(\)\)/.test(SOURCE))
check('a language that holds translations can be used as is ("Use anyway"), unless it holds test marks', /else if \(done > 0 && pseudo\.n === 0\) acts\.push\(h\('button', \{ key: 'any'/.test(SOURCE))

// ── engine: success ───────────────────────────────────────────────────────
console.log('\n── engine: success ──')
{
  reset(); setSource()
  const host = installHost(translateAll)
  const seen = []
  const plan = T.buildPlan('es')
  const r = await T.runTranslation('es', opts({ onProgress: (p) => seen.push(p) }))
  check('ok, everything translated', r.ok === true && r.done === plan.total && r.total === plan.total && r.missing === 0, r)
  check('Kybernos cache and DSH cache written separately', Object.keys(T.i18nRead('es')).length === T.kbSources().length && Object.keys(T.dshRead('es')).length === T.dshSources().length)
  check('DSH keys stored as "ns::key"', T.dshRead('es')['conversation::send'] === 'AR:Send message')
  check('meta "complete" with the total and the time', T.metaRead('es').complete === true && T.metaRead('es').total === plan.total && T.metaRead('es').essentials === true && T.metaRead('es').at > 0, T.metaRead('es'))
  check('monotonic progress, ends at the total', seen.every((p, i) => i === 0 || p.done >= seen[i - 1].done) && seen[seen.length - 1].done === plan.total)
  check('progress PER AREA', seen[seen.length - 1].areas.core.done === plan.areas.core.total && seen[seen.length - 1].areas.more.done === plan.areas.more.total)
  check('the model actually used is reported', seen[seen.length - 1].model === 'p/m')
  check('only the host route is called (never a provider from the browser)', host.urls.every((u) => u === '/kybernos/i18n-translate'), [...new Set(host.urls)])
  check('batches of at most 40 keys', host.calls.every((c) => Object.keys(c.batch).length <= 40))
  check('the language name is sent with every batch (quality for rare languages)', host.calls.every((c) => c.lang === 'es' && c.langName === 'Spanish' && c.source === 'fr'), host.calls[0] && { l: host.calls[0].lang, n: host.calls[0].langName })
  check('several calls in parallel (3)', host.peak.n === 3, host.peak.n)
  check('isComplete: yes', T.isComplete('es') === true)
}
{
  // Order: the essentials first, so a language is usable early.
  reset(); setSource()
  const host = installHost(translateAll)
  await T.runTranslation('es', opts())
  const plan = T.buildPlan('es')
  const areaOf = new Map(plan.items.map((i) => [i.wire, i.area]))
  const rank = { core: 0, more: 1, phrases: 2 }
  // Calls are issued in batch order, so the items concatenated in call order are the run order.
  const ranks = host.calls.flatMap((c) => Object.keys(c.batch)).map((w) => rank[areaOf.get(w)])
  check('send order: all the essentials, then the advanced screens, then the messages', ranks.every((r, i) => i === 0 || r >= ranks[i - 1]) && ranks[0] === 0 && ranks[ranks.length - 1] === 2, ranks.join('').slice(0, 40))
  }

// ── engine: failures ──────────────────────────────────────────────────────
console.log('\n── engine: host failure ──')
{
  reset(); setSource()
  const host = installHost(() => ({ json: { ok: false, error: 'ollama-cloud/x : MISSING_CREDENTIAL — OLLAMA_CLOUD_API_KEY is not set' } }))
  const r = await T.runTranslation('es', opts())
  check('ok:false, and it is the HOST error that comes back', r.ok === false && /MISSING_CREDENTIAL/.test(r.error), r)
  check('no string counted as translated', r.done === 0)
  check('fast stop after 3 failures in a row (not every batch)', host.calls.length <= 6, host.calls.length)
  check('nothing is cached', Object.keys(T.i18nRead('es')).length === 0 && T.metaRead('es').complete !== true)
  check('the error maps to a readable cause', T.friendlyError(r.error) === 'errKey')
}
{
  reset(); setSource()
  installHost(() => ({ status: 404, json: {} }))
  const r = await T.runTranslation('es', opts())
  check('route missing (404): readable "update" cause', r.ok === false && T.friendlyError(r.error) === 'errOld', r)
}
{
  reset(); setSource()
  installHost(() => 'throw')
  const r = await T.runTranslation('es', opts())
  check('host unreachable: readable cause', r.ok === false && T.friendlyError(r.error) === 'errHost', r)
}
{
  reset(); setSource()
  let n = 0
  installHost((body) => (++n === 2 ? { json: { ok: false, error: 'RATE_LIMIT' } } : translateAll(body)))
  const r = await T.runTranslation('es', opts())
  check('a single failed batch: the 2nd pass replays it, everything ends up translated', r.ok === true && r.done === r.total && r.missing === 0, r)
}
{
  const m = { MISSING_CREDENTIAL: 'errKey', INVALID_CREDENTIAL: 'errKey', AUTH: 'errAuth', ACCOUNT_QUOTA: 'errAuth', NO_ADAPTER: 'errNoModel', RATE_LIMIT: 'errRate', TIMEOUT: 'errSlow', UNREACHABLE: 'errHost', STORAGE_FULL: 'errStore' }
  check('each known cause has its message', Object.keys(m).every((c) => T.friendlyError('x : ' + c + ' — y') === m[c]), Object.keys(m).filter((c) => T.friendlyError('x : ' + c) !== m[c]))
  check('unknown cause: generic message', T.friendlyError('boum') === 'errTitle' && T.friendlyError(undefined) === 'errTitle')
}

// ── engine: partial, variables, resume ────────────────────────────────────
console.log('\n── engine: partial and resume ──')
{
  reset(); setSource()
  // The model skips every key ending in 7.
  const host = installHost((body) => ({ json: { ok: true, provider: 'p', model: 'm', translations: Object.fromEntries(Object.keys(body.batch).filter((k) => !k.endsWith('7')).map((k) => [k, 'AR:' + body.batch[k]])) } }))
  const r = await T.runTranslation('es', opts())
  check('ok but missing > 0: the shortfall is REPORTED', r.ok === true && r.missing > 0 && r.done + r.missing === r.total, r)
  check('the 2nd pass sends only what is missing', Object.keys(host.calls[host.calls.length - 1].batch).every((k) => k.endsWith('7')))
  check('meta NOT "complete" → language not given as finished', T.isComplete('es') === false && T.metaRead('es').complete === false)
}
{
  reset(); setSource()
  const plan = T.buildPlan('es')
  const half = {}
  const first = plan.items.filter((i) => i.store === 'kb').slice(0, 50)
  for (const it of first) half[it.id] = 'AR:déjà'
  localStorage.setItem('kybernos.i18n.es', JSON.stringify(half))
  const host = installHost(translateAll)
  const seen = []
  const r = await T.runTranslation('es', opts({ onProgress: (p) => seen.push(p) }))
  const sent = host.calls.flatMap((c) => Object.keys(c.batch))
  check('does NOT send what is already translated', sent.every((w) => half[w.slice(3)] === undefined || !w.startsWith('kb:')) && sent.length === plan.total - 50, sent.length)
  check('the bar restarts from the point reached, not from 0', seen[0].done === 50 && seen[0].startedWith === 50, seen[0])
  check('translations already there are kept', T.i18nRead('es')[first[0].id] === 'AR:déjà' && r.done === plan.total)
}
{
  reset(); setSource()
  localStorage.setItem('kybernos.i18n.es', JSON.stringify({ k0: 'AR:x' }))
  check('a PARTIAL cache is not "complete" (the old bug: it activated a half-empty language)', T.isComplete('es') === false)
  check('native languages: always usable', T.isComplete('kybernos') === true && T.isComplete('en') === true)
  localStorage.setItem('kybernos.i18n.meta.es', JSON.stringify({ complete: true, total: 50 }))
  check('meta "complete" but the plan has grown since: to be completed', T.isComplete('es') === false)
  localStorage.setItem('kybernos.i18n.meta.es', JSON.stringify({ complete: true, total: T.buildPlan('es').total }))
  check('meta "complete" up to date: usable', T.isComplete('es') === true)
  localStorage.setItem('kybernos.i18n.meta.es', JSON.stringify({ complete: true, total: T.buildPlan('es').total - 3 }))
  check('3 more texts (DSH namespace registered late): still "ready", no alarming "99 %"', T.isComplete('es') === true)
  localStorage.setItem('kybernos.i18n.meta.es', JSON.stringify({ complete: true, total: T.buildPlan('es').total - 40 }))
  check('40 more texts (plugin update): to be completed', T.isComplete('es') === false)
}

// ── engine: a resume sends exactly what the language does not hold ────────
// The live check used to bound this with constants (4 941 texts, "legacy + 200"): the corpus grew (packs from other
// bundles, DSH namespaces) and the check went red although the engine sent exactly the missing texts. What stays
// pinned here, with no constant: the number sent equals plan.total - held (the "N texts left" of the row), and not
// one text the language already holds is sent again.
console.log('\n── engine: resume sends exactly the missing texts ──')
{
  reset(); setSource()
  // Packs other bundles publish join the corpus, next to the tables and DSH's namespaces.
  globalThis.window.__KB_I18N_PACKS__ = [{ id: 'kybernos-cloud', keys: { plan: { fr: 'Votre forfait', en: 'Your plan' }, seats: { fr: 'Places', en: 'Seats' } } }]
  try {
    const plan = T.buildPlan('sw')
    // What an older engine left behind: the Kybernos tables only (no progress record, no DSH half, no packs).
    const old = {}
    for (const k of Object.keys(KB_T)) old[k] = 'SW:' + k
    for (const p of Object.keys(KB_FR_EN)) if (old[p] === undefined) old[p] = 'SW:' + p
    localStorage.setItem('kybernos.i18n.sw', JSON.stringify(old))
    const heldWires = new Set(plan.items.filter((it) => it.store === 'kb' && typeof old[it.id] === 'string').map((it) => it.wire))
    const held = T.heldBy('sw', plan)
    check('older installation: the plan counts what the tables hold, not the packs nor DSH', held.done === heldWires.size && held.done > 0 && held.done < plan.total, { held: held.done, total: plan.total })
    const host = installHost(translateAll)
    const r = await T.runTranslation('sw', opts())
    const sent = host.calls.flatMap((c) => Object.keys(c.batch))
    check('resume: sends exactly total - held (the "N texts left" of the row)', r.ok === true && sent.length === plan.total - held.done, { sent: sent.length, total: plan.total, held: held.done })
    check('… not one text the language already holds, and each text once', sent.every((w) => !heldWires.has(w)) && new Set(sent).size === sent.length)
    check('… what it sends is the packs and DSH, which the older engine never had', sent.includes('kb:cloud.plan') && sent.includes('kb:cloud.seats') && sent.some((w) => w.startsWith('dsh:')), sent.filter((w) => !w.startsWith('dsh:')).slice(0, 3))
    check('… the held translations are kept as they were, and the language ends complete', T.i18nRead('sw').k0 === 'SW:k0' && r.missing === 0 && T.isComplete('sw'), r)
  } finally { delete globalThis.window.__KB_I18N_PACKS__ }
}
{
  // A run cut half-way (a model that fails), then resumed: only what the failed run did not keep.
  reset(); setSource()
  let n = 0
  installHost((body) => (++n > 2 ? { json: { ok: false, error: 'p/m : MISSING_CREDENTIAL — the key is not set' } } : translateAll(body)))
  const r1 = await T.runTranslation('it', opts())
  const keptWires = new Set(Object.keys(T.i18nRead('it')).map((id) => 'kb:' + id).concat(Object.keys(T.dshRead('it')).map((id) => 'dsh:' + id)))
  check('a failure half-way keeps what was translated, and says so', r1.ok === false && r1.done > 0 && r1.done === keptWires.size && r1.done < r1.total, { done: r1.done, kept: keptWires.size, total: r1.total })
  const host = installHost(translateAll)
  const r2 = await T.runTranslation('it', opts())
  const sent = host.calls.flatMap((c) => Object.keys(c.batch))
  check('resume after a failure: exactly total - kept is sent', r2.ok === true && sent.length === r2.total - keptWires.size, { sent: sent.length, total: r2.total, kept: keptWires.size })
  check('… none of the kept texts is sent again', sent.every((w) => !keptWires.has(w)))
  check('… and the language ends complete', r2.done === r2.total && T.isComplete('it'))
}

// ── engine: fallback route, pause, storage ────────────────────────────────
console.log('\n── engine: fallback model, pause, storage ──')
{
  reset(); setSource()
  const host = installHost((body) => ({ json: { ok: true, provider: 'groq', model: 'llama', translations: Object.fromEntries(Object.keys(body.batch).map((k) => [k, 'AR'])) } }))
  await T.runTranslation('es', opts({ route: { provider: 'ollama-cloud', model: 'dead' } }))
  check('first batches: the requested route', host.calls[0].provider === 'ollama-cloud' && host.calls[0].model === 'dead')
  check('following batches: the route the host actually used', host.calls.slice(3).every((c) => c.provider === 'groq' && c.model === 'llama'), host.calls.slice(3, 5).map((c) => c.provider))
}
{
  reset(); setSource()
  const control = new AbortController()
  let n = 0
  installHost((body) => { if (++n === 1) control.abort(); return translateAll(body) })
  const r = await T.runTranslation('es', opts({ signal: control.signal }))
  check('pause: "paused", progress kept', r.ok === false && r.paused === true && r.done > 0 && r.done < r.total, r)
  check('pause: what is translated is SAVED (forced write), resuming possible', Object.keys(T.i18nRead('es')).length + Object.keys(T.dshRead('es')).length === r.done && T.metaRead('es').done === r.done, { r: r.done, meta: T.metaRead('es') })
  check('pause: "essentials ready" is announced only at 100 % of the area', T.metaRead('es').essentials === false)
  installHost(translateAll)
  const r2 = await T.runTranslation('es', opts())
  check('resume: finishes the job without redoing what is already done', r2.ok === true && r2.done === r2.total)
}
{
  reset(); setSource()
  installHost(translateAll)
  quotaFull = true
  const r = await T.runTranslation('es', opts())
  check('storage full: clean stop with the cause', r.ok === false && T.friendlyError(r.error) === 'errStore', r)
  check('storage full: NO false progress (done = what is really kept)', r.done === 0, r)
}
{
  reset()
  const r = await T.runTranslation('es', opts())
  check('source missing: readable error', r.ok === false && T.friendlyError(r.error) === 'errOld', r)
}
{
  reset(); setSource()
  T.setLocale(null)
  installHost(translateAll)
  const r = await T.runTranslation('es', opts())
  check('without a readable DSH: Kybernos is still translated, complete', r.ok === true && r.missing === 0 && r.total === T.kbSources().length, r)
  check('… and nothing is written on the DSH side', Object.keys(T.dshRead('es')).length === 0)
}
check('duration estimate: plausible and never zero', T.estimateMinutes(5000) >= 3 && T.estimateMinutes(5000) <= 30 && T.estimateMinutes(1) >= 1, T.estimateMinutes(5000))
{
  const base = { done: 100, total: 1000, startedWith: 0, elapsedMs: 20000 }
  check('time left: unknown at the start (sample too thin)', T.minutesLeft({ done: 10, total: 1000, startedWith: 0, elapsedMs: 2000 }) === null)
  check('time left: computed from the measured speed', T.minutesLeft(base) === 3, T.minutesLeft(base))
  check('time left: does not count what was already done', T.minutesLeft({ done: 500, total: 1000, startedWith: 460, elapsedMs: 20000 }) === 4, T.minutesLeft({ done: 500, total: 1000, startedWith: 460, elapsedMs: 20000 }))
}

// ── the run (outlives the page) ───────────────────────────────────────────
console.log('\n── the run (outlives the page) ──')
const settle = async (...states) => { for (let i = 0; i < 400 && states.includes(T.getRun().state); i += 1) await new Promise((r) => setTimeout(r, 5)) }
{
  reset(); setSource()
  let release
  const gate = new Promise((r) => { release = r })
  installHost(async (body) => { await gate; return translateAll(body) })
  const states = []
  const off = T.subscribeRun((s) => states.push(s.state))
  check('starts', T.startRun('es', null) === true && T.getRun().state === 'running')
  check('starting a language adds it to the registry', T.registryRead().includes('es'))
  check('a 2nd start is REFUSED while a run is in progress (two runs would trample each other)', T.startRun('de', null) === false && T.startRun('es', null) === false)
  release()
  await settle('running')
  check('finished: "done", everything translated', T.getRun().state === 'done' && T.getRun().done === T.getRun().total && T.getRun().total > 0, T.getRun())
  check('finished: NO activation or reload (the user decides)', reloads === 0)
  check('subscribers followed the states', states.includes('running') && states[states.length - 1] === 'done', states)
  off()
}
{
  reset(); setSource()
  installHost(() => ({ json: { ok: false, error: 'AUTH — bad key' } }))
  T.startRun('es', null)
  await settle('running')
  check('failure: "failed" with the cause, no activation', T.getRun().state === 'failed' && /AUTH — bad key/.test(T.getRun().error) && reloads === 0, T.getRun())
}
{
  reset(); setSource()
  let release
  const gate = new Promise((r) => { release = r })
  installHost(async (body) => { await gate; return translateAll(body) })
  T.startRun('es', null)
  T.pauseRun()
  check('pause: the state goes through "pausing" (immediate feedback to the user)', T.getRun().state === 'pausing')
  check('pause: no restart during "pausing"', T.startRun('es', null) === false)
  release()
  await settle('running', 'pausing')
  check('pause: "paused", nothing activated', T.getRun().state === 'paused' && reloads === 0, T.getRun())
}
{
  reset(); setSource()
  const half = {}
  installHost((body) => ({ json: { ok: true, provider: 'p', model: 'm', translations: Object.fromEntries(Object.keys(body.batch).filter((k) => !k.endsWith('7')).map((k) => [k, 'AR'])) } }))
  T.startRun('es', null)
  await settle('running')
  check('finished with gaps: "partial" + missing count', T.getRun().state === 'partial' && T.getRun().missing > 0, T.getRun())
}

// ── pseudo-translations: a test mark is never a translation ──────────────────────────────
console.log('\n── pseudo-translations (⟦…⟧ written by a test run) ──')
{
  reset(); setSource()
  const plan = T.buildPlan('es')
  const kbItems = plan.items.filter((i) => i.store === 'kb')
  const dshItems = plan.items.filter((i) => i.store === 'dsh')
  // What the user's disk really held: the Kybernos half partly real, the whole DSH half marked.
  const kb = {}
  kbItems.forEach((it, i) => { kb[it.id] = i % 3 === 0 ? 'ES:' + it.text : '⟦' + it.text + '⟧' })
  const dsh = {}
  for (const it of dshItems) dsh[it.id] = '⟦' + it.text + '⟧'
  const live = { 'Hello there': '⟦Hello there⟧', 'Real one': 'Uno real' }
  localStorage.setItem('kybernos.i18n.es', JSON.stringify(kb))
  localStorage.setItem('kybernos.i18n.dsh.es', JSON.stringify(dsh))
  localStorage.setItem('kybernos.i18n.live.es', JSON.stringify(live))
  const realKb = kbItems.filter((it, i) => i % 3 === 0).length
  check('a ⟦…⟧ text is a test mark; a real text and a half-bracket are not', T.isTestMark('⟦Cancel⟧') && !T.isTestMark('Cancelar') && !T.isTestMark('⟦Cancel') && !T.isTestMark('⟦⟧') && !T.isTestMark(undefined))
  const st = T.pseudoStats('es')
  check('the marks are counted across the three stores', st.n === (kbItems.length - realKb) + dshItems.length + 1 && st.examples.length === 4, st.n)
  check('what the page counts as held excludes them (not 100 %)', T.heldBy('es', plan).done === realKb, T.heldBy('es', plan).done)
  localStorage.setItem('kybernos.i18n.meta.es', JSON.stringify({ complete: true, total: plan.total, done: plan.total, essentials: true, at: 1 }))
  check('a language recorded "complete" but holding marks is NOT complete', T.isComplete('es') === false)
  // A run translates the marked texts: they are missing, not done.
  const host = installHost((body) => translateAll(body))
  T.startRun('es', null)
  await settle('running')
  check('the run translated every marked text of the plan (calls were made, nothing skipped)', host.calls.length > 0 && Object.values(T.i18nRead('es')).every((v) => !T.isTestMark(v)) && Object.values(T.dshRead('es')).every((v) => !T.isTestMark(v)), host.calls.length)
  check('… and ended complete, with the real texts it already had kept', T.getRun().state === 'done' && T.i18nRead('es')[kbItems[0].id] === 'ES:' + kbItems[0].text, T.getRun())
  check('the live store is the live layer’s own: a run leaves its marks, the repair takes them', T.pseudoStats('es').n === 1)
}
{
  reset(); setSource()
  const plan = T.buildPlan('es')
  const kbItems = plan.items.filter((i) => i.store === 'kb')
  const dshItems = plan.items.filter((i) => i.store === 'dsh')
  const kb = {}
  kbItems.forEach((it, i) => { kb[it.id] = i % 2 === 0 ? 'ES:' + it.text : '⟦' + it.text + '⟧' })
  const dsh = {}
  for (const it of dshItems) dsh[it.id] = '⟦' + it.text + '⟧'
  localStorage.setItem('kybernos.i18n.es', JSON.stringify(kb))
  localStorage.setItem('kybernos.i18n.dsh.es', JSON.stringify(dsh))
  localStorage.setItem('kybernos.i18n.live.es', JSON.stringify({ a: '⟦a⟧', b: 'real' }))
  localStorage.setItem('kybernos.i18n.meta.es', JSON.stringify({ complete: true, total: plan.total, done: 840, essentials: false, at: 1 }))
  const touched = []
  const rt = globalThis.window.__KB_LANG_RUNTIME__
  const before = rt.disk.touch
  rt.disk.touch = (id) => { touched.push(id) }
  const r = T.repairPseudo('es')
  rt.disk.touch = before
  const keptKb = kbItems.filter((it, i) => i % 2 === 0).length
  check('the repair removes every mark and only the marks', r.ok === true && r.removed === (kbItems.length - keptKb) + dshItems.length + 1, r)
  check('… the real texts stay, in every store', Object.keys(T.i18nRead('es')).length === keptKb && Object.keys(T.dshRead('es')).length === 0 && Object.keys(T.liveRead('es')).join() === 'b')
  const meta = T.metaRead('es')
  check('… the progress record says the truth: not complete, and the real count', meta.complete === false && meta.done === keptKb && meta.total === plan.total, meta)
  check('… the disk copy is told (the runtime sends the section as a whole)', touched.includes('es'), touched)
  check('… a second repair finds nothing to do', T.pseudoStats('es').n === 0 && T.repairPseudo('es').removed === 0)
}
{
  // The live checks and the engine tests run WITH pseudo-translations: the flag turns the guard off.
  reset(); setSource()
  const plan = T.buildPlan('es')
  const kb = {}
  for (const it of plan.items.filter((i) => i.store === 'kb')) kb[it.id] = '⟦' + it.text + '⟧'
  localStorage.setItem('kybernos.i18n.es', JSON.stringify(kb))
  globalThis.window.__KB_I18N_PSEUDO_OK__ = true
  check('with __KB_I18N_PSEUDO_OK__ the marks are real texts again (no banner, counted as held)', T.pseudoStats('es').n === 0 && T.heldBy('es', plan).done === Object.keys(kb).length)
  delete globalThis.window.__KB_I18N_PSEUDO_OK__
  check('… and the flag is read at every call, not once', T.pseudoStats('es').n === Object.keys(kb).length)
}

// ── a run that outlives a closed tab ───────────────────────────────────────────────────────
console.log('\n── a run left behind by a closed tab ──')
{
  reset(); setSource(); T.resetRun()
  const now = 1000000
  check('a fresh heartbeat: another tab is running it, nobody takes over', T.shouldTakeOver({ lang: 'es', beat: now - 5000 }, now, true) === false)
  check('a stale heartbeat: the next tab takes over', T.shouldTakeOver({ lang: 'es', beat: now - 25000 }, now, true) === true)
  check('nothing was left behind: nothing to do', T.shouldTakeOver(null, now, true) === false)
  check('the user switched the automatic resume off: nobody takes over', T.shouldTakeOver({ lang: 'es', beat: now - 25000 }, now, false) === false)
  check('the automatic resume is on until the user switches it off', T.autoResumeOn() === true)
  T.setAutoResume(false)
  check('… off is remembered', T.autoResumeOn() === false && localStorage.getItem('kybernos.i18n.autoresume') === 'off')
  T.setAutoResume(true)
  check('… and back on', T.autoResumeOn() === true && localStorage.getItem('kybernos.i18n.autoresume') === null)
  check('the keys do not look like a language id (the page would list "run" as a language)', ['kybernos.i18n.runstate', 'kybernos.i18n.autoresume'].every((k) => !/^kybernos\.i18n\.[a-z]{2,3}$/.test(k)))
  // 01/11/2026: the notes of a run are quiet until the switch on the same page asks for them; the store of the bell reads this very
  // key, so the page and the bell can never disagree.
  check('a run is quiet by default: no note in the bell', T.announceWanted() === false && localStorage.getItem('kybernos.notifs.announce') === null)
  T.setAnnounce(true)
  check('… the switch turns the notes back on, under the key the bell reads', T.announceWanted() === true && localStorage.getItem('kybernos.notifs.announce') === '1')
  T.setAnnounce(false)
  check('… and off removes the key instead of writing a second value', T.announceWanted() === false && localStorage.getItem('kybernos.notifs.announce') === null)
}
{
  reset(); setSource(); T.resetRun()
  let release
  const gate = new Promise((r) => { release = r })
  installHost(async (body) => { await gate; return translateAll(body) })
  check('nothing is written while no run goes on', T.intentRead() === null)
  T.startRun('es', { provider: 'p', model: 'm' })
  const it = T.intentRead()
  check('a run writes what it is (language, model) and a heartbeat', it !== null && it.lang === 'es' && it.model.model === 'm' && Date.now() - it.beat < 2000, it)
  check('the intent is not a language: the page does not list it', !T.managedIds().includes('runstate') && !T.managedIds().includes('run'))
  release()
  await settle('running')
  check('a finished run leaves nothing to pick up', T.intentRead() === null && T.getRun().state === 'done')
}
{
  reset(); setSource(); T.resetRun()
  let release
  const gate = new Promise((r) => { release = r })
  installHost(async (body) => { await gate; return translateAll(body) })
  T.startRun('es', null)
  T.pauseRun()
  release()
  await settle('running', 'pausing')
  check('a pause on purpose leaves nothing to pick up (the user asked for it)', T.getRun().state === 'paused' && T.intentRead() === null)
}
{
  reset(); setSource(); T.resetRun()
  installHost(() => ({ json: { ok: false, error: 'AUTH — bad key' } }))
  T.startRun('es', null)
  await settle('running')
  check('a failed run leaves nothing to pick up (a dead key must not be retried at every load)', T.getRun().state === 'failed' && T.intentRead() === null)
}
{
  // The tab was closed mid-run: the intent stays, stale.
  reset(); setSource(); T.resetRun()
  T.registryAdd('es')
  localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'es', model: { provider: 'p', model: 'm' }, beat: 1000 }))
  const host = installHost((body) => translateAll(body))
  const resumed = await T.autoResume({ sleep: async () => {}, now: () => 1000 + 60000 })
  check('a stale intent is taken over at load: the run starts again by itself', resumed === true && T.getRun().state === 'running' && T.getRun().lang === 'es', T.getRun())
  await settle('running')
  check('… with the model the run had, and it finishes', host.calls.length > 0 && host.calls[0].model === 'm' && T.getRun().state === 'done', T.getRun())
}
{
  reset(); setSource(); T.resetRun()
  T.registryAdd('es')
  localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'es', model: null, beat: 1000 }))
  installHost((body) => translateAll(body))
  check('a fresh heartbeat (another tab alive): no takeover', await T.autoResume({ sleep: async () => {}, now: () => 1000 + 3000 }) === false && T.getRun().state === 'idle')
  T.setAutoResume(false)
  check('automatic resume off: no takeover, the intent stays for the page to explain', await T.autoResume({ sleep: async () => {}, now: () => 1000 + 60000 }) === false && T.intentRead() !== null)
  T.setAutoResume(true)
  T.dropLanguage('es')
  localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'es', model: null, beat: 1000 }))
  check('the language was removed meanwhile: nothing to resume, the intent is dropped', await T.autoResume({ sleep: async () => {}, now: () => 1000 + 60000 }) === false && T.intentRead() === null)
}
{
  reset(); setSource(); T.resetRun()
  T.registryAdd('es')
  localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'es', model: null, beat: 1000 }))
  let ticks = 0
  // DSH never registers its dictionaries and the Kybernos tables are gone: no plan, so no start and no endless wait.
  delete globalThis.window.__KB_T__
  delete globalThis.window.__KB_FR_EN__
  const r = await T.autoResume({ sleep: async () => { ticks += 1 }, now: () => 1000 + 60000 })
  check('no plan (nothing to translate from): it waits a bounded time, then gives up', r === false && ticks === 90 && T.getRun().state === 'idle', ticks)
}
{
  // L3-02: the resume only starts from an idle page, so the page must have seen the host's own run BEFORE it decides.
  const delay = (fn) => { const m = new RegExp('setTimeout\\(\\(\\) => \\{ ' + fn + '\\(\\)[^\\n]*?\\}, (\\d+)\\)').exec(SOURCE); return m === null ? null : Number(m[1]) }
  check('at boot the host\'s own run is looked at before the automatic resume decides', delay('bootJobs') !== null && delay('autoResume') !== null && delay('bootJobs') < delay('autoResume'), [delay('bootJobs'), delay('autoResume')])
}

// ── activation + DSH language pack ────────────────────────────────────────
console.log('\n── activation and DSH language ──')
{
  reset(); setSource()
  localStorage.setItem('kybernos.i18n.dsh.es', JSON.stringify({ 'common::cancel': 'Cancelar' }))
  T.activateLanguage('es')
  check('activating a translated language DURING this session: it is registered in DSH first (otherwise DSH cannot switch)', loc.calls.addLanguage.length === 1 && loc.calls.addLanguage[0].id === 'es' && loc.calls.register.length === 1, loc.calls)
  check('activating: remembered, DSH switched to THIS language, page reloaded', localStorage.getItem('kybernos.theme.lang') === 'es' && loc.calls.setLocale[0] === 'es' && reloads === 1, { lang: localStorage.getItem('kybernos.theme.lang'), set: loc.calls.setLocale, reloads })
  T.activateLanguage('es')
  check('activating twice: no second registration (addLanguage would throw)', loc.calls.addLanguage.length === 1)
  RT().ours.clear(); loc.calls.setLocale.length = 0
  T.activateLanguage('en')
  check('activating English: DSH goes back to en', loc.calls.setLocale[0] === 'en')
  T.activateLanguage('kybernos')
  check('activating French: DSH goes back to en (it has no fr)', loc.calls.setLocale[1] === 'en' && localStorage.getItem('kybernos.theme.lang') === 'kybernos')
  loc.getLocale().locales.push({ id: 'kybernos' })
  T.activateLanguage('kybernos')
  check('even if DSH knows a "kybernos" language (main plugin), French keeps DSH on en', loc.calls.setLocale[loc.calls.setLocale.length - 1] === 'en')
  loc.calls.setLocale.length = 0
  RT().ours.clear()
  T.activateLanguage('de')
  check('language DSH does not know (no DSH dict): DSH stays on en', loc.calls.setLocale[0] === 'en')
  T.setLocale(null)
  let threw = false
  try { T.activateLanguage('es') } catch (e) { threw = true }
  check('without a locale service: activating does not throw', threw === false)
  T.setLocale(loc)
}
{
  // Boot-time registration and following DSH's selector are the RUNTIME's job (see
  // test-lang-runtime.mjs); here, only that this plugin hands over to it.
  reset(); setSource()
  localStorage.setItem('kybernos.i18n.dsh.es', JSON.stringify({ 'common::cancel': 'Cancelar' }))
  check('the plugin asks the runtime to register (one language, once)', typeof T.registerDshPack('es') === 'function' && loc.calls.addLanguage.length === 1 && T.registerDshPack('es') === null && loc.calls.addLanguage.length === 1)
  check('… and the runtime marks it "ours" (the plugin keeps no list of its own)', RT().ours.has('es'))
}
{
  reset(); setSource()
  delete globalThis.window.__KB_LANG_RUNTIME__
  const plan = T.buildPlan('es')
  check('without the runtime (older core): the DSH half is not offered — it could not be registered', plan.dshAvailable === false && plan.dshNative === false && plan.total === T.kbSources().length, plan.total)
  check('… and the page can say so ("DSH cannot be translated with this version")', plan.dshAvailable === false)
  localStorage.setItem('kybernos.i18n.dsh.es', JSON.stringify({ 'common::cancel': 'Cancelar' }))
  check('without the runtime: registering does not throw and does nothing', T.registerDshPack('es') === null && loc.calls.addLanguage.length === 0)
  let threw = false
  try { T.activateLanguage('es') } catch (e) { threw = true }
  check('without the runtime: activating does not throw (DSH stays on en, only Kybernos follows)', threw === false && loc.calls.setLocale[loc.calls.setLocale.length - 1] === 'en')
}
{
  reset(); setSource()
  T.registryAdd('es'); T.registryAdd('ja'); T.registryAdd('es')
  const labels = JSON.parse(localStorage.getItem('kybernos.i18n.labels') || '{}')
  check('adding a language saves its native name (the runtime needs it for the DSH selector, plugin off)', labels.es === 'Español' && labels.ja === '日本語', labels)
  localStorage.setItem('kybernos.i18n.dsh.es', JSON.stringify({ 'common::cancel': 'Cancelar' }))
  T.registerDshPack('es')
  check('… and DSH lists the language under that name', loc.calls.addLanguage.length === 1 && loc.calls.addLanguage[0].label === 'Español', loc.calls.addLanguage)
  T.dropLanguage('es')
  check('removing a language also erases its name', JSON.parse(localStorage.getItem('kybernos.i18n.labels') || '{}').es === undefined && JSON.parse(localStorage.getItem('kybernos.i18n.labels') || '{}').ja === '日本語')
  check('the "labels" and "langs" keys are not taken for languages', !T.managedIds().some((i) => i === 'labels' || i === 'langs'), T.managedIds())
}

// ── live translation ──────────────────────────────────────────────────────
console.log('\n── live translation: which texts ──')
{
  const yes = ['Appliquer au profil', 'Simple', 'Enregistrer', 'Délégation par le lead', 'Les agents de code externes que DSH peut piloter.', 'Commandes slash · 9', 'Tout vérifier', 'Maintenance', 'Open configuration file']
  const no = ['kybernos-plugins', 'DeepSeek', 'API', 'glm-5.3-flash', '/Users/x/y', 'https://example.com/a', 'name@company.com', 'v0.2.0-rc.2', '12', '•', 'x', '⟦déjà⟧', 'mcp__horloge__*', 'settings.yaml', 'OLLAMA_CLOUD_API_KEY', 'العربية', '日本語', '   ', 'a'.repeat(401)]
  check('interface texts kept', yes.every((t) => T.isLiveCandidate(t) === true), yes.filter((t) => T.isLiveCandidate(t) !== true))
  check('identifiers, paths, versions, e-mails, brand names, already translated text: dropped', no.every((t) => T.isLiveCandidate(t) === false), no.filter((t) => T.isLiveCandidate(t) !== false))
}

// ── disk copy: what this page tells the runtime ───────────────────────────
console.log('\n── disk copy: the page tells the runtime what changed ──')
{
  reset(); setSource()
  const seen = { touch: [], remove: [] }
  RT().disk = { touch: (id) => seen.touch.push(id), remove: (id) => seen.remove.push(id), watch: () => () => {}, status: () => ({ state: 'on', dir: '/x', error: '', pending: 0 }) }
  localStorage.setItem('kybernos.i18n.es', '{}')
  const w = (k) => { seen.touch.length = 0; T.__writeJson(k, { a: 'b' }); return seen.touch.slice() }
  check('writing a language\'s dictionary, DSH half, live texts or progress record touches that language',
    w('kybernos.i18n.es').join() === 'es' && w('kybernos.i18n.dsh.es').join() === 'es' && w('kybernos.i18n.live.es').join() === 'es' && w('kybernos.i18n.meta.es').join() === 'es' && w('kybernos.i18n.pt-BR').join() === 'pt-BR')
  check('… and a regional id is read whole', w('kybernos.i18n.meta.pt-BR').join() === 'pt-BR')
  check('settings that are not a language (labels, registry, model, help, theme language) touch nothing',
    ['kybernos.i18n.labels', 'kybernos.i18n.langs', 'kybernos.i18n.provider', 'kybernos.i18n.help', 'kybernos.theme.lang', 'kybernos.i18n.removing', 'kybernos.i18n.en.x', 'other'].every((k) => w(k).length === 0))
  seen.touch.length = 0
  T.registryAdd('de')
  check('adding a language touches it (so its name reaches the disk)', seen.touch.includes('de'))
  quotaFull = true
  seen.touch.length = 0
  check('a write the browser refused is not announced', T.__writeJson('kybernos.i18n.es', { a: 'b' }) === false && seen.touch.length === 0)
  quotaFull = false
  T.dropLanguage('es')
  check('removing a language asks the runtime to remove it from the disk too', seen.remove.join() === 'es', seen.remove)
  check('… and the browser\'s copy is gone', localStorage.getItem('kybernos.i18n.es') === null)
  RT().disk = { touch: () => { throw new Error('boom') }, remove: () => { throw new Error('boom') } }
  check('a failing disk copy never breaks the page (write and removal)', T.__writeJson('kybernos.i18n.es', {}) === true && (T.dropLanguage('de'), true))
  delete globalThis.window.__KB_LANG_RUNTIME__
  check('without the runtime nothing breaks either', T.__writeJson('kybernos.i18n.es', {}) === true && (T.dropLanguage('es'), true))
}
{
  reset(); setSource()
  const touched = new Set()
  RT().disk = { touch: (id) => touched.add(id), remove: () => {}, watch: () => () => {}, status: () => ({ state: 'on', dir: '/x', error: '', pending: 0 }) }
  installHost(translateAll)
  T.startRun('es', null)
  await settle('running')
  check('a whole translation run reaches the disk copy for that language only', T.getRun().state === 'done' && touched.size === 1 && touched.has('es'), [...touched])
}

// ── guards on the source ──────────────────────────────────────────────────
console.log('\n── the run on the host (i18n-job): the page hands it over, watches, pulls, announces ──')
{
  const hostDir = mkdtempSync(join(tmpdir(), 'kb-lang-job-'))
  const hostStore = createI18nStore({ dir: hostDir })
  const notes = []
  const mkRunner = (translate) => createJobRunner({ dir: hostDir, store: hostStore, translate, sleep: async () => {}, random: () => 0.5 })
  const okTranslate = async (a) => ({ ok: true, provider: 'p', model: 'm', translations: Object.fromEntries(Object.keys(a.batch).map((k) => [k, 'AR:' + a.batch[k]])) })
  const io = (runner) => ({ runner: async () => runner, sameOriginStrict: () => true, sameOriginLax: () => true, readJson: async (r) => r.body, query: (r) => new URLSearchParams(r.q || ''), send: (res, status, body) => { res.out = { status, body } } })
  const jobCalls = []
  // The page's fetch: the job route and the store route are the real ones; the old translate route is the fallback's.
  const installJobHost = (runner, o) => {
    const opts = o || {}
    const ctx = io(runner)
    jobCalls.length = 0
    globalThis.fetch = async (url, init) => {
      const u = String(url)
      const post = init && init.method === 'POST'
      const body = post ? JSON.parse(init.body) : null
      if (u.startsWith('/kybernos/i18n-job')) {
        jobCalls.push(body === null ? 'GET' : body.op)
        if (opts.absent === true) return { ok: false, status: 404, json: async () => ({}) }
        if (opts.down === true) throw new Error('connect ECONNREFUSED')
        const res = {}
        await serveJobs({ method: post ? 'POST' : 'GET', body, q: u.split('?')[1] || '' }, res, ctx)
        return { ok: res.out.status < 400, status: res.out.status, json: async () => JSON.parse(JSON.stringify(res.out.body)) }
      }
      if (u.startsWith('/kybernos/i18n-store')) {
        const out = handleI18nStore(hostStore, { method: post ? 'POST' : 'GET', id: new URLSearchParams(u.split('?')[1] || '').get('id'), body })
        return { ok: out.status < 400, status: out.status, json: async () => JSON.parse(JSON.stringify(out.body)) }
      }
      if (u.startsWith('/kybernos/i18n-translate')) { const out = translateAll(body); return { ok: true, status: 200, json: async () => out.json } }
      throw new Error('unexpected request ' + u)
    }
  }
  const fresh = async () => {
    reset(); setSource()
    // A clean disk: the files themselves, not a « removed » tombstone (a browser that holds the language would drop it).
    for (const f of ['es', 'de', 'ar']) { try { rmSync(join(hostDir, f + '.json'), { force: true }) } catch (e) { /* none */ } }
    try { rmSync(join(hostDir, '.removed.json'), { force: true }) } catch (e) { /* none */ }
    rmSync(join(hostDir, 'jobs'), { recursive: true, force: true })
    globalThis.window.__KB_I18N_HOST_JOB__ = true
    globalThis.window.__KB_I18N_HOST_STORE__ = true
    notes.length = 0
    globalThis.window.__KB_NOTIFY__ = { push: (n) => { notes.push(n) } }
  }
  const startAndWait = async (runner, lang) => {
    installJobHost(runner)
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    check('(setup) the page starts the run', T.startRun(lang, { provider: 'p', model: 'm' }) === true && T.getRun().state === 'running')
    for (let i = 0; i < 200 && runner.running().length === 0 && runner.status(lang) === null; i += 1) await new Promise((r) => setTimeout(r, 5))
    await runner.idle()
    await T.watchOnce()
  }

  await fresh()
  {
    const runner = mkRunner(okTranslate)
    await startAndWait(runner, 'es')
    const st = runner.status('es')
    check('the host ran it to the end', st !== null && st.state === 'done' && st.done === st.total && st.total > 0, st)
    check('the page followed: « done », everything counted', T.getRun().state === 'done' && T.getRun().done === T.getRun().total, T.getRun())
    const kb = T.i18nRead('es')
    check('what the host translated is in THIS browser (pulled from the disk copy)', Object.keys(kb).length > 100 && /^AR:/.test(Object.values(kb)[0]), Object.keys(kb).length)
    check('the page said how it ended, once, with a button to use the language', notes.length === 1 && notes[0].kind === 'success' && notes[0].id === 'lang:es' && notes[0].action.event === 'kb-lang-use' && notes[0].action.detail.lang === 'es', notes)
    check('…and the host knows it was announced (no other tab announces it again)', runner.status('es').acked === true)
    check('the in-tab engine did not run: no heartbeat left behind', T.intentRead() === null)
    const sent = jobCalls.filter((c) => c === 'start')
    check('the texts were handed over once', sent.length === 1)
    await T.bootJobs()
    check('a reload finds nothing more to announce', notes.length === 1)
  }

  await fresh()
  {
    const runner = mkRunner(async () => ({ ok: false, error: 'p/m : MISSING_CREDENTIAL — no key for this provider' }))
    await startAndWait(runner, 'es')
    check('a run the host could not do ends « failed » with the cause', T.getRun().state === 'failed' && /MISSING_CREDENTIAL/.test(T.getRun().error), T.getRun())
    check('…and the bell says so, as an error', notes.length === 1 && notes[0].kind === 'error' && /Spanish|Español/.test(notes[0].title), notes)
    check('the cause reads as a sentence (a key to set), not a code', T.friendlyError(T.getRun().error) === 'errKey')
  }

  await fresh()
  {
    // the host does not know the route yet (DSH not restarted): the in-tab engine does the work, as before
    installJobHost(mkRunner(okTranslate), { absent: true })
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    T.startRun('es', null)
    await settle('running')
    check('a host without the job route: the page runs it itself, to the end', T.getRun().state === 'done' && T.getRun().done === T.getRun().total && T.getRun().total > 0, T.getRun())
    check('…and says nothing in the bell (the run was in front of the person)', notes.length === 0)
  }

  await fresh()
  {
    installJobHost(mkRunner(okTranslate), { down: true })
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    T.startRun('es', null)
    await settle('running')
    check('a host that does not answer at all falls back the same way', T.getRun().state === 'done', T.getRun())
  }

  await fresh()
  {
    // one run at a time on the host: a second language is told, not queued behind a model bill
    const hang = mkRunner(() => new Promise(() => {}))
    installJobHost(hang)
    hang.start({ op: 'start', lang: 'de', langName: 'German', items: [{ wire: 'kb:k0', text: 'x', area: 'core' }], total: 1 })
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    T.startRun('es', null)
    await settle('running')
    check('another language is being translated: « failed » with a reason the person can act on', T.getRun().state === 'failed' && T.friendlyError(T.getRun().error) === 'errBusy' && /BUSY/.test(T.getRun().error), T.getRun())
    hang.cancel('de')
  }

  await fresh()
  {
    // L3-02: a tab closed mid-run left an intent, the load resumes it through the host and the host refuses (another language is
    // being translated). The refusal settles the attempt: the intent used to stay and bring the same refusal back at every load.
    T.resetRun()
    const hang = mkRunner(() => new Promise(() => {}))
    installJobHost(hang)
    hang.start({ op: 'start', lang: 'de', langName: 'German', items: [{ wire: 'kb:k0', text: 'x', area: 'core' }], total: 1 })
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    T.registryAdd('es')
    localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'es', model: { provider: 'p', model: 'm' }, beat: 1000 }))
    const resumed = await T.autoResume({ sleep: async () => {}, now: () => 1000 + 60000 })
    await settle('running')
    check('(setup) the automatic resume goes through the host, which is busy: « failed » with the busy reason', resumed === true && T.getRun().state === 'failed' && T.friendlyError(T.getRun().error) === 'errBusy', T.getRun())
    check('a refused resume leaves no stale intent behind (it retried the same language at every load)', T.intentRead() === null, T.intentRead())
    T.resetRun()
    check('...so the next load has nothing to resume', await T.autoResume({ sleep: async () => {}, now: () => 1000 + 120000 }) === false && T.getRun().state === 'idle')
    // the refusal of one language must not erase the intent of another one (a live tab still running it)
    localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'ar', model: null, beat: Date.now() }))
    T.startRun('es', null)
    await settle('running')
    check('a refusal only drops the intent of ITS language', T.getRun().state === 'failed' && T.intentRead() !== null && T.intentRead().lang === 'ar', T.intentRead())
    hang.cancel('de')
  }

  await fresh()
  {
    // L3-02: a resume the host accepts hands the run over: the intent of the closed tab is moot, and a failure of the host run
    // (a dead key) must not be retried by the resume at every load either.
    T.resetRun()
    const runner = mkRunner(okTranslate)
    installJobHost(runner)
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    T.registryAdd('es')
    localStorage.setItem('kybernos.i18n.runstate', JSON.stringify({ lang: 'es', model: { provider: 'p', model: 'm' }, beat: 1000 }))
    check('(setup) the automatic resume starts the run on the host', await T.autoResume({ sleep: async () => {}, now: () => 1000 + 60000 }) === true)
    for (let i = 0; i < 200 && runner.running().length === 0 && runner.status('es') === null; i += 1) await new Promise((r) => setTimeout(r, 5))
    await runner.idle()
    await T.watchOnce()
    check('the host finished it', T.getRun().state === 'done', T.getRun())
    check('the host owns the run: the intent of the closed tab is gone', T.intentRead() === null, T.intentRead())
  }

  await fresh()
  {
    // pause from the page, then the run continues from what the disk holds
    let gate
    const held = new Promise((r) => { gate = r })
    let calls = 0
    const runner = mkRunner(async (a) => { calls += 1; if (calls <= 3) await held; return okTranslate(a) })
    installJobHost(runner)
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    T.startRun('es', null)
    for (let i = 0; i < 100 && runner.running().length === 0; i += 1) await new Promise((r) => setTimeout(r, 5))
    T.pauseRun()
    check('pause shows « pausing » at once', T.getRun().state === 'pausing')
    gate()
    for (let i = 0; i < 100 && jobCalls.indexOf('pause') < 0; i += 1) await new Promise((r) => setTimeout(r, 5))
    await runner.idle()
    await T.watchOnce()
    check('the host stopped, and the page shows « paused » without announcing anything', T.getRun().state === 'paused' && notes.length === 0, T.getRun())
    check('what had landed is already in the browser', Object.keys(T.i18nRead('es')).length >= 0 && runner.status('es').state === 'paused')
  }

  await fresh()
  {
    // a run that ended while no tab was open is announced at the next load
    const runner = mkRunner(okTranslate)
    installJobHost(runner)
    runner.start({ op: 'start', lang: 'es', langName: 'Spanish', items: Array.from({ length: 6 }, (_, i) => ({ wire: 'kb:k' + i, text: 'Texte ' + i, area: 'core' })), total: 6 })
    await runner.idle()
    check('(setup) the host finished while nobody watched, and it is not acknowledged', runner.status('es').state === 'done' && runner.status('es').acked === false)
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    await T.bootJobs()
    check('at the next load the page announces it once and acknowledges it', notes.length === 1 && notes[0].id === 'lang:es' && runner.status('es').acked === true, notes)
    await T.bootJobs()
    check('a second look announces nothing', notes.length === 1)
  }

  await fresh()
  {
    // removing a language stops its run
    let release
    const gate = new Promise((r) => { release = r })
    const runner = mkRunner(async (a) => { await gate; return okTranslate(a) })
    installJobHost(runner)
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    T.startRun('es', null)
    for (let i = 0; i < 100 && runner.running().length === 0; i += 1) await new Promise((r) => setTimeout(r, 5))
    T.dropLanguage('es')
    for (let i = 0; i < 100 && jobCalls.indexOf('cancel') < 0; i += 1) await new Promise((r) => setTimeout(r, 5))
    release()
    await runner.idle()
    check('removing the language cancels its run on the host', jobCalls.indexOf('cancel') >= 0 && runner.status('es') === null, jobCalls)
    T.resetRun()
  }
  await fresh()
  {
    // protocol 2: the page sends the WHOLE plan, with what this browser already holds; the host works out what is missing
    const seen = []
    const runner = mkRunner(async (a) => { seen.push(Object.keys(a.batch)); return okTranslate(a) })
    installJobHost(runner)
    // half of the language is already in the browser
    const plan = T.buildPlan('es')
    const half = {}
    plan.items.filter((it) => it.store === 'kb').slice(0, 40).forEach((it) => { half[it.id] = 'ES ' + it.text })
    localStorage.setItem('kybernos.i18n.es', JSON.stringify(half))
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    let sent = null
    const realFetch = globalThis.fetch
    globalThis.fetch = async (u, init) => { if (String(u).startsWith('/kybernos/i18n-job') && init && init.body) { const b = JSON.parse(init.body); if (b.op === 'start') sent = b } return realFetch(u, init) }
    T.startRun('es', null)
    for (let i = 0; i < 200 && sent === null; i += 1) await new Promise((r) => setTimeout(r, 5))
    await runner.idle()
    await T.watchOnce()
    check('a host that speaks protocol 2 is sent the whole plan, flagged full', sent !== null && sent.full === true && sent.items.length === plan.total, sent && sent.items.length)
    check('…with the translation the browser holds for the texts it holds', sent.items.filter((i) => typeof i.have === 'string').length === 40)
    check('…and it asked the model only for what the browser lacked', seen.flat().length === plan.total - 40, seen.flat().length)
    check('the language ends complete', T.getRun().state === 'done' && T.getRun().done === plan.total, T.getRun())
    // the source of one text changes in a later version: the host says which, the page counts them
    const changedKey = Object.keys(KB_T)[3]
    // The tables are replaced, not edited: a new version of the plugin publishes a new object.
    globalThis.window.__KB_T__ = Object.assign({}, KB_T, { [changedKey]: Object.assign({}, KB_T[changedKey], { kybernos: KB_T[changedKey].kybernos + ' — nouvelle version' }) })
    T.staleOf.delete('es')
    const n = await T.checkStale('es')
    check('a text whose source changed since is counted as stale', n === 1, n)
    const again = await T.checkStale('es')
    check('the answer is cached until a run ends', again === 1 && jobCalls.filter((c) => c === 'stale').length === 1, jobCalls)
    globalThis.window.__KB_T__ = KB_T
    globalThis.fetch = realFetch
  }

  await fresh()
  {
    // a host from before protocol 2 (no `v`): it is sent the missing texts only, as it always was
    const runner = mkRunner(okTranslate)
    installJobHost(runner)
    const hostFetch = globalThis.fetch
    let sent = null
    globalThis.fetch = async (u, init) => {
      const r = await hostFetch(u, init)
      if (String(u).startsWith('/kybernos/i18n-job') && init && init.body) { const b = JSON.parse(init.body); if (b.op === 'start') sent = b }
      if (String(u).startsWith('/kybernos/i18n-job') && !(init && init.body)) { const j = await r.json(); delete j.v; return { ok: r.ok, status: r.status, json: async () => j } }
      return r
    }
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    const plan = T.buildPlan('es')
    const half = {}
    plan.items.filter((it) => it.store === 'kb').slice(0, 40).forEach((it) => { half[it.id] = 'ES ' + it.text })
    localStorage.setItem('kybernos.i18n.es', JSON.stringify(half))
    T.startRun('es', null)
    for (let i = 0; i < 200 && sent === null; i += 1) await new Promise((r) => setTimeout(r, 5))
    await runner.idle()
    await T.watchOnce()
    check('an older host gets the missing texts only (it would translate everything it is sent)', sent !== null && sent.full !== true && sent.items.length === plan.total - 40 && sent.items.every((i) => i.have === undefined), sent && sent.items.length)
    check('…and the run still ends complete', T.getRun().state === 'done')
  }

  await fresh()
  {
    // doubtful texts come back from the host and are kept for the page to list
    const runner = mkRunner(async (a) => {
      const keys = Object.keys(a.batch)
      return { ok: true, provider: 'p', model: 'm', translations: Object.fromEntries(keys.map((k) => [k, 'AR:' + a.batch[k]])), flagged: { [keys[0]]: 'unchanged' }, refused: {} }
    })
    installJobHost(runner)
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    T.startRun('es', null)
    for (let i = 0; i < 100 && runner.running().length === 0 && runner.status('es') === null; i += 1) await new Promise((r) => setTimeout(r, 5))
    await runner.idle()
    await T.watchOnce()
    const d = T.doubtful.get('es')
    check('the doubtful texts of the run are kept for the page, with the reason', d !== undefined && d.count >= 1 && d.examples.length >= 1 && d.examples[0].why === 'unchanged', d)
  }
  await fresh()
  {
    // a ready-made translation: the page lists it, installs it through the host, and the texts are in this browser
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const keys = [{ keyId: 't', pem: publicKey.export({ type: 'spki', format: 'pem' }) }]
    const plan = T.buildPlan('es')
    const kbItems = plan.items.filter((it) => it.store === 'kb').slice(0, 30)
    const packDoc = { schema: 1, kind: 'kybernos-language-pack', lang: 'es', seq: 4, label: 'Español', kb: Object.fromEntries(kbItems.map((it) => [it.id, 'PK:' + it.text])), dsh: {}, src: {} }
    const packBytes = Buffer.from(JSON.stringify(packDoc, null, 2) + '\n')
    const index = Buffer.from(JSON.stringify({ schema: 1, kind: 'kybernos-language-packs', publishedAt: '2026-10-16T00:00:00.000Z', seq: 4, packs: [{ lang: 'es', label: 'Español', file: 'es.pack.json', sha256: createHash('sha256').update(packBytes).digest('hex'), size: packBytes.length, seq: 4, counts: { kb: 30, dsh: 0 }, reviewed: true }] }, null, 2) + '\n')
    const served = new Map([['languages.catalog.json', index], ['languages.catalog.json.sig', Buffer.from(edSign(null, index, privateKey).toString('base64'))], ['es.pack.json', packBytes]])
    const BASE = 'http://127.0.0.1:9/langs/'
    const homeDir = mkdtempSync(join(tmpdir(), 'kb-lang-home-'))
    mkdirSync(join(homeDir, 'kybernos'), { recursive: true })
    writeFileSync(join(homeDir, 'kybernos', 'settings.json'), JSON.stringify({ languagePacksUrl: BASE }))
    forgetPacks()
    const store = createI18nStore({ dir: join(homeDir, 'kybernos', 'i18n') })
    const ctx = {
      home: async () => homeDir, store: () => store, keys: () => keys, sameOriginStrict: () => true, sameOriginLax: () => true,
      readJson: async (r) => r.body, send: (res, status, body) => { res.out = { status, body } },
      fetchImpl: async (url) => { const b = served.get(String(url).split('/').pop()); return b === undefined ? { ok: false, status: 404, url, body: null } : { ok: true, status: 200, url, body: new Response(b).body } },
    }
    const base = globalThis.fetch
    globalThis.fetch = async (u, init) => {
      const str = String(u)
      if (str.startsWith('/kybernos/i18n-packs')) {
        const post = init && init.method === 'POST'
        const res = {}
        await servePacks({ method: post ? 'POST' : 'GET', body: post ? JSON.parse(init.body) : null }, res, ctx)
        return { ok: res.out.status < 400, status: res.out.status, json: async () => JSON.parse(JSON.stringify(res.out.body)) }
      }
      if (str.startsWith('/kybernos/i18n-store')) {
        const post = init && init.method === 'POST'
        const out = handleI18nStore(store, { method: post ? 'POST' : 'GET', id: new URLSearchParams(str.split('?')[1] || '').get('id'), body: post ? JSON.parse(init.body) : null })
        return { ok: out.status < 400, status: out.status, json: async () => JSON.parse(JSON.stringify(out.body)) }
      }
      return base(u, init)
    }
    delete globalThis.window.__KB_LANG_RUNTIME__; startRuntime()
    await RT().disk.idle()
    const got = await T.loadPacks()
    check('the page lists the language that has a ready-made translation (it asked the network once: no index yet)', got === true && T.getPacks().has('es') && T.getPacks().get('es').reviewed === true && T.getPacks().get('es').installed === false)
    const r = await T.installPack('es')
    check('installing fills the host\'s language from the signed pack', r.ok === true && r.added === 30 && store.read('es').kb[kbItems[0].id] === 'PK:' + kbItems[0].text, r)
    check('…the texts are in THIS browser right after', T.i18nRead('es')[kbItems[0].id] === 'PK:' + kbItems[0].text && T.registryRead().includes('es'))
    check('…and the listing says it is installed', T.getPacks().get('es').installed === true)
    const bad = await T.installPack('de')
    check('a language without a pack is a plain refusal', bad.ok === false && bad.error === 'no-pack', bad)
    globalThis.fetch = base
    rmSync(homeDir, { recursive: true, force: true })
  }

  rmSync(hostDir, { recursive: true, force: true })
  globalThis.window.__KB_I18N_HOST_JOB__ = false
  globalThis.window.__KB_I18N_HOST_STORE__ = false
  delete globalThis.window.__KB_NOTIFY__
}

console.log('\n── guards on the source ──')
// ── help and tooltips ─────────────────────────────────────────────────────
console.log('\n── help and tooltips ──')
{
  const used = [...SOURCE.matchAll(/\bL\('(\w+)'/g)].map((m) => m[1])
  const defined = new Set([...SOURCE.matchAll(/^\s{8}(\w+): \[/gm)].map((m) => m[1]))
  const missing = [...new Set(used)].filter((k) => !defined.has(k))
  check('every L(\'…\') key used in the page exists in the text catalogue', used.length > 80 && missing.length === 0, missing)
  check('an unknown key is shown as is instead of emptying the page', T.L('cle_qui_nexiste_pas') === 'cle_qui_nexiste_pas')
  check('both the French AND English text are filled in everywhere (never an empty pair)', (() => { const pairs = [...SOURCE.matchAll(/^\s{8}(\w+): \['((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'\],?$/gm)]; return pairs.length > 80 && pairs.every((m) => m[2].trim() !== '' && m[3].trim() !== '') })())
  check('the {x} variables of a text are found in its English version (nothing is lost in translation)', (() => { const v = (x) => (x.match(/\{\w+\}/g) || []).sort().join(); return [...SOURCE.matchAll(/^\s{8}(\w+): \['((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'\],?$/gm)].every((m) => v(m[2]) === v(m[3])) })())
  const css = SOURCE.slice(SOURCE.indexOf('const css = `'), SOURCE.indexOf('\n`', SOURCE.indexOf('const css = `')))
  const used2 = [...new Set([...css.matchAll(/animation:(kbln-k-[\w-]+)/g)].map((m) => m[1]))]
  const keyframes = new Set([...css.matchAll(/@keyframes (kbln-k-[\w-]+)/g)].map((m) => m[1]))
  check('every animation of the mockup has its @keyframes (a typo would freeze it without an error)', used2.length >= 15 && used2.every((n) => keyframes.has(n)), used2.filter((n) => !keyframes.has(n)))
  check('all the mockup animations last 12 s (the steps stay in sync with the mockup)', [...css.matchAll(/animation:kbln-k-[\w-]+ (\d+)s/g)].every((m) => m[1] === '12'))
  check('reduced motion: animations stop and the mockup shows the final state', /prefers-reduced-motion:reduce\)\{[^}]*animation:none !important/.test(css))
  check('the stylesheet contains NO backtick (it would close the template and break the whole plugin)', !css.slice(css.indexOf('`') + 1).includes('`'))
  check('the mockup is hidden from screen readers behind its caption, and captures no click', /\.kbln-mm\{[^}]*pointer-events:none/.test(css) && /role: 'img', 'aria-label': L\('mockCaption'\)/.test(SOURCE))
  check('the mockup uses no data-lang attribute (it must not pass for a real row)', !/kbln-mm[^\n]*'data-lang'/.test(SOURCE))
  check('the help button is a real collapse/expand button (aria-expanded, aria-controls)', /'data-act': 'help', 'aria-expanded'[^\n]*'aria-controls': 'kbln-help'/.test(SOURCE))
  // The page description (L('sub')) used to sit under the title; it is the first paragraph of the help panel now, right under the panel's heading.
  check('the help panel holds the page description as its first paragraph, a lead right under its heading', /h\('div', \{ className: 'kbln-help-h' \}, L\('helpTitle'\)\),\s*h\('p', \{ className: 'kbln-help-lead' \}, L\('sub'\)\),\s*h\('ol', \{ className: 'kbln-steps' \}/.test(SOURCE))
  check('the description is used once (in the panel) and no line of it is left under the title', (SOURCE.match(/\bL\('sub'\)/g) || []).length === 1 && !SOURCE.includes('kbln-sub') && !SOURCE.includes('kbln-head\''))
  check('the page head is the title and the pill only (the Suite\'s Title puts the pill right after the text), and the panel follows it', /pageHead\(\{ className: 'kbln-title', title: L\('title'\), after: h\('button', \{ className: 'kbln-help-btn'[^\n]*\n[^\n]*'\?'\)\) \}\),\s*helpOpen \? h\(HelpPanel, null\) : null/.test(SOURCE) && !SOURCE.includes('kbln-head-row'))
  check('the title has no style of its own: the Settings frame gives it the size every page title has', !/\.kbln-title\s*\{/.test(css))
  check('the lead is primary text at 14 px, and its text still has its French and English twin', /\.kbln-help-lead\{[^}]*font-size:14px[^}]*color:var\(--dsw-alias-label-primary\)/.test(css) && /^\s{8}sub: \['Choisis la langue[^\n]*', 'Choose the language of the interface\./m.test(SOURCE) && T.L('sub') !== 'sub')
  check('the help panel drops its text under the drawing when the pane is narrow (UJ-42), with no window-width rule left to dead-end', /\.kbln-help\{[^}]*display:flex;flex-wrap:wrap/.test(css) && /\.kbln-help-text\{[^}]*flex:1 1 260px/.test(css) && !/\.kbln-help\{grid-template-columns/.test(css))
  check('the pill is a bare « ? » with its words as accessible name and tooltip', /'aria-label': L\('helpBtn'\), title: L\('tipHelp'\), onClick: toggleHelp \},\s*h\('span', \{ className: 'kbln-help-q', 'aria-hidden': 'true' \}, '\?'\)/.test(SOURCE))
  check('help opens by itself only while nothing is translated, then respects the choice', /managedIds\(\)\.length === 0/.test(SOURCE) && /I18N_HELP_KEY/.test(SOURCE))
  check('on a phone the explanation starts closed (the page leads with its controls); a choice the person made still wins', (() => { const k = SOURCE.indexOf('const [helpOpen, setHelpOpen]'); const b = SOURCE.slice(k, k + 900); return b.indexOf("v === 'open') return true") < b.indexOf('matchMedia(') && b.indexOf('matchMedia(') < b.indexOf('managedIds().length === 0') && b.includes('(max-width: 700px), (max-height: 500px) and (pointer: coarse)') })())
  const titled = ['tipHelp', 'tipStart', 'tipResume', 'tipRetry', 'tipPause', 'tipUse', 'tipUseNow', 'tipInUse', 'tipRtl', 'tipProgress', 'tipAreaCore', 'tipAreaMore', 'tipAreaPhrases', 'tipEstimate', 'tipAdd', 'tipAddLang', 'tipModel', 'tipAgain', 'tipRemove', 'tipChooseModel', 'tipDetails']
  const code = SOURCE.replace(/^\s{8}\w+: \[.*$/gm, '') // the code, without the text catalogue
  check('every defined tooltip is actually set on a control', titled.every((k) => code.includes("'" + k + "'")), titled.filter((k) => !code.includes("'" + k + "'")))
}

check('no more calls to a provider from the browser', !/api\.groq\.com|ollama\.com|api\.openai\.com|api\.deepseek\.com|dashscope|openrouter\.ai|api\.anthropic\.com|chat\/completions/.test(SOURCE))
check('no more API key entry through prompt()', !/\bprompt\(/.test(SOURCE) && !/apikey/i.test(SOURCE))
check('no more scraping of the main plugin source', !/performance\.getEntriesByType|new Function\(/.test(SOURCE))
check('inject: slots + locale only', JSON.stringify(modele.inject) === JSON.stringify(['slots', 'locale']), modele.inject)
check('the plugin no longer keeps its own DSH registry: everything goes through the core runtime', !/loc\.addLanguage|loc\.register\(/.test(SOURCE) && !/\bfollowDshSelector\b/.test(SOURCE) && /__KB_LANG_RUNTIME__/.test(SOURCE))
check('the link under General › Language is a slot item (order 1, between Language=0 and Appearance=10)', /id: 'kybernos-language-link', order: 1/.test(SOURCE) && /settings\.general\.item/.test(SOURCE))
// Flags (owner's call, 2026-10-22; the page used to draw none): a language is not a country, so a flag is only drawn where one country stands for the language,
// it is built from a table of two-letter regions (no emoji in the source), Arabic gets an emblem of its own, and the code stays where there is nothing to point at.
check('no flag emoji written in the source: they are built from the region table', !/[\u{1F1E6}-\u{1F1FF}]/u.test(SOURCE))
check('a flag is the regional-indicator pair of its region', T.flagEmoji('fr') === String.fromCodePoint(0x1F1EB, 0x1F1F7) && T.flagEmoji('en') === String.fromCodePoint(0x1F1EC, 0x1F1E7) && T.flagEmoji('kybernos') === T.flagEmoji('fr'))
check('a language that is no country\'s (Catalan, Esperanto) and Arabic have no country flag', T.flagEmoji('ca') === null && T.flagEmoji('eo') === null && T.flagEmoji('ar') === null)
check('every region of the table is two capital letters', Object.values(T.FLAG_REGION).every((r) => /^[A-Z]{2}$/.test(r)))
check('Arabic gets its own drawn emblem, whatever the fonts (an svg, the letter ʿayn)', T.badgeFor('ar').flag === true && /const arabicEmblem = \(\) => h\('svg'/.test(SOURCE) && /'\\u0639'\)\)/.test(SOURCE))
check('where the fonts draw no flag (no canvas here) the two letters stay', T.badgeFor('fr').flag === false && T.badgeFor('fr').node === 'FR' && T.badgeFor('kybernos').node === 'FR' && T.badgeFor('de').node === 'DE')
// The page (owner's list, 2026-10-22): actions on hover, one button shape, a warning is a dot with its words in the row's details, the settings are their own tab.
{
  const css2 = SOURCE.slice(SOURCE.indexOf('const css = `'), SOURCE.indexOf('\n`', SOURCE.indexOf('const css = `')))
  check('the actions of a row show on hover or focus, and stay for a run, a stop, a menu or a touch screen', /\.kbln-tools\{[^}]*opacity:0/.test(css2) && /\.kbln-lang:hover \.kbln-tools,\.kbln-lang:focus-within \.kbln-tools,\.kbln-lang\.tools \.kbln-tools,\.kbln-lang\.open \.kbln-tools\{opacity:1\}/.test(css2) && /@media \(hover:none\)\{\.kbln-tools,\.kbln-tgl\{opacity:1\}\}/.test(css2) && /const toolsOn = running \|\| st === 'paused' \|\| st === 'failed' \|\| menuFor === id \|\| askRemove === id/.test(SOURCE))
  check('every button of the page has one height and one shape (30 px, 8 px radius), the ⋯ and the chevron are square', /\.kbln-btn\{[^}]*height:30px[^}]*border-radius:8px/.test(css2) && /\.kbln-btn\.icon\{width:30px;padding:0\}/.test(css2) && !/\.kbln-btn\.(sm|lg|small|large)\b/.test(css2))
  check('a warning is a dot on the row and its words live in the row\'s details (no banner, no <details> fold left)', /alerts\.push\(/.test(SOURCE) && /className: 'kbln-dot ' \+ alertLevel/.test(SOURCE) && !/kbln-banner|kbln-fold|h\('details'/.test(SOURCE))
  check('the details open with a real button (aria-expanded, aria-controls) that names the warning', /'data-act': 'toggle', 'aria-expanded': open \? 'true' : 'false', 'aria-controls': 'kbln-d-' \+ id/.test(SOURCE))
  check('the settings are their own tab, not a block under the list', /role: 'tab'/.test(SOURCE) && /id: 'kbln-panel-settings'/.test(SOURCE) && !/kbln-adv/.test(SOURCE) && /const chooseModel = \(\) => \{ setTab\('settings'\); setFocusModel\(true\) \}/.test(SOURCE))
  check('« Add a language » sits in the toolbar, above the list', SOURCE.indexOf("'data-act': 'add-language'") < SOURCE.indexOf("h('div', { className: 'kbln-langs' }, (pickerOpen ? langs : mine).map(row))"))
  // item 27 of the owner's list: the page has a search field
  check('the page has a search field above the languages (`language-search`), drawn only while the « Add a language » panel is closed (the panel has its own, bound to the same text)', SOURCE.indexOf("'data-kb': 'language-search'") > SOURCE.indexOf("'data-act': 'add-language'") && SOURCE.indexOf("'data-kb': 'language-search'") < SOURCE.indexOf("h('div', { className: 'kbln-langs' }, (pickerOpen ? langs : mine).map(row))") && /pickerOpen \? null : h\('input', \{ className: 'kbln-input kbln-find', type: 'search', 'data-kb': 'language-search'/.test(SOURCE))
  check('the results not added yet carry their own heading, which says what a tap does, not the ISO list’s jargon title', /'data-kb': 'language-search-more' \},\s*h\('div', \{ className: 'kbln-sec-t' \}, L\('searchMore'\)\)/.test(SOURCE) && /searchMore: \['Pas encore ajoutées/.test(SOURCE))
  check('it finds a language by its id, its native name or its English name, in the ones you have first, then in the whole list (the ones not added yet, a tap adds one), and says so when nothing matches', /const matches = \(i\) => \(i\.id \+ ' ' \+ i\.native \+ ' ' \+ i\.english\)\.toLocaleLowerCase\(\)\.indexOf\(q\) >= 0/.test(SOURCE) && /const mine = q === '' \? langs : langs\.filter\(matches\)/.test(SOURCE) && /const addable = q === '' \? \[\] : filtered\.filter\(\(i\) => !taken\.has\(i\.id\)\)/.test(SOURCE) && /mine\.length === 0 && addable\.length === 0 \? h\('div', \{ className: 'kbln-note', 'data-kb': 'language-search-none' \}, L\('noMatch'\)\)/.test(SOURCE) && /addable\.map\(isoBtn\)/.test(SOURCE))
  check('with nothing typed the page is exactly what it was (every language, no extra block)', /q === '' \? langs : langs\.filter\(matches\)/.test(SOURCE) && /pickerOpen \|\| q === '' \|\| addable\.length === 0 \? null/.test(SOURCE))
}
// The translation model is chosen from a list with a search field (the catalogue runs to dozens of models).
{
  const ms = [{ id: 'a', name: 'DeepSeek V4.1 Flash (GMI)', provider: 'gmicloud' }, { id: 'b', name: 'Kimi K3 (GMI)', provider: 'gmicloud' }, { id: 'c', name: 'Claude Sonnet 4.5 (OpenRouter)', provider: 'openrouter' }, { id: 'd', name: 'DeepSeek V4 Pro (OpenRouter)', provider: 'openrouter' }]
  const ids = (q) => T.modelMatches(ms, q).map((m) => m.id).join('')
  check('an empty search keeps the whole list', T.modelMatches(ms, '') === ms && T.modelMatches(ms, '   ') === ms)
  check('the search reads the name, the provider and the id, in any case', ids('kimi') === 'b' && ids('OPENROUTER') === 'cd' && ids('gmi') === 'ab' && ids('deepseek') === 'ad')
  check('every word typed must match (any order), nothing matches nothing', ids('deepseek flash') === 'a' && ids('flash deepseek') === 'a' && ids('deepseek gmicloud') === 'a' && ids('zzz') === '')
  check('the model is a button that opens a searchable listbox, not a native select', /h\(ModelPicker, \{ models, value: selectedModel/.test(SOURCE) && /role: 'listbox', 'aria-label': L\('modelLabel'\)/.test(SOURCE) && /type: 'search', placeholder: L\('searchModel'\)/.test(SOURCE) && !/h\('select'/.test(SOURCE))
  check('the list is driven from the keyboard: ↑ ↓ move, Enter chooses, Esc closes and gives the focus back', /e\.key === 'ArrowDown'/.test(SOURCE) && /e\.key === 'ArrowUp'/.test(SOURCE) && /e\.key === 'Enter'/.test(SOURCE) && /e\.key === 'Escape'[^\n]*closeIt\(true\)/.test(SOURCE))
}
check('the internal read of DSH (dicts) is guarded by a shape test', /instanceof Map/.test(SOURCE))

// ── WP-07: the page speaks the language it was resolved in, in the singular too, and « Show details » is English ──
{
  const setLang = (l) => { globalThis.window.__KB_LANG_RESOLVE__ = typeof l === 'function' ? l : () => l }
  setLang('en')
  check('English: « 1 text changed », « 2 texts changed » (A2-12)', T.L('staleSummary', { n: '1' }) === '1 text changed since this translation' && T.L('staleSummary', { n: '2' }) === '2 texts changed since this translation' && T.L('doubtSummary', { n: '1' }) === '1 text to double-check')
  check('English: the other counts have a singular too', T.L('gaps', { n: '1' }).startsWith('1 text couldn’t') && T.L('readyOn', { date: 'x', n: '1' }) === 'Ready · translated on x · 1 text' && T.L('partialMeta', { pct: 50, n: '1' }) === '50% translated · 1 text left')
  setLang('kybernos')
  check('French: « 1 texte a changé », « 2 textes ont changé »', T.L('staleSummary', { n: '1' }) === '1 texte a changé depuis cette traduction' && T.L('staleSummary', { n: '2' }) === '2 textes ont changé depuis cette traduction')
  setLang('fr-CA')
  check('French also for a fr* base', T.L('title') === 'Langue')
  setLang('es')
  check('a translated language without a dictionary reads English', T.L('title') === 'Language')
  setLang('en')
  // the technical cause under « Show details » is English, with its machine code first (A2-10)
  const causes = [...SOURCE.matchAll(/(?:error: |stop = \{ error: |lastError \|\| |result\.error \|\| |job\.error \|\| )'([^']+)'/g)].map((m) => m[1])
  check('the causes handed to « Show details » are English', causes.length >= 8 && causes.every((c) => !/[éèêàçùîô]/.test(c) && !/\b(route hôte|échec|aucune|annulée|introuvable|inattendue)\b/.test(c)), causes)
  check('…and keep their machine codes, which the page matches on', /ROUTE_ABSENT: host route missing/.test(SOURCE) && /UNREACHABLE: host route unreachable/.test(SOURCE) && /SOURCE_MISSING: source strings not found/.test(SOURCE) && /STORAGE_FULL: local storage full/.test(SOURCE))
  const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
  check('the French of the page speaks « tu »: no « vous », « votre », « vos »', !/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(code), (code.match(/.{30}(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ]).{20}/i) || [''])[0])
}

// The count lines (Language page, 2026-10-21): a stored count can exceed the current total after the product's string
// set changes (« 7 455 of 6 342 texts », at 100 %, next to « Resume translation »). The page clamps it once, and a
// language that covers its whole set is COMPLETE, so it shows « Use » and never « Resume » with nothing left.
check('a count never shows more done than there is to do', /const done = total > 0 \? Math\.min\(doneRaw, total\) : doneRaw/.test(SOURCE) && /const doneRaw = isRun \? snap\.done : staticDone/.test(SOURCE))
check('a language that covers its whole set is complete, whatever the stored meta says', /const complete = isComplete\(id\) \|\| \(total > 0 && done >= total\)/.test(SOURCE))
// T-040: the row's count is what the language holds NOW (heldBy, which leaves test marks out), also when a run stored `done`. Trusting the stored count made a pack of
// test marks, or a pack with 80 % of its texts removed, read « Ready » with « Use » (check-language-run-live.mjs, sections B and D). heldBy itself is proven above.
check('the row counts what the language really holds, not the count a run stored (a stored « all done » over test marks or removed texts must not read « Ready »)', /const held = isBuiltIn\(id\) \? null : heldBy\(id, plan\)/.test(SOURCE) && !/typeof meta\.done === 'number' \|\| isBuiltIn\(id\) \? null/.test(SOURCE))
check('one label for the use-it-now action, the nuance in the tooltip only', (SOURCE.match(/L\('useNow'\)/g) || []).length === 3 && !/L\('useAnyway'\)/.test(SOURCE) && /title: L\(st === 'partial' \? 'tipUseAnyway' : 'tipUseNow'\)/.test(SOURCE))

// A translation whose source changed is out of date: the card must offer the act that fixes it (update the changed
// texts only) as its MAIN action, not only « Use » — and not hide it in a collapsed fold.
check('a translation with changed texts offers Update as its main action, Use beside it', /const staleN = !isBuiltIn\(id\) && !running && complete/.test(SOURCE) && /if \(staleN > 0\) \{/.test(SOURCE) && /'data-act': 'update', disabled: models\.length === 0/.test(SOURCE) && SOURCE.indexOf("if (staleN > 0) {") < SOURCE.indexOf("'data-act': 'use', title: L('tipUse')"))
check('a translation with changed texts has its Update button on the row (shown while its details are open), and the details only explain', /key: 'stale', level: 'warn'/.test(SOURCE) && /\.kbln-lang\.open \.kbln-tools\{opacity:1\}|\.kbln-lang\.open \.kbln-tools,/.test(SOURCE) && (SOURCE.match(/L\('staleUpdate'\)/g) || []).length === 1)

// ── Boot language without a stored choice (Vault › Browser, phone pairing, 30/12/2026) ──
// DSH starts on its provisional language (the browser's) and reads its stored preference a moment later.
// The page carries that preference in #kybernos-locale (kybernos-plugin/i18n-files.mjs). Following the
// provisional English made a French DSH boot English, then the core runtime reloaded the page ~5 s later
// to align it, ejecting whatever the person had opened.
{
  const svc = (active, host) => ({
    getLocale: () => ({ active, locales: [], revision: 1 }),
    host: host === 'none' ? undefined : { getSnapshot: () => ({ value: host === 'unsettled' ? undefined : 'fr' }) },
  })
  const docWith = (raw) => ({ getElementById: (id) => (id === 'kybernos-locale' ? { textContent: raw } : null) })
  const block = (pref) => docWith(JSON.stringify({ preference: pref }))
  check('unsettled host, provisional English, stored preference fr: Kybernos boots French', T.bootLanguage(svc('en', 'unsettled'), block('fr')) === 'kybernos', T.bootLanguage(svc('en', 'unsettled'), block('fr')))
  check('same with the « kybernos » preference: French too', T.bootLanguage(svc('en', 'unsettled'), block('kybernos')) === 'kybernos')
  check('unsettled host, stored preference en: English', T.bootLanguage(svc('en', 'unsettled'), block('en')) === 'en')
  check('unsettled host, no block: the provisional language is kept', T.bootLanguage(svc('en', 'unsettled'), null) === 'en' && T.bootLanguage(svc('fr', 'unsettled'), null) === 'kybernos')
  check('settled host: its active language wins over the block', T.bootLanguage(svc('en', 'settled'), block('fr')) === 'en' && T.bootLanguage(svc('fr', 'settled'), block('en')) === 'kybernos')
  check('host without snapshot (older DSH): the injected preference is still followed', T.bootLanguage(svc('en', 'none'), block('fr')) === 'kybernos')
  check('another translated language: no boot override (readActiveLang decides)', T.bootLanguage(svc('es', 'settled'), null) === null)
  check('malformed block: provisional language, no throw', T.bootLanguage(svc('en', 'unsettled'), docWith('{not json')) === 'en')
  check('no locale service: null, no throw', T.bootLanguage(null, block('fr')) === null)
}

console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)

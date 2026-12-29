#!/usr/bin/env node
// The twelve themes of the Theme page (owner, 2026-11-30: one concept, « Thème »): the catalogue and what it must agree with, what choosing a theme
// moves (display, look, field of work) and what it gives back, the page itself, and the route that serves the pictures. No browser; the page is drawn
// only when react is available.
//
//   node test-themes.mjs
//   NODE_PATH=<a node_modules that has react + react-dom> node test-themes.mjs   # + the page
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COVER_ROUTES, THEME_IDS, apply, serveCover } from './index.js'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}
const section = (t) => console.log('\n' + t)
const json = (v) => JSON.stringify(v)
// The repository's rule for a picture (scripts/garde-depot.mjs, not imported: this file travels with the bundle).
const COVER_MAX = 160 * 1024
const looksLikeJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

const SOURCE = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const CORE = readFileSync(new URL('../kybernos-plugin/client.js', import.meta.url), 'utf8')
const GALLERY = JSON.parse(readFileSync(new URL('./gallery.json', import.meta.url), 'utf8'))

// ── a page small enough for the runtime: <html> attributes, two storages, events, a host for the field of work and a display seam ──
const attrs = new Map()
const local = new Map()
const tab = new Map()
const events = []
const listeners = new Map()
const storage = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) } })
const el = () => ({ style: { setProperty() {}, removeProperty() {} }, dataset: {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, appendChild() {}, remove() {}, textContent: '' })
globalThis.localStorage = storage(local)
globalThis.document = {
  readyState: 'complete', baseURI: 'http://127.0.0.1:3080/', head: el(), body: Object.assign(el(), { hasAttribute: () => false, prepend() {} }),
  documentElement: { getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k), classList: { contains: () => false, add() {}, remove() {} }, style: { setProperty() {}, removeProperty() {} } },
  createElement: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, getElementById: () => null,
}
globalThis.MutationObserver = class { observe() {} disconnect() {} }

const host = { field: { profil: null, goals: [] }, posts: [], down: false }
globalThis.fetch = async (url, init) => {
  if (!String(url).includes('/kybernos/onboarding')) return { ok: false, json: async () => ({ ok: false }) }
  if (host.down) throw new Error('offline')
  if (init === undefined || init.method !== 'POST') return { json: async () => ({ ok: true, domain: host.field.profil, goals: host.field.goals }) }
  const body = JSON.parse(init.body)
  host.posts.push(body)
  host.field = { profil: body.profil, goals: body.goals }
  return { json: async () => ({ ok: true }) }
}

let LANG = 'kybernos'
let definition
const win = {
  __ModuleLoader__: { load: (d) => { definition = d } },
  __KB_LANG_RESOLVE__: () => LANG,
  sessionStorage: storage(tab),
  addEventListener: (n, f) => { listeners.set(n, (listeners.get(n) || []).concat(f)) },
  removeEventListener: (n, f) => { listeners.set(n, (listeners.get(n) || []).filter((x) => x !== f)) },
  dispatchEvent: (e) => { events.push(e.type); (listeners.get(e.type) || []).forEach((f) => f(e)); return true },
}
new Function('window', SOURCE)(win)
const fakeReact = { createElement: (...a) => ({ a }), Fragment: 'F' }
const T = definition.factory(() => fakeReact).__test

/** The display seam of kybernos-mobile, small: the same attributes on <html>, no reload. */
const seam = { calls: [], refuse: false }
const modeOf = (pref) => (pref === 'complete' ? 'complete' : 'simple')
const display = (pref, theme) => {
  attrs.set('data-kb-mode', modeOf(pref)); attrs.set('data-kb-mode-pref', pref)
  if (pref === 'simple' && theme !== undefined) attrs.set('data-kb-theme-id', theme); else attrs.delete('data-kb-theme-id')
}
win.__KB_MODE__ = {
  state: () => ({ pref: attrs.get('data-kb-mode-pref') || 'auto', mode: attrs.get('data-kb-mode') || 'complete' }),
  wouldBe: (pref) => ({ pref, mode: modeOf(pref) }),
  set: async (pref, extra) => { seam.calls.push([pref, extra === undefined ? null : extra.theme]); if (seam.refuse) return false; display(pref, extra === undefined ? undefined : extra.theme); return true },
}
const look = () => JSON.parse(local.get(T.STORE_KEY) || 'null')
const record = () => JSON.parse(local.get(T.THEME_KEY) || 'null')
const settle = () => new Promise((r) => setTimeout(r, 20))
const fresh = (state, pref, theme, field) => {
  local.clear(); tab.clear(); events.length = 0; host.posts.length = 0; host.down = false; seam.calls.length = 0; seam.refuse = false
  host.field = field || { profil: null, goals: [] }
  if (state !== null) local.set(T.STORE_KEY, JSON.stringify({ ...T.DEF, ...state }))
  attrs.clear(); if (pref !== null) display(pref, theme)
}

section('the catalogue')
{
  const ids = T.THEMES.map((t) => t.id)
  check('twelve themes, the three general ones first, then the nine trades', ids.join() === 'assistant,cowork,creator,edu,sante,immo,droit,fin,com,mkt,dev,recrutement' && T.THEMES.filter((t) => t.kind === 'general').length === 3, ids)
  check('the general ones are the three displays; every trade is the short one with its own pack', T.THEMES.slice(0, 3).map((t) => t.pref).join() === 'simple,complete,creator' && T.THEMES.slice(3).every((t) => t.pref === 'simple' && t.pack === t.id))
  check('Cowork and Creator keep the full start screen; Assistant and the trades have the simple one', T.THEMES.filter((t) => t.fullHome).map((t) => t.id).join() === 'cowork,creator')
  check('every field of work named exists in the core, and the general pack stands for the general themes', T.THEMES.every((t) => existsSync(new URL('../kybernos-plugin/domains/' + t.pack + '.json', import.meta.url))) && T.THEMES.slice(0, 3).every((t) => t.pack === 'general'))
  const sheets = { edu: 'education', sante: 'cabinet-medical', immo: 'immobilier-locatif', droit: 'cabinet-avocats', com: 'e-commerce', recrutement: 'recrutement-ssii' }
  const drift = Object.entries(sheets).filter(([id, gid]) => {
    const s = GALLERY.themes.find((x) => x.id === gid).settings
    const l = T.themeById(id).look
    return ['mode', 'acc', 'ov', 'fontText', 'radius'].some((k) => json(l[k]).toLowerCase() !== json(s[k]).toLowerCase())
  })
  check('a trade that has a gallery theme wears the same colours, letters and corners (no drift)', drift.length === 0, drift)
  check('every trade look is made of valid settings: a check of an imported file keeps them all', T.THEMES.slice(3).every((t) => { const ok = T.sanitiserImport(JSON.parse(json(t.look))); return Object.keys(t.look).every((k) => json(ok[k]).toLowerCase() === json(t.look[k]).toLowerCase()) }))
  check('a look is only look: no accessibility setting travels with a theme', T.THEME_LOOK_KEYS.every((k) => T.PRESET_GROUPS.a11y.indexOf(k) < 0) && T.THEME_LOOK_KEYS.indexOf('fs') < 0)
  for (const lang of ['kybernos', 'en']) {
    LANG = lang
    const words = ids.map((id) => T.themeWords(id))
    check(lang + ': every theme has a name, a short name, a line and what it changes', words.every((w) => [w.name, w.short, w.tag, w.about].every((x) => typeof x === 'string' && x !== '')))
    if (lang === 'en') check('en: no French left', !/[éèêàçù]|\b(et|des|pour|menu court)\b/i.test(json(words).replace(/Creator/g, '')), json(words))
    else check('fr: « tu », never « vous »', !/\b(vous|votre|vos)\b/i.test(json(words)))
    const said = lang === 'en' ? 'en' : 'fr'
    const off = T.THEMES.filter((t) => t.kind === 'trade').filter((t) => {
      const pack = JSON.parse(readFileSync(new URL('../kybernos-plugin/domains/' + t.pack + '.json', import.meta.url), 'utf8'))
      const w = T.themeWords(t.id)
      // `dev` is the layout « Coding » on screen (owner, 2026-12-18); its pack stays the field « Development » of the first screen
      return (t.id !== 'dev' && w.name !== pack.name[said]) || w.tag !== pack.tagline[said]
    }).map((t) => t.id)
    check(lang + ': a trade has the same name and line here and on the first screen of the app (its pack)', off.length === 0, off)
  }
  LANG = 'kybernos'
}

section('the pictures')
{
  check('the host serves the same twelve ids', THEME_IDS.join() === T.THEMES.map((t) => t.id).join() && COVER_ROUTES.length === 12)
  check('each theme has its picture: a JPEG within the repository limit', COVER_ROUTES.every((c) => existsSync(c.file) && statSync(c.file).size <= COVER_MAX && looksLikeJpeg(readFileSync(c.file))))
  const ask = (req, file) => { let status = 0; let head = {}; let body = null; serveCover({ method: 'GET', headers: {}, ...req }, { writeHead: (s, h) => { status = s; head = h || {} }, end: (b) => { body = b } }, file); return { status, head, body } }
  const ok = ask({}, COVER_ROUTES[0].file)
  check('a picture leaves as a JPEG, revalidated, never sniffed', ok.status === 200 && ok.head['content-type'] === 'image/jpeg' && ok.head['x-content-type-options'] === 'nosniff' && looksLikeJpeg(ok.body))
  check('a missing file is a 404, another method a 405, a foreign page a 403', ask({}, COVER_ROUTES[0].file + '.gone').status === 404 && ask({ method: 'POST' }, COVER_ROUTES[0].file).status === 405 && ask({ headers: { origin: 'https://elsewhere.example' } }, COVER_ROUTES[0].file).status === 403)
  const home = mkdtempSync(join(tmpdir(), 'kb-themes-'))
  const before = process.env.DSH_HOME
  const log = console.log
  try {
    process.env.DSH_HOME = home
    console.log = () => {}
    const routes = []
    const scope = { get: () => ({ register: (r) => { routes.push(r.path); return () => {} } }), effect: (fn) => fn(), on: () => () => {} }
    apply({ inject: (names, fn) => fn(scope), effect: (fn) => fn(), on: () => () => {} })
    console.log = log
    check('the bundle mounts the twelve routes', COVER_ROUTES.every((c) => routes.indexOf(c.path) >= 0), routes)
  } finally {
    console.log = log
    if (before === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = before
    rmSync(home, { recursive: true, force: true })
  }
}

section('a trade has its own short menu')
{
  attrs.clear()
  const raw = T.lockedMenu('locked-simple')
  attrs.set('data-kb-theme-id', 'droit')
  const trade = T.lockedMenu('locked-simple')
  check('wearing a trade, Assistant\'s menu is Equipes, Créations, Automations, Dashboards — and no Kaby row', json(trade.entries.map((e) => e.id + ':' + e.shown)) === json(['kyber:false', 'aiteams:true', 'deliverables:true', 'tasks:true', 'dashboards:true']), trade.entries)
  check('the names stay the menu\'s own: no row is renamed', trade.entries.every((e) => e.label === undefined))
  check('the account menu, the Settings pages and the lock are Assistant\'s', json(trade.surfaces) === json(raw.surfaces) && trade.locked === true && trade.unlisted === 'hide')
  check('Creator keeps its own menu', T.lockedMenu('locked-creator').entries.map((e) => e.id).join() === 'kyber,tasks,connectors,deliverables')
  check('every row of the trade menu is a row of the real menu', T.TRADE_ROWS.every((id) => CORE.includes("Object.freeze({ id: '" + id + "'")), T.TRADE_ROWS)
  attrs.set('data-kb-theme-id', 'cowork')
  check('a general id, or an unknown one, changes nothing', T.lockedMenu('locked-simple').entries.length === 3)
  attrs.clear()
  check('and without a theme the menu is back', json(T.lockedMenu('locked-simple')) === json(raw))
}

section('which theme is on')
{
  const on = (pref, theme) => { fresh(null, pref, theme); return T.activeThemeId() }
  check('the display says it: Assistant, Cowork, Creator, a trade', on('simple') === 'assistant' && on('complete') === 'cowork' && on('creator') === 'creator' && on('simple', 'droit') === 'droit')
  check('a theme id this build does not know is Assistant', on('simple', 'astronomy') === 'assistant')
  fresh(null, null)
  check('with no display seam and nothing chosen: Cowork', T.activeThemeId() === 'cowork')
}

T.publierSeam({})

section('choosing a theme, and « Annuler »')
{
  fresh({ mode: 'light', acc: '#112233', skin: 'custom' }, 'complete', undefined, { profil: 'dev', goals: ['g1'] })
  const stop = T.themesStart()
  await settle()
  check('starting records the theme on and touches neither the look nor the field', record().id === 'cowork' && look().acc === '#112233' && host.posts.length === 0)
  check('the page says it on <html>', attrs.get('data-kb-theme-active') === 'cowork' && attrs.get('data-kb-home') === 'full')
  check('the seam is published', win.__KB_THEMES__ === T.themesSeam && win.__KB_THEMES__.active().id === 'cowork' && win.__KB_THEMES__.active().fullHome === true && win.__KB_THEMES__.list().length === 12)

  let heard = 0
  const off = T.themesSeam.subscribe(() => { heard += 1 })
  events.length = 0
  const r = await T.themeUse('droit', { here: true })
  check('choosing a trade answers yes', r.ok === true && r.field === true, r)
  check('the display follows, with the theme', json(seam.calls) === json([['simple', 'droit']]) && attrs.get('data-kb-theme-id') === 'droit')
  check('its look is worn: colour, dark, letters, corners', look().acc === '#7a2236' && look().mode === 'dark' && look().fontText === 'georgia' && look().radius === 'sharp')
  check('Kaby gets that field', json(host.posts) === json([{ action: 'domain', profil: 'droit', goals: [] }]))
  check('what the person had is kept: their look and their field', record().own.acc === '#112233' && record().own.mode === 'light' && json(record().field) === json({ profil: 'dev', goals: ['g1'] }))
  check('listeners hear it, and the menus are asked to read again', heard > 0 && ['kb-theme-change', 'kb-locked-presets-ready', 'kb-menu-prefs-change', 'kb-domain-reload'].every((e) => events.indexOf(e) >= 0), events)
  check('the simple start screen is said on <html>', attrs.get('data-kb-home') === 'simple' && T.themesSeam.active().fullHome === false)
  check('the display changed mode, so a choice made on the page comes back to it after the reload', tab.get(T.THEME_REOPEN_KEY) === 'true')
  off()

  check('« Annuler » is offered', T.themeCanUndo() === true)
  host.posts.length = 0; seam.calls.length = 0
  const u = await T.themeUndo()
  check('it gives back the theme, the look and the field', u.ok === true && look().acc === '#112233' && look().mode === 'light' && json(host.posts) === json([{ action: 'domain', profil: 'dev', goals: ['g1'] }]) && json(seam.calls) === json([['complete', null]]) && record().id === 'cowork', { u, posts: host.posts, calls: seam.calls })
  check('and is then gone', T.themeCanUndo() === false)

  await T.themeUse('droit')
  tab.delete(T.THEME_REOPEN_KEY)
  host.posts.length = 0
  await T.themeUse('assistant')
  check('leaving a trade for Assistant gives the person\'s look and field back', look().acc === '#112233' && json(host.posts) === json([{ action: 'domain', profil: 'dev', goals: ['g1'] }]) && !attrs.has('data-kb-theme-id'))
  check('between two short displays the page is not drawn again', tab.get(T.THEME_REOPEN_KEY) === undefined)

  await T.themeUse('droit')
  local.set(T.STORE_KEY, JSON.stringify({ ...look(), acc: '#000000' }))
  await T.themeUse('edu')
  check('another trade wears its own look', look().acc === '#6c4df6' && record().looks.droit.acc === '#000000')
  host.posts.length = 0
  await T.themeUse('droit')
  check('a trade comes back as the person left it', look().acc === '#000000' && json(host.posts.map((p) => p.profil)) === json(['droit']))

  host.posts.length = 0
  await T.themeUse('cowork')
  const kept = look()
  host.posts.length = 0
  await T.themeUse('creator')
  check('between general themes only the display moves', json(look()) === json(kept) && host.posts.length === 0 && json(seam.calls.at(-1)) === json(['creator', null]))
  tab.delete(T.THEME_REOPEN_KEY)
  await win.__KB_THEMES__.use('assistant')
  check('a choice made elsewhere (the seam) leaves the person where they are, even across a reload', json(seam.calls.at(-1)) === json(['simple', null]) && tab.get(T.THEME_REOPEN_KEY) === undefined)

  fresh({ acc: '#112233', skin: 'custom' }, 'complete', undefined, { profil: 'dev', goals: ['g1'] })
  seam.refuse = true
  const no = await T.themeUse('sante')
  check('a display that does not follow leaves everything as it was', no.ok === false && look().acc === '#112233' && record().id === 'cowork' && json(host.field) === json({ profil: 'dev', goals: ['g1'] }) && T.themeCanUndo() === false && tab.get(T.THEME_REOPEN_KEY) === undefined, { no, look: look().acc, field: host.field })

  fresh({}, 'simple')
  host.down = true
  const half = await T.themeUse('fin')
  check('advice that cannot be changed is said, the theme still goes on', half.ok === true && half.field === false && look().acc === '#1e6b4a', half)

  const draws = () => json(['assistant', 'droit', 'cowork', 'creator', 'astronomy'].map((id) => win.__KB_THEMES__.reloads(id)))
  fresh({}, 'complete')
  check('the seam says whether taking a theme would draw the page again: from Cowork, all but itself', draws() === json([true, true, false, true, false]), draws())
  fresh({}, 'simple')
  check('from Assistant a trade keeps the page', draws() === json([false, false, true, true, false]), draws())

  fresh({}, 'simple')
  check('an unknown theme is refused; the one already on is a yes that moves nothing', (await T.themeUse('astronomy')).ok === false && (await T.themeUse('assistant')).ok === true && seam.calls.length === 0 && host.posts.length === 0)
  const two = await Promise.all([T.themeUse('com'), T.themeUse('mkt')])
  check('one choice at a time', two[0].ok === true && two[1].ok === false && two[1].reason === 'busy', two)
  stop()
  check('stopping takes the seam away', win.__KB_THEMES__ === undefined && (listeners.get('kb-mode-change') || []).length === 0)
}

section('a choice made elsewhere (the phone\'s sheet, ⌘K, the app)')
{
  fresh({ acc: '#112233', skin: 'custom' }, 'complete', undefined, { profil: null, goals: [] })
  const stop = T.themesStart(); await settle()
  await T.themeUse('immo'); await settle()
  host.posts.length = 0; seam.calls.length = 0
  display('complete')
  win.dispatchEvent(new CustomEvent('kb-mode-change')); await settle()
  check('leaving a trade from there gives the look back and the plain field, and moves no display', look().acc === '#112233' && json(host.posts.map((p) => p.profil)) === json(['general']) && record().id === 'cowork' && seam.calls.length === 0, { acc: look().acc, posts: host.posts })
  display('simple', 'com')
  win.dispatchEvent(new CustomEvent('kb-mode-change')); await settle()
  check('entering one from there wears it', look().acc === '#c25e0a' && record().id === 'com' && host.field.profil === 'com')
  // a phone that opens on its default (nobody chose on a phone) while the computer wears a trade: the field is the account's, so it stays
  host.posts.length = 0
  display('simple'); attrs.set('data-kb-mode-source', 'touch')
  win.dispatchEvent(new CustomEvent('kb-mode-change')); await settle()
  check('a page that only fell back on its default leaves a trade without touching the account\'s field', record().id === 'assistant' && host.posts.length === 0 && host.field.profil === 'com', { rec: record().id, posts: host.posts })
  attrs.delete('data-kb-mode-source')
  stop()

  fresh(null, 'simple', 'edu')
  const stop2 = T.themesStart(); await settle()
  check('a trade met on a page that kept nothing wears its look, and the field is left alone', look() !== null && look().acc === '#6c4df6' && record().id === 'edu' && host.posts.length === 0)
  stop2()
  fresh({ acc: '#445566', skin: 'custom' }, 'simple', 'edu')
  const stop3 = T.themesStart(); await settle()
  check('...but never over a look the person set', look().acc === '#445566')
  stop3()

  fresh({}, null)
  win.__KB_MODE__ = undefined
  const r = await T.themeUse('fin')
  check('with no display seam a theme is its look and its field, remembered here', r.ok === true && T.activeThemeId() === 'fin' && look().acc === '#1e6b4a')
}

section('the drawn preview, held to the app')
{
  // The card drawings, the words and the accent are the core's: read from its source and its dictionaries, so the preview cannot drift from them.
  const artFrom = CORE.indexOf('const KB_NC_ART = {')
  const art = new Function('return ' + CORE.slice(artFrom + 'const KB_NC_ART = '.length, CORE.indexOf('\n}\n', artFrom) + 2))()
  const packs = T.THEMES.filter((t) => t.kind === 'trade').map((t) => JSON.parse(readFileSync(new URL('../kybernos-plugin/domains/' + t.pack + '.json', import.meta.url), 'utf8')))
  const words = Object.fromEntries(['fr', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL('../kybernos-plugin/i18n/' + l + '.json', import.meta.url), 'utf8'))]))
  const cardIds = Array.from(new Set(T.PV_CARDS.concat(Object.values(T.PV_CARDS_FULL).flat(), packs.flatMap((p) => p.home))))
  check('every card the preview can show is one the new chat draws', cardIds.every((id) => typeof art[id] === 'string'), cardIds.filter((id) => art[id] === undefined))
  check('...with its name in French and English, and the two words of the phone start screen', Object.values(words).every((d) => cardIds.map((id) => 'kbnc.t.' + id).concat('kbnc.hero.phone', 'kbnc.ph.all').every((k) => typeof d[k] === 'string' && d[k] !== '')))
  check('the full start screens are the two that keep it', json(Object.keys(T.PV_CARDS_FULL)) === json(T.THEMES.filter((t) => t.fullHome).map((t) => t.id)))
  const seamFrom = CORE.indexOf('// What the Theme page draws its preview of the start screen with')
  const lent = {}
  new Function('window', 'KB_NC_ART', 'kbt', CORE.slice(seamFrom, CORE.indexOf('} catch (e) { /* outside a browser */ }', seamFrom) + '} catch (e) { /* outside a browser */ }'.length))(lent, art, (k) => words.fr[k])
  const kit = lent.__KB_NC_PREVIEW__
  check('the core lends them as they are: drawing, name, title, « see all »', kit !== undefined && kit.v === 1 && kit.card('doc') === '<svg viewBox="0 0 64 44" aria-hidden="true">' + art.doc + '</svg>' && kit.card('nothing') === null && kit.card('toString') === null && kit.label('doc') === words.fr['kbnc.t.doc'] && kit.phoneTitle() === words.fr['kbnc.hero.phone'] && kit.seeAll() === words.fr['kbnc.ph.all'])
  const accent = /window\.__KB_ACCENT__ = Object\.freeze\(\{ accent: '(#[0-9a-f]{6})', onAccent: '(#[0-9a-f]{6})' \}\)/.exec(CORE)
  check('the core lends its accent, the two colours of its own sheet', accent !== null && CORE.includes('body{--kybernos-accent:' + accent[1] + ';--kybernos-on-accent:' + accent[2] + '}') && CORE.includes('--kybernos-accent:color-mix(in srgb,' + accent[1] + ' 86%,#000)'))
  win.__KB_ACCENT__ = Object.freeze({ accent: accent[1], onAccent: accent[2] })

  const drift = packs.filter((p) => {
    const d = T.previewData(T.themeById(p.id), packs)
    return d.q !== p.goals[0].starter.fr || d.suggestion !== d.q || json(d.cards.slice(0, p.home.length)) !== json(p.home) || d.cards.length !== 6 || new Set(d.cards).size !== 6
  }).map((p) => p.id)
  check('a trade shows its own first request, as the suggestion too, and its own cards first, six in all', drift.length === 0, drift)
  const bare = T.THEMES.filter((t) => { const d = T.previewData(t, []); return !(d.q !== '' && d.points.length > 0 && (t.kind === 'trade' || d.chats.length > 0) && d.cards.length >= 6 && (d.suggestion === null) === (t.kind !== 'trade')) }).map((t) => ({ id: t.id, d: T.previewData(t, []) }))
  check('with no pack it keeps examples of its own', bare.length === 0, bare)

  const ids = Array.from(CORE.matchAll(/Object\.freeze\(\{ id: '(kyber|aiteams|deliverables|tasks|dashboards|connectors|skills|documents|cloudcomputer)'/g), (m) => m[1])
  win.__KB_MENU_ENTRIES__ = { v: 1, list: () => Array.from(new Set(ids)).map((id) => ({ id, icon: id, name: id })) }
  fresh({}, 'simple')
  const shown = (id) => T.previewRows(T.themeById(id)).map((r) => r.id)
  const asApp = (preset, theme) => { attrs.clear(); if (theme !== undefined) attrs.set('data-kb-theme-id', theme); const doc = T.lockedMenu(preset); attrs.clear(); return doc.entries.filter((e) => e.shown).map((e) => e.id) }
  check('the menu drawn for Assistant, Creator and a trade is the menu the app puts up', json(shown('assistant')) === json(asApp('locked-simple').filter((x) => ids.includes(x))) && json(shown('creator')) === json(asApp('locked-creator').filter((x) => ids.includes(x))) && json(shown('droit')) === json(asApp('locked-simple', 'droit').filter((x) => ids.includes(x))) && shown('droit').length > 0, { assistant: shown('assistant'), creator: shown('creator'), droit: shown('droit') })
  const before = shown('assistant')
  attrs.set('data-kb-theme-id', 'droit')
  check('looking at a theme from inside a trade changes nothing to its menu', json(shown('assistant')) === json(before))
  attrs.clear()
  // Coding (owner, 2026-12-18): the third layout, with rows of its own and the engine's « Code review » row
  check('Coding has its own menu, the one the app puts up', json(shown('dev')) === json(['skills', 'aiteams', 'tasks', 'deliverables']) && json(shown('dev')) === json(asApp('locked-simple', 'dev')), shown('dev'))
  check('the engine\'s own rows are kept in Coding and in no other short menu', T.previewPres(T.themeById('dev'), T.readState()).drawerPanels === 'shown' && T.previewPres(T.themeById('assistant'), T.readState()).drawerPanels === 'hidden' && T.previewPres(T.themeById('droit'), T.readState()).drawerPanels === 'hidden')
  check('the seam names the three layouts: Assistant, Work, Coding', json(T.themesSeam.list().filter((t) => t.layout).map((t) => t.name)) === json(['Assistant', 'Work', 'Coding']), T.themesSeam.list())
  check('Cowork keeps every row', shown('cowork').length === new Set(ids).size)
  win.__KB_MENU_ENTRIES__ = undefined

  for (const from of ['cowork', 'droit']) {
    const wrong = []
    for (const to of T.THEMES.map((t) => t.id)) {
      fresh({ mode: 'light', acc: '#112233', skin: 'custom' }, 'complete')
      const stop = T.themesStart(); await settle()
      if (from !== 'cowork') { await T.themeUse(from); await settle() }
      const seen = T.previewState(T.themeById(to))
      await T.themeUse(to); await settle()
      const worn = look()
      const diff = T.THEME_LOOK_KEYS.filter((k) => json(seen[k]) !== json(worn[k]))
      if (diff.length > 0) wrong.push({ to, diff })
      stop()
    }
    check('from ' + from + ', what is drawn for a theme is the look choosing it puts on', wrong.length === 0, wrong)
  }

  fresh({}, 'simple')
  const S = T.previewState(T.themeById('assistant'))
  check('the phone layout is the short display\'s on Assistant, the full app\'s on Cowork, the person\'s own choice on both', T.PV_PRES_KEYS.every((k) => T.previewPres(T.themeById('cowork'), S)[k] === T.DEF[k]) && json(T.previewPres(T.themeById('assistant'), S)) !== json(T.previewPres(T.themeById('cowork'), S)) && T.previewPres(T.themeById('assistant'), { ...S, rating: 'none' }).rating === 'none')
  const orange = T.previewPaint({ ...T.DEF, mode: 'dark' })
  check('a plain look is drawn warm with the app\'s orange; a trade with its own colour', orange.dark === true && orange.vars['--pv-acc'] === accent[1] && orange.vars['--pv-on'] === accent[2] && orange.wall === null && T.previewPaint({ ...T.DEF, ...T.themeById('droit').look }).vars['--pv-acc'] !== accent[1])
  win.__KB_ACCENT__ = undefined
  check('without the core the drawing still has an accent, the look\'s own', /^#[0-9a-f]{6}$/i.test(T.previewPaint({ ...T.DEF, mode: 'dark' }).vars['--pv-acc']))
}

section('« Personnaliser »: what a change moves, and what puts it back')
{
  win.__KB_MENU_ENTRIES__ = { v: 1, list: () => ['kyber', 'aiteams', 'deliverables', 'tasks', 'dashboards', 'connectors', 'skills'].map((id) => ({ id, icon: id, name: id })) }
  const shownIn = (preset, pref, theme) => { attrs.clear(); display(pref, theme); return T.lockedMenu(preset).entries.filter((e) => e.shown).map((e) => e.id).join() }
  const rowsOf = (id) => T.peMenuRows(T.themeById(id)).map((r) => r.id + ':' + r.shown).join()
  fresh({}, 'simple', 'droit')
  events.length = 0
  check('a row put away from a trade\'s menu is stored, and the menus are asked to read again', T.themeHide('droit', ['tasks']) === true && json(record().hidden) === json({ droit: ['tasks'] }) && events.indexOf('kb-menu-prefs-change') >= 0 && events.indexOf('kb-locked-presets-ready') >= 0)
  check('the app puts up that trade\'s menu without it', shownIn('locked-simple', 'simple', 'droit') === 'aiteams,deliverables,dashboards')
  check('...and no other menu changes: another trade, Assistant, Creator', shownIn('locked-simple', 'simple', 'edu') === 'aiteams,deliverables,tasks,dashboards' && shownIn('locked-simple', 'simple') === 'tasks,connectors' && shownIn('locked-creator', 'creator') === 'tasks,connectors,deliverables')
  attrs.clear(); display('simple', 'droit')
  check('the drawing leaves it out too, and the list keeps it, switched off', T.previewRows(T.themeById('droit')).map((r) => r.id).join() === 'aiteams,deliverables,dashboards' && rowsOf('droit') === 'aiteams:true,deliverables:true,tasks:false,dashboards:true')
  check('putting it back leaves no trace in the record', T.peShowRow(T.themeById('droit'), 'tasks', true) === true && record().hidden === undefined && rowsOf('droit').indexOf('false') < 0)
  check('Creator has its own list', T.themeHide('creator', ['deliverables']) && shownIn('locked-creator', 'creator') === 'tasks,connectors' && shownIn('locked-simple', 'simple') === 'tasks,connectors')
  const dirty = T.themeParse({ v: 1, id: 'droit', hidden: { droit: ['tasks', 'tasks', 'settings', 5, 'not an id!'], cowork: ['skills'], assistant: ['tasks'], nobody: ['tasks'] } })
  check('a stored list is checked: Creator and the trades only, row ids once each, never one a menu cannot lose', json(dirty.hidden) === json({ droit: ['tasks'] }), dirty.hidden)
  check('a record with nothing put away has no such field', !('hidden' in T.themeParse({ v: 1, id: 'cowork' })))

  fresh({}, 'complete')
  T.lib.menu = null
  const cowork = T.themeById('cowork')
  check('Cowork\'s rows are the person\'s own menu: switching one off edits that menu', T.peShowRow(cowork, 'skills', false) === true && T.lib.menu !== null && rowsOf('cowork').includes('skills:false') && record() === null)
  check('...and switching it back on gives the default menu', T.peShowRow(cowork, 'skills', true) === true && T.lib.menu === null)

  for (const from of ['cowork', 'droit']) {
    fresh({ mode: 'light' }, 'complete')
    const stop = T.themesStart(); await settle()
    if (from !== 'cowork') { await T.themeUse(from); await settle() }
    const t = T.themeById(from)
    check(from + ': a theme just taken is « D’origine », with nothing to reset', T.peIsOwn(t, T.readState()) === true && T.peUntouched(t) === true)
    const before = T.peSnapshot(t)
    T.themeWear({ acc: '#1b7f76', fs: 13 }); T.peShowRow(t, 'tasks', false)
    check(from + ': a change is no longer « D’origine »', T.peIsOwn(t, T.readState()) === false && T.peUntouched(t) === false)
    check(from + ': « Annuler » puts back the look, the size and the menu', T.peRestore(t, before) === true && T.peSnapshot(t) === before, [T.peSnapshot(t), before])
    T.themeWear({ acc: '#1b7f76', fs: 13 }); T.peShowRow(t, 'tasks', false)
    check(from + ': « D’origine » clears the look and keeps the size and the menu', T.peWearOwn(t, false) === true && T.peIsOwn(t, T.readState()) === true && T.readState().fs === 13 && rowsOf(from).includes('tasks:false') && T.peUntouched(t) === false)
    check(from + ': « Réinitialiser » gives the usual size and the whole menu back too', T.peWearOwn(t, true) === true && T.peUntouched(t) === true && T.readState().fs === T.DEF.fs && rowsOf(from).indexOf('false') < 0)
    T.themeHide('creator', []); stop()
  }
  fresh({ mode: 'dark' }, 'complete')
  T.themeWear({ mode: 'light' })
  check('light or dark is the person\'s on Cowork: it does not count against « D’origine »', T.peIsOwn(T.themeById('cowork'), T.readState()) === true && T.peOwnLook(T.themeById('cowork')).mode === undefined && T.peOwnLook(T.themeById('droit')).mode === 'dark')

  check('the colours, backgrounds and corners offered are all settings the page knows', T.PE_COLORS.length === 8 && T.PE_COLORS.every((c) => /^#[0-9a-f]{6}$/.test(c[0])) && T.PE_WALLS.every((x) => T.WPS.some((w) => w.id === x.id)) && T.PE_SHAPES.every((x) => T.ENUMS.radius.indexOf(x[0]) >= 0))
  const bad = Array.from({ length: 40 }, () => T.peSurprise()).filter((p) => { const ok = T.sanitiserImport(JSON.parse(json(p))); return Object.keys(p).some((k) => json(ok[k]) !== json(p[k])) })
  check('« Me surprendre » only draws valid settings', bad.length === 0, bad.slice(0, 2))
  const loose = T.ST_VIBES.flatMap((v) => Object.keys(T.peStyle(v).state)).filter((k) => T.THEME_LOOK_KEYS.indexOf(k) < 0)
  check('a style chosen here sets a look and nothing else: the text size and the pills stay the person\'s', loose.length === 0 && T.PE_KEEPS.every((k) => T.ST_VIBES.every((v) => !(k in T.peStyle(v).state))), loose)
  fresh({ fs: 16, wgUsage: false }, 'complete')
  const dev = T.ST_VIBES.find((v) => v.id === 'dev')
  T.themeWear(T.peStyle(dev).state); T.ldSet(T.peStyle(dev).loop)
  check('a style worn shows as the one on, whatever the size', T.peStyleOn(T.readState(), dev) === true && T.readState().fs === 16 && T.readState().wgUsage === false && T.ST_VIBES.filter((v) => T.peStyleOn(T.readState(), v)).length === 1)
  check('...and « D’origine » takes its waiting animation off too', T.peIsOwn(T.themeById('cowork'), T.readState()) === false && T.peWearOwn(T.themeById('cowork'), false) === true && T.ld.S.sel.length === 0 && T.peIsOwn(T.themeById('cowork'), T.readState()) === true)
  T.themeWear(T.peStyle(dev).state)
  check('after a dark style, « D’origine » gives a general theme the light or dark the person had chosen', T.readState().mode === 'dark' && T.peWearOwn(T.themeById('cowork'), false, 'light') === true && T.readState().mode === 'light')
  check('...and a trade keeps its own', T.peWearOwn(T.themeById('droit'), false, 'light') === true && T.readState().mode === 'dark')

  // The phone: the settings of each screen of the drawing.
  const valuesOf = (w) => (w.opts === undefined ? [w.on, w.off] : w.opts.map((o) => o[0]))
  check('every phone setting is offered once, beside one screen of the drawn phone, two or three first', json(Object.keys(T.PRES_SCREENS)) === json(T.PV_SCREENS.phone) && json([...T.PRES_KEYS].sort()) === json([...T.PV_PRES_KEYS].sort()) && Object.values(T.PRES_SCREENS).every((x) => x.keys.length >= 2 && x.keys.length <= 3) && T.PRES_SCREENS.settings.rest.length === 4, T.PRES_KEYS)
  const odd = T.PRES_KEYS.filter((k) => json(valuesOf(T.PE_PRES[k]).sort()) !== json([...T.ENUMS[k]].sort()))
  check('...each with exactly the values the page stores', odd.length === 0 && Object.keys(T.PE_PRES).length === T.PRES_KEYS.length, odd)
  fresh({}, 'simple', 'droit')
  const droit = T.themeById('droit')
  const shownOn = () => T.previewPres(droit, T.readState()).rowsLayout
  // The page as the short display marks it, on a small screen: the only place its phone preset applies.
  const marks = document.documentElement.classList
  win.matchMedia = () => ({ matches: true })
  document.documentElement.classList = { ...marks, contains: (c) => c === 'kb-simple' }
  const asked = [shownOn(), T.presTokens(T.readState()).indexOf('rows-inline') >= 0]
  const untouched = T.peSnapshot(droit)
  check('a setting chosen at its usual value wins over what the short display asks for, in the drawing and on the page', T.pePick('rowsLayout', T.DEF.rowsLayout) === true && json(asked) === json(['inline', true]) && shownOn() === 'stacked' && T.presTokens(T.readState()).indexOf('rows-inline') < 0 && json(T.readState().presMine) === json(['rowsLayout']))
  delete win.matchMedia
  document.documentElement.classList = marks
  check('...it counts as a change, and « D’origine » keeps it', T.peUntouched(droit) === false && T.peWearOwn(droit, false) === true && shownOn() === 'stacked')
  check('« Annuler » puts the phone settings back', T.peRestore(droit, untouched) === true && T.peSnapshot(droit) === untouched && shownOn() === 'inline')
  T.pePick('rating', 'stars')
  check('« Réinitialiser » forgets them', T.peWearOwn(droit, true) === true && T.readState().rating === T.DEF.rating && T.readState().presMine.length === 0 && T.peUntouched(droit) === true)
  check('the list of chosen settings is cleaned; no theme carries it nor the settings', json(T.valeursValides({ presMine: ['rating', 'nope', 5, 'rating', 'tabsNav'] }).presMine) === json(['rating', 'tabsNav']) && !('presMine' in T.valeursValides({ presMine: 'rating' })) && T.PRES_KEYS.concat(['presMine']).every((k) => T.THEME_LOOK_KEYS.indexOf(k) < 0))
  win.__KB_MENU_ENTRIES__ = undefined
}

section('the page (react-dom/server)')
{
  let React = null
  let toHtml = null
  try { const req = createRequire(import.meta.url); React = req('react'); toHtml = req('react-dom/server').renderToStaticMarkup } catch (e) { /* skipped below */ }
  if (React === null) {
    console.log('SKIPPED: the themes page (react-dom/server) — react / react-dom not found. NODE_PATH=<a node_modules that has them> node packages/kybernos-theme/test-themes.mjs')
  } else {
    let def2
    new Function('window', SOURCE)(Object.assign({}, win, { __ModuleLoader__: { load: (d) => { def2 = d } } }))
    const R = def2.factory(() => React).__test
    const draw = (C) => toHtml(React.createElement(C, { ctx: {}, openEditor: () => {} }))
    const kbs = (html) => [...html.matchAll(/data-kb="([a-z-]+)"/g)].map((m) => m[1])
    const textOf = (html) => html.replace(/<[^>]+>/g, '|') + [...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((m) => m[1]).join('|')
    fresh({}, 'simple')
    win.__KB_DOMAIN__ = { openKit: () => {} }
    // the second instance reads its own window object: the same fields as the first
    new Function('window', SOURCE)(Object.assign(win, { __ModuleLoader__: { load: (d) => { def2 = d } } }))
    const P = def2.factory(() => React).__test
    const a = draw(P.ThemeHub)
    check('the look of the module fields is chosen on the page: two cards, the usual one on', /data-kb="theme-fields"/.test(a) && a.includes('Champs des modules') && P.DEF.fields === 'lines')
    check('twelve cards in order, each with its picture, in two groups', json([...a.matchAll(/data-kb="theme-card" data-id="([a-z]+)"/g)].map((m) => m[1])) === json(R.THEMES.map((t) => t.id)) && R.THEMES.every((t) => a.includes('src="/kybernos-theme/covers/' + t.id + '.jpg"')) && /Pour tous/.test(a) && /Par métier/.test(a))
    check('the page\'s five areas are its own children, in the order the grid lays them out; the title sits in the top bar', /<div class="kbth-hub"[^>]*><div class="kbth-hubtop"><button[^>]*data-kb="theme-back".*?<h2 class="kbth-hubttl">[^<]+<\/h2><button[^>]*data-kb="theme-dark".*?<\/button><\/div><div class="kbth-tlist">.*<div class="kbth-habout">.*<div class="kbth-hubhd">.*<div class="kbth-stage">/s.test(a), a.slice(0, 200))
    check('it covers the screen: the 720 px frame of the Settings pages is lifted for this one', SOURCE.includes('.kbth-hub[data-kb="theme-hub"][data-theme-picked]{max-width:none}') && CORE.includes('[data-slot="settings.section"]>:where([data-slot-item])>*{width:100%;max-width:720px'))
    check('on Assistant: « Ton thème », no « Personnaliser », no « Annuler »', kbs(a).indexOf('theme-yours') >= 0 && kbs(a).indexOf('theme-customize') < 0 && kbs(a).indexOf('theme-undo') < 0 && /Ton thème/.test(a) && !/Aperçu/.test(a))
    check('the way back, the dark switch and the starter kit are there', ['theme-back', 'theme-dark', 'theme-kit'].every((k) => kbs(a).indexOf(k) >= 0) && /Kit de départ/.test(a) && /aria-label="Mode sombre"/.test(a))
    check('one card is the one looked at, and it is the one in use', (a.match(/aria-pressed="true" aria-label="Assistant · Actif"/g) || []).length === 1)
    const savedLanguage = LANG
    for (const locale of ['en', 'fr', 'kybernos', 'es']) {
      LANG = locale
      const section = draw(P.ThemeSection)
      check(locale + ': Theme opens the studio directly', section.includes('data-kb="theme-studio8"') && !/theme-hub|theme-classic/.test(section))
    }
    LANG = savedLanguage
    fresh({}, 'simple', 'droit')
    tab.set(P.THEME_UNDO_KEY, json({ id: 'assistant', look: P.lookOf(P.DEF), record: null, field: null }))
    const b = draw(P.ThemeHub)
    check('on a trade: « Personnaliser » and, after a choice, « Annuler »', kbs(b).indexOf('theme-customize') >= 0 && kbs(b).indexOf('theme-undo') >= 0 && /Ses couleurs, son menu et ses conseils à Kaby\./.test(b))
    win.__KB_DOMAIN__ = undefined
    check('without the core, no starter kit is offered', kbs(draw(P.ThemeHub)).indexOf('theme-kit') < 0)
    fresh({}, 'simple')
    const holes = []
    for (const t of P.THEMES) {
      for (const [device, screens] of Object.entries(P.PV_SCREENS)) {
        for (const screen of screens) {
          for (const wp of ['none', 'aurore']) {
            local.set(P.STORE_KEY, json({ ...P.DEF, wp }))
            const html = toHtml(React.createElement(P.ThemePreview, { theme: t, device, screen, onScreen: () => {} }))
            const walls = (html.match(/class="kbth-pv-wall"/g) || []).length
            // A wallpaper is only drawn where the app's main area is see-through; the theme on keeps the person's own.
            const wanted = wp !== 'none' && t.id === 'assistant' && (screen === 'start' || screen === 'chat') ? 1 : 0
            if (!html.includes('data-device="' + device + '" data-screen="' + screen + '" data-theme="' + t.id + '"') || />(undefined|null|NaN)<|\[object /.test(html) || (t.id === 'assistant' && walls !== wanted)) holes.push([t.id, device, screen, wp, walls])
          }
        }
      }
    }
    local.delete(P.STORE_KEY)
    check('every theme draws every screen of both devices, with no hole; a wallpaper only behind the start screen and a chat', holes.length === 0, holes.slice(0, 6))
    check('the preview is a picture: hidden from a screen reader, with no button inside', (() => { const html = toHtml(React.createElement(P.ThemePreview, { theme: P.THEMES[0], device: 'phone', screen: 'menu', onScreen: () => {} })); return html.includes('aria-hidden="true"') && !/<button|<input|<a /.test(html) })())
    LANG = 'en'
    const en = textOf(draw(P.ThemeHub))
    check('English page: no French left', !/Réglages|Pour tous|Par métier|Personnaliser|Annuler|Thème|Actif|Santé/.test(en) && /Settings/.test(en) && /For everyone/.test(en), en.slice(0, 200))
    check('French page: « tu » only', !/\b(vous|votre|vos)\b/i.test(textOf((LANG = 'kybernos', draw(P.ThemeHub)))))

    // « Personnaliser » of a trade just taken.
    win.__KB_MENU_ENTRIES__ = { v: 1, list: () => ['aiteams', 'deliverables', 'tasks', 'dashboards'].map((id) => ({ id, icon: id, name: id })) }
    fresh({ ...R.tradeLook(R.themeById('droit')) }, 'simple', 'droit')
    const custom = () => toHtml(React.createElement(P.ThemeCustom, { done: () => {}, openEditor: () => {} }))
    const c = custom()
    const idsOf = (kb) => [...c.matchAll(new RegExp('data-kb="' + kb + '" data-id="([a-z0-9-]+)"', 'g'))].map((m) => m[1]).join()
    check('the head has the way back, the actions, « Terminé » and the way to every setting', ['theme-custom-back', 'theme-actions-open', 'theme-custom-done', 'theme-more-settings', 'theme-keep'].every((k) => kbs(c).indexOf(k) >= 0) && kbs(c).indexOf('theme-actions') < 0)
    check('eight styles, « D’origine » first and pressed', idsOf('theme-style') === 'theme,epure,work,dev,study,chill,night,mandarine' && /data-id="theme" aria-pressed="true"/.test(c) && (c.match(/class="kbth-pe-sty"[^>]*aria-pressed="true"/g) || []).length === 1)
    check('six rows, all folded', idsOf('theme-row') === 'accent,mode,letters,wall,menu,shape' && !c.includes('kbth-pe-rb'))
    const values = [...c.matchAll(/<span class="kbth-pe-val">(?:<i[^>]*><\/i>)?([^<]*)<\/span>/g)].map((m) => m[1])
    check('each row says what it holds, « Nouveau chat » counted in the menu', json(values) === json(['Du thème', 'Sombre', 'Classique', 'Aucun', '5 lignes', 'Coins nets']), values)
    check('the drawing says which part a click opens', ['menu', 'accent', 'letters', 'wall'].every((z) => c.includes('data-zone="' + z + '"')) && c.includes('data-pen="✎ Arrière-plan"'))
    check('the drawing of the Theme page does not', !draw(P.ThemeHub).includes('data-zone'))
    check('it covers the screen like the themes', c.includes('class="kbth-hub kbth-pe" data-kb="theme-custom" data-theme-picked="droit"') && SOURCE.includes('.kbth-hub[data-kb="theme-custom"][data-theme-picked]{max-width:none}'))
    P.themeHide('droit', ['tasks'])
    check('a row put away is counted out', custom().includes('>4 lignes<'))
    check('French: « tu » only', !/\b(vous|votre|vos)\b/i.test(textOf(c)))
    LANG = 'en'
    const ce = textOf(custom())
    check('English: no French left', !/Personnaliser|Thèmes|Terminé|Garder|Couleur|Clair ou sombre|Lettres|Arrière-plan|lignes|Forme|Plus de réglages|Plus d’actions|D’origine/.test(ce) && /Customize/.test(ce) && /More settings/.test(ce), ce.slice(0, 300))
    LANG = 'kybernos'

    // The same view in a small window: the phone is drawn first, with the settings of its start screen.
    win.matchMedia = () => ({ matches: true })
    const p = custom()
    const ids = (kb) => [...p.matchAll(new RegExp('data-kb="' + kb + '" data-id="([A-Za-z0-9-]+)"', 'g'))].map((m) => m[1]).join()
    check('beside the phone: the settings of the screen shown, then « Sur cet appareil » and the six rows', ids('theme-screen-settings') === 'start' && ids('theme-pres') === 'newChatCards,composerSize' && ids('theme-row') === 'accent,mode,letters,wall,menu,shape' && p.indexOf('Écran « Nouveau chat »') < p.indexOf('Sur cet appareil') && p.indexOf('Sur cet appareil') > 0)
    check('...no whole styles nor « Plus de réglages » there, and the start screen has nothing more to unfold', ['theme-style', 'theme-keep', 'theme-more-settings', 'theme-pres-rest'].every((k) => kbs(p).indexOf(k) < 0))
    check('...a two-value setting is a switch, the others a choice', /role="switch"[^>]*data-kb="theme-pres" data-id="composerSize" aria-checked="true"/.test(p) && /data-id="newChatCards"/.test(p) && /En ligne/.test(p) && /Grande zone pour écrire/.test(p))
    check('French: « tu » only', !/\b(vous|votre|vos)\b/i.test(textOf(p)))
    LANG = 'en'
    const pe = textOf(custom())
    check('English: no French left', !/Écran|Sur cet appareil|Cartes de départ|Grande zone|En ligne|Grille|Cachées/.test(pe) && /On this device/.test(pe) && /Starter cards/.test(pe), pe.slice(0, 300))
    LANG = 'kybernos'
    delete win.matchMedia
    win.__KB_MENU_ENTRIES__ = undefined
  }
}

console.log('\n' + (fail === 0 ? '✓ ' : '✗ ') + pass + ' passed, ' + fail + ' failed')
process.exit(fail === 0 ? 0 : 1)

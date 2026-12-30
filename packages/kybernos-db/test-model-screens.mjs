// The screens of « AI Providers & Models » (screens/models.html, provs.js, provs-pages.js: providers, models, default model, this computer, usage): served by the same rule as the others, what they name exists,
// the health of a model comes from its last use only, the plan of Kybernos is never told in dollars, and what is not read yet never reads as « nothing ».
//
//   node packages/kybernos-db/test-model-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-model-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { ALONE } = await import('./screen-comments.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('models.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const provs = src('provs.js')
const pages = src('provs-pages.js')
const ours = provs + '\n' + pages
const core = read('../../sources/kybernos-plugin-client/14m-model-screens.js')
const models = read('../kybernos-models/client.js')
const local = read('../kybernos-modeles-locaux/client.js')
const plain = (v) => JSON.parse(JSON.stringify(v))

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'models.html?app=models&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-5), ['kit.js', 'provs.js', 'provs-pages.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'kit.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'models.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, every icon and every action exists', () => {
  const all = scripts.map(src).join('\n;\n')
  assert.doesNotThrow(() => new Script(all))
  const icons = new Set([...all.matchAll(/[{,\s]["']?([a-z0-9-]+)["']?: ?["'`]</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\b(?:ic|it)\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g)].map((m) => m[1]))
  assert.ok(asked.size > 30, String(asked.size))
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
  const named = new Set([...ours.matchAll(/data-a="(mo[a-z0-9]+)[:"]/g), ...ours.matchAll(/['`](mo[a-z0-9]+):['`$]/g), ...ours.matchAll(/btnS\(['`](mo[a-z0-9]+)/g)].map((m) => m[1]).filter((a) => !['mod', 'model'].includes(a)))
  assert.ok(named.size > 30, String(named.size))
  assert.deepEqual([...named].filter((a) => !new RegExp('[\\s{,]' + a + ': ').test(ours)), [])
})

test('every word is there in both languages', () => {
  for (const s of [provs, pages]) assert.doesNotMatch(s, /\bm[oq]T\((['"`])(?:(?!\1).)*\1\)/)
})

test('what it asks around is answered there, and one function reaches the network', () => {
  const of = (re) => new Set([...ours.matchAll(re)].map((m) => m[1]))
  const seam = models.slice(models.indexOf('KB-SCREEN-SEAM'))
  const asked = of(/mlS\('([a-zA-Z]+)'/g)
  assert.ok(asked.size >= 15, String(asked.size))
  for (const op of asked) assert.match(seam, new RegExp('\\b' + op + '\\b'), op)
  for (const op of of(/mlP\('([a-zA-Z]+)'/g)) assert.match(core, new RegExp('\\b' + op + ':'), op)
  for (const f of ['cards', 'wire', 'adopt', 'same', 'link', 'why', 'refused']) assert.match(local.slice(local.indexOf('__KB_LOCAL__')), new RegExp('\\b' + f + '\\b'), f)
  assert.ok([...ours.matchAll(/\bfetch\(/g)].length <= 1)
  assert.doesNotMatch(ours, /mlJ\(['`]https?:/)
})

/* the records, made from the answers */
const NOW = Date.now()
const mod = (more) => ({ id: 'acme/large', route: 'acme', m: 'large', p: 'acme', t: 'Large', type: 'text', on: true, plan: false, free: false, f: { costIn: 2, costOut: 10 }, ...more })
const prov = (more) => ({ id: 'acme', t: 'Acme', kind: 'key', st: 'ok', use: 'text', route: true, ways: [], ...more })
const box = (state) => {
  const b = { MK: { recs: {}, put: {} }, LANG: 'en', LAY: {}, SMART: {}, PARTS: { page: {}, pages: {} }, VIEWS: {}, MORE_VIEWS: {}, ICONS: {}, A: {}, S: {}, fe: (f, e) => e, h: String, ic: () => '', bdg: (t) => t, plu: (n, w) => `${n} ${w}s`, two: (a, x) => a + x, OP: (l) => l, F1: (k, l, t, o) => ({ k, l, t, o }), T1: () => ({}), T1a: String, fld: () => ({}), norm: String, quiet () {}, draw () {}, host: () => () => null, M: (k, id) => (b.MK.recs[k] || []).find((x) => x.id === id), document: { addEventListener () {} }, setTimeout () {}, fetch: async () => { throw new Error('off') } }
  b.window = b; b.parent = { location: { origin: '' } }
  runInNewContext(provs + ';globalThis.run=(o)=>{Object.assign(ML,o);mlMake();return MK.recs};globalThis.uses=useAll;globalThis.price=priceM', b)
  b.recs = b.run({ chats: {}, agents: {}, fav: [], det: {}, ...state })
  return b
}
const list = (provs, mods) => ({ provs, mods })
const health = (o) => new Map([['acme/large', o]])

test('the record renders the seam view, never another provider catalogue or pool client', () => {
  assert.doesNotMatch(ours, /vercel-token-pass|moonshotai\/kimi-k3|kybernos-models\/pool|cooldownUntil/)
  const b = box({ list: list([prov()], []) })
  const view = { words: { title: 'Keys (pool)', key: 'New API key', add: 'Add key', name: 'Name' }, rows: [{ id: 'one', label: 'Main', action: 'disable', state: 'active', button: 'Disable' }, { id: 'two', label: 'Extra', action: 'enable', state: 'disabled', button: 'Enable' }] }
  Object.assign(b, { host: () => () => view, lines: l => l.join(''), sec: (t, body) => t + body, btnS: (a, t) => a + t, it: (i, t, s, end) => t + end, fdL: (id, t, ph, v, type) => t + type })
  const render = runInNewContext(pages.slice(pages.indexOf('const poolO ='), pages.indexOf('const keyO =')) + ';poolO', b)
  assert.equal(render(prov()), '')
  const x = prov({ pool: true })
  assert.match(render(x), /Keys \(pool\).*mopooltoggle:acme\|one\|disable.*mopooltoggle:acme\|two\|enable.*New API keypassword.*mopooladd:acme/)
  view.busy = true
  assert.doesNotMatch(render(x), /mopooladd|mopooltoggle/)
  view.busy = false; view.stale = true; view.error = 'Change saved. Could not reload keys.'
  assert.match(render(x), /role="alert".*mopoolread:acme/)
  assert.doesNotMatch(render(x), /mopooladd|mopooltoggle/)
})

test('first provider render waits for one core read and no auxiliary read; refresh remains explicit', async () => {
  const b = box({}), reads = [], timers = [], background = []
  let kit
  Object.assign(b, { APP: {}, document: { documentElement: {} }, $: () => ({}), QS: { get: () => 'prov|' }, D: () => ({ key: 'prov' }), TB: {}, watchDocTheme () {}, addEventListener () {}, setInterval: (f, ms) => timers.push(ms),
    clearTimeout () {}, host: () => (op, args) => { if (op === 'read') reads.push(args[0]); if (op === 'list') return { ready: true, ...list([prov()], []) } },
    fetch: async path => { background.push(path); return { json: async () => ({ ok: false }) } },
    kitStart: async o => { kit = o; await o.read(); b.S.page = 'doc'; o.tidy({}, false) },
    todoO () {}, ideasO () {}, KEPT: {}, pill () {}, partF () {}, mqT: b.fe })
  runInNewContext(pages.slice(pages.indexOf('const homePanelsO =')) + ';globalThis.once = mlReadOnce;globalThis.needs = mlNeeds', b)
  await b.KB_START()
  assert.deepEqual(reads, [undefined]); assert.deepEqual(background, [])
  assert.equal(b.MK.recs.prov[0].id, 'acme')
  assert.deepEqual(timers, [20000, 90000])
  await kit.read(true); assert.deepEqual(reads, [undefined, true])
  b.S.page = 'home'; assert.deepEqual(plain(b.needs()), ['health', 'seat', 'around', 'sum', 'ans', 'quota', 'rt'])
  await Promise.all([b.once('health'), b.once('health')]); assert.equal(background.length, 1)
  await b.once('health'); assert.equal(background.length, 2)
})

test('slow startup preserves a deep link; pending and failed snapshots cannot replace the last valid list', async () => {
  const b = box({}), main = { addEventListener () {} }
  let slow, finish, opened, snapshot = { ready: true, ...list([prov()], []) }
  Object.assign(b, { APP: {}, document: { documentElement: {} }, $: () => main, QS: { get: () => 'prov|acme' }, T1: () => ({ name: 'providers' }), watchDocTheme () {}, addEventListener () {}, setInterval () {}, clearTimeout () {},
    setTimeout: (f, ms) => { if (ms === 12000) slow = f }, host: () => op => op === 'read' ? new Promise(resolve => { finish = resolve }) : op === 'list' ? snapshot : null,
    kitStart: async o => { opened = o.first() }, todoO () {}, ideasO () {}, KEPT: {}, pill () {}, partF () {}, mqT: b.fe })
  runInNewContext(pages.slice(pages.indexOf('const cutO ='), pages.indexOf('const tryDo =')) + pages.slice(pages.indexOf('const homePanelsO =')) + ';globalThis.snapshot = () => [mlList(), ML.list.provs[0]?.id]', b)
  const start = b.KB_START()
  slow(); assert.match(main.innerHTML, /Still reading/); assert.equal(opened, undefined)
  finish(); await start
  assert.deepEqual(plain(opened), { dt: 'providers', name: 'acme' })
  for (const flags of [{ ready: false }, { ready: true, error: 'offline' }]) {
    snapshot = { ...list([], []), ...flags }
    assert.deepEqual(plain(b.snapshot()), [false, 'acme'])
  }
})

test('the health of a model is its last use, kept with its moment, and nothing is asked to know it', () => {
  const hs = (h) => { const m = box({ list: list([prov()], [mod()]), health: h && health(h) }).recs.mod[0]; return [m.hs, m.at] }
  assert.deepEqual(hs(null), ['new', 0])
  assert.deepEqual(hs({ lastOkAt: NOW - 5000 }), ['ok', NOW - 5000])
  assert.deepEqual(hs({ uses: [{ at: NOW - 9000, ok: true, ms: 400 }, { at: NOW - 1000, ok: false, error: 'overloaded' }] }), ['bad', NOW - 1000])
  assert.deepEqual(hs({ uses: [{ at: NOW, ok: true, ms: 60000 }] }), ['slow', NOW])
  assert.deepEqual(hs({ lastOkAt: NOW - 9000, lastErrorAt: NOW - 1000 }), ['bad', NOW - 1000])
  // the only question put to a model is behind a button
  assert.equal([...ours.matchAll(/mlS\('callTest'/g)].length <= 1, true)
  for (const m of ours.matchAll(/setInterval\(([^\n]{0,200})/g)) assert.doesNotMatch(m[1], /callTest|mocheck/)
})

const line = (more) => { const d = new Date(); const p = (x) => String(x).padStart(2, '0'); return { day: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, chat: 'session-c1', agent: '', model: 'acme/large', n: 1, input: 1e6, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0, ...more } }
const first = (state, l) => plain(box({ ...state, ans: { since: '2020-01-01', lines: [line(l)] }, sum: { daily: [], models: {} } }).uses()[0])

test('a use costs its public price with an own key, nothing on this computer, and never dollars in the plan of Kybernos', () => {
  const key = first({ list: list([prov()], [mod()]) })
  assert.deepEqual([key.pay, key.cost, key.tok], ['key', 2, 1e6])
  const mine = first({ list: list([prov({ kind: 'local' })], [mod({ f: { costIn: '', costOut: '' } })]) })
  assert.deepEqual([mine.pay, mine.cost], ['free', 0])
  // a price written by the person on an address of this computer is a price
  const proxy = first({ list: list([prov({ kind: 'local' })], [mod()]) })
  assert.deepEqual([proxy.pay, proxy.cost], ['key', 2])
  const plan = first({ list: list([prov({ id: 'kybernos', kind: 'kyb' })], [mod({ id: 'kybernos/large', route: 'kybernos', p: 'kybernos' })]) }, { model: 'kybernos/large', usd: 3 })
  assert.deepEqual([plan.pay, plan.cost], ['plan', 0])
})

test('a new price changes the cost shown at once', () => {
  const b = box({ list: list([prov()], [mod()]), ans: { since: '2020-01-01', lines: [line()] }, sum: { daily: [], models: {} } })
  assert.equal(b.uses()[0].cost, 2)
  b.run({ list: list([prov()], [mod({ f: { costIn: 5, costOut: 10 } })]) })
  assert.equal(b.uses()[0].cost, 5)
  assert.equal(b.price(b.recs.mod[0]).startsWith('$'), true)
})

test('an account of the engine with no model does not count as a provider that works', () => {
  const dsh = prov({ id: 'dsh', kind: 'dsh' })
  assert.equal(box({ list: list([dsh], []) }).recs.prov[0].st, 'none')
  assert.equal(box({ list: list([dsh], [mod({ p: 'dsh' })]) }).recs.prov[0].st, 'ok')
})

test('a list that did not answer is not an empty one, and a comment never asks for a key', () => {
  assert.match(pages, /const none = [^\n]*wait = e => ML\.list \? e : \[/)
  assert.match(ALONE.models('AI Providers & Models'), /key/)
})

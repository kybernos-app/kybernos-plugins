// The screens of « Apps » (screens/apps.html, kit.js, apps.js, apps-pages.js): served by the same rule as the others, what they name exists, the lists say what each route really answered, a secret goes to its
// route and nowhere else, and the Apps page of the core stays when this bundle is not there.
//
//   node packages/kybernos-db/test-apps-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-apps-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { ALONE } = await import('./screen-comments.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('apps.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const kit = src('kit.js')
const ours = src('apps.js') + '\n' + src('apps-pages.js')
const plain = (v) => JSON.parse(JSON.stringify(v))

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'apps.html?app=apps&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-5), ['kit.js', 'apps.js', 'apps-pages.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'kit.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'apps.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, every icon and every action exists', () => {
  const all = scripts.map(src).join('\n;\n')
  assert.doesNotThrow(() => new Script(all))
  const icons = new Set([...all.matchAll(/[{,\s]["']?([a-z0-9-]+)["']?: ?["'`]</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\b(?:ic|mi|it|box)\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g), ...ours.matchAll(/\bro?w?1\('([a-z0-9-]+)'/g)].map((m) => m[1]))
  assert.ok(asked.size > 20)
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
  const named = new Set([...ours.matchAll(/data-a="(ap[a-z0-9]+)[:"]/g), ...ours.matchAll(/(?:btnS|radio)\(['`](ap[a-z0-9]+)/g), ...ours.matchAll(/['`](ap[a-z0-9]+):['`$]/g)].map((m) => m[1]))
  assert.ok(named.size > 45, String(named.size))
  assert.deepEqual([...named].filter((a) => !new RegExp('[\\s{,]' + a + ': ').test(ours)), [])
})

test('every word is there in both languages', () => {
  for (const [f, s] of [['kit.js', kit], ['apps.js', src('apps.js')], ['apps-pages.js', src('apps-pages.js')]]) assert.doesNotMatch(s, /\b(?:fe|a[pq]T)\((['"`])(?:(?!\1).)*\1\)/, f)
})

test('what it asks of the page around, the core and the Apps bundle answer', () => {
  const bundle = read('../kybernos-composio/client.js')
  const given = between(bundle, 'const kbCpKit = Object.freeze({', '\n    })')
  const core = read('../../sources/kybernos-plugin-client/21-satellite-pages-themes-skills.js')
  const ops = new Set([...ours.matchAll(/apHost\('([a-z]+)'/g)].map((m) => m[1]))
  assert.ok(ops.size >= 9)
  for (const op of ops) assert.ok(new RegExp('\\b' + op + '\\b').test(given) || core.includes("'" + op + "'"), op)
  // one function reaches the network, and no address of another site is ever read by the page itself
  assert.equal([...ours.matchAll(/\bfetch\(/g)].length, 1)
  assert.doesNotMatch(ours, /apCall\('\w+', ['`]https?:/)
})

/* the lists, made from the answers of the routes */
const lists = (over) => {
  const AP = { by: { gmail: { n: 'Gmail', d: 'Mail' } }, first: {}, test: {}, uses: {}, heard: { used: {}, items: {} }, rules: { apps: {}, n: {}, last: [] }, acts: {}, ...over }
  const box = { AP, MK: { recs: {} }, LANG: 'en', fe: (f, e) => e, apT: (f, e) => e, bdg: (t) => t, h: String, ic: () => '', Date, plu: (n, w) => `${n} ${w}s`, localStorage: { getItem: () => null, setItem () {} }, document: { addEventListener () {} }, M: () => null, host: () => null, fetch: () => null, setTimeout: () => 0, clearTimeout () {}, URL }
  runInNewContext(between(src('apps.js').replace(/^const AP = .*$/m, ''), 'const KCLOUD', '/* what each route last said is kept') + ';globalThis.out={conns:conns1(),tools:tools1(),sources:sources1(),gate:gate1(),via:via()}', box)
  return plain(box.out)
}

test('an app has the state of its worst account, and its rules, calls and agents', () => {
  const kc = { offered: true, connected: true, entitled: true, connections: [{ id: 'a', toolkit: 'gmail', status: 'active', isDefault: true, createdAt: '2026-12-01' }, { id: 'b', toolkit: 'gmail', status: 'expired', alias: 'Home', createdAt: '2026-12-02' }, { id: 'c', toolkit: 'odd_app', status: 'some-new-status', createdAt: '' }] }
  const o = lists({ chosen: 'kybernos', kc, rules: { apps: { 'app:gmail': { about: 'The mail of the shop' } }, n: { 'app:gmail': 3 }, last: [{ k: 'app:gmail', a: 'GMAIL_SEND', by: 'Nora', at: 1, ok: true }] } })
  assert.deepEqual(o.conns.map((x) => [x.id, x.t, x.st, x.d, x.n, x.acc.length, x.use.length]), [['gmail', 'Gmail', 'old', 'The mail of the shop', 3, 2, 1], ['odd_app', 'Odd app', 'idk', '', 0, 1, 0]])
  assert.equal(o.gate, '')
  assert.equal(lists({ chosen: 'kybernos', kc: { offered: true, connected: false } }).gate, 'sign')
  assert.equal(lists({ chosen: 'kybernos', kc: { offered: true, connected: true, entitled: false } }).gate, 'plan')
  assert.equal(lists({ chosen: 'composio', key: { configured: false } }).gate, 'key')
})

test('a tool never shows « Connected » for a server that failed, is off or offers nothing', () => {
  const srv = (nom, live, more) => ({ nom, transport: 'streamable-http', url: 'https://x', updatedAt: '2026-01-01', live, ...more })
  const l = { loaded: true, phase: 'active', tools: 1, list: [{ name: 'del', write: true }, { name: 'read', write: false }] }
  const o = lists({ mcp: { connecteurs: [srv('good', l), srv('failed', { ...l, phase: 'failed' }), srv('empty', { ...l, tools: 0, list: [] }), srv('off', l, { disabled: true }), srv('young', { ...l, tools: 0 }, { updatedAt: new Date().toISOString() }), srv('unseen', null), srv('playwright-mcp', l)] }, rules: { apps: { 'mcp:good': { writes: 'ask', acts: { read: 'no' } } } } })
  const by = Object.fromEntries(o.tools.map((x) => [x.c.nom, x]))
  assert.deepEqual(Object.values(by).map((x) => x.st), ['ok', 'bad', 'bad', 'off', 'start', 'idk', 'ok'])
  assert.deepEqual(by.good.acts.map((a) => a.mode), ['ask', 'no'], 'the rule of the changes, then what one action was given')
  assert.deepEqual(by.failed.acts.map((a) => a.mode), ['yes', 'yes'])
  assert.equal(by['playwright-mcp'].own, true)
})

test('a source shows the last thing it gave, and a read that failed', () => {
  const o = lists({ src: [{ id: 's1', kind: 'webhook', name: 'Orders' }, { id: 's2', kind: 'mqtt', name: 'Heat', brokerUrl: 'mqtts://b', topic: 't' }], heard: { items: { s1: { at: 5, text: 'x' } }, used: { 'mqtt:s2': ['Workshop'] } }, test: { 'src:s2': { bad: true, text: 'No answer' } } })
  assert.deepEqual(o.sources.map((x) => [x.st, x.why, x.last?.text, x.use.length]), [['ok', '', 'x', 0], ['bad', 'No answer', undefined, 1]])
})

test('a secret is typed in a password field, sent in one call, and never kept by the page', () => {
  const pages = src('apps-pages.js')
  for (const l of pages.match(/fdL\('ap[vkx]', aqT\([^)]*(?:key|value|Key)[^)]*\)[^)]*\)/g) || []) assert.match(l, /'password'/, l)
  assert.doesNotMatch(ours, /localStorage\.setItem\([^)]*(?:key|secret|valOf)/i)
  // the only place that shows a secret is the answer that has just created it
  assert.equal([...pages.matchAll(/secretDlg\(r\.j\.secret/g)].length, 2)
  // the key of an API waits in the page between its two steps, then goes
  assert.match(pages, /A\.close\(\); AP\.spec = null;/)
})

test('the core shows these screens only when both bundles are there, and its own page otherwise', () => {
  assert.match(read('./client.js'), /Apps: Page\.Apps/)
  const core = read('../../sources/kybernos-plugin-client/21-satellite-pages-themes-skills.js')
  assert.match(core, /__KB_APPS_KIT__/)
  assert.match(core, /ComposioPage/)
  assert.match(ALONE.apps('Apps'), /Apps/)
})

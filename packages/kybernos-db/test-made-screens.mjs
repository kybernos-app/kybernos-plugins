// The screens of « Creations » (screens/made.html, made.js, made-pages.js: creations, dashboards, documents): served by the same rule as the others, what they name exists, what is not read yet never reads as « nothing »,
// each click writes to the route that holds it, and the former pages of the core stay when this bundle is not there.
//
//   node packages/kybernos-db/test-made-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-made-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { ALONE } = await import('./screen-comments.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('made.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const made = src('made.js')
const pages = src('made-pages.js')
const ours = made + '\n' + pages
const core = read('../../sources/kybernos-plugin-client/14l-creation-screens.js')
const plain = (v) => JSON.parse(JSON.stringify(v))

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'made.html?app=made&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-5), ['kit.js', 'made.js', 'made-pages.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'kit.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'made.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, every icon and every action exists', () => {
  const all = scripts.map(src).join('\n;\n')
  assert.doesNotThrow(() => new Script(all))
  const icons = new Set([...all.matchAll(/[{,\s]["']?([a-z0-9-]+)["']?: ?["'`]</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\b(?:ic|mi|it|box)\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g), ...ours.matchAll(/(?:'\)|'Versions'), '([a-z0-9-]+)'(?:\]|, '#)/g)].map((m) => m[1]).filter((i) => !['green', 'red', 'gray', 'blue', 'orange', 'wsadd', 'refresh'].includes(i)))
  assert.ok(asked.size > 40, String(asked.size))
  assert.deepEqual([...asked].filter((i) => !i.startsWith('md') && !icons.has(i)), [])
  const named = new Set([...ours.matchAll(/data-a="(md[a-z0-9]+)[:"]/g), ...ours.matchAll(/['`](md[a-z0-9]+):['`$]/g), ...ours.matchAll(/btnS\(['`](md[a-z0-9]+)/g), ...ours.matchAll(/['`](md[a-z0-9]+):[a-z]+['`]/g)].map((m) => m[1]))
  assert.ok(named.size > 35, String(named.size))
  assert.deepEqual([...named].filter((a) => !new RegExp('[\\s{,]' + a + ': ').test(ours)), [])
})

test('every word is there in both languages', () => {
  for (const s of [made, pages]) assert.doesNotMatch(s, /\bm[dp]T\((['"`])(?:(?!\1).)*\1\)/)
})

test('what it asks of the page around, the core answers, and one function reaches the network', () => {
  const ops = new Set([...ours.matchAll(/mdHost\('([a-zA-Z]+)'/g)].map((m) => m[1]))
  assert.ok(ops.size >= 15)
  for (const op of ops) assert.match(core, new RegExp('\\b' + op + ':'), op)
  // the second one reads the text of a document of the person
  assert.deepEqual([...ours.matchAll(/\bfetch\((\w+)/g)].map((m) => m[1]), ['url', 'fileU'])
  assert.doesNotMatch(ours, /mdCall\('\w+', ['`]https?:/)
})

/* the records, made from the answers */
const T0 = 1766000000000
const file = (more) => ({ path: '/Users/me/shop/page.html', name: 'page.html', size: 2048, at: T0, ws: 'Shop', wsId: 'w', store: false, storeId: '', kind: 'html', fam: 'websites', page: true, edit: false, ...more })
const box = () => {
  const b = { MK: { recs: {}, put: {} }, LANG: 'en', LAY: {}, SMART: {}, PARTS: { page: {} }, VIEWS: {}, MORE_VIEWS: {}, ICONS: {}, A: {}, fe: (f, e) => e, h: String, ic: () => '', bdg: (t) => t, plu: (n, w) => `${n} ${w}s`, two: (a, b) => a + b, OP: (l) => l, F1: () => ({}), T1a: (k) => k, numF: String, agoT: () => 'then', norm: (x) => String(x).toLowerCase(), localStorage: { getItem: () => null, setItem () {}, removeItem () {} }, DOMParser: class {}, document: { addEventListener () {} }, console }
  b.window = b; b.parent = { location: { origin: '' } }
  runInNewContext(made + ';globalThis.run=(o)=>{Object.assign(MD,o);mdMake();return MK.recs};globalThis.kind=kindM;globalThis.word=DOCW', b)
  return b
}
const core1 = (items, more = {}) => ({ ready: true, error: '', cut: false, items, pins: [], net: true, sites: [], has: { dash: true, docs: true }, ...more })

test('a page put online is old only when the file changed after it', () => {
  const site = (at) => plain(box().run({ core: core1([file()], { sites: [{ slug: 's', url: 'https://s.example', at, paths: ['/Users/me/shop/page.html'] }] }) }).made[0].pub)
  assert.equal(site(T0 - 60000).old, true)
  assert.equal(site(T0 + 500).old, false)
  assert.equal(site(T0 - 1500).old, false)
  assert.ok(!box().run({ core: core1([file()]) }).made[0].pub)
})

test('each file has one kind, and an unknown one says « other » instead of a guess', () => {
  const { kind } = box()
  assert.equal(kind(file()), 'site')
  assert.equal(kind(file({ kind: 'data', fam: 'spreadsheets', name: 'a.csv' })), 'sheet')
  assert.equal(kind(file({ kind: 'zzz', fam: 'zzz', name: 'a.zzz' })), 'other')
})

test('a list that did not answer is not an empty one', () => {
  const r = box().run({ core: core1([]), dash: null, docs: null })
  assert.deepEqual([r.dash.length, r.file.length], [0, 0])
  assert.match(pages, /dash: \(\) => wait\(MD\.dash,/)
  assert.match(pages, /file: \(\) => wait\(MD\.docs,/)
  assert.match(pages, /const rdM = \(v, f\) => v === undefined \?[^\n]*Reading[^\n]*v === null \?[^\n]*No answer/)
})

test('a refusal of the documents is a sentence, whatever its code', () => {
  const { word } = box()
  for (const c of ['bad-body', 'bad-name', 'bad-path', 'empty', 'exists', 'inbox-blocked', 'into-itself', 'not-allowed', 'not-empty', 'not-found', 'protected', 'too-deep', 'too-large', 'too-many', 'trash-full', 'write-failed', 'zz']) assert.match(word(c), /^[A-Z“0-9].{12,}$/, c)
})

test('nothing online is deleted, and only the button empties the trash', () => {
  assert.match(pages, /mddel: async a => \{[^\n]*if \(x\.pub\) return toast\(/)
  assert.equal([...ours.matchAll(/op: 'empty'/g)].length, 1)
  assert.match(pages, /mdempty: \(\) => sure\(/)
  assert.match(ALONE.made('Creations'), /never put a page on the Internet/)
})

test('what the core draws over the page follows its place and leaves what is above it in sight', () => {
  assert.match(pages, /if \(\$\('dialog\[open\]'\)[^\n]*mdHost\('place', null\)/)
  for (const q of ['#pop:not([hidden])', '#kw', '#toast:not([hidden])']) assert.ok(pages.includes(`'${q}'`), q)
  assert.match(core, /if \(shown === false\) return h\(/)
})

test('a creation card keeps the whole file name as its title and the styles keep a 24 px target', () => {
  const b = box()
  const recs = b.run({ core: core1([file({ name: 'campagne-5h-parcours-client-2026-12-30.md', kind: 'doc', fam: 'documents' })]) })
  b.M = (k, id) => b.MK.recs[k]?.find((x) => x.id === id)
  b.opensR = (k, id) => `openRec:${k}/${id}`
  const html = b.SMART.made.tile({ name: recs.made[0].id })
  assert.match(html, /title="campagne-5h-parcours-client-2026-12-30\.md"/)
  assert.match(html, />campagne-5h-parcours-client-2026-12-30\.md</)
  const css = src('kit.css')
  assert.ok(css.includes('.cag>header a{min-height:24px;line-height:24px}'))
  assert.ok(css.includes('#body.v-gallery:has(.gl>.mag.cag)>.pg{position:static}'))
  assert.ok(css.includes('@media(max-width:760px){.cag>header a{white-space:normal;overflow-wrap:anywhere;text-overflow:clip;line-height:1.25;padding-block:2px}}'))
})

// The screens of « Workspaces » (screens/spaces.html, spaces.js, spaces-pages.js): served by the same rule as the others, what they name exists, what is not read yet never reads as « nothing »,
// each click writes to the route that holds it, and the former pages of the core stay when this bundle is not there.
//
//   node packages/kybernos-db/test-spaces-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-spaces-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { ALONE } = await import('./screen-comments.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('spaces.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const made = src('spaces.js')
const pages = src('spaces-pages.js')
const ours = made + '\n' + pages
const core = read('../../sources/kybernos-plugin-client/14k-workspace-screens.js')
const plain = (v) => JSON.parse(JSON.stringify(v))

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'spaces.html?app=spaces&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-5), ['kit.js', 'spaces.js', 'spaces-pages.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'kit.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'spaces.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, every icon and every action exists', () => {
  const all = scripts.map(src).join('\n;\n')
  assert.doesNotThrow(() => new Script(all))
  const icons = new Set([...all.matchAll(/[{,\s]["']?([a-z0-9-]+)["']?: ?["'`]</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\b(?:ic|mi|it|box)\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g), ...ours.matchAll(/(?:'\)|'Chats'|'App'|'API'|'MQTT'|'Webhook'|'Code'|'Image'|'Document'), '([a-z0-9-]+)'(?:\]|, '#)/g)].map((m) => m[1]).filter((i) => !['green', 'red', 'gray', 'blue', 'orange', 'wsadd', 'refresh'].includes(i)))
  assert.ok(asked.size > 40, String(asked.size))
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
  const named = new Set([...ours.matchAll(/data-a="(ws[a-z0-9]+)[:"]/g), ...ours.matchAll(/['`](ws[a-z0-9]+):['`$]/g), ...ours.matchAll(/btnS\(['`](ws[a-z0-9]+)/g), ...ours.matchAll(/['`](ws[a-z0-9]+):[a-z]+['`]/g)].map((m) => m[1]))
  assert.ok(named.size > 35, String(named.size))
  assert.deepEqual([...named].filter((a) => !new RegExp('[\\s{,]' + a + ': ').test(ours)), [])
})

test('every word is there in both languages', () => {
  for (const s of [made, pages]) assert.doesNotMatch(s, /\bw[sq]T\((['"`])(?:(?!\1).)*\1\)/)
})

test('what it asks of the page around, the core answers, and one function reaches the network', () => {
  const ops = new Set([...ours.matchAll(/spHost\('([a-zA-Z]+)'/g)].map((m) => m[1]))
  assert.ok(ops.size >= 15)
  for (const op of ops) assert.match(core, new RegExp('\\b' + op + ':'), op)
  assert.equal([...ours.matchAll(/\bfetch\(/g)].length, 1)
  assert.doesNotMatch(ours, /spCall\('\w+', ['`]https?:/)
})

/* the records, made from the answers */
const T0 = 1766000000000
const item = (more) => ({ id: 'w', title: 'shop', path: '/Users/me/shop', at: T0, ui: {}, runs: false, missing: false, fav: false, made: 0, chats: [], ...more })
const record = (i, over = {}) => {
  const box = { MK: { recs: {}, put: {} }, LANG: 'en', LAY: {}, SMART: {}, PARTS: {}, ICONS: {}, A: {}, fe: (f, e) => e, h: String, ic: () => '', bdg: (t) => t, plu: (n, w) => `${n} ${w}s`, two: (a, b) => a + b, OP: (l) => l, F1: () => ({}), numF: String, agoT: String, figure: () => [], host: () => null, fetch: () => null, Date, URL, setTimeout: () => 0, localStorage: { getItem: () => null, setItem () {} }, document: { addEventListener () {} }, M: () => null, it: String, sec: String, lines: String, btnS: String }
  runInNewContext(made + ';globalThis.run=(i,o)=>{Object.assign(SP,o);SP.list={items:[i]};spMake();return MK.recs.space[0]}', box)
  return box.run(i, over)
}

test('what is not read yet is not « nothing », and a silent route is not either', () => {
  const x = record(item())
  for (const k of ['docs', 'made', 'instr', 'ctx', 'skills', 'apps', 'vault']) assert.equal(x[k], undefined, k)
  assert.equal(record(item(), { vault: null }).vault, null)
  assert.match(pages, /const rdS = \(v, f\) => v === undefined \?[^\n]*Reading[^\n]*v === null \?[^\n]*No answer/)
})

test('a workspace keeps what the core says of it, and a colour that is not one is refused', () => {
  const x = plain(record(item({ ui: { name: 'Shop', color: 'url(x)', icon: 'store', archived: true }, chats: [{ id: 'a', t: 'A', at: 3, st: 'warning', why: '', cat: '' }, { id: 'b', t: 'B', at: 9, st: '', why: '', cat: '' }] })))
  assert.deepEqual([x.t, x.c, x.i, x.arch, x.last], ['Shop', '#6b7280', 'store', true, 9])
  assert.deepEqual(x.chats.map((c) => c.st), ['wait', ''])
})

test('an app a team needs stays on and says who; a skill that is gone says so', () => {
  const x = plain(record(item({ ui: { skills: ['Old one'] }, chats: [{ id: 'a', t: 'A', at: 1, st: '' }] }), { act: { a: ['nora'] }, teams: { nora: { name: 'Nora', tools: ['gmail'], skills: [] } }, skills: {}, cloud: [{ toolkit: 'gmail', status: 'expired', alias: '' }], apps: { w: { rows: [], offline: false } } }))
  assert.deepEqual(x.apps.map((a) => [a.slug, a.on, a.need, a.ok]), [['gmail', true, ['Nora'], false]])
  assert.deepEqual(x.skills.map((s) => [s.n, s.on, s.gone]), [['Old one', true, true]])
})

test('a secret kept for other workspaces is not shown as used here', () => {
  const v = plain(record(item(), { vault: [{ id: '1', name: 'Open', kind: 'login', access: [] }, { id: '2', name: 'Here', kind: 'login', access: ['workspace:w', 'workspace:z'] }, { id: '3', name: 'There', kind: 'login', access: ['workspace:z'] }, { id: '4', name: 'Disk', kind: 's3', access: [] }] })).vault
  assert.deepEqual(v.map((x) => [x.n, x.on, x.all, x.others]), [['Open', false, true, 0], ['Here', true, false, 1], ['There', false, false, 1]])
})

test('workspace files load without chats, and an older reply cannot overwrite an upload', async () => {
  const pending = []
  const box = { SPR: '/kybernos/', spOk: r => r.status === 200 && r.j.ok, spCall: (method, url) => new Promise(resolve => pending.push({ method, url, resolve })) }
  runInNewContext(between(made, 'const NEED =', 'const spLoad =') + ';globalThis.api={NEED,READ,wsFiles}', box)
  const { NEED, READ, wsFiles } = box.api
  assert.ok(NEED.ctx.includes('files'))
  const first = READ.files('x:y'), latest = READ.files('x:y')
  assert.equal(pending[0].method, 'GET')
  assert.equal(pending[0].url, '/kybernos/workspace-documents?workspaceId=x%3Ay')
  pending[1].resolve({ status: 200, j: { ok: true, documents: [{ id: 'wd-new' }] } })
  await latest
  pending[0].resolve({ status: 200, j: { ok: true, documents: [] } })
  await first
  assert.equal(wsFiles.get('x:y')[0].id, 'wd-new')
  const failed = READ.files('another')
  pending[2].resolve({ status: 503, j: {} }); await failed
  assert.equal(wsFiles.get('another'), null)
})

test('workspace deletion stops if local copies exist or cannot be checked', async () => {
  for (const files of [{ status: 503, j: {} }, { status: 200, j: { ok: true, documents: [{}] } }]) {
    const marker = { isConnected: true }, box = { M: () => ({ t: 'Test' }), h: String, btnS: String, T: String, dlg () {}, wqT: (_, en) => en, $: s => s === '#dlg' ? { open: true } : marker, SPR: '', wsFilesUrl: String, spOk: r => r.status === 200 && r.j.ok, spCall: method => method === 'POST' ? { status: 200, j: { ok: true, names: [] } } : files }
    await runInNewContext('({' + between(pages, 'wsdel: async', 'wsupload: id') + '}).wsdel("w")', box)
    assert.match(marker.textContent, /Could not check documents|Archive this workspace/)
  }
})

test('what cannot be taken back asks first', () => {
  assert.match(pages, /wsenvx: [^\n]*\bsure\(/)
  assert.match(between(pages, 'wsdel: async', 'wssave: async'), /sure\(title,[\s\S]*async \(\) => \{\s*const r = await spHost\('remove', id\)/)
  // the network restarts the whole computer: every way to change it goes through the same question
  assert.equal([...pages.matchAll(/pcPut\([^)]*\{ network/g)].length, 1)
  assert.match(pages, /netAsk = [^\n]*sure\([^\n]*pcPut\(e\.pc, \{ network: n \}\)/)
})

test('the core shows these screens only when this bundle is there, and its own pages otherwise', () => {
  assert.match(read('./client.js'), /Workspaces: Page\.Workspaces/)
  assert.match(core, /if \(shown === false\) return h\(s\.view === 'project' \? ProjectDetail : ProjectsHub, props\)/)
  assert.match(ALONE.spaces('Workspaces'), /Workspaces/)
})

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

// The core's workspace Creations come only from explicit per-chat receipts fetched
// as GET /kybernos/workspace-creations: { sessionId, workspaceId, path, name, size, mtimeMs }.
const spacesCore = () => {
  const box = {
    state: { data: { workspaceUi: {} }, view: 'project', projectId: null, projectTab: null, loading: false },
    window: {},
    fetches: [],
    screens: () => null,
    useStore: () => box.state,
    useKbScreens: () => box.screens,
    React: {
      useRef: (v) => ({ current: v }),
      useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
      useEffect: (fn) => { box.cleanup = fn() }
    },
    kbt: (s) => s,
    kbe: (en) => en,
    kbFavRead: () => ({}),
    kbFavOn: () => false,
    kbFavToggle: () => ({}),
    kbIsRunsWorkspace: () => false,
    kbWsMissing: () => false,
    kbWsCats: () => Promise.resolve({}),
    kbWsHealthReload: () => {},
    kbPinsStatusSource: () => null,
    kbPinsPick: () => null,
    kbPinsStateOf: () => null,
    kbPinsSubagentsRunning: () => false,
    kbWsCatOf: () => ({ known: false }),
    kbArtType: (name) => /\.html?$/i.test(String(name)) ? { id: 'html', label: 'Web page' } : { id: 'doc', label: 'Document' },
    kbConnMerge: () => null,
    kbConnRowsOf: () => ({ connRows: [] }),
    kbAppName: (s) => s,
    kbSpaceUi: () => ({}),
    kbSpaceSave: async () => false,
    kbSpaceChat: () => false,
    kbSkillCatalog: async () => null,
    kbOpenSettingsPage: () => {},
    kbGoalObservations: () => null,
    KbShareDialog: () => null,
    ProjectDetail: () => null,
    ProjectsHub: () => null,
    Icon: () => null,
    h: () => null,
    kbScreenChat: () => null,
    load: () => {},
    set: () => {},
    ctx: { get: () => null },
    host: { call: async () => null },
    uiWorkspaceSvc: null,
    sessionsSvc: { list: { getSnapshot: () => ({ ids: [] }) } },
    fetch: (url, init) => { box.fetches.push({ url, init }); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, workspaceCreations: [], partial: false }) }) }
  }
  runInNewContext(core + '\n;globalThis.KbSpacesView = KbSpacesView; globalThis.kbSpaceMade = kbSpaceMade', box)
  return box
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const renderSpaces = (box, items) => {
  box.KbSpacesView({
    useWorkspaces: (fn) => fn({ phase: 'ready', items }),
    useSessions: (fn) => fn({ byId: {} })
  })
  return box.window.__KB_SPACES__
}
const spacesApi = async (box, items, creations = [], opts = {}) => {
  const body = opts.body !== undefined ? opts.body : { ok: true, workspaceCreations: creations, partial: opts.partial === true }
  box.fetch = (url, init) => {
    box.fetches.push({ url, init })
    if (opts.deferred !== undefined) return opts.deferred
    return Promise.resolve({ ok: opts.httpOk !== false, json: () => Promise.resolve(body) })
  }
  if (opts.data !== undefined) box.state.data = opts.data
  const api = renderSpaces(box, items)
  await flush()
  return api
}
const spaceItem = (list, id) => list.items.find((x) => x.id === id)
const callSpaces = (api, op, ...args) => api(op, args)

test('an empty workspace shows no folder files in Creations and zero on its card', async () => {
  const box = spacesCore()
  const w1 = { workspaceId: 'w1', title: 'One', sessionIds: ['s1'] }
  const w2 = { workspaceId: 'w2', title: 'Two', sessionIds: ['s2'] }
  const stale = { sessionId: 's1', workspaceId: 'w1', path: '/shop/stale.html', name: 'stale.html', size: 1, mtimeMs: 1 }
  const noise = {
    workspaceUi: {},
    sessionId: 's1',
    artifacts: Array.from({ length: 500 }, (_, i) => ({ path: '/shop/f' + i + '.md', name: 'f' + i + '.md', workspaceId: 'w1', size: 1, mtimeMs: i })),
    artifactCounts: { w1: 500, w2: 500 },
    artifactTrace: { scanRoot: '/shop' },
    workspaceCreations: [stale]
  }
  const api = await spacesApi(box, [w1, w2], [], { data: noise })
  const list = callSpaces(api, 'list')
  assert.equal(spaceItem(list, 'w1').made, 0)
  assert.equal(spaceItem(list, 'w2').made, 0)
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [])
  assert.deepEqual(plain(callSpaces(api, 'made', 'w2')), [])
  assert.doesNotMatch(core, /artifactCounts|artifactTrace/)
  assert.doesNotMatch(core, /state\.data\.workspaceCreations/)
  assert.match(core, /const creations = React\.useRef\(/)
  assert.match(core, /made: kbSpaceMade\(x, its, rows\)\.length/)
})

test('an actual creation counts and lists identically, and never crosses spaces', async () => {
  const box = spacesCore()
  const w1 = { workspaceId: 'w1', title: 'One', sessionIds: ['s1'] }
  const w2 = { workspaceId: 'w2', title: 'Two', sessionIds: ['s2'] }
  const own = { sessionId: 's1', workspaceId: 'w1', path: '/shop/plan.html', name: 'plan.html', size: 42, mtimeMs: 1234 }
  const other = { sessionId: 's2', workspaceId: 'w2', path: '/shop/plan.html', name: 'plan.html', size: 42, mtimeMs: 5678 }
  const stale = { sessionId: 's1', workspaceId: 'w1', path: '/shop/stale.html', name: 'stale.html', size: 1, mtimeMs: 1 }
  const data = { workspaceUi: {}, sessionId: 's2', artifacts: [own, other], artifactCounts: { w1: 500, w2: 500 }, workspaceCreations: [stale] }
  const api = await spacesApi(box, [w1, w2], [own, other], { data })
  const list = callSpaces(api, 'list')
  assert.equal(spaceItem(list, 'w1').made, 1)
  assert.equal(spaceItem(list, 'w2').made, 1)
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [{ name: 'plan.html', path: '/shop/plan.html', size: 42, at: 1234, kind: 'html', label: 'Web page' }])
  assert.deepEqual(plain(callSpaces(api, 'made', 'w2')), [{ name: 'plan.html', path: '/shop/plan.html', size: 42, at: 5678, kind: 'html', label: 'Web page' }])
})

test('ambiguous chat membership fails closed: no workspace gets the creation', async () => {
  const box = spacesCore()
  const w1 = { workspaceId: 'w1', title: 'One', sessionIds: ['s1'] }
  const w2 = { workspaceId: 'w2', title: 'Two', sessionIds: ['s1', 's2'] }
  const own = { sessionId: 's1', workspaceId: 'w1', path: '/shop/plan.html', name: 'plan.html', size: 42, mtimeMs: 1234 }
  const api = await spacesApi(box, [w1, w2], [own])
  const list = callSpaces(api, 'list')
  assert.equal(spaceItem(list, 'w1').made, 0)
  assert.equal(spaceItem(list, 'w2').made, 0)
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [])
  assert.deepEqual(plain(callSpaces(api, 'made', 'w2')), [])
})

test('stale selection or revoked membership never attributes old creations', async () => {
  const box = spacesCore()
  const w1 = { workspaceId: 'w1', title: 'One', sessionIds: ['s1'] }
  const w2 = { workspaceId: 'w2', title: 'Two', sessionIds: ['s2'] }
  const own = { sessionId: 's1', workspaceId: 'w1', path: '/shop/plan.html', name: 'plan.html', size: 42, mtimeMs: 1234 }
  const other = { sessionId: 's2', workspaceId: 'w2', path: '/shop/other.html', name: 'other.html', size: 9, mtimeMs: 99 }
  // The active chat is in w2 while w1 is listed: w1 still shows only its own explicit creation.
  let api = await spacesApi(box, [w1, w2], [own, other], { data: { workspaceUi: {}, sessionId: 's2' } })
  let list = callSpaces(api, 'list')
  assert.equal(spaceItem(list, 'w1').made, 1)
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')).map((x) => x.name), ['plan.html'])
  assert.equal(spaceItem(list, 'w2').made, 1)
  assert.deepEqual(plain(callSpaces(api, 'made', 'w2')).map((x) => x.name), ['other.html'])

  // The chat is revoked from w1 (or moved to w2): the old receipt belongs to neither.
  const moved = [{ workspaceId: 'w1', title: 'One', sessionIds: [] }, { workspaceId: 'w2', title: 'Two', sessionIds: ['s1', 's2'] }]
  api = await spacesApi(box, moved, [own], { data: { workspaceUi: {}, sessionId: 's1' } })
  list = callSpaces(api, 'list')
  assert.equal(spaceItem(list, 'w1').made, 0)
  assert.equal(spaceItem(list, 'w2').made, 0)
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [])
  assert.deepEqual(plain(callSpaces(api, 'made', 'w2')), [])

  // A workspace that left the selection has no stale list.
  api = await spacesApi(box, [w2], [own, other], { data: { workspaceUi: {}, sessionId: 's2' } })
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [])
  assert.equal(spaceItem(callSpaces(api, 'list'), 'w2').made, 1)
})

test('workspace creations are fetched only when the module is shown, and local polling reflects resolution', async () => {
  const box = spacesCore()
  const w1 = { workspaceId: 'w1', title: 'One', sessionIds: ['s1'] }
  const own = { sessionId: 's1', workspaceId: 'w1', path: '/shop/plan.html', name: 'plan.html', size: 42, mtimeMs: 1234 }
  const pending = []
  box.fetch = (url, init) => { box.fetches.push({ url, init }); return new Promise((resolve) => pending.push(resolve)) }
  const props = { useWorkspaces: (fn) => fn({ phase: 'ready', items: [w1] }), useSessions: (fn) => fn({ byId: {} }) }
  for (const screens of [undefined, null]) {
    box.screens = screens
    box.KbSpacesView(props)
    assert.equal(box.fetches.length, 0, 'no creations fetch before the module is shown')
    assert.equal(box.window.__KB_SPACES__, undefined)
  }
  box.screens = () => null
  box.KbSpacesView(props)
  assert.equal(box.fetches.length, 1)
  assert.deepEqual(plain(box.fetches[0]), { url: '/kybernos/workspace-creations', init: { credentials: 'same-origin', cache: 'no-store' } })
  const api = box.window.__KB_SPACES__
  let list = callSpaces(api, 'list')
  assert.equal(list.creationsStatus, 'loading')
  assert.equal(list.creationsRevision, 0)
  assert.equal(spaceItem(list, 'w1').made, 0, 'before resolution: no guess')
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [])
  pending.shift()({ ok: true, json: () => Promise.resolve({ ok: true, workspaceCreations: [own], partial: true }) })
  await flush()
  list = callSpaces(api, 'list')
  assert.equal(list.creationsStatus, 'partial')
  assert.equal(list.creationsRevision, 1)
  assert.equal(spaceItem(list, 'w1').made, 1, 'polling list() reflects the resolved receipts')
  assert.deepEqual(plain(callSpaces(api, 'made', 'w1')).map((x) => x.name), ['plan.html'], 'made(id) reflects the resolved receipts too')
  assert.equal(list.creationsRevision, callSpaces(api, 'list').creationsRevision, 'revision is stable between fetches')

  // Manual health refresh starts a new fetch: loading, then a new revision on resolution.
  callSpaces(api, 'health')
  assert.equal(box.fetches.length, 2)
  list = callSpaces(api, 'list')
  assert.equal(list.creationsStatus, 'loading')
  assert.equal(list.creationsRevision, 1)
  assert.equal(spaceItem(list, 'w1').made, 0)
  pending.shift()({ ok: true, json: () => Promise.resolve({ ok: true, workspaceCreations: [own], partial: false }) })
  await flush()
  list = callSpaces(api, 'list')
  assert.equal(list.creationsStatus, 'ready')
  assert.equal(list.creationsRevision, 2)
  assert.equal(spaceItem(list, 'w1').made, 1)
})

test('a failed or malformed creations reply fails closed with no creations', async () => {
  const box = spacesCore()
  const w1 = { workspaceId: 'w1', title: 'One', sessionIds: ['s1'] }
  const own = { sessionId: 's1', workspaceId: 'w1', path: '/shop/plan.html', name: 'plan.html', size: 42, mtimeMs: 1234 }
  for (const opts of [{ httpOk: false }, { body: { ok: false, workspaceCreations: [own] } }, { body: { ok: true, workspaceCreations: 'nope' } }]) {
    const api = await spacesApi(box, [w1], [own], opts)
    const list = callSpaces(api, 'list')
    assert.equal(list.creationsStatus, 'error')
    assert.equal(list.creationsRevision, 1)
    assert.equal(spaceItem(list, 'w1').made, 0)
    assert.deepEqual(plain(callSpaces(api, 'made', 'w1')), [])
  }
})

// ── project-data log reads: scoped by workspace, latest reply wins, stale caches cleared ──
const logsSpaces = (respond) => {
  const code = between(made, 'const SP =', 'const SPR') + '\n' + between(made, 'let spWas =', 'const keepW =')
  const box = {
    SPR: '/kybernos/',
    calls: [],
    host: { items: [], made: {} },
    spHost: (op, ...args) => {
      if (op === 'list') return { items: box.host.items, ready: true }
      if (op === 'teams') return {}
      if (op === 'made') return (box.host.made && box.host.made[args[0]]) || []
      return undefined
    },
    spCall: (method, url, body) => {
      const call = { method, url, body: body === undefined ? undefined : plain(body) }
      box.calls.push(call)
      return respond(call, box.calls.length - 1)
    },
    spOk: (r) => r !== null && r !== undefined && r.status === 200 && r.j !== null && typeof r.j === 'object' && r.j.ok === true
  }
  runInNewContext(code + '\n;globalThis.api = { SP, spLogs, spList };', box)
  return { api: box.api, box, calls: box.calls, host: box.host }
}
const reply = (j) => Promise.resolve({ status: 200, j })
const denied = () => Promise.resolve({ status: 403, j: { ok: false, error: 'no-workspace' } })

test('project-data carries workspaceId for a workspace, never for Home, and returned session IDs are validated', async () => {
  let payload = {
    ok: true,
    sessionIds: ['s1'],
    active: { s1: ['teamA'], other: ['foreign'] },
    goals: [{ sessionId: 's1', objective: 'Own goal' }, { sessionId: 'other', objective: 'Foreign goal' }, { sessionId: 'bad id', objective: 'Invalid goal' }],
    docs: [{ name: 'own.txt', sessionId: 's1' }, { name: 'foreign.txt', sessionId: 'other' }, { name: 'loose.txt' }]
  }
  const { api, calls } = logsSpaces(() => reply(payload))
  await api.spLogs('w1', ['s1', 'bad id', '', 42, 's1'])
  assert.deepEqual(calls[0], { method: 'POST', url: '/kybernos/project-data', body: { sessionIds: ['s1'], workspaceId: 'w1' } })
  assert.deepEqual(Object.keys(api.SP.goals), ['s1'])
  assert.equal(api.SP.goals.s1.n, 'Own goal')
  assert.deepEqual(api.SP.act.s1, ['teamA'])
  assert.equal(api.SP.act.other, undefined)
  assert.deepEqual(api.SP.docs.w1.map((d) => d.name), ['own.txt'])

  await api.spLogs('', ['s1'])
  assert.deepEqual(calls[1], { method: 'POST', url: '/kybernos/project-data', body: { sessionIds: ['s1'] } })
  assert.equal(Object.hasOwn(calls[1].body, 'workspaceId'), false, 'aggregate Home never sends a workspaceId')

  // A reply whose returned sessionIds does not include the requested session is denied by validation.
  payload = { ok: true, sessionIds: ['other'], active: { s1: ['teams'] }, goals: [{ sessionId: 's1', objective: 'Stale' }], docs: [{ name: 'stale.txt', sessionId: 's1' }] }
  await api.spLogs('w1', ['s1'])
  assert.equal(api.SP.goals.s1, undefined)
  assert.equal(api.SP.act.s1, undefined)
  assert.deepEqual(api.SP.docs.w1, [], 'valid empty reply is [] distinct from loading/denied')
})

test('project-data discards out-of-order replies and replies invalidated by membership changes', async () => {
  const pending = []
  const { api, box } = logsSpaces(() => { const p = {}; p.promise = new Promise((resolve) => { p.resolve = resolve }); pending.push(p); return p.promise })
  box.host.items = [{ id: 'w1', chats: [{ id: 's1' }] }]
  api.spList()
  const first = api.spLogs('w1', ['s1'])
  const second = api.spLogs('w1', ['s1'])
  assert.equal(pending.length, 2)
  pending[1].resolve({ status: 200, j: { ok: true, sessionIds: ['s1'], active: { s1: ['new'] }, goals: [{ sessionId: 's1', objective: 'New goal' }], docs: [{ name: 'new.txt', sessionId: 's1' }] } })
  await second
  pending[0].resolve({ status: 200, j: { ok: true, sessionIds: ['s1'], active: { s1: ['old'] }, goals: [{ sessionId: 's1', objective: 'Old goal' }], docs: [{ name: 'old.txt', sessionId: 's1' }] } })
  await first
  assert.equal(api.SP.goals.s1.n, 'New goal', 'the older reply cannot overwrite the newer one')
  assert.deepEqual(api.SP.act.s1, ['new'])
  assert.deepEqual(api.SP.docs.w1.map((d) => d.name), ['new.txt'])

  const stale = api.spLogs('w1', ['s1'])
  const home = api.spLogs('', ['s1'])
  box.host.items = [{ id: 'w1', chats: [{ id: 's2' }] }]
  api.spList()
  assert.equal(api.SP.docs.w1, undefined, 'membership change clears cached attachments to loading')
  assert.equal(api.SP.goals.s1, undefined)
  assert.equal(api.SP.act.s1, undefined)
  pending[2].resolve({ status: 200, j: { ok: true, sessionIds: ['s1'], goals: [{ sessionId: 's1', objective: 'Stale goal' }], docs: [{ name: 'stale.txt', sessionId: 's1' }] } })
  await stale
  pending[3].resolve({ status: 200, j: { ok: true, sessionIds: ['s1'], goals: [{ sessionId: 's1', objective: 'Stale Home goal' }] } })
  await home
  assert.equal(api.SP.docs.w1, undefined, 'a reply started before the membership change is discarded')
  assert.equal(api.SP.goals.s1, undefined, 'Home replies are invalidated too')

  // The same session read from two scopes: the later-started reply wins even across scopes.
  box.host.items = [{ id: 'w1', chats: [{ id: 's1' }] }]
  api.spList()
  const fromWorkspace = api.spLogs('w1', ['s1'])
  const fromHome = api.spLogs('', ['s1'])
  pending[5].resolve({ status: 200, j: { ok: true, sessionIds: ['s1'], goals: [{ sessionId: 's1', objective: 'Home newer' }] } })
  await fromHome
  pending[4].resolve({ status: 200, j: { ok: true, sessionIds: ['s1'], goals: [{ sessionId: 's1', objective: 'Workspace older' }] } })
  await fromWorkspace
  assert.equal(api.SP.goals.s1.n, 'Home newer', 'an older reply from another scope cannot overwrite a newer one')
})

test('membership moves and denied replies clear cached docs/goals, and loading, empty and denied stay distinct', async () => {
  let mode = 'ok'
  const { api, box } = logsSpaces((call) => {
    if (mode === 'denied') return denied()
    return reply({ ok: true, sessionIds: ['s1', 's2'], active: { s1: ['team'] }, goals: [{ sessionId: 's1', objective: 'Kept' }], docs: [{ name: 'doc.txt', sessionId: 's1' }] })
  })
  box.host.items = [{ id: 'w1', chats: [{ id: 's1' }, { id: 's2' }] }]
  api.spList()
  api.SP.goals.s2 = { sid: 's2', n: 'Old goal', phase: 'active' }
  api.SP.act.s2 = ['oldTeam']
  await api.spLogs('w1', ['s1', 's2'])
  assert.deepEqual(api.SP.docs.w1.map((d) => d.name), ['doc.txt'])
  assert.equal(api.SP.goals.s1.n, 'Kept')
  assert.equal(api.SP.goals.s2, undefined, 'a goal no longer returned is removed')
  assert.equal(api.SP.act.s2, undefined, 'active teams no longer returned are removed')

  api.SP.goals.s2 = { sid: 's2', n: 'Removed from request', phase: 'active' }
  api.SP.act.s2 = ['oldTeam']
  await api.spLogs('w1', ['s1'])
  assert.equal(api.SP.goals.s2, undefined, 'a chat removed from the workspace request leaves no stale goal')
  assert.equal(api.SP.act.s2, undefined)

  mode = 'denied'
  await api.spLogs('w1', ['s1'])
  assert.equal(api.SP.docs.w1, null, 'a denied reply clears stale attachments to the denied/no-answer state')
  assert.equal(api.SP.goals.s1, undefined)
  assert.equal(api.SP.act.s1, undefined)
  assert.notEqual(api.SP.docs.w1, undefined)
  assert.notDeepEqual(api.SP.docs.w1, [])

  await api.spLogs('w1', [])
  assert.deepEqual(plain(api.SP.docs.w1), [], 'a valid empty membership is [] distinct from loading and denied')
  assert.equal(api.SP.docs.w1 === undefined || api.SP.docs.w1 === null, false)

  mode = 'ok'
  await api.spLogs('w1', ['s1', 's2'])
  assert.ok(Array.isArray(api.SP.docs.w1) && api.SP.docs.w1.length === 1)
  box.host.items = [{ id: 'w1', chats: [{ id: 's2' }] }]
  api.spList()
  assert.equal(api.SP.docs.w1, undefined, 'membership move clears attachments to loading')
  assert.equal(api.SP.goals.s1, undefined, 'a removed chat leaves no stale goal')
  assert.equal(api.SP.act.s1, undefined)
  assert.equal(api.SP.at['logs|w1'], undefined, 'the next workspace load may fetch again immediately')
})

// ── document access policy: automatic context modes incl. explicit teams ─────
const policyEsc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const deferredReply = () => {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}
const policyOps = (lang = 'en') => {
  const calls = [], done = [], queue = []
  const box = {
    LANG: lang,
    SPR: '/kybernos/',
    wqT: (fr, en) => lang === 'fr' ? fr : en,
    h: policyEsc,
    X2: (a) => { const i = a.indexOf('|'), id = i < 0 ? a : a.slice(0, i); return [{ id }, i < 0 ? '' : a.slice(i + 1)] },
    spOk: (r) => r.status === 200 && r.j.ok === true,
    spDone: (result, title) => { done.push({ result, title }) },
    sure: (title, body, label, run) => run(),
    wsPolicies: new Map()
  }
  box.spCall = async (method, url, body) => {
    calls.push({ method, url, body: body === undefined ? undefined : plain(body) })
    if (!queue.length) throw new Error('unexpected request: ' + method + ' ' + url)
    const next = queue.shift()
    if (next && typeof next === 'object' && next.promise) return next.promise
    return typeof next === 'function' ? next(calls.at(-1)) : next
  }
  const code = between(made, 'const NEED =', 'const spLoad =') + '\n' +
    between(pages, 'const saveChatPolicy =', 'const V1 =') +
    '\n;globalThis.api={READ,wsPolicies,wsPolicyWrites,wsPolicyPath,saveChatPolicy};' +
    '\nglobalThis.acts=({' + between(pages, '  wspolicy: a =>', '  wsdel: async') + '});'
  runInNewContext(code, box)
  return { api: box.api, acts: box.acts, box, calls, done, push: (...items) => queue.push(...items) }
}
const policyUi = (lang, policy, chats = []) => {
  const box = {
    LANG: lang,
    wqT: (fr, en) => lang === 'fr' ? fr : en,
    fe: (fr, en) => lang === 'fr' ? fr : en,
    h: policyEsc,
    ic: () => '',
    norm: (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    numF: String,
    lines: (l) => l.join(''),
    MK: { pg: {}, filt: {} },
    wsPolicies: new Map([['w1', policy]]),
    pgS: (t, sub) => `<header><h2>${t}</h2><p>${sub}</p></header>`,
    rdS: (v, f) => v === undefined ? '<p>loading</p>' : v === null ? '<p>none</p>' : f(v),
    sec: (t, l, more = '', hint = '') => `<section data-sec="${t}"><h3>${t}</h3>${l}${more}${hint}</section>`,
    radio: (a, on, i, t, sub) => `<button role="radio" data-a="${a}" aria-checked="${on}"><b>${t}</b><small>${sub}</small></button>`,
    it: (i, t, sub = '', end = '') => `<div class="it"><span>${policyEsc(t)}${sub ? `<small>${policyEsc(sub)}</small>` : ''}</span>${end}</div>`,
    viewerSection: () => '<section data-sec="Viewers"></section>'
  }
  const kitLong = between(src('kit.js'), 'const pgr =', 'A.mkpg =')
  const code = kitLong + '\n' + between(pages, 'const policyView =', 'const saveChatPolicy =') + '\n;globalThis.api={policyView};'
  runInNewContext(code, box)
  const x = { id: 'w1', chats, path: '/work', at: 0 }
  return { box, html: box.api.policyView(x), render: () => box.api.policyView(x) }
}
const basePolicy = (over = {}) => ({ ok: true, rev: 1, mode: 'all', sessionIds: [], teamIds: [], availableTeams: [], ...over })
const teamsList = (n, name = (i) => 'Team ' + i) => Array.from({ length: n }, (_, i) => ({ id: 'team-' + (i + 1), name: name(i + 1) }))

test('policy GET validates teams and normalizes the trusted installed list; other modes stay valid', async () => {
  const ops = policyOps()
  const old = deferredReply(), fresh = deferredReply()
  ops.push(old, fresh)
  const first = ops.api.READ.policy('w1')
  const second = ops.api.READ.policy('w1')
  fresh.resolve({
    status: 200,
    j: {
      ok: true,
      rev: 5,
      mode: 'teams',
      sessionIds: [],
      teamIds: ['team-2', 'team-2', 'team-1', 'uninstalled'],
      availableTeams: [
        { id: 'team-1', name: 'Alpha' },
        { id: 'team-2', name: 'Beta', other: 'ignored' },
        { id: 'bad' },
        null,
        { id: 'team-1', name: 'Duplicate' }
      ]
    }
  })
  await second
  old.resolve({ status: 200, j: { ok: true, rev: 4, mode: 'all', sessionIds: [] } })
  await first
  assert.deepEqual(plain(ops.api.wsPolicies.get('w1')), {
    ok: true,
    rev: 5,
    mode: 'teams',
    sessionIds: [],
    teamIds: ['team-2', 'team-1'],
    availableTeams: [{ id: 'team-1', name: 'Alpha' }, { id: 'team-2', name: 'Beta' }]
  }, 'an older policy reply never replaces the newer one; only trusted id/name fields remain')
  assert.equal(ops.calls[0].url, '/kybernos/workspace-chat-policy?workspaceId=w1')

  ops.push({ status: 200, j: { ok: true, rev: 2, mode: 'selected', sessionIds: ['s1'], teamIds: ['ignored'], availableTeams: [{ id: 'team-1', name: 'Alpha' }] } })
  await ops.api.READ.policy('w1')
  assert.deepEqual(plain(ops.api.wsPolicies.get('w1')), { ok: true, rev: 2, mode: 'selected', sessionIds: ['s1'], teamIds: [], availableTeams: [{ id: 'team-1', name: 'Alpha' }] })

  for (const mode of ['all', 'selected', 'off']) {
    ops.push({ status: 200, j: { ok: true, rev: 3, mode, sessionIds: mode === 'selected' ? ['s1'] : [] } })
    await ops.api.READ.policy('w1')
    assert.equal(ops.api.wsPolicies.get('w1')?.mode, mode, 'mode remains supported: ' + mode)
    assert.deepEqual(plain(ops.api.wsPolicies.get('w1')?.teamIds), [], 'teamIds are not kept for non-team modes')
  }

  for (const bad of [
    { ok: true, rev: 3, mode: 'teams', sessionIds: [] },
    { ok: true, rev: 3, mode: 'teams', sessionIds: [], teamIds: [42] },
    { ok: true, rev: 3, mode: 'teams', sessionIds: [], teamIds: [''] }
  ]) {
    ops.push({ status: 200, j: bad })
    await ops.api.READ.policy('w1')
    assert.equal(ops.api.wsPolicies.get('w1'), null, 'malformed teams policy fails closed')
  }
  ops.push({ status: 403, j: { ok: false, error: 'no-workspace' } })
  await ops.api.READ.policy('w1')
  assert.equal(ops.api.wsPolicies.get('w1'), 'local-only')
})

test('Access shows the teams mode only when offered (or already selected), between selected and off', () => {
  const hidden = policyUi('en', basePolicy(), [{ id: 's1', t: 'Chat 1', at: 0 }])
  assert.ok(!hidden.html.includes('wspolicy:w1|teams'), 'no teams mode without availableTeams or an existing teams policy')
  assert.ok(!hidden.html.includes('Selected teams'))
  assert.ok(!hidden.html.includes('wspickteam:'))

  const offered = policyUi('en', basePolicy({ availableTeams: teamsList(2) }), [{ id: 's1', t: 'Chat 1', at: 0 }])
  const order = ['wspolicy:w1|all', 'wspolicy:w1|selected', 'wspolicy:w1|teams', 'wspolicy:w1|off'].map(a => offered.html.indexOf(a))
  assert.ok(order.every((i) => i >= 0) && order.every((i, n) => n === 0 || i > order[n - 1]), 'teams sits after selected and before off')
  assert.ok(offered.html.includes('<b>Selected teams</b><small>The chat must have at least one active team, and all of them must be allowed.</small>'))
  assert.ok(!offered.html.includes('wspickteam:'), 'team toggles appear only in teams mode')

  const fr = policyUi('fr', basePolicy({ availableTeams: teamsList(1) }))
  assert.ok(fr.html.includes('<b>Équipes sélectionnées</b><small>Le chat doit avoir au moins une équipe active, toutes doivent être autorisées.</small>'))
  const en = policyUi('en', basePolicy({ availableTeams: teamsList(1) }))
  assert.ok(en.html.includes('<b>Selected teams</b><small>The chat must have at least one active team, and all of them must be allowed.</small>'))

  const forced = policyUi('en', basePolicy({ mode: 'teams', availableTeams: [] }))
  assert.ok(forced.html.includes('wspolicy:w1|teams'), 'an existing teams policy still shows its mode when no team is installed')
  assert.ok(forced.html.includes('No installed team to select.'))
  assert.ok(forced.html.includes('<b>Selected teams</b>'))
})

test('teams mode lists only the trusted installed teams with search, pagination, explicit switches, and escaped names', () => {
  const chats = [{ id: 's1', t: 'Chat 1', at: 0 }]
  const r = policyUi('en', basePolicy({ mode: 'teams', teamIds: ['team-2'], availableTeams: teamsList(8) }), chats)
  assert.ok(r.html.includes('<h3>Teams allowed for this context</h3>'))
  assert.ok(r.html.includes('data-mkq="policyteamsw1"'), 'search is offered for the team list')
  assert.ok(r.html.includes('1–6') && r.html.includes('of 8'), 'pagination shows the first page of eight')
  assert.ok(r.html.includes('wspickteam:w1|team-1') && r.html.includes('aria-checked="false"'))
  assert.ok(r.html.includes('wspickteam:w1|team-2') && r.html.includes('aria-checked="true"'))
  assert.ok(!r.html.includes('wspickteam:w1|team-7'), 'a later page is not rendered on the first page')
  assert.ok(r.html.includes('<small>1</small>'), 'selected count reflects the policy')

  r.box.MK.pg['policyteamsw1'] = 1
  const page2 = r.render()
  assert.ok(page2.includes('7–8') && page2.includes('wspickteam:w1|team-7') && page2.includes('wspickteam:w1|team-8'))
  assert.ok(!page2.includes('wspickteam:w1|team-1'))

  r.box.MK.pg['policyteamsw1'] = 0
  r.box.MK.filt['policyteamsw1'] = 'team 8'
  const found = r.render()
  assert.ok(found.includes('wspickteam:w1|team-8') && found.includes('aria-checked="false"'))
  assert.ok(!found.includes('wspickteam:w1|team-1'), 'search filters the trusted list')
  assert.ok(found.includes('value="team 8"'))

  r.box.MK.filt['policyteamsw1'] = ''
  const hostile = policyUi('en', basePolicy({ mode: 'teams', teamIds: ['team-1'], availableTeams: [{ id: 'team-1', name: '<img src=x onerror=alert(1)>' }] }), chats)
  assert.ok(!hostile.html.includes('<img src=x onerror='), 'a team name cannot inject markup')
  assert.ok(hostile.html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(hostile.html.includes('aria-label="&lt;img src=x onerror=alert(1)&gt;"'))
})

test('teams policy writes send the exact contract, start empty, toggle explicit teams, and confirm from fresh state', async () => {
  const ops = policyOps('en')
  const availableTeams = [{ id: 'team-1', name: 'Alpha' }, { id: 'team-2', name: 'Beta' }]
  ops.api.wsPolicies.set('w1', basePolicy({ rev: 2, mode: 'teams', teamIds: ['team-1'], availableTeams }))
  ops.push(
    { status: 200, j: { ok: true, rev: 3, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [] } },
    { status: 200, j: { ok: true, rev: 3, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [], availableTeams } }
  )
  await ops.api.saveChatPolicy('w1', { rev: 2 }, 'teams', [], ['team-1', 'team-2'])
  assert.deepEqual(ops.calls[0], {
    method: 'POST', url: '/kybernos/workspace-chat-policy',
    body: { workspaceId: 'w1', rev: 2, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [] }
  })
  assert.equal(ops.calls[1].method, 'GET')
  assert.equal(ops.calls[1].url, '/kybernos/workspace-chat-policy?workspaceId=w1')
  assert.equal(ops.done[0].result, true, 'confirmed only when the fresh policy matches the requested teams')
  assert.equal(ops.done[0].title, 'Access updated')
  assert.deepEqual(plain(ops.api.wsPolicies.get('w1')), { ok: true, rev: 3, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [], availableTeams })

  // Other modes keep their existing payload: no teamIds are sent or needed to confirm.
  for (const [mode, sessionIds] of [['all', []], ['selected', ['s1']], ['off', []]]) {
    const o = policyOps('en')
    o.api.wsPolicies.set('w1', basePolicy({ rev: 1, mode: 'all' }))
    o.push(
      { status: 200, j: { ok: true, rev: 2, mode, sessionIds } },
      { status: 200, j: { ok: true, rev: 2, mode, sessionIds, availableTeams } }
    )
    await o.api.saveChatPolicy('w1', { rev: 1 }, mode, sessionIds)
    assert.deepEqual(o.calls[0].body, { workspaceId: 'w1', rev: 1, mode, sessionIds })
    assert.equal(Object.hasOwn(o.calls[0].body, 'teamIds'), false)
    assert.equal(o.done[0].result, true, 'non-team mode still confirms: ' + mode)
  }

  // A response without teamIds, or a fresh policy with different teams, is not confirmed.
  for (const [post, freshTeams] of [
    [{ status: 200, j: { ok: true, rev: 4, mode: 'teams', sessionIds: [] } }, ['team-1', 'team-2']],
    [{ status: 200, j: { ok: true, rev: 4, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [] } }, ['team-1']]
  ]) {
    const o = policyOps('en')
    o.api.wsPolicies.set('w1', basePolicy({ rev: 3, mode: 'teams', teamIds: ['team-1'], availableTeams }))
    o.push(post, { status: 200, j: { ok: true, rev: 4, mode: 'teams', teamIds: freshTeams, sessionIds: [], availableTeams } })
    await o.api.saveChatPolicy('w1', { rev: 3 }, 'teams', [], ['team-1', 'team-2'])
    assert.equal(o.done[0].result, 'Change not confirmed.')
  }

  // A stale revision is a conflict and the fresh policy replaces the cache.
  const conflict = policyOps('en')
  conflict.api.wsPolicies.set('w1', basePolicy({ rev: 3, mode: 'teams', teamIds: ['team-1'], availableTeams }))
  conflict.push({ status: 409, j: { ok: false, error: 'changed' } }, { status: 200, j: { ok: true, rev: 5, mode: 'teams', teamIds: ['team-1'], sessionIds: [], availableTeams } })
  await conflict.api.saveChatPolicy('w1', { rev: 3 }, 'teams', [], ['team-1', 'team-2'])
  assert.equal(conflict.done[0].result, 'Access changed elsewhere. Review the current selection.')
  assert.equal(conflict.api.wsPolicies.get('w1').rev, 5)

  // Mode switch starts empty; toggles add/remove only trusted installed teams.
  const switchOps = policyOps('en')
  switchOps.api.wsPolicies.set('w1', basePolicy({ rev: 1, mode: 'all', teamIds: ['team-1'], availableTeams }))
  switchOps.push(
    { status: 200, j: { ok: true, rev: 2, mode: 'teams', teamIds: [], sessionIds: [] } },
    { status: 200, j: { ok: true, rev: 2, mode: 'teams', teamIds: [], sessionIds: [], availableTeams } }
  )
  await switchOps.acts.wspolicy('w1|teams')
  assert.deepEqual(switchOps.calls[0].body, { workspaceId: 'w1', rev: 1, mode: 'teams', teamIds: [], sessionIds: [] })
  assert.equal(switchOps.done[0].result, true)

  const beforeUnknown = switchOps.calls.length
  switchOps.acts.wspickteam('w1|ghost')
  await Promise.resolve()
  assert.equal(switchOps.calls.length, beforeUnknown, 'a team outside the trusted installed list is never granted')
  switchOps.api.wsPolicies.set('w1', { ok: true, rev: 2, mode: 'all', teamIds: [], availableTeams })
  switchOps.acts.wspickteam('w1|team-1')
  await Promise.resolve()
  assert.equal(switchOps.calls.length, beforeUnknown, 'a stale or non-teams policy rejects team toggles')

  const toggle = policyOps('en')
  toggle.api.wsPolicies.set('w1', basePolicy({ rev: 2, mode: 'teams', teamIds: ['team-1'], availableTeams }))
  toggle.push(
    { status: 200, j: { ok: true, rev: 3, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [] } },
    { status: 200, j: { ok: true, rev: 3, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [], availableTeams } },
    { status: 200, j: { ok: true, rev: 4, mode: 'teams', teamIds: ['team-2'], sessionIds: [] } },
    { status: 200, j: { ok: true, rev: 4, mode: 'teams', teamIds: ['team-2'], sessionIds: [], availableTeams } }
  )
  await toggle.acts.wspickteam('w1|team-2')
  assert.deepEqual(toggle.calls[0].body, { workspaceId: 'w1', rev: 2, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [] })
  assert.equal(toggle.done[0].result, true)
  await toggle.acts.wspickteam('w1|team-1')
  assert.deepEqual(toggle.calls[2].body, { workspaceId: 'w1', rev: 3, mode: 'teams', teamIds: ['team-2'], sessionIds: [] })
  assert.equal(toggle.done[1].result, true)
})

test('teams writes ignore overlaps while a write is pending and guard a mode with no offered teams', async () => {
  const availableTeams = [{ id: 'team-1', name: 'Alpha' }, { id: 'team-2', name: 'Beta' }]
  const ops = policyOps('en')
  ops.api.wsPolicies.set('w1', basePolicy({ rev: 3, mode: 'teams', teamIds: ['team-1'], availableTeams }))
  const post = deferredReply()
  ops.push(post, { status: 200, j: { ok: true, rev: 4, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [], availableTeams } })
  const first = ops.acts.wspickteam('w1|team-2')
  await Promise.resolve()
  assert.equal(ops.calls.length, 1, 'the first write is in flight')
  await ops.acts.wspickteam('w1|team-1')
  assert.equal(ops.calls.length, 1, 'a second toggle cannot start a competing write')
  post.resolve({ status: 200, j: { ok: true, rev: 4, mode: 'teams', teamIds: ['team-1', 'team-2'], sessionIds: [] } })
  await first
  assert.equal(ops.calls.length, 2, 'the first write completes with its refreshed GET')
  assert.equal(ops.api.wsPolicyWrites.has('w1'), false)
  assert.equal(ops.done.length, 1)

  const unoffered = policyOps('en')
  unoffered.api.wsPolicies.set('w1', basePolicy({ rev: 1, mode: 'all', availableTeams: [] }))
  await unoffered.acts.wspolicy('w1|teams')
  assert.equal(unoffered.calls.length, 0, 'teams mode is not selectable when no installed team list is offered')
})

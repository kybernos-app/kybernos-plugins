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

// kybernos-dashboards: the store, the agent's tool and the routes, on a real temporary folder.
// `cd packages/kybernos-dashboards && node test-host.mjs`
import * as fsp from 'node:fs/promises'
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createHost, applyOps, runTool, lossless, toolOptions, makeDoc, dashboardOfDoc, TOOL, KEEP } from './dashboard-host.mjs'
import * as M from './model.mjs'
import { PRESETS } from './presets.mjs'
const PRESETS_N = PRESETS.length
// index.js reads DSH_HOME when it is imported and seeds skills when it is applied: point it at a temp folder FIRST, so the
// test never writes into the real ~/.dsh.
const SANDBOX_HOME = mkdtempSync(join(tmpdir(), 'kb-dash-home-'))
process.env.DSH_HOME = SANDBOX_HOME
const Index = await import('./index.js')
// Every route needs DSH's signed session (test-write-guard.mjs): `call` below sends the cookie the page's browser sends.
const { sessionSource } = await import('./session-guard.mjs')
const { SESSION_SECRET, sessionCookie } = await import('./lib-session-test.mjs')
sessionSource.secret = () => SESSION_SECRET

let fail = 0
let passed = 0
const ok = (name, cond, detail) => {
  if (cond) { passed++; return }
  fail++
  console.log('FAIL ' + name + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail)))
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const tmp = () => mkdtempSync(join(tmpdir(), 'kb-dash-'))
let clock = Date.parse('2026-10-13T10:00:00Z')
const mkHost = (home) => createHost({ fs: fsp, home, now: () => (clock += 1000), log: () => {} })

const CARD = (t = 'Tokens') => ({ type: 'card', title: t, source: { provider: 'usage.daily', params: { days: 7 } }, metric: { agg: 'sum', field: 'tokens' } })
const CHART = { type: 'chart', title: 'Per day', kind: 'columns', x: 'day', y: 'tokens', source: { provider: 'usage.daily' }, w: 8 }

// ── applyOps (pure) ──────────────────────────────────────────────────────────
{
  const cur = { name: 'D', desc: '', widgets: [{ id: 'a', type: 'note', text: '1' }, { id: 'b', type: 'note', text: '2' }, { id: 'c', type: 'note', text: '3' }] }
  const ids = (r) => r.dashboard.widgets.map((w) => w.id)
  ok('ops: add appends', same(ids(applyOps(cur, [{ op: 'add', widget: { id: 'd', type: 'note' } }])), ['a', 'b', 'c', 'd']))
  ok('ops: add after', same(ids(applyOps(cur, [{ op: 'add', widget: { id: 'd', type: 'note' }, after: 'a' }])), ['a', 'd', 'b', 'c']))
  ok('ops: remove', same(ids(applyOps(cur, [{ op: 'remove', id: 'b' }])), ['a', 'c']))
  ok('ops: update merges and null removes a key', (() => { const r = applyOps(cur, [{ op: 'update', id: 'a', set: { text: 'x', tint: 'amber' } }, { op: 'update', id: 'a', set: { tint: null } }]); return r.dashboard.widgets[0].text === 'x' && !('tint' in r.dashboard.widgets[0]) })())
  ok('ops: update cannot change an id', applyOps(cur, [{ op: 'update', id: 'a', set: { id: 'zzz' } }]).dashboard.widgets[0].id === 'a')
  ok('ops: move to a place', same(ids(applyOps(cur, [{ op: 'move', id: 'c', to: 0 }])), ['c', 'a', 'b']) && same(ids(applyOps(cur, [{ op: 'move', id: 'a', after: 'c' }])), ['b', 'c', 'a']))
  ok('ops: meta', applyOps(cur, [{ op: 'meta', name: 'New', desc: 'd' }]).dashboard.name === 'New')
  const bad = applyOps(cur, [{ op: 'remove', id: 'zz' }, { op: 'nope' }, 3, { op: 'add' }, { op: 'update', id: 'a' }])
  ok('ops: every mistake is reported and nothing breaks', bad.errors.length === 5 && ids(bad).length === 3, bad.errors)
  ok('ops: the current dashboard is not mutated', cur.widgets.length === 3 && cur.name === 'D')
}

// ── store ────────────────────────────────────────────────────────────────────
{
  const home = tmp()
  const host = mkHost(home)
  ok('empty store lists nothing', same((await host.list()).dashboards, []))
  const a = await host.create({ name: 'Usage', raw: { widgets: [CARD(), CHART] }, by: 'agent', what: 'Created' })
  ok('create: returns an id from the name and revision 1', a.ok && a.id === 'usage' && a.rev === 1 && a.dashboard.widgets.length === 2, a)
  ok('create: the file is a shared livrable of kind dashboard', (() => { const d = JSON.parse(readFileSync(join(home, 'kybernos', 'dashboards', 'files', 'usage.miniapp.json'), 'utf8')); return d.kind === 'dashboard' && d.renderer === 'dashboard' && d.title === 'Usage' && d.meta.rev === 1 && d.data.length === 1 && dashboardOfDoc(d).widgets.length === 2 })())
  const b = await host.create({ name: 'Usage', raw: { widgets: [CARD()] }, by: 'agent' })
  ok('create: a taken name gets a suffix, on the id and on the name shown', b.id === 'usage-2' && b.dashboard.name === 'Usage 2', [b.id, b.dashboard && b.dashboard.name])
  const l = await host.list()
  ok('list: both, with their shape and sources', l.dashboards.length === 2 && l.dashboards.find((d) => d.id === 'usage').widgets === 2 && same(l.dashboards.find((d) => d.id === 'usage').sources, ['usage.daily']) && l.dashboards[0].shape.length > 0, l.dashboards)
  ok('list: newest first', l.dashboards[0].updatedAt >= l.dashboards[1].updatedAt)

  // save, revisions
  const s = await host.save({ id: 'usage', raw: { name: 'Usage', widgets: [CARD('One')] }, by: 'user', what: 'Moved a card' })
  ok('save: bumps the revision and keeps a history of who and what', s.ok && s.rev === 2)
  const r = await host.readDoc('usage')
  ok('read: validated, with history', r.ok && r.rev === 2 && r.history.length === 2 && r.history[1].by === 'user' && r.history[1].what === 'Moved a card' && r.dashboard.widgets[0].title === 'One')
  ok('save: a conflict is refused, nothing is written', (await host.save({ id: 'usage', raw: { widgets: [] }, by: 'user', expectRev: 1 })).conflict === true && (await host.readDoc('usage')).rev === 2)
  ok('save: the expected revision is accepted', (await host.save({ id: 'usage', raw: { name: 'Usage', widgets: [CARD('Two')] }, by: 'user', expectRev: 2 })).ok === true)
  ok('save: an invalid id is refused', (await host.save({ id: '../etc', raw: {}, by: 'user' })).ok === false && (await host.save({ id: 'A B', raw: {}, by: 'user' })).ok === false)
  ok('save: a non-object is refused', (await host.save({ id: 'usage', raw: 'x', by: 'user' })).ok === false)
  const revs = await host.revisions('usage')
  ok('revisions: newest first with who and what', revs.length === 3 && revs[0].r === 3 && revs[2].r === 1 && revs[2].by === 'agent', revs)
  const back = await host.restore('usage', 1)
  ok('restore: writes the old content as a new revision', back.ok && back.rev === 4 && (await host.readDoc('usage')).dashboard.widgets.length === 2 && (await host.readDoc('usage')).history.slice(-1)[0].what === 'Restored r1')
  ok('restore: an unknown revision is refused', (await host.restore('usage', 99)).ok === false)
  for (let i = 0; i < KEEP.revisions + 5; i++) await host.save({ id: 'usage', raw: { name: 'Usage', widgets: [CARD('n' + i)] }, by: 'user', what: 'n' + i })
  ok('revisions: capped on disk', (await host.revisions('usage')).length === KEEP.revisions)
  ok('history: capped inside the file', (await host.readDoc('usage')).history.length <= KEEP.history)
  ok('a unique file name per id, no stray temp file', (await fsp.readdir(join(home, 'kybernos', 'dashboards', 'files'))).every((n) => n.endsWith('.miniapp.json')))

  // flags and defaults
  ok('flags: default', (await host.setFlags('usage', { default: true })).isDefault === true && (await host.list()).default === 'usage')
  ok('flags: hide and archive', (await host.setFlags('usage-2', { hidden: true })).hidden === true && (await host.setFlags('usage-2', { archived: true })).archived === true)
  ok('flags: archiving the default clears it', (await host.setFlags('usage', { archived: true })).isDefault === false && (await host.list()).default === null)
  ok('flags: an unknown dashboard is refused', (await host.setFlags('ghost', { hidden: true })).ok === false)
  ok('flags: persisted in the index', (await host.readIndex()).flags['usage-2'].archived === true)

  // clone and presets
  const c = await host.clone('usage-2')
  ok('clone: a copy with its own id and name', c.ok && c.id === 'usage-2-copy' && c.dashboard.name === 'Usage 2 copy', c)
  ok('clone: the copy is not archived', (await host.list()).dashboards.find((d) => d.id === c.id).archived === false)
  ok('clone: an unknown dashboard is refused', (await host.clone('ghost')).ok === false)
  const p = await host.fromPreset('automations-health')
  ok('preset: creates a real dashboard from the template', p.ok && p.id === 'automations-health' && p.dashboard.widgets.length >= 6)
  ok('preset: the history says where it came from', (await host.readDoc(p.id)).history[0].by === 'preset' && (await host.readDoc(p.id)).history[0].what.includes('Automations health'))
  const p3 = await host.fromPreset('automations-health')
  ok('preset: a second use without a name is told apart on the card too', p3.ok && p3.id === 'automations-health-2' && p3.dashboard.name === 'Automations health 2', [p3.id, p3.dashboard && p3.dashboard.name])
  const p2 = await host.fromPreset('automations-health', 'My automations')
  ok('preset: a second use gives a second copy', p2.ok && p2.id === 'my-automations')
  ok('preset: an unknown preset is refused', (await host.fromPreset('nope')).ok === false)

  // damage
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'files', 'broken.miniapp.json'), '{not json', 'utf8')
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'files', 'other.miniapp.json'), JSON.stringify({ kind: 'motion', data: [{}] }), 'utf8')
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'files', 'big.miniapp.json'), 'x'.repeat(500000), 'utf8')
  ok('read: damaged, foreign and oversized files are refused politely', (await host.readDoc('broken')).ok === false && (await host.readDoc('other')).ok === false && (await host.readDoc('big')).ok === false)
  ok('list: skips them, does not throw', (await host.list()).dashboards.every((d) => !['broken', 'other', 'big'].includes(d.id)))
  // L2-08: a file the host cannot read is named with its reason, not dropped without a word.
  const lst = await host.list()
  ok('list: the unreadable files are named, each with a stable code and the host\'s reason', same(lst.unreadable, [
    { id: 'big', code: 'too-large', message: 'The dashboard file is too large.' },
    { id: 'broken', code: 'invalid-json', message: 'The dashboard file is not valid JSON.' },
    { id: 'other', code: 'not-dashboard', message: 'This file is not a dashboard (kind must be "dashboard").' },
  ]), lst.unreadable)
  ok('list: readable dashboards are not in the unreadable list, and a clean store has an empty one', lst.unreadable.every((u) => !lst.dashboards.some((d) => d.id === u.id)) && same((await mkHost(tmp()).list()).unreadable, []))
  // L2-08 (the rest): saving over a file that cannot be read keeps the damaged original beside it, and the list does not mistake that copy for a dashboard.
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'files', 'torn.miniapp.json'), '{"kind":"dashboard","na', 'utf8')
  const repaired = await host.save({ id: 'torn', raw: { name: 'Repaired', widgets: [] }, by: 'agent', what: 'Rewrite' })
  ok('save over an unreadable file succeeds and says where the damaged original went', repaired.ok === true && typeof repaired.damagedCopy === 'string' && repaired.damagedCopy.startsWith('torn.miniapp.json.damaged-'), repaired.damagedCopy)
  ok('...the copy holds the damaged text, untouched', (await fsp.readFile(join(home, 'kybernos', 'dashboards', 'files', repaired.damagedCopy), 'utf8')) === '{"kind":"dashboard","na')
  ok('...the dashboard now reads, and neither the copy nor a clean save is listed as unreadable', (await host.readDoc('torn')).ok === true && (await host.list()).unreadable.every((u) => u.id !== 'torn' && !String(u.id).includes('damaged')))
  const clean = await host.save({ id: 'torn', raw: { name: 'Repaired again', widgets: [] }, by: 'agent', what: 'Edit' })
  ok('a save over a readable file keeps no copy', clean.ok === true && clean.damagedCopy === undefined)
  // A save the host refuses (too large) changes nothing, so it keeps no copy either ("A refused write changes nothing").
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'files', 'torn2.miniapp.json'), '{"kind":"dashboard","na', 'utf8')
  // 24 manual kanbans of 6 columns of 40 cards pass validation and are past the 400 000-character cap once written.
  const kanban = () => ({ type: 'kanban', manual: true, title: 'Board', cols: Array.from({ length: 6 }, (_, c) => ({ t: 'Col ' + c, c: Array.from({ length: 40 }, (_, k) => ['card ' + c + '-' + k + ' ' + 'x'.repeat(120), 'sub ' + 'y'.repeat(60)]) })) })
  const huge = await host.save({ id: 'torn2', raw: { name: 'Huge', widgets: Array.from({ length: 24 }, kanban) }, by: 'agent', what: 'Too big' })
  const after = (await fsp.readdir(join(home, 'kybernos', 'dashboards', 'files'))).filter((n) => n.startsWith('torn2.miniapp.json.damaged-'))
  ok('a refused save (too large) keeps no damaged copy and leaves the torn file as it was', huge.ok === false && after.length === 0 && (await fsp.readFile(join(home, 'kybernos', 'dashboards', 'files', 'torn2.miniapp.json'), 'utf8')) === '{"kind":"dashboard","na', JSON.stringify({ huge: huge.message, after }))
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'index.json'), 'garbage', 'utf8')
  ok('index: a damaged index is an empty one', same(await host.readIndex(), { version: 1, default: null, flags: {} }))
  ok('doc helpers round-trip', dashboardOfDoc(makeDoc({ name: 'x', widgets: [] }, { rev: 1 })).name === 'x' && dashboardOfDoc({ kind: 'motion' }) === null && dashboardOfDoc(null) === null && dashboardOfDoc({ kind: 'dashboard', data: [{ payload: { name: 'wrapped' } }] }).name === 'wrapped')
}

// ── the tool ─────────────────────────────────────────────────────────────────
{
  const home = tmp()
  const host = mkHost(home)
  const tool = toolOptions(host)
  ok('tool: name, a catalogue in the description, parameters', tool.name === TOOL && tool.description.includes('usage.daily') && tool.description.includes('sankey') && Object.keys(tool.parameters).includes('ops') && !tool.description.includes('/Users/'))
  ok('tool: refuses a call without a session', (await tool.execute({}, {})).ok === false)
  const run = (a) => runTool(host, 'sess-1', a)
  const empty = await run({})
  ok('tool: nothing yet says how to start', empty.ok && empty.dashboards.length === 0 && /preset/.test(empty.message))
  // L2-08: the agent is told about a damaged file too (writing its id would replace it).
  await fsp.mkdir(join(home, 'kybernos', 'dashboards', 'files'), { recursive: true })
  await fsp.writeFile(join(home, 'kybernos', 'dashboards', 'files', 'cut.miniapp.json'), '{"kind":"dashb', 'utf8')
  const damaged = await run({})
  ok('tool: a listing names the unreadable files and tells the agent to ask first', damaged.ok && same(damaged.unreadable.map((u) => u.id), ['cut']) && /cannot be read/.test(damaged.message) && /preset/.test(damaged.message), damaged)
  await fsp.rm(join(home, 'kybernos', 'dashboards', 'files', 'cut.miniapp.json'))
  const cat = await run({ catalogue: true })
  ok('tool: catalogue lists providers, widgets and presets', cat.ok && cat.providers.includes('automations.timeline') && cat.widgets.includes('kanban') && cat.presets.length >= 4)

  const w = await run({ dashboard: { name: 'Tokens', widgets: [CARD(), { type: 'chart', title: 'Bad', x: 'dayy', y: 'tokens', source: { provider: 'usage.daily' } }, { type: 'bogus' }] }, note: 'first' })
  ok('tool: writes, names the id and reports what was dropped', w.ok && w.id === 'tokens' && w.rev === 1 && w.widgets.length === 2 && w.dropped.some((d) => d.includes('bogus')), w)
  ok('tool: warnings name the field that is not a column', w.warnings.some((x) => x.includes('"dayy" is not a column of usage.daily')), w.warnings)
  ok('tool: the session now has a current dashboard', host.getCurrent('sess-1', true).id === 'tokens')
  const r = await run({ id: 'tokens' })
  ok('tool: read back with warnings and nothing from the user yet', r.ok && r.read && r.widgets.length === 2 && r.changes_by_user.length === 0 && r.warnings.length > 0)
  await host.save({ id: 'tokens', raw: (await host.readDoc('tokens')).dashboard, by: 'user', what: 'Moved a widget' })
  ok('tool: read back shows what the user changed since', same((await run({ id: 'tokens' })).changes_by_user.map((e) => e.what), ['Moved a widget']))
  const o = await run({ id: 'tokens', ops: [{ op: 'update', id: 'chart-2', set: { x: 'day' } }, { op: 'add', widget: { type: 'note', text: 'hello' } }, { op: 'remove', id: 'nope' }] })
  ok('tool: ops patch one widget, keep the rest, report a bad op', o.ok && o.rev === 3 && o.widgets.length === 3 && o.dropped.some((d) => d.includes('no widget "nope"')) && !o.warnings.some((x) => x.includes('dayy')), o)
  const rep = await run({ id: 'tokens', dashboard: { name: 'Tokens', widgets: [CARD('Only')] } })
  ok('tool: replaces a whole dashboard', rep.ok && rep.widgets.length === 1 && rep.message.startsWith('Replaced'))
  ok('tool: unknown id without a dashboard is an error that says what to do', (await run({ id: 'ghost' })).ok === false && (await run({ id: 'ghost', ops: [{ op: 'remove', id: 'a' }] })).ok === false)
  const mk = await run({ id: 'fresh', dashboard: { name: 'Fresh', widgets: [CARD()] } })
  ok('tool: an id with a dashboard creates it', mk.ok && mk.id === 'fresh' && mk.message.startsWith('Created'))
  const pr = await run({ preset: 'usage-tokens', name: 'My usage' })
  ok('tool: from a preset', pr.ok && pr.id === 'my-usage' && pr.widgets.length >= 6 && pr.warnings.length === 0, pr)
  ok('tool: an id is slugged, never a path', (await run({ id: '../../etc/passwd', dashboard: { widgets: [] } })).id === 'etc-passwd')
  // UJ-223: a listing with nothing to report used to carry `message: undefined` and `unreadable: undefined`, which the engine refuses (« value is not lossless JSON »).
  const rawList = await run({})
  const survives = (v) => JSON.stringify(JSON.parse(JSON.stringify(v))) === JSON.stringify(v) && !JSON.stringify(v, (k, x) => (x === undefined ? '__undefined__' : x)).includes('__undefined__')
  ok('tool: the raw listing holds keys set to undefined (the cause)', survives(rawList) === false)
  const viaTool = await tool.execute({}, { agent: { id: 'sess-1' } })
  ok('tool: what the engine receives is lossless JSON, listing and read back and write', survives(viaTool) && survives(await tool.execute({ id: 'tokens' }, { agent: { id: 'sess-1' } })) && survives(await tool.execute({ id: 'fresh', dashboard: { name: 'Fresh', widgets: [{ type: 'note' }] } }, { agent: { id: 'sess-1' } })), JSON.stringify(viaTool).slice(0, 160))
  ok('tool: lossless() keeps the values and drops only the undefined keys', same(lossless({ a: 1, b: undefined, c: [{ d: 'x', e: undefined }] }), { a: 1, c: [{ d: 'x' }] }))
  const lst = await run({})
  ok('tool: lists dashboards and the current one', lst.dashboards.length >= 4 && lst.current === 'my-usage' || lst.current !== null)
  await host.setFlags('fresh', { archived: true })
  ok('tool: archived dashboards are not offered', !(await run({})).dashboards.some((d) => d.id === 'fresh'))
  ok('tool: another session does not borrow the current one', host.getCurrent('sess-2', true) === null && host.getCurrent('sess-2').id !== undefined)
}

// ── routes ───────────────────────────────────────────────────────────────────
const routes = new Map()
const webServer = { register: (r) => { routes.set(r.path, r) } }
{
  const home = tmp()
  const host = mkHost(home)
  Index.mountRoutes(webServer, host)
  const call = async (method, path, { body, headers = {}, host: hostHeader = '127.0.0.1:3080', port = 3080, query = '' } = {}) => {
    const r = routes.get('/kybernos-dashboards/' + path)
    if (r === undefined) throw new Error('no route ' + path)
    const text = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body))
    const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
    req.method = method
    req.url = '/kybernos-dashboards/' + path + query
    req.headers = Object.assign({ host: hostHeader, cookie: sessionCookie('127.0.0.1:' + port) }, body !== undefined ? { 'content-type': 'application/json' } : {}, headers)
    req.socket = { localPort: port }
    const out = { status: 0, body: null }
    const res = { headersSent: false, writeHead: (s) => { out.status = s }, end: (t) => { try { out.body = JSON.parse(t) } catch { out.body = t } } }
    await r.handler(req, res)
    return out
  }
  const page = { origin: 'http://127.0.0.1:3080' }
  const expected = ['state', 'list', 'progress', 'kaby-journal', 'kaby-session', 'presets', 'overview', 'overview-copy', 'dashboard', 'revisions', 'capture', 'save', 'preset', 'preset-copy', 'clone', 'flags', 'discard', 'open', 'restore']
  ok('GET progress: missing monitor is not reported as zero activity', (await call('GET', 'progress')).status === 503)
  ok('GET progress: signed session required', (await call('GET', 'progress', { headers: { cookie: '' } })).status === 401)
  ok('POST progress: read only', (await call('POST', 'progress', { headers: page })).status === 405)
  ok('routes: every route is mounted exactly under /kybernos-dashboards/', expected.every((e) => routes.has('/kybernos-dashboards/' + e)) && routes.size === expected.length, [...routes.keys()])

  ok('GET list: empty at first', same((await call('GET', 'list')).body.dashboards, []))
  ok('GET presets: shape and sources, never the definition', (() => { const p = routes.get('/kybernos-dashboards/presets'); return p !== undefined })() && (await call('GET', 'presets')).body.presets.every((x) => x.id && Array.isArray(x.shape) && !('definition' in x) && Array.isArray(x.sources) && (x.id === 'live-operations' ? x.widgets === 1 && x.shape.length === 1 && x.shape[0].type === 'liveOperations' && x.sources.length === 0 : x.widgets >= 6)))
  const made = await call('POST', 'preset', { body: { preset: 'agent-teams', name: 'Teams' }, headers: page })
  ok('POST preset: creates a dashboard', made.status === 200 && made.body.id === 'teams' && made.body.rev === 1, made)
  const one = await call('GET', 'dashboard', { query: '?id=teams' })
  ok('GET dashboard: the dashboard, its revision and who edited', one.status === 200 && one.body.dashboard.widgets.length === 7 && one.body.rev === 1 && one.body.isDefault === false)
  ok('GET dashboard: unknown is 404', (await call('GET', 'dashboard', { query: '?id=ghost' })).status === 404)
  const sv = await call('POST', 'save', { body: { id: 'teams', dashboard: { name: 'Teams', widgets: [CARD()] }, what: 'Edited on the page', expectRev: 1, session: 's9' }, headers: page })
  ok('POST save: saved as a user edit, the pane is told', sv.status === 200 && sv.body.rev === 2 && host.getCurrent('s9').id === 'teams')
  ok('POST save: a stale revision is a 409', (await call('POST', 'save', { body: { id: 'teams', dashboard: { name: 'T', widgets: [] }, expectRev: 1 }, headers: page })).status === 409)
  ok('POST save: missing fields are a 400', (await call('POST', 'save', { body: { id: 'teams' }, headers: page })).status === 400)
  ok('POST flags: default', (await call('POST', 'flags', { body: { id: 'teams', default: true }, headers: page })).body.isDefault === true)
  ok('POST flags: unknown is 404', (await call('POST', 'flags', { body: { id: 'ghost', hidden: true }, headers: page })).status === 404)
  ok('POST clone', (await call('POST', 'clone', { body: { id: 'teams' }, headers: page })).body.id === 'teams-copy')
  ok('POST open sets the current dashboard for the session', (await call('POST', 'open', { body: { id: 'teams', session: 'sx' }, headers: page })).status === 200 && host.getCurrent('sx').id === 'teams')
  ok('GET state: the current dashboard of a session', (await call('GET', 'state', { query: '?session=sx' })).body.current.id === 'teams')
  // The panel opens by itself on a new `at`, and `at` is the AGENT's write: the person opening or editing a dashboard on the page (Creations) must not move it.
  {
    const at = async (sid) => (await call('GET', 'state', { query: '?strict=1&session=' + sid })).body.current.at
    ok('POST open / save from the page: the pane follows, `at` stays 0 (nothing the agent wrote, nothing opens by itself)', (await at('sx')) === 0 && (await at('s9')) === 0)
    await call('POST', 'open', { body: { id: 'teams-copy', session: 'sx' }, headers: page })
    ok('POST open again: the pointer moves, `at` stays', (await call('GET', 'state', { query: '?strict=1&session=sx' })).body.current.id === 'teams-copy' && (await at('sx')) === 0)
    const agent = await runTool(host, 'sx', { id: 'teams-copy', ops: [{ op: 'add', widget: { type: 'note', text: 'agent' } }] })
    const written = await at('sx')
    ok('the agent writing in that chat moves `at`', agent.ok === true && written > 0, agent)
    await call('POST', 'open', { body: { id: 'teams', session: 'sx' }, headers: page })
    ok('and a later open on the page leaves the agent\'s `at` as it was', (await at('sx')) === written)
  }
  ok('GET state strict: another chat never borrows a dashboard (so a page edit never opens its tab)', (await call('GET', 'state', { query: '?session=nobody&strict=1' })).body.current === null && (await call('GET', 'state', { query: '?session=nobody' })).body.current !== null)
  ok('GET revisions and POST restore', (await call('GET', 'revisions', { query: '?id=teams' })).body.revisions.length === 2 && (await call('POST', 'restore', { body: { id: 'teams', rev: 1 }, headers: page })).body.rev === 3)

  // guards: engines before 0.2.3 serve these routes before DSH's own authentication
  ok('guard: a foreign Host (DNS rebinding) is refused on a read', (await call('GET', 'list', { host: 'evil.example:3080' })).status === 403)
  ok('guard: a foreign Host is refused on a write', (await call('POST', 'flags', { body: { id: 'teams', hidden: true }, host: 'evil.example:3080', headers: page })).status === 403)
  ok('guard: a foreign Origin is refused on a read', (await call('GET', 'list', { headers: { origin: 'http://evil.example' } })).status === 403)
  ok('guard: a write needs an Origin or Referer', (await call('POST', 'flags', { body: { id: 'teams', hidden: true } })).status === 403)
  ok('guard: a write with a foreign Origin is refused', (await call('POST', 'flags', { body: { id: 'teams', hidden: true }, headers: { origin: 'http://evil.example' } })).status === 403)
  ok('guard: a write with the page Referer is accepted', (await call('POST', 'flags', { body: { id: 'teams', hidden: false }, headers: { referer: 'http://localhost:3080/kybernos' } })).status === 200)
  ok('guard: the port must be the socket\'s own', (await call('POST', 'flags', { body: { id: 'teams', hidden: true }, headers: { origin: 'http://127.0.0.1:9999' } })).status === 403)
  ok('guard: a write must be JSON', (await call('POST', 'flags', { body: '{"id":"teams"}', headers: Object.assign({}, page, { 'content-type': 'text/plain' }) })).status === 415)
  ok('guard: wrong methods are 405', (await call('GET', 'save')).status === 405 && (await call('POST', 'list', { body: {}, headers: page })).status === 405)
  ok('guard: a huge body is 413', (await call('POST', 'flags', { body: { id: 'teams', pad: 'x'.repeat(9000) }, headers: page })).status === 413)
  ok('guard: a body that is not JSON is a 400', (await call('POST', 'flags', { body: 'not json', headers: page })).status === 400 && (await call('POST', 'flags', { body: '[1,2]', headers: page })).status === 400)
  ok('guard: a path in an id never reaches the disk', (await call('GET', 'dashboard', { query: '?id=../../etc/passwd' })).status === 404 && !existsSync(join(home, 'etc')))
  // Kaby's suggestions: a dashboard written with `suggested: true` waits for the person's Add.
  const sess = 'sess-sug'
  const sg = await runTool(host, sess, { dashboard: { name: 'Weekly enquiries', widgets: [{ type: 'card', title: 'Tokens', source: { provider: 'usage.daily', params: { days: 7 } }, metric: { agg: 'sum', field: 'tokens' } }] }, suggested: true, proof: 'Seen in 14 enquiries over 60 days' })
  ok('suggested: the tool says it waits for Add and does not open it', sg.ok === true && sg.suggested === true && /waits for the person/.test(sg.message) && host.getCurrent(sess, true) === null, sg)
  const lsg = (await call('GET', 'list')).body.dashboards.find((d) => d.id === sg.id)
  ok('suggested: the list carries the flag and the proof', lsg !== undefined && lsg.suggested === true && lsg.proof === 'Seen in 14 enquiries over 60 days', lsg)
  ok('suggested: it cannot be made default or hidden before Add', (await call('POST', 'flags', { body: { id: sg.id, default: true }, headers: page })).status === 404 && (await host.readIndex()).default !== sg.id)
  ok('suggested: the page cannot make a dashboard a suggestion (only Add exists)', (await call('POST', 'flags', { body: { id: 'teams', suggested: true }, headers: page })).body.suggested !== true)
  const add = await call('POST', 'flags', { body: { id: sg.id, suggested: false }, headers: page })
  ok('suggested: Add clears the flag', add.status === 200 && (await call('GET', 'list')).body.dashboards.find((d) => d.id === sg.id).suggested === false)
  const sg2 = await runTool(host, sess, { dashboard: { name: 'Quiet one', widgets: [] }, suggested: true })
  ok('suggested: Discard removes a suggestion (file, history, flag)', (await call('POST', 'discard', { body: { id: sg2.id }, headers: page })).status === 200 && !existsSync(join(home, 'kybernos', 'dashboards', 'files', sg2.id + '.miniapp.json')) && (await host.readIndex()).flags[sg2.id] === undefined)
  ok('suggested: Discard refuses a dashboard of the person (never deletes theirs)', (await call('POST', 'discard', { body: { id: sg.id }, headers: page })).status === 404 && existsSync(join(home, 'kybernos', 'dashboards', 'files', sg.id + '.miniapp.json')))
  for (let i = 0; i < 8; i++) await runTool(host, sess, { dashboard: { name: 'Idea ' + i, widgets: [] }, suggested: true })
  const full = await runTool(host, sess, { dashboard: { name: 'One too many', widgets: [] }, suggested: true })
  ok('suggested: at most eight wait at once', full.ok === false && /Eight suggestions/.test(full.message), full)
  ok('suggested: with an id it is a normal write, never a suggestion', (await runTool(host, sess, { id: 'plain', dashboard: { name: 'Plain', widgets: [] }, suggested: true })).suggested !== true)
}

// ── apply ────────────────────────────────────────────────────────────────────
{
  const noop = () => {}
  let threw = null
  try { Index.apply({ get: () => undefined, inject: noop, effect: noop }) } catch (e) { threw = e }
  ok('apply: with no service it waits and does not throw', threw === null)
  threw = null
  try { Index.apply({ get: () => { throw new Error('boom') }, inject: noop }) } catch (e) { threw = e }
  ok('apply: a failing context is swallowed (a bundle never stops DSH from starting)', threw === null)
  const registered = []
  const fake = { get: (k) => (k === 'tools' ? { register: (t) => registered.push(t) } : k === 'webServer' ? { register: () => {} } : undefined), inject: noop }
  Index.apply(fake)
  await new Promise((r) => setTimeout(r, 50))
  ok('apply: registers the tool with a usable definition', registered.length === 1 && registered[0].name === TOOL && typeof registered[0].execute === 'function' && registered[0].description.length > 200, registered[0] && registered[0].name)
  ok('index: the seeded skills exist on disk', Index.SEEDED_SKILLS.every((s) => existsSync(join(Index.SKILLS_DIR, s, 'SKILL.md'))))
  ok('apply: the skills are seeded into DSH_HOME/skills (the temp one), with the shipped text', Index.SEEDED_SKILLS.every((s) => existsSync(join(SANDBOX_HOME, 'skills', s, 'SKILL.md')) && readFileSync(join(SANDBOX_HOME, 'skills', s, 'SKILL.md'), 'utf8') === readFileSync(join(Index.SKILLS_DIR, s, 'SKILL.md'), 'utf8')))
  ok('apply: a skill the user edited is never overwritten', (() => { const f = join(SANDBOX_HOME, 'skills', 'dashboard-builder', 'SKILL.md'); const mine = readFileSync(f, 'utf8') + '\nMy own rule.\n'; writeFileSync(f, mine); Index.apply({ get: () => undefined, inject: () => {} }); return readFileSync(f, 'utf8') === mine })())
  ok('index: preset summary is validated data', Index.presetSummary().length >= 4)
  ok('index: the guard helpers', Index.hostOk({ headers: { host: 'localhost:3080' }, socket: { localPort: 3080 } }) === true && Index.hostOk({ headers: { host: 'localhost:1' }, socket: { localPort: 3080 } }) === false && Index.originOk({ headers: {}, socket: { localPort: 1 } }, false) === true && Index.originOk({ headers: {}, socket: { localPort: 1 } }, true) === false)
}

// ── the routes of the templates' presets and of the Overview row ──────────────
{
  const home = tmp()
  const routes2 = new Map()
  let installed = []
  const tpl = (id, over) => Object.assign({ id, name: 'Shop overview', desc: 'What sells, what ships and what runs low, at a glance.', menu: { en: 'Overview', fr: 'Vue d’ensemble' }, overview: true, template: { id: 'acme/shop', name: 'Acme online shop' },
    widgets: M.validateDashboard({ widgets: [CARD('A'), CARD('B'), CARD('C'), CARD('D')] }).dashboard.widgets }, over || {})
  const host = createHost({ fs: fsp, home, now: () => (clock += 1000), log: () => {}, presets: (taken) => installed.filter((p) => taken.indexOf(p.id) < 0) })
  Index.mountRoutes({ register: (r) => { routes2.set(r.path, r) } }, host)
  const call = async (method, path, body) => {
    const r = routes2.get('/kybernos-dashboards/' + path)
    const text = body === undefined ? '' : JSON.stringify(body)
    const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
    req.method = method
    req.url = '/kybernos-dashboards/' + path
    req.headers = Object.assign({ host: '127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080') }, body !== undefined ? { 'content-type': 'application/json', origin: 'http://127.0.0.1:3080' } : {})
    req.socket = { localPort: 3080 }
    const out = { status: 0, body: null }
    await r.handler(req, { headersSent: false, writeHead: (st) => { out.status = st }, end: (t) => { try { out.body = JSON.parse(t) } catch { out.body = t } } })
    return out
  }
  ok('GET overview: nothing when no template ships one', same((await call('GET', 'overview')).body, { ok: true, overview: null }))
  ok('POST overview-copy: a refusal that says why, not a crash', (await call('POST', 'overview-copy', {})).status === 404 && (await call('POST', 'overview-copy', {})).body.code === 'no-overview')
  installed = [tpl('shop-overview')]
  const presets = (await call('GET', 'presets')).body.presets
  ok('GET presets: the template\'s first, with its template, then the built-in ones', presets[0].id === 'shop-overview' && presets[0].template.name === 'Acme online shop' && presets[0].widgets === 4 && presets.length === PRESETS_N + 1 && presets.slice(1).every((p) => p.template === undefined))
  const o = (await call('GET', 'overview')).body.overview
  ok('GET overview: the dashboard it opens, the words of the row, the template, no copy yet', o.preset === 'shop-overview' && o.dashboardId === null && o.label.en === 'Overview' && o.label.fr === 'Vue d’ensemble' && o.template.id === 'acme/shop', o)
  const made = await call('POST', 'overview-copy', {})
  ok('POST overview-copy: makes the copy the first time', made.status === 200 && made.body.ok === true && made.body.created === true && made.body.id === 'shop-overview', made)
  const again = await call('POST', 'overview-copy', {})
  ok('POST overview-copy: opens the same copy afterwards', again.body.created === false && again.body.id === 'shop-overview')
  ok('GET overview: knows the copy now; GET list carries where it came from', (await call('GET', 'overview')).body.overview.dashboardId === 'shop-overview' && (await call('GET', 'list')).body.dashboards.find((d) => d.id === 'shop-overview').preset === 'shop-overview')
  ok('POST preset: a template\'s preset by its id, under its own name', (await call('POST', 'preset', { preset: 'shop-overview', name: 'Mine' })).body.id === 'mine')
  // the copy another page shows (the CRM's Dashboard page asks for Kaby's activity): made once, the same one afterwards, together or not
  const both = await Promise.all([call('POST', 'preset-copy', { preset: 'kaby-activity' }), call('POST', 'preset-copy', { preset: 'kaby-activity' })])
  ok('POST preset-copy: two pages asking together make one copy', both.every((x) => x.status === 200) && both[0].body.id === both[1].body.id && (await call('GET', 'list')).body.dashboards.filter((d) => d.preset === 'kaby-activity').length === 1, both.map((x) => x.body))
  ok('POST preset-copy: the same copy afterwards', (await call('POST', 'preset-copy', { preset: 'kaby-activity' })).body.created === false)
  ok('POST preset-copy: an unknown preset is a 404 that says why', (await call('POST', 'preset-copy', { preset: 'nope' })).status === 404)
  ok('the overview routes are guarded like the others', (await call('POST', 'overview-copy')).status === 403 || (await call('POST', 'overview-copy')).status === 415)
}

// Kaby's journal (the kaby.journal source): the lines of the period, the fields a dashboard shows, nothing else; no folder is an empty list
{
  const home = tmp()
  let t = Date.parse('2026-12-11T12:00:00Z')
  const host = createHost({ fs: fsp, home, now: () => t, log: () => {} })
  ok('kaby journal: no folder is an empty list', (await host.kabyJournal(24)).length === 0)
  const dir = join(home, 'kybernos', 'kaby-journal')
  await fsp.mkdir(dir, { recursive: true })
  writeFileSync(join(dir, '2026-12-11.jsonl'), [
    JSON.stringify({ at: '2026-12-11T09:00:00.000Z', channel: 'phone', body: 'computer', asked: 'Book a table', tools: { gcal: 1 }, refused: 0, secret: 'x' }),
    'not json',
    JSON.stringify({ at: '2026-12-10T08:00:00.000Z', channel: 'chat', asked: 'Too old' }),
  ].join('\n') + '\n')
  writeFileSync(join(dir, '2026-12-01.jsonl'), JSON.stringify({ at: '2026-12-01T09:00:00.000Z', channel: 'chat', asked: 'Way too old' }) + '\n')
  const e = await host.kabyJournal(24)
  ok('kaby journal: the lines of the last hours only, bad lines skipped', e.length === 1 && e[0].asked === 'Book a table' && e[0].channel === 'phone', e)
  ok('kaby journal: only the fields a dashboard shows', Object.keys(e[0]).sort().join(',') === 'asked,at,body,channel,refused,tools', e[0])
  ok('kaby journal: a week back reaches the older line', (await host.kabyJournal(168)).length === 2)
  const tb = M.buildTable({ provider: 'kaby.journal', params: { days: 7 } }, { journal: { ok: true, entries: await host.kabyJournal(168) } }, t)
  ok('kaby journal: the source turns the lines into rows', tb.rows.length === 2 && tb.rows[0].channel === 'phone' && tb.rows[0].tools === 1, tb.rows)
}

// Kaby's chat (the pointer kybernos-cloud keeps), and a preset copy nobody changed follows its preset
{
  const home = tmp()
  const host = createHost({ fs: fsp, home, now: () => Date.now(), log: () => {} })
  ok('kaby session: no pointer is null', (await host.kabySession()) === null)
  writeFileSync(join(home, 'kybernos-kyby.json'), JSON.stringify({ sessionId: 'session-abc-123', at: 'x' }))
  ok('kaby session: the pointer, without the session- prefix', (await host.kabySession()) === 'abc-123')
  writeFileSync(join(home, 'kybernos-kyby.json'), JSON.stringify({ sessionId: '../../etc' }))
  ok('kaby session: a strange id is refused', (await host.kabySession()) === null)
  const made = await host.ensureCopy('kaby-activity')
  const first = await host.readDoc(made.id)
  ok('preset copy: carries the preset\u2019s filters', made.ok && Array.isArray(first.dashboard.filters) && first.dashboard.filters.map((f) => f.id).join(',') === 'who,channel', first.dashboard.filters)
  // an older copy, made before the preset had filters: nobody edited it, so it is brought up to the preset (same id, same name, one more revision)
  const old = { ...first.dashboard, name: 'Kaby activity 2' }
  delete old.filters
  await host.save({ id: made.id, raw: old, by: 'preset', what: 'older preset' })
  const again = await host.ensureCopy('kaby-activity')
  const now2 = await host.readDoc(made.id)
  ok('preset copy: an unedited copy follows the preset', again.id === made.id && again.created === false && Array.isArray(now2.dashboard.filters) && now2.dashboard.name === 'Kaby activity 2', now2.dashboard)
  const rev = now2.rev
  await host.ensureCopy('kaby-activity')
  ok('preset copy: nothing to change is no new revision', (await host.readDoc(made.id)).rev === rev)
  // a second copy made from the page follows too, as soon as it is opened
  const second = await host.fromPreset('kaby-activity', 'Kaby activity 3')
  await host.save({ id: second.id, raw: old, by: 'preset', what: 'older preset' })
  await host.followCopy(second.id)
  ok('preset copy: any unedited copy follows when opened', Array.isArray((await host.readDoc(second.id)).dashboard.filters))
  await host.followCopy('nope')
  // one the person edited is theirs
  await host.save({ id: made.id, raw: old, by: 'user', what: 'Removed the filters' })
  await host.ensureCopy('kaby-activity')
  ok('preset copy: an edited copy is left as it is', (await host.readDoc(made.id)).dashboard.filters === undefined)
}

// ── captures: a text field's image URL, served from the folders the person allowed ──────────────────────────────
{
  const { captureRoots, safeCapturePath } = await import('./captures.mjs')
  ok('capture: a relative PNG path is accepted, anything that could escape or is not a PNG is refused',
    safeCapturePath('captures-playwright/a.png') === 'captures-playwright/a.png' &&
    ['', '../a.png', 'a/../../b.png', '/etc/a.png', 'a\\b.png', 'a/./b.png', '.hidden/a.png', 'a/b.txt', 'a/%2e%2e/b.png', 'a//b.png', 'a/b.png\u0000'].every((x) => safeCapturePath(x) === null),
    ['../a.png', '/etc/a.png', 'a\\b.png', 'a/./b.png', '.hidden/a.png', 'a/b.txt'].map((x) => [x, safeCapturePath(x)]))
  const home = tmp()
  const root = tmp()
  const outside = tmp()
  await fsp.mkdir(join(root, 'captures-playwright'), { recursive: true })
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-png-body')])
  await fsp.writeFile(join(root, 'captures-playwright', 'a.png'), png)
  await fsp.writeFile(join(root, 'captures-playwright', 'a.txt'), 'not a picture')
  await fsp.writeFile(join(outside, 'out.png'), png)
  await fsp.symlink(join(outside, 'out.png'), join(root, 'captures-playwright', 'link.png'))
  const cfgDir = join(SANDBOX_HOME, 'kybernos', 'dashboards')
  await fsp.mkdir(cfgDir, { recursive: true })
  const cfg = join(cfgDir, 'capture-roots.json')
  await fsp.writeFile(cfg, JSON.stringify({ roots: [root, 'relative/not/allowed', 12] }))
  ok('capture: only the absolute folders of capture-roots.json are allowed', JSON.stringify(captureRoots(SANDBOX_HOME)) === JSON.stringify([root]), captureRoots(SANDBOX_HOME))
  const routes3 = new Map()
  Index.mountRoutes({ register: (r) => { routes3.set(r.path, r) } }, mkHost(home))
  const r = routes3.get('/kybernos-dashboards/capture')
  ok('capture: the route is a prefix route under the bundle', r !== undefined && r.kind === 'prefix')
  const get = async (url, headers = { cookie: sessionCookie('127.0.0.1:3080') }, method = 'GET') => {
    const req = Readable.from([])
    req.method = method
    req.url = url
    req.headers = Object.assign({ host: '127.0.0.1:3080' }, headers)
    req.socket = { localPort: 3080 }
    const out = { status: 0, headers: null, body: null }
    await r.handler(req, { writeHead: (st, h) => { out.status = st; out.headers = h }, end: (b) => { out.body = b } })
    return out
  }
  const base = '/kybernos-dashboards/capture/'
  const good = await get(base + 'captures-playwright/a.png')
  ok('capture: a PNG under an allowed folder is served inline, typed from its bytes, with nosniff and a closed CSP',
    good.status === 200 && good.headers['content-type'] === 'image/png' && good.headers['content-disposition'] === undefined && good.headers['x-content-type-options'] === 'nosniff' && good.headers['content-security-policy'] === "default-src 'none'; sandbox" && Buffer.isBuffer(good.body) && good.body.equals(png), [good.status, good.headers])
  const noSession = await get(base + 'captures-playwright/a.png', {})
  ok('capture: without DSH\'s signed session the route refuses (401)', noSession.status === 401, noSession.status)
  const foreign = await get(base + 'captures-playwright/a.png', { cookie: sessionCookie('127.0.0.1:3080'), origin: 'http://evil.example' })
  ok('capture: a foreign Origin is refused (403)', foreign.status === 403, foreign.status)
  const post = await get(base + 'captures-playwright/a.png', { cookie: sessionCookie('127.0.0.1:3080') }, 'POST')
  ok('capture: only GET is served (405)', post.status === 405, post.status)
  const traversal = await get(base + '..%2F..%2Fetc%2Fpasswd.png')
  const dotdot = await get(base + 'captures-playwright%2F..%2F..%2Fetc%2Fpasswd.png')
  const absolute = await get(base + '%2Fetc%2Fpasswd.png')
  ok('capture: percent-encoded traversal and absolute paths are 404, never a file', [traversal, dotdot, absolute].every((x) => x.status === 404), [traversal.status, dotdot.status, absolute.status])
  const symlink = await get(base + 'captures-playwright/link.png')
  const notPng = await get(base + 'captures-playwright/a.txt')
  ok('capture: a symlink pointing outside the root and a non-PNG name are 404', symlink.status === 404 && notPng.status === 404, [symlink.status, notPng.status])
  const head = await get(base + 'captures-playwright/a.png', { cookie: sessionCookie('127.0.0.1:3080') }, 'HEAD')
  ok('capture: HEAD is not served as GET', head.status === 405, head.status)
  await fsp.rm(cfg, { force: true })
  const noRoots = await get(base + 'captures-playwright/a.png')
  ok('capture: with no allowed folder configured, nothing is served (404)', noRoots.status === 404, noRoots.status)
  await fsp.rm(home, { recursive: true, force: true })
  await fsp.rm(root, { recursive: true, force: true })
  await fsp.rm(outside, { recursive: true, force: true })
}

console.log(fail === 0 ? 'host: ok (' + passed + ' checks)' : fail + ' failed of ' + (passed + fail))
process.exit(fail ? 1 : 0)

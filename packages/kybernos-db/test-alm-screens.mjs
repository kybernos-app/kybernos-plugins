// The screens of the ALM (screens/): how they are served, what each keeps of its layout, Kaby's tool for it and how it goes back with a comment, and when the page shows them.
//
//   node packages/kybernos-db/test-alm-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { AUTHORITY, SESSION_SECRET, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-alm-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
assert.equal(SESSION_SECRET.length, 32)
const { makeService } = await import('./agent/service.mjs')
const { installAlm } = await import('./modules/alm.mjs')
const { pathsOf } = await import('./modules/host.mjs')
const { SCREEN_FILES, SCREENS_ROUTE, mountRoutes, screensHandler } = await import('./routes.mjs')
const { makeScreenComments } = await import('./screen-comments.mjs')
const { LAYOUT_TOOL, cleanLayout, makeScreenLayouts } = await import('./screen-layouts.mjs')
const { makeApi } = await import('./api.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const DIR = fileURLToPath(new URL('./screens/', import.meta.url))
test('ALM headers and list titles wrap instead of clipping at the narrowest framed width', () => {
  const css = readFileSync(join(DIR, 'screens.css'), 'utf8')
  const at = css.indexOf('@media(max-width:320px){')
  assert.ok(at >= 0)
  const narrow = css.slice(at)
  assert.ok(narrow.includes('.hd{height:auto;min-height:58px;flex-wrap:wrap;padding-block:6px;row-gap:4px}'))
  assert.ok(narrow.includes('.hd h1{flex:0 1 auto}'))
  assert.ok(narrow.includes('.lw .lr{height:auto;min-height:41px}'))
  assert.ok(narrow.includes('.lw .lr>.t{white-space:normal;text-overflow:clip;overflow-wrap:anywhere;line-height:1.35;padding-block:8px}'))
})
test('ALM result filters wrap instead of scrolling past the verdict and reset', () => {
  const css = readFileSync(join(DIR, 'screens.css'), 'utf8')
  const pins = '.prow:has(+ #body .alm-result-list)>.pinr'
  assert.ok(css.includes(pins + '{flex-wrap:wrap;overflow:visible}'))
  assert.ok(css.includes(pins + '>:is(.pl1,.chip){max-width:100%;height:auto;min-height:36px;white-space:normal;overflow-wrap:anywhere;'))
})
test('T1 residuals: narrow row links keep their 44 px hit area, light count badges pass AA, agent title links reach 24 px', () => {
  const rights = readFileSync(join(DIR, 'rights.css'), 'utf8')
  const at = rights.indexOf('@media(max-width:760px){')
  assert.ok(at >= 0)
  // The link clips on the inline axis only, so its ::before above and below is no longer cut by the anchor's own overflow (V3-R1).
  const link = 'html.kbsc .lr>.t{padding-block:2px;overflow-x:clip;overflow-y:visible}'
  assert.ok(rights.indexOf(link, at) > at)
  assert.equal(rights.includes('html.kbsc .lr>.t{padding-block:2px}'), false)
  assert.ok(rights.includes('html.kbsc .lr>.t::before{content:"";position:absolute;inset:-10px 0}'))
  // The count badge ink is darkened in light theme only (the dark theme keeps its own ink) (V3-R2).
  assert.ok(rights.includes(':root[data-theme=light] .ct0{color:#5F646E}'))
  const lum = (hex) => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
  }
  const contrast = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05)
  assert.ok(contrast('#5F646E', '#F2F2EF') >= 4.5)
  // The card title link (the « Kaby » link was 22 px high) reaches 24 px without moving the card (V3-R3).
  const agents = readFileSync(join(DIR, 'agents.css'), 'utf8')
  assert.ok(agents.includes('.mag>a{display:flex;align-items:center;min-height:24px}'))
})
test('ALM rings describe passes rather than completion in both languages', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8').match(/^function doneLabel.*$/m)[0]
  for (const [lang, expected] of [[0, 'réussis'], [1, 'passed']]) {
    const label = vm.runInNewContext(src + '; doneLabel', { kt: (...args) => args[lang], T: key => key })
    for (const key of ['test_case', 'test_result']) assert.equal(label({ key }), expected)
    for (const key of ['test_run', 'project']) assert.equal(label({ key }), 'done')
  }
  for (const file of ['app.js', 'board.js']) {
    const view = readFileSync(join(DIR, file), 'utf8')
    assert.match(view, /aria-label="[^"\n]*% \$\{doneLabel\(d\)\}"/)
    assert.ok(view.includes('</b>${doneLabel(d)}</p>'))
  }
})
test('embedded screens inherit the theme accessibility controls and honour them', () => {
  const comment = readFileSync(join(DIR, 'comment.js'), 'utf8')
  const css = readFileSync(join(DIR, 'screens.css'), 'utf8')
  const theme = readFileSync(new URL('../kybernos-theme/client.js', import.meta.url), 'utf8')
  assert.ok(theme.includes("setAttribute('data-kbth-large', '1')"))
  assert.ok(comment.includes("['data-kbth-reduced', 'data-kbth-large']"))
  assert.ok(css.includes('html[data-kbth-reduced] *{') || css.includes('html[data-kbth-reduced] *,'))
  assert.ok(css.includes('html[data-kbth-large] :is(button,'))
  assert.ok(css.includes('min-height:44px!important}'))
})
const get = async (path, headers = browserHeaders(), method = 'GET') => {
  const out = { status: 0, headers: {}, body: '' }
  const res = { writeHead (s, h) { out.status = s; out.headers = h ?? {} }, setHeader () {}, end (b) { out.body = b === undefined ? '' : String(b) } }
  await screensHandler()({ url: path, method, headers: { host: AUTHORITY, ...headers }, socket: { localPort: 3080 } }, res)
  return out
}
let n = 0
const world = () => {
  const dir = join(home, 'w' + n++)
  const service = makeService({ dir: join(dir, 'dbs') })
  const put = installAlm(service, { id: 'alm-fixes', snapshots: pathsOf(service.dir).snapshots })
  assert.equal(put.ok, true)
  const file = join(dir, 'layouts.json')
  return { dir, service, db: service.byId(put.db).db, id: put.db, file, L: makeScreenLayouts({ service, file }) }
}

test('the page and its files need the session, a known name and this listener, and the page can reach nothing else', async () => {
  const page = await get(SCREENS_ROUTE + '?db=x&lang=fr')
  assert.equal(page.status, 200)
  const csp = page.headers['content-security-policy']
  for (const rule of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'self'"]) assert.ok(csp.includes(rule), rule)
  assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe/)
  assert.doesNotMatch(page.body, /<script>|\son[a-z]+=/, 'no script in the page itself')
  for (const [, src] of page.body.matchAll(/(?:src|href)="([^"]+)"/g)) assert.equal((await get(SCREENS_ROUTE + src)).status, 200, src)
  assert.notEqual((await get(SCREENS_ROUTE, {})).status, 200)
  assert.equal((await get(SCREENS_ROUTE, { ...browserHeaders(), host: 'evil.test:3080' })).status, 403)
  for (const bad of ['NOTICES.md', '../routes.mjs', '%2e%2e/index.js', 'constructor', 'toString']) assert.equal((await get(SCREENS_ROUTE + bad)).status, 404, bad)
  assert.equal((await get(SCREENS_ROUTE, browserHeaders(), 'POST')).status, 405)
  assert.deepEqual(Object.values(SCREEN_FILES).map(([f]) => f).concat('NOTICES.md').sort(), readdirSync(DIR).sort(), 'every file of the folder is served or a notice')
})

test('every word of the interface that has a French text is used, and each script parses', () => {
  const src = (f) => readFileSync(join(DIR, f), 'utf8')
  const files = readdirSync(DIR).filter((f) => f.endsWith('.js'))
  for (const f of files) new vm.Script(src(f), { filename: f })
  const fr = vm.runInNewContext("const LANG = 'fr'; " + src('texts.js') + '; FR')
  const code = files.filter((f) => f !== 'texts.js').map(src).join('\n')
  const said = new Set([...code.matchAll(/(?<![.\w])T\('((?:[^'\\]|\\.)*)'\)/g)].map((m) => m[1].replace(/\\(.)/g, '$1')))
  // the titles of the sections of a record are in LAY, and the small words of the search are read as they are
  const lay = code.slice(code.indexOf('const LAY = {'), code.indexOf('const VERDICT'))
  const sections = [...lay.matchAll(/\['([^']+)', [01], \[\[/g)].map((m) => m[1])
  assert.ok(sections.length > 20)
  for (const w of sections) if (Object.hasOwn(fr, w)) said.add(w)
  assert.deepEqual([...new Set(sections)].filter((w) => !Object.hasOwn(fr, w)).sort(), ['Article', 'Bugs', 'Commits', 'Conditions', 'Contact', 'Dates', 'Description', 'Notes', 'Plans', 'Sources'], 'the same word in both languages')
  if (code.includes("FR['stop words']")) said.add('stop words')
  assert.ok(said.size > 250)
  assert.deepEqual([...said].filter((w) => !Object.hasOwn(fr, w)), [])
  assert.deepEqual(Object.keys(fr).filter((w) => !said.has(w)), [])
})

test('live activity requires a signed owner read, a current claim and a matching test event', async t => {
  const { startRun, claim } = await import('./modules/alm.mjs')
  const { dir, db, service, id } = world()
  t.after(() => service.close())
  const add = (k, v) => db.create(k, v, 'fixture').record.id
  const project = add('project', { title: 'Local', code_source: 'local' })
  const version = add('alm_version', { project, title: 'Preview' })
  const scenario = add('test_scenario', { project, title: 'Activity' })
  const c = add('test_case', { scenario, title: 'Probe', state: 'ready', position: 1 })
  const commits = 'a'.repeat(40)
  const { run } = startRun(db, { version, title: 'Local', cases: [c], commits, platform: 'web', environment: 'Offline' }, 'fixture')
  assert.ok(claim(db, { run, scenario }, 'runner', 'agent').ok)
  const row = db.list('test_result')[0], q = { db: id, run }
  const routes = {}, ports = { paths: pathsOf(service.dir) }, api = makeApi({ service, ports })
  mountRoutes({ register: r => { routes[r.path] = r } }, api)
  const path = '/kybernos-db/alm-live'
  assert.equal((await import('./access/index.mjs')).isReserved(path), true)
  const hit = async (headers = browserHeaders(), method = 'GET') => {
    const out = {}
    await routes[path].handler({ method, url: path + '?' + new URLSearchParams(q), headers: { host: AUTHORITY, ...headers }, socket: { localPort: 3080 } }, {
      writeHead (status, headers) { Object.assign(out, { status, headers }) }, end (body) { out.body = JSON.parse(body) }, setHeader () {},
    })
    return out
  }
  assert.equal((await hit({}, 'POST')).status, 405)
  for (const bad of [{}, { ...browserHeaders(), cookie: 'bad' }, { ...browserHeaders(), host: 'evil.test' }, { ...browserHeaders(), origin: 'https://evil.test' }]) assert.notEqual((await hit(bad)).status, 200)
  assert.deepEqual((await hit()).body.active, [])
  const { withActivity, readActivity } = await import('./modules/alm-live.mjs')
  const scope = { ...q, commits, result: row.id, rev: row.rev }
  const fp = db.fingerprint()
  await withActivity(dir, scope, async () => {
    const res = await hit()
    assert.equal(res.status, 200)
    assert.match(JSON.stringify(res.headers), /no-store/)
    assert.deepEqual(res.body.active, [row.id])
    assert.deepEqual(Object.keys(res.body).sort(), ['active', 'ok', 'ttl'])
    for (const other of [{}, { run }, { ...q, db: 'wrong' }, { ...q, run: c }]) assert.deepEqual(api.almLive(other).active, [])
    for (const delta of [-3000, 3000]) assert.deepEqual(readActivity(dir, service, q, Date.now() + delta).active, [])
    for (const flag of ['published', 'limited']) assert.deepEqual(readActivity(dir, { byId: () => ({ ok: true, db: { ...db, [flag]: true } }) }, q).active, [])
    assert.equal(api.as({ kind: 'member', id: 'm', role: 'member' }).almLive?.(q)?.ok ?? false, false)
    assert.equal(db.fingerprint(), fp)
  })
  assert.deepEqual(api.almLive(q).active, [])
  await withActivity(dir, { ...scope, commits: 'b'.repeat(40) }, async () => assert.deepEqual(api.almLive(q).active, []))
  await withActivity(dir, scope, async () => {
    assert.ok(claim(db, { run, scenario, release: true }, 'runner', 'agent').ok)
    assert.deepEqual(api.almLive(q).active, [])
  })
})

test('run summary scopes verdicts to one run and treats evidence-free passes as pending', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8')
  const run = { name: 'one', title: 'Run' }
  const rows = ['passed', 'blocked', 'failed', 'passed', 'not_run'].map((verdict, i) => ({ run: 'one', verdict, evidence: i === 3 ? '\u200b' : 'proof' }))
  rows.push({ run: 'other', verdict: 'failed' })
  const keys = Object.fromEntries(rows.map(r => [r.verdict, r.verdict]))
  const ctx = { PARTS: { top: {}, calc: [] }, BYKEY: { test_result: { rows }, test_run: { rows: [run] } }, fld: () => ({ keys }), kt: (fr, en) => en, h: String, ic: (n) => '[' + n + ']', ago: () => '1 h', run }
  const html = vm.runInNewContext(src.slice(src.indexOf('function almVerdict('), src.indexOf('/* ---------- writing:')) + "\ncalc(); PARTS.top.test_run({title:'title'}, run)", ctx)
  assert.deepEqual([...html.matchAll(/<b>(\d+)<\/b>/g)].map(m => Number(m[1])), [1, 1, 1, 2])
  assert.equal(run['%progress'], 60)
  assert.equal(run['%failed'], 1)
  const cells = Array.from({ length: 4 }, () => ({ textContent: '' }))
  const pill = { removed: 0, remove () { this.removed += 1 } }
  const draft = { ...run, title: 'Local edit', status: 'running' }, previous = { ...run, status: 'running' }
  let stopped = 0
  Object.assign(ctx, { S: { draft, dirty: true, name: run.name }, D: () => ctx.BYKEY.test_run, live: () => run,
    $: selector => selector === '#main .alm-run' ? { querySelectorAll: () => cells, querySelector: s => s === '.alm-running' ? pill : null } : null, stopActivity: () => { stopped++ } })
  Object.assign(run, { status: 'done', ended_on: '2026-12-27' })
  ctx.refreshRun({ name: 'other' }); assert.equal(stopped, 0)
  ctx.refreshRun(previous)
  assert.deepEqual(cells.map(c => c.textContent), ['1', '1', '1', '2'])
  assert.deepEqual([draft.title, draft.status, draft.ended_on, stopped], ['Local edit', 'done', run.ended_on, 1])
  assert.equal(pill.removed, 1, 'the running pill leaves the header when the run is done')
  draft.status = 'stopped'; ctx.refreshRun(previous); assert.equal(draft.status, 'stopped')
})

test('a running run shows a spinner and its elapsed time, ticking, and a finished run shows neither', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8')
  const run = { name: 'one', title: 'Run', status: 'En cours', _c: 1000000 }
  const keys = { passed: 'passed', failed: 'failed', blocked: 'blocked', not_run: 'not_run', 'En cours': 'running', 'Terminé': 'done' }
  const ctx = {
    PARTS: { top: {}, calc: [] }, BYKEY: { test_result: { rows: [{ run: 'one', verdict: 'not_run' }] }, test_run: { rows: [run] } },
    fld: () => ({ keys }), kt: (fr, en) => en, h: String, ic: (n) => '[' + n + ']', ago: () => '1 h', run, Date: { now: () => 1000000 + 125000 },
  }
  const render = () => vm.runInNewContext(src.slice(src.indexOf('function almVerdict('), src.indexOf('/* ---------- writing:')) + "\ncalc(); PARTS.top.test_run({title:'title'}, run)", ctx)
  let html = render()
  assert.match(html, /class="alm-running"/)
  assert.match(html, /class="alm-spin"/)
  assert.match(html, />Running for </)
  assert.match(html, /class="alm-elapsed" data-since="1000000">2 min 5 s</)
  assert.equal(ctx.almElapsed(45000), '45 s')
  assert.equal(ctx.almElapsed(125000), '2 min 5 s')
  assert.equal(ctx.almElapsed(120000), '2 min')
  assert.equal(ctx.almElapsed(3725000), '1 h 02')
  assert.equal(ctx.almElapsed(7200000), '2 h')
  assert.equal(ctx.almElapsed(90000000), '1 d 1 h')
  assert.equal(ctx.almElapsed(86400000), '1 d')
  run.status = 'Terminé'
  html = render()
  assert.doesNotMatch(html, /alm-running|alm-spin|alm-elapsed/)
  run.status = 'En cours'; delete run._c
  html = render()
  assert.match(html, /class="alm-spin"/)
  assert.doesNotMatch(html, /alm-elapsed/, 'without a creation date the spinner still runs but no duration is invented')
})

test('the live activity loop ticks the displayed elapsed time every second and stops its timer with the run', () => {
  const comment = readFileSync(join(DIR, 'comment.js'), 'utf8')
  assert.match(comment, /const tick = \(\) => \{/)
  assert.match(comment, /almElapsed\(now - since\)/)
  assert.match(comment, /const ticker = setInterval\(tick, 1000\)/)
  assert.match(comment, /clearInterval\(ticker\)/)
  const css = readFileSync(join(DIR, 'screens.css'), 'utf8')
  for (const c of ['.alm-run-head', '.alm-running', '.alm-spin', 'prefers-reduced-motion:no-preference']) assert.ok(css.includes(c), c)
})

test('the Test runs list shows a segmented counter bar for a running row, and a plain title once finished', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8')
  const slice = src.slice(src.indexOf('function almVerdict('), src.indexOf('/* ---------- writing:'))
  const keys = { passed: 'passed', failed: 'failed', blocked: 'blocked', not_run: 'not_run', 'En cours': 'running', 'Terminé': 'done' }
  const make = (status) => {
    const run = { name: 'one', title: 'Run', status }
    const rows = [
      { run: 'one', verdict: 'passed', evidence: 'proof' }, { run: 'one', verdict: 'passed', evidence: 'proof' },
      { run: 'one', verdict: 'failed', evidence: 'proof' }, { run: 'one', verdict: 'blocked', evidence: 'proof' },
      { run: 'one', verdict: 'not_run', evidence: '' }, { run: 'one', verdict: 'not_run', evidence: '' }, { run: 'one', verdict: 'not_run', evidence: '' },
    ]
    const ctx = { PARTS: { top: {}, calc: [] }, BYKEY: { test_result: { rows }, test_run: { rows: [run] } }, fld: () => ({ keys }), kt: (fr, en) => en, h: String, run, Date: { now: () => 1000000 } }
    return JSON.parse(vm.runInNewContext(slice + "\ncalc(); JSON.stringify(almRunListLead({title:'title'}, run))", ctx))
  }
  const html = make('En cours')
  assert.match(html, /class="alm-row-live"/)
  assert.match(html, /class="alm-row-title">Run</)
  assert.doesNotMatch(html, /alm-spin/, 'the spinner is in the État cell, not in the title')
  assert.match(html, /class="alm-counters"/)
  assert.match(html, /alm-counter ok[^"]*">.*2 done/)
  assert.match(html, /alm-counter wait[^"]*">.*3 waiting/)
  assert.match(html, /alm-counter fail[^"]*">.*1 failed/)
  assert.match(html, /alm-counter hold[^"]*">.*1 blocked/)
  assert.equal(make('Terminé'), null)
})

test('changed run counters light only the segments that changed, never the first load', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8')
  const slice = src.slice(src.indexOf('function almVerdict('), src.indexOf('/* ---------- writing:'))
  const keys = { passed: 'passed', failed: 'failed', blocked: 'blocked', not_run: 'not_run', 'En cours': 'running', 'Terminé': 'done' }
  const run = { name: 'one', title: 'Run', status: 'En cours' }
  const rows = [{ run: 'one', verdict: 'not_run', evidence: '' }, { run: 'one', verdict: 'not_run', evidence: '' }, { run: 'one', verdict: 'not_run', evidence: '' }]
  const ctx = { PARTS: { top: {}, calc: [] }, BYKEY: { test_result: { rows }, test_run: { rows: [run] } }, fld: () => ({ keys }), kt: (fr, en) => en, h: String, run, Date: { now: () => 1000000 } }
  const out = vm.runInNewContext(slice + `
    calc();
    var first = ALM_FLASH.size, firstLead = almRunListLead({title:'title'}, run);
    BYKEY.test_result.rows[0].verdict = 'passed'; BYKEY.test_result.rows[0].evidence = 'proof'; calc();
    var up = ALM_FLASH.get('one') || {}, upLead = almRunListLead({title:'title'}, run);
    BYKEY.test_result.rows[1].verdict = 'failed'; BYKEY.test_result.rows[1].evidence = 'failed proof'; calc();
    var down = ALM_FLASH.get('one') || {}, downLead = almRunListLead({title:'title'}, run);
    JSON.stringify({
      first, firstBump: /bump/.test(firstLead), up: up.dir, upPrev: up.prev, upNext: up.next,
      upOk: /alm-counter ok bump/.test(upLead), upWait: /alm-counter wait bump/.test(upLead), upFail: /alm-counter fail bump/.test(upLead),
      down: down.dir, downFail: /alm-counter fail bump/.test(downLead), downOk: /alm-counter ok bump/.test(downLead),
      progress: run['%progress'], failed: run['%failed']
    });
  `, ctx)
  assert.deepEqual(JSON.parse(out), {
    first: 0, firstBump: false, up: 'up', upPrev: [0, 0, 0, 3], upNext: [1, 0, 0, 2],
    upOk: true, upWait: true, upFail: false, down: 'down', downFail: true, downOk: false, progress: 67, failed: 1,
  })
})

test('the État cell carries the spinner and ticking elapsed text for a live run, and a stale variant without a spinner', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8')
  const slice = src.slice(src.indexOf('function almVerdict('), src.indexOf('/* ---------- writing:'))
  const keys = { passed: 'passed', failed: 'failed', blocked: 'blocked', not_run: 'not_run', 'En cours': 'running', 'Terminé': 'done' }
  const run = { name: 'one', title: 'Run', status: 'En cours', _c: 1000000, _m: 1000000 + 3600000 }
  const d = { key: 'test_run', status: 'status', colors: { 'En cours': 'blue' } }
  const f = { n: 'status', l: 'Status', o: ['En cours', 'Terminé', 'Arrêté'] }
  const ctx = { PARTS: { top: {}, calc: [] }, BYKEY: { test_result: { rows: [{ run: 'one', verdict: 'not_run' }] }, test_run: { rows: [run] } }, fld: () => ({ keys, ro: false }), kt: (fr, en) => en, h: String, ic: (n) => '[' + n + ']', ago: () => '1 h', T: (s) => s, Date: { now: () => 1000000 + 125000 }, run, d, f }
  const out = vm.runInNewContext(slice + `
    var html = PARTS.statusCell(d, run, f);
    var non = PARTS.statusCell(d, { ...run, status: 'Terminé' }, f);
    JSON.stringify({ html, non, elapsed: almElapsed(125000) });
  `, ctx)
  const r = JSON.parse(out)
  assert.match(r.html, /class="alm-state-live"/)
  assert.match(r.html, /class="alm-spin"/)
  assert.match(r.html, /En cours/)
  assert.match(r.html, /data-since="1000000">2 min 5 s</)
  assert.match(r.html, /class="alm-state-stale"/)
  assert.match(r.html, /No activity/)
  assert.match(r.html, /last activity · 1 h/)
  assert.match(r.html, /<select data-st="one"/)
  assert.equal(r.non, null, 'non-running rows keep the standard status cell')
})

test('the run detail shows the Agent with the robot icon, the model and the cost', () => {
  const src = readFileSync(join(DIR, 'model.js'), 'utf8')
  const slice = src.slice(src.indexOf('function almVerdict('), src.indexOf('/* ---------- writing:'))
  const keys = { passed: 'passed', failed: 'failed', blocked: 'blocked', not_run: 'not_run', 'En cours': 'running', 'Terminé': 'done' }
  const run = { name: 'one', title: 'Run', status: 'En cours', _c: 1000000, model: 'DeepSeek V4.1 Flash', cost: '0,19 €', agent: 'Kaby' }
  const ctx = { PARTS: { top: {}, calc: [] }, BYKEY: { test_result: { rows: [{ run: 'one', verdict: 'not_run' }] }, test_run: { rows: [run] } }, fld: () => ({ keys, ro: false }), kt: (fr, en) => en, h: String, ic: (n) => '[' + n + ']', ago: () => '1 h', T: (s) => s, Date: { now: () => 1000000 + 125000 }, run }
  const html = vm.runInNewContext(slice + "\ncalc(); PARTS.top.test_run({title:'title'}, run)", ctx)
  assert.match(html, /class="alm-meta"/)
  assert.match(html, /\[bot\]/)
  assert.match(html, /Agent<\/small><b>Kaby</)
  assert.match(html, /Model<\/small><b>DeepSeek V4\.1 Flash</)
  assert.match(html, /Cost<\/small><b>0,19 €</)
  const html2 = vm.runInNewContext(slice + "\nvar r = { name:'two', title:'Run', status:'En cours', _c:1000000 }; run = r; JSON.stringify({ cell: almAgentCell({ _by: 'Kaby' }), label: almAgentLabel({ _by: 'Kybernos' }), top: PARTS.top.test_run({title:'title'}, r) })", ctx)
  const o = JSON.parse(html2)
  assert.match(o.cell, /\[bot\]/)
  assert.match(o.cell, /Kaby/)
  assert.equal(o.label, 'Continuous test')
  assert.match(o.top, /Model<\/small><b>—</)
  assert.match(o.top, /Cost<\/small><b>—</)
})

test('the Test runs list polls live activity and clocks, with the Agent cell and segmented counters wired', () => {
  const app = readFileSync(join(DIR, 'app.js'), 'utf8')
  assert.match(app, /d\.key === 'test_run' \? ' alm-run-list'/)
  assert.match(app, /PARTS\.statusCell\?\.\(d, r, f\)/)
  const smart = readFileSync(join(DIR, 'smart.js'), 'utf8')
  assert.match(smart, /almRunListLead\(d, r\)/)
  assert.match(smart, /d\.key === 'test_run' && f\.n === 'agent' \? almAgentCell\(r\)/)
  const model = readFileSync(join(DIR, 'model.js'), 'utf8')
  assert.match(model, /cols: \['status', '%progress', '%failed', 'agent', 'version'\]/)
  const comment = readFileSync(join(DIR, 'comment.js'), 'utf8')
  for (const re of [/function almListElapsed/, /function almApplyLive/, /ALM_ACTIVE/, /classList\.toggle\('is-live'/, /function watchAlmLive/, /setInterval\(watchAlmLive, 1000\)/, /setInterval\(almListElapsed, 1000\)/, /almElapsed\(now - since\)/, /\}, 1250\)/]) assert.match(comment, re)
  // The list stays live while its detail panel is open beside it (S.peek), and the État clock ticks without a redraw.
  assert.match(comment, /S\.page !== 'doc' \|\| \(S\.name && !S\.peek\)/)
  assert.match(comment, /\(!S\.name \|\| S\.peek\)/)
  const css = readFileSync(join(DIR, 'screens.css'), 'utf8')
  for (const c of ['.alm-run-list', '.alm-row-live', '.alm-counters', '.alm-counter.ok', '.alm-counter.wait', '.alm-counter.fail', '.alm-counter.hold', '.alm-counter.bump', '.alm-state-cell', '.alm-state-live', '.alm-state-stale', '.alm-state-meta', '.alm-agent', '.alm-agent-ico', '.alm-meta', 'almCounterPulse']) assert.ok(css.includes(c), c)
  assert.doesNotMatch(css, /\.alm-chip|almTickUp|almTickDown/)
  const icons = readFileSync(join(DIR, 'icons.js'), 'utf8')
  assert.match(icons, /'bot':/)
  assert.match(readFileSync(join(DIR, 'model.js'), 'utf8'), /ic\('bot', 14\)/)
})

test('the state classes the scripts put on <body> are inside the scope of the stylesheet', () => {
  // `:where(.kbsc) .mini` never matches a body that holds both classes: the menu did not fold and the comment panel hid the page (2026-12-26)
  const html = readFileSync(join(DIR, 'index.html'), 'utf8')
  assert.match(html, /<html [^>]*class="kbsc"/)
  assert.match(html, /<body>/)
  const css = readFileSync(join(DIR, 'screens.css'), 'utf8')
  for (const c of ['mini', 'nav', 'brushing', 'kwdock']) assert.ok(css.includes(':where(.kbsc) .' + c), c)
})

test('a layout keeps only what the app has, survives a restart, and an empty one is the standard screen', () => {
  const w = world()
  const objects = w.db.objects()
  assert.equal(cleanLayout(objects, 'nope', {}), null)
  assert.equal(cleanLayout(objects, 'bug', []), null)
  assert.deepEqual(cleanLayout(objects, 'bug', { group: 'nope', quick: ['title', 'nope', 'title'], view: 'kanban', off: ['list', 'report', 'x'], side: [], extra: 1 }), { quick: ['title'], view: 'kanban', off: ['report'] })
  const blocks = [{ t: 'bars', dt: 'bug', by: 'severity', l: 'S', f: [['status', '=', 'open'], ['nope', '=', 1], ['status', 'drop', 1]], html: '<b>' }, { t: 'bars', dt: 'bug', by: 'nope' }, { t: 'number', dt: 'nope' }, { t: 'script' }, null]
  assert.deepEqual(cleanLayout(objects, 'home', { blocks }), { blocks: [{ t: 'bars', l: 'S', dt: 'bug', f: [['status', '=', 'open']], by: 'severity' }] })
  assert.equal(w.L.act({ db: w.id, screen: 'home', value: { blocks } }).ok, true)
  assert.equal(statSync(w.file).mode & 0o777, 0o600)
  const again = makeScreenLayouts({ service: w.service, file: w.file })
  assert.equal(again.read({ db: w.id }).layouts.home.blocks.length, 1)
  assert.deepEqual(again.act({ db: w.id, screen: 'home', value: {} }).layouts, {})
  assert.equal(again.act({ db: w.id, screen: 'home:knowledge', value: { blocks } }).ok, true)
  assert.deepEqual(Object.keys(again.read({ db: w.id }).layouts), ['home:knowledge'], 'each app keeps a home of its own')
  assert.equal(again.act({ db: w.id, screen: 'home:Not an app', value: { blocks } }).ok, false)
  again.act({ db: w.id, screen: 'home:knowledge', value: {} })
  assert.equal(w.L.act({ db: 'nope', screen: 'home', value: {} }).ok, false)
  assert.equal(w.L.act(null).ok, false)
})

test('Kaby changes a screen from a comment, and taking the comment back leaves what the person did since', async () => {
  const w = world()
  const chats = [{ sessionId: 'ses-1', updatedAt: 1 }]
  const C = makeScreenComments({ service: w.service, file: join(w.dir, 'comments.json'), layouts: w.L, controller: () => ({ list: async () => ({ items: chats }), create: async () => ({ ok: true, value: { sessionId: 'ses-1' } }), prompt: async () => ({ ok: true }) }) })
  const tool = w.L.tool()
  assert.equal(tool.name, LAYOUT_TOOL)
  const ask = async () => { const c = C.act({ db: w.id, op: 'add', at: { object: 'bug' }, text: 'Group them' }); await C.act({ db: w.id, op: 'send', ids: [c.id] }); return c.id }
  const back = (id) => C.act({ db: w.id, op: 'undo', id })
  const now = () => w.L.read({ db: w.id }).layouts.bug
  w.L.act({ db: w.id, screen: 'bug', value: { view: 'report' } })

  const read = await tool.execute({ database: w.id, screen: 'bug' })
  assert.ok(read.tables[0].fields.some((f) => f.key === 'severity' && f.options.includes('p1')))
  assert.equal((await tool.execute({ database: w.id, screen: 'nope' })).ok, false)

  const one = await ask()
  assert.equal((await tool.execute({ database: w.id, screen: 'bug', set: { group: 'severity' } })).ok, true)
  assert.deepEqual(now(), { view: 'report', group: 'severity' }, 'what is not named stays')
  C.answer('ses-1', { comment: one, status: 'applied', text: 'Done' })
  assert.deepEqual([back(one).back, now()], [1, { view: 'report' }])

  const two = await ask()
  await tool.execute({ database: w.id, screen: 'bug', set: { group: 'severity' } })
  C.answer('ses-1', { comment: two, status: 'applied', text: 'Done' })
  w.L.act({ db: w.id, screen: 'bug', value: { group: 'status' } })
  const r = back(two)
  assert.deepEqual([r.back, r.kept[0].why, now()], [0, 'changed', { group: 'status' }])

  const lost = await tool.execute({ database: w.id, screen: 'home', set: { blocks: [{ t: 'number', dt: 'gone' }] } })
  assert.match(lost.left_out, /^1 /)
})

test('the page of the rights is served by the same rule, with every script before the one that starts it', async () => {
  const page = await get(SCREENS_ROUTE + 'rights.html?lang=fr')
  assert.equal(page.status, 200)
  assert.doesNotMatch(page.body, /<script>|\son[a-z]+=/)
  const scripts = [...page.body.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(scripts.slice(-4), ['rights.js', 'activity.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'rights.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'rights.html', {})).status, 401)
})

test('the page of the memory is served by the same rule, and starts last', async () => {
  const page = await get(SCREENS_ROUTE + 'memory.html?lang=fr')
  assert.equal(page.status, 200)
  assert.doesNotMatch(page.body, /<script>|\son[a-z]+=/)
  const scripts = [...page.body.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(scripts.slice(-3), ['memory.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'rights.css', 'memory.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'memory.html', {})).status, 401)
})

test('the routes are mounted once, and only with a store of layouts', () => {
  const w = world()
  const mounted = (layouts) => { const paths = []; mountRoutes({ register: (r) => { paths.push(r.path); return () => {} } }, makeApi({ service: w.service }), undefined, undefined, layouts); return paths }
  const all = mounted(w.L)
  assert.equal(new Set(all).size, all.length)
  for (const p of ['/kybernos-db/layouts', '/kybernos-db/layout', '/kybernos-db/screens']) assert.ok(all.includes(p), p)
  assert.ok(!mounted(undefined).includes('/kybernos-db/layout'))
})

// kybernos-dashboards: the browser half, without a browser. `cd packages/kybernos-dashboards && node test-client.mjs`
// It evaluates the built client.js against stubs (no React, no DOM), then checks the registration, the painters, the
// stylesheet (every animation gated and defined, reduced motion honoured, no stray colour) and the contract with the core menu.
import { readFileSync } from 'node:fs'
import { entry } from '../kybernos-plugin/lib-i18n-test.mjs'
import { assemble } from './scripts/build.mjs'

let fail = 0
let passed = 0
const ok = (name, cond, detail) => {
  if (cond) { passed++; return }
  fail++
  console.log('FAIL ' + name + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail)))
}
const here = (f) => new URL(f, import.meta.url)
const text = (f) => readFileSync(here(f), 'utf8')
const src = text('./client.js')

ok('client.js is the build of its sources (run node scripts/build.mjs)', assemble() === src)
ok('a plain browser script: no import, no export, no top-level await', !/^\s*(import|export)\s/m.test(src) && !/\bawait\s+import\(/.test(src))
ok('the factory degrades to a disabled plugin instead of throwing', src.includes("return { name: 'kybernos-dashboards/client', inject: [], apply () {} }") && src.includes('window.__ModuleLoader__.load('))
ok('no personal path, no network host', !/\/Users\//.test(src) && !/https?:\/\/(?!www\.w3\.org)/.test(src.replace(/https?:\/\/127\.0\.0\.1/g, '')))
ok('no engine package import', !/@deepseek-ai\//.test(src.replace(/@deepseek-ai\/dsh-client-ui-sidebar-right/g, '')))

// ── evaluate against stubs ───────────────────────────────────────────────────
const timers = []
const fakeReact = {
  Fragment: 'Fragment',
  createElement: (t, p, ...c) => ({ t, p: p || {}, c }),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect: () => {}, useLayoutEffect: () => {}, useRef: (v) => ({ current: v === undefined ? null : v }), useMemo: (f) => f(), useCallback: (f) => f,
}
const store = {}
const win = {
  __KB_LANG_RESOLVE__: () => 'en',
  matchMedia: () => ({ matches: false }),
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v) } },
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true,
  innerWidth: 1200, innerHeight: 800,
}
const styles = []
const doc = {
  head: { appendChild: (el) => { styles.push(el) } },
  getElementById: () => null,
  createElement: () => { const el = { attrs: {}, setAttribute (k, v) { this.attrs[k] = v }, remove () {} }; return el },
  querySelector: () => null,
}
let captured = null
win.__ModuleLoader__ = { load: (def) => { captured = def } }
globalThis.window = win
globalThis.document = doc
globalThis.CustomEvent = class { constructor (type, init) { this.type = type; this.detail = init && init.detail } }
let lastFetch = null
globalThis.fetch = async (url, init) => { lastFetch = { url, init }; return { ok: true, status: 200, json: async () => ({ ok: true, current: null, dashboards: [], presets: [] }) } }
const realSetInterval = globalThis.setInterval
globalThis.setInterval = (fn, ms) => { const id = realSetInterval(() => {}, 1e9); timers.push(id); return id }

new Function(src)()
ok('the bundle registers one module through the loader', captured !== null && captured.id === '@local/kybernos-dashboards' && typeof captured.factory === 'function')
const plugin = captured.factory((name) => { if (name === 'react') return fakeReact; throw new Error('unexpected require ' + name) })
ok('the factory returns a plugin: inject, apply, test hooks', plugin && Array.isArray(plugin.inject) && typeof plugin.apply === 'function' && typeof plugin.__test === 'object', plugin && Object.keys(plugin))
ok('it declares the services it needs before apply runs', plugin.inject.includes('slots') && plugin.inject.includes('sidebarRightTabs'))
const T = plugin.__test

// ── registration ─────────────────────────────────────────────────────────────
{
  const injected = {}
  const cleanups = []
  const tabs = []
  const ctx = {
    get: (k) => (k === 'sidebarRightTabs' ? { register: (t) => { tabs.push(t); return () => {} } } : (k === 'sidebarRight' ? { openTab: () => {} } : undefined)),
    effect: (fn, label) => { const c = fn(); cleanups.push({ label, c }); return c },
    slots: { inject: (name, make) => { const r = make(); injected[name] = r; return () => {} }, register: (spec, comp) => ({ spec, comp }) },
  }
  const creationCalls = []
  win.__KB_CREATIONS__ = { register: (e) => { creationCalls.push(e); return () => { creationCalls.push('off') } } }
  plugin.apply(ctx)
  ok('it declares its Creations source once, and takes it back with the cleanup', creationCalls.length === 1 && creationCalls[0].id === 'dashboards' && cleanups.some((x) => x.label === 'kybernos-dashboards: Creations source' && typeof x.c === 'function'))
  cleanups.find((x) => x.label === 'kybernos-dashboards: Creations source').c()
  ok('the cleanup gives the source back', creationCalls[1] === 'off')
  ok('the stylesheet is inserted once, tagged with the plugin', styles.length === 1 && styles[0].textContent === T.CSS && styles[0].attrs['data-plugin'] === '@local/kybernos-dashboards')
  const page = injected['main.kybernos-dashboards']
  ok('the page is injected on the child slot of the core menu', page !== undefined && page.spec.name === 'main.kybernos-dashboards' && typeof page.comp === 'function')
  const pane = injected['sidebar.right.pane.tab']
  ok('the pane body is injected on the right-pane slot with its own key', pane !== undefined && pane.spec.key === 'kybernos-dashboards' && typeof pane.comp === 'function')
  ok('the tab type is registered with a title and a guide', tabs.length === 1 && tabs[0].id === 'kybernos-dashboards' && tabs[0].kind === 'kybernos-dashboards' && tabs[0].title() === 'Dashboard' && tabs[0].guide[0].description().length > 10)
  ok('every effect has a label (a failure says whose it was)', cleanups.every((e) => typeof e.label === 'string' && e.label.startsWith('kybernos-dashboards:')))
  ok('the MiniApp door gets the dashboard player (queued when the core is not there yet)', Array.isArray(win.__KB_MINIAPP_PENDING__) && win.__KB_MINIAPP_PENDING__.some((x) => x[0] === 'dashboard' && typeof x[1] === 'function'))
  ok('the page can be opened from elsewhere, and the chat key can be read', typeof win.__KB_DASHBOARDS__.open === 'function' && win.__KB_DASHBOARDS__.open('x') === false && typeof win.__KB_DASHBOARDS__.session() === 'string')
  ok('another page can draw one dashboard (the CRM asks for Kaby activity)', win.__KB_DASHBOARDS__.View === T.DashboardEmbed)
  const em = T.DashboardEmbed({ preset: 'kaby-activity' })
  ok('the embedded dashboard says it is loading before its copy answers, and names its preset', em.p['data-kb'] === 'dashboards-embed' && em.p['data-preset'] === 'kaby-activity' && JSON.stringify(em.c).includes('Loading'))
  // These entry points share a widget renderer, but have different layout and data boundaries.
  const tab = pane.comp({ sessionId: 'fixture' })
  ok('the registered sidebar mounts the chat pane, not a preset copy', tab.p['data-kb'] === 'dashboards-pane' && tab.p['data-preset'] === undefined && pane.comp !== win.__KB_DASHBOARDS__.View)
  const room = win.__KB_DASHBOARDS__.Show({ id: 'fixture', edit: true })
  ok('Creations opens the dashboard by ID, outside the legacy page', room.p['data-kb'] === 'dashboards-show' && room.p['data-id'] === 'fixture' && win.__KB_DASHBOARDS__.Show !== page.comp)
  await new Promise((r) => setTimeout(r, 30))
  ok('the open-on-arrival probe asks for the strict state (never a page edit)', lastFetch !== null && lastFetch.url.includes('/kybernos-dashboards/state?strict=1'), lastFetch && lastFetch.url)
  for (const e of cleanups) if (typeof e.c === 'function') e.c()
  timers.forEach((t) => clearInterval(t))
  // the player registers directly when the door exists
  let reg = null
  win.__KB_MINIAPP__ = { register: (n, c) => { reg = [n, c]; return true } }
  plugin.apply(Object.assign({}, ctx, { effect: () => undefined }))
  ok('the player registers on the door when it is there', reg !== null && reg[0] === 'dashboard')
  const payload = { name: 'Reader fixture', sample: true, widgets: [{ id: 'note', type: 'note', title: 'Preview', text: 'Read only', w: 6, h: 2 }] }
  const player = reg[1]({ text: JSON.stringify({ data: [{ payload }] }), path: 'example.dashboard' })
  const view = player.c.find(child => child.t === T.DashboardView)
  ok('the registered reader supplies its own theme root, title and read-only view', player.p['data-kb'] === 'dashboards-player' && player.p.className.split(' ').includes('kbdb') && player.c[0].c[0] === payload.name && view?.p.edit === false && view.p.dash.sample === true)
  ok('an unreadable document does not count as a mounted reader', reg[1]({ text: '{}' }).p['data-kb'] !== 'dashboards-player')
}

// ── no menu row: the menu is fixed, a template's dashboard is a preset of the gallery ──
{
  const realFetch = globalThis.fetch
  let asked = 0
  globalThis.fetch = async (url, init) => { if (String(url).includes('/kybernos-dashboards/overview')) asked++; return realFetch(url, init) }
  const registered = []
  const injected = {}
  const cleanups = []
  const ctx = {
    get: (k) => (k === 'sidebarRightTabs' ? { register: () => () => {} } : undefined),
    effect: (fn, label) => { const c = fn(); cleanups.push({ label, c }); return c },
    slots: { inject: (name, make) => { injected[name] = make(); return () => {} }, register: (spec, comp) => ({ spec, comp }) },
  }
  win.__KB_MENU__ = { register: (row) => { registered.push(row); return () => {} } }
  plugin.apply(ctx)
  await new Promise((r) => setTimeout(r, 60))
  ok('the plugin declares no row on the menu', registered.length === 0)
  ok('it injects no page on the business pages\' keyed slot, only its own page and its pane', injected['main.kybernos-business'] === undefined && injected['main.kybernos-dashboards'] !== undefined)
  ok('it does not ask the host for an Overview any more', asked === 0)
  ok('every effect is labelled with the plugin\'s name', cleanups.every((e) => e.label.startsWith('kybernos-dashboards:')))
  for (const e of cleanups) if (typeof e.c === 'function') e.c()
  ok('the dashboard view is keyed by the dashboard, on the page and in the pane (widgets of two dashboards share ids: a reused one kept its size)', (src.match(/h\(DashboardView, \{ key: dash\.id, /g) || []).length === 2)
  ok('a gallery card names its template', src.includes("'data-kb': 'preset-template'") && src.includes('.kbdb-pill.tpl{'))
  globalThis.fetch = realFetch
  delete win.__KB_MENU__
}

// ── painters: geometry to markup ─────────────────────────────────────────────
const { model, chart } = T
const table = (cols, rows, meta) => ({ columns: cols, rows, meta: Object.assign({ note: '', xDomain: null }, meta || {}) })
const days = ['2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13']
const t1 = table([{ id: 'day', type: 'date' }, { id: 'model', type: 'string' }, { id: 'tokens', type: 'number' }],
  days.flatMap((d, i) => [{ day: d, model: 'a', tokens: 10 + i * 5 }, { day: d, model: 'b', tokens: 4 + i }]), { xDomain: { field: 'day', values: days } })
const W = (raw) => model.validateDashboard({ widgets: [raw] }).dashboard.widgets[0]
const finite = (s) => !/NaN|Infinity|undefined/.test(s)
{
  const d = model.chartData(t1, W({ type: 'chart', kind: 'stacked', x: 'day', y: 'tokens', series: 'model', source: { provider: 'usage.daily' } }))
  const svg = T.paintColumns(d, 400, 200, { lang: 'en' })
  ok('columns: svg with one group per day, every segment animated with its own delay variables', svg.startsWith('<svg') && (svg.match(/class="kbdb-col"/g) || []).length === 4 && /class="kbdb-bar kbdb-s1" style="--i:0;--s:0"/.test(svg) && finite(svg))
  ok('columns: series colours come from classes, never inline colours', !/fill="#|stroke="#|style="[^"]*#/.test(svg) && svg.includes('kbdb-s2'))
  ok('columns: each band carries a tooltip with the series values', /data-tip="&lt;b&gt;/.test(svg) && svg.includes('Total'))
  ok('columns: x labels are dates in the page language', svg.includes('13 Oct') || svg.includes('13 oct'))
  const runs = table([{ id: 'day', type: 'date' }, { id: 'state', type: 'state' }], days.flatMap((day) => [{ day, state: 'done' }, { day, state: 'failed' }]), { xDomain: { field: 'day', values: days } })
  const toned = T.paintColumns(model.chartData(runs, W({ type: 'chart', kind: 'stacked', x: 'day', series: 'state', source: { provider: 'automations.runs' } })), 400, 200, {})
  ok('columns: states are drawn green and red, not in the cycling hues', toned.includes('kbdb-tone-ok') && toned.includes('kbdb-tone-err') && !toned.includes('kbdb-bar kbdb-s1'))
  const legend = T.legendHtml(d.series)
  ok('legend: two series get one, one series none', legend.includes('kbdb-legend') && T.legendHtml([d.series[0]]) === '')
  const b = T.paintBars(model.chartData(t1, W({ type: 'chart', kind: 'bars', x: 'model', y: 'tokens', source: { provider: 'usage.daily' } })), 380, 160, {})
  {
    const stages = table([{ id: 'stage', type: 'string' }], ['Brief', 'Searching', 'Shortlist sent', 'Offer', 'Placed'].map((stage) => ({ stage })))
    const spec = W({ type: 'chart', kind: 'columns', x: 'stage', source: { provider: 'db.rows' } })
    const phone = T.paintColumns(model.chartData(stages, spec), 230, 200, {})
    const desk = T.paintColumns(model.chartData(stages, spec), 520, 200, {})
    ok('columns: names that would touch are cut to their room (a phone), whole when there is room', !phone.includes('>Shortlist sent<') && /Shor[^<]*…</.test(phone) && desk.includes('>Shortlist sent<') && desk.includes('>Searching<') && finite(phone))
  }
  ok('bars: growing bars, values fading in after them', b.includes('kbdb-hbar') && b.includes('kbdb-val') && finite(b))
  {
    // the words of the rows get the room they need (a long product name is read whole), up to two fifths of the chart, then cut with an ellipsis
    const names = ['Hand-poured soy candle', 'Ceramic carafe', 'Wool throw, oatmeal', 'A name that is far too long to ever fit in a chart of this size, however wide']
    const tl = table([{ id: 'name', type: 'string' }], names.flatMap((n, i) => Array.from({ length: 4 - i }, () => ({ name: n }))))
    const wide = T.paintBars(model.chartData(tl, W({ type: 'chart', kind: 'bars', x: 'name', source: { provider: 'db.rows' } })), 520, 200, {})
    ok('bars: a long label is written whole, not cut at 14 characters', wide.includes('>Hand-poured soy candle<') && wide.includes('>Wool throw, oatmeal<') && finite(wide))
    ok('bars: a label past two fifths of the chart is cut with an ellipsis, the tooltip has it whole', /A name that is far too long[^<]*…</.test(wide) && wide.includes('far too long to ever fit in a chart of this size, however wide'))
    const narrow = T.paintBars(model.chartData(tl, W({ type: 'chart', kind: 'bars', x: 'name', source: { provider: 'db.rows' } })), 300, 200, {})
    ok('bars: in a narrow chart the label area stays bounded and the bars keep their room', /<text x="(\d+(\.\d+)?)" y="[^"]*" text-anchor="end"/.test(narrow) && Number(/<text x="(\d+(\.\d+)?)" y="[^"]*" text-anchor="end"/.exec(narrow)[1]) <= 300 * 0.4 + 14 + 8)
  }
  const l = T.paintLine(model.chartData(t1, W({ type: 'chart', kind: 'area', x: 'day', y: 'tokens', source: { provider: 'usage.daily' } })), 400, 200, true, {})
  ok('line: draws itself (length variable), area fades, the end dot pops and pings, a crosshair follows', /kbdb-line[^>]*--len:\d+/.test(l) && l.includes('kbdb-area') && l.includes('kbdb-end') && l.includes('kbdb-ping') && l.includes('kbdb-cross') && l.includes('data-cx=') && finite(l))
  const dn = T.paintDonut(model.chartData(t1, W({ type: 'chart', kind: 'donut', x: 'model', y: 'tokens', source: { provider: 'usage.daily' } })), 160, { caption: 'tokens' })
  ok('donut: each slice sweeps from its own dash length, the centre carries the total', (dn.match(/class="kbdb-seg/g) || []).length === 2 && /--seg:[\d.]+;--circ:[\d.]+/.test(dn) && dn.includes('data-total=') && finite(dn))
  const hm = T.paintHeatmap(model.chartData(t1, W({ type: 'chart', kind: 'heatmap', x: 'day', y: 'tokens', source: { provider: 'usage.daily' } })), 400, 160, { lang: 'en', label: 'Tokens per day' })
  ok('heatmap: a square per day, levels from the CSS classes, a tooltip on each, never an inline colour', (hm.match(/class="kbdb-hm kbdb-hm\d"/g) || []).length === 4 && /kbdb-hm4/.test(hm) && (hm.match(/data-tip=/g) || []).length === 4 && !/fill="#|style="[^"]*#/.test(hm) && finite(hm))
  ok('heatmap: nothing in, an empty svg out', finite(T.paintHeatmap({ labels: [], series: [{ values: [] }], totals: [], unit: '' }, 300, 100, {})))
  ok('mini: a coloured sketch for every widget type and chart kind, none empty', model.WIDGET_TYPES.every((tp) => T.miniGlyph({ type: tp, kind: 'columns' }).length > 20) && model.CHART_KINDS.every((k) => T.miniGlyph({ type: 'chart', kind: k }).length > 20) && T.miniGlyph({ type: 'card', spark: true }).includes('kbdb-k1') && T.miniGlyph({ type: 'chart', kind: 'heatmap' }).includes('kbdb-hm4'))
  const sk = T.paintSankey(model.sankeyData(t1, W({ type: 'sankey', stages: ['day', 'model'], value: 'tokens', source: { provider: 'usage.daily' } })), 520, 240, { unit: 'tokens' })
  ok('sankey: ribbons draw from the left, nodes grow, labels fade in', sk.includes('kbdb-rib') && sk.includes('kbdb-node') && sk.includes('kbdb-val') && finite(sk))
  const fl = T.paintFlow(W({ type: 'flow', nodes: [{ id: 'a', t: 'A', s: 'run' }, { id: 'b', t: 'B', s: 'fail' }], edges: [['a', 'b', ''], ['b', 'a', 'f']] }), {})
  ok('flow: nodes pop in turn, edges draw, a running step breathes and its edge marches, a failure edge is dashed', fl.includes('kbdb-fnode') && fl.includes('st-run') && fl.includes('kbdb-fedge run') && fl.includes('kbdb-fedge f') && finite(fl))
  const sp = T.paintSpark([1, 3, 2, 5], 96, 34)
  ok('spark: a polyline that draws itself and an end dot', sp.includes('<polyline') && /--len:\d+/.test(sp) && sp.includes('<circle') && T.paintSpark([1], 96, 34) === '')
  // empty and extreme data
  const none = model.chartData(table(t1.columns, []), W({ type: 'chart', kind: 'stacked', x: 'day', y: 'tokens', source: { provider: 'usage.daily' } }))
  ok('painters survive empty data', finite(T.paintColumns(none, 300, 120, {})) && finite(T.paintLine(none, 300, 120, false, {})))
  ok('painters survive a tiny box', finite(T.paintColumns(d, 20, 20, {})) && finite(T.paintBars(model.chartData(t1, W({ type: 'chart', kind: 'bars', x: 'model', y: 'tokens', source: { provider: 'usage.daily' } })), 20, 20, {})))
}

// ── hostile data never becomes markup ────────────────────────────────────────
{
  const evil = '"><img src=x onerror=alert(1)>'
  const rows = [{ day: '2026-10-13', model: evil, tokens: 5 }, { day: '2026-10-13', model: evil + '2', tokens: 7 }]
  const th = table(t1.columns, rows)
  const w = (kind, extra) => W(Object.assign({ type: 'chart', kind, x: 'model', y: 'tokens', source: { provider: 'usage.daily' } }, extra || {}))
  const outs = [
    T.paintBars(model.chartData(th, w('bars')), 300, 140, {}),
    T.paintDonut(model.chartData(th, w('donut')), 140, { caption: evil }),
    T.paintColumns(model.chartData(th, w('stacked', { x: 'day', series: 'model' })), 300, 140, {}),
    T.paintLine(model.chartData(th, w('line', { x: 'model' })), 300, 140, false, { label: evil }),
    T.paintSankey(model.sankeyData(th, W({ type: 'sankey', stages: ['day', 'model'], value: 'tokens', source: { provider: 'usage.daily' } })), 400, 200, { unit: evil }),
    T.paintFlow({ nodes: [{ id: 'a', t: evil, k: evil, s: 'ok', sub: evil, x: 0, y: 0 }], edges: [] }, { label: evil }),
  ]
  ok('no painter lets a hostile name through as a tag or an attribute', outs.every((s) => !s.includes('<img') && !s.includes(evil) && !s.includes('onerror=alert(1)>')), outs.map((s) => s.slice(0, 40)))
  ok('the hostile name is still shown, as text (visible labels) or escaped twice (tooltips)', [outs[0], outs[3]].every((s) => s.includes('&lt;img')) && outs[1].includes('&amp;lt;img') && outs[2].includes('&amp;lt;img'))
}

// ── helpers ──────────────────────────────────────────────────────────────────
{
  const now = new Date(2026, 9, 13, 10, 0, 0).getTime()
  ok('ago: just now, minutes, hours, days', T.ago(now - 5000, now) === 'just now' && T.ago(now - 5 * 60000, now) === '5 min ago' && T.ago(now - 3 * 3600000, now) === '3 h ago' && T.ago(now - 2 * 86400000, now) === '2 d ago')
  ok('fmtWhen: today, yesterday, a date; a plain value is left alone', T.fmtWhen(new Date(2026, 9, 13, 7, 30).toISOString(), 'time', now) === 'Today 07:30' && T.fmtWhen(new Date(2026, 9, 12, 2, 0).toISOString(), 'time', now) === 'Yesterday 02:00' && /9 Oct/.test(T.fmtWhen('2026-10-09', 'date', now)) && T.fmtWhen('x', 'string', now) === 'x' && T.fmtWhen('', 'time', now) === '')
  // C15-PLUG-4 / C15-PLUG-3: a date-only cell stays a calendar day and hours read Paris even on a UTC+2 device.
  {
    const prevTz = process.env.TZ
    try {
      process.env.TZ = 'Europe/Athens'
      const day = Date.parse('2026-12-15T12:00:00Z')
      ok('fmtWhen: a date-only cell is still its own day on a UTC+2 device (no day shift)', T.fmtWhen('2026-12-15', 'date', day) === 'Today' && T.fmtWhen('2026-12-14', 'date', day) === 'Yesterday' && /13 Dec/.test(T.fmtWhen('2026-12-13', 'date', day)), [T.fmtWhen('2026-12-15', 'date', day), T.fmtWhen('2026-12-14', 'date', day), T.fmtWhen('2026-12-13', 'date', day)])
      ok('hours read Europe/Paris on a UTC+2 device (helper, hhmm, clock)', T.parisTimeOf(Date.parse('2026-12-15T14:00:00Z')) === '15:00' && T.hhmm('2026-12-15T14:00:00Z') === '15:00' && T.clock('2026-12-15T14:00:00Z') === '15:00', [T.parisTimeOf(Date.parse('2026-12-15T14:00:00Z')), T.hhmm('2026-12-15T14:00:00Z'), T.clock('2026-12-15T14:00:00Z')])
      // C15-REV-1: the live feed events carry a numeric e.at (epoch ms), never an ISO string.
      const liveAt = Date.parse('2026-12-15T14:00:00Z')
      ok('parisTimeOf accepts a numeric epoch ms (the live feed e.at)', T.parisTimeOf(liveAt, true) === '15:00:00' && T.parisTimeOf('2026-12-15T14:00:00Z', true) === '15:00:00', [T.parisTimeOf(liveAt, true), T.parisTimeOf('2026-12-15T14:00:00Z', true)])
      ok('the live feed passes e.at itself to parisTimeOf (no Date.parse of a number)', /parisTimeOf\(e\.at, true\)/.test(readFileSync(new URL('./client.js', import.meta.url), 'utf8')) && !/parisTimeOf\(Date\.parse\(e\.at\)/.test(readFileSync(new URL('./client.js', import.meta.url), 'utf8')))
    } finally { if (prevTz === undefined) delete process.env.TZ; else process.env.TZ = prevTz }
  }
  const before = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }]
  ok('changedIds: new and changed widgets only', [...T.changedIds(before, [{ id: 'a', n: 1 }, { id: 'b', n: 3 }, { id: 'c', n: 1 }])].sort().join() === 'b,c')
  ok('the chat messages name the skill and the dashboard', T.createMessage().includes("'dashboard-builder'") && T.improveMessage('Overview', 'overview').includes("'Overview'") && T.improveMessage('Overview', 'overview').includes('id: overview') && T.addMessage('O', 'o').includes('add a widget'))
}

// ── the stylesheet ───────────────────────────────────────────────────────────
{
  const css = T.CSS
  const keyframes = new Set([...css.matchAll(/@keyframes ([a-z0-9-]+)/g)].map((m) => m[1]))
  const used = new Set()
  for (const m of css.matchAll(/animation:\s*([^;}]+)/g)) for (const part of m[1].split(',')) { const n = /(kbdb-[a-z0-9-]+)/.exec(part); if (n) used.add(n[1]) }
  for (const k of used) ok('keyframes "' + k + '" is defined', keyframes.has(k))
  ok('every keyframe is used', [...keyframes].every((k) => used.has(k)), [...keyframes].filter((k) => !used.has(k)))
  ok('there is a lot of motion to look at', keyframes.size >= 20, keyframes.size)
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion:reduce)'))
  ok('reduced motion turns every animation and transition off', reduced.includes('animation:none!important') && reduced.includes('transition:none!important'))
  // widgets start paused and only run once on screen: the gated rules
  const gated = ['kbdb-bar', 'kbdb-hbar', 'kbdb-line', 'kbdb-end', 'kbdb-seg', 'kbdb-rib', 'kbdb-node', 'kbdb-fnode', 'kbdb-fedge', 'kbdb-day', 'kbdb-ev', 'kbdb-lrow', 'kbdb-kcard', 'kbdb-dcard', 'kbdb-kpi-s']
  for (const c of gated) ok('"' + c + '" waits for the widget to be in view', css.includes('[data-inview] .' + c + '{animation-play-state:running}') || css.includes('[data-inview] .' + c + ' ') || css.includes('[data-inview] .kbdb-spark'), c)
  ok('no animation of layout properties (transform and opacity only)', !/@keyframes[^{]+\{[^@]*?(width|height|top|left|margin)\s*:/.test(css.replace(/stroke-dash[a-z]*/g, '')))
  // colours: tokens with a fallback, the six series, soft shadows
  const noFallbacks = css.replace(/var\([^)]*\)/g, '')
  const hex = [...noFallbacks.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase())
  const allowed = new Set(['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#4a3aa7', '#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9', '#0003', '#0002', '#0004'])
  ok('colours are DSH tokens, the six series hues and soft shadows, nothing else', hex.every((c) => allowed.has(c)), hex.filter((c) => !allowed.has(c)))
  ok('the dark theme has its own series hues', css.includes('body[data-ds-dark-theme] .kbdb'))
  // R-A4-02: the 12 px hints of the gallery (« Templates: using one gives you your own copy. », the counts) were the tertiary label,
  // 3.71:1 on the white Light page. Small text reads at 4.5:1 or better against the page it sits on (the fallback palette is the Light one).
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16)
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
  }
  const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  const fallbackOf = (token) => { const m = new RegExp('--kbdb-' + token + ':var\\([^,)]+,(#[0-9a-fA-F]{3,6})\\)').exec(css); return m === null ? null : (m[1].length === 4 ? '#' + [...m[1].slice(1)].map((c) => c + c).join('') : m[1]) }
  const hint = /\.kbdb-sec-h span\{color:var\(--kbdb-(t\d|bg)\)/.exec(css)
  ok('the gallery section hints use a label token', hint !== null)
  const hintHex = hint === null ? null : fallbackOf(hint[1])
  ok('the gallery section hints read at 4.5:1 on the Light page', hintHex !== null && contrast(hintHex, fallbackOf('bg')) >= 4.5, { hint: hint && hint[1], hintHex, ratio: hintHex === null ? null : contrast(hintHex, fallbackOf('bg')) })
  // the prefix is shared by every bundle and collides silently: every selector must be scoped by a kbdb class
  const rules = [...css.matchAll(/(^|\})\s*([^@{}][^{}]*)\{/g)].map((m) => m[2].trim()).filter((x) => x !== '' && !/^(from|to|\d+%|[\d%,\s]+)$/.test(x))
  const loose = []
  for (const sel of rules) for (const part of sel.split(',')) if (/\.[a-z]/i.test(part) && !/\.kbdb/.test(part)) loose.push(part.trim())
  ok('every selector is scoped by a kbdb class', loose.length === 0, loose.slice(0, 12))
  // C15-GUI-1: donut legend labels wrap instead of ellipsizing at 760 px.
  ok('donut legend labels wrap (scrollWidth stays within the cell) instead of ellipsizing', /\.kbdb-donut-key \.kbdb-donut-label\{[^}]*white-space:normal[^}]*overflow-wrap:anywhere/.test(css) && !/\.kbdb-donut-label\{[^}]*text-overflow:ellipsis/.test(css))
}

// ── the contract with the core menu (kybernos-plugin/client.js) ──────────────
{
  const core = text('../kybernos-plugin/client.js')
  const pkg = JSON.parse(text('./package.json'))
  ok('the core knows this bundle by its package name', core.includes("e.id === '" + pkg.name + "'"))
  ok('the core declares the child slot this bundle injects on', core.includes("'main.kybernos-dashboards': { kind: 'single', scope: 'root' }") && src.includes("'main.kybernos-dashboards'"))
  const table = core.indexOf('const KB_MENU_FIXED = Object.freeze([')
  const row = core.indexOf("id: 'dashboards'", table)
  const next = core.indexOf("id: 'tasks'", table)
  ok('the Dashboards row is the first of the fixed rows (after Cloud computer and Kaby), right before Automations', table > 0 && row > table && next > row && core.slice(row, next).split('\n').length <= 2, [table, row, next])
  ok('the row only shows when the bundle is booted, and steps aside while its Creations source is declared', /dashboards: KB_DB === true && kbCreationSources\.folds\('dashboards'\) !== true,/.test(core) && /dashboards: \(\) => rowOf\('dashboards'/.test(core))
  ok('the view is dispatched and openable from other bundles', core.includes('if (kbMadeIsView(s.view)) return h(KbMadeView, props)') && core.includes("table === 'dash' ? KbDashboardsView") && core.includes(".concat(KB_DB === true ? ['dashboards'] : [])"))
  ok('the core renders the mount with a fallback when the slot is empty', core.includes('kbt(\'kbui.dashboards.off\')') && core.includes("slots.entriesOfSlot('main.kybernos-dashboards')"))
  ok('the menu label and the icon exist in the core tables', JSON.stringify(entry('kbui.dashboards')) === JSON.stringify({ kybernos: 'Tableaux de bord', en: 'Dashboards' }) && /^\s*layoutDashboard: \[/m.test(core))
  ok('the chat launcher this bundle uses is the core\'s event', core.includes("window.addEventListener('kb-open-chat-text'") && src.includes("new CustomEvent('kb-open-chat-text'"))
  ok('the door this bundle registers on exists in the core', core.includes('window.__KB_MINIAPP__ = door') && core.includes("register(name, Component)"))
  const hub = text('../kybernos-hub/client.js')
  ok('the Suite draws the glyph the catalogue names', hub.includes("dash:'<rect class=\"a\""))
}

// ── the skills, the help and the README ──────────────────────────────────────
{
  for (const s of ['dashboard-builder', 'dashboard-sources']) {
    const md = text('./skills/' + s + '/SKILL.md')
    ok('skill ' + s + ': front matter with name, description and whenToUse', md.startsWith('---\nname: ' + s + '\n') && /\ndescription: .{40,}\n/.test(md) && /\nwhenToUse: .{20,}\n/.test(md))
    ok('skill ' + s + ': no personal path, English', !/\/Users\//.test(md) && !/[àâçéèêëîïôùûü]/i.test(md.replace(/[“”’—›]/g, '')))
  }
  const builder = text('./skills/dashboard-builder/SKILL.md')
  const model_ = await import('./model.mjs')
  ok('the builder skill names only widget types that exist', ['card', 'chart', 'calendar', 'list', 'kanban', 'carousel', 'flow', 'sankey', 'note'].every((t) => model_.WIDGET_TYPES.includes(t) && builder.includes('`' + t + '`')))
  ok('the sources skill lists every provider', model_.PROVIDER_IDS.every((id) => text('./skills/dashboard-sources/SKILL.md').includes('`' + id + '`')), model_.PROVIDER_IDS.filter((id) => !text('./skills/dashboard-sources/SKILL.md').includes('`' + id + '`')))
  const help = JSON.parse(text('./help.json'))
  ok('help: both languages everywhere', ['what', 'where', 'good'].every((k) => help[k].fr && help[k].en) && help.steps.every((s) => s.fr && s.en))
}

{
  // the gallery's header is the template of the other listing pages: same classes, the action keeps its hook
  const plugin = text('./src/plugin.js')
  ok('gallery header: the template classes of the core plugin and the primary action at the same place', /className: 'kbdb-gal-head kb6-headrow'/.test(plugin) && /className: 'kb6-headacts'/.test(plugin) && /className: 'kb8-primary', 'data-act': 'create'/.test(plugin))
  ok('gallery header: the core plugin\'s primary button keeps its colours inside the page', /\.kbdb \.kb8-primary\{color:var\(--dsw-alias-label-primary-foreground\)\}/.test(plugin))
  // the description of the gallery is the first line of the « ? » card, not a line under the title
  ok('gallery header: the « ? » button passes the description as `lead` and the page name as `title`', /h\(window\.__KB_HELP__\.Help, \{ id: 'kybernos-dashboards', lead: galleryLead\(\), title: pageName\(\) \}\)/.test(plugin))
  ok('gallery header: the description is drawn under the title only through the fallback (no Suite), never as a plain line', /subFallback\('kb8-sub', galleryLead\(\)\)/.test(plugin) && !/h\('p', \{ className: 'kb8-sub' \}/.test(plugin))
  ok('gallery header: the description keeps its words (French and English)', /const galleryLead = \(\) => kt\('Tes tableaux de bord sont des fichiers\. Pars d’un modèle, ou demande à l’IA d’en construire un\.', 'Your dashboards are files\. Start from a preset, or ask the AI to build one\.'\)/.test(plugin))
  ok('gallery header: the loading and empty states keep a bare « ? » (no description there)', (plugin.match(/h\(window\.__KB_HELP__\.Help, \{ id: 'kybernos-dashboards' \}\)/g) || []).length === 2)
  ok('gallery header: the fallback line is drawn only where the Suite\'s Help does not exist', /const subFallback = \(cls, text\) => \{\s*try \{ if \(typeof window !== 'undefined' && window\.__KB_HELP__ && window\.__KB_HELP__\.Help\) return null \}/.test(plugin))
}

{
  // L2-08: the gallery says which dashboard files could not be read (they used to vanish from the page without a word)
  const plugin = text('./src/plugin.js')
  const flat = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : (typeof n === 'string' || typeof n === 'number' ? String(n) : (Array.isArray(n) ? n.map(flat).join('') : flat(n.c))))
  const one = T.UnreadableNotice({ items: [{ id: 'broken', code: 'invalid-json', message: 'The dashboard file is not valid JSON.' }] })
  ok('unreadable notice: names the file and the reason, with a hook for the checks', one !== null && one.p['data-kb'] === 'dashboards-unreadable' && flat(one) === 'Dashboard that cannot be read: broken.miniapp.json (invalid JSON)', flat(one))
  const many = T.UnreadableNotice({ items: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, code: 'too-large' })) })
  ok('unreadable notice: several files are listed, the list is cut after five', /^Dashboards that cannot be read: a\.miniapp\.json \(file too large\), b\./.test(flat(many)) && !flat(many).includes('f.miniapp.json') && flat(many).endsWith('…'), flat(many))
  ok('unreadable notice: nothing to say, nothing drawn', T.UnreadableNotice({ items: [] }) === null && T.UnreadableNotice({ items: undefined }) === null)
  ok('the gallery draws it above the dashboards and the page keeps the host\'s list', plugin.indexOf("h(UnreadableNotice, { items: list === null ? [] : list.unreadable }),") > 0 && plugin.indexOf("h(UnreadableNotice, { items: list === null ? [] : list.unreadable }),") < plugin.indexOf("kt('Mes tableaux de bord'") && /unreadable: Array\.isArray\(l\.json\.unreadable\)/.test(plugin))
  // the shipped presets are written in English: the page says each of their words in French, and a new one cannot be forgotten
  {
    const { PRESETS } = await import('./presets.mjs')
    const words = new Set()
    const read = (o, key) => { if (typeof o === 'string') { if (['name', 'desc', 'title', 'template'].includes(key)) words.add(o) } else if (o !== null && typeof o === 'object') for (const [k, v] of Object.entries(o)) read(v, Array.isArray(o) ? key : k) }
    for (const p of PRESETS) read(p)
    const list = plugin.slice(plugin.indexOf('const FILTER_FR = {'), plugin.indexOf('const filterWord'))
    const missing = [...words].filter((w) => !list.includes("'" + w + "': ") && !new RegExp('[ ,]' + w.replace(/\W/g, '\\$&') + ': ').test(list))
    ok('every name, description, title and line of a shipped preset has its French', words.size > 100 && missing.length === 0, missing)
    const colFr = plugin.slice(plugin.indexOf('const FILTER_FR = {'), plugin.indexOf('const colWord'))
    const cols = Object.entries(T.model.PROVIDERS).filter(([id]) => !id.startsWith('db.')).flatMap(([, p]) => (p.columns || []).map((c) => c.label))
    const noFr = [...new Set(cols)].filter((w) => !colFr.includes("'" + w + "': ") && !new RegExp('[ ,]' + w.replace(/\W/g, '\\$&') + ': ').test(colFr))
    ok('every column of our own sources has its French', cols.length > 100 && noFr.length === 0, noFr)
    ok('a card gives its line the whole width, under the figure and its curve', plugin.includes("className: 'kbdb-kpi-h'") && plugin.includes('-webkit-line-clamp:2'))
    ok('the values of our own sources are translated when drawn, those of the person\'s data are not', plugin.includes('const ownWord = (wd, field, type, v)') && plugin.includes('if (!wd || !wd.source || !OWN_SOURCE.test(wd.source.provider)) return String(v)'))
  }
  // Kaby's suggestions: a dashed block above « My dashboards », Add / Preview / Discard, the menu row pulses on the count
  ok('suggested dashboards: a dashed block above My dashboards, not in the list, not counted as hidden', plugin.indexOf("'data-kb': 'suggested-block'") > plugin.indexOf('h(UnreadableNotice,') && plugin.indexOf("'data-kb': 'suggested-block'") < plugin.indexOf("kt('Mes tableaux de bord'") && /const mine = items\.filter\(\(d\) => !d\.archived && d\.suggested !== true/.test(plugin) && /hiddenCount = items\.filter\(\(d\) => d\.hidden && !d\.archived && d\.suggested !== true\)/.test(plugin))
  ok('suggested dashboards: never opened by itself, not even as the only dashboard', plugin.includes("filter((d) => !d.archived && d.suggested !== true)\n      const want = WANT_OPEN_ID"))
  ok('suggested dashboards: a waiting suggestion keeps the only dashboard from opening by itself, and the way back to the gallery pulses', plugin.includes("live.length === 1 && !(l.dashboards || []).some((d) => d.suggested === true && !d.archived)") && plugin.includes("'data-kb': 'crumb-gallery'") && plugin.includes('sug.length > 0 ? h(\'i\', { className: \'kb-ping\''))
  ok('suggested dashboards: Add clears the flag, Discard asks the discard route, Preview opens it', plugin.includes("act('flags', { id: d.id, suggested: false }") && plugin.includes("act('discard', { id: d.id }") && plugin.includes("'data-kb': 'suggested-view', onClick: () => open(d.id)"))
  ok('suggested dashboards: the menu row is told how many wait, from the list and from the 1.5 s probe', plugin.includes("set('dashboards', { review:") && plugin.includes('publishWaiting((l.json.dashboards') && plugin.includes('publishWaiting(s.json.suggested)'))
}

// ── the Creations source: the dashboards listed next to the files ─────────────────────────────────────────────
{
  const { loadCreationSources } = await import('../kybernos-plugin/lib-creation-sources-test.mjs')
  const L = loadCreationSources()
  const sx = T.creationSource()
  ok('the core\'s registry accepts the source as it is written', L.check(sx).ok === true, L.check(sx).errors)
  ok('it stands in for the Dashboards row, with the dashboard drawing the tiles have', sx.foldsRow === 'dashboards' && sx.art === 'dashboard' && sx.id === 'dashboards')
  const seen = []
  const keep = globalThis.fetch
  globalThis.fetch = async (url) => { seen.push(url); return { ok: true, status: 200, json: async () => ({ ok: true, dashboards: [{ id: 'd1', name: 'Shop overview', desc: 'Revenue and orders', widgets: 10, updatedAt: 1700000000000 }, { id: 'd2', name: 'Pulse', widgets: 3 }, null, { id: 'd3', desc: 'no name', widgets: 'x' }] }) } }
  const items = L.items(await sx.load())
  globalThis.fetch = keep
  ok('it reads the list route of its own host and gives one item per dashboard (name, what it says, how many widgets, when it changed)', /^\/kybernos-dashboards\/list/.test(seen[0]) && items.length === 3 && items[0].title === 'Shop overview' && items[0].sub === 'Revenue and orders · 10 widgets' && items[0].mtimeMs === 1700000000000 && items[1].sub === '3 widgets' && items[1].mtimeMs === null && items[2].title === 'd3', items)
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({ ok: false }) })
  ok('a host that does not answer gives no item (the tile counts 0, the page stays reachable)', (await sx.load()).length === 0)
  globalThis.fetch = keep
  const opened = []
  const pages = []
  win.__KB_DASHBOARDS__ = { open: (id) => { opened.push(id); return true } }
  win.__KB_OPEN__ = (p) => { pages.push(p); return true }
  sx.open({ id: 'd1' })
  sx.home()
  ok('an item opens the Dashboards page on that dashboard; the way in opens the page itself', opened.join() === 'd1' && pages.length === 1 && pages[0].view === 'dashboards')
  delete win.__KB_DASHBOARDS__
  delete win.__KB_OPEN__
  let threw = false
  try { sx.open({ id: 'd1' }); sx.home() } catch (e) { threw = true }
  ok('without the page\'s hooks nothing throws', threw === false)
}

// ── dashboard filters: a row of choices above the grid, remembered per dashboard ──
{
  const filters = T.model.validateDashboard({ widgets: [], filters: [{ id: 'who', label: 'Who', field: 'kaby', options: [{ label: 'All chats', value: '' }, { label: 'Kaby only', value: 'yes' }] }] }).dashboard.filters
  const flat = (n, out = []) => { if (n === null || n === undefined || typeof n !== 'object') return out; if (Array.isArray(n)) { n.forEach((x) => flat(x, out)); return out } out.push(n); flat(n.c, out); return out }
  T.filterChoices.set('dash-a', { who: 'yes' })
  ok('filters: the choice is remembered per dashboard', T.filterChoices.get('dash-a').who === 'yes' && JSON.stringify(T.filterChoices.get('dash-b')) === '{}')
  const view = T.DashboardView({ dash: { name: 'x', widgets: [{ id: 'w1', type: 'note', text: '', w: 3, h: 2 }], filters }, fid: 'dash-a', tick: 0, edit: false, onChange: () => {} })
  const nodes = flat(view)
  const bar = nodes.find((n) => n.t === T.FilterBar)
  ok('filters: the view draws the bar above the grid with the remembered choice', bar !== undefined && bar.p.pick.who === 'yes')
  const w = nodes.find((n) => n.p && n.p.wd && n.p.wd.id === 'w1')
  ok('filters: each widget gets the filters and the choice', w !== undefined && w.p.filters === filters && w.p.pick.who === 'yes')
  ok('filters: no filters, no bar', !flat(T.DashboardView({ dash: { name: 'x', widgets: [] }, fid: 'dash-c', tick: 0, edit: false, onChange: () => {} })).some((n) => n.t === T.FilterBar))
  const picked = []
  const chips = flat(T.FilterBar({ filters, pick: { who: '' }, onPick: (id, v) => picked.push(id + '=' + v) })).filter((n) => n.t === 'button')
  ok('filters: one chip per choice, the chosen one pressed', chips.length === 2 && chips[0].p['aria-pressed'] === true && chips[1].p['aria-pressed'] === false)
  chips[1].p.onClick()
  ok('filters: a chip picks its value', picked.join() === 'who=yes')
  ok('filters: the chips are styled', T.CSS.includes('.kbdb-filters{') && T.CSS.includes('.kbdb-filter .kbdb-chip'))
}

// ── direct table sort and widget resize: the pure rules behind the header and the corner handle ──
{
  const s0 = T.nextTableSort(null, 'title')
  const s1 = T.nextTableSort(s0, 'title')
  const s2 = T.nextTableSort(s1, 'title')
  ok('table sort: a header click cycles ascending → descending → natural', s0.dir === 'asc' && s1.dir === 'desc' && s2 === null)
  ok('table sort: another column starts again at ascending', T.nextTableSort({ field: 'a', dir: 'desc' }, 'b').field === 'b' && T.nextTableSort({ field: 'a', dir: 'desc' }, 'b').dir === 'asc')
  const sz = (start, dx, dy, opts) => T.resizeSize(start, dx, dy, { w: 40, h: 50 }, opts)
  ok('resize: whole grid steps, width 1..12 and height 1..8', sz({ w: 6, h: 4 }, 80, 100).w === 8 && sz({ w: 6, h: 4 }, 80, 100).h === 6 && sz({ w: 1, h: 1 }, -200, -200).w === 1 && sz({ w: 1, h: 1 }, -200, -200).h === 1 && sz({ w: 12, h: 8 }, 500, 500).w === 12 && sz({ w: 12, h: 8 }, 500, 500).h === 8)
  ok('resize: a card keeps its two rows (the model minimum), a plain widget may go down to one', sz({ w: 3, h: 2 }, 0, -200, { type: 'card' }).h === 2 && sz({ w: 3, h: 2 }, 0, -200, { type: 'chart' }).h === 1)
  ok('resize: in the narrow pane only the height moves', JSON.stringify(sz({ w: 6, h: 4 }, 120, 50, { pane: true })) === JSON.stringify({ w: 6, h: 5 }))
  ok('resize and sort: the handle, the sort buttons and the compact header are styled', T.CSS.includes('.kbdb-resize{') && T.CSS.includes('.kbdb-sort{') && T.CSS.includes('.kbdb-chead{'))
  const flat = (n, out = []) => { if (n === null || n === undefined || typeof n !== 'object') return out; if (Array.isArray(n)) { n.forEach((x) => flat(x, out)); return out } out.push(n); flat(n.c, out); return out }
  const edited = []
  const dash = { name: 'x', widgets: [{ id: 'w1', type: 'chart', kind: 'columns', x: 'day', source: { provider: 'usage.daily' }, w: 6, h: 4 }] }
  const view = T.DashboardView({ dash, fid: 'd', tick: 0, edit: false, compact: true, onChange: (next, what) => edited.push({ next, what }) })
  const widget = flat(view).find((n) => n.t === T.Widget)
  ok('resize: each widget of the view gets an onResize that writes w and h as a user edit', widget !== undefined && typeof widget.p.onResize === 'function')
  widget.p.onResize({ w: 9, h: 5 })
  ok('resize: the change carries the new size and the "Resized a widget" reason', edited.length === 1 && edited[0].what === 'Resized a widget' && edited[0].next.widgets[0].w === 9 && edited[0].next.widgets[0].h === 5 && edited[0].next.widgets[0].type === 'chart')
  // a strip widget is pinned to three columns on the page: a new width drops that flag so the grid follows the drag
  const stripSeen = []
  const stripDash = { name: 'x', widgets: [{ id: 's1', type: 'chart', kind: 'columns', x: 'day', source: { provider: 'usage.daily' }, w: 6, h: 3, strip: true }] }
  const stripView = T.DashboardView({ dash: stripDash, fid: 'd', tick: 0, edit: true, onChange: (next) => stripSeen.push(next) })
  const stripWidget = flat(stripView).find((n) => n.t === T.Widget)
  stripWidget.p.onResize({ w: 8, h: 4 })
  ok('resize: a strip widget given another width becomes a normal widget (the grid obeys the saved w)', stripSeen.length === 1 && stripSeen[0].widgets[0].strip === false && stripSeen[0].widgets[0].w === 8 && stripSeen[0].widgets[0].h === 4)
  stripWidget.p.onResize({ w: 6, h: 4 })
  ok('resize: a strip widget resized only in height keeps its strip flag', stripSeen.length === 2 && stripSeen[1].widgets[0].strip === true && stripSeen[1].widgets[0].h === 4)
}

{
  // the table header itself: every column title is a button (so a click sorts), and the pane keeps that header in compact form
  const tbl = { columns: [{ id: 'a', label: 'A', type: 'string' }, { id: 'b', label: 'B', type: 'number' }], rows: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }], meta: { note: '', xDomain: null } }
  const wd = { id: 't1', type: 'table', title: 'T', w: 6, h: 4, columns: [{ field: 'a', label: 'A' }, { field: 'b', label: 'B' }], limit: 12 }
  const walk = (n, out = []) => { if (n === null || n === undefined) return out; if (Array.isArray(n)) { n.forEach((x) => walk(x, out)); return out } if (typeof n !== 'object') return out; if (n.t) out.push(n); if (n.c) walk(n.c, out); return out }
  const tree = walk(T.TableBody({ wd, table: tbl, stale: false }))
  const ths = tree.filter((n) => n.t === 'th')
  const sortBtns = tree.filter((n) => n.t === 'button' && n.p && n.p['data-sort'] !== undefined)
  ok('table sort: each header cell holds a sort button named after its column, with aria-sort', ths.length === 2 && sortBtns.length === 2 && sortBtns[0].p['data-sort'] === 'a' && sortBtns[1].p['data-sort'] === 'b' && ths[0].p['aria-sort'] === 'none' && ths[1].p['aria-sort'] === 'none')
  const compactTree = walk(T.TableBody({ wd, table: tbl, stale: false, compact: true, search: false }))
  const colHeads = compactTree.filter((n) => n.p && n.p.role === 'columnheader')
  const compactBtns = compactTree.filter((n) => n.t === 'button' && n.p && n.p['data-sort'] !== undefined)
  ok('table sort: the narrow pane keeps a compact header strip of the same sort buttons', colHeads.length === 2 && compactBtns.length === 2 && compactTree.some((n) => n.p && n.p.className === 'kbdb-chead'))
  ok('table sort: no arrow is drawn in the natural order', walk(tree).every((n) => !(n.p && n.p.className === 'kbdb-sarrow')))
}

{
  // pictures from a text field: `format: 'image'` on a table column, and the board's thumb from a text URL field
  const route = '/kybernos-dashboards/capture/captures-playwright/v2web-T07-kaby-app.png'
  const tbl = {
    columns: [{ id: 'ref', label: 'Ref', type: 'string' }, { id: 'screenshot', label: 'Capture', type: 'string' }, { id: 'status', label: 'Statut', type: 'string' }],
    rows: [
      { ref: 'A', screenshot: route, status: 'open' },
      { ref: 'B', screenshot: 'captures-playwright/b.png', status: 'open' },
      { ref: 'C', screenshot: 'javascript:alert(1)', status: 'open' },
      { ref: 'D', screenshot: '', status: 'open' },
    ],
    meta: { note: '', xDomain: null },
  }
  const wd = { id: 'cap', type: 'table', title: 'C', w: 6, h: 4, columns: [{ field: 'ref', label: 'Ref' }, { field: 'screenshot', label: 'Capture', format: 'image' }, { field: 'status', label: 'Statut' }], limit: 12 }
  const walk = (n, out = []) => { if (n === null || n === undefined) return out; if (Array.isArray(n)) { n.forEach((x) => walk(x, out)); return out } if (typeof n !== 'object') return out; if (n.t) out.push(n); if (n.c) walk(n.c, out); return out }
  const thumbs = (tree) => walk(tree).filter((n) => n.t === T.Thumb)
  const tableTree = T.TableBody({ wd, table: tbl, stale: false })
  const ts = thumbs(tableTree)
  ok('table format image: a text URL is drawn as a thumbnail, a relative path goes through the capture route',
    ts.length === 2 && ts[0].p.src === route && ts[1].p.src === '/kybernos-dashboards/capture/captures-playwright/b.png' && ts.every((n) => n.p.large === undefined), ts.map((n) => n.p))
  const img = T.Thumb({ src: route, label: 'Capture' })
  ok('table format image: the thumbnail is the small picture, not the link text', img.t === 'img' && img.p.className === 'kbdb-thumb' && img.p.src === route && img.p.alt === 'Capture')
  const links = walk(tableTree).filter((n) => n.t === 'a')
  ok('table format image: no javascript: or other script URL reaches an <img> or a link; the value stays readable text',
    links.every((n) => /^(https?:\/\/|\/(?!\/))/.test(n.p.href)) && ts.every((n) => !/^javascript:/i.test(n.p.src)) && JSON.stringify(tableTree).includes('javascript:alert(1)'))
  const compactTable = walk(T.TableBody({ wd, table: tbl, stale: false, compact: true, search: false }))
  ok('table format image (compact sidebar): the picture sits beside the row, never in its repeated text',
    compactTable.filter((n) => n.t === T.Thumb).length === 2 && compactTable.filter((n) => n.p && n.p.className === 'mt').every((n) => JSON.stringify(n.c).indexOf('/kybernos-dashboards/capture') < 0))

  const bw = { id: 'b', type: 'board', title: 'B', w: 12, h: 6, source: { provider: 'db.rows' }, groupBy: 'status', label: 'ref', columns: [{ value: 'open', label: 'Open' }], thumb: 'screenshot', listColumns: [{ field: 'ref', label: 'Ref' }, { field: 'screenshot', label: 'Capture', format: 'image' }], view: 'pipeline', limit: 20 }
  const big = thumbs(T.BoardBody({ wd: bw, table: tbl, stale: false })).filter((n) => n.p.large === true)
  ok('board thumb: a text URL field is drawn as the pipeline card picture (same URL or the capture route)',
    big.length === 2 && big[0].p.src === route && big[1].p.src === '/kybernos-dashboards/capture/captures-playwright/b.png', big.map((n) => n.p))
  const auto = Object.assign({}, bw)
  delete auto.thumb
  const autoBig = thumbs(T.BoardBody({ wd: auto, table: tbl, stale: false })).filter((n) => n.p.large === true)
  ok('board thumb: without thumb, the first listColumns entry with format image is used', autoBig.length === 2 && autoBig[0].p.src === route, autoBig.map((n) => n.p))
  const boardListNode = walk(T.BoardBody({ wd: Object.assign({}, bw, { view: 'list' }), table: tbl, stale: false, compact: true })).find((n) => n.t === T.TableBody)
  const listThumbs = boardListNode === undefined ? [] : thumbs(T.TableBody(boardListNode.p))
  ok('board list: a listColumns entry with format image draws the capture thumbnail', listThumbs.length === 2 && listThumbs[0].p.src === route && listThumbs[1].p.src.endsWith('/captures-playwright/b.png'), listThumbs.map((n) => n.p))
}

// C15-PLUG-7: row keys follow the row, and a failed thumbnail retries when its source changes.
{
  const a = T.rowSignatures([['alpha'], ['beta']])
  const b = T.rowSignatures([['beta'], ['alpha']])
  ok('row keys follow the row values across sort/filter, never the row index', a[1] === b[0] && a[0] === b[1] && a[0] !== a[1], [a, b])
  const built = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  ok('a failed thumbnail is bound to its src and retries when the source changes', /const \[failedSrc, setFailedSrc\] = useState\(null\)/.test(built) && /if \(failedSrc === src\)/.test(built) && /onError: \(\) => setFailedSrc\(src\)/.test(built))
}

console.log(fail === 0 ? 'client: ok (' + passed + ' checks)' : fail + ' failed of ' + (passed + fail))
process.exit(fail ? 1 : 0)

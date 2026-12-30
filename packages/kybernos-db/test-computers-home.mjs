import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

/* Home is a dashboard, never the computer detail. The detail, local included, opens from Computers only and Home resets it.
   Runs the two classic scripts in a tiny DOM so the real render path (rights, cards, tabs, local readings) is exercised. */
const ROOT = new URL('./screens/', import.meta.url)
const JOBS = readFileSync(new URL('computers-jobs.js', ROOT), 'utf8')
const MAIN = readFileSync(new URL('computers.js', ROOT), 'utf8')
const CID = '00000000-0000-4000-8000-000000000001'
const AID = '00000000-0000-4000-8000-000000000033'
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function harness({ lang = 'en', signedIn = false, approvalFailure = false, taskFailure = false } = {}) {
  const nodes = {}, timers = [], calls = [], state = { focused: '' }
  const el = id => ({ id, innerHTML: '', hidden: false, value: '', dataset: {}, focus() { state.focused = id } })
  for (const id of ['side', 'toast', 'dlg', 'pop']) nodes[id] = el(id)
  const main = el('main')
  const html = () => Object.values(nodes).map(n => n.innerHTML || '').join('')
  Object.defineProperty(main, 'innerHTML', {
    get() { return this._h || '' },
    set(v) {
      this._h = String(v)
      if (this._h.includes('id="cc-head"')) {
        for (const id of ['cc-head', 'cc-detail', 'cc-home', 'cc-rows']) nodes[id] = el(id)
        nodes['cc-list'] = { innerHTML: '', hidden: false }
        const m = /id="cc-q"[^>]*value="([^"]*)"/.exec(this._h)
        nodes['cc-q'] = { ...el('cc-q'), value: m ? m[1] : '' }
      } else for (const id of ['cc-head', 'cc-detail', 'cc-home', 'cc-rows', 'cc-list', 'cc-q']) delete nodes[id]
    },
  })
  nodes['main'] = main
  const body = { classList: { remove() {}, toggle() {}, contains: () => false }, dataset: {} }
  const document = {
    documentElement: {}, title: '', hidden: false, body, activeElement: body,
    addEventListener() {}, querySelector() { return null },
  }
  const focusFake = { focus() { state.focused = 'focus' }, setAttribute() {}, tagName: 'H2', dataset: {} }
  const $ = sel => {
    if (sel === '#main') return main
    if (Object.hasOwn(nodes, sel.slice(1))) return nodes[sel.slice(1)]
    let m = /^#(cc-detail) (h2|\[data-a=ccBack\])$/.exec(sel)
    if (m) return nodes[m[1]].innerHTML.includes(m[2] === 'h2' ? '<h2' : 'data-a="ccBack"') ? focusFake : null
    m = /^#cc-rows \[data-a="(.+)"\]$/.exec(sel)
    if (m) return nodes['cc-rows'].innerHTML.includes('data-a="' + m[1].replace(/\\/g, '') + '"') ? focusFake : null
    if (sel === '#cc-rows [data-local]') return nodes['cc-rows'].innerHTML.includes('data-local') ? focusFake : null
    m = /^\[data-a="(.+)"\]$/.exec(sel)
    if (m) return html().includes('data-a="' + m[1].replace(/\\/g, '') + '"') ? focusFake : null
    return null
  }
  let fleet = signedIn
    ? { ok: true, connected: true, page: 1, pageSize: 20, total: 2, canCreate: true, canManagePolicy: false, team: false,
      summary: { total: 2, awake: 1, asleep: 1, repairing: 0, reporting: 1, high: 0 },
      computers: [
        { id: CID, name: 'Draft review', state: 'awake', stats: { at: Date.now(), level: 'ok', cpuPerCore: 0.4, memoryUsedPct: 40, running: 0, waiting: 0, allowed: 4 }, info: { shape: 'standard', diskGb: 10, region: 'par' }, actions: [] },
        { id: CID + 'b', name: 'Office', state: 'asleep', stats: null, info: { lastActive: Date.now() - 40 * 864e5 }, actions: [] },
      ] }
    : { ok: true, connected: false, computers: [], total: 0 }
  const expiry = new Date(Date.now() + 3600e3).toISOString()
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body })
  const fetch = async (url, init = {}) => {
    const u = String(url)
    calls.push({ url: u, method: (init.method || 'GET').toUpperCase() })
    if (u.startsWith('/kybernos/automation-load')) return json(200, { ok: true, level: 'ok', loadPerCpu: 0.2, cpu: { pressure: 8 }, mem: { usedPct: 35, kybernosPct: 20, otherPct: 15 }, inFlight: 0, waiting: 0, allowed: 4, series: {} })
    if (u === '/kybernos/tasks') return json(200, { ok: true, tasks: [] })
    if (u.startsWith('/kybernos-cloud/fleet')) return json(200, fleet)
    if (!signedIn) return json(200, { ok: true, connected: false })
    if (u === '/kybernos-cloud/status') return json(200, { ok: true, connected: true, state: { active_workspace_id: 'demo', workspaces: [{ id: 'demo', personal: true }] } })
    if (u === '/kybernos-cloud/computers') return json(200, { ok: true, connected: true, computers: [{ id: CID, name: 'Draft review', state: 'awake' }] })
    if (u.startsWith('/kybernos-cloud/computers/approvals')) return approvalFailure ? json(503, {}) : json(200, { ok: true, approvals: [{ id: AID, ref: 'draft-review', kind: 'edit', summary: 'Review the draft', state: 'pending', expiresAt: expiry }] })
    if (u.startsWith('/kybernos-cloud/computers/tasks')) return taskFailure ? json(503, {}) : json(200, { ok: true, tasks: [{ ref: 'draft-review', state: 'pending' }] })
    if (u.startsWith('/kybernos-cloud/computers/runs')) return json(200, { ok: true, runs: [{ ref: 'weekly-check', endedAt: new Date().toISOString(), outcome: 'completed' }] })
    return json(404, { ok: false })
  }
  const fe = (fr, en) => lang === 'fr' ? fr : en
  const ctx = {
    document, fetch, LANG: lang, fe, h: escapeHtml, $, CSS: { escape: s => String(s).replace(/[^a-zA-Z0-9_-]/g, c => '\\' + c) },
    A: {}, ICONS: {}, S: { page: '' }, APPS: {}, PARTS: {}, APP: { name: 'Cloud & Computers', icon: 'server', color: 'var(--orange)' },
    T: k => k, side: () => '', drawSide() {}, moduleHeader: o => `<header class="hd"><h1 class="w">${o.icon ? `<i class="hi"><svg data-ic="${escapeHtml(o.icon)}"></svg></i>` : ''}<span>${escapeHtml(o.title)}</span></h1>${o.actions || ''}</header>`,
    ic: (n, s = 16) => `<svg class="ic" data-ic="${escapeHtml(n)}" width="${s}" height="${s}"></svg>`,
    btnS: (a, t, c = 'soft', i = '') => `<button class="bt ${c}" data-a="${escapeHtml(a)}">${i ? ctx.ic(i) : ''}<span>${escapeHtml(t)}</span></button>`,
    bdg: (t, c = 'gray') => `<span class="bd ${c}">${escapeHtml(t)}</span>`,
    it: (i, t, sub = '', end = '', a = '') => `<${a ? `button data-a="${escapeHtml(a)}"` : 'div'}>${String(i).startsWith('<') ? i : `<i class="mic">${ctx.ic(i, 17)}</i>`}<span>${escapeHtml(t)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>${end}</${a ? 'button' : 'div'}>`,
    lines: l => `<div class="rl">${l.join('')}</div>`,
    sect: (t, b, more = '') => `<section class="fs own"><h3><span>${escapeHtml(t)}</span>${more}</h3>${b}</section>`,
    sec: (t, l, more = '', hint = '') => ctx.sect(t, (Array.isArray(l) ? ctx.lines(l) : l) + (hint ? `<p class="hint">${hint}</p>` : ''), more),
    watchDocTheme() {}, watchSearchHint(input, short, full) {
      if (!input) return
      assert.equal(input.id, 'cc-q')
      assert.equal(short, fe('Rechercher', 'Search'))
      assert.equal(full, fe('Rechercher un ordinateur cloud', 'Search cloud computers'))
    }, dlg() {}, toast() {}, pop() {}, mi: () => '', burger: '', go1: '',
    AbortController, AbortSignal, URLSearchParams, encodeURIComponent,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length }, clearTimeout() {},
    ccDevices: () => ({ html: () => '<div>devices</div>', load: async () => {} }),
    ccPrivate: () => ({ html: () => '', load: async () => {} }), ccSpending: () => ({ html: () => '', load: async () => {} }),
    ccGpu: () => ({ html: () => '', load: async () => {} }), ccProvision: () => ({ open() {}, load: async () => {} }),
    ccAccess: () => ({ open() {}, load: async () => {} }), ccMaintenance: () => ({ open() {}, load: async () => {} }),
  }
  ctx.window = ctx
  runInNewContext(JOBS, ctx)
  runInNewContext(MAIN, ctx)
  ctx.KB_START()
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r)) }
  return { ctx, nodes, main, calls, state, settle, timers, setFleet: f => { fleet = { ...fleet, ...f } } }
}

test('signed out: Home shows the icon, refresh, honest sign-in status and a way to Computers; never the readings', async () => {
  const h = harness()
  await h.settle()
  const head = h.nodes['cc-head'].innerHTML, home = h.nodes['cc-home'].innerHTML
  assert.match(head, /class="hi"/)
  assert.equal((head.match(/<header class="hd">/g) || []).length, 1)
  assert.match(head, /data-a="ccRefresh"/)
  assert.match(head, /data-a="nav:computers"/)
  assert.doesNotMatch(home, /cc-grid/)
  assert.match(home, /Sign in to Kybernos Cloud to see your computers/)
  assert.match(home, /Open my computers/)
  assert.doesNotMatch(home, /class="card kpi"/, 'no invented indicators while signed out')
  assert.equal(h.nodes['cc-list'].hidden, true)
  assert.doesNotMatch(h.nodes['cc-detail'].innerHTML, /cc-grid/)
})

test('Computers lists cards with explicit ccSelect, local detail opens there, Home resets it', async () => {
  const h = harness()
  await h.settle()
  h.ctx.A.nav('computers')
  await h.settle()
  assert.equal(h.nodes['cc-list'].hidden, false)
  const rows = h.nodes['cc-rows'].innerHTML
  assert.match(rows, /class="cc-cards"/)
  assert.match(rows, /data-a="ccSelect:"/)
  assert.match(rows, /data-local="true"/)
  assert.match(rows, /This computer/)
  assert.match(h.nodes['cc-head'].innerHTML, /data-a="ccRefresh"/)
  assert.doesNotMatch(h.nodes['cc-head'].innerHTML, /data-a="ccNew"|data-a="ccPolicy"/, 'no rights, no controls')
  h.ctx.A.ccSelect('')
  assert.equal(h.nodes['cc-list'].hidden, true)
  assert.match(h.nodes['cc-detail'].innerHTML, /cc-grid/)
  assert.match(h.nodes['cc-detail'].innerHTML, /data-a="ccBack"/)
  h.ctx.A.nav('home')
  await h.settle()
  assert.doesNotMatch(h.nodes['cc-home'].innerHTML, /cc-grid/)
  assert.equal(h.nodes['cc-detail'].innerHTML, '', 'Home always resets the detail')
  assert.equal(h.nodes['cc-list'].hidden, true)
})

test('signed in: pending decisions, four honest indicators, work and results; creation and policy controls follow the rights', async () => {
  const h = harness({ signedIn: true })
  await h.settle()
  const home = h.nodes['cc-home'].innerHTML
  assert.match(home, /Review the draft/, 'the pending command is shown on Home')
  assert.equal((home.match(/class="card kpi"/g) || []).length, 4)
  assert.match(home, /Awake now/)
  assert.match(home, /High load/)
  assert.match(home, /Working Now/)
  assert.match(home, /Latest Results/)
  assert.match(home, /Automation weekly-check/, 'latest run is listed')
  assert.doesNotMatch(home, /Task status unavailable/)
  h.ctx.A.nav('computers')
  await h.settle()
  let head = h.nodes['cc-head'].innerHTML
  assert.match(h.nodes['cc-rows'].innerHTML, new RegExp('data-a="ccSelect:' + CID))
  assert.match(head, /data-a="ccNew"/)
  assert.doesNotMatch(head, /data-a="ccPolicy"/)
  h.ctx.A.ccSelect(CID)
  assert.match(h.nodes['cc-detail'].innerHTML, /Draft review/)
  assert.match(h.nodes['cc-detail'].innerHTML, /data-a="ccBack"/)
  h.ctx.A.nav('home')
  await h.settle()
  assert.equal(h.nodes['cc-detail'].innerHTML, '')
  assert.doesNotMatch(h.nodes['cc-home'].innerHTML, /cc-grid/)
  h.ctx.A.ccSelect(CID)
  assert.equal(h.ctx.S.page, 'computers')
  assert.match(h.nodes['cc-detail'].innerHTML, /Draft review/)
  assert.equal(h.nodes['cc-list'].hidden, true)
  h.ctx.A.ccBack()
  assert.equal(h.nodes['cc-list'].hidden, false)
  assert.equal(h.nodes['cc-detail'].innerHTML, '')
  h.setFleet({ canCreate: false, canManagePolicy: true })
  h.ctx.A.ccRefresh()
  await h.settle()
  head = h.nodes['cc-head'].innerHTML
  assert.match(head, /data-a="ccPolicy"/)
  assert.doesNotMatch(head, /data-a="ccNew"/)
})

test('a failed approval read is not an all-clear', async () => {
  const h = harness({ signedIn: true, approvalFailure: true })
  await h.settle()
  assert.match(h.nodes['cc-home'].innerHTML, /role="alert"/)
  assert.doesNotMatch(h.nodes['cc-home'].innerHTML, /Nothing is waiting/)
})

for (const lang of ['en', 'fr']) test(`task read failure reports the affected computer without hiding other sources (${lang})`, async () => {
  const h = harness({ signedIn: true, taskFailure: true, lang })
  await h.settle()
  const home = h.nodes['cc-home'].innerHTML
  assert.match(home, lang === 'fr' ? /role="alert">État des tâches indisponible : Draft review/ : /role="alert">Task status unavailable: Draft review/)
  assert.match(home, lang === 'fr' ? /Aucune automatisation en cours sur les ordinateurs mesurés/ : /No automations running on the reporting computers/)
  assert.match(home, /Review the draft/)
  assert.match(home, /weekly-check/)
})

test('pagination stays on the Computers list and keeps the search in the request', async () => {
  const h = harness({ signedIn: true })
  await h.settle()
  h.setFleet({ total: 45, pageSize: 20 })
  h.ctx.A.ccRefresh()
  await h.settle()
  h.ctx.A.nav('computers')
  await h.settle()
  assert.match(h.nodes['cc-rows'].innerHTML, /data-a="ccNext"/)
  assert.match(h.nodes['cc-rows'].innerHTML, /1 \/ 3/)
  h.ctx.A.ccNext()
  await h.settle()
  assert.ok(h.calls.some(c => c.url === '/kybernos-cloud/fleet?page=2&q='), 'next page is requested from the server')
  assert.match(h.nodes['cc-rows'].innerHTML, /data-a="ccPrev"[^>]*>/)
  h.nodes['cc-q'].oninput({ target: { value: 'draft' } })
  const searchTimer = [...h.timers].reverse().find(t => t.ms === 300)
  assert.ok(searchTimer, 'search is debounced')
  searchTimer.fn()
  await h.settle()
  assert.ok(h.calls.some(c => c.url === '/kybernos-cloud/fleet?page=1&q=draft'), 'a new search goes back to page 1')
  h.ctx.A.nav('home')
  await h.settle()
  assert.equal(h.calls.filter(c => c.url.startsWith('/kybernos-cloud/fleet')).at(-1).url, '/kybernos-cloud/fleet?page=1&q=')
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const SOURCE = readFileSync(new URL('./screens/computers-jobs.js', import.meta.url), 'utf8')
const CID = '11111111-2222-4333-8444-555555555555'
const CID2 = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const AID = '0f0e0d0c-0b0a-4908-8706-050403020100'
const AID2 = '1f0e0d0c-0b0a-4908-8706-050403020100'
const TEAM = '99999999-8888-4777-8666-555555555555'
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  json: async () => body,
})

/* Runs the classic script in a fresh window with the kit helpers it is allowed to use. */
function mount({ lang = 'en', fetchImpl = () => { throw new Error('unexpected fetch') } } = {}) {
  const calls = []
  const redrawCalls = []
  const toasts = []
  const listeners = {}
  const document = {
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn) },
    querySelector() { return null },
    activeElement: { tagName: 'BODY' },
    body: { classList: { remove() {}, toggle() {} } },
  }
  const A = {}
  const ctx = {
    window: {},
    document,
    A,
    MK: { recs: {}, put: {}, open: '', filt: {}, pg: {}, busy: 0 },
    LANG: lang,
    fe: (fr, en) => ctx.LANG === 'fr' ? fr : en,
    h: escapeHtml,
    ic: (n, s = 16) => `<svg class="ic" data-ic="${n}" width="${s}" height="${s}"></svg>`,
    btnS: (action, label, cls = 'soft', icon = '') => `<button class="bt ${cls}" data-a="${escapeHtml(action)}">${icon ? ctx.ic(icon) : ''}<span>${escapeHtml(label)}</span></button>`,
    it: (icon, title, sub = '', end = '', action = '') => `<${action ? `button data-a="${escapeHtml(action)}"` : 'div'}>${String(icon).startsWith('<') ? icon : `<i class="mic">${ctx.ic(icon, 17)}</i>`}<span>${escapeHtml(title)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>${end}</${action ? 'button' : 'div'}>`,
    lines: list => `<div class="rl">${list.join('') || '<p class="hint">Nothing here yet.</p>'}</div>`,
    sect: (title, body, more = '') => `<section class="fs own"><h3><span>${escapeHtml(title)}</span><span class="sp"></span>${more}</h3>${body}</section>`,
    bdg: (text, color = 'gray') => `<span class="bd ${color}">${escapeHtml(text)}</span>`,
    toast: text => toasts.push(String(text)),
    AbortController,
    AbortSignal,
    setTimeout,
    clearTimeout,
    URLSearchParams,
    fetch: async (url, init) => {
      const call = { url: String(url), init: init || {} }
      calls.push(call)
      return fetchImpl(call.url, call.init, call)
    },
  }
  ctx.sec = (title, list, more = '', hint = '') => {
    const body = (Array.isArray(list) ? ctx.lines(list) : list) + (hint ? `<p class="hint">${hint}</p>` : '')
    return ctx.sect(title, body, more)
  }
  ctx.long = (key, list, lineFor, none, n = 6, bare = 0) => {
    if (!list.length) return `<p class="hint">${none}</p>`
    return (bare ? '' : `<label class="mkq"><input class="in" data-mkq="${escapeHtml(key)}"></label>`)
      + ctx.lines(list.slice(0, n).map(lineFor))
      + (list.length > n ? '<div class="mkpg"></div>' : '')
  }
  runInNewContext(SOURCE, ctx)
  const jobsFor = () => ctx.window.ccJobs({ redraw: () => redrawCalls.push(Date.now()) })
  const fireInput = (key, value) => {
    for (const fn of listeners.input || []) fn({ target: { value, selectionStart: value.length, dataset: { ccjQ: key } } })
  }
  return { ctx, A, calls, redrawCalls, toasts, jobsFor, fireInput }
}

const statusOk = (extra = {}) => ({
  ok: true, connected: true, state: { active_workspace_id: 'ws-me',
    workspaces: [{ id: 'ws-me', personal: true, name: 'My workspace' }, { id: 'ws-team', personal: false, name: 'Team' }] },
  ...extra,
})

const task = (ref, extra = {}) => ({
  ref, state: 'applied', code: null,
  schedule: { enabled: true, nextRunAt: '2026-12-30T08:00:00.000Z', lastRunAt: '2026-12-29T08:00:00.000Z', lastStatus: 'completed' },
  ...extra,
})
const run = (ref, extra = {}) => ({
  key: 'run-' + ref, ref, via: 'cron', outcome: 'completed', reason: null,
  startedAt: '2026-12-29T08:00:00.000Z', endedAt: '2026-12-29T08:00:12.000Z', ...extra,
})
const approval = (id, extra = {}) => ({
  id, ref: 'task-a', runKey: 'run-task-a', kind: 'shell', summary: 'npm publish --tag preview',
  state: 'pending', createdAt: '2026-12-29T09:00:00.000Z', expiresAt: '2026-12-30T09:00:00.000Z',
  decidedAt: null, via: null, notified: false, ...extra,
})

/* Answers the real host routes with the exact shapes the host returns. */
function contractFetch(options = {}) {
  const world = {
    status: statusOk(), computers: [{ id: CID, name: 'Home', state: 'awake' }, { id: CID2, name: 'Studio', state: 'asleep' }],
    localTasks: [{ id: 'task-a', name: 'Daily stock check', cloud: { computerId: CID }, prompt: 'NEVER SHOW THIS PROMPT' }],
    tasks: { [CID]: [task('task-a', { state: 'error', code: 'owner_locked' })], [CID2]: [] },
    runs: { [CID]: [run('task-a', { via: 'webhook' })], [CID2]: [] },
    approvals: { [CID]: [approval(AID)], [CID2]: [] },
    decide: () => ({ status: 200, body: { ok: true, state: 'allowed' } }),
    ...options,
  }
  const decides = []
  const fetchImpl = async (url, init) => {
    const method = String(init.method || 'GET').toUpperCase()
    if (url === '/kybernos-cloud/status') {
      if (world.status instanceof Error) throw world.status
      return json(200, typeof world.status === 'function' ? world.status() : world.status)
    }
    if (url === '/kybernos-cloud/computers') {
      if (world.computersReply instanceof Error) throw world.computersReply
      return json(200, world.computersReply || { ok: true, connected: true, computers: world.computers })
    }
    if (url === '/kybernos/tasks') {
      assert.equal(method, 'POST')
      assert.deepEqual(JSON.parse(init.body), { action: 'list' })
      if (world.localTasks instanceof Error) throw world.localTasks
      return json(200, world.localTasksReply || { ok: true, tasks: world.localTasks })
    }
    if (url.startsWith('/kybernos-cloud/computers/tasks?')) {
      const id = new URLSearchParams(url.split('?')[1]).get('computerId')
      return json(200, { ok: true, tasks: world.tasks[id] || [] })
    }
    if (url.startsWith('/kybernos-cloud/computers/runs?')) {
      const id = new URLSearchParams(url.split('?')[1]).get('computerId')
      return json(200, { ok: true, runs: world.runs[id] || [] })
    }
    if (url.startsWith('/kybernos-cloud/computers/approvals?')) {
      const id = new URLSearchParams(url.split('?')[1]).get('computerId')
      const reply = world.approvalsReply && world.approvalsReply(url)
      if (reply) return json(reply.status || 200, reply.body)
      return json(200, { ok: true, approvals: world.approvals[id] || [] })
    }
    if (url === '/kybernos-cloud/computers/approvals/decide') {
      const body = JSON.parse(init.body)
      decides.push({ method, body, init })
      if (world.decide instanceof Error) throw world.decide
      const reply = world.decide(body, decides.length)
      if (reply instanceof Error) throw reply
      return json(reply.status || 200, reply.body || reply)
    }
    throw new Error('unexpected fetch ' + method + ' ' + url)
  }
  return { world, fetchImpl, decides }
}

const tokensFor = html => [...html.matchAll(/data-a="(ccJobDecide:[^"]+)"/g)].map(m => m[1])
const actionArg = token => token.replace(/&amp;/g, '&').replace(/^ccJobDecide:/, '')
const decisionOf = token => actionArg(token).split('|')[2]

test('load stores the real contract without redrawing; both languages show the exact command and its three choices', async () => {
  const { fetchImpl, decides } = contractFetch()
  const { ctx, calls, redrawCalls, jobsFor } = mount({ fetchImpl })
  const jobs = jobsFor()
  assert.equal(typeof jobs.load, 'function')
  assert.equal(typeof jobs.html, 'function')
  assert.equal(typeof jobs.home, 'function')
  assert.match(jobs.html(), /Reading tasks and approvals/)
  assert.equal(jobs.home(), '')

  await jobs.load()
  assert.equal(redrawCalls.length, 0, 'load stores results and never redraws')
  assert.equal(decides.length, 0, 'load never decides anything')
  assert.equal(calls.filter(c => c.url === '/kybernos-cloud/status').length, 1)
  assert.equal(calls.filter(c => c.url === '/kybernos-cloud/computers').length, 1)
  const readUrls = ['tasks', 'runs', 'approvals'].flatMap(leaf => calls.filter(c => c.url.startsWith('/kybernos-cloud/computers/' + leaf + '?')))
  assert.equal(readUrls.length, 6, 'three reads for each of the two UUID computers')
  for (const call of readUrls) {
    assert.equal(call.init.method, 'GET')
    assert.equal(call.init.credentials, 'same-origin')
    assert.match(call.url, new RegExp('computerId=' + encodeURIComponent(CID) + '|computerId=' + encodeURIComponent(CID2)))
  }
  const listPosts = calls.filter(c => String(c.init.method || 'GET').toUpperCase() === 'POST')
  assert.deepEqual(listPosts.map(c => [c.url, JSON.parse(c.init.body)]), [['/kybernos/tasks', { action: 'list' }]], 'the only POST while loading is the read-only local list')

  const en = jobs.html()
  assert.match(en, /Waiting for your OK/)
  assert.match(en, /Allow once/)
  assert.match(en, /Allow for this task/)
  assert.match(en, /Refuse/)
  assert.ok(en.includes('npm publish --tag preview'), 'the exact command is shown')
  assert.ok(en.includes('data-ccj-approval="' + AID + '"'))
  assert.equal(tokensFor(en).length, 3)
  assert.equal(decisionOf(tokensFor(en)[0]), 'allowed')
  assert.equal(decisionOf(tokensFor(en)[1]), 'allowed_turn')
  assert.equal(decisionOf(tokensFor(en)[2]), 'denied')
  assert.ok(en.includes('Daily stock check'), 'the local automation name is used when linked to this computer')
  assert.ok(!en.includes('NEVER SHOW THIS PROMPT'), 'prompts are never read into the page')
  assert.match(en, /This computer is locked by its owner\./)
  assert.match(en, /Latest runs/)
  assert.match(en, /By webhook/)
  assert.match(en, /Completed/)

  const home = jobs.home()
  assert.ok(home.includes('npm publish --tag preview'))
  assert.ok(home.includes('Waiting for your OK'))
  assert.ok(!home.includes('Latest runs'))

  ctx.LANG = 'fr'
  const fr = jobs.html()
  for (const text of ['En attente de ton accord', 'Autoriser une fois', 'Autoriser pour cette tâche', 'Refuser', 'Automatisations sur tes ordinateurs', 'Dernières exécutions', 'npm publish --tag preview']) {
    assert.ok(fr.includes(text), 'French page includes ' + text)
  }
  assert.match(fr, /Cet ordinateur demande avant d’agir/)
  assert.match(fr, /Sans réponse au .* c’est un refus/)
  assert.match(jobs.home(), /En attente de ton accord/)
  assert.match(jobs.home(), /Autoriser une fois/)
})

test('server text is escaped, malformed records are dropped, and a name linked to another computer is not borrowed', async () => {
  const hostile = '<img src=x onerror=alert(1)>'
  const command = 'echo "<script>alert(1)</script>" && rm -rf /tmp/x'
  const { fetchImpl } = contractFetch({
    computers: [{ id: CID, name: hostile, state: 'awake' }],
    localTasks: [
      { id: 'task-a', name: 'Leaked personal name', cloud: { computerId: CID2 } },
      { id: 'task-b', name: 'Own ' + hostile, cloud: { computerId: CID } },
    ],
    tasks: { [CID]: [task('task-b'), { ref: 'bad ref', state: 'applied' }, null, task('task-b', { state: 'pending' })] },
    approvals: { [CID]: [
      approval(AID, { summary: 'echo ok\u0007\n' + command, kind: 'weird', notified: 'yes' }),
      { id: 'not-a-uuid', ref: 'task-a', state: 'pending', expiresAt: '2026-12-30T09:00:00.000Z' },
      approval(AID2, { state: 'maybe' }),
      approval(AID2, { expiresAt: 'soon' }),
    ] },
  })
  const { jobsFor } = mount({ fetchImpl })
  const jobs = jobsFor()
  await jobs.load()
  const html = jobs.html()
  assert.ok(!html.includes('<img src=x'), 'computer name is escaped')
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(!html.includes('<script>alert(1)</script>'), 'command is escaped')
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(html.includes('&quot;'), 'quotes are escaped too')
  assert.ok(!html.includes('\u0007'), 'control characters are removed from the command')
  assert.ok(html.includes('bad ref') === false, 'malformed task ref is dropped')
  assert.match(html, /Automation task-a/, 'the borrowed name is not used for this computer')
  assert.ok(!html.includes('Leaked personal name'))
  assert.ok(html.includes('Own &lt;img src=x onerror=alert(1)&gt;'), 'own linked name is shown escaped')
  assert.ok(html.includes('Other action'), 'unknown kind falls back to a safe word')
  assert.ok(!html.includes('not-a-uuid'))
  assert.ok(!html.includes('Expirée le soon'))
})

test('an approval decision is a single explicit POST with the checked command and its three allowed answers', async () => {
  let pending = true
  const { world, fetchImpl, decides } = contractFetch({
    decide: body => {
      pending = false
      world.approvals = { [CID]: [approval(AID, { state: body.decision, decidedAt: '2026-12-29T09:05:00.000Z' })], [CID2]: [] }
      return { status: 200, body: { ok: true, state: body.decision } }
    },
  })
  const { A, calls, redrawCalls, jobsFor } = mount({ fetchImpl })
  const jobs = jobsFor()
  await jobs.load()
  assert.equal(decides.length, 0, 'no decision without a click')
  const html = jobs.html()
  const tokens = tokensFor(html).map(actionArg)
  const allowedTurn = tokens.find(t => t.split('|')[2] === 'allowed_turn')
  assert.ok(allowedTurn)

  const first = A.ccJobDecide(allowedTurn)
  const second = A.ccJobDecide(allowedTurn)
  await Promise.all([first, second])
  assert.equal(decides.length, 1, 'a double click sends one POST')
  const sent = decides[0]
  assert.equal(sent.method, 'POST')
  assert.equal(sent.init.credentials, 'same-origin')
  assert.equal(sent.init.headers['content-type'], 'application/json')
  assert.deepEqual(sent.body, { computerId: CID, id: AID, decision: 'allowed_turn' })
  assert.ok(redrawCalls.length >= 2, 'pressing a button repaints sending then answered')
  const after = jobs.html()
  assert.equal(tokensFor(after).length, 0, 'the decided request no longer offers buttons')
  assert.match(after, /Recent answers/)
  assert.match(after, /Allowed for this task/)
  assert.equal(jobs.home(), '', 'home no longer lists the answered request')
  assert.deepEqual(calls.filter(c => c.url.endsWith('/approvals/decide')).length, 1)
  assert.equal(pending, false)
  assert.ok(calls.filter(c => c.url.startsWith('/kybernos-cloud/computers/approvals?')).length >= 3, 'approvals are read again after the answer')
})

test('tampered, stale or unrelated decision tokens are refused without any network write', async () => {
  const { fetchImpl, decides } = contractFetch()
  const { A, calls, jobsFor } = mount({ fetchImpl })
  const jobs = jobsFor()
  await jobs.load()
  const before = calls.length
  const token = tokensFor(jobs.html()).map(actionArg).find(t => t.split('|')[2] === 'allowed')
  const [cid, id, decision, sig] = token.split('|')
  assert.equal(cid, CID)
  assert.equal(id, AID)
  assert.equal(decision, 'allowed')

  await A.ccJobDecide([cid, id, 'always', sig].join('|'))
  await A.ccJobDecide('not-a-token')
  await A.ccJobDecide([CID2, id, 'allowed', sig].join('|'))
  await A.ccJobDecide([cid, id, 'allowed', 'deadbeef'].join('|'))
  assert.equal(decides.length, 0, 'nothing is sent for an unknown decision, changed command, wrong computer or malformed token')
  assert.equal(calls.length, before, 'refusing a stale click does not even read again')
  assert.match(jobs.html(), /This request changed\. Read the command again before answering\./)
})

test('a refused or unreachable decision is shown in plain words and leaves the request pending', async () => {
  const { fetchImpl, decides } = contractFetch({
    decide: () => ({ status: 409, body: { ok: false, error: 'late' } }),
  })
  const { A, jobsFor } = mount({ fetchImpl })
  const jobs = jobsFor()
  await jobs.load()
  const token = tokensFor(jobs.html()).map(actionArg).find(t => t.split('|')[2] === 'denied')
  await A.ccJobDecide(token)
  assert.equal(decides.length, 1)
  const html = jobs.html()
  assert.match(html, /Too late: it was already answered or has expired\./)
  assert.match(html, /Allow once/, 'buttons come back once the request settles')
  assert.ok(!html.includes('Answer sent'))

  const { A: A2, jobsFor: jobs2For } = mount({ fetchImpl: contractFetch({ decide: () => { throw new Error('offline') } }).fetchImpl })
  const jobs2 = jobs2For()
  await jobs2.load()
  const token2 = tokensFor(jobs2.html()).map(actionArg).find(t => t.split('|')[2] === 'allowed')
  await A2.ccJobDecide(token2)
  assert.match(jobs2.html(), /The server does not answer\./)
})

test('partial unsupported routes stay truthful: tasks unavailable is not shown as an empty list, approvals still work', async () => {
  const base = contractFetch({
    tasks: { [CID]: [], [CID2]: [] },
    runs: { [CID]: [], [CID2]: [] },
    approvals: { [CID]: [approval(AID)], [CID2]: [] },
  })
  // Both task-reading routes refuse with the platform's closed code; approvals still answer.
  const fetchImpl2 = async (url, init) => {
    if (url.startsWith('/kybernos-cloud/computers/tasks?')) return json(200, { ok: false, error: 'tasks_unavailable' })
    if (url.startsWith('/kybernos-cloud/computers/runs?')) return json(200, { ok: false, error: 'tasks_unavailable' })
    return base.fetchImpl(url, init)
  }
  const { jobsFor } = mount({ fetchImpl: fetchImpl2 })
  const jobs = jobsFor()
  await jobs.load()
  const html = jobs.html()
  assert.match(html, /This server cannot keep tasks or approvals for now\./)
  assert.match(html, /npm publish --tag preview/, 'the approvals section is still shown')
  assert.ok(!html.includes('No automation has been sent'), 'an error is not reported as an empty automation list')
  assert.ok(!html.includes('No run has been reported'), 'an error is not reported as an empty run list')
  assert.equal((html.match(/This server cannot keep tasks or approvals for now\./g) || []).length >= 2, true)
})

test('workspace isolation: a team workspace never reads personal computers, jobs or local automations', async () => {
  const { A, ctx, calls, jobsFor } = mount({
    fetchImpl: async (url, init) => {
      if (url === '/kybernos-cloud/status') return json(200, { ok: true, connected: true, state: { active_workspace_id: 'ws-team', workspaces: [{ id: 'ws-me', personal: true, name: 'Personal' }, { id: 'ws-team', personal: false, name: 'My workspace' }] } })
      throw new Error('must not be called: ' + url + ' ' + (init.method || 'GET'))
    },
  })
  const jobs = jobsFor()
  await jobs.load()
  assert.deepEqual(calls.map(c => c.url), ['/kybernos-cloud/status'])
  assert.equal(typeof A.ccJobDecide, 'function')
  assert.match(jobs.html(), /only shown in your personal workspace/)
  assert.equal(jobs.home(), '')
  ctx.LANG = 'fr'
  assert.match(jobs.html(), /ne sont montrées que dans ton espace personnel/)
  assert.ok(!jobs.html().includes('Home'))
  assert.ok(!jobs.html().includes('npm publish'))
})

test('signed out, unreachable and unsupported computers show honest fallbacks and never fetch forbidden routes', async () => {
  // Signed out: only the status route is called.
  const out = mount({ fetchImpl: async url => {
    if (url === '/kybernos-cloud/status') return json(200, { ok: true, connected: false })
    throw new Error('must not be called: ' + url)
  } })
  const j1 = out.jobsFor()
  await j1.load()
  assert.match(j1.html(), /Sign in to Kybernos Cloud/)
  assert.equal(j1.home(), '')
  assert.deepEqual(out.calls.map(c => c.url), ['/kybernos-cloud/status'])

  // Status unreachable: honest error, no demo rows.
  const bad = mount({ fetchImpl: async () => { throw new Error('network down') } })
  const j2 = bad.jobsFor()
  await j2.load()
  assert.match(j2.html(), /not available right now/)
  assert.match(j2.html(), /The server does not answer\./)
  assert.equal(j2.home(), '')

  // Non-UUID computer: no tasks/runs/approvals call for it, and a note explains why.
  const mixed = contractFetch({
    computers: [{ id: 'not-a-uuid', name: 'Legacy', state: 'awake' }, { id: CID, name: 'Home', state: 'awake' }],
    approvals: { [CID]: [approval(AID)] },
    tasks: { [CID]: [] },
    runs: { [CID]: [] },
  })
  const m = mount({ fetchImpl: mixed.fetchImpl })
  const j3 = m.jobsFor()
  await j3.load()
  const jobCalls = m.calls.filter(c => c.url.startsWith('/kybernos-cloud/computers/tasks?') || c.url.startsWith('/kybernos-cloud/computers/runs?') || c.url.startsWith('/kybernos-cloud/computers/approvals?'))
  assert.ok(jobCalls.length > 0)
  assert.ok(jobCalls.every(c => !c.url.includes('not-a-uuid')), 'no job route is called with an unsupported id')
  assert.match(j3.html(), /Legacy · Tasks and approvals are not available for this computer\./)
  assert.match(j3.html(), /npm publish --tag preview/)
})

test('empty account and empty computers show plain empty notes, never invented rows', async () => {
  const none = contractFetch({ computers: [], localTasks: [] })
  const m1 = mount({ fetchImpl: none.fetchImpl })
  const j1 = m1.jobsFor()
  await j1.load()
  assert.match(j1.html(), /No cloud computer in your personal workspace yet\./)
  assert.ok(!j1.html().includes('npm publish'))
  assert.equal(m1.calls.filter(c => c.url.startsWith('/kybernos-cloud/computers/')).length, 0, 'no job read without a computer')

  const empty = contractFetch({ tasks: { [CID]: [], [CID2]: [] }, runs: { [CID]: [], [CID2]: [] }, approvals: { [CID]: [], [CID2]: [] } })
  const m2 = mount({ fetchImpl: empty.fetchImpl })
  const j2 = m2.jobsFor()
  await j2.load()
  assert.match(j2.html(), /Nothing to follow on your cloud computers yet\./)
  assert.equal(j2.home(), '')
  assert.equal(tokensFor(j2.html()).length, 0)
})

test('search and paging live in this module and repaint through the shell callback', async () => {
  const many = Array.from({ length: 10 }, (_, i) => task('task-' + (i + 1)))
  const { fetchImpl } = contractFetch({
    computers: [{ id: CID, name: 'Home', state: 'awake' }],
    localTasks: [],
    tasks: { [CID]: many },
    runs: { [CID]: [] },
    approvals: { [CID]: [] },
  })
  const { A, jobsFor, redrawCalls, fireInput } = mount({ fetchImpl })
  const jobs = jobsFor()
  await jobs.load()
  const first = jobs.html()
  assert.ok(first.includes('data-ccj-q="tasks"'))
  assert.ok(first.includes('data-a="ccJobPage:tasks|1"'))
  assert.match(first, /1–8 of 10/)
  assert.ok(first.includes('task-1'))
  assert.ok(first.includes('task-7'))
  assert.ok(!first.includes('Automation task-8<'))
  assert.ok(!first.includes('Automation task-9<'))

  const before = redrawCalls.length
  fireInput('tasks', 'task-9')
  assert.equal(redrawCalls.length, before + 1, 'typing in the search repaints')
  const filtered = jobs.html()
  assert.ok(filtered.includes('task-9'))
  assert.ok(!filtered.includes('Automation task-1<'))
  assert.match(filtered, /1–1 of 1/)

  fireInput('tasks', '')
  A.ccJobPage('tasks|1')
  assert.equal(redrawCalls.length, before + 3, 'paging repaints')
  const second = jobs.html()
  assert.ok(second.includes('task-8'))
  assert.ok(second.includes('task-9'))
  assert.ok(!second.includes('Automation task-1<'))
  assert.match(second, /9–10 of 10/)
})

test('overlapping loads keep only the latest answer', async () => {
  const { fetchImpl } = contractFetch()
  let releaseFirst
  const gate = new Promise(resolve => { releaseFirst = resolve })
  let computersCalls = 0
  const fetchImpl2 = async (url, init) => {
    if (url === '/kybernos-cloud/status') return json(200, statusOk())
    if (url === '/kybernos-cloud/computers') {
      computersCalls += 1
      const which = computersCalls
      if (which === 1) await gate
      return json(200, { ok: true, connected: true, computers: [{ id: CID, name: which === 1 ? 'Old computer' : 'New computer', state: 'awake' }] })
    }
    if (url === '/kybernos/tasks') return json(200, { ok: true, tasks: [] })
    if (url.startsWith('/kybernos-cloud/computers/tasks?')) return json(200, { ok: true, tasks: [task('task-a')] })
    if (url.startsWith('/kybernos-cloud/computers/runs?')) return json(200, { ok: true, runs: [] })
    if (url.startsWith('/kybernos-cloud/computers/approvals?')) return json(200, { ok: true, approvals: [] })
    return fetchImpl(url, init)
  }
  const { jobsFor } = mount({ fetchImpl: fetchImpl2 })
  const jobs = jobsFor()
  const first = jobs.load()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(computersCalls, 1, 'the first load is waiting on its computer list')
  const second = jobs.load()
  await second
  releaseFirst()
  await first
  const html = jobs.html()
  assert.ok(html.includes('New computer'))
  assert.ok(!html.includes('Old computer'))
})

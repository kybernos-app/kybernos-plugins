// Test of the pure part of the runs view of an automation (the Sessions tab of its page, which also holds what the Journal tab used to
// say): which history lines are one run, how a run stands, the four figures above the list, and the nodes and links of the execution graph.
// The layout that draws the graph is the KB-AUTOFLOW block (test-automation-flow.mjs).
// It extracts the KB-AUTORUNS block of client.js (the file is a browser bundle with no exports), then checks, on the source, the
// contract of the pane that draws it: read-only, own fetch, bounded calls.
// Usage: node packages/kybernos-plugin/test-automation-runs-client.mjs   (exit 0 = everything passes)
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { STABLE_CHOICES } from './automation-settings.mjs'

const src = readFileSync(fileURLToPath(new URL('./client.js', import.meta.url)), 'utf8')
const parts = src.split('// KB-AUTORUNS-BEGIN')
if (parts.length !== 2) { console.error('exactly one KB-AUTORUNS block expected in client.js'); process.exit(1) }
const block = parts[1].split('// KB-AUTORUNS-END')[0]
const names = ['kbRunLookup', 'kbRunKey', 'kbRunSummary', 'kbRunsOf', 'kbRunFmtDur', 'kbRunFmtBytes', 'kbRunFmtDT', 'kbRunFmtHm', 'kbRunState', 'kbRunStats', 'kbRunGraph', 'kbRunBars', 'kbRunUses', 'kbRunAgo', 'kbAutomationHome', 'kbAutoCardPage', 'kbRunCardFigures', 'kbAutoSheetOf', 'kbAutoSheetCostOf', 'KB_ASHEET_HEAD', 'kbIsReminder', 'kbOnceDone']
const m = await import('data:text/javascript,' + encodeURIComponent('const KB_RUNS_NOTE_WINDOW_MS = 600000\n' + block.replace(/^const KB_RUNS_NOTE_WINDOW_MS[^\n]*\n/m, '') + '\nexport { ' + names.join(', ') + ' }'))

let fails = 0
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) { fails++; console.log('FAIL', label, '| got', JSON.stringify(got), '| want', JSON.stringify(want)) } else console.log('ok  ', label)
}
const Z = (d, h, mi, s) => new Date(Date.UTC(2026, 9, d, h, mi, s || 0)).toISOString()

{
  const now = Date.parse(Z(12, 9, 0))
  const tasks = [
    { id: 'failed', history: [{ at: Z(11, 8, 0), sessionId: 'err', status: 'error' }], nextRun: Z(13, 9, 0) },
    { id: 'pending', gate: { status: 'awaiting-approval' }, active: false, nextRun: Z(13, 9, 0) },
    { id: 'new', history: [{ at: Z(12, 8, 0), sessionId: 'started', status: 'fired' }], nextRun: Z(12, 10, 0) },
    { id: 'old', history: [{ at: Z(11, 8, 0), status: 'trial' }], nextRun: Z(11, 10, 0) },
    { id: 'unknown', history: [{ status: 'skipped' }], nextRun: 'invalid' }, null,
  ]
  const home = m.kbAutomationHome(tasks, now)
  eq('Home counts active separately from last result', [home.total, home.enabled], [5, 4])
  eq('Home prioritises reviews', home.attention.map(x => x.id), ['pending', 'failed'])
  eq('Home shows only scheduler-confirmed future dates', home.upcoming.map(x => x.id), ['new', 'failed'])
  eq('Home never mistakes a start for success', home.recent.map(x => x.reason), ['started', 'failure'])
  eq('Home recognises journal failure', m.kbAutomationHome(tasks, now, { started: { outcome: { state: 'failed' } } }).attention.length, 3)
  eq('Home handles an empty list', m.kbAutomationHome([], now).total, 0)
}

{
  const older = { sessionId: 'home', at: Z(1, 8, 0), runId: 'a'.repeat(24), status: 'fired' }
  const newer = { ...older, runId: 'b'.repeat(24) }
  const history = [older, newer]
  const runs = m.kbRunsOf(history)
  const ids = runs.map(m.kbRunLookup)
  const sums = { home: { outcome: { state: 'completed' } }, [ids[0]]: { outcome: { state: 'failed' }, durationMs: 42 }, [ids[1]]: { outcome: { state: 'completed' }, durationMs: 30 } }
  eq('one chat has two stable request keys', ids, ['home~' + newer.runId, 'home~' + older.runId])
  eq('two separate verdicts for one chat', m.kbRunCardFigures(history, sums).success, 50)
  eq('the newest turn supplies the duration', m.kbRunCardFigures(history, sums).lastDurationMs, 42)
  eq('no whole-chat fallback when an occurrence is missing', m.kbRunCardFigures(history, { home: sums.home }).success, null)
  const old = [{ ...older, runId: null }, { ...newer, runId: null }]
  eq('ambiguous historic shared sessions are unmeasured', m.kbRunsOf(old).map(m.kbRunLookup), [null, null])
  const refreshed = m.kbRunsOf([...history, { sessionId: 'another', at: Z(3, 10, 0) }])
  eq('a new run does not change the selected occurrence', refreshed.map(m.kbRunKey).slice(1), runs.map(m.kbRunKey))
  eq('two older sessions retain distinct selection keys', new Set(m.kbRunsOf(old).map(m.kbRunKey)).size, 2)
}

/* ── History lines → runs ────────────────────────────────────────────────── */
eq('UJ-167: a tick the gate skipped is not a run either: it has no session and must not count as a success', m.kbRunsOf([{ at: Z(10, 8, 0), status: 'skipped', sessionId: null, error: 'approval required' }]).length, 0)
eq('UJ-214: a supervised trial line (no session) is not a run: it neither counts nor reads « Success »', m.kbRunsOf([{ at: Z(10, 8, 0), status: 'trial', gateId: 'g1', sessionId: null }, { at: Z(11, 8, 0), sessionId: 'session-a', status: 'fired' }]).map((r) => r.sessionId), ['session-a'])
eq('no history, or something that is not a list, is no run', [m.kbRunsOf(undefined), m.kbRunsOf(null), m.kbRunsOf('x'), m.kbRunsOf([])], [[], [], [], []])
{
  const history = [
    { at: Z(10, 8, 0), sessionId: 'session-a', status: 'fired', via: 'schedule' },
    { at: Z(11, 8, 0), sessionId: 'session-b', status: 'fired', via: 'schedule' },
    { at: Z(12, 8, 0), sessionId: 'session-c', status: 'fired', via: 'webhook' },
  ]
  const runs = m.kbRunsOf(history)
  eq('runs come newest first', runs.map((r) => r.sessionId), ['session-c', 'session-b', 'session-a'])
  eq('a run keeps its trigger and its time', [runs[0].via, runs[0].at], ['webhook', Z(12, 8, 0)])
  eq('the order of the stored lines does not matter', m.kbRunsOf(history.slice().reverse()).map((r) => r.sessionId), ['session-c', 'session-b', 'session-a'])
}
{
  // The failure line a run writes about itself (no session id) is a note on that run, not a run of its own.
  const history = [
    { at: Z(10, 8, 0), sessionId: 'session-a', status: 'fired' },
    { at: Z(10, 8, 4), status: 'error', error: 'no event received' },
    { at: Z(11, 8, 0), sessionId: 'session-b', status: 'fired' },
    { at: Z(12, 8, 0), sessionId: 'session-c', status: 'fired' },
    { at: Z(12, 8, 3), status: 'error', error: 'no event received' },
  ]
  const runs = m.kbRunsOf(history)
  eq('5 history lines are 3 runs', runs.length, 3)
  eq('the note makes its run failed and gives it the reason', runs.map((r) => [r.sessionId, r.status, r.error]), [['session-c', 'error', 'no event received'], ['session-b', 'fired', null], ['session-a', 'error', 'no event received']])
  eq('a note is not a run in the figures either', m.kbRunStats(runs, {}).failed, 2)
}
{
  const first = { at: Z(10, 8, 0), sessionId: 'earlier', status: 'fired', revision: 'a'.repeat(24) }
  const failure = { at: Z(10, 8, 2), status: 'error', revision: 'b'.repeat(24) }
  eq('a failed start is distinct from a previous successful dispatch', m.kbRunsOf([first, failure]).map(r => [r.sessionId, r.revision]), [[null, failure.revision], ['earlier', first.revision]])
  eq('a legacy error note does not erase the host revision', m.kbRunsOf([first, { ...failure, revision: undefined }]).map(r => [r.noted, r.revision]), [[true, first.revision]])
  eq('invalid revision labels are not displayed', m.kbRunsOf([{ ...first, revision: 'not a version' }])[0].revision, null)
  const alone = m.kbRunsOf([{ at: Z(10, 8, 4), status: 'error', error: 'boom' }])
  eq('a failure line with no run before it stays a line of its own', alone.map((r) => [r.sessionId, r.status, r.error]), [[null, 'error', 'boom']])
  const far = m.kbRunsOf([{ at: Z(10, 8, 0), sessionId: 'session-a', status: 'fired' }, { at: Z(10, 9, 0), status: 'error', error: 'late' }])
  eq('a failure line an hour after the run is not about that run', far.map((r) => [r.sessionId, r.status]), [[null, 'error'], ['session-a', 'fired']])
  const two = m.kbRunsOf([{ at: Z(10, 8, 0), sessionId: 'session-a', status: 'fired' }, { at: Z(10, 8, 1), status: 'error', error: 'one' }, { at: Z(10, 8, 2), status: 'error', error: 'two' }])
  eq('one run takes one note: the second failure line stays a line', two.map((r) => [r.sessionId, r.error]), [[null, 'two'], ['session-a', 'one']])
  const junk = m.kbRunsOf([null, 7, 'x', { at: 'not a date', sessionId: 'session-z' }, { sessionId: '' }])
  eq('junk lines do not throw; a line with a bad date is kept, it just has no time', junk.map((r) => String(r.sessionId)).sort(), ['null', 'session-z'])
}

/* ── Formats ─────────────────────────────────────────────────────────────── */
eq('durations read for a person', [6500, 9990, 35000, 89000, 90000, 420000, 5400000, 7200000].map(m.kbRunFmtDur), ['6.5 s', '10 s', '35 s', '89 s', '2 min', '7 min', '1.5 h', '2 h'])
eq('no duration is a dash, never zero', [null, undefined, -5, NaN, 'x'].map(m.kbRunFmtDur), ['—', '—', '—', '—', '—'])
eq('sizes read for a person', [12, 999, 1000, 1800, 2400000].map(m.kbRunFmtBytes), ['12 B', '999 B', '1 KB', '1.8 KB', '2.4 MB'])
eq('no size is empty', [null, -1, NaN, 'x'].map(m.kbRunFmtBytes), ['', '', '', ''])
eq('a bad date is a dash (short, long) or empty (time)', [m.kbRunFmtDT('nope', 'en', false), m.kbRunFmtDT(undefined, 'en', true), m.kbRunFmtHm('nope', 'en')], ['—', '—', ''])
eq('a good date carries a time; the long one carries the year', [/\d{2}:\d{2}/.test(m.kbRunFmtDT(Z(19, 16, 19), 'en', false)), /2026/.test(m.kbRunFmtDT(Z(19, 16, 19), 'en', true)), /^\d{2}:\d{2}$/.test(m.kbRunFmtHm(Z(19, 16, 19), 'en'))], [true, true, true])
eq('an unknown locale does not throw', typeof m.kbRunFmtDT(Z(19, 16, 19), 'zz-invalid-locale-xx', false), 'string')

/* ── How a run stands ────────────────────────────────────────────────────── */
const done = (ms) => ({ outcome: { state: 'completed' }, durationMs: ms })
const bad = (ms) => ({ outcome: { state: 'failed', code: 'x' }, durationMs: ms })
eq('the journal says completed / failed / still open', [m.kbRunState({ status: 'fired' }, done(1)), m.kbRunState({ status: 'fired' }, bad(1)), m.kbRunState({ status: 'fired' }, { outcome: { state: 'open' } })], ['completed', 'failed', 'running'])
eq('a failure the history recorded wins over a journal that looks fine', m.kbRunState({ status: 'error' }, done(1)), 'failed')
eq('a run whose journal was not read is « unread », never « completed »', [m.kbRunState({ status: 'fired' }, undefined), m.kbRunState({ status: 'fired' }, null), m.kbRunState({ status: 'fired' }, {}), m.kbRunState({ status: 'queued' }, undefined)], ['unread', 'unread', 'unread', 'unread'])

/* ── The four figures ────────────────────────────────────────────────────── */
{
  const runs = [{ sessionId: 'a', status: 'fired' }, { sessionId: 'b', status: 'error' }, { sessionId: 'c', status: 'fired' }, { sessionId: null, status: 'fired' }]
  const st = m.kbRunStats(runs, { a: done(35000), b: bad(17000), c: null })
  eq('runs, failed, and the durations of the journals that were read', [st.runs, st.failed, st.read, st.slowest], [4, 1, 2, 35000])
  eq('an even number of durations takes the upper middle one', st.median, 35000)
  eq('three durations: the middle one', m.kbRunStats([{ sessionId: 'a' }, { sessionId: 'b' }, { sessionId: 'c' }], { a: done(30), b: done(10), c: done(20) }).median, 20)
  const none = m.kbRunStats(runs, {})
  eq('no journal read: no median, no slowest, nothing invented', [none.median, none.slowest, none.read], [null, null, 0])
  eq('a journal that reports a failure counts as failed even if the history says fired', m.kbRunStats([{ sessionId: 'a', status: 'fired' }], { a: bad(5) }).failed, 1)
  eq('sums that are not an object do not throw', m.kbRunStats(runs, null).runs, 4)
}

/* ── The execution graph ─────────────────────────────────────────────────── */
const tool = (i, over) => Object.assign({ kind: 'bash', label: 'step ' + i, thinkMs: 1000 + i, runMs: 10 + i, outBytes: 100 * i, ok: true }, over || {})
const tools = (n) => Array.from({ length: n }, (_, i) => tool(i + 1))
eq('a run whose journal was not read is its start alone', [m.kbRunGraph(null, false), m.kbRunGraph(undefined, true), m.kbRunGraph({}, false)].map((g) => [g.nodes.map((n) => n.type), g.read]), [[['start'], false], [['start'], false], [['start'], false]])
{
  const g = m.kbRunGraph({ nodes: tools(3), nodeCount: 3, final: { thinkMs: 4190 } }, false)
  eq('3 tool calls: start, 3 tools, final', g.nodes.map((n) => n.type), ['start', 'tool', 'tool', 'tool', 'final'])
  eq('a link carries what the step before it handed on', g.labels, [null, 100, 200, 300])
  eq('one label per link', g.labels.length, g.nodes.length - 1)
  eq('the final node carries the last think time and is ok', [g.nodes[4].thinkMs, g.nodes[4].ok], [4190, true])
  eq('a tool node keeps its kind, label, timings, size and status', [g.nodes[1].kind, g.nodes[1].label, g.nodes[1].thinkMs, g.nodes[1].runMs, g.nodes[1].outBytes, g.nodes[1].ok, g.nodes[1].approval], ['bash', 'step 1', 1001, 11, 100, true, null])
}
{
  const seven = m.kbRunGraph({ nodes: tools(7), nodeCount: 7, final: null }, false)
  eq('7 tool calls are all drawn', seven.nodes.map((n) => n.type).join(','), 'start,tool,tool,tool,tool,tool,tool,tool,final')
  const eight = m.kbRunGraph({ nodes: tools(8), nodeCount: 8, final: null }, false)
  eq('8 tool calls: the first 6, then « 2 more », then the final', eight.nodes.map((n) => n.type === 'more' ? 'more' + n.n : n.type).join(','), 'start,tool,tool,tool,tool,tool,tool,more2,final')
  eq('the link into « more » carries the 6th step, the one out of it nothing', [eight.labels[6], eight.labels[7]], [600, null])
  eq('one label per link when collapsed', eight.labels.length, eight.nodes.length - 1)
  const many = m.kbRunGraph({ nodes: tools(12), nodeCount: 30, final: null }, false)
  eq('the host sends at most 12; « more » counts from the real number of calls', many.nodes.find((n) => n.type === 'more').n, 24)
  eq('no think time known for the final step: null', seven.nodes[seven.nodes.length - 1].thinkMs, null)
}
{
  const g = m.kbRunGraph({ nodes: [tool(1, { ok: false, approval: 'denied' })], nodeCount: 1, final: null }, true)
  eq('a failed call and the approval it got', [g.nodes[1].ok, g.nodes[1].approval], [false, 'denied'])
  eq('a failed run ends on a failed final node', g.nodes[2].ok, false)
}

/* ── The last ten runs, as bars, for the list ───────────────────────────── */
{
  const hist = (n, badAt) => Array.from({ length: n }, (_, i) => ({ at: Z(1 + (i % 28), 8, i), sessionId: 's' + i, status: badAt.indexOf(i) >= 0 ? 'error' : 'fired' }))
  const b = m.kbRunBars(hist(12, [11]))
  eq('at most ten bars, the newest on the right', b.bars.length, 10)
  eq('the newest run is the last bar', m.kbRunBars(hist(12, [11])).bars[9], 'bad')
  eq('the share of the last ten that are not bad', m.kbRunBars(hist(12, [11])).pct, 90)
  eq('a run the history says failed is a bad bar, the others are ok', m.kbRunBars(hist(3, [1])).bars.join(','), 'ok,bad,ok')
  eq('no run: no bar, no percentage is claimed', m.kbRunBars([]), { bars: [], pct: null })
  eq('a history that is not a list is no run', [m.kbRunBars(null).pct, m.kbRunBars('x').bars.length], [null, 0])
  eq('a journal that was not read is never a bad bar', m.kbRunBars(hist(4, [])).bars.every((x) => x === 'ok'), true)
}

/* ── What the newest runs used ───────────────────────────────────────────── */
{
  const hist = [1, 2, 3, 4].map((d) => ({ at: Z(d, 8, 0), sessionId: 's' + d, status: 'fired' }))
  const sums = {
    s4: { selected: false, models: [{ provider: 'acme', model: 'alpha-1' }], uses: { skills: [{ name: 'writer', count: 2 }], apps: [{ name: 'gmail', count: 1 }], tools: [{ name: 'bash', count: 5 }], agents: [{ name: 'checker', model: 'beta-2' }] } },
    s3: { selected: true, models: [{ provider: 'acme', model: 'alpha-1' }, { provider: 'acme', model: 'beta-2' }], uses: { skills: [{ name: 'writer', count: 1 }, { name: 'editor', count: 4 }], apps: [], tools: [{ name: 'bash', count: 1 }], agents: [{ name: 'checker' }] } },
    s2: null,
  }
  const u = m.kbRunUses(hist, sums, 5)
  eq('four runs, two of them read (a run that was not read is not counted)', [u.runs, u.read], [4, 2])
  eq('the models that answered, the most used first', u.models.map((x) => [x.name, x.count]), [['alpha-1', 2], ['beta-2', 1]])
  eq('skills are counted by how often they were called, the most used first', u.skills.map((x) => [x.name, x.count]), [['editor', 4], ['writer', 3]])
  eq('apps and tools too', [u.apps.map((x) => [x.name, x.count]), u.tools.map((x) => [x.name, x.count])], [[['gmail', 1]], [['bash', 6]]])
  eq('a teammate keeps the model any of the runs named', u.agents, [{ name: 'checker', model: 'beta-2' }])
  eq('a model picked on purpose in one of the runs says so', u.chosen, true)
  // E9 shots 183/186: four runs on glm-5.3 and the newest on claude-haiku: the step cards said glm-5.3 while the Sessions tab said haiku (T2-12, 2026-10-24).
  const older = [1, 2, 3, 4].map((d) => ({ at: Z(d, 8, 0), sessionId: 'r' + d, status: 'fired' }))
  const mixed = m.kbRunUses(older, { r4: { models: [{ provider: 'p', model: 'haiku-new' }] }, r3: { models: [{ provider: 'p', model: 'glm-old' }] }, r2: { models: [{ provider: 'p', model: 'glm-old' }] }, r1: { models: [{ provider: 'p', model: 'glm-old' }] } }, 5)
  eq('the most used model is the old one, the latest run used another', [mixed.models[0].name, mixed.latest], ['glm-old', 'haiku-new'])
  eq('the latest model is the newest run that says one (a newest run that was not read is skipped)', m.kbRunUses(older, { r3: { models: [{ provider: 'p', model: 'glm-old' }] } }, 5).latest, 'glm-old')
  eq('no run read: no latest model', [m.kbRunUses(older, {}, 5).latest, m.kbRunUses(null, null, 5).latest], ['', ''])
  eq('the step cards of the canvas name the latest run\'s model', /const model = isStep \? \(typeof uses\.latest === 'string' && uses\.latest !== '' \? uses\.latest/.test(src), true)
  eq('the limit is on runs, newest first', [m.kbRunUses(hist, sums, 1).read, m.kbRunUses(hist, sums, 1).models.map((x) => x.name)], [1, ['alpha-1']])
  eq('a host that does not say what was used still tells the model', m.kbRunUses(hist, { s4: { selected: false, models: [{ provider: 'acme', model: 'alpha-1' }] } }, 5).models.map((x) => x.name), ['alpha-1'])
  eq('no run read, nothing claimed', (() => { const e = m.kbRunUses(hist, {}, 5); return [e.read, e.models, e.skills, e.apps, e.tools, e.agents, e.chosen] })(), [0, [], [], [], [], [], false])
  eq('no history, or sums that are not an object, do not throw', [m.kbRunUses(null, null, 5).runs, m.kbRunUses(hist, 'x', 5).read], [0, 0])
  eq('at most eight of each', m.kbRunUses(hist, { s4: { models: [], uses: { skills: Array.from({ length: 12 }, (_, i) => ({ name: 'sk' + i, count: 1 })), apps: [], tools: [], agents: [] } } }, 5).skills.length, 8)
}

/* ── Relative time and the figures of a card ─────────────────────────────── */
{
  const NOW = Date.UTC(2026, 9, 19, 12, 0, 0)
  eq('a time reads relative to now, in the page language', [30, 3 * 60, 5400, 3 * 3600, 86400, 2 * 86400].map((s) => m.kbRunAgo(NOW - s * 1000, NOW, 'en')), ['now', '3 minutes ago', '1 hour ago', '3 hours ago', 'yesterday', '2 days ago'])
  eq('the same in French', [m.kbRunAgo(NOW - 3 * 3600 * 1000, NOW, 'fr'), m.kbRunAgo(NOW - 86400 * 1000, NOW, 'fr')], ['il y a 3 heures', 'hier'])
  eq('no claim for a time in the future or unknown, an unknown language does not throw', [m.kbRunAgo(NOW + 5000, NOW, 'en'), m.kbRunAgo(null, NOW, 'en'), m.kbRunAgo(NOW, NaN, 'en'), typeof m.kbRunAgo(NOW - 7200000, NOW, 'zz-bad-locale-xx')], ['', '', '', 'string'])
}
{
  const history = [
    { at: Z(10, 8, 0), sessionId: 'session-a', status: 'fired' },
    { at: Z(11, 8, 0), sessionId: 'session-b', status: 'fired' },
    { at: Z(11, 8, 3), status: 'error', error: 'no event received' },
    { at: Z(12, 8, 0), sessionId: 'session-c', status: 'fired' },
  ]
  const sums = { 'session-c': { outcome: { state: 'completed' }, durationMs: 35000, nodes: [{ kind: 'bash' }, { kind: 'web_search' }, { kind: 'bash' }] } }
  const f = m.kbRunCardFigures(history, sums)
  eq('runs, failed and success: a failure note joins its run', [f.runs, f.failed, f.success], [3, 1, 50])
  eq('only two runs have a known verdict', f.decided, 2)
  for (const state of ['open', 'stopped', 'unknown']) {
    eq(state + ' is not success', m.kbRunCardFigures([history[history.length - 1]], { 'session-c': { outcome: { state } } }).success, null)
  }
  eq('unread alone is not success', m.kbRunCardFigures([history[0]], {}).success, null)
  const rows = Array.from({ length: 500 }, (_, i) => i)
  const pages = Array.from({ length: 25 }, (_, i) => m.kbAutoCardPage(rows, i + 1))
  eq('500 cards in order, exactly once', pages.flatMap(p => p.tasks), rows)
  eq('20 cards per page', pages.every(p => p.pages === 25 && p.tasks.length === 20), true)
  eq('filter shrinks and clamps page', m.kbAutoCardPage(rows.slice(0, 21), 25).tasks, [20])
  eq('empty page', m.kbAutoCardPage([], 9), { page: 1, pages: 1, tasks: [] })
  eq('the newest run: its time, how it stands, how long it took', [f.lastAt, f.lastState, f.lastDurationMs], [Z(12, 8, 0), 'completed', 35000])
  eq('tools are those of the newest run, once each, in order', f.tools, ['bash', 'web_search'])
  const none = m.kbRunCardFigures(history, {})
  eq('without any journal read: no duration, no tools, the newest run is « unread », never « completed »', [none.lastDurationMs, none.tools, none.lastState], [null, [], 'unread'])
  eq('a journal that says failed makes the run failed even if the history says fired', m.kbRunCardFigures(history, { 'session-c': { outcome: { state: 'failed' }, durationMs: 5, nodes: [] } }).failed, 2)
  const empty = m.kbRunCardFigures([], {})
  eq('no run at all: nothing is claimed', [empty.runs, empty.success, empty.lastAt, empty.lastState, empty.tools], [0, null, null, null, []])
  eq('sums that are not an object do not throw', m.kbRunCardFigures(history, null).runs, 3)
  const many = Array.from({ length: 30 }, (_, i) => ({ at: Z(1 + (i % 28), 8, i), sessionId: 's' + i, status: i < 25 ? 'fired' : 'error' }))
  eq('success counts the last 20 runs only', m.kbRunCardFigures(many, {}).success <= 100 && m.kbRunCardFigures(many, {}).runs === 30, true)
}

/* ── What the pane that draws it is allowed to do ────────────────────────── */
const pane = src.slice(src.indexOf('const kbRunsCache = new Map()'), src.indexOf('const kbBoardBones = '))
eq('the pane is found', pane.length > 1000, true)
eq('read-only but for one button: the pane never calls the host, never acts on a task; its only write is « Create skill »', pane.indexOf('host.call') < 0 && pane.indexOf('act(') < 0 && (pane.match(/method: 'POST'/g) || []).length === 1 && pane.indexOf("fetch(kbApiBase() + '/automation-skills', { method: 'POST'") >= 0 && pane.indexOf('method: \'PUT\'') < 0 && pane.indexOf('DELETE') < 0, true)
eq('it reads the runs with its own fetch on the API base, GET only', pane.indexOf("fetch(kbApiBase() + '/tasks/runs?ids='") >= 0 && pane.indexOf("method: 'GET'") >= 0, true)
eq('a host without the route (404, network error) gives an empty answer, never an exception', /if \(res\.ok !== true\) return \{\}/.test(pane) && /catch \(e\) \{ return \{\} \}/.test(pane), true)
eq('journals are asked for five at a time, at most 20 runs, and detail for one run only', pane.indexOf('need.slice(i, i + 5)') >= 0 && pane.indexOf('.slice(0, 20)') >= 0 && /kbRunsFetch\(\[[^\]]+\], true\)/.test(pane), true)
eq('a run still open is not cached, it is read again', pane.indexOf("outcome.state !== 'open'") >= 0, true)
eq('the page has two tabs, Workflow and Sessions: no Journal tab, no Webhook tab', src.indexOf("'data-kb': 'tab-flow'") >= 0 && src.indexOf("'data-kb': 'tab-sessions'") >= 0 && src.indexOf("'data-kb': 'tab-journal'") < 0 && src.indexOf("tab === 'journal'") < 0 && src.indexOf("tab === 'hook'") < 0, true)
eq('the Sessions pane is one pane per automation', src.indexOf("key: t.id,") >= 0 && src.indexOf('KbRunsPane, {') >= 0, true)
eq('what the Journal said stays, under the run it is about: who ran (the model and why) in the header, what it used, the approvals that were asked, the lessons', src.indexOf("'data-kb': 'run-about'") >= 0 && src.indexOf("kbt('tasks.runs.ranwith')") >= 0 && src.indexOf("kbt('tasks.journal.why')") >= 0 && src.indexOf("kbt('tasks.journal.approvals')") >= 0 && src.indexOf("'data-kb': 'journal-lesson'") >= 0, true)
eq('every run stays in the list: the newest eight, the chosen one whatever its age, and a button to the rest: no run is cut without a word', src.indexOf("moreRuns === true || i < 8 || keys[i] === selKey") >= 0 && src.indexOf("'data-kb': 'runs-all'") >= 0 && src.indexOf("setMoreRuns(true)") >= 0, true)
eq('the card chosen in a graph opens an inspector (how it went, what it did, what it got and gave, what it used); a failed run opens on the step that failed', src.indexOf("'data-kb': 'run-inspector'") >= 0 && src.indexOf('failedIx >= 0 ? failedIx : null') >= 0, true)
eq('the Workflow tab says what the newest runs used, from the journals read: a strip, the model on the cards, a Uses section in the panel of a step', src.indexOf("kbRunUses(t !== null ? t.history : null, wfSums, 5)") >= 0 && src.indexOf("'data-kb': 'uses-strip'") >= 0 && src.indexOf("'data-kb': 'step-uses'") >= 0 && src.indexOf('kbTaskCards(gr.nodes, wfUses)') >= 0, true)
eq('what a step names is matched on its own text, never tied to a tool call', src.indexOf('const kbStepMentions = (text, uses)') >= 0 && src.indexOf('hay.indexOf(n) >= 0') >= 0, true)
eq('the graph of a run is drawn by the shared canvas, with a card per step and a wire per hand-over', src.indexOf('h(KbFlowCanvas, { nodes: runCards, links: runLinks') >= 0, true)
// a local automation counts its runs (never its history lines); one that runs in the cloud counts what its computer reported (test-where-it-runs.mjs holds that half)
eq('the tab counts runs, not history lines', src.indexOf("kbt('tasks.tab.sessions').replace('{n}', String(t.cloud !== null && t.cloud !== undefined && typeof t.cloud === 'object' ? kbwRunsFor(cloudRunsPair[0][t.cloud.computerId], t.id).length : kbRunsOf(t.history).length))") >= 0, true)
eq('the Cards view reads one journal per card (the newest run), through the same reader as the runs pane', src.indexOf("const r = kbRunsOf(t.history)[0]; return kbRunLookup(r)") >= 0 && src.indexOf('React.useEffect(() => kbRunsRead(lastIds,') >= 0 && src.indexOf('React.useEffect(() => kbRunsRead(ids,') >= 0, true)
eq('the Cards view switches an automation through the page, never by itself', src.indexOf("onToggle: (t) => act('toggle', t.id, { active: t.active === false })") >= 0, true)
eq('the lessons are read with an own GET and a skill is asked for with the id alone: the page never sends text to be written', src.indexOf("fetch(kbApiBase() + '/automation-skills?id=' + encodeURIComponent(props.taskId)") >= 0 && src.indexOf("body: JSON.stringify({ id: props.taskId })") >= 0, true)
eq('the lessons card has the three states: written, stable, on its way', ['tasks.lesson.made.auto', 'tasks.lesson.made.manual', 'tasks.lesson.stable', 'tasks.lesson.progress', 'tasks.lesson.soon', 'tasks.lesson.hint'].every((k) => src.indexOf("'" + k + "'") >= 0), true)
eq('the page offers the same choices as the host', (() => { const m2 = /const KB_STABLE_CHOICES = (\[[0-9, ]+\])/.exec(src); return m2 !== null && JSON.stringify(JSON.parse(m2[1])) === JSON.stringify(STABLE_CHOICES) })(), true)
eq('the Sessions pane reads a run as the chat\'s Journal, embedded, with its own graph view as « Advanced »: the shell is the one the workflows-v2 block registers, and a run without a chat keeps the graph', src.indexOf('let kbJournalShell = null') >= 0 && src.indexOf('kbJournalShell = WV2Shell') >= 0 && src.indexOf('const asJournal = selId !== null && kbJournalShell !== null') >= 0 && src.indexOf('embedded: true, classic: h(React.Fragment, null, meta, stage)') >= 0 && src.indexOf('asJournal ? h(kbJournalShell, { key: selId,') >= 0, true)
eq('embedded, the Journal leaves the chat alone: no « Journal » title, no input bar hidden, no scroll reset, and a journal that cannot be read gives the host view', (() => { const shell = src.slice(src.indexOf('function WV2Shell(props) {'), src.indexOf('const WVS_CSS = `')); return shell.indexOf("const embedded = props && props.embedded === true") >= 0 && /if \(embedded\) return undefined\s+const root = document\.documentElement/.test(shell) && /if \(embedded\) return\s+try \{/.test(shell) && shell.indexOf('embedded ? null : El(\'div\', { className: \'wvs-title\' }') >= 0 && shell.indexOf("if (embedded && (D.state === 'error' || D.state === 'empty')) return props.classic") >= 0 })(), true)
eq('the lessons belong to the automation: one card under the open run, whichever way the run is read', src.indexOf('const lessonCard = (() => {') >= 0 && src.indexOf('            lessonCard)),') >= 0 && src.indexOf("'data-kb': 'journal-lesson'") === src.lastIndexOf("'data-kb': 'journal-lesson'"), true)
eq('the old rows of the Sessions tab are gone', src.indexOf('kba-srow') < 0 && src.indexOf('sessionRows') < 0, true)
/* ── The sheet of an automation (its Overview tab) ──────────────────────────────────────────────────────────────────────── */
{
  const none = m.kbAutoSheetOf(null)
  eq('nothing is read as a local automation that asks first, in a new chat each run, with no limit', [none.mode, none.chat, none.approvals, none.maxMinutes, none.onWrite, none.hooked, none.cloud, none.lines], ['cron', 'new', 'ask', 0, 'finish', false, null, 0])
  const f = m.kbAutoSheetOf({
    prompt: '1. First\n\n2. Second\r\n3. Third\n4. Fourth\n5. Fifth', schedule: { mode: 'once', tz: 'Europe/Paris', at: '2026-11-05T09:00' },
    trigger: { type: 'webhook', hookId: 'h' }, sessionMode: 'home', approvals: 'auto', maxMinutes: 30, onPersonWrites: 'stop', needs: ['gmail', '', 7], cloud: { computerId: 'c', name: 'Studio' },
  })
  eq('the prompt shows its first lines, blank ones left out, and counts the others', [f.head, f.more, f.lines], [['1. First', '2. Second', '3. Third'], 2, 5])
  eq('how it starts and where it runs', [f.mode, f.zone, f.hooked, f.chat, f.cloud], ['once', 'Europe/Paris', true, 'home', 'Studio'])
  eq('what it may do and when it stops', [f.approvals, f.maxMinutes, f.onWrite, f.needs], ['auto', 30, 'stop', ['gmail']])
  eq('a webhook-only automation says so', m.kbAutoSheetOf({ schedule: { mode: 'webhook' } }).mode, 'webhook')
  // A reminder (made by automation_remind) has no certification to show; a one-time automation that ran is done, not paused.
  eq('a reminder is told by the recipe the host stamped, and only by it', [m.kbIsReminder({ origin: { by: 'chat', recipe: 'reminder' } }), m.kbIsReminder({ origin: { by: 'kaby', recipe: 'learn' } }), m.kbIsReminder({ origin: null }), m.kbIsReminder({}), m.kbIsReminder(null)], [true, false, false, false, false])
  const once = (o) => Object.assign({ active: false, schedule: { mode: 'once', at: '2026-11-04T09:00' }, lastRun: Z(4, 9, 0), history: [] }, o || {})
  eq('a one-time automation that ran and is off is done', [m.kbOnceDone(once()), m.kbOnceDone(once({ lastRun: null, history: [{ at: Z(4, 9, 0), status: 'fired' }] }))], [true, true])
  eq('...not one that never ran, one that is on, or a cron one that was paused', [m.kbOnceDone(once({ lastRun: null })), m.kbOnceDone(once({ active: true })), m.kbOnceDone(once({ schedule: { mode: 'cron', cron: '0 8 * * *' } })), m.kbOnceDone(null)], [false, false, false, false])
  eq('a limit that is not a whole number of minutes is no limit', [m.kbAutoSheetOf({ maxMinutes: 2.5 }).maxMinutes, m.kbAutoSheetOf({ maxMinutes: -3 }).maxMinutes, m.kbAutoSheetOf({ maxMinutes: '30' }).maxMinutes], [0, 0, 0])
  eq('a short prompt does not fold', [m.kbAutoSheetOf({ prompt: 'one line' }).more, m.KB_ASHEET_HEAD], [0, 3])
  const c = m.kbAutoSheetCostOf(['a', 'b', 'c', 'd'], { a: { costEur: 0.04, tokens: 1000, unpriced: 0 }, b: { costEur: 0.01, tokens: 500, unpriced: 1 }, c: null })
  eq('the cost adds the journals that were read; one that could not be read counts for nothing, one not asked yet is pending (the page says nothing of the sum until none is)', [c.eur, c.tokens, c.unpriced, c.read, c.runs, c.pending], [0.05, 1500, 1, 2, 4, 1])
  eq('no price is no amount, not zero: a free or unpriced model shows its tokens only', m.kbAutoSheetCostOf(['a'], { a: { costEur: null, tokens: 900, unpriced: 0 } }), { eur: null, tokens: 900, unpriced: 0, read: 1, runs: 1, pending: 0 })
  eq('no run, or none read, is nothing to add', [m.kbAutoSheetCostOf([], {}), m.kbAutoSheetCostOf(['a'], {}).read], [{ eur: null, tokens: 0, unpriced: 0, read: 0, runs: 0, pending: 0 }, 0])
}
{
  const sheet = src.slice(src.indexOf('const KbAutoSheet = (props) => {'), src.indexOf("    // The chat's Journal shell, set by the workflows-v2 block further down"))
  eq('the sheet writes nothing: it never calls the host and never acts on a task, its only call is the journal read of the newest runs', sheet.indexOf('host.call') < 0 && sheet.indexOf('act(') < 0 && (sheet.match(/fetch\(/g) || []).length === 1 && sheet.indexOf("'/kybernos/journal?sessionId='") >= 0, true)
  eq('it reads at most the newest five runs, once each (the answer is kept for the session)', [src.indexOf('const KB_ASHEET_RUNS = 5') >= 0, sheet.indexOf('kbAutoSheetCosts.has(id)') >= 0], [true, true])
  eq('whole-chat spend is not charged to an individual shared run', sheet.includes('const ids = sharedCosts ? []') && sheet.includes("kbt('tasks.runs.sharedCost')"), true)
  eq('the page opens on the sheet, and an automation opened from a list lands on it', src.indexOf("const tabPair = React.useState('overview')") >= 0 && src.indexOf("onOpen: (id) => { setDetail(id); setTab('overview'); setNodeSel(null) }") >= 0, true)
  eq('the sheet sends a change to where it is already made: the schedule panel, « Edit in chat »; the webhook uses the page\'s own generator', ['onEdit: () => setModal(t)', 'onEditChat: () => editInChat(t)', 'onCreateHook: () => { setTab(\'flow\'); genHook() }'].every((x) => src.indexOf(x) >= 0), true)
  eq('Where it runs is in the sheet: the page hands the controls over as an element, the sheet unfolds them and itself calls nothing', [src.indexOf('whereBody: h(KbWhereTab, {') >= 0, sheet.indexOf('props.whereBody') >= 0, sheet.indexOf('KbWhereTab') < 0, sheet.indexOf('cloud-link') < 0], [true, true, true, true])
  eq('no colour of its own: the sheet\'s CSS is tokens only', (() => { const css = src.slice(src.indexOf('.kba-sheet{display:flex'), src.indexOf('.kba-flowwrap{flex:1')); return css.length > 200 && !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css) })(), true)
}
eq('the pure block holds no DOM, no network, no React', !/\b(document|window|fetch|React|localStorage)\b/.test(block.replace(/\/\/[^\n]*/g, '')), true)

// The Journal's mode selector (Story / Flow / Advanced) keeps ONE place: the last of its bar, the bar at the right (owner, 2026-11-19: it moved to the left in Advanced).
eq('the Journal mode selector is the last of its bar and the bar sits at the right in every mode, so it does not jump when the mode changes', [
  /\.wvs-bar\{display:flex;align-items:center;justify-content:flex-end;/.test(src),
  /\.wvs-bar > \.wvs-seg\{order:99\}/.test(src),
  // the three modes and the reading state all draw the selector inside a `wvs-bar` (no other wrapper that could put it somewhere else)
  (src.match(/El\('div', \{ className: 'wvs-bar' \}, seg/g) || []).length === 3,
], [true, true, true])

if (fails > 0) { console.log('\n' + fails + ' FAILED'); process.exit(1) }
console.log('\nALL PASS')

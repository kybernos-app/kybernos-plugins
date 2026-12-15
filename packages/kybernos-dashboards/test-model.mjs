// kybernos-dashboards: the pure model. `cd packages/kybernos-dashboards && node test-model.mjs`
import * as M from './model.mjs'
import { PARTS, NOW } from './lib-fixtures.mjs'
import { sampleParts } from './sample.mjs'

let fail = 0
let passed = 0
const ok = (name, cond, detail) => {
  if (cond) { passed++; return }
  fail++
  console.log('FAIL ' + name + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail)))
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ── helpers ──────────────────────────────────────────────────────────────────
ok('slug: accents and punctuation', M.slug('Coût & Tokens (14 j)') === 'cout-tokens-14-j')
ok('slug: empty falls back', M.slug('') === 'dashboard' && M.slug('???', 'x') === 'x')
ok('slug: bounded', M.slug('a'.repeat(300)).length <= M.LIMITS.name)
ok('dayKey is local YYYY-MM-DD', M.dayKey(new Date(2026, 9, 5, 23, 59).getTime()) === '2026-10-05')

// ── validate ─────────────────────────────────────────────────────────────────
{
  const r = M.validateDashboard('nope')
  ok('a non-object is refused, with an empty dashboard to show', r.ok === false && r.dashboard.widgets.length === 0 && r.errors.length === 1)
  const e = M.validateDashboard({})
  ok('an empty object is a valid empty dashboard', e.ok === true && e.dashboard.name === 'Dashboard' && e.dashboard.widgets.length === 0 && e.errors.length === 0)
}
{
  const r = M.validateDashboard({
    name: '  Mine  ', desc: 'x'.repeat(500),
    widgets: [
      { type: 'card', title: 'T', source: { provider: 'usage.daily', params: { days: 7, bogus: 1 } }, metric: { agg: 'sum', field: 'tokens' }, w: 99, h: 0 },
      { type: 'nope' },
      'not an object',
      { type: 'chart', title: 'no x', source: { provider: 'usage.daily' } },
      { type: 'chart', x: 'day', source: { provider: 'does.not.exist' } },
      { type: 'list', source: { provider: 'automations.runs' } },
      { type: 'sankey', stages: ['a'], source: { provider: 'usage.daily' } },
      { type: 'flow', nodes: [] },
      { type: 'carousel', source: { provider: 'deliverables.list' } },
      { type: 'kanban', source: { provider: 'automations.list' }, groupBy: 'state', label: 'name' },
      { type: 'note', text: 'hello', tint: 'neon' },
    ],
  })
  const d = r.dashboard
  ok('name trimmed and desc bounded', d.name === 'Mine' && d.desc.length <= M.LIMITS.desc)
  ok('only valid widgets are kept', same(d.widgets.map((w) => w.type), ['card', 'note']), d.widgets.map((w) => w.type))
  ok('each dropped widget explains itself', r.errors.length >= 9, r.errors)
  ok('an unknown provider names the known ones', r.errors.some((e) => e.includes('unknown source') && e.includes('usage.daily')))
  const c = d.widgets[0]
  ok('size is clamped into the grid (a card keeps at least 2 rows so its value never overlaps its title)', c.w === 12 && c.h === 2)
  ok('only declared params survive', same(c.source.params, { days: 7 }) && r.errors.some((e) => e.includes('has no parameter')))
  ok('a bad tint becomes no tint', d.widgets[1].tint === '')
  ok('a bound kanban needs columns', r.errors.some((e) => e.includes('needs columns')))
}
{
  const many = []
  for (let i = 0; i < 40; i++) many.push({ type: 'note', text: String(i) })
  const r = M.validateDashboard({ widgets: many })
  ok('widgets are capped', r.dashboard.widgets.length === M.LIMITS.widgets && r.errors.some((e) => e.includes('only the first')))
  ok('ids are unique', new Set(r.dashboard.widgets.map((w) => w.id)).size === r.dashboard.widgets.length)
  const dup = M.validateDashboard({ widgets: [{ type: 'note', id: 'a' }, { type: 'note', id: 'a' }, { type: 'note', id: 'A' }] })
  ok('duplicate ids are made unique, never dropped', same(dup.dashboard.widgets.map((w) => w.id), ['a', 'a-2', 'a-3']), dup.dashboard.widgets.map((w) => w.id))
}
{
  const r = M.validateDashboard({ widgets: [
    { type: 'flow', nodes: [{ id: 'A b', t: 'One' }, { id: 'two', t: 'Two', s: 'ok' }, { id: 'two', t: 'Dup' }], edges: [['a-b', 'two'], ['a-b', 'ghost'], ['two', 'a-b', 'f']] },
    { type: 'kanban', manual: true, cols: [{ t: 'To do', c: [['Task', 'sub'], 'plain'] }] },
    { type: 'note', check: [['one', 1], 'two', ['three', 0]] },
    { type: 'sankey', stages: ['provider', 'model', 'x', 'y'], value: 'tokens', source: { provider: 'usage.daily' } },
  ] })
  const [f, k, n, s] = r.dashboard.widgets
  ok('flow node ids are slugged and unique', same(f.nodes.map((x) => x.id), ['a-b', 'two', 'two-2']), f.nodes.map((x) => x.id))
  ok('flow edges must join existing nodes', same(f.edges, [['a-b', 'two', ''], ['two', 'a-b', 'f']]), f.edges)
  ok('manual kanban keeps cards as [title, sub]', same(k.cols[0].c, [['Task', 'sub'], ['plain', '']]), k.cols)
  ok('checklist items are [text, done]', same(n.check, [['one', 1], ['two', 0], ['three', 0]]), n.check)
  ok('sankey keeps at most three stages', s.stages.length === 3)
}
{
  const r = M.validateDashboard({ widgets: [{ type: 'card', title: 'x', source: { provider: 'usage.daily' }, spark: { x: 'day', y: 'tokens' }, alertAbove: 3, sub: { template: '{v} out', state: 'bogus', warnAbove: 2 } }] })
  const c = r.dashboard.widgets[0]
  ok('card spark, alert and sub are normalised', c.spark.x === 'day' && c.spark.agg === 'sum' && c.alertAbove === 3 && c.sub.state === undefined && c.sub.warnAbove === 2, c)
}

// ── inspect ──────────────────────────────────────────────────────────────────
{
  const d = M.validateDashboard({ widgets: [
    { type: 'chart', title: 'a', x: 'dayy', y: 'tokens', source: { provider: 'usage.daily' }, w: 3 },
    { type: 'chart', title: 'b', x: 'day', y: 'model', agg: 'sum', source: { provider: 'usage.daily' } },
    { type: 'card', title: 'c', metric: { agg: 'sum', field: 'automation' }, source: { provider: 'automations.runs' } },
    { type: 'note' },
    { type: 'chart', title: 'd', kind: 'donut', x: 'model', y: 'tokens', series: 'provider', source: { provider: 'usage.daily' } },
    { type: 'chart', title: 'e', x: 'team', y: 'lessons', source: { provider: 'teams.lessons', params: {} } },
  ] }).dashboard
  const w = M.inspectDashboard(d)
  ok('a field that is not a column is named with the real columns', w.some((x) => x.includes('"dayy" is not a column of usage.daily') && x.includes('day, model')), w)
  ok('a number asked of a text column is flagged', w.some((x) => x.includes('"model"') && x.includes('not a number')), w)
  ok('sum over a text column in a card is flagged', w.some((x) => x.includes('metric.field') && x.includes('automation')), w)
  ok('a narrow chart is flagged', w.some((x) => x.includes('narrower than 4')), w)
  ok('an empty note is flagged', w.some((x) => x.includes('the note is empty')), w)
  ok('a donut with a series is flagged', w.some((x) => x.includes('donut ignores series')), w)
  ok('a clean dashboard has no warning', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'chart', title: 'ok', x: 'day', y: 'tokens', series: 'model', kind: 'stacked', source: { provider: 'usage.daily' }, w: 8 }] }).dashboard).length === 0)
  ok('an empty dashboard says so', same(M.inspectDashboard(M.emptyDashboard()), ['the dashboard has no widget yet']))
}

// ── providers ────────────────────────────────────────────────────────────────
for (const id of M.PROVIDER_IDS) {
  const p = M.PROVIDERS[id]
  const plan = M.planFor({ provider: id, params: {} }, NOW)
  ok(id + ': a plan with at least one same-origin request', plan.length > 0 && plan.every((r) => r.path.startsWith('/') && (r.method === 'GET' || r.method === 'POST')), plan)
  const t = M.buildTable({ provider: id, params: {} }, PARTS[id], NOW)
  ok(id + ': builds a table from its fixture', t.rows.length > 0, t.rows.length)
  const ids = p.columns.map((c) => c.id)
  ok(id + ': every row only uses declared columns' + (p.open === true ? ' (an open source may add the item\'s own fields)' : ''), p.open === true || t.rows.every((r) => Object.keys(r).every((k) => ids.includes(k))), t.rows[0])
  ok(id + ': every declared column is present on each row', t.rows.every((r) => ids.every((k) => k in r)), t.rows[0])
  ok(id + ': numeric columns hold finite numbers' + (p.sparse === true ? ' (or nothing: \'\')' : ''), t.rows.every((r) => p.columns.filter((c) => c.type === 'number').every((c) => (typeof r[c.id] === 'number' && Number.isFinite(r[c.id])) || (p.sparse === true && r[c.id] === ''))), t.rows[0])
  const empty = M.buildTable({ provider: id, params: {} }, {}, NOW)
  ok(id + ': an empty answer is an empty table, not a throw', empty.rows.length === 0 && Array.isArray(empty.columns))
  const junk = M.buildTable({ provider: id, params: {} }, { summary: 42, tasks: 'x', load: [], state: null, skills: true, index: {}, occurrences: 7 }, NOW)
  ok(id + ': junk answers never throw', Array.isArray(junk.rows))
}
{
  const t = M.buildTable({ provider: 'usage.daily', params: { days: 14 } }, PARTS['usage.daily'], NOW)
  ok('usage.daily: model and provider are split', t.rows.some((r) => r.provider === 'anthropic' && r.model === 'sonnet-5-5'))
  ok('usage.daily: tokens add the four counters', t.rows.every((r) => r.tokens === r.input + r.output + r.cache_read + r.cache_write))
  ok('usage.daily: the day axis is the whole period', t.meta.xDomain.field === 'day' && t.meta.xDomain.values.length === 14 && t.meta.xDomain.values[13] === M.dayKey(NOW), t.meta.xDomain)
  ok('usage.daily: undated usage is called out', t.meta.note.includes('before'))
  ok('usage.daily: days is bounded in the plan', M.planFor({ provider: 'usage.daily', params: { days: 9999 } }, NOW)[0].path.endsWith('days=120') && M.planFor({ provider: 'usage.daily', params: { days: -4 } }, NOW)[0].path.endsWith('days=1'))
}
{
  const t = M.buildTable({ provider: 'automations.runs', params: { days: 14 } }, PARTS['automations.runs'], NOW)
  ok('automations.runs: statuses are mapped', t.rows.some((r) => r.state === 'done') && t.rows.some((r) => r.state === 'failed') && t.rows.some((r) => r.state === 'queued'))
  ok('automations.runs: newest first', t.rows.every((r, i) => i === 0 || t.rows[i - 1].at >= r.at))
  ok('automations.runs: the period cuts old runs', M.buildTable({ provider: 'automations.runs', params: { days: 1 } }, PARTS['automations.runs'], NOW).rows.length < t.rows.length)
  const l = M.buildTable({ provider: 'automations.list', params: {} }, PARTS['automations.list'], NOW)
  const by = (id) => l.rows.find((r) => r.id === id)
  ok('automations.list: last result per automation', by('morning-digest').state === 'done' && by('weekly-post').state === 'paused' && by('new-one').state === 'none', l.rows.map((r) => r.id + ':' + r.state))
  ok('automations.list: failed runs kept are counted', by('morning-digest').failed === 1 && by('morning-digest').runs === 4)
}
{
  const t = M.buildTable({ provider: 'automations.timeline', params: {} }, PARTS['automations.timeline'], NOW)
  ok('automations.timeline: a week of seven days Monday first', t.meta.xDomain.values.length === 7 && t.meta.xDomain.values[0] === '2026-10-12' && t.meta.xDomain.values[6] === '2026-10-18', t.meta.xDomain.values)
  ok('automations.timeline: past runs and planned runs', t.rows.some((r) => r.state === 'done') && t.rows.some((r) => r.state === 'upcoming'))
  ok('automations.timeline: only this week', t.rows.every((r) => r.day >= '2026-10-12' && r.day <= '2026-10-18'), t.rows.map((r) => r.day))
  ok('automations.timeline: planned runs carry the automation name', t.rows.filter((r) => r.state === 'upcoming').every((r) => r.automation !== r.id || r.id === ''), t.rows[0])
  const plan = M.planFor({ provider: 'automations.timeline', params: {} }, NOW)
  ok('automations.timeline: asks the occurrences route from now to Sunday night', plan.length === 2 && plan[1].path.includes('/kybernos/tasks/occurrences?from=') && plan[1].path.includes('to='), plan[1].path)
  const prev = M.buildTable({ provider: 'automations.timeline', params: { weekOffset: -1 } }, PARTS['automations.timeline'], NOW)
  ok('automations.timeline: last week shows no planned run', prev.rows.every((r) => r.state !== 'upcoming') && prev.meta.xDomain.values[0] === '2026-10-05')
}
{
  const t = M.buildTable({ provider: 'teams.list', params: {} }, PARTS['teams.list'], NOW)
  ok('teams.list: name, roles and declared skills', t.rows[0].team === 'Release' && t.rows[0].roles === 2 && t.rows[0].skills === 2 && t.rows.length === 3)
  const d = M.buildTable({ provider: 'deliverables.list', params: { limit: 2 } }, PARTS['deliverables.list'], NOW)
  ok('deliverables.list: limit and newest first, kinds from extensions', d.rows.length === 2 && d.rows[0].name.startsWith('q4') && d.rows[0].kind === 'pptx' && d.rows[1].kind === 'document', d.rows)
  const r = M.buildTable({ provider: 'sessions.runs', params: {} }, PARTS['sessions.runs'], NOW)
  ok('sessions.runs: folder name, untitled sessions get an id prefix', r.rows[0].workspace === 'kybernos-plugins' && r.rows[1].title === 'bbbbbbbb' && r.rows[2].workspace === '', r.rows)
  const s = M.buildTable({ provider: 'skills.list', params: {} }, PARTS['skills.list'], NOW)
  ok('skills.list: inactive and colliding skills are marked', s.rows.find((x) => x.skill === 'airtable-sales-ops').active === 'no' && s.rows.find((x) => x.skill === 'docx').collision === 'yes')
}
ok('an unknown provider is a harmless empty table', M.buildTable({ provider: 'x' }, {}, NOW).rows.length === 0 && M.planFor({ provider: 'x' }, NOW).length === 0)
ok('period support is declared per provider', M.supportsPeriod('usage.daily') === true && M.supportsPeriod('teams.list') === false && M.supportsPeriod('nope') === false)

// ── query ────────────────────────────────────────────────────────────────────
{
  const rows = [{ a: 'x', n: 1, s: 'Alpha' }, { a: 'y', n: 5, s: 'beta' }, { a: 'x', n: 3, s: '' }, { a: 'z', n: 10, s: 'Alphabet' }]
  const w = (c) => M.applyWhere(rows, c).map((r) => r.n)
  ok('where =, case-insensitive', same(w([{ field: 'a', op: '=', value: 'X' }]), [1, 3]))
  ok('where !=, in, not_in', same(w([{ field: 'a', op: '!=', value: 'x' }]), [5, 10]) && same(w([{ field: 'a', op: 'in', value: ['y', 'z'] }]), [5, 10]) && same(w([{ field: 'a', op: 'not_in', value: ['y', 'z'] }]), [1, 3]))
  ok('where numeric comparisons', same(w([{ field: 'n', op: '>', value: 3 }]), [5, 10]) && same(w([{ field: 'n', op: '<=', value: 3 }]), [1, 3]))
  ok('where contains, empty, not_empty', same(w([{ field: 's', op: 'contains', value: 'alph' }]), [1, 10]) && same(w([{ field: 's', op: 'empty' }]), [3]) && same(w([{ field: 's', op: 'not_empty' }]), [1, 5, 10]))
  ok('where conditions are ANDed', same(w([{ field: 'a', op: '=', value: 'x' }, { field: 'n', op: '>', value: 1 }]), [3]))
  ok('no where keeps everything', M.applyWhere(rows, undefined).length === 4 && M.applyWhere(rows, []).length === 4)
  ok('aggregate: sum avg min max last count distinct', M.aggregate(rows, 'sum', 'n') === 19 && M.aggregate(rows, 'avg', 'n') === 4.75 && M.aggregate(rows, 'min', 'n') === 1 && M.aggregate(rows, 'max', 'n') === 10 && M.aggregate(rows, 'last', 'n') === 10 && M.aggregate(rows, 'count') === 4 && M.aggregate(rows, 'distinct', 'a') === 3)
  ok('aggregate: empty input is 0, never NaN', M.aggregate([], 'avg', 'n') === 0 && M.aggregate([], 'max', 'n') === 0 && M.aggregate([{ n: 'abc' }], 'sum', 'n') === 0)
}
ok('formatNumber: thousands, compact, percent', M.formatNumber(1234567.8, 'number') === '1.2M' && M.formatNumber(1234, 'number') === '1,234' && M.formatNumber(12.34, 'number') === '12.3' && M.formatNumber(15000, 'compact') === '15k' && M.formatNumber(2400000, 'compact') === '2.4M' && M.formatNumber(42.04, 'percent') === '42%' && M.formatNumber(NaN, 'number') === '0')

// ── shapers ──────────────────────────────────────────────────────────────────
const widget = (raw) => M.validateDashboard({ widgets: [raw] }).dashboard.widgets[0]
const tableOf = (id, params) => M.buildTable({ provider: id, params: params || {} }, PARTS[id], NOW)
{
  const t = tableOf('usage.daily', { days: 14 })
  const w = widget({ type: 'card', title: 'Tokens', source: { provider: 'usage.daily' }, metric: { agg: 'sum', field: 'tokens' }, format: 'compact', sub: { template: '{v} output', metric: { agg: 'sum', field: 'output' } }, spark: { x: 'day', y: 'tokens', agg: 'sum' } })
  const c = M.cardData(t, w)
  const total = t.rows.reduce((a, r) => a + r.tokens, 0)
  ok('card: the value is the aggregate', c.value === total && c.text === M.formatNumber(total, 'compact'), c)
  ok('card: the sub line fills its template', c.sub === M.formatNumber(t.rows.reduce((a, r) => a + r.output, 0), 'number') + ' output', c.sub)
  ok('card: the sparkline has one point per day, in order', c.spark.length === 14 && c.spark[13] > 0, c.spark)
  const a = M.cardData(tableOf('automations.list'), widget({ type: 'card', title: 'f', source: { provider: 'automations.list' }, metric: { agg: 'count', where: [{ field: 'state', op: '=', value: 'failed' }] }, alertAbove: 0 }))
  ok('card: alertAbove turns it amber', a.value === 0 && a.st === 'ok')
  const b = M.cardData(tableOf('automations.runs', { days: 14 }), widget({ type: 'card', title: 'f', source: { provider: 'automations.runs' }, metric: { agg: 'count', where: [{ field: 'state', op: '=', value: 'failed' }] }, alertAbove: 0 }))
  ok('card: and stays amber while there is something to look at', b.value === 1 && b.st === 'warn', b)
  const e = M.cardData(M.buildTable({ provider: 'usage.daily' }, {}, NOW), w)
  ok('card: an empty source is flagged empty, value 0', e.empty === true && e.value === 0 && e.spark.every((v) => v === 0))
}
{
  const t = tableOf('usage.daily', { days: 14 })
  const st = M.chartData(t, widget({ type: 'chart', kind: 'stacked', x: 'day', y: 'tokens', series: 'model', source: { provider: 'usage.daily' } }))
  ok('chart stacked: one label per day of the period, oldest first', st.labels.length === 14 && st.labels[0].key < st.labels[13].key)
  ok('chart stacked: one series per model, biggest first', st.series.length === 3 && st.series[0].name === 'sonnet-5-5', st.series.map((s) => s.name))
  ok('chart stacked: totals are the sum of the series', st.totals.every((tot, i) => Math.abs(tot - st.series.reduce((a, s) => a + s.values[i], 0)) < 1e-6))
  ok('chart stacked: a day without usage is a zero', st.series.every((s) => s.values.length === 14))
  const grand = st.totals.reduce((a, b) => a + b, 0)
  ok('chart stacked: nothing is lost', grand === t.rows.reduce((a, r) => a + r.tokens, 0))
  const many = { columns: [{ id: 'x', type: 'string' }, { id: 's', type: 'string' }, { id: 'v', type: 'number' }], rows: [], meta: { xDomain: null } }
  for (let i = 0; i < 9; i++) many.rows.push({ x: 'a', s: 's' + i, v: 10 - i })
  const folded = M.chartData(many, widget({ type: 'chart', kind: 'stacked', x: 'x', y: 'v', series: 's', source: { provider: 'usage.daily' } }))
  ok('chart: more than six series fold into Other', folded.series.length === 6 && folded.series[5].name === 'Other' && folded.series[5].values[0] === (10 - 5) + (10 - 6) + (10 - 7) + (10 - 8), folded.series.map((s) => s.name + ':' + s.values[0]))
  const bars = M.chartData(t, widget({ type: 'chart', kind: 'bars', x: 'model', y: 'tokens', source: { provider: 'usage.daily' }, limit: 2 }))
  ok('chart bars: ranked, capped, the rest folded', bars.labels.length === 2 && bars.labels[1].other === true && bars.labels[0].other !== true && bars.series[0].values[0] >= bars.series[0].values[1], bars.labels)
  const all = M.chartData(t, widget({ type: 'chart', kind: 'bars', x: 'model', y: 'tokens', source: { provider: 'usage.daily' }, limit: 8 }))
  ok('chart bars: sorted by value, descending', all.series[0].values.every((v, i, a) => i === 0 || a[i - 1] >= v), all.series[0].values)
  const donut = M.chartData(t, widget({ type: 'chart', kind: 'donut', x: 'provider', y: 'tokens', source: { provider: 'usage.daily' } }))
  ok('chart donut: a share per provider', donut.labels.length === 3 && Math.abs(donut.totals.reduce((a, b) => a + b, 0) - t.rows.reduce((a, r) => a + r.tokens, 0)) < 1e-6)
  const cnt = M.chartData(tableOf('automations.runs', { days: 14 }), widget({ type: 'chart', kind: 'stacked', x: 'day', series: 'state', source: { provider: 'automations.runs' } }))
  ok('chart: without y it counts rows', cnt.series.some((s) => s.name === 'failed') && cnt.totals.reduce((a, b) => a + b, 0) === tableOf('automations.runs', { days: 14 }).rows.length)
  ok('states keep their meaning in a chart: done green, failed red, queued amber', M.stateTone('done') === 'ok' && M.stateTone('failed') === 'err' && M.stateTone('queued') === 'warn' && M.stateTone('paused') === 'mute' && M.stateTone('x') === undefined)
  ok('chart: a series split by a state column carries the tones, a model column does not', cnt.series.filter((s) => s.name === 'failed').every((s) => s.tone === 'err') && cnt.series.some((s) => s.tone === 'ok') && st.series.every((s) => s.tone === undefined), cnt.series.map((s) => s.name + ':' + s.tone))
  const byState = M.chartData(tableOf('automations.runs', { days: 14 }), widget({ type: 'chart', kind: 'donut', x: 'state', source: { provider: 'automations.runs' } }))
  ok('chart: a donut of states is toned slice by slice', byState.labels.some((l) => l.key === 'failed' && l.tone === 'err') && byState.labels.some((l) => l.tone === 'ok'), byState.labels)
  const none = M.chartData(M.buildTable({ provider: 'usage.daily' }, {}, NOW), widget({ type: 'chart', kind: 'columns', x: 'day', y: 'tokens', source: { provider: 'usage.daily' } }))
  ok('chart: empty data is flagged empty', none.empty === true && none.labels.length === 0)
}
{
  const t = tableOf('automations.runs', { days: 14 })
  const w = widget({ type: 'list', label: 'automation', sub: 'error', when: 'at', state: 'state', source: { provider: 'automations.runs' }, sort: '-at', limit: 3, failedChip: true })
  const all = M.listData(t, w)
  ok('list: limited and sorted', all.length === 3 && all[0].whenType === 'time')
  ok('list: the type of the sub and when columns is kept so the page can format a date', all[0].whenType === 'time' && M.listData(tableOf('usage.sessions', { days: 14 }), widget({ type: 'list', label: 'title', sub: 'day', when: 'seen', source: { provider: 'usage.sessions' } }))[0].subType === 'date')
  const failed = M.listData(t, w, 'failed')
  ok('list: the Failed chip keeps failures only', failed.length > 0 && failed.every((r) => r.state === 'failed'), failed)
  const k = M.kanbanData(tableOf('automations.list'), widget({ type: 'kanban', groupBy: 'state', label: 'name', sub: 'schedule', columns: [{ value: 'failed', label: 'Failed' }, { value: 'done', label: 'Done' }, { value: 'none', label: 'Never' }, { value: 'paused', label: 'Paused' }], source: { provider: 'automations.list' } }))
  ok('kanban: cards land in the column of their state', k.length === 4 && k[1].total === 3 && k[2].total === 1 && k[3].cards[0].title === 'Draft weekly post', k.map((c) => c.title + ':' + c.total))
  const m = M.kanbanData({ rows: [] }, widget({ type: 'kanban', manual: true, cols: [{ t: 'A', c: [['x', 'y']] }, { t: 'B', c: [] }] }))
  ok('kanban: a manual board is its own data', m.length === 2 && m[0].cards[0].title === 'x' && m[1].total === 0)
  const cal = M.calendarData(tableOf('automations.timeline'), widget({ type: 'calendar', at: 'at', label: 'automation', state: 'state', source: { provider: 'automations.timeline' } }), NOW)
  ok('calendar: seven days, today marked, Monday first', cal.length === 7 && cal[0].key === '2026-10-12' && cal[1].today === true && cal.filter((d) => d.today).length === 1, cal.map((d) => d.key))
  ok('calendar: events are in time order with HH:MM', cal.every((d) => d.events.every((e, i) => /^\d\d:\d\d$/.test(e.time) && (i === 0 || d.events[i - 1].time <= e.time))))
  ok('calendar: past and planned runs both appear', cal.some((d) => d.events.some((e) => e.state === 'done')) && cal.some((d) => d.events.some((e) => e.state === 'upcoming')))
  const car = M.carouselData(tableOf('deliverables.list'), widget({ type: 'carousel', label: 'name', sub: 'workspace', kind: 'kind', source: { provider: 'deliverables.list' }, limit: 3 }))
  ok('carousel: cards from rows', car.length === 3 && car[0].title.startsWith('q4') && car[0].kind === 'pptx')
}
{
  const t = tableOf('usage.daily', { days: 14 })
  const s = M.sankeyData(t, widget({ type: 'sankey', stages: ['provider', 'model'], value: 'tokens', source: { provider: 'usage.daily' } }))
  const total = t.rows.reduce((a, r) => a + r.tokens, 0)
  ok('sankey: two columns, flow conserved', s.cols.length === 2 && Math.abs(s.total - total) < 1e-6 && s.links.length > 0 && Math.abs(s.links.reduce((a, l) => a + l[4], 0) - total) < 1e-6, s.total)
  ok('sankey: links join adjacent columns by index', s.links.every((l) => l[2] === l[0] + 1 && s.cols[l[0]][l[1]] !== undefined && s.cols[l[2]][l[3]] !== undefined))
  ok('sankey: no value counts rows', M.sankeyData(t, widget({ type: 'sankey', stages: ['provider', 'model'], source: { provider: 'usage.daily' } })).total === t.rows.length)
  ok('sankey: empty data is flagged', M.sankeyData(M.buildTable({ provider: 'usage.daily' }, {}, NOW), widget({ type: 'sankey', stages: ['provider', 'model'], source: { provider: 'usage.daily' } })).empty === true)
}
ok('sourcesOf lists each provider once with its widgets', same(M.sourcesOf({ widgets: [{ id: 'a', source: { provider: 'usage.daily' } }, { id: 'b', source: { provider: 'usage.daily' } }, { id: 'c' }] }).map((s) => s.provider + ':' + s.widgets.join('+')), ['usage.daily:a+b']))
ok('describeCatalogue names every provider and widget type', M.PROVIDER_IDS.every((id) => M.describeCatalogue().providers.includes(id)) && M.WIDGET_TYPES.every((t) => M.describeCatalogue().widgets.includes('- ' + t + ' ')))

// ── usage.models, usage.totals, top, per, table, heatmap ───────────────────────
{
  const mt = M.buildTable({ provider: 'usage.models', params: { days: 14 } }, PARTS['usage.models'], NOW)
  const all = mt.rows.reduce((a, r) => a + r.tokens, 0)
  ok('usage.models: one row per model, biggest first, shares add up to 100', mt.rows.length === 3 && mt.rows[0].tokens >= mt.rows[1].tokens && Math.abs(mt.rows.reduce((a, r) => a + r.share, 0) - 100) < 0.5 && mt.rows[0].provider === 'anthropic', mt.rows.map((r) => [r.model, r.share]))
  ok('usage.models: input + output + cache = tokens on every row', mt.rows.every((r) => r.tokens === r.input + r.output + r.cache_read + r.cache_write) && all > 0)
  ok('usage.models: no models, no rows', M.buildTable({ provider: 'usage.models' }, { summary: { daily: [], models: {} } }, NOW).rows.length === 0)
  const tt = M.buildTable({ provider: 'usage.totals', params: { days: 14 } }, PARTS['usage.totals'], NOW)
  ok('usage.totals: one row, the count of sessions is the ledger\'s, not the 40 listed', tt.rows.length === 1 && tt.rows[0].sessions === 121 && tt.rows[0].models === 3 && tt.rows[0].tokens === all, tt.rows[0])
  ok('usage.totals: active days are the days with tokens', tt.rows[0].active_days > 0 && tt.rows[0].active_days <= 14, tt.rows[0].active_days)
  ok('usage.totals: an older host (no sessionCount) falls back to the list', M.buildTable({ provider: 'usage.totals' }, { summary: { daily: [], models: {}, sessions: [{}, {}] } }, NOW).rows[0].sessions === 2)
  ok('usage.totals: an unreadable answer is an empty table', M.buildTable({ provider: 'usage.totals' }, {}, NOW).rows.length === 0)

  const top = M.validateDashboard({ widgets: [{ type: 'card', title: 'Fav', source: { provider: 'usage.models', params: { days: 14 } }, metric: { agg: 'top', field: 'model', by: 'tokens' }, sub: { template: '{v}% of all tokens', metric: { agg: 'max', field: 'share' } } }] }).dashboard.widgets[0]
  const cd = M.cardData(mt, top)
  ok('card top: names the model that weighs most', cd.label === mt.rows[0].model && cd.text === mt.rows[0].model, [cd.label, cd.text])
  ok('card top: the sub line keeps its number', cd.sub === Math.round(mt.rows[0].share * 10) / 10 + '% of all tokens' || cd.sub === mt.rows[0].share + '% of all tokens', cd.sub)
  ok('card top: without by it is the most frequent value', M.cardData(M.buildTable({ provider: 'usage.daily', params: { days: 14 } }, PARTS['usage.daily'], NOW), M.validateDashboard({ widgets: [{ type: 'card', source: { provider: 'usage.daily' }, metric: { agg: 'top', field: 'model' } }] }).dashboard.widgets[0]).label !== '')
  ok('card top: inspect asks for a field', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'card', title: 'x', source: { provider: 'usage.daily' }, metric: { agg: 'top' } }] }).dashboard).some((w) => w.includes('top') && w.includes('metric.field')))
  const per = M.validateDashboard({ widgets: [{ type: 'card', title: 'x', source: { provider: 'usage.totals' }, metric: { agg: 'sum', field: 'tokens' }, per: 22000 }, { type: 'card', title: 'y', source: { provider: 'usage.totals' }, metric: { agg: 'sum', field: 'tokens' }, per: -4 }] }).dashboard.widgets
  const tot = tt.rows[0].tokens
  ok('card per: the number is divided, a bad divisor is ignored', Math.abs(M.cardData(tt, per[0]).value - tot / 22000) < 1e-9 && per[1].per === undefined && M.cardData(tt, per[1]).value === tot)

  const tb = M.validateDashboard({ widgets: [{ type: 'table', title: 'Models', source: { provider: 'usage.models', params: { days: 14 } }, columns: [{ field: 'model', label: 'Model' }, { field: 'output', label: 'Out', format: 'compact', bar: true }, { field: 'share', format: 'percent' }, { field: '' }], sort: '-tokens', limit: 2, swatch: true }] })
  const tw = tb.dashboard.widgets[0]
  ok('table: columns are cleaned, an empty field dropped, defaults filled', tw.type === 'table' && tw.columns.length === 3 && tw.columns[1].bar === true && tw.columns[2].format === 'percent' && tw.columns[0].format === 'compact' && tw.swatch === true && tw.limit === 2, tw)
  const ti = M.validateDashboard({ widgets: [{ type: 'table', title: 'Captures', source: { provider: 'db.rows' }, columns: [{ field: 'title' }, { field: 'screenshot', format: 'image' }] }] }).dashboard.widgets[0]
  ok('table: format image is kept for a text column holding a picture URL', ti.columns.length === 2 && ti.columns[0].format === 'compact' && ti.columns[1].format === 'image', ti.columns)
  const cardImg = M.validateDashboard({ widgets: [{ type: 'card', source: { provider: 'usage.daily' }, format: 'image' }] }).dashboard.widgets[0]
  ok('card: image is not a number format (a card falls back to number)', cardImg.format === 'number', cardImg.format)
  const td = M.tableData(mt, tw)
  ok('table: sorted, cut, with the label of a column from the source when none is given', td.rows.length === 2 && td.total === 3 && td.columns[2].label === 'Share of all tokens (%)' && td.rows[0][0].v === mt.rows[0].model && td.columns[1].max === Math.max(...mt.rows.slice(0, 2).map((r) => r.output)), td.columns)
  ok('table: a table with no column is refused', M.validateDashboard({ widgets: [{ type: 'table', title: 'x', source: { provider: 'usage.models' }, columns: [] }] }).dashboard.widgets.length === 0)
  ok('table: inspect names a field that is not a column', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'table', title: 'x', source: { provider: 'usage.models' }, columns: [{ field: 'nope' }] }] }).dashboard).some((w) => w.includes('"nope"')))

  // direct sort: a header click only re-orders the rows the widget actually drew (after where, search and limit)
  const local = { columns: [{ id: 'name', type: 'string' }, { id: 'n', type: 'number' }, { id: 'when', type: 'date' }],
    rows: [{ name: 'beta', n: 10, when: '2026-12-02' }, { name: 'Alpha', n: 2, when: '2026-12-03' }, { name: 'gamma', n: null, when: '2026-12-01' }, { name: 'Alpha 2', n: 2, when: '' }], meta: {} }
  const lw = M.validateDashboard({ widgets: [{ type: 'table', title: 'L', source: { provider: 'db.rows' }, columns: [{ field: 'name' }, { field: 'n' }, { field: 'when' }], limit: 3 }] }).dashboard.widgets[0]
  const ld = M.tableData(local, lw)
  const names = (rs) => rs.map((r) => r[0].v).join(',')
  ok('table sort: only the drawn rows (cut by the limit) are re-ordered', ld.rows.length === 3 && names(M.sortTableRows(ld.rows, ld.columns, { field: 'name', dir: 'asc' })) === 'Alpha,beta,gamma', names(M.sortTableRows(ld.rows, ld.columns, { field: 'name', dir: 'asc' })))
  const fullRows = M.tableData(local, Object.assign({}, lw, { limit: 40 }))
  ok('table sort: text ascending and descending, empty cells always last', names(M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'name', dir: 'asc' })) === 'Alpha,Alpha 2,beta,gamma' && names(M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'name', dir: 'desc' })) === 'gamma,beta,Alpha 2,Alpha')
  ok('table sort: numbers compare as numbers, ties keep the natural order and null stays last', names(M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'n', dir: 'asc' })) === 'Alpha,Alpha 2,beta,gamma' && names(M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'n', dir: 'desc' })) === 'beta,Alpha,Alpha 2,gamma')
  ok('table sort: dates compare as dates, empty stays last both ways', names(M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'when', dir: 'asc' })) === 'gamma,beta,Alpha,Alpha 2' && names(M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'when', dir: 'desc' })) === 'Alpha,beta,gamma,Alpha 2')
  ok('table sort: null or an unknown column keeps the natural order, and the input rows are left untouched', M.sortTableRows(fullRows.rows, fullRows.columns, null) === fullRows.rows && M.sortTableRows(fullRows.rows, fullRows.columns, { field: 'nope', dir: 'asc' }) === fullRows.rows && names(fullRows.rows) === 'beta,Alpha,gamma,Alpha 2')

  const hmw = M.validateDashboard({ widgets: [{ type: 'chart', title: 'Days', kind: 'heatmap', x: 'day', y: 'tokens', agg: 'sum', source: { provider: 'usage.daily', params: { days: 14 } } }] }).dashboard
  ok('heatmap: a chart kind, no warning on a date column', hmw.widgets[0].kind === 'heatmap' && M.inspectDashboard(hmw).length === 0, M.inspectDashboard(hmw))
  ok('heatmap: inspect says a text column is not a date', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'chart', title: 'x', kind: 'heatmap', x: 'model', y: 'tokens', source: { provider: 'usage.daily' } }] }).dashboard).some((w) => w.includes('date column')))
  const dd = M.chartData(M.buildTable({ provider: 'usage.daily', params: { days: 14 } }, PARTS['usage.daily'], NOW), hmw.widgets[0])
  ok('heatmap: one total per day of the period, zeros kept', dd.labels.length === 14 && dd.totals.length === 14 && dd.totals.some((v) => v === 0) && dd.totals.some((v) => v > 0))
  ok('shapeOf: a chart tells its kind, a card its sparkline, nothing else is added', JSON.stringify(M.shapeOf({ w: 4, h: 2, type: 'chart', kind: 'heatmap' })) === '{"w":4,"h":2,"type":"chart","kind":"heatmap"}' && M.shapeOf({ w: 3, h: 2, type: 'card', spark: { x: 'day' } }).spark === true && M.shapeOf({ w: 3, h: 2, type: 'list' }).kind === undefined)
}

// ── a flow with live numbers on its nodes ──────────────────────────────────────
{
  const v = M.validateDashboard({ name: 'F', widgets: [{
    type: 'flow', title: 'Pipe',
    nodes: [
      { id: 'run', t: 'Run', s: 'ok', bind: { source: { provider: 'automations.runs', params: { days: 14 } }, metric: { agg: 'count' }, template: '{v} runs' } },
      { id: 'bad', t: 'Failed', s: 'ok', bind: { source: { provider: 'automations.runs', params: { days: 14 } }, metric: { agg: 'count', where: [{ field: 'state', op: '=', value: 'failed' }] }, template: '{v} failed', failAbove: 0 } },
      { id: 'ghost', t: 'Ghost', bind: { source: { provider: 'nope.nothing' }, metric: { agg: 'count' } } },
      { id: 'plain', t: 'Plain', sub: 'by hand' },
    ],
    edges: [['run', 'bad', 'f']],
  }] })
  const f = v.dashboard.widgets[0]
  ok('flow: a bound node keeps its source, metric, template and thresholds', f.nodes[0].bind && f.nodes[0].bind.source.provider === 'automations.runs' && f.nodes[0].bind.template === '{v} runs' && f.nodes[1].bind.failAbove === 0, f.nodes.map((n) => n.bind))
  ok('flow: an unknown source drops the number, not the node', f.nodes.length === 4 && f.nodes[2].bind === undefined && v.errors.some((e) => e.includes('nope.nothing')), v.errors)
  ok('flow: a node with no bind stays as written', f.nodes[3].bind === undefined && f.nodes[3].sub === 'by hand')
  ok('flow: sources are listed once each, keyed', M.flowSources(f).length === 1 && M.flowSources(f)[0].key.startsWith('automations.runs|'), M.flowSources(f))
  ok('sourcesOf: the sources of the nodes count for the flow', same(M.sourcesOf(v.dashboard).map((s) => [s.provider, s.widgets]), [['automations.runs', [f.id]]]), M.sourcesOf(v.dashboard))
  const t = M.buildTable({ provider: 'automations.runs', params: { days: 14 } }, PARTS['automations.runs'], NOW)
  const total = t.rows.length
  const failed = t.rows.filter((r) => r.state === 'failed').length
  const a = M.liveNode(f.nodes[0], t)
  const b = M.liveNode(f.nodes[1], t)
  ok('liveNode: the line is the number, in the template', a.sub === total + ' runs' && a.s === 'ok', a.sub)
  ok('liveNode: a threshold turns the state', failed > 0 ? b.s === 'fail' && b.sub === failed + ' failed' : b.s === 'ok', [b.s, b.sub])
  ok('liveNode: no table keeps the node as written, a plain node is untouched', M.liveNode(f.nodes[0], null) === f.nodes[0] && M.liveNode(f.nodes[3], t) === f.nodes[3])
  ok('liveNode: the saved node is not changed (the page draws a copy)', f.nodes[0].sub === '' && f.nodes[1].s === 'ok')
  ok('inspect: a field that is not a column of the node\'s source is named', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'flow', nodes: [{ id: 'a', t: 'A', bind: { source: { provider: 'usage.daily' }, metric: { agg: 'sum', field: 'nope' } } }] }] }).dashboard).some((w) => w.includes('node "a"') && w.includes('"nope"')))
  ok('inspect: a sum of a text column is named', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'flow', nodes: [{ id: 'a', t: 'A', bind: { source: { provider: 'usage.daily' }, metric: { agg: 'sum', field: 'model' } } }] }] }).dashboard).some((w) => w.includes('not a number')))
  ok('catalogue: the flow documents bind', M.describeCatalogue().widgets.includes('bind:{source'))
}
{
  // a blank cell is a node called (none), not an empty label
  const t = { columns: [], rows: [{ a: 'x', b: '' }, { a: 'y', b: 'z' }], meta: {} }
  const s = M.sankeyData(t, { stages: ['a', 'b'], where: [] })
  ok('sankey: an empty cell is named', s.cols[1].some((n) => n.name === '(none)') && s.cols.every((c) => c.every((n) => n.name !== '')), s.cols)
}

// ── the second round of a provider ──────────────────────────────────────────────────────────────────────────────────────────
{
  ok('a provider with nothing more to ask, and junk, plan no second round', M.planNext({ provider: 'usage.daily', params: {} }, {}, NOW).length === 0 && M.planNext({ provider: 'nope' }, {}, NOW).length === 0 && M.planNext({ provider: 'db.rows', params: {} }, { state: 7 }, NOW).length === 0 && M.planNext(null, null, NOW).length === 0)
  ok('a second round is bounded', M.LIMITS.followUp >= 6 && M.LIMITS.followUp <= 24)
}

// ── db.rows: the rows of one table of a Tables database ──────────────────────────────────────────────────────────────────────────────────────
{
  const P = PARTS['db.rows']
  const src = (params) => ({ provider: 'db.rows', params: params || {} })
  const rows = (params, parts) => M.buildTable(src(params), parts || P, NOW)
  const deal = (t, title) => t.rows.find((r) => r.title === title)
  ok('db.rows: the first round is the state, nothing else', same(M.planFor(src({}), NOW), [{ key: 'state', method: 'GET', path: '/kybernos-db/state' }]))
  ok('db.rows: the second round is the rows of the table and of the table its relation points to (optional)', same(M.planNext(src({ db: 'real-estate', object: 'deal' }), { state: P.state }, NOW), [
    { key: 'rows', method: 'GET', path: '/kybernos-db/records?db=DB1&object=deal' }, { key: 'to:contact', method: 'GET', path: '/kybernos-db/records?db=DB1&object=contact', optional: true }]))
  ok('db.rows: a database is its id or the id of its template; none named is the first; the table defaults to the first', M.planNext(src({ db: 'DB1' }), { state: P.state }, NOW)[0].path.endsWith('db=DB1&object=deal') && M.planNext(src({}), { state: P.state }, NOW)[0].path.endsWith('db=DB1&object=deal'))
  ok('db.rows: no such database or table, nothing more to ask', M.planNext(src({ db: 'nope' }), { state: P.state }, NOW).length === 0 && M.planNext(src({ object: 'ghost' }), { state: P.state }, NOW).length === 0 && M.planNext(src({}), {}, NOW).length === 0)
  ok('db.rows: a table key is encoded, never joined as it comes', (() => { const st = JSON.parse(JSON.stringify(P.state)); st.dbs[0].objects[0].key = 'a&b'; return M.planNext(src({ object: 'a&b' }), { state: st }, NOW)[0].path.includes('object=a%26b') })())
  const t = rows({ db: 'real-estate', object: 'deal' })
  ok('db.rows: one row per live record (a deleted one is left out), with its title and its days', t.rows.length === 3 && deal(t, 'Loft viewing').created === M.dayKey(NOW - 9 * 86400000) && deal(t, 'Loft viewing').updated === M.dayKey(NOW - 9 * 86400000))
  ok('db.rows: a choice gives its label and its key, a checkbox yes or no, a number a number', deal(t, 'Loft viewing').stage === 'Lead' && deal(t, 'Loft viewing').stage_key === 'lead' && deal(t, 'Loft viewing').done === 'no' && deal(t, 'Offer on Elm St').done === 'yes' && deal(t, 'Loft viewing').value === 1200)
  ok('db.rows: a multi-choice gives its labels and its keys', deal(t, 'Offer on Elm St').tags === 'VIP, Repeat buyer' && deal(t, 'Offer on Elm St').tags_key === 'vip, repeat')
  ok('db.rows: a relation is the title of the row it links to, nothing when there is none or the table could not be read', deal(t, 'Loft viewing').contact === 'Noor Hadid' && deal(t, 'Closed sale').contact === '' && deal(rows({ object: 'deal' }, { state: P.state, rows: P.rows }), 'Loft viewing').contact === '')
  ok('db.rows: a date gives the days until it and since it', deal(t, 'Loft viewing').due_in === 2 && deal(t, 'Loft viewing').due_ago === -2 && deal(t, 'Offer on Elm St').due_in === -3)
  ok('db.rows: a field kept back (secret) is no column', !t.columns.some((c) => c.id === 'iban') && t.rows.every((r) => !('iban' in r)))
  ok('db.rows: the stamps keep their time beside their day', deal(t, 'Loft viewing').created_at === new Date(NOW - 9 * 86400000).toISOString() && t.columns.find((c) => c.id === 'created_at').type === 'time')
  ok('db.rows: a file field is a files column, a picture gets its url, a document and an SVG do not', (() => { const rp = JSON.parse(JSON.stringify(P.rows)); rp.records[0].values.file = [{ name: 'photo.png', type: 'image/png', hash: 'a'.repeat(64) }, { name: 'doc.pdf', type: 'application/pdf', hash: 'b'.repeat(64) }, { name: 'drawing.svg', type: 'image/svg+xml', hash: 'c'.repeat(64) }]; const tf = rows({ db: 'real-estate', object: 'deal' }, { state: P.state, rows: rp }); const f = deal(tf, 'Loft viewing').file; return tf.columns.find((c) => c.id === 'file').type === 'files' && f.length === 3 && f[0].url.startsWith('/kybernos-db/file?db=DB1&object=deal&id=D1&field=file&hash=' + 'a'.repeat(64)) && f[1].url === '' && f[2].url === '' && Array.isArray(deal(tf, 'Closed sale').file) && deal(tf, 'Closed sale').file.length === 0 })())
  ok('db.rows: every column is on every row, an empty one is \'\'', t.rows.every((r) => t.columns.every((c) => c.id in r)) && deal(t, 'Closed sale').due === '' && deal(t, 'Closed sale').stock === '')
  ok('db.rows: the columns are typed from the fields (money and number are numbers, a date is a date)', ['value', 'stock', 'due_in'].every((k) => t.columns.find((c) => c.id === k).type === 'number') && t.columns.find((c) => c.id === 'due').type === 'date' && t.columns.find((c) => c.id === 'stage').type === 'string')
  ok('db.rows: order puts the options of a choice on the axis, empty ones too', same(rows({ object: 'deal', order: 'stage' }).meta.xDomain, { field: 'stage', values: ['Lead', 'Offer', 'Won'] }) && rows({ object: 'deal', order: 'title' }).meta.xDomain === null && t.meta.xDomain === null)
  ok('db.rows: diff adds a minus b where both are numbers, and only then', (() => { const d = rows({ object: 'deal', diff: 'stock,reorder' }); return d.columns.some((c) => c.id === 'stock_minus_reorder') && deal(d, 'Loft viewing').stock_minus_reorder === -7 && deal(d, 'Closed sale').stock_minus_reorder === '' && rows({ object: 'deal', diff: 'stock,title' }).columns.every((c) => !c.id.includes('_minus_')) })())
  ok('db.rows: a day text that is no date gives no days', (() => { const st = JSON.parse(JSON.stringify(P.rows)); st.records[0].values.due = 'soon'; return deal(rows({ object: 'deal' }, { state: P.state, rows: st }), 'Loft viewing').due_in === '' })())
  ok('db.rows: a table of 5,000 rows says so', rows({ object: 'deal' }, { state: P.state, rows: Object.assign({}, P.rows, { truncated: true }) }).meta.note.includes('first'))
  ok('db.rows: no database, no table: an empty table that says which', rows({}, {}).meta.note === 'No database found.' && rows({ object: 'ghost' }, { state: P.state }).meta.note === 'No such table in this database.')
  ok('db.rows: the shipped dashboards can chart it (a count by stage, the sum of a value)', (() => {
    const d = M.validateDashboard({ widgets: [{ type: 'chart', title: 't', kind: 'columns', x: 'stage', y: 'value', agg: 'sum', source: src({ object: 'deal', order: 'stage' }) }] }).dashboard
    const cd = M.chartData(t, d.widgets[0])
    return cd.labels.length === 3 && M.inspectDashboard(d).length === 0
  })())
  ok('inspect: db.rows is open (a field of the table is no error), a declared column is still checked', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'chart', title: 'a', kind: 'bars', x: 'stage_key', source: src({ object: 'deal' }) }] }).dashboard).length === 0 && M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'card', title: 'a', metric: { agg: 'sum', field: 'title' }, source: src({ object: 'deal' }) }] }).dashboard).length === 1)
  ok('the catalogue text names db.rows with its params', (() => { const d = M.describeCatalogue().providers; return d.includes('db.rows') && d.includes('order (') && d.includes('diff (') })())
}

// ── activity sources: what waits for a yes, Kaby's journal, connector calls ─────────────────────────────────────────────────────────────────────
{
  ok('appOfTool: a Composio tool names its app', same(M.appOfTool('mcp__composio__GMAIL_SEND_EMAIL'), { app: 'gmail', tool: 'send email' }) || M.appOfTool('mcp__composio__GMAIL_SEND_EMAIL').app === 'gmail')
  ok('appOfCall: a Composio action names its app', same(M.appOfCall({ tool: 'connections_execute', action: 'GMAIL_SEND_EMAIL' }), { app: 'gmail', tool: 'send email' }))
  ok('appOfCall: an MCP call keeps its server', M.appOfCall({ tool: 'mcp__notion__search_pages' }).app === 'notion')
  ok('appOfCall: a connected-app call with no action is still counted', M.appOfCall({ tool: 'connections_execute' }).app === 'connected app')
  ok('appOfTool: an MCP tool names its server', M.appOfTool('mcp__notion__search_pages').app === 'notion')
  const t = M.buildTable({ provider: 'approvals.pending', params: {} }, PARTS['approvals.pending'], NOW)
  ok('approvals: one row per waiting request (e-mail, computer, the chat still waiting)', t.rows.length === 3, t.rows.map((r) => r.id))
  ok('approvals: a decided chat request is gone', !t.rows.some((r) => r.session === 's1'))
  const chat = t.rows.find((r) => r.kind === 'chat')
  ok('approvals: the chat row opens its chat and carries its title', chat && chat.session === 's2' && chat.title === 'Refund for order 4821' && chat.app === 'chat')
  const mail = t.rows.find((r) => r.kind === 'email')
  ok('approvals: the e-mail row names its app and target, and never the one-time value', mail && mail.app === 'gmail' && mail.who === 'client@acme.test' && !JSON.stringify(t).includes('"n1"'))
  ok('approvals: the computer row', t.rows.some((r) => r.kind === 'computer' && r.app === 'computer' && r.who === 'shell'))
  ok('approvals: a missing route is no error (optional parts)', M.buildTable({ provider: 'approvals.pending', params: {} }, { outbound: null, computer: null, log: null }, NOW).rows.length === 0)
  ok('approvals: the plan asks only optional reads', M.PROVIDERS['approvals.pending'].routes({}).every((r) => r.optional === true && r.method === 'GET'))
  const cards = M.approvalsData(t, { limit: 2 })
  ok('approvalsData: cut at limit, with what a card shows', cards.length === 2 && cards.every((c) => 'who' in c && 'session' in c && c.count >= 1))
  const v = M.validateDashboard({ widgets: [{ type: 'approvals', title: 'a', source: { provider: 'kaby.journal' } }] })
  ok('approvals widget: refuses another source', v.errors.length > 0)

  const j = M.buildTable({ provider: 'kaby.journal', params: { days: 1 } }, PARTS['kaby.journal'], NOW)
  ok('kaby.journal: one row per request, newest first', j.rows.length === 3 && j.rows[0].channel === 'chat')
  ok('kaby.journal: tools are counted and a refusal shows', j.rows[0].tools === 1 && j.rows[0].refused === 1 && j.rows[0].state === 'queued' && j.rows[1].state === 'done')
  ok('kaby.journal: the period is capped at 7 days', M.PROVIDERS['kaby.journal'].routes({ days: 99 })[0].path.endsWith('hours=168'))

  const c = M.buildTable({ provider: 'log.connectors', params: { days: 1 } }, PARTS['log.connectors'], NOW)
  ok('log.connectors: only calls, with their app', c.rows.length === 3 && same(c.rows.map((r) => r.app), ['notion', 'googlecalendar', 'gmail']))
  ok('log.connectors: the chat title comes along', c.rows[2].title === 'Refund for order 4821')
  const l = M.listData(c, M.validateDashboard({ widgets: [{ type: 'list', title: 'a', label: 'tool', logo: 'app', source: { provider: 'log.connectors' } }] }).dashboard.widgets[0], 'all')
  ok('list: logo carries the app of each row', l.length === 3 && l[0].logo === 'notion')
}

// ── dashboard filters ───────────────────────────────────────────────────────
{
  const v = M.validateDashboard({ name: 'f', widgets: [], filters: [
    { id: 'who', label: 'Who', field: 'kaby', options: [{ label: 'All', value: '' }, { label: 'Kaby', value: 'yes' }], default: 'nope' },
    { id: 'channel', field: 'channel', options: [{ label: 'All' }, { label: 'Automations', in: ['automation', 'wake'] }, { label: 'Phone', value: 'phone' }, { label: 'Phone again', value: 'phone' }] },
    { id: 'who', field: 'x', options: [{ label: 'a', value: '' }, { label: 'b', value: 'b' }] },
    { id: 'Bad id', field: 'x', options: [] },
    { id: 'one', field: 'x', options: [{ label: 'Only', value: 'a' }] },
  ] })
  ok('filters: the valid ones are kept, the others named in the errors', v.dashboard.filters.map((f) => f.id).join(',') === 'who,channel' && v.errors.length === 3, v)
  ok('filters: an unknown default falls back to the first choice', v.dashboard.filters[0].default === '')
  ok('filters: a duplicate choice is dropped, a list choice keeps its values', v.dashboard.filters[1].options.length === 3 && v.dashboard.filters[1].options[1].in.join() === 'automation,wake')
  ok('filters: none is no field at all', M.validateDashboard({ name: 'x', widgets: [] }).dashboard.filters === undefined && M.validateDashboard({ name: 'x', widgets: [], filters: [] }).dashboard.filters === undefined)
  ok('filters: at most three', M.validateDashboard({ widgets: [], filters: ['a', 'b', 'c', 'd'].map((id) => ({ id, field: 'x', options: [{ label: '1', value: '' }, { label: '2', value: '2' }] })) }).dashboard.filters.length === 3)
  const F = v.dashboard.filters
  const tb = { columns: [{ id: 'kaby' }, { id: 'channel' }], rows: [{ kaby: 'yes', channel: 'chat' }, { kaby: 'no', channel: 'chat' }, { kaby: 'yes', channel: 'wake' }, { kaby: 'no', channel: 'automation' }], meta: {} }
  ok('filters: « all » keeps the table as it is', M.filterTable(tb, F, {}) === tb)
  ok('filters: one value', M.filterTable(tb, F, { who: 'yes' }).rows.length === 2)
  ok('filters: a list of values, combined with another filter', M.filterTable(tb, F, { who: 'yes', channel: 'automation|wake' }).rows.length === 1)
  ok('filters: an unknown choice is the default', M.filterTable(tb, F, { who: 'maybe' }) === tb)
  const other = { columns: [{ id: 'app' }], rows: [{ app: 'Gmail' }], meta: {} }
  ok('filters: a table without the column is not narrowed', M.filterTable(other, F, { who: 'yes', channel: 'phone' }) === other)
  ok('filters: pick fills in the defaults', JSON.stringify(M.filterPick(F, { channel: 'phone' })) === JSON.stringify({ who: '', channel: 'phone' }))
}

// ── free-text search over table rows ────────────────────────────────────────
{
  const rows = [
    { ref: 'V11-B5', title: 'Top-up 3DS : paiement bloqué', severity: 'p2' },
    { ref: 'T07/A.14', title: 'Landing sans CTA inscription', severity: 'p1' },
    { ref: 'T09.4', title: 'Crédit top-up jamais crédité', severity: 'p2' },
  ]
  ok('search: an empty query keeps the rows as they are', M.searchRows(rows, '  ') === rows)
  ok('search: a reference, any case', M.searchRows(rows, 'v11-b5').length === 1 && M.searchRows(rows, 'v11-b5')[0].ref === 'V11-B5')
  ok('search: accents and case do not matter', M.searchRows(rows, 'PAIEMENT bloque').length === 1)
  ok('search: every word must match, across fields', M.searchRows(rows, 'p2 top-up').length === 2 && M.searchRows(rows, 'p1 top-up').length === 0)
  ok('search: nothing matches', M.searchRows(rows, 'inexistant').length === 0)
}

// ── the board widget: one CRM-style widget, three views ─────────────────────
{
  const many = (n, p) => Array.from({ length: n }, (_, i) => ({ value: p + i, label: p.toUpperCase() + i }))
  const b = widget({ type: 'board', source: { provider: 'automations.list' }, groupBy: 'state', label: 'name', sub: 'schedule', columns: many(8, 'v'), filterFields: ['state', 'state', 'channel', 'kaby', 'runs'], listColumns: many(8, 'c').map((c) => ({ field: c.value })), view: 'bogus', limit: 999 })
  ok('board: a valid board is kept whole', b !== undefined && b.type === 'board' && b.groupBy === 'state' && b.label === 'name' && b.sub === 'schedule', b)
  ok('board: pipeline columns are capped at six', b.columns.length === 6, b.columns)
  ok('board: filter fields are deduplicated and capped at three', same(b.filterFields, ['state', 'channel', 'kaby']), b.filterFields)
  ok('board: list columns are capped at six', b.listColumns.length === 6, b.listColumns)
  ok('board: an unknown opening view falls back to pipeline, and the limit clamps', b.view === 'pipeline' && b.limit === 60, b)
  ok('board: at defaults to created (the small date on cards)', b.at === 'created', b.at)
  ok('board: without label it is dropped and says why', widget({ type: 'board', source: { provider: 'automations.list' }, columns: [{ value: 'failed', label: 'Failed' }] }) === undefined)
  ok('board: without pipeline columns it is dropped and says why', widget({ type: 'board', source: { provider: 'automations.list' }, label: 'name' }) === undefined)
  const rows = [
    { ref: 'V11-B5', title: 'Top-up 3DS : paiement bloqué', severity: 'p2', status: 'a-rejouer' },
    { ref: 'T07/A.14', title: 'Landing sans CTA inscription', severity: 'p1', status: 'ouvert' },
    { ref: 'T09.4', title: 'Crédit top-up jamais crédité', severity: 'p2', status: 'ouvert' },
  ]
  const t = { columns: [{ id: 'ref', label: 'Ref', type: 'string' }], rows, meta: {} }
  const bw = widget({ type: 'board', source: { provider: 'db.rows' }, label: 'title', groupBy: 'status', columns: [{ value: 'ouvert', label: 'Ouvert' }, { value: 'a-rejouer', label: 'À rejouer' }], filterFields: ['severity', 'status'], where: { severity: 'p2' } })
  ok('boardRows: the widget where applies first', M.boardRows(t, bw, {}, '').length === 2, M.boardRows(t, bw, {}, ''))
  ok('boardRows: a filter pick narrows to that value, "" keeps all', M.boardRows(t, bw, { status: 'a-rejouer' }, '').length === 1 && M.boardRows(t, bw, { status: '' }, '').length === 2)
  ok('boardRows: the free-text search composes with the picks (accents folded)', M.boardRows(t, bw, { status: 'a-rejouer' }, 'PAIEMENT bloque').length === 1 && M.boardRows(t, bw, {}, 'top-up').length === 2)
  const bad = M.validateDashboard({ widgets: [{ type: 'board', id: 'b1', w: 3, source: { provider: 'automations.list' }, label: 'bogusfield', groupBy: 'state', columns: [{ value: 'failed', label: 'Failed' }], filterFields: ['nope'], listColumns: [{ field: 'alsobogus' }] }] }).dashboard
  const warns = M.inspectDashboard(bad)
  ok('board inspect: unknown label, filter and list fields are named', warns.some((s) => s.includes('"bogusfield"')) && warns.some((s) => s.includes('"nope"')) && warns.some((s) => s.includes('"alsobogus"')), warns)
  ok('board inspect: a board narrower than 6 columns warns', warns.some((s) => s.includes('narrower than 6')), warns)
  const bimg = widget({ type: 'board', source: { provider: 'db.rows' }, label: 'title', groupBy: 'status', columns: [{ value: 'open', label: 'Open' }], thumb: 'screenshot', listColumns: [{ field: 'screenshot', label: 'Capture', format: 'image' }] })
  ok('board: thumb keeps a text field name and listColumns keep format image', bimg.thumb === 'screenshot' && bimg.listColumns.length === 1 && bimg.listColumns[0].format === 'image', bimg)
}

// ── the « Requests » source: Kaby's journal and every other chat ───────────────
{
  const now = Date.parse('2026-12-11T15:00:00Z')
  const parts = {
    journal: { ok: true, kaby: 'kkk', entries: [{ at: '2026-12-11T10:00:00Z', channel: 'phone', body: 'cloud', asked: 'Book', tools: { a: 2 }, refused: 1 }, { at: '2026-12-11T11:00:00Z', channel: 'chat', body: 'computer', asked: 'Hi', tools: {}, refused: 0 }] },
    turns: { ok: true, titles: { aaa: 'Invoices' }, turns: [
      { at: now - 3600000, session: 'aaa', tools: 3, status: 'completed' },
      { at: now - 7200000, session: 'kkk', tools: 1, status: 'completed' },
      { at: now - 1800000, session: 'auto1', tools: 0, status: 'failed' },
      { at: now - 9 * 86400000, session: 'aaa', tools: 0, status: 'completed' },
    ] },
    tasks: { tasks: [{ id: 't1', name: 'Morning brief', history: [{ at: now - 1800000, status: 'fired', sessionId: 'session-auto1' }] }] },
  }
  const t = M.buildTable({ provider: 'kaby.journal', params: { days: 1 } }, parts, now)
  const by = (k) => t.rows.filter((r) => r.kaby === k)
  ok('requests: Kaby\u2019s journal rows are kaby yes', by('yes').length === 2 && by('yes').every((r) => r.session === ''))
  ok('requests: every other chat\u2019s turn is a row, kaby no, Kaby\u2019s chat left out (already journaled)', by('no').length === 2 && !t.rows.some((r) => r.session === 'kkk'), t.rows)
  const chat = t.rows.find((r) => r.session === 'aaa')
  ok('requests: a chat\u2019s row names its title, never its words', chat.channel === 'chat' && chat.asked === 'Invoices' && chat.tools === 3 && chat.state === 'done')
  const auto = t.rows.find((r) => r.session === 'auto1')
  ok('requests: an automation\u2019s run is the automation channel, with its name', auto.channel === 'automation' && auto.asked === 'Morning brief' && auto.state === 'failed')
  ok('requests: older than the period is left out', t.rows.length === 4)
  ok('requests: works with the journal alone (older Kybernos)', M.buildTable({ provider: 'kaby.journal', params: { days: 1 } }, { journal: parts.journal }, now).rows.length === 2)
  ok('requests: plans the turns, the automations and the cloud journal as optional reads', M.planFor({ provider: 'kaby.journal', params: { days: 2 } }, now).filter((r) => r.optional === true).map((r) => r.key).join() === 'turns,tasks,cloud')
  const withCloud = M.buildTable({ provider: 'kaby.journal', params: { days: 1 } }, { ...parts, cloud: { ok: true, entries: [{ at: '2026-12-11T12:00:00Z', channel: 'whatsapp', body: 'computer', asked: 'Hello', tools: { a: 1 }, refused: 0 }] } }, now)
  const cl = withCloud.rows.find((r) => r.channel === 'whatsapp')
  ok('requests: the cloud computers\u2019 lines are Kaby\u2019s, from the cloud', withCloud.rows.length === 5 && cl.kaby === 'yes' && cl.body === 'cloud' && cl.asked === 'Hello')
  const c = M.buildTable({ provider: 'log.connectors', params: { days: 1 } }, { kabyChat: { kaby: 'kkk' }, tasks: parts.tasks, log: { events: [{ at: now - 1000, type: 'connector', kind: 'call', tool: 'mcp__gmail__send', session: 'kkk' }, { at: now - 2000, type: 'connector', kind: 'call', tool: 'mcp__gmail__send', session: 'auto1' }] } }, now)
  ok('connectors: each call says if it was Kaby and through which channel', c.rows[0].kaby === 'yes' && c.rows[0].channel === 'chat' && c.rows[1].kaby === 'no' && c.rows[1].channel === 'automation', c.rows)
  const r = M.buildTable({ provider: 'automations.runs', params: { days: 1 } }, { tasks: parts.tasks, kabyChat: { kaby: 'auto1' } }, now)
  ok('automation runs: channel automation, kaby when it ran in Kaby\u2019s chat', r.rows[0].channel === 'automation' && r.rows[0].kaby === 'yes')
}

// the activity look (kaby-activity like the mock-up): cost from public prices, apps per request, share, ranks, runs, tiles, quick filters, sample data
{
  const summary = { ok: true, daily: [], models: { 'anthropic/sonnet': { u: 1e6, o: 1e5, cr: 2e6, cw: 0 }, 'kybernos/fast': { u: 5e5, o: 0, cr: 0, cw: 0 }, 'ollama/llama': { u: 1e5, o: 0, cr: 0, cw: 0 }, 'acme/unknown': { u: 1e5, o: 0, cr: 0, cw: 0 } } }
  const next = M.planNext({ provider: 'usage.models', params: { days: 7 } }, { summary }, NOW)
  ok('usage.models: asks the public price of the priced models only, as optional reads', next.map((r) => r.key).sort().join() === 'price:acme/unknown,price:anthropic/sonnet' && next.every((r) => r.optional === true && r.path.startsWith('/kybernos-models/modelsdev?route=')), next)
  const t = M.buildTable({ provider: 'usage.models', params: { days: 7 } }, { summary, 'price:anthropic/sonnet': { match: { costIn: 3, costOut: 15, cacheRead: 0.3 } }, 'price:acme/unknown': { match: null } }, NOW)
  const by = Object.fromEntries(t.rows.map((r) => [r.model, r]))
  ok('usage.models: the cost of a priced model is its tokens at the public price', by.sonnet.cost === 5.1 && by.sonnet.priced === 'yes', by.sonnet)
  ok('usage.models: a plan model, a local one and an unknown price cost nothing said, each marked', by.fast.priced === 'plan' && by.llama.priced === 'free' && by.unknown.priced === 'no' && by.unknown.cost === 0)
  ok('format money: two decimals, a dollar sign', M.formatNumber(1234.5, 'money') === '$1,234.50' && M.formatNumber(0, 'money') === '$0.00')
}
{
  const parts = { journal: { ok: true, entries: [{ at: new Date(NOW - 3600000).toISOString(), channel: 'phone', asked: 'Book', tools: { mcp__composio__GOOGLECALENDAR_CREATE_EVENT: 1, Bash: 2, mcp__notion__search: 1 }, refused: 0 }] } }
  const t = M.buildTable({ provider: 'kaby.journal', params: { days: 1 } }, parts, NOW)
  ok('kaby.journal: the apps of a request are its MCP tools’ apps, no built-in tool', t.rows[0].apps === 'googlecalendar,notion', t.rows[0].apps)
  const share = M.measure([{ s: 'done', r: 0 }, { s: 'done', r: 1 }, { s: 'failed', r: 0 }, { s: 'done', r: 0 }], { agg: 'share', match: [{ field: 's', op: '=', value: 'done' }, { field: 'r', op: '=', value: 0 }] })
  ok('share: the percent of rows that match', share.v === 50, share)
  ok('share: no rows is 0, never 100', M.measure([], { agg: 'share', match: [{ field: 's', op: '=', value: 'done' }] }).v === 0)
  const v = M.validateDashboard({ sample: true, widgets: [
    { type: 'card', title: 'a', icon: 'money', format: 'money', source: { provider: 'usage.models' }, metric: { agg: 'share', match: [{ field: 'priced', op: '=', value: 'yes' }] } },
    { type: 'card', title: 'b', icon: 'rocket', source: { provider: 'usage.models' } },
    { type: 'chart', title: 'c', kind: 'ranks', x: 'channel', source: { provider: 'kaby.journal' } },
    { type: 'list', title: 'd', label: 'asked', icon: 'channel', logos: 'apps', detail: true, detailNote: 'n', chips: [{ label: 'Waiting', field: 'state', value: 'queued' }, { label: 'Auto', field: 'channel', in: ['automation', 'wake'] }, { label: '', field: 'x' }], source: { provider: 'kaby.journal' } },
    { type: 'runs', title: 'e', source: { provider: 'automations.runs' } },
    { type: 'tiles', title: 'f', label: 'app', logo: true, dimBelow: 2, source: { provider: 'log.connectors' } },
    { type: 'tiles', title: 'g', source: { provider: 'log.connectors' } },
    { type: 'note', title: 'h', rules: true, check: [['r', 1]] },
  ] })
  const W = v.dashboard.widgets
  ok('validate: a sample flag, a card icon from the list only, share kept with its match', v.dashboard.sample === true && W[0].icon === 'money' && W[0].format === 'money' && W[0].metric.match.length === 1 && W[1].icon === undefined)
  ok('validate: ranks, the journal list options, runs defaults, tiles need label, rules', W[2].kind === 'ranks' && W[3].detail === true && W[3].chips.length === 2 && W[3].chips[1].in.length === 2 && W[4].label === 'automation' && W[4].last === 7 && W.length === 7 && W[6].rules === true, W.map((w) => w.type))
  ok('inspect: the new widgets name real columns', M.inspectDashboard(v.dashboard).length === 0, M.inspectDashboard(v.dashboard))
  const P = sampleParts(NOW, true)
  const j = M.buildTable({ provider: 'kaby.journal', params: { days: 7 } }, P['kaby.journal'], NOW)
  const rk = M.chartData(j, W[2])
  ok('ranks: one row per channel, the largest first', rk.labels.length >= 4 && rk.totals[0] >= rk.totals[rk.totals.length - 1], rk.labels)
  const all = M.listData(j, W[3], 'all')
  const waiting = M.listData(j, W[3], 0)
  const autos = M.listData(j, W[3], 1)
  ok('list chips: a chip keeps its rows, its count says so', waiting.length > 0 && waiting.every((r) => r.row.state === 'queued') && autos.every((r) => ['automation', 'wake'].includes(r.icon)) && M.listChipCounts(j, W[3])[0] === waiting.length && all.length > waiting.length, [waiting.length, autos.map((r) => r.icon), M.listChipCounts(j, W[3]), all.length])
  ok('list: the apps of a row as logos, the row itself for the side panel', all.some((r) => r.logos.length === 2) && all[0].row !== undefined)
  const d = M.rowDetail(j, all[0].row)
  ok('row detail: the labelled fields, the empty ones left out', d.length > 3 && d.every((f) => f.value !== '' && typeof f.label === 'string'))
  const runs = M.runsData(M.buildTable({ provider: 'automations.runs', params: { days: 14 } }, P['automations.runs'], NOW), W[4])
  ok('runs: one row per automation, its last 7 runs oldest to newest, a failure counted', runs.length === 3 && runs[0].runs.length <= 7 && runs.some((r) => r.failed > 0 && r.runs.includes('failed')), runs)
  const tiles = M.tilesData(M.buildTable({ provider: 'log.connectors', params: { days: 7 } }, P['log.connectors'], NOW), W[5])
  ok('tiles: one per app, the busiest first, the quiet ones dimmed', tiles[0].label === 'gmail' && tiles[0].value >= tiles[1].value && tiles.some((t) => t.dim) && tiles.some((t) => !t.dim), tiles)
  ok('sample data: every source of the kaby activity has some', ['approvals.pending', 'kaby.journal', 'log.connectors', 'automations.runs', 'teams.lessons', 'usage.models'].every((k) => M.buildTable({ provider: k, params: { days: 7 } }, P[k], NOW).rows.length > 0))
  ok('sample data: the words follow the language', sampleParts(NOW, false)['kaby.journal'].journal.entries[0].asked !== P['kaby.journal'].journal.entries[0].asked)
}

// who does what, live (kaby.flow + live widget) and what Kaby saves you (kaby.gain + gain widget)
{
  const P = sampleParts(NOW, false)
  const t = M.buildTable({ provider: 'kaby.flow', params: { days: 7 } }, P['kaby.flow'], NOW)
  const by = Object.fromEntries(t.rows.map((r) => [r.node, r]))
  ok('kaby.flow: Kaby counts every request of the period', by.k && by.k.count === M.buildTable({ provider: 'kaby.journal', params: { days: 7 } }, P['kaby.journal'], NOW).rows.length, by.k)
  ok('kaby.flow: the channels feed Kaby', by.k.parents.split(',').every((p) => by[p] && by[p].kind === 'channel'))
  ok('kaby.flow: Kaby itself is a team of its own, its chat a member', by['t:self'] && by['self:kaby'] && by['self:kaby'].parents === 't:self')
  ok('kaby.flow: a team carries its name and its members their runs', by['t:front-desk'].label === 'Front desk' && by['a:front-desk:Phone desk'].count === 12)
  ok('kaby.flow: a member whose last run failed is failed, and its team too', by['a:quotes:Reminders'].state === 'failed' && by['t:quotes'].state === 'failed')
  ok('kaby.flow: an app hangs off the member that called it and the roles that declare it', by['app:gmail'].parents.split(',').includes('self:kaby') && by['app:gmail'].parents.split(',').includes('a:quotes:Reminders'), by['app:gmail'])
  ok('kaby.flow: the meta says which chat is Kaby\'s and the channel of the others', t.meta.kabyChat === 'kaby' && t.meta.sessions['inv-0'] === 'automation')
  ok('kaby.flow: nothing measured is an empty table', M.buildTable({ provider: 'kaby.flow', params: {} }, { 'j/journal': { ok: true, entries: [] } }, NOW).rows.length === 0)
  const g = M.flowGraph(t)
  ok('flowGraph: one edge per parent, never to a node that is not there', g.edges.length === t.rows.reduce((a, r) => a + r.parents.split(',').filter((p) => p !== '').length, 0) && g.edges.every(([a, b]) => by[a] && by[b]))
  ok('flowGraph: a declared link weighs at least 1', g.edges.every((e) => e[2] >= 1))
  const call = M.liveEvent({ at: NOW, session: 'session-kaby', type: 'connector', kind: 'call', tool: 'connections_execute', action: 'GMAIL_SEND_EMAIL' }, t.meta, g)
  ok('liveEvent: a call of Kaby runs from its channel through Kaby to the app', same(call.path, ['ch:chat', 'k', 't:self', 'self:kaby', 'app:gmail']) && call.app === 'gmail' && call.tool === 'send email' && call.kaby === true, call)
  const fail = M.liveEvent({ at: NOW, session: 'inv-0', type: 'session', kind: 'turn-end', status: 'failed' }, t.meta, g)
  ok('liveEvent: a failed automation turn is a red line on the automation path', fail.tone === 'bad' && same(fail.path, ['ch:automation', 'k', 't:self', 'self:auto']) && fail.title === 'Invoice reminders', fail)
  ok('liveEvent: an approval asked waits for the person', M.liveEvent({ session: 'chat-site', type: 'approval', kind: 'asked' }, t.meta, g).tone === 'wait')
  ok('liveEvent: an app the graph does not know stops the path at the member', same(M.liveEvent({ session: 'chat-site', type: 'connector', kind: 'call', tool: 'mcp__linear__create_issue' }, t.meta, g).path, ['ch:chat', 'k', 't:self', 'self:chats']))
  ok('liveEvent: what the widget does not show is null', M.liveEvent({ type: 'llm', kind: 'request' }, t.meta, g) === null && M.liveEvent(null, t.meta, g) === null)
  const gt = M.buildTable({ provider: 'kaby.gain', params: { days: 7 } }, P['kaby.gain'], NOW)
  ok('kaby.gain: one row per kind of request with its starting minutes', gt.rows.length > 0 && gt.rows.every((r) => r.minutes === M.GAIN_MINUTES[r.kind]))
  ok('kaby.gain: the AI cost of the period is measured at public prices', gt.meta.cost > 0 && gt.meta.costRead === true, gt.meta)
  const d = M.gainFigures(gt, { rate: 60 }, 'day'); const m = M.gainFigures(gt, { rate: 60 }, 'month')
  ok('gainFigures: a month is thirty days of the period\'s pace', Math.abs(m.ai - d.ai * 30) < 0.2 && Math.abs(m.human - d.human * 30) < 0.5, [d, m])
  ok('gainFigures: the gain is the person\'s cost minus the AI cost', Math.abs(d.gain - (d.human - d.ai)) < 0.011)
  const mine = M.gainFigures(gt, { rate: 60, minutes: { chat: 60 } }, 'day')
  ok('gainFigures: the person\'s guesses change the human side only', mine.human > d.human && mine.ai === d.ai)
  ok('gainFigures: no AI cost gives no ratio, never a division by zero', M.gainFigures({ rows: [{ kind: 'chat', tasks: 3, minutes: 8 }], meta: { days: 1, cost: 0 } }, {}, 'day').times === null)
  ok('gainFigures: nothing in, nothing out', M.gainFigures({ rows: [], meta: {} }, {}, 'year').human === 0)
  const v = M.validateDashboard({ widgets: [{ type: 'live', title: 'x', view: 'stars', source: { provider: 'kaby.flow' } }, { type: 'live', title: 'y', view: 'bogus', source: { provider: 'kaby.flow' } }, { type: 'gain', title: 'z', rate: -4, source: { provider: 'kaby.gain' } }] }).dashboard.widgets
  ok('live and gain widgets: a known view is kept, an unknown one is the tree, a bad rate is 35', v[0].view === 'stars' && v[1].view === 'tree' && v[2].rate === 35, v)
  ok('inspect: a live widget on another source is flagged', M.inspectDashboard(M.validateDashboard({ widgets: [{ type: 'live', title: 'x', source: { provider: 'kaby.journal' } }] }).dashboard).some((x) => x.includes('kaby.flow')))
}

console.log(fail === 0 ? 'model: ok (' + passed + ' checks)' : fail + ' failed of ' + (passed + fail))
process.exit(fail ? 1 : 0)

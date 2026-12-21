// Route answers shaped like the ones measured on a running DSH, built relative to a fixed "now", for the tests and the
// visual check. Local-time based on purpose: the model keys days in local time, so the fixtures must too.
import { dayKey } from './model.mjs'

export const NOW = new Date(2026, 9, 13, 10, 0, 0).getTime() // Tue 13 Oct 2026, 10:00 local

/** The same answers built around any instant (the visual check uses the real clock so "today" is today). */
export function fixturesAt (now) {
  const DAY = 86400000
  const iso = (ms) => new Date(ms).toISOString()

  const A = [0.9, 1.2, 0.8, 0.1, 0, 1.5, 1.7, 1.3, 1.1, 0.9, 0.2, 0, 1.4, 0.6]
  const B = [0.3, 0.4, 0.2, 0, 0, 0.5, 0.6, 0.4, 0.5, 0.3, 0.1, 0, 0.5, 0.2]
  const C = [0.1, 0, 0.2, 0, 0, 0.2, 0.1, 0.3, 0, 0.2, 0, 0, 0.1, 0.1]

  /** GET /kybernos-usage/summary?days=14 */
  function usageSummary (days = 14) {
    const daily = []
    for (let i = days - 1; i >= 0; i--) {
      const k = i % 14
      const day = dayKey(now - i * DAY)
      const models = {}
      const put = (key, v) => { if (v > 0) { const t = Math.round(v * 1e6); models[key] = { u: Math.round(t * 0.5), o: Math.round(t * 0.2), cr: Math.round(t * 0.28), cw: Math.round(t * 0.02) } } }
      put('anthropic/sonnet-5-5', A[13 - k]); put('deepseek-official/deepseek-v4', B[13 - k]); put('openrouter/qwen-local', C[13 - k])
      daily.push({ day, models })
    }
    const sessions = [
      { id: 's-plugins', title: 'Plugins repo: dashboards', seen: iso(now - 3600000), models: { 'anthropic/sonnet-5-5': { u: 2500000, o: 800000, cr: 1200000, cw: 40000 } } },
      { id: 's-team', title: 'Team server review', seen: iso(now - DAY), models: { 'anthropic/sonnet-5-5': { u: 900000, o: 300000, cr: 400000, cw: 10000 }, 'deepseek-official/deepseek-v4': { u: 400000, o: 100000, cr: 0, cw: 0 } } },
      { id: 's-admin', title: 'Invoices', seen: iso(now - 3 * DAY), models: { 'openrouter/qwen-local': { u: 300000, o: 90000, cr: 0, cw: 0 } } },
    ]
    // the totals by model over the period, as the ledger sums them
    const models = {}
    for (const d of daily) for (const k of Object.keys(d.models)) { const t = models[k] || (models[k] = { u: 0, o: 0, cr: 0, cw: 0 }); for (const c of ['u', 'o', 'cr', 'cw']) t[c] += d.models[k][c] }
    return { ok: true, period: { days, from: daily[0].day, to: daily[daily.length - 1].day }, daily, models, sessionCount: 121, sessions, before: { 'anthropic/sonnet-5-5': { u: 10, o: 5, cr: 0, cw: 0 } }, since: daily[0].day, budget: { usd: 40, alert: true } }
  }

  /** POST /kybernos/tasks {action:'list'} */
  function tasksList () {
    const run = (daysAgo, hour, status, error) => ({ at: iso(now - daysAgo * DAY - (10 - hour) * 3600000), sessionId: 'sess-' + daysAgo + '-' + hour, status, ...(error ? { error } : {}) })
    return {
      ok: true,
      tasks: [
        { id: 'morning-digest', name: 'Morning digest', active: true, schedule: { mode: 'cron', cron: '30 7 * * 1-5' }, history: [run(0, 7, 'fired'), run(1, 7, 'fired'), run(2, 7, 'error', 'Gmail token expired'), run(3, 7, 'fired')] },
        { id: 'nightly-tests', name: 'Nightly test run', active: true, schedule: { mode: 'cron', cron: '0 2 * * *' }, history: [run(0, 2, 'fired'), run(1, 2, 'fired'), run(2, 2, 'fired')] },
        { id: 'lead-followup', name: 'Lead follow-up', active: true, schedule: { mode: 'cron', cron: '0 10 * * 1-5' }, history: [run(1, 10, 'fired'), run(3, 10, 'queued')] },
        { id: 'weekly-post', name: 'Draft weekly post', active: false, schedule: { mode: 'cron', cron: '0 18 * * 0' }, history: [run(9, 18, 'fired')] },
        { id: 'new-one', name: 'Backup memories', active: true, schedule: { mode: 'cron', cron: '0 3 * * *' }, history: [] },
      ],
    }
  }
  /** GET /kybernos/tasks/occurrences?from=&to= */
  function occurrences () {
    const d0 = new Date(now)
    const at = (days, hour) => iso(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + days, hour, 0, 0).getTime())
    return { ok: true, occurrences: [{ id: 'lead-followup', at: at(0, 11) }, { id: 'nightly-tests', at: at(1, 2) }, { id: 'morning-digest', at: at(1, 7) }, { id: 'morning-digest', at: at(2, 7) }, { id: 'lead-followup', at: at(1, 10) }, { id: 'nightly-tests', at: at(3, 2) }], cannotFire: [], warnings: [], truncated: [] }
  }
  /** GET /kybernos/load */
  function load () {
    const k = (id, name, roles, skills, mission, category) => ({ id, ui: { name, category }, mission, roles: roles.map((r) => ({ id: r, tools: ['read', 'write'] })), skillsDeclared: skills, skills: [] })
    return {
      ok: true,
      roots: [{ id: 'root-1', kybers: [k('release', 'Release', ['manager', 'tester'], ['code-review', 'simplify'], 'Cuts the betas and writes the changelogs', 'dev'), k('team-lead', 'Team lead', ['planner', 'builder'], ['ui-mockup'], 'Plans and builds the Team server and console', 'dev'), k('writer', 'Writer', ['drafter', 'editor'], [], 'Drafts posts and docs', 'content')] }],
      artifacts: [
        { name: 'q4-pricing.pptx', size: 180000, mtimeMs: now - 3600000, workspace: 'Website' },
        { name: 'release-notes-beta8.md', size: 6200, mtimeMs: now - DAY, workspace: 'Plugins repo' },
        { name: 'suite-intro.miniapp.json', size: 22000, mtimeMs: now - 3 * DAY, workspace: 'Plugins repo' },
        { name: 'competitive-study.pdf', size: 540000, mtimeMs: now - 5 * DAY, workspace: 'Research' },
      ],
    }
  }
  /** GET /kybernos-sessions/state */
  function sessionsState () {
    return { ok: true, kybers: [{ id: 'release', totalLecons: 6, totalRuns: 14, derniereActivite: iso(now - DAY) }, { id: 'team-lead', totalLecons: 9, totalRuns: 21, derniereActivite: iso(now - 3600000) }, { id: 'writer', totalLecons: 2, totalRuns: 3, derniereActivite: null }] }
  }
  /** GET /kybernos-skills/skills */
  function skills () {
    return { ok: true, skills: [{ name: 'code-review', description: 'Review a diff for bugs', source: 'user', active: true }, { name: 'simplify', description: 'Clean up changed code', source: 'user', active: true }, { name: 'airtable-sales-ops', description: 'CRM in Airtable', source: 'plugin', active: false }, { name: 'docx', description: 'Word documents', source: 'user', active: true, collision: true }] }
  }
  /** GET /kybernos/runs-index?limit=N */
  function runsIndex () {
    return { ok: true, entries: [
      { sessionId: 'aaaaaaaa-1', workspace: '/home/me/code/kybernos-plugins', title: 'Dashboards plugin', runCount: 5, teamCount: 2, lastActivityAt: now - 3600000 },
      { sessionId: 'bbbbbbbb-2', workspace: '/home/me/code/kybernos-app', title: null, runCount: 2, teamCount: 0, lastActivityAt: now - DAY },
      { sessionId: 'cccccccc-3', workspace: null, title: 'Invoices', runCount: 1, teamCount: 1, lastActivityAt: now - 4 * DAY },
    ] }
  }

  /** What the Tables routes answer for a small agency database: `state`, the rows of its `deal` table and of the `contact` table the deals link to. */
  const tables = () => {
    const choice = (key, label, options) => ({ key, type: 'choice', label, protection: 'normal', options: options.map(([k, l]) => ({ key: k, label: l })) })
    const deal = { key: 'deal', label: 'Deals', title: 'title', fields: [
      { key: 'title', type: 'text', label: 'Title', protection: 'normal' }, choice('stage', 'Stage', [['lead', 'Lead'], ['offer', 'Offer'], ['won', 'Won']]),
      { key: 'value', type: 'money', label: 'Value', currency: 'EUR', precision: 2, protection: 'normal' }, { key: 'reorder', type: 'number', label: 'Reorder at', protection: 'normal' }, { key: 'stock', type: 'number', label: 'Stock', protection: 'normal' },
      { key: 'contact', type: 'relation', label: 'Contact', to: 'contact', many: false, protection: 'normal' }, { key: 'due', type: 'date', label: 'Due', protection: 'normal' },
      { key: 'tags', type: 'multichoice', label: 'Tags', protection: 'normal', options: [{ key: 'vip', label: 'VIP' }, { key: 'repeat', label: 'Repeat buyer' }] },
      { key: 'done', type: 'checkbox', label: 'Done', protection: 'normal' }, { key: 'iban', type: 'text', label: 'IBAN', protection: 'secret' }, { key: 'file', type: 'attachment', label: 'File', protection: 'normal', maxBytes: 1000 },
    ] }
    const contact = { key: 'contact', label: 'Contacts', title: 'name', fields: [{ key: 'name', type: 'text', label: 'Name', protection: 'normal' }] }
    const stamp = (n) => ({ by: 'noor', at: now + n * DAY })
    const rec = (id, values, n) => ({ id, values, rev: 1, created: stamp(n), modified: stamp(n), deleted: null })
    const deals = [
      rec('D1', { title: 'Loft viewing', stage: 'lead', value: 1200, reorder: 10, stock: 3, contact: 'C1', due: dayKey(now + 2 * DAY), tags: ['vip'], done: false, iban: 'FR76 0000' }, -9),
      rec('D2', { title: 'Offer on Elm St', stage: 'offer', value: 340000, reorder: 5, stock: 12, contact: 'C2', due: dayKey(now - 3 * DAY), tags: ['vip', 'repeat'], done: true }, -5),
      rec('D3', { title: 'Closed sale', stage: 'won', value: 98000, contact: null, tags: null }, -1),
      Object.assign(rec('D4', { title: 'Removed' }, -1), { deleted: stamp(0) }),
    ]
    return {
      state: { ok: true, today: dayKey(now), unreadable: [], dbs: [{ id: 'DB1', name: 'Agency', template: 'real-estate', version: 1, fingerprint: 'f', objects: [deal, contact] }] },
      rows: { ok: true, object: 'deal', total: deals.length, truncated: false, records: deals },
      'to:contact': { ok: true, object: 'contact', total: 2, truncated: false, records: [rec('C1', { name: 'Noor Hadid' }, -30), rec('C2', { name: 'Mika Sato' }, -20)] },
    }
  }

  /** GET /kybernos-cloud/outbound-approvals, GET /kybernos-cloud/computer/approvals, GET /kybernos-log/events?types=approval */
  function approvals () {
    return {
      outbound: { ok: true, approvals: [{ id: '0f6a1d2e-3b4c-4d5e-8f90-1a2b3c4d5e6f', kind: 'email', from: 'kaby@acme.test', to: 'client@acme.test', subject: 'Your refund', text: 'Hello', expiresAt: iso(now + 3600000), nonce: 'n1' }] },
      computer: { ok: true, approvals: [{ id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', kind: 'shell', summary: 'Run the backup script', expiresAt: iso(now + 600000) }] },
      log: { ok: true, events: [
        { at: now - 7200000, session: 's1', type: 'approval', kind: 'asked' },
        { at: now - 7100000, session: 's1', type: 'approval', kind: 'decided' },
        { at: now - 600000, session: 's2', type: 'approval', kind: 'asked' },
      ], titles: { s1: 'Old chat', s2: 'Refund for order 4821' } },
    }
  }
  /** GET /kybernos-dashboards/kaby-journal?hours=24 */
  function kabyJournal () {
    return { ok: true, entries: [
      { at: iso(now - 3 * 3600000), channel: 'phone', body: 'computer', asked: 'Book a table for Thursday', tools: { gcal_create: 1 }, refused: 0 },
      { at: iso(now - 2 * 3600000), channel: 'whatsapp', body: 'cloud', asked: 'Where is my parcel?', tools: { erp_read: 2 }, refused: 0 },
      { at: iso(now - 3600000), channel: 'chat', body: 'computer', asked: 'Refund order 4821', tools: { stripe_refund: 1 }, refused: 1 },
    ] }
  }
  /** GET /kybernos-log/events?types=connector */
  function connectorEvents () {
    return { ok: true, events: [
      { at: now - 5 * 3600000, session: 's2', type: 'connector', kind: 'call', tool: 'connections_execute', action: 'GMAIL_SEND_EMAIL' },
      { at: now - 4 * 3600000, session: 's2', type: 'connector', kind: 'result', ok: true },
      { at: now - 3600000, session: 's3', type: 'connector', kind: 'call', tool: 'mcp__composio__GOOGLECALENDAR_CREATE_EVENT' },
      { at: now - 1800000, session: 's3', type: 'connector', kind: 'call', tool: 'mcp__notion__search_pages' },
    ], titles: { s2: 'Refund for order 4821', s3: 'Bookings' } }
  }

  /** The answers of every route a provider asks for, keyed like the provider's plan. */
  const PARTS = {
    'usage.daily': { summary: usageSummary(14) },
    'usage.sessions': { summary: usageSummary(14) },
    'usage.models': { summary: usageSummary(14) },
    'usage.totals': { summary: usageSummary(14) },
    'automations.runs': { tasks: tasksList() },
    'automations.list': { tasks: tasksList() },
    'automations.timeline': { tasks: tasksList(), occurrences: occurrences() },
    'teams.list': { load: load() },
    'teams.lessons': { state: sessionsState() },
    'skills.list': { skills: skills() },
    'sessions.runs': { index: runsIndex() },
    'deliverables.list': { load: load() },
    'db.rows': tables(),
    'agents.progress': { activity: { rows: ['running', 'warning', 'stopped'].map((state, i) => ({ label: `Agent ${i + 1}`, state, at: iso(now - 60000 * (i + 1)), running: Number(i < 2), alerts: Number(i === 1), steps: i + 4, quiet: 0 })) } },
    'approvals.pending': approvals(),
    'kaby.journal': { journal: kabyJournal() },
    'log.connectors': { log: connectorEvents() },
    // the composed sources: each route key carries the letter of the provider it comes from
    'kaby.flow': { 'j/journal': kabyJournal(), 'j/tasks': tasksList(), 'c/log': connectorEvents(), 't/load': load(), 'l/state': sessionsState() },
    'kaby.gain': { 'j/journal': kabyJournal(), 'u/summary': usageSummary(7) },
  }
  return { usageSummary, tasksList, occurrences, load, sessionsState, skills, runsIndex, PARTS }
}

const F = fixturesAt(NOW)
export const { PARTS } = F // the only part of F anything imports (the visual check calls fixturesAt itself)

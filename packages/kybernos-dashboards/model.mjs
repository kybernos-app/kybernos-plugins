// kybernos-dashboards: the pure model. No DOM, no disk, no DSH, no clock of its own, no import (the browser build pastes
// this file in as it is, so the very code the Node tests run is the code the page runs).
//
// A dashboard is DATA, never code. It is a list of widgets; a widget names a SOURCE (a provider of this catalogue, with a
// few parameters) and says how to show what the source returns. Everything below is deterministic and total: a damaged
// file never throws, it loses the part that is wrong and says so.
//
// Layout of this file:
//   1. small helpers                      4. validate / compact / inspect a dashboard
//   2. the provider catalogue             5. query: where, group, aggregate, sort
//   3. the widget catalogue               6. shapers: table + widget -> what a renderer draws

// ── 1. helpers ───────────────────────────────────────────────────────────────

export const KIND = 'dashboard'
export const VERSION = 1
export const LIMITS = { widgets: 24, title: 120, desc: 240, text: 4000, items: 40, cols: 6, cards: 40, nodes: 14, edges: 24, name: 60, doc: 400000, stages: 3, tableCols: 6, followUp: 12 }

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const arr = (v) => (Array.isArray(v) ? v : [])
const obj = (v) => (isObj(v) ? v : {})
const str = (v) => (typeof v === 'string' ? v : '')
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const cut = (s, n) => { const t = String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t }
const clampInt = (v, lo, hi, d) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d }

/** A short lower-case id: letters, digits and hyphens. */
export const slug = (s, fallback = 'dashboard') => {
  const out = String(s === undefined || s === null ? '' : s).toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.name)
  return out === '' ? fallback : out
}

const DAY = 86400000
/** Local calendar day as YYYY-MM-DD. */
export const dayKey = (ms) => {
  const d = new Date(ms)
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
const toMs = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v !== '') { const t = Date.parse(v); if (!Number.isNaN(t)) return t }
  return null
}
const lastDays = (n, nowMs) => { const out = []; for (let i = n - 1; i >= 0; i--) out.push(dayKey(nowMs - i * DAY)); return out }
/** A local calendar day as a whole number (days since 1970): two of them subtract into a number of days, whatever the time zone or the hour. */
const localDayNo = (ms) => { const d = new Date(ms); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY) }
/** The same number for a `YYYY-MM-DD` text, or null when the text is not a date. */
const dateDayNo = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(s)); return m === null ? null : Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY) }

// ── 2. the provider catalogue ────────────────────────────────────────────────
//
// A provider turns one or two same-origin routes into a TABLE: { columns: [{ id, label, type }], rows: [{...}], meta }.
// `routes(params, now)` lists the requests the page makes; `build(parts, params, now)` turns the answers (by route key) into the table.
// Types: 'string' | 'number' | 'date' (YYYY-MM-DD) | 'time' (ISO) | 'state'.
// States, everywhere: done | failed | queued | upcoming | paused | none.

const col = (id, label, type) => ({ id, label, type })
const table = (columns, rows, meta) => ({ columns, rows, meta: Object.assign({ note: '', xDomain: null }, meta || {}) })
const modelKey = (k) => { const i = String(k).indexOf('/'); return i < 0 ? { provider: '', model: String(k) } : { provider: String(k).slice(0, i), model: String(k).slice(i + 1) } }
// The price kind of a model key, as the Usage page tells it: a Kybernos model is counted by the plan (not money), a local or free offer costs nothing.
const FREE_ROUTES = { 'opencode-free': 1, ollama: 1, lmstudio: 1, llamacpp: 1, 'llama.cpp': 1, local: 1 }
const priceKind = (k) => { const p = modelKey(k).provider.toLowerCase(); return p === 'kybernos' ? 'plan' : (own(FREE_ROUTES, p) ? 'free' : 'priced') }
/** USD per million tokens out of a /kybernos-models/modelsdev `match`, or null (the same reading as the Usage page). */
const priceOf = (m) => {
  if (!isObj(m)) return null
  const n = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  const i = n(m.costIn); const o = n(m.costOut)
  if (i === null && o === null) return null
  return { in: i === null ? 0 : i, out: o === null ? 0 : o, cr: n(m.cacheRead), cw: n(m.cacheWrite) }
}

function runStatus (s) {
  const v = str(s).toLowerCase()
  if (v === 'error' || v === 'failed' || v === 'fail') return 'failed'
  if (v === 'fired' || v === 'done' || v === 'ok' || v === 'success') return 'done'
  if (v === 'queued' || v === 'pending') return 'queued'
  return v === '' ? 'none' : v
}
const taskRows = (json) => arr(obj(json).tasks).filter((t) => isObj(t) && typeof t.id === 'string')
function scheduleText (s) {
  if (typeof s === 'string') return s
  const o = obj(s)
  if (str(o.cron) !== '') return 'cron ' + o.cron
  if (str(o.at) !== '') return 'once ' + o.at
  return str(o.mode)
}

// ── helpers shared by the providers that read rows ──────────────────────────────────────────────────────────────────────────────────────────
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/
/** Every declared column in every row ('' where the row has nothing), so a missing value is empty, never "undefined". */
const bizComplete = (rows, columns) => {
  for (const r of rows) for (const c of columns) if (!own(r, c.id)) r[c.id] = ''
  return rows
}

// ── helpers of the Tables provider (db.rows: the rows of one table of a database made on the Tables page) ────────────────────────────────
const DB_RELATED = 4
const DB_LEFT_OUT = ['sensitive', 'secret']
const encode = encodeURIComponent
/** The database a source means: the one whose id or whose template id is `want`, else the first one. */
const dbPick = (state, want) => {
  const dbs = arr(obj(state).dbs).filter((d) => isObj(d) && typeof d.id === 'string')
  return want === '' ? dbs[0] : dbs.find((d) => d.id === want || d.template === want || (Array.isArray(d.templates) && d.templates.includes(want)))
}
const dbObject = (db, key) => (db === undefined ? undefined : arr(db.objects).find((o) => isObj(o) && (key === '' || o.key === key)))
/** The fields of a table that a dashboard may show: files and the fields kept back (sensitive, secret) are not data for a chart. */
const dbFields = (o) => arr(o.fields).filter((f) => isObj(f) && FIELD_KEY.test(str(f.key)) && f.type !== 'attachment' && !DB_LEFT_OUT.includes(f.protection))
const dbColumnType = (f) => (f.type === 'number' || f.type === 'money' ? 'number' : (f.type === 'date' ? 'date' : 'string'))
const dbOption = (f, key) => { const o = arr(f.options).find((x) => isObj(x) && x.key === key); return o === undefined ? cut(key, 60) : cut(o.label, 60) }
/** `{ id, label, a, b }` for a `diff` param "a,b" naming two number fields of the table, else null. */
const dbDiff = (fields, text) => {
  const [a, b] = text.split(',').map((k) => k.trim())
  const num2 = (k) => fields.find((f) => f.key === k && (f.type === 'number' || f.type === 'money'))
  const fa = num2(a)
  const fb = num2(b)
  return fa === undefined || fb === undefined || a === b ? null : { id: a + '_minus_' + b, label: (cut(fa.label, 40) || a) + ' minus ' + (cut(fb.label, 40) || b), a, b }
}
/** The day of a record's `{ by, at }` stamp, '' when it has none. */
const dbDay = (stamp) => { const ms = toMs(obj(stamp).at); return ms === null ? '' : dayKey(ms) }
/** The one title a row has, for the rows that link to it. */
const dbTitleOf = (rec, o) => (isObj(rec) && isObj(rec.values) ? cut(rec.values[o.title], 120) : '')

// ── helpers of the activity providers (approvals.pending, log.connectors) ──────────────────────────────────────────────────────────────────
/** `mcp__composio__GMAIL_SEND_EMAIL` → { app: 'gmail', tool: 'send email' }; `mcp__notion__search` → { app: 'notion', tool: 'search' }. */
export const appOfTool = (name) => {
  const parts = str(name).split('__')
  if (parts.length < 3) return { app: cut(parts[parts.length - 1], 40).toLowerCase(), tool: '' }
  const server = parts[1].toLowerCase()
  const rest = parts.slice(2).join('__')
  if (server === 'composio' || /^[A-Z0-9]+_[A-Z0-9_]+$/.test(rest)) {
    const i = rest.indexOf('_')
    return { app: cut(i < 0 ? rest : rest.slice(0, i), 40).toLowerCase(), tool: cut(i < 0 ? '' : rest.slice(i + 1), 60).toLowerCase().replace(/_/g, ' ') }
  }
  return { app: cut(server, 40), tool: cut(rest, 60).replace(/_/g, ' ') }
}
/** The app of one connector call of the activity journal: an action in a connected app (`connections_execute`, Composio) is named by its
 *  `action` (GMAIL_SEND_EMAIL → gmail), an MCP tool by its own name. A connected-app call whose action the journal did not keep is still counted. */
export const appOfCall = (e) => {
  if (!isObj(e)) return { app: '', tool: '' }
  if (str(e.tool) === 'connections_execute') return str(e.action) !== '' ? appOfTool('mcp__composio__' + str(e.action)) : { app: 'connected app', tool: '' }
  return appOfTool(e.tool)
}
const OUTBOUND_APP = { email: 'gmail', reply: 'gmail', call: 'phone', voice_capture: 'phone', spokesperson: 'phone' }
/** The requests that wait for the person, from the three routes that know them. A route that did not answer adds nothing. */
function approvalRows (parts) {
  const rows = []
  for (const a of arr(obj(parts.outbound).approvals)) {
    if (!isObj(a) || str(a.id) === '') continue
    const kind = str(a.kind)
    const what = kind === 'call' ? 'Call ' + cut(a.to, 80) : (kind === 'voice_capture' ? 'Record a voice for ' + cut(a.to, 80) : (kind === 'spokesperson' ? 'Speak for you to ' + cut(a.to, 80) : 'E-mail to ' + cut(a.to, 80)))
    rows.push({ id: str(a.id), kind: kind === '' ? 'outbound' : kind, title: what, detail: cut(a.subject, 160) || cut(a.text, 160), app: OUTBOUND_APP[kind] || '', who: cut(a.to, 80), at: str(a.expiresAt), session: '', state: 'queued', count: 1 })
  }
  for (const a of arr(obj(parts.computer).approvals)) {
    if (!isObj(a) || str(a.id) === '') continue
    rows.push({ id: str(a.id), kind: 'computer', title: 'Cloud computer: ' + (cut(a.kind, 20) || 'action'), detail: cut(a.summary, 160), app: 'computer', who: cut(a.kind, 20) || 'other', at: str(a.expiresAt), session: '', state: 'queued', count: 1 })
  }
  // a chat stopped on a tool approval: asked without a decision after it, counted per chat
  const log = obj(parts.log)
  const titles = obj(log.titles)
  const open = new Map()
  for (const e of arr(log.events)) {
    if (!isObj(e) || e.type !== 'approval' || str(e.session) === '') continue
    const s = str(e.session)
    const cur = open.get(s) || { n: 0, at: '' }
    if (e.kind === 'asked') { cur.n += 1; cur.at = str(e.at) } else if (e.kind === 'decided') cur.n = Math.max(0, cur.n - 1)
    open.set(s, cur)
  }
  for (const [s, v] of open) {
    if (v.n <= 0) continue
    rows.push({ id: 'chat:' + s, kind: 'chat', title: cut(titles[s], 100) || 'A chat', detail: v.n === 1 ? 'A tool waits for your approval' : v.n + ' tools wait for your approval', app: 'chat', who: '', at: v.at, session: s, state: 'queued', count: v.n })
  }
  rows.sort((a, b) => (a.at < b.at ? 1 : -1))
  return table(PROVIDERS['approvals.pending'].columns, rows)
}

// Which chat is Kaby's own (the pointer, read by the dashboards' host) and which chats are automation runs: the « Kaby » and « channel » columns of the activity sources.
const KABY_CHAT_ROUTE = { key: 'kabyChat', method: 'GET', path: '/kybernos-dashboards/kaby-session', optional: true }
const bareSession = (v) => str(v).replace(/^session-/, '')
const kabyChatOf = (parts) => bareSession(obj(parts.kabyChat).kaby)
/** session id (no prefix) → automation name, from the runs each automation keeps. */
const automationSessions = (tasks) => {
  const out = new Map()
  for (const t of taskRows(tasks)) for (const h of arr(t.history)) { const sid = bareSession(obj(h).sessionId); if (sid !== '') out.set(sid, cut(t.name, 80) || t.id) }
  return out
}

// ── composed sources (kaby.flow, kaby.gain): one widget reads several providers, each route key prefixed by the provider's letter ──
const subRoutes = (pre, id, p, now) => arr(PROVIDERS[id].routes(p, now)).map((r) => ({ ...r, key: pre + '/' + r.key }))
const subParts = (parts, pre) => { const o = {}; for (const k of Object.keys(obj(parts))) if (k.startsWith(pre + '/')) o[k.slice(pre.length + 1)] = parts[k]; return o }
const subNext = (pre, id, parts, p, now) => (typeof PROVIDERS[id].next === 'function' ? arr(PROVIDERS[id].next(subParts(parts, pre), p, now)).map((r) => ({ ...r, key: pre + '/' + r.key })) : [])
const subBuild = (pre, id, parts, p, now, extra) => { try { return PROVIDERS[id].build(Object.assign(subParts(parts, pre), extra || {}), p, now) } catch (e) { return table(PROVIDERS[id].columns, []) } }
/** The minutes a person would take for one request of each kind: the gain widget's starting guess, which the person changes. */
export const GAIN_MINUTES = { chat: 8, phone: 6, whatsapp: 4, telegram: 4, automation: 10, wake: 15, assistant: 5, other: 5 }
const FLOW_LIMITS = { channels: 8, teams: 5, agents: 4, apps: 10 }
const worstState = (states) => (states.includes('failed') ? 'failed' : (states.includes('queued') ? 'queued' : 'done'))
/** The rows of kaby.flow: one per node, measured where the journals measure, declared where only the team's definition knows. */
function flowRows (parts, days, now) {
  const j = subBuild('j', 'kaby.journal', parts, { days }, now).rows
  const c = subBuild('c', 'log.connectors', parts, { days }, now, { tasks: parts['j/tasks'] }).rows
  const rows = []
  const node = (o) => { const r = Object.assign({ parents: '', count: 0, state: 'done', app: '', team: '' }, o); rows.push(r); return r }
  // the channels, then Kaby
  const ch = new Map()
  for (const r of j) { const k = r.channel || 'other'; const v = ch.get(k) || { n: 0, st: [] }; v.n += 1; v.st.push(r.state); ch.set(k, v) }
  const chans = Array.from(ch.entries()).sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).slice(0, FLOW_LIMITS.channels)
  for (const [k, v] of chans) node({ node: 'ch:' + k, kind: 'channel', label: k, count: v.n, state: worstState(v.st) })
  node({ node: 'k', kind: 'root', label: 'Kaby', parents: chans.map(([k]) => 'ch:' + k).join(','), count: j.length, state: worstState(j.map((r) => r.state)) })
  // Kaby itself, as a team: its own requests, the other chats, the automations
  const selfOf = (r) => (r.kaby === 'yes' ? 'self:kaby' : (r.channel === 'automation' ? 'self:auto' : 'self:chats'))
  const self = new Map([['self:kaby', { label: 'Kaby itself', n: 0, st: [] }], ['self:chats', { label: 'Other chats', n: 0, st: [] }], ['self:auto', { label: 'Automations', n: 0, st: [] }]])
  for (const r of j) { const v = self.get(selfOf(r)); v.n += 1; v.st.push(r.state) }
  const apps = new Map()
  const addApp = (app, parent, n) => { if (app === '' || app === 'connected app') return; const v = apps.get(app) || { n: 0, from: new Set() }; v.n += n; v.from.add(parent); apps.set(app, v) }
  for (const r of c) { const a = selfOf(r); if (self.get(a).n === 0) self.get(a).touched = true; addApp(r.app, a, 1) }
  const selfAgents = Array.from(self.entries()).filter(([, v]) => v.n > 0 || v.touched === true)
  if (selfAgents.length > 0) {
    node({ node: 't:self', kind: 'team', label: 'Kaby and your chats', parents: 'k', count: selfAgents.reduce((a, [, v]) => a + v.n, 0), state: worstState(selfAgents.flatMap(([, v]) => v.st)), team: 'self' })
    for (const [id, v] of selfAgents) node({ node: id, kind: 'agent', label: v.label, parents: 't:self', count: v.n, state: worstState(v.st), team: 'self' })
  }
  // the AI Agent Teams: their members' runs (the team's ledger), the apps their roles declare
  const names = new Map(subBuild('t', 'teams.list', parts, {}, now).rows.map((r) => [r.id, r.team]))
  const roles = new Map()
  for (const root of arr(obj(subParts(parts, 't').load).roots)) for (const k of arr(obj(root).kybers)) { const id = str(obj(k).id).toLowerCase(); if (id !== '' && !roles.has(id)) roles.set(id, arr(k.roles).filter(isObj)) }
  const ledgers = new Map(arr(obj(subParts(parts, 'l').state).kybers).filter((k) => isObj(k) && typeof k.id === 'string').map((k) => [k.id.toLowerCase(), k]))
  const teamIds = Array.from(new Set(Array.from(names.keys()).concat(Array.from(ledgers.keys()))))
  const runsOf = (id) => num(obj(ledgers.get(id)).totalRuns)
  teamIds.sort((a, b) => runsOf(b) - runsOf(a) || (a < b ? -1 : 1))
  for (const id of teamIds.slice(0, FLOW_LIMITS.teams)) {
    const led = obj(ledgers.get(id))
    const decl = roles.get(id) || []
    let members = arr(led.membres).filter(isObj).map((m) => ({ role: cut(m.role, 40), runs: num(m.runs), bad: /fail|error|échec|echec|\bko\b/i.test(str(m.outcome)) }))
    if (members.length === 0) members = decl.map((r) => ({ role: cut(r.id, 40), runs: 0, bad: false }))
    members = members.filter((m) => m.role !== '' && m.role !== '?').slice(0, FLOW_LIMITS.agents)
    const tid = 't:' + id
    node({ node: tid, kind: 'team', label: names.get(id) || id, parents: 'k', count: num(led.totalRuns) || members.reduce((a, m) => a + m.runs, 0), state: members.some((m) => m.bad) ? 'failed' : 'done', team: id })
    for (const m of members) {
      const aid = 'a:' + id + ':' + m.role
      node({ node: aid, kind: 'agent', label: m.role, parents: tid, count: m.runs, state: m.bad ? 'failed' : 'done', team: id })
      const r = decl.find((x) => str(x.id) === m.role)
      for (const t of arr(r && r.tools)) if (str(t).startsWith('mcp__')) addApp(appOfTool(t).app, aid, 0)
    }
  }
  for (const [app, v] of Array.from(apps.entries()).sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)).slice(0, FLOW_LIMITS.apps)) node({ node: 'app:' + app, kind: 'app', label: app, parents: Array.from(v.from).join(','), count: v.n, app })
  if (rows.every((r) => r.kind === 'root')) rows.length = 0
  // who a live event belongs to: the chat of each request (its channel, and whether it is Kaby's), its title
  const sessions = {}
  const titles = {}
  for (const r of j) if (r.session !== '') { sessions[r.session] = r.channel; if (r.asked !== '') titles[r.session] = r.asked }
  for (const r of c) if (r.session !== '' && sessions[bareSession(r.session)] === undefined) sessions[bareSession(r.session)] = r.channel
  return table(PROVIDERS['kaby.flow'].columns, rows, { kabyChat: bareSession(obj(parts['j/journal']).kaby), sessions, titles, note: rows.some((r) => r.kind === 'team' && r.node !== 't:self') ? 'A team member counts its runs since the team exists; its apps are the ones its role declares.' : '' })
}

export const PROVIDERS = {
  'usage.daily': {
    label: 'Tokens per day and model',
    about: 'Tokens used by your own keys and local models, one row per day and model. Money is not stored: tokens are.',
    params: { days: 'number 1..120, default 14' },
    period: true,
    columns: [col('day', 'Day', 'date'), col('model', 'Model', 'string'), col('provider', 'Provider', 'string'), col('tokens', 'Tokens', 'number'), col('input', 'Input tokens', 'number'), col('output', 'Output tokens', 'number'), col('cache_read', 'Cache read tokens', 'number'), col('cache_write', 'Cache write tokens', 'number')],
    routes: (p) => [{ key: 'summary', method: 'GET', path: '/kybernos-usage/summary?days=' + clampInt(p.days, 1, 120, 14) }],
    build: (parts, p) => {
      const j = obj(parts.summary)
      const rows = []
      for (const d of arr(j.daily)) {
        const models = obj(obj(d).models)
        for (const k of Object.keys(models)) {
          const t = obj(models[k])
          const u = num(t.u); const o = num(t.o); const cr = num(t.cr); const cw = num(t.cw)
          const m = modelKey(k)
          rows.push({ day: str(d.day), model: m.model, provider: m.provider, tokens: u + o + cr + cw, input: u, output: o, cache_read: cr, cache_write: cw })
        }
      }
      const days = arr(j.daily).map((d) => str(obj(d).day)).filter((d) => d !== '')
      return table(PROVIDERS['usage.daily'].columns, rows, { xDomain: { field: 'day', values: days }, note: obj(j.before) && Object.keys(obj(j.before)).length > 0 ? 'Usage before the first measure is not dated and is not shown.' : '' })
    },
  },
  'usage.sessions': {
    label: 'Tokens per session',
    about: 'The sessions that used tokens in the period, newest first (up to 40).',
    params: { days: 'number 1..120, default 14' },
    period: true,
    columns: [col('session', 'Session', 'string'), col('title', 'Title', 'string'), col('seen', 'Last seen', 'time'), col('day', 'Day', 'date'), col('tokens', 'Tokens', 'number'), col('models', 'Models used', 'number')],
    routes: (p) => [{ key: 'summary', method: 'GET', path: '/kybernos-usage/summary?days=' + clampInt(p.days, 1, 120, 14) }],
    build: (parts) => {
      const rows = arr(obj(parts.summary).sessions).filter(isObj).map((s) => {
        const ms = obj(s.models)
        let tokens = 0
        for (const k of Object.keys(ms)) { const t = obj(ms[k]); tokens += num(t.u) + num(t.o) + num(t.cr) + num(t.cw) }
        const at = toMs(s.seen)
        return { session: str(s.id), title: cut(s.title, 80) || str(s.id).slice(0, 8), seen: str(s.seen), day: at === null ? '' : dayKey(at), tokens, models: Object.keys(ms).length }
      })
      return table(PROVIDERS['usage.sessions'].columns, rows)
    },
  },
  'usage.models': {
    label: 'Tokens per model',
    about: 'The tokens used in the period, one row per model (totals, not per day), with its share of all tokens.',
    params: { days: 'number 1..120, default 14' },
    period: true,
    columns: [col('model', 'Model', 'string'), col('provider', 'Provider', 'string'), col('tokens', 'Tokens', 'number'), col('input', 'Input tokens', 'number'), col('output', 'Output tokens', 'number'), col('cache_read', 'Cache read tokens', 'number'), col('cache_write', 'Cache write tokens', 'number'), col('share', 'Share of all tokens (%)', 'number'), col('cost', 'Cost (USD, public price)', 'number'), col('priced', 'Priced (yes, no, plan, free)', 'string')],
    routes: (p) => [{ key: 'summary', method: 'GET', path: '/kybernos-usage/summary?days=' + clampInt(p.days, 1, 120, 14) }],
    // the public price of each model that has one, as the Usage page reads it (a model the index does not know stays unpriced: never a guessed cost)
    next: (parts) => Object.keys(obj(obj(parts.summary).models)).filter((k) => priceKind(k) === 'priced').slice(0, LIMITS.followUp).map((k) => {
      const m = modelKey(k)
      return { key: 'price:' + k, method: 'GET', path: '/kybernos-models/modelsdev?route=' + encode(m.provider) + '&id=' + encode(m.model), optional: true }
    }),
    build: (parts) => {
      const ms = obj(obj(parts.summary).models)
      const rows = Object.keys(ms).map((k) => {
        const t = obj(ms[k])
        const u = num(t.u); const o = num(t.o); const cr = num(t.cr); const cw = num(t.cw)
        const m = modelKey(k)
        const kind = priceKind(k)
        const price = kind === 'priced' ? priceOf(obj(parts['price:' + k]).match) : null
        const cost = price === null ? 0 : Math.round(((u * price.in + o * price.out + cr * (price.cr === null ? price.in : price.cr) + cw * (price.cw === null ? price.in : price.cw)) / 1e6) * 100) / 100
        return { model: m.model, provider: m.provider, tokens: u + o + cr + cw, input: u, output: o, cache_read: cr, cache_write: cw, share: 0, cost, priced: kind === 'priced' ? (price === null ? 'no' : 'yes') : kind }
      }).filter((r) => r.tokens > 0)
      const all = rows.reduce((a, r) => a + r.tokens, 0)
      for (const r of rows) r.share = all > 0 ? Math.round((r.tokens / all) * 1000) / 10 : 0
      rows.sort((a, b) => b.tokens - a.tokens || (a.model < b.model ? -1 : 1))
      return table(PROVIDERS['usage.models'].columns, rows)
    },
  },
  'usage.totals': {
    label: 'Usage totals',
    about: 'One row with the totals of the period: sessions, active days, tokens (input, output, cache), models used and the first day measured.',
    params: { days: 'number 1..120, default 14' },
    period: true,
    columns: [col('sessions', 'Sessions', 'number'), col('active_days', 'Active days', 'number'), col('tokens', 'Tokens', 'number'), col('input', 'Input tokens', 'number'), col('output', 'Output tokens', 'number'), col('cache_read', 'Cache read tokens', 'number'), col('cache_write', 'Cache write tokens', 'number'), col('models', 'Models used', 'number'), col('since', 'First day measured', 'date')],
    routes: (p) => [{ key: 'summary', method: 'GET', path: '/kybernos-usage/summary?days=' + clampInt(p.days, 1, 120, 14) }],
    build: (parts) => {
      const j = obj(parts.summary)
      if (!Array.isArray(j.daily)) return table(PROVIDERS['usage.totals'].columns, [])
      const ms = obj(j.models)
      const sum = { u: 0, o: 0, cr: 0, cw: 0 }
      for (const k of Object.keys(ms)) { const t = obj(ms[k]); sum.u += num(t.u); sum.o += num(t.o); sum.cr += num(t.cr); sum.cw += num(t.cw) }
      let active = 0
      for (const d of arr(j.daily)) {
        const dm = obj(obj(d).models)
        if (Object.keys(dm).some((k) => { const t = obj(dm[k]); return num(t.u) + num(t.o) + num(t.cr) + num(t.cw) > 0 })) active += 1
      }
      // the ledger lists up to 40 sessions; `sessionCount` is how many there were before that cut (older hosts do not send it)
      const sessions = typeof j.sessionCount === 'number' && Number.isFinite(j.sessionCount) ? j.sessionCount : arr(j.sessions).length
      return table(PROVIDERS['usage.totals'].columns, [{ sessions, active_days: active, tokens: sum.u + sum.o + sum.cr + sum.cw, input: sum.u, output: sum.o, cache_read: sum.cr, cache_write: sum.cw, models: Object.keys(ms).length, since: str(j.since) }])
    },
  },
  'automations.runs': {
    label: 'Automation runs',
    about: 'Past runs of your automations (the last 20 of each), one row per run.',
    params: { days: 'number 1..45, default 14' },
    period: true,
    columns: [col('automation', 'Automation', 'string'), col('id', 'Automation id', 'string'), col('at', 'Started', 'time'), col('day', 'Day', 'date'), col('hour', 'Hour', 'number'), col('state', 'State', 'state'), col('error', 'Error', 'string'), col('session', 'Session', 'string'), col('channel', 'Channel', 'string'), col('kaby', 'Kaby', 'string'), col('runs', 'Runs', 'number')],
    routes: () => [{ key: 'tasks', method: 'POST', path: '/kybernos/tasks', body: { action: 'list' } }, KABY_CHAT_ROUTE],
    build: (parts, p, now) => {
      const days = clampInt(p.days, 1, 45, 14)
      const since = now - days * DAY
      const rows = []
      for (const t of taskRows(parts.tasks)) {
        for (const h of arr(t.history)) {
          const at = toMs(obj(h).at)
          if (at === null || at < since || at > now + DAY) continue
          rows.push({ automation: cut(t.name, 80) || t.id, id: t.id, at: new Date(at).toISOString(), day: dayKey(at), hour: new Date(at).getHours(), state: runStatus(obj(h).status), error: cut(obj(h).error, 120), session: str(obj(h).sessionId), channel: 'automation', kaby: kabyChatOf(parts) !== '' && bareSession(obj(h).sessionId) === kabyChatOf(parts) ? 'yes' : 'no', runs: 1 })
        }
      }
      rows.sort((a, b) => (a.at < b.at ? 1 : -1))
      return table(PROVIDERS['automations.runs'].columns, rows, { xDomain: { field: 'day', values: lastDays(days, now) }, note: 'Each automation keeps its last 20 runs.' })
    },
  },
  'automations.list': {
    label: 'Automations',
    about: 'One row per automation with its schedule and the result of its last run.',
    params: {},
    period: false,
    columns: [col('name', 'Automation', 'string'), col('id', 'Id', 'string'), col('schedule', 'Schedule', 'string'), col('active', 'Active', 'string'), col('state', 'Last run', 'state'), col('last', 'Last run at', 'time'), col('runs', 'Runs kept', 'number'), col('failed', 'Failed runs kept', 'number')],
    routes: () => [{ key: 'tasks', method: 'POST', path: '/kybernos/tasks', body: { action: 'list' } }],
    build: (parts) => {
      const rows = taskRows(parts.tasks).map((t) => {
        const hist = arr(t.history).filter(isObj).slice().sort((a, b) => (toMs(b.at) || 0) - (toMs(a.at) || 0))
        const last = hist[0]
        const active = t.active !== false
        const state = !active ? 'paused' : (last === undefined ? 'none' : runStatus(last.status))
        return { name: cut(t.name, 80) || t.id, id: t.id, schedule: scheduleText(t.schedule), active: active ? 'yes' : 'no', state, last: last === undefined ? '' : str(last.at), runs: hist.length, failed: hist.filter((h) => runStatus(h.status) === 'failed').length }
      })
      return table(PROVIDERS['automations.list'].columns, rows)
    },
  },
  'automations.timeline': {
    label: 'Automations this week',
    about: 'Past runs and planned runs of the scheduled automations over one week (Monday to Sunday), one row per run.',
    params: { weekOffset: 'number -4..4, default 0 (0 = this week)' },
    period: false,
    columns: [col('automation', 'Automation', 'string'), col('id', 'Id', 'string'), col('at', 'At', 'time'), col('day', 'Day', 'date'), col('hour', 'Hour', 'number'), col('state', 'State', 'state'), col('error', 'Error', 'string')],
    weekOf: (now, offset) => {
      const d = new Date(now)
      const dow = (d.getDay() + 6) % 7
      const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow + clampInt(offset, -4, 4, 0) * 7)
      return { from: monday.getTime(), to: monday.getTime() + 7 * DAY }
    },
    routes: (p, now) => {
      const w = PROVIDERS['automations.timeline'].weekOf(now, p.weekOffset)
      return [
        { key: 'tasks', method: 'POST', path: '/kybernos/tasks', body: { action: 'list' } },
        { key: 'occurrences', method: 'GET', path: '/kybernos/tasks/occurrences?from=' + encodeURIComponent(new Date(Math.max(w.from, now)).toISOString()) + '&to=' + encodeURIComponent(new Date(w.to).toISOString()), optional: w.to <= now },
      ]
    },
    build: (parts, p, now) => {
      const w = PROVIDERS['automations.timeline'].weekOf(now, p.weekOffset)
      const tasks = taskRows(parts.tasks)
      const nameOf = {}
      for (const t of tasks) nameOf[t.id] = cut(t.name, 80) || t.id
      const rows = []
      const push = (id, at, state, error) => { rows.push({ automation: nameOf[id] || id, id, at: new Date(at).toISOString(), day: dayKey(at), hour: new Date(at).getHours(), state, error: error || '' }) }
      for (const t of tasks) {
        for (const h of arr(t.history)) { const at = toMs(obj(h).at); if (at !== null && at >= w.from && at < w.to) push(t.id, at, runStatus(obj(h).status), cut(obj(h).error, 120)) }
      }
      for (const o of arr(obj(parts.occurrences).occurrences)) {
        const at = toMs(obj(o).at)
        if (at !== null && at >= w.from && at < w.to && at > now - 60000 && typeof o.id === 'string') push(o.id, at, 'upcoming', '')
      }
      rows.sort((a, b) => (a.at < b.at ? -1 : 1))
      return table(PROVIDERS['automations.timeline'].columns, rows, { xDomain: { field: 'day', values: [0, 1, 2, 3, 4, 5, 6].map((i) => dayKey(w.from + i * DAY + 3600000)) }, note: 'Planned runs come from the scheduler. A paused automation is not planned.' })
    },
  },
  'teams.list': {
    label: 'AI Agent Teams',
    about: 'The AI Agent Teams you defined, with their roles, skills and tools.',
    params: {},
    period: false,
    columns: [col('team', 'AI Agent Team', 'string'), col('id', 'Id', 'string'), col('category', 'Category', 'string'), col('mission', 'Mission', 'string'), col('roles', 'Roles', 'number'), col('skills', 'Declared skills', 'number'), col('tools', 'Tools', 'number')],
    routes: () => [{ key: 'load', method: 'GET', path: '/kybernos/load' }],
    build: (parts) => {
      const seen = new Set()
      const rows = []
      for (const root of arr(obj(parts.load).roots)) {
        for (const k of arr(obj(root).kybers)) {
          const id = str(obj(k).id).toLowerCase()
          if (id === '' || seen.has(id)) continue
          seen.add(id)
          const ui = obj(k.ui)
          const tools = arr(k.roles).reduce((a, r) => a + arr(obj(r).tools).length, 0)
          rows.push({ team: cut(ui.name, 60) || id, id, category: cut(ui.category, 40), mission: cut(k.mission, 140), roles: arr(k.roles).length, skills: arr(k.skillsDeclared).length, tools })
        }
      }
      return table(PROVIDERS['teams.list'].columns, rows)
    },
  },
  'teams.lessons': {
    label: 'Lessons per AI Agent Team',
    about: 'What each AI Agent Team has learned and how often it ran.',
    params: {},
    period: false,
    columns: [col('team', 'AI Agent Team', 'string'), col('lessons', 'Lessons', 'number'), col('runs', 'Runs', 'number'), col('last', 'Last activity', 'time')],
    routes: () => [{ key: 'state', method: 'GET', path: '/kybernos-sessions/state' }],
    build: (parts) => {
      const rows = arr(obj(parts.state).kybers).filter((k) => isObj(k) && typeof k.id === 'string').map((k) => ({
        team: k.id, lessons: typeof k.totalLecons === 'number' ? k.totalLecons : arr(k.lecons).length, runs: typeof k.totalRuns === 'number' ? k.totalRuns : 0, last: k.derniereActivite === undefined || k.derniereActivite === null ? '' : String(k.derniereActivite),
      }))
      return table(PROVIDERS['teams.lessons'].columns, rows)
    },
  },
  'agents.progress': {
    label: 'Agents', about: 'Latest observed turn per agent since startup, up to 512 agents. Stopped turns expire after an hour. Quiet means ten minutes without a tool result, not a confirmed stall.',
    params: {}, period: false,
    columns: [col('label', 'Agent', 'string'), col('at', 'Last event', 'time'), col('steps', 'Tool results', 'number'), col('running', 'Running', 'number'), col('state', 'State', 'state'), col('alerts', 'Alerts', 'number'), col('quiet', 'Quiet', 'number')],
    routes: () => [{ key: 'activity', method: 'GET', path: '/kybernos-dashboards/progress' }],
    build: (parts) => table(PROVIDERS['agents.progress'].columns, parts?.activity?.rows ?? []),
  },
  'approvals.pending': {
    label: 'Waiting for your yes',
    about: 'What Kaby prepared and that waits for the person: e-mails, replies and calls to send, actions of the cloud computer, and chats stopped on a tool approval. One row per request, newest first. Read only: deciding happens on the request\'s own card.',
    params: {},
    period: false,
    columns: [col('id', 'Id', 'string'), col('kind', 'Kind', 'string'), col('title', 'What', 'string'), col('detail', 'Detail', 'string'), col('app', 'App', 'string'), col('who', 'To', 'string'), col('at', 'When', 'time'), col('session', 'Chat', 'string'), col('state', 'State', 'state'), col('count', 'Requests', 'number')],
    routes: () => [
      { key: 'outbound', method: 'GET', path: '/kybernos-cloud/outbound-approvals', optional: true },
      { key: 'computer', method: 'GET', path: '/kybernos-cloud/computer/approvals', optional: true },
      { key: 'log', method: 'GET', path: '/kybernos-log/events?types=approval&limit=500', optional: true },
    ],
    build: (parts) => approvalRows(parts),
  },
  'kaby.journal': {
    label: 'Requests',
    about: 'One row per request answered (the last 7 days at most): Kaby\u2019s own (its chat and wake-ups on this computer, and what it answered on the person\u2019s cloud computers by phone, WhatsApp and Telegram, from Kaby\u2019s journals, with the first words asked) and every other chat and automation (from the activity journal: the chat\u2019s title, never its words). Columns: when, the channel (chat, automation, phone, whatsapp, telegram, wake, assistant), whether it was Kaby (kaby yes/no), how many tools ran, how many actions the person refused, how it ended.',
    params: { days: 'number 1..7, default 1' },
    period: true,
    columns: [col('at', 'At', 'time'), col('day', 'Day', 'date'), col('hour', 'Hour', 'number'), col('channel', 'Channel', 'string'), col('kaby', 'Kaby', 'string'), col('body', 'Where', 'string'), col('asked', 'Asked', 'string'), col('session', 'Chat', 'string'), col('tools', 'Tools run', 'number'), col('apps', 'Apps used', 'string'), col('refused', 'Refused', 'number'), col('state', 'State', 'state'), col('turns', 'Requests', 'number')],
    routes: (p) => {
      const hours = clampInt(p.days, 1, 7, 1) * 24
      return [
        { key: 'journal', method: 'GET', path: '/kybernos-dashboards/kaby-journal?hours=' + hours },
        { key: 'turns', method: 'GET', path: '/kybernos-log/turns?hours=' + hours, optional: true },
        { key: 'tasks', method: 'POST', path: '/kybernos/tasks', body: { action: 'list' }, optional: true },
        { key: 'cloud', method: 'GET', path: '/kybernos-cloud/kaby-journal/cloud?hours=' + hours, optional: true },
      ]
    },
    build: (parts, p, now) => {
      const days = clampInt(p.days, 1, 7, 1)
      const since = now - days * DAY
      const journal = obj(parts.journal)
      // Kaby's journal on this computer, and the one its cloud computers sent to the platform (by phone, WhatsApp, Telegram there): both are Kaby's.
      const rows = arr(journal.entries).concat(arr(obj(parts.cloud).entries).map((e) => (isObj(e) ? { ...e, body: 'cloud' } : e))).filter(isObj).map((e) => {
        const at = toMs(e.at)
        if (at === null) return null
        const tools = Object.values(obj(e.tools)).reduce((a, n) => a + num(n), 0)
        const refused = num(e.refused)
        const apps = Array.from(new Set(Object.keys(obj(e.tools)).filter((n) => n.startsWith('mcp__')).map((n) => appOfTool(n).app).filter((a) => a !== ''))).slice(0, 6).join(',')
        return { at: new Date(at).toISOString(), day: dayKey(at), hour: new Date(at).getHours(), channel: cut(e.channel, 20) || 'other', kaby: 'yes', body: cut(e.body, 20), asked: cut(e.asked, 120), session: '', tools, apps, refused, state: refused > 0 ? 'queued' : 'done', turns: 1 }
      }).filter((r) => r !== null)
      // Every other chat: one row per finished turn. Kaby's own chat is already in its journal (with its words), so it is left out here.
      const kabyChat = bareSession(journal.kaby)
      const automations = automationSessions(parts.tasks)
      const titles = obj(obj(parts.turns).titles)
      for (const t of arr(obj(parts.turns).turns)) {
        if (!isObj(t)) continue
        const at = toMs(t.at)
        const sid = bareSession(t.session)
        if (at === null || at < since || sid === '' || sid === kabyChat) continue
        const auto = automations.get(sid)
        rows.push({ at: new Date(at).toISOString(), day: dayKey(at), hour: new Date(at).getHours(), channel: auto !== undefined ? 'automation' : 'chat', kaby: 'no', body: 'computer', asked: cut(auto !== undefined ? auto : titles[sid], 120), session: sid, tools: num(t.tools), apps: '', refused: 0, state: t.status === 'failed' ? 'failed' : 'done', turns: 1 })
      }
      rows.sort((a, b) => (a.at < b.at ? 1 : -1))
      return table(PROVIDERS['kaby.journal'].columns, rows, { xDomain: { field: 'day', values: lastDays(days, now) } })
    },
  },
  'log.connectors': {
    label: 'Connector calls',
    about: 'One row per call to a connected app (an MCP tool, or an action in an app connected through Kybernos) in the period, newest first, from the activity journal: the app, the tool, the chat. Up to the last 500 calls.',
    params: { days: 'number 1..30, default 1' },
    period: true,
    columns: [col('at', 'At', 'time'), col('day', 'Day', 'date'), col('app', 'App', 'string'), col('tool', 'Tool', 'string'), col('session', 'Chat', 'string'), col('title', 'Chat title', 'string'), col('channel', 'Channel', 'string'), col('kaby', 'Kaby', 'string'), col('calls', 'Calls', 'number')],
    routes: () => [{ key: 'log', method: 'GET', path: '/kybernos-log/events?types=connector&limit=500' }, KABY_CHAT_ROUTE, { key: 'tasks', method: 'POST', path: '/kybernos/tasks', body: { action: 'list' }, optional: true }],
    build: (parts, p, now) => {
      const days = clampInt(p.days, 1, 30, 1)
      const since = now - days * DAY
      const titles = obj(obj(parts.log).titles)
      const kabyChat = kabyChatOf(parts)
      const autos = automationSessions(parts.tasks)
      const rows = []
      for (const e of arr(obj(parts.log).events)) {
        if (!isObj(e) || e.kind !== 'call') continue
        const at = toMs(e.at)
        if (at === null || at < since) continue
        const t = appOfCall(e)
        rows.push({ at: new Date(at).toISOString(), day: dayKey(at), app: t.app, tool: t.tool, session: str(e.session), title: cut(titles[str(e.session)], 80), channel: autos.has(bareSession(e.session)) ? 'automation' : 'chat', kaby: kabyChat !== '' && bareSession(e.session) === kabyChat ? 'yes' : 'no', calls: 1 })
      }
      rows.sort((a, b) => (a.at < b.at ? 1 : -1))
      return table(PROVIDERS['log.connectors'].columns, rows, { xDomain: { field: 'day', values: lastDays(days, now) } })
    },
  },
  'skills.list': {
    label: 'Skills',
    about: 'The skills installed on this computer.',
    params: {},
    period: false,
    columns: [col('skill', 'Skill', 'string'), col('description', 'Description', 'string'), col('source', 'Source', 'string'), col('active', 'Active', 'string'), col('collision', 'Name used twice', 'string')],
    routes: () => [{ key: 'skills', method: 'GET', path: '/kybernos-skills/skills' }],
    build: (parts) => {
      const rows = arr(obj(parts.skills).skills).filter((s) => isObj(s) && typeof s.name === 'string' && s.name !== '').map((s) => ({
        skill: s.name, description: cut(s.description, 140), source: str(s.source) || str(s.root), active: s.active === false ? 'no' : 'yes', collision: s.collision === true ? 'yes' : 'no',
      }))
      return table(PROVIDERS['skills.list'].columns, rows)
    },
  },
  'sessions.runs': {
    label: 'Sessions with runs',
    about: 'Sessions that carry team runs, newest first (up to 200).',
    params: { limit: 'number 1..200, default 50' },
    period: false,
    columns: [col('title', 'Session', 'string'), col('session', 'Session id', 'string'), col('workspace', 'Folder', 'string'), col('runs', 'Runs', 'number'), col('team_runs', 'Team tasks', 'number'), col('at', 'Last activity', 'time'), col('day', 'Day', 'date')],
    routes: (p) => [{ key: 'index', method: 'GET', path: '/kybernos/runs-index?limit=' + clampInt(p.limit, 1, 200, 50) }],
    build: (parts) => {
      const rows = arr(obj(parts.index).entries).filter((e) => isObj(e) && typeof e.sessionId === 'string').map((e) => {
        const at = toMs(e.lastActivityAt)
        const folder = str(e.workspace)
        return { title: cut(e.title, 80) || e.sessionId.slice(0, 8), session: e.sessionId, workspace: folder.split('/').filter(Boolean).slice(-1)[0] || '', runs: num(e.runCount), team_runs: num(e.teamCount), at: at === null ? '' : new Date(at).toISOString(), day: at === null ? '' : dayKey(at) }
      })
      return table(PROVIDERS['sessions.runs'].columns, rows)
    },
  },
  'deliverables.list': {
    label: 'Creations',
    about: 'The files your AI Agent Teams produced (the Creations page).',
    params: { limit: 'number 1..60, default 20' },
    period: false,
    columns: [col('name', 'Name', 'string'), col('kind', 'Kind', 'string'), col('workspace', 'Project', 'string'), col('size', 'Size (KB)', 'number'), col('at', 'Modified', 'time'), col('day', 'Day', 'date')],
    routes: () => [{ key: 'load', method: 'GET', path: '/kybernos/load' }],
    build: (parts, p) => {
      const limit = clampInt(p.limit, 1, 60, 20)
      const kindOf = (n) => { const m = /\.([a-z0-9]{1,8})$/i.exec(n); const e = m === null ? '' : m[1].toLowerCase(); return /^miniapp$/.test(e) ? 'mini app' : (e === 'md' ? 'document' : (e || 'file')) }
      const rows = arr(obj(parts.load).artifacts).filter(isObj).map((a) => {
        const name = cut(a.title || a.name || str(a.path).split('/').pop(), 80)
        const at = toMs(a.mtimeMs)
        return { name, kind: str(a.kind) !== '' ? cut(a.kind, 24) : kindOf(str(a.name || a.path)), workspace: cut(a.workspace, 40), size: Math.round(num(a.size) / 102.4) / 10, at: at === null ? '' : new Date(at).toISOString(), day: at === null ? '' : dayKey(at) }
      }).filter((r) => r.name !== '')
      rows.sort((a, b) => (a.at < b.at ? 1 : -1))
      return table(PROVIDERS['deliverables.list'].columns, rows.slice(0, limit))
    },
  },
  // ── the Tables provider: the rows of one table of a database the person (or Kaby) designed on the Tables page ───────────────────────────────
  // Round one reads `state` (the databases, their tables and fields); round two reads the rows of the table and of the tables its relations point to, so that a link
  // is a title, not an id. A database is named by its id or by the id of the template it came from (a shipped dashboard cannot know a generated id).
  'db.rows': {
    label: 'Table rows',
    about: 'The rows of one table of a database made on the Tables page (contacts, properties, deals, anything the table was designed for), one row per record: its title, the days it was added and changed, and every field of the table under its key. A choice or a multi-choice gives its label (and <key>_key, its key), a checkbox yes or no, a relation the titles of the rows it links to, a date also <key>_in (days until it, negative once past) and <key>_ago (days since it). The record stamps are also created_at/updated_at (full time, type time; created/updated stay the day, for time series). A file field is a files column of {name,url} (url of a picture only). The fields kept back (sensitive, secret) are left out.',
    params: { object: 'text, the key of the table (default: the first table)', db: 'text, a database id or the id of the template it came from (default: the first database)', order: 'text, the key of a choice field: its options give the order of the bars on x, empty ones included', diff: 'text, two number field keys "a,b": adds the column a_minus_b, a minus b (stock against its reorder level)' },
    period: false,
    sparse: true,
    open: true,
    columns: [col('title', 'Title', 'string'), col('created', 'Added', 'date'), col('updated', 'Changed', 'date'), col('created_at', 'Added at', 'time'), col('updated_at', 'Changed at', 'time')],
    routes: () => [{ key: 'state', method: 'GET', path: '/kybernos-db/state' }],
    next: (parts, p) => {
      const db = dbPick(parts.state, str(p.db))
      const o = dbObject(db, str(p.object))
      if (o === undefined) return []
      const q = '/kybernos-db/records?db=' + encode(db.id) + '&object='
      const out = [{ key: 'rows', method: 'GET', path: q + encode(o.key) }]
      const seen = new Set([o.key])
      for (const f of dbFields(o)) {
        if (f.type !== 'relation' || typeof f.to !== 'string' || seen.has(f.to) || dbObject(db, f.to) === undefined || seen.size > DB_RELATED) continue
        seen.add(f.to)
        out.push({ key: 'to:' + f.to, method: 'GET', path: q + encode(f.to), optional: true })
      }
      return out
    },
    build: (parts, p, now) => {
      const base = PROVIDERS['db.rows'].columns
      const db = dbPick(parts.state, str(p.db))
      const o = dbObject(db, str(p.object))
      if (o === undefined) return table(base, [], { note: db === undefined ? 'No database found.' : 'No such table in this database.' })
      const fields = dbFields(o)
      const columns = base.slice()
      const has = new Set(columns.map((c) => c.id))
      const add = (id, label, type) => { if (!has.has(id)) { has.add(id); columns.push(col(id, label, type)) } }
      for (const f of fields) {
        const label = cut(f.label, 60) || f.key
        add(f.key, label, dbColumnType(f))
        if (f.type === 'date') { add(f.key + '_in', label + ' in (days)', 'number'); add(f.key + '_ago', label + ' ago (days)', 'number') }
        if (f.type === 'choice' || f.type === 'multichoice') add(f.key + '_key', label + ' key', 'string')
      }
      // Files a row holds: a 'files' column of { name, url } (url only for a picture the GUI may draw in place, never an SVG).
      const fileFields = arr(o.fields).filter((f) => isObj(f) && FIELD_KEY.test(str(f.key)) && f.type === 'attachment' && !DB_LEFT_OUT.includes(f.protection))
      for (const f of fileFields) add(f.key, cut(f.label, 60) || f.key, 'files')
      const dbStamp = (stamp) => { const ms = toMs(obj(stamp).at); return ms === null ? '' : new Date(ms).toISOString() }
      const dbFileUrl = (rec, f, file) => {
        const t = str(file.type).toLowerCase()
        if (!t.startsWith('image/') || t === 'image/svg+xml' || typeof file.hash !== 'string' || file.hash === '' || typeof rec.id !== 'string') return ''
        return '/kybernos-db/file?db=' + encode(db.id) + '&object=' + encode(o.key) + '&id=' + encode(rec.id) + '&field=' + encode(f.key) + '&hash=' + encode(file.hash)
      }
      const diff = dbDiff(fields, str(p.diff))
      if (diff !== null) add(diff.id, diff.label, 'number')
      const titles = new Map()
      for (const f of fields) {
        const target = f.type === 'relation' ? dbObject(db, f.to) : undefined
        if (target === undefined || titles.has(f.to)) continue
        const m = new Map()
        for (const r of arr(obj(parts['to:' + f.to]).records)) if (isObj(r) && typeof r.id === 'string') m.set(r.id, dbTitleOf(r, target))
        titles.set(f.to, m)
      }
      const today = localDayNo(now)
      const rows = []
      for (const rec of arr(obj(parts.rows).records)) {
        if (!isObj(rec) || isObj(rec.deleted) || !isObj(rec.values)) continue
        const row = { title: dbTitleOf(rec, o), created: dbDay(rec.created), updated: dbDay(rec.modified), created_at: dbStamp(rec.created), updated_at: dbStamp(rec.modified) }
        for (const f of fields) {
          const v = rec.values[f.key]
          if (v === null || v === undefined) continue
          if (f.type === 'number' || f.type === 'money') { if (typeof v === 'number' && Number.isFinite(v)) row[f.key] = v } else if (f.type === 'checkbox') row[f.key] = v === true ? 'yes' : 'no'
          else if (f.type === 'choice') { row[f.key] = dbOption(f, v); row[f.key + '_key'] = cut(v, 40) } else if (f.type === 'multichoice') { row[f.key] = arr(v).map((k) => dbOption(f, k)).join(', '); row[f.key + '_key'] = arr(v).filter((k) => typeof k === 'string').join(', ') }
          else if (f.type === 'relation') { const m = titles.get(f.to); row[f.key] = m === undefined ? '' : arr(Array.isArray(v) ? v : [v]).map((id) => (m.has(id) ? m.get(id) : '')).filter((t) => t !== '').join(', ') } else if (typeof v === 'string') {
            row[f.key] = cut(v, 120)
            const day = f.type === 'date' ? dateDayNo(v) : null
            if (day !== null) { row[f.key + '_in'] = day - today; row[f.key + '_ago'] = today - day }
          }
        }
        for (const f of fileFields) {
          const files = arr(rec.values[f.key]).filter(isObj).slice(0, 4).map((file) => ({ name: cut(file.name, 80), url: dbFileUrl(rec, f, file) }))
          row[f.key] = files
        }
        if (diff !== null && typeof row[diff.a] === 'number' && typeof row[diff.b] === 'number') row[diff.id] = Math.round((row[diff.a] - row[diff.b]) * 1e6) / 1e6
        rows.push(row)
      }
      const order = fields.find((f) => f.key === str(p.order) && f.type === 'choice')
      const note = obj(parts.rows).truncated === true ? 'Only the first ' + formatNumber(rows.length, 'number') + ' rows are read.' : ''
      return table(columns, bizComplete(rows, columns), { xDomain: order === undefined ? null : { field: order.key, values: arr(order.options).filter(isObj).map((x) => cut(x.label, 60)) }, note })
    },
  },
  'kaby.flow': {
    label: 'Who does what',
    about: 'The graph of who did what in the period: the channels requests came by, Kaby, the AI Agent Teams and their members, and the apps they touched. One row per node (kind root | channel | team | agent | app) with the nodes it comes from (parents, comma-separated) and a count. Kaby itself is a team (« self ») whose members are its own chat, the other chats and the automations; the apps hang off the member that called them. A team member\'s count is its runs since the team exists (its ledger is not dated by period), and its apps are the ones its role declares. Draw it with a live widget, which adds what happens next as it happens.',
    params: { days: 'number 1..7, default 1' },
    period: true,
    columns: [col('node', 'Node', 'string'), col('kind', 'Kind', 'string'), col('label', 'Name', 'string'), col('parents', 'Comes from', 'string'), col('count', 'Count', 'number'), col('state', 'State', 'state'), col('app', 'App', 'string'), col('team', 'Team', 'string')],
    routes: (p, now) => [].concat(subRoutes('j', 'kaby.journal', { days: clampInt(p.days, 1, 7, 1) }, now), subRoutes('c', 'log.connectors', { days: clampInt(p.days, 1, 7, 1) }, now).filter((r) => r.key !== 'c/tasks').map((r) => ({ ...r, optional: true })), subRoutes('t', 'teams.list', {}, now).map((r) => ({ ...r, optional: true })), subRoutes('l', 'teams.lessons', {}, now).map((r) => ({ ...r, optional: true }))),
    build: (parts, p, now) => flowRows(parts, clampInt(p.days, 1, 7, 1), now),
  },
  'kaby.gain': {
    label: 'What Kaby saves you',
    about: 'The requests of the period by kind (chat, phone, WhatsApp, Telegram, automation, wake-up), one row per kind with how many there were and the minutes a person would take for one (an editable guess, not a measure), and in its meta the real AI cost of the same period at public prices. Draw it with a gain widget, which compares the two by day, month or year.',
    params: { days: 'number 1..7, default 7' },
    period: true,
    columns: [col('kind', 'Kind', 'string'), col('tasks', 'Requests', 'number'), col('minutes', 'Minutes a person would take (guess)', 'number')],
    routes: (p, now) => [].concat(subRoutes('j', 'kaby.journal', { days: clampInt(p.days, 1, 7, 7) }, now), subRoutes('u', 'usage.models', { days: clampInt(p.days, 1, 7, 7) }, now).map((r) => ({ ...r, optional: true }))),
    next: (parts, p, now) => subNext('u', 'usage.models', parts, { days: clampInt(p.days, 1, 7, 7) }, now),
    build: (parts, p, now) => {
      const days = clampInt(p.days, 1, 7, 7)
      const j = subBuild('j', 'kaby.journal', parts, { days }, now)
      const u = subBuild('u', 'usage.models', parts, { days }, now)
      const by = new Map()
      for (const r of j.rows) { const k = GAIN_MINUTES[r.channel] === undefined ? 'other' : r.channel; by.set(k, (by.get(k) || 0) + 1) }
      const rows = Object.keys(GAIN_MINUTES).filter((k) => by.has(k)).map((k) => ({ kind: k, tasks: by.get(k), minutes: GAIN_MINUTES[k] }))
      const cost = Math.round(u.rows.reduce((a, r) => a + num(r.cost), 0) * 100) / 100
      const unpriced = u.rows.filter((r) => r.priced === 'no').length
      return table(PROVIDERS['kaby.gain'].columns, rows, { days, cost, unpriced, costRead: subParts(parts, 'u').summary !== undefined, note: 'The minutes are a guess you can change; the AI cost is measured at public prices.' })
    },
  },
}
export const PROVIDER_IDS = Object.keys(PROVIDERS)

/** The requests to make for a source: [{ key, method, path, body?, optional? }]. */
export const planFor = (source, now) => {
  const p = PROVIDERS[source && source.provider]
  if (p === undefined) return []
  return p.routes(obj(source.params), now)
}
/**
 * The requests of a second round, for the providers whose first answers say what to ask next (the pages after the first, one board per flow):
 * `parts` are the answers of `planFor`, keyed like the plan. [] for a provider with nothing more to ask, and for any failure.
 */
export const planNext = (source, parts, now) => {
  const p = PROVIDERS[source && source.provider]
  if (p === undefined || typeof p.next !== 'function') return []
  try { return arr(p.next(obj(parts), obj(source.params), now)).slice(0, LIMITS.followUp) } catch (e) { return [] }
}
/** The table for a source, from the answers keyed like the plan. Never throws: a provider that cannot read its answer returns an empty table. */
export const buildTable = (source, parts, now) => {
  const p = PROVIDERS[source && source.provider]
  if (p === undefined) return table([], [], { note: 'Unknown source.' })
  try { return p.build(obj(parts), obj(source.params), now) } catch (e) { return table(p.columns, [], { note: 'This source answered something unexpected.' }) }
}
/** Whether a provider's period parameter is honoured: the page says so instead of pretending. */
export const supportsPeriod = (id) => (PROVIDERS[id] ? PROVIDERS[id].period === true : false)

// ── 3. the widget catalogue ──────────────────────────────────────────────────

export const CHART_KINDS = ['columns', 'stacked', 'bars', 'line', 'area', 'donut', 'heatmap', 'ranks']
export const AGGS = ['sum', 'count', 'distinct', 'avg', 'min', 'max', 'last', 'top', 'share']
export const TINTS = ['', 'amber', 'green', 'blue', 'pink']
export const NODE_STATES = ['ok', 'warn', 'fail', 'run', 'idle']
export const FORMATS = ['number', 'compact', 'percent', 'money']
/** A table column's formats: the number formats plus `image` (a text field that holds an image URL). */
export const COLUMN_FORMATS = FORMATS.concat('image')
/** Where this bundle serves the PNG captures a text field points at (index.js mounts it; the client builds relative picture paths through it). */
export const CAPTURE_PREFIX = '/kybernos-dashboards/capture/'
/** The icons a card can carry in its corner (drawn by the page). */
export const CARD_ICONS = ['check', 'spark', 'money', 'alert', 'chat', 'phone', 'clock', 'auto']

export const WIDGETS = {
  card: { w: 3, h: 2, bound: true, about: 'One number with a short line under it and an optional sparkline. metric:{agg,field,where,by?} (agg: sum|count|distinct|avg|min|max|last|top|share; top shows the value of field that weighs most, by = a numeric field, else the most frequent: "Favorite model"; share is the percent of the rows that match metric.match, a where), per (divide the number, e.g. 22000 to say "x times a short novel"), format (number|compact|percent|money), icon (check|spark|money|alert|chat|phone|clock|auto), unit, alertAbove (number turns the card amber), sub:{template:"{v} failed", metric:{...}, state, warnAbove}, spark:{x,y,agg}.' },
  chart: { w: 6, h: 4, bound: true, about: 'kind: columns | stacked | bars (ranked, horizontal) | ranks (ranked rows with an icon: a channel\'s icon, an app\'s logo, a bar and the number) | line | area | donut | heatmap (one cell per day, weeks as columns, x must be a date column). x = field to group by, y = numeric field (omit to count rows), series = field to split by, agg, where, sort, limit.' },
  calendar: { w: 8, h: 5, bound: true, about: 'A week (Monday to Sunday) of events. at = time field, label = text field, state = state field. Best with automations.timeline.' },
  list: { w: 4, h: 5, bound: true, about: 'Rows with a state dot. label (main text), sub, when = fields; state = state field; logo = a field holding an app name (gmail, slack…) drawn as that app\'s logo; logos = a field holding app names separated by commas (drawn small at the end of the row); icon = a field holding a channel (chat, phone, whatsapp, telegram, automation…) drawn as its icon; sort ("-at"), limit; failedChip adds an All/Failed filter; chips:[{label, field, value | in:[values]}] adds quick filters (All first); detail:true opens a row in a side panel with every field of it, detailNote = one line said there (what the source does not measure).' },
  runs: { w: 4, h: 4, bound: true, about: 'One row per name with its last runs as dots, oldest to newest (ok, failed, waiting). label = the field that names the row (automation), state = state field, at = time field; last = how many dots (default 7); limit.' },
  tiles: { w: 6, h: 3, bound: true, about: 'A grid of tiles, one per value of label (an app, a team), with a number: value = numeric field summed (omit to count rows), sub = field whose latest value is shown under it, at = time field that orders "latest"; logo:true draws label as an app logo, else an initial; dimBelow = tiles under this number are dimmed; limit.' },
  live: { w: 12, h: 6, bound: true, about: 'Who does what, live (source kaby.flow): Kaby, the channels, the AI Agent Teams and their members, the apps, drawn as a tree, neurons, a constellation or a flow (view, the person can switch), with the next actions of Kaby lighting their path as they happen and a feed beside it (failures and approvals stand out). Read only.' },
  gain: { w: 12, h: 4, bound: true, about: 'What Kaby saves you (source kaby.gain): the real AI cost of the period against the time a person would have spent on the same requests (minutes per kind and an hourly rate, guesses the person can change), by day, month or year. Always labelled an estimate. rate = the starting hourly rate in dollars (default 35).' },
  approvals: { w: 12, h: 3, bound: true, about: 'The requests that wait for the person, as cards they slide through (source approvals.pending). Each card opens where the request is decided: a dashboard never decides. limit.' },
  kanban: { w: 8, h: 5, bound: false, about: 'Bound: groupBy = field, columns = [{value,label}], label, sub (fields). Manual (manual:true): cols = [{t, c:[[title, sub]]}] that the user drags.' },
  board: { w: 12, h: 5, bound: true, about: 'One CRM-style widget with three views the person switches between (Pipeline kanban / List table / Calendar week), filter selects, a free-text search and a match count. groupBy = field that makes the pipeline columns, columns = [{value,label}] (the pipeline columns, max 6), label = field shown as the card/row title, sub = optional field under it, at = date field for the calendar view and for the small created/updated line on pipeline cards (default "created"; the client also shows "updated" when the source has it), state = optional state field for the calendar (defaults to groupBy), thumb = optional field drawn as a picture on top of each pipeline card: a files field or a text field whose value is an image URL (http(s), a site path, or a relative picture path served by this bundle\'s capture route). Defaults to the first files column, then to the first listColumns entry with format "image". filterFields = up to 3 fields that get a filter select ("" means all), listColumns = [{field,label?,format? (number|compact|percent|image),bar?}] for the list view (max 6; omit to let the client derive label/sub/groupBy/filters/dates), view = pipeline|list|calendar (the opening view, default pipeline), limit (rows per pipeline column, list rows are capped higher), where.' },
  table: { w: 6, h: 4, bound: true, about: 'Rows and columns of the source. columns:[{field,label?,format? (number|compact|percent|image),bar?}] (the first is the row label). format:"image" draws a text field that holds an image URL (http(s), a site path, or a relative picture path served by this bundle\'s capture route) as a thumbnail, falling back to its text when the picture cannot be loaded. sort ("-tokens"), limit, where, swatch (a colour square before the label, the same hue as the same rank in a chart). bar:true draws a numeric column as a bar. A table of more than 10 rows carries a free-text search field over every column.' },
  liveOperations: { w: 12, h: 8, bound: false, about: 'Interactive sample map. Only on explicit selection in a saved dashboard: read finished chat turns live or replay a period. No execution.' },
  missionSample: { w: 4, h: 4, bound: false, about: 'Fictional Studio Forma demo only. Never use for real data. Section: briefing, operations, decision, business, learning, resources or journal.' },
  note: { w: 4, h: 3, bound: false, about: 'Free text, or a checklist (check:[[text, done]]); rules:true shows the checklist as fixed rules (no ticking). tint: amber | green | blue | pink. Written in the dashboard file itself.' },
  carousel: { w: 12, h: 3, bound: true, about: 'Cards you scroll sideways. label, sub, kind = fields; limit.' },
  flow: { w: 12, h: 5, bound: false, about: 'Nodes and links, like a pipeline. nodes:[{id,t,k,s,sub,x,y,bind?}] s = ok | warn | fail | run | idle; edges:[[from,to,"f"?]] ("f" = on failure). A node can show a live number: bind:{source:{provider,params},metric:{agg,field,where},template:"{v} runs",warnAbove?,failAbove?} (the node\'s state turns warn/fail above the threshold). x 0..780, y 0..160, a node is 180x56.' },
  sankey: { w: 8, h: 5, bound: true, about: 'Where a quantity goes, in 2 or 3 stages. stages = [field, field, field?], value = numeric field, where.' },
}
export const WIDGET_TYPES = Object.keys(WIDGETS)

const cleanWhere = (raw) => {
  const out = []
  const ops = ['=', '!=', 'in', 'not_in', '>', '>=', '<', '<=', 'contains', 'empty', 'not_empty']
  if (isObj(raw)) { for (const k of Object.keys(raw).slice(0, 6)) { const v = raw[k]; if (typeof v === 'string' || typeof v === 'number') out.push({ field: cut(k, 40), op: '=', value: v }); else if (Array.isArray(v)) out.push({ field: cut(k, 40), op: 'in', value: v.filter((x) => typeof x === 'string' || typeof x === 'number').slice(0, 12) }) } return out }
  for (const w of arr(raw).slice(0, 6)) {
    if (!isObj(w) || str(w.field) === '') continue
    const op = ops.includes(w.op) ? w.op : '='
    const value = Array.isArray(w.value) ? w.value.filter((x) => typeof x === 'string' || typeof x === 'number').slice(0, 12) : (typeof w.value === 'string' || typeof w.value === 'number' ? w.value : '')
    out.push({ field: cut(w.field, 40), op, value })
  }
  return out
}
const cleanMetric = (raw, defAgg) => {
  const m = isObj(raw) ? raw : {}
  const agg = AGGS.includes(m.agg) ? m.agg : defAgg
  const o = { agg }
  if (agg === 'share') { const mt = cleanWhere(m.match); if (mt.length > 0) o.match = mt }
  if (str(m.field) !== '') o.field = cut(m.field, 40)
  if (agg === 'top' && str(m.by) !== '') o.by = cut(m.by, 40)
  const w = cleanWhere(m.where)
  if (w.length > 0) o.where = w
  return o
}
const cleanSource = (raw, errors, at) => {
  if (!isObj(raw) || typeof raw.provider !== 'string') { errors.push(at + ': a source {provider, params?} is required'); return null }
  if (!own(PROVIDERS, raw.provider)) { errors.push(at + ': unknown source "' + cut(raw.provider, 40) + '" (known: ' + PROVIDER_IDS.join(', ') + ')'); return null }
  const params = {}
  const declared = PROVIDERS[raw.provider].params
  for (const k of Object.keys(obj(raw.params)).slice(0, 8)) {
    if (!own(declared, k)) { errors.push(at + ': "' + raw.provider + '" has no parameter "' + cut(k, 30) + '"'); continue }
    const v = raw.params[k]
    if (typeof v === 'number' && Number.isFinite(v)) params[k] = v
    else if (typeof v === 'string') params[k] = cut(v, 60)
  }
  return { provider: raw.provider, params }
}

function cleanWidget (raw, i, errors, usedIds) {
  const at = 'widgets[' + i + ']'
  if (!isObj(raw)) { errors.push(at + ': not an object, dropped'); return null }
  const type = str(raw.type)
  if (!own(WIDGETS, type)) { errors.push(at + ': unknown type "' + cut(type, 30) + '", dropped (known: ' + WIDGET_TYPES.join(', ') + ')'); return null }
  const spec = WIDGETS[type]
  let id = slug(raw.id, type + '-' + (i + 1))
  for (let n = 2; usedIds.has(id); n++) id = slug(raw.id, type) + '-' + n
  usedIds.add(id)
  // A card needs its header, the big value and a footer line: below 2 rows the
  // value overflowed onto the title/icon row instead of shrinking (seen live,
  // a h:1 "79 Bugs" card where the number sat on the title).
  const w = { id, type, title: cut(raw.title, LIMITS.title), w: clampInt(raw.w, 1, 12, spec.w), h: clampInt(raw.h, type === 'card' ? 2 : 1, 8, spec.h) }
  // A strip widget always takes its share of ONE row (span 3 of 4), at every
  // width: a stats strip must never wrap onto several lines (asked live).
  if (raw.strip === true) w.strip = true
  const manualKanban = type === 'kanban' && raw.manual === true
  const needsSource = spec.bound === true || (type === 'kanban' && !manualKanban)
  if (needsSource) {
    const s = cleanSource(raw.source, errors, at)
    if (s === null) return null
    w.source = s
  }
  const field = (key, d) => { const v = cut(raw[key], 40); return v !== '' ? v : d }
  switch (type) {
    case 'liveOperations':
      w.section = 'operations'
      break
    case 'missionSample':
      if (!['briefing', 'operations', 'decision', 'business', 'learning', 'resources', 'journal'].includes(raw.section)) {
        errors.push(at + ': unknown mission sample section, dropped')
        return null
      }
      w.section = raw.section
      break
    case 'card': {
      w.metric = cleanMetric(raw.metric, 'count')
      w.format = FORMATS.includes(raw.format) ? raw.format : 'number'
      if (str(raw.unit) !== '') w.unit = cut(raw.unit, 16)
      if (CARD_ICONS.includes(raw.icon)) w.icon = raw.icon
      if (typeof raw.alertAbove === 'number' && Number.isFinite(raw.alertAbove)) w.alertAbove = raw.alertAbove
      if (typeof raw.per === 'number' && Number.isFinite(raw.per) && raw.per > 0) w.per = raw.per
      if (isObj(raw.sub)) {
        w.sub = { template: cut(raw.sub.template, 80) || '{v}' }
        if (isObj(raw.sub.metric)) w.sub.metric = cleanMetric(raw.sub.metric, 'count')
        if (['ok', 'warn', 'fail', 'idle'].includes(raw.sub.state)) w.sub.state = raw.sub.state
        if (typeof raw.sub.warnAbove === 'number' && Number.isFinite(raw.sub.warnAbove)) w.sub.warnAbove = raw.sub.warnAbove
      }
      if (isObj(raw.spark) && str(raw.spark.x) !== '') {
        w.spark = { x: cut(raw.spark.x, 40), agg: AGGS.includes(raw.spark.agg) ? raw.spark.agg : (str(raw.spark.y) !== '' ? 'sum' : 'count') }
        if (str(raw.spark.y) !== '') w.spark.y = cut(raw.spark.y, 40)
      }
      break
    }
    case 'chart': {
      w.kind = CHART_KINDS.includes(raw.kind) ? raw.kind : 'columns'
      w.x = field('x', ''); if (w.x === '') { errors.push(at + ': a chart needs x (the field to group by)'); return null }
      if (str(raw.y) !== '') w.y = cut(raw.y, 40)
      if (str(raw.series) !== '') w.series = cut(raw.series, 40)
      w.agg = AGGS.includes(raw.agg) ? raw.agg : (w.y === undefined ? 'count' : 'sum')
      const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      if (['x', 'y', '-y'].includes(raw.sort)) w.sort = raw.sort
      w.limit = clampInt(raw.limit, 1, 40, w.kind === 'donut' ? 6 : 8)
      if (str(raw.unit) !== '') w.unit = cut(raw.unit, 16)
      break
    }
    case 'calendar': {
      w.at = field('at', 'at'); w.label = field('label', 'automation'); w.state = field('state', 'state')
      break
    }
    case 'list': {
      w.label = field('label', ''); w.sub = field('sub', ''); w.when = field('when', ''); w.state = field('state', '')
      if (str(raw.logo) !== '') w.logo = cut(raw.logo, 40)
      if (w.label === '') { errors.push(at + ': a list needs label (the field shown on each row)'); return null }
      const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      if (str(raw.sort) !== '') w.sort = cut(raw.sort, 41)
      w.limit = clampInt(raw.limit, 1, 60, 12)
      w.failedChip = raw.failedChip === true
      if (str(raw.logos) !== '') w.logos = cut(raw.logos, 40)
      if (str(raw.icon) !== '') w.icon = cut(raw.icon, 40)
      const chips = arr(raw.chips).filter((c) => isObj(c) && cut(c.label, 30) !== '' && str(c.field) !== '').slice(0, 6).map((c) => {
        const list = arr(c.in).filter((v) => typeof v === 'string' || typeof v === 'number').map((v) => cut(v, 40)).slice(0, 8)
        return list.length > 0 ? { label: cut(c.label, 30), field: cut(c.field, 40), in: list } : { label: cut(c.label, 30), field: cut(c.field, 40), value: cut(c.value, 40) }
      })
      if (chips.length > 0) w.chips = chips
      if (raw.detail === true) w.detail = true
      if (str(raw.detailNote) !== '') w.detailNote = cut(raw.detailNote, 160)
      break
    }
    case 'live': {
      w.view = LIVE_VIEWS.includes(raw.view) ? raw.view : 'tree'
      break
    }
    case 'gain': {
      w.rate = typeof raw.rate === 'number' && Number.isFinite(raw.rate) && raw.rate > 0 ? Math.min(1000, raw.rate) : 35
      break
    }
    case 'runs': {
      w.label = field('label', 'automation'); w.state = field('state', 'state'); w.at = field('at', 'at')
      w.last = clampInt(raw.last, 3, 14, 7)
      w.limit = clampInt(raw.limit, 1, 20, 6)
      break
    }
    case 'tiles': {
      w.label = field('label', '')
      if (w.label === '') { errors.push(at + ': tiles need label (the field each tile is for)'); return null }
      if (str(raw.value) !== '') w.value = cut(raw.value, 40)
      if (str(raw.sub) !== '') w.sub = cut(raw.sub, 40)
      if (str(raw.at) !== '') w.at = cut(raw.at, 40)
      w.logo = raw.logo === true
      if (typeof raw.dimBelow === 'number' && Number.isFinite(raw.dimBelow)) w.dimBelow = raw.dimBelow
      if (str(raw.unit) !== '') w.unit = cut(raw.unit, 24)
      w.limit = clampInt(raw.limit, 1, 24, 8)
      const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      break
    }
    case 'kanban': {
      if (manualKanban) {
        w.manual = true
        w.cols = arr(raw.cols).slice(0, LIMITS.cols).filter(isObj).map((c) => ({ t: cut(c.t, 40), c: arr(c.c).slice(0, LIMITS.cards).filter((k) => Array.isArray(k) || typeof k === 'string').map((k) => (Array.isArray(k) ? [cut(k[0], 80), cut(k[1], 80)] : [cut(k, 80), '']))}))
        if (w.cols.length === 0) w.cols = [{ t: 'To do', c: [] }, { t: 'Doing', c: [] }, { t: 'Done', c: [] }]
      } else {
        w.groupBy = field('groupBy', 'state'); w.label = field('label', ''); w.sub = field('sub', '')
        if (w.label === '') { errors.push(at + ': a bound kanban needs label (the field shown on each card)'); return null }
        w.columns = arr(raw.columns).slice(0, LIMITS.cols).filter(isObj).map((c) => ({ value: cut(c.value, 40), label: cut(c.label, 40) || cut(c.value, 40) }))
        if (w.columns.length === 0) { errors.push(at + ': a bound kanban needs columns:[{value,label}]'); return null }
        w.limit = clampInt(raw.limit, 1, 20, 8)
        const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      }
      break
    }
    case 'board': {
      w.groupBy = field('groupBy', 'state'); w.label = field('label', ''); w.sub = field('sub', ''); w.at = field('at', 'created')
      if (str(raw.state) !== '') w.state = cut(raw.state, 40)
      if (str(raw.thumb) !== '') w.thumb = cut(raw.thumb, 40)
      if (w.label === '') { errors.push(at + ': a board needs label (the field shown as the title of a card or row)'); return null }
      w.columns = arr(raw.columns).slice(0, LIMITS.cols).filter(isObj).map((c) => ({ value: cut(c.value, 40), label: cut(c.label, 40) || cut(c.value, 40) }))
      if (w.columns.length === 0) { errors.push(at + ': a board needs columns:[{value,label}] (the pipeline columns)'); return null }
      const listColumns = arr(raw.listColumns).slice(0, LIMITS.tableCols).filter((c) => isObj(c) && str(c.field) !== '').map((c) => {
        const col = { field: cut(c.field, 40), label: cut(c.label, 40), format: COLUMN_FORMATS.includes(c.format) ? c.format : 'compact' }
        if (c.bar === true) col.bar = true
        return col
      })
      if (listColumns.length > 0) w.listColumns = listColumns
      const seen = new Set()
      w.filterFields = arr(raw.filterFields).map((f) => cut(f, 40)).filter((f) => f !== '' && !seen.has(f) && seen.add(f)).slice(0, 3)
      w.view = ['pipeline', 'list', 'calendar'].includes(raw.view) ? raw.view : 'pipeline'
      w.limit = clampInt(raw.limit, 1, 60, 20)
      const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      break
    }
    case 'note': {
      w.tint = TINTS.includes(raw.tint) ? raw.tint : ''
      if (raw.rules === true && Array.isArray(raw.check)) w.rules = true
      if (Array.isArray(raw.check)) w.check = raw.check.slice(0, LIMITS.items).filter((c) => Array.isArray(c) || typeof c === 'string').map((c) => (Array.isArray(c) ? [cut(c[0], 160), c[1] ? 1 : 0] : [cut(c, 160), 0]))
      else w.text = String(raw.text === undefined || raw.text === null ? '' : raw.text).slice(0, LIMITS.text)
      break
    }
    case 'table': {
      w.columns = arr(raw.columns).slice(0, LIMITS.tableCols).filter((c) => isObj(c) && str(c.field) !== '').map((c) => {
        const col = { field: cut(c.field, 40), label: cut(c.label, 40), format: COLUMN_FORMATS.includes(c.format) ? c.format : 'compact' }
        if (c.bar === true) col.bar = true
        return col
      })
      if (w.columns.length === 0) { errors.push(at + ': a table needs columns:[{field, label?, format?, bar?}]'); return null }
      const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      if (str(raw.sort) !== '') w.sort = cut(raw.sort, 41)
      w.limit = clampInt(raw.limit, 1, 40, 12)
      w.swatch = raw.swatch === true
      break
    }
    case 'approvals': {
      if (w.source.provider !== 'approvals.pending') { errors.push(at + ': an approvals widget reads approvals.pending'); return null }
      w.limit = clampInt(raw.limit, 1, 20, 12)
      break
    }
    case 'carousel': {
      w.label = field('label', ''); w.sub = field('sub', ''); w.kindField = field('kind', '')
      if (w.label === '') { errors.push(at + ': a carousel needs label (the field shown on each card)'); return null }
      w.limit = clampInt(raw.limit, 1, 30, 12)
      break
    }
    case 'flow': {
      const used = new Set()
      w.nodes = arr(raw.nodes).slice(0, LIMITS.nodes).filter(isObj).map((n, k) => {
        let nid = slug(n.id, 'n' + (k + 1)); for (let c = 2; used.has(nid); c++) nid = slug(n.id, 'n') + '-' + c
        used.add(nid)
        const node = { id: nid, t: cut(n.t, 40), k: cut(n.k, 20), s: NODE_STATES.includes(n.s) ? n.s : 'idle', sub: cut(n.sub, 60), x: clampInt(n.x, 0, 780, (k % 4) * 230 + 30), y: clampInt(n.y, 0, 160, Math.floor(k / 4) * 90 + 20) }
        if (isObj(n.bind)) {
          // a live number on the node: a source and a metric, the same pieces as a card (a bad source drops the number, not the node)
          const src = cleanSource(n.bind.source, errors, at + '.nodes[' + k + '].bind')
          if (src !== null) {
            node.bind = { source: src, metric: cleanMetric(n.bind.metric, 'count'), template: cut(n.bind.template, 60) || '{v}' }
            if (typeof n.bind.warnAbove === 'number' && Number.isFinite(n.bind.warnAbove)) node.bind.warnAbove = n.bind.warnAbove
            if (typeof n.bind.failAbove === 'number' && Number.isFinite(n.bind.failAbove)) node.bind.failAbove = n.bind.failAbove
          }
        }
        return node
      })
      w.edges = arr(raw.edges).slice(0, LIMITS.edges).filter((e) => Array.isArray(e) && used.has(slug(e[0], '')) && used.has(slug(e[1], ''))).map((e) => [slug(e[0], ''), slug(e[1], ''), e[2] === 'f' ? 'f' : ''])
      if (w.nodes.length === 0) { errors.push(at + ': a flow needs nodes'); return null }
      break
    }
    case 'sankey': {
      w.stages = arr(raw.stages).filter((s) => typeof s === 'string' && s !== '').map((s) => cut(s, 40)).slice(0, LIMITS.stages)
      if (w.stages.length < 2) { errors.push(at + ': a sankey needs stages: two or three fields'); return null }
      if (str(raw.value) !== '') w.value = cut(raw.value, 40)
      const wh = cleanWhere(raw.where); if (wh.length > 0) w.where = wh
      if (str(raw.unit) !== '') w.unit = cut(raw.unit, 16)
      break
    }
    default: break
  }
  return w
}

// ── 3b. dashboard filters: a few choices at the top that narrow every widget whose source has the field ──────────
// { id, label, field, options: [{ label, value }|{ label, in: [values] }], default }. value '' (or no value, no in) is « all ».
// A widget whose table has no column `field` is not narrowed: a filter never empties a widget it does not speak about.
export const FILTER_LIMITS = { filters: 3, options: 8, values: 8, label: 40, value: 40 }
const FILTER_ID = /^[a-z][a-z0-9_]{0,23}$/
const FIELD_ID = /^[a-z][a-zA-Z0-9_]{0,39}$/
const cleanFilters = (raw, errors) => {
  const out = []
  const ids = new Set()
  arr(raw).forEach((f, i) => {
    const at = 'filters[' + i + ']'
    if (out.length >= FILTER_LIMITS.filters) { if (i === FILTER_LIMITS.filters) errors.push('filters: only the first ' + FILTER_LIMITS.filters + ' are kept'); return }
    if (!isObj(f) || !FILTER_ID.test(str(f.id)) || ids.has(f.id)) { errors.push(at + ': needs a unique id (lowercase letters, digits, _)'); return }
    if (!FIELD_ID.test(str(f.field))) { errors.push(at + ': needs the field (a column id) it narrows'); return }
    const options = []
    for (const o of arr(f.options)) {
      if (options.length >= FILTER_LIMITS.options) break
      if (!isObj(o)) continue
      const label = cut(o.label, FILTER_LIMITS.label)
      if (label === '') continue
      const list = arr(o.in).filter((v) => typeof v === 'string' && v !== '').map((v) => cut(v, FILTER_LIMITS.value)).slice(0, FILTER_LIMITS.values)
      const value = list.length > 0 ? list.join('|') : cut(o.value, FILTER_LIMITS.value)
      if (options.some((x) => x.value === value)) continue
      options.push(list.length > 1 ? { label, value, in: list } : { label, value })
    }
    if (options.length < 2) { errors.push(at + ': needs at least two choices'); return }
    const def = options.some((o) => o.value === str(f.default)) ? str(f.default) : options[0].value
    ids.add(f.id)
    out.push({ id: f.id, label: cut(f.label, FILTER_LIMITS.label) || f.id, field: f.field, options, default: def })
  })
  return out
}
/** The choice of each filter: the one asked when it is an option, else the filter's default. `{ [id]: value }`. */
export const filterPick = (filters, asked) => {
  const a = obj(asked)
  const out = {}
  for (const f of arr(filters)) out[f.id] = f.options.some((o) => o.value === a[f.id]) ? a[f.id] : f.default
  return out
}
/** A table narrowed by the filters' choices: only the filters whose field is a column of the table apply. Pure; returns the same table when nothing applies. */
export const filterTable = (tbl, filters, pick) => {
  if (!isObj(tbl) || !Array.isArray(tbl.rows)) return tbl
  const cols = new Set(arr(tbl.columns).map((c) => obj(c).id))
  const chosen = filterPick(filters, pick)
  const tests = []
  for (const f of arr(filters)) {
    const v = chosen[f.id]
    if (v === '' || !cols.has(f.field)) continue
    const o = f.options.find((x) => x.value === v)
    const allowed = new Set(o !== undefined && Array.isArray(o.in) ? o.in : [v])
    tests.push((r) => allowed.has(String(r[f.field] === undefined || r[f.field] === null ? '' : r[f.field])))
  }
  if (tests.length === 0) return tbl
  return { ...tbl, rows: tbl.rows.filter((r) => tests.every((t) => t(r))) }
}

/** Free-text search over a table's rows: every word of the query, case- and accent-insensitive, must appear somewhere in the row. Pure; the same rows come back when the query is empty. */
const foldText = (v) => String(v === undefined || v === null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const searchRows = (rows, query) => {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0 || !Array.isArray(rows)) return rows
  return rows.filter((r) => {
    const hay = foldText(Object.values(isObj(r) ? r : {}).map((v) => (v === undefined || v === null ? '' : String(v))).join(' '))
    return words.every((w) => hay.includes(w))
  })
}

/** The rows a board widget shows after ITS filters: the widget's `where`, then one equality per active filter select (`picks`, field → value, "" = all), then the free-text search. Pure and testable; the client passes the filtered table to the three view bodies. */
export function boardRows (t, w, picks, query) {
  let rows = applyWhere(t && t.rows, w.where)
  const p = isObj(picks) ? picks : {}
  for (const f of arr(w.filterFields)) {
    const v = p[f]
    if (v === undefined || v === null || v === '') continue
    rows = rows.filter((r) => String(r[f] === undefined || r[f] === null ? '' : r[f]) === String(v))
  }
  return searchRows(rows, query)
}

/**
 * A dashboard from anything. Returns { ok, dashboard, errors }.
 * `ok` is false only when the input is not an object at all; a dashboard with no valid widget is still a dashboard.
 */
export function validateDashboard (raw) {
  const errors = []
  if (!isObj(raw)) return { ok: false, dashboard: emptyDashboard(), errors: ['the dashboard must be an object'] }
  const used = new Set()
  const widgets = []
  arr(raw.widgets).forEach((r, i) => {
    if (widgets.length >= LIMITS.widgets) { if (i === LIMITS.widgets) errors.push('widgets: only the first ' + LIMITS.widgets + ' are kept'); return }
    const w = cleanWidget(r, i, errors, used)
    if (w !== null) widgets.push(w)
  })
  return {
    ok: true,
    errors,
    dashboard: { version: VERSION, name: cut(raw.name, LIMITS.title) || 'Dashboard', desc: cut(raw.desc, LIMITS.desc), widgets, ...(raw.sample === true ? { sample: true } : {}), ...(Array.isArray(raw.filters) ? ((f) => (f.length > 0 ? { filters: f } : {}))(cleanFilters(raw.filters, errors)) : {}) },
  }
}
export const emptyDashboard = () => ({ version: VERSION, name: 'Dashboard', desc: '', widgets: [] })

/**
 * Warnings a person (or the agent) can act on: fields that are not columns of the source, a number asked of a text
 * column, a widget too small to read. Pure; it does not touch the data.
 */
export function inspectDashboard (d) {
  const out = []
  const ws = arr(d && d.widgets)
  const colsOf = (w) => (w.source && PROVIDERS[w.source.provider] ? PROVIDERS[w.source.provider].columns : null)
  const need = (w, cols, field, label, numeric) => {
    if (field === undefined || field === '' || cols === null) return
    const c = cols.find((x) => x.id === field)
    // an open source (Catalog, Contacts) also carries the fields of the item's own type, which no catalogue can list: a plausible field key is not an error there
    if (c === undefined && PROVIDERS[w.source.provider].open === true && FIELD_KEY.test(field)) return
    if (c === undefined) { out.push('widget "' + w.id + '": ' + label + ' "' + field + '" is not a column of ' + w.source.provider + ' (columns: ' + cols.map((x) => x.id).join(', ') + ')'); return }
    if (numeric === true && c.type !== 'number') out.push('widget "' + w.id + '": ' + label + ' "' + field + '" is ' + c.type + ', not a number (use agg "count", or a numeric column)')
  }
  for (const w of ws) {
    const cols = colsOf(w)
    const numericAgg = (m) => m && ['sum', 'avg', 'min', 'max'].includes(m.agg)
    if (w.type === 'card') {
      if (numericAgg(w.metric)) need(w, cols, w.metric.field, 'metric.field', true)
      else if (w.metric && w.metric.field) need(w, cols, w.metric.field, 'metric.field', false)
      if (w.metric && w.metric.agg === 'top') {
        if (w.metric.field === undefined) out.push('widget "' + w.id + '": agg "top" needs metric.field (the value to name)')
        if (w.metric.by !== undefined) need(w, cols, w.metric.by, 'metric.by', true)
      }
      if (w.spark) { need(w, cols, w.spark.x, 'spark.x', false); need(w, cols, w.spark.y, 'spark.y', true) }
      if (w.w < 2) out.push('widget "' + w.id + '": a card narrower than 2 columns is hard to read')
    }
    if (w.type === 'chart') {
      need(w, cols, w.x, 'x', false)
      if (w.y !== undefined) need(w, cols, w.y, 'y', w.agg !== 'count' && w.agg !== 'last')
      need(w, cols, w.series, 'series', false)
      if (w.w < 4) out.push('widget "' + w.id + '": a chart narrower than 4 columns is hard to read')
      if (w.kind === 'heatmap') {
        const xc = cols === null ? undefined : cols.find((c) => c.id === w.x)
        if (xc !== undefined && xc.type !== 'date') out.push('widget "' + w.id + '": a heatmap needs a date column on x, "' + w.x + '" is ' + xc.type)
        if (w.series !== undefined) out.push('widget "' + w.id + '": a heatmap ignores series')
      }
      if (w.kind === 'donut' && w.series !== undefined) out.push('widget "' + w.id + '": a donut ignores series; use kind "stacked" to split by it')
      if (w.source && !supportsPeriod(w.source.provider) && w.source.params.days !== undefined) out.push('widget "' + w.id + '": ' + w.source.provider + ' has no period filter, it shows the current state')
    }
    if (w.type === 'table') {
      for (const c of w.columns) need(w, cols, c.field, 'column', c.bar === true)
      if (w.sort) need(w, cols, w.sort.replace(/^-/, ''), 'sort', false)
      if (w.w < 4) out.push('widget "' + w.id + '": a table narrower than 4 columns is hard to read')
    }
    if (w.type === 'calendar') { need(w, cols, w.at, 'at', false); need(w, cols, w.label, 'label', false); need(w, cols, w.state, 'state', false) }
    if (w.type === 'list') {
      need(w, cols, w.label, 'label', false); need(w, cols, w.sub, 'sub', false); need(w, cols, w.when, 'when', false); need(w, cols, w.state, 'state', false)
      need(w, cols, w.logos, 'logos', false); need(w, cols, w.icon, 'icon', false)
      for (const c of arr(w.chips)) need(w, cols, c.field, 'chip field', false)
    }
    if (w.type === 'runs') { need(w, cols, w.label, 'label', false); need(w, cols, w.state, 'state', false); need(w, cols, w.at, 'at', false) }
    if (w.type === 'live' && w.source && w.source.provider !== 'kaby.flow') out.push('widget "' + w.id + '": a live widget draws the source kaby.flow')
    if (w.type === 'gain' && w.source && w.source.provider !== 'kaby.gain') out.push('widget "' + w.id + '": a gain widget reads the source kaby.gain')
    if (w.type === 'tiles') { need(w, cols, w.label, 'label', false); need(w, cols, w.value, 'value', true); need(w, cols, w.sub, 'sub', false); need(w, cols, w.at, 'at', false) }
    if (w.type === 'kanban' && w.manual !== true) { need(w, cols, w.groupBy, 'groupBy', false); need(w, cols, w.label, 'label', false); need(w, cols, w.sub, 'sub', false) }
    if (w.type === 'board') {
      need(w, cols, w.groupBy, 'groupBy', false); need(w, cols, w.label, 'label', false); need(w, cols, w.sub, 'sub', false); need(w, cols, w.at, 'at', false); need(w, cols, w.state, 'state', false)
      for (const f of arr(w.filterFields)) need(w, cols, f, 'filter field', false)
      for (const c of arr(w.listColumns)) need(w, cols, c.field, 'list column', c.bar === true)
      if (w.w < 6) out.push('widget "' + w.id + '": a board narrower than 6 columns cramps its Pipeline/List/Calendar views')
    }
    if (w.type === 'carousel') { need(w, cols, w.label, 'label', false); need(w, cols, w.sub, 'sub', false); need(w, cols, w.kindField, 'kind', false) }
    if (w.type === 'sankey') { for (const s of w.stages) need(w, cols, s, 'stage', false); need(w, cols, w.value, 'value', true); if (w.value === undefined) out.push('widget "' + w.id + '": a sankey without value counts rows') }
    if (w.type === 'note' && !w.text && !(w.check && w.check.length)) out.push('widget "' + w.id + '": the note is empty')
    if (w.type === 'flow') {
      for (const n of arr(w.nodes)) {
        if (!n.bind) continue
        const pc = PROVIDERS[n.bind.source.provider].columns
        const c = n.bind.metric.field === undefined ? undefined : pc.find((x) => x.id === n.bind.metric.field)
        if (n.bind.metric.field !== undefined && c === undefined) out.push('widget "' + w.id + '": node "' + n.id + '" metric.field "' + n.bind.metric.field + '" is not a column of ' + n.bind.source.provider + ' (columns: ' + pc.map((x) => x.id).join(', ') + ')')
        else if (c !== undefined && ['sum', 'avg', 'min', 'max'].includes(n.bind.metric.agg) && c.type !== 'number') out.push('widget "' + w.id + '": node "' + n.id + '" metric.field "' + n.bind.metric.field + '" is ' + c.type + ', not a number')
        for (const cnd of arr(n.bind.metric.where)) if (!pc.some((x) => x.id === cnd.field)) out.push('widget "' + w.id + '": node "' + n.id + '" filters on "' + cnd.field + '", not a column of ' + n.bind.source.provider)
      }
    }
    if (w.type === 'flow' && w.edges.length === 0 && w.nodes.length > 1) out.push('widget "' + w.id + '": the flow has several nodes and no edge')
  }
  if (ws.length === 0) out.push('the dashboard has no widget yet')
  const seen = new Map()
  for (const w of ws) { const k = w.type + '|' + w.title; if (w.title !== '' && seen.has(k)) out.push('widgets "' + seen.get(k) + '" and "' + w.id + '" have the same type and title'); else seen.set(k, w.id) }
  return out
}

/** What a gallery card needs to sketch a widget: its place, its type and the one thing that changes the picture. */
export function shapeOf (w) {
  const o = { w: w.w, h: w.h, type: w.type }
  if (w.type === 'chart') o.kind = w.kind
  if (w.type === 'card' && w.spark) o.spark = true
  return o
}

/** The sources a dashboard reads: [{ provider, label, widgets }]. */
export function sourcesOf (d) {
  const by = new Map()
  const add = (id, wid) => {
    if (!by.has(id)) by.set(id, { provider: id, label: PROVIDERS[id] ? PROVIDERS[id].label : id, widgets: [] })
    if (!by.get(id).widgets.includes(wid)) by.get(id).widgets.push(wid)
  }
  for (const w of arr(d && d.widgets)) {
    if (w.source) add(w.source.provider, w.id)
    if (w.type === 'flow') for (const n of arr(w.nodes)) if (n.bind && n.bind.source) add(n.bind.source.provider, w.id)
  }
  return Array.from(by.values())
}

/** The text of the agent tool's description for providers and widgets, generated from the same tables the validator uses. */
export function describeCatalogue () {
  const prov = PROVIDER_IDS.map((id) => {
    const p = PROVIDERS[id]
    return '- ' + id + ': ' + p.about + (Object.keys(p.params).length ? ' Params: ' + Object.keys(p.params).map((k) => k + ' (' + p.params[k] + ')').join('; ') + '.' : '')
      + ' Columns: ' + p.columns.map((c) => c.id + ':' + c.type).join(', ') + '.' + (p.period ? '' : ' No period filter: it shows the current state.')
      + (p.open === true ? ' The fields of the item\'s own type are columns too, under their key.' : '')
      + (p.sparse === true ? ' A column can be empty: add not_empty to where before an average, a minimum or a maximum.' : '')
  }).join('\n')
  const wid = WIDGET_TYPES.map((t) => '- ' + t + ' (default ' + WIDGETS[t].w + 'x' + WIDGETS[t].h + '): ' + WIDGETS[t].about).join('\n')
  return { providers: prov, widgets: wid }
}

// ── 5. query ─────────────────────────────────────────────────────────────────

const cellNum = (v) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? n : 0 }
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase()

export function applyWhere (rows, where) {
  const conds = arr(where)
  if (conds.length === 0) return rows
  return rows.filter((r) => conds.every((c) => {
    const v = r[c.field]
    switch (c.op) {
      case '=': return same(v, c.value)
      case '!=': return !same(v, c.value)
      case 'in': return arr(c.value).some((x) => same(v, x))
      case 'not_in': return !arr(c.value).some((x) => same(v, x))
      case '>': return cellNum(v) > cellNum(c.value)
      case '>=': return cellNum(v) >= cellNum(c.value)
      case '<': return cellNum(v) < cellNum(c.value)
      case '<=': return cellNum(v) <= cellNum(c.value)
      case 'contains': return String(v === undefined || v === null ? '' : v).toLowerCase().includes(String(c.value).toLowerCase())
      case 'empty': return v === undefined || v === null || v === ''
      case 'not_empty': return !(v === undefined || v === null || v === '')
      default: return true
    }
  }))
}

/** One number from rows: agg of a field (count needs none). `last` is the value of the last row. */
export function aggregate (rows, agg, field) {
  if (agg === 'distinct' && field !== undefined && field !== '') return new Set(rows.map((r) => String(r[field]))).size
  if (agg === 'count' || field === undefined || field === '') return rows.length
  const vals = rows.map((r) => cellNum(r[field]))
  if (vals.length === 0) return 0
  switch (agg) {
    case 'avg': return vals.reduce((a, b) => a + b, 0) / vals.length
    case 'min': return Math.min.apply(null, vals)
    case 'max': return Math.max.apply(null, vals)
    case 'last': return vals[vals.length - 1]
    default: return vals.reduce((a, b) => a + b, 0)
  }
}

// ── 6. shapers ───────────────────────────────────────────────────────────────

/** 1234 -> "1,234"; 1_250_000 -> "1.3M" in compact. Deterministic: no locale. */
export function formatNumber (v, format) {
  const n = Number.isFinite(v) ? v : 0
  if (format === 'percent') return (Math.round(n * 10) / 10) + '%'
  if (format === 'money') return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const a = Math.abs(n)
  if (format === 'compact' || a >= 1e6) {
    if (a >= 1e9) return (Math.round(n / 1e8) / 10) + 'B'
    if (a >= 1e6) return (Math.round(n / 1e5) / 10) + 'M'
    if (a >= 1e4) return (Math.round(n / 100) / 10) + 'k'
  }
  const r = a >= 100 ? Math.round(n) : Math.round(n * 10) / 10
  const [i, f] = String(r).split('.')
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '')
}

const colType = (t, id) => { const c = arr(t.columns).find((x) => x.id === id); return c === undefined ? 'string' : c.type }
/** The colour a run state keeps in every chart: done is green, failed red, queued amber; the others are quiet greys. */
export const stateTone = (v) => ({ done: 'ok', failed: 'err', queued: 'warn', upcoming: 'idle', paused: 'mute', none: 'mute', stopped: 'mute', warning: 'warn', review: 'err' })[String(v)]

/** The distinct sources the nodes of a flow read: [{ key, source }], key = the source as a string (what the page indexes its tables by). */
export function flowSources (w) {
  const by = new Map()
  for (const n of arr(w && w.nodes)) {
    if (!n.bind) continue
    const key = n.bind.source.provider + '|' + JSON.stringify(n.bind.source.params)
    if (!by.has(key)) by.set(key, { key, source: n.bind.source })
  }
  return Array.from(by.values())
}
/** One metric over rows: { v, label }. `top` answers with the value of `field` that weighs most (`by` summed, else most rows). */
export function measure (rows, m) {
  // share: the percent of the rows that match (nothing to divide by is 0, never a made-up 100 %)
  if (m.agg === 'share') return { v: rows.length === 0 ? 0 : Math.round((applyWhere(rows, m.match).length / rows.length) * 1000) / 10, label: null }
  if (m.agg === 'top' && m.field !== undefined && m.field !== '') {
    const w = new Map()
    for (const r of rows) {
      const k = r[m.field] === undefined || r[m.field] === null ? '' : String(r[m.field])
      if (k === '') continue
      w.set(k, (w.get(k) || 0) + (m.by !== undefined && m.by !== '' ? cellNum(r[m.by]) : 1))
    }
    let best = ''; let bw = -1
    for (const [k, v] of w) if (v > bw || (v === bw && k < best)) { best = k; bw = v }
    return { v: bw < 0 ? 0 : bw, label: best }
  }
  return { v: aggregate(rows, m.agg, m.field), label: null }
}

/** A flow node as drawn: with a bind and the source's table, its line is the live number and its state follows the thresholds. */
export function liveNode (n, t) {
  if (!n.bind || !t) return n
  const m = n.bind.metric
  const r = measure(applyWhere(t.rows, m.where), m)
  const v = r.v
  let st = n.s
  if (typeof n.bind.failAbove === 'number' && v > n.bind.failAbove) st = 'fail'
  else if (typeof n.bind.warnAbove === 'number' && v > n.bind.warnAbove) st = 'warn'
  return Object.assign({}, n, { sub: String(n.bind.template).replace(/\{v\}/g, r.label !== null ? r.label : formatNumber(v, 'number')), s: st })
}

export function cardData (t, w) {
  const rows = applyWhere(t.rows, w.metric.where)
  const m0 = measure(rows, w.metric)
  const v = typeof w.per === 'number' && w.per > 0 ? m0.v / w.per : m0.v
  const out = { value: v, text: formatNumber(v, w.format) + (w.unit ? ' ' + w.unit : ''), sub: '', st: 'ok', spark: null, empty: t.rows.length === 0 }
  if (m0.label !== null) { out.label = m0.label; out.text = m0.label }
  if (w.sub) {
    const m = w.sub.metric ? w.sub.metric : w.metric
    const sm = measure(applyWhere(t.rows, m.where), m)
    const sv = sm.v
    out.sub = String(w.sub.template || '{v}').replace(/\{v\}/g, sm.label !== null ? sm.label : formatNumber(sv, 'number')).replace(/\{total\}/g, formatNumber(v, 'number'))
    out.st = w.sub.state !== undefined ? w.sub.state : (typeof w.sub.warnAbove === 'number' && sv > w.sub.warnAbove ? 'warn' : 'ok')
    out.subValue = sv
  }
  if (typeof w.alertAbove === 'number' && v > w.alertAbove) out.st = 'warn'
  if (w.spark) {
    const dom = t.meta && t.meta.xDomain && t.meta.xDomain.field === w.spark.x ? t.meta.xDomain.values : null
    const by = new Map()
    for (const r of t.rows) { const k = String(r[w.spark.x]); if (!by.has(k)) by.set(k, []); by.get(k).push(r) }
    const keys = dom !== null ? dom : Array.from(by.keys()).sort()
    out.spark = keys.map((k) => aggregate(by.get(k) || [], w.spark.agg, w.spark.y))
  }
  return out
}

/**
 * What a chart draws: { kind, labels:[{key,label}], series:[{key,name,values}], totals, unit, empty }.
 * Time axes are filled from the source's own domain, so a day with nothing is a zero, not a gap.
 */
export function chartData (t, w, opts) {
  const o = opts || {}
  const rows = applyWhere(t.rows, w.where)
  const yField = w.y
  const val = (rs) => aggregate(rs, yField === undefined ? 'count' : w.agg, yField)
  const empty = rows.length === 0
  const unit = w.unit || ''
  if (w.kind === 'bars' || w.kind === 'donut' || w.kind === 'ranks') {
    const by = new Map()
    for (const r of rows) { const k = String(r[w.x]); if (!by.has(k)) by.set(k, []); by.get(k).push(r) }
    let items = Array.from(by.keys()).map((k) => ({ key: k, label: k, v: val(by.get(k)) }))
    items.sort((a, b) => (w.sort === 'x' ? (a.label < b.label ? -1 : 1) : b.v - a.v))
    const cap = Math.max(1, Math.min(w.limit, o.maxItems || 40))
    if (items.length > cap) {
      const rest = items.slice(cap - 1)
      items = items.slice(0, cap - 1).concat([{ key: '__other', label: 'Other (' + rest.length + ')', v: rest.reduce((a, b) => a + b.v, 0), other: true }])
    }
    const stateX = colType(t, w.x) === 'state'
    return { kind: w.kind, labels: items.map((i) => ({ key: i.key, label: i.label, other: i.other === true, tone: stateX && !i.other ? stateTone(i.key) : undefined })), series: [{ key: 'v', name: w.title || w.x, values: items.map((i) => i.v) }], totals: items.map((i) => i.v), unit, empty }
  }
  // time or category on x, optional series
  const dom = t.meta && t.meta.xDomain && t.meta.xDomain.field === w.x ? t.meta.xDomain.values.slice() : null
  const keysSet = new Set(dom || [])
  for (const r of rows) keysSet.add(String(r[w.x]))
  let keys = Array.from(keysSet)
  if (dom === null) {
    const type = colType(t, w.x)
    if (w.sort === '-y' || w.sort === 'y') { /* decided below with totals */ } else keys.sort((a, b) => (type === 'number' ? Number(a) - Number(b) : (a < b ? -1 : a > b ? 1 : 0)))
  }
  const seriesKeys = []
  if (w.series) {
    const tot = new Map()
    for (const r of rows) { const k = String(r[w.series]); tot.set(k, (tot.get(k) || 0) + (yField === undefined ? 1 : cellNum(r[yField]))) }
    const sorted = Array.from(tot.keys()).sort((a, b) => tot.get(b) - tot.get(a) || (a < b ? -1 : 1))
    const max = 6
    for (const k of sorted.slice(0, sorted.length > max ? max - 1 : max)) seriesKeys.push(k)
    if (sorted.length > max) seriesKeys.push('__other')
  } else seriesKeys.push('__all')
  const cell = new Map()
  for (const r of rows) {
    const sk = w.series ? (seriesKeys.includes(String(r[w.series])) ? String(r[w.series]) : '__other') : '__all'
    const key = String(r[w.x]) + '\u0000' + sk
    if (!cell.has(key)) cell.set(key, [])
    cell.get(key).push(r)
  }
  const stateSeries = w.series !== undefined && colType(t, w.series) === 'state'
  const series = seriesKeys.map((sk) => ({ key: sk, name: sk === '__all' ? (w.title || w.y || 'Count') : (sk === '__other' ? 'Other' : sk), tone: stateSeries && sk !== '__other' ? stateTone(sk) : undefined, values: keys.map((k) => val(cell.get(k + '\u0000' + sk) || [])) }))
  const totals = keys.map((_, i) => series.reduce((a, s) => a + s.values[i], 0))
  if (dom === null && (w.sort === '-y' || w.sort === 'y')) {
    const idx = keys.map((_, i) => i).sort((a, b) => (w.sort === 'y' ? totals[a] - totals[b] : totals[b] - totals[a]))
    keys = idx.map((i) => keys[i])
    for (const s of series) s.values = idx.map((i) => s.values[i])
    const t2 = idx.map((i) => totals[i])
    return { kind: w.kind, labels: keys.map((k) => ({ key: k, label: k })), series, totals: t2, unit, empty }
  }
  return { kind: w.kind, labels: keys.map((k) => ({ key: k, label: k })), series, totals, unit, empty }
}

export function listData (t, w, chip) {
  const whenType = w.when ? colType(t, w.when) : 'string'
  let rows = applyWhere(t.rows, w.where)
  if (w.failedChip === true && chip === 'failed') rows = rows.filter((r) => r[w.state] === 'failed')
  // a quick filter of the list: chip i of w.chips (« all » is any other value)
  const qc = typeof chip === 'number' && Array.isArray(w.chips) ? w.chips[chip] : undefined
  if (qc !== undefined) { const ok = new Set((qc.in || [qc.value]).map(String)); rows = rows.filter((r) => ok.has(String(r[qc.field] === undefined || r[qc.field] === null ? '' : r[qc.field]))) }
  if (w.sort) {
    const desc = w.sort.startsWith('-'); const f = desc ? w.sort.slice(1) : w.sort
    rows = rows.slice().sort((a, b) => { const x = a[f]; const y = b[f]; const c = typeof x === 'number' && typeof y === 'number' ? x - y : (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0); return desc ? -c : c })
  }
  const subType = w.sub ? colType(t, w.sub) : 'string'
  return rows.slice(0, w.limit || 12).map((r) => ({ title: String(r[w.label] === undefined ? '' : r[w.label]), sub: w.sub ? String(r[w.sub] === undefined ? '' : r[w.sub]) : '', subType, when: w.when ? String(r[w.when] === undefined ? '' : r[w.when]) : '', whenType, state: w.state ? String(r[w.state] === undefined ? '' : r[w.state]) : '', logo: w.logo ? String(r[w.logo] === undefined ? '' : r[w.logo]) : '', logos: w.logos ? String(r[w.logos] === undefined || r[w.logos] === null ? '' : r[w.logos]).split(',').map((x) => x.trim()).filter((x) => x !== '').slice(0, 4) : [], icon: w.icon ? String(r[w.icon] === undefined ? '' : r[w.icon]) : '', row: r }))
}
/** How many rows each quick filter of a list keeps: [n per chip], for the counts on the chips. */
export function listChipCounts (t, w) {
  const rows = applyWhere(t.rows, w.where)
  return arr(w.chips).map((c) => { const ok = new Set((c.in || [c.value]).map(String)); return rows.filter((r) => ok.has(String(r[c.field] === undefined || r[c.field] === null ? '' : r[c.field]))).length })
}
/** The fields of one row as a side panel says them: [{ label, value, type }], the empty ones left out (what a source does not have is not shown as zero). */
export function rowDetail (t, row) {
  return arr(t.columns).filter((c) => row[c.id] !== undefined && row[c.id] !== null && row[c.id] !== '').map((c) => ({ id: c.id, label: c.label, value: row[c.id], type: c.type }))
}

/** One row per name with its last runs, oldest to newest: [{ label, runs:[state], last, failed }], the most recently run first. */
export function runsData (t, w) {
  const by = new Map()
  for (const r of t.rows) {
    const k = String(r[w.label] === undefined || r[w.label] === null ? '' : r[w.label])
    if (k === '') continue
    if (!by.has(k)) by.set(k, [])
    by.get(k).push(r)
  }
  const out = Array.from(by.entries()).map(([label, rs]) => {
    const sorted = rs.slice().sort((a, b) => (String(a[w.at]) < String(b[w.at]) ? 1 : -1))
    const recent = sorted.slice(0, w.last || 7)
    return { label, runs: recent.map((r) => String(r[w.state] === undefined ? '' : r[w.state])).reverse(), last: String(sorted[0][w.at] === undefined ? '' : sorted[0][w.at]), failed: recent.filter((r) => r[w.state] === 'failed').length }
  })
  out.sort((a, b) => (a.last < b.last ? 1 : -1))
  return out.slice(0, w.limit || 6)
}

/** One tile per value of label: [{ label, value, sub, dim }], the largest first. value is the sum of w.value (rows counted without it). */
export function tilesData (t, w) {
  const rows = applyWhere(t.rows, w.where)
  const by = new Map()
  for (const r of rows) {
    const k = String(r[w.label] === undefined || r[w.label] === null ? '' : r[w.label])
    if (k === '') continue
    const cur = by.get(k) || { label: k, value: 0, sub: '', at: '' }
    cur.value += w.value ? cellNum(r[w.value]) : 1
    const at = w.at ? String(r[w.at] === undefined || r[w.at] === null ? '' : r[w.at]) : ''
    if (w.sub && (cur.sub === '' || (at !== '' && at > cur.at))) { const sv = r[w.sub]; if (sv !== undefined && sv !== null && sv !== '') { cur.sub = String(sv); cur.at = at } }
    by.set(k, cur)
  }
  const out = Array.from(by.values()).sort((a, b) => b.value - a.value || (a.label < b.label ? -1 : 1)).slice(0, w.limit || 8)
  return out.map((x) => ({ label: x.label, value: x.value, sub: x.sub, subType: w.sub ? colType(t, w.sub) : 'string', dim: typeof w.dimBelow === 'number' && x.value < w.dimBelow }))
}

/** The cards of an approvals widget: [{ id, kind, title, detail, app, who, at, session, count }], newest first, cut at limit. */
export function approvalsData (t, w) {
  return t.rows.slice(0, w.limit || 12).map((r) => ({ id: str(r.id), kind: str(r.kind), title: str(r.title), detail: str(r.detail), app: str(r.app), who: str(r.who), at: str(r.at), session: str(r.session), count: num(r.count) || 1 }))
}

/**
 * The graph a live widget draws from a kaby.flow table: { nodes: [{ id, kind, label, count, state, app, team }], edges: [[from, to, weight]] }.
 * An edge goes from each parent to its node; its weight is the node's count shared between its parents (at least 1, so a declared link shows).
 */
export const LIVE_VIEWS = ['tree', 'neural', 'stars', 'flow']
export function flowGraph (t) {
  const rows = arr(t && t.rows).filter((r) => isObj(r) && str(r.node) !== '')
  const ids = new Set(rows.map((r) => r.node))
  const nodes = rows.map((r) => ({ id: r.node, kind: str(r.kind), label: str(r.label), count: num(r.count), state: str(r.state) || 'done', app: str(r.app), team: str(r.team) }))
  const edges = []
  for (const r of rows) {
    const from = str(r.parents).split(',').filter((p) => p !== '' && ids.has(p))
    for (const p of from) edges.push([p, r.node, Math.max(1, num(r.count) / from.length)])
  }
  return { nodes, edges }
}
/**
 * One record of the activity journal's live stream → what the live widget shows for it, or null when it says nothing worth a line:
 * { kind: 'start' | 'end' | 'call' | 'asked' | 'decided', tone: 'run' | 'ok' | 'bad' | 'wait', path: [node ids, existing ones only], channel, app, tool, title, at }.
 * `meta` is the kaby.flow table's meta (which chat is Kaby's, the channel of each chat, their titles).
 */
export function liveEvent (rec, meta, graph) {
  if (!isObj(rec)) return null
  const m = obj(meta)
  const sid = bareSession(rec.session)
  const kaby = sid !== '' && sid === str(m.kabyChat)
  const channel = kaby ? 'chat' : (str(obj(m.sessions)[sid]) || 'chat')
  const agent = kaby ? 'self:kaby' : (channel === 'automation' ? 'self:auto' : 'self:chats')
  let kind = ''; let tone = 'run'; let app = ''; let tool = ''
  if (rec.type === 'session' && rec.kind === 'turn-start') kind = 'start'
  else if (rec.type === 'session' && rec.kind === 'turn-end') { kind = 'end'; tone = rec.status === 'failed' ? 'bad' : 'ok' } else if (rec.type === 'connector' && rec.kind === 'call') { kind = 'call'; const a = appOfCall(rec); app = a.app === 'connected app' ? '' : a.app; tool = a.tool } else if (rec.type === 'approval') { kind = rec.kind === 'asked' ? 'asked' : 'decided'; tone = rec.kind === 'asked' ? 'wait' : 'ok' } else return null
  const have = new Set(arr(graph && graph.nodes).map((n) => n.id))
  const want = ['ch:' + channel, 'k', 't:self', agent].concat(app !== '' ? ['app:' + app] : [])
  const path = []
  for (const id of want) { if (!have.has(id)) { if (id === 'ch:' + channel) continue; break } path.push(id) }
  const at = typeof rec.at === 'number' ? rec.at : Date.now()
  return { kind, tone, path, channel, kaby, app, tool, title: cut(obj(m.titles)[sid], 80), at }
}
/**
 * The gain of a period, from a kaby.gain table and the person's guesses: { tasks, minutes, ai, human, gain, times, perTask, days, unpriced }.
 * `hyp` = { rate (an hour of a person, in dollars), minutes: { [kind]: minutes } }; `scale` = 'day' | 'month' | 'year' (the period's daily average
 * times 1, 30 or 365). `times` is how many times cheaper Kaby is, null when the AI cost is 0 (nothing to divide by).
 */
export const GAIN_SCALES = { day: 1, month: 30, year: 365 }
export function gainFigures (t, hyp, scale) {
  const meta = obj(t && t.meta)
  const days = clampInt(meta.days, 1, 365, 1)
  const k = (GAIN_SCALES[scale] || 1) / days
  const h = obj(hyp)
  const rate = typeof h.rate === 'number' && Number.isFinite(h.rate) && h.rate >= 0 ? h.rate : 35
  const mins = obj(h.minutes)
  let tasks = 0; let minutes = 0
  for (const r of arr(t && t.rows)) {
    if (!isObj(r)) continue
    const n = num(r.tasks)
    const m = typeof mins[r.kind] === 'number' && Number.isFinite(mins[r.kind]) && mins[r.kind] >= 0 ? mins[r.kind] : num(r.minutes)
    tasks += n; minutes += n * m
  }
  const ai = num(meta.cost) * k
  const human = (minutes / 60) * rate * k
  const round2 = (x) => Math.round(x * 100) / 100
  return { tasks: Math.round(tasks * k * 10) / 10, minutes: Math.round(minutes * k), ai: round2(ai), human: round2(human), gain: round2(human - ai), times: ai > 0 ? Math.round(human / ai) : null, perTask: tasks > 0 ? round2(num(meta.cost) / tasks) : 0, days, unpriced: num(meta.unpriced), rate }
}

/**
 * What a table draws: { columns:[{field,label,type,format,bar,max}], rows:[[{v,t}...]] , total }. Sorted ("-tokens"), cut at limit.
 * `max` is the largest value of a bar column (the bar of a row is its share of that).
 */
export function tableData (t, w) {
  let rows = applyWhere(t.rows, w.where)
  if (w.sort) {
    const desc = w.sort.startsWith('-'); const f = desc ? w.sort.slice(1) : w.sort
    rows = rows.slice().sort((a, b) => { const x = a[f]; const y = b[f]; const c = typeof x === 'number' && typeof y === 'number' ? x - y : (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0); return desc ? -c : c })
  }
  const total = rows.length
  rows = rows.slice(0, w.limit || 12)
  const columns = w.columns.map((c) => {
    const type = colType(t, c.field)
    const max = c.bar === true ? rows.reduce((a, r) => Math.max(a, cellNum(r[c.field])), 0) : 0
    return { field: c.field, label: c.label !== '' ? c.label : (arr(t.columns).find((x) => x.id === c.field) || { label: c.field }).label, type, format: c.format, bar: c.bar === true, max }
  })
  return { columns, rows: rows.map((r) => columns.map((c) => ({ v: r[c.field] === undefined || r[c.field] === null ? '' : r[c.field], t: c.type }))), total }
}

/**
 * The rows a header click re-orders: ascending, descending, or the natural order when `sort` is null. It only touches the
 * rows it is given — the ones the widget already drew after its own where, sort, search and limit — never the raw table.
 * Empty cells stay last, ties keep the natural order, numbers and dates compare as numbers and the rest as text.
 * `columns` is the [{field,type,…}] list of tableData(); `sort` is {field,dir:'asc'|'desc'} or null.
 */
export function sortTableRows (rows, columns, sort) {
  if (!Array.isArray(rows) || sort === null || sort === undefined || typeof sort.field !== 'string' || !Array.isArray(columns)) return rows
  const k = columns.findIndex((c) => c.field === sort.field)
  if (k < 0) return rows
  const type = columns[k].type
  const dir = sort.dir === 'desc' ? -1 : 1
  const empty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
  const cell = (row) => (row[k] === undefined || row[k] === null ? '' : row[k].v)
  const textOf = (v) => (Array.isArray(v) ? v.map((f) => (f && f.name) || '').join(' ') : String(v))
  const cmp = (a, b) => {
    const x = cell(a); const y = cell(b)
    if (empty(x) && empty(y)) return 0
    if (empty(x)) return 1
    if (empty(y)) return -1
    let c
    if (type === 'number') {
      c = Number(x) - Number(y)
      if (Number.isNaN(c)) c = String(x).localeCompare(String(y))
    } else if (type === 'date' || type === 'time') {
      const mx = Date.parse(x); const my = Date.parse(y)
      c = Number.isNaN(mx) || Number.isNaN(my) ? String(x).localeCompare(String(y)) : mx - my
    } else {
      c = textOf(x).localeCompare(textOf(y), undefined, { numeric: true, sensitivity: 'base' })
    }
    return c === 0 ? 0 : c * dir
  }
  return rows.map((row, i) => ({ row, i })).sort((a, b) => cmp(a.row, b.row) || a.i - b.i).map((x) => x.row)
}

export function kanbanData (t, w) {
  if (w.manual === true) return w.cols.map((c) => ({ title: c.t, cards: c.c.map((k) => ({ title: k[0], sub: k[1], subType: 'string' })), total: c.c.length }))
  const rows = applyWhere(t.rows, w.where)
  return w.columns.map((c) => {
    const mine = rows.filter((r) => same(r[w.groupBy], c.value))
    const subType = w.sub ? colType(t, w.sub) : 'string'
    return { title: c.label, value: c.value, total: mine.length, cards: mine.slice(0, w.limit || 8).map((r) => ({ title: String(r[w.label] === undefined ? '' : r[w.label]), sub: w.sub ? String(r[w.sub] === undefined ? '' : r[w.sub]) : '', subType })) }
  })
}

export function carouselData (t, w) {
  return t.rows.slice(0, w.limit || 12).map((r) => ({ title: String(r[w.label] === undefined ? '' : r[w.label]), sub: w.sub ? String(r[w.sub] === undefined ? '' : r[w.sub]) : '', kind: w.kindField ? String(r[w.kindField] === undefined ? '' : r[w.kindField]) : '' }))
}

/** The week of a calendar: seven days Monday..Sunday, each with its events in time order. */
export function calendarData (t, w, nowMs) {
  const dom = t.meta && t.meta.xDomain && t.meta.xDomain.field === 'day' && t.meta.xDomain.values.length === 7 ? t.meta.xDomain.values : null
  let days
  if (dom !== null) days = dom.slice()
  else {
    const d = new Date(nowMs); const dow = (d.getDay() + 6) % 7
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow).getTime()
    days = [0, 1, 2, 3, 4, 5, 6].map((i) => dayKey(monday + i * DAY + 3600000))
  }
  const today = dayKey(nowMs)
  return days.map((key) => {
    const evs = t.rows.filter((r) => dayKey(toMs(r[w.at]) === null ? 0 : toMs(r[w.at])) === key)
      .sort((a, b) => (toMs(a[w.at]) || 0) - (toMs(b[w.at]) || 0))
      .map((r) => { const ms = toMs(r[w.at]); const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return { time: p(d.getHours()) + ':' + p(d.getMinutes()), title: String(r[w.label] === undefined ? '' : r[w.label]), state: String(r[w.state] === undefined ? '' : r[w.state]), detail: str(r.error) } })
    const [y, m, dd] = key.split('-').map(Number)
    return { key, dow: new Date(y, m - 1, dd).getDay(), n: dd, today: key === today, events: evs }
  })
}

/** Stages of values -> nodes by column and links [fromCol, fromIdx, toCol, toIdx, value], the shape chart-core's sankey lays out. */
const cellName = (v) => { const t = v === undefined || v === null ? '' : String(v); return t === '' ? '(none)' : t }
export function sankeyData (t, w) {
  const rows = applyWhere(t.rows, w.where)
  const stages = w.stages
  const idx = stages.map(() => new Map())
  const cols = stages.map(() => [])
  const nodeOf = (c, name) => { if (!idx[c].has(name)) { idx[c].set(name, cols[c].length); cols[c].push({ name, v: 0 }) } return idx[c].get(name) }
  const links = new Map()
  for (const r of rows) {
    const v = w.value === undefined ? 1 : cellNum(r[w.value])
    if (v <= 0) continue
    for (let c = 0; c < stages.length - 1; c++) {
      const a = nodeOf(c, cellName(r[stages[c]])); const b = nodeOf(c + 1, cellName(r[stages[c + 1]]))
      const key = c + ':' + a + ':' + b
      links.set(key, (links.get(key) || 0) + v)
    }
  }
  const out = []
  for (const [k, v] of links) { const [c, a, b] = k.split(':').map(Number); out.push([c, a, c + 1, b, v]) }
  // totals per node (outgoing for all but the last column, incoming for the last)
  for (const l of out) { cols[l[0]][l[1]].v += l[4] }
  for (const l of out) { if (l[2] === stages.length - 1) cols[l[2]][l[3]].v += l[4] }
  // keep the picture readable: the biggest 8 nodes per column, ordered by size
  const order = cols.map((c) => c.map((n, i) => i).sort((a, b) => c[b].v - c[a].v).slice(0, 8))
  const remap = order.map((o) => { const m = new Map(); o.forEach((old, i) => m.set(old, i)); return m })
  const nodes = order.map((o, ci) => o.map((old) => cols[ci][old]))
  const kept = out.filter((l) => remap[l[0]].has(l[1]) && remap[l[2]].has(l[3])).map((l) => [l[0], remap[l[0]].get(l[1]), l[2], remap[l[2]].get(l[3]), l[4]])
  return { cols: nodes, links: kept, total: nodes[0].reduce((a, n) => a + n.v, 0), empty: kept.length === 0 }
}

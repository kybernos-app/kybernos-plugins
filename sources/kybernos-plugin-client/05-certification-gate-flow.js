// ── The certification gate, as the page reads it ─────────────────────────────
// The host decides the gate: the static checks (automation-gate.mjs), the supervised trial and its proof (automation-trial.mjs), and
// the routes that store them (index.js). This block only READS what the `list` answer carries in `task.gate` and turns it into what
// the page draws, so it holds no cron parser, no timezone check and no prompt scan: `status` and `staticChecks.verdict` are copied
// from the record, never computed. The only local derivations are presentation (order, tone, caps, the next step) and the toggle
// intent, which is where invariant #1 becomes data: `kbGateToggleIntent` answers `activate` only on a recorded human approval, so
// there is no argument with which the switch can be talked into switching a gated automation on.
//
// `unknown` is a VIEW value: it is produced here when the host sent nothing usable (no `gate`, a malformed one, an older host) and
// it is absent from KB_GATE_STATUSES, the frozen union the host stores, so no body built by this page can ever carry it.
const KB_GATE_STATUSES = ['draft', 'static-failed', 'static-passed', 'trial-done', 'awaiting-approval', 'approved', 'refused', 'activated']
const KB_GATE_APPROVALS = ['none', 'asked', 'granted', 'refused']
const KB_GATE_SEVERITIES = ['blocker', 'warn', 'info']
const KB_GATE_FINDINGS_MAX = 20
const KB_GATE_MSG_MAX = 160
const KB_GATE_FIELD_MAX = 60
const KB_INIT_MAX = 8
const KB_INIT_VISIBLE = 3
const KB_INIT_RISKS = ['low', 'medium', 'high']
const KB_INIT_REVS = ['trivial', 'easy', 'hard']
const KB_INIT_STATUSES = ['proposed', 'asked', 'added', 'dropped']

const kbGatePlain = (v) => v !== null && typeof v === 'object' && Array.isArray(v) === false
// A host string that reaches the screen: control characters out, one line, and cut with an ellipsis — never a markup builder.
const kbGateText = (v, max) => {
  if (typeof v !== 'string') return ''
  const clean = v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return clean.length > max ? clean.slice(0, max - 1) + '…' : clean
}
const kbGateEmptyView = () => ({ known: false, status: 'unknown', verdict: null, findings: [], summary: null, trial: null, approval: { state: 'none', at: null }, rev: null, updatedAt: null })
/** The host's counts of the stored findings (gateSummary of automation-gate.mjs), or null when it sent none or a bad one. */
const kbGateSummaryOf = (raw) => {
  if (kbGatePlain(raw) === false) return null
  const n = (v) => (Number.isSafeInteger(v) === true && v >= 0 ? v : null)
  const out = { blockers: n(raw.blockers), warnings: n(raw.warnings), infos: n(raw.infos), total: n(raw.total) }
  return out.blockers === null || out.warnings === null || out.infos === null || out.total === null ? null : out
}
// A bounded `gate` record → the view. Never throws: anything the host could send, including nothing, becomes a view.
const kbGateView = (raw) => {
  if (kbGatePlain(raw) === false) return kbGateEmptyView()
  if (typeof raw.status !== 'string' || KB_GATE_STATUSES.indexOf(raw.status) < 0) return kbGateEmptyView()
  if (raw.approval !== undefined && raw.approval !== null && kbGatePlain(raw.approval) === false) return kbGateEmptyView()
  if (raw.staticChecks !== undefined && raw.staticChecks !== null && kbGatePlain(raw.staticChecks) === false) return kbGateEmptyView()
  const approvalRaw = kbGatePlain(raw.approval) === true ? raw.approval : {}
  const checks = kbGatePlain(raw.staticChecks) === true ? raw.staticChecks : null
  return {
    known: true,
    status: raw.status,
    verdict: checks !== null && (checks.verdict === 'pass' || checks.verdict === 'fail') ? checks.verdict : null,
    findings: checks !== null && Array.isArray(checks.findings) === true ? checks.findings : [],
    summary: kbGateSummaryOf(raw.summary),
    trial: kbGatePlain(raw.trial) === true ? raw.trial : null,
    approval: {
      state: typeof approvalRaw.state === 'string' && KB_GATE_APPROVALS.indexOf(approvalRaw.state) >= 0 ? approvalRaw.state : 'none',
      at: typeof approvalRaw.at === 'string' && approvalRaw.at !== '' ? approvalRaw.at : null,
    },
    rev: typeof raw.rev === 'number' && Number.isFinite(raw.rev) === true && raw.rev >= 0 ? raw.rev : null,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt !== '' ? raw.updatedAt : null,
  }
}
/** A task of the `list` answer → its gate view. `task.gate` is the only input: no gate is ever minted on this side. */
const kbGateOf = (task) => kbGateView(kbGatePlain(task) === true ? task.gate : null)

/** The tone of a status: one table, so the chip and the CSS cannot drift apart (a finished trial warns, it never celebrates). */
const kbGateTone = (status) => {
  if (status === 'activated' || status === 'approved') return 'ok'
  if (status === 'awaiting-approval' || status === 'trial-done') return 'warn'
  if (status === 'static-failed' || status === 'refused') return 'bad'
  return 'idle'
}

/** The three rungs a record climbs, what is done, and the ONE next step a person is expected to take (null: nothing to ask). */
const kbGateSteps = (rec) => {
  const g = kbGatePlain(rec) === true ? rec : {}
  const known = g.known === true
  const status = known === true && typeof g.status === 'string' ? g.status : 'unknown'
  const granted = kbGatePlain(g.approval) === true && g.approval.state === 'granted'
  let next = null
  if (known === true && status !== 'activated') {
    if (status === 'awaiting-approval') next = 'approve'
    else if (status === 'approved' && granted === true) next = 'activate'
    // Every other frozen status asks for the checks again — `refused` included: a refusal is terminal on the record, not on the
    // person, so the ladder goes back through the checks instead of dead-ending. The panel offers no second refusal on it.
    else next = 'review'
  }
  return {
    steps: [
      { id: 'review', done: known === true && status !== 'draft', blocked: known !== true },
      { id: 'approve', done: granted, blocked: granted !== true },
      { id: 'activate', done: status === 'activated', blocked: granted !== true },
    ],
    next: next,
  }
}

/** May this record be approved right now? A passing, side-effect-free proof of THIS revision, and no decision already taken. */
const kbGateCanApprove = (rec) => {
  const g = kbGatePlain(rec) === true ? rec : {}
  if (g.known !== true || g.status !== 'awaiting-approval') return false
  if (kbGatePlain(g.approval) !== true || g.approval.state === 'granted' || g.approval.state === 'refused') return false
  if (g.rev === null) return false
  if (kbGatePlain(g.trial) !== true) return false
  return g.trial.sideEffectFree === true
}

/** May it be switched on? The same question B3 asks before the flip: a granted approval on an approved record. */
const kbGateCanActivate = (rec) => {
  const g = kbGatePlain(rec) === true ? rec : {}
  return g.known === true && g.status === 'approved' && kbGatePlain(g.approval) === true && g.approval.state === 'granted' && g.rev !== null
}

/** May it be refused? Any known rung but `activated` and `refused` — a person can always say no, never twice. */
const kbGateCanRefuse = (rec) => {
  const g = kbGatePlain(rec) === true ? rec : {}
  if (g.known !== true || g.status === 'activated' || g.status === 'refused') return false
  if (kbGatePlain(g.approval) === true && g.approval.state === 'refused') return false
  return g.rev !== null
}

/**
 * What the switch of one automation does. `'deactivate'` whenever it is on (switching off asks nobody), `'activate'` only with a
 * granted approval on an approved or already-activated record, `'review'` for everything else — an unreadable gate included.
 */
const kbGateToggleIntent = (rec, task) => {
  const g = kbGatePlain(rec) === true ? rec : {}
  const t = kbGatePlain(task) === true ? task : {}
  if (t.active !== false) return 'deactivate'
  const granted = kbGatePlain(g.approval) === true && g.approval.state === 'granted'
  if (g.known === true && granted === true && (g.status === 'approved' || g.status === 'activated')) return 'activate'
  return 'review'
}

/** The findings to draw: blockers first (stable inside a severity), capped, every text bounded; blockers counted over ALL of them. */
const kbGateFindings = (rec) => {
  const g = kbGatePlain(rec) === true ? rec : {}
  const list = Array.isArray(g.findings) === true ? g.findings : []
  const rank = { blocker: 0, warn: 1, info: 2 }
  const all = []
  let blockers = 0
  for (const f of list) {
    if (kbGatePlain(f) === false) continue
    const severity = KB_GATE_SEVERITIES.indexOf(f.severity) >= 0 ? f.severity : 'info'
    if (severity === 'blocker') blockers += 1
    // The position is the tie-break: a stable sort is what the frozen severity order requires.
    all.push({ severity: severity, code: kbGateText(f.code, 80), field: kbGateText(f.field, KB_GATE_FIELD_MAX), message: kbGateText(f.message, KB_GATE_MSG_MAX), at: all.length })
  }
  all.sort((a, b) => (rank[a.severity] - rank[b.severity]) || (a.at - b.at))
  const rows = all.slice(0, KB_GATE_FINDINGS_MAX).map((f) => ({ severity: f.severity, code: f.code, field: f.field, message: f.message }))
  return { rows: rows, hidden: Math.max(0, all.length - rows.length), blockers: blockers }
}

/** The badge of a row or a card: the FULL translation key, or `''` when the status asks nothing of a person. Never a suffix. */
/**
 * The count chip of a card: what the last checks found that a person must fix or should read, from the host's own counts
 * (gateSummary). Infos are not drawn; nothing is drawn when the host sent no counts, the record is unknown or nothing was found.
 */
const kbGateCountChip = (rec) => {
  if (kbGatePlain(rec) === false || rec.known !== true || kbGatePlain(rec.summary) === false) return null
  const s = rec.summary
  if (s.blockers > 0) return { key: 'tasks.gate.summary.blockers', n: s.blockers, tone: 'bad' }
  if (s.warnings > 0) return { key: 'tasks.gate.summary.warnings', n: s.warnings, tone: 'warn' }
  return null
}

const kbGateBadge = (rec) => {
  const status = kbGatePlain(rec) === true && rec.known === true ? rec.status : 'unknown'
  if (status === 'awaiting-approval') return 'tasks.gate.badge.awaiting'
  if (status === 'static-failed') return 'tasks.gate.badge.failed'
  if (status === 'refused') return 'tasks.gate.badge.refused'
  return ''
}

/** The host's refusal → the family the page translates. An action this host does not know is degradation, not a failure. */
const kbGateError = (message) => {
  const m = typeof message === 'string' ? message : ''
  if (m.indexOf('unknown action') === 0) return 'unknown-action'
  if (m === 'approval required') return 'approval'
  if (m === 'task not found') return 'not-found'
  if (m === 'sign-in required') return 'signin'
  if (m === 'refused_on_phone') return 'phone'
  return 'other'
}

/**
 * The initiative queue of the page: a bounded list of drafts, each with the proof it came from. Pure over `{ ok, items, cap }` of
 * `queue list`: entries that are not objects, have no id or repeat one are dropped, `cap` bounds what is drawn, the rest is counted,
 * and an entry whose next action is not a draft is kept but marked unusable — it is drawn with a warning, never with a button.
 */
const kbInitView = (items, cap) => {
  const list = Array.isArray(items) === true ? items : []
  const bound = typeof cap === 'number' && Number.isFinite(cap) === true && cap > 0 ? Math.min(Math.floor(cap), KB_INIT_MAX) : KB_INIT_MAX
  const seen = new Set()
  const valid = []
  for (const it of list) {
    if (kbGatePlain(it) === false) continue
    const id = typeof it.id === 'string' && it.id !== '' ? it.id : ''
    if (id === '' || seen.has(id) === true) continue
    seen.add(id)
    const ev = kbGatePlain(it.evidence) === true ? it.evidence : {}
    const next = kbGatePlain(it.nextAction) === true ? it.nextAction : {}
    const kind = typeof next.kind === 'string' ? next.kind : ''
    valid.push({
      id: id,
      title: kbGateText(it.title, 120),
      evidence: { n: typeof ev.n === 'number' && Number.isFinite(ev.n) === true ? ev.n : 0, span: kbGateText(ev.span, 40), where: kbGateText(ev.where, 80) },
      risk: KB_INIT_RISKS.indexOf(it.risk) >= 0 ? it.risk : 'low',
      reversibility: KB_INIT_REVS.indexOf(it.reversibility) >= 0 ? it.reversibility : 'easy',
      nextAction: { kind: kind, summary: kbGateText(next.summary, 240) },
      status: KB_INIT_STATUSES.indexOf(it.status) >= 0 ? it.status : 'proposed',
      usable: kind === 'draft',
    })
  }
  const drawn = valid.slice(0, bound)
  return { cap: bound, items: drawn, hidden: Math.max(0, valid.length - drawn.length), skipped: drawn.filter((i) => i.usable !== true).length }
}
// KB-AUTOBOARD-END

// KB-AUTORUNS-BEGIN
// The runs of one automation, as the Sessions and Journal views show them. Pure: the page hands over the stored history and the
// summaries the host read from the engine's journals (GET /kybernos/tasks/runs), and gets back what to draw. It claims nothing the
// journal does not say: a run whose journal could not be read is « not read », never « completed ».
//
// `tasks.json` keeps one history line per firing (it carries the session id) AND, when a run failed, a line the run wrote about
// itself after the fact (no session id). A run is the session; the failure line is a note on it, so it joins the run it follows.
const KB_RUNS_NOTE_WINDOW_MS = 10 * 60 * 1000
const KB_RUNS_GRAPH_TOOLS = 6

/** The history of an automation → its runs, newest first. */
const kbRunsOf = (history) => {
  const list = Array.isArray(history) === true ? history : []
  const entries = []
  for (const e of list) {
    if (e === null || typeof e !== 'object') continue
    // A supervised trial leaves a line in the history (no session of its own); it is not a run of the automation, its evidence is the trial proof of the gate panel.
    // A tick the gate skipped (UJ-167) is no run either: it has no session, and it would count as a success. The list row says it in words.
    if (e.status === 'trial' || e.status === 'skipped') continue
    const ms = new Date(e.at).getTime()
    entries.push({
      at: typeof e.at === 'string' ? e.at : '',
      ms: Number.isFinite(ms) === true ? ms : null,
      sessionId: typeof e.sessionId === 'string' && e.sessionId.length > 0 ? e.sessionId : null,
      status: typeof e.status === 'string' ? e.status : 'fired',
      via: typeof e.via === 'string' ? e.via : '',
      error: typeof e.error === 'string' && e.error.length > 0 ? e.error : null,
    })
  }
  entries.sort((a, b) => (a.ms === null ? Infinity : a.ms) - (b.ms === null ? Infinity : b.ms))
  const runs = []
  for (const e of entries) {
    if (e.sessionId !== null) { runs.push({ at: e.at, ms: e.ms, sessionId: e.sessionId, via: e.via, status: e.status, error: e.error, noted: false }); continue }
    if (e.status === 'error' && e.ms !== null) {
      let host = null
      for (let i = runs.length - 1; i >= 0; i -= 1) {
        const r = runs[i]
        if (r.ms !== null && e.ms - r.ms > KB_RUNS_NOTE_WINDOW_MS) break
        if (r.sessionId !== null && r.ms !== null && r.ms <= e.ms && r.noted === false) { host = r; break }
      }
      if (host !== null) { host.status = 'error'; host.error = e.error; host.noted = true; continue }
    }
    runs.push({ at: e.at, ms: e.ms, sessionId: null, via: e.via, status: e.status, error: e.error, noted: false })
  }
  return runs.reverse()
}

/** A duration for a person: « 6.5 s », « 35 s », « 7 min », « 1.2 h ». */
const kbRunFmtDur = (ms) => {
  if (typeof ms !== 'number' || Number.isFinite(ms) !== true || ms < 0) return '—'
  const s = ms / 1000
  if (s < 10) return (Math.round(s * 10) / 10) + ' s'
  if (s < 90) return Math.round(s) + ' s'
  const m = s / 60
  if (m < 90) return Math.round(m) + ' min'
  return (Math.round(m / 6) / 10) + ' h'
}

/** A size for a person: « 12 B », « 1.8 KB », « 2.4 MB ». */
const kbRunFmtBytes = (n) => {
  if (typeof n !== 'number' || Number.isFinite(n) !== true || n < 0) return ''
  if (n < 1000) return Math.round(n) + ' B'
  if (n < 1e6) return (Math.round(n / 100) / 10) + ' KB'
  return (Math.round(n / 1e5) / 10) + ' MB'
}

/** « Oct 19, 16:19 » (short) or « Mon, Oct 19, 2026, 16:19:08 » (long), in the browser's zone and the page's language. */
const kbRunFmtDT = (iso, locale, long) => {
  const ms = new Date(iso).getTime()
  if (Number.isFinite(ms) !== true) return '—'
  try {
    return new Intl.DateTimeFormat(locale || 'en', long === true
      ? { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }
      : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms))
  } catch (e) { return new Date(ms).toISOString() }
}

/** « 16:19 » in the browser's zone and the page's language. */
const kbRunFmtHm = (iso, locale) => {
  const ms = new Date(iso).getTime()
  if (Number.isFinite(ms) !== true) return ''
  try { return new Intl.DateTimeFormat(locale || 'en', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)) } catch (e) { return '' }
}

/** How a run stands: 'failed' | 'completed' | 'stopped' (cut short, usually by the person) | 'running' | 'unread'. The history's own « error » or the engine's error verdict makes it failed. */
const kbRunState = (run, sum) => {
  if (run !== null && run !== undefined && run.status === 'error') return 'failed'
  const st = sum !== null && sum !== undefined && sum.outcome !== null && typeof sum.outcome === 'object' ? sum.outcome.state : ''
  if (st === 'failed') return 'failed'
  if (st === 'completed') return 'completed'
  if (st === 'stopped') return 'stopped'
  if (st === 'open') return 'running'
  return 'unread'
}

const kbRunMedian = (values) => {
  const s = values.slice().sort((a, b) => a - b)
  return s.length === 0 ? null : s[Math.floor(s.length / 2)]
}

/** The four figures above the list: runs, failed, median duration, slowest. Durations come only from journals that were read. */
const kbRunStats = (runs, sums) => {
  const durations = []
  let failed = 0
  for (const r of runs) {
    const sum = r.sessionId !== null && sums !== null && typeof sums === 'object' ? sums[r.sessionId] : undefined
    if (kbRunState(r, sum) === 'failed') failed += 1
    if (sum !== undefined && sum !== null && typeof sum.durationMs === 'number' && Number.isFinite(sum.durationMs) === true) durations.push(sum.durationMs)
  }
  return { runs: runs.length, failed, median: kbRunMedian(durations), slowest: durations.length === 0 ? null : Math.max(...durations), read: durations.length }
}

/**
 * The nodes of the execution graph of one run and the labels of its links.
 *   { type: 'start' } , { type: 'tool', kind, label, thinkMs, runMs, outBytes, ok, approval } , { type: 'more', n } , { type: 'final', thinkMs, ok }
 * A run with more than 7 tool calls shows the first 6 and one « more » node; the label of a link is what the step before it handed on.
 * A run whose journal was not read is its start alone: the page says so, it does not draw steps it does not know.
 */
const kbRunGraph = (sum, failed) => {
  const nodes = [{ type: 'start' }]
  const labels = []
  if (sum === null || sum === undefined || Array.isArray(sum.nodes) !== true) return { nodes, labels, read: false }
  const total = typeof sum.nodeCount === 'number' ? sum.nodeCount : sum.nodes.length
  const shown = total > KB_RUNS_GRAPH_TOOLS + 1 ? sum.nodes.slice(0, KB_RUNS_GRAPH_TOOLS) : sum.nodes.slice(0, KB_RUNS_GRAPH_TOOLS + 1)
  labels.push(null)
  for (const n of shown) {
    nodes.push({ type: 'tool', kind: String(n.kind), label: String(n.label), thinkMs: n.thinkMs, runMs: n.runMs, outBytes: n.outBytes, ok: n.ok !== false, approval: typeof n.approval === 'string' ? n.approval : null, ref: n.ref !== null && typeof n.ref === 'object' ? n.ref : null })
    labels.push(typeof n.outBytes === 'number' ? n.outBytes : null)
  }
  if (total > shown.length) { nodes.push({ type: 'more', n: total - shown.length }); labels.push(null) }
  nodes.push({ type: 'final', thinkMs: sum.final !== null && sum.final !== undefined && typeof sum.final.thinkMs === 'number' ? sum.final.thinkMs : null, ok: failed !== true })
  return { nodes, labels: labels.slice(0, nodes.length - 1), read: true }
}

/** « 3 hours ago », « yesterday », « now »: in the page's language; nothing for a date in the future or unknown. */
const kbRunAgo = (ms, now, locale) => {
  if (typeof ms !== 'number' || Number.isFinite(ms) !== true || typeof now !== 'number' || Number.isFinite(now) !== true) return ''
  const s = Math.round((now - ms) / 1000)
  if (s < 0) return ''
  try {
    const f = new Intl.RelativeTimeFormat(locale || 'en', { numeric: 'auto' })
    if (s < 60) return f.format(0, 'second')
    for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) { if (s >= size) return f.format(-Math.floor(s / size), unit) }
  } catch (e) { /* unknown locale: nothing */ }
  return ''
}

/**
 * The figures of the card of one automation (the Cards view), from its history and from the journals that were read.
 *   runs      the runs the history holds (the host keeps the last 20)
 *   success   the share of the last 20 runs that are not failed, in percent; null when there is no run. A run counts as failed when
 *             the history says so or when its journal, if it was read, says so: a run whose journal was not read is not counted failed
 *   lastAt / lastMs / lastState   the newest run: its time and how it stands (see kbRunState)
 *   lastDurationMs / tools        what the journal of the newest run says, null and empty when it was not read
 */
const kbRunCardFigures = (history, sums) => {
  const runs = kbRunsOf(history)
  const recent = runs.slice(0, 20)
  const sumOf = (r) => (r !== null && r !== undefined && r.sessionId !== null && sums !== null && typeof sums === 'object' && sums[r.sessionId] !== undefined && sums[r.sessionId] !== null ? sums[r.sessionId] : undefined)
  const failed = recent.filter((r) => kbRunState(r, sumOf(r)) === 'failed').length
  const last = runs.length > 0 ? runs[0] : null
  const lastSum = sumOf(last)
  const tools = []
  if (lastSum !== undefined && Array.isArray(lastSum.nodes) === true) for (const n of lastSum.nodes) { if (tools.indexOf(String(n.kind)) < 0) tools.push(String(n.kind)) }
  return {
    runs: runs.length,
    failed,
    success: recent.length === 0 ? null : Math.round(((recent.length - failed) / recent.length) * 100),
    lastAt: last !== null ? last.at : null,
    lastMs: last !== null ? last.ms : null,
    lastState: last !== null ? kbRunState(last, lastSum) : null,
    lastDurationMs: lastSum !== undefined && typeof lastSum.durationMs === 'number' && Number.isFinite(lastSum.durationMs) === true ? lastSum.durationMs : null,
    tools,
  }
}

/**
 * The last ten runs of an automation as bars, oldest on the left, for the list: { bars: ['ok' | 'bad', ...], pct }. A run is bad when the
 * history says so (the journals are not read for a list); `pct` is the share of those runs that are not bad, null when there is no run.
 */
const kbRunBars = (history) => {
  const runs = kbRunsOf(history).slice(0, 10)
  const bars = runs.map((r) => (kbRunState(r, undefined) === 'failed' ? 'bad' : 'ok')).reverse()
  const bad = bars.filter((b) => b === 'bad').length
  return { bars, pct: runs.length === 0 ? null : Math.round(((runs.length - bad) / runs.length) * 100) }
}

/**
 * What the newest runs of an automation used, for the Workflow tab: the models that answered, the teammates of the Agent Team, the skills,
 * the apps (connectors) and the tools, each with how many times it was seen, most used first, at most eight of each. Only runs whose
 * journal was read count (`read`); a run read by a host that does not yet say what was used (no `uses`) still tells its model.
 *   { runs, read, models: [{ name, provider, count }], skills, apps, tools: [{ name, count }], agents: [{ name, model }], chosen }
 * `chosen` is true when a model was picked on purpose for one of those runs, false when the profile's default answered.
 */
const kbRunUses = (history, sums, limit) => {
  const runs = kbRunsOf(history).slice(0, limit > 0 ? limit : 5)
  const tally = () => new Map()
  const models = tally()
  const skills = tally()
  const apps = tally()
  const tools = tally()
  const agents = new Map()
  let read = 0
  let chosen = false
  let latest = ''
  const add = (map, name, extra) => { if (typeof name !== 'string' || name === '') return; const e = map.get(name); if (e === undefined) map.set(name, Object.assign({ name, count: 1 }, extra)); else e.count += 1 }
  for (const r of runs) {
    const sum = r.sessionId !== null && sums !== null && typeof sums === 'object' ? sums[r.sessionId] : undefined
    if (sum === undefined || sum === null) continue
    read += 1
    if (sum.selected === true) chosen = true
    // The runs come newest first: the first one that says a model is the latest run's model (`models` below is the most USED over the window, which can be an older one).
    if (latest === '' && Array.isArray(sum.models) === true && sum.models.length > 0 && sum.models[0] !== null && typeof sum.models[0] === 'object' && typeof sum.models[0].model === 'string') latest = sum.models[0].model
    for (const m of (Array.isArray(sum.models) === true ? sum.models : [])) add(models, m.model, { provider: typeof m.provider === 'string' ? m.provider : '' })
    const u = sum.uses !== null && typeof sum.uses === 'object' ? sum.uses : null
    if (u === null) continue
    for (const x of (Array.isArray(u.skills) === true ? u.skills : [])) for (let i = 0; i < x.count; i += 1) add(skills, x.name)
    for (const x of (Array.isArray(u.apps) === true ? u.apps : [])) for (let i = 0; i < x.count; i += 1) add(apps, x.name)
    for (const x of (Array.isArray(u.tools) === true ? u.tools : [])) for (let i = 0; i < x.count; i += 1) add(tools, x.name)
    for (const x of (Array.isArray(u.agents) === true ? u.agents : [])) { const e = agents.get(x.name); if (e === undefined) agents.set(x.name, { name: x.name, model: typeof x.model === 'string' ? x.model : '' }); else if (e.model === '' && typeof x.model === 'string') e.model = x.model }
  }
  const top = (map) => [...map.values()].sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)).slice(0, 8)
  return { runs: runs.length, read, models: top(models), latest, skills: top(skills), apps: top(apps), tools: top(tools), agents: [...agents.values()].slice(0, 8), chosen }
}
/** How many lines of the prompt the sheet of an automation shows before it folds, and how many of the newest runs its cards read. */
const KB_ASHEET_HEAD = 3
const KB_ASHEET_RUNS = 5
/**
 * What the sheet of an automation says about it, read from its fields (no guess): the first lines of its prompt, how it starts, where its
 * runs land, what it may do, when it stops. The page writes the words around these values.
 *   { head, more, lines, mode: 'cron'|'once'|'webhook', zone, hooked, chat: 'new'|'home', approvals: 'ask'|'auto', maxMinutes, onWrite: 'finish'|'stop', needs, cloud }
 * `cloud` is the name of the cloud computer it was sent to, null while it runs here; `hooked` is true when it has a webhook (the only trigger, or one more).
 */
// A reminder (made by the agent's automation_remind): one date, in one chat, always asking first. It has no certification to show, so its page leaves the gate panel out.
// A one-time automation that has had its run: that run switched it off, so it is done, not paused.
const kbOnceDone = (t) => t !== null && typeof t === 'object' && t.active === false && t.schedule !== null && typeof t.schedule === 'object' && t.schedule.mode === 'once'
  && ((t.lastRun !== null && t.lastRun !== undefined) || (Array.isArray(t.history) === true && t.history.length > 0))
const kbIsReminder = (t) => t !== null && typeof t === 'object' && t.origin !== null && typeof t.origin === 'object' && t.origin.recipe === 'reminder'
const kbAutoSheetOf = (t) => {
  const x = t !== null && typeof t === 'object' ? t : {}
  const sc = x.schedule !== null && typeof x.schedule === 'object' ? x.schedule : {}
  const lines = String(typeof x.prompt === 'string' ? x.prompt : '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '')
  return {
    head: lines.slice(0, KB_ASHEET_HEAD), more: Math.max(0, lines.length - KB_ASHEET_HEAD), lines: lines.length,
    mode: sc.mode === 'webhook' ? 'webhook' : (sc.mode === 'once' ? 'once' : 'cron'),
    zone: typeof sc.tz === 'string' ? sc.tz : '',
    hooked: x.trigger !== null && x.trigger !== undefined && typeof x.trigger === 'object' && x.trigger.type === 'webhook',
    chat: x.sessionMode === 'home' ? 'home' : 'new',
    approvals: x.approvals === 'auto' ? 'auto' : 'ask',
    maxMinutes: Number.isInteger(x.maxMinutes) === true && x.maxMinutes > 0 ? x.maxMinutes : 0,
    onWrite: x.onPersonWrites === 'stop' ? 'stop' : 'finish',
    needs: Array.isArray(x.needs) === true ? x.needs.filter((n) => typeof n === 'string' && n !== '') : [],
    cloud: x.cloud !== null && x.cloud !== undefined && typeof x.cloud === 'object' ? String(x.cloud.name || '') : null,
  }
}
/**
 * The cost of the newest runs, from the Journal's own figures of each (`costs[sessionId]` = { costEur, tokens, unpriced }, or null when its journal could not be read):
 *   { eur, tokens, unpriced, read, runs, pending }   `eur` is null when no run read has a price (a free or unpriced model); `read` counts the journals that answered, `pending` those not asked yet
 * (`costs[id]` undefined): a figure is only said once nothing is pending, so a sum that is still growing is never shown.
 */
const kbAutoSheetCostOf = (ids, costs) => {
  let eur = null
  let tokens = 0
  let unpriced = 0
  let read = 0
  let pending = 0
  for (const id of Array.isArray(ids) === true ? ids : []) {
    const c = costs !== null && typeof costs === 'object' ? costs[id] : undefined
    if (c === undefined) { pending += 1; continue }
    if (c === null || typeof c !== 'object') continue
    read += 1
    if (typeof c.costEur === 'number' && Number.isFinite(c.costEur) === true) eur = (eur === null ? 0 : eur) + c.costEur
    if (typeof c.tokens === 'number' && Number.isFinite(c.tokens) === true) tokens += c.tokens
    if (typeof c.unpriced === 'number' && Number.isFinite(c.unpriced) === true) unpriced += c.unpriced
  }
  return { eur, tokens, unpriced, read, runs: Array.isArray(ids) === true ? ids.length : 0, pending }
}
// ── The proof of a supervised trial, as the gate panel reads it ──────────────
// The proof is B2's ProofReport, stored by B3 and sent whole on `trial-report`. This block only bounds it for the screen: it claims
// nothing the host did not say, and `sideEffectFree` stays `null` (never `true`) until a proof exists — "nothing left the machine"
// is a measurement, not a default. The three caps are the ones the panel draws with; what they clip is counted, not lost.
const KB_GATE_TOOLS_MAX = 8, KB_GATE_EFFECTS_MAX = 5, KB_GATE_ERRORS_MAX = 3
const KB_GATE_PROOF_TEXT_MAX = 120
const kbProofText = (v, max) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : ''
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}
/** The words of a failure for a person: a provider's answer often reaches us as `402: {"message":"…","type":"…"}`, and only its `message` is for reading. */
const kbProofReason = (v) => {
  const raw = typeof v === 'string' ? v : ''
  const hit = /"message"\s*:\s*"((?:[^"\\]|\\.){1,300})(?:"|$)/.exec(raw)
  return kbProofText(hit !== null ? hit[1].replace(/\\"/g, '"') : raw, KB_GATE_PROOF_TEXT_MAX)
}
const kbProofMs = (v) => { const ms = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(ms) === true ? ms : null }
/** A gate view (or anything shaped like one) → what the proof block draws, and what it must not claim. */
const kbProofOf = (rec) => {
  const g = rec !== null && typeof rec === 'object' && Array.isArray(rec) === false ? rec : {}
  const trial = g.trial !== null && typeof g.trial === 'object' && Array.isArray(g.trial) === false ? g.trial : null
  if (trial === null) {
    return { present: false, sideEffectFree: null, startedAt: null, endedAt: null, durationMs: null, outcome: { state: null, code: '', message: '' }, toolRows: [], toolHidden: 0, refused: 0, effects: [], effectsHidden: 0, errors: [], errorsHidden: 0 }
  }
  const calls = Array.isArray(trial.toolCalls) === true ? trial.toolCalls : []
  const toolRows = []
  let refused = 0
  // `refused` counts EVERY call, not only the eight drawn: the figure is a verdict, the rows are a sample.
  for (const c of calls) {
    if (c === null || typeof c !== 'object') continue
    const outcome = c.outcome === 'ok' || c.outcome === 'refused-as-write' ? c.outcome : 'error'
    if (outcome === 'refused-as-write') refused += 1
    if (toolRows.length < KB_GATE_TOOLS_MAX) toolRows.push({ toolName: kbProofText(c.toolName, 60) || 'tool', access: c.access === 'read' ? 'read' : 'write', outcome: outcome })
  }
  const effectList = Array.isArray(trial.externalEffects) === true ? trial.externalEffects : []
  const effects = effectList.slice(0, KB_GATE_EFFECTS_MAX).map((e) => kbProofText(e, KB_GATE_PROOF_TEXT_MAX)).filter((e) => e !== '')
  const errorList = Array.isArray(trial.errors) === true ? trial.errors : []
  const errors = errorList.slice(0, KB_GATE_ERRORS_MAX).map((e) => {
    const one = e !== null && typeof e === 'object' ? e : {}
    return { at: kbProofText(one.at, 40), where: kbProofText(one.where, 60), message: kbProofText(one.message !== undefined ? one.message : e, KB_GATE_PROOF_TEXT_MAX) }
  })
  const verdict = trial.outcome !== null && typeof trial.outcome === 'object' ? trial.outcome : {}
  const startedMs = kbProofMs(trial.startedAt)
  const endedMs = kbProofMs(trial.endedAt)
  return {
    present: true,
    sideEffectFree: typeof trial.sideEffectFree === 'boolean' ? trial.sideEffectFree : null,
    startedAt: startedMs !== null ? trial.startedAt : null,
    endedAt: endedMs !== null ? trial.endedAt : null,
    durationMs: startedMs !== null && endedMs !== null && endedMs >= startedMs ? endedMs - startedMs : null,
    outcome: {
      state: verdict.state === 'completed' || verdict.state === 'open' || verdict.state === 'failed' || verdict.state === 'stopped' ? verdict.state : null,
      code: kbProofText(verdict.code, 60),
      message: kbProofText(verdict.message, KB_GATE_PROOF_TEXT_MAX),
    },
    toolRows: toolRows,
    toolHidden: Math.max(0, calls.length - toolRows.length),
    refused: refused,
    effects: effects,
    effectsHidden: Math.max(0, effectList.length - effects.length),
    errors: errors,
    errorsHidden: Math.max(0, errorList.length - errors.length),
  }
}
// KB-AUTORUNS-END

// KB-AUTOFLOW-BEGIN
// The canvas of an automation's workflow and of one of its runs: where each card goes, how a wire runs from one card to the next, what a
// canvas style changes, and what the person dragged. Pure: the page hands over the cards, the links and the offsets and gets back
// positions and drawn paths.
//   - the default layout is rows of cards that wrap left to right; a second trigger (the webhook) is stacked under the first one;
//   - a wire leaves the right side of a card and enters the left side of the next one; when the next card is behind or below, the wire
//     runs in the gap between two rows, so no wire goes through a card of the default layout;
//   - a dragged card keeps an offset from its default place (not an absolute place), so a style with taller cards keeps the arrangement.
const KB_FLOW_NW = 212
const KB_FLOW_GX = 52
const KB_FLOW_PADX = 70
const KB_FLOW_PADY = 54
const KB_FLOW_LANE = 22
const KB_FLOW_GAPY = 52
const KB_FLOW_COLS = 4
const KB_FLOW_MIN_SCALE = 0.74
/**
 * The canvas styles. `wire`: 'orth' = right angles, 'bez' = curves (the wires that wrap around a row stay at right angles);
 * `r` = the radius of a bend; `nh` = the height of a card; `arrow` = an arrowhead at the end of a wire; `val` = the amount that flows
 * along a wire is shown on it; `dash` = the dash of the sample in the style menu.
 */
const KB_FLOW_STYLES = [
  { id: 'auto', wire: 'orth', r: 12, nh: 92, arrow: false, val: false, dash: '' },
  { id: 'nr', wire: 'bez', r: 22, nh: 92, arrow: false, val: false, dash: '' },
  { id: 'bp', wire: 'orth', r: 4, nh: 92, arrow: false, val: false, dash: '' },
  { id: 'pp', wire: 'orth', r: 3, nh: 92, arrow: false, val: false, dash: '' },
  { id: 'sf', wire: 'orth', r: 16, nh: 104, arrow: false, val: false, dash: '' },
  { id: 'lg', wire: 'orth', r: 18, nh: 132, arrow: false, val: false, dash: '4 3' },
  { id: 'at', wire: 'orth', r: 16, nh: 84, arrow: false, val: false, dash: '3 3' },
  { id: 'jy', wire: 'bez', r: 22, nh: 88, arrow: true, val: false, dash: '' },
  { id: 'mx', wire: 'bez', r: 26, nh: 116, arrow: true, val: true, dash: '1 3' },
]
/** The style of an id; an unknown or missing id is the first one (it follows the app). */
const kbFlowStyleOf = (id) => KB_FLOW_STYLES.filter((s) => s.id === id)[0] || KB_FLOW_STYLES[0]

/**
 * Which row, column and lane each card takes. `cards` = [{ id, trg }] in the order of the chain; the leading triggers (at most two)
 * share the first column, one lane each; the other cards follow, `cols` to a row (from the first place when no card is a trigger).
 */
const kbFlowGrid = (cards, cols) => {
  const c = (cols | 0) >= 2 ? cols | 0 : KB_FLOW_COLS
  const out = []
  let lane = 0
  // The first place is the triggers'; a graph that has none (the steps of an Agent Team) starts there with its first step.
  let slot = cards.length > 0 && cards[0].trg === true ? 1 : 0
  let lead = true
  for (const k of cards) {
    if (lead === true && k.trg === true && lane < 2) { out.push({ id: k.id, row: 0, col: 0, lane }); lane += 1; continue }
    lead = false
    out.push({ id: k.id, row: Math.floor(slot / c), col: slot % c, lane: 0 })
    slot += 1
  }
  return out
}

/** The default place of every card for a card height `nh`, and the size of the canvas that holds them. */
const kbFlowBase = (grid, nh) => {
  const rows = grid.reduce((m, g) => Math.max(m, g.row), 0) + 1
  const lane1 = (r) => grid.some((g) => g.row === r && g.lane === 1)
  const rowTop = []
  let y = KB_FLOW_PADY
  for (let r = 0; r < rows; r += 1) { rowTop.push(y); y += nh + (lane1(r) === true ? KB_FLOW_LANE + nh : 0) + KB_FLOW_GAPY }
  const used = grid.reduce((m, g) => Math.max(m, g.col), 0) + 1
  const pos = {}
  for (const g of grid) pos[g.id] = { x: KB_FLOW_PADX + g.col * (KB_FLOW_NW + KB_FLOW_GX), y: rowTop[g.row] + g.lane * (nh + KB_FLOW_LANE) }
  return { pos, W: KB_FLOW_PADX * 2 + used * KB_FLOW_NW + (used - 1) * KB_FLOW_GX, H: y - KB_FLOW_GAPY + KB_FLOW_PADY }
}

/** A path through `pts` whose bends are rounded to radius `r` (never more than half of a segment). */
const kbFlowRounded = (pts, r) => {
  let d = 'M' + pts[0][0] + ' ' + pts[0][1]
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = pts[i - 1]
    const b = pts[i]
    const c = pts[i + 1]
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1])
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    const rr = Math.min(r, l1 / 2, l2 / 2)
    const p1 = [b[0] - (b[0] - a[0]) / l1 * rr, b[1] - (b[1] - a[1]) / l1 * rr]
    const p2 = [b[0] + (c[0] - b[0]) / l2 * rr, b[1] + (c[1] - b[1]) / l2 * rr]
    d += ' L' + p1[0] + ' ' + p1[1] + ' Q' + b[0] + ' ' + b[1] + ' ' + p2[0] + ' ' + p2[1]
  }
  const z = pts[pts.length - 1]
  return d + ' L' + z[0] + ' ' + z[1]
}
/** The middle of the longest segment of a polyline: where the label of a wire sits. */
const kbFlowMid = (pts) => {
  let best = -1
  let m = pts[0]
  for (let i = 0; i < pts.length - 1; i += 1) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
    if (l > best) { best = l; m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2] }
  }
  return m
}
/** The wire from card place `A` to card place `B` (each { x, y }) for a style: { d, mid, x2, y2, pts } (`pts` = the corners of the path before the bends are rounded). */
const kbFlowRoute = (A, B, style) => {
  const nh = style.nh
  const x1 = A.x + KB_FLOW_NW
  const y1 = A.y + nh / 2
  const x2 = B.x
  const y2 = B.y + nh / 2
  const OFF = 22
  if (x2 - x1 >= 40) {
    if (style.wire === 'bez' && Math.abs(y1 - y2) >= 1) {
      const c = Math.max(40, (x2 - x1) * 0.5)
      return { d: 'M' + x1 + ' ' + y1 + ' C' + (x1 + c) + ' ' + y1 + ' ' + (x2 - c) + ' ' + y2 + ' ' + x2 + ' ' + y2, mid: [(x1 + x2) / 2, (y1 + y2) / 2], x2, y2, pts: [[x1, y1], [x2, y2]] }
    }
    if (Math.abs(y1 - y2) < 1) return { d: 'M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2, mid: [(x1 + x2) / 2, y1], x2, y2, pts: [[x1, y1], [x2, y2]] }
    const mx = (x1 + x2) / 2
    const pts = [[x1, y1], [mx, y1], [mx, y2], [x2, y2]]
    return { d: kbFlowRounded(pts, style.r), mid: kbFlowMid(pts), x2, y2, pts }
  }
  let ym
  if (B.y >= A.y + nh) ym = Math.max(B.y - KB_FLOW_GAPY / 2, A.y + nh + 10)
  else if (B.y + nh <= A.y) ym = Math.min(B.y + nh + KB_FLOW_GAPY / 2, A.y - 10)
  else ym = Math.max(A.y, B.y) + nh + 18
  const pts = [[x1, y1], [x1 + OFF, y1], [x1 + OFF, ym], [x2 - OFF, ym], [x2 - OFF, y2], [x2, y2]]
  return { d: kbFlowRounded(pts, Math.max(style.r, 12)), mid: kbFlowMid(pts), x2, y2, pts }
}

/**
 * Everything the canvas draws. `cards` = [{ id, trg }], `links` = [{ from, to }] (ids), `opt` = { style, cols, offsets }, `offsets` =
 * { id: { dx, dy } }. Returns { W, H, base, pos, wires } where `base` is the default place, `pos` the place with the offsets, and
 * `wires[i]` is the path of `links[i]` (a link to an unknown card has no wire: null).
 */
const kbFlowCoords = (cards, links, opt) => {
  const o = opt !== null && typeof opt === 'object' ? opt : {}
  const style = o.style !== undefined && o.style !== null ? o.style : KB_FLOW_STYLES[0]
  const off = o.offsets !== null && typeof o.offsets === 'object' ? o.offsets : {}
  const base = kbFlowBase(kbFlowGrid(cards, o.cols), style.nh)
  const pos = {}
  let mx = 0
  let my = 0
  for (const k of cards) {
    const b = base.pos[k.id]
    const f = off[k.id]
    pos[k.id] = { x: b.x + (f !== undefined && f !== null ? f.dx : 0), y: b.y + (f !== undefined && f !== null ? f.dy : 0) }
    mx = Math.max(mx, pos[k.id].x + KB_FLOW_NW)
    my = Math.max(my, pos[k.id].y + style.nh)
  }
  const wires = links.map((l) => (pos[l.from] !== undefined && pos[l.to] !== undefined ? kbFlowRoute(pos[l.from], pos[l.to], style) : null))
  return { W: Math.max(base.W, mx + KB_FLOW_PADX), H: Math.max(base.H, my + KB_FLOW_PADY), base: base.pos, pos, wires }
}

/** What was saved about dragged cards, kept only for cards that exist and for finite, bounded numbers. */
const kbFlowOffsetsClean = (raw, ids) => {
  const out = {}
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) === true) return out
  for (const id of ids) {
    const f = raw[id]
    if (f === null || typeof f !== 'object') continue
    if (typeof f.dx !== 'number' || typeof f.dy !== 'number' || Number.isFinite(f.dx) !== true || Number.isFinite(f.dy) !== true) continue
    out[id] = { dx: Math.max(-3000, Math.min(3000, Math.round(f.dx))), dy: Math.max(-3000, Math.min(3000, Math.round(f.dy))) }
  }
  return out
}
/** A card dragged by (`dx`, `dy`) from `start` stays inside the canvas (8 px from the top and the left); returns its new offset from `base`. */
const kbFlowDragOffset = (base, start, dx, dy) => {
  const x = Math.max(8, start.x + dx)
  const y = Math.max(8, start.y + dy)
  return { dx: Math.round(x - base.x), dy: Math.round(y - base.y) }
}
/** The scale the canvas is shown at: it fits its frame down to a minimum, below which it scrolls so the cards stay readable. */
const kbFlowScale = (w, h, cw, ch) => {
  if (cw <= 0 || ch <= 0) return 1
  return Math.max(KB_FLOW_MIN_SCALE, Math.min(1, (cw - 8) / w, (ch - 8) / h))
}
// KB-AUTOFLOW-END

// KB-AUTOTPL-BEGIN
// Discover: ready-made starting points for an automation, and the text that turns one into a chat. Pure: no React, no DOM, no host
// call. Tested by test-automation-templates.mjs, which extracts this block.
//
// A template is a STARTING POINT, not an automation: what it does depends on the person's accounts, target and limits, so choosing
// one opens a chat where the automation-creator skill asks the questions of the template, drafts the steps, and saves a real task
// that stays OFF until the person has connected what it needs. Nothing here runs by itself and nothing here is a feature the host
// lacks: a cap or a hand-over below is an instruction written into the steps, not a mechanism of the engine.
// Every text is a pair [English, French]; `pick(pair)` chooses (the page passes its own language rule).
// The core automations (automation-core.mjs on the host): made by Kybernos itself, marked « Core » in the list. The host stores the
// English name (it does not know the page's language); while the stored name is still one of the pair, the page shows it in its own.
const KB_CORE_AUTOS = { 'memory-tidy': { title: ['Tidy memory & lessons', 'Ranger m\u00e9moire et le\u00e7ons'] }, 'kaby-review': { title: ['Kaby\u2019s weekly review', 'Bilan de la semaine de Kaby'] } }
/** The core id a task carries (`core`), or null. */
const kbCoreOf = (task) => (task !== null && typeof task === 'object' && typeof task.core === 'string' && Object.prototype.hasOwnProperty.call(KB_CORE_AUTOS, task.core) === true ? task.core : null)
/** The name to show for a task: a core automation that still has its own name is shown in the page's language, any other name as it is. */
const kbCoreName = (task, pick) => {
  const name = task !== null && typeof task === 'object' && typeof task.name === 'string' ? task.name : ''
  const core = kbCoreOf(task)
  if (core === null || KB_CORE_AUTOS[core].title.indexOf(name) < 0) return name
  return typeof pick === 'function' ? String(pick(KB_CORE_AUTOS[core].title)) : KB_CORE_AUTOS[core].title[0]
}
const KB_TPL_CATS = [
  { id: 'social', title: ['Social media', 'Réseaux sociaux'], color: 'var(--dsw-alias-state-warn-primary)' },
  { id: 'prospecting', title: ['Prospecting', 'Prospection'], color: 'var(--dsw-alias-state-business-primary)' },
  { id: 'support', title: ['Customer service', 'Service client'], color: 'var(--dsw-alias-state-success-primary)' },
  { id: 'skills', title: ['Skills', 'Skills'], color: 'var(--dsw-alias-state-business-primary)' },
]
const KB_TPLS = [
  { id: 'social-daily', cat: 'social', icon: 'image', title: ['Daily post pack', 'Pack de posts quotidien'],
    cadence: ['Every day, 09:00', 'Tous les jours, 09:00'], cron: '0 9 * * *',
    desc: ['Writes today’s post, then generates an image, a short video and a voice track, and queues them for your review.', 'Rédige le post du jour, puis génère une image, une courte vidéo et une voix off, et les met en file pour ta relecture.'],
    tags: [['Content', 'Contenu'], ['Generation', 'Génération'], ['Memory check', 'Contrôle mémoire']], apps: ['Instagram', 'TikTok', 'Google Drive'],
    steps: [
      ['ai', ['PREFLIGHT (required): check that free memory is above 20 % and free disk above 10 GB before any generation; stop with a clear reason if not.', 'PREFLIGHT (obligatoire) : vérifier que la mémoire libre dépasse 20 % et le disque libre 10 Go avant toute génération ; sinon s’arrêter avec une raison claire.']],
      ['ai', ['Pick today’s topic from the content calendar and write the post.', 'Choisir le sujet du jour dans le calendrier de contenu et rédiger le post.']],
      ['act', ['Generate the image for the post.', 'Générer l’image du post.']],
      ['act', ['Generate a 20-second vertical video from the post and the image.', 'Générer une vidéo verticale de 20 secondes à partir du post et de l’image.']],
      ['act', ['Record the voice track with the chosen voice.', 'Enregistrer la voix off avec la voix choisie.']],
      ['act', ['Queue image, video, voice track and copy for review. Publish nothing without approval.', 'Mettre image, vidéo, voix off et texte en file pour relecture. Ne rien publier sans accord.']]],
    needs: [['An image model and a video model', 'Un modèle d’image et un modèle de vidéo'], ['A voice (text to speech)', 'Une voix (synthèse vocale)'], ['A calendar of topics: a file or a sheet', 'Un calendrier de sujets : un fichier ou une feuille']],
    guard: [['Free memory and disk are measured before each heavy step: the run stops instead of freezing the machine.', 'La mémoire et le disque libres sont mesurés avant chaque étape lourde : l’exécution s’arrête au lieu de figer la machine.'], ['Nothing is published without your approval.', 'Rien n’est publié sans ton accord.']],
    ask: [
      { q: ['Where should the posts go?', 'Où les posts doivent-ils aller ?'], o: [['Instagram', 'Instagram'], ['TikTok', 'TikTok'], ['YouTube Shorts', 'YouTube Shorts'], ['X', 'X'], ['LinkedIn', 'LinkedIn']], multi: true },
      { q: ['Which providers for image, video and voice?', 'Quels fournisseurs pour l’image, la vidéo et la voix ?'], o: [['The models of my Kybernos account (nothing to enter)', 'Les modèles de mon compte Kybernos (rien à saisir)'], ['Use my local models', 'Utiliser mes modèles locaux'], ['I will paste my own keys', 'Je colle mes propres clés'], ['Help me choose', 'Aide-moi à choisir']] },
      { q: ['Where do the topics come from?', 'D’où viennent les sujets ?'], o: [['A file I give you', 'Un fichier que je te donne'], ['I describe them in chat', 'Je les décris dans le chat'], ['Learn from my past posts', 'Apprendre de mes anciens posts']] },
      { q: ['How much memory should stay free before a generation?', 'Quelle part de mémoire doit rester libre avant une génération ?'], o: [['20 % (default)', '20 % (par défaut)'], ['30 %', '30 %'], ['40 %', '40 %']] }] },
  { id: 'social-tiktok', cat: 'social', icon: 'play', title: ['Daily TikTok video', 'Vidéo TikTok quotidienne'],
    cadence: ['Every weekday, 09:00', 'Chaque jour de semaine, 09:00'], cron: '0 9 * * 1-5',
    desc: ['Looks at what works on TikTok, writes three scenarios of one idea and waits for your pick. Then it turns the one you choose into a storyboard with its price, and waits for your word before anything is generated.', 'Regarde ce qui marche sur TikTok, écrit trois scénarios d’une même idée et attend ton choix. Puis il transforme celui que tu choisis en storyboard avec son prix, et attend ton accord avant de générer quoi que ce soit.'],
    tags: [['Content', 'Contenu'], ['Generation', 'Génération'], ['You approve each step', 'Tu valides chaque étape'], ['Memory check', 'Contrôle mémoire']], apps: ['TikTok'],
    steps: [
      ['ai', ['PREFLIGHT (required): check that free memory is above 20 % and free disk above 10 GB before any generation; stop with a clear reason if not.', 'PREFLIGHT (obligatoire) : vérifier que la mémoire libre dépasse 20 % et le disque libre 10 Go avant toute génération ; sinon s’arrêter avec une raison claire.']],
      ['ai', ['Run the tiktok-studio skill’s check. If the picture or video models I validated are gone or changed price, stop and ask me to validate the new ones.', 'Lancer le contrôle du skill tiktok-studio. Si les modèles d’image ou de vidéo que j’ai validés ont disparu ou changé de prix, s’arrêter et me demander de valider les nouveaux.']],
      ['ai', ['Run the tiktok-scout skill: look at what over-performs, write three scenarios of one idea and send them to me. Wait for my pick and my instruction.', 'Lancer le skill tiktok-scout : regarder ce qui sur-performe, écrire trois scénarios d’une même idée et me les envoyer. Attendre mon choix et ma consigne.']],
      ['ai', ['Turn the scenario I picked into a storyboard and give me its price. Wait for my word on that price before anything is generated.', 'Transformer le scénario que j’ai choisi en storyboard et me donner son prix. Attendre mon accord sur ce prix avant de générer quoi que ce soit.']],
      ['act', ['If the account can generate, make the video with the models I validated and keep it for my review; if it cannot yet, stop with the storyboard and the approved price and say so.', 'Si le compte peut générer, produire la vidéo avec les modèles que j’ai validés et la garder pour ma relecture ; sinon, s’arrêter avec le storyboard et le prix validé et le dire.']],
      ['act', ['After my approval, send the finished video to my TikTok account as a draft. Publish nothing.', 'Après mon accord, envoyer la vidéo terminée dans mon compte TikTok comme brouillon. Ne rien publier.']]],
    needs: [['A Kybernos account: the picture, video and voice models come with it, and there is no key to enter', 'Un compte Kybernos : les modèles d’image, de vidéo et de voix viennent avec, et il n’y a aucune clé à saisir'], ['The TikTok scout and TikTok studio skills', 'Les skills TikTok scout et TikTok studio'], ['Your TikTok account, connected', 'Ton compte TikTok, connecté']],
    guard: [['Nothing is generated before you approve the price, and nothing is published without you: the video only reaches TikTok as a draft.', 'Rien n’est généré avant que tu valides le prix, et rien n’est publié sans toi : la vidéo n’arrive dans TikTok que comme brouillon.'], ['The models you validated are checked at every run: if one is gone or its price moved, the run stops and asks you.', 'Les modèles que tu as validés sont vérifiés à chaque exécution : si l’un a disparu ou si son prix a changé, l’exécution s’arrête et te demande.'], ['Free memory and disk are measured before each heavy step: the run stops instead of freezing the machine.', 'La mémoire et le disque libres sont mesurés avant chaque étape lourde : l’exécution s’arrête au lieu de figer la machine.']],
    ask: [
      { q: ['Who speaks in the video?', 'Qui parle dans la vidéo ?'], o: [['Kaby, the cartoon assistant', 'Kaby, l’assistant en dessin animé'], ['A real person on camera', 'Une vraie personne face caméra'], ['A voice over the product screen', 'Une voix sur l’écran du produit']] },
      { q: ['Where should the scenarios and the price reach you?', 'Où doivent t’arriver les scénarios et le prix ?'], o: [['In this chat', 'Dans ce chat'], ['On Telegram, through Kaby', 'Sur Telegram, par Kaby']] },
      { q: ['Which topics should it look at?', 'Quels sujets doit-il regarder ?'], o: [['The ones the scout skill already has', 'Ceux que le skill éclaireur a déjà'], ['I describe them in chat', 'Je les décris dans le chat'], ['Learn from my past videos', 'Apprendre de mes anciennes vidéos']] },
      { q: ['Which models for pictures, video and voice?', 'Quels modèles pour les images, la vidéo et la voix ?'], o: [['The models of my Kybernos account', 'Les modèles de mon compte Kybernos'], ['Help me choose', 'Aide-moi à choisir']] }] },
  { id: 'social-video', cat: 'social', icon: 'play', title: ['Video from an article', 'Vidéo à partir d’un article'],
    cadence: ['When a webhook calls it', 'Quand un webhook l’appelle'], cron: null,
    desc: ['Turns a new article into a vertical video with captions and a voice track. The heavy step waits for enough free memory.', 'Transforme un nouvel article en vidéo verticale sous-titrée avec une voix off. L’étape lourde attend assez de mémoire libre.'],
    tags: [['Video', 'Vidéo'], ['Voice', 'Voix'], ['Memory check', 'Contrôle mémoire']], apps: ['YouTube', 'Google Drive', 'Slack'],
    steps: [
      ['ai', ['PREFLIGHT (required): check that free memory is above 20 %; wait up to 10 minutes, then stop.', 'PREFLIGHT (obligatoire) : vérifier que la mémoire libre dépasse 20 % ; attendre jusqu’à 10 minutes, puis s’arrêter.']],
      ['ai', ['Read the article and write a 30-second script.', 'Lire l’article et écrire un script de 30 secondes.']],
      ['act', ['Record the voice track from the script.', 'Enregistrer la voix off à partir du script.']],
      ['act', ['Render the vertical video with captions.', 'Produire la vidéo verticale avec sous-titres.']],
      ['act', ['Queue the video for review.', 'Mettre la vidéo en file pour relecture.']]],
    needs: [['A video model or renderer', 'Un modèle ou un moteur de rendu vidéo'], ['A voice (text to speech)', 'Une voix (synthèse vocale)'], ['A webhook from your site or feed', 'Un webhook de ton site ou de ton flux']],
    guard: [['Memory is measured before the render step and the run waits for it.', 'La mémoire est mesurée avant le rendu et l’exécution l’attend.'], ['Nothing is published without your approval.', 'Rien n’est publié sans ton accord.']],
    ask: [
      { q: ['Where does the article come from?', 'D’où vient l’article ?'], o: [['An RSS feed', 'Un flux RSS'], ['A webhook from my site', 'Un webhook de mon site'], ['A folder', 'Un dossier']] },
      { q: ['Which voice?', 'Quelle voix ?'], o: [['My cloned voice', 'Ma voix clonée'], ['A stock voice', 'Une voix standard'], ['No voice track', 'Pas de voix off']] },
      { q: ['Where should the video be queued?', 'Où mettre la vidéo en file ?'], o: [['A review folder', 'Un dossier de relecture'], ['My drive', 'Mon drive'], ['A chat message', 'Un message dans le chat']] }] },
  { id: 'social-calendar', cat: 'social', icon: 'calendar', title: ['Weekly content calendar', 'Calendrier de contenu hebdomadaire'],
    cadence: ['Every Monday, 08:00', 'Chaque lundi, 08:00'], cron: '0 8 * * 1',
    desc: ['Plans next week’s posts from what performed best and drafts the copy for each one.', 'Planifie les posts de la semaine à partir de ce qui a le mieux marché et rédige le texte de chacun.'],
    tags: [['Planning', 'Planification'], ['Analysis', 'Analyse'], ['Draft only', 'Brouillons seulement']], apps: ['Google Sheets', 'Notion', 'Slack'],
    steps: [
      ['act', ['Read last week’s results from the analytics file.', 'Lire les résultats de la semaine dernière dans le fichier d’analyse.']],
      ['ai', ['Analyse what performed and propose next week’s themes.', 'Analyser ce qui a marché et proposer les thèmes de la semaine.']],
      ['ai', ['Write a draft for each planned post.', 'Rédiger un brouillon pour chaque post prévu.']],
      ['act', ['Save the calendar and the drafts for review. Post nothing.', 'Enregistrer le calendrier et les brouillons pour relecture. Ne rien publier.']]],
    needs: [['A file or a sheet with last week’s results', 'Un fichier ou une feuille avec les résultats de la semaine dernière']],
    guard: [['Draft only: nothing is posted.', 'Brouillons seulement : rien n’est publié.']],
    ask: [
      { q: ['Where are your results?', 'Où sont tes résultats ?'], o: [['A sheet', 'Une feuille de calcul'], ['A CSV file', 'Un fichier CSV'], ['An analytics export', 'Un export d’analytics']] },
      { q: ['Which channels should it plan for?', 'Pour quels canaux planifier ?'], o: [['Instagram', 'Instagram'], ['TikTok', 'TikTok'], ['X', 'X'], ['LinkedIn', 'LinkedIn']], multi: true }] },
  { id: 'prosp-calls', cat: 'prospecting', icon: 'phone', title: ['Outbound call list', 'Liste d’appels sortants'],
    cadence: ['Weekdays, 10:00', 'En semaine, 10:00'], cron: '0 10 * * 1-5',
    desc: ['Finds contacts that match your target, checks them, and prepares a call list with a short script for each.', 'Trouve les contacts qui correspondent à ta cible, les vérifie et prépare une liste d’appels avec un court script pour chacun.'],
    tags: [['Outbound calls', 'Appels sortants'], ['Cap per run', 'Plafond par exécution'], ['Asks first', 'Demande d’abord']], apps: ['HubSpot', 'Google Sheets', 'Twilio'],
    steps: [
      ['act', ['Fetch contacts that match the target from the chosen sources, never more than the cap for one run.', 'Récupérer les contacts qui correspondent à la cible dans les sources choisies, jamais plus que le plafond d’une exécution.']],
      ['ai', ['Verify each contact and drop duplicates and bad numbers.', 'Vérifier chaque contact et écarter les doublons et les mauvais numéros.']],
      ['ai', ['Write a short call script for each contact.', 'Rédiger un court script d’appel pour chaque contact.']],
      ['act', ['Show the list and wait for approval.', 'Montrer la liste et attendre l’accord.']],
      ['act', ['Place the approved calls only.', 'Passer uniquement les appels approuvés.']]],
    needs: [['A contact source: your CRM, a sheet, or a data provider', 'Une source de contacts : ton CRM, une feuille ou un fournisseur de données'], ['A calling line (a telephony connection)', 'Une ligne d’appel (une connexion de téléphonie)']],
    guard: [['A cap on contacts per run is written into the steps.', 'Un plafond de contacts par exécution est écrit dans les étapes.'], ['Calls are placed only after you approve the list.', 'Les appels ne partent qu’après ton accord sur la liste.']],
    ask: [
      { q: ['Who is your target?', 'Quelle est ta cible ?'], o: [['By industry', 'Par secteur'], ['By city or region', 'Par ville ou région'], ['By company size', 'Par taille d’entreprise']], multi: true },
      { q: ['Where do the contacts come from?', 'D’où viennent les contacts ?'], o: [['My CRM', 'Mon CRM'], ['A sheet', 'Une feuille de calcul'], ['A data provider', 'Un fournisseur de données']] },
      { q: ['Which calling line?', 'Quelle ligne d’appel ?'], o: [['A number I own', 'Un numéro que je possède'], ['Help me set one up', 'Aide-moi à en mettre une en place']] },
      { q: ['Cap on contacts per run?', 'Plafond de contacts par exécution ?'], o: [['20', '20'], ['50', '50'], ['100', '100']] }] },
  { id: 'prosp-leads', cat: 'prospecting', icon: 'search', title: ['Lead finder', 'Chercheur de prospects'],
    cadence: ['Every day, 07:00', 'Tous les jours, 07:00'], cron: '0 7 * * *',
    desc: ['Fetches contacts and company pages (LinkedIn among the sources, within its terms), scores them and adds the good ones to a sheet.', 'Récupère contacts et pages d’entreprise (LinkedIn parmi les sources, dans le respect de ses conditions), les note et ajoute les bons à une feuille.'],
    tags: [['Lead search', 'Recherche de prospects'], ['Cap per run', 'Plafond par exécution']], apps: ['LinkedIn', 'Google Sheets', 'HubSpot'],
    steps: [
      ['act', ['Fetch new company pages and profiles from the chosen sources, never more than the cap for one run.', 'Récupérer les nouvelles pages d’entreprise et profils des sources choisies, jamais plus que le plafond d’une exécution.']],
      ['ai', ['Analyse each one against the target and score it.', 'Analyser chacun par rapport à la cible et le noter.']],
      ['act', ['Add the best ones to the sheet with the score and the reason.', 'Ajouter les meilleurs à la feuille avec la note et la raison.']]],
    needs: [['A scraping or data key', 'Une clé de collecte ou de données'], ['A sheet to write to', 'Une feuille où écrire']],
    guard: [['A cap on pages per run is written into the steps; sources are used within their terms.', 'Un plafond de pages par exécution est écrit dans les étapes ; les sources sont utilisées dans le respect de leurs conditions.']],
    ask: [
      { q: ['Which sources?', 'Quelles sources ?'], o: [['Company websites', 'Sites d’entreprises'], ['LinkedIn (within its terms)', 'LinkedIn (dans le respect de ses conditions)'], ['Job boards', 'Sites d’emploi']], multi: true },
      { q: ['Who is your target?', 'Quelle est ta cible ?'], o: [['By industry', 'Par secteur'], ['By city or region', 'Par ville ou région'], ['By company size', 'Par taille d’entreprise']], multi: true },
      { q: ['Where should good leads go?', 'Où envoyer les bons prospects ?'], o: [['A sheet', 'Une feuille de calcul'], ['My CRM', 'Mon CRM'], ['An email to me', 'Un e-mail pour moi']] }] },
  { id: 'prosp-enrich', cat: 'prospecting', icon: 'users', title: ['Contact enrichment', 'Enrichissement de contacts'],
    cadence: ['Every 6 hours', 'Toutes les 6 heures'], cron: '0 */6 * * *',
    desc: ['Completes each new contact with role, company size and a verified email, and removes duplicates.', 'Complète chaque nouveau contact avec son poste, la taille de l’entreprise et un e-mail vérifié, et supprime les doublons.'],
    tags: [['Enrichment', 'Enrichissement'], ['Cap per run', 'Plafond par exécution']], apps: ['HubSpot', 'Airtable', 'Google Sheets'],
    steps: [
      ['act', ['Read the new contacts since the last run, never more than the cap for one run.', 'Lire les nouveaux contacts depuis la dernière exécution, jamais plus que le plafond d’une exécution.']],
      ['ai', ['Verify and complete each contact: role, company size, email.', 'Vérifier et compléter chaque contact : poste, taille de l’entreprise, e-mail.']],
      ['act', ['Write the completed contacts back and drop duplicates.', 'Réécrire les contacts complétés et écarter les doublons.']]],
    needs: [['A contact sheet or CRM', 'Une feuille de contacts ou un CRM'], ['A data provider key', 'Une clé de fournisseur de données']],
    guard: [['A cap per run is written into the steps, so a large import cannot run away.', 'Un plafond par exécution est écrit dans les étapes : un gros import ne peut pas déraper.']],
    ask: [
      { q: ['Where are your contacts?', 'Où sont tes contacts ?'], o: [['A sheet', 'Une feuille de calcul'], ['My CRM', 'Mon CRM'], ['A CSV file', 'Un fichier CSV']] },
      { q: ['Which data provider?', 'Quel fournisseur de données ?'], o: [['I have a key', 'J’ai une clé'], ['Help me choose', 'Aide-moi à choisir']] },
      { q: ['Cap per run?', 'Plafond par exécution ?'], o: [['50 contacts', '50 contacts'], ['200 contacts', '200 contacts'], ['500 contacts', '500 contacts']] }] },
  { id: 'cs-whatsapp', cat: 'support', icon: 'messageSquare', title: ['WhatsApp front desk', 'Accueil WhatsApp'],
    cadence: ['When a webhook calls it', 'Quand un webhook l’appelle'], cron: null,
    desc: ['Answers customers on WhatsApp (pair your number with a QR code) and hands over to you when it is not sure.', 'Répond aux clients sur WhatsApp (associe ton numéro avec un QR code) et te passe la main quand il n’est pas sûr.'],
    tags: [['Support', 'Support'], ['Hands over to you', 'Te passe la main'], ['QR pairing', 'Association par QR code']], apps: ['WhatsApp', 'Gmail', 'Slack'],
    steps: [
      ['act', ['Receive the customer’s message.', 'Recevoir le message du client.']],
      ['ai', ['Classify the request: question, order, complaint, other.', 'Classer la demande : question, commande, réclamation, autre.']],
      ['ai', ['Answer from the documents and policies provided.', 'Répondre à partir des documents et des règles fournis.']],
      ['act', ['If unsure, hand over with a summary and stay silent.', 'En cas de doute, passer la main avec un résumé et se taire.']]],
    needs: [['Your WhatsApp number, paired with a QR code', 'Ton numéro WhatsApp, associé avec un QR code'], ['Your documents or FAQ', 'Tes documents ou ta FAQ']],
    guard: [['It never promises refunds or prices: those are handed over.', 'Il ne promet jamais de remboursement ni de prix : cela te revient.'], ['Mode: ask first for anything that changes an order.', 'Mode : demander d’abord pour tout ce qui modifie une commande.']],
    ask: [
      { q: ['Which number should it answer on?', 'Sur quel numéro doit-il répondre ?'], o: [['Pair my number now (QR code)', 'Associer mon numéro maintenant (QR code)'], ['Pair later', 'Associer plus tard']] },
      { q: ['Where are the answers?', 'Où sont les réponses ?'], o: [['My documents', 'Mes documents'], ['A website', 'Un site web'], ['An FAQ I paste', 'Une FAQ que je colle']] },
      { q: ['When should it hand over to you?', 'Quand doit-il te passer la main ?'], o: [['Refunds and prices', 'Remboursements et prix'], ['Complaints', 'Réclamations'], ['Whenever unsure', 'Dès qu’il hésite']], multi: true }] },
  { id: 'cs-widget', cat: 'support', icon: 'layoutDashboard', title: ['Website chat widget', 'Widget de chat pour ton site'],
    cadence: ['When a webhook calls it', 'Quand un webhook l’appelle'], cron: null,
    desc: ['Answers visitors from a chat widget on your site, using your own documents, and collects their email when you should follow up.', 'Répond aux visiteurs depuis un widget de chat sur ton site, avec tes propres documents, et recueille leur e-mail quand tu dois les recontacter.'],
    tags: [['Support', 'Support'], ['Public widget', 'Widget public'], ['Hands over to you', 'Te passe la main']], apps: ['Slack', 'Gmail', 'Notion'],
    steps: [
      ['act', ['Receive the visitor’s message from the widget.', 'Recevoir le message du visiteur depuis le widget.']],
      ['ai', ['Answer from the documents provided.', 'Répondre à partir des documents fournis.']],
      ['act', ['Collect the visitor’s email when a follow-up is needed.', 'Recueillir l’e-mail du visiteur quand un suivi est nécessaire.']]],
    needs: [['A site where you can paste the widget', 'Un site où coller le widget'], ['Your documents or FAQ', 'Tes documents ou ta FAQ']],
    guard: [['The widget is public: it answers only from your documents and opens no other tool.', 'Le widget est public : il répond uniquement à partir de tes documents et n’ouvre aucun autre outil.']],
    ask: [
      { q: ['Which site?', 'Quel site ?'], o: [['I will paste the widget myself', 'Je colle le widget moi-même'], ['Show me the snippet', 'Montre-moi le code à coller']] },
      { q: ['Where are the answers?', 'Où sont les réponses ?'], o: [['My documents', 'Mes documents'], ['A website', 'Un site web'], ['An FAQ I paste', 'Une FAQ que je colle']] },
      { q: ['What should it collect?', 'Que doit-il recueillir ?'], o: [['An email', 'Un e-mail'], ['A phone number', 'Un numéro de téléphone'], ['Nothing', 'Rien']] }] },
  { id: 'cs-calls', cat: 'support', icon: 'mic', title: ['Call reception', 'Accueil téléphonique'],
    cadence: ['When a webhook calls it', 'Quand un webhook l’appelle'], cron: null,
    desc: ['Takes incoming calls, answers the common questions and sends you a summary of each call.', 'Prend les appels entrants, répond aux questions courantes et t’envoie un résumé de chaque appel.'],
    tags: [['Voice', 'Voix'], ['Support', 'Support'], ['Needs a phone line', 'Demande une ligne']], apps: ['Twilio', 'Gmail', 'Slack'],
    steps: [
      ['act', ['Pick up the incoming call.', 'Décrocher l’appel entrant.']],
      ['ai', ['Answer the common questions from the documents provided.', 'Répondre aux questions courantes à partir des documents fournis.']],
      ['ai', ['Summarise the call and its outcome.', 'Résumer l’appel et son issue.']],
      ['act', ['Send the summary and any callback request.', 'Envoyer le résumé et toute demande de rappel.']]],
    needs: [['A phone number that forwards to your automation', 'Un numéro de téléphone qui renvoie vers ton automatisation'], ['A voice', 'Une voix']],
    guard: [['A call length limit is written into the steps.', 'Une durée maximale d’appel est écrite dans les étapes.']],
    ask: [
      { q: ['Which phone number?', 'Quel numéro de téléphone ?'], o: [['Forward my number', 'Renvoyer mon numéro'], ['Help me get one', 'Aide-moi à en obtenir un']] },
      { q: ['Which voice and language?', 'Quelle voix et quelle langue ?'], o: [['French voice', 'Voix française'], ['English voice', 'Voix anglaise']] },
      { q: ['Where do summaries go?', 'Où vont les résumés ?'], o: [['Email', 'E-mail'], ['A chat message', 'Un message dans le chat'], ['A sheet', 'Une feuille de calcul']] },
      { q: ['Longest call?', 'Appel le plus long ?'], o: [['3 minutes', '3 minutes'], ['5 minutes', '5 minutes'], ['10 minutes', '10 minutes']] }] },
  { id: 'cs-shopify', cat: 'support', icon: 'store', title: ['Order questions (Shopify)', 'Questions sur les commandes (Shopify)'],
    cadence: ['When a webhook calls it', 'Quand un webhook l’appelle'], cron: null,
    desc: ['Answers “where is my order?” from your shop data.', 'Répond à « où est ma commande ? » à partir des données de ta boutique.'],
    tags: [['Orders', 'Commandes'], ['Read-only', 'Lecture seule'], ['To confirm', 'À confirmer']], apps: ['Shopify', 'WhatsApp', 'Gmail'],
    steps: [
      ['act', ['Look the order up in the shop.', 'Rechercher la commande dans la boutique.']],
      ['ai', ['Answer with its status and the delivery date.', 'Répondre avec son statut et la date de livraison.']]],
    needs: [['Read access to your Shopify shop (to confirm)', 'Un accès en lecture à ta boutique Shopify (à confirmer)']],
    guard: [['Read-only: it can look orders up and never change them.', 'Lecture seule : il peut consulter les commandes, jamais les modifier.']],
    ask: [
      { q: ['Which shop?', 'Quelle boutique ?'], o: [['I will connect it now', 'Je la connecte maintenant'], ['To confirm: read-only access', 'À confirmer : accès en lecture seule']] },
      { q: ['Which channel answers?', 'Quel canal répond ?'], o: [['WhatsApp', 'WhatsApp'], ['Website widget', 'Widget du site'], ['Email', 'E-mail']] }] },
  { id: 'skill-scout', cat: 'skills', icon: 'search', title: ['Skill scout', 'Éclaireur de skills'],
    cadence: ['Every Monday, 09:00', 'Chaque lundi, 09:00'], cron: '0 9 * * 1',
    desc: ['Looks the public skills index over for skills that fit your goals, filters them in code and lists the few worth a look in Skills › Featured. Installs nothing.', 'Parcourt l’index public des skills pour trouver ceux qui collent à tes objectifs, les filtre dans le code et range les rares qui valent un coup d’œil dans Skills › Featured. N’installe rien.'],
    tags: [['Skills', 'Skills'], ['Filtered in code', 'Filtré dans le code'], ['Proposes only', 'Propose seulement']], apps: ['GitHub'],
    steps: [
      ['act', ['Call the skill_scout tool once: it scans the index, filters what it finds and keeps the few that pass.', 'Appeler l’outil skill_scout une seule fois : il parcourt l’index, filtre ce qu’il trouve et garde le peu qui passe.']],
      ['ai', ['Tell me in three lines at most the names it found and why each one fits; say so plainly when it found nothing.', 'Me dire en trois lignes au plus les noms trouvés et pourquoi chacun convient ; le dire franchement quand il n’a rien trouvé.']]],
    needs: [['Some goals ticked in your profile, or a few skills installed', 'Quelques objectifs cochés dans ton profil, ou quelques skills installés']],
    guard: [['Nothing is installed: a find waits in Skills › Featured until you install it yourself, with the usual confirmation.', 'Rien n’est installé : une trouvaille attend dans Skills › Featured jusqu’à ce que tu l’installes toi-même, avec la confirmation habituelle.'], ['A find needs a clean audit, a small file with no secret and no hidden instruction, and must not copy a skill you already have.', 'Une trouvaille demande un audit propre, un petit fichier sans secret ni consigne cachée, et ne doit pas copier un skill que tu as déjà.']],
    ask: [
      { q: ['Which day should it look?', 'Quel jour doit-il chercher ?'], o: [['Monday', 'Lundi'], ['Friday', 'Vendredi'], ['The first of the month', 'Le premier du mois']] },
      { q: ['Where should the three lines go?', 'Où envoyer les trois lignes ?'], o: [['In the chat', 'Dans le chat'], ['A message on my phone', 'Un message sur mon téléphone'], ['Nowhere: I will look in Skills', 'Nulle part : je regarderai dans Skills']] }] },
  { id: 'memory-tidy', cat: 'skills', icon: 'library', title: KB_CORE_AUTOS['memory-tidy'].title,
    cadence: ['Every day, 03:30', 'Tous les jours, 03:30'], cron: '30 3 * * *',
    desc: ['Tidies the lessons and the memory kept on this computer every night with the memory_tidy tool, then says in two lines what changed. Kybernos makes it by itself; this card makes it again if you deleted it.', 'Range chaque nuit les le\u00e7ons et la m\u00e9moire gard\u00e9es sur cet ordinateur avec l\u2019outil memory_tidy, puis dit en deux lignes ce qui a chang\u00e9. Kybernos la cr\u00e9e tout seul ; cette carte la recr\u00e9e si tu l\u2019as supprim\u00e9e.'],
    tags: [['On this computer', 'Sur cet ordinateur'], ['Memory', 'M\u00e9moire'], ['Undoable', 'R\u00e9versible']], apps: [],
    steps: [
      ['act', ['Call the memory_tidy tool once, with no arguments, and call no other tool.', 'Appeler l\u2019outil memory_tidy une seule fois, sans argument, et n\u2019appeler aucun autre outil.']],
      ['ai', ['Tell me in two plain lines what changed, or that nothing needed tidying; say it in one line when the tool is not available.', 'Me dire en deux lignes simples ce qui a chang\u00e9, ou que rien n\u2019\u00e9tait \u00e0 ranger ; le dire en une ligne quand l\u2019outil n\u2019est pas disponible.']]],
    needs: [['The Kybernos memory plugin, which gives the memory_tidy tool', 'Le plugin m\u00e9moire de Kybernos, qui fournit l\u2019outil memory_tidy']],
    guard: [['Approvals: automatic. It only touches the lessons and the memory of this computer, and everything the tool changes can be undone.', 'Validations : automatiques. Elle ne touche qu\u2019aux le\u00e7ons et \u00e0 la m\u00e9moire de cet ordinateur, et tout ce que l\u2019outil change peut \u00eatre annul\u00e9.'], ['Nothing is deleted by hand: only the tool tidies, and no other tool is called.', 'Rien n\u2019est supprim\u00e9 \u00e0 la main : seul l\u2019outil range, et aucun autre outil n\u2019est appel\u00e9.']],
    ask: [
      { q: ['When should it run?', 'Quand doit-elle tourner ?'], o: [['Every night at 03:30', 'Chaque nuit \u00e0 03:30'], ['Every day at noon', 'Chaque jour \u00e0 midi'], ['Once a week', 'Une fois par semaine']] },
      { q: ['Where should the two lines go?', 'O\u00f9 mettre les deux lignes ?'], o: [['In its own chat', 'Dans son propre chat'], ['Nowhere: I only want it done', 'Nulle part : je veux juste que ce soit fait']] }] },
]

/** The pair `[en, fr]` read in the page's language: `pick` is the page's rule, English when none is given. */
const kbTplText = (pair, pick) => {
  if (Array.isArray(pair) !== true) return ''
  return typeof pick === 'function' ? String(pick(pair)) : String(pair[0])
}
/** The templates of one category (all when `cat` is empty), then those that contain the words of `query` in their title, text, tags or apps. */
const kbTplFilter = (list, cat, query, pick) => {
  const words = String(query === undefined || query === null ? '' : query).toLowerCase().split(/\s+/).filter((w) => w.length > 0)
  return (Array.isArray(list) === true ? list : []).filter((t) => {
    if (typeof cat === 'string' && cat.length > 0 && cat !== 'all' && t.cat !== cat) return false
    if (words.length === 0) return true
    const hay = [kbTplText(t.title, pick), kbTplText(t.desc, pick), t.tags.map((x) => kbTplText(x, pick)).join(' '), t.apps.join(' '), kbTplText(t.cadence, pick)].join(' ').toLowerCase()
    return words.every((w) => hay.indexOf(w) >= 0)
  })
}
/** The kind of a step of a template, read the way the Flow reads a step: 'ai' (a model works) or 'act' (a tool acts). */
const kbTplStepKind = (step) => (Array.isArray(step) === true && step[0] === 'ai' ? 'ai' : 'act')
/** « Google Drive » → « googledrive »: the slug the connectors catalogue uses for an app. */
const kbTplSlug = (name) => String(name === undefined || name === null ? '' : name).toLowerCase().replace(/[^a-z0-9]/g, '')
/** An SVG that may be put in the page: a plain <svg>, bounded, with no script, no handler and nothing that loads from elsewhere. */
const kbTplSvgOk = (svg) => typeof svg === 'string' && svg.length <= 20000 && /^\s*<svg[\s>]/.test(svg) === true
  && /<script|<foreignObject|<iframe|<image|\son\w+\s*=|javascript:|(?:xlink:)?href\s*=\s*["']https?:|url\(\s*["']?https?:|@import/i.test(svg) === false
/** The logos of the connectors catalogue ([{ s: slug, l: svg }]) as { slug: svg }, only those that are safe. */
const kbTplLogos = (list) => {
  const out = {}
  for (const c of Array.isArray(list) === true ? list : []) { if (c !== null && typeof c === 'object' && typeof c.s === 'string' && kbTplSvgOk(c.l) === true) out[c.s] = c.l }
  return out
}
/** The name of the page's language, in English and with its code, for the model: « French (fr) ». `kybernos` is the French of the page. */
const kbTplLangName = (code) => {
  const c = code === 'kybernos' ? 'fr' : String(code === undefined || code === null ? '' : code).trim()
  if (c === '') return ''
  try {
    const n = new Intl.DisplayNames(['en'], { type: 'language' }).of(c)
    return typeof n === 'string' && n !== '' && n !== c ? n + ' (' + c + ')' : c
  } catch (e) { return c }
}
/**
 * What is put in the composer of a NEW chat when a template is chosen. It names the automation-creator skill the way « Create » and
 * « Edit in chat » do, carries the template (what starts it, the draft steps, the questions, what to connect, the rules), and asks for
 * a real task that stays OFF until the person has connected everything. `tr(key)` gives the fixed words, `pick(pair)` the template's, and
 * `language` (kbTplLangName of the page's language, read when the person clicks) puts « Follow this conversation in my language » first.
 */
const kbTplChatText = (tpl, tr, pick, language) => {
  const T = (p) => kbTplText(p, pick)
  const lang = typeof language === 'string' ? language.trim() : ''
  const lines = (lang !== '' ? [tr('tasks.tpl.chat.lang').replace(/\{lang\}/g, () => lang), ''] : []).concat([tr('tasks.tpl.chat.head').replace(/\{title\}/g, () => T(tpl.title)), T(tpl.desc), '', tr('tasks.tpl.chat.rule'), ''])
  const when = tpl.cron === null || tpl.cron === undefined ? T(tpl.cadence) : T(tpl.cadence) + ' (cron ' + tpl.cron + ')'
  lines.push(tr('tasks.tpl.chat.when') + ' ' + when, '', tr('tasks.tpl.chat.steps'))
  tpl.steps.forEach((s, i) => { lines.push(String(i + 1) + '. ' + T(s[1])) })
  lines.push('', tr('tasks.tpl.chat.ask'))
  tpl.ask.forEach((q, i) => {
    lines.push(String(i + 1) + '. ' + T(q.q) + ' ' + tr('tasks.tpl.chat.options') + ' ' + q.o.map((o) => T(o)).join(' / ') + (q.multi === true ? ' ' + tr('tasks.tpl.chat.multi') : ''))
  })
  lines.push('', tr('tasks.tpl.chat.needs') + ' ' + tpl.needs.map((n) => T(n)).join(' ; '))
  lines.push(tr('tasks.tpl.chat.guard') + ' ' + tpl.guard.map((g) => T(g)).join(' '))
  lines.push('', tr('tasks.tpl.chat.save'))
  return lines.join('\n')
}
// KB-AUTOTPL-END

// KB-AUTOWS-BEGIN
// Where the runs of an automation land. A workspace is a folder DSH adopted (the page calls it a project); an automation may name one
// by its id (`workspaceHint`), and with none the runs go to the dedicated « Automations » workspace the host makes (automation-workspace.mjs).
// Pure: the list of workspaces as the page's store holds it, and the id the automation names, in; what to show, out.
/** The name of a workspace record of the page's store. */
const kbWsName = (ws) => {
  if (ws === null || typeof ws !== 'object') return ''
  const t = typeof ws.displayTitle === 'string' && ws.displayTitle.trim() !== '' ? ws.displayTitle : (typeof ws.title === 'string' && ws.title.trim() !== '' ? ws.title : '')
  return t.trim() !== '' ? t.trim() : (typeof ws.workspaceId === 'string' ? ws.workspaceId : '')
}
/** Is this the dedicated workspace itself (the one that adopted <dsh home>/kybernos/automations)? It is « no choice », not one of the person's. */
const kbWsIsDedicated = (ws) => ws !== null && typeof ws === 'object' && typeof ws.path === 'string' && /[\\/]kybernos[\\/]automations[\\/]?$/.test(ws.path) === true
/**
 * What the choice shows: { kind: 'dedicated' } when none is named (or when it names the dedicated workspace itself), { kind: 'ws', id, name } for one
 * that exists, { kind: 'gone', id } for one that was deleted (its runs go to the dedicated workspace, and the page says so).
 */
const kbWsChoice = (hint, items) => {
  if (typeof hint !== 'string' || hint === '') return { kind: 'dedicated' }
  const found = (Array.isArray(items) === true ? items : []).find((w) => w !== null && typeof w === 'object' && w.workspaceId === hint)
  if (found === undefined) return { kind: 'gone', id: hint }
  return kbWsIsDedicated(found) === true ? { kind: 'dedicated' } : { kind: 'ws', id: hint, name: kbWsName(found) }
}
/** The options of the choice: the dedicated workspace first (value ''; the workspace itself is not listed a second time), then the person's workspaces by name, then the deleted one when the automation still names it. */
const kbWsOptions = (items, hint) => {
  const list = (Array.isArray(items) === true ? items : []).filter((w) => w !== null && typeof w === 'object' && typeof w.workspaceId === 'string' && w.workspaceId !== '' && kbWsIsDedicated(w) !== true)
    .map((w) => ({ id: w.workspaceId, name: kbWsName(w) })).sort((a, b) => a.name.localeCompare(b.name))
  const out = [{ id: '', kind: 'dedicated' }].concat(list.map((w) => ({ id: w.id, kind: 'ws', name: w.name })))
  const dedicatedIds = (Array.isArray(items) === true ? items : []).filter((w) => kbWsIsDedicated(w) === true).map((w) => w.workspaceId)
  if (typeof hint === 'string' && hint !== '' && list.every((w) => w.id !== hint) && dedicatedIds.indexOf(hint) < 0) out.push({ id: hint, kind: 'gone' })
  return out
}
// KB-AUTOWS-END
// KB-WSHEALTH-BEGIN
// Which registered workspaces still exist on disk. The browser holds each workspace's path but cannot
// test it, and a session resumed in a vanished folder fails its file tools with a raw `rg` error
// (bêta 93953fad, 28/10: the repository had been renamed). The host answers once per read; an unread
// or failed read stays « unknown », never « missing » — a card must not claim a folder is gone on a guess.
let kbWsHealthMap = null
let kbWsHealthInflight = null
const kbWsHealthReload = () => {
  if (kbWsHealthInflight !== null) return kbWsHealthInflight
  kbWsHealthInflight = fetch('/kybernos/workspaces-health', { cache: 'no-store', credentials: 'same-origin' })
    .then((r) => (r.ok === true ? r.json() : null))
    .then((j) => {
      const map = new Map()
      if (j !== null && j !== undefined && Array.isArray(j.items) === true) {
        for (const it of j.items) {
          if (it !== null && typeof it === 'object' && typeof it.workspaceId === 'string' && it.workspaceId !== '') map.set(it.workspaceId, it.exists === true)
        }
      }
      kbWsHealthMap = map
      kbWsHealthInflight = null
      return map
    })
    .catch(() => { kbWsHealthInflight = null; return kbWsHealthMap })
  return kbWsHealthInflight
}
/** true only when the host SAID the folder is gone; unknown (not read yet, failed read, workspace added since) is false. */
const kbWsMissing = (workspaceId) => kbWsHealthMap !== null && typeof workspaceId === 'string' && kbWsHealthMap.get(workspaceId) === false
// KB-WSHEALTH-END
// KB-NEWCHAT-BEGIN
// The new-chat page: the slider of what the product makes, the Cloud Computer's state, and the rule that hides DSH's own
// « Automation tasks » menu entry. Pure: no React, no DOM, no host call, no translation. Tested by test-newchat.mjs,
// which extracts this block.
//  - `needs` is the id of the bundle a template depends on (null = the core). A template whose bundle is not in the boot
//    list is not offered: it is never shown dead.
//  - A template PREFILLS the composer (the person adds the details); the starters of the team keep SENDING.
//  - `group` is the chapter of the slider (KB_NC_GROUPS gives their order). The page has ONE colour: the theme's accent.
const KB_NC_GROUPS = ['docs', 'media', 'apps', 'auto']
// Columns of the type cards, so the rows come out even: at most 8 to a row, then the fewest rows, then the fewest columns that hold them (10 -> 5+5, 12 -> 6+6, 16 -> 8+8).
// The cards shrink with the room (see .kb8-sh-types) and the page drops to fewer columns by itself when even the smallest card no longer fits.
const kbNcCols = (n) => Math.max(1, Math.ceil(n / Math.max(1, Math.ceil(n / 8))))
const KB_NC_TEMPLATES = [
  { id: 'slides', group: 'docs', needs: '@local/kybernos-slides' },
  { id: 'doc', group: 'docs', needs: null },
  { id: 'sheet', group: 'docs', needs: null },
  { id: 'dashboard', group: 'docs', needs: '@local/kybernos-dashboards' },
  { id: 'image', group: 'media', needs: null },
  { id: 'video', group: 'media', needs: '@local/kybernos-motion' },
  { id: 'audio', group: 'media', needs: null },
  { id: 'model3d', group: 'media', needs: '@local/kybernos-modeleur' },
  { id: 'app', group: 'apps', needs: '@local/kybernos-db' },
  // Game, like Sound, has real examples (text prompts that prefill the composer): no bundle is needed to look at them, so it carries no tag.
  { id: 'game', group: 'apps', needs: null },
  { id: 'website', group: 'apps', needs: null },
  { id: 'miniapp', group: 'apps', needs: '@local/kybernos-miniapps' },
  { id: 'automation', group: 'auto', needs: null },
  { id: 'team', group: 'auto', needs: null },
  { id: 'skill', group: 'auto', needs: null },
  { id: 'plugin', group: 'auto', needs: null },
]
// What each template looks like: a small model of the result, drawn as inline SVG (viewBox 0 0 64 44) from rect / circle /
// path only (the last eight, cards to file, are not templates: the Creations page draws them on its type tiles and on its file icons, see KB_ART_DRAW): no image, video or font in git (AGENTS rule 4), nothing fetched. The classes (paper, ink, acc, ...) are styled
// by the page's CSS from the theme's tokens, so the drawings follow the theme; the others (gr, blk, pop, dr ...) are the
// little motion played when the card is hovered, focused or lit by what the person types.
const KB_NC_ART = {
  slides: '<rect class="paper tint bk" style="--r:5deg" x="15" y="3" width="40" height="26" rx="3"/><rect class="paper" x="6" y="9" width="44" height="29" rx="3"/><rect class="ink" x="11" y="15" width="17" height="3.2" rx="1.6"/><rect class="ink2" x="11" y="21.5" width="12" height="2" rx="1"/><rect class="ink2" x="11" y="25.5" width="9" height="2" rx="1"/><rect class="acc2 gr" style="--d:0s" x="32" y="28" width="3.6" height="5" rx="1"/><rect class="acc2 gr" style="--d:.08s" x="37.4" y="25" width="3.6" height="8" rx="1"/><rect class="acc gr" style="--d:.16s" x="42.8" y="20.5" width="3.6" height="12.5" rx="1"/>',
  doc: '<rect class="paper tint bk" style="--r:7deg" x="22" y="3" width="28" height="36" rx="3"/><rect class="paper" x="14" y="5" width="30" height="36" rx="3"/><rect class="ink" x="19" y="11" width="14" height="3.2" rx="1.6"/><rect class="ink2 blk" style="--d:.08s" x="19" y="18" width="20" height="1.9" rx=".95"/><rect class="acc2 blk" style="--d:.16s" x="19" y="22.5" width="12" height="2.4" rx="1"/><rect class="ink2 blk" style="--d:.24s" x="19" y="27.3" width="20" height="1.9" rx=".95"/><rect class="ink2 blk" style="--d:.32s" x="19" y="31.5" width="11" height="1.9" rx=".95"/>',
  sheet: '<rect class="paper" x="6" y="5" width="52" height="34" rx="3"/><path class="tint" d="M6 8a3 3 0 0 1 3-3h46a3 3 0 0 1 3 3v5H6z"/><path class="grid" d="M6 13h52M6 21h52M6 29h52M23 5v34M40 5v34"/><rect class="sel pop" x="23.4" y="13.4" width="16.2" height="7.2" rx="1"/><rect class="ink2" x="9" y="8" width="9" height="2" rx="1"/><rect class="ink2" x="9" y="16" width="10" height="2" rx="1"/><rect class="ink2" x="9" y="24" width="8" height="2" rx="1"/><rect class="ink2" x="26" y="24" width="9" height="2" rx="1"/><rect class="ink2" x="43" y="16" width="9" height="2" rx="1"/><rect class="ink2" x="43" y="32" width="7" height="2" rx="1"/>',
  dashboard: '<rect class="paper" x="6" y="4" width="52" height="36" rx="3"/><rect class="ink" x="11" y="9" width="14" height="2.6" rx="1.3"/><rect class="ink3 gr" style="--d:0s" x="11" y="26" width="4" height="8" rx="1"/><rect class="ink3 gr" style="--d:.08s" x="17" y="22" width="4" height="12" rx="1"/><rect class="ink3 gr" style="--d:.16s" x="23" y="25" width="4" height="9" rx="1"/><rect class="acc gr" style="--d:.24s" x="29" y="17" width="4" height="17" rx="1"/><circle class="trk" cx="47" cy="22" r="7"/><circle class="arc" pathLength="1" cx="47" cy="22" r="7"/>',
  image: '<rect class="paper tint bk" style="--r:-7deg" x="6" y="7" width="34" height="26" rx="3"/><rect class="paper" x="20" y="11" width="38" height="28" rx="3"/><rect class="tint" x="22" y="13" width="34" height="24" rx="2"/><circle class="acc sun" cx="49" cy="20" r="3.2"/><path class="ink2" d="M22 37V31L30 23L36 29L41 24L56 33V37Z"/><path class="ink" d="M22 37V34L28 29L34 34L38 31L46 37Z"/>',
  video: '<rect class="paper" x="6" y="6" width="52" height="33" rx="4"/><rect class="scr" x="9" y="9" width="46" height="22" rx="2.5"/><circle class="acc play" cx="32" cy="20" r="6.5"/><path class="oa play" d="M30.2 16.8 36 20l-5.8 3.2z"/><rect class="ink3" x="9" y="34" width="46" height="2" rx="1"/><rect class="acc prog" x="9" y="34" width="46" height="2" rx="1"/>',
  website: '<rect class="paper" x="5" y="4" width="54" height="36" rx="3.5"/><path class="tint" d="M5 7.5A3.5 3.5 0 0 1 8.5 4h47A3.5 3.5 0 0 1 59 7.5V11H5z"/><circle class="ink2" cx="9.5" cy="7.5" r="1"/><circle class="ink2" cx="13" cy="7.5" r="1"/><circle class="ink2" cx="16.5" cy="7.5" r="1"/><rect class="ink blk" style="--d:0s" x="10" y="16" width="21" height="3.6" rx="1.8"/><rect class="ink2 blk" style="--d:.1s" x="10" y="22.5" width="16" height="2" rx="1"/><rect class="acc blk" style="--d:.2s" x="10" y="28" width="11" height="4.6" rx="2.3"/><rect class="tint blk" style="--d:.15s" x="36" y="15" width="18" height="19" rx="2.5"/><circle class="acc2" cx="45" cy="22" r="3"/><path class="ink2" d="M36 34V30L42 26L47 30L50 28L54 31V34z"/>',
  miniapp: '<rect class="paper" x="21" y="2" width="22" height="40" rx="5"/><rect class="ink" x="25" y="7" width="9" height="2.4" rx="1.2"/><rect class="acc pop" style="--d:0s" x="25" y="13" width="6.4" height="6.4" rx="1.6"/><rect class="tint pop" style="--d:.1s" x="32.6" y="13" width="6.4" height="6.4" rx="1.6"/><rect class="tint pop" style="--d:.2s" x="25" y="20.8" width="6.4" height="6.4" rx="1.6"/><rect class="ink3 pop" style="--d:.3s" x="32.6" y="20.8" width="6.4" height="6.4" rx="1.6"/><rect class="ink3" x="25" y="30" width="14" height="4.4" rx="2.2"/><circle class="acc" cx="36.8" cy="32.2" r="1.7"/>',
  model3d: '<path class="paper" d="M14 14L32 23V41L14 32Z"/><path class="ink3" d="M50 14L32 23V41L50 32Z"/><path class="tint node" d="M32 5L50 14L32 23L14 14Z"/><path class="ln" d="M14 14L32 23L50 14M32 23V41"/><circle class="acc pop" style="--d:.1s" cx="32" cy="14" r="2.2"/>',
  automation: '<path class="ln dr" pathLength="1" d="M20 22.5H25"/><path class="ln dr" pathLength="1" d="M39 22.5C42.5 22.5 41.5 11 45 11"/><path class="ln dr" pathLength="1" d="M39 22.5C42.5 22.5 41.5 34 45 34"/><rect class="paper" x="5" y="16" width="15" height="13" rx="3.5"/><path class="ink" d="M13.5 18.8L9.8 23.6h3l-.9 4 4-5h-3z"/><rect class="acc node" x="25" y="14" width="14" height="17" rx="3.5"/><rect class="oa" style="opacity:.9" x="28" y="19" width="8" height="2" rx="1"/><rect class="oa" style="opacity:.6" x="28" y="23.5" width="5.5" height="2" rx="1"/><rect class="paper" x="45" y="6" width="14" height="10" rx="3"/><rect class="ink2" x="48" y="9" width="8" height="1.8" rx=".9"/><rect class="ink2" x="48" y="12.4" width="5" height="1.8" rx=".9"/><rect class="paper" x="45" y="29" width="14" height="10" rx="3"/><path class="ln" d="M48.5 34l2 2 4-4.4"/>',
  team: '<path class="ln dr" pathLength="1" d="M32 15V21H15V26"/><path class="ln dr" pathLength="1" d="M32 21H49V26"/><rect class="paper" x="22" y="3" width="20" height="12" rx="4"/><circle class="acc" cx="28.5" cy="9" r="3"/><rect class="ink2" x="33.5" y="7.2" width="6" height="1.8" rx=".9"/><rect class="ink2" x="33.5" y="10.8" width="4" height="1.8" rx=".9"/><rect class="paper" x="4" y="26" width="22" height="13" rx="4"/><circle class="tint ring" cx="10.5" cy="32.5" r="3"/><rect class="ink2" x="15.5" y="30.7" width="6" height="1.8" rx=".9"/><rect class="ink2" x="15.5" y="34.3" width="4" height="1.8" rx=".9"/><rect class="paper" x="38" y="26" width="22" height="13" rx="4"/><circle class="tint ring" cx="44.5" cy="32.5" r="3"/><rect class="ink2" x="49.5" y="30.7" width="6" height="1.8" rx=".9"/><rect class="ink2" x="49.5" y="34.3" width="4" height="1.8" rx=".9"/>',
  skill: '<rect class="paper" x="14" y="5" width="36" height="34" rx="3"/><path class="acc pop" style="--d:0s" d="M30 9L32.6 14.4L38 17L32.6 19.6L30 25L27.4 19.6L22 17L27.4 14.4Z"/><path class="acc2 pop" style="--d:.15s" d="M43 9L44.3 11.7L47 13L44.3 14.3L43 17L41.7 14.3L39 13L41.7 11.7Z"/><rect class="ink2 blk" style="--d:.1s" x="19" y="29" width="26" height="2" rx="1"/><rect class="ink2 blk" style="--d:.2s" x="19" y="33" width="16" height="2" rx="1"/>',
  plugin: '<path class="ln dr" pathLength="1" d="M32 35V39C32 41.5 35 42 39 42"/><rect class="ink" x="24" y="6" width="4" height="10" rx="1.5"/><rect class="ink" x="36" y="6" width="4" height="10" rx="1.5"/><rect class="paper" x="18" y="15" width="28" height="20" rx="5"/><circle class="acc node" cx="32" cy="25" r="4.5"/><rect class="oa" style="opacity:.9" x="30.2" y="23.2" width="3.6" height="3.6" rx="1"/>',
  app: '<rect class="paper" x="5" y="7" width="27" height="21" rx="3"/><rect class="ink" x="9" y="11" width="11" height="2.4" rx="1.2"/><rect class="ink3" x="9" y="16" width="19" height="2" rx="1"/><rect class="ink3" x="9" y="20.5" width="15" height="2" rx="1"/><rect class="paper tint" x="36" y="18" width="23" height="21" rx="3"/><rect class="ink" x="40" y="22" width="9" height="2.4" rx="1.2"/><rect class="ink2" x="40" y="27" width="15" height="2" rx="1"/><rect class="ink2" x="40" y="31.5" width="11" height="2" rx="1"/><path class="ln" d="M32 14H34V28H36"/><circle class="acc" cx="32" cy="14" r="2.1"/><circle class="acc" cx="36" cy="28" r="2.1"/><path class="acc" d="M50 5L51.3 8.2L54.5 9.5L51.3 10.8L50 14L48.7 10.8L45.5 9.5L48.7 8.2Z"/>',
  audio: '<rect class="paper" x="6" y="8" width="52" height="28" rx="5"/><circle class="acc play" cx="17" cy="22" r="6"/><path class="oa play" d="M15.3 19.2 20.4 22l-5.1 2.8z"/><rect class="acc pop" style="--d:0s" x="27" y="19" width="2.4" height="6" rx="1.2"/><rect class="acc pop" style="--d:.08s" x="31" y="16" width="2.4" height="12" rx="1.2"/><rect class="acc pop" style="--d:.16s" x="35" y="13" width="2.4" height="18" rx="1.2"/><rect class="acc2 pop" style="--d:.24s" x="39" y="17" width="2.4" height="10" rx="1.2"/><rect class="ink3 pop" style="--d:.32s" x="43" y="14" width="2.4" height="16" rx="1.2"/><rect class="ink3 pop" style="--d:.4s" x="47" y="18" width="2.4" height="8" rx="1.2"/><rect class="ink3 pop" style="--d:.48s" x="51" y="20" width="2.4" height="4" rx="1.2"/>',
  game: '<rect class="paper" x="5" y="11" width="54" height="27" rx="13.5"/><rect class="ink" x="16.2" y="17" width="4" height="12" rx="1.2"/><rect class="ink" x="12.2" y="21" width="12" height="4" rx="1.2"/><circle class="acc pop" style="--d:0s" cx="46" cy="21" r="3.2"/><circle class="tint pop" style="--d:.1s" cx="40.5" cy="26.5" r="3.2"/><circle class="acc2 pop" style="--d:.2s" cx="51.5" cy="26.5" r="3.2"/><rect class="ink3" x="27" y="26" width="4" height="2" rx="1"/><rect class="ink3" x="33" y="26" width="4" height="2" rx="1"/>',
  cards: '<rect class="paper tint bk" style="--r:7deg" x="22" y="4" width="34" height="27" rx="3"/><rect class="paper" x="8" y="10" width="38" height="29" rx="3"/><rect class="ink" x="13" y="16" width="14" height="3.2" rx="1.6"/><rect class="ink2" x="13" y="22" width="24" height="2" rx="1"/><path class="grid" d="M13 28h28"/><rect class="acc blk" style="--d:.1s" x="13" y="31.5" width="16" height="2.6" rx="1.3"/>',
  quiz: '<rect class="paper" x="10" y="3" width="44" height="38" rx="3.5"/><circle class="acc pop" style="--d:0s" cx="19" cy="13" r="3.4"/><circle class="oa" cx="19" cy="13" r="1.2"/><rect class="ink2" x="26" y="11.8" width="20" height="2.4" rx="1.2"/><circle class="tint ring" cx="19" cy="22" r="3.4"/><rect class="ink2" x="26" y="20.8" width="15" height="2.4" rx="1.2"/><circle class="tint ring" cx="19" cy="31" r="3.4"/><rect class="ink2" x="26" y="29.8" width="18" height="2.4" rx="1.2"/>',
  code: '<rect class="paper" x="6" y="5" width="52" height="34" rx="3.5"/><rect class="scr" x="9" y="8" width="46" height="28" rx="2.5"/><path class="acc pop" d="M11.4 17.4L13 15.5L19.5 20L13 24.5L11.4 22.6L15.8 20Z"/><rect class="oa" style="opacity:.9" x="23" y="18.8" width="12" height="2.4" rx="1.2"/><rect class="oa" style="opacity:.5" x="14" y="27.5" width="20" height="2.2" rx="1.1"/><rect class="oa" style="opacity:.5" x="37" y="27.5" width="12" height="2.2" rx="1.1"/>',
  diagram: '<path class="ln dr" pathLength="1" d="M20 22H25"/><path class="ln dr" pathLength="1" d="M39 22H44"/><rect class="paper" x="4" y="15" width="16" height="14" rx="4"/><circle class="tint ring" cx="12" cy="22" r="3.2"/><rect class="acc node" x="25" y="13" width="14" height="18" rx="4"/><rect class="oa" style="opacity:.9" x="28" y="19" width="8" height="2.2" rx="1.1"/><rect class="oa" style="opacity:.6" x="28" y="23.5" width="5.5" height="2.2" rx="1.1"/><rect class="paper" x="44" y="15" width="16" height="14" rx="4"/><path class="ln" d="M48 22.4L50.4 24.8L55.2 19.8"/>',
  all: '<rect class="paper tint bk" style="--r:-8deg" x="8" y="8" width="30" height="26" rx="3"/><rect class="paper bk" style="--r:7deg" x="26" y="6" width="30" height="26" rx="3"/><rect class="paper" x="17" y="13" width="30" height="26" rx="3"/><rect class="ink" x="22" y="19" width="12" height="3" rx="1.5"/><rect class="ink2" x="22" y="25" width="19" height="2" rx="1"/><rect class="acc2" x="22" y="29.5" width="12" height="2" rx="1"/>',
  pdf: '<rect class="paper" x="16" y="3" width="32" height="38" rx="3"/><rect class="ink" x="21" y="9" width="12" height="3" rx="1.5"/><rect class="ink2" x="21" y="15" width="22" height="2" rx="1"/><rect class="ink2" x="21" y="19" width="16" height="2" rx="1"/><rect class="acc pop" x="21" y="26" width="22" height="9" rx="2.5"/><rect class="oa" style="opacity:.9" x="25" y="29.4" width="14" height="2.2" rx="1.1"/>',
  folder: '<path class="tint" d="M8 11a3 3 0 0 1 3-3h13l4 4h25a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z"/><rect class="paper bk" style="--r:-2deg" x="8" y="17" width="48" height="24" rx="3"/><rect class="ink2" x="14" y="24" width="18" height="2.2" rx="1.1"/><rect class="ink3" x="14" y="29" width="26" height="2.2" rx="1.1"/><rect class="acc2" x="14" y="34" width="12" height="2.2" rx="1.1"/>',
  file: '<rect class="paper tint bk" style="--r:7deg" x="22" y="3" width="26" height="36" rx="3"/><rect class="paper" x="15" y="5" width="28" height="36" rx="3"/><rect class="ink2" x="20" y="12" width="14" height="2.2" rx="1.1"/><rect class="ink3" x="20" y="17" width="18" height="2.2" rx="1.1"/><rect class="ink3" x="20" y="22" width="18" height="2.2" rx="1.1"/><circle class="acc pop" cx="25" cy="32" r="2.4"/><circle class="acc2 pop" style="--d:.1s" cx="32" cy="32" r="2.4"/><circle class="ink3 pop" style="--d:.2s" cx="39" cy="32" r="2.4"/>',
}
// What the Theme page draws its preview of the start screen with (`window.__KB_NC_PREVIEW__`): the app's own card drawings and words, so the
// preview cannot show something else than the app. `card(id)` is the drawing as markup (null for an id with none); the styles are the
// `.kb8-sl-stage` ones of the new chat. Read by kybernos-theme (test-themes.mjs holds the two together).
try {
  if (typeof window !== 'undefined') {
    window.__KB_NC_PREVIEW__ = Object.freeze({
      v: 1,
      card: (id) => (Object.prototype.hasOwnProperty.call(KB_NC_ART, id) ? '<svg viewBox="0 0 64 44" aria-hidden="true">' + KB_NC_ART[id] + '</svg>' : null),
      label: (id) => kbt('kbnc.t.' + id),
      phoneTitle: () => kbt('kbnc.hero.phone'),
      seeAll: () => kbt('kbnc.ph.all'),
    })
  }
} catch (e) { /* outside a browser */ }
// The headline of the new-chat page: a different line each time a new chat page appears (KB_NC_HERO_COUNT lines per
// language, the dictionary keys `kbnc.hero.<n>`). `last` is the index shown the previous time: never the same twice in a row.
const KB_NC_HERO_COUNT = 28
const kbNcPickLine = (count, last, rand) => {
  const n = Math.max(1, Math.floor(Number(count) || 1))
  const r = typeof rand === 'function' ? Number(rand()) : Math.random()
  let i = Math.min(n - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * n)))
  if (n > 1 && i === last) i = (i + 1) % n
  return i
}
/** The templates of a group this install can serve. `bootIds`: the ids of the bundles of the boot list. */
const kbNcTemplates = (group, bootIds) => group.filter((t) => t.needs === null || (Array.isArray(bootIds) === true && bootIds.indexOf(t.needs) >= 0))
/**
 * The slider: the chapters that hold at least one template this install can serve, in order (`bootIds` as above). `first` is the person's field
 * of work asking for its own templates first (ids, most wanted first; the pack's `home`): inside a chapter they come first, and the chapter that
 * holds the most wanted one comes first. Everything else keeps its place, and a template the install cannot serve stays hidden.
 */
const kbNcChapters = (bootIds, first, all) => {
  const want = Array.isArray(first) ? first : []
  const rank = (id) => { const i = want.indexOf(id); return i < 0 ? 999 : i }
  // `all` (the shelf): a template this install cannot serve is kept and marked `off`, so the person sees the whole range; without it, it stays hidden.
  const pick = (g) => all === true ? g.map((t) => kbNcTemplates([t], bootIds).length === 1 ? t : Object.assign({}, t, { off: true })) : kbNcTemplates(g, bootIds)
  const groups = KB_NC_GROUPS.map((g) => ({ id: g, templates: pick(KB_NC_TEMPLATES.filter((t) => t.group === g)) })).filter((g) => g.templates.length > 0)
  if (want.length === 0) return groups
  const best = (g) => Math.min.apply(null, g.templates.map((t) => rank(t.id)))
  groups.forEach((g) => { g.templates = g.templates.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t.id) - rank(b.t.id) || a.i - b.i).map((x) => x.t) })
  return groups.map((g, i) => ({ g, i })).sort((a, b) => best(a.g) - best(b.g) || a.i - b.i).map((x) => x.g)
}
/**
 * The phone's cards: one slider of the web's own drawings (the first six) and the sheet « See all » (every type this install serves), in the order of the owner's mock-up (2026-11-24). `offered`: the ids
 * the install serves, `simple`: the app is in Kaby mode (the phone's Simple leaves out what belongs to the Advanced mode), `first`: the person's field of work asking for its own types first (the pack's
 * `home`). A type the install cannot serve is skipped and the next one of the sheet's order takes its place, so the slider is never short. Pure.
 */
const KB_NC_PHONE_SLIDER = ['doc', 'image', 'slides', 'sheet', 'video', 'automation']
const KB_NC_PHONE_ORDER = ['doc', 'image', 'slides', 'sheet', 'dashboard', 'video', 'audio', 'model3d', 'game', 'website', 'app', 'miniapp', 'automation', 'team', 'skill', 'plugin']
const KB_NC_PHONE_ADVANCED = ['app', 'team', 'skill', 'plugin']
const KB_NC_PHONE_COUNT = 6
const kbNcPhoneCards = (offered, simple, first) => {
  const has = Array.isArray(offered) ? offered : []
  const want = Array.isArray(first) ? first : []
  const fit = (id) => has.indexOf(id) >= 0 && (simple !== true || KB_NC_PHONE_ADVANCED.indexOf(id) < 0)
  const all = KB_NC_PHONE_ORDER.filter(fit)
  const slider = want.filter(fit).concat(KB_NC_PHONE_SLIDER.filter(fit), all).filter((id, i, a) => a.indexOf(id) === i).slice(0, KB_NC_PHONE_COUNT)
  return { slider, all }
}
// What the person types → the template it sounds like. Words of the two shipped languages, matched on the text without its
// accents; the specific rules first (a « team of agents » is not an « app »). Only a template that is offered can match.
const KB_NC_WORDS = [
  ['team', /\b(agent teams?|teams? of agents|equipes? d['’]agents?|multi-?agents?)\b/],
  ['skill', /\b(skills?|competences?)\b/],
  ['plugin', /\bplug-?ins?\b/],
  ['model3d', /\b(3d|stl|mesh|maillage)\b/],
  ['automation', /\b(automati[sz]\w*|workflows?|schedules?|every (?:day|week|month|monday|morning)|chaque (?:jour|semaine|mois|lundi|matin)|tous les (?:jours|lundis|matins))\b/],
  ['dashboard', /\b(dashboards?|tableaux? de bord|kpis?|metrics|indicateurs)\b/],
  ['slides', /\b(slides?|decks?|presentations?|pitch|keynote|diaporama|powerpoint)\b/],
  ['sheet', /\b(spreadsheets?|tableurs?|excel|budget|feuilles? de calcul)\b/],
  ['doc', /\b(documents?|reports?|rapports?|briefs?|letters?|lettres?|memos?|essays?|essais?)\b/],
  ['video', /\b(videos?|clips?|reels?|animations?)\b/],
  ['image', /\b(images?|logos?|posters?|affiches?|illustrations?|pictures?|photos?)\b/],
  ['audio', /\b(audio|podcasts?|music|musique|jingles?|voice-?overs?|voix off|narrations?|sound effects?)\b/],
  ['game', /\b(games?|jeux?|puzzles?|platformers?|arcade)\b/],
  ['website', /\b(web ?sites?|sites? web|sites?|landing|portfolio|blog)\b/],
  ['app', /\b(crm|databases?|bases? de donnees|inventory|inventaire|bookings?|reservations?)\b/],
  ['miniapp', /\b(mini-?apps?|apps?|applications?|calculat\w+|trackers?|widgets?|quiz|outils?|tools?)\b/],
]
/** The template a text sounds like, among `ids` (the ones offered), or null. Too short a text says nothing. */
const kbNcDetect = (text, ids) => {
  const raw = typeof text === 'string' ? text.slice(0, 400) : ''
  if (raw.trim().length < 3 || Array.isArray(ids) !== true) return null
  const s = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  for (const rule of KB_NC_WORDS) { if (ids.indexOf(rule[0]) >= 0 && rule[1].test(s)) return rule[0] }
  return null
}
/** What the composer holds once a template is picked. Never loses the person's words, never stacks the page's own sentences:
 *  - empty, or a template sentence alone (`known`: all of them), or exactly what the page wrote last (`own`, untouched): the new sentence
 *    replaces it (a sentence with its suggestions belonged to the type left behind);
 *  - the person's words after another template's sentence: that sentence is swapped, their words stay;
 *  - the person's words alone: the sentence goes in front of them (unless it is already there). */
const kbNcFill = (draft, tpl, known, own) => {
  const d = typeof draft === 'string' ? draft : ''
  const t = typeof tpl === 'string' ? tpl : ''
  const dt = d.trim()
  if (dt === '') return t
  const list = Array.isArray(known) === true ? known.map((k) => String(k)) : []
  if (list.some((k) => k.trim() === dt)) return t
  if (typeof own === 'string' && own.trim() !== '' && own.trim() === dt) return t
  if (d.indexOf(t) === 0) return d
  const lead = list.find((k) => k.trim() !== '' && k.trim() !== t.trim() && dt.indexOf(k.trim()) === 0)
  if (lead !== undefined) return t + dt.slice(lead.trim().length).trim()
  return t + d
}
/** What a suggestion puts in the composer: the template's sentence and the suggestion when the box is empty, holds a template sentence alone,
 *  or holds the sentence and another of the type's suggestions (`sugs`: the type's own: a second click replaces, it does not pile up);
 *  otherwise the suggestion goes after what the person wrote. Never loses text. */
const kbNcSuggest = (draft, tpl, known, sug, sugs) => {
  const d = typeof draft === 'string' ? draft : ''
  const t = typeof tpl === 'string' ? tpl : ''
  const s = typeof sug === 'string' ? sug : ''
  const dt = d.trim()
  if (dt === '' || (Array.isArray(known) === true && known.some((k) => String(k).trim() === dt))) return t + s
  if (Array.isArray(sugs) === true && t.trim() !== '' && dt.indexOf(t.trim()) === 0 && sugs.some((x) => String(x) === dt.slice(t.trim().length).trim())) return t + s
  return d.replace(/\s*$/, ' ') + s
}
/** Where the page's one accent comes from. A colour the theme gave its brand token wins. The engine's own brand colour IS its text colour
 *  (white in dark, near black in light), which would leave every drawing grey: then the engine's blue (the one on its send button) is used.
 *  `brand`, `label`: the values of --dsw-alias-brand-primary and --dsw-alias-label-primary; unreadable → 'brand' (the theme's own is kept). */
const kbNcRgb = (c) => {
  const v = String(c === undefined || c === null ? '' : c).trim().toLowerCase()
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(v)
  if (m !== null) {
    const h6 = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1]
    return [parseInt(h6.slice(0, 2), 16), parseInt(h6.slice(2, 4), 16), parseInt(h6.slice(4, 6), 16)]
  }
  m = /^rgba?\(\s*(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)/.exec(v)
  return m === null ? null : [Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3]))]
}
const kbNcAccentSource = (brand, label) => {
  const a = kbNcRgb(brand)
  const b = kbNcRgb(label)
  return a !== null && b !== null && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] ? 'engine' : 'brand'
}
const kbNcObj = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null)
// What the server calls the states of a computer, and what the card says.
const KB_NC_STATES = { running: 'awake', suspended: 'asleep', creating: 'starting', resuming: 'waking', suspending: 'suspending', stopped: 'stopped', failed: 'failed' }
/** The Cloud Computer, from the answer of GET /kybernos-cloud/kyber. Never throws; an answer it cannot read is 'unknown'. */
const kbNcCloud = (answer) => {
  const k = kbNcObj(answer)
  const none = (kind) => ({ kind, version: '', lastActive: '', network: '', mode: '', pausedReason: '' })
  if (k === null || k.ok !== true) return none('unknown')
  if (k.connected !== true) return none('signedout')
  const home = kbNcObj(k.home)
  if (home === null) return none('none')
  const st = String(home.state || '')
  return {
    kind: Object.prototype.hasOwnProperty.call(KB_NC_STATES, st) ? KB_NC_STATES[st] : 'other',
    version: typeof home.version === 'string' ? home.version : '',
    lastActive: typeof home.last_active_at === 'string' ? home.last_active_at : '',
    network: ['public', 'closed', 'list'].indexOf(String(home.network)) >= 0 ? String(home.network) : '',
    // « sleep » computers go to sleep; an « always » one does not (the server refuses the sleep: 409 always_on).
    mode: ['sleep', 'always'].indexOf(String(home.mode)) >= 0 ? String(home.mode) : '',
    pausedReason: typeof home.paused_reason === 'string' ? home.paused_reason : '',
  }
}
/** The dot of the menu row and of the card: 'on' | 'busy' | 'off' | 'bad' | '' (nothing to say). */
const kbNcDot = (kind) => ({ awake: 'on', starting: 'busy', waking: 'busy', suspending: 'busy', asleep: 'off', stopped: 'off', failed: 'bad' })[kind] || ''
/** What the person can do with the computer now, as the verbs the host takes (POST /kybernos-cloud/computer/<verb>). Never offers what the server refuses. */
const kbNcActions = (cloud) => {
  const c = kbNcObj(cloud)
  if (c === null) return []
  if (c.kind === 'awake') return c.mode === 'always' ? ['open'] : ['open', 'suspend']
  // A wake is refused while the month's run hours are used up: it is not offered, the card says why.
  if (c.kind === 'asleep' || c.kind === 'stopped' || c.kind === 'failed') return c.pausedReason === 'hours' ? [] : ['resume']
  return []
}
/** The server's short refusal code → the key of the sentence the card shows. Anything else is « refused »; a network failure is « unreachable ». */
const KB_NC_REFUSALS = ['always_on', 'run_hours_exhausted', 'computer_deleting', 'computers_off_for_workspace', 'not_allowed_to_open', 'computer_not_ready', 'owner_left', 'rate_limited', 'no_computer', 'not_connected', 'server_unreachable']
const kbNcRefusalKey = (answer) => {
  const a = kbNcObj(answer)
  if (a === null) return 'unreachable'
  return KB_NC_REFUSALS.indexOf(String(a.error)) >= 0 ? String(a.error) : 'refused'
}
/** DSH's own « Automation tasks » menu row: by the key React gives it (the same in every language), else by its label. */
const KB_NC_NATIVE_SCHEDULES_LABELS = new Set(['automation tasks', 'tâches d’automatisation', "tâches d'automatisation", 'tareas de automatización', 'مهام الأتمتة'])
const kbNcIsNativeSchedules = (key, label) => key === 'schedules' || (key === null && KB_NC_NATIVE_SCHEDULES_LABELS.has(String(label === undefined || label === null ? '' : label).trim().toLowerCase()))
/** Is that row hidden? Yes, unless the person asked for it back in Settings > Automations. */
const kbNcHideNative = (prefs) => !(prefs !== null && typeof prefs === 'object' && prefs.showNativeTasks === true)
// The shelf under the types: the examples of the type that is lit. The catalogue is DATA, a public file of the Kybernos server that the plugin host keeps on disk
// (templates-shelf.mjs, docs/dev/templates-catalogue.md): examples with a picture, a name and the request each one starts from. It is read through
// `GET /kybernos/templates-catalogue`; the pictures through `GET /kybernos/templates-image?f=`. Nothing here fetches.
/** The catalogue as the host answered it, or null when that answer cannot be drawn. */
const kbNcCat = (answer) => {
  const a = kbNcObj(answer)
  const c = a !== null && a.ok === true ? kbNcObj(a.catalogue) : null
  return c !== null && Array.isArray(c.templates) && c.templates.length > 0 && Array.isArray(c.types) ? c : null
}
/** The kits the Apps seam lists (`window.__KB_TEMPLATES__.list()`), by the name the catalogue gives them: the last part of the id (`kybernos-themes/ecommerce` → `ecommerce`).
 *  `{ <kit>: { id, have, appId } }`; null while the seam has not answered. */
const kbNcKits = (list) => {
  if (!Array.isArray(list)) return null
  const out = {}
  list.forEach((x) => {
    const k = kbNcObj(x)
    if (k !== null && typeof k.id === 'string' && k.id !== '') out[k.id.slice(k.id.lastIndexOf('/') + 1)] = { id: k.id, have: k.have === true, appId: typeof k.appId === 'string' ? k.appId : '' }
  })
  return out
}
/** One small line icon (24 x 24) for each ready-made text example of the shelf, drawn here so no file is needed; an example the table does not know takes its type's. */
const KB_NC_GLYPH = {
  doc_proposal: '<path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v4h4"/><path d="m9.2 14.2 2 2 3.8-4"/>',
  doc_onboarding: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h6.5a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7H16"/>',
  doc_lesson: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="m8 20 4-4 4 4"/><path d="M7.5 9h6M7.5 12h3.5"/>',
  doc_studyguide: '<path d="M12 6.5C10 5 7 4.5 4 4.5V18c3 0 6 .5 8 2 2-1.5 5-2 8-2V4.5c-3 0-6 .5-8 2z"/><path d="M12 6.5V20"/>',
  doc_researchproposal: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20.5 20.5-5.4-5.4"/><path d="M10.5 7.5v6M7.5 10.5h6"/>',
  doc_litreview: '<rect x="3" y="5" width="4.5" height="15" rx="1.2"/><rect x="9" y="3" width="4.5" height="17" rx="1.2"/><path d="m15.3 7.8 3.4-.9 3 11.4-3.4.9z"/>',
  sheet_irr: '<path d="M3.5 17.5 9 12l3.5 3.5L20.5 7"/><path d="M15 7h5.5v5.5"/>',
  sheet_runway: '<path d="M4 17a8 8 0 0 1 16 0"/><path d="m12 17 3.8-5"/><circle cx="12" cy="17" r="1.3"/><path d="M3.5 20.5h17M6.3 10.4l1.1 1.2M12 6.5v1.7M17.7 10.4l-1.1 1.2"/>',
  sheet_gradebook: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8.8 16 3.2-8.2 3.2 8.2M9.9 13.4h4.2"/>',
  sheet_study_week: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M7.5 14h3M13.5 14h3M7.5 17.2h3"/>',
  sheet_survey: '<path d="M11 4.5a8.5 8.5 0 1 0 8.5 8.5H11z"/><path d="M14 3.5A6.5 6.5 0 0 1 20.5 10H14z"/>',
  sheet_litmatrix: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17"/>',
  audio_podcast_doc: '<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/>',
  auto_sales_monday: '<path d="M3.5 20.5h17"/><rect x="5" y="12" width="3.5" height="6.5" rx="1"/><rect x="10.2" y="8" width="3.5" height="10.5" rx="1"/><rect x="15.5" y="4" width="3.5" height="14.5" rx="1"/>',
  auto_invoice_chase: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
  auto_study_sunday: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/><path d="M17.5 3.5v3M16 5h3"/>',
  auto_quiz_morning: '<path d="M5.5 17a6.5 6.5 0 0 1 13 0"/><path d="M3 20.5h18M12 4v2.5M4.6 9.6l1.7 1.7M19.4 9.6l-1.7 1.7"/>',
  auto_papers_friday: '<path d="m3.5 13.5 2.5-8h12l2.5 8v5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M3.5 13.5h5a3.5 3.5 0 0 0 7 0h5"/>',
  auto_page_watch: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  team_weekly_review: '<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 3.5V8H16"/><path d="m8.8 12.2 2.2 2.2 4-4.4"/>',
  team_feedback: '<path d="M6 4.5h12A2.5 2.5 0 0 1 20.5 7v7a2.5 2.5 0 0 1-2.5 2.5h-6.5L7 20.5v-4H6A2.5 2.5 0 0 1 3.5 14V7A2.5 2.5 0 0 1 6 4.5z"/><path d="M8 9h8M8 12.2h5"/>',
  team_tutor: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.8V16c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.2"/><path d="M21.5 9.5V15"/>',
  team_lessons: '<path d="m4 20 1.2-4.6L16.4 4.2a2.2 2.2 0 0 1 3.1 3.1L8.3 18.5z"/><path d="m14.6 6 3.4 3.4"/>',
  team_research_check: '<path d="M12 3.2 19 6v5.6c0 4.2-2.9 7.6-7 9.4-4.1-1.8-7-5.2-7-9.4V6z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
  team_peer_review: '<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
  skill_minutes: '<path d="M10 6.5h10.5M10 12h10.5M10 17.5h10.5"/><path d="m3.5 6.5 1.4 1.4 2.4-2.6M3.5 12l1.4 1.4 2.4-2.6M3.5 17.5l1.4 1.4 2.4-2.6"/>',
  skill_invoice_check: '<rect x="3" y="4" width="7.5" height="16" rx="1.8"/><rect x="13.5" y="4" width="7.5" height="16" rx="1.8"/><path d="M5.8 9h2M5.8 12.5h2M16.3 9h2M16.3 12.5h2"/>',
  skill_rubric: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z"/>',
  skill_vocab: '<rect x="3.5" y="8.5" width="14" height="11" rx="2.2"/><path d="M7 5h11.5A2.5 2.5 0 0 1 21 7.5V15"/><path d="M7.2 14h7"/>',
  skill_paper_card: '<rect x="3.5" y="5" width="17" height="14" rx="2.8"/><circle cx="8.5" cy="10.5" r="1.6"/><path d="M12.5 9.5h5M6.5 15.5h11"/>',
  skill_citations: '<path d="M8.5 4h-3v16h3M15.5 4h3v16h-3"/><path d="m10.3 9.6 1.8-1.4v7.6"/>',
  plugin_cafe: '<path d="M4.5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M15.5 10H17a2.5 2.5 0 0 1 0 5h-1.5"/><path d="M8 3.5v2M11.5 3.5v2"/>',
  plugin_freelance: '<rect x="5" y="4.5" width="14" height="10.5" rx="2"/><path d="M3 19.5h18"/>',
  plugin_teacher: '<path d="M6 17.5V11a6 6 0 0 1 12 0v6.5l1.5 1.5h-15z"/><path d="M10 21.5h4"/>',
  plugin_student: '<rect x="5.5" y="7" width="13" height="13.5" rx="4"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M5.5 13h13M10 16.5h4"/>',
  plugin_lab: '<path d="M9.5 3.5h5M10.5 3.5v5.3L5.3 17.6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 1.7-2.9L13.5 8.8V3.5"/><path d="M8 14.5h8"/>',
  plugin_market_research: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.3 3.5 5.1 3.5 8.5s-1.2 6.2-3.5 8.5M12 3.5C9.7 5.8 8.5 8.6 8.5 12s1.2 6.2 3.5 8.5"/>',
}
const KB_NC_GLYPH_OF_TYPE = { doc: 'doc_proposal', sheet: 'sheet_litmatrix', audio: 'audio_podcast_doc', automation: 'auto_sales_monday', team: 'team_peer_review', skill: 'skill_minutes', plugin: 'plugin_market_research' }
/** The icon markup of a text example (its own, else its type's, else the document's). */
const kbNcGlyph = (e) => {
  const o = kbNcObj(e)
  const id = o === null ? '' : String(o.id)
  if (Object.prototype.hasOwnProperty.call(KB_NC_GLYPH, id)) return KB_NC_GLYPH[id]
  const t = o === null ? '' : String(o.type)
  return KB_NC_GLYPH[Object.prototype.hasOwnProperty.call(KB_NC_GLYPH_OF_TYPE, t) ? KB_NC_GLYPH_OF_TYPE[t] : 'doc_proposal']
}
/** The examples a type shows. An App example that starts from a kit (`kind: 'template'`) is shown only when this install really has that kit; the simple starts always are,
 *  and so is every example of any other type. An idea whose kit the product does not ship (a restaurant, a studio) is never shown dead. */
const kbNcExamples = (cat, type, kits) => {
  const c = kbNcObj(cat)
  if (c === null || !Array.isArray(c.templates)) return []
  const has = (e) => typeof e.kit === 'string' && kits !== null && kits !== undefined && Object.prototype.hasOwnProperty.call(kits, e.kit)
  return c.templates.filter((e) => e !== null && typeof e === 'object' && e.type === type && (e.kind !== 'template' || has(e))).slice(0, 24)
}
/** The address of an example's picture on this machine (the host serves it from its disk copy), or '' when it has none. `big`: the dialog's. */
const kbNcPicUrl = (e, big) => {
  const i = kbNcObj(e) === null ? null : kbNcObj(e.image)
  if (i === null) return ''
  const name = big === true && typeof i.large === 'string' ? i.large : i.src
  return typeof name === 'string' && name !== '' ? '/kybernos/templates-image?f=' + encodeURIComponent(name) : ''
}
/** The address of a video example's sample clip on this machine (the host keeps it once someone has played it), or '' when the example has none. */
const kbNcVideoUrl = (e) => {
  const v = kbNcObj(e) === null ? null : kbNcObj(e.video)
  return v !== null && typeof v.src === 'string' && v.src !== '' ? '/kybernos/templates-video?f=' + encodeURIComponent(v.src) : ''
}
/** The sample sound of an audio example ({ src, seconds, peaks, hue }), or null when the example has none. */
const kbNcAudio = (e) => {
  const a = kbNcObj(e) === null ? null : kbNcObj(e.audio)
  return a !== null && typeof a.src === 'string' && a.src !== '' && Array.isArray(a.peaks) && a.peaks.length > 0 ? a : null
}
/** The address of an audio example's sample sound on this machine: the host route that serves the clips serves it too, and keeps it once someone has played it. */
const kbNcAudioUrl = (e) => { const a = kbNcAudio(e); return a === null ? '' : '/kybernos/templates-video?f=' + encodeURIComponent(a.src) }
/** The hosts whose game pages the Kybernos app opens outside the page in its full mode (the app's own rule, `PLAY_HOSTS` of its src/links.ts). */
const KB_NC_APP_PLAY = ['arcade-xi-ten.vercel.app']
/** Where an example can be tried (a game's page), or ''. https only, the host's own rule again. In the Kybernos app's full mode on the phone's engine a new window reaches only a short list
 *  of addresses, so there the button is drawn for the game pages the app opens (`KB_NC_APP_PLAY`, /games/…) and for nothing else: never a button that does nothing. `ua` is the browser's user agent. */
const kbNcPlayUrl = (e, ua) => {
  const p = kbNcObj(e) === null ? '' : e.play
  if (typeof p !== 'string' || !p.startsWith('https://') || p.length > 300) return ''
  const a = typeof ua === 'string' ? ua : ''
  if (!(/KybernosHost\//.test(a) && !/KabyMode\/|KybernosPlace\/cloud/.test(a))) return p
  const m = /^https:\/\/([a-z0-9.-]+)(\/[^?#\\]*)/i.exec(p)   // no user name, no port: the host alone, then a plain path
  return m !== null && KB_NC_APP_PLAY.includes(m[1].toLowerCase()) && m[2].startsWith('/games/') && !/\/\.\.?(\/|$)/.test(m[2]) ? p : ''
}
/** A generated PICTURE example: its `prompt` is exactly what the model was given, so « Use this prompt » and « Remix » make sense. A video example's `prompt` is the request that
 *  starts its skill (the sample's own prompt is `made.prompt`), so it keeps « Use this request ». */
const kbNcPromptMode = (e) => kbNcObj(e) !== null && kbNcObj(e.made) !== null && kbNcObj(e.video) === null && kbNcObj(e.audio) === null
/** The sentence « adapt this template » puts in the composer. */
const kbNcAdaptText = (pre, e, post) => pre + String(e.name) + post
/** The sentence « remix this example » puts in the composer: the example's prompt, kept, and the person says what to change after it. */
const kbNcRemixText = (pre, e, post) => pre + String(e.prompt) + post
/** The « made with » line of a generated example: the model's display name (else its id), the size and the seed when they are known. '' when the example is not a generated one. */
const kbNcMadeLine = (made, madeWith, seedWord) => {
  const m = kbNcObj(made)
  if (m === null || typeof m.model !== 'string') return ''
  const name = typeof m.label === 'string' && m.label !== '' ? m.label : m.model
  return madeWith + ' ' + name + (Number.isInteger(m.width) && Number.isInteger(m.height) ? ' · ' + m.width + '×' + m.height : '') + (Number.isInteger(m.seed) ? ' · ' + seedWord + ' ' + m.seed : '')
}
/** Where the boxes and the lines of an App example go in a 320 x 200 frame: its tables in up to two rows, one line for each link. null when it has no tables. */
const kbNcStructure = (e) => {
  const tables = Array.isArray(e.tables) ? e.tables : []
  const n = tables.length
  if (n === 0) return null
  const top = Math.ceil(n / 2)
  const rows = Array.isArray(e.layout) ? e.layout : [Array.from({ length: top }, (z, k) => k), Array.from({ length: n - top }, (z, k) => top + k)]
  const pos = []
  rows.forEach((row, ri) => row.forEach((ti, idx) => { pos[ti] = { x: 160 + (idx - (row.length - 1) / 2) * 100, y: ri === 0 ? 62 : 138 } }))
  const boxes = tables.map((label, i) => ({ label: String(label), x: pos[i] === undefined ? 160 : pos[i].x, y: pos[i] === undefined ? 100 : pos[i].y }))
  const lines = (Array.isArray(e.links) ? e.links : []).map((l) => {
    let a = Array.isArray(l) ? pos[l[0]] : undefined
    let b = Array.isArray(l) ? pos[l[1]] : undefined
    if (a === undefined || b === undefined) return null
    if (a.y > b.y) { const t = a; a = b; b = t }
    return { x1: a.x, y1: a.y + 14, x2: b.x, y2: b.y - 14 }
  }).filter((x) => x !== null)
  return { boxes, lines }
}
/** The localStorage key under which the Apps page (kybernos-db, SEL_KEY) remembers what is open: `{ db, object }`. Writing the new app there before the page opens makes it the one shown. */
const KB_NC_DB_SEL = 'kybernos.db.selection'
// KB-NEWCHAT-END
const kbApiBase = () => {
  try { return new URL('kybernos', document.baseURI).pathname.replace(/\/$/, '') } catch (e) { return '/kybernos' }
}
let kbRemoteOk = true
const host = {
  call: async (name, args) => {
    const a = (args !== null && args !== undefined && typeof args === 'object') ? args : {}
    const routeMap = {
      'kybers/load': 'load', 'kybers/yaml': 'yaml', 'kybers/save': 'save', 'kybers/create': 'create',
      'kybers/ui-save': 'ui-save', 'kybers/art-read': 'art-read', 'kybers/avatar-save': 'avatar-save',
      'kybers/art-previews': 'art-previews', 'kybers/art-reveal': 'art-reveal', 'kybers/art-action': 'art-action',
      'kybers/workspace-ui-save': 'workspace-ui-save', 'kybers/workspace-delete': 'workspace-delete', 'kybers/kyber-delete': 'kyber-delete', 'kybers/active-set': 'active-set', 'kybers/menu-save': 'menu-save',
      // Sélection de skills rattachées à un projet (onglet Skills) : GET lit,
      // POST écrit — même magasin `.kyber-workspaces.json` que les détails.
      'kybers/workspace-skills': 'workspace-skills',
      'kybers/workspace-connectors': 'workspace-connectors',
      'kybers/art-load': 'art-load', 'kybers/art-progress': 'art-progress',
      // Donnees propres a un projet (threads, objectifs, documents envoyes par
      // l'utilisateur) : route a part pour ne jamais ralentir `/load`.
      'kybers/project-data': 'project-data',
      // Tâches planifiées : CRUD + consume-fire du pendingFire (session tirée
      // côté host, draft prérempli côté GUI).
      'kybers/tasks': 'tasks',
      // Appels d'équipe dérivés du journal (popover S1 + futur onglet Crew v2) :
      // lecture pure, jamais de POST.
      'kybers/calls': 'calls',
      'kybers/calls-index': 'calls-index',
      // Team Insight (fiche AI Team) : `insight` lit le ledger + les journaux,
      // `insight-save` écrit les réglages du simulateur dans le sidecar
      // `.kyber-ui.json`, `salary-detect` fait un VRAI appel LLM. Rien ici ne
      // touche au kyber.yml.
      'kybers/insight': 'insight',
      'kybers/insight-save': 'insight-save',
      'kybers/quality': 'quality',
      'kybers/quality-feedback': 'quality-feedback',
      // Notation 5 étoiles (carte du plugin) : store dédié rating.jsonl.
      'kybers/quality-rating': 'quality-rating',
      'kybers/salary-detect': 'salary-detect',
      // `starters-suggest` : le Brain propose icônes et couleurs (ou des
      // suggestions complètes) depuis la mission de l'équipe. Vrai appel LLM,
      // rien n'est écrit ici — l'appelant applique le résultat au brouillon.
      'kybers/starters-suggest': 'starters-suggest',
      // Sens 2 : le yml PROPOSÉ vient d'un appel LLM hôte ; l'écriture est
      // cadrée (id regex, .bak) — le contrôle dur reste côté client.
      'kybers/yml-proposer': 'yml-proposer',
      'kybers/yml-appliquer': 'yml-appliquer',
      // Visages d'équipe : UN appel image (planche deux sections) puis découpe
      // locale — écrit l'avatar d'équipe et un avatar par rôle. Le seul appel
      // réseau payant de l'onglet Team ; `recrop` rejoue la découpe à zéro.
      'kybers/team-portraits': 'team-portraits',
      // One role's portrait: generated (`member-portrait`) or the person's own picture (`member-avatar-save`, 3 MB at most).
      'kybers/member-portrait': 'member-portrait', 'kybers/member-avatar-save': 'member-avatar-save',
      // Plein texte sur le contenu de tous les chats (GET) : la barre de
      // recherche des Projets y ajoute une section « trouvé DANS les chats ».
      'kybers/search-content': 'search-content',
    }
    const route = routeMap[name]
    if (route !== undefined && kbRemoteOk === true) {
      const post = name === 'kybers/save' || name === 'kybers/create' || name === 'kybers/ui-save' || name === 'kybers/avatar-save' || name === 'kybers/team-portraits' || name === 'kybers/member-portrait' || name === 'kybers/member-avatar-save' || name === 'kybers/art-previews' || name === 'kybers/art-reveal' || name === 'kybers/art-action' || name === 'kybers/workspace-ui-save' || name === 'kybers/workspace-skills' || name === 'kybers/workspace-connectors' || name === 'kybers/workspace-delete' || name === 'kybers/active-set' || name === 'kybers/menu-save' || name === 'kybers/project-data' || name === 'kybers/art-load' || name === 'kybers/art-progress' || name === 'kybers/tasks' || name === 'kybers/insight-save' || name === 'kybers/quality-feedback' || name === 'kybers/quality-rating' || name === 'kybers/salary-detect' || name === 'kybers/starters-suggest' || name === 'kybers/yml-proposer' || name === 'kybers/yml-appliquer' || name === 'kybers/kyber-delete'
      let reply = null
      let failure = null
      try {
        const params = new URLSearchParams()
        for (const k of Object.keys(a)) { if (a[k] !== null && a[k] !== undefined) params.set(k, String(a[k])) }
        const url = post === true ? kbApiBase() + '/' + route : kbApiBase() + '/' + route + (params.toString() !== '' ? '?' + params.toString() : '')
        const res = await fetch(url, post === true ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) } : { method: 'GET' })
        let json
        if ((res.headers.get('content-type') || '').indexOf('application/json') >= 0) { try { json = await res.json() } catch (e2) { json = undefined } }
        reply = { ok: res.ok === true, status: res.status, json }
      } catch (e) { failure = e }
      const outcome = kbRemoteOutcome(name, reply, failure)
      if (outcome.use === 'remote') {
        // (01/10) Sidebar badge and Teams page on the SAME count: after a write that changes the teams
        // (create / save), the store is collected again so the badge never keeps a stale snapshot.
        if (reply !== null && reply.ok === true && (name === 'kybers/create' || name === 'kybers/save' || name === 'kybers/ui-save') && outcome.value !== null && outcome.value !== undefined && outcome.value.ok !== false) {
          try { if (typeof kbStoreReload === 'function') kbStoreReload() } catch (e) { /* best-effort reload */ }
        }
        return outcome.value
      }
      if (outcome.use === 'error') return outcome.value
      if (outcome.hostHasNoRoutes === true) kbRemoteOk = false
    }
    if (name === 'kybers/load') return await kbCollect(a)
    const wf = kbWf()
    if (wf === null) return { ok: false, error: 'workspaceFiles unavailable' }
    if (name === 'kybers/art-read') {
      try {
        const text = await kbReadText(wf, String(a.path || ''), 6000)
        if (text === '') return { ok: false, error: kbt('ui.emptyfile') }
        return { ok: true, text: text }
      } catch (e) { return { ok: false, error: errText(e) } }
    }
    if (name === 'kybers/art-previews') {
      const previews = {}
      const paths = Array.isArray(a.paths) === true ? a.paths.slice(0, 14) : []
      for (const p of paths) {
        try {
          const text = await kbReadText(wf, String(p || ''), 900)
          previews[p] = { text: text, size: Math.round((text.length * 3) / 4) }
        } catch (e) { /* aperçu indisponible */ }
      }
      return { ok: true, previews: previews }
    }
    if (name === 'kybers/art-reveal') return { ok: false, error: kbt('ui.revealunavailable') }
    if (name === 'kybers/yaml' || name === 'kybers/save' || name === 'kybers/ui-save') return { ok: false, error: kbt('ui.hostwriteunavailable') }
    return { ok: false, error: kbt('ui.unknownroute') + String(name) }
  },
}

    const KIND = 'kybers-team'
const TYPE_ID = 'kybers-team-panel'

// Design system partagé — généré par scripts/build-shared-ui.mjs
// (vide pour l'instant ; le build remplit cette constante avec shared-ui.css)
const SHARED_UI_CSS = "/* ── Button — les actions (capsule h36 r18) ─────────────────────────────── */\n/* Capsule geometry from the figma Button component (1:155 instances:\n * h36, pad 14/7, gap 4, r18; the wide New Session form is r24 at h38 —\n * owners with the wide form set their own radius/width). */\n.kbm-btn{\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  border: none;\n  border-radius: 18px;\n  cursor: pointer;\n  font-size: 14px;\n  line-height: 22px;\n  color: var(--dsw-alias-label-primary);\n  background: transparent;\n  padding: 0 14px;\n}.kbm-btn:disabled{\n  cursor: not-allowed;\n  opacity: 0.4;\n}.kbm-btn-md{\n  height: 36px;\n}/* Compact height for dense rows; no dedicated figma node (Icon_container\n * 28x28 is the icon-only form) — geometry is ours. */\n.kbm-btn-sm{\n  height: 28px;\n  font-size: 12px;\n  line-height: 18px;\n  padding: 0 10px;\n  border-radius: 14px;\n}.kbm-btn-primary{\n  background: var(--dsw-alias-button-primary-fill);\n  color: var(--dsw-alias-label-primary-foreground);\n}.kbm-btn-primary:hover:not(:disabled){\n  background: var(--dsw-alias-button-primary-hover);\n}.kbm-btn-ghost:hover:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-hover);\n}.kbm-btn-ghost:active:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-active);\n}/* Dialog Cancel (figma 451:18655): bordered capsule on transparent fill. */\n.kbm-btn-outline{\n  border: 0.5px solid var(--dsw-alias-border-l3);\n  background: transparent;\n}.kbm-btn-outline:hover:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-hover);\n}.kbm-btn-toolbar{\n  background: var(--dsw-alias-button-tool-bar-fill);\n}.kbm-btn-toolbar:hover:not(:disabled){\n  background: var(--dsw-alias-button-tool-bar-hover);\n}.kbm-btn-icon{\n  display: inline-flex;\n  width: 16px;\n  height: 16px;\n  align-items: center;\n  justify-content: center;\n}\n\n/* ── Input — le champ de saisie (wrap + icône + input) ─────────────────────────────── */\n.kbm-in-wrap{\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 32px;\n  padding: 0 8px;\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-1);\n}.kbm-in-wrap:focus-within{\n  border-color: var(--dsw-alias-brand-primary);\n}.kbm-in-icon{\n  display: inline-flex;\n  width: 16px;\n  height: 16px;\n  align-items: center;\n  justify-content: center;\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-in-input{\n  flex: 1;\n  min-width: 0;\n  border: none;\n  outline: none;\n  background: transparent;\n  font-size: 14px;\n  line-height: 22px;\n  color: var(--dsw-alias-label-primary);\n}.kbm-in-input::placeholder{\n  color: var(--dsw-alias-label-dimmed);\n}\n\n/* ── Pill — les puces de filtre sélectionnables ─────────────────────────────── */\n.kbm-pill{\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  height: 24px;\n  padding: 0 8px;\n  border: none;\n  border-radius: 12px;\n  font-size: 12px;\n  line-height: 18px;\n  color: var(--dsw-alias-label-secondary);\n  background: var(--dsw-alias-bg-layer-2);\n}.kbm-pill-interactive{\n  cursor: pointer;\n}.kbm-pill-interactive:hover{\n  background: var(--dsw-alias-interactive-bg-hover);\n}.kbm-pill-active{\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-button-ghost-active-fill);\n  box-shadow: inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border);\n}\n\n/* ── Tag — les étiquettes en lecture seule (8 tons) ─────────────────────────────── */\n/* Capsule geometry is fixed: a tag reads as one size everywhere, and only its\n * palette varies. Tone colors ride background/border/color so a render site can\n * still position the tag with its own class without touching the palette. */\n.kbm-tag{\n  display: inline-flex;\n  align-items: center;\n  border-radius: 999px;\n  corner-shape: round;\n  padding: 1px 8px;\n  font-size: 11px;\n  line-height: 17px;\n  font-weight: 500;\n  white-space: nowrap;\n}.kbm-tag[data-tone='outline']{\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-tag[data-tone='solid']{\n  background: var(--dsw-alias-label-primary);\n  color: var(--dsw-alias-bg-layer-3);\n}.kbm-tag[data-tone='neutral']{\n  background: var(--dsw-alias-bg-module-platform);\n  color: var(--dsw-alias-label-secondary);\n}.kbm-tag[data-tone='quiet']{\n  color: var(--dsw-alias-label-tertiary);\n}/* Status tones tint their own color for the fill, so a palette change moves\n * fill and text together and neither needs a second token. The tint is 10%,\n * except `warning`, which keeps the 12% the plugin inventory's conditional\n * tag shipped with — matching it is what makes this a pure consolidation. */\n.kbm-tag[data-tone='success']{\n  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);\n  color: var(--dsw-alias-state-success-primary);\n}.kbm-tag[data-tone='info']{\n  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);\n  color: var(--dsw-alias-state-business-primary);\n}.kbm-tag[data-tone='warning']{\n  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent);\n  color: var(--dsw-alias-state-warn-primary);\n}.kbm-tag[data-tone='danger']{\n  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);\n  color: var(--dsw-alias-state-error-primary);\n}\n\n/* ── StateDot — les pastilles d'état (done/warning/error/idle) ─────────────────────────────── */\n/* Solid states keep the 10px layout slot but paint one 6px currentColor core. */\n.kbm-dot{\n  position: relative;\n  display: inline-block;\n  flex: none;\n}.kbm-dot::after{\n  content: '';\n  position: absolute;\n  inset: 20%;\n  border-radius: 50%;\n  corner-shape: round;\n  background: currentColor;\n}.kbm-dot[data-state='done']{\n  color: var(--dsw-alias-state-success-primary);\n}.kbm-dot[data-state='warning']{\n  color: var(--dsw-alias-state-warn-primary);\n}.kbm-dot[data-state='error']{\n  color: var(--dsw-alias-state-error-primary);\n}/* Idle is the absence of activity and uses the theme's neutral state step. */\n.kbm-dot[data-state='idle']{\n  color: var(--dsw-alias-state-idle-primary);\n}/* Ongoing is the sole non-dot state: a quiet full ring sits behind a centered\n * breathing arc while the complete glyph rotates continuously. Both animations\n * share one 1.5s period so pinning their start times aligns them together. */\n.kbm-dot-spinner{\n  flex: none;\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-dot-spinnerMotion{\n  transform-origin: center;\n  animation: kbm-dsh-state-dot-spin 1.5s linear infinite;\n}.kbm-dot-spinnerTrack,\n.kbm-dot-spinnerArc{\n  fill: none;\n  stroke: currentColor;\n  stroke-width: 2;\n  stroke-linecap: round;\n}.kbm-dot-spinnerTrack{\n  opacity: 0.25;\n}.kbm-dot-spinnerArc{\n  stroke-dasharray: 12 150;\n  animation: kbm-dsh-state-dot-dash 1.5s ease-in-out infinite;\n}\n\n@keyframes kbm-dsh-state-dot-spin {\n  to { transform: rotate(360deg); }\n}\n\n@keyframes kbm-dsh-state-dot-dash {\n  0% {\n    stroke-dasharray: 12 150;\n    stroke-dashoffset: 0;\n  }\n\n  50% {\n    stroke-dasharray: 24 150;\n    stroke-dashoffset: -6;\n  }\n\n  100% {\n    stroke-dasharray: 12 150;\n    stroke-dashoffset: 0;\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .spinnerMotion,\n  .spinnerArc {\n    animation: none;\n  }\n\n  .spinnerArc {\n    stroke-dasharray: 18 150;\n    stroke-dashoffset: -3;\n  }\n}\n\n.step { display: inline-flex; flex: none; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 50%; corner-shape: round; border: 1.5px solid var(--dsw-alias-label-tertiary); color: var(--dsw-alias-label-primary-foreground); }\n.step[data-state='done'] { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-state-success-primary); }\n.step[data-state='error'] { border-color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-state-error-primary); }\n.step[data-state='warning'] { border-color: var(--dsw-alias-state-warn-primary); }\n\n/* ── Switch — les bascules ─────────────────────────────── */\n/* The on/off appearance keys off aria-checked rather than a parallel class, so\n * the visual state cannot disagree with the state assistive technology reads.\n *\n * The track is a capsule: its radius is half its height, so the corners consume\n * the whole side and the global superellipse would square the ends off against\n * the round thumb inside it. `corner-shape: round` opts the track out, the way\n * every full-round radius does. The corner-shape spec does not catch this one —\n * it recognizes 50%, 100%, and radii at or above 99px, not a radius that is\n * full-round only relative to its own box. */\n.kbm-sw{\n  box-sizing: border-box;\n  position: relative;\n  flex: 0 0 auto;\n  width: 36px;\n  height: 20px;\n  padding: 2px;\n  border: 0;\n  border-radius: 10px;\n  corner-shape: round;\n  background: var(--dsw-alias-border-l3);\n  cursor: pointer;\n}.kbm-sw[aria-checked='true']{\n  background: var(--dsw-alias-brand-primary);\n}.kbm-sw:disabled{\n  cursor: default;\n  opacity: 0.5;\n}.kbm-sw:focus-visible{\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 2px;\n}.kbm-sw-thumb{\n  display: block;\n  width: 16px;\n  height: 16px;\n  border-radius: 50%;\n  corner-shape: round;\n  background: var(--dsw-alias-label-primary-foreground);\n  transition: transform 120ms ease;\n}.kbm-sw[aria-checked='true'] .kbm-sw-thumb{\n  transform: translateX(16px);\n}\n\n/* ── Checkbox — les cases à cocher ─────────────────────────────── */\n.kbm-ck{\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  font-size: 14px;\n  line-height: 20px;\n  color: var(--dsw-alias-label-primary);\n  cursor: pointer;\n}.kbm-ck input{\n  flex: 0 0 auto;\n  width: 16px;\n  height: 16px;\n  margin: 0;\n  accent-color: var(--dsw-alias-brand-primary);\n  cursor: inherit;\n}.kbm-ck input:focus-visible{\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 2px;\n}.kbm-ck:has(input:disabled){\n  cursor: default;\n  opacity: 0.5;\n}\n\n/* ── Menu — les menus déroulants ─────────────────────────────── */\n.kbm-menu-root{\n  position: relative;\n  display: inline-flex;\n}/* Compact translucent dropdown card shared by feature menus. */\n.kbm-menu-list,\n.kbm-menu-submenu{\n  /* min-widths below are the design's outer card widths — include the pad. */\n  box-sizing: border-box;\n  padding: 3px;\n  display: flex;\n  flex-direction: column;\n  gap: 0;\n  border: 0;\n  border-radius: 16px;\n  background: var(--dsw-specific-menu);\n  backdrop-filter: var(--dsw-menu-backdrop-filter);\n  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);\n  box-shadow: var(--dsw-elevation-prominent);\n  /* Elevated surface: the scrollbar thumb takes the l2 elevation tokens. The\n     declaration sits on the card rather than on `.scrollable .viewport`\n     because the elevation is a property of this surface, and the custom\n     properties inherit down to whichever descendant actually scrolls (see\n     ui-theme styles/scrollbar.css for the rebinding contract). */\n  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);\n  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);\n}/* Primary cards grow with their content between compact and readable bounds. */\n.kbm-menu-list{\n  position: absolute;\n  top: calc(100% + 4px);\n  left: 0;\n  z-index: 100;\n  min-width: 144px;\n  max-width: 360px;\n}/* Portal mode: fixed in the viewport, coordinates supplied inline from the\n * anchor rect (side/align resolved in JS, the in-place offset rules above\n * don't apply). Portaled lists must layer above modal overlays (z 1000) —\n * an anchor inside a dialog still expects its menu on top. */\n.kbm-menu-portal{\n  position: fixed;\n  top: auto;\n  left: auto;\n  z-index: 1100;\n}/* Open above the anchor (empty-state workspace chip: figma 122:9481). */\n.kbm-menu-sideTop{\n  top: auto;\n  bottom: calc(100% + 4px);\n}.kbm-menu-alignEnd{\n  left: auto;\n  right: 0;\n}/* Viewport fit: the card stops 12px short of the viewport's top/bottom edges\n * (the portal MARGIN in Menu.tsx; the top side widens to the frame's published\n * top clearance, the macOS window strip) and taller content scrolls inside\n * .viewport, so a pinned .footer stays visible. Menus with submenu rows skip\n * this class — the overflow clip would crop the side card, so they rely on\n * staying short. */\n.kbm-menu-scrollable{\n  max-height: calc(100vh - 12px - max(12px, var(--dsh-frame-top-clearance, 12px)));\n}.kbm-menu-viewport{\n  display: flex;\n  flex-direction: column;\n  min-height: 0;\n}.kbm-menu-scrollable .kbm-menu-viewport{\n  overflow-y: auto;\n}/* Pinned rows below the scroll region; l2 hairline (l1 is near-invisible on\n * the menu surface) mirrors the .separator spacing. */\n.kbm-menu-footer{\n  flex: none;\n  display: flex;\n  flex-direction: column;\n  margin-top: 3px;\n  padding-top: 3px;\n  border-top: 0.5px solid var(--dsw-alias-border-l2);\n}.kbm-menu-itemWrap{\n  position: relative;\n}/* Menu cell: compact text, icon, and selection spacing. */\n.kbm-menu-item{\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  width: 100%;\n  min-height: 34px;\n  padding: 6px 8px;\n  border: none;\n  border-radius: 8px;\n  background: transparent;\n  cursor: pointer;\n  font-size: 13px;\n  line-height: 20px;\n  color: var(--dsw-alias-label-primary);\n  text-align: left;\n}.kbm-menu-item:hover:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-hover);\n}/* Arrow navigation moves real focus, so the row the keyboard is on carries the\n   same fill the pointer gets: the fill is the row's focus indication, and the\n   browser's default ring would double it. */\n.kbm-menu-item:focus-visible:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-hover);\n  outline: none;\n}.kbm-menu-denseList .kbm-menu-item{\n  min-height: 30px;\n  padding-block: 4px;\n}.kbm-menu-denseList .kbm-menu-label{\n  padding-block: 3px;\n}.kbm-menu-list.kbm-menu-compactList,\n.kbm-menu-submenu.kbm-menu-compactList{\n  min-width: 156px;\n  padding: 2px;\n  border-radius: 7px;\n}.kbm-menu-compactList .kbm-menu-item{\n  min-height: 24px;\n  gap: 5px;\n  padding: 2px 6px;\n  border-radius: 5px;\n  font-size: 11px;\n  line-height: 17px;\n}.kbm-menu-compactList .kbm-menu-itemIcon{\n  width: 12px;\n  height: 12px;\n}.kbm-menu-compactList .kbm-menu-separator{\n  margin: 2px;\n}.kbm-menu-compactList .kbm-menu-label{\n  padding: 3px 6px;\n  font-size: 10px;\n  line-height: 15px;\n}.kbm-menu-item:disabled{\n  opacity: 0.4;\n  cursor: not-allowed;\n}.kbm-menu-itemIcon{\n  display: inline-flex;\n  flex: none;\n  width: 14px;\n  height: 14px;\n  align-items: center;\n  justify-content: center;\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-menu-itemIcon svg,\n.kbm-menu-check{\n  width: 14px;\n  height: 14px;\n}.kbm-menu-compactList .kbm-menu-itemIcon svg,\n.kbm-menu-compactList .kbm-menu-check{\n  width: 12px;\n  height: 12px;\n}.kbm-menu-itemLabel{\n  flex: 1;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}.kbm-menu-check{\n  flex: none;\n  color: var(--dsw-alias-label-primary);\n}/* Selected cell keeps the plain fill (marker is the trailing check); the\n * class remains as a hook for owner-side emphasis. */\n.kbm-menu-selected{\n  background: transparent;\n}/* Fill-mode selection: the row holds the hover fill instead of a check. */\n.kbm-menu-selectedFill{\n  background: var(--dsw-alias-interactive-bg-hover);\n}/* Destructive row: error text/icon, danger hover fill. */\n.kbm-menu-danger{\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-menu-danger .kbm-menu-itemIcon{\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-menu-danger:hover:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-hover-danger);\n}.kbm-menu-danger:focus-visible:not(:disabled){\n  background: var(--dsw-alias-interactive-bg-hover-danger);\n  outline: none;\n}/* Heading row: non-interactive small grey text, padding aligned with items. */\n.kbm-menu-label{\n  padding: 6px 8px;\n  font-size: 11px;\n  line-height: 15px;\n  color: var(--dsw-alias-label-tertiary);\n}/* Separator cell (figma 122:9481): py 4 / px 2 around the hairline. l2, not\n * l1, for the same reason as .footer: l1 is near-invisible on this surface. */\n.kbm-menu-separator{\n  height: 0.5px;\n  margin: 3px 2px;\n  background: var(--dsw-alias-border-l2);\n}/* A data separator directly followed by a row that starts a group draws one\n * line, not two; a group start on the list's first row draws none. */\n.kbm-menu-separator + .kbm-menu-separator,\n.kbm-menu-separator + .kbm-menu-itemWrap > .kbm-menu-separator:first-child,\n.kbm-menu-itemWrap:first-child > .kbm-menu-separator:first-child{\n  display: none;\n}/* Nested card to the right of the parent row.\n * Bottom-aligned with the parent menu card (grows upward): itemWrap sits in\n * .list's 3px pad, so bottom: -3px matches the list's outer bottom edge.\n * Horizontal: list pad (3px) + 6px card gap = 9px past itemWrap.\n * ::before bridges the full gap so the pointer can cross without mouseLeave. */\n.kbm-menu-submenu{\n  position: absolute;\n  top: auto;\n  bottom: -3px;\n  left: calc(100% + 9px);\n  z-index: 101;\n  min-width: 163px;\n}.kbm-menu-submenu::before{\n  content: '';\n  position: absolute;\n  top: 0;\n  bottom: 0;\n  left: -9px;\n  width: 9px;\n}\n\n/* ── Modal — la surface de détail ─────────────────────────────── */\n/* Full-viewport layer (figma Mask + Dialog 451:18655): mask + centered card.\n   24px of air on every side; the top/bottom widen to the frame's published\n   top clearance (the macOS window strip) so a tall card stays clear of it.\n   Cards size against this padding box: consumers cap growth with\n   `max-height: 100%`, never their own viewport calc. */\n.kbm-mdl-root{\n  position: fixed;\n  inset: 0;\n  z-index: 1000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: max(24px, var(--dsh-frame-top-clearance, 24px)) 24px;\n}/* User/spec mask: rgba(0,0,0,0.24) + blur(2px) via --dsw-alias-bg-mask-1 /\n   --dsw-mask-blur (light); dark theme raises mask opacity. */\n.kbm-mdl-mask{\n  position: absolute;\n  inset: 0;\n  background: var(--dsw-alias-bg-mask-1);\n  backdrop-filter: var(--dsw-mask-blur);\n}/* Dialog card: r24, elevation-prominent, layer-2 fill, pb 24. */\n.kbm-mdl-dialog{\n  position: relative;\n  z-index: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 20px;\n  width: min(380px, 100%);\n  padding: 0 0 24px;\n  overflow: hidden;\n  border: 0;\n  border-radius: 24px;\n  background: var(--dsw-alias-bg-layer-2);\n  box-shadow: var(--dsw-elevation-prominent);\n}.kbm-mdl-content{\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n}/* Header row (figma Title row): pad l24/t22/r14/b12, SPACE_BETWEEN —\n * title left, close button right. */\n.kbm-mdl-header{\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 22px 14px 12px 24px;\n}.kbm-mdl-title{\n  margin: 0;\n  font-size: 16px;\n  line-height: 24px;\n  font-weight: 500; /* figma wt510, rendered 500 */\n  color: var(--dsw-alias-label-primary);\n}.kbm-mdl-close{\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 28px;\n  height: 28px;\n  border: none;\n  border-radius: 8px;\n  background: transparent;\n  cursor: pointer;\n  color: var(--dsw-alias-label-secondary);\n}.kbm-mdl-close:hover{\n  background: var(--dsw-alias-interactive-bg-hover);\n}/* Description and body share the 332px content column (24px side pads). */\n.kbm-mdl-description{\n  margin: 0;\n  padding: 0 24px;\n  font-size: 14px;\n  line-height: 22px;\n  font-weight: 400;\n  color: var(--dsw-alias-label-primary);\n}.kbm-mdl-body{\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  margin-top: 20px;\n  padding: 0 24px;\n}.kbm-mdl-footer{\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 8px;\n  padding: 0 24px;\n}\n\n/* ── Tooltip — les bulles d'aide ─────────────────────────────── */\n.kbm-tip-bubble{\n  position: fixed;\n  z-index: 100;\n  /* Fixed-position shrink-to-fit measures only the space from `left` to the\n     viewport edge, so anchors near the right edge would wrap early;\n     max-content sizes by the label alone, capped at half the viewport. */\n  width: max-content;\n  max-width: 50vw;\n  padding: 3px 7px;\n  border-radius: 8px;\n  background: var(--dsw-alias-tooltip-bg);\n  color: var(--dsw-static-neutral-bluish-00);\n  font-size: 13px;\n  line-height: 20px;\n  white-space: pre-line;\n  /* Unbreakable tokens (URLs, paths) must not push past max-width. */\n  overflow-wrap: break-word;\n  pointer-events: none;\n  animation: kbm-tooltip-in 150ms var(--ds-ease-in-out);\n}.kbm-tip-bubble[data-portal]{ z-index: 1100; }.kbm-tip-bubble[data-side='right']{\n  transform: translateY(-50%);\n}.kbm-tip-bubble[data-side='bottom']{\n  transform: translateX(-50%);\n}.kbm-tip-bubble[data-side='top']{\n  transform: translate(-50%, -100%);\n}/* End alignment: `left` carries the anchor's right edge, so the bubble sits\n   fully left of it instead of centering. */\n.kbm-tip-bubble[data-side='bottom'][data-align='end']{\n  transform: translateX(-100%);\n}.kbm-tip-bubble[data-side='top'][data-align='end']{\n  transform: translate(-100%, -100%);\n}\n\n@keyframes kbm-tooltip-in {\n  from { opacity: 0; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .bubble {\n    animation: none;\n  }\n}\n\n/* ── DisclosureRow — la ligne dépliable ─────────────────────────────── */\n/* Shared disclosure header: [16px leading] gap 6 [title 13/24] at the default\n   size. The Settings font-size preference moves the row through the\n   body-published axis: title size follows the secondary tier\n   (--dsh-content-font-size-secondary: one step under the body — setting −1 at\n   ≤14, setting −2 above), and the row height, leading box, and glyph edge\n   shift by the body px delta so the icon keeps its optical share of the\n   line. */\n\n.kbm-dr-root{\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  min-width: 0;\n}.kbm-dr-row{\n  position: relative;\n  overflow: hidden;\n  display: flex;\n  align-items: center;\n  height: calc(24px + var(--dsh-content-font-delta, 0px));\n  min-width: 0;\n}.kbm-dr-row[data-expandable]{\n  cursor: pointer;\n}.kbm-dr-leading{\n  position: relative;\n  flex: none;\n  width: calc(16px + var(--dsh-content-font-delta, 0px));\n  height: calc(16px + var(--dsh-content-font-delta, 0px));\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  margin-right: 6px;\n  padding: 0;\n  border: none;\n  background: none;\n  color: var(--dsw-alias-label-tertiary);\n}/* Flow-row glyphs render at 14px inside the 16px box; the CSS edge overrides\n   each svg's own width/height attributes so every registered icon scales\n   without a per-callsite size prop. StateDot (its svg carries data-state)\n   stays at its fixed figma size — it is a status mark, not text furniture. */\n.kbm-dr-leading svg:not([data-state]){\n  width: calc(14px + var(--dsh-content-font-delta, 0px));\n  height: calc(14px + var(--dsh-content-font-delta, 0px));\n}button.kbm-dr-leading{\n  cursor: pointer;\n}.kbm-dr-iconIdle{\n  display: inline-flex;\n  opacity: 1;\n  transition: opacity 100ms ease;\n}.kbm-dr-chevronHover{\n  position: absolute;\n  inset: 0;\n  margin: auto;\n  opacity: 0;\n  transition: opacity 100ms ease;\n}.kbm-dr-row:hover .kbm-dr-iconIdle{\n  opacity: 0;\n}.kbm-dr-row:hover .kbm-dr-chevronHover{\n  opacity: 1;\n}.kbm-dr-title{\n  flex: none;\n  font-size: var(--dsh-content-font-size-secondary, 13px);\n  line-height: calc(24px + var(--dsh-content-font-delta, 0px));\n  color: var(--dsw-alias-label-secondary);\n}\n\n/* ── FileTypeIcon — les icônes de type de fichier ─────────────────────────────── */\n.kbm-fti{\n  /* The design platform has no violet token matching the supplied image/video artwork. */\n  --dsh-file-type-violet: rgb(139, 118, 246);\n\n  color: var(--dsh-file-type-icon-color, var(--dsh-file-type-default-color));\n}.kbm-fti-code{\n  --dsh-file-type-default-color: var(--dsw-static-deepseek-500);\n}.kbm-fti-excel{\n  --dsh-file-type-default-color: var(--dsw-static-green-500);\n}.kbm-fti-folder{\n  --dsh-file-type-default-color: var(--dsw-static-amber-400);\n}.kbm-fti-html{\n  --dsh-file-type-default-color: var(--dsw-static-deepseek-500);\n}.kbm-fti-image{\n  --dsh-file-type-default-color: var(--dsh-file-type-violet);\n}.kbm-fti-markdown{\n  --dsh-file-type-default-color: var(--dsw-static-deepseek-500);\n}.kbm-fti-other{\n  --dsh-file-type-default-color: var(--dsw-static-neutral-bluish-300);\n}.kbm-fti-pdf{\n  --dsh-file-type-default-color: var(--dsw-static-red-600);\n}.kbm-fti-ppt{\n  --dsh-file-type-default-color: var(--dsw-static-amber-500);\n}.kbm-fti-video{\n  --dsh-file-type-default-color: var(--dsh-file-type-violet);\n}.kbm-fti-word{\n  --dsh-file-type-default-color: var(--dsw-static-deepseek-450);\n}\n\n/* ── SegmentedControl — le contrôle segmenté ─────────────────────────────── */\n/* The track is the same translucent fill the hover state uses, so it reads as\n * a place rather than a second button; the one raised part is the indicator,\n * a white pill that slides under the selected segment. Its stroke rides inside\n * the soft elevation shadow (border: 0), the way every elevated surface draws\n * its edge, so the elevation gate keeps it off the alias-border set.\n *\n * Segments are equal-width grid tracks sized to the widest label, which is\n * what lets one indicator be placed arithmetically: the tablist carries the\n * segment count and the selected index as custom properties, and the indicator\n * derives its width and offset from them instead of measuring the DOM. */\n.kbm-rseg{\n  position: relative;\n  display: inline-grid;\n  grid-auto-flow: column;\n  grid-auto-columns: 1fr;\n  gap: 2px;\n  padding: 3px;\n  border-radius: 9px;\n  background: var(--dsw-alias-interactive-bg-hover);\n}.kbm-seg-indicator{\n  position: absolute;\n  top: 3px;\n  left: 3px;\n  width: calc((100% - 6px - 2px * (var(--dsh-segment-count) - 1)) / var(--dsh-segment-count));\n  height: calc(100% - 6px);\n  border: 0;\n  border-radius: 7px;\n  background: var(--dsw-alias-bg-layer-1);\n  box-shadow: var(--dsw-elevation-soft);\n  transform: translateX(calc(var(--dsh-segment-index) * (100% + 2px)));\n  transition: transform 160ms ease;\n  pointer-events: none;\n}.kbm-seg-tab{\n  box-sizing: border-box;\n  position: relative;\n  z-index: 1;\n  height: 28px;\n  padding: 0 16px;\n  border: 0;\n  border-radius: 7px;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-size: 13px;\n  line-height: 20px;\n  font-weight: 500;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: color 120ms ease;\n}.kbm-seg-tab:hover:not(:disabled),\n.kbm-seg-tab[aria-selected='true']{\n  color: var(--dsw-alias-label-primary);\n}.kbm-seg-tab:disabled{\n  cursor: default;\n  opacity: 0.4;\n}.kbm-seg-tab:focus-visible{\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: -2px;\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .indicator,\n  .tab {\n    transition: none;\n  }\n}\n\n/* ── SegmentedTabs — les onglets segmentés ─────────────────────────────── */\n.kbm-segtabs{\n  position: relative;\n  display: grid;\n  padding: 4px;\n  border-radius: 12px;\n  background: var(--dsw-alias-bg-module-platform);\n}.kbm-segtabs-indicator{\n  position: absolute;\n  inset: 4px auto 4px 4px;\n  box-sizing: border-box;\n  border: 0.5px solid var(--dsw-alias-border-l3);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-3);\n  transition: transform 180ms ease;\n  pointer-events: none;\n}.kbm-segtabs-tab{\n  position: relative;\n  justify-content: center;\n  height: 34px;\n  padding: 0 12px;\n  border-radius: 8px;\n  font-size: 14px;\n  line-height: 20px;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  transition: color 180ms ease;\n}.kbm-segtabs-tab:hover,\n.kbm-segtabs-tab[aria-selected='true']{\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n}.kbm-segtabs-tab[aria-selected='true']{\n  font-weight: 600;\n}.kbm-segtabs-tab:focus-visible{\n  outline: none;\n  text-decoration: underline;\n  text-decoration-thickness: 1px;\n  text-underline-offset: 4px;\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .indicator,\n  .tab {\n    transition: none;\n  }\n}\n\n/* ── Toast — les notifications toast ─────────────────────────────── */\n/* The fade delay comes from the component as `--dsh-toast-hold`, so one value\n   drives both the unmount timer and this animation; the fallback matches the\n   component's own default. The fade DURATION still has to agree with FADE_MS\n   in Toast.tsx, which no owner varies. */\n\n.kbm-toast{\n  position: fixed;\n  top: 40px;\n  left: 50%;\n  /* Above the 1000 the image lightbox backdrop uses: a failure reported while\n     a preview is open must stay readable. */\n  z-index: 1100;\n  /* Announcements never intercept clicks. */\n  pointer-events: none;\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  /* Fixed boxes with `left` set shrink-to-fit against the space RIGHT of\n     `left` (the -50% translate happens after sizing), so an anchored banner\n     near the window edge would wrap early. max-content sizes the box from\n     its text alone, capped by the max-width below. */\n  width: max-content;\n  max-width: min(640px, calc(100vw - 48px));\n  padding: 12px 16px;\n  border-radius: 14px;\n  /* The design platform's toast surface is dark in BOTH themes (bluish-800\n     light / bluish-750 dark), so the label and the action text below stay\n     fixed instead of flipping with the theme. */\n  background: var(--dsw-alias-toast-bg);\n  color: var(--dsw-static-neutral-bluish-00);\n  font-size: 14px;\n  line-height: 22px;\n  box-shadow: var(--dsw-shadow-lv3);\n  transform: translateX(-50%);\n  animation:\n    kbm-dsh-toast-in 160ms ease-out,\n    kbm-dsh-toast-fade 1000ms ease var(--dsh-toast-hold, 3000ms) forwards;\n}.kbm-toast-icon{\n  display: grid;\n  place-items: center;\n  flex: none;\n  color: var(--dsw-alias-state-warn-label);\n}.kbm-toast-icon.kbm-toast-success{\n  color: var(--dsw-alias-state-success-primary);\n}.kbm-toast-text{\n  min-width: 0;\n}.kbm-toast-action{\n  display: inline;\n  padding: 0;\n  border: 0;\n  background: none;\n  /* deepseek-400, brightened at the designer's request, reads as the action\n     against the always-dark toast surface without an underline. */\n  color: var(--dsw-static-deepseek-400);\n  font: inherit;\n  cursor: pointer;\n  /* Breathing room where the action text meets the surrounding copy. */\n  margin-inline: 3px;\n  /* The banner surface stays click-through (`pointer-events: none` above);\n     only its action text takes the pointer. */\n  pointer-events: auto;\n}.kbm-toast-action:hover{\n  opacity: 0.8;\n}\n\n@keyframes kbm-dsh-toast-in {\n  from {\n    opacity: 0;\n    transform: translate(-50%, -6px);\n  }\n\n  to {\n    opacity: 1;\n    transform: translate(-50%, 0);\n  }\n}\n\n@keyframes kbm-dsh-toast-fade {\n  to {\n    opacity: 0;\n    visibility: hidden;\n  }\n}\n\n/* Reduced motion drops the slide-in; the delayed fade (an opacity change,\n   not movement) still ends the banner before the timed unmount. */\n@media (prefers-reduced-motion: reduce) {\n  .toast {\n    animation: dsh-toast-fade 1000ms ease var(--dsh-toast-hold, 3000ms) forwards;\n  }\n}\n\n/* ── OnboardingSurface — la surface d'onboarding ─────────────────────────────── */\n/* First-run stage: keep the product top bar visible, then let onboarding own\n   the complete workspace instead of presenting another settings modal. */\n.kbm-onb-onboardingOverlay{\n  position: fixed;\n  inset: 0;\n  z-index: 1100;\n}/* Mask */\n.kbm-onb-onboardingMask{\n  position: absolute;\n  left: 0px;\n  right: 0px;\n  top: 80px;\n  bottom: 0px;\n  background: rgba(0, 0, 0, 0.24);\n  backdrop-filter: var(--dsw-mask-blur);\n}.kbm-onb-onboardingStage{\n  position: absolute;\n  z-index: 1;\n  inset: 0;\n  display: flex;\n  justify-content: center;\n  overflow: hidden;\n  background: var(--dsw-alias-bg-layer-1);\n}\n\n/* ── HoverCard — la carte au survol ─────────────────────────────── */\n/* Block, not inline-flex: consumers wrap full-width list rows and an\n * inline wrapper would shrink them; the card still measures this rect. */\n.kbm-hov-root{\n  position: relative;\n  display: block;\n}/* Preview card (figma session hover card): 244 wide, r12, pad 12/16, the\n * menu card's elevation. Surface is #2C2C2E in both themes (figma value,\n * light/dark identical), so a component-level variable, not a theme token.\n * Hit-testable on purpose: resting the pointer on the card holds it open\n * (HoverCard's grace close), which a `pointer-events: none` card cannot do. */\n.kbm-hov{\n  --dsw-hovercard-bg: #2C2C2E;\n  position: fixed;\n  z-index: 100;\n  box-sizing: border-box;\n  width: 244px;\n  padding: 12px 16px;\n  border-radius: 12px;\n  background: var(--dsw-hovercard-bg);\n  box-shadow: var(--dsw-shadow-lv3);\n}.kbm-hov-copyable{\n  cursor: pointer;\n}.kbm-hov-copyable:focus-visible{\n  outline: 2px solid var(--dsw-alias-state-business-primary);\n  outline-offset: 2px;\n}.kbm-hov-feedback{\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}.kbm-hov-copied{\n  color: #FFFFFF;\n  font-size: 14px;\n  line-height: 20px;\n  text-align: center;\n}.kbm-hov-status{\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  overflow: hidden;\n  clip: rect(0 0 0 0);\n  white-space: nowrap;\n}.kbm-hov-preview{\n  display: flex;\n  flex-direction: column;\n  padding: 0;\n  overflow: hidden;\n  border: 0;\n  border-radius: 12px;\n  background: var(--dsw-alias-bg-layer-1);\n  color: var(--dsw-alias-label-primary);\n  box-shadow: var(--dsw-elevation-panel);\n  opacity: 1;\n  transition: opacity var(--dsh-hover-preview-fade) linear;\n}\n\n@starting-style {\n  .preview { opacity: 0; }\n}\n\n.preview[data-closing] {\n  opacity: 0;\n  pointer-events: none;\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .preview { transition: none; }\n}\n\n/* ── RiskConfirmation — la confirmation de risque ─────────────────────────────── */\n.kbm-risk-confirmation{\n  width: min(440px, 100%);\n  max-height: 100%;\n  overflow: hidden;\n}.kbm-risk-confirmationContent{\n  min-height: 0;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n}\n\n@supports (height: 100dvh) {\n  .confirmation {\n    max-height: calc(100dvh - 48px);\n  }\n}\n\n.warning {\n  display: flex;\n  align-items: flex-start;\n  gap: 10px;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.warning p {\n  margin: 0;\n}\n\n.warningIcon {\n  flex: none;\n  margin-top: 2px;\n  color: var(--dsw-alias-state-error-primary);\n}\n\n.acknowledgement {\n  display: flex;\n  align-items: flex-start;\n  gap: 10px;\n  margin-top: 20px;\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  line-height: 22px;\n  cursor: pointer;\n}\n\n.acknowledgement input {\n  flex: none;\n  width: 16px;\n  height: 16px;\n  margin: 3px 0 0;\n  accent-color: var(--dsw-alias-button-primary-fill);\n  cursor: pointer;\n}\n\n.acknowledgement input:focus-visible {\n  outline: 2px solid var(--dsw-alias-border-l4);\n  outline-offset: 2px;\n}\n\n.acknowledgement input:disabled {\n  cursor: default;\n}\n\n.modalAction {\n  min-width: 72px;\n}\n\n.confirmAction {\n  min-width: 136px;\n}\n\n/* ── SearchBlock — le bloc de recherche ─────────────────────────────── */\n.kbm-search{\n  --dsl-search-radius: 12px;\n  --dsl-search-line-height: 22px;\n\n  position: relative;\n  margin: 16px 0;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-markdown-code-block);\n  border-radius: var(--dsl-search-radius);\n}.kbm-search-header{\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  padding: 9px 14px;\n  background: var(--dsw-alias-markdown-code-block-banner);\n  border-top-left-radius: var(--dsl-search-radius);\n  border-top-right-radius: var(--dsl-search-radius);\n}.kbm-search-summary{\n  flex: 1;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font: var(--dsw-font-xs-13);\n  color: var(--dsw-alias-label-secondary);\n}.kbm-search-copyButton{\n  flex: none;\n  background-color: transparent;\n  border: none;\n  padding: 0;\n  margin: 0;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n  font: var(--dsw-font-xs-13);\n}.kbm-search-body{\n  padding: 8px 14px 12px 0;\n  font: var(--dsw-font-markdown-code-block);\n  overflow-x: auto;\n  overflow-y: hidden;\n}/* No wrapping: a match line or a path keeps its content on one row and scrolls\n   sideways instead of folding. */\n.kbm-search-line{\n  min-height: var(--dsl-search-line-height);\n  padding-left: 14px;\n  white-space: pre;\n}/* The 1-based line number ahead of a grep match line, dimmed so the match text\n   stays the salient content. */\n.kbm-search-lineNumber{\n  color: var(--dsw-alias-label-tertiary);\n}/* A file group's header: a bold path label plus its match count, the whole row\n   the collapse control. */\n.kbm-search-fileHeader{\n  display: flex;\n  align-items: baseline;\n  gap: 8px;\n  width: 100%;\n  min-height: var(--dsl-search-line-height);\n  padding: 0 14px;\n  border: none;\n  background-color: transparent;\n  cursor: pointer;\n  font: inherit;\n  text-align: left;\n}.kbm-search-filePath{\n  min-width: 0;\n  font-weight: 600;\n  color: var(--dsw-alias-label-primary);\n  white-space: pre;\n}.kbm-search-fileCount{\n  flex: none;\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-search-expand{\n  display: block;\n  width: 100%;\n  padding: 0 14px;\n  border: none;\n  background-color: transparent;\n  color: var(--dsw-alias-label-tertiary);\n  cursor: pointer;\n  font: inherit;\n  text-align: left;\n}.kbm-search-expand:hover{\n  color: var(--dsw-alias-label-secondary);\n}.kbm-search-empty{\n  padding: 12px 14px;\n  font: var(--dsw-font-markdown-code-block);\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* ── ReadBlock — le bloc de lecture ─────────────────────────────── */\n.kbm-read{\n  --dsl-read-radius: 12px;\n  --dsl-read-line-height: 22px;\n  /* Fixed-width gutter column for the line numbers, so the content edge stays\n     put down the whole window regardless of how wide the numbers grow. */\n  --dsl-read-gutter: 48px;\n\n  position: relative;\n  margin: 16px 0;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-markdown-code-block);\n  border-radius: var(--dsl-read-radius);\n}.kbm-read-banner{\n  display: flex;\n  justify-content: space-between;\n  align-items: center;\n  gap: 12px;\n  padding: 9px 14px;\n  background: var(--dsw-alias-markdown-code-block-banner);\n  border-top-left-radius: var(--dsl-read-radius);\n  border-top-right-radius: var(--dsl-read-radius);\n}.kbm-read-label{\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  color: var(--dsw-alias-label-primary);\n  font-family: var(--ds-font-family-code);\n  font-size: 12px;\n  line-height: 18px;\n}.kbm-read-action{\n  display: flex;\n  align-items: center;\n  flex-shrink: 0;\n  gap: 12px;\n}.kbm-read-count{\n  color: var(--dsw-alias-label-tertiary);\n  font: var(--dsw-font-xs-13);\n}.kbm-read-lang{\n  color: var(--dsw-alias-label-tertiary);\n  font-family: var(--ds-font-family-code);\n  font-size: 12px;\n  line-height: 18px;\n}.kbm-read-copyButton{\n  background-color: transparent;\n  border: none;\n  padding: 0;\n  margin: 0;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n  font: var(--dsw-font-xs-13);\n}.kbm-read-body{\n  padding: 12px 0;\n  font: var(--dsw-font-markdown-code-block);\n  overflow-x: auto;\n  overflow-y: hidden;\n}/* One row per file line: a fixed gutter column, then the content. No wrapping —\n   a source line's leading whitespace is meaningful and scrolls sideways. */\n.kbm-read-line{\n  display: flex;\n  min-height: var(--dsl-read-line-height);\n  line-height: var(--dsl-read-line-height);\n  white-space: pre;\n}.kbm-read-gutter{\n  flex: none;\n  width: var(--dsl-read-gutter);\n  padding-right: 14px;\n  text-align: right;\n  color: var(--dsw-alias-label-tertiary);\n  /* The gutter is chrome, not content: keep it out of a text selection so a\n     copy of the visible rows carries the source, not the line numbers. */\n  user-select: none;\n}.kbm-read-content{\n  color: var(--dsw-alias-label-primary);\n}.kbm-read-expand{\n  display: block;\n  width: 100%;\n  padding: 0 0 0 var(--dsl-read-gutter);\n  border: none;\n  background-color: transparent;\n  color: var(--dsw-alias-label-tertiary);\n  cursor: pointer;\n  font: inherit;\n  text-align: left;\n}.kbm-read-expand:hover{\n  color: var(--dsw-alias-label-secondary);\n}\n\n/* ── DiffBlock — le bloc de diff ─────────────────────────────── */\n.kbm-diff{\n  --dsl-diff-radius: 12px;\n  --dsl-diff-line-height: 22px;\n\n  position: relative;\n  margin: 16px 0;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-markdown-code-block);\n  border-radius: var(--dsl-diff-radius);\n}/* The copy control floats in the top-right corner over the body, so the card\n   has no empty banner row above its first diff line (the TUI diff card has no\n   banner either — only the footer). The block is position: relative, so this\n   anchors to the card. */\n.kbm-diff-copyButton{\n  position: absolute;\n  top: 8px;\n  right: 12px;\n  z-index: 1;\n  background-color: transparent;\n  border: none;\n  padding: 0;\n  margin: 0;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n  font: var(--dsw-font-xs-13);\n}.kbm-diff-body{\n  padding: 12px 14px;\n  font: var(--dsw-font-markdown-code-block);\n  overflow-x: auto;\n  overflow-y: hidden;\n}/* No wrapping, no word-break: a diff is read by its indentation. */\n.kbm-diff-line{\n  min-height: var(--dsl-diff-line-height);\n  white-space: pre;\n}/* A file header: the path in the primary tone, set apart by weight. The copy\n   button floats over this first row's top-right corner, so reserve space at the\n   line's end for it — a long path scrolls under the button otherwise, and the\n   button's hit area would eat clicks on the path's tail. */\n.kbm-diff-path{\n  color: var(--dsw-alias-label-primary);\n  font-weight: 600;\n  padding-right: 56px;\n}/* A same-file second hunk's separator (a scattered edit), in the dim tone. */\n.kbm-diff-gap{\n  color: var(--dsw-alias-label-tertiary);\n}/* The diff's own meaning-carrying colors: removed on the error token, added on\n   the success token. A `- `/`+ ` prefix is drawn here so a copied line and the\n   shown line agree, and so the sign reads without relying on color alone. */\n.kbm-diff-del::before{\n  content: '- ';\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-diff-del{\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-diff-add::before{\n  content: '+ ';\n  color: var(--dsw-alias-state-success-primary);\n}.kbm-diff-add{\n  color: var(--dsw-alias-state-success-primary);\n}.kbm-diff-context{\n  color: var(--dsw-alias-label-secondary);\n}.kbm-diff-context::before{\n  content: '  ';\n}.kbm-diff-expand{\n  display: block;\n  width: 100%;\n  padding: 0;\n  border: none;\n  background-color: transparent;\n  color: var(--dsw-alias-label-tertiary);\n  cursor: pointer;\n  font: inherit;\n  text-align: left;\n}.kbm-diff-expand:hover{\n  color: var(--dsw-alias-label-secondary);\n}/* The change summary, dim under the body: `└ +A -R · N file(s)`, the same\n   footer the TUI transcript's diff card draws. */\n.kbm-diff-footer{\n  padding: 0 14px 12px;\n  font: var(--dsw-font-markdown-code-block);\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* ── WebBlock — le bloc web ─────────────────────────────── */\n.kbm-web{\n  --dsl-web-radius: 12px;\n\n  margin: 16px 0;\n  padding: 12px 14px;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-markdown-code-block);\n  border-radius: var(--dsl-web-radius);\n}/* The provider answer reads as body prose above the citation list; its own\n   MarkdownText margins are trimmed so the list sits tight under it. */\n.kbm-web-answer{\n  margin-bottom: 8px;\n}.kbm-web-answer > :global(div) > :first-child{\n  margin-top: 0;\n}.kbm-web-answer > :global(div) > :last-child{\n  margin-bottom: 0;\n}/* The citation list: ordered so each source reads as a numbered reference. The\n   whole list — the sources the tool returned, matching what the model saw —\n   renders here; a max-height caps the card so a long list scrolls in place\n   rather than growing the card unbounded. The height is a design constant of the\n   card's geometry, not a deployment choice, so it lives here rather than a plugin\n   config field.\n\n   `overflow-y` makes this a scroll container, which also clips inline-start\n   overflow: a marker wider than `padding-left` loses its leading digits with no\n   way to scroll them back. Markers are right-aligned to the content edge, so the\n   padding must fit the widest one the list can produce. `searchMaxResults` is an\n   unbounded positive integer, so the padding is sized in `em` — against this\n   element's own font, the one a marker inherits — to hold a three-digit marker\n   (`999. ` measures 2.35em in the app font stack) plus the gap the one-digit\n   case already had. */\n.kbm-web-sources{\n  margin: 0;\n  padding-left: 2.5em;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  max-height: 320px;\n  overflow-y: auto;\n}.kbm-web-source{\n  min-width: 0;\n}.kbm-web-sourceLink{\n  color: var(--dsw-alias-link);\n  font-size: 14px;\n  font-weight: 500;\n  line-height: 20px;\n  word-break: break-word;\n  text-decoration: none;\n}/* Leading URL glyph inside source and fetch links; rides the link color.\n   1.1em follows each link's own font size. */\n.kbm-web-linkIcon{\n  width: 1.1em;\n  height: 1.1em;\n  vertical-align: -0.25em;\n  margin-right: 5px;\n}.kbm-web-sourceLink:hover,\n.kbm-web-sourceLink:focus-visible{\n  text-decoration: underline dotted;\n  text-underline-offset: 3px;\n}.kbm-web-snippet{\n  margin-top: 2px;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 13px;\n  line-height: 19px;\n  word-break: break-word;\n}.kbm-web-published{\n  margin-top: 2px;\n  color: var(--dsw-alias-label-tertiary);\n  font: var(--dsw-font-xs-13);\n}.kbm-web-truncated{\n  margin-top: 8px;\n  color: var(--dsw-alias-label-tertiary);\n  font: var(--dsw-font-xs-13);\n}.kbm-web-empty{\n  color: var(--dsw-alias-label-secondary);\n  font: var(--dsw-font-xs-13);\n}/* The fetch card is a compact summary: the URL over a status/truncation row. */\n.kbm-web-fetch{\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}.kbm-web-fetchUrl{\n  color: var(--dsw-alias-link);\n  font-family: var(--ds-font-family-code);\n  font-size: 13px;\n  font-weight: 500;\n  line-height: 19px;\n  word-break: break-all;\n  text-decoration: none;\n}.kbm-web-fetchUrl:hover,\n.kbm-web-fetchUrl:focus-visible{\n  text-decoration: underline dotted;\n  text-underline-offset: 3px;\n}.kbm-web-fetchMeta{\n  display: flex;\n  align-items: baseline;\n  gap: 12px;\n}.kbm-web-status{\n  color: var(--dsw-alias-label-secondary);\n  font: var(--dsw-font-xs-13);\n}/* The fetch card's truncation note sits inline beside the status, so it drops\n   the search card's top margin. */\n.kbm-web-fetch .kbm-web-truncated{\n  margin-top: 0;\n}\n\n/* ── TerminalBlock — le bloc terminal ─────────────────────────────── */\n.kbm-term{\n  --dsl-terminal-radius: 12px;\n  --dsl-terminal-line-height: 22px;\n  /* Rebindable by consumers (CodeBlock's --dsl-code-block-content-font\n     pattern): a surface wanting the smaller code size rebinds this together\n     with --dsl-terminal-line-height on its own container. */\n  --dsl-terminal-font: var(--dsw-font-markdown-code-block);\n  /* The card's own left inset, holding the run-state dot in a column of its own\n     so it never competes with the commands for horizontal space. */\n  --dsl-terminal-gutter: 30px;\n\n  position: relative;\n  margin: 16px 0;\n  /* The gutter is the card's OWN padding, not a margin: every consumer rewrites\n     `margin` wholesale (each render site sets its own indent), which silently\n     cancelled the reservation and let the dot fall outside the card into a\n     container that clips it. Owning the reservation here keeps the invariant\n     with the component that depends on it. */\n  padding-left: var(--dsl-terminal-gutter);\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-markdown-code-block);\n  border-radius: var(--dsl-terminal-radius);\n  /* Clip the banner to the card's own radius: when a consumer adds a border,\n     the banner's equal corner radius no longer nests inside it and leaves a\n     notch at the corner. Nothing inside renders out of the box. */\n  overflow: hidden;\n}/* The status pill and copy control top-align to the FIRST prompt row (their\n   heights are capped to the prompt line, so on a multi-line command they sit\n   with the first command instead of floating mid-banner). */\n.kbm-term-header{\n  display: flex;\n  align-items: flex-start;\n  gap: 12px;\n  /* Pulled back across the card's gutter padding so the banner spans the FULL\n     surface, then re-inset by the same amount so the prompt text and the dot\n     keep their positions. The banner shares the card's own surface (no banner\n     token): the l2 divider below is the section boundary. */\n  margin-left: calc(-1 * var(--dsl-terminal-gutter));\n  padding: 9px 14px 9px var(--dsl-terminal-gutter);\n  border-top-left-radius: var(--dsl-terminal-radius);\n  border-top-right-radius: var(--dsl-terminal-radius);\n  /* A long multi-line command scrolls inside the banner (same cap as the\n     IN/OUT card's sections) instead of pushing the output off screen. */\n  max-height: 150px;\n  overflow-y: auto;\n}/* Banner scrollbar floats off the card edge like the output's. */\n.kbm-term-header::-webkit-scrollbar-thumb{\n  border: 2px solid transparent;\n  background-clip: padding-box;\n  border-radius: 6px;\n}.kbm-term-header::-webkit-scrollbar-track{\n  margin: 6px;\n}/* Full-width l2 hairline between the command banner and the body — the same\n   divider the IN/OUT card draws between its sections. A banner-only card (a\n   running command that has printed nothing yet) draws none. */\n.kbm-term[data-body] .kbm-term-header{\n  border-bottom: 0.5px solid var(--dsw-alias-border-l2);\n}/* One row per command line. The prompt column is the only element allowed to\n   shrink; the status pill and the copy control keep their intrinsic width. */\n.kbm-term-prompt{\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  flex: 1;\n  font: var(--dsl-terminal-font);\n}.kbm-term-promptLine{\n  position: relative;\n  display: flex;\n  align-items: baseline;\n  gap: 8px;\n  min-width: 0;\n  line-height: var(--dsl-terminal-line-height);\n}/* Out of flow inside the card's own gutter padding, so the reservation and the\n   dot move together and no consumer margin can pull them apart; the dot neither\n   indents its command nor depends on the command's text metrics to line up.\n   Centered against the row's line box, not the code font's baseline. */\n.kbm-term-runState{\n  position: absolute;\n  left: calc(-1 * var(--dsl-terminal-gutter) + 8px);\n  top: 50%;\n  transform: translateY(-50%);\n}/* The dot is aria-hidden; this is its text label for assistive technology. */\n.kbm-term-runStateLabel{\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  overflow: hidden;\n  clip-path: inset(50%);\n  white-space: nowrap;\n}.kbm-term-cwd{\n  flex: none;\n  color: var(--dsw-alias-label-tertiary);\n}/* Default `pre`, not `nowrap`: the prompt row renders the command verbatim,\n   and `nowrap` would collapse the repeated spaces, tabs, and alignment of an\n   indented continuation. Hosts opt into wrapping long commands by rebinding\n   the variable to `pre-wrap`; the ellipsis then simply never engages, and\n   overflow-wrap is inert while white-space stays `pre`. */\n.kbm-term-command{\n  min-width: 0;\n  color: var(--dsw-alias-label-primary);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: var(--dsl-terminal-command-whitespace, pre);\n  overflow-wrap: anywhere;\n}/* Capped to the prompt's line height (Pill's own 24px height would exceed a\n   smaller-font prompt row and stretch the banner). Sticky against the\n   banner's own scroll so the pill and the copy control stay in reach while a\n   long command scrolls underneath. */\n.kbm-term-status{\n  flex: none;\n  position: sticky;\n  top: 0;\n  height: var(--dsl-terminal-line-height);\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-term-copyButton{\n  flex: none;\n  position: sticky;\n  top: 0;\n  /* Card surface, not transparent: the control is sticky over the banner's\n     own scroll, so scrolled command text must not bleed through it. */\n  background-color: var(--dsw-alias-markdown-code-block);\n  border: none;\n  padding: 0;\n  margin: 0;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n  font: var(--dsw-font-xs-13);\n  line-height: var(--dsl-terminal-line-height);\n}/* Vertical scrolling lives on the OUTPUT, not the card root: a root scroller\n   would run its scrollbar over the banner (and the copy control), while here\n   the banner stays pinned and the bar sits inside the output's right padding.\n   Unset, the max-height is none and the auto overflow never engages. */\n.kbm-term-output{\n  max-height: var(--dsl-terminal-output-max-height, none);\n  padding: 12px 14px 12px 0;\n  font: var(--dsl-terminal-font);\n  overflow-x: auto;\n  overflow-y: auto;\n}/* Both output scrollbars (vertical cap, horizontal pre overflow) float 2px\n   off the card edge: a transparent border clips the thumb inward so it never\n   hugs the rounded corner. */\n.kbm-term-output::-webkit-scrollbar-thumb{\n  border: 2px solid transparent;\n  background-clip: padding-box;\n  border-radius: 6px;\n}/* Track end-margins keep the thumb's travel out of the card's rounded\n   corners in both directions. */\n.kbm-term-output::-webkit-scrollbar-track{\n  margin: 6px;\n}/* Default `pre`: alignment is the payload of terminal output. Hosts opt\n   into wrapping long lines by rebinding the variable to `pre-wrap`, which\n   also keeps the output region from ever scrolling sideways; overflow-wrap\n   is inert while white-space stays `pre`. */\n.kbm-term-line{\n  min-height: var(--dsl-terminal-line-height);\n  white-space: var(--dsl-terminal-line-whitespace, pre);\n  overflow-wrap: anywhere;\n}.kbm-term-expand{\n  display: block;\n  width: 100%;\n  padding: 0;\n  border: none;\n  background-color: transparent;\n  color: var(--dsw-alias-label-tertiary);\n  cursor: pointer;\n  font: inherit;\n  text-align: left;\n}.kbm-term-expand:hover{\n  color: var(--dsw-alias-label-secondary);\n}.kbm-term-empty{\n  padding: 12px 14px 12px 0;\n  font: var(--dsl-terminal-font);\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* ── JsonTree — l'arbre JSON ─────────────────────────────── */\n.kbm-json-root{\n  --json-tree-property: #881391;\n  --json-tree-string: #c41a16;\n  --json-tree-number: #1c00cf;\n  --json-tree-keyword: #1c00cf;\n  --json-tree-punctuation: #202124;\n  --json-tree-icon: #5f6368;\n  --json-tree-hover: rgb(60 64 67 / 4%);\n\n  min-width: 0;\n  overflow: auto;\n  position: relative;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-bg-layer-1);\n  font: 12px/16px var(--ds-font-family-code);\n  overscroll-behavior-x: contain;\n  overscroll-behavior-y: auto;\n}:global(body[data-ds-dark-theme]) .kbm-json-root{\n  --json-tree-property: #5db0d7;\n  --json-tree-string: #f28b82;\n  --json-tree-number: #99c8ff;\n  --json-tree-keyword: #99c8ff;\n  --json-tree-punctuation: #e8eaed;\n  --json-tree-icon: #9aa0a6;\n  --json-tree-hover: rgb(232 234 237 / 5%);\n}.kbm-json-container{\n  box-sizing: border-box;\n  width: 100%;\n  min-width: 0;\n  margin: 0;\n  padding: 6px 8px 8px 8px;\n  white-space: pre;\n}.kbm-json-expandedTopLevel{\n  box-sizing: border-box;\n  width: 100%;\n  min-width: 0;\n  padding: 6px 8px 8px 14px;\n}.kbm-json-expandedTopLevel:has(> .kbm-json-topLevelBracket[data-json-root-row]:hover),\n.kbm-json-expandedTopLevel:has(> .kbm-json-topLevelBracket[data-json-root-row][data-json-copy-active]){\n  background: var(--json-tree-hover);\n}.kbm-json-expandedTopLevelContainer{\n  padding: 0;\n}.kbm-json-row.kbm-json-topLevelBracket{\n  margin-left: 0;\n  padding-left: 0;\n}.kbm-json-children{\n  margin: 0;\n  padding: 0;\n  list-style: none;\n}.kbm-json-row{\n  position: relative;\n  box-sizing: border-box;\n  min-width: 0;\n  min-height: 16px;\n  margin: 0;\n  padding: 0 0 0 10px;\n  list-style: none;\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n}.kbm-json-row:not(.kbm-json-topLevelBracket):hover:not(:has(.kbm-json-row:hover))::after,\n.kbm-json-row:not(.kbm-json-topLevelBracket)[data-json-copy-active]::after,\n.kbm-json-row:has(> .kbm-json-expander:focus-visible)::after{\n  position: absolute;\n  z-index: 0;\n  top: 0;\n  right: 0;\n  left: 0;\n  height: var(--json-tree-row-height, 16px);\n  background: var(--json-tree-hover);\n  content: '';\n  pointer-events: none;\n}.kbm-json-row > span:not(.kbm-json-expander, .kbm-json-copySlot){\n  position: relative;\n  z-index: 1;\n}.kbm-json-label{\n  margin-right: 3px;\n  color: var(--json-tree-property);\n  font-weight: 400;\n}.kbm-json-clickableLabel{\n  cursor: pointer;\n}.kbm-json-stringValue{\n  color: var(--json-tree-string);\n}.kbm-json-stringField{\n  position: relative;\n  z-index: 1;\n  display: flow-root;\n}.kbm-json-stringText{\n  display: block;\n  max-height: calc(var(--json-tree-collapsed-lines) * 16px);\n  padding-left: 12px;\n  overflow: hidden;\n  text-indent: -12px;\n  word-break: break-all;\n}.kbm-json-stringRaw{\n  margin: 4px 0 0 12px;\n  overflow: auto;\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  overflow-wrap: normal;\n  white-space: pre;\n  word-break: normal;\n}.kbm-json-stringActions{\n  position: absolute;\n  top: 1px;\n  right: 4px;\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 4px;\n  width: fit-content;\n  height: 16px;\n}.kbm-json-stringRaw[data-wrap='true']{\n  overflow-wrap: anywhere;\n  white-space: pre-wrap;\n  word-break: break-all;\n}.kbm-json-stringActions > .kbm-json-copySlot{\n  opacity: 1;\n  pointer-events: auto;\n}.kbm-json-stringToggleSlot{\n  display: flex;\n  float: right;\n  align-items: flex-end;\n  height: calc(var(--json-tree-collapsed-lines) * 16px);\n  margin-left: 2px;\n  shape-outside: inset(calc((var(--json-tree-collapsed-lines) - 1) * 16px) 0 0);\n  pointer-events: none;\n}.kbm-json-stringToggle{\n  display: inline-flex;\n  align-items: baseline;\n  gap: 2px;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  color: var(--dsw-alias-label-secondary);\n  background: transparent;\n  font: inherit;\n  text-indent: 0;\n  white-space: nowrap;\n  cursor: pointer;\n  pointer-events: auto;\n}.kbm-json-stringToggle:hover{\n  color: var(--dsw-alias-label-primary);\n}.kbm-json-stringToggle:focus-visible{\n  outline: 1px solid var(--dsw-alias-state-business-primary);\n  outline-offset: 1px;\n}.kbm-json-row:has(> .kbm-json-stringField){\n  --json-tree-row-height: 100%;\n}.kbm-json-summary{\n  display: block;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}.kbm-json-numberValue{\n  color: var(--json-tree-number);\n}.kbm-json-keywordValue{\n  color: var(--json-tree-keyword);\n}.kbm-json-otherValue{\n  color: var(--dsw-alias-label-secondary);\n}.kbm-json-punctuation{\n  color: var(--json-tree-punctuation);\n}.kbm-json-preview{\n  color: var(--json-tree-punctuation);\n}.kbm-json-previewProperty{\n  color: var(--json-tree-punctuation);\n}.kbm-json-previewEllipsis{\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-json-copySlot{\n  display: inline-flex;\n  width: 20px;\n  height: 16px;\n  opacity: 0;\n  pointer-events: none;\n}.kbm-json-row > .kbm-json-copySlot{\n  position: absolute;\n  z-index: 2;\n  top: 0;\n  right: 0;\n}.kbm-json-row:has(> .kbm-json-stringField) > .kbm-json-copySlot{\n  top: auto;\n  bottom: 0;\n}.kbm-json-row:has(> .kbm-json-copySlot) > .kbm-json-stringField .kbm-json-stringToggleSlot{\n  padding-right: 24px;\n}.kbm-json-row:hover:not(:has(.kbm-json-row:hover)) > .kbm-json-copySlot,\n.kbm-json-row[data-json-copy-active] > .kbm-json-copySlot,\n.kbm-json-copySlot:focus-within{\n  opacity: 1;\n  pointer-events: auto;\n}.kbm-json-actionButton{\n  box-sizing: border-box;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 20px;\n  height: 16px;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  border-radius: 3px;\n  color: var(--dsw-alias-label-secondary);\n  background: transparent;\n  cursor: pointer;\n}.kbm-json-actionButton:hover{\n  color: var(--dsw-alias-label-primary);\n}.kbm-json-actionButton[aria-pressed='true']{\n  color: var(--dsw-alias-state-business-primary);\n}.kbm-json-actionButton:focus-visible{\n  outline: 1px solid var(--dsw-alias-state-business-primary);\n  outline-offset: -1px;\n}.kbm-json-actionButton[data-state='failed']{\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-json-expander{\n  position: absolute;\n  z-index: 2;\n  top: 0;\n  left: 0;\n  display: inline-flex;\n  align-items: center;\n  justify-content: flex-start;\n  box-sizing: border-box;\n  width: 8px;\n  height: 16px;\n  margin: 0;\n  color: var(--json-tree-icon);\n  cursor: pointer;\n  user-select: none;\n}.kbm-json-expander::before{\n  width: 0;\n  height: 0;\n  border-top: 4px solid transparent;\n  border-bottom: 4px solid transparent;\n  border-left: 6px solid currentColor;\n  content: '';\n  transform: scale(0.75);\n  transform-origin: 33.333% center;\n}.kbm-json-collapseIcon::before{\n  transform: rotate(90deg) scale(0.75);\n}.kbm-json-expander:hover{\n  color: var(--dsw-alias-label-primary);\n}.kbm-json-expander:focus-visible{\n  outline: none;\n}.kbm-json-collapsedContent{\n  margin: 0 1px;\n  color: var(--json-tree-punctuation);\n  cursor: pointer;\n}.kbm-json-collapsedContent::after{\n  content: '…';\n}\n\n/* ── PathLabel — le label de chemin ─────────────────────────────── */\n/* Auto margin keeps fitting text at the left. On overflow it becomes zero,\n   so flex-end preserves the filename suffix at the right edge. */\n.kbm-path-path{\n  display: flex;\n  flex: 1 1 auto;\n  justify-content: flex-end;\n  min-width: 0;\n  overflow: hidden;\n  font-size: 12px;\n  white-space: nowrap;\n}.kbm-path-path[data-path-clipped]{\n  mask-image: linear-gradient(to right, transparent, black 28px);\n}.kbm-path-text{\n  flex: none;\n  margin-right: auto;\n}.kbm-path-directory{\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-path-name{\n  color: var(--dsw-alias-label-primary);\n}\n\n/* ── TextShimmer — l'effet de scintillement ─────────────────────────────── */\n.kbm-shim-root[data-text-shimmer]{\n  background-image: linear-gradient(\n    90deg,\n    currentColor calc(50% - var(--dsh-text-shimmer-spread)),\n    color-mix(in oklab, currentColor 50%, transparent),\n    currentColor calc(50% + var(--dsh-text-shimmer-spread))\n  );\n  background-position: 100% center;\n  background-repeat: no-repeat;\n  background-size: 250% 100%;\n  background-clip: text;\n  -webkit-background-clip: text;\n  -webkit-text-fill-color: transparent;\n  animation: kbm-dsh-text-shimmer 1.5s cubic-bezier(0.33, 0, 0.67, 1) infinite;\n}\n\n@keyframes kbm-dsh-text-shimmer {\n  66.6667%, 100% { background-position: 0% center; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .root[data-text-shimmer] {\n    background-image: none;\n    -webkit-text-fill-color: currentColor;\n    animation: none;\n  }\n}\n\n/* ── markdown/MarkdownText — le texte markdown ─────────────────────────────── */\n/* Visual baseline: deepsuite `@deepseek/md` markdown.css, adapted to CSS\n   Modules. Cite pills and header anchors are absent (no matching DOM).\n   Token names match that sheet. */\n\n.kbm-md-markdown{\n  min-width: 0;\n  overflow-wrap: anywhere;\n  font: var(--dsw-font-markdown-base);\n  color: var(--dsw-alias-label-primary);\n}.kbm-md-markdown strong{\n  font-weight: 600;\n}.kbm-md-markdown h1{\n  font: var(--dsw-font-markdown-h1);\n  margin: 32px 0 16px;\n}.kbm-md-markdown h2{\n  font: var(--dsw-font-markdown-h2);\n  margin: 32px 0 16px;\n}.kbm-md-markdown h3{\n  font: var(--dsw-font-markdown-h3);\n  margin: 32px 0 16px;\n}.kbm-md-markdown h4{\n  font: var(--dsw-font-markdown-h4);\n  margin: 16px 0;\n}.kbm-md-markdown :where(h5, h6){\n  font: var(--dsw-font-markdown-base-strong);\n  margin: 16px 0;\n}.kbm-md-markdown :where(h1, h2, h3, h4, h5, h6) strong{\n  font-weight: inherit;\n}.kbm-md-markdown p{\n  margin: 16px 0;\n}/* Tighten h4–h6 against a following list (design: 8px gap). */\n.kbm-md-markdown :where(h4, h5, h6) + :where(ul, ol){\n  margin-top: 8px;\n}.kbm-md-markdown :where(h4, h5, h6):has(+ :where(ul, ol)){\n  margin-bottom: 8px;\n}.kbm-md-markdown a,\n.kbm-md-markdown .kbm-md-fileLink{\n  /* deepsuite markdown.css uses brand-text (blue in newDesign); this sheet\n     keeps design-platform brand-text as near-black, so links use the\n     dedicated link alias instead. */\n  color: var(--dsw-alias-link);\n  font-weight: 500;\n  transition: box-shadow var(--ds-transition-duration) var(--ds-ease-in-out);\n  position: relative;\n  text-decoration: none;\n  /* Transparent hit-area padding; literal zero-alpha only (no painted color). */\n  border-left: 3px solid rgb(255 255 255 / 0);\n  border-right: 3px solid rgb(255 255 255 / 0);\n  border-top: 2px solid rgb(255 255 255 / 0);\n  border-bottom: 2px solid rgb(255 255 255 / 0);\n  margin-left: -3px;\n  margin-right: -3px;\n}.kbm-md-markdown a:hover,\n.kbm-md-markdown a:focus{\n  outline: none;\n  text-decoration: underline dotted var(--dsw-alias-link);\n  text-underline-offset: 3px;\n}.kbm-md-markdown a:focus-visible,\n.kbm-md-fileMention:focus-visible{\n  box-shadow: 0 0 0 2px var(--dsw-alias-state-business-primary);\n}/* Leading link-category glyph inside anchors, file mentions, and\n   URL-promoted inline code: outline glyphs ride the link's currentColor.\n   1.1em keeps the glyph proportional to the surrounding text's size (it\n   shrinks with the code chip's 0.875em); the small negative offset seats\n   its optical center on the cap height. */\n.kbm-md-linkIcon{\n  flex: none;\n  width: 1.1em;\n  height: 1.1em;\n  vertical-align: -0.25em;\n  margin-right: 5px;\n}.kbm-md-markdown :where(ul, ol){\n  margin: 16px 0;\n  padding-left: 18px;\n}.kbm-md-markdown li:not(:first-child){\n  margin-top: 6px;\n}.kbm-md-markdown li > :where(ul, ol){\n  margin-top: 4px;\n}.kbm-md-markdown li::marker{\n  line-height: 24px;\n  color: var(--dsw-alias-label-secondary);\n}/* Nested ol under ul/ol: markers inside (models sometimes emit this shape). */\n.kbm-md-markdown :where(ul, ol) ol{\n  list-style-position: inside;\n  padding-left: 0;\n}.kbm-md-markdown :where(ul, ol) ol li p{\n  display: inline;\n}.kbm-md-markdown li > p{\n  margin: 8px 0;\n}.kbm-md-markdown li > *:first-child{\n  margin-top: 0;\n}/* Keep list-nested code-block vertical margins (design: +4px vs other last children). */\n.kbm-md-markdown li > *:last-child:not(:global(.kbm-md-md-code-block)){\n  margin-bottom: 0;\n}.kbm-md-markdown hr{\n  display: block;\n  border: none;\n  height: 0.5px;\n  margin: 32px 0;\n  background: var(--dsw-alias-border-l2);\n}.kbm-md-markdown blockquote{\n  border-left: 2px solid var(--dsw-alias-label-caption);\n  margin: 16px 0 0;\n  padding-left: 14px;\n}.kbm-md-markdown pre{\n  margin: 16px 0;\n  font-family: var(--ds-font-family-code);\n  overflow: auto;\n}.kbm-md-markdown :not(pre) > code{\n  display: inline-flex;\n  align-items: center;\n  box-sizing: border-box;\n  font: var(--dsw-font-markdown-code);\n  font-family: var(--ds-font-family-code);\n  font-size: 0.875em !important;\n  background-color: var(--dsw-alias-markdown-inline-code);\n  border: 0.5px solid var(--dsw-alias-border-l1);\n  border-radius: 6px;\n  padding: 0 5px;\n}.kbm-md-markdown :where(h1, h2, h3, h4, h5, h6) code{\n  font: inherit;\n  font-family: var(--ds-font-family-code);\n}.kbm-md-markdown :global(.kbm-md-katex-display){\n  max-width: 100%;\n  overflow-x: auto;\n  overflow-y: hidden;\n}.kbm-md-markdown input[type='checkbox']{\n  margin: 0 8px 0 0;\n  accent-color: var(--dsw-alias-label-secondary);\n}.kbm-md-tableScroll{\n  max-width: 100%;\n  overflow-x: auto;\n  overscroll-behavior-x: contain;\n}/* Wide tables reveal their horizontal bar on hover (or keyboard focus)\n   instead of keeping it painted. Chromium never repaints state-conditioned\n   scrollbar STYLES (neither hover-conditioned `::-webkit-scrollbar*` rules\n   nor a :hover `scrollbar-color` change reaches the painted bar), so the\n   toggle is `overflow-x` itself — a layout change repaints reliably. The\n   resting padding matches the themed bar's height on the WebKit scrollbar\n   path. There, `scroll` reserves that height even when the table fits.\n   Other engines and overlay scrollbars may reserve a different height.\n   Wheel and trackpad scrolling need the pointer over the table, which is\n   already the hover that re-enables scrolling. */\n.kbm-md-tableScroll:global(.kbm-md-md-table-wide){\n  overflow-x: hidden;\n  padding-bottom: var(--dsh-scrollbar-width, 5px);\n}.kbm-md-tableScroll:global(.kbm-md-md-table-wide):hover,\n.kbm-md-tableScroll:global(.kbm-md-md-table-wide):focus-visible{\n  overflow-x: scroll;\n  padding-bottom: 0;\n}/* Chromium keyboard-focuses scrollable containers by default; the ring uses\n   the sheet's link focus color. */\n.kbm-md-tableScroll:focus-visible{\n  outline: none;\n  box-shadow: 0 0 0 2px var(--dsw-alias-state-business-primary);\n}/* Many-column tables (the renderer's `md-table-wide` hook) keep their\n   natural width and scroll inside the wrapper; a hosting layout may widen\n   the wrapper through the hook (deepsuite chat TableWrapper parity). */\n.kbm-md-tableScroll table{\n  border-collapse: collapse;\n  width: max-content;\n  max-width: max-content;\n}/* Tables under four columns, and any table inside a blockquote, fill the\n   column instead: cells wrap down to their minimum readable width, and the\n   wrapper's scroll only remains for the below-floor case (deepsuite chat\n   parity: `.wrapper:not(:has(th:nth-child(4), td:nth-child(4)))`). */\n.kbm-md-tableFill table{\n  width: 100%;\n  max-width: none;\n}.kbm-md-tableScroll th{\n  text-align: start;\n  padding: 10px 16px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l3);\n  border-top: none;\n  font: var(--dsw-font-markdown-table-head);\n  max-width: 320px;\n  max-width: min(30vw, 320px);\n  min-width: 100px;\n}.kbm-md-tableScroll td{\n  padding: 10px 16px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l2);\n  font: var(--dsw-font-markdown-table);\n  max-width: 320px;\n  max-width: min(30vw, 320px);\n  min-width: 100px;\n}.kbm-md-tableScroll th:first-child,\n.kbm-md-tableScroll td:first-child{\n  padding-left: 0;\n}.kbm-md-tableScroll td:last-child{\n  padding-right: 0;\n}.kbm-md-tableScroll table code{\n  font-size: 11px;\n}.kbm-md-markdown > *:first-child,\n.kbm-md-markdown p:first-child{\n  margin-top: 0 !important;\n}.kbm-md-markdown > *:last-child,\n.kbm-md-markdown p:last-child{\n  margin-bottom: 0 !important;\n}.kbm-md-imageAlt{\n  color: var(--dsw-alias-label-tertiary);\n  font-style: italic;\n}.kbm-md-image{\n  display: block;\n  width: auto;\n  max-width: 100%;\n  height: auto;\n  margin: 0;\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-base);\n  object-fit: contain;\n}/* Inline file mention: the same link language this sheet gives anchors (and\n   thereby URL-promoted inline code) — link-blue at rest, dotted underline only\n   on hover/focus. An underline at rest reads badly inside the code chip, where\n   it collides with monospace descenders and the pill background. */\n.kbm-md-fileMention{\n  margin: 0;\n  padding: 0;\n  border: none;\n  background: none;\n  font: inherit;\n  font-weight: 500;\n  color: var(--dsw-alias-link);\n  text-decoration: none;\n  cursor: pointer;\n}.kbm-md-fileLink{\n  max-width: 100%;\n  text-align: inherit;\n}.kbm-md-fileMention:hover,\n.kbm-md-fileMention:focus{\n  outline: none;\n  text-decoration: underline dotted var(--dsw-alias-link);\n  text-underline-offset: 3px;\n}.kbm-md-compact{\n  max-width: 100%;\n  font-size: var(--dsh-content-font-size-secondary, 13px);\n  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-md-compact :is(h1, h2, h3, h4, h5, h6){\n  margin: 8px 0 4px;\n  font: inherit;\n  font-weight: 600;\n  color: inherit;\n}.kbm-md-compact :is(p, ul, ol, blockquote){\n  margin: 4px 0;\n}.kbm-md-compact li:not(:first-child){\n  margin-top: 2px;\n}.kbm-md-compact li > p{\n  margin: 4px 0;\n}.kbm-md-compact li::marker{\n  line-height: inherit;\n  color: inherit;\n}.kbm-md-compact blockquote{\n  padding-left: 8px;\n}.kbm-md-compact hr{\n  margin: 8px 0;\n}.kbm-md-compact a,\n.kbm-md-compact .kbm-md-fileMention{\n  font-weight: inherit;\n  color: inherit;\n  text-decoration: underline dotted;\n}.kbm-md-compact a:hover,\n.kbm-md-compact a:focus,\n.kbm-md-compact .kbm-md-fileMention:hover,\n.kbm-md-compact .kbm-md-fileMention:focus{\n  text-decoration-color: currentColor;\n}.kbm-md-compact :not(pre) > code{\n  display: inline;\n  font: inherit;\n  font-family: var(--ds-font-family-code);\n  font-size: 1em !important;\n  border-radius: 4px;\n  padding: 0 3px;\n  box-decoration-break: clone;\n}.kbm-md-markdown.kbm-md-compact :global(.kbm-md-md-code-block){\n  margin: 4px 0;\n  color: inherit;\n}.kbm-md-compact :global(.kbm-md-md-code-block) > :has(> [data-code-block-banner]){\n  position: static;\n  z-index: auto;\n}.kbm-md-compact [data-code-block-banner]{\n  padding: 4px 8px;\n  font: inherit;\n}.kbm-md-compact [data-code-block-banner] > :first-child{\n  font-size: inherit;\n  line-height: inherit;\n  color: inherit;\n}.kbm-md-compact pre{\n  margin: 4px 0;\n  padding: 8px;\n  font-size: inherit;\n  line-height: inherit;\n}/* Shiki writes token colors inline; compact code uses the surrounding text color. */\n.kbm-md-compact pre,\n.kbm-md-compact pre :is(code, span){\n  color: inherit !important;\n}.kbm-md-markdown.kbm-md-compact .kbm-md-tableScroll{\n  width: 100%;\n  max-width: 100%;\n  margin: 4px 0;\n  padding-left: 0;\n}.kbm-md-markdown.kbm-md-compact .kbm-md-tableScroll > table{\n  z-index: auto;\n}.kbm-md-compact :is(th, td){\n  padding: 4px 8px;\n  font: inherit;\n}.kbm-md-compact th{\n  font-weight: 600;\n}.kbm-md-compact :global(.kbm-md-katex){\n  font-size: 1em;\n}/* Keep KaTeX's inline baseline and scroll the containing block only when needed. */\n.kbm-md-compact :is(p, h1, h2, h3, h4, h5, h6, ul, ol):has(:global(.kbm-md-katex)){\n  overflow-x: auto;\n  overflow-y: hidden;\n  /* KaTeX descenders can paint one pixel below a fractional line-box edge. */\n  padding-bottom: 1px;\n}.kbm-md-compact :global(.kbm-md-katex-display){\n  margin: 4px 0;\n}\n\n/* ── markdown/CodeBlock — le bloc de code ─────────────────────────────── */\n/* Visual baseline: deepsuite `@deepseek/md` code-block.css. Highlight colors\n   stay on the existing shiki `--shiki-*` sheet (not Prism highlight.css). */\n\n.kbm-code{\n  --dsl-code-block-banner-background-color: var(--dsw-alias-markdown-code-block-banner);\n  --dsl-code-block-border-radius: 12px;\n  /* Local 11/18 instead of the shared --dsw-font-xs-13: the banner scales\n     with the markdown 0.875 ladder without shrinking every other xs-13 use. */\n  --dsl-code-block-banner-font: 11px/18px var(--dsw-font-family);\n  --dsl-code-block-content-font: var(--dsw-font-markdown-code-block);\n  --dsl-code-block-background: var(--dsw-alias-markdown-code-block);\n\n  position: relative;\n  margin: 16px 0;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsl-code-block-background);\n  border-radius: var(--dsl-code-block-border-radius);\n}.kbm-code:not(:last-child){\n  margin-bottom: 11px;\n}.kbm-code-bannerWrap{\n  position: sticky;\n  top: 0;\n  z-index: 6;\n  background-color: var(--dsw-alias-bg-base);\n  border-top-left-radius: var(--dsl-code-block-border-radius);\n  border-top-right-radius: var(--dsl-code-block-border-radius);\n}.kbm-code-banner{\n  background: var(--dsl-code-block-banner-background-color);\n  padding: 9px 14px;\n  display: flex;\n  justify-content: space-between;\n  align-items: center;\n  gap: 12px;\n  font: var(--dsl-code-block-banner-font);\n  border-top-left-radius: var(--dsl-code-block-border-radius);\n  border-top-right-radius: var(--dsl-code-block-border-radius);\n}.kbm-code-infostring{\n  color: var(--dsw-alias-label-primary);\n  font-family: var(--ds-font-family-code);\n  font-size: 11px;\n  line-height: 18px;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}.kbm-code-action{\n  display: flex;\n  align-items: center;\n  flex-shrink: 0;\n}.kbm-code-copyButton{\n  background-color: rgb(255 255 255 / 0);\n  border: none;\n  padding: 0;\n  margin: 0;\n  color: inherit;\n  cursor: pointer;\n  font: inherit;\n}/* Consumers may turn the stable content node into a viewport without changing\n   the default CodeBlock layout. */\n.kbm-code-content{\n  display: contents;\n}.kbm-code :where(pre){\n  font: var(--dsl-code-block-content-font);\n  padding: 16px;\n  margin: 0 !important;\n  overflow-x: auto;\n  white-space: pre-wrap;\n  word-break: break-all;\n  background: var(--dsl-code-block-background);\n  /* Bottom radii live on <pre>: overflow:hidden on .block would kill the\n     sticky banner, and this opaque fill otherwise squares off the wrapper. */\n  border-bottom-left-radius: var(--dsl-code-block-border-radius);\n  border-bottom-right-radius: var(--dsl-code-block-border-radius);\n}/* Shiki inlines its theme background var; route it to the repo token. */\n.kbm-code :where(pre.kbm-code-shiki){\n  background: var(--dsl-code-block-background) !important;\n}.kbm-code :where(pre) code{\n  font: inherit;\n  background: none;\n  padding: 0;\n}.kbm-code-plain{\n  color: var(--dsw-alias-label-primary);\n}.kbm-code-numbered :where(pre) code{\n  display: block;\n  counter-reset: source-line;\n  white-space: normal;\n}.kbm-code-numbered :where(pre) code > :global(.kbm-code-line){\n  position: relative;\n  display: block;\n  min-height: 1lh;\n  padding-inline-start: calc(var(--dsl-code-block-line-number-width) + 12px);\n  counter-increment: source-line;\n  white-space: var(--dsl-code-block-line-white-space, pre-wrap);\n}.kbm-code-numbered :where(pre) code > :global(.kbm-code-line)::before{\n  position: absolute;\n  inset-inline-start: 0;\n  width: var(--dsl-code-block-line-number-width);\n  color: var(--dsw-alias-label-tertiary);\n  text-align: end;\n  content: counter(source-line);\n  user-select: none;\n}\n\n/* ── markdown/JsonBlock — le bloc JSON ─────────────────────────────── */\n.kbm-jsonb-root{\n  margin: 4px 0;\n}.kbm-jsonb-toggle{\n  font-size: 12px;\n  line-height: 18px;\n  color: var(--dsw-alias-label-secondary);\n  padding: 2px 6px;\n  border: none;\n  background: transparent;\n  cursor: pointer;\n  border-radius: 6px;\n}.kbm-jsonb-toggle:hover{\n  background: var(--dsw-alias-interactive-bg-hover);\n}.kbm-jsonb-body{\n  margin: 4px 0 0;\n  padding: 8px;\n  max-height: 200px;\n  overflow: auto;\n  background: var(--dsw-alias-markdown-code-block);\n  border: 0.5px solid var(--dsw-alias-border-l1);\n  border-radius: 6px;\n  font-family: var(--ds-font-family-code);\n  font-size: 11px;\n  line-height: 16px;\n  color: var(--dsw-alias-label-primary);\n}\n\n/* ── settings-form/SettingsForm — le formulaire de settings ─────────────────────────────── */\n/* Settings form: the controls a page shows under a plugin's title, and the save that writes them. */\n\n.kbm-setform{\n  display: flex;\n  flex-direction: column;\n}.kbm-setform-readOnly,\n.kbm-setform-unavailable{\n  margin: 0 0 12px;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--dsw-alias-label-tertiary);\n}.kbm-setform-footer{\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding-top: 16px;\n}.kbm-setform-failed{\n  flex: 1;\n  min-width: 0;\n  margin: 0;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-setform-save{\n  appearance: none;\n  border: 1px solid transparent;\n  border-radius: 8px;\n  padding: 5px 14px;\n  font: inherit;\n  font-size: 13px;\n  line-height: 1.5;\n  cursor: pointer;\n  background: var(--dsw-alias-label-primary);\n  color: var(--dsw-alias-bg-layer-3);\n}.kbm-setform-save:disabled{\n  opacity: 0.4;\n  cursor: default;\n}.kbm-setform-save:focus-visible{\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 1px;\n}\n\n/* ── settings-form/fields — les champs de settings ─────────────────────────────── */\n/* Settings form fields: label, control, override badge, and hint. */\n\n.kbm-setfield{\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  padding: 12px 0;\n}.kbm-setfield + .kbm-setfield{\n  border-top: 0.5px solid var(--dsw-alias-border-l2);\n}.kbm-setfield-head{\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}.kbm-setfield-label{\n  flex: 1;\n  min-width: 0;\n  font-size: 13px;\n  font-weight: 500;\n  line-height: 1.5;\n  color: var(--dsw-alias-label-primary);\n}.kbm-setfield-labelGroup{\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  flex: 1;\n  min-width: 0;\n}.kbm-setfield-labelGroup > .kbm-setfield-label{\n  flex: 0 1 auto;\n}.kbm-setfield-helpButton{\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n  width: 24px;\n  height: 24px;\n  padding: 0;\n  border: 0;\n  border-radius: 6px;\n  background: none;\n  color: var(--dsw-alias-label-tertiary);\n  cursor: pointer;\n}.kbm-setfield-helpButton:hover,\n.kbm-setfield-helpButton[aria-expanded='true']{\n  background: var(--dsw-alias-bg-layer-3);\n  color: var(--dsw-alias-label-secondary);\n}.kbm-setfield-helpButton:focus-visible{\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 1px;\n}.kbm-setfield-help{\n  padding: 10px 0 0;\n  font-size: 12px;\n  line-height: 1.6;\n  color: var(--dsw-alias-label-secondary);\n}.kbm-setfield-help > p{\n  margin: 0;\n}.kbm-setfield-help > p + p{\n  margin-top: 8px;\n}.kbm-setfield-badges{\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n}.kbm-setfield-reset{\n  border: none;\n  background: none;\n  padding: 0;\n  font: inherit;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n}.kbm-setfield-reset:hover:not(:disabled){\n  color: var(--dsw-alias-label-primary);\n}.kbm-setfield-reset:disabled{\n  cursor: default;\n}.kbm-setfield-input{\n  height: 34px;\n  padding: 0 12px;\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-3);\n  font: inherit;\n  font-size: 13px;\n  line-height: 1.5;\n  color: var(--dsw-alias-label-primary);\n}.kbm-setfield-input:focus-visible{\n  outline: none;\n  border-color: var(--dsw-alias-brand-primary);\n}.kbm-setfield-input:disabled{\n  color: var(--dsw-alias-label-tertiary);\n  cursor: default;\n}.kbm-setfield-input[aria-invalid='true']{\n  border-color: var(--dsw-alias-state-error-primary);\n}.kbm-setfield-invalid{\n  margin: 0;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--dsw-alias-state-error-primary);\n}.kbm-setfield-hint{\n  margin: 0;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* ── user-text — le texte utilisateur ─────────────────────────────── */\n/* Inline projection of sent user text: plain runs and reference chips flow in\n   the consumer's own line box (bubble or queue row); nothing here is block.\n   White-space policy stays with the consumer: the bubble wraps with pre-wrap,\n   the queue preview keeps its single nowrap/ellipsis line. */\n\n.kbm-utext-plainRun{\n  font-size: inherit;\n  line-height: inherit;\n}.kbm-utext-refChip{\n  /* Plain inline, NOT inline-flex: a flex container takes its baseline from\n     its first flex item — the icon svg, which has no text baseline — so the\n     chip's label rode ~3px above the surrounding text in both surfaces. An\n     inline chip shares the consumer's baseline by construction. */\n  display: inline;\n  margin: 0 2px;\n  color: var(--dsw-alias-state-business-primary);\n  font-weight: 500;\n  white-space: nowrap;\n}/* Skill and command tokens read as code: the theme's code family at the\n   consumer's own size and line height, so the chip sits on the bubble line\n   like the plain runs around it. `@` chips keep the body face — a file or\n   session name is a label, not code. */\n.kbm-utext-slashChip{\n  font-family: var(--dsw-font-markdown-code-font-family);\n}/* Inline reference glyphs (always ReferenceIcon svgs) ride the consumer's own\n   font: 1em keeps the glyph at the text's size in the bubble (14px + user\n   setting), the queue preview's fixed 13px line, and any future consumer — a\n   px+delta size followed only the bubble axis and left the glyph oversized in\n   the queue row. */\n.kbm-utext-refIcon{\n  width: 1em;\n  height: 1em;\n  margin-right: 4px;\n  /* Optical centering against the text: drops the glyph below the baseline by\n     a font-relative amount, so it holds across the font axis. */\n  vertical-align: -0.125em;\n}\n\n/* ── ConnectionIndicator — l'indicateur de connexion ─────────────────────────────── */\n.kbm-conn{\n  flex: none;\n  display: inline-grid;\n  grid-template-columns: 14px max-content;\n  align-items: center;\n  column-gap: 4px;\n  height: 28px;\n  padding: 0 8px;\n  box-sizing: border-box;\n  border: 1px solid transparent;\n  border-radius: 13px;\n  font-family: inherit;\n  font-size: 12px;\n  font-weight: 500;\n  line-height: 18px;\n  white-space: nowrap;\n  transition:\n    background-color 160ms ease-out,\n    color 160ms ease-out,\n    border-color 160ms ease-out,\n    opacity 150ms ease-out;\n  animation: kbm-indicator-enter 150ms ease-out;\n}.kbm-conn-leaving{\n  opacity: 0;\n}\n\n@keyframes kbm-indicator-enter {\n  from {\n    opacity: 0;\n  }\n}\n\n.warning {\n  background: var(--dsw-alias-state-warn-tertiary);\n  color: var(--dsw-alias-state-warn-label);\n  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-label) 20%, transparent);\n  cursor: pointer;\n}\n\n.warning:hover {\n  background: color-mix(\n    in srgb,\n    var(--dsw-alias-state-warn-tertiary),\n    var(--dsw-alias-state-warn-primary) 6%\n  );\n}\n\n.warning:active {\n  background: color-mix(\n    in srgb,\n    var(--dsw-alias-state-warn-tertiary),\n    var(--dsw-alias-state-warn-primary) 10%\n  );\n}\n\n.warning:focus-visible {\n  outline: 2px solid var(--dsw-alias-state-warn-label);\n  outline-offset: 2px;\n}\n\n.success {\n  background: var(--dsw-alias-state-success-tertiary);\n  color: var(--dsw-alias-state-success-primary);\n  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 20%, transparent);\n}\n\n.icon {\n  display: grid;\n  place-items: center;\n  width: 14px;\n  height: 14px;\n}\n\n.label {\n  text-align: left;\n}\n\n.dots {\n  display: inline-block;\n  width: 1em;\n  text-align: left;\n}\n\n.secondDot {\n  animation: reveal-second-dot 1.5s step-end infinite;\n}\n\n.thirdDot {\n  animation: reveal-third-dot 1.5s step-end infinite;\n}\n\n@keyframes kbm-reveal-second-dot {\n  0%, 33.32% { opacity: 0; }\n  33.33%, 100% { opacity: 1; }\n}\n\n@keyframes kbm-reveal-third-dot {\n  0%, 66.65% { opacity: 0; }\n  66.66%, 100% { opacity: 1; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .indicator,\n  .secondDot,\n  .thirdDot {\n    animation: none;\n  }\n\n  .indicator {\n    transition: none;\n  }\n}"

const CSS = `
.kb2-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px 4px}
.kb2-title{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb2-hbtn{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;cursor:pointer;font-size:13px}
.kb2-hbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb2-body{flex:1;min-height:0;overflow-y:auto;padding:0 14px 16px}
.kb2-sect{margin:14px 0 6px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kb2-budget{padding:2px 0 4px}
.kb2-amount{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.kb2-big{font-size:30px;font-weight:700;color:var(--dsw-alias-label-primary);letter-spacing:-.01em}
.kb2-total{font-size:13.5px;color:var(--dsw-alias-label-secondary)}
.kb2-bar{margin:10px 0 8px;height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.kb2-fill{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .3s ease}
.kb2-fill-over{background:var(--dsw-alias-state-error-primary)}
.kb2-sub{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kb2-agent{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kb2-agent:first-of-type{border-top:none}
.kb2-avatar{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;flex:none}
.kb2-aname{display:flex;align-items:center;gap:7px;min-width:0}
.kb2-aname span:first-child{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb2-badge{font-size:9.5px;font-weight:600;letter-spacing:.05em;padding:1px 7px;border-radius:5px;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kb2-badge-lead{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.kb2-amodel{font-size:12px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb2-acost{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.kb2-atok{font-size:10.5px;color:var(--dsw-alias-label-secondary);text-align:right;white-space:nowrap}
.kb2-art{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kb2-art:first-of-type{border-top:none}
.kb2-ficon{width:30px;height:30px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);flex:none}
.kb2-fname{font-size:13px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb2-fage{font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kb2-note{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary);padding:2px 0}
.kb2-warn{font-size:11px;line-height:1.45;color:var(--dsw-alias-state-warn-primary);padding:2px 0}
.kb2-err{font-size:12px;color:var(--dsw-alias-state-error-primary);padding:6px 0}
.kb2-empty{font-size:12px;color:var(--dsw-alias-label-secondary);padding:4px 0}
.kb2-tools{display:flex;gap:6px;align-items:center;padding:6px 0 2px}
.kb2-input{flex:1;min-width:0;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);border-radius:7px;padding:5px 8px;font:inherit;font-size:12px}
.kb2-chip{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:999px;padding:3px 9px;font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}
.kb2-chip-on{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.kb2-card{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;margin:7px 0;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.kb2-cardhead{width:100%;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:7px 9px;background:transparent;border:none;cursor:pointer;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;text-align:left}
.kb2-cardhead:hover{background:var(--dsw-alias-bg-layer-2)}
.kb2-kid{font-weight:600}
.kb2-badge2{font-size:10px;padding:1px 6px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);white-space:nowrap}
.kb2-badge2-brand{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.kb2-counts{margin-left:auto;display:inline-flex;gap:4px}
.kb2-cardbody{padding:2px 9px 9px;border-top:1px solid var(--dsw-alias-border-l1)}
.kb2-mission{margin:8px 0;font-size:11.5px;line-height:1.45;color:var(--dsw-alias-label-secondary)}
.kb2-shape{margin:6px 0 4px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.kb2-role{display:grid;grid-template-columns:8px minmax(0,1fr) auto;gap:7px;align-items:start;padding:6px 0;border-top:1px dashed var(--dsw-alias-border-l1)}
.kb2-role:first-child{border-top:none}
.kb2-dot{width:7px;height:7px;border-radius:50%;margin-top:5px;background:var(--dsw-alias-border-l2)}
.kb2-ok{background:var(--dsw-alias-state-success-primary)}
.kb2-fail{background:var(--dsw-alias-state-error-primary)}
.kb2-declared{background:var(--dsw-alias-state-warn-primary)}
.kb2-absent{background:var(--dsw-alias-border-l2)}
.kb2-rid{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb2-kind{font-size:10.5px;font-weight:400;color:var(--dsw-alias-label-secondary);margin-left:5px}
.kb2-model{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all}
.kb2-warnline{font-size:10.5px;line-height:1.35;color:var(--dsw-alias-state-warn-primary);margin-top:2px}
.kb2-needs{font-size:10.5px;color:var(--dsw-alias-label-secondary);text-align:right;white-space:nowrap}
.kb2-stages{margin-top:8px;font-size:10.5px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.kb2-roothead{display:flex;justify-content:space-between;gap:8px;align-items:baseline;margin:12px 0 2px;font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.kb2-path{font-size:10px;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%;text-transform:none;letter-spacing:0}
.kb2-run{display:flex;align-items:center;gap:10px;padding:8px 10px;margin:6px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.kb2-run-main{flex:1;min-width:0}
.kb2-run-title{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kb2-run-sub{font-size:11px;color:var(--dsw-alias-label-secondary)}
.kb2-runbtn{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);border-radius:7px;padding:4px 10px;font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.kb2-runbtn:hover{background:var(--dsw-alias-bg-layer-2)}
.kb2-foot{display:flex;align-items:center;min-width:0;flex:none}
.kb2-footbtn{display:flex;align-items:center;gap:7px;padding:6px 10px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;border-radius:8px;cursor:pointer;white-space:nowrap}
.kb2-foot-rail .kb2-footbtn{width:36px;height:36px;justify-content:center;padding:0}
.kb2-footbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb2-footlabel{white-space:nowrap}
.kbg-search input,.kbg-root input{box-sizing:border-box;max-width:100%}
.kb4-menu{display:flex;flex-direction:column;padding-bottom:.3em;font-size:var(--dsh-content-font-size,13px);width:100%;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;overscroll-behavior:contain}
.kb4-newchat{display:flex;align-items:center;gap:.75em;width:100%;margin:.2em 0 .55em;padding:.5em .9em;border:none;border-radius:.95em;background:var(--dsw-alias-brand-primary, var(--dsw-alias-button-primary-fill));color:var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base));cursor:pointer;text-align:left;font:inherit}
.kb4-newchat:hover{filter:brightness(1.06)}
.kb4-newchat:disabled{cursor:progress;opacity:.85}
/* The tile sits ON the brand fill, so it is a tint of that fill's label colour. bg-overlay is a pale grey in the light scheme: the white plus
   on it was 1.2:1, an empty square on every light page. */
.kb4-plus{display:flex;align-items:center;justify-content:center;flex:none;width:1.8em;height:1.8em;border-radius:.65em;background:color-mix(in srgb,var(--dsw-alias-label-primary-foreground,#fff) 22%,transparent);font-size:1.15em}
.kb4-ncol{display:flex;flex-direction:row;align-items:baseline;gap:.45em;min-width:0}
.kb4-nct{flex:none;font-weight:700;font-size:1.05em;line-height:1.2;white-space:nowrap}
.kb4-ncs{min-width:0;font-size:.9em;line-height:1.2;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb4-ncs::before{content:"· "}
/* « New chat » en un seul bouton (01/11/2026) : le bouton d'origine, la pastille du plus et le nom, sans rien à choisir. Les deux moitiés
   masquées restent en place derrière KB_SHOW_NEWCHAT_SPLIT ; ces règles-ci ne touchent qu'au bouton seul. */
.kb4-ncsolo{justify-content:flex-start;gap:.7em;padding:.55em .95em}
.kb4-ncsolo .kb4-nct{font-size:1em;letter-spacing:.005em}
.kb4-ncsolo:hover{filter:brightness(.965)}
.kb4-ncsolo:active{filter:brightness(.93)}
.kb4-ncsolo:focus-visible{outline:2px solid color-mix(in srgb,currentColor 55%,transparent);outline-offset:2px}
/* Prominent « New chat » button on wide screens too: brand-tinted surface, crisp border, and filled plus badge (light & dark). */
@media (min-width:701px){
.kb4-menu .kb4-ncsolo{background:color-mix(in srgb,var(--dsw-alias-brand-primary,var(--dsw-alias-button-primary-fill)) 13%,var(--dsw-alias-bg-layer-2,transparent));border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,var(--dsw-alias-button-primary-fill)) 32%,var(--dsw-alias-border-l2,transparent));color:var(--dsw-alias-label-primary);min-height:36px;height:36px;padding:0 .65em;margin:.15em 0 .45em;border-radius:10px;gap:.6em;transition:background .15s ease,border-color .15s ease}
.kb4-menu .kb4-ncsolo:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary,var(--dsw-alias-button-primary-fill)) 20%,var(--dsw-alias-bg-layer-2,transparent));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,var(--dsw-alias-button-primary-fill)) 52%,var(--dsw-alias-border-l2,transparent));filter:none}
.kb4-menu .kb4-ncsolo .kb4-plus{width:1.5em;height:1.5em;border-radius:.45em;background:var(--dsw-alias-brand-primary,var(--dsw-alias-button-primary-fill));color:var(--dsw-alias-label-primary-foreground,#fff);font-size:1em;font-weight:700}
.kb4-menu .kb4-ncsolo .kb4-nct{font-weight:650;font-size:1em}
}
.kb4-chev{margin-left:auto;opacity:.7;font-size:1em}
/* Bouton partage : la zone principale demarre, le chevron choisit l'equipe.
   Couleurs prises au THEME (aucun rouge en dur) : brand-primary suit le theme
   natif ET les packs Kybernos (enregistres comme themes natifs), et
   label-primary-foreground est le jeton de contraste qui bascule avec le mode
   clair/sombre — la ou bg-base ne donnait pas toujours un texte lisible. */
/* Enveloppe du bouton partage : c'est ELLE qui porte le positionnement. Le
   popover doit etre un descendant de cette enveloppe, sinon son
   position:absolute se cale sur la racine de l'app et le selecteur s'affiche
   hors ecran (constate dans la GUI, cible de clic a 700,945). */
.kb4-ncwrap{position:relative;width:100%;flex:none}
/* The shell draws a pin ("Unpin ... from sidebar") over the right end of every sidebar entry on hover. It has no place on our menu (unpinning it
   would remove New chat and every item with it) nor on the native « Automation tasks » entry we hide (its row is gone, the pin stayed as a ghost
   button under the next row). No word is read: the shell's own panelUnpin class, inside the entry that holds our menu or our hidden marker. */
[class*="panelEntry"]:has(.kb4-menu) > [class*="panelUnpin"],[class*="panelEntry"]:has(> [data-kb-hidden="schedules"]) > [class*="panelUnpin"]{display:none !important}
.kb4-split{position:relative;display:flex;align-items:stretch;width:100%;margin:.2em 0 .55em;border-radius:.95em;background:var(--dsw-alias-brand-primary, var(--dsw-alias-button-primary-fill));color:var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base));overflow:visible}
.kb4-split:hover{filter:brightness(1.06)}
.kb4-split .kb4-newchat{flex:1 1 auto;min-width:0;margin:0;border-radius:.95em 0 0 .95em;background:transparent;overflow:hidden}
.kb4-split .kb4-newchat:hover{filter:none;background:transparent}
.kb4-split .kb4-chevbtn{flex:none;width:2.7em;display:flex;align-items:center;justify-content:center;border:none;border-left:1px solid rgba(128,128,128,.35);border-left-color:color-mix(in srgb, currentColor 30%, transparent);border-radius:0 .95em .95em 0;background:transparent;color:inherit;cursor:pointer;font:inherit}
.kb4-split .kb4-chevbtn:hover{background:transparent}
.kb4-split .kb4-chev{margin:0;transition:transform .16s ease}
.kb4-split.open .kb4-chev{transform:rotate(180deg)}
/* Selecteur « demarrer ce chat avec » : recouvre le contenu, comme la maquette. */
.kb4-pick{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:60;display:flex;flex-direction:column;gap:1px;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 18px 40px var(--dsw-alias-bg-overlay, rgba(0,0,0,.26))}
.kb4-pick-h{padding:3px 8px 8px;font-size:10.5px;font-weight:700;color:var(--dsw-alias-label-secondary)}
.kb4-team{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border:none;border-radius:11px;background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;font:inherit}
.kb4-team:hover{background:var(--dsw-alias-bg-layer-2)}
.kb4-team.on{background:var(--dsw-alias-bg-layer-2)}
.kb4-tile{display:flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12.5px;font-weight:700;letter-spacing:.02em}
.kb4-tcol{display:flex;flex-direction:column;min-width:0;gap:1px}
.kb4-tname{font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb4-tsub{font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb4-check{margin-left:auto;display:flex;align-items:center;color:var(--dsw-alias-brand-primary)}
/* Chat simple : premiere ligne du selecteur, avant les equipes, puis un filet. */
.kb4-tile-plain{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kb4-pick-div{height:1px;margin:5px 8px;background:var(--dsw-alias-border-l1);flex:none}
.kb4-emptyset{padding:8px;font-size:12.5px;opacity:.7;line-height:1.5}
.kb4-pick-f{display:flex;align-items:center;gap:6px;margin-top:5px;padding:8px 6px 2px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12.5px}
.kb4-pick-sep{color:var(--dsw-alias-label-secondary)}
.kb4-pick-b{display:flex;align-items:center;gap:6px;padding:4px 6px;border:none;border-radius:8px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12.5px}
.kb4-pick-b:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb4-pick-b b{font-weight:600;color:var(--dsw-alias-label-primary)}
.kb4-item{display:flex;align-items:center;gap:.5em;width:100%;min-height:2.25em;margin:0;padding:.3em .8em .3em .6em;border:none;border-radius:.75em;background:none;font:inherit;font-size:1em;line-height:1.3;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left}
.kb4-item:hover{background:var(--dsw-alias-bg-layer-1)}
.kb4-item.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-brand-primary)}
.kb4-item.on .kb4-lab{font-weight:700}
.kb4-ico{flex:none;width:1.25em;height:1.25em;display:flex;align-items:center;justify-content:center}
.kb4-isvg{display:inline-flex;width:1.25em;height:1.25em;color:var(--dsw-alias-label-secondary)}
.kb4-isvg svg{display:block}
.kb4-kabyav{width:1.25em;height:1.25em;border-radius:50%;object-fit:cover;display:block}
.kb4-kabyface{display:inline-flex;align-items:center;justify-content:center;width:1.25em;height:1.25em}.kb4-kabyface>svg{width:100%;height:100%}
.kb4-lab{flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb4-end{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:16px;min-height:16px;margin-inline-start:auto}
.kb4-end .kb-rowstate{display:inline-flex;align-items:center;justify-content:center;gap:6px;margin-inline-start:0}
.kb4-end .kb-ping{margin:0}
.kb4-dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none;background:var(--dsw-alias-brand-primary)}
.kb4-badge{font-size:.95em;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}/* Demande du 28/10 : les compteurs des entrées de menu (13, 500+, 14…) sont masqués pour rendre la place au libellé. Ils RESTENT dans le DOM — un lecteur d'écran et le survol les lisent encore ; les remettre est une seule règle à retirer. */
.kb4-badge{display:none}
/* The menu no longer draws the blue attention dots (owner decision, 2026-11-25): too heavy on every row. The work itself stays where it is (Automations, Connectors, Creations), and the running spinner stays. */
.kb4-menu .kb-ping{display:none !important}
html:not([data-kb-domain="dev"]) [class*="panelRow"]:has([data-forge-glyph]){display:none !important}
/* Demande du 28/10 : le libellé « Workspaces » du pied ouvre la page Workspaces (l'écouteur de document plus bas), donc il
   s'annonce comme un lien. Rien d'autre n'est posé ici : mesuré dans la page, l'hôte masque déjà les actions du pied
   (« headerActions » et le bouton de recherche à « opacity: 0 ») et ne les révèle qu'au survol — nos règles étaient en double. */
[class*="_sectionLabel"]{cursor:pointer}
/* Label clipped at 45 % (« Espaces de trav », recette 12-10): take the free room, end in « … ». */
[class*="_sectionHeader"] > [class*="_sectionLabel"]{max-width:none;flex:1 1 auto;min-width:0;text-overflow:ellipsis}
/* A folder icon before « Workspaces » (asked 10-28): a « ::before » mask in currentColor, the theme's open folder, host DOM untouched. */
[class*="_sectionLabel"]::before{content:'';display:inline-block;flex:none;width:15px;height:15px;margin-right:7px;vertical-align:-2px;
  background-color:currentColor;
  mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/%3E%3C/svg%3E");
  mask-size:contain;mask-repeat:no-repeat;mask-position:center;
  -webkit-mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'/%3E%3C/svg%3E");
  -webkit-mask-size:contain;-webkit-mask-repeat:no-repeat;-webkit-mask-position:center}
/* Demande du 28/10 : dans le pied, les trois actions (recherche+, filtre, ajout) ET le bouton de recherche ne s'affichent
   QU'AU SURVOL de la rangée. L'hôte ne le fait pas seul — mesuré : sans ces règles, les trois icônes restent visibles au repos
   (mon premier essai les masquait, puis je les avais retirées à tort). La recherche reste visible quand elle est ouverte, sinon
   on ne pourrait plus taper dedans. */
[class*="_sectionHeader"] [class*="_headerActions"]{transition:opacity .12s var(--ds-ease-in-out)}
[class*="_sectionHeader"]:not(:hover):not(:focus-within) [class*="_headerActions"]{opacity:0;pointer-events:none}
[class*="_searchSlot"] button{transition:opacity .12s var(--ds-ease-in-out)}
[class*="_sectionHeader"]:not(:hover):not(:focus-within) [class*="_searchSlot"]:not([class*="_searchSlotExpanded"]) button{opacity:0;pointer-events:none}
/* A button that is a DIRECT child of the row (neither in « searchSlot » nor in « headerActions ») follows the same rule: it used to be our
   « Search everywhere » icon, which stayed visible alone at rest. That icon is gone (2026-11-18), the rule stays for any such button. */
[class*="_sectionHeader"] > button{transition:opacity .12s var(--ds-ease-in-out)}
[class*="_sectionHeader"]:not(:hover):not(:focus-within) > button{opacity:0;pointer-events:none}
@media (pointer:coarse){.kb4-item,.kb4-newchat{min-height:44px}}
/* The menu is drawn in em of the chat text size (the engine keeps it in --dsh-content-font-size on <body>, 12 to 17 px): one setting, General › Font size,
   sets the chat and the menu, and a smaller size gives a denser menu. The blocks of the shell around it are measured the same way (calc on --kb-u):
   the logo row was 60px for a 24px logo, the section header 36px, a workspace row 34px against 14px text. Touch screens keep their 44px targets. */
body{--kb-u:var(--dsh-content-font-size,13px)}
/* The engine draws its own 60px logo row after this file with the same weight, so the rule names the open sidebar (not the collapsed one, nor the Windows title bar, which size the row themselves). */
html:not([data-windows-titlebar]) [class*="_root"]:not([class*="_collapsed"]) > [class*="_logoRow"]{box-sizing:border-box;height:calc(var(--kb-u)*3.2);min-height:0;padding-block:0;margin-bottom:0;align-items:center}
[class*="_regionArea"] [class*="_sectionHeader"]{height:calc(var(--kb-u)*2.4);margin-top:calc(var(--kb-u)*.35);margin-bottom:0}
[class*="_regionArea"] [class*="_sectionLabel"]{font-size:calc(var(--kb-u)*.95)}
[class*="_regionArea"] [class*="_treeBody"] [class*="_projectRow"]{height:calc(var(--kb-u)*2.4);font-size:var(--kb-u)}
[class*="_regionArea"] [class*="_treeBody"] [class*="_sessionRow"]{height:calc(var(--kb-u)*2.2);font-size:var(--kb-u)}
[class*="_regionArea"] [class*="_treeBody"] [class*="_title"]{font-size:var(--kb-u);line-height:1.35}
[class*="_regionArea"] [class*="_sessionOverflowButton"]{height:calc(var(--kb-u)*2);font-size:calc(var(--kb-u)*.92)}
@media (pointer:coarse){[class*="_regionArea"] [class*="_treeBody"] [class*="_projectRow"],[class*="_regionArea"] [class*="_treeBody"] [class*="_sessionRow"]{height:44px}}
[class*="collapsed"] .kb4-menu .kb4-lab,[class*="collapsed"] .kb4-menu .kb4-badge,[class*="collapsed"] .kb4-menu .kb4-ncol,[class*="collapsed"] .kb4-menu .kb4-chev,[class*="collapsed"] .kb4-menu .kb4-end:empty{display:none !important}
[class*="collapsed"] .kb4-menu .kb4-split{width:36px;margin:8px auto;border-radius:12px}
/* Rail replie : DSH donne a la ligne hote la taille d'un bouton (36px,
   min-height:36px) et centre verticalement son contenu. Le menu du plugin
   (New chat + tous les items, ~210px) etait donc centre sur cette ligne : son
   premier element passait au-dessus de l'ecran (bouton New chat coupe a y=-21).
   On aligne la ligne en haut et on la laisse prendre la hauteur de son contenu. */
[class*="collapsed"] [class*="panelRow"]:has(.kb4-menu){align-items:flex-start !important;justify-content:flex-start !important;min-height:0 !important;height:auto !important;overflow:visible !important}
[class*="collapsed"] .kb4-menu{flex:0 0 auto;min-height:0;padding-bottom:2px}
[class*="collapsed"] .kb4-menu .kb4-ncwrap{height:auto}
[class*="collapsed"] .kb4-menu .kb4-ncwrap{width:36px;margin:0 auto}
[class*="collapsed"] .kb4-menu .kb4-split .kb4-newchat{width:36px;height:36px;margin:0;padding:0;justify-content:center;border-radius:12px}
[class*="collapsed"] .kb4-menu .kb4-split .kb4-chevbtn{display:none}
[class*="collapsed"] .kb4-menu .kb4-pick{display:none}
[class*="collapsed"] .kb4-menu .kb4-newchat{width:36px;height:36px;margin:8px auto;padding:0;justify-content:center;border-radius:12px}
[class*="collapsed"] .kb4-menu .kb4-newchat .kb4-plus{width:36px;height:36px;background:transparent}
[class*="collapsed"] .kb4-menu .kb4-newchat .kb4-nct{display:none !important}
[class*="collapsed"] .kb4-menu .kb4-item{width:36px;height:36px;margin:1px auto;padding:0;justify-content:center;gap:0;border-radius:12px;position:relative}
[class*="collapsed"] .kb4-menu .kb4-end{position:absolute;z-index:1;top:2px;inset-inline-end:2px;width:8px;height:8px;min-width:0;min-height:0;margin:0;gap:0}
[class*="collapsed"] .kb4-menu .kb4-end .kb-ping,[class*="collapsed"] .kb4-menu .kb4-end .kb4-dot{width:6px;height:6px}
[class*="collapsed"] .kb4-menu .kb4-end .kb-ping::after{display:none}
[class*="collapsed"] .kb4-menu .kb4-ico{width:auto}
[class*="collapsed"] [class*="panelRow"]:has([data-forge-glyph]){position:relative}
[class*="collapsed"] [class*="panelRow"]:has([data-forge-glyph]) > [class*="panelTrailing"]{position:absolute;z-index:1;top:1px;inset-inline-end:1px;display:flex;align-items:center;justify-content:center;max-width:22px;pointer-events:none}
[class*="collapsed"] [class*="panelRow"]:has([data-forge-glyph]) > [class*="panelTrailing"] [data-slot="sidebar.panellist.trailing"] > :where(:not([data-slot-item])),
[class*="collapsed"] [class*="panelRow"]:has([data-forge-glyph]) > [class*="panelTrailing"] [data-slot="sidebar.panellist.trailing"] > :where([data-slot-item]) > *{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-width:14px;max-width:22px;height:14px;padding:0 3px;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-size:10px;line-height:1;font-variant-numeric:tabular-nums;overflow:hidden}
/* The goal-progress card is text in a card: in the 44 px icon rail only clipped fragments of it showed (A5-29). */
[class*="collapsed"] .kbp-bar{display:none}
.kb4-pagehead{font-size:14px;font-weight:700;letter-spacing:.02em;color:var(--dsw-alias-label-primary);padding:2px 0 12px}
.kb4-tab{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:999px;font-size:13.5px;cursor:pointer;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.kb4-tab:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}
.kb4-tab.on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.kbg-av-ws{background:var(--dsw-alias-bg-layer-2)}
.kbg-av-file{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kbg-drawer{position:fixed;top:0;left:0;bottom:0;width:min(1150px,78vw);z-index:60;background:var(--dsw-alias-bg-base);border-right:1px solid var(--dsw-alias-border-l2);pointer-events:auto;overflow:hidden;display:flex;flex-direction:column}
.kbg-collapse{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:8px;width:30px;height:30px;font:inherit;font-size:14px;cursor:pointer;flex:none}
.kbg-collapse:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.kbg-drawer .kbg-root{padding:16px 18px 30px;max-width:none}
.kbg-detailtitle{display:flex;flex-direction:column;gap:2px;min-width:0}.kbg-form{display:flex;flex-direction:column;gap:12px;max-width:780px}.kbg-field{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--dsw-alias-label-secondary);flex:1;min-width:0}.kbg-input{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none;min-width:0;width:100%}.kbg-input:focus{border-color:var(--dsw-alias-brand-primary)}.kbg-input:disabled{opacity:0.5;cursor:not-allowed}.kbg-fieldrow{display:grid;grid-template-columns:repeat(4,minmax(150px,1fr));gap:10px;align-items:end}.kbg-idrow{grid-template-columns:minmax(90px,120px) 1fr minmax(60px,80px)}.kbg-rolesedit{display:flex;flex-direction:column;gap:8px}.kbg-roleedit{display:grid;grid-template-columns:130px 1fr 1fr;gap:8px;align-items:center}.kbg-roleedit .kbg-input{flex:1}.kbg-roleedit .kbg-roleid{flex:none;width:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kbg-color{padding:2px;height:36px;cursor:pointer}
.kbg-grid{display:flex;flex-direction:column;gap:8px}
.kbg-card{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px}
.kbg-card .kbg-desc,.kbg-card .kbg-cta{display:none}
.kbg-card .kbg-cardhead{flex:1;min-width:0}
.kbg-card .kbg-stats{margin-left:auto;gap:8px;flex:none}
.kbg-card .kbg-roles{flex-basis:100%}
.kbg-back{background:none;border:none;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;padding:2px 0;margin-bottom:8px;text-align:left}
.kbg-back:hover{color:var(--dsw-alias-label-primary)}
.kbg-talk:disabled,.kbg-open:disabled{opacity:0.45;cursor:not-allowed}.kbg-yaml{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:auto;max-height:420px;white-space:pre;margin:0}
/* (28/09, audit) Gabarit commun : mêmes padding et même centrage 1084px que
   .kb8-page — le titre de Livrables/Ressources s'aligne sur les autres pages. */
.kbg-root{padding:30px 28px 36px;padding-left:max(28px,calc((100% - 1084px) / 2));padding-right:max(28px,calc((100% - 1084px) / 2));box-sizing:border-box;width:100%;max-width:none;font:inherit}
.kbg-title{font-size:30px;font-weight:700;letter-spacing:-.015em;color:var(--dsw-alias-label-primary)}
.kbg-sub{margin-top:8px;font-size:14.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);max-width:660px}
.kbg-search{margin-top:24px;display:flex;align-items:center;gap:10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:11px 14px;max-width:640px}
.kbg-search input{flex:1;min-width:0;border:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;outline:none}
.kbg-search input::placeholder{color:var(--dsw-alias-label-secondary)}
.kbg-chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.kbg-chip{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:999px;padding:7px 16px;font:inherit;font-size:13.5px;cursor:pointer}
.kbg-chip:hover{border-color:var(--dsw-alias-border-l2)}
.kbg-chip-on{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-inverted)}
.kbg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px;margin-top:24px}
/* The Themes page (kb-themes-gallery): cards with a drawn cover, a theme page, the plan as a dialog. DSH tokens only; the cover is art on the theme's own colour. */
.kbgal-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;margin:22px 0 0;padding:0;list-style:none}
.kbgal-li{display:flex;min-width:0}
.kbgal-card{display:flex;flex-direction:column;width:100%;padding:0;text-align:left;font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;overflow:hidden;cursor:pointer}
.kbgal-card:hover{border-color:var(--dsw-alias-border-l2)}
.kbgal-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbgal-cover{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.kbgal-art{display:block;width:100%;height:100%}
.kbgal-img{object-fit:cover}
.kbgal-next{margin-top:30px}
.kbgal-ngrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin:0;padding:0;list-style:none}
.kbgal-nli{display:flex;flex-direction:column;min-width:0;border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.kbgal-ncover{display:block;aspect-ratio:16/10;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.kbgal-nname{display:flex;justify-content:space-between;gap:8px;padding:7px 10px;font-size:12.5px;color:var(--dsw-alias-label-primary)}
.kbgal-ctag{position:absolute;left:10px;top:10px;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:600;background:rgba(255,255,255,.9);color:#1d1d1f}
.kbgal-cok{position:absolute;right:10px;bottom:10px;padding:2px 9px;border-radius:999px;font-size:11.5px;font-weight:600;background:#1d1d1f;color:#fff}
.kbgal-cadd{background:rgba(255,255,255,.9);color:#1d1d1f}
.kbgal-body{display:flex;flex-direction:column;gap:5px;padding:12px 14px 14px;min-width:0}
.kbgal-name{font-size:15px;font-weight:650;color:var(--dsw-alias-label-primary)}
.kbgal-line{font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.9em}
.kbgal-foot{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbgal-sw{display:inline-flex;align-items:center;gap:6px}
.kbgal-sw i{display:inline-block;width:10px;height:10px;border-radius:50%}
.kbgal-muted{color:var(--dsw-alias-label-secondary);font-size:13.5px;line-height:1.5}
.kbgal-add{margin-top:34px;padding-top:14px;border-top:1px solid var(--dsw-alias-border-l1);display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;font-size:13px}
.kbgal-link{border:0;background:transparent;padding:0;font:inherit;font-weight:600;color:var(--dsw-alias-label-primary);cursor:pointer;text-decoration:underline}
.kbgal-link:hover{color:var(--dsw-alias-brand-primary)}
.kbgal-crumb{margin:2px 0 14px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbgal-crl{background:none;border:none;padding:0;font:inherit;color:var(--dsw-alias-label-secondary);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.kbgal-crl:hover{color:var(--dsw-alias-label-primary)}
.kbgal-thead{display:grid;grid-template-columns:minmax(150px,230px) minmax(0,1fr) auto;gap:20px;align-items:start}
.kbgal-cover-lg{border-radius:14px}
.kbgal-ttext{min-width:0}
.kbgal-h2{margin:0 0 4px;font-size:22px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbgal-counts{margin:10px 0 0;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbgal-cta{display:flex;flex-direction:column;gap:8px;align-items:stretch;min-width:150px}
.kbgal-banner{margin-top:16px;padding:10px 14px;border-radius:12px;font-size:13px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary)}
.kbgal-sech{display:flex;align-items:center;gap:8px;margin:26px 0 10px;font-size:14px;font-weight:650;color:var(--dsw-alias-label-primary)}
.kbgal-tag{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.kbgal-tagok{margin-left:auto;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}
.kbgal-ok{color:var(--dsw-alias-state-success-primary);border:1px solid var(--dsw-alias-state-success-primary)}
.kbgal-warn{color:var(--dsw-alias-state-warn-primary);border:1px solid var(--dsw-alias-state-warn-primary)}
.kbgal-plist{display:flex;flex-direction:column;gap:8px}
.kbgal-pl{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.kbgal-pico{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);flex:none}
.kbgal-pbody{min-width:0;display:flex;flex-direction:column;gap:2px;font-size:14px;color:var(--dsw-alias-label-primary)}
.kbgal-pbody small{font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kbgal-kit{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.kbgal-kcard{padding:12px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);min-width:0}
.kbgal-kcard h4{margin:0 0 8px;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-secondary)}
.kbgal-tags{display:flex;flex-wrap:wrap;gap:6px}
.kbgal-veil{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.45)}
.kbgal-dlg{width:min(720px,100%);max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box;padding:22px 24px;border-radius:18px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);outline:none;box-shadow:0 24px 60px rgba(0,0,0,.28)}
.kbgal-dlg h3{margin:0 0 8px;font-size:17px;font-weight:700}
.kbgal-dlg p{margin:0 0 12px;font-size:13.5px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.kbgal-gh{margin:10px 0 4px;font-size:11.5px;font-weight:650;letter-spacing:.04em;text-transform:none;color:var(--dsw-alias-label-secondary)}
.kbgal-dhead{display:flex;align-items:center;gap:14px;margin-bottom:12px}
.kbgal-dhead h3{margin:0 0 4px}
.kbgal-dhead p{margin:0}
.kbgal-dthumb{display:block;width:56px;height:56px;border-radius:14px;overflow:hidden;flex:none;background:var(--dsw-alias-bg-layer-2)}
.kbgal-dsec{margin:14px 0 0}
.kbgal-pills{display:flex;flex-wrap:wrap;gap:8px}
.kbgal-pill{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbgal-pill-warn{border-color:var(--dsw-alias-state-warn-primary)}
.kbgal-pill-s{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-state-success-primary)}
.kbgal-pill-warn .kbgal-pill-s{color:var(--dsw-alias-state-warn-primary)}
.kbgal-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.kbgal-tile{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);min-width:0}
.kbgal-tico{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);flex:none}
.kbgal-tbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;font-size:14px}
.kbgal-tbody small{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbgal-always{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;color:var(--dsw-alias-label-secondary);flex:none}
.kbgal-switch{position:relative;flex:none;width:40px;height:24px;padding:0;border:none;border-radius:999px;background:var(--dsw-alias-border-l2);cursor:pointer;transition:background .15s}
.kbgal-switch.on,.kbgal-switch.part{background:var(--dsw-alias-brand-primary)}
.kbgal-switch.part{opacity:.6}
.kbgal-knob{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .15s}
.kbgal-switch.on .kbgal-knob,.kbgal-switch.part .kbgal-knob{transform:translateX(16px)}
.kbgal-switch:disabled{opacity:.4;cursor:not-allowed}
.kbgal-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbgal-custom-btn{display:inline-flex;align-items:center;gap:6px;margin:14px 0 0;padding:4px 2px;border:none;background:none;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbgal-custom-btn:hover{color:var(--dsw-alias-label-primary)}
.kbgal-chev{display:inline-flex;transition:transform .15s}
.kbgal-chev.open{transform:rotate(180deg)}
.kbgal-custom{margin:8px 0 0;padding:6px 4px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kbgal-dgroup{display:flex;flex-direction:column;gap:2px;margin:8px 0}
.kbgal-crow{display:flex;align-items:center;gap:10px;padding:5px 2px;font-size:13px;min-width:0}
.kbgal-cname{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbgal-cfile{margin-left:auto;font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;text-align:right}
.kbgal-consent{display:flex;align-items:center;gap:12px;margin:16px 0 0;padding:12px 14px;border-radius:14px;background:var(--dsw-alias-bg-layer-2);font-size:13px;line-height:1.45;color:var(--dsw-alias-label-primary)}
.kbgal-okbadge{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-layer-1);flex:none}
.kbgal-okbadge-warn{background:var(--dsw-alias-state-warn-primary)}
@media (max-width:640px){.kbgal-tiles{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.kbgal-switch,.kbgal-knob,.kbgal-chev{transition:none}}
.kbgal-acts{display:flex;justify-content:flex-end;gap:10px;margin-top:14px;flex-wrap:wrap}
.kbgal-rlines{display:flex;flex-direction:column;gap:2px;margin:10px 0}
.kbgal-rline{display:flex;justify-content:space-between;gap:12px;padding:6px 10px;border-radius:8px;font-size:13.5px}
.kbgal-rline:nth-child(odd){background:var(--dsw-alias-bg-layer-2)}
@media (max-width:760px){.kbgal-thead{grid-template-columns:minmax(0,1fr)}.kbgal-cta{flex-direction:row;flex-wrap:wrap}.kbgal-cover-lg{max-width:320px}}
.kbg-card{display:flex;flex-direction:column;gap:10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:16px;padding:20px}
.kbg-cardhead{display:flex;align-items:center;gap:12px}
.kbg-avatar{width:46px;height:46px;border-radius:13px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:700;font-size:15px;flex:none}
.kbg-kname{font-size:17px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbg-kmeta{margin-top:3px;font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbg-desc{font-size:13.5px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.kbg-stats{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.kbg-pill{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:3px 10px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.kbg-fav{margin-left:auto;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:16px;cursor:pointer;padding:2px 6px;border-radius:6px}
.kbg-fav:hover{background:var(--dsw-alias-bg-layer-2)}
.kbg-fav.on{color:var(--dsw-alias-state-warn-primary)}
.kbg-pin{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:13px;cursor:pointer;padding:2px 5px;border-radius:6px;opacity:.5}
.kbg-pin.on{opacity:1;color:var(--dsw-alias-brand-primary)}
.kbg-docrow{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:9px;align-items:center;padding:5px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.kbg-docrow:first-of-type{border-top:none}
.kbg-docico{width:20px;text-align:center;flex:none;font-size:12px}
.kbg-docname{font-size:12.5px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbg-dockey{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbg-roles{display:flex;flex-direction:column;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}
.kbg-role{display:flex;align-items:center;gap:8px;padding:4px 0;font-size:12px}
.kbg-roleid{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-primary)}
.kbg-rolenote{color:var(--dsw-alias-label-secondary);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbg-roleok{color:var(--dsw-alias-label-secondary);font-size:11px}
.kbg-roleok.ok{color:var(--dsw-alias-state-success-primary)}
.kbg-cta{display:flex;gap:8px;margin-top:auto}
.kbg-open{flex:none;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:9px;padding:7px 12px;font:inherit;font-size:12.5px;cursor:pointer}
.kbg-open:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.kbg-talk{flex:1;border:none;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-inverted);border-radius:9px;padding:8px 14px;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.kbg-talk:hover{filter:brightness(1.08)}
.kbg-add{border:1.5px dashed var(--dsw-alias-border-l2);border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:8px;align-items:flex-start;justify-content:center;color:var(--dsw-alias-label-secondary)}
.kbg-addplus{width:40px;height:40px;border-radius:11px;border:1px solid var(--dsw-alias-border-l2);display:flex;align-items:center;justify-content:center;font-size:19px}
.kbg-addtitle{font-size:15.5px;font-weight:700;color:var(--dsw-alias-label-primary)}
.kbg-adddesc{font-size:13px;line-height:1.5}
.kbg-note{margin-top:16px;font-size:12px;color:var(--dsw-alias-label-secondary)}
[class*="panelRow"]:has(.kb4-menu){padding:0 !important;margin:0 !important;background:transparent !important;border:none !important;border-radius:0 !important;overflow:visible;gap:0}
[class*="panelRow"]:has(.kb4-menu):hover{background:transparent !important}
[class*="panelRow"]:has(.kb4-menu) > [class*="panelGlyph"]{display:contents}
[class*="panelRow"]:has(.kb4-menu) > [class*="panelTitle"]{display:none !important}
/* The box around our menu is one panel entry of the shell: its hover and « current page » tones painted a block behind every row, and its empty
   trailing box kept room at the right of them under a mouse. Our rows paint their own tones and take the full width. */
[class*="panelEntry"]:has(.kb4-menu){background:transparent !important}
[class*="panelRow"]:has(.kb4-menu) > [class*="panelTrailing"]:not(:has([data-slot] > :where(:not([data-slot-item])), :where([data-slot-item]) > *)){display:none !important}
.kb6-line2{font-family:ui-monospace,Menlo,monospace;font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbg-root{max-height:100%;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
.kb6-viewctl{display:inline-flex;gap:2px;margin-left:auto;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-2)}
.kb6-viewbtn{display:inline-flex;align-items:center;gap:6px;min-width:26px;height:26px;border-radius:7px;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:600;line-height:1;cursor:pointer;padding:0 8px}
.kb6-viewbtn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1)}
/* Le mode actif porte son libelle : deux icones voisines se ressemblaient trop
   (releve capture : impossible de dire lequel des deux etait actif). */
.kb6-viewbtn .kb6-viewlab{display:none;white-space:nowrap}
.kb6-viewbtn.on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);padding:0 11px}
.kb6-viewbtn.on .kb6-viewlab{display:inline}
.kb6-pager{display:flex;align-items:center;gap:10px;justify-content:center;margin-top:12px}
.kb6-pgbtn{width:26px;height:26px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;line-height:1}
.kb6-pgbtn:disabled{opacity:.35;cursor:default}
.kb6-pglabel{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.kb6-lrows{display:flex;flex-direction:column;gap:6px}
.kb6-lrow{display:flex;align-items:center;gap:10px;padding:9px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);cursor:pointer}
.kb6-lrow:hover{border-color:var(--dsw-alias-border-l2)}
.kb6-lrowname{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb6-lrowsub{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb6-lrow:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kb6-lrow .kb6-lrowname{flex:0 1 auto;min-width:0}
.kb6-lrow .kb6-type{flex:none}
/* One row = thumbnail · text (the name takes what is left) · actions. A narrow column never squeezes the name: the
   container query drops the quick actions first (they stay in the ⋯ menu), then the type pill. */
.kb6-lrows{container-type:inline-size}
.kb6-lmain{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}
.kb6-ltop{display:flex;align-items:center;gap:8px;min-width:0}
.kb6-lacts{display:flex;align-items:center;gap:2px;flex:none;margin-inline-start:auto}
.kb6-lacts .kb6-cbtn{width:30px;height:30px;border-radius:8px}
.kb6-lacts .kb6-menu-wrap{margin-left:0}
.kb6-lacts .kb6-menu-btn{width:30px;height:30px;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center}
.kb6-lacts .kb6-menu-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb6-lrow .kb6-pinbtn.on{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
@media (hover:hover){
.kb6-lrow .kb6-lact-h:not(.on),.kb6-lrow .kb6-lacts .kb6-menu-btn{opacity:0;transition:opacity .12s}
.kb6-lrow:hover .kb6-lact-h,.kb6-lrow:focus-within .kb6-lact-h,.kb6-lrow:hover .kb6-lacts .kb6-menu-btn,.kb6-lrow:focus-within .kb6-lacts .kb6-menu-btn,.kb6-lrow:has(.kb6-menu) .kb6-lacts .kb6-menu-btn{opacity:1}
}
@container (max-width:520px){
.kb6-lrow{padding:8px 10px;gap:8px}
.kb6-lacts .kb6-lact-h:not(.on){display:none}
}
@container (max-width:340px){
.kb6-lrow .kb6-ltop .kb6-type{display:none}
}
.kb6-lrow .kb6-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:6px 10px;font-size:12px}
.kb6-lrow .kb6-btn:disabled{opacity:.4;cursor:default}
.kb6-tinfo{display:flex;flex-direction:column;gap:14px;margin-top:12px}
.kb6-tinfohead{display:flex;align-items:center;gap:14px}
.kb6-tinfoname{font-size:22px;font-weight:800;letter-spacing:-.01em;color:var(--dsw-alias-label-primary)}
.kb6-tinfomission{font-size:14px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.kb6-tinfostats{display:flex;gap:8px;flex-wrap:wrap}
.kb6-tinforoles{display:flex;flex-direction:column;gap:6px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;background:var(--dsw-alias-bg-layer-1)}
.kb6-tinfosec{display:flex;flex-direction:column;gap:6px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px 14px;background:var(--dsw-alias-bg-layer-1)}
.kb6-tinfolabel{font-size:12px;font-weight:700;color:var(--dsw-alias-label-secondary);}
.kb6-tinfoactions{display:flex;gap:8px;flex-wrap:wrap}
.kb6-frame{width:100%;height:520px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-document-preview, var(--dsw-alias-bg-base))}
.kb6-cell-key{flex:0 0 38%;font-weight:700;color:var(--dsw-alias-label-primary)}
/* Data view: the rows as a table, the fields as a tree; the source is one button away. */
.kb-dview{display:flex;flex-direction:column;gap:12px}
.kb-dbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.kb-dbar .grow{flex:1}
.kb-dsum{font-weight:600;color:var(--dsw-alias-label-primary)}
.kb-dwrap{overflow:auto;max-height:560px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.kb-dtbl{border-collapse:collapse;width:100%;font-size:12.5px}
.kb-dtbl th{position:sticky;top:0;text-align:start;font-weight:600;white-space:nowrap;padding:8px 12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-bottom:1px solid var(--dsw-alias-border-l1)}
.kb-dtbl td{padding:7px 12px;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:top;color:var(--dsw-alias-label-secondary);border-bottom:1px solid var(--dsw-alias-border-l1)}
.kb-dtbl tr:last-child td{border-bottom:none}
.kb-dtree{padding:6px 8px}
.kb-dkv{display:grid;grid-template-columns:minmax(90px,30%) minmax(0,1fr);gap:12px;padding:6px 8px;border-radius:8px;font-size:12.5px}
.kb-dkv:hover{background:var(--dsw-alias-bg-layer-2)}
.kb-dk{font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kb-dv{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kb-dv.num{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.kb-dv.bool,.kb-dv.nul{font-family:ui-monospace,Menlo,monospace;font-size:12px}
.kb-dm{color:var(--dsw-alias-label-secondary);font-size:12px;margin-inline-start:10px;font-weight:400}
.kb-dnode>summary{cursor:pointer;padding:6px 8px;border-radius:8px;font-size:12.5px}
.kb-dnode>summary:hover{background:var(--dsw-alias-bg-layer-2)}
.kb-dkids{margin-inline-start:14px;padding-inline-start:10px;border-inline-start:1px solid var(--dsw-alias-border-l1)}
.kb-dmore{padding:4px 8px}
.kb6-pre{margin:0;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-primary);overflow:auto;max-height:560px;white-space:pre}
.kb6-head{margin:0 0 16px}
/* Skills page: the component (another bundle) draws the page's only title in its header row, like Connectors. */
/* (28/09, audit) margin:0 — le h1 gardait la marge UA (17,4px) que le div
   de Livrables n'a pas : 15px d'écart de hauteur de titre entre pages. */
.kb6-title{margin:0;font-size:26px;font-weight:800;color:var(--dsw-alias-label-primary);letter-spacing:-.01em;line-height:1.25}
/* Onglets principaux SOULIGNÉS (maquettes « Kybers épuré » v2 + « Resources »,
   29/09) : rangée à filet bas, actif souligné 2px — jamais des pilules. */
.kb6-utabs{display:flex;gap:28px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kb6-utab{border:0;background:transparent;padding:0 0 12px;font-size:15px;font-weight:500;color:var(--dsw-alias-label-secondary);cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
.kb6-utab:hover{color:var(--dsw-alias-label-primary)}
.kb6-utab.on{font-weight:600;color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-label-primary)}
/* (28/09, audit) Sous-titre unifié : même corps 13px que .kb8-sub /
   (le sous-titre des Automations vit maintenant dans son guide « ? ») — une seule taille de sous-titre par page. */
.kb6-desc{margin-top:6px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);max-width:62ch}
/* (28/09, template) The « Connections » title lives in the composio bundle, which defines .kb7-h1 its own way: this scoped rule
   (specificity 0-2-0) fixes the heading whatever the injection order. The core no longer carries a copy of the .kb7-* sheet (audit A1-04):
   only the composio bundle draws these classes, and the .kbg-root rules below are the page frame's overrides of them. */
/* (01/10, parité Ressources) Titre d'onglet 20/700 + sous-titre 13, mêmes
   gouttières que l'onglet Skills (.kbs-h1 / .kbs-sub) : le titre et la rangée de
   contrôles ne bougent plus d'un onglet à l'autre. */
.kbg-root .kb7-h1{margin:0;font-size:20px;line-height:1.3;font-weight:700;letter-spacing:-.01em;color:var(--dsw-alias-label-primary)}
.kbg-root .kb7-sub{margin:4px 0 0;font-size:13px;line-height:1.5;opacity:1;color:var(--dsw-alias-label-secondary);max-width:720px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbg-root .kb7-ctlrow .kb6-toolbar{margin:0}
.kbg-root .kb7-head{gap:4px}
.kbg-root .kb7-root{gap:16px;padding:0 0 24px}
.kb6-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(224px,1fr));gap:12px;align-items:stretch}
.kb6-card{border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;display:flex;flex-direction:column;height:100%}
.kb6-card:hover{border-color:var(--dsw-alias-border-l2)}
/* Aperçu PLEIN-BORD (26/09 : « pas de double bordure ») : l'aperçu occupe le
   haut de la carte sans marge ni bord propre — le seul contour est celui de
   la carte. Hauteur réduite (« moins grand »). */
.kb6-prev{height:88px;margin:0;border:none;border-radius:0;padding:10px 12px;overflow:hidden;background:var(--dsw-alias-bg-base);cursor:pointer;display:flex;flex-direction:column;gap:5px}
/* Menu ⋯ non rogné (28/09 — « on ne voit pas tous les éléments du menu ») :
   le overflow:hidden de la carte (coins arrondis) coupait 6 des 8 items du
   menu. Pendant qu'un menu est ouvert, la carte cesse de rogner. */
.kb6-card:has(.kb6-menu){overflow:visible}
.kb6-dots{display:flex;gap:4px}
.kb6-dots span{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-border-l2)}
.kb6-prevtitle{font-size:12.5px;font-weight:700;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb6-line{height:8px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);flex:none}
.kb6-prev-html .kb6-line{background:#c9d9ec}
.kb6-prev-js .kb6-line{background:#e4d9bd}
.kb6-prev-doc .kb6-line{background:#ddd0ec}
.kb6-prev-data .kb6-line{background:#cfe0d3}
.kb6-prev-other .kb6-line{background:var(--dsw-alias-border-l1)}
/* ── Cartes riches (demande 26/09) : code coloré, tableur, PDF, média,
   miniapp visuelle, bouton « x more files ». Surfaces et textes en tokens
   natifs (--dsw-alias-*) ; seules les TEINTES de coloration sont fixes,
   même palette que les pastilles de type déjà posées plus haut. ── */
.kb6-codeln{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;line-height:1.4;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbc-tag{color:#fb923c}.kbc-attr{color:#a5b4fc}.kbc-str{color:#34d399}.kbc-num{color:#fbbf24}.kbc-kw{color:#e879f9}.kbc-dim{color:var(--dsw-alias-label-secondary)}
.kb6-sheet{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.kb6-sheet-row{display:flex;border-bottom:1px solid var(--dsw-alias-border-l1)}
.kb6-sheet-row:last-of-type{border-bottom:none}
.kb6-sheet-letters{background:var(--dsw-alias-bg-layer-2)}
.kb6-cell{flex:1;min-width:0;padding:2px 7px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-right:1px solid var(--dsw-alias-border-l1)}
.kb6-cell:last-child{border-right:none}
.kb6-cell-letter{text-align:center;color:var(--dsw-alias-label-secondary);opacity:.7;font-size:8.5px;padding:1px 7px}
.kb6-sheet-head .kb6-cell{background:rgba(16,185,129,0.14);color:var(--dsw-alias-label-primary);font-weight:700}
.kb6-sheet-bar{display:flex;align-items:center;gap:6px;padding:2px 7px;background:var(--dsw-alias-bg-layer-2);border-top:1px solid var(--dsw-alias-border-l1);margin-top:auto}
.kb6-sheet-tab{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:700;padding:2px 9px;border-radius:4px 4px 0 0;background:rgba(16,185,129,0.18);color:#34d399}
.kb6-pdfpage{flex:1;min-height:0;margin:2px 10px 0;background:var(--dsw-alias-bg-document-preview,#fff);border-radius:6px 6px 0 0;box-shadow:0 6px 18px rgba(0,0,0,.28);padding:10px 12px;display:flex;flex-direction:column;gap:5px;overflow:hidden}
.kb6-pdf-h{font-size:10.5px;font-weight:800;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kb6-pdf-l{display:flex;align-items:center;gap:7px;flex:none}
.kb6-pdf-dot{width:3.5px;height:3.5px;border-radius:50%;background:#64748b;flex:none}
.kb6-pdf-t{font-size:9.5px;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
.kb6-pdf-skel{height:5px;border-radius:3px;background:#e2e8f0}
.kb6-media{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:var(--dsw-alias-bg-layer-2)}
.kb6-wave{display:flex;align-items:center;gap:3px;height:28px}
.kb6-wave i{width:3px;border-radius:2px;background:currentColor;opacity:.75;flex:none}
.kb6-vframe{width:88%;aspect-ratio:16/9;max-height:52px;border-radius:8px;background:color-mix(in srgb,currentColor 12%,transparent);border:1px solid var(--dsw-alias-border-l1);display:flex;align-items:center;justify-content:center}
.kb6-mrow{display:flex;align-items:center;gap:9px;width:82%}
.kb6-playbtn{width:26px;height:26px;border-radius:50%;border:1.5px solid currentColor;display:flex;align-items:center;justify-content:center;flex:none}
.kb6-playbtn.sm{width:22px;height:22px}
.kb6-playtri{width:0;height:0;border-left:8px solid currentColor;border-top:5px solid transparent;border-bottom:5px solid transparent;margin-left:2px}
.kb6-mtrack{flex:1;height:4px;border-radius:2px;background:var(--dsw-alias-border-l1);position:relative;overflow:hidden}
.kb6-mfill{position:absolute;left:0;top:0;bottom:0;width:34%;border-radius:2px;background:currentColor;opacity:.85}
.kb6-mtime{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;color:var(--dsw-alias-label-secondary);flex:none}
.kb6-arc{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;background:var(--dsw-alias-bg-layer-2)}
.kb6-arc-ico{width:56px;height:38px;border-radius:10px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1)}
.kb6-arc-ico.kb8-sl-stage svg{width:46px;height:32px}
.kb6-prev-mini{padding:0}
.kb-srcblock{display:flex;flex-direction:column;gap:12px;margin:4px 0 14px}
.kb-srchome{align-self:flex-start}
.kb6-prev-src{justify-content:flex-start}
.kb-src-sub{font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.kb-src-when{font-size:12px;color:var(--dsw-alias-label-tertiary)}
/* Les aperçus VIVANTS (iframe html/md, visuel miniapp) occupent le média
   PLEIN CADRE : le padding du conteneur faisait une margine autour du contenu
   (demande du 27/09). :has cible le porteur sans toucher au repli « code ». */
.kb6-prev:has(.kb6-live),
.kb6-prev:has(.kb6-minivis){padding:0}
.kb6-minivis{position:relative;height:100%;min-height:0;border-radius:8px;overflow:hidden;background:var(--dsw-alias-bg-base);pointer-events:none;display:flex;align-items:center}
/* max-width:none: the phone sheet caps every box of a page at its container (max-width:100%); this one is 1200 px on purpose, and
   is scaled down into the card: capped at the card's 332 px it was scaled to a 92 px stamp (A4-31). */
.kb6-minivis-in{width:1200px;max-width:none;flex:none;transform:scale(.25);transform-origin:0 50%}
/* ── Rendu vivant (html / markdown) : le livrable TEL QU'IL S'AFFICHE — une
   iframe sandboxée (aucun script, aucune navigation) du vrai document,
   réduite à l'échelle de la carte. Le code coloré n'est plus que le repli de
   lecture. pointer-events:none : le clic ouvre la popup, comme les autres
   cartes. ── */
.kb6-live{position:relative;height:100%;min-height:0;border-radius:0;overflow:hidden;background:var(--dsw-alias-bg-base);display:flex;align-items:flex-start;pointer-events:none}
.kb6-live-in{width:1200px;max-width:none;flex:none;transform:scale(.25);transform-origin:0 0}
.kb6-live-frame{width:1200px;height:440px;border:0;background:#fff;display:block;pointer-events:none}
.kb6-more{display:flex;align-items:center;gap:9px;margin:16px auto 4px;padding:9px 20px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.kb6-more:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.kb6-morechev{font-size:13px;line-height:1;color:var(--dsw-alias-label-secondary)}
/* Barre d'EN-TÊTE de carte (maquette 26/09 : cartes = barre fine + média
   plein-cadre) : plus de rangée d'actions massue sous l'aperçu, plus aucun
   padding de corps — les actions vivent dans la barre, révélées au survol. */
.kb6-cardrow{display:flex;align-items:center;gap:8px;height:36px;padding:0 10px;flex:none;border-bottom:1px solid var(--dsw-alias-border-l1)}
/* Constat 28/09 : popup/localiser/épingle réservaient 72 px en permanence —
   sur une carte de 274 px, le nom tombait à 42 px (« inde… »). Au repos ces
   trois boutons ne réservent plus rien. Le ⋯ (kb6-menu-wrap) reste TOUJOURS
   en place : cliquable au repos, et son menu ne doit jamais être écrêté par
   un width:0 quand la souris descend vers le menu ouvert (régression
   « le clic sur les 3 points ne fait rien », corrigée 28/09). */
@media (hover:hover){
.kb6-cardrow .kb6-cbtn{opacity:0;pointer-events:none;width:0;min-width:0;padding:0;overflow:hidden;transition:opacity .12s}
/* Pas de transition sur width : un glissement animé fait décaler la rangée
   PENDANT le mousedown (hover activé au press) et le navigateur n'émet plus
   le click sur le ⋯ — « le clic sur les 3 points ne fait rien » (28/09). */
.kb6-card:hover .kb6-cbtn,.kb6-card:focus-within .kb6-cbtn{opacity:1;pointer-events:auto;width:24px}
}
.kb6-card .kb6-pinbtn.on{opacity:1;pointer-events:auto;width:24px}
.kb6-ico{width:20px;height:20px;border-radius:6px;display:flex;align-items:center;justify-content:center;flex:none}
.kb6-cname{flex:1;min-width:0;display:flex;align-items:center;gap:8px}
/* Nom du fichier sur UNE ligne, même en 4 colonnes (demande 26/09 : cartes
   plus compactes) — sans ça, un nom long cassait la hauteur de la rangée. */
.kb6-cname .kbg-name{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12.5px;font-weight:600}
.kb6-type{border-radius:999px;padding:2px 8px;font-size:10px;font-weight:700;letter-spacing:.05em;flex:none;color:var(--kb6-ink)}
/* the type pastels are made for the dark scheme: 1.2 to 2.1:1 on a light card (audit A4-12). In the light schemes the ink is pulled 60% toward the text colour. */
body:not([data-ds-dark-theme]) .kb6-type{color:color-mix(in srgb,var(--kb6-ink) 40%,var(--dsw-alias-label-primary))}
.kb6-cbtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none;padding:0}
.kb6-cbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb6-cbtn:disabled{opacity:.4;cursor:default}
.kb6-cardrow .kb6-menu-btn{width:24px;height:24px;padding:0;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary)}
.kb6-cardrow .kb6-menu-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kb6-pinbtn.on{color:var(--dsw-alias-state-warn-primary,#f59e0b)}
/* (Fusion 28/09 : la révélation au survol des actions de carte est portée par
   le bloc @media au-dessus — l'ancienne double couche opacity-only masquait
   le ⋯ sans libérer la place, d'où « le clic sur les 3 points ne fait rien ».) */
.kb6-menu-wrap{position:relative;margin-left:auto}
.kb6-menu-btn{padding:8px 10px}
/* Depuis la barre d'en-tête (haute de carte), le menu s'ouvre vers le BAS. */
.kb6-cardrow .kb6-menu{bottom:auto;top:calc(100% + 6px)}
/* … sauf près du bas de la fenêtre : le composant pose kb6-menu-up et le
   menu s'ouvre AU-DESSUS du bouton (sinon sa queue dépasse l'écran). */
.kb6-cardrow .kb6-menu.kb6-menu-up,.kb6-lrow .kb6-menu.kb6-menu-up{top:auto;bottom:calc(100% + 6px)}
/* Ligne de LISTE : même règle — le menu du ⋯ s'ouvrait AU-DESSUS du bouton
   et recouvrait tuiles et barre d'outils (vidéo 28/09, 01:38-01:48). */
.kb6-lrow .kb6-menu{bottom:auto;top:calc(100% + 6px)}
.kb6-menu{position:absolute;right:0;bottom:calc(100% + 6px);z-index:40;min-width:210px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:2px;box-shadow:0 12px 30px rgba(0,0,0,.35)}
.kb6-menu-item{display:flex;align-items:center;gap:10px;width:100%;padding:9px 11px;border:none;background:transparent;border-radius:8px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;cursor:pointer;text-align:left}
.kb6-menu-item:hover{background:var(--dsw-alias-bg-layer-1)}
.kb6-menu-item.danger{color:var(--dsw-alias-state-error-primary)}
.kb6-menu-input{height:38px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);padding:0 12px;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none;width:100%;box-sizing:border-box;margin-bottom:6px}
.kb6-btn{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);border-radius:10px;padding:8px 14px;font:inherit;font-size:13px;cursor:pointer}
.kb6-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.kb6-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kb6-btn-primary:hover{filter:brightness(1.06);background:var(--dsw-alias-brand-primary)}
.kb6-search{margin:0 0 14px}
.kb6-search input{width:100%;box-sizing:border-box;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:14px 16px;font:inherit;font-size:14.5px;color:var(--dsw-alias-label-primary);outline:none}
.kb6-search input:focus{border-color:var(--dsw-alias-brand-primary)}
/* Champ de recherche compact (barre de filtres). L'icone doit vivre DANS le
   champ : elle etait posee a cote, donc pile au-dessus du cadre sur la capture. */
.kb6-search-inline{display:flex;align-items:center;gap:9px;height:38px;width:220px;box-sizing:border-box;margin:0;padding:0 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-1)}
.kb6-search-inline:focus-within{border-color:var(--dsw-alias-brand-primary)}
.kb6-search-inline > svg,.kb6-search-inline .kb-icon{flex:0 0 auto;color:var(--dsw-alias-label-secondary)}
.kb6-search-inline input{flex:1;min-width:0;width:auto;height:100%;background:transparent;border:0;border-radius:0;padding:0;font:inherit;font-size:13.5px;color:var(--dsw-alias-label-primary);outline:none}
.kb6-search-inline input::placeholder{color:var(--dsw-alias-label-secondary)}
.kb6-search-inline input[type=search]::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;display:none}
.kb6-frame{width:100%;height:520px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-document-preview, var(--dsw-alias-bg-base))}
.kb6-pre{margin:0;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-primary);overflow:auto;max-height:560px;white-space:pre}
`
// Le sélecteur Local / Hosted de la fiche d'une Agent Team et la puce « Hosted » du filtre : masqués pour le moment (demande produit).
// La page « Kybernos Hosted » et son entrée de menu ont été supprimées (UJ-64) : elles promettaient un essai et des prix qui n'existent pas.
const KB_SHOW_HOSTED = false
// Entrée « Documents » : masquée pour le moment (demande produit), en attendant
// de décider où elle vit — `DocumentsPage`, la route hôte et la traduction
// restent en place. Passer à `true` la remet telle quelle.
const KB_SHOW_DOCS = false
// Onglets « Budget » et « Insight » de la page projet : masqués pour le moment (demande produit, 23/10/2026). Leurs panneaux, les hôtes et les
// traductions restent en place ; passer à `true` remet l'onglet tel quel.
const KB_SHOW_PROJECT_BUDGET = false
const KB_SHOW_PROJECT_INSIGHT = false
const kbProjectTabHidden = (name) => (KB_SHOW_PROJECT_BUDGET !== true && name === kbt('kbui.budget')) || (KB_SHOW_PROJECT_INSIGHT !== true && name === kbt('kbui.insight'))
// Entrée « Cloud Computer » du menu latéral : masquée pour le moment (demande produit, 15/10/2026). Le point d'état, la carte de
// la nouvelle conversation et la page Kaby (qui porte les détails de l'ordinateur) restent en place. Passer à `true` la remet.
const KB_SHOW_CLOUD_COMPUTER_ROW = false
// « New chat » en deux moitiés (bouton + chevron « démarrer ce chat avec… ») : masqué pour le moment (demande du 01/11/2026 : un seul bouton
// simple, plus de choix du kyber à la création). Le sélecteur d'équipe, son popover et son ancre restent en place, intacts : passer à `true`
// rend la barre telle quelle. Le bouton seul démarre un chat simple (kbStartPlainChat), sans équipe et sans brouillon.
const KB_SHOW_NEWCHAT_SPLIT = false
// Resolu au rendu, pas a la definition : `kbt` est declare plus bas dans le
// corps de la factory (l'appeler ici donnerait une erreur de zone morte).
const kbStatusLabel = (k) => kbt('status.' + String(k))

// An amount WITH its currency sign, once, formatted for the interface language ('50,00 €' in French, '€50.00' in English). The currency is the one the
// kyber.yml declares (EUR by default). Callers add nothing after it.
const fmtEur = (v, currency) => kbFmtMoney(v, currency)
// A token count: '12,5k tokens' in French, '12.5k tokens' in English.
const fmtTok = (n) => {
  if (n === null || n === undefined || typeof n !== 'number' || !Number.isFinite(n)) return '—'
  if (n < 1000) return String(n)
  return kbFmtNum(Math.round((n / 1000) * 10) / 10, { maximumFractionDigits: 1 }) + 'k' + kbt('ui.tok')
}
// Un document de projet est une PIECE JOINTE : ses octets ne sont servis que par
// la route `doc-raw` du host (le magasin content-addressed de DSH). Elle repond
// 404 tant qu'elle n'est pas montee — l'app sonde une fois et ne promet donc
// rien qu'elle ne puisse tenir : vignette et telechargement quand la route est
// la, phrase honnete sinon.
const KB_DOC_RAW_URL = (d) => '/kybernos/doc-raw?id=' + encodeURIComponent(String(d.id === undefined || d.id === null ? '' : d.id))
  + '&ext=' + encodeURIComponent(String(d.ext === undefined || d.ext === null ? '' : d.ext))
  + '&name=' + encodeURIComponent(String(d.name === undefined || d.name === null ? '' : d.name))
const KB_DOC_IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico']
const fmtAge = (mtimeMs, nowMs) => {
  if (typeof mtimeMs !== 'number' || !Number.isFinite(mtimeMs)) return '—'
  let now = typeof nowMs === 'number' ? nowMs : null
  if (now === null) { try { now = Date.now() } catch (e) { return '—' } }
  const s = Math.max(0, Math.floor((now - mtimeMs) / 1000))
  if (s < 45) return kbt('ui.justnow')
  const m = Math.floor(s / 60)
  if (m < 60) return kbt('ui.age.min').replace('{n}', String(m))
  const hRes = Math.floor(m / 60)
  if (hRes < 24) return kbt('ui.age.h').replace('{n}', String(hRes))
  const d = Math.floor(hRes / 24)
  return kbt('ui.age.d').replace('{n}', String(d))
}
const fmtModelLabel = (provider, model) => {
  const p = provider === null || provider === undefined ? '' : String(provider)
  const m = model === null || model === undefined ? '' : String(model)
  if (p.length === 0 && m.length === 0) return null
  if (p.length === 0) return m;
  if (m.length === 0) return p;
  return p + ' / ' + m;
}
const hueOf = (name) => {
  const s = String(name === null || name === undefined ? '?' : name)
  let hash = 0
  for (let i = 0; i < s.length; i += 1) { hash = ((hash * 31) + s.charCodeAt(i)) | 0 }
  return Math.abs(hash) % 360;
}
const initialOf = (name) => {
  const s = String(name === null || name === undefined ? '?' : name).trim()
  return s.length > 0 ? s.charAt(0).toUpperCase() : '?'
}
const deadlineBits = (daysLeft) => {
  if (daysLeft === null || daysLeft === undefined) return null;
  if (daysLeft > 1) return kbt('ui.due.in') + daysLeft + kbt('ui.due.days')
  if (daysLeft === 1) return kbt('ui.due.tomorrow')
  if (daysLeft === 0) return kbt('ui.due.today')
  return kbt('ui.due.overdue')
}

const FileIcon = () => h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none' },
  h('path', { d: 'M4 1.8h5.2L13 5.6v8.6H4V1.8Z', stroke: 'currentColor', strokeWidth: 1.1, strokeLinejoin: 'round' }),
  h('path', { d: 'M9 2v4h4', stroke: 'currentColor', strokeWidth: 0.9, opacity: 0.6 }))


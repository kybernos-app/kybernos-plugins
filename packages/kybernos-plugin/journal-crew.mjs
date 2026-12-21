const str = (v) => (typeof v === 'string' ? v : null)

// ── workflow runs: pure derivation from durable session events ───────────────
// Every derived fact carries its own 'source'; nothing is invented and no
// dependency edge is ever produced. 'snapshotsById' maps childId ->
// {provider, model, tokens, source}: the caller joins persistence.stat with the
// session projection cache, and a missing child simply yields actual:null.
const runMs = (v) => (typeof v === 'number' && Number.isFinite(v) === true ? v : null)
const runSeqOf = (v) => (typeof v === 'number' && Number.isFinite(v) === true ? v : null)
const fmtRunPart = (v) => (v === null || v === undefined ? 'null' : String(v))
const declaredPhasesOf = (meta) => {
  const out = []
  const phases = meta !== null && typeof meta === 'object' && Array.isArray(meta.phases) === true ? meta.phases : []
  for (let i = 0; i < phases.length; i += 1) {
    const p = phases[i]
    if (p === null || p === undefined || typeof p !== 'object') continue
    out.push({
      title: str(p.title),
      detail: str(p.detail),
      provider: str(p.provider),
      model: str(p.model),
      order: i,
      source: 'meta.phases',
    })
  }
  return out
}
const snapshotFactOf = (snap) => {
  if (snap === null || snap === undefined || typeof snap !== 'object') return null
  return {
    provider: str(snap.provider),
    model: str(snap.model),
    tokens: typeof snap.tokens === 'number' && Number.isFinite(snap.tokens) === true ? snap.tokens : null,
    calls: typeof snap.calls === 'number' && Number.isFinite(snap.calls) === true ? snap.calls : null,
    usage: snap.usage !== null && snap.usage !== undefined && typeof snap.usage === 'object'
      ? {
          input: typeof snap.usage.input === 'number' ? snap.usage.input : null,
          output: typeof snap.usage.output === 'number' ? snap.usage.output : null,
          cacheRead: typeof snap.usage.cacheRead === 'number' ? snap.usage.cacheRead : null,
          cacheWrite: typeof snap.usage.cacheWrite === 'number' ? snap.usage.cacheWrite : null,
        }
      : null,
    costEur: typeof snap.costEur === 'number' && Number.isFinite(snap.costEur) === true ? snap.costEur : null,
    source: str(snap.source),
  }
}
/**
 * Pure derivation of workflow runs from one session's durable events.
 * @param {ReadonlyArray<unknown>} events session events ({type, seq, time, data}).
 * @param {Record<string, {provider?: unknown, model?: unknown, tokens?: unknown, source?: unknown}>} snapshotsById childId -> real route facts.
 * @returns {Array<object>} runs in event order (newest last); [] when the session holds no run.
 */
export function deriveRuns(events, snapshotsById) {
  const list = Array.isArray(events) === true ? events : []
  const snaps = snapshotsById !== null && snapshotsById !== undefined && typeof snapshotsById === 'object' ? snapshotsById : {}
  const calls = []
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i]
    if (ev === null || ev === undefined || typeof ev !== 'object') continue
    if (ev.type !== 'tool/call') continue
    const data = ev.data
    if (data === null || data === undefined || typeof data !== 'object') continue
    if (data.name !== 'workflow') continue
    let args = data.arguments
    // arguments is a JSON string; tolerate a double-encoded or object payload.
    if (typeof args === 'string') { try { args = JSON.parse(args) } catch (e) { args = null } }
    if (typeof args === 'string') { try { args = JSON.parse(args) } catch (e) { args = null } }
    const meta = args !== null && args !== undefined && typeof args === 'object' && args.meta !== null && typeof args.meta === 'object' ? args.meta : null
    calls.push({ seq: runSeqOf(ev.seq), callId: str(data.callId), meta })
  }
  calls.sort((a, b) => (a.seq === null ? -1 : a.seq) - (b.seq === null ? -1 : b.seq))
  const consumed = {}
  // Verified pairing: the workflow tool/call just before the run-start; take the
  // highest seq below the run-start that no earlier run consumed.
  const takeCallFor = (runSeq) => {
    if (runSeq === null) return null
    let best = null
    for (let i = 0; i < calls.length; i += 1) {
      const c = calls[i]
      if (c.seq === null || c.seq >= runSeq) continue
      const key = c.callId !== null ? 'id:' + c.callId : 'seq:' + String(c.seq)
      if (consumed[key] === true) continue
      if (best === null || c.seq > best.seq) best = c
    }
    if (best === null) return null
    consumed[best.callId !== null ? 'id:' + best.callId : 'seq:' + String(best.seq)] = true
    return best
  }
  const runs = []
  const byId = {}
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i]
    if (ev === null || ev === undefined || typeof ev !== 'object') continue
    const data = ev.data !== null && ev.data !== undefined && typeof ev.data === 'object' ? ev.data : null
    if (ev.type === 'tool-workflow/run-start') {
      const runId = data !== null ? str(data.runId) : null
      if (runId === null) continue
      const call = takeCallFor(runSeqOf(ev.seq))
      const run = {
        runId: runId,
        name: data !== null ? str(data.name) : null,
        declaredFrom: call !== null && call.meta !== null ? 'meta.phases' : null,
        startedAt: runMs(ev.time),
        endedAt: null,
        stopReason: null,
        declaredPhases: declaredPhasesOf(call !== null ? call.meta : null),
        observedPhases: [],
        members: [],
        totals: { members: 0, completed: 0, failed: 0, cancelled: 0, durationMs: null, tokens: null },
        deviations: [],
      }
      runs.push(run)
      byId[runId] = run
      continue
    }
    if (ev.type === 'tool-workflow/agent-start') {
      const runId = data !== null ? str(data.runId) : null
      const run = runId !== null && Object.prototype.hasOwnProperty.call(byId, runId) === true ? byId[runId] : null
      if (run === null) continue
      const childId = data !== null ? str(data.childId) : null
      const snap = childId !== null && Object.prototype.hasOwnProperty.call(snaps, childId) === true ? snaps[childId] : null
      run.members.push({
        seq: data !== null ? runSeqOf(data.seq) : null,
        label: data !== null ? str(data.label) : null,
        phase: data !== null ? str(data.phase) : null,
        childId: childId,
        outcome: null,
        startedAt: runMs(ev.time),
        endedAt: null,
        durationMs: null,
        declared: { provider: null, model: null, source: null },
        actual: snapshotFactOf(snap),
      })
      continue
    }
    if (ev.type === 'tool-workflow/agent-end') {
      const runId = data !== null ? str(data.runId) : null
      const run = runId !== null && Object.prototype.hasOwnProperty.call(byId, runId) === true ? byId[runId] : null
      if (run === null) continue
      const seq = data !== null ? runSeqOf(data.seq) : null
      for (let k = run.members.length - 1; k >= 0; k -= 1) {
        const m = run.members[k]
        if (m.seq === seq && m.endedAt === null) {
          m.outcome = data !== null ? str(data.outcome) : null
          m.endedAt = runMs(ev.time)
          break
        }
      }
      continue
    }
    if (ev.type === 'tool-workflow/run-end') {
      const runId = data !== null ? str(data.runId) : null
      const run = runId !== null && Object.prototype.hasOwnProperty.call(byId, runId) === true ? byId[runId] : null
      if (run === null) continue
      run.endedAt = runMs(ev.time)
      run.stopReason = data !== null ? str(data.stopReason) : null
    }
  }
  // Project each board task into the workflow run model. Extend its window back to the previous close to capture early spawns.
  const teamToolCalls = []
  const teamResults = {}
  const teamTasks = []
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i]
    if (ev === null || ev === undefined || typeof ev !== 'object') continue
    const data = ev.data !== null && ev.data !== undefined && typeof ev.data === 'object' ? ev.data : null
    if (ev.type === 'tool/call' && data !== null) {
      const nm = str(data.name)
      if (nm === 'spawn_teammate') teamToolCalls.push({ seq: runSeqOf(ev.seq), time: runMs(ev.time), callId: str(data.callId), name: nm, args: callArgsOf(data) })
      continue
    }
    if (ev.type === 'tool/result') {
      // Both direct call IDs and nested message IDs occur in persisted results.
      let callId = data !== null ? str(data.callId) : null
      if (callId === null && data !== null && data.message !== null && typeof data.message === 'object') {
        callId = str(data.message.toolCallId)
        if (callId === null && data.message.source !== null && typeof data.message.source === 'object') callId = str(data.message.source.callId)
      }
      if (callId !== null) teamResults[callId] = data
      continue
    }
    if (ev.type === 'team/task') {
      const t = data !== null && data.task !== null && typeof data.task === 'object' ? data.task : null
      const id = t !== null ? str(t.id) : null
      if (id === null) continue
      let box = null
      for (let k = 0; k < teamTasks.length; k += 1) { if (teamTasks[k].id === id) { box = teamTasks[k]; break } }
      if (box === null) { box = { id: id, first: null, last: null, snaps: [] }; teamTasks.push(box) }
      const snap = { seq: runSeqOf(ev.seq), time: runMs(ev.time), task: t }
      if (box.first === null) box.first = snap
      box.last = snap
      box.snaps.push(snap)
    }
  }
  // The spawn result preserves the actual model even after the roster is released.
  const teamSpawns = []
  for (let i = 0; i < teamToolCalls.length; i += 1) {
    const tc = teamToolCalls[i]
    const res = Object.prototype.hasOwnProperty.call(teamResults, tc.callId) === true ? teamResults[tc.callId] : undefined
    const msg = res !== undefined && res !== null && typeof res === 'object' && res.message !== null && typeof res.message === 'object' ? res.message : null
    const content = msg !== null && Array.isArray(msg.content) === true ? msg.content : null
    const txt = content !== null && content.length > 0 && content[0] !== null && typeof content[0].text === 'string' ? content[0].text : null
    if (txt === null) continue
    try {
      const j = JSON.parse(txt)
      const m = j !== null && j.member !== null && typeof j.member === 'object' ? j.member : null
      if (m === null) continue
      const nm = str(m.target) !== null ? str(m.target) : str(m.name)
      if (nm === null) continue
      teamSpawns.push({ seq: tc.seq, time: tc.time, name: nm, model: str(m.model) })
    } catch (e) { /* Ignore non-JSON results. */ }
  }
  for (let i = 0; i < teamTasks.length; i += 1) {
    const box = teamTasks[i]
    const task = box.last.task
    // Deleted board tasks must not reappear as runs.
    if (str(task.status) === 'deleted') continue
    const completed = str(task.status) === 'completed'
    const closeSnap = completed === true ? (box.snaps.find((s) => str(s.task.status) === 'completed') || box.last) : null
    // A teammate can spawn before task creation.
    let winStart = box.first.time
    if (i > 0 && teamTasks[i - 1].last.time !== null && teamTasks[i - 1].last.time < winStart) winStart = teamTasks[i - 1].last.time
    // Without a previous close, include the first spawn.
    if (teamSpawns.length > 0) {
      for (let k = 0; k < teamSpawns.length; k += 1) {
        const t = teamSpawns[k].time
        if (t !== null && t < winStart && (i === 0 || teamTasks[i - 1].last.time === null || t > teamTasks[i - 1].last.time)) winStart = t
      }
    }
    const winEnd = closeSnap !== null ? closeSnap.time : null
    const inWin = (t) => t !== null && (winStart === null || t >= winStart) && (winEnd === null || t <= winEnd + 1)
    const members = []
    for (let k = 0; k < teamSpawns.length; k += 1) {
      const sp = teamSpawns[k]
      if (inWin(sp.time) !== true) continue
      if (members.some((mm) => mm.label === sp.name) === true) continue
      members.push({
        seq: sp.seq,
        label: sp.name,
        phase: null,
        childId: null,
        outcome: completed === true ? 'completed' : null,
        startedAt: sp.time,
        endedAt: completed === true ? (winEnd !== null ? winEnd : sp.time) : null,
        durationMs: null,
        declared: { provider: null, model: null, source: null },
        actual: snapshotFactOf({ provider: 'agent-team', model: sp.model, source: 'spawn_teammate' }),
      })
    }
    runs.push({
      runId: 'team-' + box.id,
      name: str(task.subject) !== null ? str(task.subject) : ('Task ' + box.id),
      declaredFrom: 'agent-team',
      startedAt: winStart,
      endedAt: winEnd,
      stopReason: completed === true ? 'completed' : null,
      declaredPhases: [],
      observedPhases: [],
      members: members,
      totals: { members: members.length, completed: 0, failed: 0, cancelled: 0, durationMs: null, tokens: null },
      deviations: [],
    })
  }
  for (let r = 0; r < runs.length; r += 1) {
    const run = runs[r]
    const declaredByTitle = {}
    for (let p = 0; p < run.declaredPhases.length; p += 1) {
      const ph = run.declaredPhases[p]
      if (ph.title !== null && declaredByTitle[ph.title] === undefined) declaredByTitle[ph.title] = ph
    }
    const obs = {}
    const order = []
    let completed = 0
    let failed = 0
    let cancelled = 0
    let tokens = null
    let costEur = null
    for (let m = 0; m < run.members.length; m += 1) {
      const member = run.members[m]
      const dp = member.phase !== null && declaredByTitle[member.phase] !== undefined ? declaredByTitle[member.phase] : null
      member.declared = dp !== null ? { provider: dp.provider, model: dp.model, source: 'meta.phases' } : { provider: null, model: null, source: null }
      member.durationMs = member.startedAt !== null && member.endedAt !== null ? member.endedAt - member.startedAt : null
      if (member.outcome === 'completed') completed += 1
      else if (member.outcome === 'failed') failed += 1
      else if (member.outcome === 'cancelled') cancelled += 1
      if (member.actual !== null && typeof member.actual.tokens === 'number') tokens = tokens === null ? member.actual.tokens : tokens + member.actual.tokens
      if (member.actual !== null && typeof member.actual.costEur === 'number') costEur = costEur === null ? member.actual.costEur : costEur + member.actual.costEur
      if (member.phase !== null) {
        if (obs[member.phase] === undefined) {
          obs[member.phase] = { title: member.phase, order: order.length, firstStart: null, lastEnd: null, memberCount: 0 }
          order.push(obs[member.phase])
        }
        const o = obs[member.phase]
        o.memberCount += 1
        if (member.startedAt !== null && (o.firstStart === null || member.startedAt < o.firstStart)) o.firstStart = member.startedAt
        if (member.endedAt !== null && (o.lastEnd === null || member.endedAt > o.lastEnd)) o.lastEnd = member.endedAt
      }
    }
    run.observedPhases = order
    run.totals = {
      members: run.members.length,
      completed: completed,
      failed: failed,
      cancelled: cancelled,
      durationMs: run.startedAt !== null && run.endedAt !== null ? run.endedAt - run.startedAt : null,
      tokens: tokens,
      costEur: costEur,
    }
    const devs = []
    for (let m = 0; m < run.members.length; m += 1) {
      const member = run.members[m]
      if (member.declared.model !== null && member.actual !== null && member.actual.model !== null && member.declared.model !== member.actual.model) {
        devs.push({ kind: 'model-drift', severity: 'warning', detail: 'member seq ' + fmtRunPart(member.seq) + ' (' + fmtRunPart(member.label) + ') phase ' + fmtRunPart(member.phase) + ': declared model ' + member.declared.model + ' != actual model ' + member.actual.model, source: 'derived' })
      }
    }
    for (let p = 0; p < run.declaredPhases.length; p += 1) {
      const ph = run.declaredPhases[p]
      if (ph.title !== null && obs[ph.title] === undefined) {
        devs.push({ kind: 'phase-not-run', severity: 'warning', detail: 'phase declared but never observed: ' + ph.title, source: 'derived' })
      }
    }
    if (run.declaredPhases.length > 0) {
      for (let m = 0; m < run.members.length; m += 1) {
        const member = run.members[m]
        if (member.phase === null || declaredByTitle[member.phase] === undefined) {
          devs.push({ kind: 'orphan-member', severity: 'warning', detail: 'member seq ' + fmtRunPart(member.seq) + ' (' + fmtRunPart(member.label) + ') outside the declared phases (phase ' + fmtRunPart(member.phase) + ')', source: 'derived' })
        }
      }
    }
    const byKey = {}
    for (let m = 0; m < run.members.length; m += 1) {
      const member = run.members[m]
      const key = JSON.stringify([member.label, member.phase])
      if (byKey[key] === undefined) byKey[key] = []
      byKey[key].push(member)
    }
    const keys = Object.keys(byKey)
    for (let k = 0; k < keys.length; k += 1) {
      const group = byKey[keys[k]]
      if (group.length < 2) continue
      const seqs = []
      for (let g = 0; g < group.length; g += 1) seqs.push(fmtRunPart(group[g].seq))
      devs.push({ kind: 'retry', severity: 'info', detail: 'label ' + fmtRunPart(group[0].label) + ' / phase ' + fmtRunPart(group[0].phase) + ' apparait ' + group.length + ' times (seq ' + seqs.join(', ') + ')', source: 'derived' })
    }
    run.deviations = devs
  }
  return runs
}
// A session has one flat roster. Derive calls from board task lifetimes, not from roster membership alone.
const CALL_X_COLS = [0, 172, 344, 516, 688]
const callClockOf = (ms) => {
  if (typeof ms !== 'number' || Number.isFinite(ms) === false) return null
  const d = new Date(ms)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return hh + ':' + mm
}
export const callArgsOf = (data) => {
  let args = data !== null && typeof data === 'object' ? data.arguments : null
  if (typeof args === 'string') { try { args = JSON.parse(args) } catch (e) { args = null } }
  if (typeof args === 'string') { try { args = JSON.parse(args) } catch (e) { args = null } }
  return args !== null && typeof args === 'object' ? args : null
}
const callCrewOfSubject = (subject) => {
  if (typeof subject !== 'string') return null
  const m = /^\s*\[([a-z0-9][a-z0-9-]*)\]/i.exec(subject)
  return m !== null ? m[1].toLowerCase() : null
}
const callCrewOfMember = (name, kyberIds) => {
  if (typeof name !== 'string' || name.length === 0) return null
  const n = name.toLowerCase()
  const list = Array.isArray(kyberIds) === true ? kyberIds : []
  let best = null
  for (let i = 0; i < list.length; i += 1) {
    const id = str(list[i])
    if (id === null) continue
    const p = id.toLowerCase() + '-'
    if (p.length >= 2 && n.slice(0, p.length) === p && n.length > p.length) {
      if (best === null || id.length > best.length) best = id
    }
  }
  return best
}
const callCrewName = (id) => {
  if (typeof id !== 'string' || id.length === 0) return null
  return id.split('-').filter((p) => p.length > 0).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ')
}
const CONNECTOR_NAME_RE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/
const callShortOf = (subject, crew) => {
  let s = typeof subject === 'string' ? subject : ''
  if (crew !== null) s = s.replace(new RegExp('^\\s*\\[' + crew + '\\]\\s*', 'i'), '')
  s = s.replace(/^\s*\[[^\]]*\]\s*/, '')
  if (s.length > 44) s = s.slice(0, 44) + '…'
  return s
}
// The answer schema is not stable. Treat rejection, refusal and cancellation labels as negative.
const callGateDecision = (res) => {
  if (res === null || res === undefined) return null
  const raw = JSON.stringify(res)
  if (/(rejet|refus|annul)/i.test(raw) === true) return 'ko'
  return 'ok'
}
/**
 * Pure derivation of team « calls » (maquette Crew v2) from one session's
 * durable events. One call = one board-task lifecycle; nodes, wires, journal
 * rows and the human gate all come from the task's [create, close] window.
 * @param {ReadonlyArray<unknown>} events session events ({type, seq, time, data}).
 * @param {ReadonlyArray<string>} kyberIds declared kyber ids (crew prefixes); [] when unknown.
 * @returns {{calls: Array<object>, members: Array<object>, crews: Array<object>}} derived model; everything empty when the session holds no team event.
 */
export function deriveCalls(events, kyberIds) {
  const list = Array.isArray(events) === true ? events : []
  const membersById = {}
  const memberOrder = []
  const tasksById = {}
  const taskOrder = []
  const toolCalls = []
  const resultsByCallId = {}
  const wfRuns = []
  const messages = []
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i]
    if (ev === null || typeof ev !== 'object') continue
    const data = ev.data !== null && typeof ev.data === 'object' ? ev.data : null
    if (ev.type === 'team/member') {
      const m = data !== null && data.member !== null && typeof data.member === 'object' ? data.member : null
      const id = m !== null ? str(m.id) : null
      if (id !== null) {
        if (membersById[id] === undefined) memberOrder.push(id)
        membersById[id] = { id: id, name: str(m.name), crew: callCrewOfMember(str(m.name), kyberIds), phase: str(m.phase), seq: runSeqOf(ev.seq), time: runMs(ev.time) }
      }
      continue
    }
    if (ev.type === 'team/task') {
      const t = data !== null && data.task !== null && typeof data.task === 'object' ? data.task : null
      const id = t !== null ? str(t.id) : null
      if (id === null) continue
      if (tasksById[id] === undefined) { tasksById[id] = { first: null, last: null, snapshots: [] }; taskOrder.push(id) }
      const box = tasksById[id]
      const snap = { seq: runSeqOf(ev.seq), time: runMs(ev.time), task: t }
      if (box.first === null) box.first = snap
      box.last = snap
      box.snapshots.push(snap)
      continue
    }
    if (ev.type === 'team/message/queued') {
      const msg = data !== null && data.message !== null && typeof data.message === 'object' ? data.message : null
      if (msg !== null) messages.push({ seq: runSeqOf(ev.seq), time: runMs(ev.time), senderName: str(msg.senderName), targetId: str(msg.targetId), text: msg.content !== null && typeof msg.content === 'object' && Array.isArray(msg.content) === true && msg.content.length > 0 && msg.content[0] !== null && typeof msg.content[0].text === 'string' ? msg.content[0].text : null })
      continue
    }
    if (ev.type === 'tool/call') {
      const name = data !== null ? str(data.name) : null
      if (name === null) continue
      toolCalls.push({ seq: runSeqOf(ev.seq), time: runMs(ev.time), callId: str(data.callId), name: name, args: callArgsOf(data) })
      continue
    }
    if (ev.type === 'tool/result') {
      // Results may carry their call ID directly or inside the message.
      let callId = data !== null ? str(data.callId) : null
      if (callId === null && data !== null && data.message !== null && typeof data.message === 'object') {
        callId = str(data.message.toolCallId)
        if (callId === null && data.message.source !== null && typeof data.message.source === 'object') callId = str(data.message.source.callId)
      }
      if (callId !== null) resultsByCallId[callId] = { seq: runSeqOf(ev.seq), time: runMs(ev.time), data: data }
      continue
    }
    if (ev.type === 'tool-workflow/run-start') {
      const runId = data !== null ? str(data.runId) : null
      if (runId !== null) wfRuns.push({ runId: runId, name: data !== null ? str(data.name) : null, startedSeq: runSeqOf(ev.seq), startedAt: runMs(ev.time), endedSeq: null, endedAt: null })
      continue
    }
    if (ev.type === 'tool-workflow/run-end') {
      const runId = data !== null ? str(data.runId) : null
      for (let k = wfRuns.length - 1; k >= 0; k -= 1) {
        if (wfRuns[k].runId === runId && wfRuns[k].endedAt === null) { wfRuns[k].endedSeq = runSeqOf(ev.seq); wfRuns[k].endedAt = runMs(ev.time); break }
      }
      continue
    }
  }
  // Recover actual models from spawn results even after the roster is released.
  const modelsByName = {}
  for (let i = 0; i < toolCalls.length; i += 1) {
    const tc = toolCalls[i]
    if (tc.name !== 'spawn_teammate') continue
    const res = resultsByCallId[tc.callId]
    // Persisted results nest JSON text in message.content; the member name is stored as target.
    const msg = (res !== undefined && res.data !== null && typeof res.data === 'object' && res.data.message !== null && typeof res.data.message === 'object') ? res.data.message : null
    const content = (msg !== null && Array.isArray(msg.content) === true) ? msg.content : null
    const txt = (content !== null && content.length > 0 && content[0] !== null && typeof content[0].text === 'string') ? content[0].text : null
    if (txt === null) continue
    try {
      const j = JSON.parse(txt)
      const m = (j !== null && j.member !== null && typeof j.member === 'object') ? j.member : null
      const nm = m !== null ? (str(m.target) !== null ? str(m.target) : str(m.name)) : null
      const mo = m !== null ? str(m.model) : null
      if (nm !== null && mo !== null) modelsByName[nm] = mo
    } catch (e) { /* Ignore non-JSON results. */ }
  }
  for (let k = 0; k < memberOrder.length; k += 1) {
    const mo = modelsByName[membersById[memberOrder[k]].name]
    if (mo !== undefined) membersById[memberOrder[k]].model = mo
  }
  // Prefer the declared subject prefix, then target, active members or session. Number calls per crew.
  const crewCounter = {}
  const calls = []
  for (let i = 0; i < taskOrder.length; i += 1) {
    const id = taskOrder[i]
    const box = tasksById[id]
    const task = box.last.task
    // Do not resurrect deleted board tasks.
    if (str(task.status) === 'deleted') continue
    const createSeq = box.first.seq
    const createAt = box.first.time
    const completed = str(task.status) === 'completed'
    const closeSnap = completed === true ? box.snapshots.find((s) => str(s.task.status) === 'completed') || box.last : null
    const closeSeq = closeSnap !== null ? closeSnap.seq : null
    const inWindow = (seq) => seq !== null && seq >= createSeq && (closeSeq === null || seq <= closeSeq)
    // Select calls by sequence, then join results by call ID.
    const winTools = toolCalls.filter((tc) => inWindow(tc.seq) === true)
    const winSends = winTools.filter((tc) => tc.name === 'send_message')
    const winAsks = winTools.filter((tc) => tc.name === 'ask_user_question')
    const winUpdates = winTools.filter((tc) => tc.name === 'team_task_update')
    const winConnectors = winTools.filter((tc) => CONNECTOR_NAME_RE.test(tc.name) === true)
    const winRuns = wfRuns.filter((r) => inWindow(r.startedSeq) === true || (r.endedSeq !== null && inWindow(r.endedSeq) === true))
    const winMessages = messages.filter((m) => inWindow(m.seq) === true)
    let crew = callCrewOfSubject(str(task.subject))
    if (crew === null) {
      for (let k = 0; k < winSends.length && crew === null; k += 1) {
        const t = winSends[k].args !== null ? str(winSends[k].args.target) : null
        if (t !== null) {
          for (let m = 0; m < memberOrder.length; m += 1) {
            if (membersById[memberOrder[m]].name === t) { crew = membersById[memberOrder[m]].crew; break }
          }
        }
      }
    }
    if (crew === null) {
      for (let m = 0; m < memberOrder.length && crew === null; m += 1) {
        const mem = membersById[memberOrder[m]]
        if (mem.crew !== null && inWindow(mem.seq) === true) crew = mem.crew
      }
    }
    if (crew === null) crew = 'session'
    crewCounter[crew] = (crewCounter[crew] === undefined ? 0 : crewCounter[crew]) + 1
    // Match the question in this window to its answer.
    const ask = winAsks.length > 0 ? winAsks[winAsks.length - 1] : null
    const askRes = ask !== null && ask.callId !== null && Object.prototype.hasOwnProperty.call(resultsByCallId, ask.callId) === true ? resultsByCallId[ask.callId] : null
    const gateDecision = askRes !== null ? callGateDecision(askRes.data) : null
    let st = 'pending'
    const status = str(task.status)
    if (completed === true) st = gateDecision === 'ko' ? 'rejected' : 'done'
    else if (status === 'in_progress') st = 'active'
    else if (ask !== null && askRes === null) st = 'waiting'
    // Place trigger, workflows, members, gate, connectors and endpoint by column.
    const nodes = []
    const wires = []
    const short = callShortOf(str(task.subject), crew)
    nodes.push({ id: 't', type: 'trigger', x: CALL_X_COLS[0], y: 150, label: str(task.id) === null ? 'Trigger' : 'Task ' + str(task.id), sub: 'trigger', st: completed === true ? 'done' : (status === 'in_progress' ? 'active' : 'pending'), io: ['—', str(task.id)] })
    // Overlapping task windows can include other crews. Keep only the selected crew when known.
    const crewKnown = crew !== 'session'
    const memberOfCall = (mem) => crewKnown !== true || mem === null || mem.crew === crew || mem.crew === null
    const targetOfCall = (target) => {
      if (crewKnown !== true) return true
      const mem = memberOrder.map((mid) => membersById[mid]).find((m) => m.name === target) || null
      return memberOfCall(mem)
    }
    const agentSeq = []
    for (let k = 0; k < winSends.length; k += 1) {
      const target = winSends[k].args !== null ? str(winSends[k].args.target) : null
      if (target === null || targetOfCall(target) !== true) continue
      if (agentSeq.some((a) => a.target === target) === true) continue
      const mem = memberOrder.map((mid) => membersById[mid]).find((m) => m.name === target) || null
      const role = mem !== null && mem.crew === crew && mem.name.slice(crew.length + 1).length > 0 ? mem.name.slice(crew.length + 1) : target
      agentSeq.push({ target: target, role: role, g: role.charAt(0).toUpperCase(), seq: winSends[k].seq, input: winSends[k].args !== null && typeof winSends[k].args.message === 'string' ? winSends[k].args.message.slice(0, 60) : null })
    }
    if (agentSeq.length === 0) {
      // No message: use the task owner or an anonymous team node.
      const owner = str(task.ownerId)
      const mem = owner !== null ? memberOrder.map((mid) => membersById[mid]).find((m) => m.id === owner) || null : null
      if (mem !== null) agentSeq.push({ target: mem.name, role: mem.name, g: mem.name.charAt(0).toUpperCase(), seq: createSeq, input: null })
    }
    for (let k = 0; k < winRuns.length; k += 1) {
      const r = winRuns[k]
      const label = r.name !== null ? r.name : r.runId
      nodes.push({ id: 'k' + k, type: 'kyber', x: CALL_X_COLS[0], y: 20, label: label, sub: 'kyber', st: r.endedAt !== null ? 'done' : 'active', io: ['—', '—'] })
    }
    for (let k = 0; k < agentSeq.length; k += 1) {
      const a = agentSeq[k]
      const col = Math.min(1 + k, CALL_X_COLS.length - 1)
      const ast = completed === true ? 'done' : (st === 'active' || st === 'waiting' ? (k === 0 ? 'active' : 'pending') : 'pending')
      nodes.push({ id: 'a' + k, type: 'agent', g: a.g, x: CALL_X_COLS[col], y: 150, label: a.role, sub: 'agent', st: ast, io: [a.input !== null ? a.input : '—', '—'], model: (modelsByName[a.target] !== undefined ? modelsByName[a.target] : null) })
    }
    let col = Math.min(1 + agentSeq.length, CALL_X_COLS.length - 1)
    if (ask !== null) {
      nodes.push({ id: 'h', type: 'human', x: CALL_X_COLS[col], y: 150, label: 'Validation', sub: 'toi', st: askRes === null ? 'waiting' : (gateDecision === 'ko' ? 'rejected' : 'done'), io: [short, gateDecision === 'ko' ? 'rejected' : 'decision'] })
      col = Math.min(col + 1, CALL_X_COLS.length - 1)
    }
    for (let k = 0; k < winConnectors.length; k += 1) {
      const tc = winConnectors[k]
      const toolkit = tc.name.split('_')[0]
      nodes.push({ id: 'x' + k, type: 'connector', x: CALL_X_COLS[Math.min(col + k, CALL_X_COLS.length - 1)], y: 150, label: toolkit, sub: tc.name, st: Object.prototype.hasOwnProperty.call(resultsByCallId, tc.callId) === true ? 'done' : 'active', io: ['—', '—'] })
    }
    if (completed === true) {
      const lastCol = Math.min(col + winConnectors.length, CALL_X_COLS.length - 1)
      nodes.push({ id: 'e', type: 'end', x: CALL_X_COLS[lastCol], y: 150, label: 'End', sub: 'task closed', st: 'done', io: ['—', '—'] })
    }
    // Wire the chain, looping back to the agent on rejection.
    const firstAgent = agentSeq.length > 0 ? 'a0' : null
    const nodeIds = {}
    for (let k = 0; k < nodes.length; k += 1) nodeIds[nodes[k].id] = nodes[k]
    if (firstAgent !== null) {
      wires.push({ from: 't', to: firstAgent, kind: 'flow' })
      for (let k = 0; k < winRuns.length; k += 1) wires.push({ from: 'k' + k, to: firstAgent, kind: 'flow' })
      for (let k = 1; k < agentSeq.length; k += 1) wires.push({ from: 'a' + (k - 1), to: 'a' + k, kind: 'flow' })
      const lastAgent = 'a' + (agentSeq.length - 1)
      if (nodeIds.h !== undefined) wires.push({ from: lastAgent, to: 'h', kind: 'flow' })
    } else if (nodeIds.h !== undefined) {
      wires.push({ from: 't', to: 'h', kind: 'flow' })
      for (let k = 0; k < winRuns.length; k += 1) wires.push({ from: 'k' + k, to: 'h', kind: 'flow' })
    }
    if (nodeIds.h !== undefined) {
      for (let k = 0; k < winConnectors.length; k += 1) wires.push({ from: k === 0 ? 'h' : 'x' + (k - 1), to: 'x' + k, kind: 'flow' })
      if (gateDecision === 'ko' && firstAgent !== null) wires.push({ from: 'h', to: firstAgent, kind: 'loop', label: 'back from review → ' + agentSeq[0].role })
    } else if (winConnectors.length > 0) {
      const from = firstAgent !== null ? 'a' + (agentSeq.length - 1) : 't'
      for (let k = 0; k < winConnectors.length; k += 1) wires.push({ from: k === 0 ? from : 'x' + (k - 1), to: 'x' + k, kind: 'flow' })
    }
    if (nodeIds.e !== undefined) {
      const lastOf = winConnectors.length > 0 ? 'x' + (winConnectors.length - 1) : (nodeIds.h !== undefined ? 'h' : (firstAgent !== null ? 'a' + (agentSeq.length - 1) : 't'))
      wires.push({ from: lastOf, to: 'e', kind: 'flow' })
    }
    // Chronological journal with actor and status.
    const rows = []
    const row = (seq, time, who, msg, mark) => { rows.push({ seq: seq, t: callClockOf(time), who: who, msg: msg, mark: mark === undefined ? null : mark }) }
    row(createSeq, createAt, 'T', 'task created: ' + short, '✦')
    for (let k = 0; k < memberOrder.length; k += 1) {
      const mem = membersById[memberOrder[k]]
      if (inWindow(mem.seq) === true && memberOfCall(mem) === true) row(mem.seq, mem.time, 'M', (mem.name !== null ? mem.name : 'membre') + ' ' + (mem.phase !== null ? mem.phase : 'ready'), '●')
    }
    for (let k = 0; k < winMessages.length; k += 1) {
      const m = winMessages[k]
      if (m.targetId !== null && membersById[m.targetId] !== undefined && targetOfCall(membersById[m.targetId].name) !== true) continue
      const target = membersById[m.targetId] !== undefined && membersById[m.targetId].name !== null ? membersById[m.targetId].name : (m.targetId !== null ? m.targetId.slice(0, 8) : '?')
      row(m.seq, m.time, 'L', 'message → ' + target, '→')
    }
    for (let k = 0; k < winUpdates.length; k += 1) {
      const act = winUpdates[k].args !== null ? str(winUpdates[k].args.action) : null
      if (act === 'claim') row(winUpdates[k].seq, winUpdates[k].time, 'M', 'task claimed', '•')
    }
    if (ask !== null) row(ask.seq, ask.time, 'V', 'review requested' + (askRes !== null ? ' — ' + (gateDecision === 'ko' ? 'rejected' : 'approved') : ''), askRes === null ? '◆' : (gateDecision === 'ko' ? '✕' : '✓'))
    for (let k = 0; k < winConnectors.length; k += 1) {
      const tc = winConnectors[k]
      row(tc.seq, tc.time, 'X', tc.name.split('_')[0] + ' : ' + tc.name.split('_').slice(1).join(' ').toLowerCase().slice(0, 34), '⇄')
    }
    if (completed === true && closeSnap !== null) row(closeSnap.seq, closeSnap.time, 'T', 'task closed', '✓')
    rows.sort((a, b) => (a.seq === null ? -1 : a.seq) - (b.seq === null ? -1 : b.seq))
    for (let k = 0; k < rows.length; k += 1) delete rows[k].seq
    // Assemble the call.
    const durationS = completed === true && closeSnap !== null && createAt !== null && closeSnap.time !== null ? Math.max(0, Math.round((closeSnap.time - createAt) / 1000)) : null
    calls.push({
      id: str(task.id), team: crew, n: crewCounter[crew],
      st: st, short: short, title: str(task.subject),
      meta: (callClockOf(createAt) !== null ? callClockOf(createAt) + ' · ' : '') + (durationS !== null ? Math.floor(durationS / 60) + ' min ' + (durationS % 60) + ' s · ' : '') + (str(task.id) !== null ? str(task.id) : ''),
      scopes: Array.isArray(task.writeScopes) === true ? task.writeScopes.map((s) => str(s)).filter((s) => s !== null) : [],
      nodes: nodes, wires: wires, events: rows,
      hitl: { wait: ask !== null && askRes === null, decision: gateDecision },
      startedAt: createAt, endedAt: closeSnap !== null ? closeSnap.time : null,
    })
  }
  // Build the member and crew summaries.
  const members = memberOrder.map((mid) => membersById[mid])
  const crewsById = {}
  const crewList = []
  const crewAdd = (id) => {
    if (id === null || crewsById[id] !== undefined) return
    crewsById[id] = { id: id, name: callCrewName(id), members: [] }
    crewList.push(crewsById[id])
  }
  for (let i = 0; i < members.length; i += 1) crewAdd(members[i].crew)
  for (let i = 0; i < calls.length; i += 1) crewAdd(calls[i].team)
  for (let i = 0; i < members.length; i += 1) if (members[i].crew !== null && crewsById[members[i].crew] !== undefined) crewsById[members[i].crew].members.push(members[i].name)
  for (let i = 0; i < crewList.length; i += 1) {
    const c = crewList[i]
    c.count = calls.filter((x) => x.team === c.id).length
    if (c.name === null) c.name = c.id
  }
  return { calls: calls, members: members, crews: crewList }
}

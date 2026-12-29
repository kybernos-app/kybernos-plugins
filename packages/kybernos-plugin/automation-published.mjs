// An automation published to this computer from the person's laptop (ADR 0052, the server's outbox of 2026-10-23): what the computer's reporter hands to
// `POST /kybernos/tasks/apply`, turned into a change of the task list. Pure: index.js gives it the list, the rules it already has (the sanitizer, the
// frequency rule, the next run) and the clock; the list is changed in place, inside the store's own serialized write.
//
// A published task is an ordinary task with one more field, `published: { ref, at }`. `ref` is the id the laptop gave it, and it is the id the reporter
// reports to the platform for it (a schedule row, a run), so that the person's laptop finds its automation again by the id it knows. The server's
// definition is never trusted whole: only eight fields are read (the six of an automation, its time box and the AI Agent Team it runs), everything else of a task (a home session, a workspace, a webhook, who is told) is
// the computer's own and keeps its defaults.
//
// An automation that asks first (`ask`) is accepted only when this computer can ask its person: the cloud plugin's gate is there (`deps.askAllowed()`). The computer runs with no approval
// prompt of its own (DSH's question card has nobody in front of it), so without that gate such a run would act without asking: it is refused, `approval_path_missing`, and the platform
// is told so. A task that was made on this computer is never touched: only a task whose `published.ref` matches is replaced or removed.

export const REF = /^[A-Za-z0-9_.:-]{1,64}$/u

/** The id a task is known by outside this computer: the laptop's id when it was published, else its own. */
export const refOf = (task) => (task !== null && typeof task === 'object' && task.published !== null && typeof task.published === 'object' && REF.test(String(task.published.ref)) ? String(task.published.ref) : null)

const fail = (code) => ({ ok: false, code })

/** The six fields of a published definition, as the sanitizer should see them; null when it is not an object. */
const inputOf = (raw) => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (raw.callLimits != null || raw.budget != null || raw.failureLimit != null) return null
  const input = { name: raw.name, prompt: raw.prompt, schedule: raw.schedule, active: raw.active, approvals: raw.approvals }
  if (raw.needs !== undefined) input.needs = raw.needs
  if (raw.maxMinutes !== undefined) input.maxMinutes = raw.maxMinutes
  return input
}

const TEAM_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/u
const TEAM_HASH = /^[0-9a-f]{64}$/u
/** The AI Agent Team a published definition runs (2026-12-09): `{ id, hash }`, null when it names none, false when what it names is malformed. */
const teamOf = (raw) => {
  if (raw.team === undefined || raw.team === null) return null
  const t = raw.team
  if (typeof t !== 'object' || Array.isArray(t) || !TEAM_ID.test(String(t.id)) || !TEAM_HASH.test(String(t.hash))) return false
  return { id: String(t.id), hash: String(t.hash) }
}

/**
 * Applies one op to the task list.
 *   tasks: the stored array (changed in place)   op: 'put' | 'delete'   ref: the laptop's id for the automation   raw: the definition (put)
 *   deps:  { sanitize(input) -> {ok, task, error}, frequent(clean, input, previous) -> null | refusal, nextRun(task, nowMs) -> ms | null,
 *            neverRuns(task, nextMs) -> bool, newId() -> string, nowMs() -> number, askAllowed() -> bool (this computer can ask its person; absent = no),
 *            teamHeld({ id, hash }) -> bool (this computer holds that team's pack; absent = no) }
 * Returns { ok: true, state: 'applied', created? | removed? } or { ok: false, code } with a code from a closed list (it is sent to the platform as is):
 * invalid_op, invalid_ref, invalid_task, approval_path_missing, team_missing, too_frequent, never_runs.
 */
export const applyOp = (tasks, op, ref, raw, deps) => {
  if (op !== 'put' && op !== 'delete') return fail('invalid_op')
  if (typeof ref !== 'string' || REF.test(ref) !== true) return fail('invalid_ref')
  if (op === 'delete') {
    let removed = 0
    for (let i = tasks.length - 1; i >= 0; i -= 1) if (refOf(tasks[i]) === ref) { tasks.splice(i, 1); removed += 1 }
    // Taking away what is not there is done: a removal sent twice must not fail the second time.
    return { ok: true, state: 'applied', removed }
  }
  const input = inputOf(raw)
  if (input === null) return fail('invalid_task')
  if (input.approvals !== 'auto' && (input.approvals !== 'ask' || typeof deps.askAllowed !== 'function' || deps.askAllowed() !== true)) return fail('approval_path_missing')
  // A team's automation is accepted only once its pack is here (the laptop sends it first, as a job of its own): a run must never start without its team.
  const team = teamOf(raw)
  if (team === false) return fail('invalid_task')
  if (team !== null && (typeof deps.teamHeld !== 'function' || deps.teamHeld(team) !== true)) return fail('team_missing')
  const clean = deps.sanitize(input)
  if (clean === null || typeof clean !== 'object' || clean.ok !== true) return fail('invalid_task')
  const at = tasks.findIndex((t) => refOf(t) === ref)
  const previous = at >= 0 ? tasks[at] : null
  if (deps.frequent(clean.task, input, previous) !== null) return fail('too_frequent')
  const nowMs = deps.nowMs()
  const now = new Date(nowMs).toISOString()
  const task = previous === null
    ? Object.assign({ id: deps.newId(), createdAt: now, updatedAt: now, history: [], lastRun: null }, clean.task, { published: { ref, at: now } })
    : Object.assign({}, previous, clean.task, { id: previous.id, createdAt: previous.createdAt, updatedAt: now, history: Array.isArray(previous.history) ? previous.history : [], published: { ref, at: previous.published.at } })
  // Kept as `agentTeam` (a task's `team` is the mark of a copy of a workspace's Team automation, on the laptop).
  if (team !== null) task.agentTeam = team
  else delete task.agentTeam
  const next = deps.nextRun(task, nowMs)
  if (deps.neverRuns(task, next) === true) return fail('never_runs')
  task.nextRun = next === null ? null : new Date(next).toISOString()
  if (at >= 0) tasks[at] = task
  else tasks.push(task)
  return { ok: true, state: 'applied', created: at < 0 }
}

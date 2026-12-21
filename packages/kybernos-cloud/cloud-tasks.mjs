// The person's tasks on their cloud computer (step 3 of the delegation from Kybernos, 2026-12-08): each mission handed over with `cloud_computer_task` runs in a thread of its
// own on the server, so several run at once. This keeps the list the « Tâches dans le cloud » card shows: the state of each (read from the server's job), its last steps (the
// job's `step` events, which the computer's runner writes), its answer once there is one, and « Arrêter » (the job's cancel). The list lives in memory and in a small file of the
// profile, so a restart keeps it: 20 tasks at most, none older than a day. Nothing here throws: every call answers a plain object.

export const TASKS_MAX = 20
export const TASK_KEEP_MS = 24 * 60 * 60 * 1000
/** How long a finished task stays on the card. */
export const SHOWN_AFTER_END_MS = 60 * 60 * 1000
/** Steps kept per task: enough for every role of a team (step 4) to keep its last one. */
export const STEPS_KEPT = 40
export const TITLE_MAX = 60

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// `stopping`: « Arrêter » was asked and the server took it, the computer has not acknowledged yet (its next heartbeat, a few seconds).
const STATES = ['waiting', 'running', 'stopping', 'done', 'failed', 'stopped']
const FINAL = new Set(['done', 'failed', 'stopped'])

/** A server job's status in the card's words. */
export const stateOf = (status) => {
  if (status === 'queued') return 'waiting'
  if (status === 'claimed') return 'running'
  if (status === 'done') return 'done'
  if (status === 'canceled') return 'stopped'
  if (status === 'failed') return 'failed'
  return null
}

/** One line of text with no control character, cut to `max`. */
const line = (v, max) => typeof v === 'string' ? Array.from(v).map((c) => { const n = c.charCodeAt(0); return n < 32 || n === 0x7f || n === 0x2028 || n === 0x2029 ? ' ' : c }).join('').replace(/ +/g, ' ').trim().slice(0, max) : ''

/** The title of a task: its mission's first words. */
export const taskTitle = (mission) => {
  const t = line(mission, 400)
  return t.length <= TITLE_MAX ? t : t.slice(0, TITLE_MAX - 1).trimEnd() + '…'
}

const TOOL = /^[a-z0-9_.:-]{1,40}$/
/**
 * A step of the computer's runner (`{ tool, label?, path? }`, kyby-steps.mjs) as `{ tool, label }`, or null. The card words it in the person's language from the tool (« Lance une
 * commande : sleep »), so the tool stays a closed code and the label a name.
 */
export const stepOf = (data) => {
  if (data === null || typeof data !== 'object' || typeof data.tool !== 'string' || !TOOL.test(data.tool)) return null
  const label = line(data.label, 80)
  const path = line(data.path, 120)
  const who = line(data.who, 60)
  return { tool: data.tool, label: label === '' ? path : label, ...(who !== '' ? { who } : {}) }
}
/** A stored step, checked again; a step kept as plain text by an older version is a step with no tool. */
const stepClean = (x) => {
  if (typeof x === 'string') { const label = line(x, 220); return label === '' ? null : { tool: '', label } }
  if (x === null || typeof x !== 'object' || typeof x.tool !== 'string' || (x.tool !== '' && !TOOL.test(x.tool))) return null
  const who = line(x.who, 60)
  return { tool: x.tool, label: line(x.label, 220), ...(who !== '' ? { who } : {}) }
}
/** A task's team (step 4): its id, name and roles, each marked when it runs on the computer's default model. */
const teamClean = (x) => {
  if (x === null || typeof x !== 'object' || typeof x.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(x.id)) return null
  const roles = Array.isArray(x.roles) ? x.roles.filter((r) => r !== null && typeof r === 'object' && typeof r.id === 'string').map((r) => ({ id: line(r.id, 64), fellBack: r.fellBack === true, ...(r.lead === true ? { lead: true } : {}) })).filter((r) => r.id !== '').slice(0, 24) : []
  return { id: x.id, name: line(x.name, 80) || x.id, roles }
}

/** A stored task, checked again: the file is the host's own, but a broken one reads as nothing rather than as anything else. */
const clean = (t) => {
  if (t === null || typeof t !== 'object' || typeof t.id !== 'string' || !UUID.test(t.id) || typeof t.workspace !== 'string' || !UUID.test(t.workspace)) return null
  if (typeof t.thread !== 'string' || !UUID.test(t.thread) || !Number.isFinite(t.startedAt)) return null
  return {
    id: t.id.toLowerCase(),
    workspace: t.workspace.toLowerCase(),
    thread: t.thread.toLowerCase(),
    title: line(t.title, TITLE_MAX) || '…',
    state: STATES.includes(t.state) ? t.state : 'waiting',
    startedAt: t.startedAt,
    endedAt: Number.isFinite(t.endedAt) ? t.endedAt : null,
    steps: Array.isArray(t.steps) ? t.steps.map(stepClean).filter((s) => s !== null).slice(-STEPS_KEPT) : [],
    seq: Number.isInteger(t.seq) && t.seq >= -1 ? t.seq : -1,
    answer: typeof t.answer === 'string' ? t.answer.slice(0, 600) : null,
    files: Array.isArray(t.files) ? t.files.filter((f) => typeof f === 'string').map((f) => line(f, 200)).slice(0, 20) : [],
    told: t.told === true,
    computer: typeof t.computer === 'string' && UUID.test(t.computer) ? t.computer.toLowerCase() : null,
    team: teamClean(t.team),
  }
}

/**
 * deps: `apiCall(path, { method, token, body, timeoutMs })` → `{ status, body }` (never throws), `token()` → string | null, `now()` → ms, `load()` → the stored list or null,
 * `save(list)`, `ended(task)` → called once when a task ends (the host's notice), optional.
 */
export function createCloudTasks (deps) {
  let list = null
  const cancellations = new Map()
  const all = () => {
    if (list === null) {
      let raw = null
      try { raw = deps.load() } catch (e) { raw = null }
      list = Array.isArray(raw) ? raw.map(clean).filter((t) => t !== null) : []
    }
    const cut = deps.now() - TASK_KEEP_MS
    list = list.filter((t) => t.startedAt >= cut).slice(-TASKS_MAX)
    return list
  }
  const persist = () => { try { deps.save(all()) } catch (e) { /* the list stays in memory */ } }
  const find = (id) => typeof id === 'string' ? all().find((t) => t.id === id.toLowerCase()) : undefined

  const ok = (res) => res !== null && res !== undefined && res.status === 200 && res.body !== null && typeof res.body === 'object'

  /** Reads one task from the server: its job, its new steps, and its answer once it is over. */
  const readOne = async (token, t) => {
    const base = '/v1/workspaces/' + encodeURIComponent(t.workspace) + '/runner/jobs/' + encodeURIComponent(t.id)
    const job = await deps.apiCall(base, { method: 'GET', token, timeoutMs: 10000 })
    if (job !== null && job !== undefined && job.status === 404) { t.state = 'failed'; t.endedAt = deps.now(); return }
    if (!ok(job) || job.body.job === null || typeof job.body.job !== 'object') return
    let state = stateOf(job.body.job.status)
    if (state === null) return
    if (state === 'running' && job.body.job.cancel_requested === true) state = 'stopping'
    const ev = await deps.apiCall(base + '/events?since=' + String(t.seq) + '&limit=200', { method: 'GET', token, timeoutMs: 10000 })
    if (ok(ev) && Array.isArray(ev.body.events)) {
      for (const e of ev.body.events) {
        if (e === null || typeof e !== 'object' || !Number.isInteger(e.seq)) continue
        if (e.seq > t.seq) t.seq = e.seq
        if (e.type !== 'step') continue
        const s = stepOf(e.data)
        if (s !== null) t.steps.push(s)
      }
      t.steps = t.steps.slice(-STEPS_KEPT)
    }
    if (FINAL.has(state) && t.answer === null && state === 'done') {
      const m = await deps.apiCall('/v1/threads/' + encodeURIComponent(t.thread) + '/messages?limit=5', { method: 'GET', token, timeoutMs: 10000 })
      if (ok(m) && Array.isArray(m.body.messages)) {
        const a = m.body.messages.find((x) => x !== null && typeof x === 'object' && x.role === 'assistant' && typeof x.content === 'string')
        if (a !== undefined) t.answer = a.content.slice(0, 600)
      }
    }
    // A GET started before cancel can finish after the POST or a final GET.
    if (FINAL.has(t.state) || (t.state === 'stopping' && !FINAL.has(state))) return
    t.state = state
    if (FINAL.has(state) && t.endedAt === null) {
      const at = Date.parse(job.body.job.finished_at)
      t.endedAt = Number.isFinite(at) ? at : deps.now()
    }
  }

  return {
    /** A task the tool has just sent. */
    add (task) {
      const t = clean({ ...task, title: taskTitle(task.title), state: 'waiting', steps: [], seq: -1, answer: null, files: [], told: false })
      if (t === null) return false
      all().push(t)
      persist()
      return true
    },
    /** The files that came back for a task (mission-transfer), shown under it. */
    filesBack (id, names) {
      const t = find(id)
      if (t === undefined || !Array.isArray(names) || names.length === 0) return
      t.files = t.files.concat(names.filter((n) => typeof n === 'string').map((n) => line(n, 200))).slice(0, 20)
      persist()
    },
    /** How many tasks are not over. */
    open () { return all().filter((t) => !FINAL.has(t.state)).length },
    /** Reads every task that is not over; a task that ends is announced once (`ended`). */
    async refresh () {
      try {
        const token = deps.token()
        if (token === null) return false
        const open = all().filter((t) => !FINAL.has(t.state))
        if (open.length === 0) return true
        for (const t of open) await readOne(token, t)
        for (const t of all()) {
          if (FINAL.has(t.state) && !t.told) {
            t.told = true
            if (typeof deps.ended === 'function') { try { deps.ended(t) } catch (e) { /* the notice is a help */ } }
          }
        }
        persist()
        return true
      } catch (e) { return false }
    },
    /** What the card shows: the tasks not over, and those that ended in the last hour, newest first. */
    view () {
      const cut = deps.now() - SHOWN_AFTER_END_MS
      const tasks = all()
        .filter((t) => !FINAL.has(t.state) || (t.endedAt !== null && t.endedAt >= cut))
        .slice().reverse()
        .map((t) => ({ id: t.id, title: t.title, state: t.state, startedAt: new Date(t.startedAt).toISOString(), endedAt: t.endedAt === null ? null : new Date(t.endedAt).toISOString(), steps: t.steps.map((x) => ({ tool: x.tool, label: x.label, ...(x.who !== undefined ? { who: x.who } : {}) })), answer: t.answer, files: t.files.slice(), team: t.team === null ? null : { id: t.team.id, name: t.team.name, roles: t.team.roles.map((r) => ({ id: r.id, fellBack: r.fellBack, ...(r.lead === true ? { lead: true } : {}) })) } }))
      return { ok: true, tasks }
    },
    state (id) { return find(id)?.state },
    /** Chat Stop and the task card can race. Share one request per job. */
    async stop (body) {
      try {
        const token = deps.token()
        if (token === null) return { ok: false, error: 'not_connected' }
        const t = body !== null && typeof body === 'object' ? find(body.id) : undefined
        if (t === undefined) return { ok: false, error: 'unknown' }
        if (FINAL.has(t.state)) return { ok: false, error: 'over' }
        if (t.state === 'stopping') return { ok: true, state: t.state }
        if (cancellations.has(t.id)) return await cancellations.get(t.id)
        const request = (async () => {
          const res = await deps.apiCall('/v1/workspaces/' + encodeURIComponent(t.workspace) + '/runner/jobs/' + encodeURIComponent(t.id) + '/cancel', { method: 'POST', token, timeoutMs: 15000 })
          if (res === null || res === undefined || (res.status !== 200 && res.status !== 202)) return { ok: false, error: res && res.status === 409 ? 'over' : 'refused' }
          // Acknowledge immediately; the regular refresh checks the runner's acknowledgement.
          if (!FINAL.has(t.state)) {
            const job = res.body?.job
            if (job?.id === t.id && job.status === 'canceled') {
              t.state = 'stopped'
              t.endedAt = deps.now()
            } else t.state = 'stopping'
          }
          persist()
          return { ok: true, state: t.state }
        })()
        cancellations.set(t.id, request)
        try { return await request } finally { cancellations.delete(t.id) }
      } catch (e) { return { ok: false, error: 'refused' } }
    },
    /** « Effacer »: drops the tasks that are over from the card (the running ones stay), and remembers it across a restart. */
    dismiss () {
      try {
        list = all().filter((t) => !FINAL.has(t.state))
        persist()
        return { ok: true }
      } catch (e) { return { ok: false, error: 'refused' } }
    },
  }
}

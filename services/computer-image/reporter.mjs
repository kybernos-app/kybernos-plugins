// A cloud computer's reporter (ADR 0052 §§ 10 and 13). A separate process next to DSH, with no dependency and no access to anything of the
// platform but its own restricted token: it says that the computer is up, that it is busy and how loaded it is, what automations it has, and which runs ended.
// It reads what DSH and the Kybernos plugin already keep on the volume and writes nothing there but its own small list of what it has
// reported and the token it gives the plugin's apply door (see « what the person's laptop published here »); it changes nothing about how a run is made. What it sends is ids, labels, times, outcome codes and a few load figures, never a prompt or a result,
// with one exception the person chose (2026-12-09): a run of an AI Agent Team's automation sends its answer and the files it wrote in its `out` folder back to its person, as a mission does.
//
//   KYBERNOS_API             the platform's address       KYBERNOS_COMPUTER_TOKEN   its restricted token
//   DSH_HOME                 the profile on the volume    DSH_PORT                  DSH's loopback port (3081)
//   KYBERNOS_IMAGE_VERSION   a short build name, sent once
//
// It never stops DSH and is never fatal: a platform that cannot be reached is tried again with a pause; a token that is refused makes it
// quiet (one try every five minutes), because a computer whose token was revoked has nothing left to say.
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import os from 'node:os'
import { randomBytes } from 'node:crypto'
import * as fsp from 'node:fs/promises'
import { MISSION_MAX_BYTES, listFiles, pickFiles, sha256 } from './mission-files.mjs'

const API = String(process.env.KYBERNOS_API || '').replace(/\/+$/u, '')
const TOKEN = String(process.env.KYBERNOS_COMPUTER_TOKEN || '')
const HOME = String(process.env.DSH_HOME || '')
const DSH_PORT = Number(process.env.DSH_PORT || 3081)
const VERSION = String(process.env.KYBERNOS_IMAGE_VERSION || '').replace(/[^A-Za-z0-9._+-]/gu, '').slice(0, 40)
// What this computer says it can do, once, at `ready`: the platform sends it an automation that asks first only if `ask_approvals` is there. It is the image's own claim; the plugin's door
// checks again (it refuses such an automation unless the cloud plugin's gate is present), so a plugin older than this reporter refuses it and the person is told, never run unasked.
// `variables`: it reads its person's variables, and the login and password they chose, at each start (boot-settings.mjs).
// `setup`: its runner hands a copy of the person's setup to the plugin instead of a model (runner.mjs, `runSetup`).
export const CAPABILITIES = Object.freeze(['ask_approvals', 'variables', 'setup'])
const BEAT_MS = Number(process.env.KYBERNOS_REPORT_EVERY_MS || 30_000)
// A beat answers at once; one that was in flight when the machine was suspended never does, and its timeout counts only the time the machine ran (see runner.mjs, CLAIM_TIMEOUT_MS).
export const HEARTBEAT_TIMEOUT_MS = Number(process.env.KYBERNOS_REPORT_BEAT_TIMEOUT_MS || 6000)

const log = (line) => console.log('[reporter] ' + line)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { return null } }

// ── the platform ─────────────────────────────────────────────────────────────────────────────
// What went wrong is said once per kind and path (a code, never a body): a computer that cannot reach its platform is a thing to read in its log.
const said = new Set()
const sayOnce = (key, line) => { if (!said.has(key)) { said.add(key); log(line) } }

// After a call that failed, the next one goes on a connection of its own: the one it used may be a socket that died with a suspend.
let fresh = false
export async function call (method, path, body, timeoutMs = 15_000) {
  try {
    const r = await fetch(API + path, {
      method,
      headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json', ...(fresh ? { connection: 'close' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    })
    fresh = false
    const text = await r.text()
    let json = null
    try { json = JSON.parse(text) } catch (e) { /* not json */ }
    if (r.status >= 300) sayOnce(`${path}:${r.status}`, `${method} ${path} answered ${r.status}`)
    else if (said.size > 0) { said.clear(); log(`${method} ${path} answered ${r.status}: the platform is reachable again`) }
    return { status: r.status, json }
  } catch (e) {
    const code = (e && e.cause && (e.cause.code || e.cause.name)) || (e && e.name) || 'error'
    sayOnce(`${path}:net:${code}`, `${method} ${path} could not be sent (${code})`)
    fresh = true
    return { status: 0, json: null }
  }
}

// ── what DSH and the plugin keep ───────────────────────────────────────────────────────────────
const tasksFile = () => join(HOME, 'kybernos', 'tasks.json')
const projectionDir = () => join(HOME, 'storages', 'session_projcache', 'sessions')
const reportedFile = () => join(HOME, 'kybernos', 'reported-runs.json')

const readTasks = () => {
  const t = readJson(tasksFile())
  return Array.isArray(t) ? t.filter((x) => x !== null && typeof x === 'object') : []
}

const HIDDEN = new RegExp('[' + [[0, 0x1f], [0x7f, 0x7f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]].map(([a, b]) => String.fromCharCode(a) + '-' + String.fromCharCode(b)).join('') + '<>]', 'gu')
export const cleanLabel = (v) => String(v ?? '').replace(HIDDEN, ' ').replace(/\s+/gu, ' ').trim().slice(0, 80) || 'Automation'
const isoOrNull = (v) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? new Date(t).toISOString() : null }
const idOk = (v) => /^[A-Za-z0-9_.:-]{1,64}$/u.test(String(v))
/** The id a task is known by outside this computer: the laptop's id when it was published here (the plugin's `published.ref`), else its own. */
export const externalIdOf = (t) => (t !== null && typeof t === 'object' && t.published !== null && typeof t.published === 'object' && idOk(t.published.ref) ? String(t.published.ref) : String(t.id))

/** The projection of a session: closed (its turn ended) and when it last changed. */
export function sessionState (sessionId) {
  const file = join(projectionDir(), sessionId + '.json')
  try {
    const rows = JSON.parse(readFileSync(file, 'utf8')).record.rows
    const open = rows.turnBoundary?.val?.openTurnStartSeq
    const steps = rows.sessionStats?.val?.steps ?? 0
    // `turnOpen`: a turn is begun and not ended. A turn cut before its first step ends has `steps` 0 (not `closed`) and no open turn: that is how a stop is confirmed.
    return { closed: open === null && steps > 0, turnOpen: open !== null && open !== undefined, at: statSync(file).mtime.toISOString() }
  } catch (e) { return null }
}

/** How long a run that was told to go on, and whose session was not written to since, is still taken for going on rather than for ended (its machine may have been frozen under it). */
export const CONTINUE_GRACE_MS = 30 * 60_000
/**
 * True while a run that was answered and told to go on has not shown any sign of it: its session still reads as closed, but that is the end of its FIRST turn, which came before the
 * question was answered (a machine put to sleep right after taking the answer wakes with exactly that picture, measured on Fly dev 2026-10-24: the run was reported « completed » at
 * the end of its first turn, three seconds after it started). `continuedAt` is when the plugin told it to go on; a write to the session after that means it did.
 */
export const stillContinuing = (entry, state, nowMs = Date.now()) => {
  const at = entry !== null && typeof entry === 'object' ? Date.parse(String(entry.continuedAt)) : NaN
  if (!Number.isFinite(at) || state === null || state === undefined) return false
  return Date.parse(state.at) <= at && nowMs - at < CONTINUE_GRACE_MS
}

const lastOutcome = (task) => {
  const h = Array.isArray(task.history) ? task.history : []
  const last = h[h.length - 1]
  if (last === undefined || last === null) return { status: null, reason: null }
  // Its run stopped to ask the person and has not been answered: the platform's schedule row says so (the run itself is reported once, when it really ends).
  if (last.status === 'waiting_approval') return { status: 'waiting_approval', reason: 'approval_pending' }
  if (last.status === 'error') return { status: 'error', reason: 'run_failed' }
  if (typeof last.sessionId === 'string') {
    const s = sessionState(last.sessionId)
    if (s !== null && s.closed && !stillContinuing(last, s)) return { status: 'completed', reason: null }
  }
  return { status: null, reason: null }
}

export function scheduleOf (tasks) {
  const out = []
  for (const t of tasks) {
    if (!idOk(t.id)) continue
    const mode = t.schedule && typeof t.schedule === 'object' ? t.schedule.mode : null
    const o = lastOutcome(t)
    out.push({
      id: externalIdOf(t),
      label: cleanLabel(t.name),
      kind: mode === 'cron' || mode === 'once' || mode === 'webhook' ? mode : 'manual',
      enabled: t.active !== false,
      next_run_at: isoOrNull(t.nextRun),
      last_run_at: isoOrNull(t.lastRun),
      last_status: o.status,
      last_reason: o.reason,
      tool_profile: null
    })
  }
  return out.slice(0, 50)
}

function loadReported () {
  const r = readJson(reportedFile())
  return new Set(Array.isArray(r) ? r.filter((x) => typeof x === 'string') : [])
}
function saveReported (set) {
  try {
    mkdirSync(join(HOME, 'kybernos'), { recursive: true })
    const list = [...set].slice(-2000)
    writeFileSync(reportedFile() + '.tmp', JSON.stringify(list), { mode: 0o600 })
    renameSync(reportedFile() + '.tmp', reportedFile())
  } catch (e) { /* the next report will send them again: the platform counts a run once */ }
}

// The screen (step 5): what the platform says of Kaby's browser and screen on this computer (`screen` in every answer about itself: false when the person's team keeps them
// from a member's own computer). Written where screen.mjs reads it, in a folder of this boot only, so that a computer never starts its screen on an answer of a past boot.
export const SCREEN_FILE = process.env.KYBERNOS_SCREEN_FILE || '/tmp/kybernos-computer/screen.json'
let screenSaid = null
/** Writes the platform's word on the screen when it changed. An answer without a boolean `screen` changes nothing. */
export function noteScreen (json, file = SCREEN_FILE) {
  if (json === null || typeof json !== 'object' || typeof json.screen !== 'boolean') return false
  // « Recette » (step 6) rides with it: the platform's end of it, or null. The turn gate reads it there (kybernos-cloud/recette-gate.mjs).
  const recette = typeof json.recette_until === 'string' ? json.recette_until : null
  const said = JSON.stringify({ screen: json.screen, recette_until: recette })
  if (screenSaid === said && file === SCREEN_FILE) return false
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file + '.tmp', said, { mode: 0o600 })
    renameSync(file + '.tmp', file)
    if (file === SCREEN_FILE) screenSaid = said
    return true
  } catch (e) { return false }
}

/** How many apps the profile has: the bundles it lists (the plugins it was given and the ones the person installed). Null when it cannot be read. */
export function installedAppsOf (home = HOME) {
  if (!home) return null
  try {
    const pkg = JSON.parse(readFileSync(join(home, 'profiles', 'web', 'package.json'), 'utf8'))
    const b = pkg && pkg.dsh && pkg.dsh.profile && pkg.dsh.profile.bundles
    return Array.isArray(b) ? b.length : null
  } catch (e) { return null }
}

/** Runs of the automations that have ended and were not reported yet: a session the plugin fired whose turn is closed. */
export function endedRuns (tasks, reported) {
  const runs = []
  for (const t of tasks) {
    if (!idOk(t.id)) continue
    const via = t.schedule && t.schedule.mode === 'webhook' ? 'webhook' : t.schedule && t.schedule.mode === 'cron' ? 'cron' : 'once'
    for (const h of Array.isArray(t.history) ? t.history : []) {
      if (h === null || typeof h !== 'object') continue
      // A run that stopped to ask its person is not over: it is reported once, when it ends after the answer.
      if (h.status === 'waiting_approval') continue
      // A run the platform asked for (an assistant's, a webhook's) is reported by the runner's acknowledgement of its job, never a second time here.
      if (h.job === true) continue
      const started = isoOrNull(h.at)
      if (started === null) continue
      const hasSession = typeof h.sessionId === 'string' && idOk(h.sessionId)
      // A fire that never made a session (it failed to start) is a run that ended in error: its id is the automation's and the moment.
      const runId = hasSession ? h.sessionId : t.id + ':' + started
      if (!idOk(runId) || reported.has(runId)) continue
      if (h.status === 'error' || !hasSession) {
        if (h.status !== 'error') continue
        runs.push({ run_id: runId, task_id: externalIdOf(t), via, outcome: 'error', reason: 'run_failed', started_at: started, ended_at: started })
        continue
      }
      const s = sessionState(h.sessionId)
      if (s === null || !s.closed || stillContinuing(h, s)) continue
      const ended = Date.parse(s.at) >= Date.parse(started) ? s.at : started
      runs.push({ run_id: h.sessionId, task_id: externalIdOf(t), via, outcome: 'completed', reason: null, started_at: started, ended_at: ended })
    }
  }
  return runs.slice(0, 100)
}

// ── the results of a team's automation (2026-12-09) ─────────────────────────────────────────────
/** Asks the cloud plugin on the loopback, with this computer's token (the routes the runner uses). */
async function dshLocal (path, body, options = {}) {
  if (typeof options.dsh === 'function') return options.dsh(path, body)
  const local = `http://127.0.0.1:${DSH_PORT}`
  try {
    const r = await fetch(local + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: local, authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) })
    const text = await r.text()
    let json = null
    try { json = JSON.parse(text) } catch (e) { /* not json */ }
    return { status: r.status, json }
  } catch (e) { return { status: 0, json: null } }
}
async function platformBytes (path, bytes, digest) {
  try {
    const r = await fetch(API + path, { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/octet-stream', 'x-content-sha256': digest }, body: bytes, signal: AbortSignal.timeout(120_000) })
    await r.text()
    return { status: r.status }
  } catch (e) { return { status: 0 } }
}

const n0 = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0)
/** The answer of a team's run as a file: its words, then who did the work (each role, its model and its tokens). */
export function answerFile (text, roles) {
  const words = String(text || '').trim() || '(The run ended with no words.)'
  const list = (Array.isArray(roles) ? roles : []).filter((r) => r !== null && typeof r === 'object' && typeof r.who === 'string' && r.who !== '')
  if (list.length === 0) return words + '\n'
  const lines = list.map((r) => '- ' + r.who + (typeof r.model === 'string' && r.model !== '' ? ' (' + r.model + ')' : '') + ': ' + n0(r.tokens).toLocaleString('en-US') + ' tokens')
  return words + '\n\n---\n\nWho did the work:\n' + lines.join('\n') + '\n'
}

/** Where a team's run writes the files for its person (the cloud plugin tells the lead so). */
export const runOutDir = (sessionId, home = HOME) => join(home, 'automation-runs', sessionId, 'out')

/**
 * Sends a team run's answer (`answer.md`) and the files of its `out` folder to the platform, for its person, under the run's key. `{ ok: false }` when DSH did not answer (the run is
 * reported later, with its files); else `{ ok: true, sent, left }`. The same limits and secret filter as a mission's files.
 */
export async function sendRunResults (sessionId, options = {}) {
  const upload = options.upload ?? platformBytes
  const answer = await dshLocal('/kybernos-cloud/turn/answer', { sessionId }, options)
  if (answer.status === 0) return { ok: false }
  const text = answer.json !== null && answer.json.ok === true && typeof answer.json.text === 'string' ? answer.json.text : ''
  const steps = await dshLocal('/kybernos-cloud/turn/answer', { sessionId, steps: true, since: 1e9 }, options)
  const roles = steps.json !== null && steps.json.ok === true && Array.isArray(steps.json.roles) ? steps.json.roles : []
  const key = encodeURIComponent(sessionId)
  const sent = []
  const left = []
  const first = Buffer.from(answerFile(text, roles), 'utf8')
  const a = await upload('/v1/computer/mission-files?run_key=' + key + '&name=answer.md', first, sha256(first))
  if (a.status === 201) sent.push('answer.md'); else left.push({ path: 'answer.md', why: 'refused' })
  const dir = options.outDir ?? runOutDir(sessionId)
  const io = options.io ?? fsp
  let picked = { files: [], left: [] }
  try { picked = await pickFiles({ root: dir, paths: await listFiles(dir, io), io }) } catch (e) { /* no folder: the answer alone */ }
  left.push(...picked.left)
  let total = first.length
  for (const f of picked.files.slice(0, 19)) {
    if (f.name === 'answer.md' || total + f.size > MISSION_MAX_BYTES) { left.push({ path: f.path, why: 'mission_too_large' }); continue }
    const r = await upload('/v1/computer/mission-files?run_key=' + key + '&name=' + encodeURIComponent(f.name), f.bytes, f.sha256)
    if (r.status === 201) { sent.push(f.name); total += f.size } else left.push({ path: f.path, why: 'refused' })
  }
  if (left.length > 0) log(`${left.length} file(s) of a team run stayed on this computer`)
  return { ok: true, sent, left }
}

/** Sessions with a turn still open that changed lately: what keeps a computer from being put to sleep for idleness. */
function openSessions () {
  let n = 0
  try {
    const cutoff = Date.now() - 15 * 60_000
    for (const f of readdirSync(projectionDir())) {
      if (!f.endsWith('.json')) continue
      const file = join(projectionDir(), f)
      if (statSync(file).mtimeMs < cutoff) continue
      const rows = JSON.parse(readFileSync(file, 'utf8')).record.rows
      if (rows.turnBoundary?.val?.openTurnStartSeq !== null && rows.turnBoundary?.val?.openTurnStartSeq !== undefined) n += 1
      if (n >= 1000) break
    }
  } catch (e) { /* no session yet */ }
  return n
}

// ── how loaded the computer is ──────────────────────────────────────────────────────────────────
// The Kybernos plugin keeps the one reading of the machine (a level, the room for runs, the runs going). The reporter asks it on the loopback,
// as the claimer does, and passes a short summary on in the beat: numbers and ids, never a prompt.
const whole = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n))) : 0 }

/** MemAvailable and MemTotal in MB, from the text of /proc/meminfo; null when they are not there. Never MemFree: the page cache makes it read near zero on a healthy machine. */
export function memoryOf (text) {
  const kb = (name) => { const m = new RegExp('^' + name + ':\\s+(\\d+)\\s*kB', 'mu').exec(String(text)); return m === null ? null : Number(m[1]) }
  const avail = kb('MemAvailable')
  const total = kb('MemTotal')
  if (avail === null || total === null || total <= 0) return null
  return { availMb: Math.round(avail / 1024), totalMb: Math.round(total / 1024) }
}

/** The `load` of a beat, from what the plugin answered (`GET /kybernos/automation-load`) and the memory just read; null when there is nothing true to say. */
export function loadOf (view, memory) {
  if (view === null || typeof view !== 'object' || view.ok !== true) return null
  if (view.level !== 'ok' && view.level !== 'busy' && view.level !== 'high') return null
  // With the machine's reading switched off or forced the plugin has no pressure: that is not the machine's load, so nothing is said.
  if (typeof view.pressure !== 'number' || !Number.isFinite(view.pressure)) return null
  if (memory === null || typeof memory !== 'object') return null
  return {
    level: view.level,
    pressure: whole(view.pressure, 100),
    cpu_per_core: typeof view.loadPerCpu === 'number' && Number.isFinite(view.loadPerCpu) ? Math.max(0, Math.min(64, Math.round(view.loadPerCpu * 100) / 100)) : 0,
    mem_avail_mb: whole(memory.availMb, 1_048_576),
    mem_total_mb: Math.max(1, whole(memory.totalMb, 1_048_576)),
    running: whole(view.inFlight, 64),
    waiting: whole(view.waiting, 64),
    allowed: whole(view.allowed, 64)
  }
}

/** The automations that have a run going, by the id they are known by outside this computer (`ids` maps the plugin's id to it), with the moment the run started (at most eight). */
export function runningTasksOf (view, nowMs, ids) {
  const runs = view !== null && typeof view === 'object' && Array.isArray(view.runs) ? view.runs : []
  const out = []
  for (const r of runs) {
    if (r === null || typeof r !== 'object' || !idOk(r.taskId)) continue
    const ref = ids instanceof Map && ids.has(String(r.taskId)) ? ids.get(String(r.taskId)) : String(r.taskId)
    if (!idOk(ref)) continue
    const ms = Number(r.elapsedMs)
    out.push({ task_ref: ref, started_at: new Date(nowMs - (Number.isFinite(ms) && ms > 0 ? ms : 0)).toISOString() })
    if (out.length >= 8) break
  }
  return out
}

/** The body of a beat: what it always said (sessions open, memory in use), and the load when the plugin could say it. An older platform ignores the added keys. */
export function beatOf (sessions, usedMb, view, memory, nowMs, ids, installed = null) {
  const body = { sessions, rss_mb: usedMb }
  if (Number.isInteger(installed) && installed >= 0 && installed <= 100_000) body.installed_apps = installed
  const load = loadOf(view, memory)
  if (load !== null) { body.load = load; body.running_tasks = runningTasksOf(view, nowMs, ids) }
  return body
}

async function readLoadView () {
  try {
    const local = `http://127.0.0.1:${DSH_PORT}`
    const r = await fetch(local + '/kybernos/automation-load', { headers: { origin: local }, signal: AbortSignal.timeout(2000) })
    if (r.status !== 200) return null
    return JSON.parse(await r.text())
  } catch (e) { return null }
}
const readMemory = () => { try { return memoryOf(readFileSync('/proc/meminfo', 'utf8')) } catch (e) { return null } }

// ── what the person's laptop published here ─────────────────────────────────────────────────────
// The platform says in its answers how many definitions wait (`pending_tasks`). The reporter fetches them, hands each to the plugin on the loopback
// (`POST /kybernos/tasks/apply`: the plugin's own rules and its own serialized write) and tells the platform how it went. It never writes the task list
// itself. The plugin takes the call only with the token kept in the profile (0600, made here): a laptop's DSH has no such file, so no such door.
const applyTokenFile = () => join(HOME, 'kybernos', 'apply-token')
export function ensureApplyToken () {
  try {
    const have = readFileSync(applyTokenFile(), 'utf8').trim()
    if (/^[0-9a-f]{64}$/u.test(have)) return have
  } catch (e) { /* none yet */ }
  const token = randomBytes(32).toString('hex')
  try {
    mkdirSync(join(HOME, 'kybernos'), { recursive: true })
    writeFileSync(applyTokenFile() + '.tmp', token, { mode: 0o600 })
    renameSync(applyTokenFile() + '.tmp', applyTokenFile())
    return token
  } catch (e) { return null }
}

/** One op of the platform's list as the plugin's apply call; null when it is not one this computer can read (it is answered `error`, never guessed at). */
export function applyBodyOf (op) {
  if (op === null || typeof op !== 'object') return null
  if (op.op !== 'put' && op.op !== 'delete') return null
  if (!idOk(op.task_ref)) return null
  if (op.op === 'delete') return { op: 'delete', ref: String(op.task_ref) }
  if (op.body === null || typeof op.body !== 'object' || Array.isArray(op.body)) return null
  return { op: 'put', ref: String(op.task_ref), task: op.body }
}

/** What to tell the platform of the plugin's answer: `{ status: 'applied' }` or `{ status: 'error', code }` with a code the platform accepts. */
export function ackOf (answer) {
  if (answer !== null && typeof answer === 'object' && answer.ok === true) return { status: 'applied' }
  const code = answer !== null && typeof answer === 'object' ? String(answer.code ?? '') : ''
  return { status: 'error', code: /^[a-z0-9_]{1,64}$/u.test(code) ? code : 'apply_failed' }
}

async function postApply (body, token) {
  const local = `http://127.0.0.1:${DSH_PORT}`
  try {
    const r = await fetch(local + '/kybernos/tasks/apply', { method: 'POST', headers: { origin: local, 'content-type': 'application/json', 'x-kybernos-apply-token': token }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
    const text = await r.text()
    if (r.status === 401 || r.status === 403) return { ok: false, code: 'apply_refused' }
    try { return JSON.parse(text) } catch (e) { return { ok: false, code: 'apply_failed' } }
  } catch (e) { return null } // DSH did not answer: nothing is acknowledged, the platform offers it again
}

/** Fetches what waits, applies each op and acknowledges it. Returns how many the platform has now heard of. */
export async function applyPending () {
  const token = ensureApplyToken()
  if (token === null) return 0
  const r = await call('GET', '/v1/computer/tasks/pending')
  if (r.status !== 200 || r.json === null || !Array.isArray(r.json.ops)) return 0
  let answered = 0
  for (const op of r.json.ops.slice(0, 20)) {
    if (op === null || typeof op !== 'object' || !/^[0-9a-f-]{36}$/iu.test(String(op.op_id))) continue
    const body = applyBodyOf(op)
    const answer = body === null ? { ok: false, code: 'invalid_op' } : await postApply(body, token)
    if (answer === null) break
    const a = await call('POST', '/v1/computer/tasks/' + encodeURIComponent(String(op.op_id)) + '/ack', ackOf(answer))
    if (a.status === 200) answered += 1
  }
  if (answered > 0) log(`applied ${answered} definition(s) published from the account`)
  return answered
}

async function dshAnswers () {
  try {
    const r = await fetch(`http://127.0.0.1:${DSH_PORT}/`, { signal: AbortSignal.timeout(2500) })
    await r.text()
    return true
  } catch (e) { return false }
}

// ── the loop ───────────────────────────────────────────────────────────────────────────────────
async function main () {
  if (API === '' || TOKEN === '' || HOME === '') {
    log('no platform, token or profile given: nothing to report to')
    return
  }
  log('started')
  while (!(await dshAnswers())) await sleep(2000)

  // Ready. A token the platform has not written yet (the machine can be faster than the row) answers 401: try again for a while.
  let said = false
  for (let attempt = 0; !said; attempt += 1) {
    const r = await call('POST', '/v1/computer/ready', Object.assign(VERSION === '' ? {} : { version: VERSION }, { capabilities: CAPABILITIES }))
    if (r.status === 200) { said = true; noteScreen(r.json); log('ready: the platform knows this computer is up'); break }
    await sleep(Math.min(300_000, 5000 * (attempt + 1)))
  }

  const reported = loadReported()
  let lastSchedule = ''
  let lastScheduleAt = 0
  for (;;) {
    const tasks = readTasks()
    // The schedule, when it changed or every ten minutes (the platform replaces it as a whole).
    const sched = scheduleOf(tasks)
    const text = JSON.stringify(sched)
    if (text !== lastSchedule || Date.now() - lastScheduleAt > 600_000) {
      const r = await call('PUT', '/v1/computer/schedule', { tasks: sched })
      if (r.status === 200) { lastSchedule = text; lastScheduleAt = Date.now() }
    }
    // The runs that ended since.
    let runs = endedRuns(tasks, reported)
    // A team's run sends its answer and its files first, once: the person's Kybernos looks for them when it sees the run ended. DSH not answering keeps the run for the next round.
    const teamTasks = new Set(tasks.filter((t) => t !== null && typeof t === 'object' && t.agentTeam !== null && typeof t.agentTeam === 'object').map((t) => externalIdOf(t)))
    const held = new Set()
    for (const x of runs) {
      if (x.outcome !== 'completed' || !teamTasks.has(x.task_id) || reported.has('files:' + x.run_id)) continue
      const r = await sendRunResults(x.run_id)
      if (r.ok !== true) { held.add(x.run_id); continue }
      reported.add('files:' + x.run_id)
      saveReported(reported)
    }
    runs = runs.filter((x) => !held.has(x.run_id))
    if (runs.length > 0) {
      const r = await call('POST', '/v1/computer/runs', { runs })
      if (r.status === 200) {
        for (const x of runs) reported.add(x.run_id)
        saveReported(reported)
        log(`reported ${runs.length} run(s)`)
      }
    }
    // A beat: sessions open, memory in use, and how loaded the machine is (the plugin's own reading, asked on the loopback with a short timeout).
    const used = Math.max(0, Math.round((os.totalmem() - os.freemem()) / 1048576))
    const body = beatOf(openSessions(), used, await readLoadView(), readMemory(), Date.now(), new Map(tasks.map((t) => [String(t.id), externalIdOf(t)])), installedAppsOf())
    // Whether DSH still answers, asked twice (one slow answer is not a fault): the platform restarts a machine that says no for five minutes.
    body.answering = (await dshAnswers()) || (await dshAnswers())
    const beat = await call('POST', '/v1/computer/heartbeat', body, HEARTBEAT_TIMEOUT_MS)
    if (beat.status === 200) noteScreen(beat.json)
    if (beat.status === 401 || beat.status === 404) await sleep(300_000)
    // What the person's laptop published since: fetched, applied by the plugin, acknowledged. The schedule is told again at once (the top of the loop), so that
    // the laptop sees the automation will fire.
    if (beat.status === 200 && beat.json !== null && Number(beat.json.pending_tasks) > 0 && (await applyPending()) > 0) { lastSchedule = ''; continue }
    await sleep(BEAT_MS)
  }
}

// Run as a program; a test imports the pure functions above and starts nothing.
if (process.argv[1] !== undefined && import.meta.url === new URL('file://' + process.argv[1]).href) {
  main().catch((e) => { log('stopped: ' + String((e && e.message) || e)); process.exit(0) })
}

// Durable observation goals over a workspace's own sources.
//
// An observation goal watches one or more enabled sources on a rhythm and keeps a small, bounded
// history of signals and notes. Sampling is never implicit: a goal is created manual, a watch goal
// is sampled only by tick() while it is watchable, and a manual goal is sampled only when the owner
// asks for a sample. No timer lives here (the host calls tick()), no agent tool is called and no
// network request is made outside the supplied sources.sample.
//
// Native goal link: an observation may be standalone (no sessionId, no goalId) and then watches on
// its own. When a link is set (sessionId), resolveGoal(wid, sessionId) must return an active goal
// whose id matches goalId; that is checked on create, on edit, on watch, and before/after every
// sample. A revoked or disabled source, a truncated sample and any sampling error are shown as a
// short error code, never as a silent success.
//
// Revisions: every successful user update bumps the workspace revision by one. tick() refreshes
// history, lastAt, lastCheckAt and error without bumping the revision, so a user's revision stays
// valid across ticks; two user updates carrying the same revision are serialized and the second
// gets 'changed'. A manual sample runs its network read outside the writer lock, so a Pause or an
// Edit is never blocked by a slow read; its result is committed only when the goal is still there,
// manual, with the same generation, its sources still enabled and its native goal still active.
// Editing a goal always stops watching (mode returns to manual).
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { evaluateGoalSample } from './goal-signals.mjs'
import { followDecision } from './goal-follow-decision.mjs'

const fail = error => ({ ok: false, error })
const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const control = /[\x00-\x1f\x7f]/
const validKey = x => typeof x === 'string' && x.length > 0 && x.length <= 160 && !control.test(x) && !Object.hasOwn(Object.prototype, x)
const validId = x => typeof x === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(x) && !['__proto__', 'constructor', 'prototype'].includes(x)
const validName = x => typeof x === 'string' && x.length > 0 && x.length <= 120 && !control.test(x)
const short = (x, max = 60) => (typeof x === 'string' ? x.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '')

const MEDIA = { vision: ['images', 'video', 'screen', 'camera'], sound: ['audio', 'mic'] }
const isMedia = rule => rule === 'vision' || rule === 'sound'
const RULES = ['change', 'variation', 'trend', ...Object.keys(MEDIA)]
const MODES = ['manual', 'watch', 'paused']
const FOLLOW = ['check-follow', 'review-follow', 'save-follow']
const ACTIONS = ['create', 'edit', 'watch', 'pause', 'manual', 'sample', 'note', 'media', 'media-note', 'prepare-media', ...FOLLOW]
const validNote = text => typeof text === 'string' && text.trim().length > 0 && text.trim().length <= MAX_NOTE && !control.test(text.trim().replace(/[\n\r\t]/g, ' '))
const KINDS = ['baseline', ...RULES, 'stable']
const SOURCE_KINDS = ['web-stream', 'audio-stream', 'mqtt', 'webhook']
const MAX_GOALS = 100
const MAX_SOURCES = 20
const MAX_NOTES = 200
const MAX_HISTORY = 200
const MAX_TEXT = 12000
const MAX_NOTE = 1000
const MAX_PATH = 200
const MAX_STATE = 4096
const MIN_INTERVAL = 60
const MAX_INTERVAL = 86400
const TASK_CONCURRENCY = 4 // native resolutions and goals in flight per tick
const SAMPLE_CONCURRENCY = 4 // source reads in flight per goal

const clampInterval = x => Number.isInteger(x) && x >= MIN_INTERVAL && x <= MAX_INTERVAL
const validThreshold = (t, rule) => Number.isFinite(t) && (rule === 'sound' ? t > -100 && t <= 0 : rule === 'vision' ? t > 0 && t <= 100 : t >= 0 && t <= 1e9 && (rule !== 'variation' || t > 0))
const validMediaSource = (ids, rule) => Array.isArray(ids) && ids.length === 1 && MEDIA[rule].some(input => ids[0] === 'local-' + input)
const validReading = (rule, value, count) => Number.isFinite(value) && (rule === 'sound' ? value >= -100 && value <= 0 : value >= 0 && value <= 100) && Number.isInteger(count) && count >= 1 && count <= 500
const hashText = text => createHash('sha256').update(text, 'utf8').digest('hex')

async function mapLimit (items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return out
}

function normSignal (s) {
  if (!obj(s) || !KINDS.includes(s.kind) || typeof s.alert !== 'boolean') return null
  const out = { kind: s.kind }
  for (const key of ['value', 'deltaPct']) {
    if (s[key] !== undefined) {
      if (typeof s[key] !== 'number' || !Number.isFinite(s[key])) return null
      out[key] = s[key]
    }
  }
  out.alert = s.alert
  if (s.follow !== undefined) {
    if (!isMedia(s.kind) || !obj(s.follow)) return null
    const { policy, seconds, hits, streak, threshold } = s.follow
    if (!['any', 'sustained', 'recovery'].includes(policy) || ![15, 30, 60].includes(seconds) || !validThreshold(threshold, s.kind) ||
        !Number.isInteger(hits) || hits < 0 || hits > seconds / 5 || !Number.isInteger(streak) || streak < 0 || streak > hits) return null
    out.follow = { policy, seconds, hits, streak, threshold }
  }
  if (s.count !== undefined) {
    if (!Number.isSafeInteger(s.count) || s.count < 0) return null
    out.count = s.count
  }
  return out
}

function sanitizeState (state) {
  if (state === null || state === undefined) return { ok: true, state: null }
  if (!obj(state)) return { ok: false }
  try {
    const text = JSON.stringify(state)
    if (text === undefined || text.length > MAX_STATE) return { ok: false }
    const copy = JSON.parse(text)
    if (!obj(copy)) return { ok: false }
    return { ok: true, state: copy }
  } catch { return { ok: false } }
}

function validStored (g) {
  if (!obj(g) || !validId(g.id) || !validName(g.name)) return false
  if (!Array.isArray(g.sourceIds) || g.sourceIds.length < 1 || g.sourceIds.length > MAX_SOURCES) return false
  if (!g.sourceIds.every(validId) || new Set(g.sourceIds).size !== g.sourceIds.length) return false
  if (!RULES.includes(g.rule) || !validThreshold(g.threshold, g.rule)) return false
  if (typeof g.path !== 'string' || g.path.length > MAX_PATH || control.test(g.path)) return false
  if (!clampInterval(g.intervalSec) || !MODES.includes(g.mode)) return false
  if (isMedia(g.rule) && (!validMediaSource(g.sourceIds, g.rule) || g.mode === 'watch' || g.path !== '')) return false
  if (!Array.isArray(g.notes) || g.notes.length > MAX_NOTES || !Array.isArray(g.history) || g.history.length > MAX_HISTORY) return false
  // Never recover a partially damaged native binding as an unconstrained watch.
  if (('sessionId' in g || 'goalId' in g) && (!validKey(g.sessionId) || !validKey(g.goalId))) return false
  if (!Number.isSafeInteger(g.epoch) || g.epoch < 1 || !Number.isFinite(g.lastCheckAt) || !obj(g.perSource)) return false
  if (!g.notes.every(n => typeof n?.text === 'string' && n.text.length <= MAX_NOTE && Number.isFinite(n.at))) return false
  if (!g.history.every(h => validId(h?.sourceId) && Number.isFinite(h.at) && normSignal(h.signal))) return false
  if (isMedia(g.rule) && !g.history.every(h => h.sourceId === g.sourceIds[0] && h.signal.kind === g.rule && validReading(g.rule, h.signal.value, h.signal.count))) return false
  for (const [sid, checkpoint] of Object.entries(g.perSource)) {
    if (!g.sourceIds.includes(sid) || !obj(checkpoint) || !Number.isFinite(checkpoint.at) || !/^[a-f0-9]{64}$/.test(checkpoint.hash) || !obj(checkpoint.state)) return false
  }
  return true
}

export function createGoalObserver ({ home, sources, resolveGoal, now = Date.now } = {}) {
  if (typeof home !== 'string' || home.length === 0) throw new TypeError('home is required')
  if (!obj(sources) || typeof sources.get !== 'function' || typeof sources.sample !== 'function') throw new TypeError('sources is required')
  const dir = join(home, 'kybernos')
  const file = join(dir, 'workspace-goals.json')
  const inflight = new Map() // workspace + source -> promise of one sample (shared, never repeated concurrently)
  const ctl = new AbortController()
  let aborted = false
  let queue = Promise.resolve()
  let ticking = null

  function serial (fn) {
    const p = queue.then(fn, fn)
    queue = p.then(() => {}, () => {})
    return p
  }

  function load () {
    let raw
    try { raw = readFileSync(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return { v: 1, items: {} }; throw e }
    const data = JSON.parse(raw)
    if (!obj(data) || data.v !== 1 || !obj(data.items)) throw new Error('invalid store')
    for (const [wid, item] of Object.entries(data.items)) {
      if (!validKey(wid) || !obj(item) || !Number.isSafeInteger(item.rev) || item.rev < 0 || !Array.isArray(item.goals) || item.goals.length > MAX_GOALS) throw new Error('invalid store')
      if (!item.goals.every(validStored) || new Set(item.goals.map(g => g.id)).size !== item.goals.length) throw new Error('invalid store')
    }
    return data
  }

  function save (data) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID()
    try {
      writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
      renameSync(tmp, file)
    } catch (e) {
      try { unlinkSync(tmp) } catch {}
      throw e
    }
  }

  function publicGoal (g) {
    const out = { id: g.id, name: g.name }
    if (g.sessionId) out.sessionId = g.sessionId
    if (g.goalId) out.goalId = g.goalId
    out.sourceIds = g.sourceIds.slice()
    out.rule = g.rule
    out.threshold = g.threshold
    out.path = g.path
    out.intervalSec = g.intervalSec
    out.mode = g.mode
    out.lastCheckAt = g.lastCheckAt
    out.notes = g.notes.map(n => ({ text: n.text, at: n.at }))
    out.history = g.history.map(h => ({ sourceId: h.sourceId, at: h.at, signal: normSignal(h.signal) }))
    if (typeof g.lastAt === 'number') out.lastAt = g.lastAt
    if (typeof g.error === 'string' && g.error) out.error = g.error
    return out
  }

  function readSources (wid) {
    try { return sources.get(wid) } catch { return { ok: false, error: 'unavailable' } }
  }

  function snapshot (data, wid) {
    const item = data.items[wid]
    const out = { ok: true, rev: item ? item.rev : 0, goals: item ? item.goals.map(publicGoal) : [] }
    const ws = readSources(wid)
    if (ws && ws.ok === true) {
      out.sources = (Array.isArray(ws.rows) ? ws.rows : []).map(r => ({
        id: r.id,
        name: typeof r.name === 'string' ? r.name : '',
        kind: typeof r.ref === 'string' ? r.ref.split(':')[0] : '',
        enabled: r.enabled === true,
        available: r.available !== false
      }))
    }
    return out
  }

  function get (workspaceId) {
    if (!validKey(workspaceId)) return fail('invalid-request')
    try { return snapshot(load(), workspaceId) } catch { return fail('invalid-store') }
  }

  function analysisInput (workspaceId, id) {
    if (!validKey(workspaceId) || !validId(id)) return null
    try {
      const item = load().items[workspaceId]
      const g = item?.goals.find(x => x.id === id)
      return g ? publicGoal(g) : null
    } catch { return null }
  }

  function sourceUsable (row) {
    if (!row || typeof row !== 'object') return { ok: false, error: 'source-unavailable' }
    const kind = typeof row.ref === 'string' ? row.ref.split(':')[0] : ''
    if (!SOURCE_KINDS.includes(kind)) return { ok: false, error: 'invalid-source' }
    if (row.enabled !== true || row.available === false) return { ok: false, error: 'source-unavailable' }
    return { ok: true, kind }
  }

  function validateSourceIds (value, rows, rule) {
    if (isMedia(rule)) return validMediaSource(value, rule) ? { ok: true, sourceIds: value.slice() } : fail('invalid-sources')
    if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SOURCES) return fail('invalid-sources')
    const seen = new Set()
    for (const sid of value) {
      if (!validId(sid) || seen.has(sid)) return fail('invalid-sources')
      seen.add(sid)
      const row = Array.isArray(rows) ? rows.find(r => r.id === sid) : null
      if (!row) return fail('source-unavailable')
      const usable = sourceUsable(row)
      if (!usable.ok) return fail(usable.error)
    }
    return { ok: true, sourceIds: value.slice() }
  }

  function cleanLink (value, max) {
    if (value === undefined) return { ok: true, omit: true }
    if (value === null) return { ok: true, value: undefined }
    if (typeof value !== 'string') return fail('invalid-request')
    const text = value.trim()
    if (text.length === 0) return { ok: true, value: undefined }
    if (text.length > max || control.test(text)) return fail('invalid-request')
    return { ok: true, value: text }
  }

  function cleanName (value) {
    if (typeof value !== 'string') return null
    const text = value.trim()
    return validName(text) ? text : null
  }

  function makeGoal (fields, t) {
    const g = {
      id: randomUUID(),
      name: fields.name,
      sourceIds: fields.sourceIds,
      rule: fields.rule,
      threshold: fields.threshold,
      path: fields.path,
      intervalSec: fields.intervalSec,
      mode: 'manual',
      notes: [],
      history: [],
      createdAt: t,
      updatedAt: t,
      epoch: 1,
      lastCheckAt: 0,
      perSource: {}
    }
    if (fields.sessionId) g.sessionId = fields.sessionId
    if (fields.goalId) g.goalId = fields.goalId
    return g
  }

  // Standalone goals (no sessionId, no goalId) need no native goal. A link is a pair: sessionId is
  // resolved and goalId, when set, must match; goalId alone can never be resolved.
  async function checkNative (wid, goal) {
    if (!goal.sessionId && !goal.goalId) return { ok: true, standalone: true }
    if (!goal.sessionId) return { ok: false, error: 'goal-required' }
    if (typeof resolveGoal !== 'function') return { ok: false, error: 'goal-unavailable' }
    let native
    try { native = await resolveGoal(wid, goal.sessionId) } catch { return { ok: false, error: 'goal-unavailable' } }
    if (!obj(native) || !validKey(native.id)) return { ok: false, error: 'goal-inactive' }
    if (native.phase !== 'active') return { ok: false, error: 'goal-inactive' }
    if (goal.goalId && goal.goalId !== native.id) return { ok: false, error: 'goal-mismatch' }
    return { ok: true, id: native.id }
  }

  function stillInState (wid, id, epoch, mode) {
    try {
      const g = load().items[wid]?.goals.find(x => x.id === id)
      return !!g && g.epoch === epoch && g.mode === mode
    } catch { return false }
  }

  async function sampleSource (wid, sid) {
    if (aborted) return { ok: false, error: 'disposed' }
    const key = wid + '\u0000' + sid
    let p = inflight.get(key)
    if (!p) {
      p = (async () => {
        try {
          const r = await sources.sample(wid, sid, ctl.signal)
          if (aborted) return { ok: false, error: 'disposed' }
          if (!obj(r) || r.ok !== true) return { ok: false, error: short(r?.error) || 'unavailable' }
          const text = typeof r.untrustedData === 'string' ? r.untrustedData.slice(0, MAX_TEXT) : ''
          const at = typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : now()
          return { ok: true, at, text, truncated: r.truncated === true || r.untrustedData?.length > MAX_TEXT }
        } catch { return { ok: false, error: 'unavailable' } }
      })()
      inflight.set(key, p)
      p.then(() => { inflight.delete(key) }, () => { inflight.delete(key) })
    }
    return p
  }

  // A sample result is usable only when it is complete. Partial (truncated) reads are reported as
  // an error and never turned into a signal.
  function normalizeOutcome (outcome, rows) {
    if (!outcome) return null
    if (outcome.sid === null || outcome.sid === undefined) return { sid: null, result: outcome.result || { ok: false, error: 'workspace-unavailable' } }
    const usable = sourceUsable(rows ? rows.find(r => r.id === outcome.sid) : null)
    if (!usable.ok) return { sid: outcome.sid, result: { ok: false, error: usable.error } }
    if (outcome.result && outcome.result.ok === true && outcome.result.truncated === true) return { sid: outcome.sid, result: { ok: false, error: 'truncated' } }
    return outcome
  }

  // Applies one sample to a goal in place. Returns { added: true } when a signal was recorded,
  // { skipped: true } when the content was deduplicated or the event was older than the last one,
  // or { error } when the rule could not read it. Never stores the raw text.
  function applyResult (goal, sid, result) {
    const entry = obj(goal.perSource[sid]) ? goal.perSource[sid] : {}
    const hash = hashText(result.text)
    if (typeof entry.at === 'number' && result.at < entry.at) return { skipped: true }
    if (entry.hash === hash) { entry.at = result.at; return { skipped: true } }
    let verdict
    try {
      verdict = evaluateGoalSample({ rule: goal.rule, threshold: goal.threshold, path: goal.path, text: result.text, previous: entry.state ?? null })
    } catch { return { error: 'evaluation-failed' } }
    if (!obj(verdict) || verdict.ok !== true) return { error: short(verdict?.error) || 'evaluation-failed' }
    const signal = normSignal(verdict.signal)
    if (!signal) return { error: 'invalid-signal' }
    const state = sanitizeState(verdict.state)
    if (!state.ok) return { error: 'invalid-state' }
    entry.hash = hash
    entry.at = result.at
    entry.state = state.state
    goal.perSource[sid] = entry
    goal.history.push({ sourceId: sid, at: result.at, signal })
    if (goal.history.length > MAX_HISTORY) goal.history.splice(0, goal.history.length - MAX_HISTORY)
    goal.lastAt = typeof goal.lastAt === 'number' ? Math.max(goal.lastAt, result.at) : result.at
    return { added: true }
  }

  // Every error is shown: unavailable, busy, no-event, truncated and evaluation failures set the
  // goal error (first one wins) instead of passing as a silent success.
  function applyOutcomes (goal, outcomes) {
    let added = 0
    let error
    for (const outcome of outcomes || []) {
      if (!outcome || !outcome.result) continue
      const result = outcome.result
      if (result.ok !== true) {
        if (!error) error = short(result.error) || 'unavailable'
        continue
      }
      if (outcome.sid === null || !goal.sourceIds.includes(outcome.sid)) continue
      const applied = applyResult(goal, outcome.sid, result)
      if (applied.added) added++
      else if (applied.error && !error) error = short(applied.error, 80)
    }
    if (error) goal.error = error
    else delete goal.error
    return added
  }

  async function runUpdate (body) {
    if (aborted) return fail('disposed')
    if (!obj(body)) return fail('invalid-request')
    const { workspaceId: wid, rev, action } = body
    if (!validKey(wid) || !Number.isSafeInteger(rev) || rev < 0 || !ACTIONS.includes(action) || action === 'sample') return fail('invalid-request')
    const ws = readSources(wid)
    if (!ws || ws.ok !== true) return fail(short(ws?.error) || 'unknown-workspace')
    let data
    try { data = load() } catch { return fail('invalid-store') }
    let item = data.items[wid]
    if (!item) item = { rev: 0, goals: [] }
    if (rev !== item.rev) return fail('changed')
    const rows = Array.isArray(ws.rows) ? ws.rows : []
    const t = now()
    const commit = () => { item.rev = rev + 1; data.items[wid] = item; save(data); return snapshot(data, wid) }

    if (action === 'create') {
      const name = cleanName(body.name)
      if (!name) return fail('invalid-name')
      const rule = body.rule === undefined ? 'change' : body.rule
      if (!RULES.includes(rule)) return fail('invalid-rule')
      const srcs = validateSourceIds(body.sourceIds, rows, rule)
      if (!srcs.ok) return srcs
      const threshold = body.threshold === undefined ? 0 : body.threshold
      if (!validThreshold(threshold, rule)) return fail('invalid-threshold')
      const path = body.path === undefined ? '' : body.path
      if (isMedia(rule) && (path !== '' || body.threshold === undefined)) return fail('invalid-request')
      if (typeof path !== 'string' || path.length > MAX_PATH || control.test(path)) return fail('invalid-path')
      const intervalSec = body.intervalSec === undefined ? 300 : body.intervalSec
      if (!clampInterval(intervalSec)) return fail('invalid-interval')
      const sessionId = cleanLink(body.sessionId, 160); if (!sessionId.ok) return sessionId
      const goalId = cleanLink(body.goalId, 160); if (!goalId.ok) return goalId
      if (item.goals.length >= MAX_GOALS) return fail('limit')
      if (item.goals.some(g => g.name.toLowerCase() === name.toLowerCase())) return fail('duplicate')
      let linkGoalId = goalId.value
      if (sessionId.value) {
        const native = await checkNative(wid, { sessionId: sessionId.value, goalId: goalId.value })
        if (!native.ok) return fail(native.error)
        linkGoalId = native.id
      } else if (goalId.value) return fail('goal-required')
      if (aborted) return fail('disposed')
      // Recheck after the await: the workspace sources are still the same and valid.
      const ws2 = readSources(wid)
      if (!ws2 || ws2.ok !== true) return fail('source-unavailable')
      const again = validateSourceIds(srcs.sourceIds, ws2.rows, rule)
      if (!again.ok) return again
      item.goals.push(makeGoal({ name, sourceIds: srcs.sourceIds, rule, threshold, path, intervalSec, sessionId: sessionId.value, goalId: linkGoalId }, t))
      return commit()
    }

    const id = body.id
    if (!validId(id)) return fail('invalid-request')
    const g = item.goals.find(x => x.id === id)
    if (!g) return fail('unknown-goal')
    const touch = () => { g.epoch++; g.updatedAt = t }

    // The browser posts numbers only. No media payload, device
    // permission, path, client timestamp or client-supplied alert is accepted.
    const following = FOLLOW.includes(action)
    if (following || action === 'media' || action === 'media-note' || action === 'prepare-media') {
      if (!isMedia(g.rule) || g.mode !== 'manual') return fail('manual-mode-required')
      const { sourceId, seconds, policy, readings } = body
      let { value, count } = body
      let decision
      const preparing = action === 'prepare-media'
      const keys = ['action', 'workspaceId', 'rev', 'id', 'sourceId']
      if (following) {
        if (!['local-camera', 'local-screen', 'local-mic'].includes(sourceId)) return fail('invalid-request')
        if (action !== 'check-follow') {
          if (body.confirmed !== true) return fail('confirmation-required')
          keys.push('seconds', 'policy', 'readings', 'confirmed')
          try { decision = followDecision({ rule: g.rule, threshold: g.threshold, seconds, readings, policy }) }
          catch { return fail('invalid-request') }
          if (decision.windows !== seconds / 5) return fail('invalid-request')
          value = decision.value; count = decision.count
          if (action === 'save-follow' && body.keepText === true) {
            if (!validNote(body.text)) return fail('invalid-text')
            keys.push('keepText', 'text')
          }
        }
      } else if (!preparing) {
        if (body.confirmed !== true) return fail('confirmation-required')
        if (!validReading(g.rule, value, count) || (sourceId === 'local-images' && count !== 1)) return fail('invalid-request')
        keys.push('value', 'count', 'confirmed')
        if (action === 'media-note') {
          if (body.keepText !== true) return fail('confirmation-required')
          if (!validNote(body.text)) return fail('invalid-text')
          keys.push('keepText', 'text')
        }
      }
      if (sourceId !== g.sourceIds[0] || Object.keys(body).some(k => !keys.includes(k))) return fail('invalid-request')
      const native = await checkNative(wid, g)
      if (!native.ok) return fail(native.error)
      if (aborted || !readSources(wid)?.ok) return fail('unavailable')
      const fresh = load()
      const current = fresh.items[wid]
      const goal = current?.goals.find(x => x.id === id)
      if (!goal || current.rev !== rev || goal.epoch !== g.epoch || goal.mode !== 'manual') return fail('changed')
      if (preparing) return snapshot(fresh, wid)
      if (action === 'check-follow') return { ok: true }
      if (action === 'review-follow') return { ok: true, decision }
      const at = now()
      if (action === 'media-note' || (following && body.keepText === true)) {
        if (goal.notes.length >= MAX_NOTES) return fail('note-limit')
        goal.notes.push({ at, text: body.text.trim() })
      }
      const signal = { kind: goal.rule, value, count, alert: decision ? decision.match : value >= goal.threshold }
      if (decision) signal.follow = { policy, seconds, hits: decision.hits, streak: decision.streak, threshold: goal.threshold }
      goal.history.push({ at, sourceId, signal })
      goal.history = goal.history.slice(-MAX_HISTORY)
      goal.lastCheckAt = goal.lastAt = goal.updatedAt = at
      current.rev++
      save(fresh)
      return snapshot(fresh, wid)
    }

    if (action === 'edit') {
      const next = {}
      if (body.name !== undefined) { const name = cleanName(body.name); if (!name) return fail('invalid-name'); next.name = name }
      if (isMedia(g.rule) || isMedia(body.rule)) {
        if ((body.rule !== undefined && body.rule !== g.rule) || (body.sourceIds !== undefined && body.sourceIds?.[0] !== g.sourceIds[0]) || (body.path !== undefined && body.path !== '')) return fail('invalid-request')
      }
      if (body.sourceIds !== undefined) { const srcs = validateSourceIds(body.sourceIds, rows, g.rule); if (!srcs.ok) return srcs; next.sourceIds = srcs.sourceIds }
      if (body.rule !== undefined) { if (!RULES.includes(body.rule)) return fail('invalid-rule'); next.rule = body.rule }
      if (body.threshold !== undefined) next.threshold = body.threshold
      if (body.path !== undefined) { if (typeof body.path !== 'string' || body.path.length > MAX_PATH || control.test(body.path)) return fail('invalid-path'); next.path = body.path }
      if (body.intervalSec !== undefined) { if (!clampInterval(body.intervalSec)) return fail('invalid-interval'); next.intervalSec = body.intervalSec }
      let hasSession = false; let hasGoal = false
      if (body.sessionId !== undefined) { const link = cleanLink(body.sessionId, 160); if (!link.ok) return link; next.sessionId = link.value; hasSession = true }
      if (body.goalId !== undefined) { const link = cleanLink(body.goalId, 160); if (!link.ok) return link; next.goalId = link.value; hasGoal = true }
      const rule = next.rule === undefined ? g.rule : next.rule
      const threshold = next.threshold === undefined ? g.threshold : next.threshold
      if (!validThreshold(threshold, rule)) return fail('invalid-threshold')
      if (next.name !== undefined && next.name.toLowerCase() !== g.name.toLowerCase() && item.goals.some(x => x !== g && x.name.toLowerCase() === next.name.toLowerCase())) return fail('duplicate')
      // Candidate link after this edit.
      const candSession = hasSession ? next.sessionId : g.sessionId
      let candGoal = hasGoal ? next.goalId : g.goalId
      if (hasSession && next.sessionId !== g.sessionId) candGoal = hasGoal ? next.goalId : undefined
      if (candSession) {
        const native = await checkNative(wid, { sessionId: candSession, goalId: candGoal })
        if (!native.ok) return fail(native.error)
        candGoal = native.id
      } else if (candGoal) return fail('goal-required')
      if (aborted) return fail('disposed')
      // Reload after the await: the store must still be at the same revision and generation.
      let fresh
      try { fresh = load() } catch { return fail('invalid-store') }
      const fitem = fresh.items[wid]
      const fg = fitem?.goals.find(x => x.id === id)
      if (!fitem || fitem.rev !== rev || !fg || fg.epoch !== g.epoch) return fail('changed')
      const ws2 = readSources(wid)
      if (!ws2 || ws2.ok !== true) return fail('source-unavailable')
      const srcsNext = next.sourceIds === undefined ? { ok: true, sourceIds: fg.sourceIds.slice() } : validateSourceIds(next.sourceIds, ws2.rows, fg.rule)
      if (!srcsNext.ok) return srcsNext
      const ruleChanged = next.rule !== undefined && next.rule !== fg.rule
      const pathChanged = next.path !== undefined && next.path !== fg.path
      if (ruleChanged || pathChanged) fg.perSource = {}
      if (next.sourceIds !== undefined) {
        const kept = {}
        for (const sid of srcsNext.sourceIds) if (fg.perSource[sid]) kept[sid] = fg.perSource[sid]
        fg.perSource = kept
        fg.sourceIds = srcsNext.sourceIds
      }
      if (next.name !== undefined) fg.name = next.name
      if (next.rule !== undefined) fg.rule = next.rule
      if (next.threshold !== undefined) fg.threshold = next.threshold
      if (next.path !== undefined) fg.path = next.path
      if (next.intervalSec !== undefined) fg.intervalSec = next.intervalSec
      if (hasSession) { if (candSession) fg.sessionId = candSession; else delete fg.sessionId }
      if (candGoal) fg.goalId = candGoal; else delete fg.goalId
      // Editing always stops watching: the owner has to press watch again.
      fg.mode = 'manual'
      delete fg.error
      fg.epoch++
      fg.updatedAt = t
      fitem.rev = rev + 1
      fresh.items[wid] = fitem
      save(fresh)
      return snapshot(fresh, wid)
    }

    if (action === 'watch') {
      if (isMedia(g.rule)) return fail('manual-mode-required')
      const linked = typeof g.sessionId === 'string' && g.sessionId.length > 0
      if (!linked && g.goalId) return fail('goal-required')
      let native = { ok: true, standalone: true }
      if (linked) {
        native = await checkNative(wid, g)
        if (!native.ok) return fail(native.error)
      }
      if (aborted) return fail('disposed')
      let fresh
      try { fresh = load() } catch { return fail('invalid-store') }
      const fitem = fresh.items[wid]
      const fg = fitem?.goals.find(x => x.id === id)
      if (!fitem || !fg || fg.epoch !== g.epoch || fitem.rev !== rev) return fail('changed')
      const currentSources = readSources(wid)
      if (!currentSources?.ok) return fail('source-unavailable')
      const check = validateSourceIds(fg.sourceIds, currentSources.rows)
      if (!check.ok) return check
      if (linked) fg.goalId = native.id
      fg.mode = 'watch'
      fg.checkOnStart = true
      delete fg.error
      fg.epoch++
      fg.updatedAt = t
      fitem.rev = rev + 1
      fresh.items[wid] = fitem
      save(fresh)
      return snapshot(fresh, wid)
    }

    if (action === 'pause') {
      g.mode = 'paused'
      touch()
      return commit()
    }

    if (action === 'manual') {
      g.mode = 'manual'
      touch()
      return commit()
    }

    if (action === 'note') {
      const text = typeof body.text === 'string' ? body.text.trim() : ''
      if (!validNote(text)) return fail('invalid-text')
      if (g.notes.length >= MAX_NOTES) return fail('note-limit')
      g.notes.push({ text, at: t })
      g.updatedAt = t
      return commit()
    }

    return fail('invalid-request')
  }

  // Manual sample: validation and commit take the writer lock, the (possibly slow) reads do not, so
  // Pause and Edit are never blocked by an ongoing read. A late result is accepted only for the
  // same revision, generation, manual mode, enabled sources and active native goal.
  async function updateSample (body) {
    if (aborted) return fail('disposed')
    if (!obj(body)) return fail('invalid-request')
    const { workspaceId: wid, rev, action, id } = body
    if (!validKey(wid) || !Number.isSafeInteger(rev) || rev < 0 || action !== 'sample' || !validId(id)) return fail('invalid-request')
    const ws = readSources(wid)
    if (!ws || ws.ok !== true) return fail(short(ws?.error) || 'unknown-workspace')
    const pre = await serial(() => {
      if (aborted) return { fail: 'disposed' }
      let data
      try { data = load() } catch { return { fail: 'invalid-store' } }
      const item = data.items[wid]
      if (!item || item.rev !== rev) return { fail: 'changed' }
      const g = item.goals.find(x => x.id === id)
      if (!g) return { fail: 'unknown-goal' }
      if (g.mode !== 'manual' || isMedia(g.rule)) return { fail: 'manual-mode-required' }
      return { ok: true, goal: { epoch: g.epoch, sessionId: g.sessionId, goalId: g.goalId, sourceIds: g.sourceIds.slice() } }
    })
    if (pre.fail) return fail(pre.fail)
    const g0 = pre.goal
    const linked = !!(g0.sessionId || g0.goalId)
    if (linked) {
      const native = await checkNative(wid, g0)
      if (!native.ok) return fail(native.error)
      if (aborted) return fail('disposed')
      if (!stillInState(wid, id, g0.epoch, 'manual')) return fail('changed')
    }
    const outcomes = await mapLimit(g0.sourceIds, SAMPLE_CONCURRENCY, async sid => {
      if (aborted) return { sid, result: { ok: false, error: 'disposed' } }
      if (!stillInState(wid, id, g0.epoch, 'manual')) return { sid, result: { ok: false, error: 'changed' } }
      const cur = readSources(wid)
      const rows = cur && cur.ok === true && Array.isArray(cur.rows) ? cur.rows : []
      const usable = sourceUsable(rows.find(r => r.id === sid))
      if (!usable.ok) return { sid, result: { ok: false, error: usable.error } }
      return { sid, result: await sampleSource(wid, sid) }
    })
    if (aborted) return fail('disposed')
    if (linked) {
      const again = await checkNative(wid, g0)
      if (!again.ok) return fail(again.error)
      if (aborted) return fail('disposed')
    }
    const t = now()
    return serial(() => {
      if (aborted) return fail('disposed')
      let data
      try { data = load() } catch { return fail('invalid-store') }
      const item = data.items[wid]
      if (!item || item.rev !== rev) return fail('changed')
      const g = item.goals.find(x => x.id === id)
      if (!g || g.epoch !== g0.epoch || g.mode !== 'manual') return fail('changed')
      // Recheck sources just before commit: a source revoked during a slow read drops its result.
      const ws2 = readSources(wid)
      const rows = ws2 && ws2.ok === true && Array.isArray(ws2.rows) ? ws2.rows : null
      applyOutcomes(g, outcomes.map(o => normalizeOutcome(o, rows)))
      g.lastCheckAt = t
      g.epoch++
      g.updatedAt = t
      item.rev = rev + 1
      data.items[wid] = item
      save(data)
      return snapshot(data, wid)
    })
  }

  function update (body) {
    if (obj(body) && body.action === 'sample') return updateSample(body).catch(() => fail('store-error'))
    return serial(() => runUpdate(body).catch(() => fail('store-error')))
  }

  async function commitTick (task, outcomes, native, t) {
    return serial(() => {
      if (aborted) return 0
      let data
      try { data = load() } catch { return 0 }
      const item = data.items[task.wid]
      const goal = item?.goals.find(g => g.id === task.id)
      if (!goal || goal.epoch !== task.epoch || goal.mode !== 'watch') return 0
      delete goal.checkOnStart
      goal.lastCheckAt = t
      goal.updatedAt = t
      if (!native.ok) {
        goal.mode = 'paused'
        goal.error = native.error
        try { save(data) } catch { return 0 }
        return 0
      }
      // Recheck the workspace and its sources just before commit: a source revoked while another
      // one was still being read drops its result and shows the error.
      const ws = readSources(task.wid)
      const rows = ws && ws.ok === true && Array.isArray(ws.rows) ? ws.rows : null
      const added = applyOutcomes(goal, (outcomes || []).map(o => normalizeOutcome(o, rows)))
      try { save(data) } catch { return 0 }
      return added
    })
  }

  async function processTask (task, t) {
    if (aborted) return 0
    const native = await checkNative(task.wid, task)
    if (aborted) return 0
    if (!native.ok) return commitTick(task, null, native, t)
    // Recheck generation and mode after the await, before issuing any network read.
    if (!stillInState(task.wid, task.id, task.epoch, 'watch')) return 0
    const outcomes = await mapLimit(task.sourceIds, SAMPLE_CONCURRENCY, async sid => {
      if (aborted) return { sid, result: { ok: false, error: 'disposed' } }
      if (!stillInState(task.wid, task.id, task.epoch, 'watch')) return { sid, result: { ok: false, error: 'changed' } }
      const cur = readSources(task.wid)
      const rows = cur && cur.ok === true && Array.isArray(cur.rows) ? cur.rows : []
      const usable = sourceUsable(rows.find(r => r.id === sid))
      if (!usable.ok) return { sid, result: { ok: false, error: usable.error } }
      return { sid, result: await sampleSource(task.wid, sid) }
    })
    if (aborted) return 0
    // Recheck the native goal after every await: a result is only kept while the goal is active.
    const nativeAgain = await checkNative(task.wid, task)
    if (aborted) return 0
    if (!nativeAgain.ok) return commitTick(task, null, nativeAgain, t)
    return commitTick(task, outcomes, nativeAgain, t)
  }

  async function runTick () {
    let data
    try { data = load() } catch { return fail('invalid-store') }
    const t = now()
    const tasks = []
    for (const [wid, item] of Object.entries(data.items)) {
      for (const g of item.goals) {
        if (g.mode !== 'watch') continue
        if (!g.checkOnStart && t - g.lastCheckAt < g.intervalSec * 1000) continue
        tasks.push({ wid, id: g.id, epoch: g.epoch, sessionId: g.sessionId, goalId: g.goalId, sourceIds: g.sourceIds.slice() })
      }
    }
    if (tasks.length === 0) return { ok: true, sampled: 0 } // cheap: no write at all when nothing is due
    // Bounded: at most TASK_CONCURRENCY native resolutions (and goals) in flight at once.
    const counts = await mapLimit(tasks, TASK_CONCURRENCY, task => processTask(task, t).catch(() => 0))
    return { ok: true, sampled: counts.reduce((a, b) => a + b, 0) }
  }

  function tick () {
    if (aborted) return Promise.resolve({ ok: true, sampled: 0 })
    if (ticking) return ticking
    ticking = runTick().catch(() => fail('store-error')).finally(() => { ticking = null })
    return ticking
  }

  function dispose () {
    if (aborted) return
    aborted = true
    try { ctl.abort() } catch {}
    inflight.clear()
  }

  return { get, update, tick, dispose, analysisInput }
}

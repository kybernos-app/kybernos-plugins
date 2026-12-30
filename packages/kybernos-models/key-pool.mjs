// Provider key pool: several API keys for one model provider, picked one at a time.
//
// The engine accepts ONE `apiKeyEnv` per provider profile, so the pool is a routing concern of the plugins: each additional
// key gets its own sibling profile (a slot) on the same endpoint; the logical provider stays the visible one. This file holds
// only the state machine and its store: which key serves a session (sticky, so the provider's prompt cache is kept), what a
// failure means for the key that saw it, and the soft disable that never deletes a vault entry. It contains no secret: an
// entry names the vault reference (`ref`), never the key's value.
//
// Failure rules (owner's decision, 2026-12-29):
//   · 401, or 403 that is about the key or a disabled account -> the key is disabled at once, with the reason            (`auth`)
//   · 429 / quota -> cooldown until Retry-After, or a default, then the key comes back on its own                       (`rate`)
//   · 5xx / timeout / transport -> consecutive-failure counter; 3 in a row open a cooldown, a success resets it          (`transient`)
//   · anything else (bad model, invalid request, cancelled) says nothing about the key and changes nothing               (null)
// A key in cooldown is still enabled; when the cooldown ends it may serve again (half-open trial). Weights only choose the
// key of a NEW session: once a session has a key, it keeps it while that key is usable.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { dshHome } from './session-guard.mjs'
import { randomUUID } from 'node:crypto'

export const POOL_VERSION = 1
export const POOL_FILE = join(dshHome(), 'kybernos-models', 'provider-keys.json')
export const FAIL_THRESHOLD = 3
export const RATE_COOLDOWN_MS = 60_000
export const TRANSIENT_COOLDOWN_MS = 60_000
export const MAX_COOLDOWN_MS = 15 * 60_000
const JOURNAL_MAX = 200
const STICKY_MAX = 500
const SLOT_SUFFIX = '-kbkey'
const SLOT_ROUTE = /^(.+)-kbkey([2-9][0-9]*)$/
const ROUTE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/
const REF = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/
const KEY_MESSAGE = /api.?key|authentication|unauthori[sz]ed|credential|revoked|disabled|deactivat|suspended|invalid[^.]{0,20}token/i
const AUTH_CODE = /^(AUTH|KEY_REFUSED|UNAUTHORIZED|INVALID_API_KEY|MISSING_CREDENTIAL|FORBIDDEN)$/i
const RATE_CODE = /^(RATE_LIMIT|QUOTA|PROVIDER_QUOTA|TOO_MANY_REQUESTS|INSUFFICIENT_QUOTA|BUDGET_HELD)$/i
const TRANSIENT_CODE = /^(SERVER|OVERLOADED|TIMEOUT|TRANSPORT|NETWORK|UNKNOWN|UPSTREAM|BAD_GATEWAY|SERVICE_UNAVAILABLE)$/i

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const positive = (v, fallback = 1) => (Number.isFinite(v) && v >= 1 ? Math.min(100, Math.round(v)) : fallback)

/** The slot's provider route. Slot 1 is the logical provider itself; extra slots are hidden sibling routes. */
export const slotRoute = (route, slot) => (slot <= 1 ? route : route + SLOT_SUFFIX + String(slot))

/** Whether a route is an implementation slot (never shown as a provider, a model or an Auto choice). */
export const isSiblingRoute = (route) => typeof route === 'string' && SLOT_ROUTE.test(route)

/** The logical provider behind a slot route; any other route is returned unchanged. */
export const logicalRoute = (route) => (typeof route === 'string' ? route.replace(SLOT_ROUTE, '$1') : route)

/** A stable vault reference name for a slot, derived from the provider route (`VERCEL_TOKEN_PASS_API_KEY`, ..._KBKEY2). */
export const keyRefFor = (route, slot) => {
  let base = String(route).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  base = base.slice(0, 60) || 'PROVIDER'
  return slot <= 1 ? base + '_API_KEY' : base + '_KBKEY' + String(slot)
}

/** What a failure says about the key: 'auth' | 'rate' | 'transient', or null when it says nothing about the key. */
export function classifyFailure (failure) {
  const f = isPlain(failure) ? failure : {}
  const status = Number.isFinite(f.status) ? f.status : null
  const code = typeof f.code === 'string' ? f.code : ''
  const message = typeof f.message === 'string' ? f.message : ''
  if (status === 401) return 'auth'
  if (status === 403) return KEY_MESSAGE.test(message) || AUTH_CODE.test(code) ? 'auth' : null
  if (status === 429) return 'rate'
  if (status !== null && status >= 500) return 'transient'
  if (AUTH_CODE.test(code)) return 'auth'
  if (RATE_CODE.test(code)) return 'rate'
  if (TRANSIENT_CODE.test(code)) return 'transient'
  return null
}

/** Cooldown a failure opens, in ms, from the moment it happened. */
export function cooldownMs (kind, failure, fails) {
  const f = isPlain(failure) ? failure : {}
  if (kind === 'rate') {
    const asked = Number(f.retryAfterMs)
    return Number.isFinite(asked) && asked > 0 ? Math.min(MAX_COOLDOWN_MS, asked) : RATE_COOLDOWN_MS
  }
  if (kind === 'transient' && fails >= FAIL_THRESHOLD) {
    return Math.min(MAX_COOLDOWN_MS, TRANSIENT_COOLDOWN_MS * 2 ** Math.min(fails - FAIL_THRESHOLD, 4))
  }
  return 0
}

const emptyState = () => ({ version: POOL_VERSION, pools: {}, sticky: {}, journal: [] })

const cleanEntry = (raw) => {
  if (!isPlain(raw) || typeof raw.id !== 'string' || raw.id === '' || typeof raw.ref !== 'string' || REF.test(raw.ref) !== true) return null
  return {
    id: raw.id,
    slot: Number.isInteger(raw.slot) && raw.slot >= 1 ? raw.slot : null,
    ref: raw.ref,
    label: text(raw.label, 120),
    weight: positive(raw.weight),
    disabled: raw.disabled === true,
    disabledAt: typeof raw.disabledAt === 'string' ? raw.disabledAt : null,
    disabledReason: typeof raw.disabledReason === 'string' ? raw.disabledReason.slice(0, 200) : null,
    lastUsedAt: typeof raw.lastUsedAt === 'string' ? raw.lastUsedAt : null,
    lastOkAt: typeof raw.lastOkAt === 'string' ? raw.lastOkAt : null,
    lastError: typeof raw.lastError === 'string' ? raw.lastError.slice(0, 200) : null,
    lastErrorStatus: Number.isFinite(raw.lastErrorStatus) ? raw.lastErrorStatus : null,
    fails: Number.isFinite(raw.fails) && raw.fails >= 0 ? Math.floor(raw.fails) : 0,
    cooldownUntil: typeof raw.cooldownUntil === 'string' ? raw.cooldownUntil : null,
  }
}

/** Read the pool store; anything unreadable or malformed reads as an empty pool. */
export function readPool (file = POOL_FILE) {
  let raw
  try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch { return emptyState() }
  if (!isPlain(raw) || raw.version !== POOL_VERSION) return emptyState()
  const state = emptyState()
  if (isPlain(raw.pools)) {
    for (const route of Object.keys(raw.pools)) {
      if (ROUTE.test(route) !== true || isSiblingRoute(route) || !Array.isArray(raw.pools[route])) continue
      const seen = new Set()
      const entries = []
      for (const r of raw.pools[route]) {
        const e = cleanEntry(r)
        if (e !== null && !seen.has(e.id)) { seen.add(e.id); entries.push(e) }
      }
      if (entries.length > 0) state.pools[route] = entries
    }
  }
  if (isPlain(raw.sticky)) {
    for (const route of Object.keys(raw.sticky)) {
      if (state.pools[route] === undefined || !isPlain(raw.sticky[route])) continue
      const ids = new Set(state.pools[route].map((e) => e.id))
      const map = {}
      for (const session of Object.keys(raw.sticky[route]).slice(0, STICKY_MAX)) {
        if (ids.has(raw.sticky[route][session])) map[session] = raw.sticky[route][session]
      }
      if (Object.keys(map).length > 0) state.sticky[route] = map
    }
  }
  if (Array.isArray(raw.journal)) state.journal = raw.journal.filter(isPlain).slice(-JOURNAL_MAX)
  return state
}

/** Write the pool store atomically, owner-only (it carries vault references, never values). */
export function writePool (state, file = POOL_FILE) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.tmp-' + String(process.pid)
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, file)
}

const publicEntry = (e) => ({ ...e })

/** Weighted choice: index into `weights` (positive numbers), driven by `random()` in [0, 1). */
export function weightedIndex (weights, random = Math.random) {
  let total = 0
  for (const w of weights) total += w
  if (total <= 0) return -1
  let r = random() * total
  for (let i = 0; i < weights.length; i += 1) { r -= weights[i]; if (r < 0) return i }
  return weights.length - 1
}

/**
 * @param {{file?: string, now?: () => number, random?: () => number, log?: Function}} options
 */
export function createKeyPool (options = {}) {
  const file = typeof options.file === 'string' && options.file !== '' ? options.file : POOL_FILE
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const random = typeof options.random === 'function' ? options.random : Math.random
  const log = typeof options.log === 'function' ? options.log : () => {}
  const iso = (ms) => new Date(ms).toISOString()

  const load = () => readPool(file)
  const find = (state, route, id) => {
    const entries = state.pools[route]
    return Array.isArray(entries) ? entries.find((e) => e.id === id) : undefined
  }
  const note = (state, { route, id, event, detail }) => {
    state.journal.push({ at: iso(now()), route, id, event, detail: text(detail, 160) })
    if (state.journal.length > JOURNAL_MAX) state.journal = state.journal.slice(-JOURNAL_MAX)
  }
  const eligible = (e, ms) => e.disabled !== true && (e.cooldownUntil === null || Date.parse(e.cooldownUntil) <= ms)

  return {
    file,
    /** `{ pools: { route: [entries...] } }`: public entries, no secret exists here. */
    list () { const s = load(); return { version: POOL_VERSION, pools: s.pools } },
    journal (limit = 60) { const j = load().journal; return j.slice(Math.max(0, j.length - Math.max(0, Math.min(JOURNAL_MAX, limit)))) },

    add (route, input = {}) {
      if (typeof route !== 'string' || ROUTE.test(route) !== true || isSiblingRoute(route)) return { ok: false, error: 'bad-route' }
      const ref = typeof input.ref === 'string' ? input.ref : ''
      if (REF.test(ref) !== true) return { ok: false, error: 'bad-ref' }
      const state = load()
      for (const r of Object.keys(state.pools)) {
        if (state.pools[r].some((e) => e.ref === ref)) return { ok: false, error: 'duplicate-ref' }
      }
      const entries = state.pools[route] || (state.pools[route] = [])
      let id = 'k_' + randomUUID().replace(/-/g, '').slice(0, 10)
      while (find(state, route, id) !== undefined) id = 'k_' + randomUUID().replace(/-/g, '').slice(0, 10)
      const slotValue = Number.isInteger(input.slot) && input.slot >= 1 ? input.slot : entries.length + 1
      const entry = { id, slot: slotValue, ref, label: text(input.label, 120), weight: positive(input.weight), disabled: false, disabledAt: null, disabledReason: null, lastUsedAt: null, lastOkAt: null, lastError: null, lastErrorStatus: null, fails: 0, cooldownUntil: null }
      entries.push(entry)
      note(state, { route, id, event: 'added', detail: 'slot ' + slotValue })
      try { writePool(state, file) } catch (e) { return { ok: false, error: 'write-failed', detail: String(e && e.message ? e.message : e) } }
      return { ok: true, entry: publicEntry(entry) }
    },

    setWeight (route, id, weight) {
      if (!Number.isFinite(weight) || weight < 1) return { ok: false, error: 'bad-weight' }
      const state = load()
      const e = find(state, route, id)
      if (e === undefined) return { ok: false, error: 'unknown-key' }
      e.weight = positive(weight)
      try { writePool(state, file) } catch (err) { return { ok: false, error: 'write-failed', detail: String(err && err.message ? err.message : err) } }
      return { ok: true, entry: publicEntry(e) }
    },

    /** Soft disable: the entry stays, its vault value is untouched, re-enable at any time. */
    disable (route, id, reason = 'disabled by hand') {
      const state = load()
      const e = find(state, route, id)
      if (e === undefined) return { ok: false, error: 'unknown-key' }
      if (e.disabled !== true || e.disabledReason !== reason) {
        e.disabled = true; e.disabledAt = iso(now()); e.disabledReason = text(reason, 200) || 'disabled'
        note(state, { route, id, event: 'disabled', detail: e.disabledReason })
        try { writePool(state, file) } catch (err) { return { ok: false, error: 'write-failed', detail: String(err && err.message ? err.message : err) } }
      }
      return { ok: true, entry: publicEntry(e) }
    },

    enable (route, id) {
      const state = load()
      const e = find(state, route, id)
      if (e === undefined) return { ok: false, error: 'unknown-key' }
      e.disabled = false; e.disabledAt = null; e.disabledReason = null; e.fails = 0; e.cooldownUntil = null
      note(state, { route, id, event: 'enabled' })
      try { writePool(state, file) } catch (err) { return { ok: false, error: 'write-failed', detail: String(err && err.message ? err.message : err) } }
      return { ok: true, entry: publicEntry(e) }
    },

    /** The key that serves this session now, or null when none is usable. Sticky when the session already has a usable key. */
    choose (route, session) {
      const state = load()
      const entries = state.pools[route]
      if (!Array.isArray(entries) || entries.length === 0) return null
      const ms = now()
      const usable = entries.filter((e) => eligible(e, ms))
      if (usable.length === 0) return null
      const sid = typeof session === 'string' ? session.slice(0, 200) : ''
      if (sid !== '') {
        const map = state.sticky[route] || (state.sticky[route] = {})
        const held = entries.find((e) => e.id === map[sid] && eligible(e, ms))
        if (held !== undefined) return publicEntry(held)
        const idx = weightedIndex(usable.map((e) => e.weight), random)
        if (idx < 0) return null
        const picked = usable[idx]
        delete map[sid]
        map[sid] = picked.id
        const keys = Object.keys(map)
        for (let i = 0; i < keys.length - STICKY_MAX; i += 1) delete map[keys[i]]
        try { writePool(state, file) } catch (e) { /* the choice still serves this call */ }
        return publicEntry(picked)
      }
      const idx = weightedIndex(usable.map((e) => e.weight), random)
      return idx < 0 ? null : publicEntry(usable[idx])
    },

    /**
     * Record what a call did to a key. `outcome` is null/`{ok:true}` on success, or `{status?, code?, message?, retryAfterMs?}`.
     * An outcome that says nothing about the key (bad model, invalid request) changes nothing.
     */
    note (route, id, outcome) {
      const state = load()
      const e = find(state, route, id)
      if (e === undefined) return { ok: false, error: 'unknown-key' }
      const ms = now()
      const at = iso(ms)
      const success = outcome === null || outcome === undefined || (isPlain(outcome) && outcome.ok === true)
      if (success) {
        const recovered = e.fails > 0 || e.cooldownUntil !== null
        e.fails = 0; e.cooldownUntil = null; e.lastError = null; e.lastErrorStatus = null; e.lastOkAt = at; e.lastUsedAt = at
        if (recovered) note(state, { route, id, event: 'recovered' })
        try { writePool(state, file) } catch (err) { return { ok: false, error: 'write-failed', detail: String(err && err.message ? err.message : err) } }
        return { ok: true, kind: 'ok', entry: publicEntry(e) }
      }
      const kind = classifyFailure(outcome)
      if (kind === null) return { ok: true, kind: null, ignored: true, entry: publicEntry(e) }
      const f = isPlain(outcome) ? outcome : {}
      const detail = typeof f.message === 'string' && f.message !== '' ? f.message.slice(0, 160) : (Number.isFinite(f.status) ? 'HTTP ' + String(f.status) : (typeof f.code === 'string' ? f.code : kind))
      e.lastUsedAt = at
      e.lastError = detail
      e.lastErrorStatus = Number.isFinite(f.status) ? f.status : null
      if (kind === 'auth') {
        e.fails += 1; e.disabled = true; e.disabledAt = at; e.disabledReason = 'key refused: ' + detail; e.cooldownUntil = null
        note(state, { route, id, event: 'disabled', detail: detail })
      } else if (kind === 'rate') {
        e.cooldownUntil = iso(ms + cooldownMs('rate', f, e.fails))
        note(state, { route, id, event: 'cooldown', detail: 'rate limit until ' + e.cooldownUntil })
      } else {
        e.fails += 1
        const wait = cooldownMs('transient', f, e.fails)
        if (wait > 0) {
          e.cooldownUntil = iso(ms + wait)
          note(state, { route, id, event: 'cooldown', detail: 'after ' + String(e.fails) + ' failures until ' + e.cooldownUntil })
        }
      }
      try { writePool(state, file) } catch (err) { return { ok: false, error: 'write-failed', detail: String(err && err.message ? err.message : err) } }
      log('key pool: ' + route + '/' + id + ' ' + kind + ' (' + detail + ')')
      return { ok: true, kind, entry: publicEntry(e) }
    },

    /** Keys usable right now (for tests and health views). */
    available (route) {
      const entries = load().pools[route]
      if (!Array.isArray(entries)) return []
      const ms = now()
      return entries.filter((e) => eligible(e, ms)).map(publicEntry)
    },
  }
}

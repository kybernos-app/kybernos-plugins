// Pure rules of the Automations settings page (~/.dsh/kybernos/automation-settings.json).
//
// No I/O here: index.js reads and writes the file and hands the parsed object to these functions, so the
// rules can be tested without a host. Three switches (booleans, two off by default) and one choice:
//
//   showNativeTasks  DSH's own « Automation tasks » entry stays in the menu. Off = it is hidden, because the
//                    Kybernos Automations page is the one place the person's automations live.
//   paused           nothing fires while it is on. What came due while paused fires once at the first tick
//                    after it is turned off (the scheduler's own catch-up), it is not skipped.
//   autoSkill        an automation that has run `stableAfter` times in a row without a failure is SUGGESTED as a
//                    reusable skill, by a fixed rule (automation-skills.mjs): no model decides, and nothing is active before
//                    the person accepts it on the Skills page. On by default for that reason. Off = nothing is suggested by
//                    itself; the Journal still offers the button.
//   stableAfter      how many runs in a row without a failure make an automation stable: 3, 5, 10 or 20 (default 5; the
//                    host keeps the last 20 runs of an automation, so 20 is the most it can ever see).
//
// The version stays at 1: new facts go in new fields, an older file reads them as their default.

export const AUTOMATION_SETTINGS_VERSION = 1

export const KEYS = ['showNativeTasks', 'paused', 'autoSkill']
export const STABLE_CHOICES = [3, 5, 10, 20]
export const DEFAULT_STABLE_AFTER = 5

// Zero is explicitly off. Count only errors the scheduler actually recorded;
// a fired session is not proof of success or of failure.
export const validCallLimits = v => v === null || (typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === 2 && Number.isSafeInteger(v.run) && Number.isSafeInteger(v.day) &&
  v.run >= 1 && v.run <= v.day && v.day <= 100000)
// A user-supplied upper tariff for a single exact route, in millionths of
// a US dollar per million tokens. This is not a provider invoice or a plan.
const routeName = s => typeof s === 'string' && /^[a-zA-Z0-9._:/@+-]{1,160}$/.test(s)
export const validMoneyLimits = v => v === null || (typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === 5 && routeName(v.provider) && routeName(v.model) &&
  [v.run, v.day, v.rate].every(n => Number.isSafeInteger(n) && n > 0) && v.run <= v.day)
export const validFailureLimit = n => Number.isInteger(n) && n >= 0 && n <= 10
export const scheduleHeld = (history, limit) => {
  if (!validFailureLimit(limit)) return true
  if (!limit || !Array.isArray(history)) return false
  let errors = 0
  for (let i = history.length - 1; i >= 0; --i) {
    const entry = history[i]
    if (entry?.status === 'trial' || entry?.status === 'skipped') continue
    if (entry?.status !== 'error') break
    if (++errors >= limit) return true
  }
  return false
}

/** What a fresh install starts from. */
export const defaults = () => ({ version: AUTOMATION_SETTINGS_VERSION, showNativeTasks: false, paused: false, autoSkill: true, stableAfter: DEFAULT_STABLE_AFTER })

/** Any parsed value → a complete, well-typed state. A key of the wrong type reads as its default. */
export const normalize = (raw) => {
  const base = defaults()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return base
  for (const key of KEYS) if (typeof raw[key] === 'boolean') base[key] = raw[key]
  if (STABLE_CHOICES.indexOf(raw.stableAfter) >= 0) base.stableAfter = raw.stableAfter
  if (raw.moneyLimits !== undefined) base.moneyLimits = validMoneyLimits(raw.moneyLimits) ? raw.moneyLimits : { invalid: true }
  if (raw.callLimits !== undefined) base.callLimits = validCallLimits(raw.callLimits) ? raw.callLimits : { invalid: true }
  if (validFailureLimit(raw.failureLimit)) base.failureLimit = raw.failureLimit
  return base
}

/** What GET answers: only the keys the page reads. */
export const publicView = (state) => {
  const s = normalize(state)
  return { moneyLimits: s.moneyLimits ?? null, callLimits: s.callLimits ?? null, failureLimit: s.failureLimit ?? 0, showNativeTasks: s.showNativeTasks, paused: s.paused, autoSkill: s.autoSkill, stableAfter: s.stableAfter }
}

/**
 * A POST body → the next state, or a refusal. Only known keys: the switches are booleans, `stableAfter` is one of the
 * choices; anything else is refused whole (a half-applied patch would leave the page and the file disagreeing).
 */
export const apply = (state, patch) => {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, error: 'a JSON object is expected' }
  const keys = Object.keys(patch)
  if (keys.length === 0) return { ok: false, error: 'nothing to change' }
  for (const key of keys) {
    if (key === 'moneyLimits') {
      if (!validMoneyLimits(patch[key])) return { ok: false, error: 'Invalid monetary limits or route' }
      continue
    }
    if (key === 'callLimits') {
      if (!validCallLimits(patch[key])) return { ok: false, error: 'Expected integral call limits: 1 <= run <= day <= 100000, or null' }
      continue
    }
    if (key === 'failureLimit') {
      if (!validFailureLimit(patch[key])) return { ok: false, error: 'failureLimit must be an integer from 0 to 10' }
      continue
    }
    if (key === 'stableAfter') {
      if (STABLE_CHOICES.indexOf(patch[key]) < 0) return { ok: false, error: 'stableAfter must be ' + STABLE_CHOICES.join(', ') }
      continue
    }
    if (KEYS.indexOf(key) < 0) return { ok: false, error: 'unknown setting: ' + key }
    if (typeof patch[key] !== 'boolean') return { ok: false, error: key + ' must be true or false' }
  }
  const next = normalize(state)
  for (const key of keys) next[key] = patch[key]
  return { ok: true, state: next }
}

/** Does the scheduler hold its tick? (Fail-open: an unreadable file never stops the automations.) */
export const isPaused = (state) => normalize(state).paused === true

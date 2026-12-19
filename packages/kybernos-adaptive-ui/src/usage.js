// Anonymous usage counters (1.1, « boucle d'amélioration »).
// Only daily totals of a few fixed events per card type are kept, on the device, and only after the
// person ticks « Aider à améliorer Kybernos ». No value, prompt, text, source or identifier can get in:
// every key comes from fixed lists and `check` refuses anything else. They leave only where this Kybernos
// offers it, after a tick under the notice that says so (`send`), once a day: see experience.js and share.mjs.
import { catalog } from "./contract.js"

export const EVENTS = Object.freeze(["shown", "revised", "pinned", "plain", "invalid", "error", "kept", "removed", "down_look", "down_figures", "down_card"])
// « App » counts as none: the list the server accepts does not hold it yet.
export const TYPES = Object.freeze([...Object.keys(catalog.fields).filter((t) => !["Container", "App"].includes(t)), "none"])
export const SCHEMA = 1
// v2: the box also covers the recipes of kept widgets (experience.js). A yes given for the counters alone is asked again.
const KEY = "kybernos-adaptive-ui:usage:v2"
const KEEP_DAYS = 30
const MAX_COUNT = 100000

export const dayOf = (t) => new Date(t).toISOString().slice(0, 10)
const typeOf = (t) => (TYPES.includes(t) ? t : "none")

export function empty() {
  return { schema: SCHEMA, consent: false, days: {} }
}

/** A new state with one more `event` for a card of `type`; unchanged when consent is off. */
export function record(state, event, type, now) {
  if (!state.consent || !EVENTS.includes(event)) return state
  const day = dayOf(now)
  const key = `${event}:${typeOf(type)}`
  const counts = { ...(state.days[day] ?? {}) }
  counts[key] = Math.min(MAX_COUNT, (counts[key] ?? 0) + 1)
  const days = { ...state.days, [day]: counts }
  for (const d of Object.keys(days).sort().slice(0, -KEEP_DAYS)) delete days[d]
  return { ...state, days }
}

/** Turning consent off also deletes what was counted. `send`: the notice the person ticked under said that it is sent; a yes given before that keeps counting here and sends nothing. */
export function setConsent(state, on, send = false) {
  return on ? { ...state, consent: true, ...(send && { send: true }) } : { ...empty(), consent: false }
}

/** What would be sent: the complete days before today, totals only. */
export function payload(state, { plugin, now }) {
  const today = dayOf(now)
  const body = {
    schema: SCHEMA,
    plugin: String(plugin),
    days: Object.keys(state.days)
      .filter((d) => d < today)
      .sort()
      .map((day) => ({ day, counts: { ...state.days[day] } })),
  }
  check(body)
  return body
}

const pluginVersion = /^\d+\.\d+\.\d+(-[a-z]+\.\d+)?$/
const dayPattern = /^20\d\d-\d\d-\d\d$/

/** Throws when anything other than the fixed counters is in a body. */
export function check(body) {
  const fail = (why) => {
    throw new Error("usage payload refused: " + why)
  }
  if (!body || typeof body !== "object") fail("not an object")
  const top = Object.keys(body).sort().join(",")
  if (top !== "days,plugin,schema") fail("unexpected fields " + top)
  if (body.schema !== SCHEMA) fail("schema")
  if (!pluginVersion.test(body.plugin)) fail("plugin version")
  if (!Array.isArray(body.days)) fail("days")
  for (const d of body.days) {
    if (Object.keys(d).sort().join(",") !== "counts,day") fail("unexpected day fields")
    if (!dayPattern.test(d.day)) fail("day")
    for (const [k, n] of Object.entries(d.counts)) {
      const [event, type, ...rest] = k.split(":")
      if (rest.length || !EVENTS.includes(event) || !TYPES.includes(type)) fail("key " + JSON.stringify(k).slice(0, 40))
      if (!Number.isSafeInteger(n) || n < 1 || n > MAX_COUNT) fail("count")
    }
  }
  return true
}

/** Read and write the state in the browser; a broken store counts as empty and never throws. */
export function load(storage = globalThis.localStorage) {
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? "null")
    if (!s || s.schema !== SCHEMA || typeof s.days !== "object") return empty()
    const consent = s.consent === true
    return {
      schema: SCHEMA, consent, days: s.days,
      ...(consent && s.send === true && { send: true, ...(dayPattern.test(s.until) && { until: s.until }), ...(dayPattern.test(s.tried) && { tried: s.tried }), ...(Array.isArray(s.shapes) && { shapes: s.shapes }) }),
    }
  } catch {
    return empty()
  }
}
export function save(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(state))
  } catch {}
}

/** The one call the views make: count an event if, and only if, the person agreed. */
export function count(event, type, storage = globalThis.localStorage) {
  try {
    const s = load(storage)
    if (s.consent) save(record(s, event, type, Date.now()), storage)
  } catch {}
}

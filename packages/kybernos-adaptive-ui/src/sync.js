// « Mes widgets » is the same in every browser of the person. Each browser keeps its own copy, so it works alone and at once; this file tells the computer what
// changed here since the last time, and takes what the computer holds (kept.mjs). A browser that never synced gives everything it has: nothing is lost on the way.
import { LIMIT, listPins, putPins, subscribePins } from "./pins.js"
import { allLooks, onKept, ownViews, putLooks, readViews } from "./trade-store.js"

const KEY = "kybernos-adaptive-ui:synced:v1"
const LEFT = "kybernos-adaptive-ui:no-room:v1"

/** What changed here since `base`, the last state seen on the computer. Pure. */
export function changesOf({ pins, looks }, base) {
  const here = new Set(pins.map((p) => p.key))
  const changed = {}
  for (const id of new Set([...Object.keys(looks), ...Object.keys(base.looks)]))
    if (looks[id] !== base.looks[id]) changed[id] = looks[id] ?? null
  return { pins: pins.filter((p) => base.pins[p.key] !== p.at), gone: Object.keys(base.pins).filter((k) => !here.has(k)), looks: changed }
}

const baseOf = (store) => {
  try {
    const b = JSON.parse(store.getItem(KEY))
    if (b && typeof b.pins === "object" && typeof b.looks === "object" && b.pins && b.looks) return b
  } catch {
    /* a first time */
  }
  return { pins: {}, looks: {} }
}

async function tell(changes) {
  const r = await fetch("/kybernos-adaptive-ui/kept", {
    method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", headers: { "content-type": "application/json" },
    body: JSON.stringify({ op: "sync", ...changes }), signal: AbortSignal.timeout(15000),
  })
  const body = await r.json()
  if (!r.ok || body.ok !== true) throw Error("sync")
  return body
}

/** One exchange. False when this browser or the computer could not: both stay as they are, the next one tries again. */
export async function syncOnce(ask = tell, store = globalThis.localStorage) {
  for (let turn = 0; turn < 3; turn++) {
    const here = { pins: listPins(), looks: allLooks() } // damaged pins throw here: they are never written over
    const there = await ask(changesOf(here, baseOf(store)))
    if (JSON.stringify(here) !== JSON.stringify({ pins: listPins(), looks: allLooks() })) continue // changed meanwhile: told again
    if (there.left?.length) store.setItem(LEFT, JSON.stringify(here.pins.filter((p) => there.left.includes(p.key)).slice(0, LIMIT)))
    if (JSON.stringify(there.pins) !== JSON.stringify(here.pins)) putPins(there.pins)
    if (changed(there.looks, here.looks)) putLooks(there.looks)
    store.setItem(KEY, JSON.stringify({ pins: Object.fromEntries(there.pins.map((p) => [p.key, p.at])), looks: there.looks }))
    return true
  }
  return false
}

/** The widgets Kaby made live on the computer only: one kept, changed or removed in another browser shows here too. Nothing to do before a card asked for them. */
export async function refreshViews(read = readViews) {
  const before = ownViews.get()
  if (!before) return
  const views = await read(AbortSignal.timeout(15000))
  // A press on this page meanwhile is the later word.
  if (ownViews.get() === before) ownViews.set(views)
}
const both = () => Promise.allSettled([syncOnce(), refreshViews()])

const changed = (a, b) => Object.keys({ ...a, ...b }).some((id) => a[id] !== b[id])

/** At once, after each choice here, and when the person comes back to this window. Answers how to stop. */
export function keepInSync(run = both, { wait = 400, every = 5000 } = {}) {
  let timer, last = 0, busy = false, again = false
  const go = async () => {
    if (busy) return void (again = true)
    busy = true
    last = Date.now()
    try {
      await run()
    } catch {
      /* tried again at the next choice or the next visit */
    }
    busy = false
    if (again) {
      again = false
      soon()
    }
  }
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(go, wait)
  }
  const back = () => {
    if (document.visibilityState !== "hidden" && Date.now() - last > every) go()
  }
  const offs = [subscribePins(soon), onKept(soon)]
  window.addEventListener("focus", back)
  document.addEventListener("visibilitychange", back)
  go()
  return () => {
    clearTimeout(timer)
    for (const off of offs) off()
    window.removeEventListener("focus", back)
    document.removeEventListener("visibilitychange", back)
  }
}

// The page's part of the sending: once a day, what is new since the last time, to this computer's own door (share.mjs). Nothing without a yes given under the notice that says it is sent.
import { arrived, due } from "./experience.js"
import { readState, readViews } from "./trade-store.js"
import { dayOf, load, save } from "./usage.js"

const ask = async (body, send = fetch) => {
  const r = await send("/kybernos-adaptive-ui/experience", { method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) })
  return r.ok && (r.headers.get("content-type") ?? "").includes("json") && (await r.json()).ok === true
}
/** Whether this Kybernos sends at all. */
export const offered = (send) => ask({ op: "state" }, send).catch(() => false)

export async function shareOnce({ plugin, now = Date.now(), storage, send, views = readViews, tables = readState } = {}) {
  if (!load(storage).send) return false
  // A day is tried once, whatever comes of it: another tab, or a server that is down, does not make this one insist.
  const signal = AbortSignal.timeout(20000)
  const body = due(load(storage), await views(signal), await tables(signal).catch(() => null), { plugin, now })
  if (!body || !(await offered(send))) return false
  save({ ...load(storage), tried: dayOf(now) }, storage)
  if (!(await ask({ op: "send", report: body }, send))) return false
  // Unticked meanwhile: nothing is written back.
  const after = load(storage)
  if (after.send) save(arrived(after, body), storage)
  return true
}

export function keepSharing(plugin) {
  const go = () => shareOnce({ plugin }).catch(() => {})
  const first = setTimeout(go, 60000)
  const timer = setInterval(go, 3600000)
  // In a test, which runs in Node, a waiting timer must not hold the process; a browser has no `unref`.
  first.unref?.()
  timer.unref?.()
  return () => { clearTimeout(first); clearInterval(timer) }
}

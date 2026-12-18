export const metrics = {
  contact: "Contacts",
  orders: "Commandes",
  product: "Produits",
  leads_hubspot: "Fiches HubSpot locales",
}
export function project(tables, db, keys) {
  if (!Array.isArray(tables) || !db || !keys.length || keys.length > 4 || new Set(keys).size !== keys.length)
    throw Error("scope")
  return keys.map((key) => {
    if (!Object.hasOwn(metrics, key)) throw Error("source")
    const found = tables.filter((t) => t.db === db && t.key === key)
    if (found.length !== 1 || !Number.isSafeInteger(found[0].count) || found[0].count < 0)
      throw Error("missing")
    return [metrics[key], found[0].count]
  })
}
// One pending read at most, stop immediately when hidden or unmounted.
export function watchTotals({ read, publish, seconds, doc = document, clock = globalThis }) {
  if (![30, 60, 300].includes(seconds)) throw RangeError("interval")
  let current,
    timer,
    closed = false
  function stop() {
    clock.clearTimeout(timer)
    current?.abort()
    current = null
  }
  async function refresh() {
    if (closed || doc.hidden || current) return
    clock.clearTimeout(timer)
    const request = new AbortController()
    current = request
    try {
      const data = await read(request.signal)
      if (current === request) publish({ data, at: Date.now() })
    } catch {
      if (current === request) publish(null)
    } finally {
      if (current === request) {
        current = null
        timer = clock.setTimeout(refresh, seconds * 1000)
      }
    }
  }
  function visibility() {
    stop()
    publish(undefined)
    if (!doc.hidden) refresh()
  }
  doc.addEventListener("visibilitychange", visibility)
  refresh()
  return {
    refresh,
    /** Reads now, whatever was being read: it may have begun before the change. */
    again() {
      stop()
      return refresh()
    },
    stop() {
      closed = true
      stop()
      doc.removeEventListener("visibilitychange", visibility)
    },
  }
}

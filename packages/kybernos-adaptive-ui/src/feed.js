// Only the trusted host supplies the link and readers. Card JSON cannot pick a source.
export function projectCount(binding, live, state) {
  const { id, db, object } = binding
  if (![id, db, object].every((s) => typeof s === "string" && s.trim())) throw Error("Missing binding")
  const links = live.links.filter((x) => x.id === id)
  const link = links[0]
  if (
    !live.ok ||
    links.length !== 1 ||
    link.db !== db ||
    link.object !== object ||
    link.paused ||
    link.lastOk !== true
  )
    throw Error("Source unavailable")
  const count = state.dbs.find((d) => d.id === db)?.objects.find((o) => o.key === object)?.count
  if (!Number.isSafeInteger(count) || count < 0) throw Error("Count unavailable")
  return count
}
export function monitor({ read, subscribe, every = 60, manual = false }, publish) {
  if (!Number.isInteger(every) || every < 30 || every > 86400) throw RangeError("Bad interval")
  let stopped = false,
    busy = false,
    pending = false
  const controller = new AbortController()
  async function refresh() {
    if (stopped) return
    if (busy) {
      pending = true
      return
    }
    busy = true
    try {
      const count = await read(controller.signal)
      if (!Number.isSafeInteger(count) || count < 0) throw Error()
      if (!stopped && !pending) publish({ count, at: Date.now() })
    } catch {
      if (!stopped && !pending) publish(null)
    } finally {
      busy = false
      if (pending) {
        pending = false
        refresh()
      }
    }
  }
  const unsubscribe = manual ? undefined : subscribe?.(refresh)
  const timer = manual ? undefined : setInterval(refresh, every * 1000)
  if (!manual) refresh()
  return {
    refresh,
    stop() {
      stopped = true
      clearInterval(timer)
      controller.abort()
      unsubscribe?.()
    },
  }
}

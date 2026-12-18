export function normalize(data, id) {
  if (
    !data ||
    data.id !== id ||
    !Number.isSafeInteger(data.at) ||
    !Array.isArray(data.points) ||
    !data.points.length ||
    data.points.length > 500
  )
    throw Error("Série invalide")
  let prev = 0
  const points = data.points.map(({ t, v, o, h, l }) => {
    if (
      !Number.isSafeInteger(t) ||
      t <= prev ||
      t > 8640000000000000 ||
      !Number.isFinite(v) ||
      Math.abs(v) > 1e12
    )
      throw Error("Dates ou valeurs invalides")
    prev = t
    if (id !== "fx") return { t, v }
    if (![o, h, l, v].every((x) => Number.isFinite(x) && x > 0) || h < Math.max(o, v) || l > Math.min(o, v))
      throw Error("Bougie invalide")
    return { t, v, o, h, l }
  })
  const { bid, ask } = data
  if (id === "fx" && !(Number.isFinite(bid) && bid > 0 && Number.isFinite(ask) && ask >= bid))
    throw Error("Carnet invalide")
  return { id, points, at: data.at, ...(id === "fx" ? { bid, ask } : {}) }
}
export function engine(registry, emit) {
  let active,
    seq = 0,
    timer,
    abort,
    close
  function stop() {
    seq++
    clearTimeout(timer)
    abort?.abort()
    close?.()
    close = null
    active = null
  }
  function start(id) {
    if (!Object.hasOwn(registry, id)) throw Error("Unknown source")
    stop()
    active = id
    const token = seq,
      r = registry[id]
    let last
    const valid = () => token === seq
    function push(data, label) {
      if (!valid()) return
      last = normalize(data, id)
      emit(last, label)
    }
    async function tick() {
      if (!valid()) return
      abort = new AbortController()
      const timeout = setTimeout(() => abort.abort(), 12000)
      try {
        const x = await r.read(abort.signal)
        if (!valid()) return
        push(x, r.label)
        if (r.stream) {
          close = r.stream(
            () => last,
            push,
            () => {
              if (valid()) {
                emit(last, "Flux interrompu · reprise dans 15 s")
                timer = setTimeout(tick, 15000)
              }
            },
          )
          return
        }
      } catch (error) {
        // A final error (an ended vault grant) stops the feed: retrying would only be refused again.
        if (error?.final === true && valid()) {
          const shown = last
          stop()
          emit(shown, error.message)
          return
        }
        if (valid()) emit(last, "Lecture indisponible · dernière capture")
      } finally {
        clearTimeout(timeout)
      }
      if (valid()) timer = setTimeout(tick, r.delay)
    }
    tick()
  }
  return {
    start,
    stop,
    get active() {
      return active
    },
  }
}
export function stream(get, push, lost) {
  const socket = new WebSocket("wss://ws.kraken.com/v2")
  let end = false,
    stamp = Date.now(),
    gotBars = false,
    gotQuote = false
  const timer = setInterval(() => {
    if (Date.now() - stamp > 18000) finish(true)
  }, 2000)
  function finish(retry) {
    if (end) return
    end = true
    clearInterval(timer)
    socket.close()
    if (retry) lost()
  }
  socket.onclose = () => finish(true)
  socket.onerror = () => finish(true)
  socket.onopen = () => {
    if (!end)
      for (const channel of ["ticker", "ohlc"])
        socket.send(
          JSON.stringify({
            method: "subscribe",
            params: {
              channel,
              symbol: ["EUR/USD"],
              ...(channel === "ticker" ? { event_trigger: "bbo" } : { interval: 1 }),
            },
          }),
        )
  }
  socket.onmessage = (e) => {
    if (end) return
    try {
      const m = JSON.parse(e.data)
      if (m.error) return finish(true)
      const x = get(),
        r = m.data?.at(-1)
      if (r?.symbol !== "EUR/USD") return
      const next = { ...x, at: Date.now() }
      if (m.channel === "ticker") {
        next.bid = r.bid
        next.ask = r.ask
        stamp = Date.now()
        gotQuote = true
      } else if (m.channel === "ohlc") {
        if (!m.data.some(bar => bar.symbol === 'EUR/USD' && bar.interval === 1)) return
        const byT = new Map(x.points.map((p) => [p.t, p]))
        for (const bar of m.data) {
          if (bar.symbol !== "EUR/USD" || bar.interval !== 1) continue
          const t = Date.parse(bar.interval_begin)
          byT.set(t, { t, v: bar.close, o: bar.open, h: bar.high, l: bar.low })
        }
        next.points = [...byT.values()].sort((a, b) => a.t - b.t).slice(-90)
        gotBars = true
      } else return
      push(next, gotBars && gotQuote ? "En direct" : "Synchronisation…")
    } catch {
      finish(true)
    }
  }
  return () => finish(false)
}

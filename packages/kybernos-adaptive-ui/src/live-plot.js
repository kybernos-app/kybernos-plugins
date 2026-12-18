export function draw(canvas, points, view, index, format, tick, lines) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight
  if (!width || !height) return
  const scale = window.devicePixelRatio || 1
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext("2d")
  ctx.scale(scale, scale)
  const style = getComputedStyle(canvas)
  const color = (key) => style.getPropertyValue("--" + key).trim()
  ctx.font = `11px ${style.fontFamily}`
  const bar = view === "bar",
    candle = view === "candle"
  const extra = lines ? [...lines.ma, ...lines.trend].filter(Number.isFinite) : []
  const high = Math.max(bar ? 0 : -Infinity, ...extra, ...points.map((p) => (candle ? p.h : p.v)))
  const low = Math.min(bar ? 0 : Infinity, ...extra, ...points.map((p) => (candle ? p.l : p.v)))
  const right = Math.max(
    12,
    width - Math.max(...[high, low].map((n) => ctx.measureText(format(n)).width)) - 12,
  )
  const step = (right - 8) / points.length
  canvas.dataset.step = step
  const x = (i) => 4 + step * (i + 0.5)
  const y = (n) => (low === high ? (height - 20) / 2 : 12 + ((high - n) * (height - 44)) / (high - low))
  function line(a, b, c, d, ink) {
    ctx.beginPath()
    ctx.strokeStyle = ink
    ctx.moveTo(a, b)
    ctx.lineTo(c, d)
    ctx.stroke()
  }
  ctx.fillStyle = color("muted")
  ctx.textAlign = "right"
  for (let i = 0; i < (low === high ? 1 : 5); i++) {
    const n = high - (i * (high - low)) / 4
    line(0, y(n), right, y(n), color("line"))
    ctx.fillText(format(n), width - 1, y(n) + 4)
  }
  ctx.textAlign = "left"
  const count = Math.min(points.length, Math.max(1, Math.floor(right / 63)))
  for (let i = 0; i < count; i++) {
    const j = Math.round((i * (points.length - 1)) / Math.max(1, count - 1))
    const label = tick(points[j].t),
      size = ctx.measureText(label).width
    ctx.fillText(label, Math.max(0, Math.min(x(j) - size / 2, right - size)), height - 6)
  }
  if (view === "line") {
    ctx.beginPath()
    points.forEach((p, i) => ctx.lineTo(x(i), y(p.v)))
    ctx.strokeStyle = color("blue")
    ctx.lineWidth = 2
    ctx.lineJoin = "round"
    ctx.stroke()
    ctx.lineTo(x(points.length - 1), height - 26)
    ctx.lineTo(x(0), height - 26)
    const wash = ctx.createLinearGradient(0, 0, 0, height - 26)
    wash.addColorStop(0, color("blue"))
    wash.addColorStop(1, "transparent")
    ctx.fillStyle = wash
    ctx.globalAlpha = 0.18
    ctx.fill()
    ctx.globalAlpha = 1
    if (lines) {
      for (const key of ["trend", "ma"]) {
        ctx.beginPath()
        ctx.strokeStyle = color(key)
        ctx.setLineDash(key === "trend" ? [6, 4] : [])
        let started = false
        lines[key].forEach((value, i) => {
          if (!Number.isFinite(value)) {
            started = false
            return
          }
          if (started) ctx.lineTo(x(i), y(value))
          else ctx.moveTo(x(i), y(value))
          started = true
        })
        ctx.stroke()
      }
    }
  } else {
    points.forEach((p, i) => {
      const start = bar ? 0 : p.o
      const ink = color(bar ? "blue" : start > p.v ? "kl-down" : "kl-up")
      if (candle) line(x(i), y(p.l), x(i), y(p.h), ink)
      ctx.fillStyle = ink
      const w = Math.max(0.7, step * 0.7)
      ctx.fillRect(
        x(i) - w / 2,
        y(Math.max(start, p.v)),
        w,
        Math.max(candle ? 1 : 0, Math.abs(y(start) - y(p.v))),
      )
    })
  }
  const px = x(index),
    py = y(points[index].v)
  ctx.lineWidth = 1
  ctx.setLineDash([3, 4])
  line(px, 6, px, height - 25, color("muted"))
  line(0, py, right, py, color("muted"))
  ctx.setLineDash([])
  ctx.fillStyle = color("ink")
  ctx.strokeStyle = color("paper")
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(px, py, 4, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}

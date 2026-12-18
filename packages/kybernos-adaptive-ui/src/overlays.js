export function overlays(history, visibleCount) {
  const first = Math.max(0, history.length - visibleCount)
  const points = history.slice(first)
  const n = points.length
  if (!n) return { ma: [], trend: [] }
  const ma = points.map((_, i) => {
    const end = first + i + 1
    return end < 50 ? null : history.slice(end - 50, end).reduce((s, p) => s + p.v, 0) / 50
  })
  const times = points.map((p) => (p.t - points[0].t) / 60000)
  const center = times.reduce((a, b) => a + b, 0) / n
  const mean = points.reduce((s, p) => s + p.v, 0) / n
  const variance = times.reduce((s, t) => s + (t - center) ** 2, 0)
  const covariance = times.reduce((s, t, i) => s + (t - center) * (points[i].v - mean), 0)
  return { ma, trend: times.map((t) => (variance ? mean + ((t - center) * covariance) / variance : null)) }
}

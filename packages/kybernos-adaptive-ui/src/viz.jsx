import React from "react"
import { useShared } from "./shared.js"

const fmt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 4 }).format
const color = (i) =>
  [
    "var(--blue)",
    "var(--dsw-static-amber-600, #dd8629)",
    "var(--dsw-static-green-600, #1f9d61)",
    "var(--muted)",
  ][i] ?? `hsl(${i * 137.5} 57% 51%)`

function KPI({ node: { label, value, previous, period, unit = "" } }) {
  const delta = previous ? ((value - previous) / Math.abs(previous)) * 100 : NaN
  return (
    <section className="kcv-panel">
      <span>{label}</span>
      <div className="kcv-stat">
        <strong>
          {fmt(value)} {unit}
        </strong>
        {Number.isFinite(delta) && (
          <b>
            {delta > 0 ? "+" : ""}
            {fmt(delta)} %
          </b>
        )}
      </div>
      <small>
        Comparaison avec {period} : {fmt(previous)} {unit}
      </small>
    </section>
  )
}

function Donut({ values, labels }) {
  const sum = values.reduce((a, b) => a + b, 0)
  const shares = values.map((v) => (v / sum) * 100)
  return (
    <div className="kcv-split">
      <div className="kcv-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {shares.map((share, i) => (
            <circle
              key={i}
              cx="60"
              cy="60"
              r="48"
              pathLength="100"
              transform="rotate(-90 60 60)"
              fill="none"
              stroke={color(i)}
              strokeWidth="18"
              strokeDasharray={`${share} 100`}
              strokeDashoffset={-shares.slice(0, i).reduce((a, b) => a + b, 0)}
            />
          ))}
        </svg>
        <strong>
          {fmt(sum)}
          <small>Total</small>
        </strong>
      </div>
      <div>
        {labels.map((label, i) => (
          <div key={i} className="kcv-legend">
            <i style={{ background: color(i) }} />
            {label}
            <b>
              {fmt(values[i])} · {fmt(+shares[i].toFixed(1))} %
            </b>
          </div>
        ))}
      </div>
    </div>
  )
}

function Histogram({ values, labels }) {
  const peak = Math.max(...values) || 1
  return (
    <div className="kcv-scroll">
      <div className="kcv-bars">
        {values.map((v, i) => (
          <div key={i}>
            <div className="kcv-bin">
              <b>{fmt(v)}</b>
              <div style={{ height: `${(v / peak) * 80}%` }} />
            </div>
            {labels[i]}
          </div>
        ))}
      </div>
    </div>
  )
}

function Heatmap({ values, rowLabels, labels, label }) {
  const peak = Math.max(...values) || 1
  return (
    <div className="kcv-scroll">
      <table className="kcv-heat" aria-label={label}>
        <thead>
          <tr>
            <td />
            {labels.map((s, i) => (
              <th key={i} scope="col">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowLabels.map((s, row) => (
            <tr key={row}>
              <th scope="row">{s}</th>
              {labels.map((_, col) => {
                const v = values[row * labels.length + col]
                return (
                  <td
                    key={col}
                    style={{
                      background: `color-mix(in srgb, var(--blue) ${6 + (v / peak) * 44}%, var(--paper))`,
                    }}
                  >
                    {fmt(v)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Radar({ values, labels, max }) {
  function point(i, radius) {
    const angle = (2 * Math.PI * i) / values.length
    return [100 + radius * Math.sin(angle), 100 - radius * Math.cos(angle)]
  }
  return (
    <div className="kcv-split">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {[19, 38, 57, 76].map((r) => (
          <polygon
            key={r}
            points={values.map((_, i) => point(i, r)).join(" ")}
            fill="none"
            stroke="var(--line)"
          />
        ))}
        {labels.map((_, i) => (
          <g key={i}>
            <line x1="100" y1="100" x2={point(i, 76)[0]} y2={point(i, 76)[1]} stroke="var(--line)" />
            <text
              x={point(i, 90)[0]}
              y={point(i, 90)[1]}
              textAnchor="middle"
              dy=".35em"
              fill="currentColor"
              fontSize="14"
            >
              {i + 1}
            </text>
          </g>
        ))}
        <polygon
          points={values.map((v, i) => point(i, (v / max) * 76)).join(" ")}
          fill="var(--blue)"
          fillOpacity=".22"
          stroke="var(--blue)"
          strokeWidth="2"
        />
      </svg>
      <div>
        {labels.map((s, i) => (
          <div className="kcv-legend" key={i}>
            <span>{i + 1}</span>
            {s}
            <b>
              {fmt(values[i])} / {fmt(max)}
            </b>
          </div>
        ))}
      </div>
    </div>
  )
}

const charts = { donut: Donut, histogram: Histogram, heatmap: Heatmap, radar: Radar }
function Plot({ node }) {
  const Chart = charts[node.variant]
  return (
    <figure className="kcv-panel">
      <figcaption>{node.label}</figcaption>
      <Chart {...node} />
    </figure>
  )
}

function coordinate(n, latitude) {
  const direction = latitude ? (n < 0 ? "S" : "N") : n < 0 ? "O" : "E"
  return `${fmt(Math.abs(n))}°${n ? direction : ""}`
}

// Equirectangular projection with the standard parallel at the midpoint of the visible latitudes.
function projection(points) {
  const lat = points.map((p) => p[1]),
    lng = points.map((p) => p[2])
  const midLat = (Math.min(...lat) + Math.max(...lat)) / 2
  const midLng = (Math.min(...lng) + Math.max(...lng)) / 2
  const cos = Math.max(0.01, Math.cos((midLat * Math.PI) / 180))
  const span = Math.max(
    0.001,
    Math.max(...lat) - Math.min(...lat),
    ((Math.max(...lng) - Math.min(...lng)) * cos) / 1.6,
  )
  return ([, y, x]) => [50 + (((x - midLng) * cos) / span) * 44, 50 - ((y - midLat) / span) * 70]
}

function GeoMap({ node: { points, label, id }, formStore, versionKey, readonly }) {
  const [index, select] = useShared(formStore, `${versionKey}:${id}:point`, 0)
  const selected = points[index] ? index : 0
  const [name, lat, lng] = points[selected]
  const project = projection(points)
  const props = (i) => ({
    type: "button",
    disabled: readonly,
    "aria-pressed": i === selected,
    onClick: () => select(i),
  })
  return (
    <figure className="kcv-panel">
      <figcaption>{label}</figcaption>
      <div
        className="kcv-map"
        style={{ "--kv-x": `${project(points[selected])[0]}%`, "--kv-y": `${project(points[selected])[1]}%` }}
      >
        {points.map((p, i) => {
          const [x, y] = project(p)
          return (
            <button
              key={i}
              {...props(i)}
              aria-label={p[0]}
              title={p[0]}
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <div className="kcv-places">
        {points.map(([s], i) => (
          <button key={i} {...props(i)}>
            {i + 1} · {s}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        <b>{name}</b> · {coordinate(lat, true)} · {coordinate(lng, false)}
      </div>
    </figure>
  )
}

export const components = { KPI, Plot, GeoMap }

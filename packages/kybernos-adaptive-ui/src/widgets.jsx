import React from "react"
import { useShared } from "./shared.js"

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format
const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format
const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format

function Text({ node }) {
  const Tag = node.tone === "title" ? "h3" : "p"
  return <Tag className={`kw-text kw-${node.tone || "body"}`}>{node.text}</Tag>
}

function Container({ node, render }) {
  return (
    <div className={node.layout === "row" ? "kw-row" : "kw-stack"}>
      {node.items.map((item) => render(item))}
    </div>
  )
}

function Metric({ node: { label, value, unit } }) {
  return (
    <div className="kw-metric">
      <span>{label}</span>
      <strong>
        {unit === "EUR" && !Number.isInteger(value)
          ? euros(value)
          : number(value) + (unit === "EUR" ? " €" : unit === "%" ? " %" : "")}
      </strong>
    </div>
  )
}

function Chart({ node: { labels, values, previous, variant }, formStore, versionKey }) {
  const ref = React.useRef(null)
  const gradient = `kw-${React.useId().replace(/:/g, "")}`
  const [width, setWidth] = React.useState(320)
  const [selected, select] = useShared(formStore, `cursor:${versionKey}`, null)
  React.useLayoutEffect(() => {
    const element = ref.current
    const measure = () => setWidth(Math.max(100, element.clientWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const n = values.length
  if (!n)
    return (
      <div ref={ref} className="kw-muted">
        Aucune donnée
      </div>
    )
  const active = Math.min(selected ?? n - 1, n - 1)
  const bars = variant === "bar"
  const compare = previous?.length === n
  const data = compare ? [...values, ...previous] : values
  const low = Math.min(0, ...data)
  const high = Math.max(0, ...data) || (low === 0 ? 1 : 0)
  const ticks = Array.from({ length: 5 }, (_, i) => high - (i * (high - low)) / 4)
  const scaleLabel = (v) => (Math.abs(v) >= 10000 ? compact(v) : number(v))
  const left = Math.min(width * 0.32, 12 + Math.max(...ticks.map((v) => scaleLabel(v).length)) * 7)
  const right = width - 10
  const bottom = Math.round(Math.max(135, Math.min(245, width * 0.39)))
  const step = (right - left) / (bars || n === 1 ? n : n - 1)
  const x = (i) => left + (i + (bars || n === 1 ? 0.5 : 0)) * step
  const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - 12)
  const barWidth = Math.min(42, step * (compare ? 0.34 : 0.6))
  const maxLabels = Math.max(2, Math.floor((right - left) / 46))
  const visible = Math.min(n, maxLabels)
  const labelIndices = Array.from({ length: visible }, (_, i) =>
    Math.round((i * (n - 1)) / Math.max(1, visible - 1)),
  )
  const pick = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const offset = ((event.clientX - bounds.left) * width) / bounds.width - left
    select(Math.min(n - 1, Math.max(0, bars ? Math.floor(offset / step) : Math.round(offset / step))))
  }
  const navigate = (event) => {
    const target = {
      ArrowRight: active + 1,
      ArrowUp: active + 1,
      ArrowLeft: active - 1,
      ArrowDown: active - 1,
      Home: 0,
      End: n - 1,
    }[event.key]
    if (typeof target !== "number") return
    event.preventDefault()
    select(Math.min(n - 1, Math.max(0, target)))
  }
  function series(points, past) {
    const color = past ? "var(--muted)" : "var(--blue)"
    if (bars)
      return points.map((v, i) => (
        <rect
          key={i}
          x={x(i) - barWidth / 2 + (compare ? (past ? -1 : 1) * barWidth * 0.57 : 0)}
          y={Math.min(y(v), y(0))}
          width={barWidth}
          height={Math.abs(y(v) - y(0))}
          rx={Math.min(4, barWidth / 4)}
          fill={color}
          opacity={past ? 0.48 : i === active ? 1 : 0.77}
        />
      ))
    const path = points.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")
    return (
      <g>
        {!past && <path d={`${path} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${gradient})`} />}
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={past ? 1.8 : 2.7}
          strokeDasharray={past ? "5 5" : undefined}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={x(active)}
          cy={y(points[active])}
          r={past ? 4 : 5}
          fill={color}
          stroke="var(--paper)"
          strokeWidth="2"
        />
      </g>
    )
  }
  return (
    <div ref={ref} className="kw-chart">
      <div className="kw-reading">
        <strong>{labels[active]}</strong>
        <span>
          {compare && "Actuelle "}
          <b>{number(values[active])}</b>
        </span>
        {compare && (
          <span>
            Précédente <b>{number(previous[active])}</b>
          </span>
        )}
      </div>
      <div
        tabIndex={0}
        role="slider"
        aria-label="Période du graphique"
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={active + 1}
        aria-valuetext={`${labels[active]} : ${number(values[active])}${compare ? `, période précédente : ${number(previous[active])}` : ""}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onKeyDown={navigate}
      >
        <svg aria-hidden="true" viewBox={`0 0 ${width} ${bottom + 29}`}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--blue)" stopOpacity=".18" />
              <stop offset="1" stopColor="var(--blue)" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {ticks.map((v, i) => (
            <g key={i}>
              <line
                x1={left}
                x2={right}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--line)"
                strokeDasharray={v ? "3 4" : undefined}
              />
              <text x={left - 8} y={y(v) + 4} textAnchor="end">
                {scaleLabel(v)}
              </text>
            </g>
          ))}
          <line
            x1={x(active)}
            x2={x(active)}
            y1="8"
            y2={bottom}
            stroke="var(--blue)"
            opacity=".4"
            strokeDasharray="3 3"
          />
          {compare && series(previous, true)}
          {series(values, false)}
          {labelIndices.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={bottom + 20}
              textAnchor={bars || n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
            >
              {labels[i].length > Math.max(6, Math.floor(step / 7))
                ? `${labels[i].slice(0, Math.max(5, Math.floor(step / 7) - 1))}…`
                : labels[i]}
            </text>
          ))}
        </svg>
      </div>
    </div>
  )
}

function Image({ node, assets }) {
  return <img className="kw-image" alt={node.alt} src={assets[node.asset]} draggable={false} />
}

function Carousel({ node: { items }, render, formStore, versionKey }) {
  const [index, setIndex] = useShared(formStore, `slide:${versionKey}`, 0)
  const start = React.useRef(null)
  if (!items.length) return null
  const current = index % items.length
  const move = (delta) => setIndex((current + delta + items.length) % items.length)
  return (
    <section
      className="kw-gallery"
      aria-label="Galerie photos"
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
        e.preventDefault()
        move(e.key === "ArrowLeft" ? -1 : 1)
      }}
    >
      <div
        className="kw-slide"
        onPointerDown={(e) => {
          if (!e.isPrimary) return
          start.current = e.clientX
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerCancel={() => {
          start.current = null
        }}
        onPointerUp={(e) => {
          if (!e.isPrimary || start.current === null) return
          const delta = e.clientX - start.current
          start.current = null
          if (Math.abs(delta) > 36) move(delta < 0 ? 1 : -1)
        }}
      >
        {render(items[current])}
      </div>
      <div className="kw-caption">
        <span aria-live="polite">{items[current].alt}</span>
        {items.length > 1 && (
          <>
            <button type="button" aria-label="Image précédente" onClick={() => move(-1)}>
              ‹
            </button>
            <span>
              {current + 1} / {items.length}
            </span>
            <button type="button" aria-label="Image suivante" onClick={() => move(1)}>
              ›
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function Table({ node: { columns, rows } }) {
  return (
    <section className="kw-table" aria-label="Tableau de données">
      <table>
        <thead>
          <tr>
            {columns.map((col, i) => (
              <th scope="col" key={i}>
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((value, j) => (
                <td key={j}>{typeof value === "number" ? number(value) : value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Form({ node: { id, label, amount, tax }, formStore }) {
  const key = `${id}:${amount}:${tax}`
  const draft = React.useSyncExternalStore(
    (cb) => {
      formStore.listeners.add(cb)
      return () => formStore.listeners.delete(cb)
    },
    () => formStore.values.get(key),
    () => undefined,
  )
  const [base, rate] = draft ?? [String(amount), String(tax)]
  function change(values) {
    formStore.values.set(key, values)
    for (const cb of formStore.listeners) cb()
  }
  const valid = base !== "" && rate !== "" && +base >= 0 && +rate >= 0 && +rate <= 100
  const cents = Math.round(+base * 100)
  const vat = Math.round((cents * +rate) / 100)
  return (
    <section className="kw-form" aria-label={label}>
      <label>
        {label}
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={base}
          onChange={(e) => change([e.target.value, rate])}
        />
      </label>
      <label>
        TVA (%)
        <input
          type="number"
          min="0"
          max="100"
          step="0.1"
          inputMode="decimal"
          value={rate}
          onChange={(e) => change([base, e.target.value])}
        />
      </label>
      <output>
        {valid ? (
          <>
            <span>Total TTC</span>
            <strong>{euros((cents + vat) / 100)}</strong>
          </>
        ) : (
          "Vérifiez le montant et la TVA (0 à 100 %)."
        )}
      </output>
    </section>
  )
}

function Progress({ node: { label, value } }) {
  return (
    <div className="kw-progress">
      <div>
        <span>{label}</span>
        <strong>{number(value)} %</strong>
      </div>
      <progress aria-label={label} value={value} max="100" />
    </div>
  )
}

function Action({ node, act }) {
  return (
    <button className="kw-action" type="button" onClick={() => act(node.action)}>
      {node.label}
    </button>
  )
}

export const widgets = { Text, Container, Metric, Chart, Image, Carousel, Table, Form, Progress, Action }

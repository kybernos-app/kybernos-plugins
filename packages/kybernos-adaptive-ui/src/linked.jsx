import React from "react"
import css from "./linked.css"

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format

// Keep the chart's own alternatives available, respecting every other filter.
function breakdown(node, filters, index) {
  const sums = new Map()
  for (const row of node.rows) {
    if (filters.every(([i, value]) => i === index || row[i] === value)) {
      sums.set(row[index], (sums.get(row[index]) ?? 0) + row[node.measure])
    }
  }
  const values = [...sums.values()]
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const pos = (value) => high === low ? 50 : 100 * (value - low) / (high - low)
  return {
    points: [...sums].map(([label, value]) => ({ label, value, position: pos(value) })),
    zero: pos(0),
    active: filters.find(([i]) => i === index)?.[1],
  }
}

function Metrics({ rows, node, format }) {
  const total = rows.reduce((sum, row) => sum + row[node.measure], 0)
  return <dl data-view="metrics" className="kl-metrics" aria-live="polite">
    <div><dt>{node.columns[node.measure]} · Total</dt><dd>{format(total)}</dd></div>
    <div><dt>Moyenne par ligne</dt><dd>{rows.length ? format(total / rows.length) : "—"}</dd></div>
    <div><dt>Lignes</dt><dd>{number(rows.length)}</dd></div>
  </dl>
}

function Bars({ points, zero, button, format }) {
  return <div className="kl-bars">
    {points.sort((a, b) => b.value - a.value).map((point) => (
      <button key={point.label} className="kl-bar" {...button(point)}>
        <span>{point.label}</span><strong>{format(point.value)}</strong>
        <span className="kl-track" aria-hidden="true">
          <span style={{ left: `${Math.min(zero, point.position)}%`, width: `${Math.abs(point.position - zero)}%` }} />
          {zero > 0 && <i style={{ left: `${zero}%` }} />}
        </span>
      </button>
    ))}
  </div>
}

function Trend({ points, zero, button, format, active }) {
  const [preview, setPreview] = React.useState(null)
  const current = points.find(p => p.label === preview) ?? points.find(p => p.label === active) ?? points.at(-1)
  const x = i => 100 * (i + 0.5) / points.length
  const path = points.map((p, i) => `${x(i)},${100 - p.position}`).join(" ")
  return <div className="kl-trend">
    <div className="kl-reading"><span>{current.label}</span><strong>{format(current.value)}</strong></div>
    <div className="kl-scroll">
      <div className="kl-plot" style={{ minWidth: points.length * 38 }}>
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x2="100" y1={100 - zero} y2={100 - zero} stroke="var(--muted)" strokeOpacity=".6" vectorEffect="non-scaling-stroke" />
          <polygon points={`${x(0)},${100-zero} ${path} ${x(points.length-1)},${100-zero}`} fill="currentColor" opacity=".1" />
          <polyline points={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {points.map(point => (
          <button key={point.label} className="kl-point" {...button(point)}
            onMouseEnter={() => setPreview(point.label)} onMouseLeave={() => setPreview(null)}
            onFocus={() => setPreview(point.label)} onBlur={() => setPreview(null)}>
            <span aria-hidden="true"><i style={{ bottom: `${point.position}%` }} /></span>
            <span>{/^(janvier|février|avril|juillet|septembre|octobre|novembre|décembre)$/i.test(point.label)?point.label.slice(0,point.label.toLowerCase()==='juillet'?4:3)+'.':point.label}</span>
          </button>
        ))}
      </div>
    </div>
  </div>
}

function Chart({ node, state, view, onFilter, format }) {
  const index = view === "bars" ? state.group : state.series
  const data = breakdown(node, state.filters, index)
  const ChartBody = view === "bars" ? Bars : Trend
  const title = `${node.columns[node.measure]} par ${node.columns[index]}`
  function button({ label, value }) {
    const text = `${node.columns[index]} : ${label} — ${format(value)}`
    return {
      type: "button", title: text, "aria-label": text, "aria-pressed": data.active === label,
      onClick: () => onFilter(index, label),
    }
  }
  return <section data-view={view} aria-label={title} className="kl-chart">
    <h4>{title}</h4>
    {data.points.length ? <ChartBody {...data} button={button} format={format} /> : <p>Aucune donnée pour ces filtres.</p>}
  </section>
}

function Table({ rows, node, format }) {
  return <div data-view="table" className="kl-table" tabIndex={0} role="region" aria-label="Détail des lignes">
    <table aria-label={node.title}>
      <thead><tr>{node.columns.map((name, i) => <th key={i} scope="col" className={i === node.measure ? "kl-num" : undefined}>{name}</th>)}</tr></thead>
      <tbody>{rows.map((row, r) => <tr key={r}>
        {row.map((value, i) => <td key={i} className={i === node.measure ? "kl-num" : undefined}>
          <span aria-hidden="true">{node.columns[i]}</span>{i === node.measure ? format(value) : value}
        </td>)}
      </tr>)}</tbody>
    </table>
    {!rows.length && <p>Aucune ligne pour ces filtres.</p>}
  </div>
}

export function Linked({ node, rows, state, onFilter }) {
  const format = value => number(value) + (node.unit ? ` ${node.unit}` : "")
  return <div className="kl-linked">
    <style>{css}</style>
    <div className="kl-views">
      {state.views.map(view => {
        if (view === "metrics") return <Metrics key={view} rows={rows} node={node} format={format} />
        if (view === "table") return <Table key={view} rows={rows} node={node} format={format} />
        return <Chart key={view} view={view} node={node} state={state} onFilter={onFilter} format={format} />
      })}
    </div>
  </div>
}

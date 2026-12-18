import React from "react"
import { Plot, Rows } from "./trade.jsx"
import { shown } from "./trade.js"

const locale = "fr-FR"
const plain = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** A mini-app: what a widget holds, with every row, a search and the steps as filters. It reads and changes nothing by itself. */
export function Full({ title, data, badge, act, bar, close }) {
  const dialog = React.useRef(null)
  const [find, search] = React.useState("")
  const [step, pick] = React.useState(null)
  React.useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  const ready = data?.status === "ready"
  const { list, chart } = ready ? data : {}
  const name = list && (list.columns.find((c) => c.type === "text") ?? list.columns[0])
  const by = list?.steps && list.columns.find((c) => c.type === "choice")
  const steps = by ? list.steps.map((k) => by.options.find((o) => o.key === k)).filter(Boolean) : []
  const rows = list ? list.rows.map((row, i) => ({ row, i, words: list.columns.map((c) => shown(c, row[c.key], locale)).join(" ") })) : []
  const seen = rows.filter((r) => (!step || r.row[by.key] === step) && plain(r.words).includes(plain(find.trim())))
  const amount = (v) => shown(chart.field, v, locale)
  return (
    <dialog ref={dialog} className="ktv-full" aria-label={title} data-kb="kybernos-adaptive-ui-full" onCancel={(e) => { e.preventDefault(); close() }}>
      <header>
        <h3>{title}</h3>
        <button type="button" onClick={close}>Fermer</button>
      </header>
      <div className="ktv-page">
        {badge}
        {ready && data.metrics.length > 0 && <dl className="ktv-kpis">{data.metrics.map((m, i) => <div key={i}><dd>{shown(m.field, m.value, locale)}</dd><dt>{m.label.fr}</dt></div>)}</dl>}
        {list && (
          <section>
            {list.title.fr !== title && <h4>{list.title.fr}</h4>}
            <div className="ktv-find">
              <input type="search" value={find} onChange={(e) => search(e.target.value)} placeholder="Chercher" aria-label="Chercher dans la liste" />
              {steps.length > 1 && (
                <div className="kf-looks" role="group" aria-label="Étape">
                  {[null, ...steps].map((o) => <button type="button" key={o?.key ?? ""} aria-pressed={step === (o?.key ?? null)} onClick={() => pick(o?.key ?? null)}>{o ? `${o.label} ${rows.filter((r) => r.row[by.key] === o.key).length}` : `Tout ${list.total}`}</button>)}
                </div>
              )}
            </div>
            <ul className="ktv-all">
              {seen.map(({ row, i }) => {
                const to = act?.(i)
                return (
                  <li key={list.ids[i]}>
                    <div><b>{shown(name, row[name.key], locale)}</b><small>{list.columns.filter((c) => c !== name && c.type !== "url").map((c) => shown(c, row[c.key], locale)).join(" · ")}</small></div>
                    {to && <button type="button" className="main" disabled={to.busy} aria-label={to.title} onClick={to.run}>{to.label}</button>}
                  </li>
                )
              })}
            </ul>
            {seen.length === 0 && <p className="ktv-hint">{rows.length ? "Aucune ligne ne correspond." : "Rien en ce moment."}</p>}
            {list.total > rows.length && <p className="ktv-hint">{rows.length} sur {list.total}.</p>}
          </section>
        )}
        {chart && (
          <section>
            <h4>{chart.title.fr}</h4>
            <Plot points={chart.points} line={!!chart.every} text={amount} />
            <Rows head={[chart.label, chart.field?.label ?? "Nombre"]} numeric={[false, true]} rows={chart.points.map((p) => [p.name ?? p.label, amount(p.value)])} />
          </section>
        )}
        {!ready && <p role="status">{data ? "Je ne trouve rien à lire dans tes Tables." : "Lecture…"}</p>}
      </div>
      {bar}
    </dialog>
  )
}

import React from "react"
import { Plot, Rows } from "./trade.jsx"
import { shown } from "./trade.js"
import { panelLocale, panelWord, wt } from "./panel-lang.js"

const plain = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** A mini-app: what a widget holds, with every row, a search and the steps as filters. It reads and changes nothing by itself. */
export function Full({ title, data, badge, act, bar, close }) {
  const locale = panelLocale()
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
  const listTitle = list ? panelWord(list.title) : ""
  return (
    <dialog ref={dialog} className="ktv-full" aria-label={title} data-kb="kybernos-adaptive-ui-full" onCancel={(e) => { e.preventDefault(); close() }}>
      <header>
        <h3>{title}</h3>
        <button type="button" onClick={close}>{wt("Fermer", "Close")}</button>
      </header>
      <div className="ktv-page">
        {badge}
        {ready && data.metrics.length > 0 && <dl className="ktv-kpis">{data.metrics.map((m, i) => <div key={i}><dd>{shown(m.field, m.value, locale)}</dd><dt>{panelWord(m.label)}</dt></div>)}</dl>}
        {list && (
          <section>
            {listTitle !== title && <h4>{listTitle}</h4>}
            <div className="ktv-find">
              <input type="search" value={find} onChange={(e) => search(e.target.value)} placeholder={wt("Chercher", "Search")} aria-label={wt("Chercher dans la liste", "Search the list")} />
              {steps.length > 1 && (
                <div className="kf-looks" role="group" aria-label={wt("Étape", "Step")}>
                  {[null, ...steps].map((o) => <button type="button" key={o?.key ?? ""} aria-pressed={step === (o?.key ?? null)} onClick={() => pick(o?.key ?? null)}>{o ? `${panelWord(o.label)} ${rows.filter((r) => r.row[by.key] === o.key).length}` : `${wt("Tout", "All")} ${list.total}`}</button>)}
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
            {seen.length === 0 && <p className="ktv-hint">{rows.length ? wt("Aucune ligne ne correspond.", "No matching rows.") : wt("Rien en ce moment.", "Nothing right now.")}</p>}
            {list.total > rows.length && <p className="ktv-hint">{wt(`${rows.length} sur ${list.total}.`, `${rows.length} of ${list.total}.`)}</p>}
          </section>
        )}
        {chart && (
          <section>
            <h4>{panelWord(chart.title)}</h4>
            <Plot points={chart.points} line={!!chart.every} text={amount} />
            <Rows head={[panelWord(chart.label), panelWord(chart.field?.label) || wt("Nombre", "Number")]} numeric={[false, true]} rows={chart.points.map((p) => [panelWord(p.name ?? p.label), amount(p.value)])} />
          </section>
        )}
        {!ready && <p role="status">{data ? wt("Je ne trouve rien à lire dans tes Tables.", "I find nothing to read in your Tables.") : wt("Lecture…", "Loading…")}</p>}
      </div>
      {bar}
    </dialog>
  )
}

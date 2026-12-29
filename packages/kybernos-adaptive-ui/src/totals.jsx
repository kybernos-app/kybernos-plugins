import React from "react"
import { tables } from "./counter.jsx"
import { watchTotals, metrics, project } from "./totals.js"
import { wt, panelLocale } from "./panel-lang.js"
import css from "./counter.css"
export function Totals() {
  const [open, show] = React.useState(false),
    [seconds, every] = React.useState(60),
    [result, set] = React.useState(),
    [db, choose] = React.useState(""),
    [keys, pick] = React.useState([]),
    [running, start] = React.useState(false)
  const watcher = React.useRef(null)
  React.useEffect(() => {
    if (!open) return
    set(undefined)
    if (!running) {
      const c = new AbortController()
      tables(c.signal).then(
        (data) => {
          if (!c.signal.aborted) set({ list: data })
        },
        () => {
          if (!c.signal.aborted) set(null)
        },
      )
      return () => c.abort()
    }
    const handle = watchTotals({
      seconds,
      read: async (signal) => project(await tables(signal), db, keys),
      publish: set,
    })
    watcher.current = handle
    return () => {
      handle.stop()
      watcher.current = null
    }
  }, [open, running, seconds, db])
  const eligible = result?.list?.filter((t) => Object.hasOwn(metrics, t.key)) || []
  const databases = new Map(eligible.map((t) => [t.db, t.label.split(" · ")[0]]))
  const max = Math.max(1, ...(result?.data || []).map((r) => r[1]))
  return (
    <div className="kct kc-totals">
      <style>{css}</style>
      <div className="kc-switch">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            start(false)
            set(undefined)
            choose("")
            pick([])
            show(!open)
          }}
        >
          {open ? wt("Fermer le suivi", "Close tracking") : wt("Suivre mes indicateurs", "Track my metrics")}
        </button>
      </div>
      {open && (
        <>
          <small>
            {wt(
              "Nombre de lignes des tables locales · sans IA ni ouverture des fiches. Le suivi s’arrête à la fermeture et se suspend en arrière-plan.",
              "Row counts of local tables · no AI and no records opened. Tracking stops when you close it and pauses in the background.",
            )}
          </small>
          {!running &&
            result?.list &&
            (databases.size ? (
              <>
                <select
                  aria-label={wt("Base à suivre", "Database to track")}
                  value={db}
                  onChange={(e) => {
                    pick([])
                    choose(e.target.value)
                  }}
                >
                  <option value="">{wt("Choisir une base", "Choose a database")}</option>
                  {Array.from(databases, ([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                {db &&
                  Object.entries(metrics)
                    .filter(([k]) => eligible.some((t) => t.db === db && t.key === k))
                    .map(([k, label]) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={keys.includes(k)}
                          onChange={(e) =>
                            pick(e.target.checked ? [...keys, k] : keys.filter((v) => v !== k))
                          }
                        />{" "}
                        {label}
                      </label>
                    ))}
                <div className="kc-switch">
                  <button
                    type="button"
                    disabled={!keys.length}
                    onClick={() => {
                      set(undefined)
                      start(true)
                    }}
                  >
                    {wt("Démarrer le suivi", "Start tracking")}
                  </button>
                </div>
              </>
            ) : (
              <small>{wt("Aucune table métier compatible.", "No compatible business table.")}</small>
            ))}
          {result === undefined && <small>{wt("Lecture en attente…", "Loading…")}</small>}
          {result === null && <small role="alert">{wt("Source indisponible. Aucun chiffre affiché.", "Source unavailable. No figures shown.")}</small>}
          {running && (
            <>
              {result?.data && (
                <div role="status">
                  {result.data.map(([label, count]) => (
                    <div key={label} className="kct-value">
                      <span>{label}</span>
                      <strong>{count.toLocaleString(panelLocale())}</strong>
                      <meter aria-label={label} min={0} max={max} value={count} />
                    </div>
                  ))}
                  <small>
                    {wt("Lu le ", "Read ")}
                    {new Date(result.at).toLocaleString(panelLocale(), { timeZone: "Europe/Paris" })} · Paris
                  </small>
                </div>
              )}
              <select
                aria-label={wt("Intervalle de suivi", "Tracking interval")}
                value={seconds}
                onChange={(e) => every(Number(e.target.value))}
              >
                {[30, 60, 300].map((s) => (
                  <option key={s} value={s}>
                    {s === 30 ? wt("30 secondes", "30 seconds") : `${s / 60} min`}
                  </option>
                ))}
              </select>
              <div className="kc-switch">
                <button type="button" onClick={() => watcher.current?.refresh()}>
                  {wt("Relire", "Refresh")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    set(undefined)
                    pick([])
                    choose("")
                    start(false)
                  }}
                >
                  {wt("Arrêter", "Stop")}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

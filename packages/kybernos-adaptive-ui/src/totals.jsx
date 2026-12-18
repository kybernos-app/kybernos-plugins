import React from "react"
import { tables } from "./counter.jsx"
import { watchTotals, metrics, project } from "./totals.js"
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
          {open ? "Fermer le suivi" : "Suivre mes indicateurs"}
        </button>
      </div>
      {open && (
        <>
          <small>
            Nombre de lignes des tables locales · sans IA ni ouverture des fiches. Le suivi s’arrête à la
            fermeture et se suspend en arrière-plan.
          </small>
          {!running &&
            result?.list &&
            (databases.size ? (
              <>
                <select
                  aria-label="Base à suivre"
                  value={db}
                  onChange={(e) => {
                    pick([])
                    choose(e.target.value)
                  }}
                >
                  <option value="">Choisir une base</option>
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
                    Démarrer le suivi
                  </button>
                </div>
              </>
            ) : (
              <small>Aucune table métier compatible.</small>
            ))}
          {result === undefined && <small>Lecture en attente…</small>}
          {result === null && <small role="alert">Source indisponible. Aucun chiffre affiché.</small>}
          {running && (
            <>
              {result?.data && (
                <div role="status">
                  {result.data.map(([label, count]) => (
                    <div key={label} className="kct-value">
                      <span>{label}</span>
                      <strong>{count.toLocaleString("fr-FR")}</strong>
                      <meter aria-label={label} min={0} max={max} value={count} />
                    </div>
                  ))}
                  <small>
                    Lu le {new Date(result.at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · Paris
                  </small>
                </div>
              )}
              <select
                aria-label="Intervalle de suivi"
                value={seconds}
                onChange={(e) => every(Number(e.target.value))}
              >
                {[30, 60, 300].map((s) => (
                  <option key={s} value={s}>
                    {s === 30 ? "30 secondes" : `${s / 60} min`}
                  </option>
                ))}
              </select>
              <div className="kc-switch">
                <button type="button" onClick={() => watcher.current?.refresh()}>
                  Relire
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
                  Arrêter
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

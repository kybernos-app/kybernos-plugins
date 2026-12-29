import React from "react"
import { monitor } from "./feed.js"
import css from "./counter.css"
import { Provenance, useNow } from "./provenance.jsx"
import { counterProvenance } from "./provenance.js"
import { wt, panelLocale } from "./panel-lang.js"

// Fixed same-origin metadata endpoint. Never accept URLs, fields or bindings from chat.
export async function tables(signal) {
  const response = await fetch("/kybernos-db/state", {
    method: "GET",
    mode: "same-origin",
    credentials: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (!response.ok) throw Error()
  const state = await response.json()
  if (state.ok !== true || !Array.isArray(state.dbs)) throw Error()
  return state.dbs
    .flatMap((d) =>
      d.objects.map((o) => ({ db: d.id, key: o.key, label: `${d.name} · ${o.label}`, count: o.count })),
    )
    .filter(
      (t) =>
        typeof t.db === "string" &&
        t.db &&
        typeof t.key === "string" &&
        t.key &&
        Number.isSafeInteger(t.count) &&
        t.count >= 0,
    )
}
function Count({ source }) {
  const [data, set] = React.useState(undefined),
    [auto, toggle] = React.useState(true),
    [stream, online] = React.useState(false),
    [every, interval] = React.useState(60)
  const feed = React.useRef(null)
  React.useEffect(() => {
    online(false)
    const instance = monitor(
      {
        every,
        read: async (signal) => {
          const matches = (await tables(signal)).filter(
            (x) => x.db === source.db && x.key === source.key && x.label === source.label,
          )
          if (matches.length !== 1) throw Error()
          return matches[0].count
        },
        manual: !auto,
        subscribe: !auto
          ? undefined
          : (refresh) => {
              let events
              try {
                events = new EventSource("/kybernos-db/stream?" + new URLSearchParams({ db: source.db }))
                events.addEventListener("hello", () => {
                  online(true)
                  refresh()
                })
                events.addEventListener("change", refresh)
                events.onerror = () => online(false)
              } catch {
                online(false)
              }
              return () => events?.close()
            },
      },
      set,
    )
    feed.current = instance
    return () => {
      instance.stop()
      feed.current = null
    }
  }, [auto, every, source])
  const now = useNow()
  return (
    <>
      <div role="status" className="kct-value">
        {data === undefined ? (
          wt("Lecture…", "Loading…")
        ) : data === null ? (
          wt("Source indisponible. Actualise ou choisis une autre table.", "Source unavailable. Refresh or choose another table.")
        ) : (
          <>
            <strong>{data.count.toLocaleString(panelLocale())}</strong> {wt(data.count > 1 ? "lignes" : "ligne", data.count === 1 ? "row" : "rows")}
            <small>
              {wt("Lu le ", "Read ")}
              {new Date(data.at).toLocaleString(panelLocale(), {
                dateStyle: "short",
                timeStyle: "medium",
                timeZone: "Europe/Paris",
              })}{" "}
              · Paris
            </small>
          </>
        )}
      </div>
      <Provenance badge={counterProvenance({ data, auto, every }, now, panelLocale())} />
      <small>
        {!auto
          ? wt("Vérification arrêtée", "Checks paused")
          : stream
            ? wt("À chaque changement de la base + vérification périodique", "On every database change + periodic check")
            : wt("Vérification périodique", "Periodic check")}
      </small>
      <select
        aria-label={wt("Fréquence de vérification", "Check frequency")}
        disabled={!auto}
        value={every}
        onChange={(e) => interval(Number(e.target.value))}
      >
        {[30, 60, 300, 900].map((n) => (
          <option key={n} value={n}>
            {n < 60 ? wt("30 secondes", "30 seconds") : n / 60 + " min"}
          </option>
        ))}
      </select>
      <div className="kc-switch">
        <button type="button" onClick={() => feed.current?.refresh()}>
          {wt("Actualiser", "Refresh")}
        </button>
        <button type="button" onClick={() => toggle(!auto)}>
          {auto ? "Pause" : wt("Reprendre", "Resume")}
        </button>
      </div>
    </>
  )
}
export function TableCounter() {
  const [open, show] = React.useState(false),
    [list, load] = React.useState(null),
    [index, choose] = React.useState("")
  React.useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    tables(ac.signal).then(
      (result) => {
        if (!ac.signal.aborted) load(result)
      },
      () => {
        if (!ac.signal.aborted) load(false)
      },
    )
    return () => ac.abort()
  }, [open])
  return (
    <div className="kct">
      <style>{css}</style>
      <div className="kc-switch">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            choose("")
            load(null)
            show(!open)
          }}
        >
          {open ? wt("Fermer le compteur", "Close counter") : wt("Suivre une table", "Track a table")}
        </button>
      </div>
      {open && (
        <>
          <small>{wt("Kybernos Tables · lecture seule, sans ouvrir les fiches.", "Kybernos Tables · read-only, without opening records.")}</small>
          {list === null ? (
            wt("Chargement…", "Loading…")
          ) : list === false ? (
            wt("Tables indisponibles dans ce profil.", "Tables unavailable in this profile.")
          ) : !list.length ? (
            wt("Aucune table active.", "No active table.")
          ) : (
            <>
              <select aria-label={wt("Table à suivre", "Table to track")} value={index} onChange={(e) => choose(e.target.value)}>
                <option value="">{wt("Choisir une table…", "Choose a table…")}</option>
                {list.map((s, i) => (
                  <option key={i} value={i}>
                    {s.label}
                  </option>
                ))}
              </select>
              {index !== "" && <Count key={index} source={list[index]} />}
            </>
          )}
        </>
      )}
    </div>
  )
}

import React from "react"
import { monitor } from "./feed.js"
import css from "./counter.css"
import { Provenance, useNow } from "./provenance.jsx"
import { counterProvenance } from "./provenance.js"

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
          "Lecture…"
        ) : data === null ? (
          "Source indisponible. Actualise ou choisis une autre table."
        ) : (
          <>
            <strong>{data.count.toLocaleString("fr-FR")}</strong> ligne{data.count > 1 ? "s" : ""}
            <small>
              Lu le{" "}
              {new Date(data.at).toLocaleString("fr-FR", {
                dateStyle: "short",
                timeStyle: "medium",
                timeZone: "Europe/Paris",
              })}{" "}
              · Paris
            </small>
          </>
        )}
      </div>
      <Provenance badge={counterProvenance({ data, auto, every }, now)} />
      <small>
        {!auto
          ? "Vérification arrêtée"
          : stream
            ? "À chaque changement de la base + vérification périodique"
            : "Vérification périodique"}
      </small>
      <select
        aria-label="Fréquence de vérification"
        disabled={!auto}
        value={every}
        onChange={(e) => interval(Number(e.target.value))}
      >
        {[30, 60, 300, 900].map((n) => (
          <option key={n} value={n}>
            {n < 60 ? "30 secondes" : n / 60 + " min"}
          </option>
        ))}
      </select>
      <div className="kc-switch">
        <button type="button" onClick={() => feed.current?.refresh()}>
          Actualiser
        </button>
        <button type="button" onClick={() => toggle(!auto)}>
          {auto ? "Pause" : "Reprendre"}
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
          {open ? "Fermer le compteur" : "Suivre une table"}
        </button>
      </div>
      {open && (
        <>
          <small>Kybernos Tables · lecture seule, sans ouvrir les fiches.</small>
          {list === null ? (
            "Chargement…"
          ) : list === false ? (
            "Tables indisponibles dans ce profil."
          ) : !list.length ? (
            "Aucune table active."
          ) : (
            <>
              <select aria-label="Table à suivre" value={index} onChange={(e) => choose(e.target.value)}>
                <option value="">Choisir une table…</option>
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

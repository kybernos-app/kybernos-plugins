import React from "react"
import { monitor, projectCount } from "./feed.js"
import { widgets } from "./widgets.jsx"
import style from "./view.css"
import css from "./widgets.css"
const binding = { id: "simulation", db: "demo", object: "deals" }
function createSandbox() {
  let count = 12,
    revision = 0
  const listeners = new Set()
  function add() {
    count++
    revision++
    for (const f of listeners) f()
  }
  return {
    read: () =>
      projectCount(
        binding,
        { ok: true, links: [{ ...binding, lastOk: true }] },
        { dbs: [{ id: "demo", objects: [{ key: "deals", count }] }] },
      ),
    subscribe(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    add,
    version: () => revision,
    confirm(base) {
      if (base !== revision) return false
      add()
      return true
    },
  }
}
export function Demo() {
  const [source] = React.useState(createSandbox),
    [data, set] = React.useState(null),
    [auto, toggle] = React.useState(true),
    [draft, review] = React.useState(null),
    [notice, say] = React.useState("")
  React.useEffect(() => {
    if (!auto) return
    const feed = monitor(source, set)
    return feed.stop
  }, [auto, source])
  return (
    <section className="kc kdemo">
      <style>{style + css}</style>
      <div className="kc-head">
        <span>Flux indépendant · simulation sans HubSpot</span>
      </div>
      {data ? (
        <widgets.Metric node={{ label: "Opportunités fictives", value: data.count, unit: "count" }} />
      ) : (
        <p>En attente de la source</p>
      )}
      <p>
        {auto ? "Actualisation automatique" : "En pause"}
        {data &&
          " · " +
            new Date(data.at).toLocaleString("fr-FR", {
              dateStyle: "short",
              timeStyle: "medium",
              timeZone: "Europe/Paris",
            }) +
            " Paris"}
      </p>
      <div className="kc-switch">
        <button type="button" onClick={source.add}>
          Simuler une arrivée
        </button>
        <button type="button" onClick={() => toggle(!auto)}>
          {auto ? "Pause" : "Reprendre"}
        </button>
        <button type="button" onClick={() => set({ count: source.read(), at: Date.now() })}>
          Actualiser
        </button>
      </div>
      <div className="kc-controls">
        {draft === null ? (
          <button
            type="button"
            onClick={() => {
              review(source.version())
              say("")
            }}
          >
            Préparer un ajout
          </button>
        ) : (
          <>
            <p>Ajouter une opportunité fictive à la simulation ?</p>
            <button
              type="button"
              onClick={() => {
                say(
                  source.confirm(draft)
                    ? "Ajout simulé. Aucun envoi."
                    : "Conflit : la source a changé. Aucun ajout.",
                )
                review(null)
              }}
            >
              Confirmer la simulation
            </button>
            <button type="button" onClick={() => review(null)}>
              Annuler
            </button>
          </>
        )}
      </div>
      <div role="status">{notice}</div>
    </section>
  )
}

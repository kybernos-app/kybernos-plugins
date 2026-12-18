import React from "react"
import { useShared } from "./shared.js"
import { interpret } from "./intent.js"
import { Linked } from "./linked.jsx"
import css from "./explore.css"
const labels = { metrics: "Chiffres", bars: "Barres", trend: "Courbe", table: "Tableau" }
function restore(key, dims) {
  try {
    const x = JSON.parse(localStorage.getItem(key))
    if (
      x &&
      dims.includes(x.group) &&
      dims.includes(x.series) &&
      x.group !== x.series &&
      Array.isArray(x.views) &&
      x.views.length &&
      x.views.length <= 4 &&
      new Set(x.views).size === x.views.length &&
      x.views.every((v) => typeof v === "string" && Object.hasOwn(labels, v))
    )
      return { views: x.views, group: x.group, series: x.series }
  } catch {}
  return null
}
export function Explore({ node, scope, formStore, versionKey, readonly }) {
  const { columns, rows, measure } = node,
    dims = columns.map((_, i) => i).filter((i) => i !== measure)
  const key = "kc12:" + JSON.stringify([scope, versionKey, columns.length, measure])
  const base = { group: node.group, series: node.series, views: node.views, filters: node.filters ?? [] }
  const [text, write] = React.useState("")
  const seed = React.useMemo(() => {
    const saved = !readonly && restore(key, dims)
    return {
      past: [],
      future: [],
      now: { ...base, ...saved },
      saved: !!saved,
      note: saved ? "Disposition restaurée." : "",
    }
  }, [key, readonly, JSON.stringify(node)])
  const [h, set] = useShared(formStore, JSON.stringify([key, readonly, node]), seed)
  const { now, past, future } = h,
    filtered = rows.filter((row) => now.filters.every(([i, v]) => row[i] === v))
  const say = (note) => set({ ...h, note })
  function update(next, note = "") {
    if (readonly) return
    if (JSON.stringify(next) === JSON.stringify(now)) return say("Cette vue est déjà affichée.")
    set({ ...h, past: [...past.slice(-29), now], now: next, future: [], note })
  }
  function history(action) {
    if (action === "reset") return update(base, "Vue initiale rétablie.")
    const back = action === "undo",
      from = back ? past : future,
      to = back ? future : past
    if (!from.length) return say("Aucun changement disponible.")
    set({
      ...h,
      now: from.at(-1),
      [back ? "past" : "future"]: from.slice(0, -1),
      [back ? "future" : "past"]: [...to, now],
      note: back ? "Modification annulée." : "Modification rétablie.",
    })
  }
  function filter(i, v) {
    const filters = now.filters.filter(([j]) => i !== j)
    if (v && !now.filters.some(([j, s]) => i === j && v === s)) filters.push([i, v])
    update({ ...now, filters })
  }
  function ask(s) {
    const result = interpret(s, node, now)
    if (result.error) return say(result.error)
    write("")
    if (result.next) update(result.next, result.message)
    else history(result.action)
  }
  function save(remove) {
    try {
      const { group, series, views } = now
      if (remove) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify({ group, series, views }))
      set({
        ...h,
        saved: !remove,
        note: remove
          ? "Préférence supprimée."
          : "Disposition mémorisée dans ce navigateur pour cette version, sans les données ni les filtres.",
      })
    } catch {
      say("Stockage local indisponible.")
    }
  }
  const target = rows[0][now.group],
    offers = [
      `Garde seulement ${target}`,
      `Regroupe par ${columns[dims.find((i) => i !== now.group && i !== now.series) ?? now.series].toLowerCase()}`,
      now.views.includes("table") ? "Masque le tableau" : "Affiche le tableau",
    ]
  return (
    <section className="ke">
      <style>{css}</style>
      <div className="ke-top">
        <h2>{node.title}</h2>
        {!readonly && (
          <div className="ke-tools">
            <button
              type="button"
              aria-label="Annuler"
              title="Annuler"
              disabled={!past.length}
              onClick={() => history("undo")}
            >
              ↶
            </button>
            <button
              type="button"
              aria-label="Rétablir"
              title="Rétablir"
              disabled={!future.length}
              onClick={() => history("redo")}
            >
              ↷
            </button>
            <button type="button" onClick={() => save(false)}>
              Mémoriser
            </button>
            {h.saved && (
              <button type="button" onClick={() => save(true)}>
                Oublier
              </button>
            )}
          </div>
        )}
      </div>
      {!readonly && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              e.stopPropagation()
              ask(text)
            }}
          >
            <input
              aria-label="Modifier la vue"
              autoComplete="off"
              maxLength={180}
            placeholder="Ex. : masque la courbe"
            lang="fr"
              value={text}
              onChange={(e) => write(e.target.value)}
            />
            <button type="submit" disabled={!text.trim()}>
              Appliquer
            </button>
          </form>
          <div className="ke-offers">
            {offers.map((s) => (
              <button type="button" key={s} onClick={() => ask(s)}>
                {s}
              </button>
            ))}
          </div>
          <div role="status">{h.note}</div>
          <div className="ke-filters">
            {dims.map((i) => (
              <label key={i}>
                {columns[i]}
                <select
                  aria-label={columns[i]}
                  value={now.filters.find(([j]) => j === i)?.[1] ?? ""}
                  onChange={(e) => filter(i, e.target.value)}
                >
                  <option value="">Tout</option>
                  {Array.from(new Set(rows.map((r) => r[i]))).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            {now.filters.length > 0 && (
              <button type="button" onClick={() => update({ ...now, filters: [] })}>
                Effacer les filtres
              </button>
            )}
            <details>
              <summary>Affichage</summary>
              <div>
                {Object.entries(labels).map(([v, label]) => (
                  <label key={v}>
                    <input
                      type="checkbox"
                      checked={now.views.includes(v)}
                      disabled={now.views.length === 1 && now.views[0] === v}
                      onChange={(e) =>
                        update({
                          ...now,
                          views: e.target.checked ? [...now.views, v] : now.views.filter((x) => x !== v),
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
                <button type="button" onClick={() => history("reset")}>
                  Vue initiale
                </button>
              </div>
            </details>
          </div>
        </>
      )}
      {readonly &&
        now.filters.map(([i, v]) => (
          <span key={i}>
            {columns[i]} : {v} ·{" "}
          </span>
        ))}
      <div inert={readonly ? true : undefined}>
        {filtered.length ? (
          <Linked node={node} state={now} rows={filtered} onFilter={filter} />
        ) : (
          <p>Aucune ligne pour cette combinaison. Retire un filtre.</p>
        )}
      </div>
    </section>
  )
}

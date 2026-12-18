import React from "react"
import { Kanban } from "./kanban.jsx"
import css from "./records.css"

const origin = "http://127.0.0.1:31611"
const validId = (id) => typeof id === "string" && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)
const options = [
  { key: "new", label: "À qualifier" },
  { key: "sent", label: "Devis envoyé" },
  { key: "won", label: "Gagné" },
]
const fields = [
  { key: "name", type: "text", label: "Titre", required: true, protection: "normal" },
  { key: "stage", type: "choice", label: "Étape", required: true, protection: "normal", options },
]
const title = "Opportunités fictives"
const date = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  dateStyle: "short",
  timeStyle: "medium",
})

// Match every schema key, independently of JSON property order. No relation or file fields.
function exact(value, expected) {
  if (value === expected) return true
  if (!value || !expected || typeof value !== "object" || typeof expected !== "object") return false
  return (
    Array.isArray(value) === Array.isArray(expected) &&
    Object.keys(value).length === Object.keys(expected).length &&
    Object.keys(expected).every((key) => Object.hasOwn(value, key) && exact(value[key], expected[key]))
  )
}

async function request(path, signal, update) {
  if (location.origin !== origin || signal.aborted) throw Error()
  const response = await fetch(origin + "/kybernos-db/" + path, {
    method: update ? "POST" : "GET",
    ...(update && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(update) }),
    mode: "same-origin",
    credentials: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal,
  })
  if (!response.ok) throw Error()
  const data = await response.json()
  if (data.ok !== true || Object.hasOwn(data, "links")) throw Error()
  return data
}

async function readDemo(signal, previous) {
  const state = await request("state", signal)
  const db = state.dbs[0],
    count = db.objects[0].count
  if (
    !Array.isArray(state.dbs) ||
    state.dbs.length !== 1 ||
    !exact(state.archived, []) ||
    !exact(state.unreadable, []) ||
    db.name !== "Atelier isolé" ||
    db.template !== null ||
    !exact(db.templates, []) ||
    !exact(db.modules, []) ||
    !exact(db.archivedObjects, []) ||
    db.published ||
    Object.hasOwn(db, "links") ||
    !validId(db.id) ||
    (previous && previous !== db.id) ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 6 ||
    typeof db.fingerprint !== "string" ||
    !db.fingerprint ||
    !exact(db.objects, [{ key: "deal", label: title, title: "name", fields, count, views: [], stamps: {} }])
  )
    throw Error()

  const data = await request(`records?db=${db.id}&object=deal&limit=6`, signal)
  if (
    data.object !== "deal" ||
    data.fingerprint !== db.fingerprint ||
    data.truncated !== false ||
    data.total !== count ||
    data.matched !== count ||
    !Array.isArray(data.records) ||
    data.records.length !== count
  )
    throw Error()
  const names = new Set(),
    ids = new Set()
  const cards = data.records.map((row) => {
    const { name, stage } = row.values
    const option = options.find((item) => item.key === stage)
    if (
      !validId(row.id) ||
      ids.has(row.id) ||
      !Number.isSafeInteger(row.rev) ||
      row.rev < 1 ||
      row.deleted !== null ||
      row.created.by !== "agent" ||
      Object.hasOwn(row, "links") ||
      !exact(row.values, { name, stage }) ||
      !option ||
      typeof name !== "string" ||
      !/^Exemple [1-6]$/.test(name) ||
      names.has(name)
    )
      throw Error()
    ids.add(row.id)
    names.add(name)
    return [name, "Atelier isolé", option.label]
  })
  const rows = data.records.sort((a, b) => a.values.name.localeCompare(b.values.name))
  return {
    id: db.id,
    rows,
    fingerprint: db.fingerprint,
    at: Date.now(),
    node: { title, columns: options.map((o) => o.label), cards },
  }
}

// The Tables API has no compare-and-swap. Serialize cooperating tabs and reject stale
// snapshots under the lock. Other clients can still race; never claim atomicity.
async function commit(signal, before, row, stage) {
  if (!before.rows.includes(row) || !options.some((o) => o.key === stage) || row.values.stage === stage)
    throw Error()
  return navigator.locks.request(`kcr:${before.id}`, { ifAvailable: true }, async (lock) => {
    if (!lock) return { message: "Une modification est déjà en cours. Actualise le Kanban." }
    const current = await readDemo(signal, before.id)
    if (current.fingerprint !== before.fingerprint || !exact(current.rows, before.rows))
      return { next: current, message: "Conflit : la table a changé. Rien n’a été envoyé." }
    const answer = await request("write", signal, {
      db: current.id,
      object: "deal",
      op: "update",
      id: row.id,
      values: { stage },
    })
    const next = await readDemo(signal, before.id)
    const saved = next.rows.find((item) => item.id === row.id)
    if (
      answer.applied !== true ||
      !saved ||
      !exact(answer.record, saved) ||
      saved.rev !== row.rev + 1 ||
      saved.values.name !== row.values.name ||
      saved.values.stage !== stage
    )
      throw Error()
    return { next, message: `${row.values.name} : étape enregistrée et vérifiée.` }
  })
}

function Preview({ close }) {
  const [store] = React.useState(() => ({ values: new Map(), listeners: new Set() }))
  const [data, show] = React.useState(null),
    [busy, loading] = React.useState(true)
  const [selected, select] = React.useState("")
  const [draft, setDraft] = React.useState(null)
  const [message, notify] = React.useState("")
  const actions = React.useRef(null)
  React.useEffect(() => {
    const controller = new AbortController()
    let timer,
      id,
      pending = false
    async function read(change) {
      if (pending || controller.signal.aborted) return
      clearTimeout(timer)
      pending = true
      loading(true)
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
        const { next, message } = change
          ? await commit(signal, change.before, change.row, change.stage)
          : { next: await readDemo(signal, id), message: "" }
        if (controller.signal.aborted) return
        notify(message)
        show(next ?? null)
        if (next) {
          id = next.id
          timer = setTimeout(read, 30000)
        }
      } catch {
        if (!controller.signal.aborted) {
          show(null) // Fail closed; only a manual refresh may restart polling.
          notify(
            change
              ? "Modification non vérifiée. Actualise le Kanban avant toute nouvelle tentative."
              : "Table de démonstration indisponible. Vérifie l’atelier isolé puis actualise.",
          )
        }
      } finally {
        pending = false
        if (!controller.signal.aborted) {
          setDraft(null)
          loading(false)
        }
      }
    }
    actions.current = {
      read,
      prepare(change) {
        if (pending) return
        clearTimeout(timer)
        notify("")
        setDraft(change)
        if (!change) timer = setTimeout(read, 30000)
      },
    }
    read()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [])
  const row = data?.rows.find((r) => r.id === selected) ?? data?.rows[0]
  const label = (key) => options.find((o) => o.key === key)?.label
  return (
    <>
      <div className="kcr-actions">
        <button type="button" disabled={busy || !!draft} onClick={() => actions.current.read()}>
          Actualiser le Kanban
        </button>
        <button type="button" disabled={busy && !!draft} onClick={close}>
          Fermer l’aperçu
        </button>
      </div>
      <small role="status">
        {busy ? (draft ? "Vérification et enregistrement…" : "Lecture de la table…") : message}
        {!busy &&
          data &&
          ` Lu le ${date.format(data.at)} (Paris) · ${draft ? "actualisation en pause" : "toutes les 30 s"}`}
      </small>
      {row &&
        (navigator.locks ? (
          <div className="kcr-editor">
            <div className="kcr-actions">
              <label>
                Fiche
                <select
                  aria-label="Fiche"
                  disabled={busy || !!draft}
                  value={row.id}
                  onChange={(e) => select(e.target.value)}
                >
                  {data.rows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.values.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nouvelle étape
                <select
                  aria-label="Nouvelle étape"
                  disabled={busy || !!draft}
                  value={draft?.stage ?? ""}
                  onChange={(e) => actions.current.prepare({ before: data, row, stage: e.target.value })}
                >
                  <option value="" disabled>
                    Choisir…
                  </option>
                  {options.map((o) => (
                    <option key={o.key} value={o.key} disabled={o.key === row.values.stage}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {draft && (
              <div className="kcr-change">
                <b>{row.values.name}</b>
                <span>Avant : {label(row.values.stage)}</span>
                <span>Après : {label(draft.stage)}</span>
                <div className="kcr-actions">
                  <button type="button" disabled={busy} onClick={() => actions.current.prepare(null)}>
                    Annuler
                  </button>
                  <button type="button" disabled={busy} onClick={() => actions.current.read(draft)}>
                    Confirmer
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <small>Lecture seule : verrouillage indisponible.</small>
        ))}
      {data && (
        <Kanban
          key={JSON.stringify(data.node.cards)}
          node={data.node}
          formStore={store}
          versionKey="demo"
          hint="Fiches en consultation · données fictives"
          readonly={true}
        />
      )}
    </>
  )
}

export function Records() {
  const [open, toggle] = React.useState(false)
  if (location.origin !== origin) return null
  return (
    <section className="kcr kc-biz" aria-label="Atelier isolé">
      <style>{css}</style>
      {open ? (
        <Preview close={() => toggle(false)} />
      ) : (
        <>
          <button type="button" onClick={() => toggle(true)}>
            Voir le Kanban de la table
          </button>
          <small>
            Atelier isolé · données fictives. Changement d’étape sur confirmation. Actualisation toutes les 30
            s jusqu’à fermeture.
          </small>
        </>
      )}
    </section>
  )
}

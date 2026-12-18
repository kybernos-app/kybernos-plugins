import {arrange,lenses} from './compose.js'
import React from "react"
import boardStyle from "./board.css"
import {
  boardStatus,
  composeBoard,
  digestKey,
  dropItem,
  itemIds,
  loadSaved,
  mergeState,
  mergeStateWithIds,
  moveItem,
  resetState,
  sameState,
  saveState,
  setColumns,
  setGroupBy,
  showAll,
  toggleFocus,
  toggleHidden,
} from "./board.js"

function localStore() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null
  } catch {
    return null
  }
}

function readInitial(items) {
  const store = localStore()
  const fallback = mergeState(null, items)
  try {
    const saved = loadSaved(store, items)
    if (!saved) return { draft: fallback, base: fallback, saved: false, error: "" }
    return { draft: saved, base: saved, saved: true, error: "" }
  } catch (failure) {
    return {
      draft: fallback,
      base: fallback,
      saved: false,
      error: failure?.message || "Lecture de la disposition impossible.",
    }
  }
}

// Board renders the composed shelf items. render(item) returns the parent's
// existing tile (title, time, Card and its delete action); Board adds only
// layout controls and never receives card values or raw scope keys in its state.
export function Board({ items = [], render }) {
  const list = Array.isArray(items) ? items : []
  const hasItems = list.length > 0
  const ids = itemIds(list)
  const idsKey = ids.join(",")
  const [boot] = React.useState(() => readInitial(list))
  const [draft, setDraft] = React.useState(boot.draft)
  const [base, setBase] = React.useState(boot.base)
  const [savedExists, setSavedExists] = React.useState(boot.saved)
  const [error, setError] = React.useState(boot.error)
  const [confirmReset, setConfirmReset] = React.useState(false)
  const [dragging, setDragging] = React.useState(null)
  const [over, setOver] = React.useState(null)
  const [width, setWidth] = React.useState(0)
  const rootRef = React.useRef(null)

  React.useEffect(() => {
    if (!ids.length) return
    setDraft((previous) => mergeStateWithIds(previous, ids))
    setBase((previous) => mergeStateWithIds(previous, ids))
  }, [idsKey])

  React.useLayoutEffect(() => {
    if (!hasItems) return
    const node = rootRef.current
    if (!node) return
    const measure = () => {
      const rect = node.getBoundingClientRect ? node.getBoundingClientRect() : null
      const next = Math.round((rect && rect.width) || node.clientWidth || 0)
      setWidth((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure)
      observer.observe(node)
      return () => observer.disconnect()
    }
    if (typeof window !== "undefined") {
      window.addEventListener("resize", measure)
      return () => window.removeEventListener("resize", measure)
    }
  }, [hasItems])

  if (!hasItems) return null

  const entries = []
  const seen = new Set()
  for (const item of list) {
    if (!item || typeof item.key !== "string") continue
    const id = digestKey(item.key)
    if (seen.has(id)) continue
    seen.add(id)
    entries.push({ id, item })
  }
  const pinById = new Map(entries.map((entry) => [entry.id, entry.item]))
  const layout = composeBoard(list, draft, width)
  const dirty = !sameState(draft, base)
  const status = boardStatus({ error, dirty, saved: savedExists })
  const canReset = !sameState(draft, resetState(list))
  const hiddenCount = layout.hidden.length
  const shownCount = layout.visible.length
  const safeRender = typeof render === "function" ? render : () => null

  function change(update) {
    setConfirmReset(false)
    setDraft(update)
  }

  function actionMove(id, delta, scopeIds) {
    change((state) => ({ ...state, order: moveItem(state.order, scopeIds, id, delta) }))
  }

  function actionFocus(id) {
    change((state) => toggleFocus(state, id))
  }

  function actionHide(id) {
    change((state) => toggleHidden(state, id))
  }

  function actionShow(id) {
    change((state) => toggleHidden(state, id))
  }

  function actionShowAll() {
    change((state) => showAll(state))
  }

  function onColumns(event) {
    const value = event.target.value
    change((state) => setColumns(state, value === "auto" ? "auto" : Number(value)))
  }

  function onGroups(event) {
    const value = event.target.value
    change((state) => setGroupBy(state, value))
  }

  function startDrag(event, id) {
    setDragging(id)
    setOver(null)
    try {
      event.dataTransfer.effectAllowed = "move"
      event.dataTransfer.setData("text/plain", id)
    } catch {
      /* dataTransfer is unavailable in some contexts */
    }
  }

  function endDrag() {
    setDragging(null)
    setOver(null)
  }

  function dragOver(event, id) {
    if (!dragging || dragging === id) return
    event.preventDefault()
    try {
      event.dataTransfer.dropEffect = "move"
    } catch {
      /* ignore */
    }
    if (over !== id) setOver(id)
  }

  function dragLeave(event, id) {
    if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return
    setOver((previous) => (previous === id ? null : previous))
  }

  function dropOn(event, id, scopeIds) {
    event.preventDefault()
    let dragged = dragging
    try {
      dragged = event.dataTransfer?.getData("text/plain") || dragged
    } catch {
      /* keep the in-memory drag id */
    }
    if (dragged && dragged !== id) {
      change((state) => ({ ...state, order: dropItem(state.order, scopeIds, dragged, id) }))
    }
    setDragging(null)
    setOver(null)
  }

  function handleSave() {
    try {
      const written = saveState(localStore(), draft)
      setDraft(written)
      setBase(written)
      setSavedExists(true)
      setError("")
      setConfirmReset(false)
    } catch (failure) {
      setError(failure?.message || "Enregistrement impossible.")
    }
  }

  function applyReset() {
    setDraft(resetState(list))
    setConfirmReset(false)
  }

  function renderTile(id, scopeIds, span, focused) {
    const item = pinById.get(id)
    if (!item) return null
    const index = scopeIds.indexOf(id)
    const className = [
      "kcb-item",
      span > 1 ? "is-wide" : "",
      focused ? "is-focused" : "",
      dragging === id ? "is-dragging" : "",
      over === id ? "is-drop" : "",
    ]
      .filter(Boolean)
      .join(" ")
    return (
      <div
        key={id}
        className={className}
        data-kb-item={id}
        data-span={span}
        data-kb-focus={focused ? "true" : undefined}
        onDragOver={(event) => dragOver(event, id)}
        onDragLeave={(event) => dragLeave(event, id)}
        onDrop={(event) => dropOn(event, id, scopeIds)}
      >
        <div className="kcb-item-tools">
          <span
            className="kcb-grip"
            data-kb-grip
            draggable="true"
            onDragStart={(event) => startDrag(event, id)}
            onDragEnd={endDrag}
            title="Glisser pour réordonner"
            aria-hidden="true"
          >
            ⠿
          </span>
          <button
            type="button"
            className="kcb-btn kcb-btn-small"
            data-kb-action="earlier"
            disabled={index <= 0}
            onClick={() => actionMove(id, -1, scopeIds)}
            title="Avancer"
          >
            Avancer
          </button>
          <button
            type="button"
            className="kcb-btn kcb-btn-small"
            data-kb-action="later"
            disabled={index < 0 || index >= scopeIds.length - 1}
            onClick={() => actionMove(id, 1, scopeIds)}
            title="Reculer"
          >
            Reculer
          </button>
          <button
            type="button"
            className={"kcb-btn kcb-btn-small" + (focused ? " is-active" : "")}
            data-kb-action="focus"
            aria-pressed={focused}
            onClick={() => actionFocus(id)}
          >
            {focused ? "Quitter le focus" : "Focus"}
          </button>
          <button
            type="button"
            className="kcb-btn kcb-btn-small"
            data-kb-action="hide"
            onClick={() => actionHide(id)}
          >
            Masquer
          </button>
        </div>
        <div className="kcb-item-body">{safeRender(item)}</div>
      </div>
    )
  }

  function renderSection(section) {
    if (!section.items.length) return null
    const scopeIds = section.items.map((entry) => entry.id)
    return (
      <section className="kcb-group" data-kb-group={section.key} key={section.key}>
        {section.label ? (
          <h3 className="kcb-group-title">
            {section.label}
            <span className="kcb-group-count">{section.items.length}</span>
          </h3>
        ) : null}
        <div
          className="kcb-grid"
          data-kb-grid
          data-cols={layout.columns}
          data-auto={layout.auto ? "true" : "false"}
        >
          {section.items.map((entry) => renderTile(entry.id, scopeIds, entry.span, false))}
        </div>
      </section>
    )
  }

  return (
    <div className="kcb-board" data-kb-board ref={rootRef}>
      <style>{boardStyle}</style>
      <div className="kcb-toolbar" data-kb-toolbar role="toolbar" aria-label="Disposition des widgets">
        <label className="kcb-field">Composer
         <select aria-label="Composer selon mon besoin" value="" onChange={e=>{const order=itemIds(arrange(list,e.target.value));change(s=>({...s,order,groupBy:'none',focus:null}))}}>
         <option value="" disabled>Réorganiser…</option>
         {Object.entries(lenses).map(([k,label])=><option key={k} value={k}>{label}</option>)}
         </select></label>
        <label className="kcb-field">
          Colonnes
          <select data-kb-columns value={String(draft.columns)} onChange={onColumns} aria-label="Colonnes">
            <option value="auto">Auto</option>
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4">4</option>
          </select>
        </label>
        <label className="kcb-field">
          Groupes
          <select data-kb-groups value={draft.groupBy} onChange={onGroups} aria-label="Groupes">
            <option value="none">Aucun</option>
            <option value="variant">Par affichage</option>
          </select>
        </label>
        <span className="kcb-count" data-kb-count>
          {shownCount} affiché{shownCount > 1 ? "s" : ""} · {layout.columns} colonne
          {layout.columns > 1 ? "s" : ""}
          {hiddenCount ? ` · ${hiddenCount} masqué${hiddenCount > 1 ? "s" : ""}` : ""}
        </span>
        {layout.focus && (
          <button
            type="button"
            className="kcb-btn kcb-btn-small"
            data-kb-focus-exit
            onClick={() => actionFocus(layout.focus)}
          >
            Quitter le focus
          </button>
        )}
      </div>
      <div className="kcb-statusbar">
        <p
          className={"kcb-status is-" + status.tone}
          data-kb-status
          data-tone={status.tone}
          role="status"
          aria-live="polite"
        >
          {status.text}
        </p>
        <div className="kcb-actions">
          {confirmReset ? (
            <>
              <button
                type="button"
                className="kcb-btn kcb-btn-small"
                data-kb-reset-confirm
                onClick={applyReset}
              >
                Confirmer la réinitialisation
              </button>
              <button
                type="button"
                className="kcb-btn kcb-btn-small"
                data-kb-reset-cancel
                onClick={() => setConfirmReset(false)}
              >
                Annuler
              </button>
            </>
          ) : (
            <button
              type="button"
              className="kcb-btn kcb-btn-small"
              data-kb-reset
              disabled={!canReset}
              onClick={() => setConfirmReset(true)}
            >
              Réinitialiser
            </button>
          )}
          <button
            type="button"
            className="kcb-btn kcb-btn-small is-primary"
            data-kb-save
            disabled={!dirty && !error}
            onClick={handleSave}
            title="Enregistrer dans ce navigateur uniquement"
          >
            Enregistrer
          </button>
        </div>
      </div>
      <p className="kcb-note" data-kb-note>
        Disposition propre à ce navigateur · tes épingles sont les mêmes partout.
      </p>
      {shownCount === 0 && (
        <p className="kcb-empty" data-kb-empty>
          Tous les widgets sont masqués. Utilise « Afficher » ci-dessous ou « Tout afficher ».
        </p>
      )}
      {layout.focus && layout.visible.includes(layout.focus) && (
        <div className="kcb-focus" data-kb-focus>
          {renderTile(layout.focus, layout.visible, "all", true)}
        </div>
      )}
      {layout.sections.map(renderSection)}
      {hiddenCount > 0 && (
        <details className="kcb-hidden" data-kb-hidden>
          <summary>
            Éléments masqués ({hiddenCount})
          </summary>
          <div className="kcb-hidden-actions">
            <button
              type="button"
              className="kcb-btn kcb-btn-small"
              data-kb-show-all
              onClick={actionShowAll}
            >
              Tout afficher
            </button>
          </div>
          <div className="kcb-grid" data-kb-grid data-cols={layout.columns} data-auto="false">
            {layout.hidden.map((id) => {
              const item = pinById.get(id)
              if (!item) return null
              return (
                <div className="kcb-item is-hidden-item" key={id} data-kb-item={id}>
                  <div className="kcb-item-tools">
                    <button
                      type="button"
                      className="kcb-btn kcb-btn-small"
                      data-kb-action="show"
                      onClick={() => actionShow(id)}
                    >
                      Afficher
                    </button>
                  </div>
                  <div className="kcb-item-body">{item.title}</div>
                </div>
              )
            })}
          </div>
        </details>
      )}
    </div>
  )
}

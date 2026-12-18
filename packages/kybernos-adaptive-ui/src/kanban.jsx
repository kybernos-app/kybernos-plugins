import React from "react"
import { Details } from "./details.jsx"
import styles from "./details.css"
import { useShared } from "./shared.js"
import { useLocalBoard } from "./local-board.js"
function Face({ card }) {
  return (
    <>
      {card.image && <img draggable={false} src={card.image} alt="Photo de la fiche" />}
      <b>{card.title}</b>
      <small>{card.detail}</small>
      {card.description && <span className="km-desc">{card.description.replace(/\*\*/g, "")}</span>}
      <span className="km-tags">
        {card.priority && card.priority !== "Normale" && <span>{card.priority}</span>}
        {card.owner && <span>{card.owner}</span>}
        {card.due && <span>{card.due.split("-").reverse().join("/")}</span>}
        {!!card.checklist?.length && (
          <span>
            ✓ {card.checklist.filter((x) => x.done).length}/{card.checklist.length}
          </span>
        )}
      </span>
    </>
  )
}
function scrollEdge(el, y) {
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    if (
      parent.scrollHeight <= parent.clientHeight ||
      !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)
    )
      continue
    const rect = parent.getBoundingClientRect(),
      delta = y < Math.max(0, rect.top) + 36 ? -10 : y > Math.min(innerHeight, rect.bottom) - 36 ? 10 : 0
    if (delta) {
      const old = parent.scrollTop
      parent.scrollTop += delta
      if (parent.scrollTop !== old) return true
    }
  }
  const delta = y < 36 ? -10 : y > innerHeight - 36 ? 10 : 0
  if (delta) {
    const old = scrollY
    window.scrollBy(0, delta)
    return scrollY !== old
  }
  return false
}
export function Kanban({ node, formStore, versionKey, readonly, scope, hint }) {
  const [saved, save] = useShared(formStore, `kanban:${versionKey}:${JSON.stringify(node)}`, null)
  const cards =
    saved ??
    node.cards.map(([title, detail, stage], id) => ({ title, detail, stage, id, description: "", image: "" }))
  const [edit, open] = React.useState(null),
    [drag, show] = React.useState(null),
    [notice, say] = React.useState("")
  const board = React.useRef(),
    ghost = React.useRef(),
    session = React.useRef(),
    skip = React.useRef(false)
  const local = useLocalBoard({ node, scope, versionKey, readonly, formStore, save, saved, say })
  function commit(card, before) {
    if (readonly) return
    const rest = cards.filter((c) => c.id !== card.id),
      index = rest.findIndex((c) => c.id === before)
    rest.splice(index < 0 ? rest.length : index, 0, card)
    save(rest)
    say(
      `${card.title} · ${card.stage} · position ${rest.filter((c) => c.stage === card.stage).indexOf(card) + 1}`,
    )
  }
  function stop() {
    const s = session.current
    if (!s) return
    session.current = null
    cancelAnimationFrame(s.frame)
    show(null)
    if (ghost.current?.matches(":popover-open")) ghost.current.hidePopover()
  }
  React.useEffect(() => {
    const escape = (e) => {
      if (session.current && e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        stop()
      }
    }
    window.addEventListener("keydown", escape, true)
    window.addEventListener("blur", stop)
    return () => {
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("blur", stop)
      stop()
    }
  }, [saved, readonly])
  function locate(s) {
    const lane = document.elementFromPoint(s.x, s.y)?.closest(".kc-biz-lane")
    if (!lane || !board.current.contains(lane)) return null
    const stage = node.columns[Number(lane.dataset.lane)]
    const list = [...lane.querySelectorAll("[data-deal]")].filter(
      (el) => Number(el.dataset.deal) !== s.card.id,
    )
    const at = list.findIndex((el) => {
      const r = el.getBoundingClientRect()
      return s.y < r.top + r.height / 2
    })
    return {
      stage,
      before: at < 0 ? null : Number(list[at].dataset.deal),
      pos: at < 0 ? list.length + 1 : at + 1,
    }
  }
  function preview(s) {
    const target = locate(s)
    s.target = target
    ghost.current.style.left = `${Math.max(8, Math.min(innerWidth - s.width - 8, s.x - s.dx + 12))}px`
    ghost.current.style.top = `${Math.max(8, Math.min(innerHeight - Math.max(s.el.offsetHeight, ghost.current.offsetHeight) - 8, s.y - s.dy + 12))}px`
    show({ card: s.card, target })
  }
  function start(e, card) {
    if (readonly || !e.isPrimary || e.button !== 0 || session.current || e.target.closest("select,option"))
      return
    skip.current = false
    const el = e.currentTarget,
      r = el.getBoundingClientRect()
    session.current = {
      card,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: e.clientX - r.left,
      dy: e.clientY - r.top,
      width: r.width,
      el,
    }
    el.setPointerCapture(e.pointerId)
  }
  function move(e) {
    const s = session.current
    if (!s || s.pointer !== e.pointerId) return
    if (!s.active) {
      if (Math.hypot(s.x - e.clientX, s.y - e.clientY) < 5) return
      s.active = true
      skip.current = true
      ghost.current.style.width = s.width + "px"
      ghost.current.showPopover()
      function scroll() {
        if (session.current !== s) return
        if (scrollEdge(board.current, s.y)) preview(s)
        s.frame = requestAnimationFrame(scroll)
      }
      s.frame = requestAnimationFrame(scroll)
    }
    s.x = e.clientX
    s.y = e.clientY
    preview(s)
  }
  function end(e) {
    const s = session.current
    if (!s || s.pointer !== e.pointerId) return
    if (s.active) {
      s.x = e.clientX
      s.y = e.clientY
      const target = locate(s)
      if (target) commit({ ...s.card, stage: target.stage }, target.before)
      else say("Déplacement annulé.")
    } else open(s.card)
    stop()
  }
  return (
    <section className="kc-biz km" aria-label={node.title}>
      <style>{styles}</style>
      <strong>{node.title}</strong>
      <small>
        {readonly ? hint || "Lecture seule" : "Clique pour éditer · glisse pour déplacer. Sans envoi."}
      </small>
      {!readonly && scope && (
        <div className="km-storage">
          <button type="button" onClick={local.persist}>
            Enregistrer sur cet appareil
          </button>
          {local.exists && (
            <button type="button" onClick={local.erase}>
              Oublier la copie
            </button>
          )}
          <small>
            {local.dirty
              ? "Modifications non sauvegardées"
              : local.exists
                ? "Copie locale à jour"
                : "Brouillon temporaire"}
          </small>
        </div>
      )}
      <div ref={board} className="kc-biz-board">
        {node.columns.map((stage, i) => {
          const list = cards.filter((c) => c.stage === stage),
            target = drag?.target?.stage === stage ? drag.target : null
          return (
            <section
              className="kc-biz-lane"
              key={stage}
              data-lane={i}
              data-over={!!target}
              aria-label={stage}
            >
              <b>
                {stage} <small>({list.length})</small>
              </b>
              {list.map((card) => (
                <div
                  key={card.id}
                  className="kc-biz-deal"
                  data-deal={card.id}
                  data-held={drag?.card === card || drag?.card.id === card.id}
                  data-before={target?.before === card.id}
                  onPointerDown={(e) => start(e, card)}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={stop}
                  onLostPointerCapture={stop}
                >
                  <button
                    className="km-face"
                    type="button"
                    aria-label={`${readonly ? "Voir" : "Modifier"} ${card.title}`}
                    onClick={(e) => {
                      if (!e.detail || (!skip.current && readonly)) open(card)
                    }}
                  >
                    <Face card={card} />
                  </button>
                  {!readonly && (
                    <select
                      aria-label={`Déplacer ${card.title} localement`}
                      value={stage}
                      onChange={(e) => commit({ ...card, stage: e.target.value }, null)}
                    >
                      {node.columns.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
              {target?.before === null && <div className="km-end" />}
              {!list.length && <small>Aucune carte</small>}
            </section>
          )
        })}
      </div>
      <div className="km-ghost" popover="manual" aria-hidden="true" ref={ghost}>
        {drag && (
          <>
            <Face card={drag.card} />
            <em>{drag.target ? `${drag.target.stage} · place ${drag.target.pos}` : "Hors du tableau"}</em>
          </>
        )}
      </div>
      <div role="status">{notice}</div>
      {edit && (
        <Details
          card={edit}
          columns={node.columns}
          readonly={readonly}
          onClose={() => open(null)}
          onSave={(card) => {
            if (!readonly) {
              if (card.stage !== edit.stage) commit(card, null)
              else {
                save(cards.map((c) => (c.id === card.id ? card : c)))
                say("Fiche modifiée localement.")
              }
            }
            open(null)
          }}
        />
      )}
    </section>
  )
}

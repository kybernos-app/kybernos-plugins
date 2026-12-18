import React from "react"
import { useShared } from "./shared.js"

function Frame({ title, note, children }) {
  return (
    <section className="kc-biz" aria-label={title}>
      <strong>{title}</strong>
      {note && <small>{note}</small>}
      {children}
    </section>
  )
}

import { Kanban } from "./kanban.jsx"

function Calendar({ node, formStore, versionKey, readonly }) {
  const [year, month] = node.month.split("-").map(Number)
  const first = new Date(Date.UTC(year, month - 1, 1))
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const label = first.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })
  const [selected, select] = useShared(formStore, `calendar:${versionKey}`, null)
  const agenda = [...node.events].sort(([a, x], [b, y]) => a - b || x.localeCompare(y))
  const visible = agenda.filter(([day]) => readonly || !selected || day === selected)
  return (
    <Frame title={node.title} note={`${label} · heure de Paris`}>
      <div className="kc-biz-month">
        {["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"].map((day) => (
          <small key={day}>{day}</small>
        ))}
        {Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, i) => (
          <span key={`pad-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = i + 1
          const busy = agenda.some(([d]) => d === day)
          return readonly || !busy ? (
            <span key={day} className={busy ? "kc-biz-busy" : undefined}>
              {day}
            </span>
          ) : (
            <button
              type="button"
              key={day}
              aria-label={`Rendez-vous du ${day} ${label}`}
              aria-pressed={selected === day}
              onClick={() => select(selected === day ? null : day)}
            >
              {day}
            </button>
          )
        })}
      </div>
      {!readonly && selected && (
        <button type="button" onClick={() => select(null)}>
          Voir tout le mois
        </button>
      )}
      <div aria-live="polite">
        {visible.map(([day, time, name], i) => (
          <div className="kc-biz-event" key={i}>
            <b>
              {day}/{node.month.slice(-2)} · {time}
            </b>{" "}
            {name}
          </div>
        ))}
      </div>
    </Frame>
  )
}

function Timeline({ node, formStore, versionKey, readonly }) {
  const [active, select] = useShared(formStore, `timeline:${versionKey}`, 0)
  return (
    <Frame title={node.title}>
      <ol className="kc-biz-track">
        {node.milestones.map(([date, name, detail], i) => {
          const open = readonly || i === active
          return (
            <li key={i}>
              <time dateTime={date}>
                {new Date(date).toLocaleDateString("fr-FR", { dateStyle: "medium", timeZone: "UTC" })}
              </time>
              {readonly ? (
                <b>{name}</b>
              ) : (
                <button type="button" aria-expanded={open} onClick={() => select(open ? -1 : i)}>
                  {open ? "−" : "+"} {name}
                </button>
              )}
              {open && <small>{detail}</small>}
            </li>
          )
        })}
      </ol>
    </Frame>
  )
}

function Hierarchy({ node, formStore, versionKey, readonly }) {
  const [collapsed, setCollapsed] = useShared(formStore, `hierarchy:${versionKey}`, null)
  const branches = node.members.map(() => [])
  node.members.forEach(([, , parent], i) => {
    if (parent >= 0) branches[parent].push(i)
  })
  function branch(i) {
    const [name, role] = node.members[i]
    const open = readonly || !collapsed?.includes(i)
    return (
      <li key={i}>
        {readonly || !branches[i].length ? (
          <b>{name}</b>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() =>
              setCollapsed(open ? [...(collapsed ?? []), i] : collapsed.filter((index) => index !== i))
            }
          >
            {open ? "−" : "+"} {name}
          </button>
        )}
        <small>{role}</small>
        {open && branches[i].length > 0 && <ul>{branches[i].map(branch)}</ul>}
      </li>
    )
  }
  return (
    <Frame title={node.title}>
      <ul className="kc-biz-tree">{branch(0)}</ul>
    </Frame>
  )
}

export const components = { Kanban, Calendar, Timeline, Hierarchy }

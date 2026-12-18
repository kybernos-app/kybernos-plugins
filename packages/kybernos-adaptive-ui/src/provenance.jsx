import React from "react"
import css from "./provenance.css"

/** Styles of the badge: included once in the style of the card and of the widgets panel. */
export const provenanceCSS = css

/** The current time, refreshed every 30 s while the badge is on screen (so "il y a 3 min" stays true). */
export function useNow(every = 30000) {
  const [now, set] = React.useState(() => Date.now())
  React.useEffect(() => {
    const id = setInterval(() => set(Date.now()), every)
    return () => clearInterval(id)
  }, [every])
  return now
}

/** One badge: a coloured dot, a word for the kind of data, then how fresh it is. Same look on every card. */
export function Provenance({ badge, live = false }) {
  return (
    <span className="kprov" data-kind={badge.key} data-tone={badge.tone} title={badge.title} aria-live={live ? "polite" : undefined}>
      <i aria-hidden="true" />
      <b>{badge.label}</b>
      {badge.detail ? <span> · {badge.detail}</span> : null}
    </span>
  )
}

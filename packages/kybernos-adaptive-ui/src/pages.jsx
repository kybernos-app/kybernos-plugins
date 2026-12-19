import React from "react"
import { Face } from "./face.jsx"
import { faceOf, fitting, usual } from "./styles.js"
import { shown } from "./trade.js"

// The pages of an App that show rows, drawn once for two screens: the App in Kybernos (app.jsx, with React) and the web app of a team (team.jsx, where « react » is html.js).
// So no hook in here, and no press: what a button does is given by the screen.
const locale = "fr-FR"
export const ICON = {
  home: "M4 11l8-7 8 7v9H4z", board: "M5 4h4v16H5zM11 4h4v10h-4zM17 4h3v6h-3z", gallery: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  form: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
}
export const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
export const many = (n, one, more = one + "s") => `${n.toLocaleString(locale)} ${n > 1 ? more : one}`
export const nameOf = (r) => r.title ?? "Sans nom"

const styleOf = (w, data, db) => w.view.style ?? usual(w.view, (o, k) => db?.objects.find((x) => x.key === o)?.fields.find((f) => f.key === k)) ?? fitting(data)[0]
/** One widget of a home page, or why it shows nothing. */
export function Tile({ w, data, db, age, size = w.size, sheet }) {
  const face = faceOf(data, { style: styleOf(w, data, db), title: w.view.name, size }) ?? faceOf(data, { style: fitting(data)[0], title: w.view.name, size })
  if (face) return <Face face={face} size={size} age={age} sheet={sheet} />
  return <div className="kapg-none"><b>{w.view.name.fr}</b><p>{data.status === "missing" ? "Je ne trouve plus ses Tables." : "Rien en ce moment."}</p></div>
}

const Pictures = ({ of }) => of.length > 0 && <div className="kapg-ph">{of.map((p) => <img key={p.url} src={p.url} alt="" loading="lazy" />)}</div>
export const Gone = () => <p className="kapg-empty">Tes Tables n’ont plus ce que cette page lit. Demande à Kaby de l’adapter.</p>

export function HomePage({ page, read, db, age, fresh, sheet }) {
  return (
    <div className="kapg-bento">
      {page.widgets.map((w, i) => <div key={i} className="kapg-w" data-size={w.size} data-new={fresh?.includes(i) || undefined}><Tile w={w} data={read.widgets[i]} db={db} age={age} sheet={sheet} /></div>)}
    </div>
  )
}

/** `move(row)` is the button that takes a row to its next step, as this screen makes one. */
export function BoardPage({ read, move }) {
  const { amount, note } = read.table.fields
  return (
    <div className="kapg-cols">
      {read.steps.map((s) => (
        <section className="kapg-col" key={s.key}>
          <h4>{s.label}<span>{amount ? shown(amount, s.total, locale) : s.count}</span></h4>
          {s.rows.map((r) => (
            <article className="kapg-card" key={r.id}>
              <Pictures of={r.pictures} />
              <div>
                <b>{nameOf(r)}</b>
                {note && r.note !== undefined && r.note !== null && r.note !== "" && <p>{shown(note, r.note, locale)}</p>}
                <div className="kapg-end">
                  <span>{r.amount !== null && amount ? shown(amount, r.amount, locale) : ""}</span>
                  {r.next && move(r)}
                </div>
              </div>
            </article>
          ))}
          {s.count === 0 && <p className="kapg-hint">Rien ici.</p>}
          {s.count > s.rows.length && <p className="kapg-hint">Et {many(s.count - s.rows.length, "autre")}.</p>}
        </section>
      ))}
    </div>
  )
}

/** `rows`: the ones a search keeps. */
export function GalleryPage({ read, rows = read.rows }) {
  const { amount, note } = read.table.fields
  return (
    <>
      <div className="kapg-shop">
        {rows.map((r) => (
          <article key={r.id}>
            <div className="kapg-im" data-none={r.pictures.length === 0 || undefined}>{r.pictures[0] ? <img src={r.pictures[0].url} alt="" loading="lazy" /> : <span aria-hidden="true">{String(r.title ?? "·").slice(0, 1)}</span>}</div>
            <p><b>{nameOf(r)}</b>{r.amount !== null && amount && <span>{shown(amount, r.amount, locale)}</span>}</p>
            {note && r.note !== undefined && r.note !== null && <small>{["number", "money"].includes(note.type) ? `${note.label} : ` : ""}{shown(note, r.note, locale)}</small>}
          </article>
        ))}
      </div>
      {rows.length === 0 && <p className="kapg-empty">{read.count ? "Rien ne correspond." : "Cette table est encore vide."}</p>}
      {read.count > read.rows.length && <p className="kapg-hint">{read.rows.length} sur {read.count}.</p>}
    </>
  )
}
/** From this many rows a gallery has a search. */
export const SEARCH_FROM = 9

/** The line under the name of a page. */
export const subOf = (page, read, today = new Date()) => {
  if (read?.status !== "ready") return ""
  const { amount } = read.table?.fields ?? {}
  if (page.kind === "home") return today.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })
  if (page.kind === "board") return many(read.count, "ligne") + (amount ? `, ${shown(amount, read.total, locale)} au total` : "")
  if (page.kind === "gallery") return many(read.count, "ligne")
  return "Tes clients y laissent une demande"
}

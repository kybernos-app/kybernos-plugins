// Built into the web app of the Tables (lib/team-draw.mjs there), where « react » is html.js: the pages of an App as a colleague sees them, the same drawing as in Kybernos.
// No script and no inline style in it: the policy of that app allows none. A width or a colour that is calculated goes in `data-css`, which public/js/team.mjs applies.
import React from "react"
import { readPage, tablesOf } from "./app.js"
import { toText } from "./html.js"
import { BoardPage, GalleryPage, Gone, HomePage, ICON, Icon, SEARCH_FROM, nameOf, subOf } from "./pages.jsx"
import { movable, oneStep, seenPage, teamRecipe, whole } from "./team.js"

export { oneStep, readPage, seenPage, tablesOf, teamRecipe, whole }

const ROWS = "M4 5h16v14H4zM4 10h16M10 10v9"
const Press = ({ at, csrf, row, from, to, undo, children }) => (
  <form method="post" action={at}>
    {Object.entries({ _csrf: csrf, row, from, to, undo }).map(([name, value]) => value !== undefined && <input key={name} type="hidden" name={name} value={value} />)}
    {children}
  </form>
)

/** What the last press did, when it still stands: `moved` is « row.from.to », as the address carries it. */
function lastPress(page, read, moved) {
  const [id, from, to] = String(moved ?? "").split(".")
  const row = page.kind === "board" && read.status === "ready" && oneStep(page, from, to) && read.steps.find((s) => s.key === to)?.rows.find((r) => r.id === id)
  return row ? { text: `${nameOf(row)} : ${read.steps.find((s) => s.key === to).label}`, row: id, from: to, to: from } : null
}

/** `pages`: the ones this person can read; `read`: the one on screen, as readPage gives it; `to(id)`: the address of a page; `late`: the row had already moved. */
export function teamPage({ pages, page, read, db, to, csrf, today, moved, late = false }) {
  const at = to(page.id)
  const may = movable(page, db)
  const move = (r) => may && <Press at={at} csrf={csrf} row={r.id} from={r.next.from} to={r.next.to}><button className="main" aria-label={`${nameOf(r)} : passer à « ${r.next.label} »`}>{r.next.label}</button></Press>
  const last = late ? { text: "Cette ligne a changé entre-temps : rien n’a été modifié." } : may ? lastPress(page, read, moved) : null
  return toText(
    <div className="kapg-full" open>
      <nav className="kapg-side" aria-label={`Pages de ${page.shop}`}>
        <div className="kapg-brand"><i aria-hidden="true">{page.shop.slice(0, 1).toUpperCase()}</i><div><b>{page.shop}</b><small>{db.name}</small></div></div>
        {pages.map((p) => <a key={p.id} href={to(p.id)} aria-current={p.id === page.id ? "page" : undefined}><Icon d={ICON[p.kind]} />{p.name}</a>)}
        <a href="/" className="kapg-rows"><Icon d={ROWS} />All tables</a>
      </nav>
      <section className="kapg-page">
        <header><div><h1>{page.name}</h1><p>{subOf(page, read, new Date(today + "T12:00:00Z"))}</p></div></header>
        {read.status !== "ready" ? <Gone />
          : page.kind === "home" ? <HomePage page={page} read={read} db={db} sheet={false} />
            : page.kind === "board" ? <BoardPage read={read} move={move} />
              : <>{read.count >= SEARCH_FROM && <input className="kapg-find" type="search" placeholder="Search" aria-label="Search" />}<GalleryPage read={read} /></>}
      </section>
      {last && <div className="kapg-dock" role="status"><p>{last.text}</p>{last.row && <Press at={at} csrf={csrf} row={last.row} from={last.from} to={last.to} undo="1"><button>Undo</button></Press>}</div>}
    </div>,
  ).replaceAll(' style="', ' data-css="')
}

import React from "react"
import { clientPage } from "../../kybernos-webapp-creator/templates/tables/lib/client-page.mjs"
import clientCSS from "../../kybernos-webapp-creator/templates/tables/public/client.css"
import css from "./app.css"
import { panelLocale, wt } from "./panel-lang.js"
import { boardKey, changesOf, clientModel, pagesOf, reach } from "./app.js"
import { BoardPage, GalleryPage, Gone, HomePage, ICON, Icon, SEARCH_FROM, Tile, many, subOf } from "./pages.jsx"
import { standing, takeOff } from "./online.js"
import { ago } from "./provenance.js"
import { useNow } from "./provenance.jsx"
import { Publish, useOnline } from "./publish.jsx"
import { changeApp, ownApps, readApps, readPages } from "./trade-store.js"
import { useRead, useUndo } from "./trade.jsx"

// Names and buttons follow the page language through wt(); user-provided names and labels are never translated.
const ABOUT = { home: ["Tes chiffres et ce qui attend", "Your figures and what is waiting"], board: ["Chaque ligne, étape par étape", "Every row, step by step"], gallery: ["En images, avec les prix", "In pictures, with prices"], form: ["Tes clients y laissent une demande", "Your clients leave a request there"] }
const plain = (v) => String(v).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
const Check = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.6 3.6 7.4-8" /></svg>
const trusted = (run) => (e) => e.isTrusted && run()

function useApps() {
  React.useEffect(() => {
    const c = new AbortController()
    readApps(c.signal).then(ownApps.set, () => !c.signal.aborted && !ownApps.get() && ownApps.set(null))
    return () => c.abort()
  }, [])
  return React.useSyncExternalStore(ownApps.on, ownApps.get, () => undefined)
}
/** A press on the App, and what to say when it did not work. */
function usePress(app) {
  const [busy, work] = React.useState(false)
  const [notice, say] = React.useState("")
  const press = async (op, more, first) => {
    work(true)
    say("")
    try {
      await first?.()
      await changeApp(app, op, more)
    } catch (e) {
      say(e.message)
    }
    work(false)
  }
  return { busy, notice, press }
}

function Gallery({ read }) {
  const [find, search] = React.useState("")
  const searchLabel = wt("Rechercher", "Search")
  return (
    <>
      {read.count >= SEARCH_FROM && <input className="kapg-find" type="search" value={find} onChange={(e) => search(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} />}
      <GalleryPage read={read} rows={read.rows.filter((r) => plain(r.title ?? "").includes(plain(find.trim())))} />
    </>
  )
}

/** The page clients will see, drawn by the code that will serve it, apart from the styles of Kybernos. A picture of it: nothing in it can be pressed. */
export function Site({ app, page, read }) {
  const host = React.useRef(null)
  const html = clientPage(clientModel(app, page, read))
  React.useEffect(() => {
    const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" })
    root.innerHTML = `<style>${clientCSS}</style>${html}`
  }, [html])
  return <div ref={host} className="kapg-site" inert="" role="img" aria-label={wt(`Aperçu de « ${page.name} »`, `Preview of “${page.name}”`)} />
}

const CLIENT_NOTE = {
  none: ["Aperçu. Toi seul la vois : elle n’est pas en ligne.", "Preview. Only you can see it: it is not online."],
  same: ["Aperçu de la page en ligne : toute personne qui a l’adresse peut l’ouvrir.", "Preview of the online page: anyone with the address can open it."],
  old: ["Aperçu. La page en ligne n’a pas encore ce changement : touche « Publier ».", "Preview. The online page does not have this change yet: press “Publish”."],
}
function Page({ app, page, read, db, age, fresh, undo, online }) {
  if (!read || read.status === "missing") return wt(<Gone />, <p className="kapg-empty">Your Tables no longer have the fields this page needs. Ask Kaby to adapt it.</p>)
  if (page.kind === "home") return <HomePage page={page} read={read} db={db} age={age} fresh={fresh} />
  // A board being tried has no button yet: pressing « Keep » is the yes to what they change.
  if (page.kind === "board") {
    const locked = !app.pages.some((p) => p.kind === "board" && boardKey(p) === boardKey(page))
    const move = (r) => {
      const rowName = r.title ?? wt("Sans nom", "Untitled")
      return <button type="button" className="main" disabled={locked || undo.busy} aria-label={wt(`${rowName} : passer à « ${r.next.label} »`, `Move ${rowName} to “${r.next.label}”`)} onClick={trusted(() => undo.move(read.moves, r.id, String(rowName), r.next))}>{r.next.label}</button>
    }
    return <BoardPage read={read} move={move} />
  }
  if (page.kind === "gallery") return <Gallery read={read} />
  return <><p className="kapg-hint">{online.failed || (online.pages ? wt(...CLIENT_NOTE[standing(app, page, online.pages)]) : wt("Lecture…", "Loading…"))}</p><div className="kapg-frame"><Site app={app} page={page} read={read} /></div></>
}

/** The App, over the whole window: its pages, always up to date. */
export function AppWindow({ app, close, start }) {
  const dialog = React.useRef(null)
  const pages = pagesOf(app)
  const [at, go] = React.useState(start ?? pages[0].id)
  const { all, at: when, failed } = useRead(app, (a, signal) => readPages({ pages: pagesOf(a), base: a.base }, signal))
  const { busy, notice, press } = usePress(app)
  const undo = useUndo()
  const [sharing, share] = React.useState(false)
  const online = useOnline(all?.db, true)
  const changed = changesOf(app)
  const now = useNow()
  const i = Math.max(0, pages.findIndex((p) => p.id === at))
  const page = pages[i]
  const read = all?.pages.length === pages.length ? all.pages[i] : undefined
  React.useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  // A change is shown where it is.
  React.useEffect(() => {
    const first = [...changed.keys()][0]
    if (first && !changed.has(at)) go(first)
  }, [app.next])
  // A change being tried is kept or undone first: what goes online is what the App is.
  const can = !app.next && all?.db
  const publishing = sharing && can
  const live = app.pages.some((p) => standing(app, p, online.pages) !== "none")
  const client = pages.findIndex((p) => p.kind === "form")
  const shop = { page: pages[client], read: all?.pages[client] }
  const dock = app.next
    ? <><p>{changed.has(page.id) || changed.size === 0 ? wt("Changement à l’essai. Tu le gardes ?", "Change on trial. Keep it?") : wt(`Changement à l’essai dans « ${pages.find((p) => changed.has(p.id))?.name} ».`, `Change on trial in “${pages.find((p) => changed.has(p.id))?.name}”.`)}</p><button type="button" disabled={busy} onClick={trusted(() => press("undo"))}>{wt("Annuler", "Undo")}</button><button type="button" className="main" disabled={busy} onClick={trusted(() => press("keep", {}, () => all?.db?.hosted && takeOff(all.db.id, app.pages.filter((p) => !app.next.some((n) => n.id === p.id)))))}>{wt("Garder", "Keep")}</button></>
    : undo.said && <><p>{undo.said}</p>{undo.last && <button type="button" disabled={undo.busy} onClick={trusted(undo.undo)}>{wt("Annuler", "Undo")}</button>}</>
  return (
    <dialog ref={dialog} className="kapg-full" aria-label={app.name} data-kb="kybernos-adaptive-ui-app" onCancel={(e) => { e.preventDefault(); close() }}>
      <nav className="kapg-side" aria-label={wt(`Pages de ${app.name}`, `Pages of ${app.name}`)}>
        <div className="kapg-brand"><i aria-hidden="true">{app.name.slice(0, 1).toUpperCase()}</i><div><b>{app.name}</b><small>{all?.db?.name}</small></div></div>
        {pages.map((p, n) => {
          const r = all?.pages[n]
          return <button type="button" key={p.id} aria-pressed={p === page && !publishing} data-new={changed.has(p.id) || undefined} onClick={() => { go(p.id); share(false) }}><Icon d={ICON[p.kind]} />{p.name}{p.kind === "board" && r?.status === "ready" && r.steps[0].count > 0 && <span>{r.steps[0].count}</span>}</button>
        })}
      </nav>
      <section className="kapg-page" key={publishing ? "publish" : page.id}>
        <header>
          <div><h3>{publishing ? wt("Publier", "Publish") : page.name}</h3><p>{publishing ? wt("Qui ouvre quelle page ?", "Who can open which page?") : subOf(page, read)}</p></div>
          {can && !publishing && <button type="button" className={live ? "quiet" : "main"} onClick={() => share(true)}>{live ? wt("Publiée", "Published") : wt("Publier", "Publish")}</button>}
          <button type="button" className="quiet" onClick={close}>{wt("Fermer", "Close")}</button>
        </header>
        {notice && <p role="alert">{notice}</p>}
        {failed && all && <p className="kapg-hint" role="status">{wt("Tes Tables ne répondent pas. Dernière lecture : ", "Your Tables are not responding. Last read: ")}{ago(when, now, panelLocale())}.</p>}
        {publishing ? <Publish app={app} db={all.db} online={online}>{shop.read?.status === "ready" && <div className="kapg-frame"><Site app={app} page={shop.page} read={shop.read} /></div>}</Publish>
          : all ? <Page app={app} page={page} read={read} db={all.db} age={ago(when, now, panelLocale())} fresh={changed.get(page.id)} undo={undo} online={online} /> : <p role="status">{failed ? wt("Tes Tables ne répondent pas. Réessaie dans un moment.", "Your Tables are not responding. Try again in a moment.") : wt("Lecture…", "Loading…")}</p>}
      </section>
      {dock && <div className="kapg-dock" role="status">{dock}</div>}
    </dialog>
  )
}

/** A page in small, with the true rows. */
function Glimpse({ app, page, read, db }) {
  if (!read) return null
  if (read.status !== "ready") return <p>{wt("Tables introuvables", "Tables not found")}</p>
  if (page.kind === "home") return <div className="kapg-w" data-size="medium"><Tile w={page.widgets[0]} data={read.widgets[0]} db={db} size="medium" /></div>
  if (page.kind === "board") {
    const rows = read.steps.flatMap((s) => s.rows.map((r) => ({ ...r, step: s.label }))).slice(0, 3)
    return rows.length ? rows.map((r) => <i key={r.id}>{r.pictures[0] && <img src={r.pictures[0].url} alt="" />}<b>{r.title ?? wt("Sans nom", "Untitled")}</b><small>{r.step}</small></i>) : read.steps.map((s) => <i key={s.key}><b>{s.label}</b></i>)
  }
  if (page.kind === "gallery") {
    const pictures = read.rows.flatMap((r) => r.pictures.slice(0, 1)).slice(0, 6)
    return pictures.length >= 3 ? pictures.map((p) => <img key={p.url} src={p.url} alt="" />) : read.rows.slice(0, 6).map((r) => <b key={r.id}>{r.title ?? "·"}</b>)
  }
  return <Site app={app} page={page} read={read} />
}

const LOOK = "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6"
const PEN = "M4 20h4L19 9l-4-4L4 16z"
const LOCK = "M7 11h10a2 2 0 012 2v5a2 2 0 01-2 2H7a2 2 0 01-2-2v-5a2 2 0 012-2zM8 11V8a4 4 0 018 0v3"
const said = (words) => new Intl.ListFormat(panelLocale()).format(words)

/** What Kaby proposes: the pages, with the person's own rows in them, and what the App will be able to do. Nothing exists before « Create app ». */
function Proposal({ app }) {
  const [off, drop] = React.useState([])
  const { all, failed } = useRead(app, (a, signal) => readPages(a, signal))
  const { busy, notice, press } = usePress(app)
  const on = app.pages.filter((p) => !off.includes(p.id))
  const { reads, moves, adds } = reach(on, all?.db)
  return (
    <>
      <h3>{app.name}</h3>
      <p className="kapg-lead">{app.pages.length > 1 ? wt(`Une App de ${app.pages.length} pages. Touche une page pour l’enlever.`, `An App with ${app.pages.length} pages. Tap a page to remove it.`) : wt("Une App d’une page.", "A one-page App.")}</p>
      <div className="kapg-tiles">
        {app.pages.map((p, i) => (
          <button type="button" key={p.id} className="kapg-tile" aria-pressed={!off.includes(p.id)} aria-label={p.name} onClick={() => drop(off.includes(p.id) ? off.filter((x) => x !== p.id) : [...off, p.id])}>
            <span className="kapg-pic" data-kind={p.kind} aria-hidden="true">{all && <Glimpse app={app} page={p} read={all.pages[i]} db={all.db} />}</span>
            <span className="kapg-cap"><b>{p.name}</b><small>{wt(...ABOUT[p.kind])}</small><span className="kapg-tick">{!off.includes(p.id) && <Check />}</span></span>
          </button>
        ))}
      </div>
      {failed && !all && <p role="status">{wt("Tes Tables ne répondent pas pour le moment.", "Your Tables are not responding right now.")}</p>}
      <ul className="kapg-may">
        {reads.length > 0 && <li><Icon d={LOOK} /><span>{wt(`Elle lit ${said(reads)}.`, `It reads ${said(reads)}.`)}</span></li>}
        {moves.length + adds.length > 0 && <li><Icon d={PEN} /><span>{[moves.length > 0 && wt(`Elle change ${said(moves)} quand tu appuies`, `It changes ${said(moves)} when you press`), adds.length > 0 && wt(`${moves.length ? "elle" : "Elle"} ajoute les demandes reçues dans ${said(adds)}`, `${moves.length ? "it" : "It"} adds incoming requests to ${said(adds)}`)].filter(Boolean).join(wt(", et ", ", and "))}.</span></li>}
        <li><Icon d={LOCK} /><span>{wt("Elle n’envoie aucun message, n’encaisse rien, ne supprime rien.", "It sends no message, takes no payment, deletes nothing.")}</span></li>
      </ul>
      <button type="button" className="main" disabled={busy || on.length === 0} onClick={trusted(() => press("create", { pages: on.map((p) => p.id) }))}>{wt("Créer l’App", "Create app")}</button>
      {notice && <p role="alert">{notice}</p>}
    </>
  )
}

/** The one card of an App in the chat. */
export function App({ node }) {
  const apps = useApps()
  const [open, show] = React.useState(false)
  const app = apps?.find((a) => a.id === node.app)
  return (
    <div className="kapg" data-kb="kybernos-adaptive-ui-app-card" data-state={app ? (app.next ? "trying" : app.made ? "made" : "proposed") : undefined}>
      <style>{css}</style>
      {apps === undefined ? <p role="status">{wt("Lecture…", "Loading…")}</p> : apps === null ? <p role="alert">{wt("Cette App s’ouvre dans Kybernos sur ton ordinateur, connecté à ton compte.", "This App opens in Kybernos on your computer, signed in to your account.")}</p>
        : !app ? <p role="status">{wt("Cette App n’existe plus. Demande à Kaby de la refaire.", "This App no longer exists. Ask Kaby to make it again.")}</p>
          : !app.made ? <Proposal key={app.at} app={app} />
            : (
              <div className="kapg-line">
                <i aria-hidden="true">{app.name.slice(0, 1).toUpperCase()}</i>
                <div><b>{app.name}</b><small>{app.next ? wt("Un changement est à l’essai.", "A change is being tried.") : app.pages.map((p) => p.name).join(" · ")}</small></div>
                <button type="button" className="main" onClick={() => show(true)}>{wt("Ouvrir l’App", "Open app")}</button>
              </div>
            )}
      {open && app?.made && <AppWindow app={app} close={() => show(false)} />}
    </div>
  )
}

/** In « My widgets »: the Apps the person created. */
export function OwnApps() {
  const apps = (useApps() ?? []).filter((a) => a.made)
  const [open, show] = React.useState(null)
  const [asking, ask] = React.useState(null)
  const [notice, say] = React.useState("")
  if (!apps.length) return null
  const shownApp = apps.find((a) => a.id === open)
  // The pages online go offline with their App.
  const remove = (app) => takeOff(app.base, app.pages).then(() => changeApp(app, "remove")).then(() => ask(null), (e) => say(e.message))
  return (
    <div className="kapg kapg-own" data-kb="kybernos-adaptive-ui-apps">
      <style>{css}</style>
      <h3>{wt("Mes apps", "My apps")}</h3>
      {apps.map((a) => (
        <div className="kapg-line" key={a.id}>
          <i aria-hidden="true">{a.name.slice(0, 1).toUpperCase()}</i>
          <div><b>{a.name}</b><small>{asking === a.id ? wt("Retirer cette App ? Ses pages ne sont plus en ligne. Tes Tables ne changent pas.", "Remove this App? Its pages go offline. Your Tables stay unchanged.") : a.next ? wt("Un changement est à l’essai.", "A change is being tried.") : a.pages.map((p) => p.name).join(" · ")}</small></div>
          {asking === a.id
            ? <><button type="button" className="quiet" onClick={() => ask(null)}>{wt("Annuler", "Cancel")}</button><button type="button" className="main" onClick={trusted(() => remove(a))}>{wt("Retirer", "Remove")}</button></>
            : <><button type="button" className="quiet" aria-label={wt(`Retirer ${a.name}`, `Remove ${a.name}`)} onClick={() => ask(a.id)}>{wt("Retirer", "Remove")}</button><button type="button" className="main" aria-label={wt(`Ouvrir ${a.name}`, `Open ${a.name}`)} onClick={() => show(a.id)}>{wt("Ouvrir l’App", "Open app")}</button></>}
        </div>
      ))}
      {notice && <p role="alert">{notice}</p>}
      {shownApp && <AppWindow app={shownApp} close={() => show(null)} />}
    </div>
  )
}

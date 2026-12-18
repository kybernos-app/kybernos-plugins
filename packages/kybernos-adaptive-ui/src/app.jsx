import React from "react"
import { clientPage } from "../../kybernos-webapp-creator/templates/tables/lib/client-page.mjs"
import clientCSS from "../../kybernos-webapp-creator/templates/tables/public/client.css"
import css from "./app.css"
import { boardKey, changesOf, clientModel, pagesOf, reach } from "./app.js"
import { Face } from "./face.jsx"
import { standing, takeOff } from "./online.js"
import { ago } from "./provenance.js"
import { useNow } from "./provenance.jsx"
import { Publish, useOnline } from "./publish.jsx"
import { faceOf, fitting, usual } from "./styles.js"
import { shown } from "./trade.js"
import { changeApp, ownApps, readApps, readPages } from "./trade-store.js"
import { useRead, useUndo } from "./trade.jsx"

// Names and buttons are in English, as everywhere in Kybernos; the sentences follow this module, in French.
const locale = "fr-FR"
const ICON = {
  home: "M4 11l8-7 8 7v9H4z", board: "M5 4h4v16H5zM11 4h4v10h-4zM17 4h3v6h-3z", gallery: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  form: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
}
const ABOUT = { home: "Tes chiffres et ce qui attend", board: "Chaque ligne, étape par étape", gallery: "En images, avec les prix", form: "Tes clients y laissent une demande" }
const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
const Check = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.6 3.6 7.4-8" /></svg>
const plain = (v) => String(v).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
const many = (n, one, more = one + "s") => `${n.toLocaleString(locale)} ${n > 1 ? more : one}`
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

const styleOf = (w, data, db) => w.view.style ?? usual(w.view, (o, k) => db?.objects.find((x) => x.key === o)?.fields.find((f) => f.key === k)) ?? fitting(data)[0]
/** One widget of a home page, or why it shows nothing. */
function Tile({ w, data, db, age, size = w.size }) {
  const face = faceOf(data, { style: styleOf(w, data, db), title: w.view.name, size }) ?? faceOf(data, { style: fitting(data)[0], title: w.view.name, size })
  if (face) return <Face face={face} size={size} age={age} />
  return <div className="kapg-none"><b>{w.view.name.fr}</b><p>{data.status === "missing" ? "Je ne trouve plus ses Tables." : "Rien en ce moment."}</p></div>
}

const Pictures = ({ of }) => of.length > 0 && <div className="kapg-ph">{of.map((p) => <img key={p.url} src={p.url} alt="" loading="lazy" />)}</div>
const Gone = () => <p className="kapg-empty">Tes Tables n’ont plus ce que cette page lit. Demande à Kaby de l’adapter.</p>

function HomePage({ page, read, db, age, fresh }) {
  return (
    <div className="kapg-bento">
      {page.widgets.map((w, i) => <div key={i} className="kapg-w" data-size={w.size} data-new={fresh?.includes(i) || undefined}><Tile w={w} data={read.widgets[i]} db={db} age={age} /></div>)}
    </div>
  )
}

function BoardPage({ read, undo, locked }) {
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
                <b>{r.title ?? "Sans nom"}</b>
                {note && r.note !== undefined && r.note !== null && r.note !== "" && <p>{shown(note, r.note, locale)}</p>}
                <div className="kapg-end">
                  <span>{r.amount !== null && amount ? shown(amount, r.amount, locale) : ""}</span>
                  {r.next && <button type="button" className="main" disabled={locked || undo.busy} aria-label={`${r.title ?? "Sans nom"} : passer à « ${r.next.label} »`} onClick={trusted(() => undo.move(read.moves, r.id, String(r.title ?? "Sans nom"), r.next))}>{r.next.label}</button>}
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

function GalleryPage({ read }) {
  const [find, search] = React.useState("")
  const { amount, note } = read.table.fields
  const rows = read.rows.filter((r) => plain(r.title ?? "").includes(plain(find.trim())))
  return (
    <>
      {read.count > 8 && <input className="kapg-find" type="search" value={find} onChange={(e) => search(e.target.value)} placeholder="Search" aria-label="Search" />}
      <div className="kapg-shop">
        {rows.map((r) => (
          <article key={r.id}>
            <div className="kapg-im" data-none={r.pictures.length === 0 || undefined}>{r.pictures[0] ? <img src={r.pictures[0].url} alt="" loading="lazy" /> : <span aria-hidden="true">{String(r.title ?? "·").slice(0, 1)}</span>}</div>
            <p><b>{r.title ?? "Sans nom"}</b>{r.amount !== null && amount && <span>{shown(amount, r.amount, locale)}</span>}</p>
            {note && r.note !== undefined && r.note !== null && <small>{["number", "money"].includes(note.type) ? `${note.label} : ` : ""}{shown(note, r.note, locale)}</small>}
          </article>
        ))}
      </div>
      {rows.length === 0 && <p className="kapg-empty">{read.count ? "Rien ne correspond." : "Cette table est encore vide."}</p>}
      {read.count > read.rows.length && <p className="kapg-hint">{read.rows.length} sur {read.count}.</p>}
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
  return <div ref={host} className="kapg-site" inert="" role="img" aria-label={`Aperçu de « ${page.name} »`} />
}

const CLIENT_NOTE = { none: "Aperçu. Toi seul la vois : elle n’est pas en ligne.", same: "Aperçu de la page en ligne : toute personne qui a l’adresse peut l’ouvrir.", old: "Aperçu. La page en ligne n’a pas encore ce changement : touche « Publish »." }
const formsOf = (pages) => pages.filter((p) => p.kind === "form")
function Page({ app, page, read, db, age, fresh, undo, online }) {
  if (!read || read.status === "missing") return <Gone />
  if (page.kind === "home") return <HomePage page={page} read={read} db={db} age={age} fresh={fresh} />
  // A board being tried has no button yet: pressing « Keep » is the yes to what they change.
  if (page.kind === "board") return <BoardPage read={read} undo={undo} locked={!app.pages.some((p) => p.kind === "board" && boardKey(p) === boardKey(page))} />
  if (page.kind === "gallery") return <GalleryPage read={read} />
  return <><p className="kapg-hint">{online.failed || (online.pages ? CLIENT_NOTE[standing(app, page, online.pages)] : "Lecture…")}</p><div className="kapg-frame"><Site app={app} page={page} read={read} /></div></>
}

const subOf = (page, read) => {
  if (read?.status !== "ready") return ""
  const { amount } = read.table?.fields ?? {}
  if (page.kind === "home") return new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })
  if (page.kind === "board") return many(read.count, "ligne") + (amount ? `, ${shown(amount, read.total, locale)} au total` : "")
  if (page.kind === "gallery") return many(read.count, "ligne")
  return ABOUT.form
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
  const online = useOnline(all?.db, formsOf(app.pages).length > 0)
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
  const can = !app.next && all?.db && formsOf(app.pages).length > 0
  const publishing = sharing && can
  const live = formsOf(app.pages).some((p) => standing(app, p, online.pages) !== "none")
  const client = pages.findIndex((p) => p.kind === "form")
  const shop = { page: pages[client], read: all?.pages[client] }
  const dock = app.next
    ? <><p>{changed.has(page.id) || changed.size === 0 ? "Changement à l’essai. Tu le gardes ?" : `Changement à l’essai dans « ${pages.find((p) => changed.has(p.id))?.name} ».`}</p><button type="button" disabled={busy} onClick={trusted(() => press("undo"))}>Undo</button><button type="button" className="main" disabled={busy} onClick={trusted(() => press("keep", {}, () => all?.db?.hosted && takeOff(all.db.id, formsOf(app.pages).filter((p) => !app.next.some((n) => n.id === p.id)))))}>Keep</button></>
    : undo.said && <><p>{undo.said}</p>{undo.last && <button type="button" disabled={undo.busy} onClick={trusted(undo.undo)}>Undo</button>}</>
  return (
    <dialog ref={dialog} className="kapg-full" aria-label={app.name} data-kb="kybernos-adaptive-ui-app" onCancel={(e) => { e.preventDefault(); close() }}>
      <nav className="kapg-side" aria-label={`Pages de ${app.name}`}>
        <div className="kapg-brand"><i aria-hidden="true">{app.name.slice(0, 1).toUpperCase()}</i><div><b>{app.name}</b><small>{all?.db?.name}</small></div></div>
        {pages.map((p, n) => {
          const r = all?.pages[n]
          return <button type="button" key={p.id} aria-pressed={p === page && !publishing} data-new={changed.has(p.id) || undefined} onClick={() => { go(p.id); share(false) }}><Icon d={ICON[p.kind]} />{p.name}{p.kind === "board" && r?.status === "ready" && r.steps[0].count > 0 && <span>{r.steps[0].count}</span>}</button>
        })}
      </nav>
      <section className="kapg-page" key={publishing ? "publish" : page.id}>
        <header>
          <div><h3>{publishing ? "Publish" : page.name}</h3><p>{publishing ? "Qui ouvre quelle page ?" : subOf(page, read)}</p></div>
          {can && !publishing && <button type="button" className={live ? "quiet" : "main"} onClick={() => share(true)}>{live ? "Published" : "Publish"}</button>}
          <button type="button" className="quiet" onClick={close}>Close</button>
        </header>
        {notice && <p role="alert">{notice}</p>}
        {failed && all && <p className="kapg-hint" role="status">Tes Tables ne répondent pas. Dernière lecture : {ago(when, now)}.</p>}
        {publishing ? <Publish app={app} db={all.db} online={online}>{shop.read?.status === "ready" && <div className="kapg-frame"><Site app={app} page={shop.page} read={shop.read} /></div>}</Publish>
          : all ? <Page app={app} page={page} read={read} db={all.db} age={ago(when, now)} fresh={changed.get(page.id)} undo={undo} online={online} /> : <p role="status">{failed ? "Tes Tables ne répondent pas. Réessaie dans un moment." : "Lecture…"}</p>}
      </section>
      {dock && <div className="kapg-dock" role="status">{dock}</div>}
    </dialog>
  )
}

/** A page in small, with the true rows. */
function Glimpse({ app, page, read, db }) {
  if (!read) return null
  if (read.status !== "ready") return <p>Tables introuvables</p>
  if (page.kind === "home") return <div className="kapg-w" data-size="medium"><Tile w={page.widgets[0]} data={read.widgets[0]} db={db} size="medium" /></div>
  if (page.kind === "board") {
    const rows = read.steps.flatMap((s) => s.rows.map((r) => ({ ...r, step: s.label }))).slice(0, 3)
    return rows.length ? rows.map((r) => <i key={r.id}>{r.pictures[0] && <img src={r.pictures[0].url} alt="" />}<b>{r.title ?? "Sans nom"}</b><small>{r.step}</small></i>) : read.steps.map((s) => <i key={s.key}><b>{s.label}</b></i>)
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
const said = (words) => new Intl.ListFormat("fr").format(words)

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
      <p className="kapg-lead">{app.pages.length > 1 ? `Une App de ${app.pages.length} pages. Touche une page pour l’enlever.` : "Une App d’une page."}</p>
      <div className="kapg-tiles">
        {app.pages.map((p, i) => (
          <button type="button" key={p.id} className="kapg-tile" aria-pressed={!off.includes(p.id)} aria-label={p.name} onClick={() => drop(off.includes(p.id) ? off.filter((x) => x !== p.id) : [...off, p.id])}>
            <span className="kapg-pic" data-kind={p.kind} aria-hidden="true">{all && <Glimpse app={app} page={p} read={all.pages[i]} db={all.db} />}</span>
            <span className="kapg-cap"><b>{p.name}</b><small>{ABOUT[p.kind]}</small><span className="kapg-tick">{!off.includes(p.id) && <Check />}</span></span>
          </button>
        ))}
      </div>
      {failed && !all && <p role="status">Tes Tables ne répondent pas pour le moment.</p>}
      <ul className="kapg-may">
        {reads.length > 0 && <li><Icon d={LOOK} /><span>Elle lit {said(reads)}.</span></li>}
        {moves.length + adds.length > 0 && <li><Icon d={PEN} /><span>{[moves.length > 0 && `Elle change ${said(moves)} quand tu appuies`, adds.length > 0 && `${moves.length ? "elle" : "Elle"} ajoute les demandes reçues dans ${said(adds)}`].filter(Boolean).join(", et ")}.</span></li>}
        <li><Icon d={LOCK} /><span>Elle n’envoie aucun message, n’encaisse rien, ne supprime rien.</span></li>
      </ul>
      <button type="button" className="main" disabled={busy || on.length === 0} onClick={trusted(() => press("create", { pages: on.map((p) => p.id) }))}>Create app</button>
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
      {apps === undefined ? <p role="status">Lecture…</p> : apps === null ? <p role="alert">Cette App s’ouvre dans Kybernos sur ton ordinateur, connecté à ton compte.</p>
        : !app ? <p role="status">Cette App n’existe plus. Demande à Kaby de la refaire.</p>
          : !app.made ? <Proposal key={app.at} app={app} />
            : (
              <div className="kapg-line">
                <i aria-hidden="true">{app.name.slice(0, 1).toUpperCase()}</i>
                <div><b>{app.name}</b><small>{app.next ? "Un changement est à l’essai." : app.pages.map((p) => p.name).join(" · ")}</small></div>
                <button type="button" className="main" onClick={() => show(true)}>Open app</button>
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
  // A page for clients goes offline with its App.
  const remove = (app) => takeOff(app.base, formsOf(app.pages)).then(() => changeApp(app, "remove")).then(() => ask(null), (e) => say(e.message))
  return (
    <div className="kapg kapg-own" data-kb="kybernos-adaptive-ui-apps">
      <style>{css}</style>
      <h3>My apps</h3>
      {apps.map((a) => (
        <div className="kapg-line" key={a.id}>
          <i aria-hidden="true">{a.name.slice(0, 1).toUpperCase()}</i>
          <div><b>{a.name}</b><small>{asking === a.id ? "Retirer cette App ? Sa page clients n’est plus en ligne. Tes Tables ne changent pas." : a.next ? "Un changement est à l’essai." : a.pages.map((p) => p.name).join(" · ")}</small></div>
          {asking === a.id
            ? <><button type="button" className="quiet" onClick={() => ask(null)}>Cancel</button><button type="button" className="main" onClick={trusted(() => remove(a))}>Remove</button></>
            : <><button type="button" className="quiet" aria-label={`Remove ${a.name}`} onClick={() => ask(a.id)}>Remove</button><button type="button" className="main" aria-label={`Open ${a.name}`} onClick={() => show(a.id)}>Open app</button></>}
        </div>
      ))}
      {notice && <p role="alert">{notice}</p>}
      {shownApp && <AppWindow app={shownApp} close={() => show(null)} />}
    </div>
  )
}

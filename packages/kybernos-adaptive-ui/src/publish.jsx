import React from "react"
import { beforeHosting, hostTables, onlinePages, putPage, recipeFor, standing, why } from "./online.js"
import { readAgain } from "./trade-store.js"

const many = (n, one, more = one + "s") => `${n.toLocaleString("fr-FR")} ${n > 1 ? more : one}`
const trusted = (run) => (e) => e.isTrusted && run()

/** The pages online for the Tables of an App: `pages` (null until known), and why it could not be read. Nothing is asked while the Tables are only on this computer. */
export function useOnline(db, wanted) {
  const [{ pages, failed }, set] = React.useState({ pages: null, failed: "" })
  const id = wanted && db?.hosted ? db.id : null
  React.useEffect(() => {
    if (!id) return
    let here = true
    onlinePages(id).then((p) => here && set({ pages: p, failed: "" }), (e) => here && set({ pages: null, failed: e.message }))
    return () => { here = false }
  }, [id])
  return { pages: id || pages ? pages : [], failed, put: (p) => set({ pages: p, failed: "" }) }
}

/** The name of a table, in quotes that stay with it. */
const label = (db, key) => `«\u00a0${db.objects.find((o) => o.key === key)?.label ?? key}\u00a0»`
/** What a page shows to whoever has its address, and what it never shows. */
function Shows({ page, db }) {
  const { items } = page
  const seen = items && ["les noms", items.amount && "les prix", items.picture && "les images"].filter(Boolean)
  return (
    <p className="kapg-hint">
      {items ? `Toute personne qui a l’adresse voit ${new Intl.ListFormat("fr").format(seen)} de ${label(db, items.object)}.` : "Toute personne qui a l’adresse voit le formulaire."} Personne n’y voit ce qui est reçu dans {label(db, page.object)}.
    </p>
  )
}

/** Before the first page: the Tables themselves go to a cloud computer. */
function Hosting({ db, card, host, pick }) {
  if (!card) return <p role="status">Lecture…</p>
  const hosts = card.hosts ?? []
  const order = /^https:\/\//.test(card.hosting?.orderUrl ?? "") && card.hosting.orderUrl
  if (!card.can) return <p role="alert">{why(card.reason)}{card.reason === "no-host" && order && <> <a href={order} target="_blank" rel="noreferrer">Get a cloud computer</a></>}</p>
  return (
    <div className="kapg-host">
      <p><b>Tes Tables « {db.name} » vont sur ton ordinateur cloud.</b> {many(card.tables, "table")}, {many(card.rows, "ligne")}. C’est lui qui les garde ensuite ; ici, tu en as une copie à jour et tu continues d’y travailler. Leurs champs ne changent plus tant qu’elles sont en ligne.</p>
      {card.personal?.length > 0 && <p className="kapg-hint">Elles contiennent des données personnelles. Personne d’autre ne les voit tant que tu n’invites personne dans leur app web.</p>}
      {hosts.length > 1
        ? <label>Cloud computer<select value={host} onChange={(e) => pick(e.target.value)}>{hosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
        : <p className="kapg-hint">Cloud computer : {hosts[0]?.name}</p>}
    </div>
  )
}

/** Who opens which page. Only a page for clients can be opened by everybody: the others show rows. */
export function Publish({ app, db, online, children }) {
  const forms = app.pages.filter((p) => p.kind === "form")
  const now = (p) => standing(app, p, online.pages)
  const [want, set] = React.useState({})
  const [card, know] = React.useState(null)
  const [host, pick] = React.useState("")
  const [busy, work] = React.useState("")
  const [notice, say] = React.useState(null)
  const open = (p) => want[p.id] ?? now(p) !== "none"
  React.useEffect(() => {
    if (db.hosted) return
    let here = true
    beforeHosting(db.id).then((c) => { if (here) { know(c); pick(c.hosts?.find((h) => h.id === c.lastHost)?.id ?? c.hosts?.[0]?.id ?? "") } }, (e) => here && say({ bad: true, text: e.message }))
    return () => { here = false }
  }, [db.hosted, db.id])
  const todo = forms.filter((p) => (open(p) ? now(p) !== "same" : now(p) !== "none"))
  const verb = todo.every((p) => !open(p)) && todo.length ? "Unpublish" : todo.every((p) => now(p) === "old") && todo.length ? "Update" : "Publish"
  const ready = todo.length > 0 && online.pages && (db.hosted || (card?.can && host))
  const go = async () => {
    say(null)
    try {
      if (!db.hosted) {
        work("Envoi de tes Tables. Cela peut prendre une minute.")
        await hostTables(db.id, host)
      }
      work("Mise à jour de la page.")
      for (const p of todo) online.put(await putPage(db.id, p.id, open(p) ? recipeFor(app, p) : null))
      set({})
      say({ text: verb === "Unpublish" ? "La page n’est plus en ligne." : "La page est en ligne." })
    } catch (e) {
      say({ bad: true, text: e.message })
    }
    readAgain()
    work("")
  }
  const copy = (url) => navigator.clipboard.writeText(url).then(() => say({ text: "Adresse copiée." }), () => say({ bad: true, text: "L’adresse n’a pas pu être copiée. Ouvre la page et copie-la depuis le navigateur." }))
  return (
    <div className="kapg-pub" data-kb="kybernos-adaptive-ui-publish">
      <div>
        {app.pages.map((p) => {
          const url = online.pages?.find((o) => o.recipe.id === p.id)?.url
          return (
            <div className="kapg-who" key={p.id}>
              <div><b>{p.name}</b>{p.kind !== "form" ? <small>Reste sur ton ordinateur</small> : now(p) === "old" ? <small>En ligne, sans ton dernier changement</small> : url && <small>En ligne</small>}</div>
              {p.kind === "form"
                ? <div className="kapg-seg" role="group" aria-label={`Qui ouvre « ${p.name} »`}>{[[false, "Only me"], [true, "Everyone"]].map(([v, text]) => <button type="button" key={text} aria-pressed={open(p) === v} disabled={Boolean(busy)} onClick={() => set({ ...want, [p.id]: v })}>{text}</button>)}</div>
                : <span>Only me</span>}
              {p.kind === "form" && open(p) && <Shows page={p} db={db} />}
              {url && <div className="kapg-links"><a href={url} target="_blank" rel="noreferrer">View page</a><button type="button" className="quiet" onClick={() => copy(url)}>Copy link</button></div>}
            </div>
          )
        })}
        {!db.hosted && forms.some(open) && <Hosting db={db} card={card} host={host} pick={pick} />}
        {online.failed && <p role="alert">{online.failed}</p>}
        {(todo.length > 0 || !forms.some(open)) && <button type="button" className="main" disabled={!ready || Boolean(busy)} onClick={trusted(go)}>{verb}</button>}
        {(busy || notice) && <p role={notice?.bad && !busy ? "alert" : "status"}>{busy || notice.text}</p>}
      </div>
      {children}
    </div>
  )
}

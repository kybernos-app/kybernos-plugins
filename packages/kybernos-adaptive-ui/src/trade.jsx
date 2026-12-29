import React from "react"
import { submit } from "./draft.js"
import { listPins, savePin, subscribePins } from "./pins.js"
import { ago } from "./provenance.js"
import { Provenance, useNow } from "./provenance.jsx"
import { watchTotals } from "./totals.js"
import { Face } from "./face.jsx"
import { STYLES, faceOf, fitting } from "./styles.js"
import { SIZES, badgeOf, cardOf, nextOf, nextStep, opened, present, shown, sized } from "./trade.js"
import { addWidget, changeWidget, keep, keptFor, moveRow, onKept, onMoved, ownViews, readView, readViews, askPhone } from "./trade-store.js"
import { Full } from "./full.jsx"
import { count } from "./usage.js"
import { codeOf } from "./carry.js"
import { wt, panelLocale as locale, panelWord as word } from "./panel-lang.js"
import css from "./trade.css"

const SIZE = { get small() { return wt("Petit", "Small") }, get medium() { return wt("Moyen", "Medium") }, get large() { return wt("Grand", "Large") } }
const NAMES = { get bar() { return wt("Barres", "Bars") }, get line() { return wt("Courbe", "Line") }, get table() { return wt("Tableau", "Table") } }
const STYLE_EN = { number: "Big number", ring: "Ring", curve: "Curve", split: "Breakdown", ranking: "Ranking", list: "List", steps: "Steps", agenda: "Agenda", activity: "Activity", board: "Board" }
const rawFr = (text) => typeof text === "string" ? text : (text?.fr ?? text?.en ?? "")
const styleName = (s) => wt(STYLES[s]?.fr ?? s, STYLE_EN[s] ?? s)
const pinKey = (view) => JSON.stringify(["kabycard:view", cardOf(view).id])
const pin = (view) => savePin({ key: pinKey(view), title: rawFr(view.name), card: cardOf(view), variant: null })
const isPinned = (view) => {
  try {
    return listPins().some((p) => p.key === pinKey(view))
  } catch {
    return false
  }
}
const usePinned = (view) => React.useSyncExternalStore(subscribePins, () => !!view && isPinned(view), () => false)

/** The definitions of the views there are now, the widgets of the person included; undefined while reading, null when they cannot be read. */
function useViews() {
  React.useEffect(() => {
    const c = new AbortController()
    readViews(c.signal).then(ownViews.set, () => !c.signal.aborted && !ownViews.get() && ownViews.set(null))
    return () => c.abort()
  }, [])
  return React.useSyncExternalStore(ownViews.on, ownViews.get, () => undefined)
}
const isOwn = (view) => view?.kept !== undefined

export function Rows({ head, rows, numeric }) {
  return (
    <div className="ktv-scroll">
      <table>
        <thead>
          <tr>{head.map((h, i) => <th key={i} scope="col" data-n={numeric[i] || undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} data-n={numeric[j] || undefined}>{v}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}

export function Plot({ points, line, text }) {
  const ref = React.useRef(null)
  const [width, resize] = React.useState(480)
  React.useEffect(() => {
    const o = new ResizeObserver(([e]) => resize(Math.max(220, Math.round(e.contentRect.width))))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  const step = width / points.length
  const max = Math.max(1, ...points.map((p) => p.value))
  const x = (i) => step * (i + 0.5)
  const y = (v) => 168 - (v / max) * 138
  const size = Math.max(9, Math.min(13, (step - 4) / (0.56 * Math.max(...points.map((p) => p.label.length)))))
  const fit = Math.floor((step - 4) / (0.56 * size))
  return (
    <svg ref={ref} viewBox={`0 0 ${width} 192`} height="192" role="img" aria-label={points.map((p) => `${p.label} : ${text(p.value)}`).join(", ")}>
      <line x1="0" x2={width} y1="168" y2="168" />
      {line && <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />}
      {points.map((p, i) => (
        <g key={i}>
          <title>{`${p.label} : ${text(p.value)}`}</title>
          {line ? (
            <circle cx={x(i)} cy={y(p.value)} r="4" />
          ) : (
            <rect x={x(i) - Math.min(28, step * 0.3)} width={Math.min(56, step * 0.6)} y={y(p.value)} height={168 - y(p.value)} rx="4" />
          )}
          <text className="ktv-v" x={x(i)} y={y(p.value) - 8}>{text(p.value)}</text>
          <text x={x(i)} y="186" style={{ fontSize: size }}>{p.label.length > fit ? p.label.slice(0, Math.max(1, fit - 1)) + "…" : p.label}</text>
        </g>
      ))}
    </svg>
  )
}

// No button here says « pouce », « like » or « thumb »: the core hides every button so named in a chat (the shell's own message ratings).
const Thumb = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.2 7.4a2.5 2.5 0 0 1-2.5 2.3H7" />
  </svg>
)

const ASK = {
  get figures() {
    return wt("Sur la carte de mon métier affichée ici, un chiffre me semble faux. Demande-moi lequel, puis relis mes Tables pour le vérifier. Ne change rien.", "On the business card shown here, one figure looks wrong to me. Ask me which one, then re-read my Tables to check it. Change nothing.")
  },
  get card() {
    return wt("La carte de mon métier affichée ici n’est pas celle que je voulais. Demande-moi ce que je veux voir.", "The business card shown here is not the one I wanted. Ask me what I want to see.")
  },
}

/** The rows of a view, read while the page is visible and again as soon as one of them moved. */
export function useRead(view, ask = readView) {
  const [read, set] = React.useState({ all: null, at: 0, failed: false })
  React.useEffect(() => {
    if (!view) return
    // `undefined` only says that the page was hidden or shown again: what is on screen stays, with its age.
    const watcher = watchTotals({
      seconds: 60,
      read: (signal) => ask(view, signal),
      publish: (r) => r !== undefined && set((was) => (r ? { all: r.data, at: r.at, failed: false } : { ...was, failed: true })),
    })
    const off = onMoved(watcher.again)
    return () => {
      off()
      watcher.stop()
    }
  }, [view])
  return read
}

/** The rows this session moved, the last one first to come back. `move(moves, id, who, next)` takes one to its next step. */
export function useUndo() {
  const [done, remember] = React.useState([])
  const [busy, work] = React.useState(null)
  const [notice, say] = React.useState("")
  const go = async (moves, id, from, to, then) => {
    work(id)
    say("")
    try {
      await moveRow(moves, id, from, to)
      then()
    } catch (e) {
      say(e.message)
    }
    work(null)
  }
  const last = done.at(-1)
  return {
    busy: busy !== null, last, said: notice || (last && `${last.who} : ${last.label}`),
    move: (moves, id, who, next) => go(moves, id, next.from, next.to, () => remember((d) => [...d, { moves, id, who, ...next }])),
    undo: () => go(last.moves, last.id, last.to, last.from, () => remember((d) => d.slice(0, -1))),
  }
}

/** The buttons of a widget. */
function useMoves(all, allowed) {
  const { busy, last, said, move, undo } = useUndo()
  const table = all?.list
  const name = (row) => shown(table.columns.find((c) => c.type === "text") ?? table.columns[0], row[(table.columns.find((c) => c.type === "text") ?? table.columns[0]).key], locale())
  const act = allowed && table?.moves
    ? (i) => {
        const row = table.rows[i]
        const next = nextStep(table.moves, row)
        if (!next) return null
        const { moves } = table
        const id = table.ids[i]
        const who = name(row)
        return { label: next.label, title: wt(`${who} : passer à « ${next.label} »`, `${who}: move to “${next.label}”`), busy, run: (e) => e.isTrusted && move(moves, id, who, next) }
      }
    : undefined
  const bar = said && (
    <div className="ktv-undo" role="status">
      <span>{said}</span>
      {last && <button type="button" disabled={busy} onClick={undo}>{wt("Annuler", "Cancel")}</button>}
    </div>
  )
  return { act, bar }
}

/** What the buttons will do, in the words of the table, before the person says yes. Nothing changes a row until then. */
function Allow({ list: table, run }) {
  const { by, steps } = table.moves
  const words = steps.map((k) => by.options.find((o) => o.key === k).label)
  return (
    <div className="ktv-carry" data-kb="kybernos-adaptive-ui-allow">
      <b>{wt("Autoriser les boutons de ce widget ?", "Allow this widget’s buttons?")}</b>
      <p className="ktv-hint">{wt("Un bouton fait passer une ligne à l’étape suivante dans tes Tables : ", "A button moves one row to the next step in your Tables: ")}{words.join(" → ")}.{wt(" Il ne change que « ", " It only changes “")}{by.label}{wt(" », une ligne à la fois, quand tu appuies. Tu peux annuler juste après.", "”, one row at a time, when you press it. You can undo right after.")}</p>
      <div className="ktv-do"><button type="button" className="main" onClick={run}>{wt("Autoriser", "Allow")}</button></div>
    </div>
  )
}

/** One ready view (1.5): its definition comes from the theme, its figures from the person's Tables, read by this card. */
export function View({ node, readonly, host, board = false }) {
  const views = useViews()
  const view = views?.find((v) => v.id === node.view)
  const { all, at, failed } = useRead(view)
  const own = isOwn(view)
  const data = own ? sized(all, view.size) : all
  const { act, bar } = useMoves(all, own && view.allowed)
  const [full, open] = React.useState(false)
  const [wish, change] = React.useState(null)
  const [asking, ask] = React.useState(false)
  const [choosing, choose] = React.useState(false)
  const [sharing, share] = React.useState(false)
  const [notice, say] = React.useState("")
  const raised = React.useSyncExternalStore(onKept, () => keptFor(node.view), () => null)
  // The presentation of a widget of the person is in its recipe, on the computer; the one of a theme's view is in this browser.
  const [liked, like] = React.useState(null)
  const kept = own ? liked : raised
  const pinned = usePinned(view)
  const now = useNow()

  // What the person just asked Kaby for comes after an earlier press on this card.
  React.useEffect(() => change(null), [node.show])

  if (views === undefined) return <p role="status">{wt("Lecture de la vue…", "Reading the view…")}</p>
  if (views === null) return <p role="alert">{wt("Cette vue se lit dans Kybernos sur ton ordinateur, connecté à ton compte.", "This view is read in Kybernos on your computer, connected to your account.")}</p>
  if (!view) return <p role="status">{node.view.startsWith("mine:") ? wt("Ce widget n’existe plus. Demande à Kaby de le refaire.", "This widget no longer exists. Ask Kaby to make it again.") : wt("Cette vue venait d’un thème qui n’est plus installé.", "This view came from a theme that is no longer installed.")}</p>

  const face = own && view.style ? faceOf(all, { style: view.style, title: view.name, size: view.size }) : null
  const looks = own ? fitting(all) : []
  const chart = face ? null : data?.chart
  const show = chart && present(chart.show, wish, node.show, kept)
  const origin = own ? (view.kept ? wt("Dans Mes widgets", "In My widgets") : wt("Créé pour toi, pas encore gardé", "Made for you, not kept yet")) : !chart || show === (kept ?? chart.show[0])
    ? kept && chart ? wt(`Ta présentation : ${NAMES[kept].toLowerCase()}`, `Your view: ${NAMES[kept].toLowerCase()}`) : wt(`Vue du métier ${word(view.theme)}`, `${word(view.theme)} business view`)
    : wt("Présentation changée pour cette carte seulement", "View changed for this card only")
  const attempt = (work, done) => {
    try {
      work()
      say(done)
    } catch (e) {
      say(e?.message?.length > 12 && e.name === "Error" ? e.message : wt("Ce navigateur refuse d’enregistrer ce choix.", "This browser refuses to save this choice."))
    }
  }
  const tellWidget = async (op, look, done) => {
    ask(false)
    try {
      await changeWidget(view, op, look)
      if (op === "keep" || op === "remove") count(op === "keep" ? "kept" : "removed", "View")
      say(done)
    } catch (e) {
      say(e.message)
    }
  }
  const allow = async (e) => {
    if (!e.isTrusted) return
    try {
      if (!view.kept) await changeWidget(view, "keep")
      await changeWidget(view, "allow")
      say(view.kept ? wt("Autorisé.", "Allowed.") : wt("Autorisé. Le widget est gardé dans Mes widgets.", "Allowed. The widget is kept in My widgets."))
    } catch (e) {
      say(e.message)
    }
  }
  const up = () => {
    ask(false)
    if (own) return like(show), tellWidget("look", { show }, wt("Retenu. Ce widget s’ouvrira comme ça.", "Kept. This widget will open like this."))
    if (kept === show) {
      change(show)
      attempt(() => keep(view.id, null), wt("Oublié. La prochaine fois, la vue du métier reviendra.", "Forgotten. Next time, the business view will return."))
    } else attempt(() => keep(view.id, show), wt("Retenu. La prochaine fois, cette vue s’ouvrira comme ça. Reclique sur le pouce pour annuler.", "Kept. Next time, this view will open like this. Press it again to undo."))
  }
  const other = () => {
    ask(false)
    count("down_look", "View")
    change(nextOf(chart.show, show))
    if (kept && !own) attempt(() => keep(view.id, null), wt("Voici une autre présentation. L’ancienne est oubliée. Lève le pouce si celle-ci te va.", "Here is another view. The previous one is forgotten. Approve it if this one suits you."))
    else say(wt("Voici une autre présentation. Lève le pouce si elle te va.", "Here is another view. Approve it if it suits you."))
  }
  const tell = (text, event) => async (e) => {
    if (!e.isTrusted) return
    ask(false)
    count(event, "View")
    try {
      await submit(host.ctx, host.sessionId, text)
      say(wt("Kaby te répond dans le chat.", "Kaby replies in the chat."))
    } catch {
      say(wt("Le message n’est pas parti. Dis-le à Kaby dans le chat.", "The message was not sent. Tell Kaby in the chat."))
    }
  }
  const choices = [
    (chart?.show.length > 1 || looks.length > 1) && [wt("La présentation", "The view"), looks.length > 1 ? () => { ask(false); count("down_look", "View"); choose(true) } : other],
    host && [wt("Les chiffres", "The figures"), tell(ASK.figures, "down_figures")],
    host && [wt("Ce n’est pas la bonne carte", "This is not the right card"), tell(ASK.card, "down_card")],
  ].filter(Boolean)
  const ready = data?.status === "ready"
  const amount = (v) => (chart?.field ? shown(chart.field, v, locale()) : v.toLocaleString(locale()))

  return (
    <div className="ktv" data-kb="kybernos-adaptive-ui-view" data-view={view.id} data-size={own ? view.size : undefined} data-status={data?.status ?? "reading"} data-show={show}>
      <style>{css}</style>
      <Provenance badge={badgeOf({ data, at, failed }, ago(at, now, locale()), locale())} live />
      {!readonly && !face && <h3 className="ktv-title">{word(view.name)}</h3>}
      {own && ready && !readonly && (
        <div className="ktv-seg ktv-size" role="group" aria-label={wt("Taille du widget", "Widget size")}>
          {SIZES.map((s) => (
            <button type="button" key={s} aria-pressed={s === view.size} onClick={() => s !== view.size && tellWidget("look", { size: s }, "")}>{SIZE[s]}</button>
          ))}
        </div>
      )}
      {face && <Face face={face} size={view.size} age={ago(at, now, locale())} act={act} open={() => open(true)} />}
      {own && bar}
      {own && all?.list?.moves && !view.allowed && <Allow list={all.list} run={allow} />}
      {full && <FullView view={view} close={() => open(false)} />}
      {choosing && looks.length > 0 && (
        <div className="kf-looks" role="group" aria-label={wt("Style du widget", "Widget style")}>
          {[...looks, null].map((s) => (
            <button type="button" key={s ?? "full"} aria-pressed={s === (face ? view.style : null)} onClick={() => tellWidget("look", { style: s }, "")}>{s ? styleName(s) : wt("En détail", "In detail")}</button>
          ))}
        </div>
      )}
      {data && !ready && (
        <>
          <p>{data.status === "empty" ? wt("Tes Tables sont encore vides : il n’y a rien à montrer.", "Your Tables are still empty: there is nothing to show yet.") : own ? wt("Je ne trouve plus les Tables de ce widget.", "I can no longer find the Tables for this widget.") : wt("Je ne trouve pas les Tables de ce métier.", "I cannot find the Tables for this business.")}</p>
          <p className="ktv-hint">{wt("Remplis-les, ou demande à Kaby d’importer un fichier. La vue se remplira toute seule.", "Fill them, or ask Kaby to import a file. The view will fill itself.")}</p>
          {typeof window.__KB_OPEN__ === "function" && (
            <div className="ktv-act">
              <button type="button" className="main" onClick={() => window.__KB_OPEN__({ view: "tables" })}>{wt("Ouvrir mes Tables", "Open my Tables")}</button>
            </div>
          )}
        </>
      )}
      {ready && (
        <>
          {!face && data.metrics.length > 0 && (
            <dl className="ktv-kpis">
              {data.metrics.map((m, i) => (
                <div key={i}>
                  <dd>{m.field ? shown(m.field, m.value, locale()) : m.value.toLocaleString(locale())}</dd>
                  <dt>{word(m.label)}</dt>
                </div>
              ))}
            </dl>
          )}
          {chart && (
            <section>
              <div className="ktv-bar">
                <h4>{word(chart.title)}</h4>
                {chart.show.length > 1 && (
                  <div className="ktv-seg" role="group" aria-label={wt("Présentation", "View")}>
                    {chart.show.map((s) => (
                      <button type="button" key={s} aria-pressed={s === show} onClick={() => { change(s); say("") }}>{NAMES[s]}</button>
                    ))}
                  </div>
                )}
              </div>
              {show === "table" ? (
                <Rows head={[chart.label, chart.field?.label ?? wt("Nombre", "Count")]} numeric={[false, true]} rows={chart.points.map((p) => [p.name ?? p.label, amount(p.value)])} />
              ) : (
                <Plot points={chart.points} line={show === "line"} text={amount} />
              )}
              {chart.none > 0 && <p className="ktv-hint">{wt(`${chart.none} sans « ${chart.label} », hors du graphique.`, `${chart.none} without “${chart.label}”, outside the chart.`)}</p>}
            </section>
          )}
          {!face && data.list && (
            <section>
              <h4>{word(data.list.title)}</h4>
              {data.list.rows.length ? (
                <Rows
                  head={data.list.columns.map((c) => c.label)}
                  numeric={data.list.columns.map((c) => ["number", "money"].includes(c.type))}
                  rows={data.list.rows.map((r) => data.list.columns.map((c) => shown(c, r[c.key], locale())))}
                />
              ) : (
                <p className="ktv-hint">{wt("Rien en ce moment.", "Nothing right now.")}</p>
              )}
              {data.list.total > data.list.rows.length && <p className="ktv-hint">{wt(`${data.list.rows.length} sur ${data.list.total}.`, `${data.list.rows.length} of ${data.list.total}.`)}</p>}
            </section>
          )}
          {data.samples > 0 && data.samples < data.rows && <p className="ktv-hint">{wt(`${data.samples} lignes sur ${data.rows} sont des exemples fournis avec le thème.`, `${data.samples} of ${data.rows} rows are examples provided with the theme.`)}</p>}
          {data.unknown > 0 && <p className="ktv-hint">{wt(`${data.unknown} lignes sur ${data.rows} viennent d’une ancienne base : elles peuvent être des exemples.`, `${data.unknown} of ${data.rows} rows come from an old database: they may be examples.`)}</p>}
          {data.broken > 0 && <p className="ktv-hint">{wt("Une partie de cette vue manque : tes Tables n’ont plus le champ qu’elle lit.", "Part of this view is missing: your Tables no longer have the field it reads.")}</p>}
          {data.partial && <p className="ktv-hint">{wt("Table très longue : seules les premières lignes sont comptées.", "Very long table: only the first rows are counted.")}</p>}
        </>
      )}
      {asking && (
        <div className="ktv-ask" role="group" aria-label={wt("Qu’est-ce qui ne va pas ?", "What’s wrong?")}>
          <p>{wt("Qu’est-ce qui ne va pas ?", "What’s wrong?")}</p>
          {choices.map(([label, run]) => <button type="button" key={label} onClick={run}>{label}</button>)}
        </div>
      )}
      <div className="ktv-foot">
        <span>{origin}</span>
        <span>
          {ready && chart?.show.length > 1 && (
            <button type="button" className="ktv-thumb" aria-pressed={kept === show} aria-label={wt("Garder cette présentation", "Keep this view")} title={wt("Garder cette présentation", "Keep this view")} onClick={up}><Thumb /></button>
          )}
          {ready && looks.length > 1 && <button type="button" aria-expanded={choosing} onClick={() => choose(!choosing)}>{wt("Style", "Style")}</button>}
          {ready && choices.length > 0 && (
            <button type="button" className="ktv-thumb ktv-down" aria-pressed={asking} aria-expanded={asking} aria-label={wt("Quelque chose ne va pas", "Something is wrong")} title={wt("Quelque chose ne va pas", "Something is wrong")} onClick={() => ask(!asking)}><Thumb /></button>
          )}
          {own && ready && <button type="button" onClick={() => open(true)}>{wt("Plein écran", "Full screen")}</button>}
          {own && view.allowed && board && <button type="button" onClick={() => tellWidget("forbid", {}, wt("Les boutons sont retirés.", "Buttons removed."))}>{wt("Retirer les boutons", "Remove buttons")}</button>}
          {own && (view.kept ? board && <><button type="button" aria-expanded={sharing} onClick={() => share(!sharing)}>{wt("Partager", "Share")}</button><button type="button" onClick={() => tellWidget("remove", {}, "")}>{wt("Retirer", "Remove")}</button></> : !readonly && <button type="button" className="main" onClick={() => tellWidget("keep", {}, wt("Gardé. Tu le retrouves dans Mes widgets.", "Kept. Find it in My widgets."))}>{wt("Garder", "Keep")}</button>)}
          {!own && !readonly && (pinned ? <small>{wt("Dans Mes widgets", "In My widgets")}</small> : <button type="button" onClick={() => attempt(() => pin(view), wt("Ajoutée à Mes widgets.", "Added to My widgets."))}>{wt("Épingler", "Pin")}</button>)}
        </span>
      </div>
      {sharing && <Share view={view} />}
      <p className="ktv-say" role="status">{notice}</p>
    </div>
  )
}

/** The same widget, the same rows, over the whole window: the mini-app. */
function FullView({ view, close }) {
  const whole = React.useMemo(() => opened(view), [view])
  const { all, at, failed } = useRead(whole)
  const { act, bar } = useMoves(all, view.allowed)
  return <Full title={word(view.name)} data={all} badge={<Provenance badge={badgeOf({ data: all, at, failed }, ago(at, useNow(), locale()), locale())} live />} act={act} bar={bar} close={close} />
}

/** The widget goes as one line of text, by the way the person already talks to their team. Nothing is sent from here. */
function Share({ view }) {
  const [say, tell] = React.useState("")
  const code = codeOf(view)
  return (
    <div className="ktv-carry" data-kb="kybernos-adaptive-ui-share">
      <b>{wt("Donner ce widget à ton équipe", "Share this widget with your team")}</b>
      <div className="ktv-two">
        <div><b>{wt("Ce qui part", "What is shared")}</b><p>{wt("Le nom du widget et ce qu’il affiche", "The widget name and what it shows")}</p></div>
        <div><b>{wt("Ce qui reste chez toi", "What stays with you")}</b><p>{wt("Les lignes de tes Tables", "Your Tables rows")}</p></div>
      </div>
      <p className="ktv-hint">{wt("Copie le code, puis colle-le dans « Mes widgets » sur l’ordinateur cloud de l’équipe ou chez un collègue. Le widget y lira les Tables de cet ordinateur-là.", "Copy the code, then paste it into “My widgets” on the team’s cloud computer or on a colleague’s. The widget will read that computer’s Tables.")}</p>
      <input readOnly value={code} aria-label={wt("Code du widget", "Widget code")} onFocus={(e) => e.target.select()} />
      <div className="ktv-do"><button type="button" className="main" onClick={() => navigator.clipboard.writeText(code).then(() => tell(wt("Code copié.", "Code copied.")), () => tell(wt("La copie n’a pas marché. Sélectionne le code et copie-le.", "Copy failed. Select the code and copy it.")))}>{wt("Copier le code", "Copy code")}</button></div>
      <p className="ktv-say" role="status">{say}</p>
    </div>
  )
}

/** In « My widgets »: a widget someone gave. Pasting it is the choice, it is kept at once. */
export function AddReceived() {
  const [open, show] = React.useState(false)
  const [code, type] = React.useState("")
  const [busy, work] = React.useState(false)
  const [say, tell] = React.useState("")
  const add = async (e) => {
    e.preventDefault()
    work(true)
    try {
      await addWidget(code)
      type("")
      tell(wt("Ajouté. Il est dans « Créés pour toi ».", "Added. It is in “Made for you”."))
    } catch (e) {
      tell(e.message)
    }
    work(false)
  }
  return (
    <div className="ktv ktv-given" data-kb="kybernos-adaptive-ui-given">
      <style>{css}</style>
      <button type="button" aria-expanded={open} onClick={() => show(!open)}>{wt("Ajouter un widget reçu", "Add a received widget")}</button>
      {open && (
        <form className="ktv-carry" onSubmit={add}>
          <label>{wt("Code du widget", "Widget code")}<input value={code} onChange={(e) => { type(e.target.value); tell("") }} placeholder="kaby-widget-1:…" autoComplete="off" spellCheck={false} /></label>
          <p className="ktv-hint">{wt("Il lira les Tables de cet ordinateur. Tous ceux qui ouvrent cet ordinateur le verront.", "It will read this computer's Tables. Everyone who opens this computer will see it.")}</p>
          <div className="ktv-do"><button className="main" disabled={busy || !code.trim()}>{wt("Ajouter", "Add")}</button></div>
        </form>
      )}
      <p className="ktv-say" role="status">{say}</p>
    </div>
  )
}

const clock = (at) => new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })
/** The same widgets on the person's phone. The code is the key: it shows when it is asked for, and goes away. */
function OnPhone() {
  const [phone, set] = React.useState(null)
  const [open, show] = React.useState(false)
  const [busy, work] = React.useState(false)
  const [say, tell] = React.useState("")
  React.useEffect(() => { askPhone("state").then(set, () => {}) }, [])
  if (!phone) return null
  const ask = async (op) => {
    work(true)
    tell("")
    try {
      set(await askPhone(op))
      show(op === "connect")
      if (op === "disconnect") tell(wt("C’est arrêté. Ton téléphone ne reçoit plus rien.", "Stopped. Your phone no longer receives anything."))
    } catch (e) {
      tell(e.message)
    }
    work(false)
  }
  return (
    <div className="ktv-phone" data-kb="kybernos-adaptive-ui-phone">
      <b>{wt("Sur ton téléphone", "On your phone")}</b>
      <p className="ktv-hint">{phone.on ? (phone.error ? wt("Le dernier envoi n’a pas marché. Il reprend tout seul.", "The last send failed. It will retry on its own.") : phone.sent ? wt(`Dernier envoi à ${clock(phone.sent)}. Les chiffres partent tant que Kybernos est ouvert.`, `Last sent at ${clock(phone.sent)}. Figures are sent while Kybernos is open.`) : wt("Les chiffres partent dans quelques minutes.", "Figures will be sent in a few minutes.")) : wt("Retrouve ces widgets sur l’écran de ton téléphone. Les chiffres partent chiffrés : seul ton téléphone peut les lire.", "Find these widgets on your phone screen. Figures are sent encrypted: only your phone can read them.")}</p>
      {phone.on && open && (
        <div className="ktv-code">
          <div role="img" aria-label={wt("Code à scanner avec ton téléphone", "Code to scan with your phone")} dangerouslySetInnerHTML={{ __html: phone.qr }} />
          <p>{wt("Scanne ce code avec l’appareil photo de ton téléphone, où l’app Kybernos est installée. Ne le montre à personne : il permet de lire tes widgets.", "Scan this code with your phone camera where the Kybernos app is installed. Never show it to anyone: it gives access to your widgets.")}</p>
        </div>
      )}
      <div className="ktv-do">
        {!phone.on && <button type="button" className="main" disabled={busy} onClick={() => ask("connect")}>{wt("Connecter mon téléphone", "Connect my phone")}</button>}
        {phone.on && open && <button type="button" onClick={() => navigator.clipboard.writeText(phone.code).then(() => tell(wt("Code copié.", "Code copied.")), () => tell(wt("La copie n’a pas marché.", "Copy failed.")))}>{wt("Copier le code", "Copy code")}</button>}
        {phone.on && <button type="button" aria-expanded={open} onClick={() => show(!open)}>{open ? wt("Cacher le code", "Hide code") : wt("Afficher le code", "Show code")}</button>}
        {phone.on && <button type="button" disabled={busy} onClick={() => ask("disconnect")}>{wt("Arrêter", "Stop")}</button>}
      </div>
      <p className="ktv-say" role="status">{say}</p>
    </div>
  )
}

/** In « My widgets »: what Kaby made for the person and they kept, from the computer, so the same in every browser. */
export function OwnWidgets() {
  const kept = (useViews() ?? []).filter((v) => v.kept)
  if (!kept.length) return null
  return (
    <div className="ktv ktv-own" data-kb="kybernos-adaptive-ui-own">
      <style>{css}</style>
      <h3>{wt("Créés pour toi", "Made for you")}</h3>
      {kept.map((v) => <section className="kp-tile" key={v.id}><View node={{ view: v.id }} board /></section>)}
      <OnPhone />
    </div>
  )
}

/** In « My widgets »: the views of the installed themes that are not there yet. Nothing is added without a press. */
export function ReadyViews() {
  const views = useViews()
  const [error, setError] = React.useState("")
  const [, refresh] = React.useReducer((n) => n + 1, 0)
  React.useEffect(() => subscribePins(refresh), [])
  const off = (views ?? []).filter((v) => !isOwn(v) && !isPinned(v))
  if (!off.length) return null
  const themes = [...new Set(off.map((v) => word(v.theme)))]
  return (
    <div className="ktv ktv-ready" data-kb="kybernos-adaptive-ui-ready">
      <style>{css}</style>
      <h3>{wt("Vues prêtes pour ton métier", "Ready-made views for your work")}</h3>
      <p className="ktv-hint">{wt("Fournies par ton thème, remplies avec tes Tables.", "Provided by your theme, filled with your Tables.")}</p>
      {themes.map((theme) => (
        <section key={theme}>
          <h4>{theme}</h4>
          <ul>
            {off.filter((v) => word(v.theme) === theme).map((v) => (
              <li key={v.id}>
                <div><b>{word(v.name)}</b><small>{word(v.desc)}</small></div>
                <button
                  type="button"
                  aria-label={wt(`Ajouter ${word(v.name)}`, `Add ${word(v.name)}`)}
                  onClick={() => {
                    try {
                      pin(v)
                      setError("")
                    } catch (e) {
                      setError(e.message)
                    }
                  }}
                >
                  {wt("Ajouter", "Add")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

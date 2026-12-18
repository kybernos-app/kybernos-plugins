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
import css from "./trade.css"

const SIZE = { small: "Petit", medium: "Moyen", large: "Grand" }
const NAMES = { bar: "Barres", line: "Courbe", table: "Tableau" }
// This module speaks French only for now: one language per card, whatever the theme also offers.
const word = (text) => text.fr
const locale = "fr-FR"
const pinKey = (view) => JSON.stringify(["kabycard:view", cardOf(view).id])
const pin = (view) => savePin({ key: pinKey(view), title: word(view.name), card: cardOf(view), variant: null })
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
  figures: "Sur la carte de mon métier affichée ici, un chiffre me semble faux. Demande-moi lequel, puis relis mes Tables pour le vérifier. Ne change rien.",
  card: "La carte de mon métier affichée ici n’est pas celle que je voulais. Demande-moi ce que je veux voir.",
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
  const name = (row) => shown(table.columns.find((c) => c.type === "text") ?? table.columns[0], row[(table.columns.find((c) => c.type === "text") ?? table.columns[0]).key], locale)
  const act = allowed && table?.moves
    ? (i) => {
        const row = table.rows[i]
        const next = nextStep(table.moves, row)
        if (!next) return null
        const { moves } = table
        const id = table.ids[i]
        const who = name(row)
        return { label: next.label, title: `${who} : passer à « ${next.label} »`, busy, run: (e) => e.isTrusted && move(moves, id, who, next) }
      }
    : undefined
  const bar = said && (
    <div className="ktv-undo" role="status">
      <span>{said}</span>
      {last && <button type="button" disabled={busy} onClick={undo}>Annuler</button>}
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
      <b>Autoriser les boutons de ce widget ?</b>
      <p className="ktv-hint">Un bouton fait passer une ligne à l’étape suivante dans tes Tables : {words.join(" → ")}. Il ne change que « {by.label} », une ligne à la fois, quand tu appuies. Tu peux annuler juste après.</p>
      <div className="ktv-do"><button type="button" className="main" onClick={run}>Autoriser</button></div>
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

  if (views === undefined) return <p role="status">Lecture de la vue…</p>
  if (views === null) return <p role="alert">Cette vue se lit dans Kybernos sur ton ordinateur, connecté à ton compte.</p>
  if (!view) return <p role="status">{node.view.startsWith("mine:") ? "Ce widget n’existe plus. Demande à Kaby de le refaire." : "Cette vue venait d’un thème qui n’est plus installé."}</p>

  const face = own && view.style ? faceOf(all, { style: view.style, title: view.name, size: view.size }) : null
  const looks = own ? fitting(all) : []
  const chart = face ? null : data?.chart
  const show = chart && present(chart.show, wish, node.show, kept)
  const origin = own ? (view.kept ? "Dans My widgets" : "Créé pour toi, pas encore gardé") : !chart || show === (kept ?? chart.show[0])
    ? kept && chart ? `Ta présentation : ${NAMES[kept].toLowerCase()}` : `Vue du métier ${word(view.theme)}`
    : "Présentation changée pour cette carte seulement"
  const attempt = (work, done) => {
    try {
      work()
      say(done)
    } catch (e) {
      say(e?.message?.length > 12 && e.name === "Error" ? e.message : "Ce navigateur refuse d’enregistrer ce choix.")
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
      say(view.kept ? "Autorisé." : "Autorisé. Le widget est gardé dans My widgets.")
    } catch (e) {
      say(e.message)
    }
  }
  const up = () => {
    ask(false)
    if (own) return like(show), tellWidget("look", { show }, "Retenu. Ce widget s’ouvrira comme ça.")
    if (kept === show) {
      change(show)
      attempt(() => keep(view.id, null), "Oublié. La prochaine fois, la vue du métier reviendra.")
    } else attempt(() => keep(view.id, show), "Retenu. La prochaine fois, cette vue s’ouvrira comme ça. Reclique sur le pouce pour annuler.")
  }
  const other = () => {
    ask(false)
    count("down_look", "View")
    change(nextOf(chart.show, show))
    if (kept && !own) attempt(() => keep(view.id, null), "Voici une autre présentation. L’ancienne est oubliée. Lève le pouce si celle-ci te va.")
    else say("Voici une autre présentation. Lève le pouce si elle te va.")
  }
  const tell = (text, event) => async (e) => {
    if (!e.isTrusted) return
    ask(false)
    count(event, "View")
    try {
      await submit(host.ctx, host.sessionId, text)
      say("Kaby te répond dans le chat.")
    } catch {
      say("Le message n’est pas parti. Dis-le à Kaby dans le chat.")
    }
  }
  const choices = [
    (chart?.show.length > 1 || looks.length > 1) && ["La présentation", looks.length > 1 ? () => { ask(false); count("down_look", "View"); choose(true) } : other],
    host && ["Les chiffres", tell(ASK.figures, "down_figures")],
    host && ["Ce n’est pas la bonne carte", tell(ASK.card, "down_card")],
  ].filter(Boolean)
  const ready = data?.status === "ready"
  const amount = (v) => (chart?.field ? shown(chart.field, v, locale) : v.toLocaleString(locale))

  return (
    <div className="ktv" data-kb="kybernos-adaptive-ui-view" data-view={view.id} data-size={own ? view.size : undefined} data-status={data?.status ?? "reading"} data-show={show}>
      <style>{css}</style>
      <Provenance badge={badgeOf({ data, at, failed }, ago(at, now))} live />
      {!readonly && !face && <h3 className="ktv-title">{word(view.name)}</h3>}
      {own && ready && !readonly && (
        <div className="ktv-seg ktv-size" role="group" aria-label="Taille du widget">
          {SIZES.map((s) => (
            <button type="button" key={s} aria-pressed={s === view.size} onClick={() => s !== view.size && tellWidget("look", { size: s }, "")}>{SIZE[s]}</button>
          ))}
        </div>
      )}
      {face && <Face face={face} size={view.size} age={ago(at, now)} act={act} open={() => open(true)} />}
      {own && bar}
      {own && all?.list?.moves && !view.allowed && <Allow list={all.list} run={allow} />}
      {full && <FullView view={view} close={() => open(false)} />}
      {choosing && looks.length > 0 && (
        <div className="kf-looks" role="group" aria-label="Style du widget">
          {[...looks, null].map((s) => (
            <button type="button" key={s ?? "full"} aria-pressed={s === (face ? view.style : null)} onClick={() => tellWidget("look", { style: s }, "")}>{s ? STYLES[s].fr : "En détail"}</button>
          ))}
        </div>
      )}
      {data && !ready && (
        <>
          <p>{data.status === "empty" ? "Tes Tables sont encore vides : il n’y a rien à montrer." :  own ? "Je ne trouve plus les Tables de ce widget." : "Je ne trouve pas les Tables de ce métier."}</p>
          <p className="ktv-hint">Remplis-les, ou demande à Kaby d’importer un fichier. La vue se remplira toute seule.</p>
          {typeof window.__KB_OPEN__ === "function" && (
            <div className="ktv-act">
              <button type="button" className="main" onClick={() => window.__KB_OPEN__({ view: "tables" })}>Ouvrir mes Tables</button>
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
                  <dd>{m.field ? shown(m.field, m.value, locale) : m.value.toLocaleString(locale)}</dd>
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
                  <div className="ktv-seg" role="group" aria-label="Présentation">
                    {chart.show.map((s) => (
                      <button type="button" key={s} aria-pressed={s === show} onClick={() => { change(s); say("") }}>{NAMES[s]}</button>
                    ))}
                  </div>
                )}
              </div>
              {show === "table" ? (
                <Rows head={[chart.label, chart.field?.label ?? "Nombre"]} numeric={[false, true]} rows={chart.points.map((p) => [p.name ?? p.label, amount(p.value)])} />
              ) : (
                <Plot points={chart.points} line={show === "line"} text={amount} />
              )}
              {chart.none > 0 && <p className="ktv-hint">{chart.none} sans « {chart.label} », hors du graphique.</p>}
            </section>
          )}
          {!face && data.list && (
            <section>
              <h4>{word(data.list.title)}</h4>
              {data.list.rows.length ? (
                <Rows
                  head={data.list.columns.map((c) => c.label)}
                  numeric={data.list.columns.map((c) => ["number", "money"].includes(c.type))}
                  rows={data.list.rows.map((r) => data.list.columns.map((c) => shown(c, r[c.key], locale)))}
                />
              ) : (
                <p className="ktv-hint">Rien en ce moment.</p>
              )}
              {data.list.total > data.list.rows.length && <p className="ktv-hint">{data.list.rows.length} sur {data.list.total}.</p>}
            </section>
          )}
          {data.samples > 0 && data.samples < data.rows && <p className="ktv-hint">{data.samples} lignes sur {data.rows} sont des exemples fournis avec le thème.</p>}
          {data.unknown > 0 && <p className="ktv-hint">{data.unknown} lignes sur {data.rows} viennent d’une ancienne base : elles peuvent être des exemples.</p>}
          {data.broken > 0 && <p className="ktv-hint">Une partie de cette vue manque : tes Tables n’ont plus le champ qu’elle lit.</p>}
          {data.partial && <p className="ktv-hint">Table très longue : seules les premières lignes sont comptées.</p>}
        </>
      )}
      {asking && (
        <div className="ktv-ask" role="group" aria-label="Qu’est-ce qui ne va pas ?">
          <p>Qu’est-ce qui ne va pas ?</p>
          {choices.map(([label, run]) => <button type="button" key={label} onClick={run}>{label}</button>)}
        </div>
      )}
      <div className="ktv-foot">
        <span>{origin}</span>
        <span>
          {ready && chart?.show.length > 1 && (
            <button type="button" className="ktv-thumb" aria-pressed={kept === show} aria-label="Garder cette présentation" title="Garder cette présentation" onClick={up}><Thumb /></button>
          )}
          {ready && looks.length > 1 && <button type="button" aria-expanded={choosing} onClick={() => choose(!choosing)}>Style</button>}
          {ready && choices.length > 0 && (
            <button type="button" className="ktv-thumb ktv-down" aria-pressed={asking} aria-expanded={asking} aria-label="Quelque chose ne va pas" title="Quelque chose ne va pas" onClick={() => ask(!asking)}><Thumb /></button>
          )}
          {own && ready && <button type="button" onClick={() => open(true)}>Plein écran</button>}
          {own && view.allowed && board && <button type="button" onClick={() => tellWidget("forbid", {}, "Les boutons sont retirés.")}>Retirer les boutons</button>}
          {own && (view.kept ? board && <><button type="button" aria-expanded={sharing} onClick={() => share(!sharing)}>Partager</button><button type="button" onClick={() => tellWidget("remove", {}, "")}>Retirer</button></> : !readonly && <button type="button" className="main" onClick={() => tellWidget("keep", {}, "Gardé. Tu le retrouves dans My widgets.")}>Garder</button>)}
          {!own && !readonly && (pinned ? <small>Dans My widgets</small> : <button type="button" onClick={() => attempt(() => pin(view), "Ajoutée à My widgets.")}>Épingler</button>)}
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
  return <Full title={word(view.name)} data={all} badge={<Provenance badge={badgeOf({ data: all, at, failed }, ago(at, useNow()))} live />} act={act} bar={bar} close={close} />
}

/** The widget goes as one line of text, by the way the person already talks to their team. Nothing is sent from here. */
function Share({ view }) {
  const [say, tell] = React.useState("")
  const code = codeOf(view)
  return (
    <div className="ktv-carry" data-kb="kybernos-adaptive-ui-share">
      <b>Donner ce widget à ton équipe</b>
      <div className="ktv-two">
        <div><b>Ce qui part</b><p>Le nom du widget et ce qu’il affiche</p></div>
        <div><b>Ce qui reste chez toi</b><p>Les lignes de tes Tables</p></div>
      </div>
      <p className="ktv-hint">Copie le code, puis colle-le dans « My widgets » sur l’ordinateur cloud de l’équipe ou chez un collègue. Le widget y lira les Tables de cet ordinateur-là.</p>
      <input readOnly value={code} aria-label="Code du widget" onFocus={(e) => e.target.select()} />
      <div className="ktv-do"><button type="button" className="main" onClick={() => navigator.clipboard.writeText(code).then(() => tell("Code copié."), () => tell("La copie n’a pas marché. Sélectionne le code et copie-le."))}>Copier le code</button></div>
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
      tell("Ajouté. Il est dans « Créés pour toi ».")
    } catch (e) {
      tell(e.message)
    }
    work(false)
  }
  return (
    <div className="ktv ktv-given" data-kb="kybernos-adaptive-ui-given">
      <style>{css}</style>
      <button type="button" aria-expanded={open} onClick={() => show(!open)}>Ajouter un widget reçu</button>
      {open && (
        <form className="ktv-carry" onSubmit={add}>
          <label>Code du widget<input value={code} onChange={(e) => { type(e.target.value); tell("") }} placeholder="kaby-widget-1:…" autoComplete="off" spellCheck={false} /></label>
          <p className="ktv-hint">Il lira les Tables de cet ordinateur. Tous ceux qui ouvrent cet ordinateur le verront.</p>
          <div className="ktv-do"><button className="main" disabled={busy || !code.trim()}>Ajouter</button></div>
        </form>
      )}
      <p className="ktv-say" role="status">{say}</p>
    </div>
  )
}

const clock = (at) => new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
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
      if (op === "disconnect") tell("C’est arrêté. Ton téléphone ne reçoit plus rien.")
    } catch (e) {
      tell(e.message)
    }
    work(false)
  }
  return (
    <div className="ktv-phone" data-kb="kybernos-adaptive-ui-phone">
      <b>Sur ton téléphone</b>
      <p className="ktv-hint">{phone.on ? (phone.error ? "Le dernier envoi n’a pas marché. Il reprend tout seul." : phone.sent ? `Dernier envoi à ${clock(phone.sent)}. Les chiffres partent tant que Kybernos est ouvert.` : "Les chiffres partent dans quelques minutes.") : "Retrouve ces widgets sur l’écran de ton téléphone. Les chiffres partent chiffrés : seul ton téléphone peut les lire."}</p>
      {phone.on && open && (
        <div className="ktv-code">
          <div role="img" aria-label="Code à scanner avec ton téléphone" dangerouslySetInnerHTML={{ __html: phone.qr }} />
          <p>Scanne ce code avec l’appareil photo de ton téléphone, où l’app Kybernos est installée. Ne le montre à personne : il permet de lire tes widgets.</p>
        </div>
      )}
      <div className="ktv-do">
        {!phone.on && <button type="button" className="main" disabled={busy} onClick={() => ask("connect")}>Connecter mon téléphone</button>}
        {phone.on && open && <button type="button" onClick={() => navigator.clipboard.writeText(phone.code).then(() => tell("Code copié."), () => tell("La copie n’a pas marché."))}>Copier le code</button>}
        {phone.on && <button type="button" aria-expanded={open} onClick={() => show(!open)}>{open ? "Cacher le code" : "Afficher le code"}</button>}
        {phone.on && <button type="button" disabled={busy} onClick={() => ask("disconnect")}>Arrêter</button>}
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
      <h3>Créés pour toi</h3>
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
      <h3>Vues prêtes pour ton métier</h3>
      <p className="ktv-hint">Fournies par ton thème, remplies avec tes Tables.</p>
      {themes.map((theme) => (
        <section key={theme}>
          <h4>{theme}</h4>
          <ul>
            {off.filter((v) => word(v.theme) === theme).map((v) => (
              <li key={v.id}>
                <div><b>{word(v.name)}</b><small>{word(v.desc)}</small></div>
                <button
                  type="button"
                  aria-label={`Ajouter ${word(v.name)}`}
                  onClick={() => {
                    try {
                      pin(v)
                      setError("")
                    } catch (e) {
                      setError(e.message)
                    }
                  }}
                >
                  Ajouter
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

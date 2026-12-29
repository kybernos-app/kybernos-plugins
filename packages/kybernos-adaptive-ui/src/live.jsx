import { decimals, numberWith } from "./digits.js"
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { engine, stream } from "../engine.mjs"
import { load, loadVault } from "../feeds.mjs"
import { loadLocal } from "../local.mjs"
import samples from "../samples.json"
import { draw } from "./live-plot.js"
import { overlays } from "./overlays.js"
import { PresetMenu } from "./preset-ui.jsx"
import css from "./live.css"
import { Provenance, useNow } from "./provenance.jsx"
import { panelLocale } from "./panel-lang.js"
import { feedProvenance } from "./provenance.js"

const sources = {
  fx: ["EUR / USD", "Kraken", "USD", 15000, "Transactions par minute. La dernière bougie est provisoire."],
  stats: [
    "EUR / USD · référence",
    "Frankfurter",
    "USD",
    3600000,
    "Taux quotidiens sur 30 jours, actualisés chaque heure.",
  ],
  weather: [
    "Température à Paris",
    "Open-Meteo",
    "°C",
    900000,
    "Prévisions horaires sur 24 h, actualisées toutes les 15 min.",
  ],
  inventory: [
    "Stock disponible",
    "Simulation locale",
    "unités",
    5000,
    "Stock fictif, actualisé toutes les 5 secondes.",
  ],
  sales: [
    "Ventes par intervalle",
    "Simulation locale",
    "€",
    5000,
    "Montants fictifs par tranche de 5 secondes.",
  ],
}
const every = (s) => (s < 60 ? `toutes les ${s} s` : s === 60 ? "chaque minute" : `toutes les ${s / 60} min`)
/** A feed read with a key of the vault (1.2): its words come from the node, which vault_feed filled in. */
const vaultSource = (node) => [
  node.label,
  "Via ton coffre",
  node.unit ?? "",
  (node.every ?? 30) * 1000,
  `Lu ${every(node.every ?? 30)} par ton ordinateur, tant que la carte reste ouverte (2 h au plus). La clé ne quitte pas le coffre.`,
]
const views = { line: "Courbe", candle: "Chandeliers", bar: "Barres", table: "Tableau" }
const paris = (options) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...options }).format
const stamp = paris({ dateStyle: "short", timeStyle: "medium" })
const daily = paris({ dateStyle: "short" })
const day = paris({ day: "2-digit", month: "2-digit" })
const clock = paris({ hour: "2-digit", minute: "2-digit" })
const seconds = paris({ timeStyle: "medium" })
const rate = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 5, maximumFractionDigits: 5 }).format
const number = new Intl.NumberFormat("fr-FR").format
const pips = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format

function Plot({
  points,
  view,
  feed,
  format,
  date,
  unit,
  readonly,
  history,
  overlay = "MM50 + tendance",
  palette,
}) {
  const lines = React.useMemo(() => {
    if (feed !== "fx" || view !== "line" || overlay === "sans indicateur") return null
    const result = overlays(history, points.length)
    if (!overlay.includes("MM50")) result.ma = []
    if (!overlay.includes("tendance")) result.trend = []
    return result
  }, [feed, view, history, points.length, overlay])
  const canvas = useRef(null)
  const [pos, select] = useState(null)
  const last = points.length - 1
  const index = Math.min(last, pos ?? (feed === "weather" ? 0 : last))
  const point = points[index]
  const tick = feed === "stats" ? day : ["sales", "inventory", "vault"].includes(feed) ? seconds : clock
  const paint = useRef(null)
  useLayoutEffect(() => {
    paint.current = () => draw(canvas.current, points, view, index, format, tick, lines)
    paint.current()
  }, [points, view, index, format, tick, lines, palette])
  useLayoutEffect(() => {
    const redraw = () => paint.current()
    const size = new ResizeObserver(redraw)
    size.observe(canvas.current)
    const theme = new MutationObserver(redraw)
    for (const target of [document.documentElement, document.body])
      theme.observe(target, { attributes: true })
    return () => {
      size.disconnect()
      theme.disconnect()
    }
  }, [])
  const cursor = `${date(point.t)} · ${view === "candle" ? `Ouv. ${format(point.o)} · Haut ${format(point.h)} · Bas ${format(point.l)} · Clôt. ` : ""}${format(point.v)} ${unit}`
  function step(pos) {
    select(Math.max(0, Math.min(last, pos)))
  }
  return (
    <>
      {lines && (
        <div className="klive-indicators">
          <span style={{ "--swatch": "var(--blue)" }}>Cours</span>
          {lines.ma.length > 0 && (
            <span
              style={{ "--swatch": "var(--ma)" }}
              title="Moyenne simple des 50 dernières bougies de 1 minute"
            >
              MM50 · {lines.ma[index] == null ? "—" : format(lines.ma[index])}
            </span>
          )}
          {lines.trend.length > 0 && (
            <span
              className="klive-trend"
              style={{ "--swatch": "var(--trend)" }}
              title="Régression linéaire sur la période affichée"
            >
              Tendance
            </span>
          )}
        </div>
      )}
      <canvas
        ref={canvas}
        tabIndex={readonly ? undefined : 0}
        aria-label={`${views[view]} : ${cursor}`}
        onPointerMove={
          readonly
            ? undefined
            : (e) => step(Math.floor((e.nativeEvent.offsetX - 4) / Number(e.currentTarget.dataset.step)))
        }
        onPointerLeave={() => select(null)}
        onBlur={() => select(null)}
        onKeyDown={(e) => {
          if (readonly || !["ArrowLeft", "ArrowRight"].includes(e.key)) return
          e.preventDefault()
          step(index + (e.key === "ArrowLeft" ? -1 : 1))
        }}
      />
      <div className="klive-cursor">{cursor}</div>
    </>
  )
}

function connection(feed, demo, delay, grant) {
  const keyed = feed === "vault"
  let state = {
    data: keyed ? { id: "vault", at: null, points: [] } : demo ? loadLocal(feed) : samples[feed],
    label: keyed ? "Connexion…" : demo ? "Démonstration" : "Instantané",
  }
  const listeners = new Set()
  function emit(data, label, options = {}) {
    state = { ...state, ...options, data: data ?? state.data, label: label ?? state.label }
    for (const notify of listeners) notify()
  }
  const hub = engine(
    {
      [feed]: {
        read: (signal) => (keyed ? loadVault(grant, signal) : demo ? loadLocal(feed) : load(feed, signal)),
        delay,
        label: demo ? "Simulation active" : feed === "fx" ? "Connexion au direct…" : "Actualisation active",
        stream: feed === "fx" ? stream : null,
      },
    },
    emit,
  )
  function pause() {
    if (hub.active) {
      hub.stop()
      emit(null, "En pause")
    }
  }
  function hide() {
    if (document.hidden) pause()
  }
  function subscribe(notify) {
    listeners.add(notify)
    document.addEventListener("visibilitychange", hide)
    window.addEventListener("pagehide", pause)
    return () => {
      listeners.delete(notify)
      if (!listeners.size) {
        pause()
        document.removeEventListener("visibilitychange", hide)
        window.removeEventListener("pagehide", pause)
      }
    }
  }
  return { subscribe, snapshot: () => state, hub, pause, emit }
}
function Feed({ feed, node, initial, readonly, formStore, id, versionKey, prefs, inheritStyle }) {
  const keyed = feed === "vault"
  const [title, source, unit, delay, note] = keyed ? vaultSource(node) : sources[feed]
  const fx = feed === "fx",
    demo = feed === "inventory" || feed === "sales"
  const date = feed === "stats" ? daily : stamp
  const channel = React.useMemo(() => {
    if (readonly || !formStore) return connection(feed, demo, delay, node.grant)
    const key = JSON.stringify([id, feed, node.grant ?? null])
    formStore.live ??= new Map()
    if (!formStore.live.has(key)) formStore.live.set(key, connection(feed, demo, delay, node.grant))
    return formStore.live.get(key)
  }, [formStore, id, feed, readonly, demo, delay, node.grant])
  const { hub, pause, emit } = channel
  const {
    data,
    label,
    view = (inheritStyle && prefs?.record?.style?.view) || initial || "line",
    minutes = prefs?.value.minutes ?? 90,
  } = React.useSyncExternalStore(channel.subscribe, channel.snapshot)
  const digits = keyed ? decimals(data.points) : 0
  const exact = React.useMemo(() => numberWith(digits), [digits])
  const format = keyed ? exact : fx || feed === "stats" ? rate : number
  const setView = (value) => {
    prefs?.choose({ view: value })
    emit(null, null, { view: value })
  }
  const prior = useRef(versionKey)
  useLayoutEffect(() => {
    if (prior.current !== versionKey) {
      prior.current = versionKey
      emit(null, null, { view: initial })
    }
  }, [initial, emit, versionKey])
  // The owner has just said yes to this feed: it starts by itself, and the grant ends if the card is not read within 5 minutes.
  useEffect(() => {
    if (keyed && !readonly && !hub.active && !document.hidden && channel.snapshot().label === "Connexion…") {
      hub.start(feed)
    }
  }, [keyed, readonly, hub, feed, channel])
  const ended = label.startsWith("Autorisation terminée")
  function toggle() {
    if (hub.active) return pause()
    if (readonly || document.hidden) return
    hub.start(feed)
    emit(null, "Chargement…")
  }
  const status = ended
    ? "ended"
    : label === "En pause"
      ? "paused"
      : !hub.active
        ? keyed && !readonly && label === "Connexion…"
          ? "loading"
          : "snapshot"
        : label === "En direct"
          ? "live"
          : label === "Simulation active"
            ? "simulating"
            : label === "Actualisation active"
              ? "polling"
              : label.includes("·")
                ? "offline"
                : "loading"
  const now = useNow()
  const badge = feedProvenance({ status, at: data.at, demo }, now, panelLocale())
  const empty = !data.points.length
  const said = status === "offline" || status === "ended" ? label.split("·").slice(1).join("·").trim() : ""
  const reason = empty && status === "offline" ? "pas encore de lecture" : said
  const { bid, ask } = data
  const points = fx ? data.points.filter((p) => p.t > data.points.at(-1).t - minutes * 60000) : data.points
  const weather = feed === "weather"
  const current = weather ? points[0] : points.at(-1)
  const values = points.map((p) => p.v)
  const summary = empty
    ? []
    : fx
    ? [
        ["Bid", rate(bid)],
        ["Ask", rate(ask)],
        ["Écart (pips)", pips((ask - bid) * 10000)],
      ]
    : [
        ["Minimum", format(Math.min(...values))],
        ["Moyenne", format(values.reduce((a, b) => a + b, 0) / values.length)],
        ["Maximum", format(Math.max(...values))],
      ]
  return (
    <section className="klive" data-feed={feed} data-status={status} aria-label={title}>
      <style>{css}</style>
      <div className="klive-head">
        <div>
          <strong>{title}</strong>
          <div className="klive-source">
            {source} <Provenance badge={reason ? { ...badge, detail: reason } : badge} live />
          </div>
        </div>
        {!readonly && !ended && (
          <button className="klive-toggle" type="button" onClick={toggle}>
            {hub.active ? "Pause" : status === "paused" ? "Reprendre" : demo ? "Simuler" : "Activer le flux"}
          </button>
        )}
      </div>
      <div className="klive-reading">
        <div className="klive-quote">
          {empty ? "—" : format(current.v)} <small>{unit}</small>
        </div>
        <span>
          {empty
            ? ended
              ? "Aucune lecture"
              : "En attente de la première lecture"
            : `${weather ? "Prévision" : "Lecture"} · ${stamp(weather ? current.t : data.at)} (Paris)`}
        </span>
      </div>
      {!empty && (
      <div className="klive-views" role="group" aria-label="Affichage">
        {Object.entries(views)
          .filter(([id]) => fx || id !== "candle")
          .map(([id, name]) => (
            <button
              type="button"
              key={id}
              disabled={readonly}
              data-view={id}
              aria-pressed={id === view}
              onClick={() => setView(id)}
            >
              {name}
            </button>
          ))}
      </div>
      )}
      {fx && (
        <div className="klive-views" role="group" aria-label="Période">
          {[15, 30, 60, 90].map((m) => (
            <button
              type="button"
              key={m}
              disabled={readonly}
              aria-pressed={minutes === m}
              onClick={() => {
                if (prefs) prefs.choose({ minutes: m, view })
                else emit(null, null, { minutes: m })
              }}
            >
              {m === 60 ? "1 h" : m + " min"}
            </button>
          ))}
        </div>
      )}
      {empty ? null : view === "table" ? (
        <div className="klive-table" tabIndex={0}>
          <table aria-label={`${title} (${unit})`}>
            <thead>
              <tr>
                {["Date · Paris", ...(fx ? ["Ouv.", "Haut", "Bas", "Clôt."] : ["Valeur"])].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(weather ? points : points.slice().reverse()).map((p) => (
                <tr key={p.t}>
                  <td>{date(p.t)}</td>
                  {(fx ? [p.o, p.h, p.l, p.v] : [p.v]).map((v, i) => (
                    <td key={i}>{format(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Plot
          key={view}
          history={data.points}
          overlay={prefs?.value.overlay}
          palette={prefs?.value.palette}
          {...{ points, view, feed, format, date, unit, readonly }}
        />
      )}
      {summary.length > 0 && (
      <div className="klive-summary">
        {summary.map(([key, value]) => (
          <div key={key}>
            {key}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      )}
      <div className="klive-note">
        {note}
        {ended && " Pour reprendre, demande à Kaby de relancer le flux : ton accord sera redemandé."}
      </div>
      {prefs && <PresetMenu prefs={prefs} view={view} switchView={view=>emit(null,null,{view})} />}
    </section>
  )
}

export function Live({ node, readonly, scope, formStore, versionKey, prefs, inheritStyle }) {
  if (!Object.hasOwn(sources, node.feed) && node.feed !== "vault") return null
  return (
    <Feed
      node={node}
      key={JSON.stringify([scope, node.id, node.feed, node.grant ?? null, !!readonly])}
      feed={node.feed}
      initial={node.view}
      prefs={prefs}
      inheritStyle={inheritStyle}
      versionKey={versionKey}
      readonly={readonly}
      formStore={formStore}
      id={node.id}
    />
  )
}

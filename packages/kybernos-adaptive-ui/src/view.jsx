import React from "react"
import assets from "./assets.json"
import { collect, decode, reconstruct } from "./store.js"
import style from "./view.css"
import widgetStyle from "./widgets.css"
import { widgets } from "./widgets.jsx"
import { TableCounter } from "./counter.jsx"
import { Records } from "./records.jsx"
import { components as biz } from "./biz.jsx"
import { components as viz } from "./viz.jsx"
import { components as extra } from "./extra.jsx"
import bizCSS from "./biz.css"
import vizCSS from "./viz.css"
import extraCSS from "./extra.css"
import { Explore } from "./explore.jsx"
import { Live } from "./live.jsx"
import { Record } from "./record.jsx"
import { AddReceived, OwnWidgets, ReadyViews, View } from "./trade.jsx"
import { App, OwnApps } from "./app.jsx"
import { ExperienceSetting } from "./experience.jsx"
import { vaultDraft } from "../vault-guide.js"
const library = { ...widgets, ...biz, ...viz, ...extra, Explore, Live, Record, View, App }
// These cards say themselves where their data comes from, and pin or not.
const ownHead = ["connector", "tables"]
import { WorkTable } from "./work.jsx"
import { Places } from "./places.jsx"
import { LIMIT, listPins, savePin, removePin, subscribePins } from "./pins.js"
import {Totals} from './totals.jsx'
import { wt, panelLocale } from "./panel-lang.js"
import { Board as PinnedBoard } from './board.jsx'
import { keepInSync } from "./sync.js"
import pinStyle from "./pins.css"
import { prepare } from "./draft.js"
import { snapshotSource } from "./sources.js"
import { SourceMenu } from "./source-menu.jsx"
import workStyle from "./work.css"
import { useShared, useStyle } from "./shared.js"
import { autoVariant, fromTable } from "./adapt.js"
import { primary } from "./presets.js"
import { usePreset, PresetMenu } from "./preset-ui.jsx"
import { available, recommend, chartCaption } from "./transforms.js"
import { TransformView } from "./transform-view.jsx"
import { Provenance, provenanceCSS, useNow } from "./provenance.jsx"
import { cardProvenance, parseParisStamp } from "./provenance.js"
import { count } from "./usage.js"
import { keepSharing } from "./share.js"
import { version } from "../package.json"

// Each card revision, refusal or text fallback is counted once per page, however often React mounts it.
const counted = new Set()
const countOnce = (key, event, type) => {
  if (counted.has(key)) return
  counted.add(key)
  count(event, type)
}
const jobs = { general: "Général", field: "Terrain", sales: "Commerce", analyst: "Analyse" }
const viewNames = { table: "Tableau", bar: "Barres", line: "Courbe", map: "Carte", dashboard: "Synthèse" }
const Host = React.createContext(null)

const forms = new Map()
function Card({ versions, scope, openPanel, docked = false, snapshot, children, toggle }) {
  const [pin, setPin] = React.useState(null)
  const host = React.useContext(Host)
  const [view, setView] = React.useState("")
  const [preference, setPreference] = useStyle(scope)
  const [globalStyle, setGlobal] = useStyle("kc:browser:chart")
  const ref = React.useRef(null)
  const latest = versions.at(-1)
  const formKey = JSON.stringify([scope, latest.id])
  const formStore = React.useMemo(() => {
    if (!forms.has(formKey)) forms.set(formKey, { values: new Map(), listeners: new Set() })
    return forms.get(formKey)
  }, [formKey])
  React.useEffect(() => {
    forms.set(formKey, formStore)
    formStore.users = (formStore.users || 0) + 1
    return () => {
      if (!--formStore.users) forms.delete(formKey)
    }
  }, [formKey, formStore])
  const [offset, setOffset] = useShared(formStore, `history:${latest.revision}`, 0)
  const current = versions.at(-1 - offset) ?? latest
  const main = primary(current.body)
  const report = snapshotSource(current)
  const now = useNow()
  React.useEffect(() => {
    if (snapshot || offset) return
    countOnce(`${scope}:${current.id}:${current.revision}`, current.revision ? "revised" : "shown", (main ?? current.body[0])?.type)
  }, [scope, current.id, current.revision, offset, snapshot])
  const requested = Object.fromEntries(
    ["palette", "density", "minutes", "overlay"]
      .filter((k) => main?.[k] !== undefined)
      .map((k) => [k, main[k]]),
  )
  const prefs = usePreset(
    formStore,
    main?.feed || main?.type,
    JSON.stringify([current.id, requested]),
    !!(
      host &&
      main &&
      !offset &&
      !snapshot &&
      openPanel !== false &&
      current.version === "0.9" &&
      typeof location !== "undefined" &&
      /^https?:$/.test(location.protocol)
    ),
    requested,
    formKey,
  )
  const [notice, setNotice] = useShared(formStore, `notice:${current.revision}`, "")
  const [mode, setMode] = useShared(formStore, `view:${current.revision}`, "default")
  React.useLayoutEffect(() => {
    if (view && !ref.current.open) ref.current.showModal()
    else if (!view && ref.current.open) ref.current.close()
  }, [view])
  const findChart = (items) => {
    for (const n of items) {
      if (n.type === "Chart") return n
      if (n.type === "Container") {
        const found = findChart(n.items)
        if (found) return found
      }
    }
  }
  const original = findChart(current.body)
  const adaptive =
    main?.type === "Table" && current.version === "0.9" && !offset && (openPanel !== false || !!snapshot)
  const choices = adaptive ? available(main) : []
  const table = !adaptive && !original && current.body.find((n) => n.type === "Table" && fromTable(n))
  const autoChoice = main?.job || "general"
  const savedChoice = prefs.record?.style?.view
  const preferred =
    main?.view === "auto"
      ? savedChoice && savedChoice !== "initial"
        ? savedChoice
        : autoChoice
      : main?.view || "table"
  const selected = mode === "default" ? preferred : mode
  const canUse = (v) => choices.includes(v) || Object.hasOwn(jobs, v) || v === "initial"
  const role = Object.hasOwn(jobs, selected) ? selected : null
  const actual = adaptive && role ? recommend(main, role) : choices.includes(selected) ? selected : "table"
  function chooseTable(v) {
    setMode(v)
    if (prefs.enabled) prefs.choose({ view: v })
  }
  const chart = original || (table && fromTable(table))
  const variant =
    chart &&
    (snapshot
      ? (snapshot.variant ?? chart.variant)
      : mode === "default"
        ? current.revision || offset || chart.display || (current.version === "0.9" && original && !chart.preset)
          ? chart.display === "table"
            ? "table"
            : chart.variant
          : (chart === main && chart.preset === "auto" && prefs.record?.style?.view) ||
            preference ||
            globalStyle ||
            (original ? chart.variant : autoVariant(chart))
        : mode === "auto"
          ? autoVariant(chart)
          : mode)
  function remember(all = false) {
    try {
      const saved = all ? globalStyle : preference
      const update = all ? setGlobal : setPreference
      update(saved === variant ? null : variant)
      setNotice(
        `${saved === variant ? "Style oublié" : "Style retenu"} · ${all ? "tous les fils de ce navigateur" : "ce fil uniquement"}.`,
      )
    } catch {
      setNotice("Le stockage local est indisponible.")
    }
  }
  function compare() {
    if (versions.length < 2) return setNotice("Aucune révision antérieure.")
    setOffset(offset ? 0 : 1)
  }
  function act(a) {
    if (a === "compare") compare()
    else if (a === "panel" && !docked) {
      try {
        openPanel({ scope, id: current.id, revision: null })
      } catch {
        setNotice("Panneau indisponible. Utilise Agrandir.")
      }
    } else setView(a)
  }
  function render(n) {
    if (adaptive && n === main && actual !== "table")
      return <TransformView key={n.id} node={n} view={actual} render={render} />
    if (snapshot && !view && n.tone === "title" && n.text === snapshot.title) return null
    if (
      n === chart &&
      variant === "table" &&
      !chart.previous &&
      current.body.some(
        (t) =>
          t.type === "Table" &&
          t.rows.length === chart.values.length &&
          t.rows.every((row, i) => row.includes(chart.labels[i]) && row.includes(chart.values[i])),
      )
    )
      return null
    if (snapshot && n.type === "Action") return null
    if (snapshot && n.type === "Form")
      return (
        <p key={n.id}>
          {n.label} : {n.amount} · TVA {n.tax} %
        </p>
      )
    if (docked && n.type === "Action" && n.action === "panel") return null
    if (
      n.type === "Table" &&
      !(adaptive && n === main && (mode !== "default" || n.view === "table")) &&
      n.id !== "rows" &&
      n.rows.length &&
      n.columns.some((c) => /^(restaurant|h[oô]tel|lieu|commerce|bien)$/i.test(c.trim())) &&
      (n.id === "places" || n.columns.some((c) => /^(quartier|ambiance|adresse|latitude)$/i.test(c.trim())))
    )
      return (
        <Places
          key={JSON.stringify([scope, n])}
          scope={scope}
          node={n}
          demo={current.source?.kind === "demo"}
        />
      )
    const Widget =
      !report &&
      n.type === "Table" &&
      !["0.2", "0.3"].includes(current.version) &&
      !offset &&
      openPanel !== false
        ? WorkTable
        : library[n.type]
    const node = n === chart && variant !== "table" ? { ...n, variant } : n
    if (n === chart && variant === "table")
      return (
        <widgets.Table
          key={n.id}
          node={{
            columns: ["Libellé", "Valeur", ...(chart.previous ? ["Avant"] : [])],
            rows: chart.labels.map((v, i) => [
              v,
              chart.values[i],
              ...(chart.previous ? [chart.previous[i]] : []),
            ]),
          }}
        />
      )
    return (
      <Widget
        key={n.type === "Form" ? `${n.id}:${n.amount}:${n.tax}` : `${n.type}:${n.id}`}
        node={node}
        prefs={n === main && prefs.enabled ? prefs : null}
        inheritStyle={current.revision === 0 && n.preset === "auto"}
        readonly={!!snapshot || !!offset || openPanel === false}
        render={render}
        assets={assets}
        act={act}
        formStore={formStore}
        scope={scope}
        versionKey={`${current.id}:${current.revision}:${n.id}`}
        host={host}
        begin={() => (host ? prepare(host.ctx, host.sessionId) : null)}
      />
    )
  }
  const source = current.source
  const provenance = cardProvenance(
    { source, snapshotAt: report ? parseParisStamp(source.label.split(" · ")[2]) : null },
    now,
    panelLocale(),
  )
  const body = (
    <div className="kw-stack">
      {report && <strong>{report.title}</strong>}
      {adaptive && (choices.length > 1 || !canUse(selected)) && (
        <div className="kc-adapt" data-visible={actual}>
          <div className="kc-switch" role="group" aria-label="Changer de vue">
            {choices.map((v) => (
              <button
                type="button"
                key={v}
                aria-pressed={!role && actual === v}
                onClick={() => chooseTable(v)}
              >
                {viewNames[v]}
              </button>
            ))}
            <button type="button" aria-pressed={!!role} onClick={() => chooseTable(autoChoice)}>
              Auto
            </button>
          </div>
          {role && (
            <label>
              Profil{" "}
              <select value={role} onChange={(e) => chooseTable(e.target.value)}>
                {Object.entries(jobs).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>{" "}
              · {viewNames[actual]}
            </label>
          )}
          {!canUse(selected) && <small>Vue incompatible avec ces colonnes. Tableau d’origine affiché.</small>}
          {!report && actual !== "table" && (
            <small>Source complète · hors filtres et brouillons locaux</small>
          )}
          {["line", "bar"].includes(actual) && <strong>{chartCaption(main)}</strong>}
        </div>
      )}
      {chart && !snapshot && (
        <div className="kc-switch" role="group" aria-label="Présentation">
          {Object.entries({
            default: "Initial",
            auto: "Auto",
            bar: "Barres",
            line: "Courbe",
            table: "Tableau",
          }).map(([v, label]) => (
            <button
              type="button"
              key={v}
              aria-pressed={mode === v}
              onClick={() => {
                setMode(v)
                if (chart === main && prefs.enabled && ["line", "table", "bar"].includes(v))
                  prefs.choose({ view: v })
                setNotice("")
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {table && variant !== "table" && render(chart)}
      {current.body.map(render)}
      {host &&
        !offset &&
        !snapshot &&
        openPanel !== false &&
        current.version === "0.9" &&
        main?.type === "Table" && <SourceMenu key={current.id} report={report} host={host} />}
      {main && main.type !== "Live" && (
        <PresetMenu
          prefs={prefs}
          view={main.type === "Chart" ? variant : adaptive ? role || actual : "initial"}
          switchView={(v) => {
            if (adaptive || main.type === "Chart") setMode(v === "initial" ? "table" : v)
          }}
          canUse={adaptive ? canUse : undefined}
        />
      )}
      {host &&
        !offset &&
        !snapshot &&
        openPanel !== false &&
        current.body.some((n) => n.type === "Live" && n.feed === "fx") && (
          <details style={{ fontSize: 13 }}>
            <summary style={{ cursor: "pointer" }}>Comparer avec Twelve Data via le coffre</summary>
            <p>
              Lecture unique dans ce fil après envoi du brouillon. Une clé pour api.twelvedata.com est requise
              dans le coffre. Le fournisseur peut décompter une requête.
            </p>
            <button
              type="button"
              onClick={() =>
                setNotice(
                  prepare(host.ctx, host.sessionId)(vaultDraft)
                    ? "Brouillon prêt. Relis-le avant envoi."
                    : "Brouillon existant ou fil indisponible. Rien envoyé.",
                )
              }
            >
              Préparer la comparaison
            </button>
          </details>
        )}
    </div>
  )
  return (
    <section
      className={docked ? "kc kc-docked" : "kc"}
      data-card={current.id}
      data-revision={current.revision}
      data-density={prefs.enabled ? prefs.value.density : undefined}
      data-palette={prefs.enabled ? prefs.value.palette : undefined}
    >
      <style>{style + widgetStyle + workStyle + pinStyle + bizCSS + vizCSS + extraCSS + provenanceCSS}</style>
      <div className="kc-head">
        <span className="kc-origin">
          {!ownHead.includes(source?.kind) && <Provenance badge={provenance} />}
          {source && !["demo", "tables"].includes(source.kind) ? <span className="kc-origin-name">{report ? report.label : source.label}</span> : null}
        </span>
        <span>
          {offset ? "Avant · " : ""}v{current.revision}
        </span>
      </div>
      <dialog
        ref={ref}
        className={!view ? "kc-inline" : "kc-full"}
        onClose={() => setView("")}
        aria-label="Carte détaillée"
      >
        <div className="kc-head" hidden={!view}>
          <span className="kc-origin">
            {!ownHead.includes(source?.kind) && <Provenance badge={provenance} />}
            {source && !["demo", "tables"].includes(source.kind) ? <span className="kc-origin-name">{report ? report.label : source.label}</span> : null}
            <span>v{current.revision}</span>
          </span>
          <button type="button" onClick={() => setView("")}>
            Fermer
          </button>
        </div>
        <div className="kc-body">{body}</div>
      </dialog>
      <div className="kc-controls">
        {versions.length > 1 && (
          <button type="button" onClick={compare}>
            {offset ? "Après" : "Avant"}
          </button>
        )}
        {!snapshot && (toggle || chart) && (
          <details className="kc-options">
            <summary aria-label="Options" title="Options">
              •••
            </summary>
            <div>
              {chart && variant !== "table" && (
                <>
                  <button type="button" onClick={() => remember()}>
                    {preference === variant ? "Oublier le style" : "Retenir le style"}
                  </button>
                  <button type="button" onClick={() => remember(true)}>
                    {globalStyle === variant ? "Oublier pour tous les fils" : "Retenir pour tous les fils"}
                  </button>
                </>
              )}
              {toggle && (
                <button type="button" onClick={toggle}>
                  Afficher le JSON dans ce fil
                </button>
              )}
            </div>
          </details>
        )}
        {!snapshot && !offset && !ownHead.includes(source?.kind) && (
          <button
            type="button"
            onClick={() => {
              try {
                const saved = listPins().find((p) => p.key === formKey)
                setPin({
                  revision: current.revision,
                  existing: !!saved,
                  title:
                    saved?.title ??
                    (
                      current.body.find((n) => n.tone === "title")?.text ||
                      current.body.find((n) => n.title)?.title ||
                      current.body.find((n) => n.label)?.label ||
                      "Ma carte"
                    ).slice(0, 70),
                })
              } catch {
                setNotice("Stockage local indisponible ou illisible.")
              }
            }}
          >
            Épingler
          </button>
        )}
        {!snapshot && host && (
          <button type="button" onClick={() => host.ctx.sidebarRight.openTab("kabycard")}>
            {boardName()}
          </button>
        )}
        {!docked && (
          <button type="button" title="Panneau" aria-label="Panneau" onClick={() => act("panel")}>
            ◫
          </button>
        )}
        <button type="button" title="Agrandir" aria-label="Agrandir" onClick={() => act("expand")}>
          ⛶
        </button>
        {children}
      </div>
      {pin && pin.revision === current.revision && (
        <div className="kp-save">
          <label>
            Nom du widget
            <input
              maxLength={70}
              value={pin.title}
              onChange={(e) => setPin({ ...pin, title: e.target.value })}
            />
          </label>
          <p>
            Copie de toute la carte, sans filtres ni modifications en cours. Gardée sur cet ordinateur, la même
            dans tous tes navigateurs. N’épingle pas de données confidentielles.
          </p>
          <div className="kc-switch">
            <button
              type="button"
              disabled={!pin.title.trim()}
              onClick={() => {
                try {
                  const card=adaptive?{...current,body:current.body.map(n=>n===main?{...n,view:actual}:n)}:current
                  savePin({ key: formKey, title: pin.title.trim(), card, variant: adaptive && ['bar','line','table'].includes(actual)?actual:variant || null })
                  setPin(null)
                  count("pinned", main?.type)
                  setNotice("Copie enregistrée dans " + boardName() + ".")
                } catch (e) {
                  setNotice(e.message)
                }
              }}
            >
              {pin.existing ? "Remplacer la copie" : "Enregistrer la copie"}
            </button>
            <button type="button" onClick={() => setPin(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {!snapshot && (
        <div role="status">
          {notice ||
            (chart && globalStyle
              ? "Style du navigateur : " +
                (globalStyle === "bar" ? "barres" : "courbe") +
                (preference ? " · priorité au style du fil." : ".")
              : "")}
        </div>
      )}
    </section>
  )
}
/** The name of the board, in the page's language (« kybernos » is the French of this product). */
const boardName = () => wt("Mes widgets", "My widgets")

export function Board() {
  const [items, setItems] = React.useState([]),
    [error, setError] = React.useState(""),
    [remove, setRemove] = React.useState(null)
  React.useEffect(() => {
    const refresh = () => {
      try {
        setItems(listPins())
        setError("")
        setRemove(null)
      } catch {
        setItems([])
        setError(wt("Tes épingles sont illisibles dans ce navigateur.", "Your pins cannot be read in this browser."))
      }
    }
    refresh()
    return subscribePins(refresh)
  }, [])
  return (
    <section className="kc kp-board">
      <style>{style + pinStyle + provenanceCSS}</style>
      <div className="kc-head">
        <h2>{boardName()}</h2>
        {typeof kbHelpPill === "function" ? kbHelpPill(React.createElement) : null}
        <span>{items.length} / {LIMIT}</span>
      </div>
      {location.protocol !== "file:" && <><Totals/><TableCounter /></>}
      {location.protocol !== "file:" && <><OwnApps /><OwnWidgets /><AddReceived /><ReadyViews /></>}
      {location.port === "31611" && (
        <>
          <style>{bizCSS}</style>
          <Records />
        </>
      )}
      <p>{wt("Copies datées, gardées sur cet ordinateur · actualisation manuelle, sauf les vues de ton métier, relues toutes les minutes", "Dated copies kept on this computer · refreshed manually, except your business views, re-read every minute")}</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !items.length ? (
        <p>{wt("Choisis « Épingler » sur une carte pour la retrouver ici.", "Choose “Pin” on a card to find it here.")}</p>
      ) : null}
      {items.length>0&&<PinnedBoard items={items} render={item=>(
          <section className="kp-tile" key={item.key}>
            <h3>{item.title}</h3>
            {item.card.source?.kind !== "tables" && <time>
              {new Date(item.at).toLocaleString(panelLocale(), {
                timeZone: "Europe/Paris",
                dateStyle: "short",
                timeStyle: "short",
              })}{" "}
              · Paris
            </time>}
            <Card
              key={item.at}
              versions={[item.card]}
              scope={"snapshot:" + item.key}
              openPanel={false}
              docked
              snapshot={item}
            >
              {remove === item.key ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        removePin(item.key)
                      } catch {
                         setError(wt("Impossible de retirer cette copie.", "Could not remove this copy."))
                      }
                    }}
                  >
                    {wt("Confirmer le retrait", "Confirm removal")}
                  </button>
                  <button type="button" onClick={() => setRemove(null)}>
                    {wt("Annuler", "Cancel")}
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setRemove(item.key)}>
                  {wt("Retirer", "Remove")}
                </button>
              )}
            </Card>
          </section>
        )}/>}
    </section>
  )
}
const selectNodes = (s) => s.legacy.nodes
function usePlain(scope) {
  const name = `kc-plain:${scope}`
  const read = () => {
    try {
      return localStorage.getItem(name) === "yes"
    } catch {
      return false
    }
  }
  const [plain, set] = React.useState(read)
  React.useEffect(() => {
    const update = (e) => set(e.detail)
    window.addEventListener(name, update)
    return () => window.removeEventListener(name, update)
  }, [name])
  function toggle() {
    try {
      if (plain) localStorage.removeItem(name)
      else localStorage.setItem(name, "yes")
    } catch {
      /* session in memory only */
    }
    window.dispatchEvent(new CustomEvent(name, { detail: !plain }))
  }
  return [plain, toggle]
}
function Entry({ event, sessionId, children, useChat, openPanel }) {
  const nodes = useChat(selectNodes)
  const [plain, toggle] = usePlain(sessionId)
  const state = React.useMemo(() => reconstruct(nodes, event), [nodes, event])
  const broken = !state || state.conflict
  React.useEffect(() => {
    if (broken) countOnce(`error:${sessionId}:${event.id}`, "error", "none")
  }, [broken, sessionId, event.id])
  React.useEffect(() => {
    if (plain) countOnce(`plain:${sessionId}`, "plain", "none")
  }, [plain, sessionId])
  if (!state || state.conflict)
    return (
      <small role="status">
        {state?.conflict
          ? "Deux cartes ont le même identifiant. Demande une nouvelle carte."
          : "Carte introuvable dans ce fil. Demande de la recréer."}
      </small>
    )
  if (event.type === "KabyPatch") return <small role="status">{state.message}</small>
  if (!state.versions.length) return <small role="status">Carte indisponible dans ce fil.</small>
  return (
    <>
      {plain ? (
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {JSON.stringify(state.versions.at(-1), null, 2)}
        </pre>
      ) : (
        <Card
          scope={"kabycard:0.2:" + sessionId}
          versions={state.versions}
          openPanel={openPanel}
          toggle={toggle}
        />
      )}
      {plain && (
        <button
          type="button"
          style={{
            fontSize: 12,
            color: "inherit",
            background: "none",
            border: 0,
            cursor: "pointer",
            textDecoration: "underline",
          }}
          onClick={toggle}
        >
          Réactiver les cartes dans ce fil
        </button>
      )}
    </>
  )
}
export function Fence({ sessionId, code, streaming, children, useChat, openPanel }) {
  const event = React.useMemo(() => {
    try {
      return streaming ? null : decode(code)
    } catch {
      return null
    }
  }, [code, streaming])
  React.useEffect(() => {
    if (!streaming && !event) countOnce(`invalid:${sessionId}:${String(code).length}:${String(code).slice(0, 40)}`, "invalid", "none")
  }, [streaming, event, sessionId, code])
  if (streaming) return <small role="status">Préparation de la carte…</small>
  if (!event)
    return (
      <small role="status">Carte incomplète ou format non reconnu. Demande à Kaby de la reformuler.</small>
    )
  if (!sessionId || !useChat)
    return <small role="status">Ouvre la conversation pour afficher la carte.</small>
  return (
    <Entry
      key={JSON.stringify([sessionId, code])}
      sessionId={sessionId}
      event={event}
      useChat={useChat}
      openPanel={openPanel}
    >
      {children}
    </Entry>
  )
}
export function Panel({ useTabInfo, useChat, sessionId }) {
  const { tab } = useTabInfo()
  const { scope, id, revision } = tab.navigation?.params ?? {}
  const nodes = useChat(selectNodes)
  const state = React.useMemo(() => {
    if (scope !== `kabycard:0.2:${sessionId}`) return null
    const root = collect(nodes)
      .get(id)
      ?.find((e) => e.type === "KabyCard")
    return root && reconstruct(nodes, root)
  }, [scope, sessionId, nodes, id])
  const versions = state?.versions ?? []
  const visible = revision == null ? versions : versions.filter((v) => v.revision <= revision)
  return (
    <div
      className="kc-pane"
      style={{ height: "100%", overflow: "auto", overscrollBehavior: "contain", minWidth: 0 }}
    >
      {visible.length && !state.conflict ? (
        <Card
          key={`${scope}:${id}:${revision}`}
          scope={scope}
          versions={visible}
          openPanel={revision == null ? undefined : false}
          docked
        />
      ) : (
        <p role="status">{wt("Retrouve la carte dans le fil pour charger son contenu.", "Find the card in the chat to load its contents.")}</p>
      )}
    </div>
  )
}
export function apply(ctx) {
  const id = "@local/kybernos-adaptive-ui/card",
    kind = "kabycard",
    name = "conversation.chat.markdown.fence"
  const openPanel = (params) =>
    ctx.sidebarRight.openContent(kind, params, { key: params.id, destination: "sidebar" })
  function NativeFence(props) {
    return (
      <Host.Provider value={{ ctx, sessionId: props.sessionId }}>
        <Fence {...props} openPanel={openPanel} />
      </Host.Provider>
    )
  }
  function NativePanel(props) {
    const { tab } = props.useTabInfo()
    if (!tab.navigation?.params?.scope) return <Board />
    return (
      <Host.Provider value={{ ctx, sessionId: props.sessionId }}>
        <Panel {...props} />
      </Host.Provider>
    )
  }
  ctx.effect(
    () =>
      ctx.sidebarRightTabs.register({
        id,
        kind,
        title: boardName,
        guide: [
          {
            id: "kabycard-board",
            order: 75,
            title: boardName,
            description: () => wt("Indicateurs locaux et widgets personnalisés", "Local metrics and custom widgets"),
          },
        ],
      }),
    "KabyCard tab",
  )
  ctx.effect(
    () =>
      ctx.slots.inject("sidebar.right.pane.tab", () =>
        ctx.slots.register({ name: "sidebar.right.pane.tab", key: id }, NativePanel),
      ),
    "KabyCard panel",
  )
  ctx.slots.inject(name, () => ctx.slots.register({ name, key: "kaby-ui", id }, NativeFence))
  const general = "settings.general.item"
  ctx.effect(
    () => ctx.slots.inject(general, () => ctx.slots.register({ name: general, id: "kybernos-adaptive-ui-experience", order: 90 }, ExperienceSetting)),
    "KabyCard: help improve Kybernos",
  )
  ctx.effect(() => keepInSync(), "KabyCard: the same widgets in every browser")
  ctx.effect(() => keepSharing(version), "KabyCard: what was counted, once a day")
}

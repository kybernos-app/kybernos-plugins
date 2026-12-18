import React from "react"
import { createHabitTracker } from "./habits.js"
import { phrase } from "./phrasing.js"
import { defaults, densities, encode, indicators, loadStyles, palettes, saveStyle } from "./presets.js"
import { useShared } from "./shared.js"
import { Wardrobe } from "./wardrobe.jsx"

// Session-only learning: bounded, per account and never persisted by itself.
const habits = createHabitTracker()
const emptyEvidence = Object.freeze({
  suggested: false,
  distinctCards: 0,
  dismissed: false,
  optedOut: false,
})
const habitServerSnapshot = () => 0
const blank = Object.freeze({})
export function usePreset(store, kind, key, enabled, requested = {}, cardKey=key) {
  const [state, set] = React.useState(null)
  const [error, warn] = React.useState("")
  const [reload, retry] = React.useReducer((n) => n + 1, 0)
  React.useSyncExternalStore(habits.subscribe, habits.version, habitServerSnapshot)
  React.useEffect(() => {
    if (!enabled) return
    let active = true
    function refresh(event) {
      if (active) {
        if (event?.type !== "kc-presets") set(null)
        retry()
      }
    }
    function recheck() {
      if (!document.hidden) refresh()
    }
    window.addEventListener("kc-presets", refresh)
    document.addEventListener("visibilitychange", recheck)
    loadStyles()
      .then((s) => {
        if (active) {
          set(s)
          warn("")
        }
      })
      .catch((e) => {
        if (active) {
          set(null)
          warn(
            e.message === "personal"
              ? "Compte personnel requis."
              : e.message === "disabled"
                ? "Mémoire ou contexte désactivé."
                : "Mémoire indisponible.",
          )
        }
      })
    return () => {
      active = false
      window.removeEventListener("kc-presets", refresh)
      document.removeEventListener("visibilitychange", recheck)
    }
  }, [enabled, reload, kind])
  const account = enabled && state?.account
  const record = account ? state.styles.get(kind) : null
  const [local, change] = useShared(store, `temporary:${key}:${kind}:${account || "-"}`, blank)
  const value = { ...defaults(kind), ...record?.style, ...requested, ...local }
  function styleFor(candidate) {
    if (kind === "Chart" && candidate?.view === "initial") return null
    try {
      return encode(kind, candidate)
    } catch {
      return null
    }
  }
  function suggestionFor(candidate = value) {
    if (!enabled || !account || !state || state.capture !== true) return emptyEvidence
    const style = styleFor(candidate)
    if (!style) return emptyEvidence
    return habits.suggestion({ account, kind, style, capture: true })
  }
  function choose(fields) {
    change({ ...local, ...fields })
    if (!enabled || !account || !state || state.capture !== true) return
    const candidate = { ...value, ...fields }
    const style = styleFor(candidate)
    if (!style) return
    habits.record({ account, kind, style, card:cardKey, capture: true })
  }
  function dismiss(candidate = value) {
    if (!account || !state) return false
    const style = styleFor(candidate)
    if (!style) return false
    return habits.dismiss({ account, kind, style }).dismissed
  }
  function setOptOut(optOut) {
    if (!account) return false
    return habits.setOptOut({ account, optOut: optOut === true }).changed
  }
  function clearLearning() {
    if (!account) return false
    return habits.clear(account).cleared
  }
  const suggestion = suggestionFor(value)
  const optedOut = !!account && habits.isOptedOut(account)
  return {
    value,
    library: state?.library?.get(kind) ?? new Map(),
    local,
    record,
    account,
    choose,
    hint: suggestion.suggested,
    evidence: suggestion,
    suggestionFor,
    dismiss,
    optedOut,
    setOptOut,
    clearLearning,
    error,
    retry,
    enabled,
    clear: () => {
      change(blank)
    },
    update: set,
  }
}
function Select({ name, options, value, onChange }) {
  return (
    <label>
      {name}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  )
}
export function PresetMenu({ prefs, view, switchView = () => {}, canUse = () => true }) {
  const [pending, stage] = React.useState(null),
    [busy, lock] = React.useState(false),
    [message, say] = React.useState("")
  const { value, record, account, choose, enabled, error, retry } = prefs
  const kind = value.kind
  const [command, type] = React.useState("")
  if (!enabled) return null
  const current = { ...value, view: view || value.view }
  const evidence = prefs.suggestionFor
    ? prefs.suggestionFor(current)
    : { suggested: !!prefs.hint, distinctCards: 0 }
  const text = encode(kind, current)
  const saved = record?.style && encode(kind, record.style)
  const match = saved === text
  const showHint = evidence.suggested && !match
  const ready =
    pending && pending.account === account && pending.text === text && pending.version === record?.at
  function prepare(reset) {
    say("")
    stage({ account, text, reset, version: record?.at })
  }
  async function confirm(e) {
    if (!e.isTrusted || busy || !ready || !account) return
    lock(true)
    try {
      const result = await saveStyle(
        account,
        kind,
        pending.reset ? null : current,
        pending.version,
        pending.duplicate,
      )
      if (!result) {
        stage({ ...pending, duplicate: true })
        return
      }
      prefs.update(result)
      prefs.clear()
      stage(null)
      say(pending.reset ? "Retour au style initial enregistré." : "Préférence vérifiée dans ta mémoire.")
      window.dispatchEvent(new Event("kc-presets"))
    } catch {
      stage(null)
      say("Enregistrement non confirmé. Vérifie la page Mémoire avant de réessayer.")
      retry()
    } finally {
      lock(false)
    }
  }
  function dismissHint() {
    prefs.dismiss(current)
    stage(null)
    say("Suggestion masquée pour cette session.")
  }
  function toggleOptOut(checked) {
    prefs.setOptOut(checked)
    stage(null)
    say(checked ? "Suggestions désactivées pour cette session." : "Suggestions réactivées pour cette session.")
  }
  function clearLearning() {
    prefs.clearLearning()
    stage(null)
    say("Apprentissage de cette session effacé.")
  }
  const title =
    {
      fx: "EUR/USD",
      stats: "Référence",
      weather: "Météo",
      inventory: "Stocks simulés",
      sales: "Ventes simulées",
      vault: "Flux privés",
      Chart: "Graphiques",
      Table: "Tableaux",
      Calendar: "Calendrier",
      GeoMap: "Cartes",
    }[kind] || kind
  return (
    <details
      className="kc-presets"
      onToggle={(e) => {
        if (e.currentTarget.open && e.currentTarget.getBoundingClientRect().bottom > window.innerHeight)
          e.currentTarget.scrollIntoView({ block: "nearest" })
        if (!e.currentTarget.open) {
          stage(null)
          say("")
        }
      }}
    >
      <summary>
        {showHint
          ? "Garder cette présentation ?"
          : match
            ? "Mon style · " + title
            : "Présentation · " + title}
      </summary>
      <div className="kc-style-body">
        {!ready && (
          <form
            className="kc-command"
            onSubmit={(e) => {
              e.preventDefault()
              e.stopPropagation()
              const change = phrase(command, current, canUse)
              if (!change)
                return say("Commande ambiguë ou vue indisponible. Essaie les contrôles ci-dessous.")
              choose({ ...change, view: change.view || current.view })
              if (change.view) switchView(change.view)
              type("")
              say("Appliqué à cette carte uniquement.")
            }}
          >
            <input
              aria-label="Décrire la présentation"
              placeholder={
                kind === "fx"
                  ? "Courbe 30 min"
                  : kind === "Table"
                    ? "En synthèse compacte"
                    : "Style violet compact"
              }
              maxLength={120}
              value={command}
              onChange={(e) => type(e.target.value)}
            />
            <button type="submit" disabled={!command.trim()}>
              Essayer
            </button>
          </form>
        )}
        {showHint && (
          <div className="kc-habit">
            <div>Présentation repérée sur {evidence.distinctCards} cartes distinctes.</div>
            <button type="button" onClick={dismissHint}>
              Masquer cette suggestion
            </button>
          </div>
        )}
        {kind === "fx" && current.view === "line" && (
          <Select
            name="Indicateurs"
            options={indicators}
            value={value.overlay}
            onChange={(overlay) => choose({ overlay, view: current.view })}
          />
        )}
        <Select
          name="Accent"
          options={palettes}
          value={value.palette}
          onChange={(palette) => choose({ palette, view: current.view })}
        />
        <Select
          name="Espacement"
          options={densities}
          value={value.density}
          onChange={(density) => choose({ density, view: current.view })}
        />
        {error ? (
          <div>
            {error}{" "}
            <button type="button" onClick={retry}>
              Réessayer
            </button>
          </div>
        ) : !account ? (
          "Lecture des préférences…"
        ) : (
          <>
            {saved && <div>Par défaut : {saved.split(" : ")[1]}</div>}
            {ready ? (
              <>
                <div>
                  {pending.duplicate
                    ? "Une préférence similaire existe. Ajouter une nouvelle version ?"
                    : pending.reset
                      ? "Revenir au style initial sans effacer les anciennes notes ?"
                      : "À ajouter à ta mémoire personnelle : " + text.split(" : ")[1]}
                </div>
                <div>
                  <button type="button" className="kc-save-style" disabled={busy} onClick={confirm}>
                    {busy ? "Vérification…" : "Confirmer dans Mémoire"}
                  </button>{" "}
                  <button type="button" disabled={busy} onClick={() => stage(null)}>
                    Annuler
                  </button>
                </div>
              </>
            ) : (
              <>
                {!match && <div>Seul le style est retenu, après confirmation.</div>}
                <div>
                  {!match && (
                    <button type="button" className="kc-save-style" onClick={() => prepare(false)}>
                      {saved ? "Mettre à jour" : "Retenir ce style"}
                    </button>
                  )}{" "}
                  {saved && (
                    <button type="button" onClick={() => prepare(true)}>
                      Réinitialiser
                    </button>
                  )}
                </div>
              </>
            )}
            <div className="kc-habits">
              <label>
                <input
                  type="checkbox"
                  checked={!!prefs.optedOut}
                  onChange={(e) => toggleOptOut(e.target.checked)}
                />{" "}
                Ne plus suggérer pendant cette session
              </label>{" "}
              <button type="button" onClick={clearLearning} title="Effacer l'apprentissage de cette session">
                Effacer l'apprentissage
              </button>
            </div>
          </>
        )}
        {message && <div role="status">{message}</div>}
        {account && !ready && (
          <Wardrobe
            key={account + kind}
            prefs={prefs}
            current={current}
            canUse={canUse}
            apply={(style) => {
              choose(style)
              switchView(style.view)
            }}
          />
        )}
      </div>
    </details>
  )
}

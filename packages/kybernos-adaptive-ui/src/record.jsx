import React from "react"
import { submit } from "./draft.js"
import { ago } from "./provenance.js"
import { Provenance, useNow } from "./provenance.jsx"
import { changed, message, problem, screen, shown, starting } from "./record-flow.js"
import { useShared } from "./shared.js"
import css from "./record.css"

const ROUTE = "/kybernos-adaptive-ui/record"
async function api(id, body) {
  const r = await fetch(body ? ROUTE : `${ROUTE}?id=${encodeURIComponent(id)}`, {
    credentials: "same-origin",
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) } : {}),
  })
  const data = await r.json().catch(() => null)
  if (data?.ok !== true) throw Error(data?.error ?? "error")
  return data
}
const badge = (tone, label, detail = "") => ({ key: "record", tone, label, detail, title: detail || label })
const WAITING = ["prepared", "asking", "writing"]

/** One HubSpot record (1.3): read, change, compare, ask, and what came of it. The host holds the values and does the writing. */
export function Record({ node, readonly, formStore, host }) {
  const key = node.record
  const [record, setRecord] = useShared(formStore, `record:${key}`, null)
  const [ui, setUi] = useShared(formStore, `record-ui:${key}`, null)
  const [draft, setDraft] = useShared(formStore, `record-draft:${key}`, null)
  const [error, setError] = React.useState("")
  const [working, setWorking] = React.useState(false)
  const now = useNow()
  const waiting = !!record && WAITING.includes(record.state)

  // Read once, then again while something is going on in the chat.
  React.useEffect(() => {
    if (readonly) return
    let stopped = false
    let timer
    const tick = async () => {
      try {
        const { record: next } = await api(key)
        if (!stopped && next.rev !== formStore.values.get(`record:${key}`)?.rev) setRecord(next)
      } catch (e) {
        if (!stopped) setError(e.message)
      }
      if (!stopped && waiting) timer = setTimeout(tick, 1200)
    }
    tick()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [key, readonly, waiting])

  if (readonly) return <p>Cette fiche se lit et se modifie depuis le chat où elle a été ouverte.</p>
  if (!record)
    return error ? <p role="alert">{problem(error)}</p> : <p role="status">Lecture de la fiche…</p>

  const step = screen(record, ui)
  const values = draft?.rev === record.rev ? draft.values : starting(record)
  const diff = changed(record, values)
  const go = (next, start) => {
    setError("")
    setDraft({ rev: record.rev, values: start ?? values })
    setUi({ rev: record.rev, step: next })
  }
  const run = async (work) => {
    setWorking(true)
    setError("")
    try {
      await work()
    } catch (e) {
      setError(e.message)
      if (e.message === "changed_meanwhile") setRecord((await api(key).catch(() => ({ record }))).record)
    }
    setWorking(false)
  }
  const reread = () => run(async () => setRecord((await api(key, { op: "read" })).record))
  const ask = (e) => {
    if (!e.isTrusted) return
    run(async () => {
      const out = await api(key, { op: "prepare", rev: record.rev, values: Object.fromEntries(diff.map((f) => [f.key, values[f.key]])) })
      setRecord(out.record)
      try {
        await submit(host.ctx, host.sessionId, message(out.ticket))
      } catch {
        setRecord((await api(key, { op: "read" })).record)
        throw Error("chat")
      }
    })
  }

  const rows = (fields, value) => (
    <dl>
      {fields.map((f) => (
        <div key={f.key}>
          <dt>{f.label.fr}</dt>
          <dd>{value(f)}</dd>
        </div>
      ))}
    </dl>
  )
  const change = (from, to) => (f) => (
    <>
      <del>{shown(f, from[f.key])}</del> <span aria-label="devient">→</span> <ins>{shown(f, to[f.key])}</ins>
    </>
  )
  const draftRows = () => rows(diff, change(record.values, values))
  const button = (label, onClick, main = false, disabled = false) => (
    <button type="button" className={main ? "main" : undefined} disabled={disabled || working} onClick={onClick}>
      {label}
    </button>
  )
  const when = ago(record.at, now)
  const view = {
    read: () => [
      badge("ok", "Lu dans HubSpot", when),
      rows(record.fields, (f) => shown(f, record.values[f.key])),
      <>{button("Relire", reread)}{button("Modifier", () => go("edit"), true)}</>,
    ],
    edit: () => [
      badge("neutral", "Brouillon", "rien n’est envoyé"),
      <>
        <form onSubmit={(e) => e.preventDefault()}>
          {record.fields.map((f) => {
            const props = {
              value: values[f.key],
              disabled: f.locked,
              required: f.required,
              onChange: (e) => setDraft({ rev: record.rev, values: { ...values, [f.key]: e.target.value } }),
            }
            return (
              <label key={f.key}>
                {f.label.fr}
                {f.type === "choice" ? (
                  <select {...props}>
                    {!f.required || !values[f.key] ? <option value="">Aucun</option> : null}
                    {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : (
                  <input {...props} type={f.type} maxLength={200} {...(f.type === "number" ? { min: 0, step: "0.01", inputMode: "decimal" } : {})} />
                )}
              </label>
            )
          })}
        </form>
        <p className="krec-hint">
          {diff.length ? `${diff.length} champ${diff.length > 1 ? "s" : ""} changé${diff.length > 1 ? "s" : ""}` : "Change au moins un champ."}
        </p>
      </>,
      <>
        {button("Annuler", reread)}
        {button("Voir avant / après", (e) => {
          const form = e.currentTarget.closest(".krec").querySelector("form")
          if (form.reportValidity()) go("review")
        }, true, !diff.length)}
      </>,
    ],
    review: () => [
      badge("neutral", "Brouillon", "rien n’est envoyé"),
      diff.length ? (
        <>
          {draftRows()}
          <p className="krec-hint">
            Les autres champs ne bougent pas. La fiche sera relue juste avant l’écriture : si elle a changé, rien n’est écrit.
          </p>
        </>
      ) : <p>La fiche contient déjà ces valeurs.</p>,
      <>
        {button(diff.length ? "Corriger" : "Modifier", () => go("edit"))}
        {diff.length ? button("Demander l’écriture", ask, true) : button("Voir la fiche", reread, true)}
      </>,
    ],
    prepared: () => [
      badge("neutral", "Demande envoyée", "rien n’est écrit"),
      <>{draftRows()}<p className="krec-hint">Kaby va te demander ton accord dans le chat.</p></>,
      button("Annuler la demande", reread),
    ],
    asking: () => [
      badge("warn", "En attente de ton accord", "rien n’est écrit"),
      <>{draftRows()}<p className="krec-hint">Réponds à la demande d’accord du chat.</p></>,
    ],
    writing: () => [badge("neutral", "Écriture en cours"), draftRows()],
    done: () => [
      badge("ok", "Écrit dans HubSpot", `relu et vérifié ${when}`),
      rows(record.fields, (f) => (
        <>
          {shown(f, record.values[f.key])}
          {record.before && Object.hasOwn(record.before, f.key) ? <small>avant : {shown(f, record.before[f.key])}</small> : null}
        </>
      )),
      <>
        {button("Rétablir les anciennes valeurs", () => go("review", starting(record, record.before)))}
        {button("Modifier encore", () => go("edit", starting(record)), true)}
      </>,
    ],
    refused: () => [
      badge("muted", "Refusé", "rien n’a été écrit"),
      draftRows(),
      <>{button("Abandonner", reread)}{button("Reprendre le brouillon", () => go("edit"), true)}</>,
    ],
    stale: () => [
      badge("warn", "Rien n’a été écrit", "la fiche a changé"),
      <>
        <p>Entre ta lecture et l’écriture, cette fiche a été modifiée dans HubSpot.</p>
        {rows(record.fields.filter((f) => record.was[f.key] !== record.values[f.key]), change(record.was, record.values))}
        <p className="krec-hint">Ta modification est gardée en brouillon : reprends-la sur la fiche à jour.</p>
      </>,
      <>{button("Abandonner", reread)}{button("Reprendre sur la fiche à jour", () => go("review"), true)}</>,
    ],
    failed: () => [
      badge("error", "Rien n’a été écrit"),
      <><p>{problem(record.error)}</p>{draftRows()}</>,
      <>{button("Abandonner", reread)}{button("Reprendre le brouillon", () => go("edit"), true)}</>,
    ],
    unsure: () => [
      badge("error", "À vérifier", "écriture non confirmée"),
      <p>La demande est partie, mais je ne peux pas confirmer ce que HubSpot a gardé. Ouvre la fiche dans HubSpot avant de recommencer.</p>,
      button("Relire la fiche", reread, true),
    ],
  }[step]()
  return (
    <div className="krec" data-kb="kybernos-adaptive-ui-record" data-step={step}>
      <style>{css}</style>
      <Provenance badge={view[0]} live />
      <h3>{record.title}</h3>
      {view[1]}
      {error && <p role="alert">{problem(error)}</p>}
      {view[2] && <div className="krec-act">{view[2]}</div>}
    </div>
  )
}

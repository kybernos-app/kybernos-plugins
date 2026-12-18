import React from "react"
import { prepare } from "./draft.js"
import {
  actionsFor,
  buildRecordIntent,
  choicesFor,
  fieldFor,
  isSupportedRecordSource,
  targetFor,
} from "./record-actions.js"

// Only a person's click prepares an unsent draft: nothing is sent, no route is called.
export function RecordActions({ host, source }) {
  const [kind, chooseKind] = React.useState("")
  const [targetKey, chooseTarget] = React.useState("")
  const [notice, say] = React.useState("")

  React.useEffect(() => {
    chooseKind("")
    chooseTarget("")
    say("")
  }, [source])

  const supported = isSupportedRecordSource(source)
  const actions = supported ? actionsFor(source) : null
  const choices = supported ? choicesFor(source) : null
  const field = supported ? fieldFor(source) : null
  const target = supported ? targetFor(source, kind, kind === "edit" ? targetKey : undefined) : null
  const draft = target ? buildRecordIntent(source, kind, target.key) : null

  if (!supported || !host || !host.ctx) return null

  return (
    <details
      className="kc-data"
      onToggle={(e) => {
        if (!e.currentTarget.open) say("")
      }}
    >
      <summary>Actions sur les fiches · {source}</summary>
      <p>
        Prépare une action à relire avant tout changement. La fiche réelle est désignée dans le chat :
        l’assistant en montre un aperçu puis attend ta confirmation.
      </p>
      <label>
        Type d’action
        <select
          aria-label="Type d’action"
          value={kind}
          onChange={(e) => {
            chooseKind(e.target.value)
            chooseTarget("")
            say("")
          }}
        >
          <option value="">Choisir une action</option>
          {actions.map((action) => (
            <option key={action.kind} value={action.kind}>
              {action.label}
            </option>
          ))}
        </select>
      </label>
      {kind === "edit" && (
        <label>
          {field} cible
          <select
            aria-label={`${field} cible`}
            value={targetKey}
            onChange={(e) => {
              chooseTarget(e.target.value)
              say("")
            }}
          >
            <option value="">Choisir…</option>
            {choices.map((choice) => (
              <option key={choice.key} value={choice.key}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {target && kind !== "edit" && (
        <p>
          <strong>{field} :</strong> {target.label}
        </p>
      )}
      {draft && (
        <>
          <strong>{draft.split("\n")[1]}</strong>
          <details><summary>Lire le brouillon complet</summary><p style={{whiteSpace:'pre-line'}}>{draft}</p></details>
          <small>
            Rien n’est envoyé ni modifié. Le texte reste dans le champ de saisie, à relire et à envoyer
            toi-même. Aucune donnée personnelle ni texte libre : ne saisis pas de valeur sensible.
          </small>
          <button
            type="button"
            onClick={(e) => {
              if (!e.isTrusted) return
              say(
                prepare(host.ctx, host.sessionId)(draft)
                  ? "Brouillon prêt à relire. Rien envoyé."
                  : "Brouillon existant ou fil indisponible. Rien envoyé.",
              )
            }}
          >
            Préparer le brouillon
          </button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </details>
  )
}

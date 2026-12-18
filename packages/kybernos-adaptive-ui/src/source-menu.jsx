import React from "react"
import { prepare } from "./draft.js"
import {RecordActions} from './record-actions.jsx'
import { sources, requestFor } from "./sources.js"
export function SourceMenu({ report, host }) {
  const [key, select] = React.useState(report?.label || "")
  const [picked,mark]=React.useState(false)
  const [notice, say] = React.useState("")
  const s = sources.find((x) => x.label === key)
  const draft = requestFor(key)
  return (
    <details
      className="kc-data"
      onToggle={(e) => {
        if (!e.currentTarget.open) say("")
      }}
    >
      <summary>
        {report ? "Demander un nouveau bilan" : "Mes données · préparer un bilan"}
      </summary>
      <label>
        Source à consulter
        <select
          value={key}
          onChange={(e) => {
            select(e.target.value)
            mark(true)
            say("")
          }}
        >
          <option value="">Choisir une source</option>
          {sources.map((x) => (
            <option key={x.label}>{x.label}</option>
          ))}
        </select>
      </label>
      {s && (
        <>
          <strong>{s.title}</strong>
          <p>{draft}</p>
        </>
      )}
      <small>
        La disponibilité sera vérifiée après envoi du message. Lecture unique, sans modification. Les chiffres
        resteront dans ce fil.
      </small>
      {draft && (
        <button
          type="button"
          onClick={(e) => {
            if (e.isTrusted)
              say(
                prepare(host.ctx, host.sessionId)(draft)
                  ? "Brouillon prêt à relire. Rien envoyé."
                  : "Brouillon existant ou fil indisponible. Rien envoyé.",
              )
          }}
        >
          Préparer la demande
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {picked&&<RecordActions key={key} host={host} source={key}/>}
      {!picked&&report&&['CRM Kybernos','Commandes Kybernos','Stock Kybernos'].includes(key)&&<button type="button" onClick={e=>{if(e.isTrusted)mark(true)}}>Afficher les actions · {key}</button>}
    </details>
  )
}

import React from "react"
import { version } from "../package.json"
import { report } from "./experience.js"
import { offered } from "./share.js"
import { readState, readViews } from "./trade-store.js"
import { load, save, setConsent } from "./usage.js"
import style from "./view.css"
import css from "./experience.css"

// Settings is one page in one language, so this row speaks English too, unlike the cards.
const english = () => {
  try {
    return String(globalThis.__KB_LANG_RESOLVE__?.() || "").split(/[-_]/)[0] === "en"
  } catch {
    return false
  }
}
const EVENT = {
  shown: ["cartes affichées", "cards shown"], revised: ["cartes modifiées", "cards changed"], pinned: ["cartes épinglées", "cards pinned"],
  plain: ["fils en texte seul", "chats in plain text"], invalid: ["cartes illisibles", "unreadable cards"], error: ["cartes introuvables", "cards not found"],
  kept: ["widgets gardés", "widgets kept"], removed: ["widgets retirés", "widgets removed"], down_look: ["« la présentation ne va pas »", "“the presentation is wrong”"],
  down_figures: ["« les chiffres ne vont pas »", "“the figures are wrong”"], down_card: ["« pas la bonne carte »", "“not the right card”"],
}

/** The one switch, in Settings › General: whether this browser counts, and what exactly would be shared. */
export function ExperienceSetting() {
  const t = (fr, en) => (english() ? en : fr)
  const [on, set] = React.useState(() => load().consent)
  const [sends, sending] = React.useState(false)
  React.useEffect(() => {
    let here = true
    // A yes given when nothing was sent is not a yes to sending: the box is asked again.
    offered().then((yes) => here && yes && (sending(true), set(load().send === true)))
    return () => { here = false }
  }, [])
  const [open, show] = React.useState(false)
  const [body, setBody] = React.useState()
  const [failed, fail] = React.useState(false)
  React.useEffect(() => {
    if (!open) return
    const c = new AbortController()
    setBody(undefined)
    fail(false)
    Promise.all([readViews(c.signal), readState(c.signal).catch(() => null)])
      // Today counts too here: the person sees everything there is, not only the finished days.
      .then(([views, state]) => setBody(report(load(), views, state, { plugin: version, now: Date.now() + 86400000 })))
      .catch(() => !c.signal.aborted && fail(true))
    return () => c.abort()
  }, [open, on])
  const totals = {}
  for (const day of body?.days ?? []) for (const [k, n] of Object.entries(day.counts)) totals[k.split(":")[0]] = (totals[k.split(":")[0]] ?? 0) + n
  return (
    <div className="kc kx" data-kb="kybernos-adaptive-ui-experience">
      <style>{style + css}</style>
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            save(setConsent(load(), e.target.checked, sends))
            set(e.target.checked)
          }}
        />
        <span>
          <b>{t("Aider à améliorer Kybernos", "Help improve Kybernos")}</b>
          <small>
            {t("Partager comment tu te sers des cartes et des widgets, ce qui ne te va pas et les erreurs. Jamais tes chiffres, tes textes ni un nom.", "Share how you use cards and widgets, what does not suit you, and errors. Never your figures, your texts or a name.")}{" "}
            {sends
              ? t("Envoyé à Kybernos une fois par jour et additionné à celui des autres, sans garder de qui il vient.", "Sent to Kybernos once a day and added to everyone else’s, without keeping who it came from.")
              : t("Pour l’instant, tout reste sur cet appareil : rien n’est encore envoyé.", "For now everything stays on this device: nothing is sent yet.")}
          </small>
        </span>
      </label>
      {on && <button type="button" aria-expanded={open} onClick={() => show(!open)}>{open ? t("Fermer", "Close") : t("Voir ce qui serait partagé", "See what would be shared")}</button>}
      {on && open && (
        <div className="kx-what" role="region" aria-label={t("Ce qui serait partagé", "What would be shared")}>
          {failed ? <p role="alert">{t("Impossible de le lire pour le moment. Réessaie.", "It cannot be read right now. Try again.")}</p> : !body ? <p role="status">{t("Lecture…", "Reading…")}</p> : (
            <>
              <ul>
                {Object.entries(totals).map(([k, n]) => <li key={k}>{n} × {EVENT[k] ? t(...EVENT[k]) : k}</li>)}
                <li>{t("Recettes des widgets gardés, sans titre ni nom de champ", "Recipes of the kept widgets, without title or field name")} : {body.widgets.length}</li>
                <li>{t("Version du module", "Module version")} : {body.plugin}</li>
              </ul>
              <details>
                <summary>{t("Le contenu exact", "The exact content")}</summary>
                <pre tabIndex={0}>{JSON.stringify(body, null, 2)}</pre>
              </details>
              <p>{t("Décocher la case efface les compteurs de cet appareil.", "Unticking the box erases the counters of this device.")}{sends && " " + t("Plus rien ne part ensuite ; ce qui est déjà parti, fondu dans les totaux, ne peut pas être retrouvé.", "Nothing leaves after that; what has already left is part of the totals and cannot be found again.")}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

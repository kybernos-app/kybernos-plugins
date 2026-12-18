import React from "react"
import { encode, names, saveStyle, titleFor } from "./presets.js"

const summary = (s) => encode(s.kind, s).split(" : ")[1]
export function Wardrobe({ prefs, current, apply, canUse }) {
  const { account, library, update } = prefs
  const [draft, set] = React.useState(null),
    [busy, lock] = React.useState(false),
    [notice, say] = React.useState("")
  const list = Array.from(library.values())
    .filter((x) => x.style)
    .sort((a, b) => a.slot - b.slot)
  const slot = Array.from({ length: 12 }, (_, i) => i + 1).find((i) => !library.get(i)?.style)
  const kind = current.kind
  function start(action, item) {
    say("")
    const target = ["Créer", "Dupliquer"].includes(action) ? slot : item.slot
    set({
      action,
      slot: target,
      previous: library.get(target)?.at,
      style: action === "Retirer" ? null : action === "Modifier" || action === "Créer" ? current : item.style,
      name: action === "Dupliquer" ? item.name + " Copie" : item?.name || "",
      original: item?.name,
    })
  }
  const name = titleFor(draft?.name)
  const valid =
    draft &&
    name &&
    !list.some((x) => x.slot !== draft.slot && x.name === name) &&
    !(draft.action === "Renommer" && draft.original === name)
  async function save(e) {
    if (!e.isTrusted || busy || !valid) return
    lock(true)
    try {
      const state = await saveStyle(account, kind, draft.style, draft.previous, draft.again, {
        slot: draft.slot,
        name,
      })
      if (!state) {
        set({ ...draft, again: true })
        say("Une note proche existe. Confirmer cette nouvelle version ?")
        return
      }
      update(state)
      set(null)
      say(draft.style ? "Style vérifié dans ta bibliothèque." : "Style retiré de ta bibliothèque.")
      window.dispatchEvent(new Event("kc-presets"))
    } catch {
      set(null)
      say("Modification non confirmée. Actualise avant de réessayer.")
    } finally {
      lock(false)
    }
  }
  return (
    <details
      className="kc-library"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          set(null)
          say("")
        }
      }}
    >
      <summary>Mes présentations · {list.length}</summary>
      {!draft ? (
        <>
          <p>Pour ce type de carte. Appliquer ne change pas ton style par défaut.</p>
          {list.map((item) => (
            <div className="kc-look" key={item.slot}>
              <strong>{item.name}</strong>
              <div>{summary(item.style)}</div>
              <div>
                <button
                  type="button"
                  className="kc-save-style"
                  disabled={!canUse(item.style.view)}
                  onClick={() => {
                    apply(item.style)
                    say("Appliqué à cette carte uniquement.")
                  }}
                >
                  Appliquer
                </button>
                {["Modifier", "Renommer", "Dupliquer", "Retirer"].map((action) => (
                  <button
                    type="button"
                    key={action}
                    disabled={action === "Dupliquer" && !slot}
                    onClick={() => start(action, item)}
                  >
                    {action}
                  </button>
                ))}
              </div>
              {!canUse(item.style.view) && <small>Colonnes incompatibles avec cette vue.</small>}
            </div>
          ))}
          {slot ? (
            <button type="button" onClick={() => start("Créer")}>
              Nommer ce style
            </button>
          ) : (
            <p>12 styles. Retire un style pour en créer un autre.</p>
          )}
        </>
      ) : (
        <div className="kc-look">
          <strong>
            {draft.action} {draft.original || "une présentation"}
          </strong>
          {draft.style ? (
            <>
              <p>
                {draft.action === "Modifier" ? "Remplacer par les réglages actuels : " : ""}
                {summary(draft.style)}
              </p>
              <label>
                Nom du style
                <input
                  autoComplete="off"
                  maxLength={40}
                  placeholder="Ex. Marchés Matin"
                  value={draft.name}
                  disabled={busy}
                  onChange={(e) => {
                    say("")
                    set({ ...draft, name: e.target.value, again: false })
                  }}
                />
              </label>
              <details>
                <summary>Composer le nom · 1 à 4 mots</summary>
                {names.concat(["1", "2", "3"]).map((w) => (
                  <button
                    type="button"
                    key={w}
                    onClick={() => set({ ...draft, name: (draft.name + " " + w).trim(), again: false })}
                  >
                    {w}
                  </button>
                ))}
              </details>
              <p>
                {valid
                  ? `Mémoire personnelle : ${name}`
                  : "Choisis un nom unique avec les mots proposés, sans donnée privée."}
              </p>
            </>
          ) : (
            <p>
              Masquer ce style sur tes appareils. Le style par défaut et les anciennes notes dans Mémoire
              restent inchangés.
            </p>
          )}
          <button type="button" className="kc-save-style" onClick={save} disabled={!valid || busy}>
            {busy
              ? "Vérification…"
              : draft.again
                ? "Confirmer la nouvelle version"
                : "Confirmer dans Mémoire"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              set(null)
              say("")
            }}
          >
            Annuler
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </details>
  )
}

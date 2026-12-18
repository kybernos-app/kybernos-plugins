import React from "react"
import { useShared } from "./shared.js"
function safe(cards, node) {
  const image = (v) => typeof v === "string" && (!v || /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(v))
  return (
    Array.isArray(cards) &&
    cards.length === node.cards.length &&
    new Set(cards.map((c) => c.id)).size === cards.length &&
    cards.every(
      (c) =>
        Number.isSafeInteger(c.id) &&
        c.id >= 0 &&
        c.id < cards.length &&
        node.columns.includes(c.stage) &&
        [c.title, c.detail, c.description, c.owner ?? "", c.priority ?? "", c.due ?? ""].every(
          (v) => typeof v === "string",
        ) &&
        image(c.image) &&
        (!c.extraImages || (Array.isArray(c.extraImages) && c.extraImages.every(image))) &&
        (!c.checklist ||
          (Array.isArray(c.checklist) &&
            c.checklist.every((x) => typeof x.text === "string" && typeof x.done === "boolean"))),
    )
  )
}
export function useLocalBoard({ node, scope, versionKey, readonly, formStore, save, saved, say }) {
  const key = "kc10:" + JSON.stringify([scope, versionKey]),
    source = JSON.stringify(node)
  const [meta, set] = useShared(formStore, "local:" + key + source, null)
  React.useLayoutEffect(() => {
    if (readonly || !scope || meta) return
    try {
      const raw = localStorage.getItem(key),
        data = raw ? JSON.parse(raw) : null
      if (data && (data.source !== source || !safe(data.cards, node))) throw Error()
      if (data && !saved) save(data.cards)
      set({ raw, ref: data?.cards })
    } catch {
      say("Copie indisponible ou différente. Aucune donnée remplacée.")
    }
  }, [key, source, readonly, meta])
  function write(remove) {
    if (readonly || !scope || !meta) {
      say("Stockage local indisponible.")
      return
    }
    if (!saved && !remove) {
      say("Modifie une fiche avant de sauvegarder.")
      return
    }
    try {
      if (localStorage.getItem(key) !== meta.raw) {
        say("Une autre fenêtre a modifié la copie. Recharge avant de continuer.")
        return
      }
      if (remove) {
        localStorage.removeItem(key)
        set({ raw: null })
        say("Copie effacée. Le brouillon reste ouvert.")
        return
      }
      if (!safe(saved, node)) throw Error()
      const raw = JSON.stringify({ cards: saved, source })
      localStorage.setItem(key, raw)
      set({ raw, ref: saved })
      say("Tableau enregistré dans ce navigateur uniquement.")
    } catch {
      say("Échec de sauvegarde. Vérifie la place disponible ou réduis les photos.")
    }
  }
  return {
    persist: () => write(false),
    erase: () => write(true),
    exists: !!meta?.raw,
    dirty: saved && saved !== meta?.ref,
  }
}

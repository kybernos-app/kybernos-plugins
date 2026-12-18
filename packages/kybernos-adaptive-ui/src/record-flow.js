// What the HubSpot card shows, from what the host says and where the person is. No React here.

/** The fields whose value in `draft` differs from the record's. */
export const changed = (record, draft) =>
  record.fields.filter((f) => !f.locked && Object.hasOwn(draft, f.key) && draft[f.key] !== record.values[f.key])

/** The screen: the person's own step when they took one on this very reading, else the one the host's state calls for. */
export function screen(record, ui) {
  if (["prepared", "asking", "writing"].includes(record.state)) return record.state
  if (ui && ui.rev === record.rev) return ui.step
  return record.state === "read" && record.draft ? "review" : record.state
}

/** Values to start the form from: the record, then what is still in draft. */
export const starting = (record, extra) => ({ ...record.values, ...(extra ?? record.draft ?? {}) })

export function shown(field, value) {
  if (value === undefined || value === "") return "vide"
  if (field.options) return field.options.find((o) => o.value === value)?.label ?? value
  if (field.type === "number") return Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 2 })
  if (field.type === "date") return value.split("-").reverse().join("/")
  return value
}

/** The message the card sends in the chat. It names no record and no value: those stay on the computer, and HubSpot text never speaks for the person. */
export const message = (ticket) =>
  `J’ai préparé une modification sur la carte HubSpot. Demande-moi mon accord pour l’écrire. Demande ${ticket}`

export const problems = {
  unknown_record: "Cette fiche n’est plus reliée. Redemande-la dans le chat pour la relire.",
  refused: "Ouvre cette carte dans Kybernos sur ton ordinateur, connecté à ton compte.",
  refused_on_phone: "Cette fiche se lit et se modifie sur l’ordinateur.",
  changed_meanwhile: "La fiche vient d’être relue. Vérifie les valeurs avant de continuer.",
  nothing_to_change: "Change au moins un champ.",
  bad_email: "Cette adresse e-mail n’est pas valide.",
  bad_number: "Le montant est un nombre positif, avec deux décimales au plus.",
  bad_date: "Cette date n’est pas valide.",
  required: "Ce champ ne peut pas rester vide.",
  busy: "Une demande est déjà en cours sur cette fiche.",
  not_connected: "HubSpot n’est pas connecté. Vérifie la page Connexions.",
  not_found: "HubSpot ne trouve plus cette fiche.",
  unreadable: "HubSpot ne répond pas. Rien n’a été écrit.",
  rejected: "HubSpot a refusé cette modification. La fiche est restée comme avant.",
  no_approval: "L’accord n’a pas pu être demandé ici. Rien n’a été écrit.",
  chat: "Le message n’est pas parti. Rien n’est écrit. Réessaie depuis le chat de cette carte.",
}
export const problem = (code) => problems[code] ?? "Une erreur est survenue. Relis la fiche avant de continuer."

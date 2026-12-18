import { validate } from "./contract.js"

const store = "kabycard:pins:v1"
export const LIMIT = 24

export function checkKey(key, cardId) {
  try {
    if (typeof key !== "string" || key.length > 300) throw Error()
    const pair = JSON.parse(key)
    if (!Array.isArray(pair) || pair.length !== 2 || JSON.stringify(pair) !== key) throw Error()
    const [scope, id] = pair
    if (typeof scope !== "string" || !scope.trim() || typeof id !== "string" || !id.trim()) throw Error()
    if (cardId !== undefined && id !== cardId) throw Error()
  } catch {
    throw Error("Identifiant de l’épingle invalide.")
  }
}

export function checkPin({ key, title, card, variant, at }) {
  if (typeof title !== "string" || !title || title !== title.trim() || title.length > 70)
    throw Error("Le titre doit contenir entre 1 et 70 caractères.")
  if (![null, "line", "bar", "table"].includes(variant)) throw Error("Mode d’affichage invalide.")
  if (!Number.isSafeInteger(at) || at < 0) throw Error("Date d’épinglage invalide.")
  try {
    validate(card)
  } catch {
    throw Error("La carte à épingler est invalide.")
  }
  checkKey(key, card.id)
  if (new TextEncoder().encode(JSON.stringify(card)).length > 64000)
    throw Error("Carte trop volumineuse pour être épinglée (64 000 octets maximum).")
}

export function listPins() {
  let raw
  try {
    raw = window.localStorage.getItem(store)
  } catch {
    throw Error("Impossible de lire les épingles : stockage local indisponible.")
  }
  if (raw === null) return []
  try {
    const pins = JSON.parse(raw)
    if (!Array.isArray(pins) || pins.length > LIMIT) throw Error()
    const keys = new Set()
    for (const pin of pins) {
      if (Object.keys(pin).length !== 5 || keys.has(pin.key)) throw Error()
      checkPin(pin)
      keys.add(pin.key)
    }
    return pins
  } catch {
    throw Error("Les épingles enregistrées sont endommagées. Aucune modification effectuée.")
  }
}

function write(pins) {
  try {
    window.localStorage.setItem(store, JSON.stringify(pins))
  } catch {
    throw Error("Impossible d’enregistrer les épingles. Vérifiez l’espace de stockage local.")
  }
  // Browsers only send storage events to other documents.
  window.dispatchEvent(new Event(store))
}

/** What the computer holds takes the place of this browser's copy (sync.js). */
export function putPins(pins) {
  for (const pin of pins) checkPin(pin)
  if (pins.length > LIMIT) throw Error("Trop d’épingles.")
  write(pins)
}

export function savePin(input) {
  const { key, title, card, variant } = input ?? {}
  const pin = { key, title: typeof title === "string" ? title.trim() : title, card, variant, at: Date.now() }
  checkPin(pin)
  const others = listPins().filter((item) => item.key !== key)
  if (others.length >= LIMIT) throw Error("Limite de 24 épingles atteinte. Retirez une épingle pour continuer.")
  write([pin, ...others])
}

export function removePin(key) {
  checkKey(key)
  const pins = listPins()
  const others = pins.filter((item) => item.key !== key)
  if (others.length !== pins.length) write(others)
}

export function subscribePins(cb) {
  const changed = () => cb()
  const storage = (event) => {
    if (event.key === store || event.key === null) changed()
  }
  window.addEventListener(store, changed)
  window.addEventListener("storage", storage)
  return () => {
    window.removeEventListener(store, changed)
    window.removeEventListener("storage", storage)
  }
}

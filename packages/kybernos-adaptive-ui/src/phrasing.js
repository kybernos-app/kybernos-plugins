import { encode } from "./presets.js"

// Whole phrases only. Never interpret a partial match as permission or an action.
const rules = [
  ["view", /^(?:un )?(?:tableau de bord|dashboard|synthese)\b/, "dashboard"],
  ["view", /^carte(?: geographique)?\b/, "map"],
  ["view", /^tableau\b/, "table"],
  ["view", /^(?:courbe|ligne)\b/, "line"],
  ["view", /^barres?\b/, "bar"],
  ["view", /^(?:bougies|chandeliers)\b/, "candle"],
  [
    "view",
    /^profil (terrain|analyse|commerce|general)\b/,
    (m) => ({ terrain: "field", analyse: "analyst", commerce: "sales", general: "general" })[m[1]],
  ],
  ["density", /^compacte?\b/, "compact"],
  ["density", /^aeree?\b/, "aéré"],
  ["density", /^normale?\b/, "normal"],
  ["palette", /^violet(?:te)?\b/, "violet"],
  ["palette", /^ocean\b/, "océan"],
  ["palette", /^classique\b/, "classique"],
  ["minutes", /^(15|30|60|90) *(?:minutes?|min)\b/, (m) => Number(m[1])],
  ["minutes", /^1 *(?:heure|h)\b/, 60],
  ["overlay", /^sans (?:les )?indicateurs?\b/, "sans indicateur"],
  ["overlay", /^mm ?50 (?:et|\+) (?:la )?tendance\b/, "MM50 + tendance"],
  ["overlay", /^mm ?50\b/, "MM50"],
  ["overlay", /^tendance\b/, "tendance"],
]
export function phrase(input, current, canUse) {
  if (!input || input.length > 120) return null
  let text = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[,!.]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:passe|mets|affiche|montre|transforme)(?: moi| la vue)? /, "")
  const next = {}
  while (text) {
    text = text.replace(/^(?:(?:en|sur|avec|et|la|une|le|mode|format|style|les) )+/, "")
    const hit = rules.find(([, p]) => p.test(text))
    if (!hit || Object.hasOwn(next, hit[0])) return null
    const [key, re, val] = hit,
      m = re.exec(text)
    if (["minutes", "overlay"].includes(key) && current.kind !== "fx") return null
    next[key] = typeof val === "function" ? val(m) : val
    text = text.slice(m[0].length).trim()
  }
  if (!Object.keys(next).length || (next.view && !canUse(next.view))) return null
  if (next.overlay && next.overlay !== "sans indicateur") {
    if (next.view && next.view !== "line") return null
    next.view = "line"
  }
  try {
    encode(current.kind, { ...current, ...next })
    return next
  } catch {
    return null
  }
}

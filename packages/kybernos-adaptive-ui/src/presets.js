// Portable, declarative preferences: no arbitrary fields, IDs, text, rows or action state.
const live = ["fx", "weather", "stats", "inventory", "sales", "vault"]
const kinds = [
  ...live,
  "Chart",
  "Table",
  "Explore",
  "Kanban",
  "Calendar",
  "Timeline",
  "GeoMap",
  "Compare",
  "Form",
  "Hierarchy",
  "Questionnaire",
  "KPI",
  "Metric",
  "Progress",
  "Gallery",
  "Carousel",
  "Plot",
  "Image",
  "Text",
]
export const labels = {
  line: "courbe",
  bar: "barres",
  candle: "chandeliers",
  table: "tableau",
  initial: "initial",
  map: "carte",
  dashboard: "synthèse",
  general: "auto général",
  sales: "auto commerce",
  analyst: "auto analyse",
  field: "auto terrain",
}
export const indicators = ["MM50 + tendance", "MM50", "tendance", "sans indicateur"]
export const palettes = ["classique", "océan", "violet"]
export const densities = ["normal", "compact", "aéré"]
export function primary(nodes) {
  const flat = nodes.flatMap((n) => (n.type === "Container" ? [primary(n.items)] : [n])).filter(Boolean)
  return (
    flat.find((n) => n.type === "Live") ||
    flat.find((n) => n.type === "Chart") ||
    flat.find((n) => n.type === "Table") ||
    flat.find((n) => kinds.includes(n.type) && n.type !== "Text") ||
    flat.find((n) => n.type === "Text")
  )
}
export function defaults(kind) {
  return {
    kind,
    view: live.includes(kind) ? (["inventory", "sales"].includes(kind) ? "bar" : "line") : "initial",
    minutes: 90,
    overlay: indicators[0],
    palette: palettes[0],
    density: densities[0],
  }
}
export function encode(kind, style) {
  if (!kinds.includes(kind)) throw TypeError("context")
  const head = `KabyStyleV1 ${kind} : `
  if (style === null) return head + "défaut."
  const { view, minutes, overlay, palette, density } = style
  const choices = live.includes(kind)
    ? ["line", "table", "bar", ...(kind === "fx" ? ["candle"] : [])]
    : kind === "Chart"
      ? ["line", "table", "bar"]
      : kind === "Table"
        ? ["initial", "line", "bar", "map", "dashboard", "table", "general", "sales", "analyst", "field"]
        : ["initial"]
  if (!choices.includes(view) || !palettes.includes(palette) || !densities.includes(density))
    throw TypeError("style")
  const parts = [labels[view]]
  if (kind === "fx") {
    if (![15, 30, 60, 90].includes(minutes) || !indicators.includes(overlay)) throw TypeError("period")
    parts.push(minutes + " min", overlay)
  }
  return head + [...parts, palette, density].join(" · ") + "."
}
export function decodeStyle(text) {
  if (typeof text !== "string" || text.length > 140) return null
  const match = /^KabyStyleV1 (\w+) : (.+)\.$/.exec(text)
  if (!match || !kinds.includes(match[1])) return null
  const [, kind, body] = match
  if (body === "défaut" && encode(kind, null) === text) return { kind, style: null }
  const parts = body.split(" · ")
  const style = {
    ...defaults(kind),
    view: Object.keys(labels).find((k) => labels[k] === parts[0]),
    palette: parts.at(-2),
    density: parts.at(-1),
  }
  if (kind === "fx") {
    style.minutes = Number.parseInt(parts[1], 10)
    style.overlay = parts[2]
  }
  try {
    return encode(kind, style) === text ? { kind, style } : null
  } catch {
    return null
  }
}
// Each reusable slot is independent of the current default. A newer event supersedes, never edits, a note.
export const names = [
  "Matin",
  "Midi",
  "Soir",
  "Semaine",
  "Mensuel",
  "Marchés",
  "Suivi",
  "Analyse",
  "Direction",
  "Terrain",
  "Ventes",
  "Équipe",
  "Bureau",
  "Mobile",
  "Rapide",
  "Détail",
  "Lecture",
  "Réunion",
  "Synthèse",
  "Vue",
  "Projet",
  "Budget",
  "Présentation",
  "Finance",
  "Évolution",
  "Tendance",
  "Focus",
  "Carte",
  "Tableau",
  "Courbe",
  "Clair",
  "Compact",
  "Large",
  "Perso",
  "Pro",
  "Favori",
  "Simple",
  "Complet",
  "Travail",
  "Nord",
  "Sud",
  "Est",
  "Ouest",
  "Bleu",
  "Vert",
  "Violet",
  "Océan",
  "Sombre",
  "Jour",
  "Nuit",
  "Test",
  "Copie",
]
export function titleFor(text) {
  const words = String(text).trim().split(/\s+/)
  if (words.length > 4) return ""
  const parts = words.map(
    (w) =>
      names.find((n) => n.localeCompare(w, "fr", { sensitivity: "base" }) === 0) ||
      (/^[1-9]$/.test(w) ? w : ""),
  )
  return parts.every(Boolean) && !/^[1-9]$/.test(parts[0]) ? parts.join(" ") : ""
}
export function namedNote(kind, slot, name, style) {
  if (!Number.isInteger(slot) || slot < 1 || slot > 12) throw TypeError("slot")
  if (style !== null && (!name || name !== titleFor(name))) throw TypeError("name")
  return `${encode(kind, style)} [${slot} : ${style === null ? "retiré" : name}]`
}
export function catalogue(rows) {
  const result = new Map()
  for (const row of rows) {
    if (
      row?.kind !== "preference" ||
      row.source !== "taught" ||
      typeof row.content !== "string" ||
      row.content.length > 210
    )
      continue
    const m = /^(KabyStyleV1 .+\.) \[(\d{1,2}) : (.+)\]$/.exec(row.content)
    if (!m) continue
    const parsed = decodeStyle(m[1]),
      at = Date.parse(row.createdAt),
      slot = Number(m[2]),
      name = m[3]
    if (!parsed || !Number.isFinite(at)) continue
    const { kind, style } = parsed
    try {
      if (namedNote(kind, slot, name, style) !== row.content) continue
    } catch {
      continue
    }
    if (!result.has(kind)) result.set(kind, new Map())
    const items = result.get(kind),
      prior = items.get(slot)
    if (!prior || prior.at < at) items.set(slot, { slot, name, at, style })
  }
  return result
}
export function records(rows) {
  const result = new Map()
  for (const row of rows) {
    if (row?.kind !== "preference" || row.source !== "taught") continue
    const parsed = decodeStyle(row.content),
      at = Date.parse(row.createdAt)
    if (!parsed || !Number.isFinite(at)) continue
    const prior = result.get(parsed.kind)
    if (!prior || prior.at < at) result.set(parsed.kind, { at, style: parsed.style })
  }
  return result
}
async function api(path, body) {
  const r = await fetch("/kybernos-cloud/" + path, {
    mode: "same-origin",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    ...(body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  })
  if (!r.ok) throw Error("offline")
  const data = await r.json()
  if (data?.ok !== true) throw Error("unavailable")
  return data
}
async function owner() {
  const { connected, state: s } = await api("status")
  if (
    !connected ||
    !s?.user?.id ||
    !s.server?.id ||
    s.team_dsh ||
    !s.workspaces?.some((w) => w.id === s.active_workspace_id && w.personal === true)
  )
    throw Error("personal")
  return JSON.stringify([s.server.id, s.user.id, s.active_workspace_id])
}
function allowed(s) {
  if (s?.memories !== true || s.context !== true) throw Error("disabled")
}
async function read() {
  const account = await owner()
  allowed((await api("memory/settings")).settings)
  const path = "memory/list?q=KabyStyleV1&limit=200"
  const response = await api(path + "&fresh=1")
  allowed(response.settings)
  if (!Array.isArray(response.items) || !Number.isSafeInteger(response.total) || response.total > 10000)
    throw Error("incomplete")
  while (response.items.length < response.total) {
    const page = await api(path + "&offset=" + response.items.length)
    allowed(page.settings)
    if (
      page.cache?.error !== null ||
      page.cache.at !== response.cache?.at ||
      page.total !== response.total ||
      !page.items?.length
    )
      throw Error("stale")
    response.items.push(...page.items)
  }
  if (
    response.cache?.error !== null ||
    !Array.isArray(response.items) ||
    response.total !== response.items.length ||
    (await owner()) !== account
  )
    throw Error("stale")
  return {
    account,
    styles: records(response.items),
    library: catalogue(response.items),
    capture: response.settings.capture === true,
  }
}
let pending
export function loadStyles() {
  pending ??= read().finally(() => {
    pending = null
  })
  return pending
}
let writing = false
export async function saveStyle(account, kind, style, previous, confirmDuplicate = false, named = null) {
  if (writing) throw Error("busy")
  const content = named ? namedNote(kind, named.slot, named.name, style) : encode(kind, style)
  const lookup = (s) => (named ? s.library.get(kind)?.get(named.slot) : s.styles.get(kind))
  writing = true
  try {
    const state = await read()
    if (state.account !== account || lookup(state)?.at !== previous) throw Error("stale")
    if (
      named &&
      style &&
      Array.from(state.library.get(kind)?.values() || []).some(
        (x) => x.slot !== named.slot && x.style && x.name === named.name,
      )
    )
      throw Error("duplicate")
    const answer = await api("memory/add", {
      content,
      source: "taught",
      kind: "preference",
      pinned: false,
      ...(confirmDuplicate ? { force: true } : {}),
    })
    if (answer.same) return null
    const verified = await read()
    const record = lookup(verified)
    if (
      verified.account !== account ||
      !record ||
      (named ? namedNote(kind, record.slot, record.name, record.style) : encode(kind, record.style)) !==
        content
    )
      throw Error("unverified")
    return verified
  } finally {
    writing = false
  }
}

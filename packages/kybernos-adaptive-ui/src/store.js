import { patch, validate, versions as supportedVersions } from "./contract.js"
export function decode(text) {
  if (typeof text !== "string" || text.length > 64000) throw Error("Taille de message non prise en charge.")
  const raw = text.trim()
  let v
  try {
    v = JSON.parse(raw)
  } catch (error) {
    // Drop trailing separators only outside strings, never infer missing data.
    let quoted = false,
      clean = ""
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i]
      if (quoted && ch === "\\") {
        clean += raw.slice(i, i + 2)
        i++
        continue
      }
      if (ch === '"') quoted = !quoted
      if (!quoted && ch === ",") {
        let j = i + 1
        while (/[ \n\t\r]/.test(raw[j])) j++
        if ((raw[j] === "]" || raw[j] === "}") && !/[[{,]/.test(clean.trimEnd().at(-1))) continue
      }
      clean += ch
    }
    if (clean === raw) throw error
    v = JSON.parse(clean)
    if (v?.type !== "KabyCard") throw error
  }
  if (v?.type === "KabyCard") {
    if (v.revision === "0") v.revision = 0
    if (v.version === "0.9.1") v.version = "0.9"
    if (typeof v.source?.label === "string")
      v.source.label = v.source.label.trim().replace(/[\u00a0\u202f ]+/g, " ")
  }
  if (v?.type === "KabyCard" && v.revision === 0) return validate(v)
  if (
    v?.type !== "KabyPatch" ||
    !supportedVersions.includes(v.version) ||
    Object.keys(v).length !== 5 ||
    typeof v.target !== "string" ||
    !/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(v.target) ||
    !Array.isArray(v.ops) ||
    !Number.isSafeInteger(v.baseRevision) ||
    v.baseRevision < 0 ||
    v.baseRevision > 63
  )
    throw Error("Révision non valide.")
  return v
}
// Rebuild from settled assistant text only. Never persist copies of the conversation.
const snapshots = new WeakMap()
export function collect(nodes) {
  if (!Array.isArray(nodes)) return new Map()
  if (snapshots.has(nodes)) return snapshots.get(nodes)
  const byCard = new Map()
  for (const node of nodes) {
    if (node.kind !== "assistant" || node.interrupted || !node.messageId || !Array.isArray(node.blocks))
      continue
    for (const block of node.blocks) {
      if (block.kind !== "text" || typeof block.text !== "string" || !block.text.includes("kaby-ui")) continue
      let marker = null,
        body = [],
        accept = false,
        bytes = 0
      for (const line of block.text.split(/\r?\n/)) {
        if (marker === null) {
          const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
          if (!m) continue
          marker = m[1]
          accept = m[2].trim() === "kaby-ui"
          body = []
          bytes = 0
          continue
        }
        const end = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
        if (end && end[1].startsWith(marker)) {
          marker = null
          if (!accept) continue
          try {
            const event = decode(body.join("\n"))
            const key = event.id ?? event.target
            const group = byCard.get(key) ?? []
            if (group.length < 128) group.push(event)
            byCard.set(key, group)
          } catch {
            /* The dedicated fence displays a nontechnical fallback. */
          }
        } else if (accept) {
          bytes += line.length + 1
          if (bytes > 64001) accept = false
          else body.push(line)
        }
      }
    }
  }
  snapshots.set(nodes, byCard)
  return byCard
}
export function reconstruct(nodes, event) {
  const group = collect(nodes).get(event.id ?? event.target)
  if (!group) return null
  const key = JSON.stringify(event)
  const own = group.find((item) => JSON.stringify(item) === key)
  if (!own) return null
  const state = project(group)
  return { ...state, message: state.states.get(own) }
}
export function project(events) {
  const roots = new Map(),
    edits = new Map(),
    states = new Map()
  for (const event of events) {
    if (event.type === "KabyCard") {
      roots.set(JSON.stringify(event), event)
      continue
    }
    const changes = edits.get(event.baseRevision) ?? new Map()
    changes.set(JSON.stringify(event), event)
    edits.set(event.baseRevision, changes)
    states.set(event, "En attente de la carte ou de sa révision.")
  }
  const versions = []
  if (roots.size === 1) {
    let card = roots.values().next().value
    versions.push(card)
    while (edits.has(card.revision)) {
      const group = edits.get(card.revision)
      if (group.size !== 1) {
        for (const e of group.values()) states.set(e, "Conflit de révisions. Aucune modification appliquée.")
        break
      }
      const edit = group.values().next().value
      try {
        if (edit.target !== card.id || edit.version !== card.version) throw Error()
        card = patch(card, edit.ops)
        versions.push(card)
        states.set(edit, `Carte mise à jour · révision ${card.revision}`)
      } catch {
        states.set(edit, "Modification refusée. La version précédente est conservée.")
        break
      }
    }
  }
  return { versions, states, conflict: roots.size > 1 }
}

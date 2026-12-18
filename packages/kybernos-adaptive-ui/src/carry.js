// A widget carried to another Kybernos, a shared cloud computer or a colleague's: its name and what it reads, as one line to copy. Never a row of the Tables:
// where it arrives, it reads the Tables of that computer (widgets.mjs, `add`).
const MARK = "kaby-widget-1:"
export const CODE_LIMIT = 24000
const { btoa, atob } = globalThis

export function codeOf({ size, name, metrics, chart, list, style }) {
  const bytes = new TextEncoder().encode(JSON.stringify({ size, name, metrics, chart, list, style }))
  return MARK + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** What the line says, unchecked; null when it is not one. Spaces and line breaks a messenger added do not matter. */
export function carried(code) {
  const text = typeof code === "string" && code.length <= CODE_LIMIT ? code.replace(/\s+/g, "") : ""
  if (!text.startsWith(MARK)) return null
  try {
    const raw = atob(text.slice(MARK.length).replace(/-/g, "+").replace(/_/g, "/"))
    const view = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))))
    return view && typeof view === "object" && !Array.isArray(view) ? view : null
  } catch {
    return null
  }
}

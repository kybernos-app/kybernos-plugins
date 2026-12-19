// The few words of React that the drawings use, answered as text: the same ones for the screens that have no React (the panel and the desktop of the Mac, the web app of a team).
// Every word is escaped here, and nowhere else.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
const dash = (k) => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())
const name = (k) => (k === "className" ? "class" : /^(stroke|vector|fill)[A-Z]/.test(k) ? dash(k) : k)
class Html { constructor(text) { this.text = text } }
const flat = (v) => (Array.isArray(v) ? v.map(flat).join("") : v instanceof Html ? v.text : v === null || v === undefined || typeof v === "boolean" ? "" : esc(v))
const VOID = ["img", "input"]
const Fragment = Symbol("fragment")

function createElement(type, props, ...children) {
  const { children: inside = children, key, ...rest } = props ?? {}
  if (typeof type === "function") return type({ ...rest, children: inside })
  if (type === Fragment) return new Html(flat(inside))
  const attributes = Object.entries(rest).filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` ${name(k)}="${esc(k === "style" ? Object.entries(v).map(([p, x]) => `${dash(p)}:${typeof x === "number" ? x + "px" : x}`).join(";") : v)}"`).join("")
  return new Html(`<${type}${attributes}>` + (VOID.includes(type) ? "" : `${flat(inside)}</${type}>`))
}
export const toText = (node) => flat(node)
export default { createElement, Fragment }

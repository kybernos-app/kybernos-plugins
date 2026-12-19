// Computer Use in Settings > Tools: one driver, the engine's own (rows `cua-provider-registry`, `cua-macos` and `ui-cua`, shipped by the engine, off and guarded by
// kybernos-guard/cordis.patch.yml). Nothing is installed: the profile's cordis.patch.yml only says on or off. Pure text in, text out (no disk), like tools-patch.mjs.
//
// The second driver of before (`computer-use-cua-native`, `computer-use-cua-mcp`, and the registry row `computer-use` they needed) shares the same single slot: switching
// on takes its rows out of the file, so there are never two. Switching off leaves everything else alone. The caller keeps a dated backup.
import { patchEntries } from './tools-patch.mjs'

const DRIVER_ROWS = ['cua-provider-registry', 'cua-macos']
const OLD_ROWS = ['computer-use', 'computer-use-cua-native', 'computer-use-cua-mcp']

const last = (entries, id, field) => { let v; for (const e of entries) if (e.id === id && e.fields[field] !== undefined) v = e.fields[field]; return v }
/** `enabled` of ui-cua sits one level down, in its config: read from the lines of the entry. */
const uiEnabled = (text, entries) => {
  let at = -1
  let value = 'true' // the engine's default
  const lines = text.split('\n')
  for (const e of entries) {
    if (e.id !== 'ui-cua') continue
    if (e.at.config !== undefined) { value = 'true'; at = -1 } // a later config replaces the whole config
    for (let i = e.start; i <= e.end; i += 1) { const m = /^\s+enabled:\s*(true|false)\b/.exec(lines[i]); if (m !== null) { value = m[1]; at = i } }
  }
  return { on: value === 'true', at }
}

export function computerUseState (text) {
  const src = String(text ?? '')
  const entries = patchEntries(src)
  const values = DRIVER_ROWS.map((id) => last(entries, id, 'disabled') ?? 'true') // no line = off: the guard's own layer says so
  if (values.some((v) => v !== 'true' && v !== 'false')) return { on: null, can: false, why: 'expression', old: false }
  return { on: values.every((v) => v === 'false') && uiEnabled(src, entries).on, can: true, why: null, old: entries.some((e) => OLD_ROWS.includes(e.id) && e.fields.name !== undefined) }
}

/** @returns {{ok:true, changed:boolean, after:string, lines:{id:string, line:number, to:string}[]} | {ok:false, error:string}} */
export function setComputerUse (text, on) {
  const before = String(text ?? '')
  const state = computerUseState(before)
  if (state.can !== true) return { ok: false, error: state.why }
  if (state.on === on && !(on && state.old)) return { ok: true, changed: false, after: before, lines: [] }
  const cr = before.includes('\r\n') ? '\r' : ''
  const lines = before.split('\n')
  const said = []
  const drop = new Set()
  const entries = patchEntries(before)
  const cut = (from, to) => { for (let i = from; i <= to; i += 1) drop.add(i) }
  for (const e of entries) {
    if (on && OLD_ROWS.includes(e.id)) { cut(e.start, e.end); said.push({ id: e.id, line: e.start + 1, to: '(second driver removed)' }) }
    if (DRIVER_ROWS.includes(e.id) && e.at.disabled !== undefined) {
      const alone = Object.keys(e.fields).length === 1 && e.end === e.at.disabled && e.start === e.at.disabled - 1
      if (alone) cut(e.start, e.end)
      else drop.add(e.at.disabled)
    }
  }
  // An `- insert:` whose rows all went says nothing any more.
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^- insert:\s*(?:#.*)?$/.test(lines[i].replace(/\r$/, ''))) continue
    let j = i + 1
    let rows = 0
    while (j < lines.length && !/^\S/.test(lines[j])) { if (lines[j].trim() !== '' && !/^\s*#/.test(lines[j]) && !drop.has(j)) rows += 1; j += 1 }
    if (rows === 0 && entries.some((e) => e.start > i && e.start < j)) drop.add(i)
  }
  if (on) {
    const ui = uiEnabled(before, entries)
    if (!ui.on) lines[ui.at] = lines[ui.at].replace(/enabled:\s*false/, 'enabled: true')
  }
  let kept = lines.filter((l, i) => !drop.has(i)).join('\n')
  if (kept !== '' && !kept.endsWith('\n')) kept += cr + '\n'
  const after = kept + DRIVER_ROWS.map((id) => '- id: ' + id + cr + '\n  disabled: ' + (on ? 'false' : 'true') + cr + '\n').join('')
  for (const id of DRIVER_ROWS) said.push({ id, line: after.split('\n').lastIndexOf('- id: ' + id + cr) + 1, to: 'disabled: ' + (on ? 'false' : 'true') })
  const again = computerUseState(after) // read back what is about to be written
  if (again.can !== true || again.on !== on || (on && again.old)) return { ok: false, error: 'self-check' }
  return { ok: true, changed: true, after, lines: said }
}

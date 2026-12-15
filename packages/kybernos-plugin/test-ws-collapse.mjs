#!/usr/bin/env node
/** Sidebar Workspaces collapse (C15-PLUG-2): per-scan writes must not mutate the DOM when
 *  nothing changed (a textContent write kept the MutationObserver scanning ~3 times/s), and
 *  the collapse still re-applies on focus/blur of the header search now that the loop is gone.
 *
 *  Usage: node packages/kybernos-plugin/test-ws-collapse.mjs */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')
const from = src.indexOf('/* Workspaces collapse, persisted. */')
const to = src.indexOf('/* Mounts Pinned before the Workspaces header', from)
assert.ok(from > 0 && to > from, 'the Workspaces collapse block exists in the bundle')
const code = src.slice(from, to)

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const makeButton = () => {
  const attrs = new Map()
  let text = ''
  let textWrites = 0
  let attrWrites = 0
  return {
    tagName: 'BUTTON',
    style: {},
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => { attrWrites += 1; attrs.set(k, String(v)) },
    get textContent () { return text },
    set textContent (v) { textWrites += 1; text = String(v) },
    addEventListener: () => {},
    get textWrites () { return textWrites },
    get attrWrites () { return attrWrites },
  }
}
const makeHeader = (label, btn) => {
  const listeners = new Map()
  const children = new Set()
  if (btn) children.add(btn)
  return {
    btn,
    children,
    listeners,
    firstChild: null,
    querySelector: (sel) => (sel === '[data-kb-ws-collapse]' ? btn : null),
    insertBefore: (node) => { children.add(node) },
    addEventListener: (type, fn) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
    removeEventListener: (type, fn) => { const s = listeners.get(type); if (s) s.delete(fn) },
    contains: (el) => children.has(el),
    dispatch: (type) => { for (const fn of Array.from(listeners.get(type) || [])) fn({}) },
  }
}
const makeArea = () => {
  const style = { display: '', setProperty: (k, v) => { style.display = v }, removeProperty: () => { style.display = '' } }
  return { style }
}

const btn = makeButton()
const header = makeHeader('h1', btn)
const input = { tagName: 'INPUT' }
header.children.add(input)
const header2 = makeHeader('h2', makeButton())
const area = makeArea()
let active = { tagName: 'BODY' }
const doc = {
  activeElement: active,
  body: {},
  createElement: () => makeButton(),
  querySelector: (sel) => (sel === '[data-sidebar-workspace-header]' ? header : null),
  querySelectorAll: (sel) => (sel === '[data-sidebar-list-area]' ? [area] : []),
}
const win = { localStorage: { getItem: () => '1' } }
const { kbWsCollapseEnsure } = new Function('window', 'document', 'setTimeout', 'clearTimeout', code + '\nreturn { kbWsCollapseEnsure }')(win, doc, setTimeout, clearTimeout)

kbWsCollapseEnsure()
assert.equal(area.style.display, 'none', 'collapsed by default (the stored preference is 1)')
assert.equal(btn.textContent, '▸', 'the toggle shows the collapsed glyph')
assert.equal(btn.getAttribute('aria-expanded'), 'false', 'aria-expanded says collapsed')
const textWrites = btn.textWrites
const attrWrites = btn.attrWrites
kbWsCollapseEnsure()
kbWsCollapseEnsure()
ok('a rescan with no change writes neither textContent nor aria-expanded (no mutation loop)')
assert.equal(btn.textWrites, textWrites, 'textContent is not rewritten with the same value')
assert.equal(btn.attrWrites, attrWrites, 'aria-expanded is not rewritten with the same value')

// Focus the header search: the list opens while searching...
active = input
doc.activeElement = input
header.dispatch('focusin')
assert.equal(area.style.display, '', 'focus in the header search expands the workspace list')
assert.equal(btn.textContent, '▾', 'the toggle shows the expanded glyph while searching')
// ...and collapses again on blur, after a short delay so a click on a workspace row is not swallowed
// (focusout fires on mousedown; hiding the list before mouseup/click ate the click, C15-REV-7).
active = { tagName: 'BODY' }
doc.activeElement = active
header.dispatch('focusout')
assert.equal(area.style.display, '', 'blur waits before collapsing the list (click target still visible on mouseup)')
await new Promise((resolve) => setTimeout(resolve, 240))
assert.equal(area.style.display, 'none', 'blur of the header search applies the collapse again once the delay passed')
assert.equal(btn.getAttribute('aria-expanded'), 'false', 'the toggle goes back to collapsed after blur')
// Focusing again before the delay cancels the pending collapse.
active = input
doc.activeElement = input
header.dispatch('focusin')
active = { tagName: 'BODY' }
doc.activeElement = active
header.dispatch('focusout')
await new Promise((resolve) => setTimeout(resolve, 40))
active = input
doc.activeElement = input
header.dispatch('focusin')
await new Promise((resolve) => setTimeout(resolve, 220))
assert.equal(area.style.display, '', 'a focus returning within the delay cancels the deferred collapse')
ok('focus/blur of the header search re-applies the collapse, deferred so a row click survives (HYP-2, C15-REV-7)')

// A recreated header wires its own listeners, and the old header is cleaned up.
doc.querySelector = (sel) => (sel === '[data-sidebar-workspace-header]' ? header2 : null)
kbWsCollapseEnsure()
assert.equal((header.listeners.get('focusin') || new Set()).size, 0, 'the previous header has no leftover focus listener')
assert.equal((header2.listeners.get('focusin') || new Set()).size, 1, 'the new header is wired for focus/blur')
ok('replacing the header cleans up the old listeners and wires the new one')

console.log('\n' + pass + ' checks passed')

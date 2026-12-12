#!/usr/bin/env node
/** The « Add app » dialog (pin an app to the sidebar) must be drawn in the body of the page, not where the button is.
 *
 *  The button sits in the sidebar, and the dialog is `position: fixed; inset: 0`. In a narrow window the sidebar column is moved by a CSS transform, and a transformed
 *  ancestor becomes the containing block of a fixed child: the dialog was then squeezed into the 56 px column (measured on a live page: a 55 px wide veil at x = -48), and
 *  the cards of « Creations » stacked in a strip. Every other overlay of this file goes through `kbPortalDe` for the same reason (it puts the node in document.body);
 *  this test pins that the dialog does too, by cutting it out of client.js and rendering it as it is, with a `kbPortalDe` that marks what it wraps.
 *
 *  Usage: node packages/kybernos-plugin/test-pin-modal.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createLite } from './lib-lite-react-test.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')

const a = src.indexOf('    const KbPinAppModal = (props) => {')
const b = src.indexOf('    const KbPinnedAppsBlock = (props) => {')
assert.ok(a > 0 && b > a, 'the dialog is where the test expects it (between the CSS helper and the sidebar block)')
const lite = createLite()
const { React } = lite
const calls = []
// What kbPortalDe does in the page, as a marker: the node it is given is the one that goes to document.body.
const kbPortalDe = (el) => { calls.push(el); return React.createElement('portal-to-body', { 'data-portal': 'body' }, el) }
const context = vm.createContext({
  React,
  h: React.createElement,
  Icon: (name) => React.createElement('icon-' + name, null),
  kbPortalDe,
  // The dialog's words go through kbe (English here: the test reads the English labels).
  kbe: (en) => en,
  kbPinnedSafeUrl: () => true,
  kbPinnedAdd: async () => ({ ok: true }),
  fetch: async () => ({ ok: false, text: async () => '', json: async () => null }),
  console,
})
const Modal = vm.runInContext(src.slice(a, b) + '\n;KbPinAppModal', context)

const closed = []
const root = lite.mount(React.createElement(Modal, { artifacts: [{ path: 'audits/maquette.html', name: 'maquette.html' }], onClose: () => closed.push(1), onPinned: () => {} }))
await root.settle()
const tree = root.tree

{
  assert.equal(calls.length > 0, true, 'the dialog goes through kbPortalDe')
  assert.equal(tree.tag, 'portal-to-body', 'and what it returns is the portal, at the top: nothing of the sidebar surrounds the veil')
  assert.equal(lite.find(tree, (n) => n.props.className === 'kb-pin-modal-bg').length, 1, 'the veil is inside the portal, once')
  ok('the Add app dialog is drawn in the body of the page, out of the sidebar column that may carry a transform')
}

{
  const dialog = lite.find(tree, (n) => n.props.role === 'dialog')
  assert.equal(dialog.length, 1)
  assert.equal(dialog[0].props['aria-label'], 'Pin an app to sidebar', 'the dialog is named by the title it shows (recette 2026-12-12)')
  const tabs = lite.find(tree, (n) => String(n.props.className || '').startsWith('kb-pin-tab ') || n.props.className === 'kb-pin-tab').map((n) => lite.textOf(n))
  assert.deepEqual(tabs.slice(0, 3), ['Creations', 'Cloud Computer', 'External URL'], 'the three tabs are still there')
  const bg = lite.find(tree, (n) => n.props.className === 'kb-pin-modal-bg')[0]
  bg.props.onClick({ target: 1, currentTarget: 1 })
  bg.props.onClick({ target: 1, currentTarget: 2 })
  assert.equal(closed.length, 1, 'a click on the veil closes it, a click inside does not')
  ok('the dialog itself is unchanged: its role, its three tabs, the click on the veil')
}

console.log('\n' + pass + ' passed')

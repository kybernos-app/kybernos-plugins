#!/usr/bin/env node
/** The person's own instructions on Kaby's sheet (2026-12-06). Source-level, plus the note drawn by the lite React: the page is checked on the real GUI (docs/dev/live-testing.md).
 *   - Kaby's sheet has an « Instructions » section (menu, head, pane) that draws the panel lent by the Kybernos plugin (`window.__KB_KY_INSTR__`), and says so when it is absent;
 *   - every other agent's Instructions editor opens with one read-only line « Your custom instructions apply here too. <first 90 characters> » and a button to Kaby's page;
 *   - the new rules use the theme tokens (no fixed light colour: dark theme).
 *  Usage: node packages/kybernos-plugin/test-kaby-instructions.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLite } from './lib-lite-react-test.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')

// ── the section of Kaby's sheet ──
assert.match(src, /\['agent', \['identity', 'instructions', 'members', 'workflows'\]\]/, 'the Instructions section sits in the Agent group of the sheet\'s menu (mockup v9, shared by Kaby and the teams)')
assert.match(src, /instructions: 'file'/, 'it has an icon')
assert.match(src, /if \(section === 'instructions'\) return h\(KbKabyInstructions/, 'the pane draws the instructions page')
assert.match(src, /instructions: \[kbe\('Instructions', 'Instructions'\), kbe\('What Kaby follows in every chat\./, 'its head says what the page is')
assert.ok(/const k = window\.__KB_KY_INSTR__/.test(src) && /k\.panel\(\)/.test(src), 'the panel is the Kybernos plugin\'s (one source of truth)')
assert.ok(/which is not running here/.test(src), 'without the plugin the page says so instead of staying empty')
console.log('  ✓ Kaby\'s sheet: an Instructions section that draws the Kybernos plugin\'s panel, and says so when it is absent')

// ── the note of every other agent ──
const edStart = src.indexOf("return h('div', { className: 'kbm-pe', 'data-kb': 'role-prompt-editor' },")
assert.ok(edStart > 0 && /^\s*h\(KbCustomNote, null\),/.test(src.slice(edStart).split('\n').slice(1, 2).join('\n')), 'the role editor opens with the note')
const a = src.indexOf('    const KbCustomNote = () => {')
const b = src.indexOf('\n\n    // ── Lot C', a)
assert.ok(a > 0 && b > a, 'found the note component')
const lite = createLite()
const byKb = (root, kb) => lite.find(root.tree, (n) => n.props !== undefined && n.props['data-kb'] === kb)[0] || null
const make = (kyInstr, opened) => new Function('h', 'React', 'Icon', 'kbe', 'kbKyInstr', 'window', src.slice(a, b) + '\nreturn KbCustomNote')(
  lite.React.createElement, lite.React, () => null, (en) => en, () => kyInstr, { addEventListener () {}, removeEventListener () {}, __KB_OPEN__: { kaby: (id) => { opened.push(id) } } })
const mountNote = async (kyInstr, opened) => {
  const root = lite.mount(lite.React.createElement(make(kyInstr, opened), null))
  await new Promise((r) => setTimeout(r, 10))
  await root.settle()
  return root
}
const opened = []
{
  const text = 'Be funny when you respond,\nbut stay professional and give me tips and advances. Suggest follow-ups, do all your possible to fulfil the request.'
  const root = await mountNote({ read: async () => text }, opened)
  const note = byKb(root, 'custom-instructions-note')
  assert.ok(note !== null, 'the note is drawn when the instructions are readable')
  const said = lite.textOf(note)
  assert.ok(said.includes('Your custom instructions apply here too.'), 'it says they apply')
  const quote = lite.textOf(byKb(root, 'custom-instructions-quote'))
  assert.equal(quote, text.replace(/\s+/g, ' ').trim().slice(0, 90) + '…', 'it quotes the first 90 characters, on one line, with an ellipsis')
  assert.equal(lite.find(root.tree, (n) => n.tag === 'textarea' || n.tag === 'input').length, 0, 'read only: no field')
  const btn = byKb(root, 'custom-instructions-edit')
  assert.equal(lite.textOf(btn), 'Edit on Kaby’s page', 'the button says where it goes')
  btn.props.onClick()
  assert.deepEqual(opened, ['instructions'], 'it opens Kaby\'s Instructions page')
  console.log('  ✓ another agent\'s Instructions page: one read-only line quoting the first 90 characters, and « Edit on Kaby\'s page »')
}
{
  const root = await mountNote({ read: async () => '   ' }, [])
  assert.ok(lite.textOf(byKb(root, 'custom-instructions-quote')) === 'None set.', 'nothing written: « None set. »')
  const gone = await mountNote({ read: async () => null }, [])
  assert.equal(byKb(gone, 'custom-instructions-note'), null, 'an unreadable file: no note rather than a wrong one')
  const none = await mountNote(null, [])
  assert.equal(byKb(none, 'custom-instructions-note'), null, 'no Kybernos plugin: no note')
  console.log('  ✓ empty instructions say so; an unreadable file or an absent plugin draws nothing')
}

// ── the colours come from the theme ──
for (const cls of ['kbm-pe-custom', 'kb8-kaby-ins']) {
  const rules = src.split('\n').filter((l) => l.startsWith('.' + cls) || l.startsWith('.kbm-root .' + cls) || l.includes('{') && l.includes('.' + cls + ' '))
  assert.ok(rules.length > 0, cls + ' has a rule')
  for (const r of rules) assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(r), cls + ': no fixed hex colour (dark theme): ' + r.slice(0, 80))
}
console.log('  ✓ the new rules read the theme tokens, no fixed colour')
console.log('\nkaby-instructions: all checks OK')

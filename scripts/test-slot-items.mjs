#!/usr/bin/env node
/**
 * A style rule that reaches the items of a DSH list slot must work on both shapes of that slot.
 *
 * Up to DSH 0.2.3-alpha.2 an item is a direct child of `[data-slot="…"]`. From 0.2.3-alpha.3 each item sits in a
 * `div[data-slot-item]` (display:contents). A rule written for direct children only then misses its target, or hits the
 * wrappers and takes everything with it (the question of a connected app disappeared from a folded chat).
 *
 * So, in every file of the plugins: a `> …` relation from a list slot must be written twice, once for the direct child
 * (excluding the wrapper when the compound could match it) and once through `> :where([data-slot-item]) >`. A relation
 * through `:has(> …)` on the slot and the « is the slot empty » form `[data-slot] > *` are refused.
 *
 * Usage: node scripts/test-slot-items.mjs   (exit 0 = all pass)
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** The list slots of DSH that our code selects (read in the engine, 0.2.3-alpha.3). Add one here when a new one is selected. */
const LIST_SLOTS = [
  'conversation.chat.assistant-actions', 'conversation.chat.turnTail', 'conversation.composer.dock', 'conversation.hero.options',
  'conversation.input.left', 'conversation.input.overlay', 'conversation.input.right', 'conversation.session.header.actions',
  'conversation.session.header.utilities', 'settings.action', 'settings.general.item', 'settings.section', 'sidebar.footer.action',
  'sidebar.panellist', 'sidebar.panellist.trailing', 'sidebar.session.action', 'sidebar.workspaces.session.menu',
  'sidebar.workspaces.session.row.action'
]

/** Direct relations that are right as they stand, each with its reason. */
const AS_THEY_STAND = new Map([
  ['sidebar.footer.action > :not(:has([data-kb="workspace-card"], [data-kb="signin-card"]))',
    'hides the whole child that holds neither card: right for a wrapper as for an item']
])

/** The text of a selector from `from` to its end: a `{`, a top-level `,`, or the quote that closes the string it sits in. */
function selectorTail (text, from, quote) {
  let depth = 0
  let i = from
  let inner = null
  for (; i < text.length; i += 1) {
    const c = text[i]
    if (inner !== null) { if (c === inner) inner = null; continue }
    if (c === '(' || c === '[') depth += 1
    else if (c === ')' || c === ']') depth -= 1
    else if (depth > 0 && (c === '"' || c === "'")) inner = c
    else if (depth === 0 && (c === '{' || c === ',' || c === '\n' || c === '`' || (quote !== null && c === quote))) break
  }
  return text.slice(from, i)
}

/** What follows the compound that holds the slot anchor: `[glued pseudo-classes, the rest]`. */
function splitGlued (tail) {
  let i = 0
  while (i < tail.length && (tail[i] === ':' || tail[i] === '[' || tail[i] === '.')) {
    let j = i + 1
    while (j < tail.length && /[\w:-]/.test(tail[j])) j += 1
    if (tail[j] === '(' || tail[j] === '[') {
      const open = tail[j]
      const close = open === '(' ? ')' : ']'
      let depth = 0
      for (; j < tail.length; j += 1) {
        if (tail[j] === open) depth += 1
        else if (tail[j] === close) { depth -= 1; if (depth === 0) { j += 1; break } }
      }
    }
    i = j
  }
  return [tail.slice(0, i), tail.slice(i)]
}

const WRAPPED = /^\s*>\s*(?::where\(\[data-slot-item\]\)|\[data-slot-item\])\s*(?=>)/

/** The problems of one file's text. Pure, so the detector is checked on samples below. */
export function problemsOf (source) {
  // comments say selectors in plain words: they are blanked, line numbers kept
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/^[ \t]*\/\/.*$/gm, '')
  const lineOf = (at) => text.slice(0, at).split('\n').length
  const direct = []
  const wrapped = new Set()
  const out = []
  const anchor = /\[data-slot=\\?(["'])([A-Za-z0-9._-]+)\\?\1\]/g
  for (let m = anchor.exec(text); m !== null; m = anchor.exec(text)) {
    const slot = m[2]
    if (!LIST_SLOTS.includes(slot)) continue
    // the quote of the JavaScript string around the selector, when there is one on this line
    const before = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index)
    const opener = /(['"])[^'"]*(?:\[[^\]]*\][^'"]*)*$/.exec(before)
    const quote = opener !== null && opener[1] !== m[1] ? opener[1] : null
    const [glued, rest] = splitGlued(selectorTail(text, m.index + m[0].length, quote))
    if (/:has\(\s*>/.test(glued)) out.push(`line ${lineOf(m.index)}: ${slot}${glued} looks for a direct child: write it as a descendant`)
    if (!/^\s*>/.test(rest)) continue
    const through = WRAPPED.test(rest)
    const canonical = (through ? rest.replace(WRAPPED, '') : rest)
      .replace(/:where\(:not\(\[data-slot-item\]\)\)/g, '').trim().replace(/^>\s*/, '> ').replace(/>\s*$/, '> *').replace(/\s*>\s*$/, '> *')
    const key = `${slot} ${canonical === '>' ? '> *' : canonical}`
    if (through) wrapped.add(key)
    else direct.push({ key, line: lineOf(m.index), excluded: rest.includes(':where(:not([data-slot-item]))'), compound: canonical })
  }
  for (const d of direct) {
    if (AS_THEY_STAND.has(d.key)) continue
    if (!wrapped.has(d.key)) out.push(`line ${d.line}: « ${d.key} » has no twin through > :where([data-slot-item]) >`)
    // a compound that a `div` wrapper could satisfy has to leave the wrapper out
    else if (!d.excluded && /^> (\*|:|div[:\s,{]|div$)/.test(d.compound)) out.push(`line ${d.line}: « ${d.key} » can match the wrapper itself: add :where(:not([data-slot-item]))`)
  }
  for (const m of text.matchAll(/\[data-slot\]\s*>\s*\*/g)) out.push(`line ${lineOf(m.index)}: [data-slot] > * counts empty wrappers as content`)
  return out
}

// 1. the detector, on samples
const A = '[data-slot="conversation.composer.dock"]'
assert.equal(problemsOf(`${A} > :not([data-kb="a"]){display:none}`).length, 1, 'a direct rule alone is refused')
assert.deepEqual(problemsOf(`${A} > :where(:not([data-slot-item])):not([data-kb="a"]),\n${A} > :where([data-slot-item]) > :not([data-kb="a"]){display:none}`), [], 'the pair passes')
assert.equal(problemsOf(`${A} > :not([data-kb="a"]),\n${A} > :where([data-slot-item]) > :not([data-kb="a"]){display:none}`).length, 1, 'the direct half must leave the wrapper out')
assert.deepEqual(problemsOf(`css: ['[data-slot="conversation.input.left"] > button', '[data-slot="conversation.input.left"] > [data-slot-item] > button'],`), [], 'a pair written as JavaScript strings')
assert.deepEqual(problemsOf(`'[data-slot="settings.section"]>:where(:not([data-slot-item])),[data-slot="settings.section"]>:where([data-slot-item])>*{x:1}'`), [], 'no spaces')
assert.equal(problemsOf('[data-slot="conversation.chat.turnTail"]:has(> [data-kb="x"]) ~ div{a:1}').length, 1, ':has(> …) on the slot is refused')
assert.deepEqual(problemsOf('[data-slot="conversation.chat.turnTail"] [data-kb="x"]{a:1}'), [], 'a descendant is fine')
assert.deepEqual(problemsOf('[data-slot="sidebar.settings"] > button{a:1}'), [], 'a single slot has no wrapper')
assert.equal(problemsOf('.row:not(:has([data-slot] > *)){display:none}').length, 1, 'the empty-slot form is refused')
console.log('  ✓ the detector tells a rule that holds on both shapes from one that does not')

// 2. every file of the plugins
const files = []
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'vendor', 'dist'].includes(name) || name.startsWith('.') || name.startsWith('test-')) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(css|js|mjs)$/.test(name)) files.push(path)
  }
}
walk(join(ROOT, 'packages'))
const found = []
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  if (!source.includes('[data-slot')) continue
  for (const p of problemsOf(source)) found.push(relative(ROOT, file) + ' ' + p)
}
assert.deepEqual(found, [], 'style rules that break on one shape of a list slot:\n' + found.join('\n'))
console.log(`  ✓ ${files.length} files read: every rule on a list slot's items names both shapes`)

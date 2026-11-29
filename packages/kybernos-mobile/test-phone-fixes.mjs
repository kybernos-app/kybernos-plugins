#!/usr/bin/env node
/** Two phone-width defects of the sheet itself (audit 2026-10-16, package WP-17): A1-20 and A5-17.
 *
 *  A1-20 — at 390 px the native session search of the drawer opened as an icon-only pill: its field was 4 px wide. Measured: the
 *  box that holds the field and its two 36 px buttons matched `[data-slot="sidebar"] div:has(> button > svg:only-child)`, which says
 *  `width: auto !important` (so that the boxes of icon buttons follow the icons); `auto` made it 80 px. The sheet's own rule caused
 *  it, not the engine: with the rule removed the field is 184 px. The rule now leaves a box that holds a field alone.
 *
 *  A5-17 — the chat title was cut to 80 px by a « Teams 0 » chip (72 px) with nothing in it. An empty chip (`data-empty="1"`, set by
 *  the core plugin) is parked like the other actions the header has no room for, and the title carries its full text as a tooltip.
 *
 *  Source-level; the matching measurement on the real GUI is `node scripts/check-phone-width-live.mjs`.
 *
 *  Usage: node packages/kybernos-mobile/test-phone-fixes.mjs   (exit 0 = all pass; KB_MOBILE_DIR=<dir with mobile.css and client.js> to test another copy) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = process.env.KB_MOBILE_DIR || dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(dir, 'mobile.css'), 'utf8')
const client = readFileSync(join(dir, 'client.js'), 'utf8')
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

{
  const at = css.indexOf('width: auto !important')
  assert.ok(at > 0, 'the icon-box rule is there')
  const head = css.slice(css.lastIndexOf('}', at), at)
  const sels = head.split('\n').filter((l) => /has\(> (button|span > button|div > button) > svg:only-child\)/.test(l))
  assert.equal(sels.length, 3, 'its three selectors')
  // the collapsed search holds its field too (tabindex -1, 0 px): excluding every box with a field put back the 28 px boxes that
  // clipped the 36 px magnifier (the mobile tour: « Search sessions [168..204] cut by its container »). Only a REACHABLE field counts.
  for (const s of sels) assert.ok(s.includes(':where(:not(:has(> input:not([tabindex="-1"]))))'), 'a box that holds a reachable field is not an icon box: ' + s.trim())
  ok('the sidebar icon-box rule (width: auto !important) leaves the expanded session search alone (not the collapsed one)')
}

{
  assert.ok(css.includes('.kbtg-root[data-empty="1"]'), 'the empty Teams chip is in the parked list')
  const at = css.indexOf('.kbtg-root[data-empty="1"]')
  const rest = css.slice(at, css.indexOf('}', at))
  assert.match(rest, /position: fixed !important/, 'parked like the others (fixed, invisible, still rendered)')
  assert.match(rest, /opacity: 0 !important/)
  ok('an empty Teams chip is parked in the conversation header (it is still listed by the « … » sheet)')
}

{
  assert.match(client, /nav\[aria-label\]'\)\n\s+if \(name !== null && name !== undefined\) \{\n\s+const full = String\(name\.textContent/, 'the title is read')
  assert.ok(client.includes("name.setAttribute('title', full)"), 'and written as a tooltip')
  ok('the chat title carries its full text as a tooltip on a phone')
}

// R-A5-05 — the failed-turn row of the engine keeps its desktop grid on a phone: text in a ~150 px column, code in a column of its own
{
  const at = css.indexOf('[data-chat-flow-kind="turn-error"] [role="status"] {')
  assert.ok(at > 0, 'the failed-turn row has a rule')
  const body = css.slice(at, css.indexOf('}', at))
  assert.ok(/grid-template-columns:\s*10px minmax\(0, 1fr\) !important/.test(body), 'two columns: the dot and the whole width for the text')
  const code = css.slice(css.indexOf('> :nth-child(n + 3) {', at))
  assert.ok(/grid-column:\s*2/.test(code.slice(0, code.indexOf('}'))), 'the error code goes under the text, in the text column')
  assert.ok(css.lastIndexOf('@media', at) < at && css.slice(css.lastIndexOf('@media', at), at).includes('(max-width: 700px)'), 'it sits in the phone block')
  ok('the failed-turn row uses the whole width of the screen on a phone (R-A5-05)')
}

// The chat list of the menu (owner, 2026-11-27: « bien alignée »): no category bubble, one text scale, fixed left edges, the engine's state mark at the end of the line
{
  const at = css.indexOf('THE CHAT LIST (owner, 2026-11-27')
  assert.ok(at > 0 && css.slice(css.lastIndexOf('@media', at), at).includes('(max-width: 600px)'), 'it sits in the phone block')
  const block = css.slice(at, css.indexOf('THE CHAT\'S HEADER', at))
  assert.match(block, /\[data-row-key\^="session:"\] span\[role="img"\]\[data-mot\],\s*\[data-slot="sidebar"\] \.kbpin_open span\[role="img"\]\[data-mot\] \{\s*display: none !important;/, 'no category bubble before a title, pinned or not')
  assert.match(block, /> span:first-child \{\s*order: 1;/, 'the state mark goes after the title')
  assert.match(block, /> span:first-child:not\(:has\(\*:not\(\[data-slot\]\):where\(:not\(\[data-slot-item\]\)\)\)\) \{\s*display: none !important;/, 'an idle chat keeps no room for a mark')
  assert.match(css.slice(0, at), /\[data-sidebar-workspace-header\] > span,[^{]*\.kbpin_header \{\s*font-size: var\(--kbmob-t-min\) !important;/, 'the section names are the small quiet line of the mock-up (13 px)')
  assert.match(css.slice(0, at), /\[data-row-key\^="overflow:"\] \{[^}]*font-size: var\(--kbmob-t-row\) !important;/, '« Show more chats » too')
  assert.doesNotMatch(block, /\[class[*^$|~]?=/, 'no engine class name')
  ok('the chat list of the menu: no category bubble, one text size, the state mark at the end of the line')
}

// « Show 8 more sessions » reads « Show 8 more chats »: the real function, on fake nodes
{
  const from = client.indexOf('const syncMoreChats = () => {')
  assert.ok(from > 0, 'the function is there')
  const src = client.slice(from, client.indexOf('\n        }\n', from) + 10)
  const node = (text) => ({ firstChild: { nodeType: 3, nodeValue: text }, childNodes: { length: 1 } })
  const run = (texts, lang, fr = false) => {
    const els = texts.map(node)
    const build = new Function('document', 'lang', 'kt', src + '; return syncMoreChats')
    build({ querySelectorAll: (s) => (s.includes('overflow:') ? els : []) }, () => lang, (f, e) => (fr ? f : e))()
    return els.map((e) => e.firstChild.nodeValue)
  }
  assert.deepEqual(run(['Show 8 more sessions', 'Show 1 more sessions', 'Show less'], 'en'), ['Show 8 more chats', 'Show 1 more chat', 'Show less'])
  assert.deepEqual(run(['Afficher 3 séances de plus'], 'fr-FR', true), ['Afficher 3 chats de plus'])
  assert.deepEqual(run(['展开其余 4 个会话'], 'zh'), ['展开其余 4 个会话'], 'a language this interface does not speak keeps the engine\'s words')
  ok('« Show N more sessions » reads « chats »; « Show less » and other languages are left alone')
}

// The sentences of the phone menu's chat list are in the packs shipped ready (seen mixed with English in a Spanish preview, 2026-11-27)
{
  const here = dirname(fileURLToPath(import.meta.url))
  const english = { 'menu.newchat': 'New chat', 'menu.projects': 'Workspaces', 'kbui.projects': 'Workspaces', 'Afficher {n} chats de plus': 'Show {n} more chats', 'Afficher 1 chat de plus': 'Show 1 more chat' }
  for (const lang of ['es', 'ar']) {
    const pack = JSON.parse(readFileSync(join(here, '..', 'kybernos-plugin', 'i18n', 'ready', lang + '.pack.json'), 'utf8'))
    for (const [key, en] of Object.entries(english)) assert.ok(typeof pack.kb[key] === 'string' && pack.kb[key] !== '' && pack.kb[key] !== en, lang + ' says « ' + key + ' » in its own words: ' + pack.kb[key])
  }
  ok('the phone menu\'s « New chat », « Workspaces » and « Show more chats » are translated in the shipped es and ar packs')
}

// The page and the menu give the teams one name (point 33: the Spanish menu said « Agent Teams » while its page said « Kybers »). File names (kyber.yml, kybers/quality) stay.
{
  const here = dirname(fileURLToPath(import.meta.url))
  const OLD_NAME = /(?<![\w/`.\-])kybers?(?!\.yml|[\w/\-])|كايبر/i
  for (const lang of ['es', 'ar']) {
    const pack = JSON.parse(readFileSync(join(here, '..', 'kybernos-plugin', 'i18n', 'ready', lang + '.pack.json'), 'utf8'))
    const left = ['kb', 'dsh'].flatMap((sec) => Object.entries(pack[sec]).filter(([, v]) => OLD_NAME.test(v)).map(([k]) => k))
    assert.deepEqual(left, [], lang + ' still says « Kyber » for an Agent Team: ' + left.slice(0, 8).join(', '))
  }
  const es = JSON.parse(readFileSync(join(here, '..', 'kybernos-plugin', 'i18n', 'ready', 'es.pack.json'), 'utf8')).kb
  for (const key of ['menu.aiteams', 'kbui.kybers', 'kbtg.kybers']) assert.equal(es[key], 'Agent Teams', 'es ' + key)
  assert.ok(es['kbui.no.kyber'].includes(es['kbui.new.kyber']), 'es: the empty list names its button')
  ok('no shipped es or ar text calls an Agent Team « Kyber »; the Spanish menu, page title and tab say « Agent Teams »')
}

console.log('\n' + pass + ' checks passed')

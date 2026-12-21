#!/usr/bin/env node
/** Pages of the core plugin that did not fit a 390 px phone (audit 2026-10-16, package WP-17).
 *
 *  Source-level (the bundle is a browser module); the matching measurements on the real GUI are in
 *  `node scripts/check-phone-width-live.mjs`, run on a sandbox.
 *
 *  Usage: node packages/kybernos-plugin/test-phone-width.mjs   (exit 0 = all pass; KB_PLUGIN_CLIENT=<file> to test another copy) */
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const src = readFileSync(process.env.KB_PLUGIN_CLIENT || join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')

// Settings › Tools: the profile card is a column of rows. `.kbt2-stat` wraps (flex-wrap: wrap), and a column that wraps stretches its
// rows to their content width instead of its own: the config path (max 340 px) pushed the copy button 36 px past the card and the
// whole Settings page scrolled sideways at 390 px. The card says « no wrap » where it says « column ».
{
  const cards = [...src.matchAll(/className: '(kbt2-stat[^']*)'[^\n]*style: \{ flexDirection: 'column',([^}]*)\}/g)]
  assert.ok(cards.length >= 2, 'the profile card and its skeleton are where the test expects them (' + cards.length + ')')
  for (const c of cards) assert.match(c[0], /flexDirection: 'column', flexWrap: 'nowrap'/, 'a column card of the Tools page does not wrap: ' + c[1].trim())
  ok('the Tools profile card (and its skeleton) is a column that does not wrap')
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The body of the stylesheet rule `sel{...}` (a whole line starts with it), or null. */
const rule = (sel) => { const m = new RegExp('(?:^|\\n)' + esc(sel) + '\\{([^}]*)\\}').exec(src); return m === null ? null : m[1] }

// Creations (A4-10, A4-31, C-04): the type tiles are equal tiles in a grid, and on a
// phone ONE strip that slides sideways: ten wrapping tiles took 460 px and put the first creation 976 px down; wrapped in flex rows
// the last ones stretched to half the width each.
{
  const g = rule('.kb-typerow')
  assert.ok(g !== null, 'the type row has a rule')
  assert.match(g, /display:grid/, 'a grid: equal tiles, whatever the count')
  const min = Number(/minmax\((\d+)px,1fr\)/.exec(g)[1])
  assert.match(g, /repeat\(auto-fit,/, 'auto-fit: fewer tiles share the row')
  const gap = Number(/gap:(\d+)px/.exec(g)[1])
  // C-04: the label comes first. « Spreadsheets » (79 px at 11.5 px bold) and « Audio & Video » (80 px) were cut at 1100-1280 px in a 96 px tile
  // (22 px of padding and border): a tile is at least 108 px (the phone strip's width), and what does not fit goes to a second row (the grid keeps the
  // tiles equal, so the one that wraps alone is not stretched). This replaces A4-10's « ten tiles on one row at 1400 px ».
  assert.ok(min >= 80 + 22, 'a tile of ' + min + ' px holds the longest label (80 px) and its padding (22 px)')
  assert.ok(/\.kb-type-line\{display:flex;flex-wrap:wrap;/.test(src), 'the count goes under the label when the tile is narrow')
  assert.ok(!/style: \{ display: 'flex', alignItems: 'baseline', gap: 6, width: '100%' \}/.test(src), 'the label row of a tile is the wrapping one, not an inline nowrap flex')
  assert.doesNotMatch(rule('.kb-type'), /flex:1 1 112px|min-width:112px/, 'a tile has no flex-basis of its own any more (it stretched when it wrapped alone)')
  const at = src.indexOf('@media (max-width:480px){\n.kb-typerow{')
  assert.ok(at > 0, 'a phone block for the type row')
  const phone = src.slice(at, src.indexOf('\n}\n', at))
  assert.match(phone, /\.kb-typerow\{display:flex;overflow-x:auto/, 'on a phone the row is a strip that slides sideways')
  assert.match(phone, /\.kb-typerow>\.kb-type\{flex:0 0 \d+px/, 'its tiles keep their width')
  ok('Creations: equal type tiles in a grid (ten on one row at 1400 px), one scrolling strip on a phone')
}

// A MiniApp / HTML / Markdown card draws its document 1200 px wide and scales it into the card: the phone sheet caps every box at its
// container (max-width:100%), so the 1200 px box became 332 px and was scaled to a 92 px stamp (A4-31). It says max-width:none, and
// the scale follows the card's width (a ResizeObserver), not the width it had when it was mounted.
{
  assert.match(rule('.kb6-minivis-in'), /width:1200px;max-width:none/, 'the miniapp thumbnail is not capped by the phone sheet')
  assert.match(rule('.kb6-live-in'), /width:1200px;max-width:none/, 'nor is the HTML/Markdown one')
  for (const name of ['KbArtMiniVisual', 'KbArtLiveVisual']) {
    const at = src.indexOf('const ' + name + ' = ')
    assert.ok(at > 0, name + ' is where the test expects it')
    const body = src.slice(at, src.indexOf('if (typeof texte !== \'string\'', at))
    const cover = name === 'KbArtLiveVisual'
    assert.ok(body.includes(`usePreviewScale(texte, ${cover})`))
    const box = { clientWidth: 300, clientHeight: 220 }
    let resize, cleanup, scale, disconnected = false, cleared = false
    const hook = src.slice(src.indexOf('const usePreviewScale ='), src.indexOf('const KbArtLiveVisual ='))
    runInNewContext(hook + '\nusePreviewScale("content", cover)', {
      cover,
      React: {
        useRef: () => ({ current: box }), useState: initial => [initial, v => { scale = v }],
        useLayoutEffect: fn => { cleanup = fn() }
      },
      ResizeObserver: class {
        constructor(fn) { resize = fn }
        observe(node) { assert.equal(node, box) }
        disconnect() { disconnected = true }
      },
      setTimeout(fn, delay) { assert.equal(delay, 150); return 42 },
      clearTimeout(id) { cleared = id === 42 }
    })
    assert.equal(scale, cover ? 0.5 : 0.25)
    box.clientWidth = 900
    resize()
    assert.equal(scale, 0.75)
    cleanup()
    assert.ok(disconnected && cleared)
  }
  ok('Creations cards: the thumbnail keeps its 1200 px and its scale follows the card')
}

{
  const listeners = new Map()
  const document = {
    addEventListener(type, fn, capture) { listeners.set(type, { fn, capture }) },
    removeEventListener(type, fn, capture) { assert.deepEqual(listeners.get(type), { fn, capture }); listeners.delete(type) }
  }
  const code = src.slice(src.indexOf('const useMenuDismiss ='), src.indexOf('const KbChatTools ='))
  let closed = 0, cleanup
  const dismiss = runInNewContext(code + '\nuseMenuDismiss', { document, React: { useEffect: fn => { cleanup = fn() } } })
  const root = { current: { contains: target => target === 'inside' } }
  const run = open => dismiss(open, root, value => { assert.equal(value, false); closed++ })
  run(false)
  assert.equal(listeners.size, 0)
  run(true)
  assert.equal(listeners.get('pointerdown').capture, true)
  listeners.get('pointerdown').fn({ target: 'inside' })
  listeners.get('keydown').fn({ key: 'Enter' })
  assert.equal(closed, 0)
  listeners.get('keydown').fn({ key: 'Escape' })
  listeners.get('pointerdown').fn({ target: 'outside' })
  assert.equal(closed, 2)
  cleanup()
  assert.equal(listeners.size, 0)
  ok('Header menus dismiss on outside pointer or Escape only')
}

// Home (A1-06): the text of the Cloud Computer line was cut by an ellipsis at 1400 px, with no tooltip.
{
  const d = rule('.kb8-nc-d')
  assert.match(d, /-webkit-line-clamp:2/, 'two lines')
  assert.doesNotMatch(d, /white-space:nowrap/, 'it wraps')
  assert.ok(src.includes("h('span', { className: 'kb8-nc-d', role: act.note !== null ? 'alert' : undefined, title: ccText }, ccText)"), 'and the full text is a tooltip when it is still cut')
  ok('Home: the text of the Cloud Computer line wraps to two lines and carries its full text as a tooltip')
}

// The sidebar rail (A5-29, A5-30): the goal-progress card is hidden in the 44 px icon rail, and each page icon names itself.
{
  assert.ok(src.includes('[class*="collapsed"] .kbp-bar{display:none}'), 'the goal card is hidden in the rail')
  assert.ok(src.includes("className: 'kb4-item' + (active === true ? ' on' : ''), 'aria-label': label, title: label, 'data-kb-row': id, onClick }"), 'a page row carries its name as aria-label and title (in the rail its label is hidden)')
  ok('Sidebar rail: no clipped goal card; every page icon has a name')
}

// Conversation header at 390 px (A5-17): the Teams chip says when it is empty so that the phone sheet can park it.
{
  assert.ok(src.includes("className: 'kbtg-root', ref: racine, 'data-empty': crews.length === 0 && gateCalls.length === 0 ? '1' : undefined"), 'an empty Teams chip is marked')
  ok('Teams chip: marked data-empty when it counts 0 and has nothing to validate')
}

// The Agent Team sheet at 375 px (batch 3, 2026-12-07): the 21-item menu sat beside the page, crushed, then covered it once the layout
// fell to one column. On a phone it folds into ONE native picker in an opaque sticky bar; the page scrolls under it. Desktop is unchanged.
{
  const menuSrc = src.slice(src.indexOf('const KB_V9_MENU = ['), src.indexOf('const KB_V9_IDS'))
  const menu = Function('return ' + menuSrc.slice(menuSrc.indexOf('['), menuSrc.lastIndexOf(']') + 1))()
  const ids = menu.reduce((a, g) => a.concat(g[1]), [])
  assert.ok(ids.length >= 20 && ids.includes('vface') && ids.includes('danger'), 'the menu ids are read: ' + ids.length)
  const nav = src.slice(src.indexOf('const KbV9Nav = '), src.indexOf('// A page head: its name'))
  assert.ok(nav.includes("h('select', { className: 'kb9v-navsel', 'data-kb': 'agent-menu-select'"), 'the menu has a picker')
  assert.ok(nav.includes('value: p.current') && nav.includes('onChange: (ev) => p.onPick(ev.target.value)'), 'it shows the current section and picks through onPick')
  assert.ok(nav.includes("h('optgroup', { key: g[0], label: kbV9Word(g[0]) }") && nav.includes('KB_V9_MENU.map('), 'one optgroup per named menu group, built from KB_V9_MENU (so every id of the menu is an option)')
  assert.ok(src.includes("const kbV9Opt = (p, id) => h('option', { key: id, value: id }, kbV9Word(id)"), 'an option per section id, named like its button')
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'agent-team-sheet.css'), 'utf8')
  assert.ok(/\n\.kb9m \.kb9v-navsel\{display:none\}\n@media \(max-width:760px\)\{/.test(css), 'hidden on desktop, the phone block follows')
  const phone = css.slice(css.indexOf('@media (max-width:760px){\n.kb9m .body'))
  assert.match(phone, /\.kb9m \.body\{grid-template-columns:minmax\(0,1fr\);min-height:0\}/, 'one column')
  assert.match(phone, /\.kb9m \.nav\{position:sticky;top:0;z-index:20;[^}]*background:var\(--dsw-alias-bg-base\)[^}]*border-bottom:/, 'an opaque sticky bar above the page')
  assert.match(phone, /\.kb9m \.nav>button,\.kb9m \.nav>\.grp\{display:none\}/, 'the button list is hidden')
  assert.match(phone, /\.kb9m \.kb9v-navsel\{display:block;width:100%/, 'the picker is full width')
  assert.match(phone, /\.kb9m \.ttl \.meta\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/, 'the header meta stays on one line')
  ok('Agent Team sheet at 375 px: one picker (' + ids.length + ' sections) in a sticky opaque bar, one column, the header wraps without overlap')
}

// Recette 2026-12-12 (U-01, U-02, U-10 to U-13): the sheet's pages kept desktop columns at 375 px and `.kb8-page` clips what overflows sideways, so
// two Conversations columns, the Identity form (1 px left), the KPI labels, the Quality notes and a three-choice segment were out of reach.
{
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'agent-team-sheet.css'), 'utf8')
  const q1100 = css.indexOf('@media (max-width: 1100px){.kb9m .crm5')
  assert.ok(q1100 > 0, 'the 1100 px step of Conversations is there')
  const threeCols = [...css.matchAll(/\.kb9m \.crm5\{[^}]*minmax\(240px, 270px\)/g)].map((m) => m.index)
  assert.ok(threeCols.length === 1 && threeCols[0] < q1100, 'the three-column Conversations rule comes BEFORE the 1100 px step (after it, it won at every width)')
  assert.match(css, /\.kb9m \.kpis\{display: grid; grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 130px\), 1fr\)\)/, 'the KPI tiles share the row as they fit')
  assert.doesNotMatch(css, /\.kb9m \.kpis(\.three)?\{[^}]*repeat\([34], 1fr\)/, 'no fixed four- or three-column KPI row')
  assert.match(css, /\.kb9m \.vlist\{[^}]*width: min\(280px, calc\(100vw - 32px\)\)/, 'a menu is never wider than the screen')
  const phone = css.slice(css.indexOf('@media (max-width:760px){\n.kb9m .body'))
  for (const [re, what] of [
    [/\.kb9m \.crm5\{grid-template-columns:minmax\(0,1fr\)\}/, 'Conversations: one column'],
    [/\.kb9m \.idg\{grid-template-columns:minmax\(0,1fr\)\}/, 'Identity: the preview under the form'],
    [/\.kb9m \.qtop\{flex-direction:column\}/, 'Quality: the ring above the notes'],
    [/\.kb9m \.frow\{flex-wrap:wrap\}/, 'a form row wraps'],
    [/\.kb9m \.seg\{flex-wrap:wrap;max-width:100%\}/, 'a segment wraps'],
    [/\.kb9m \.grid2\{grid-template-columns:minmax\(0,1fr\)\}/, 'two-card rows stack (the Prompt Lab menu opens in the page width)']
  ]) assert.match(phone, re, what)
  assert.doesNotMatch(css, /\.kb9m [a-z0-9]+\)/, 'no selector broken by the compiler (`.kb9m h6)`) is left in the sheet')
  ok('Agent Team sheet at 375 px: Conversations, Identity, KPI, Quality, Prompt Lab and form rows fit the phone')
}

// Recette 2026-12-12 (U-03): the toast lets taps through to the composer (only its buttons take them) and sits under the top bar on a phone.
{
  assert.match(rule('.kbn-toast') || '', /pointer-events:none/, 'the toast itself takes no tap')
  assert.match(src, /\.kbn-toast-act\{pointer-events:auto;/, 'its action button does')
  assert.match(src, /\.kbn-toast-x\{pointer-events:auto;/, 'its close button does')
  assert.match(src, /@media \(max-width:760px\)\{\.kbn-toast\{top:calc\(var\(--kbmob-head,56px\)[^}]*bottom:auto/, 'on a phone it sits at the top, not on the composer')
  ok('the toast no longer swallows the taps meant for the composer')
}

console.log('\n' + pass + ' checks passed')

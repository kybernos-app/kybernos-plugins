#!/usr/bin/env node
/** One icon column, one label column, in the sidebar menu — the workspace selector included.
 *
 *  The person, 2026-10-30: « dans le menu, il faudrait que les icônes et les titres soient alignés (collapsé ou non) ».
 *  Measured on a capture before the fix: a header label sat 34 px right of the items' and the workspace selector
 *  « Real estate agency » 8 px right (its own inset, plus a 1.65em tile where the items reserve 1.25em). The header (the
 *  « Business » group) has since gone: the menu is fixed and the declared rows are drawn flat, as items.
 *
 *  This file keeps the invariants in the source: one inset, one gap, one icon box of 1.25em.
 *
 *  Usage: node packages/kybernos-plugin/test-menu-axis.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const HERE = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(HERE, 'client.js'), 'utf8')

/** The rule body of a selector, as written in the bundle's stylesheet string. */
const rule = (sel) => {
  const i = src.indexOf(sel)
  assert.ok(i >= 0, 'the rule ' + sel + ' is in the bundle')
  const open = src.indexOf('{', i)
  const close = src.indexOf('}', open)
  return src.slice(open + 1, close)
}

// 1. the item has one inset and one gap
{
  const body = rule('.kb4-item{')
  assert.ok(/padding:[^;]*\.6em/.test(body) || /padding-left:calc\(\.6em - 1px\)/.test(body), '.kb4-item starts its content at .6em (' + body.slice(0, 90) + ')')
  assert.ok(/gap:\.5em/.test(body), '.kb4-item uses the .5em gap')
}
ok('the item has one inset and one gap')

// 2. one icon box
assert.ok(/\.kb4-ico\{[^}]*width:1\.25em/.test(src), 'the items’ icon sits in a fixed 1.25em box')
ok('one icon column of 1.25em')

// 3. one end-of-row indicator slot (.kb4-end), label truncated before it, no contradictory .kb4-dot rules
{
  const lab = rule('\n.kb4-lab{')
  assert.ok(/flex:1/.test(lab) && /min-width:0/.test(lab) && /overflow:hidden/.test(lab) && /text-overflow:ellipsis/.test(lab) && /white-space:nowrap/.test(lab), '.kb4-lab truncates with ellipsis before the end slot (' + lab + ')')
  const end = rule('\n.kb4-end{')
  assert.ok(/flex:none/.test(end) && /display:inline-flex/.test(end) && /align-items:center/.test(end) && /justify-content:center/.test(end) && /min-width:16px/.test(end) && /margin-inline-start:auto/.test(end), '.kb4-end reserves a consistent end-of-row slot (' + end + ')')
  assert.ok(/\.kb4-end \.kb-ping\{margin:0\}/.test(src), '.kb-ping has no extra horizontal offset inside .kb4-end')
  assert.ok(/\.kb4-end \.kb-rowstate\{[^}]*margin-inline-start:0/.test(src), '.kb-rowstate has no extra start offset inside .kb4-end')
  const dotBaseRules = src.match(/(?:^|\n)\.kb4-dot\{[^}]*\}/g) || []
  assert.equal(dotBaseRules.length, 1, 'exactly one base .kb4-dot rule exists (no contradictory duplicate)')
  assert.ok(!/margin-inline-start:/.test(dotBaseRules[0]), 'the base .kb4-dot rule does not fight the end slot with its own margin-inline-start')
  assert.ok(/\.kb4-badge\{display:none\}/.test(src), 'legacy numeric menu badges stay hidden')
  assert.ok(/h\('span', \{ className: 'kb4-end' \}, extra === undefined \? null : extra\)/.test(src), 'row() renders every indicator inside the shared .kb4-end slot')
  assert.ok(/\[class\*="collapsed"\] \.kb4-menu \.kb4-end:empty\{display:none !important\}/.test(src), 'empty .kb4-end is hidden in the collapsed icon rail')
  assert.ok(/\[class\*="collapsed"\] \.kb4-menu \.kb4-newchat \.kb4-nct\{display:none !important\}/.test(src), 'collapsed New chat hides its text and keeps only the centered plus')
  assert.ok(/\[class\*="collapsed"\] \.kb4-menu \.kb4-end \.kb-ping::after\{display:none\}/.test(src), 'collapsed pings have no clipped animated halo')
  assert.ok(/\.kb4-menu \.kb-ping\{display:none !important\}/.test(src), 'the menu draws no blue attention dot at all (owner decision), while the running spinner stays')
  assert.ok(/\[class\*="collapsed"\] \[class\*="panelRow"\]:has\(\[data-forge-glyph\]\) > \[class\*="panelTrailing"\]/.test(src), 'the native Code review trailing badge has a dedicated collapsed position')
  assert.ok(/html:not\(\[data-kb-domain="dev"\]\) \[class\*="panelRow"\]:has\(\[data-forge-glyph\]\)\{display:none !important\}/.test(src) && /document\.documentElement\.setAttribute\('data-kb-domain', kbDomainPack === null \? 'none' : String\(kbDomainPack\.id\)\)/.test(src), 'Code review follows the Development pack through a stable DOM hook')
  // V2-B5: SalesMenuSlot portals .kb4-menu into a sibling .kb4-menu-host inside panelEntry so no <button> nests inside button.panelRow.
  assert.ok(/const SalesMenuSlot = /.test(src) && /box\.className = 'kb4-menu-host'/.test(src) && /\[class\*="panelRow"\]:has\(\.kb4-menu-anchor\)\{display:none !important\}/.test(src) && /slots\.register\(\{ name: 'sidebar\.panellist', id: 'kybers-menu', order: 5, label: kbt\('kbui\.kybernos'\) \}, SalesMenuSlot\)/.test(src), 'V2-B5: sidebar menu portals outside panelRow button into sibling .kb4-menu-host')
}
ok('one end-of-row indicator slot (.kb4-end), label truncated before it, single .kb4-dot definition, hidden legacy badges')

// 4. the menu is drawn on every engine: in the row's `panelEntry` box where the shell makes one, in the row's own parent where it does not
//    (DSH 0.2.2-rc.1, the engine of the cloud computers: the whole menu, Applications included, was missing there, 2026-12-27)
{
  const from = src.indexOf('const SalesMenuSlot = (p0) => {')
  const to = src.indexOf('\n    }\n', from)
  assert.ok(from >= 0 && to > from, 'SalesMenuSlot is in the bundle')
  const make = new Function('React', 'h', 'kbPortal', 'SalesMenu', 'window', 'document', src.slice(from, to + 6) + '\nreturn SalesMenuSlot')
  /** A tiny DOM: what the slot asks of it, no more. */
  const el = (cls, ...kids) => {
    const e = {
      className: cls, childNodes: [], parentElement: null,
      get parentNode () { return e.parentElement },
      get nextSibling () { const l = e.parentElement.childNodes; return l[l.indexOf(e) + 1] ?? null },
      insertBefore (n, ref) { e.childNodes.splice(ref === null ? e.childNodes.length : e.childNodes.indexOf(ref), 0, n); n.parentElement = e },
      removeChild (n) { e.childNodes.splice(e.childNodes.indexOf(n), 1); n.parentElement = null },
      closest (sel) { const word = /\*="([^"]+)"/.exec(sel)[1]; for (let x = e; x !== null; x = x.parentElement) if (x.className.includes(word)) return x; return null },
      querySelector (sel) { assert.equal(sel, ':scope > .kb4-menu-host'); return e.childNodes.find((k) => k.className === 'kb4-menu-host') ?? null },
    }
    for (const k of kids) e.insertBefore(k, null)
    return e
  }
  /** Draws the slot in `row`: where the menu went, what is drawn, and the effect's cleanup. */
  const draw = (row) => {
    const anchor = el('kb4-menu-anchor'); row.insertBefore(anchor, null)
    let host = null; let effect = null
    const React = { Fragment: 'fragment', useRef: () => ({ current: anchor }), useState: () => [host, (v) => { host = v }], useEffect: (f) => { effect = f }, useLayoutEffect: (f) => { effect = f } }
    const Slot = make(React, (type, props, ...kids) => ({ type, props, kids }), (what, where) => ({ portal: what, where }), 'SalesMenu', {}, { createElement: () => el('') })
    Slot({}); const clean = effect()
    return { host, clean, tree: Slot({}) }
  }
  for (const [engine, boxed] of [['with a panelEntry box', true], ['with no panelEntry box (0.2.2-rc.1)', false]]) {
    const row = el('x_panelRow')
    const holder = el(boxed ? 'x_panelEntry' : 'x_panelList', row, el(boxed ? 'x_panelUnpin' : 'x_panelRow'))
    if (boxed) el('x_panelList', holder)
    const { host, clean, tree } = draw(row)
    assert.ok(host !== null, engine + ': the menu has a place')
    assert.ok(host.parentElement === holder && holder.childNodes.indexOf(host) === 1, engine + ': right after its row, outside the button')
    assert.ok(tree.kids.some((k) => k.portal?.type === 'SalesMenu' && k.where === host), engine + ': the menu is drawn there')
    clean()
    assert.equal(holder.childNodes.length, 2, engine + ': nothing is left behind')
  }
}
ok('the menu is drawn with and without the panelEntry box of the shell')

console.log('\n' + pass + ' verifications OK')

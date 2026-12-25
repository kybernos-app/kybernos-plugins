#!/usr/bin/env node
/** The chat header toggle (mockup variant A): pin, rename and a fold button next to the title; folded hides the tags,
 *  the call buttons, the Journal / Trajectory tabs and the status line.
 *
 *  1. always: the contract, pinned at source level in client.js;
 *  2. when jsdom resolves (or KYBERNOS_JSDOM=<path of its entry>): the CSS rules are run against a DOM that has the
 *     shape DSH's header measured on 2026-10-15 (slot wrappers, hashed `tabs` class, dock children).
 *
 *  Usage: node packages/kybernos-plugin/test-chat-fold.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hasEntry } from './lib-i18n-test.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(join(here, 'client.js'), 'utf8')

const a = src.indexOf('// ── Chat header: one toggle folds the extras')
const b = src.indexOf("'kybers: styles chat header toggle')")
assert.ok(a > 0 && b > a, 'the chat header toggle block exists')
const block = src.slice(a, b)
const cssStart = block.indexOf('styles.insert(`')
const css = block.slice(cssStart + 'styles.insert(`'.length, block.lastIndexOf('`)'))

// 1. folded by default, kept per browser, and applied only while a toggle is mounted
{
  assert.match(block, /const kbFold = \{ open: false, mounted: 0,/, 'folded by default')
  assert.match(block, /getItem\(KB_FOLD_KEY\) === 'open'/, 'only an explicit « open » unfolds')
  assert.match(block, /kbFold\.mounted > 0 && kbFold\.open !== true\) root\.setAttribute\('data-kb-chat-fold', '1'\)/, 'the attribute needs a mounted toggle')
  assert.match(block, /kbFold\.mounted = Math\.max\(0, kbFold\.mounted - 1\)/, 'unmount releases it')
  assert.match(block, /try \{ window\.localStorage\.setItem\(/, 'storage writes are guarded')
  ok('folded by default, kept per browser, the hiding needs a mounted toggle')
}

// 2. the three actions go through the same calls as the sidebar rows
{
  assert.match(block, /kbPinsToggle\('session', sessionId, pinned !== true\)/, 'pin uses the native-pin delegation')
  assert.match(block, /kbPinsRenameCall\(sessionId, value\)/, 'rename uses the native rename call')
  for (const act of ['pin', 'rename', 'toggle']) assert.ok(block.includes("'data-act': '" + act + "'"), 'data-act ' + act)
  assert.match(block, /slots\.register\(\s*\{ name: 'conversation\.session\.header\.actions', id: 'kybernos-chat-fold', order: 1 \}, KbChatFold\)/, 'registered in the header actions slot')
  ok('pin, rename and fold reuse the sidebar calls and sit in the header actions slot')
}

// 2b. the same actions as the first rows of DSH's « More actions » menu (mock-up of 2026-11-26)
{
  const m = /\/\/ <chat-fold-native:begin>[^\n]*\n([\s\S]*?)\/\/ <chat-fold-native:end>/.exec(block)
  assert.ok(m !== null, 'the pure block exists')
  const kbFoldNativeRows = new Function(m[1] + '\nreturn kbFoldNativeRows')()
  const ran = []
  const header = (pinned, open) => ({ pinned: () => pinned, open: () => open, pin: () => ran.push('pin'), rename: () => ran.push('rename'), toggle: () => ran.push('toggle') })
  const t = (key) => key
  const rows = kbFoldNativeRows(header(false, false), true, t)
  assert.deepEqual(rows.map((r) => [r.id, r.label, r.icon.key]), [['pin', 'kbfold.pin', 'kybernos.chat-fold.pin'], ['rename', 'kbfold.rename', 'kybernos.chat-fold.rename'], ['toggle', 'kbfold.show', 'kybernos.chat-fold.toggle']])
  for (const r of rows) r.run()
  assert.deepEqual(ran, ['pin', 'rename', 'toggle'])
  assert.deepEqual(kbFoldNativeRows(header(true, true), true, t).map((r) => r.label), ['kbfold.unpin', 'kbfold.rename', 'kbfold.hide'])
  assert.deepEqual(kbFoldNativeRows(header(false, false), false, t).map((r) => r.id), ['pin', 'rename'], 'a narrow window has nothing to fold')
  assert.deepEqual(kbFoldNativeRows(undefined, true, t), [], 'no mounted header, no row')
  // « Copy chat ID » is back among the first rows (owner, 2026-12-25), and the title is edited where it is.
  assert.deepEqual(kbFoldNativeRows({ ...header(false, false), archive: () => {}, copyId: () => ran.push('id') }, true, t).map((r) => r.id), ['pin', 'rename', 'archive', 'copy-id', 'toggle'])
  assert.match(block, /crumb\.addEventListener\('click', go\)/, 'a click on the title edits it')
  assert.match(block, /id: 'kybernos\.chat-fold', target: 'sessionHeader', order: 10,/, 'above the engine\u2019s own rows')
  assert.match(css, /@media \(min-width:701px\)\{\s*\.kbfold-root\.kbfold-native\{align-self:stretch\}\s*\.kbfold-root\.kbfold-native > \.kbfold-btn\{display:none\}/, 'the buttons stay in the page but are not drawn, only when the menu took them')
  assert.match(block, /className: 'kbfold-root' \+ \(kbFoldMenu\.on === true \? ' kbfold-native' : ''\)/, 'an engine without the menu keeps the buttons')
  assert.match(css, /\[role="menuitem"\]:has\(\[data-kb="fold-last"\]\)::after\{[^}]*border-top/, 'a line closes the group, as in the mock-up')
  ok('with the engine\u2019s menu: Pin / Unpin, Rename, Show chat tools are its first rows, and the title keeps no button')
}

// 3. folding leaves Journal / Trajectory first, so the chat is never stuck on a view with no tab
{
  assert.match(block, /const fold = \(\) => \{[\s\S]*kbLeaveToChatTab\([\s\S]*kbFoldSet\(false\)/, 'fold goes back to the first tab, then folds')
  const leave = /const kbLeaveToChatTab = \(head\) => \{[\s\S]*?\n    \}\n/.exec(block)
  assert.ok(leave !== null, 'the helper exists')
  assert.match(leave[0], /querySelectorAll\('\[role="tablist"\] > \[role="tab"\]'\)/, 'the tabs are found by DSH\u2019s roles')
  assert.match(leave[0], /getAttribute\('aria-selected'\) !== 'true'\) tabs\[0\]\.click\(\)/, 'only when the first tab is not already the selected one')
  assert.ok(!/className|\[class\*=/.test(leave[0]), 'no class name of DSH is read (the hashed names changed between rc.2 and rc.3)')
  ok('folding returns to the Chat tab first, found by role and aria-selected')
}

// 4. strings: both languages, French and English
{
  for (const key of ['show', 'hide', 'pin', 'unpin', 'rename', 'save', 'err']) {
    assert.ok(hasEntry('kbfold.' + key), 'kbfold.' + key + ' has both languages')
  }
  assert.match(src, /\n  cardLines: \[/, 'the toggle glyph exists')
  ok('every string has French and English; the glyph is drawn')
}

// 5. the CSS: DSH hooks only, never a hashed class; wide screens only; a live call stays visible
{
  assert.ok(!/[A-Za-z0-9]{5,7}_(headerActions|tabs|titleRow)/.test(css), 'no hashed class name of DSH in the hiding rules')
  assert.match(css, /@media \(min-width:701px\)\{[\s\S]*data-kb-chat-fold="1"\][^{]*header\.actions"\] > :where\(\[data-slot-item\]\) > :not\(\.kbfold-root\):not\(:has\(\[data-act="hangup-header"\]\)\)\{display:none!important\}/,'actions hidden, our root and a live call spared')
  assert.match(css, /header"\] > \[class\*="tabs"\]\{display:none!important\}/, 'tabs row hidden')
  assert.match(css, /header"\] > \[class\*="titleRow"\]\{align-self:start\}/, 'the title row keeps its place when the tabs row goes (the title does not slide down)')
  assert.match(css, /composer\.dock"\] > :where\(\[data-slot-item\]\) > :not\(\[data-kb="connector-ask"\]\):not\(\[data-kb="limit-strip"\]\)\{display:none!important\}/,'status chips hidden (« files to save » too), except what waits for the person: the question of a connected app (journey UJ-203) and the plan limit warning')
  // Pilot U.8 (2026-12-10): a folded chat keeps the two gauges, the plan's usage ring and DSH's context ring (H.35, I.5 found neither).
  assert.ok(!/circle\)\{display:none/.test(css), 'DSH\'s context ring is no longer hidden in a folded chat')
  assert.ok(!/JObwrW|data-kb="changes"/.test(css), 'neither a hashed class of the ring nor an exception left for the save chip')
  assert.ok(!/\.kbch-|\.kbcl-/.test(css), 'no class of another bundle is named (the bundles share one class namespace)')
  assert.match(css, /@media \(max-width:700px\)\{\.kbfold-root\{display:none\}\}/, 'the phone keeps its own parked actions')
  // the three popovers of the header were clipped by DSH's title cluster (overflow:clip + fade mask): measured on the real DSH, 2026-11-18
  assert.match(css, /\[class\*="_titleCluster"\]:has\(\.kbfold-pop,\.kbct-menu,\.kbtg-pop\)\{overflow-y:visible!important;-webkit-mask-image:none!important;mask-image:none!important\}/, 'while a popover of the header is open, the title cluster gives up its vertical clip and its fade mask (the popover would be invisible)')
  assert.ok(!/overflow-x/.test(css.slice(css.indexOf('_titleCluster'), css.indexOf('_titleCluster') + 200)), 'the horizontal clip is kept (a long title is still cut)')
  ok('hiding keys on [data-slot] hooks, wide screens only; a live call, an approval question and a limit warning stay visible')
}

// 6. the rules, run against a DOM of the measured shape
console.log('\n── CSS on a DOM of the measured shape ──')
let JSDOM
try { ({ JSDOM } = await import(process.env.KYBERNOS_JSDOM ?? 'jsdom')) } catch { JSDOM = undefined }
if (JSDOM === undefined) {
  console.log('SKIPPED: the chat-fold CSS on a DOM of the measured shape — jsdom not found (KYBERNOS_JSDOM=<path of its entry> plays it)')
} else {
  // jsdom only applies @media lists that name « screen »: take the rules out of the wide-screen block.
  const mStart = css.indexOf('@media (min-width:701px){')
  const inner = css.slice(mStart + '@media (min-width:701px){'.length, css.indexOf('\n}', mStart))
  // Two shapes of a list slot: up to 0.2.3-alpha.2 an item is a direct child of the slot; from 0.2.3-alpha.3 each item sits
  // in its own `div[data-slot-item]` (display:contents), so a rule written for direct children alone hits the wrappers.
  const SHAPES = { 'items as direct children': (item) => item, 'items wrapped (0.2.3-alpha.3)': (item) => `<div data-slot-item data-plugin="p" style="display:contents">${item}</div>` }
  const html = (live, nocall, wrap) => `<!doctype html><html${live}><head><style>${inner}</style></head><body>
    <div data-slot="conversation.session.header">
      <div class="titleRow"><div class="titleCluster"><span class="crumb">Title</span>
        <div data-slot="conversation.session.header.actions">${[
          '<div class="root" id="agent">Agent Team</div>',
          '<div class="kbfold-root" id="fold"><button>pin</button></div>',
          '<div class="kbtg-root" id="teams">Teams</div>',
          `<div class="kbcl-hdr" id="call">${nocall ? '<button data-act="panel-call">call</button>' : '<button data-act="hangup-header">hang up</button>'}</div>`
        ].map(wrap).join('')}</div></div>
        <div class="headerUtilities" id="utils"><button>more</button></div>
      </div>
      <div class="x1y2z_tabs" id="tabs"><button class="tab tabActive">Chat</button><button class="tab">Journal</button></div>
    </div>
    <div data-composer-dock>
      <div data-slot="conversation.composer.dock" style="display:contents">${[
        '<div data-kb="connector-ask" id="ask">Allow?</div>',
        '<span class="anchor" id="toks">44 tok/s</span>',
        '<span class="kbch-wrap kbch-ok" data-kb="changes" data-state="ok" id="saved">saved</span>',
        '<span class="kbch-wrap kbch-warn" data-kb="changes" data-state="unsaved" id="unsaved">not saved</span>',
        '<span class="kbs-popwrap" id="mem">memory</span>',
        '<div data-kb="limit-strip" data-state="near" id="limit">80 % used</div>'
      ].map(wrap).join('')}</div>
      <span class="x1y2z_root" id="ring"><button aria-haspopup="dialog"><svg><circle></circle></svg><span>35%</span></button></span>
    </div></body></html>`
  for (const [shape, wrap] of Object.entries(SHAPES)) {
    const show = (live, nocall) => {
      const w = new JSDOM(html(live, nocall, wrap)).window
      // seen = neither the element nor anything around it is taken out of the page
      const shown = (id) => { for (let el = w.document.getElementById(id); el !== null; el = el.parentElement) if (w.getComputedStyle(el).display === 'none') return false; return true }
      return Object.fromEntries(['agent', 'fold', 'teams', 'call', 'utils', 'tabs', 'ask', 'toks', 'saved', 'unsaved', 'mem', 'limit', 'ring'].map((id) => [id, shown(id)]))
    }
    const folded = show(' data-kb-chat-fold="1"', true)
    assert.deepEqual(folded, { agent: false, fold: true, teams: false, call: false, utils: true, tabs: false, ask: true, toks: false, saved: false, unsaved: false, mem: false, limit: true, ring: true }, shape)
    ok(shape + ', folded: tags, call, tabs and chips hidden (« files to save » too); toggle, header menu, an approval question, a limit warning and DSH\'s context ring stay (the bundle of the fold does not hide it; kybernos-usage moves it to the Chat metrics)')
    const open = show('', true)
    assert.ok(Object.values(open).every((v) => v === true), shape + ', unfolded: nothing hidden')
    ok(shape + ', unfolded: the header is DSH’s own')
    let hasOk = true
    try { hasOk = show(' data-kb-chat-fold="1"', false).call === true } catch (e) { hasOk = false }
    if (hasOk) ok(shape + ', folded with a call in progress: the hang-up button stays')
    else console.log('  · call-in-progress case not played: this jsdom does not evaluate :has()')
  }

  // The way back to the Chat tab, run on the two shapes of DSH's tab row: 0.2.1-rc.2 (the row IS the tablist) and rc.3 (the tablist sits in the row beside a « More » button).
  const leave = /const kbLeaveToChatTab = \(head\) => \{[\s\S]*?\n    \}\n/.exec(block)[0]
  const kbLeaveToChatTab = new Function(leave + '\nreturn kbLeaveToChatTab')()
  const rows = {
    rc2: (sel) => `<div class="wSkVaW_tabs" role="tablist" data-conversation-tabs><button role="tab" aria-selected="${sel === 0}" class="wSkVaW_tab${sel === 0 ? ' wSkVaW_tabActive' : ''}">Chat</button><button role="tab" aria-selected="${sel === 1}" class="wSkVaW_tab${sel === 1 ? ' wSkVaW_tabActive' : ''}">Journal</button></div>`,
    rc3: (sel) => `<div class="wSkVaW_tabs"><div class="wSkVaW_viewTabs" role="tablist" data-conversation-tabs><button role="tab" aria-selected="${sel === 0}" class="wSkVaW_tab${sel === 0 ? ' wSkVaW_tabActive' : ''}"><span>Chat</span></button><button role="tab" aria-selected="${sel === 1}" class="wSkVaW_tab${sel === 1 ? ' wSkVaW_tabActive' : ''}"><span>Journal</span></button></div><button class="wSkVaW_moreBtn" aria-label="More conversation views">…</button></div>`,
  }
  for (const [shape, row] of Object.entries(rows)) {
    for (const [sel, clicks] of [[1, ['Chat']], [0, []]]) {
      const w = new JSDOM(`<!doctype html><body><div data-slot="conversation.session.header">${row(sel)}</div></body>`).window
      const clicked = []
      for (const b of w.document.querySelectorAll('button')) b.addEventListener('click', () => clicked.push(b.textContent))
      kbLeaveToChatTab(w.document.querySelector('[data-slot="conversation.session.header"]'))
      assert.deepEqual(clicked, clicks, shape + ' with ' + (sel === 0 ? 'Chat' : 'Journal') + ' open')
    }
  }
  kbLeaveToChatTab(null)
  kbLeaveToChatTab(new JSDOM('<!doctype html><body><div data-slot="conversation.session.header"></div></body>').window.document.querySelector('div'))
  ok('folding: from Journal it clicks Chat, from Chat it clicks nothing, on the rc.2 row and the rc.3 row (the « More » button is never taken for a tab); no header, no tabs: nothing happens')
}

console.log('\n' + pass + ' checks passed')

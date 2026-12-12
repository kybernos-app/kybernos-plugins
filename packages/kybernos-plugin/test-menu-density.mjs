#!/usr/bin/env node
// The main menu (sidebar): its size follows the chat's text size and it wastes no room — the CSS promises, pinned without a browser.
// The measured result is checked against the real GUI (scripts/check-menu-density-live.mjs).
//
//   node packages/kybernos-plugin/test-menu-density.mjs
import { readFileSync } from 'node:fs'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}
const SRC = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const CLOUD = readFileSync(new URL('../kybernos-cloud/client.js', import.meta.url), 'utf8')
const rule = (src, sel) => { const at = src.indexOf('\n' + sel + '{'); if (at < 0) return null; return src.slice(at + 1, src.indexOf('}', at) + 1) }

console.log('the menu is drawn in em of the chat text size')
const menu = rule(SRC, '.kb4-menu')
check('the menu takes the chat text size from the engine (--dsh-content-font-size on <body>, 13px when unknown)', menu !== null && /font-size:var\(--dsh-content-font-size,13px\)/.test(menu), menu)
const SIZED = ['.kb4-newchat', '.kb4-plus', '.kb4-ncol', '.kb4-nct', '.kb4-ncs', '.kb4-item', '.kb4-ico', '.kb4-isvg', '.kb4-badge', '.kb4-split .kb4-chevbtn']
const px = SIZED.filter((s) => { const r = rule(SRC, s); return r === null || /(^|[;{ ])(font-size|width|height|min-height|padding|margin|gap):[^;}]*\d+(\.\d+)?px/.test(r) })
check('every size of the menu\'s rows (font, height, padding, gap, icon) is in em, none in px', px.length === 0, px)
const item = rule(SRC, '.kb4-item') || ''
check('a row of the menu has the chat text size itself (1em), not the fixed 15px it had', /font-size:1em/.test(item) && !/font-size:15px/.test(item))
check('and a height in em, so a bigger text gets a taller row', /min-height:2\.25em/.test(item), item)
check('New chat is one line: the name, then the agent it starts with, in a smaller size', /flex-direction:row/.test(rule(SRC, '.kb4-ncol') || '') && /\.kb4-ncs::before\{content:"· "\}/.test(SRC))
check('touch screens keep a 44px target', /@media \(pointer:coarse\)\{\.kb4-item,\.kb4-newchat\{min-height:44px\}\}/.test(SRC))
check('the collapsed rail keeps its own 36px sizes (its rules come after, and win)', /\[class\*="collapsed"\] \.kb4-menu \.kb4-item\{width:36px;height:36px/.test(SRC))

// 01/11/2026: the sidebar shows ONE « New chat » button. The two halves (button + chevron « start this chat with… ») are hidden behind a
// flag, never deleted: turning KB_SHOW_NEWCHAT_SPLIT back to true must still give the whole control back.
console.log('one simple New chat button')
check('the split control is behind its flag, and the flag is off', /const KB_SHOW_NEWCHAT_SPLIT = false/.test(SRC) && /KB_SHOW_NEWCHAT_SPLIT === true/.test(SRC))
check('the split control is still whole behind it (button, chevron, team picker, geometry)', /className: 'kb4-chevbtn'/.test(SRC) && /kbTeamPicker\(teams, sel/.test(SRC) && rule(SRC, '.kb4-split') !== null && rule(SRC, '.kb4-split .kb4-chevbtn') !== null)
check('the button alone starts a plain chat: no kyber to choose, no team bound', /onClick: \(\) => kbStartPlainChat\(\)/.test(SRC))
check('…and it keeps the plus tile and the name (no « with … » line), with a styling rule of its own', /className: 'kb4-newchat kb4-ncsolo'/.test(SRC) && /'data-kb': 'new-chat'/.test(SRC) && rule(SRC, '.kb4-ncsolo') !== null)

// U-47 (recette 2026-12-12, 375 px) + independent review the same evening: assertions check the
// background/text PAIR each rule paints, never a colour string alone — a lone colour check once
// locked a 1.00:1 regression in green. The solo button's pale fill is a 7% brand tint (the one
// polish.css paints, loaded async), so the tint must sit in its own rule, outside any media
// block, paired with label-primary; tinting only the text left it invisible on the solid brand
// fill whenever polish.css had not arrived (or after it failed). The split shell keeps that
// solid fill, so its pair is the fill's foreground token, on the shell and on its inner button.
const soloPair = /\.kb4-menu \.kb4-ncsolo\{[^}]*background:color-mix\(in srgb,var\(--dsw-alias-brand-primary,var\(--dsw-alias-button-primary-fill\)\) 7%[^}]*color:var\(--dsw-alias-label-primary\)\}/.test(SRC)
check('…under 701 px (and before polish.css) the solo button pairs its 7% tint with label-primary (U-47)', soloPair)
const splitRule = rule(SRC, '.kb4-split') || ''
const splitBtnRule = rule(SRC, '.kb4-split .kb4-newchat') || ''
check('the split shell pairs solid brand-primary with its foreground token, so text and chevron stay readable (U-47 review)',
  /background:var\(--dsw-alias-brand-primary/.test(splitRule) && /color:var\(--dsw-alias-label-primary-foreground, var\(--dsw-alias-bg-base\)\)/.test(splitRule)
  && /background:transparent/.test(splitBtnRule) && /color:var\(--dsw-alias-label-primary-foreground, var\(--dsw-alias-bg-base\)\)/.test(splitBtnRule))
// The collapsed rail drops the plus badge's fill; at >=701px the wide block had left the glyph
// in the fill's foreground (white on the pale tint, 1.16:1). The solo glyph must fall back to
// label-primary — scoped to the solo button, the split glyph keeps the foreground pair above.
check('the collapsed solo plus glyph falls back to label-primary on the tint (U-47 review)', /\[class\*="collapsed"\] \.kb4-menu \.kb4-ncsolo \.kb4-plus\{color:var\(--dsw-alias-label-primary\)\}/.test(SRC))

// U-46: on the host rc.1 the warn-label token resolves to #DD8629 (2.79:1 on white at 10.5px),
// so the light-scheme fallback never saves the referral source line. Mix the token toward the
// primary label (the proven kybernos-log pattern) instead of trusting the fallback. The same
// bare token sat 90 lines above on the connection-status button and its bubble: same pair check.
check('the referral source line mixes the warn token toward the primary label in the light scheme (U-46)', /body:not\(\[data-ds-dark-theme\]\) \.kbu-rel-src\{color:color-mix\(in srgb,var\(--dsw-alias-state-warn-label,#92400e\) 55%,var\(--dsw-alias-label-primary,#222\)\)\}/.test(SRC))
check('the connection-status button and its bubble mix the same warn token the same way (U-46 review)',
  /body:not\(\[data-ds-dark-theme\]\) button\[class\*="_indicator_"\]\[data-phase\]\{color:color-mix\(in srgb,var\(--dsw-alias-state-warn-label,#92400e\) 55%,var\(--dsw-alias-label-primary,#222\)\)\}/.test(SRC)
  && /body:not\(\[data-ds-dark-theme\]\) button\[class\*="_indicator_"\]\[data-phase\]:hover \[class\*="_label_"\][^}]*color:color-mix\(in srgb,var\(--dsw-alias-state-warn-label,#92400e\) 55%,var\(--dsw-alias-label-primary,#222\)\)/.test(SRC))

console.log('the blocks of the shell around it')
check('one variable carries the size for them (--kb-u, from the same engine value)', /body\{--kb-u:var\(--dsh-content-font-size,13px\)\}/.test(SRC))
const logo = /\[class\*="_root"\]:not\(\[class\*="_collapsed"\]\) > \[class\*="_logoRow"\]\{([^}]*)\}/.exec(SRC)
check('the logo row is about three text heights, not 60px for a 24px logo', logo !== null && /height:calc\(var\(--kb-u\)\*3\.2\)/.test(logo[1]) && /padding-block:0/.test(logo[1]), logo && logo[1])
for (const [what, sel, mult] of [['the Workspaces header', '[class*="_regionArea"] [class*="_sectionHeader"]', '2.4'], ['a workspace row', '[class*="_regionArea"] [class*="_treeBody"] [class*="_projectRow"]', '2.4'], ['a session row', '[class*="_regionArea"] [class*="_treeBody"] [class*="_sessionRow"]', '2.2']]) {
  const r = rule(SRC, sel)
  check(what + ' is ' + mult + ' text heights', r !== null && new RegExp('height:calc\\(var\\(--kb-u\\)\\*' + mult.replace('.', '\\.') + '\\)').test(r), r)
}
check('their text follows the size too', /\[class\*="_treeBody"\] \[class\*="_title"\]\{font-size:var\(--kb-u\)/.test(SRC))
check('touch screens keep 44px rows in the workspace list', /@media \(pointer:coarse\)\{\[class\*="_regionArea"\][^}]*height:44px\}\}/.test(SRC))

console.log('the pinned rows: the text sits in the middle of the pill')
const pin = /'\.kbpin_open\{([^']*)\}'/.exec(SRC)
check('a pinned row has the height of a session row (2.2 text heights) and the chat text size', pin !== null && /height:calc\(var\(--dsh-content-font-size,13px\)\*2\.2\)/.test(pin[1]) && /font-size:var\(--dsh-content-font-size,13px\)/.test(pin[1]), pin && pin[1])
check('its line height is the row height AND comes after the font shorthand (which resets it: the text used to sit 6px above the middle of the hover pill)', pin !== null && pin[1].indexOf('font:var(--dsw-font-xs-13)') >= 0 && pin[1].lastIndexOf('line-height:calc(var(--dsh-content-font-size,13px)*2.2)') > pin[1].indexOf('font:var(--dsw-font-xs-13)'), pin && pin[1])
check('the pinned header, folders and rename field follow the same size', /\.kbpin_header\{[^}]*height:calc\(var\(--dsh-content-font-size,13px\)\*1\.9\)/.test(SRC) && /\.kbpin_folder\{[^}]*height:calc\(var\(--dsh-content-font-size,13px\)\*1\.9\)/.test(SRC) && /\.kbpin_edit\{[^}]*height:calc\(var\(--dsh-content-font-size,13px\)\*2\.1\)/.test(SRC))
check('touch screens keep a 44px pinned row', /@media \(pointer:coarse\)\{\.kbpin_open\{height:44px;line-height:44px\}\}/.test(SRC))
check('no override of the pinned rows is left in the shell block (their CSS is ours, in place)', !/_listArea"\] \[class\*="_rows"\]/.test(SRC))

console.log('the account card at the foot of the menu (kybernos-cloud)')
const card = rule(CLOUD, '.kbfp-card') || ''
check('the card takes the chat text size and its paddings are in em', /font-size:var\(--dsh-content-font-size,13px\)/.test(card) && !/padding:\d+px/.test(card), card)
check('its tile, name, plan line and meter follow it', /\.kbfp-tile\{[^}]*width:2\.5em/.test(CLOUD) && /\.kbfp-cardname\{[^}]*font-size:1em/.test(CLOUD) && /\.kbfp-cardsub\{[^}]*font-size:\.9em/.test(CLOUD) && /\.kbfp-usepct\{[^}]*font-size:\.85em/.test(CLOUD))

console.log('\n' + String(pass) + ' verifications, ' + String(fail) + ' failure(s)')
process.exit(fail === 0 ? 0 : 1)

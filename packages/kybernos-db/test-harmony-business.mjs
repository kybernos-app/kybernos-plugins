// Shared business-screen harmony CSS: typography ladder, mobile titles, toolbars and table geometry.
// Run alone: node packages/kybernos-db/test-harmony-business.mjs

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const screens = readFileSync(new URL('./screens/screens.css', import.meta.url), 'utf8')
const smart = readFileSync(new URL('./screens/smart.css', import.meta.url), 'utf8')
const block = (src, file) => {
  const start = '/* harmony-business:start */', end = '/* harmony-business:end */'
  const a = src.indexOf(start), b = src.indexOf(end)
  assert.ok(a >= 0 && b > a, `${file}: one marked harmony block`)
  assert.equal(src.indexOf(start, a + 1), -1, `${file}: start marker once`)
  assert.equal(src.indexOf(end, b + 1), -1, `${file}: end marker once`)
  return src.slice(a + start.length, b)
}
const flat = s => s.replace(/\s+/g, '')
const H = block(screens, 'screens.css'), S = block(smart, 'smart.css')
const h = flat(H), s = flat(S)

test('harmony blocks are shared-only and keep the size and accessibility contracts', () => {
  for (const [name, css] of [['screens.css', h], ['smart.css', s]]) {
    assert.doesNotMatch(css, /\.products-screen|#kw|\.kaby|\.kwdock|\.kwn|#kb1|#br[^a-z0-9-]/, `${name}: no product-scoped or Kaby selectors`)
    assert.doesNotMatch(css, /font-weight:(?:420|440|530|560|580|600|620|640|660)/, `${name}: 400/500 ladder only`)
    assert.doesNotMatch(css, /font-size:(?!16px)[\d.]+px|border-radius:([5-9]|\d\d)px/, `${name}: sizes follow --tk/--rk`)
    assert.doesNotMatch(css, /outline:0|outline:none|pointer-events:none/, `${name}: focus and controls stay usable`)
  }
  for (const line of ['--bar:#3364ea', '--bar:#7ea2ff', ':focus-visible', 'button{background:none;border:0;padding:0;cursor:pointer;text-align:left}']) {
    assert.ok(screens.includes(line), `screens.css keeps ${line}`)
  }
  for (const line of ['button.sw[role="switch"]::after', 'button:is(.msw,.sw,.swi,.apw)[role="switch"]', '.sw[aria-checked=true]{background:var(--dark)}']) {
    assert.ok(screens.includes(line) || smart.includes(line), `switch contract kept: ${line}`)
  }
})

test('screens.css carries the 400/500 type hierarchy and wrapping mobile titles', () => {
  assert.ok(h.includes('html.kbscbody{font-weight:400;font-synthesis:none'))
  assert.ok(h.includes('html.kbsc:is(.hdh1,.appsw,.gtb,.bt.dark,.si.on,dialogh2){font-weight:500'))
  assert.ok(h.includes('html.kbsc:is(.mi,.poph6,.gta,.gts,.gtsmall,.si,.swt,.pl1,.sadd,.bt,.vslabel,.fd>span,.lr.t,.totb){font-weight:400}'))
  const mobile = h.slice(h.indexOf('@media(max-width:760px)'))
  assert.ok(mobile.includes('html.kbsc.hd{height:auto;min-height:58px;flex-wrap:wrap;padding-block:6px;row-gap:4px}'))
  assert.ok(mobile.includes('html.kbsc.hdh1{flex:11auto;min-width:0;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere'))
  assert.ok(mobile.includes('html.kbsc.hdh1.w>span{min-width:0;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}'))
  assert.ok(!mobile.includes('flex:11100%'), 'mobile header does not force a second row')
  assert.match(H, /\.hd:has\(>\.seg\):has\(>\.bt\.dark\) h1\.w\{flex-basis:calc\(100% - 44px\)/, 'on framed phones, keep the view picker and creation control together')
  assert.match(H, /\.pk \.hd h1\{flex-basis:5em\}/, 'record titles can wrap without orphaning the Close button')
})

test('smart.css harmonizes toolbars and only constrains multi-column table geometry', () => {
  assert.ok(s.includes('html.kbsc:is(.lq,.pl1,.sadd,.pinr){font-weight:400}'))
  assert.ok(s.includes('html.kbsc:is(.pl1,.sadd){font-size:calc(14px*var(--tk))}'))
  assert.ok(s.includes('html.kbsc.pinr:empty{display:none}'))
  assert.ok(s.includes('html.kbsc.pinr:empty+*{margin-left:auto}'))
  assert.ok(s.includes('@media(min-width:761px){html.kbsc.lw>.lt.cs2{min-width:calc((314px+var(--c,1)*122px)*var(--tk))}}'))
  assert.ok(!s.includes('.lt{min-width'), 'no blanket min-width on all tables')
  assert.ok(screens.includes('body.kwdock{padding-left:calc(var(--kw-width) + 10px)}'))
  assert.ok(screens.includes('body.kwdock .prow{flex-wrap:wrap}'))
  assert.ok(smart.includes('.kabying{padding-right:400px}'))
})

test('multi-column Products headers wrap whole words inside bounded desktop cells', () => {
  assert.match(h, /@media\(max-width:360px\)\{html\.kbsc\.lt\.cs2:not\(\.alm-result-list\):is\(\.lh,\.lr\):has\(>\.st\)\{grid-template-columns:27pxminmax\(0,1fr\)auto;/)
  const desktop = h.slice(h.lastIndexOf('@media(min-width:761px)'))
  assert.match(desktop, /\.lt\.cs2\.lh\{height:auto;min-height:44px/)
  assert.match(desktop, /\.lt\.cs2\.lh>\.x\{padding-right:0/)
  assert.match(desktop, /\.lh\.hs\{[^}]*max-width:calc\(100%\+3px\)[^}]*font-weight:500/)
  assert.match(desktop, /\.lh\.hsspan\{[^}]*white-space:normal[^}]*overflow-wrap:break-word/)
  assert.doesNotMatch(desktop, /max-width:none|overflow:visible|break-all|overflow-wrap:anywhere|ellipsis/)
  assert.ok(screens.includes('.cs2 :is(.lh,.lr){grid-template-columns:30px minmax(150px,330fr) var(--tc) minmax(111px,154fr)}'))
  assert.ok(screens.includes('grid-template-columns:27px minmax(0,1fr) auto auto;padding-left:9px'))
})

test('Sales fallback keeps the renewal decision separate from the primary add action', () => {
  const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  assert.match(client, /'data-sales': inGrid && solo\?\.id === 'sales' \? '' : undefined/)
  const rules = client.split('\n').filter(line => line.includes('[data-sales]')).join('\n')
  assert.match(rules, /\.kbtb-tbl th\{[^}]*font-weight:500;white-space:normal/)
  assert.match(rules, /\[data-kb=tables-new\]\{background:var\(--kybernos-accent/)
  assert.match(rules, /pointer:coarse[^\n]*module-renew-go[^\n]*min-height:44px/)
  assert.doesNotMatch(rules, /display:none|pointer-events:none|visibility:hidden/)
  for (const id of ['module-renew-go', 'tables-ask-kaby', 'tables-new']) assert.ok(client.includes(`'data-kb': '${id}'`))
})

test('mobile sidebar clamps to the frame width without changing desktop behavior', () => {
  assert.ok(screens.includes('@media(max-width:760px){body,body.mini{grid-template-columns:minmax(0,1fr)}#side{width:min(280px,100%)}'))
  assert.ok(screens.includes('body{font-size:calc(15px*var(--tk));line-height:1.35;grid-template-columns:248px minmax(0,1fr)}'))
  assert.ok(!screens.includes('#side{width:280px}'), 'mobile sidebar rule is clamped')
})

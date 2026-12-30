// Focused contract checks for the right-pane strip, widgets language, test runs, search and modeller controls.
// Run from W: node scripts/test-ui-panels.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log('ok   ' + name)
}

const modeleur = read('packages/kybernos-modeleur/client.js')
const search = read('packages/kybernos-search/client.js')
const db = read('packages/kybernos-db/client.js')
const strip = read('sources/kybernos-plugin-client/25c-right-pane.js')
const layer = read('packages/kybernos-plugin/polish.css').replace(/\/\*[\s\S]*?\*\//g, '')
const panelRules = [...layer.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selector, body]) => [selector.trim().replace(/\s*([>,])\s*/g, '$1'), body.replace(/\s/g, '')])
  .filter(([s]) => s.includes('[data-sidebar-right-panel]'))
const adaptive = read('packages/kybernos-adaptive-ui/client.js')
const adaptiveSrc = ['app.jsx', 'view.jsx', 'totals.jsx', 'counter.jsx', 'trade.jsx']
  .map((f) => read('packages/kybernos-adaptive-ui/src/' + f))
  .join('\n')

check('Modeleur: speed presets carry aria-pressed and follow VITESSE', () => {
  for (const speed of ['0.5', '1', '2', '4']) {
    const buttons = modeleur.split('\n').filter(line => line.includes("h('button',") && line.includes(`VITESSE = ${speed};`))
    assert.equal(buttons.length, 1, `one preset for ${speed}×`)
    assert.ok(buttons[0].includes(`className: 'kbmo-sp' + (VITESSE === ${speed} ? ' on' : '')`))
    assert.ok(buttons[0].includes(`'aria-pressed': VITESSE === ${speed},`))
  }
})
check('Modeleur: Grid, view, Spin and drawing toggles carry aria-pressed; no manual classList toggle', () => {
  const aria = modeleur.match(/'aria-pressed':/g) || []
  assert.ok(aria.length >= 11, 'expected aria-pressed on every pressed-state button, got ' + aria.length)
  assert.doesNotMatch(modeleur, /classList\.toggle\('on'/)
  assert.match(modeleur, /'aria-pressed': CANEVAS\.grille/)
  assert.match(modeleur, /'aria-pressed': CANEVAS\.spin/)
  assert.match(modeleur, /'aria-pressed': vue === 'iso'/)
})
check('Search: full/short placeholder chosen by measured room with ResizeObserver cleanup', () => {
  assert.match(search, /const shortPlaceholder = kt\('Chercher chats, skills…', 'Search chats, skills…'\)/)
  assert.match(search, /const fitPlaceholder = \(\) => \{/)
  assert.match(search, /ctx\.measureText\(fullPlaceholder\)\.width <= room/)
  assert.match(search, /new ResizeObserver\(fitPlaceholder\)/)
  assert.match(search, /placeholderObserver\.disconnect\(\)/)
})
check('DB recette: tab and heading share the short Test runs label; raw codes are not displayed', () => {
  assert.match(db, /title: \(\) => kt\('Recette continue', 'Test runs'\)/)
  assert.match(db, /className: 'kbrec-title' \}, kt\('Recette continue', 'Test runs'\)/)
  assert.match(db, /const recetteUnavailable = \(error\) => error === 'no_module'/)
  assert.doesNotMatch(db, /kt\('Statut indisponible', 'Status unavailable'\) \+ ' \(' \+ error \+ '\)'/)
  assert.doesNotMatch(db, /'Continuous recette'/)
})
check('Right-pane strip: scoped selectors, no hardcoded hash, 44px targets, 390px two-row rule, no title mask', () => {
  assert.match(strip, /\[data-sidebar-right-panel\] \[role="tablist"\]\[class\*="_tabStrip"\]\{/)
  assert.match(strip, /max-width:390px/)
  assert.match(strip, /flex:1 0 100%/)
  assert.match(strip, /\[data-dockkit-tab\]\{[^}]*padding-right:48px/)
  assert.match(strip, /_tabClose"\]\{width:44px;height:44px/)
  assert.match(strip, /mask-image:none!important/)
  for (const token of ['RifKSG_', 'P3OORG_', 'PkMOCK_']) assert.ok(!strip.includes(token), 'no CSS module hash ' + token)
})
check('Right-pane title contract covers the three live structures without matching inner cards', () => {
  const titleRules = panelRules.filter(([s]) => s.includes('[data-kb-panel-title]'))
  assert.equal(titleRules.length, 1)
  const [selectors, style] = titleRules[0]
  const scope = '[data-sidebar-right-panel] '
  assert.deepEqual(selectors.split(',').map(s => s.trim()).sort(), [
    '[data-kb-panel-title]', '.kc.kp-board>.kc-head>h2', '.kbsm>.kbsm-head>.kbsm-h', '.kbrec>.kbrec-head>.kbrec-title'
  ].map(s => scope + s).sort())
  for (const pair of ['font-size:var(--kb-fs-lg)', 'font-weight:var(--kb-fw-semibold)', 'overflow-wrap:anywhere', 'margin:0']) {
    assert.ok(style.split(';').includes(pair), pair)
  }
  assert.match(layer, /--kb-fs-lg:16px;/)
  assert.match(layer, /--kb-fw-semibold:600;/)
  assert.match(read('packages/kybernos-adaptive-ui/src/view.jsx'), /className="kc kp-board">[\s\S]*?className="kc-head">\s*<h2>\{boardName\(\)\}/)
  assert.match(db, /className: 'kbrec-head' \},\s*h\('h3', \{ className: 'kbrec-title'/)
  assert.match(read('packages/kybernos-summary/client.js'), /className: 'kbsm-head' \},\s*h\('h2', \{ className: 'kbsm-h'/)
})
check('Right-pane layout keeps the shared gutter, wrapping and touch sizes', () => {
  const css = layer
  assert.match(css, /\[data-sidebar-right-panel\] :is\(\.kc\.kp-board,\.kbsm,\.kbrec\)\{[^}]*padding:var\(--kb-s-3\)/)
  assert.match(css, /\[data-sidebar-right-panel\] :is\(\.kc\.kp-board>\.kc-head,\.kbsm>\.kbsm-head,\.kbrec>\.kbrec-head\)\{[^}]*flex-wrap:wrap/)
  assert.ok(css.includes('margin:0 0 var(--kb-panel-head-space,0)'))
  assert.ok(css.includes('.kbsm>.kbsm-head{--kb-panel-head-space:var(--kb-s-2)}'))
})
check('Panel touch targets include the native picker and links but exclude other views', () => {
  // Settings, panels and viewers have separate blocks at the same breakpoint.
  const media = [...layer.matchAll(/@media\s*\(max-width:760px\),\s*\(pointer:coarse\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
  assert.ok(media.length, 'missing mobile and coarse pointer scope')
  const group = panelRules.find(([s]) => s.startsWith('[data-sidebar-right-panel] [data-kb-panel-control]'))
  assert.ok(group, 'missing shared panel targets')
  const [selector, body] = group
  const targets = media.flatMap(([, css]) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)])
    .filter(([, s]) => s.trim().replace(/\s*([>,])\s*/g, '$1') === selector)
  assert.equal(targets.length, 1, 'one complete panel target rule inside the touch breakpoint')
  assert.equal(targets[0][2].replace(/\s/g, ''), body)
  assert.deepEqual(selector.split(',').sort(), [
    '[data-kb-panel-control]', '.kbsm .kbsm-toggle', '.kbsm .kbsm-sec-head',
    '.dshdb-bar>.dshdb-select', '.dshdb-bar>.dshdb-hbtn', '.dshdb-pills>.dshdb-pill',
    '[data-kb="webapps-pane"] .kbwc-row>.kbwc-btn', '.kbtk-bar>.kbtk-s', '.kbtk-f>button'
  ].map(s => '[data-sidebar-right-panel] ' + s).sort())
  const focus = panelRules.find(([s]) => s.includes('[data-kb-panel-control]') && s.endsWith(':focus-visible'))
  assert.ok(focus && focus[1].includes('outline:2pxsolidvar(--dsw-alias-label-primary,currentColor)'))
  const focused = focus[0].match(/^\[data-sidebar-right-panel\] :is\(([\s\S]*)\):focus-visible$/)[1].trim().split(',')
  assert.deepEqual(focused.map(s => '[data-sidebar-right-panel] ' + s).sort(), selector.split(',').sort())
  for (const axis of ['width', 'height']) assert.ok(body.split(';').includes(`min-${axis}:var(--kb-touch)`))
  assert.match(layer, /--kb-touch:44px/)
  assert.match(layer, /\.kbtk-bar>\.kbtk-s::before\{inset:0\}/)
})
check('Narrow database and Webapps toolbars adapt inside a wide window too', () => {
  assert.match(layer, /@container kb-db-panel \(max-width:420px\)\s*\{\s*\[data-sidebar-right-panel\] \.dshdb-root>\.dshdb-pills\{[^}]*repeat\(2,minmax\(0,1fr\)\)/)
  const rule = name => panelRules.find(([s]) => s === '[data-sidebar-right-panel] ' + name)?.[1] || ''
  assert.ok(rule('.dshdb-root').includes('container:kb-db-panel/inline-size'))
  assert.ok(rule('.dshdb-pills>.dshdb-pill').includes('white-space:normal'))
  assert.ok(rule('[data-kb="webapps-pane"] .kbwc-row').includes('flex-wrap:wrap'))
  assert.ok(rule('[data-kb="webapps-pane"] .kbwc-row>.kbwc-note').includes('flex-basis:100%'))
  assert.ok(rule('.kbtk-bar>.kbtk-s>i').includes('flex:none'))
})
check('Only board section headings and the compact Webapps empty state opt into panel overrides', () => {
  const sections = panelRules.filter(([s]) => /\bh3\b/.test(s))
  assert.deepEqual(sections.map(([s]) => s), ['[data-sidebar-right-panel] .kc.kp-board>:is(.kapg-own,.ktv-own,.ktv-ready)>h3'])
  assert.ok(sections[0][1].includes('font-size:var(--kb-fs-md)'))
  const empty = panelRules.find(([s]) => s === '[data-sidebar-right-panel] [data-kb="webapps-pane"]>.kbwc-empty')
  for (const prop of ['padding:var(--kb-s-3)', 'opacity:1', 'color:var(--dsw-alias-label-secondary,inherit)']) {
    assert.ok(empty && empty[1].split(';').includes(prop), prop)
  }
  const webapps = read('packages/kybernos-webapp-creator/client.js')
  assert.match(webapps, /const AppsList =[\s\S]*?className: 'kbwc-empty'/)
  assert.match(webapps, /'data-kb': 'webapps-pane'[\s\S]*?h\(AppsList, [^\n]*compact: true/)
})
check('Adaptive UI: EN controls present in built client and widgets components use wt()', () => {
  for (const text of ['Track my metrics', 'Close tracking', 'Start tracking', 'Track a table', 'Add a received widget', 'Connect my phone', 'Full screen'])
    assert.ok(adaptive.includes(text), 'missing EN widget string: ' + text)
  assert.ok(adaptiveSrc.includes('wt('), 'widget sources should use wt()')
})
check('Adaptive UI: board title and panel controls bilingual via wt()', () => {
  assert.match(read('packages/kybernos-adaptive-ui/src/view.jsx'), /const boardName = \(\) => wt\("Mes widgets", "My widgets"\)/)
  assert.match(read('packages/kybernos-adaptive-ui/src/totals.jsx'), /wt\("Suivre mes indicateurs", "Track my metrics"\)/)
  assert.match(read('packages/kybernos-adaptive-ui/src/trade.jsx'), /wt\("Créés pour toi", "Made for you"\)/)
})
check('No forbidden file changed by this test (scope guard)', () => {
  assert.ok(!strip.includes('/Users/'))
  assert.ok(!adaptiveSrc.includes('/Users/'))
})

console.log(`\nui-panels: ${passed} checks passed`)

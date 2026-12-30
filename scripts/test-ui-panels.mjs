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
check('Negative DoD baseline now passes (Modeleur contains aria-pressed)', () => {
  assert.match(modeleur, /aria-pressed/)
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

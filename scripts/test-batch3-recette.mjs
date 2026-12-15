// Regression assertions for Batch 3 recipe improvements in kybernos-plugins
// (V5-A1, V6-A2, V6-A3, V6-A5, V6-A9, V8-A5 hub, V8-A6, V8-A7, V8-A8/V2-A4).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('..', import.meta.url)))
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')

let passed = 0
const ok = (name, cond, detail) => {
  if (!cond) {
    console.error('FAIL:', name, detail ?? '')
    process.exit(1)
  }
  passed += 1
  console.log('ok  ', name)
}

// V5-A1: unpublish page copy mentions edge cache delay instead of instant removal
const clientJs = read('packages/kybernos-plugin/client.js')
ok('V5-A1: unpublish copy mentions edge cache delay in EN and FR',
  clientJs.includes('within a few minutes (edge cache)') &&
  clientJs.includes('d’ici quelques minutes (cache réseau)') &&
  !clientJs.includes('stops working right away'))

// V6-A2: Widget preview banner references Front desk instead of claiming nothing works yet
ok('V6-A2: Widget banner references Front desk and removes contradictory nothing-works claim',
  clientJs.includes('for a live website chat bubble today, use Front desk') &&
  clientJs.includes('utilise Accueil client') &&
  !clientJs.includes('nothing works yet'))

// V6-A3: active call channel count checks state === "ok" rather than state !== "no"
const pubPiece = read('sources/kybernos-plugin-client/09-publish-creations.js')
ok('V6-A3: kbV9Calls counts only ready ("ok") call channels',
  pubPiece.includes("off.indexOf(c[0]) < 0 && r.state === 'ok'"))

// V6-A5: standalone Kaby settings includes a link to AI Agent Teams
const kabyClient = read('packages/kybernos-kaby-customisation/client.js')
ok('V6-A5: Kaby settings links to AI Agent Teams',
  kabyClient.includes('kaby-custom-open-teams') && kabyClient.includes("window.__KB_OPEN__({ view: 'kybers' })"))

// V6-A9: kybernos-theme translates Deep diving fallback in French UI
const themeClient = read('packages/kybernos-theme/client.js')
ok('V6-A9: kybernos-theme translates Deep diving fallback in French UI',
  themeClient.includes("frFallback = !hasWord && lang() === 'fr'") &&
  themeClient.includes("kt('Réflexion en cours', 'Deep diving')"))

// V8-A5 (hub) + V8-A7: hub includes @media print and syncs #suite= hash + document.title
const hubClient = read('packages/kybernos-hub/client.js')
ok('V8-A5 (hub): kybernos-hub stylesheet includes @media print',
  hubClient.includes('@media print{'))
ok('V8-A7: kybernos-hub syncs detail sheets with #suite= hash and document.title',
  hubClient.includes('#suite=') && hubClient.includes('Kybernos Suite — Kybernos'))

// V8-A6: templates ("More themes") carries its help card in catalog.json
const catalog = JSON.parse(read('packages/kybernos-hub/catalog.json'))
const templatesCard = (catalog.fonctions || []).find((f) => f.id === 'templates')
ok('V8-A6: templates function card in catalog.json carries help card (what, steps, where)',
  templatesCard !== undefined &&
  templatesCard.aide !== undefined &&
  Array.isArray(templatesCard.aide.steps) && templatesCard.aide.steps.length > 0 &&
  templatesCard.aide.where && typeof templatesCard.aide.where.en === 'string')

// V8-A8 / V2-A4: internal jargon removed from touched module manifests/help and onboarding note
for (const rel of [
  'packages/kybernos-language/plugin.json',
  'packages/kybernos-maintenance/plugin.json',
  'packages/kybernos-mobile/plugin.json',
  'packages/kybernos-relance/plugin.json',
  'packages/kybernos-log/help.json',
]) {
  ok('V8-A8: no DSH jargon in ' + rel, !/\bDSH\b/.test(read(rel)))
}
ok('V8-A8: no SQLite jargon in kybernos-webapp-creator manifest/help',
  !/SQLite/.test(read('packages/kybernos-webapp-creator/plugin.json')) &&
  !/SQLite/.test(read('packages/kybernos-webapp-creator/help.json')))
ok('V2-A4: automation onboarding note uses guided assistant instead of automation-creator',
  !clientJs.includes('automation-creator interview') &&
  clientJs.includes('The guided assistant asks the questions'))

console.log(`all ${passed} Batch 3 plugin assertions passed`)

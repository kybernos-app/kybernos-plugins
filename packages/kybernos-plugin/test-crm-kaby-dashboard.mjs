// The CRM's Dashboard page shows Kaby's activity: the CRM keeps a slot, Kybernos draws the « Kaby activity » dashboard of kybernos-dashboards over it.
// The three halves must agree on one contract (bridge action, preset id, the view kybernos-dashboards exposes); this file holds it.
// `cd packages/kybernos-plugin && node test-crm-kaby-dashboard.mjs`
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const crm = read('./apps/crm/index.html')
const client = read('./client.js')
const css = read('./pinned-apps.css')
const dash = read('../kybernos-dashboards/client.js')
const presets = read('../kybernos-dashboards/presets.mjs')

const block = (src, from, len) => { const i = src.indexOf(from); assert.ok(i >= 0, 'missing: ' + from); return src.slice(i, i + len) }

test('the CRM asks for the kaby-activity preset over the rectangle it keeps, and hides it when the slot goes', () => {
  const sync = block(crm, 'function syncKabyDash()', 2000)
  assert.match(sync, /bridgeCall\('dash:show', \{ preset: 'kaby-activity', rect: \{ x: r\.left, y: r\.top, w: r\.width, h: r\.height \} \}\)/)
  assert.match(sync, /bridgeCall\('dash:hide'/)
  assert.match(sync, /modal\.classList\.contains\('open'\)/, 'a CRM dialog is never under the dashboard')
  assert.match(crm, /syncKabyDash\(\);\n/, 'every render of the CRM places or removes the dashboard')
  assert.match(crm, /id="dash-slot"/)
})

test('the CRM keeps its own tiles one tab away, and falls back to them when Kybernos cannot draw the dashboard', () => {
  assert.match(crm, /data-dtab="\$\{id\}"/)
  assert.match(crm, /tab\('crm', 'CRM'\)\}\$\{tab\('kaby', 'Kaby activity'\)\}/)
  assert.match(block(crm, 'function syncKabyDash()', 2000), /\.catch\(\(\) => \{ kabyDashShown = false; kabyDashOk = false;/)
  assert.match(block(crm, 'function renderDashboard()', 400), /ui\.dashTab === 'kaby' && kabyDashOk !== false/)
})

test('Kybernos draws it for the built-in CRM only, from a plain preset id, with bounded numbers', () => {
  const h = block(client, "if (action === 'dash:show' || action === 'dash:hide') {", 1100)
  assert.match(h, /if \(crmFrameRef\.current !== true\) \{ reply\(false, null, 'unknown_action'\); return \}/)
  assert.ok(h.indexOf('crmFrameRef.current !== true') < h.indexOf('setDashSlot({'), 'the frame is checked before anything is drawn')
  assert.match(h, /\/\^\[a-z0-9\]\[a-z0-9-\]\{0,59\}\$\/\.test\(preset\)/)
  assert.match(h, /Math\.max\(0, Math\.min\(20000, Math\.round\(Number\(v\) \|\| 0\)\)\)/)
  assert.match(h, /reply\(false, null, 'unavailable'\)/, 'no Dashboards plugin: the CRM is told, and shows its tiles')
  assert.match(client, /h\(dashSlot\.View, \{ preset: dashSlot\.preset \}\)/)
  assert.match(client, /React\.useEffect\(\(\) => \{ setDashSlot\(null\) \}, \[safeUrl, reloadKey, frameDoc\]\)/, 'another app or a reload never keeps it')
  assert.match(css, /\.kb-pin-framewrap\{position:relative;/)
  assert.match(css, /\.kb-pin-dash\{position:absolute;/)
})

test('kybernos-dashboards exposes the view and ships the preset the CRM names', () => {
  assert.match(dash, /View: DashboardEmbed,/)
  assert.match(dash, /api\('POST', 'preset-copy', \{ preset \}\)/)
  assert.match(dash, /edit: false/)
  assert.match(presets, /id: 'kaby-activity'/)
})

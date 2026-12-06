#!/usr/bin/env node
// The Model page of a role and its picker: the needs are the filters (2026-12-06).
//
//   node scripts/test-model-picker-needs.mjs
//
// No browser. The client is read as it ships:
// 1. Every icon the picker and the Model page draw exists in the icon table (a missing one draws nothing, silently:
//    `chevron-right` and `alert-triangle` did, in the first build).
// 2. The Model section of a role is the one KbmModelPage card, « Requirements » is part of it, and the page keeps what the
//    old fields had: worker choice, delegation, primary, fallback, the Kybernos auto-pick toggle, the probe, the down warning.
// 3. The picker changes the type and the needs atomically with the model (pickWithNeeds), and no rail is left of the old layout.
// 4. The picker colours come from the theme tokens (dark theme), not from hard-coded hex.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'kybernos-plugin', 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const cut = (from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a + 1); return a < 0 || b < 0 ? '' : src.slice(a, b) }

const picker = cut('const KbmPicker = (props)', '// The button beside a model field that opens the full picker.')
const page = cut('const KbmModelPage = (props)', '// Sections of the role editor that are built but not shown for now')
check('the picker and the Model page are in the client', picker.length > 1000 && page.length > 1000, { picker: picker.length, page: page.length })

console.log('icons')
const lucide = cut('const LUCIDE = {', 'const Icon = (name, size)')
const known = new Set([...lucide.matchAll(/^\s{2}['"]?([A-Za-z0-9_-]+)['"]?\s*:/gm)].map((m) => m[1]))
const used = new Set([...(picker + page).matchAll(/\bIcon\(\s*'([^']+)'/g)].map((m) => m[1]))
const missing = [...used].filter((n) => !known.has(n))
check('the icon table is read (' + known.size + ' names)', known.size > 50)
check('every icon drawn by the picker and the page exists', used.size > 0 && missing.length === 0, missing)

console.log('Model page')
const sec = cut("if (r.pageSection === 'model' && r.mf !== undefined", 'h(KbmModelPage, { r: r })')+'h(KbmModelPage, { r: r })'
check('the Model section is the one KbmModelPage card', /KbmModelPage/.test(sec) && /key === 'req'\) return null/.test(sec))
for (const [what, re] of [
  ['worker choice', /wkCfg/], ['delegation', /deleg/i], ['Kybernos auto-pick toggle', /toggleAuto/], ['the probe', /runCheck/],
  ['the down warning', /showDownWarning/], ['the primary slot', /primary/], ['the fallback slot', /fallback/],
]) check('the page keeps ' + what, re.test(page))
check('the page opens the picker from « All models » and « Needs »', /KbmPicker/.test(page) && /filters: true/.test(page) && /filters: false/.test(page))

console.log('picker')
check('choosing a model can change the type and the needs with it', /pickWithNeeds/.test(picker) && /pickWithNeeds:\s*\(m, type, req, need\)/.test(src))
check('no left rail of the old layout', !/kbm-pk-rail|className: 'kbm-pk-r'|kbm-pk-sep/.test(src))
check('the picker CSS uses the theme tokens, no hard-coded light hex', !/\.kbm-pk[^{]*\{[^}]*#(?:fff|FFF|ffffff|F[0-9A-F]{5})\b/.test(src.slice(src.indexOf('.kbm-pk-back{'), src.indexOf('.kbm-pk-back{') + 12000).replace(/box-shadow:[^;}]*/g, '')))

console.log(failed === 0 ? '\nOK' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)

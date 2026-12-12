#!/usr/bin/env node
// The plugins' control scale (recette 2026-12-12: U-20, U-49, U-51, W-08, W-10, W-11). polish.css defines ONE set of sizes for buttons and
// navigation rows (--kb-nav-*, --kb-btn-*, --kb-icon-btn*, --kb-field-*, --kb-page-*, --kb-touch), and the rules the audit found drifting
// name those variables instead of their own numbers. This test reads the files and fails when one of those rules goes back to a literal.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(REPO, rel), 'utf8')
let failed = 0
const check = (label, ok, detail) => {
  if (ok) console.log('ok  ' + label)
  else { failed++; console.log('RED ' + label + (detail ? '  — ' + detail : '')) }
}

const polish = read('packages/kybernos-plugin/polish.css')
const root = (polish.match(/:root\{[\s\S]*?\n\}/) || [''])[0]
const SCALE = ['--kb-nav-h', '--kb-nav-h-lg', '--kb-nav-r', '--kb-nav-fs', '--kb-nav-px', '--kb-btn-h-sm', '--kb-btn-h-md', '--kb-btn-r', '--kb-icon-btn', '--kb-icon-btn-r', '--kb-field-h', '--kb-field-r', '--kb-page-pt', '--kb-page-px', '--kb-page-pb', '--kb-touch']
for (const v of SCALE) check('polish.css :root defines ' + v, new RegExp(v.replace(/-/g, '\\-') + ':').test(root))
const coarse = (polish.match(/@media \(pointer:coarse\)\{:root\{([^}]*)\}\}/) || ['', ''])[1]
for (const v of ['--kb-nav-h', '--kb-btn-h-sm', '--kb-btn-h-md', '--kb-icon-btn', '--kb-field-h']) check('under a coarse pointer ' + v + ' is at least the touch size', new RegExp(v.replace(/-/g, '\\-') + ':(var\\(--kb-touch\\)|4[4-9]px)').test(coarse))

/** The bodies of every rule whose selector is exactly `sel`, joined (a plain string search: these sheets are minified or one rule a line). */
const ruleOf = (text, sel) => {
  const bodies = []
  for (const head of [sel + '{', sel + ' {']) {
    let i = text.indexOf(head)
    while (i >= 0) {
      const before = i === 0 ? '\n' : text[i - 1]
      if (/[\s}`]/.test(before)) { const open = i + head.length - 1; bodies.push(text.slice(open + 1, text.indexOf('}', open))) }
      i = text.indexOf(head, i + 1)
    }
  }
  return bodies.length === 0 ? null : bodies.join(';')
}
// [file, selector, the variables its body must name]
const RULES = [
  ['packages/kybernos-plugin/polish.css', 'body .kb4-menu .kb4-item,body .kb-pin-row,body .kb-pin-add', ['--kb-nav-h', '--kb-nav-r']],
  ['packages/kybernos-plugin/polish.css', 'body .kb-pin-row', ['--kb-nav-fs']],
  ['packages/kybernos-plugin/polish.css', ':where(body) .kbm-btn', ['--kb-btn-r']],
  ['packages/kybernos-plugin/polish.css', ':where(body) .kbm-btn-md', ['--kb-btn-h-md']],
  ['packages/kybernos-plugin/polish.css', ':where(body) .kbm-btn-sm', ['--kb-btn-h-sm']],
  ['packages/kybernos-plugin/agent-team-sheet.css', '.kb9m .nav button', ['--kb-nav-h', '--kb-nav-r', '--kb-nav-fs']],
  ['packages/kybernos-plugin/agent-team-sheet.css', '.kb9m .top', ['--kb-page-pt', '--kb-page-px']],
  ['packages/kybernos-plugin/agent-team-sheet.css', '.kb9m .main', ['--kb-page-pt', '--kb-page-px']],
  ['packages/kybernos-plugin/agent-team-sheet.css', '.kb9m .field', ['--kb-field-h']],
  ['packages/kybernos-plugin/team-flow/team-flow.css', '.kbtf-btn', ['--kb-btn-h-sm']],
  ['packages/kybernos-plugin/team-flow/team-flow.css', '.kbtf-in', ['--kb-field-h']],
  ['packages/kybernos-plugin/team-flow/team-flow.css', '.kbtf-hint', ['--kb-fs-xs']],
  ['sources/kybernos-plugin-client/31-settings-menu.js', '[class*="navList"] [data-kb="settings-group"]', ['--kb-nav-h-lg', '--kb-nav-r', '--kb-nav-fs']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb8-snav-i', ['--kb-nav-h', '--kb-nav-r', '--kb-nav-fs']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb8-th-btn', ['--kb-btn-h-md', '--kb-btn-r']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb8-danger-btn', ['--kb-btn-h-sm', '--kb-btn-r']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb-favbtn', ['--kb-icon-btn', '--kb-icon-btn-r']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb8-primary,.kba-new-btn', ['--kb-btn-r']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb8-cmp .kb8-cardacts .kb8-primary', ['--kb-btn-h-sm', '--kb-btn-r']],
  ['sources/kybernos-plugin-client/28-workspace-settings.js', '.kb8-page', ['--kb-page-pt', '--kb-page-px', '--kb-page-pb']],
  ['sources/kybernos-plugin-client/05-certification-gate-flow.js', '.kbg-root', ['--kb-page-pt', '--kb-page-px', '--kb-page-pb']],
  ['sources/kybernos-plugin-client/30-sidebar-footer.js', '.kbu-rel-save', ['--kb-btn-r']],
  ['sources/kybernos-plugin-client/30-sidebar-footer.js', '.kbu-rel-mini', ['--kb-btn-h-sm', '--kb-btn-r']],
  ['sources/kybernos-plugin-client/26-chat-header-tools.js', '[class$="_options"] .kbm-btn', ['--kb-btn-r']],
]
for (const [file, sel, vars] of RULES) {
  const body = ruleOf(read(file), sel)
  check(file.split('/').pop() + ' ' + sel + ' exists', body !== null)
  if (body === null) continue
  for (const v of vars) check(file.split('/').pop() + ' ' + sel + ' names ' + v, body.includes('var(' + v))
}
// Settings must not flatten DSH's capsule again (U-51), and the phone header follows the mobile layer's numbers under its media (W-10).
const header = read('sources/kybernos-plugin-client/26-chat-header-tools.js')
check('Settings does not set .kbm-btn to a 10 px corner', !/:is\(\.kbm-btn,\.kbm-pill\)\{border-radius:10px\}/.test(header))
const menu = read('sources/kybernos-plugin-client/31-settings-menu.js')
check('the Settings group header on a phone uses the mobile layer\'s media and body size', menu.includes('@media (max-width:700px),(max-height:500px) and (pointer:coarse){[class*="navList"] [data-kb="settings-group"]{min-height:48px') && menu.includes('font-size:var(--kbmob-t-body,17px)'))

console.log(failed === 0 ? '\ncontrol scale: all green' : '\ncontrol scale: ' + failed + ' red')
process.exit(failed === 0 ? 0 : 1)

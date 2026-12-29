#!/usr/bin/env node
// Harmony shell contract: shared Settings, launcher and Automations header/control scale.
// Pure Node, whitespace/formatting tolerant, no browser or network.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const norm = (s) => s.replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, (_, c) => c)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const rule = (css, sel) => {
  const n = norm(css)
  const re = new RegExp(esc(norm(sel)) + '\\{([^}]*)\\}', 'g')
  const hits = [...n.matchAll(re)]
  const standalone = hits.find((m) => m.index === 0 || /[};{]/.test(n[m.index - 1]))
  return (standalone || hits[0])?.[1] || ''
}
let failed = 0
const ok = (name, cond, detail = '') => {
  console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || !detail ? '' : '  -- ' + detail))
  if (!cond) failed += 1
}
const hasToken = (body, p) => p.test(body)
const noColour = (body) => !/(#[0-9a-f]{3,8}\b|rgba?\(|hsla?\()/i.test(body)

const gate = read('sources/kybernos-plugin-client/05-certification-gate-flow.js')
const settings = read('sources/kybernos-plugin-client/26-chat-header-tools.js')
const auto = read('sources/kybernos-plugin-client/28-workspace-settings.js')
const home = read('packages/kybernos-plugin/launcher/home.css')

// Shared page title (Products reference: 22px desktop, 500, primary, wrapping).
const title = rule(gate, '.kb6-title')
ok('shared .kb6-title is 22px desktop', hasToken(title, /font-size:\s*calc\(var\(--kb-fs\)\s*\*\s*22\s*\/\s*15\)/))
ok('shared .kb6-title has weight 500', hasToken(title, /font-weight:\s*500\b/))
ok('shared .kb6-title uses primary token', hasToken(title, /color:\s*var\(--dsw-alias-label-primary\)/))
ok('shared .kb6-title wraps', hasToken(title, /overflow-wrap:\s*anywhere|word-break:\s*break-word/) && /min-width:\s*0/.test(title))
ok('shared .kb6-title uses no literal colour', noColour(title))

// Settings header keeps the native 18px scale, unified at weight 500; no form resize.
const shTitle = (norm(settings).match(/\[class\$="_options"\] ?:is\(h2\[class\*="_title"\][^{]*\{([^}]*)\}/) || [])[1] || ''
ok('Settings h2 keeps 18px', hasToken(shTitle, /font-size:\s*18px\b/))
ok('Settings h2 has weight 500', hasToken(shTitle, /font-weight:\s*500\b/))
ok('Settings h2 uses no literal colour', noColour(shTitle))
const resizes = body => /(?:^|;)(?:min-|max-)?(?:height|block-size):/.test(body)
const fields = [...norm(settings).matchAll(/\.(?:kbm-setfield-input|kbm-in-wrap)\b[^{}]*\{([^}]*)\}/g)]
ok('Settings header rule does not resize fields', !resizes(shTitle) && !fields.some(m => resizes(m[1])))

// Launcher: header h2 22 desktop / 17 compact, 500 primary wrapping.
const khTitle = rule(home, '.khh header h2')
ok('launcher h2 is 22px desktop', hasToken(khTitle, /font-size:\s*22px\b/))
ok('launcher h2 has weight 500', hasToken(khTitle, /font-weight:\s*500\b/))
ok('launcher h2 uses primary token', hasToken(khTitle, /color:\s*var\(--dsw-alias-label-primary\)/))
ok('launcher h2 wraps', hasToken(khTitle, /overflow-wrap:\s*anywhere/) && /min-width:\s*0/.test(khTitle))
ok('launcher h2 compact is 17px', hasToken(rule(home, '.khh.m header h2'), /font-size:\s*17px\b/) && /\.khh header h2\{font-size:\s*17px\b/.test(norm(home)))
ok('launcher h2 uses no literal colour', noColour(khTitle))

// Launcher actions: 36 desktop / 40 narrow, weight 400; spacing and phone targets kept.
const khBtn = rule(home, '.khh .khh-btn')
ok('launcher button is 36px desktop', hasToken(khBtn, /min-height:\s*36px\b/))
ok('launcher button has weight 400', hasToken(khBtn, /font-weight:\s*400\b/))
ok('launcher button keeps padding', hasToken(khBtn, /padding:\s*6px 13px\b/))
const khSeg = rule(home, '.khh .khh-seg button')
ok('launcher segmented control is 36px desktop', hasToken(khSeg, /min-height:\s*36px\b/))
ok('launcher segmented control has weight 400', hasToken(khSeg, /font-weight:\s*400\b/))
ok('launcher narrow keeps 40px targets', hasToken(rule(home, '.khh.m :is(.khh-btn, .khh-dots button)'), /min-height:\s*40px\b/) && hasToken(rule(home, '.khh.m .khh-seg button'), /min-height:\s*40px\b/))
ok('launcher phone header spacing kept', hasToken(rule(home, '.khh.m header'), /padding:\s*6px 12px/) && /min-height:\s*52px/.test(rule(home, '.khh.m header')))
ok('launcher button uses no literal colour', noColour(khBtn) && noColour(khSeg))
ok('launcher reserves two lines for longer labels only when tiles are tall enough', /@container\s*\(min-height:\s*96px\)/.test(home) && /-webkit-line-clamp:2/.test(rule(home, '.khh-item.app > .khh-app > b')))

// Automations: 16px 601-872 tablet matching kept; desktop title inherits 22/500/primary.
const autoN = norm(auto)
ok('phone titles retain their compact token and ellipsis', /@media ?\(max-width:600px\)\{[^@]*?\.kb6-titlerow \.kb6-title\{[^}]*font-size:var\(--kbmob-fs-title,20px\)!important[^}]*text-overflow:ellipsis/.test(autoN))
ok('Automations keeps compact 16px at 601-872', autoN.includes('@media(min-width:601px) and (max-width:872px){') && autoN.includes('.kb6-title{font-size:calc(var(--kb-fs)*16/15)!important;line-height:1.35!important}'))
const kbaBtn = rule(auto, '.kba-btn')
ok('Automations button is 36px desktop', hasToken(kbaBtn, /height:\s*36px\b/))
ok('Automations button has weight 400', hasToken(kbaBtn, /font-weight:\s*400\b/))
ok('Automations button is 40px narrow', /@media ?\(max-width:600px\)\{\.kba-btn\{[^}]*min-height:40px/.test(autoN))
ok('Automations tabs have weight 400', hasToken(rule(auto, '.kba-sub button'), /font-weight:\s*400\b/))
const ask = rule(auto, '.kb-ask')
ok('shared Ask action is 40px base, weight 400', hasToken(ask, /min-height:\s*40px\b/) && hasToken(ask, /font-weight:\s*400\b/))
ok('shared Ask action is 36px desktop, weight 400', hasToken(rule(auto, '.kb6-headrow .kb-ask'), /min-height:\s*36px\b/) && hasToken(rule(auto, '.kb6-headrow .kb-ask'), /font-weight:\s*400\b/))
ok('Automations/phone touch targets kept', autoN.includes('.kba-root [data-kb="automations-sections"].kba-sub>button{padding-inline:7px;min-height:44px}') && autoN.includes(':is(.kb6-headrow,.khh-demo) .kb-ask{width:44px;height:44px;'))
ok('Automations button uses no literal colour', noColour(kbaBtn) && noColour(ask))

// Launcher CSS is really served and linked by the launcher module.
const index = read('packages/kybernos-plugin/index.js')
const homeJs = read('packages/kybernos-plugin/launcher/home.js')
ok('launcher/home.css is served', index.includes("'/kybernos-technique/launcher/home.css': ['launcher/home.css', 'text/css; charset=utf-8']"))
ok('launcher/home.css is loaded', homeJs.includes("href: '/kybernos-technique/launcher/home.css'") && homeJs.includes("'kb-launcher-home-css'"))

if (failed > 0) {
  console.log(`HARMONY SHELL FAILED: ${failed}`)
  process.exit(1)
}
console.log('HARMONY SHELL OK')

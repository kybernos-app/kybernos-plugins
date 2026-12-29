#!/usr/bin/env node
// Six module UI regressions (inventory lines 14-19). Static source checks plus the Studio build check; no browser.
//   node scripts/test-ui-modules.mjs
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ok  ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  - ' + String(detail).slice(0, 400)))
  if (!ok) failed += 1
}

// Front Desk: setup title joins the shared module scale, compact header keeps its actions.
const fd = read('packages/kybernos-front-desk/client.js')
const fdTitle = /\.kbfd-title\{([^}]*)\}/.exec(fd)?.[1] ?? ''
check('Front Desk title is 22px/500', /font-size:22px/.test(fdTitle) && /font-weight:500/.test(fdTitle))
check('Front Desk compact title is 17px/500', /@container kbfd-page \(max-width:520px\)\{[^}]*\.kbfd-title\{[^}]*font-size:17px[^}]*font-weight:500/.test(fd))
check('Front Desk head wraps and keeps its buttons', /\.kbfd-head\{[^}]*flex-wrap:wrap/.test(fd) && /\.kbfd-head>\.kbfd-btn\{flex:none\}/.test(fd))
check('Front Desk has no 26px/800 title left', !/\.kbfd-title\{[^}]*font-size:26px/.test(fd) && !/\.kbfd-title\{[^}]*font-weight:800/.test(fd))

// Automations: the Home sheet overrides the legacy padded/animated card without touching other pages.
const ws = read('sources/kybernos-plugin-client/28-workspace-settings.js')
const auto = read('sources/kybernos-plugin-client/18-team-automations.js')
check('Hosted Home cards keep 16px corners and no entrance animation', /\.kba-home \.kba-card\{[^}]*border-radius:16px[^}]*animation:none/.test(ws))
const homeBtnAt = ws.indexOf('.kba-home .kba-btn{align-self:center;margin:0;min-height:36px}')
const homeCompactAt = ws.indexOf('@media(max-width:600px){.kba-home .kba-btn{min-height:40px}}', homeBtnAt)
check('Home Rules button is 36px without external margin', homeBtnAt >= 0)
check('Home button keeps a 40px compact touch target after the base rule', homeBtnAt >= 0 && homeCompactAt > homeBtnAt)
check('Legacy card rule still serves the other Automations pages', /\.kba-card\{[^}]*border-radius:18px[^}]*animation:kbaUp/.test(ws))
check('Automations Home still mounts .kba-home', /className: 'kba-home'/.test(auto))

// Kaby mobile promo: shared module title scale and help grouped with the identity.
const ky = read('packages/kybernos-kyber/client.js')
const kyH1 = /\.kbky-page h1\{([^}]*)\}/.exec(ky)?.[1] ?? ''
check('Kaby promo title uses the 22/500 module scale', /font-size:calc\(var\(--kb-fs\)\*22\/15\)/.test(kyH1) && /font-weight:500/.test(kyH1) && !/font-weight:700/.test(kyH1))
check('Kaby promo uses the compact module scale', ky.includes('@media (max-width:600px){.kbky-page h1{font-size:17px'))
check('Kaby help stays with the name even when the status wraps', /kbky-row kbky-identity'[^\n]*'kbky-name'[^\n]*helpPill\(\)\),\s*h\('span', \{ className: 'kbky-chip /.test(ky))

// Launcher: the real .khh grid, labels hyphenate on phone instead of breaking mid-word, layout model untouched.
const khhCss = read('packages/kybernos-plugin/launcher/home.css')
const khhJs = read('packages/kybernos-plugin/launcher/home.js')
const layout = await import(pathToFileURL(join(ROOT, 'packages/kybernos-plugin/launcher-layout.mjs')).href)
check('Real .khh grid keeps 8 desktop columns', khhCss.includes('grid-template: repeat(6, minmax(0, 1fr)) / repeat(8, minmax(0, 1fr))'))
check('Phone keeps its 4-column grid', khhCss.includes('.khh.m .khh-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }'))
const labelRule = /@container \(min-height: 96px\) \{[\s\S]*?\.khh-item\.app > \.khh-app > b \{([^}]*)\}/.exec(khhCss)?.[1] ?? ''
check('Phone labels wrap with hyphens, never overflow-wrap:anywhere', /overflow-wrap: normal/.test(labelRule) && /hyphens: auto/.test(labelRule) && !/overflow-wrap: anywhere/.test(labelRule))
check('Phone labels stay 12px with no tiny text', khhCss.includes('.khh.m .khh-app > b { padding: 0 1px; font-size: 12px; }'))
check('Smallest tiles reclaim horizontal padding for complete names', /@container \(max-width: 82px\)\s*\{\s*\.khh\.m \.khh-item\.app > \.khh-app > b \{ padding: 0; letter-spacing: -\.025em;/.test(khhCss))
check('Launcher cards keep data-kh-app IDs', /'data-kh-app': id/.test(khhJs) && /'data-kh-app': a\.id/.test(khhJs))
check('Logical columns, rows and page capacity are unchanged', layout.COLS.wide === 8 && layout.COLS.phone === 4 && layout.ROWS === 6 && layout.PAGES_MAX === 12 && layout.COLS.phone * layout.ROWS === 24)
check('Launcher still computes placement, dock and reorder through the shared model', /narrow \? L\.COLS\.phone : L\.COLS\.wide/.test(khhJs) && /L\.place\([^\n]*now\.current\.cols, it, p, c, r\)/.test(khhJs) && /L\.toDock\(now\.current\.scr, now\.current\.cols, id, at\)/.test(khhJs))

// Spokesperson: scoped wrap for its subtitle and section tabs; other sheets keep the shared ellipsis and scroller.
check('Spokesperson subtitle wraps only in its sheet', ws.includes('.kb8-page[data-kb="spokes-sheet"] .kb8-cf-sub{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:break-word}'))
check('Other headers keep the shared ellipsis', /\.kb8-cf-sub\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/.test(ws))
check('Spokesperson tabs wrap only in its sheet', ws.includes('.kb8-page[data-kb="spokes-sheet"] .kb8-snav{flex-wrap:wrap;overflow-x:visible;row-gap:4px}') && ws.includes('.kb8-page[data-kb="spokes-sheet"] .kb8-snav-g{flex-wrap:wrap}') && ws.includes('.kb8-page[data-kb="spokes-sheet"] .kb8-snav-i{flex:0 0 auto}'))
const connect = read('sources/kybernos-plugin-client/10-agent-connect.js')
check('Spokesperson section changes are untouched', /className: 'kb8-snav-i' \+ \(section === id \? ' on' : ''\)/.test(connect) && connect.includes("'data-kb': 'spokes-section'") && connect.includes("'data-kb': 'spokes-sheet'"))

// Studio: room for "My projects" on phone, every action kept, generated client.js up to date.
const shell = read('packages/kybernos-studio/ui/shell.js')
const studioRow = '[data-kb="studio"]>.kb6-headrow>.kb6-headcol>.kb6-titlerow'
const studioInset = studioRow + ':has(>.kb-home){padding-inline-end:88px}'
check('Studio phone header frees title width from action reserve', ws.includes(studioInset) && ws.includes(studioRow + '>.kb6-title{flex:0 0 auto}'))
check('Studio keeps the shared header, home, help and actions', /className: 'kb6-headrow'/.test(shell) && /__KB_MODULE__\.Home/.test(shell) && /__KB_MODULE__\.Actions/.test(shell) && /__KB_HELP__\.Help/.test(shell))
const built = spawnSync(process.execPath, [join(ROOT, 'packages/kybernos-studio/build-client.mjs'), '--check'], { encoding: 'utf8' })
check('Studio client.js matches ui/ build', built.status === 0, built.stderr || built.stdout)
const studioClient = read('packages/kybernos-studio/client.js')
check('Studio exposes the root used by the shared header rule', studioClient.includes("'data-kb': 'studio'") && read('packages/kybernos-plugin/client.js').includes(studioInset))

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1) }
console.log('All module UI checks passed')

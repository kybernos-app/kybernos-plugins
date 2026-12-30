#!/usr/bin/env node
// Compact layouts: player controls, editor headings and routing examples.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ok  ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  - ' + String(detail).slice(0, 400)))
  if (!ok) failed += 1
}
const cssOf = (s) => /const CSS\s*=\s*`([\s\S]*?)`/.exec(s)?.[1] ?? ''
const decls = (b) => Object.fromEntries(b.split(';').filter((x) => x.includes(':')).map((x) => {
  const i = x.indexOf(':'); return [x.slice(0, i).trim().toLowerCase(), x.slice(i + 1).replace(/\s+/g, ' ').trim()]
}))
const matchBlock = (s, i) => { let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) return j } throw new Error('Unclosed layout rule at ' + i) }
const rules = (s) => [...s.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) => m[1].trim().startsWith('@') ? [] : m[1].split(',').map((sel) => ({ sel: sel.trim(), d: decls(m[2]) })))
const stripAt = (s) => { let out = ''; for (let i = 0; i < s.length;) { const re = /@(?:media|container)\b[^{]*\{/y; re.lastIndex = i; const hit = re.exec(s); if (!hit) { out += s[i++]; continue } i = matchBlock(s, i + hit[0].length - 1) + 1 } return out }
const narrowRules = (s, max) => [...s.matchAll(/@(?:media|container)\b[^{]*\{/g)].flatMap((m) => {
  const w = /max-width\s*:\s*(\d+)px/.exec(m[0]); if (!w || +w[1] > max) return []
  const start = m.index + m[0].length; return rules(s.slice(start, matchBlock(s, start - 1)))
})
const selHas = (sel, tok) => new RegExp('(?<![\\w-])' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])').test(sel)
const some = (rs, tok, fn) => rs.some((r) => selHas(r.sel, tok) && fn(r.d, r.sel))
const outside = (sel) => sel.includes(`:not([data-kb-page="${sel.includes('.kbdoc') ? 'documents' : 'dashboards'}"] *)`)
const px = (v) => { const m = /(-?\d+(?:\.\d+)?)px/.exec(v || ''); return m ? +m[1] : 0 }
const hpad = (d) => {
  if (d['padding-left'] !== undefined || d['padding-right'] !== undefined) return Math.max(px(d['padding-left']), px(d['padding-right']))
  const p = (d.padding || '').trim().split(/\s+/).filter(Boolean); if (!p.length) return 0
  const v = p.length === 1 ? [p[0]] : p.length === 2 ? [p[1]] : p.length === 3 ? [p[1]] : [p[1], p[3]]
  return Math.max(0, ...v.map(px))
}

// Slides: reserved toolbar band, computed-padding scaling, drawing/toolbar invariants.
const sl = read('packages/kybernos-slides/src/plugin.js'), sCss = cssOf(sl), sBase = rules(stripAt(sCss))
const scene = sBase.find((r) => r.sel === '.kbsd-scene')?.d ?? {}
for (const [prefix, source] of [['kbsd', sl], ['kbmo', read('packages/kybernos-modeleur/client.js')]]) {
  const step = decls(source.match(new RegExp(`\\.${prefix}-step\\s*\\{([^}]*)\\}`))?.[1] ?? '')
  check(`${prefix}: transport arrows fit both glyphs`, px(step.width) >= 30 && px(step.height) >= 30 && step.padding === '0')
}
const tag = decls(read('packages/kybernos-auto/client.js').match(/\.kar-tag\s*\{([^}]*)\}/)?.[1] ?? '')
check('routing: example buttons wrap complete labels', tag['white-space'] === 'normal' && tag['overflow-wrap'] === 'anywhere' && tag['max-width'] === '100%' && tag.height === 'auto' && tag['text-align'] === 'start' && tag.overflow !== 'hidden')
check('slides: preserve the scaled thumbnail crop', some(sBase, '.kbsd-vign', d => d.width === '132px' && d.height === '75px' && d.overflow === 'hidden'))
const padTop = scene['padding-top'] || (scene.padding || '').split(/\s+/)[0] || ''
check('slides: scene reserves a top toolbar band', /var\(|calc\(|--/.test(padTop) || px(padTop) > 20)
const caler = sl.slice(sl.indexOf('const caler = () => {'), sl.indexOf('const ro = new ResizeObserver'))
check('slides: caler subtracts real computed padding', Boolean(caler) && /getComputedStyle|paddingTop|getPropertyValue/.test(caler) && !/hh\s*=\s*el\.clientHeight\s*-\s*20\b/.test(caler))
const tool = sBase.find((r) => r.sel === '.kbsd-outils')?.d ?? {}
check('slides: brush palette can wrap and resize the reserved space', tool['flex-wrap'] === 'wrap' && !!tool['max-width'] && sl.includes('ro.observe(toolbar)') && caler.includes('toolbar.offsetHeight'))
check('slides: drawing coordinates and toolbar preserved', /\.kbsd-slide\s*\{[^}]*padding\s*:\s*96px\s+110px\b/.test(sCss) && /width\s*:\s*\$\{L\}px\s*;\s*height\s*:\s*\$\{H\}px/.test(sl) && tool.position === 'absolute' && tool.top === '10px' && tool.left === '10px' && tool['z-index'] === '25' && tool.display === 'flex')
const sceneAt = sl.indexOf("h('div', { className: 'kbsd-scene', ref: sceneRef },"), wrapAt = sl.indexOf("h('div', { className: 'kbsd-wrap', ref: wrapRef,", sceneAt), vignAt = sl.indexOf("h('div', { className: 'kbsd-vignettes' }", wrapAt)
const sceneHead = sl.slice(sceneAt, wrapAt)
check('slides: toolbar is a scene sibling above wrap and editor resolves it there', sceneAt >= 0 && wrapAt > sceneAt && /S\.deck !== null \? h\('div', \{ className: 'kbsd-outils'/.test(sceneHead) && sceneHead.includes('Tout effacer') && !sl.slice(wrapAt, vignAt).includes("className: 'kbsd-outils'") && sl.includes("sceneRef.current.querySelector('.kbsd-outils')") && !sl.includes("wrap.querySelector('.kbsd-outils')"))

// Motion: narrow header wraps, title readable on its own row, base hierarchy intact.
const mo = read('packages/kybernos-motion/src/plugin.js'), mCss = cssOf(mo), mBase = rules(stripAt(mCss)), mNarrow = narrowRules(mCss, 480)
check('motion: transport arrows have room for both glyphs', some(mBase, '.kbmt-step', d => px(d.width) >= 30 && d.padding === '0'))
check('motion: narrow header wraps with title on its own row', some(mNarrow, '.kbmt-head', (d) => d['flex-wrap'] === 'wrap' || d.display === 'grid') && some(mNarrow, '.kbmt-title', (d, s) => !/strong/.test(s) && (/100%/.test(d.flex || '') || /100%/.test(d['flex-basis'] || '') || d.width === '100%')))
check('motion: narrow title wraps without ellipsis', some(mNarrow, '.kbmt-title strong', (d) => ['normal', 'pre-wrap', 'break-spaces'].includes(d['white-space']) && d['text-overflow'] !== 'ellipsis'))
check('motion: base title 13px/620 and actions kept', some(mBase, '.kbmt-title strong', (d) => d['font-size'] === '13px' && d['font-weight'] === '620') && some(mBase, '.kbmt-actions', (d) => d.display === 'flex') && some(mBase, '.kbmt-btn', (d) => d['white-space'] === 'nowrap'))

// Office: narrow bar wraps, no filename/status clipping, close/edit labels stay visible.
const of = read('packages/kybernos-office/client.js'), oCss = cssOf(of), oBase = rules(stripAt(oCss)), oNarrow = narrowRules(oCss, 900)
const merged = (tok) => [...oBase, ...oNarrow].filter((r) => selHas(r.sel, tok)).reduce((d, r) => Object.assign(d, r.d), {})
const bar = merged('.kyo-bar'), name = merged('.kyo-name'), status = merged('.kyo-status')
const nameOk = !name['max-width'] || /none|100%|unset|initial|max-content|fit-content|^calc\(/.test(name['max-width'])
check('office: narrow bar wraps, name/status unclipped', (bar['flex-wrap'] === 'wrap' || bar.display === 'grid') && nameOk && ['normal', 'pre-wrap', 'break-spaces'].includes(status['white-space']) && status['text-overflow'] !== 'ellipsis' && (status.overflow === 'visible' || status.flex === 'none' || status['flex-shrink'] === '0' || (status.flex || '').split(/\s+/)[1] === '0'))
check('office: close and edit keep visible labels', /office-close[\s\S]{0,300}?class:\s*'kyo-lbl'[\s\S]{0,120}?(?:Fermer|Close)/.test(of) && /office-edit[\s\S]{0,300}?class:\s*'kyo-lbl'[\s\S]{0,120}?(?:Modifier|Edit)/.test(of))

// Documents: local 22/500 + compact 17/500 title, root-only gutter, unpadded main.
const doc = read('packages/kybernos-documents/client.js'), dCss = cssOf(doc), dBase = rules(stripAt(dCss)), dNarrow = narrowRules(dCss, 720)
const titleScale = (base, narrow, selector) => [[base, '22px'], [narrow, '17px']].every(([rs, size]) => some(rs, selector, (d) => d['font-weight'] === '500' && d['font-size'] === size))
const dTitle = titleScale(dBase, dNarrow, '.kbdoc>header h1')
const dGutter = dBase.some((r) => selHas(r.sel, '.kbdoc') && outside(r.sel) && hpad(r.d) >= 16)
const dBad = [...dBase, ...dNarrow].some((r) => ((selHas(r.sel, '.kbdoc') && hpad(r.d) > 0 && !outside(r.sel)) || (selHas(r.sel, '.kbdoc-main') && hpad(r.d) > 0)))
check('documents: scoped title hierarchy, root gutter, unpadded main', dTitle && dGutter && !dBad)

// Dashboards: shared hierarchy fallback, standalone gutter only, no 26px/800 override.
const da = read('packages/kybernos-dashboards/src/plugin.js'), aCss = cssOf(da), aBase = rules(stripAt(aCss)), aNarrow = narrowRules(aCss, 600)
const aTitle = titleScale(aBase, aNarrow, '.kbdb-page[data-kb="dashboards-page"]>header h1')
const aConflict = [...aBase, ...aNarrow].some((r) => selHas(r.sel, '.kbdb-title') && (/26px/.test(r.d['font-size'] || '') || /\b(?:bold|bolder)\b/.test(r.d['font-weight'] || '') || parseFloat(r.d['font-weight']) > 500))
const page = (s) => selHas(s, '.kbdb-page') && s.includes('dashboards-page')
const aGutter = aBase.some((r) => page(r.sel) && outside(r.sel) && hpad(r.d) >= 16)
const aBad = [...aBase, ...aNarrow].some((r) => selHas(r.sel, '.kbdb-page') && hpad(r.d) > 0 && (!outside(r.sel) || !page(r.sel) || r.sel.includes('dashboards-player') || r.sel.includes('dashboards-show')))
check('dashboards: shared heading fallback, standalone-only gutter, no heavy override', aTitle && aGutter && !aBad && !aConflict)

// Test the outer toolbars, not every button in an editable document or widget.
const layer = read('packages/kybernos-plugin/polish.css').replace(/\/\*[\s\S]*?\*\//g, '')
const mobile = [...layer.matchAll(/@media\s*\(max-width:760px\),\s*\(pointer:coarse\)\s*\{/g)]
  .flatMap(m => rules(layer.slice(m.index + m[0].length, matchBlock(layer, m.index + m[0].length - 1))))
const toolbar = mobile.filter(({sel}) => /\.(?:kyo-|kbmt-|kbdb-)/.test(sel))
const targets = toolbar.filter(({d}) => d['min-height'] === 'var(--kb-touch)' && d['min-width'] === 'var(--kb-touch)')
const intended = [
  '.kbmt-root>.kbmt-transport>button', '.kbmt-solo>.kbmt-scrub>input',
  '.kbmt-panel>.kbmt-head .kbmt-status', '.kbmt-panel>.kbmt-head .kbmt-actions>.kbmt-btn',
  '.kyo-wrap>.kyo-bar>.kyo-actions>.kyo-btn',
  '[data-kb="dashboards-pane"]>.kbdb-pane-h>.kbdb-ib',
  '.kbdb-viewwrap>.kbdb-filters>.kbdb-samplechip', '.kbdb-viewwrap>.kbdb-sample>.kbdb-btn'
]
check('shared touch scope: exact viewer controls, no canvas, widget body or nested editor',
  targets.map(r => r.sel).sort().join('|') === intended.sort().join('|') && /--kb-touch:44px/.test(layer))
const base = rules(stripAt(layer))
check('motion: transport wraps and settings stay reachable below a tall preview',
  some(mBase, '.kbmt-transport', d => d['flex-wrap'] === 'wrap') &&
  base.some(({sel, d}) => sel === '.kbmt-root.kbmt-panel' && d['overflow-y'] === 'auto') &&
  some(mBase, '.kbmt-params', d => d.overflow === 'auto' && d.flex === '1') &&
  base.some(({sel, d}) => sel === '.kbmt-panel>.kbmt-params' && d['min-height'] === 'min(35%,12rem)' && !d.flex && !d.overflow))
check('motion: only export locks the panel, not the revision or animation list',
  base.some(({sel, d}) => sel === '.kbmt-root.kbmt-panel:has(>.kbmt-mask)' && d.overflow === 'clip') &&
  !base.some(({sel, d}) => sel.includes('.kbmt-pop') && d.overflow === 'clip'))
check('office: translated actions and long status text can wrap', some(base, '.kyo-bar', d => d['flex-wrap'] === 'wrap') && some(base, '.kyo-status', d => d['overflow-wrap'] === 'anywhere'))
check('dashboards: narrow add tile follows the widget grid, not the viewport', /@container kbdb \(max-width:480px\)\s*\{\s*\.kbdb-grid\.kbdb-edit>\.kbdb-addtile\{grid-column:1\s*\/\s*-1/.test(layer))

// Test what gets the larger hit area, not the size of the glyph or the visible track.
const hitAreas = mobile.filter(({sel, d}) => /\.(?:kbsd|kbmo|kbdoc|kbch)-/.test(sel) &&
  d['min-height'] === 'var(--kb-touch)' && d['min-width'] === 'var(--kb-touch)' && d['box-sizing'] === 'border-box')
const matches = (rs, selector, predicate) => rs.some(({sel, d}) => sel === selector && predicate(d))
for (const [prefix, footer, scene, tools] of [['kbsd', 'bar', 'scene', 'outils'], ['kbmo', 'foot', 'view', 'tools']]) {
  const root = `.${prefix}-root`, rail = `${root}>.${prefix}-${footer}`, palette = `${root}>.${prefix}-${scene}>.${prefix}-${tools}`
  const range = `${rail}>.${prefix}-track>.${prefix}-range`
  const desired = [`${rail}>.${prefix}-line>button`, `${palette}>button`, range]
  check(`${prefix}: transport and palette targets exclude the drawing and text editor`,
    hitAreas.filter(r => r.sel.includes(root)).map(r => r.sel).sort().join('|') === desired.sort().join('|'))
  check(`${prefix}: slider keeps a slim, centred track, no outer margin and visible keyboard focus`,
    matches(base, range, d => d.margin === '0') && matches(mobile, range, d => /center\s*\/\s*100% 4px no-repeat/.test(d.background)) &&
    matches(base, range + ':focus-visible', d => d.outline?.startsWith('2px solid')))
  check(`${prefix}: short panels scroll and long titles wrap`, matches(base, `div${root}`, d => d['overflow-y'] === 'auto') &&
    matches(base, `${root}>.${prefix}-head>.${prefix}-title`, d => d['white-space'] === 'normal' && d['overflow-wrap'] === 'anywhere'))
}
check('slides: account for the measured tool band even at the minimum scene height',
  matches(base, '.kbsd-root>.kbsd-scene', d => d['box-sizing'] === 'border-box' && d['min-height']?.includes('var(--kbsd-tools-band)')))
check('modeller: expanded tools scroll inside the view without collapsing controls',
  matches(base, '.kbmo-root>.kbmo-view>.kbmo-tools', d => d['overflow-x'] === 'auto' && d['max-width'] === 'calc(100% - 16px)') &&
  matches(mobile, '.kbmo-root>.kbmo-view>.kbmo-tools', d => d['flex-wrap'] === 'wrap' && d['overflow-y'] === 'auto' && !!d['max-height']) &&
  matches(base, '.kbmo-root>.kbmo-view>.kbmo-tools>button', d => d.flex === 'none'))
check('large swatch hit areas keep a small paint sample', ['.kbmo-tools>.kbmo-coul', '.kbsd-outils>.kbsd-coul'].every(end =>
  mobile.some(({sel, d}) => sel.endsWith(end) && d['box-shadow']?.startsWith('inset ') && !d.background)))
check('documents: list reserves both targets and the preview toolbar is separate from preview contents',
  ['.kbdoc-rowact>.kbdoc-ib', '.kbdoc-ph>.kbdoc-ib', '.kbdoc-pa>.kbdoc-ib', '.kbdoc-pa>.kbdoc-btn'].every(s =>
    matches(hitAreas, '[data-kb="documents-page"] ' + s, () => true)) &&
  // The list ancestor outranks the local .kbdoc-row.head regardless of stylesheet order.
  matches(narrowRules(layer, 720), '[data-kb="documents-page"] .kbdoc-list>.kbdoc-row', d => d['grid-template-columns'] === 'minmax(0,1fr) calc(2 * var(--kb-touch))'))
check('documents: real folder tree, search and file card actions, never preview contents',
  ['.kbdoc-side .kbdoc-tn', '.kbdoc-side>.kbdoc-search', '.kbdoc-bar>.kbdoc-btn', '.kbdoc-crumbs>.kbdoc-cb', '.kbdoc-card>.kbdoc-oc'].every(s =>
    matches(hitAreas, '[data-kb="documents-page"] ' + s, () => true)) &&
  matches(mobile, '[data-kb="documents-page"] .kbdoc-card>.kbdoc-oc-more', d => d.right === 'calc(16px + var(--kb-touch))') &&
  matches(mobile, '[data-kb="documents-page"] .kbdoc-crumbs', d => d['overflow-x'] === 'auto') &&
  !hitAreas.some(r => r.sel.includes('kbdoc') && /peek|preview|\.kbdoc\s+button/.test(r.sel)))
check('changes: only the open card, never other composer controls or the static status',
  ['.kbch-hd>.kbch-x', '.kbch-seg>button', '.kbch-act>.kbch-go', '.kbch-row2>.kbch-btn'].every(s =>
    matches(hitAreas, '[data-kb="changes-card"] ' + s, () => true)) &&
  hitAreas.filter(r => r.sel.includes('.kbch-')).every(r => r.sel.startsWith('[data-kb="changes-card"] ')))

console.log(failed === 0 ? '\nUI compact: all checks passed.' : `\nUI compact: ${failed} check(s) failed.`)
process.exitCode = failed === 0 ? 0 : 1

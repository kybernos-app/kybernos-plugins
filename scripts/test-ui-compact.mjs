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
const outside = (sel) => sel.replace(/\s+/g, '').includes(':not(.kbg-root')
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
const dTitle = some(dBase, '.kb6-title', (d) => d['font-weight'] === '500' && /var\(--kb-fs|22px/.test(d['font-size'] || '')) && some(dNarrow, '.kb6-title', (d) => d['font-weight'] === '500' && /17px/.test(d['font-size'] || ''))
const dGutter = dBase.some((r) => selHas(r.sel, '.kbdoc') && outside(r.sel) && hpad(r.d) >= 16)
const dBad = [...dBase, ...dNarrow].some((r) => ((selHas(r.sel, '.kbdoc') && hpad(r.d) > 0 && !outside(r.sel)) || (selHas(r.sel, '.kbdoc-main') && hpad(r.d) > 0)))
check('documents: scoped title hierarchy, root gutter, unpadded main', dTitle && dGutter && !dBad)

// Dashboards: shared hierarchy fallback, standalone gutter only, no 26px/800 override.
const da = read('packages/kybernos-dashboards/src/plugin.js'), aCss = cssOf(da), aBase = rules(stripAt(aCss)), aNarrow = narrowRules(aCss, 600)
const aTitle = some(aBase, '.kb6-title', (d) => d['font-weight'] === '500' && /var\(--kb-fs|22px/.test(d['font-size'] || '')) && some(aNarrow, '.kb6-title', (d) => d['font-weight'] === '500' && /17px/.test(d['font-size'] || ''))
const aConflict = [...aBase, ...aNarrow].some((r) => selHas(r.sel, '.kbdb-title') && (/26px/.test(r.d['font-size'] || '') || /\b(?:bold|bolder)\b/.test(r.d['font-weight'] || '') || parseFloat(r.d['font-weight']) > 500))
const page = (s) => selHas(s, '.kbdb-page') && s.includes('dashboards-page')
const aGutter = aBase.some((r) => page(r.sel) && outside(r.sel) && hpad(r.d) >= 16)
const aBad = [...aBase, ...aNarrow].some((r) => selHas(r.sel, '.kbdb-page') && hpad(r.d) > 0 && (!outside(r.sel) || !page(r.sel) || r.sel.includes('dashboards-player') || r.sel.includes('dashboards-show')))
check('dashboards: shared heading fallback, standalone-only gutter, no heavy override', aTitle && aGutter && !aBad && !aConflict)

console.log(failed === 0 ? '\nUI compact: all checks passed.' : `\nUI compact: ${failed} check(s) failed.`)
process.exitCode = failed === 0 ? 0 : 1

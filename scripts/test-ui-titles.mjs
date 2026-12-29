#!/usr/bin/env node
// Settings title contract: parsed static checks, formatting tolerant, no browser.
//   node scripts/test-ui-titles.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ok  ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  - ' + String(detail).slice(0, 500)))
  if (!ok) failed += 1
}
const compact = (s) => s.replace(/\s+/g, ' ').replace(/\s*([{}:;,>+~])\s*/g, '$1').trim()
const splitSelectors = (s) => {
  const out = []
  let cur = '', paren = 0, bracket = 0
  for (const ch of s) {
    if (ch === '(') paren += 1
    else if (ch === ')') paren -= 1
    else if (ch === '[') bracket += 1
    else if (ch === ']') bracket -= 1
    if (ch === ',' && paren === 0 && bracket === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
// Parses normal rules and nested at-rules from compact CSS; declarations have no braces in the files read.
const parseCss = (css) => {
  let i = 0
  const nodes = (nested) => {
    const out = []
    while (i < css.length) {
      while (i < css.length && /\s/.test(css[i])) i += 1
      if (i >= css.length) break
      if (css[i] === '}') { i += 1; if (nested) break; continue }
      const start = i
      while (i < css.length && css[i] !== '{' && css[i] !== '}') i += 1
      if (css[i] !== '{') { if (css[i] === '}') i += 1; continue }
      const prelude = css.slice(start, i).trim()
      i += 1
      if (prelude.startsWith('@')) out.push({ at: prelude, children: nodes(true) })
      else {
        const dStart = i
        while (i < css.length && css[i] !== '}') i += 1
        const decl = css.slice(dStart, i).trim()
        if (css[i] === '}') i += 1
        out.push({ selectors: splitSelectors(prelude), decl })
      }
    }
    return out
  }
  return nodes(false)
}
const flatten = (nodes, media = []) => nodes.flatMap((n) => n.at ? flatten(n.children, media.concat(n.at)) : [{ ...n, media }])
const decls = (rule) => Object.fromEntries((rule?.decl || '').split(';').filter(Boolean).map((part) => {
  const at = part.indexOf(':')
  return [part.slice(0, at).trim(), part.slice(at + 1).trim()]
}))
const isDesktop = (query) => /^@media\s*\(\s*min-width\s*:\s*761px\s*\)$/.test(query)

// Core: the shared Settings effect, read from its existing source anchor.
const core = readFileSync(join(ROOT, 'sources/kybernos-plugin-client/26-chat-header-tools.js'), 'utf8')
const marker = 'ctx.effect(() => styles.insert(`'
const start = core.indexOf(marker, core.indexOf('// Unified Settings page header'))
const end = core.indexOf("`), 'kybers: settings header styles'", start)
check('shared Settings effect exists at its source anchor', start > 0 && end > start)
const coreNodes = start > 0 && end > start ? parseCss(compact(core.slice(start + marker.length, end))) : []
const coreRules = flatten(coreNodes)

const OPT = '[class$="_options"]'
const SLOT = '[data-slot="settings.section"]'
const OPT_RE = String.raw`\[class\$="_options"\]`
const SLOT_RE = String.raw`\[data-slot="settings\.section"\]`
const titleRules = coreRules.filter((r) => r.media.length === 0 && decls(r)['font-size'] === '18px' && decls(r)['font-weight'] === '500')
check('one shared Settings title rule declares 18px/500', titleRules.length === 1, titleRules.length)
const title = titleRules[0]
const td = decls(title)
check('shared title keeps line-height 1.3, letter-spacing -.01em and margin 0', td['line-height'] === '1.3' && td['letter-spacing'] === '-.01em' && td['margin'] === '0', title?.decl)
const generic = title?.selectors.filter((s) => s.startsWith(`${OPT}:is(`)) || []
check('existing class-based page title selectors remain in the shared rule', generic.length === 1 && ['h2[class*="_title"]', 'h2[class*="_heading"]', '.kbhp-title'].every((part) => generic[0].includes(part)), generic)
const gpuTitle = [
  new RegExp(`^${OPT_RE} ${SLOT_RE}>div>header:has\\(>div>div>h2\\)>div>div>h2$`),
  new RegExp(`^${OPT_RE} ${SLOT_RE}>div>div>header:has\\(>div>div>h2\\)>div>div>h2$`),
]
const titleAdded = title?.selectors.filter((s) => !s.startsWith(`${OPT}:is(`)) || []
check('actual added title scoping matches the documented direct GPU paths only', titleAdded.length === 2 && titleAdded.every((s) => gpuTitle.some((re) => re.test(s))) && gpuTitle.every((re) => titleAdded.some((s) => re.test(s))), titleAdded)

const allSelectors = coreRules.flatMap((r) => r.selectors)
check('no bare descendant Settings header selector or private GPU class anywhere', !allSelectors.some((s) => new RegExp(`^${SLOT_RE}\\s+header`).test(s) || s.includes('.kbgpu-')), allSelectors.filter((s) => new RegExp(`${SLOT_RE}\\s+header`).test(s)))

// Desktop-only offsets: parser keeps media membership so offset selectors must be actual added rules.
const desktopQueries = coreNodes.filter((n) => n.at && isDesktop(n.at))
check('one desktop media block (min-width:761px) carries the offsets', desktopQueries.length === 1 && desktopQueries[0].children.every((c) => !c.at), desktopQueries.map((n) => n.at))
const desktopRules = coreRules.filter((r) => r.media.some(isDesktop))
const padded = desktopRules.filter((r) => 'padding-top' in decls(r))
const margined = desktopRules.filter((r) => 'margin-top' in decls(r))
const sectionHeader = new RegExp(`^${OPT_RE} ${SLOT_RE}>div>\\[class\\$="_section"\\]>\\[class\\$="_sectionHeader"\\]:has\\(>h2\\[class\\$="_title"\\]\\)$`)
const gpuHeader = [
  new RegExp(`^${OPT_RE} ${SLOT_RE}>div>header:has\\(>div>div>h2\\)$`),
  new RegExp(`^${OPT_RE} ${SLOT_RE}>div>div>header:has\\(>div>div>h2\\)$`),
]
const remoteHeader = new RegExp(`^${OPT_RE} \\[data-slot="settings\\.remoteConnection\\.content"\\]>section>h2$`)
const paddedSelectors = padded.flatMap((r) => r.selectors)
check('desktop padding 10px applies to the tag-free Models/Agent-presets header and both GPU header paths', padded.length === 1 && padded[0].decl === 'padding-top:10px' && paddedSelectors.length === 3 && paddedSelectors.filter((s) => sectionHeader.test(s)).length === 1 && gpuHeader.every((re) => paddedSelectors.some((s) => re.test(s))) && paddedSelectors.every((s) => sectionHeader.test(s) || gpuHeader.some((re) => re.test(s))), paddedSelectors)
check('desktop margin 10px applies only to Remote connection direct slot > section > h2', margined.length === 1 && margined[0].decl === 'margin-top:10px' && margined[0].selectors.length === 1 && remoteHeader.test(margined[0].selectors[0]), margined[0]?.selectors)
const sectionPath = paddedSelectors.find((s) => sectionHeader.test(s)) || ''
check('Models DIV and Agent presets SECTION both match without a tag constraint', sectionPath.includes('>div>[class$="_section"]>') && !/(?:section|div)\[class\$="_section"/.test(sectionPath), sectionPath)
const otherRules = coreRules.filter((r) => !r.media.some(isDesktop))
check('no 10px title offset exists outside the desktop media block', !otherRules.some((r) => ['padding-top', 'margin-top'].some((k) => decls(r)[k] === '10px')))
const addedScoping = titleAdded.concat(paddedSelectors, margined.flatMap((r) => r.selectors))
check('added scoping contains no private bundle class or broad header rule', addedScoping.every((s) => !/(\.kbth-|\.kb8-|\.kml-|\.kbgpu-)/.test(s)) && paddedSelectors.every((s) => !/^header(?:>|$)/.test(s)))

const hasCoreRule = (selectorPart, declarationPart) => coreRules.some((r) => r.selectors.some((s) => s.includes(selectorPart)) && r.decl.includes(declarationPart))
check('existing .kbth-head compatibility rules remain intact', hasCoreRule('is(.kbsl-head,.kbth-head)', 'gap:0') && hasCoreRule('is(.kbth-head)>*+*', 'margin-top:8px') && hasCoreRule('is(.kbth-head>.kbth-sub)', 'margin-top:6px') && hasCoreRule('is(.kbth-head>.kbth-sub)+*', 'margin-top:20px'))
check('General section h2 / nested card headers receive no new title rule', !addedScoping.some((s) => /\[class\*="_section"\](?:>|\s+)h2/.test(s)))

// Theme frame: served by studio-page.mjs from polish.css.
const polish = compact(readFileSync(join(ROOT, 'packages/kybernos-theme/studio/polish.css'), 'utf8'))
const polishRules = flatten(parseCss(polish))
const isHeaderH1 = (r) => r.selectors.some((s) => s === 'header h1')
const topHeaderH1 = polishRules.filter((r) => r.media.length === 0 && isHeaderH1(r))
const baseH1 = topHeaderH1.map((r) => decls(r)).find((d) => d['font-size'] === '18px')
check('Theme studio base header h1 is 18px/500/1.3 with zero margin', topHeaderH1.length === 1 && baseH1?.['font-weight'] === '500' && baseH1?.['line-height'] === '1.3' && baseH1?.margin === '0', topHeaderH1.map((r) => r.decl))
check('old 24px Theme studio header h1 rule is gone', !polishRules.some((r) => isHeaderH1(r) && decls(r)['font-size'] === '24px'))
const desktopPolish = polishRules.filter((r) => r.media.some(isDesktop))
check('Theme studio 7px offset is a desktop-only padding on the frame header', desktopPolish.length === 1 && desktopPolish[0].selectors.includes('header') && desktopPolish[0].decl === 'padding-top:7px', desktopPolish.map((r) => [r.selectors, r.decl]))
const otherHeaderPadding = polishRules.filter((r) => !r.media.some(isDesktop) && r.selectors.some((s) => /\bheader\b/.test(s)) && 'padding-top' in decls(r))
check('no Theme studio header padding offset exists outside the desktop media block', otherHeaderPadding.length === 0, otherHeaderPadding.map((r) => [r.media, r.selectors, r.decl]))
check('Theme studio narrow sizes and base header gap/margin remain intact', polishRules.some((r) => r.media.some((m) => /max-width:760px/.test(m)) && isHeaderH1(r) && decls(r)['font-size'] === '21px') && polishRules.some((r) => r.media.some((m) => /max-width:550px/.test(m)) && isHeaderH1(r) && decls(r)['font-size'] === '19px') && polishRules.some((r) => r.media.length === 0 && r.selectors.includes('header') && decls(r).gap === '4px' && decls(r)['margin-bottom'] === '12px'))
const page = readFileSync(join(ROOT, 'packages/kybernos-theme/studio-page.mjs'), 'utf8')
const app = readFileSync(join(ROOT, 'packages/kybernos-theme/studio/app.js'), 'utf8')
check('Theme frame serving path still loads polish.css over app header h1', /styles\s*=\s*\[[^\]]*'polish'/.test(page) && app.includes('<div class="wrap"><header>') && app.includes('<h1>'))

if (failed) { console.log(failed + ' failed'); process.exit(1) }
console.log('Settings title static contract: green')

// The polish layer of the chat platform (lot 8): the token stylesheet, the modern icon set with its one switch back, and the frames that follow
// the app's light/dark (documents, the CRM, the Office editors). Run: node packages/kybernos-plugin/test-polish-layer.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SET } from './icons-modern.src.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
let fails = 0
const check = (name, ok, detail) => { console.log((ok ? '✓ ' : '✗ ') + name + (ok || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!ok) fails += 1 }

// ── icons ──
const piece = read('sources/kybernos-plugin-client/03-icons-session-data.js')
const lucide = (() => {
  const a = piece.indexOf('const LUCIDE = {')
  const b = piece.indexOf('\n// Classic drawings')
  // eslint-disable-next-line no-eval
  return (0, eval)('(' + piece.slice(a + 15, b).trim() + ')')
})()
const json = JSON.parse(read('packages/kybernos-plugin/icons-modern.json'))
check('icons-modern.json is what icons-modern.src.mjs gives', JSON.stringify(json.icons) === JSON.stringify(SET))
const missing = Object.keys(lucide).filter((k) => !Array.isArray(SET[k]) || SET[k].length === 0)
const extra = Object.keys(SET).filter((k) => lucide[k] === undefined)
check('every classic icon has a modern drawing', missing.length === 0, missing)
check('the modern set draws no name the client does not know', extra.length === 0, extra)
const badPath = []
for (const [k, list] of Object.entries(SET)) {
  for (const d of list) {
    const p = d.charCodeAt(0) === 126 ? d.slice(1) : d
    if (!/^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/.test(p) || !/^[Mm]/.test(p)) badPath.push(k)
    // absolute coordinates stay on the 24 grid (relative ones are deltas: only the M is checked)
    const m = /^M(-?[\d.]+)[ ,](-?[\d.]+)/.exec(p)
    if (m !== null && (+m[1] < 0 || +m[1] > 24 || +m[2] < 0 || +m[2] > 24)) badPath.push(k + ' (off grid)')
  }
}
check('every path is a plain SVG path on the 24 grid', badPath.length === 0, badPath)
check('the classic drawings are kept (KB_ICONS_CLASSIC) and the theme page still shows them', /const KB_ICONS_CLASSIC = Object\.assign\(\{\}, LUCIDE\)/.test(piece) && /KB_ICONS_CLASSIC\[name\]/.test(piece))
const rows = read('sources/kybernos-plugin-client/07-row-dots.js')
check('one switch back: localStorage kybernos.icons = classic skips the modern set', /localStorage\.getItem\('kybernos\.icons'\) !== 'classic'/.test(rows) && /Object\.assign\(LUCIDE, JSON\.parse\(t\)\.icons\)/.test(rows))
check('the stroke is optical only with the modern set (classic keeps 2 / 1.75)', /kbIconsModern \? \(size <= 14 \? 1\.75 : \(size > 16 \? 1\.5 : 1\.6\)\) : \(own \? 1\.75 : 2\)/.test(piece))

// ── host routes ──
const index = read('packages/kybernos-plugin/index.js')
check('the host serves polish.css and icons-modern.json from the technique map', /'\/kybernos-technique\/polish\.css': \['polish\.css', 'text\/css/.test(index) && /'\/kybernos-technique\/icons-modern\.json': \['icons-modern\.json', 'application\/json/.test(index))
const css = read('packages/kybernos-plugin/polish.css')
for (const t of ['--kb-r-row', '--kb-r-pop', '--kb-s-4', '--kb-fs-md', '--kb-elev-3', '--kb-border-subtle', '--kb-ease']) check('polish.css defines ' + t, css.includes(t + ':'))
check('polish.css has its dark elevations', /body\[data-ds-dark-theme\]\{[^}]*--kb-elev-3:/.test(css))
check('the mini-app windows moved to polish.css are no longer in client.js', css.includes('.kbma-popup{') && !read('packages/kybernos-plugin/client.js').includes("'.kbma-popup{"))
check('the composer input gets a visible focus-visible ring (C15-GUI-7)', /\[class\*="composerStack"\] \[class\*="_input"\]:focus-visible\{outline:2px solid var\(--dsw-alias-state-business-primary,#4176e6\);outline-offset:2px;border-radius:8px\}/.test(read('sources/kybernos-plugin-client/13-team-skills.js')))

// ── frames follow the theme ──
const src = piece.slice(piece.indexOf('const kbThemeNow = '), piece.indexOf('const Icon = '))
const make = (dark) => {
  const document = { body: { hasAttribute: (a) => a === 'data-ds-dark-theme' && dark } }
  // eslint-disable-next-line no-new-func
  return new Function('document', 'kbLocaleTag', src + '\nreturn kbThemeDoc')(document, () => 'fr-FR')
}
const dk = make(true)
const lt = make(false)
check('a doc with a doctype gets the theme script right after it', /^<!doctype html><script>.*s\("dark"\)/.test(dk('<!doctype html><html><head></head><body>x</body></html>')))
check('the frame is told the language of the app', dk('<p>').includes('"data-kb-lang","fr"'))
check('a doc with a <head> (no doctype) gets it inside the head', /^<html><head lang="x"><script>.*s\("light"\)/.test(lt('<html><head lang="x"></head><body></body></html>')))
check('a <header> is never taken for the head', lt('<header>a</header>').startsWith('<script>'))
check('the script answers only its parent and a kb-theme message', /e\.source===parent&&m&&m\.type==="kb-theme"/.test(dk('')))
const r15 = read('sources/kybernos-plugin-client/15-deliverables-renderers.js')
check('the Markdown viewer, its live card and HTML creations go through kbThemeDoc', (r15.match(/kbThemeDoc\(/g) || []).length >= 4)
check('the document stylesheet has a dark variant', /\[data-kb-theme=dark\] body\{background:transparent;color:#e7e5df\}/.test(r15))
check('the pinned app frame (the CRM) is themed', /kbThemeDoc\(localHtml\)\), \[localHtml, lang\]\)[\s\S]*srcDoc: frameDoc,/.test(read('sources/kybernos-plugin-client/13-team-skills.js')))
check('every frame is told on load and on change', /document\.addEventListener\('load', onLoad, true\)/.test(rows) && /attributeFilter: \['data-ds-dark-theme'\]/.test(rows) && /type: 'kb-theme'/.test(rows))
const crm = read('packages/kybernos-plugin/apps/crm/index.html')
check('the CRM starts from data-kb-theme and follows kb-theme messages', /getAttribute\('data-kb-theme'\)/.test(crm) && /m\.type === 'kb-theme'/.test(crm))
const env = read('packages/kybernos-office/editor-src/envelope.js')
check('the Office editors take ?theme= and kb-theme messages', /setTheme\(q\.get\('theme'\)\)/.test(env) && /e\.data\.type === 'kb-theme'/.test(env))
for (const f of ['md.css', 'text.css']) check('Office ' + f + ' has dark rules', /:root\[data-kb-theme="dark"\] #app/.test(read('packages/kybernos-office/editor-src/' + f)))
check('the Office frame address carries the theme', read('packages/kybernos-office/client.js').includes("document.body.hasAttribute('data-ds-dark-theme') ? '&theme=dark' : ''"))

console.log(fails === 0 ? '\nall green' : '\n' + fails + ' red')
process.exit(fails === 0 ? 0 : 1)

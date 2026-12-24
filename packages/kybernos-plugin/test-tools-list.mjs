// Settings › Tools, list view (owner's capture, 2026-12-23): the switches were cut off on the right and « No known package » ran over the next column.
// The table must fit its card at every width (no fixed minimum columns, no sideways scroll), with its headings written the same way.
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
let red = 0
const check = (name, ok) => { if (!ok) red += 1; console.log((ok ? '  ✓ ' : '  ✗ ') + name) }
const rule = (/^\.kbt2-lhead,\.kbt2-lrow\{[^\n]*/m.exec(src) || [''])[0]
const cols = (/grid-template-columns:([^;]*)/.exec(rule) || ['', ''])[1]
check('the columns shrink with the card: no column keeps a minimum width of its own', cols !== '' && [...cols.matchAll(/minmax\((\d+)/g)].every((m) => m[1] === '0'))
check('the list never scrolls sideways', !/^\.kbt2-liste\{[^\n]*overflow-x:auto/m.test(src) && /^\.kbt2-liste\{[^\n]*container-type:inline-size/m.test(src))
const from = src.indexOf("className: 'kbt2-lhead'")
check('the headings are written the same way, none in capitals', from > 0 && !src.slice(from, from + 420).includes('toUpperCase'))
check('no developer words left: preset, tools context, known package', !/Apply the recommended preset|of the tools context|label: kbe\('No known package'\)/.test(src))
if (red > 0) process.exit(1)
console.log('OK')

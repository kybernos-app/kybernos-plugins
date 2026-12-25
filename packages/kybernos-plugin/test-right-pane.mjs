// The pure part of the right pane: which views leave the Start page, and the message made from the notes put on a page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../sources/kybernos-plugin-client/25c-right-pane.js', import.meta.url), 'utf8')
const block = src.slice(src.indexOf('// <right-pane:begin>'), src.indexOf('// <right-pane:end>'))
const { made, hide, message } = new Function(block + '\nreturn { made: kbRpIsMade, hide: kbRpHideCss, message: kbRpMessage }')()

assert.equal(made({ kind: '@dsh-local/view-1:trading-lab', providerId: 'x' }), true, 'a view made with « Create a plugin »')
assert.equal(made({ kind: 'leads', providerId: '@dsh-local/view-2' }), true, 'known by its provider')
for (const kind of ['browser', 'files', 'terminal', 'kybernos-summary', 'team-chat']) assert.equal(made({ kind, providerId: '@deepseek-ai/x' }), false, kind)
assert.equal(made(null), false)
assert.equal(hide([]), '')
assert.match(hide(['@dsh-local/v:x']), /^\[data-sidebar-right-guide\]>div:has\(\[data-sidebar-right-guide-entry="@dsh-local\/v:x"\]\)\{display:none!important\}$/)
assert.doesNotMatch(hide(['a"]{}b']), /a"\]/, 'a kind cannot close the selector')

const at = { x: 17, y: 18, w: 764, h: 724 }
const text = message('http://127.0.0.1:4557/', [{ ...at, text: ' Green button ', on: { path: 'p > button', text: 'Buy' } }, { ...at, x: 80, text: 'Shorter title', on: null }], (en) => en)
assert.equal(text, 'Changes to make on http://127.0.0.1:4557/\n\n1. Green button\n   (`p > button` « Buy », 17 % from the left, 18 % from the top of the visible page (764 × 724 px))\n2. Shorter title\n   (80 % from the left, 18 % from the top of the visible page (764 × 724 px))')
console.log('right pane: made views, hiding, message: ok')

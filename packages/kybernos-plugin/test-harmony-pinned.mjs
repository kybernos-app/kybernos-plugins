// The pinned CRM owns its heading but uses the host's existing Kaby control.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const css = read('./pinned-apps.css')
const block = css.split('/* harmony-pinned:start */')[1]?.split('/* harmony-pinned:end */')[0] || ''
const [base, mobile = ''] = block.split(/@media\s*\(max-width:\s*700px\)/)

test('CRM title and actions stay scoped to the built-in stand, not other pins', () => {
  for (const [, selector] of block.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    assert.match(selector.trim(), /^\.kb-pin-canvas:has\(\.kb-pin-stand\) [^,]+$/)
  }
  assert.doesNotMatch(block, /position:|outline:|box-shadow:|#[0-9a-f]{3,8}\b|\.kb-pin-menu/i)
  assert.match(base, /\.kb-pin-topbar-title\{font-size:22px;font-weight:500/)
  assert.match(base, /@media\s*\(min-width:701px\)[\s\S]*\.kb-pin-topbar\{min-height:56px/)
  assert.match(base, /\.kb-ask\{height:36px;[^}]*font-weight:400/)
  assert.match(mobile, /\.kb-pin-topbar-title\{font-size:17px;font-weight:500/)
  assert.match(mobile, /\.kb-ask\{width:44px;height:44px/)
  assert.doesNotMatch(mobile, /\.kb-pin-topbar\s*\{|\.kb-pin-stand\s*\{/)
  assert.match(css, /\.kb-pin-topbar\{position:fixed;[^}]*var\(--kb-sat/)
})

test('the existing accessible Ask Kaby button remains the only host trigger', () => {
  const host = read('../../sources/kybernos-plugin-client/13-team-skills.js')
  const bar = host.split("className: 'kb-pin-canvas'")[1].split("className: 'kb-pin-more'")[0]
  assert.equal((bar.match(/h\(KbKabyMode, /g) || []).length, 1)
  assert.match(bar, /target: frameRef/)
  assert.match(read('./launcher/comments.js'), /'data-kb': hook, 'aria-pressed': on, 'aria-label': label/)
})

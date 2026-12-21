// Exercise the shipped observer with synthetic DOM records, not a copy of its logic.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../packages/kybernos-plugin/client.js', import.meta.url), 'utf8')
const start = source.indexOf('let kbGoalBadgeObserver =')
const end = source.indexOf('let kbActionsSurvolLigne', start)
assert.ok(start >= 0 && end > start)
let scans = 0, visits = 0, callback, options
function element(tag, textContent, children = []) {
  const attrs = new Map()
  return {
    nodeType: 1, children, textContent, isConnected: true,
    matches: selector => selector.split(',').some(name => name.trim() === tag),
    getAttribute(key) { visits++; return attrs.get(key) },
    setAttribute(key, value) { attrs.set(key, value) },
    querySelectorAll(selector) {
      return children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)])
    },
  }
}
const first = element('span', 'Inactive Goal')
const target = element('div', 'stream')
const body = element('body', '', [first, target, ...Array.from({ length: 998 }, () => element('span', 'Paused'))])
const document = { body, querySelectorAll(selector) { scans++; return body.querySelectorAll(selector) } }
class MutationObserver {
  constructor(fn) { assert.equal(callback, undefined); callback = fn }
  observe(root, config) { assert.equal(root, body); options = config }
}
runInNewContext(source.slice(start, end) + '\nkbActiverGoalBadge(); kbActiverGoalBadge()', {
  document, MutationObserver, kbe: text => `translated:${text}`,
})
const expected = 'translated:Goal achieved'
assert.equal(first.textContent, expected)
assert.ok(options.childList && options.subtree)
assert.equal(scans, 1)
scans = visits = 0
const change = (target, ...addedNodes) => ({ type: 'childList', target, addedNodes })
for (let i = 0; i < 100; i++) callback([change(target, { nodeType: 3 })])
console.log(`100 chat batches, 1000 elements: ${scans} document scans, ${visits} marker reads`)
assert.equal(scans, 0)
assert.ok(visits <= 100)
const direct = element('div', ' Inactive Goal ')
const nested = element('span', 'Inactive Goal')
const parent = element('div', 'Inactive Goal', [nested])
const detached = element('span', 'Inactive Goal')
detached.isConnected = false
callback([change(body, direct, element('section', '', [parent]), detached)])
assert.equal(direct.textContent, expected)
assert.equal(nested.textContent, expected)
assert.equal(parent.textContent, 'Inactive Goal')
assert.equal(detached.textContent, 'Inactive Goal')
parent.children.length = 0
callback([change(parent)])
assert.equal(parent.textContent, expected)
assert.ok(options.characterData)
target.textContent = 'Inactive Goal'
callback([{ type: 'characterData', target: { parentElement: target }, addedNodes: [] }])
assert.equal(target.textContent, expected)
target.textContent = 'Inactive Goal'
callback([change(target)])
assert.equal(target.textContent, 'Inactive Goal', 'an already marked node is not processed twice')
assert.equal(scans, 0)

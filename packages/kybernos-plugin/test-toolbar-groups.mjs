// The unified toolbar with several groups of filters (KbToolbar, `facets.groups`), and that a page without them draws and saves exactly what it did.
// It extracts the component from client.js (a browser bundle with no exports) and draws it with a stand-in for React: no DOM is needed to read the menu and press its buttons.
// Usage: node packages/kybernos-plugin/test-toolbar-groups.mjs   (exit 0 = everything passes)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const from = src.indexOf('const KbToolbar = (props) => {')
const to = src.indexOf('// ── Page header template', from)
assert.ok(from > 0 && to > from, 'KbToolbar is in client.js')
const h = (type, props, ...kids) => ({ type, props: props ?? {}, kids: kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false) })
// Every state starts closed but the menu, the first one the component asks for.
let asked = 0
const React = { useState: (v) => [asked++ === 0 ? 'main' : v, () => {}], useRef: (v) => ({ current: v }), useEffect: () => {} }
const KbToolbar = new Function('h', 'React', 'kbt', 'Icon', 'kbNarrowPhone', src.slice(from, to) + '\nreturn KbToolbar')(h, React, (k) => k, () => null, () => false)

const all = (node, test, out = []) => { if (typeof node === 'object') { if (test(node)) out.push(node); for (const k of node.kids) all(k, test, out) } return out }
const cls = (name) => (n) => String(n.props.className ?? '').split(' ').includes(name)
const words = (n) => (typeof n === 'string' ? n : n.kids.map(words).join(' ').trim())
const draw = (state, facets, extra) => {
  asked = 0
  const patches = []
  const tree = KbToolbar({ state, facets, sortOptions: [{ id: 'name', label: 'Name' }], onUpdate: (p) => patches.push(p), ...extra })
  const items = all(tree, cls('kb6-tb-popitem'))
  return {
    patches,
    headings: all(tree, cls('kb6-tb-facetlabel')).map(words),
    on: items.filter(cls('on')).map(words),
    dot: all(tree, cls('kb6-tb-dot')).length === 1,
    scrolls: all(tree, cls('groups')).length === 1,
    press: (label) => items.find((n) => words(n).startsWith(label)).props.onClick(),
    reset: () => all(tree, cls('kb6-tb-reset')).map((n) => n.props.onClick()).length,
  }
}
const GROUPS = { groups: [
  { id: 'category', label: 'Category', options: [{ id: 'mugs', label: 'Mugs', count: 4 }, { id: 'tees', label: 'Tees', count: 2 }] },
  { id: 'stock', label: 'Stock', options: [{ id: 'low', label: 'Low', count: 1 }] },
  { id: 'brand', label: 'Brand', options: [] },
] }

// several groups
let bar = draw({ sort: 'x' }, GROUPS)
assert.deepEqual(bar.headings, ['Category', 'Stock'], 'one heading a group; an empty one is not shown')
assert.deepEqual([bar.dot, bar.reset(), bar.scrolls], [false, 0, true])
bar.press('Mugs')
assert.deepEqual(bar.patches, [{ groups: { category: ['mugs'] } }])

bar = draw({ sort: 'x', groups: { category: ['mugs'], stock: ['low'] } }, GROUPS)
assert.deepEqual(bar.on, ['Mugs 4', 'Low 1'])
assert.equal(bar.dot, true)
bar.press('Tees'); bar.press('Low'); bar.reset()
assert.deepEqual(bar.patches, [
  { groups: { category: ['mugs', 'tees'], stock: ['low'] } },
  { groups: { category: ['mugs'] } },
  { types: [], period: 'all', groups: {} },
])

// what is picked and no longer offered can still be taken off
bar = draw({ sort: 'x', groups: { brand: ['acme'] } }, GROUPS)
assert.deepEqual([bar.headings.at(-1), bar.on, bar.dot], ['Brand', ['acme 0'], true])
bar.press('acme')
assert.deepEqual(bar.patches, [{ groups: {} }])

// a page with the one facet it always had
bar = draw({ sort: 'x', types: ['a'] }, { type: { options: [{ id: 'a', label: 'A', count: 1 }] }, period: true })
assert.deepEqual([bar.headings, bar.on, bar.dot, bar.scrolls], [['tb.type', 'tb.modified'], ['A 1'], true, false])
bar.press('A'); bar.reset()
assert.deepEqual(bar.patches, [{ types: [] }, { types: [], period: 'all' }], 'it saves what it did')
console.log('ALL PASS')

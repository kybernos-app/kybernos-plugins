// Exercise the catalogue opt-in independently of the legacy toolbar.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('const KbBarPresets ='), source.indexOf('// ── Page header template'))
const h = (type, props, ...children) => ({ type, ...props, children: children.flat().filter(Boolean) })
const React = { useState: v => [typeof v === 'function' ? v() : v, () => {}], useRef: () => ({}), useEffect: fn => fn() }
const localStorage = { getItem: key => key === 'kybernos.bar.v2.teams.views' ? JSON.stringify({ start: 'Compact', items: [{ name: 'Compact', value: { viewMode: 'list', dir: 'desc', sort: 'name', query: 'stale' } }] }) : null }
const draw = new Function('h', 'React', 'localStorage', 'Icon', 'kbt', 'kbNarrowPhone', 'kbe', code + '\nreturn KbToolbar')(h, React, localStorage, () => null, key => key, () => false, (en) => en)
const patches = []
const props = { page: true, state: { sort: 'name', dir: 'asc' }, onUpdate: p => patches.push(p), sortOptions: [{ id: 'name', label: 'Name' }] }
assert.equal(draw(props)['data-bar'], undefined)
for (const barScope of ['teams', 'apps.discover', 'automations', 'skills.yours']) {
  // A fragment laid in the header row: the count, the tools with the page's action last, then the line of the search and the order.
  const [count, top, line] = draw({ ...props, barScope, total: 5, shown: 2, trailing: 'Add' }).children
  assert.equal(count.children.join(''), '2 of 5')
  assert.equal(top['data-bar'], barScope)
  assert.equal(top.children[0].role, 'group')
  assert.deepEqual(top.children.slice(1, 3).map((c) => c['data-kb']), ['view-settings', 'filter-control'])
  assert.deepEqual(top.children.at(-1).children, ['Add'])
  assert.equal(line.children[0].children.at(-1).type, 'search')
  const order = line.children[1]
  assert.equal(order.children[0]['data-kb'], 'order-control')
  order.children[1].onClick()
  assert.deepEqual(patches.pop(), { dir: 'desc' })
  const preset = top.children[1].children[1].children[0]
  preset.type(preset)
  if (barScope === 'teams') assert.deepEqual(patches.pop(), { viewMode: 'list', sort: 'name', dir: 'desc', types: [], query: '', fav: false })
  assert.equal(patches.length, 0)
}

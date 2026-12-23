// Exercise the catalogue opt-in independently of the legacy toolbar.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('const KbBarPresets ='), source.indexOf('// ── Page header template'))
const h = (type, props, ...children) => ({ type, ...props, children: children.flat().filter(Boolean) })
const React = { useState: v => [typeof v === 'function' ? v() : v, () => {}], useRef: () => ({}), useEffect: fn => fn() }
const localStorage = { getItem: key => key === 'kybernos.bar.v2.teams.views' ? JSON.stringify({ start: 'Compact', items: [{ name: 'Compact', value: { viewMode: 'list', dir: 'desc', sort: 'name', query: 'stale' } }] }) : null }
const draw = new Function('h', 'React', 'localStorage', 'Icon', 'kbt', 'kbNarrowPhone', code + '\nreturn KbToolbar')(h, React, localStorage, () => null, key => key, () => false)
const patches = []
const props = { page: true, state: { sort: 'name', dir: 'asc' }, onUpdate: p => patches.push(p), sortOptions: [{ id: 'name', label: 'Name' }] }
assert.equal(draw(props)['data-bar'], undefined)
for (const barScope of ['teams', 'apps.discover', 'automations', 'skills.yours']) {
  const tree = draw({ ...props, barScope })
  const tools = tree.children[0].children[0].children
  assert.equal(tools[0].children[0].role, 'group')
  assert.equal(tools[1]['data-kb'], 'filter-control')
  assert.equal(tools[2].children[0]['data-kb'], 'order-control')
  assert.equal(tools[3].children.at(-1).type, 'search')
  tools[2].children[1].onClick()
  assert.deepEqual(patches.pop(), { dir: 'desc' })
  const preset = tools[0].children[1].children[1].children[0]
  preset.type(preset)
  if (barScope === 'teams') assert.deepEqual(patches.pop(), { viewMode: 'list', sort: 'name', dir: 'desc', types: [], query: '', fav: false })
  assert.equal(patches.length, 0)
}

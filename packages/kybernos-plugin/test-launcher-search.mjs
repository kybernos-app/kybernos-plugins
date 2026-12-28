import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The top search of the Applications catalogue (main menu), without a browser.
// The web route for layout.mjs serves the same host module under a shorter name.
const source = readFileSync(new URL('./launcher/home.js', import.meta.url), 'utf8')
const { findApps, searchView } = await import('data:text/javascript;base64,' + Buffer.from(source.replace('./layout.mjs', new URL('./launcher-layout.mjs', import.meta.url).href)).toString('base64'))

let opened = 0
const apps = [
  { id: 'core:4', name: 'CRM', open: () => { opened += 1 } },
  { id: 'core:7', name: 'Marketing', open: () => { opened += 1 } },
  { id: 'tile:products', name: 'Produits', label: 'Installer', open: () => { opened += 1 } },
  { id: 'tile:orders', name: 'Commandes', open: () => { opened += 1 } },
  { id: 'tile:contacts', name: 'Contacts', open: () => { opened += 1 } },
  { id: 'demo:expenses', name: 'Dépenses', label: 'Maquette', demo: true, open: () => { opened += 1 } },
  { id: 'pin:products', name: 'My site', extra: true, url: 'https://private.example', open: () => { opened += 1 } },
]
const before = JSON.stringify(apps)
const ids = (query) => findApps(apps, query).map((a) => a.id)

assert.equal(findApps(apps, '  '), apps)
for (const [query, id] of [
  ['Relancer clients', 'core:4'],
  ['acquisition', 'core:7'],
  ["l'acquisition", 'core:7'],
  ['l’acquisition', 'core:7'],
  ['stock', 'tile:products'],
  ['PRIX installer', 'tile:products'],
  ['commandes expédier', 'tile:orders'],
  ['CONTACTS fournisseurs', 'tile:contacts'],
  ['depenses', 'demo:expenses'],
  ['reçus', 'demo:expenses'],
  ['My site', 'pin:products'],
]) assert.deepEqual(ids(query), [id], query)
assert.deepEqual(ids('private'), [], 'a pinned URL is never indexed')
assert.deepEqual(ids('unknown'), [])
assert.deepEqual(ids('?!'), [], 'punctuation alone is not an empty search')
assert.equal(JSON.stringify(apps), before, 'searching never changes the catalogue or its order')

const React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false) }) }
const text = (node) => (typeof node === 'string' ? node : (node === null || node === undefined ? '' : node.children.map(text).join(' ')))
const walk = (node, fn) => { if (node === null || typeof node !== 'object') return; fn(node); for (const c of node.children || []) walk(c, fn) }
let q = 'orders'
const changes = []
const view = (kbe = (_, fr) => fr) => searchView({ React, kbe }, apps, q, (v) => { changes.push(v); q = v })
let { field, results } = view()
assert.equal(opened, 0)
assert.equal(field.props.role, 'search')
assert.equal(field.children[1].props['data-kb'], 'apps-search')
assert.equal(field.children[2].props['data-kb'], 'apps-search-clear')
assert.equal(field.children[1].props['aria-controls'], 'kh-search-results')
assert.equal(results.props.id, 'kh-search-results')
assert.equal(results.props['data-empty'], 'false')
assert.match(text(results.children[0]), /1 application/)
const rows = []
walk(results, (n) => { if (n.type === 'button') rows.push(n) })
assert.equal(rows.length, 1)
assert.equal(rows[0].props['data-kh-app'], 'tile:orders')
assert.match(text(rows[0]), /Ouvrir/)
rows[0].props.onClick()
assert.equal(opened, 1)
assert.equal(q, 'orders', 'opening a result leaves the search query alone')

// Clearing with the X puts the focus back in the field and restores the whole catalogue.
let focused = 0
const fakeInput = { focus: () => { focused += 1 } }
field.children[2].props.onClick({ currentTarget: { parentElement: { querySelector: (sel) => sel === 'input[type="search"]' ? fakeInput : null } } })
assert.equal(q, '')
assert.equal(focused, 1)
assert.equal(changes.at(-1), '')
assert.equal(view().results, null, 'an empty query shows the page, not a results list')

// Escape clears a query and stays inside the field; it does not close the surrounding screen.
q = 'stock'
let prevented = 0
let stopped = 0
field = view().field
field.children[1].props.onKeyDown({ key: 'Escape', currentTarget: { focus: () => { focused += 1 } }, preventDefault: () => { prevented += 1 }, stopPropagation: () => { stopped += 1 } })
assert.equal(q, '')
assert.equal(prevented, 1)
assert.equal(stopped, 1)
assert.equal(focused, 2)
const emptyEscape = view().field.children[1].props.onKeyDown({ key: 'Escape', currentTarget: { focus: () => { focused += 1 } }, preventDefault: () => { prevented += 1 }, stopPropagation: () => { stopped += 1 } })
assert.equal(emptyEscape, undefined)
assert.equal(prevented, 1, 'Escape with no query is left to the page')
assert.equal(stopped, 1)

// A query with no hit says so in the active language and shows no row.
q = 'zzzz'
;({ field, results } = view())
assert.equal(results.props['data-empty'], 'true')
assert.match(text(results.children[0]), /Aucun résultat/)
{
  const none = []
  walk(results, (n) => { if (n.type === 'button') none.push(n) })
  assert.equal(none.length, 0)
}
;({ field, results } = view((en) => en))
assert.match(text(results.children[0]), /No match/)
assert.equal(field.children[1].props['aria-label'], 'Search by name or task')
assert.equal(field.children[2].props['aria-label'], 'Clear search')

// Whitespace only: the results list is gone, but the field still offers its clear control.
q = '   '
;({ field, results } = view())
assert.equal(results, null)
assert.equal(field.children[2].props['data-kb'], 'apps-search-clear')

// Accent-folded French and English both work through the same field.
q = 'depenses'
;({ field, results } = view())
assert.match(text(results), /Dépenses/)
q = 'receipts'
;({ field, results } = view((en, fr) => en))
assert.match(text(results), /Dépenses/)
assert.equal(results.props['data-empty'], 'false')

console.log('OK: launcher search, purposes, mock-ups, pins, Escape, clear/focus, empty states, accents and EN/FR')

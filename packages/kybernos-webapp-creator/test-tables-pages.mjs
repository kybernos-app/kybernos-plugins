// test-tables-pages.mjs — the page for clients of the tables template: what a recipe may hold, what it may read and fill, what one visitor's request becomes, and its markup.
// The whole path over http, with a real space, is scripts/check-publish.mjs. No network.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { ASSETS } from './templates/tables/lib/assets.mjs'
import { COLORS, LANGS, clientPage } from './templates/tables/lib/client-page.mjs'
import { fieldsOf, modelOf, recipeOf, requestOf } from './templates/tables/lib/client-recipe.mjs'

let count = 0
const ok = (label, fn) => { fn(); count++; console.log('ok  ', label) }
const F = (key, type, more = {}) => ({ key, type, label: key.toUpperCase(), required: false, protection: 'normal', ...more })
const objects = [
  { key: 'quote', label: 'Quotes', fields: [F('client', 'text', { required: true }), F('mail', 'email', { protection: 'personal' }), F('stage', 'choice', { options: [{ key: 'new', label: 'New' }, { key: 'won', label: 'Won' }] }), F('what', 'longtext'), F('total', 'money', { currency: 'EUR' }), F('iban', 'text', { protection: 'secret' }), F('n', 'number'), F('ok', 'checkbox')] },
  { key: 'goods', label: 'Goods', fields: [F('name', 'text'), F('price', 'money', { currency: 'EUR' }), F('photo', 'attachment'), F('owner', 'text', { protection: 'personal' })] },
]
const raw = { id: 'pabc123', object: 'quote', name: 'Ask', shop: 'Alma', intro: 'Hello', lang: 'en', color: 'navy', fields: ['client', 'mail', 'n', 'ok'], labels: { mail: 'Your e-mail', nope: 'x' }, set: { stage: 'new' }, into: 'what', total: 'total', items: { object: 'goods', title: 'name', amount: 'price', picture: 'photo' }, extra: '<script>' }
const recipe = recipeOf(raw)
const rows = [{ id: 'A1', values: { name: 'Mug', price: 18.5, photo: [] } }, { id: 'B2', values: { name: 'Bowl', price: null } }, { id: 'C3', values: { name: '' } }]
const model = modelOf(recipe, fieldsOf(recipe, objects), rows, () => null)

ok('every file of public/ is served, and nothing else', () => {
  const files = readdirSync(new URL('./templates/tables/public/', import.meta.url), { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name).sort()
  assert.deepEqual(Object.values(ASSETS).map(([f]) => f.split('/').pop()).sort(), files)
})
ok('a recipe keeps its known keys, in one order; anything odd is no recipe', () => {
  assert.equal(recipe.extra, undefined)
  assert.deepEqual(recipe.labels, { mail: 'Your e-mail' })
  assert.equal(JSON.stringify(recipeOf(Object.fromEntries(Object.entries(raw).reverse()))), JSON.stringify(recipe))
  assert.equal(JSON.stringify(recipeOf(JSON.parse(JSON.stringify(recipe)))), JSON.stringify(recipe))
  for (const bad of [null, [], {}, { ...raw, id: '../x' }, { ...raw, object: 'a b' }, { ...raw, shop: ' ' }, { ...raw, fields: [] }, { ...raw, fields: ['client', 'client'] }, { ...raw, set: { stage: '<x>' } }, { ...raw, set: { client: 'x' } }, { ...raw, into: 'client' }, { ...raw, into: undefined }, { ...raw, items: { object: 'quote', title: 'client' } }]) assert.equal(recipeOf(bad), null, JSON.stringify(bad))
})
ok('it reads and fills what the tables have: never a guarded field, and no personal one on show', () => {
  const no = (over) => assert.equal(fieldsOf(recipeOf({ ...raw, ...over }), objects), null, JSON.stringify(over))
  no({ fields: ['client', 'iban'] })
  no({ fields: ['client', 'gone'] })
  no({ object: 'gone' })
  no({ set: { stage: 'lost' } })
  no({ set: { ok: 'new' }, fields: ['client'] })
  no({ total: 'stage', set: {} })
  no({ items: { object: 'goods', title: 'owner' } })
  no({ items: { object: 'goods', title: 'name', amount: 'photo' } })
  assert.equal(fieldsOf(recipe, [{ ...objects[0], archived: { by: 'person' } }, objects[1]]), null)
})
ok('a request becomes one row: the fields asked, the step set, the estimate from the table', () => {
  const r = requestOf(recipe, model, { 'f.client': ' Zoe ', 'f.mail': 'z@example.com', 'f.n': '2,5', 'f.ok': 'on', 'q.A1': '2', 'q.B2': '1', 'q.ZZ': '9', 'f.stage': 'won', 'f.total': '1', stage: 'won', id: 'A1' })
  assert.deepEqual(r.row, { stage: 'new', client: 'Zoe', mail: 'z@example.com', n: 2.5, ok: true, what: '2 × Mug (€18.50), 1 × Bowl', total: 37 })
  assert.equal(r.error, undefined)
})
ok('what is missing or wrong is one sentence, and nothing is to be written', () => {
  const said = (form) => { const r = requestOf(recipe, model, form); assert.equal(r.row, undefined); return r.error }
  assert.equal(said({ 'q.A1': '1' }), 'Missing: CLIENT.')
  assert.equal(said({ 'f.client': 'Z' }), 'Choose at least one item.')
  assert.equal(said({ 'f.client': 'Z', 'f.n': 'x', 'q.A1': '1' }), 'Please check: N.')
  for (const q of ['-1', '1.5', '1e9', 'x']) assert.equal(said({ 'f.client': 'Z', 'q.A1': q }), 'Please check: Mug.')
  assert.equal(requestOf(recipe, model, { 'f.client': 'Z', 'q.A1': '3' }).quantities.A1, 3)
})
ok('the page: what people type is text, there is no inline script or style, and it keeps what was typed', () => {
  const x = '"><img src=x onerror=alert(1)>'
  const html = clientPage({ ...model, name: x, intro: x }, { action: '/p/a/pabc123', csrf: 'T', values: { client: x }, quantities: { A1: 2 }, error: x, privacy: '/privacy' })
  assert.doesNotMatch(html, /<img src=x|<script|style=/)
  assert.match(html, /data-price="18.5"/)
  assert.match(html, /value="2"/)
  assert.match(html, /<output>€37<\/output>/)
  assert.match(html, /name="_csrf" value="T"/)
  assert.doesNotMatch(clientPage(model), /href=/, 'the preview links nowhere')
  for (const lang of LANGS) for (const color of COLORS) assert.match(clientPage({ ...model, lang, color }), new RegExp('data-color="' + color + '" lang="' + lang))
})
console.log('\n' + count + ' checks passed')

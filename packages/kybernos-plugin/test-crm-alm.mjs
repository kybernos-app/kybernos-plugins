import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('./apps/crm/index.html', import.meta.url), 'utf8')
const source = html.slice(html.indexOf('  const word ='), html.indexOf('  function listHead('))
const load = new Function('ui', 'FR', source + 'return {distribution, listState, setListFilter}')

test('CRM distribution uses filtered rows, never invented history or labels from data', () => {
  const ui = { page: 'contacts' }
  const { distribution, listState, setListFilter } = load(ui, true)
  const rows = ['Lead', 'Customer', '<unknown>'].map(stage => ({ stage }))
  const chart = () => distribution(rows, ['Lead','Customer'], 'Customer')
  assert.match(chart(), /33%<\/b>clients/)
  assert.doesNotMatch(chart(), /<unknown>/)
  listState().folded = true
  listState().offset = 2
  setListFilter('Qualified')
  assert.equal(ui.contactFilter, 'Qualified')
  assert.equal(listState().offset, 0)
  assert.doesNotMatch(chart(), /conic-gradient/)
  ui.page = 'deals'
  assert.equal(listState().folded, false)
  setListFilter('Won')
  assert.equal(listState().filter, 'Won')
  assert.match(distribution([{stage:'Won'}], ['Lead','Won'], 'Won'), /100%<\/b>gagnées/)
  ui.page = 'companies'
  setListFilter('Industry A')
  assert.equal(ui.companyFilter, 'Industry A')
  assert.equal(ui.contactFilter, 'Qualified')
})

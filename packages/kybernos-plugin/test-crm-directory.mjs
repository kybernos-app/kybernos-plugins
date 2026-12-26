import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fromBase, pushToBase } from './crm-base-link.mjs'

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const html = source('./apps/crm/index.html')
test('the isolated CRM embeds the exact shared identity formatter', () => {
  const renderer = source('../kybernos-db/screens/display.js').match(/function docIdentity\([\s\S]*?\n}/)[0]
  assert.ok(html.includes(renderer))
  new Function(html.split('<script>')[1].split('</script>')[0])
})

test('a person can change or clear a company without rewriting unrelated fields', () => {
  const records = [
    { id: 'a', values: { name: 'A', kind: 'company', crm_ref: 'org' } },
    { id: 'b', values: { name: 'B', kind: 'person', company: 'a', crm_ref: 'person' } },
    { id: 'c', values: { name: 'C', kind: 'person', company: 'b' } }
  ]
  const { companies, contacts } = fromBase(records)
  assert.equal(companies[0].id, 'org')
  assert.deepEqual(contacts.map(c => c.companyId), ['', 'org'])
  const writes = []
  const door = { list: () => ({ ok: true, records }), update: (id, patch) => { writes.push([id, patch]); return { ok: true } } }
  const link = (before, companyId) => pushToBase(door, [{ kind: 'contact', entityId: before.id, before, after: { ...before, companyId } }])
  link(contacts[1], '')
  link(contacts[0], 'org')
  for (const id of ['person', 'missing']) assert.throws(() => link(contacts[0], id), /base_refused/)
  assert.deepEqual(writes, [['b', { company: null }], ['c', { company: 'a' }]])
})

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

test('a sheet is changed where it is read: no edit form, one field sent at a time', () => {
  assert.doesNotMatch(html, /edit-contact-btn|edit-company-btn|edit-contact-form|edit-company-form|editingContact/)
  for (const type of ['contact', 'company', 'deal']) assert.ok(html.includes(`fieldsCard('${type}'`) && html.includes(`titleCell('${type}'`), type)
  // a contact or a company sends its id and what changed; a deal goes whole, with the revision that guards it
  assert.match(html, /sheet\.whole \? \{ \.\.\.r, \.\.\.patch \} : \{ id: r\.id, \.\.\.patch \}/)
  assert.equal(html.match(/whole: 1/g).length, 1)
})

test('the look of the fields chosen in Settings reaches the CRM and the shared screens', () => {
  assert.match(html, /look\.fields === 'blocks'/)
  const core = source('./client.js')
  assert.match(core, /fields: document\.documentElement\.getAttribute\('data-kbth-fields'\)/)
  assert.match(core, /'data-kbth-brand','data-kbth-fields'\]/)
  assert.match(source('../kybernos-db/screens/comment.js'), /getAttribute\('data-kbth-fields'\)/)
  // both draw the same box, from the same shares of the theme's own colours
  const mix = css => [...css.matchAll(/--(?:fld2?|lab):color-mix\(in srgb,var\(--\w+\) ([\d.]+)%/g)].map(m => m[1])
  assert.deepEqual(mix(html), mix(source('../kybernos-db/screens/smart.css')))
  assert.equal(mix(html).length, 6)
})

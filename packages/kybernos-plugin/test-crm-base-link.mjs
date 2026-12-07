// The CRM's contacts and companies in the business base (option A, 2026-12-08): the first read moves them in once (companies by name, people by e-mail, a base value
// never overwritten, a copy of the file kept), later reads take them from the base, a CRM write lands in the base, a base edit shows in the CRM, an undo goes back
// through the base, and without the base the CRM keeps its file. Real SQLite in a temp folder through the kybernos-db seam.

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from '../kybernos-db/agent/service.mjs'
import { publishSeam } from '../kybernos-db/index.js'
import { installTemplateModule } from '../kybernos-db/modules/host.mjs'
import { readBusiness } from '../kybernos-db/modules/engine.mjs'
import { pathsOf } from '../kybernos-db/modules/host.mjs'
import { buildSeedCrmData, createContact, deleteContact, listJournal, readCrmData, undoEntry, updateContact, writeCrmData } from './crm-store.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-crm-base-'))
const THEMES = join(import.meta.dirname, 'themes')
const theme = (id) => ({
  template: JSON.parse(readFileSync(join(THEMES, id, 'db', id + '.json'), 'utf8')),
  sample: JSON.parse(readFileSync(join(THEMES, id, 'demo', 'db-sample.json'), 'utf8')),
})

try {
  const file = join(root, 'crm-data.json')
  const seed = buildSeedCrmData()
  await ok('without the base, the CRM reads its own file', () => {
    writeCrmData(file, seed)
    assert.equal(readCrmData(file).contacts.length, 6)
    assert.equal(readCrmData(file).link, undefined)
  })

  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  const shop = installTemplateModule({ service, ...theme('ecommerce'), lang: 'en' })
  assert.equal(shop.ok, true, JSON.stringify(shop))
  const db = () => service.byId(readBusiness(pathsOf(service.dir).business).db).db
  const before = db().list('contact', {})
  // a shop customer who is also in the CRM, with another phone: the base keeps its phone, gets the CRM's stage
  const twin = before.find((r) => r.values.kind !== 'company')
  db().update('contact', twin.id, { email: 'Claire@ApexLogistics.com', phone: '+1 999-555-0000' }, 'test')
  const twinPhone = db().get('contact', twin.id).values.phone
  const unpublish = publishSeam(service)

  await ok('the first read moves the CRM in once: companies by name, people by e-mail, a copy kept', () => {
    const data = readCrmData(file)
    assert.ok(data.link && data.link.db, 'linked')
    assert.ok(readdirSync(root).some((f) => f.startsWith('crm-data.before-base-')), 'copy of the file')
    const rows = db().list('contact', {})
    assert.equal(rows.length, before.length + 4 + 5, 'four companies and five new people (Claire merged)')
    const claire = db().get('contact', twin.id).values
    assert.equal(claire.crm_ref, 'ct_1')
    assert.equal(claire.crm_stage, 'proposal')
    assert.equal(claire.phone, twinPhone, 'the base value stays')
    assert.equal(claire.name, twin.values.name, 'the base name stays')
    const apex = rows.find((r) => r.values.crm_ref === 'co_apex')
    assert.equal(apex.values.kind, 'company')
    assert.equal(claire.company, apex.id, 'the company relation points at the base row')
    // the CRM sees the same people under their CRM ids, plus the shop's customers
    const ids = data.contacts.map((c) => c.id)
    for (const id of ['ct_1', 'ct_2', 'ct_6']) assert.ok(ids.includes(id), id)
    assert.ok(data.contacts.length > 6, 'the shop customers are in the CRM too')
    assert.equal(data.contacts.find((c) => c.id === 'ct_1').companyId, 'co_apex')
    assert.equal(data.activities.length, 13, 'the activities stay')
    // a second read does not move anything again
    readCrmData(file)
    assert.equal(db().list('contact', {}).length, rows.length)
  })

  await ok('a CRM write lands in the base, only the fields it changed', () => {
    const made = createContact(file, { name: 'Nora Vance', email: 'nora@example.org', companyId: 'co_helios', stage: 'Qualified', dealValue: 1200 }, { author: 'person' })
    assert.equal(made.ok, true)
    const row = db().list('contact', {}).find((r) => r.values.crm_ref === made.contact.id)
    assert.ok(row, 'in the base')
    assert.equal(row.values.crm_stage, 'qualified')
    assert.equal(row.values.deal_value, 1200)
    assert.equal(db().get('contact', row.values.company).values.crm_ref, 'co_helios')
    const up = updateContact(file, made.contact.id, { role: 'Buyer' }, { author: 'kaby' })
    assert.equal(up.ok, true)
    assert.equal(db().get('contact', row.id).values.job_title, 'Buyer')
    assert.equal(db().get('contact', row.id).values.email, 'nora@example.org', 'an untouched field is not rewritten')
  })

  await ok('an undo goes back through the base, a base edit shows in the CRM, a delete is a removal there (restorable)', () => {
    const last = listJournal(file, { limit: 5 }).entries.find((e) => e.op === 'update_contact')
    const u = undoEntry(file, last.id, { author: 'person' })
    assert.equal(u.ok, true, JSON.stringify(u))
    const row = db().list('contact', {}).find((r) => r.values.name === 'Nora Vance')
    assert.equal(row.values.job_title, null)
    db().update('contact', row.id, { phone: '+33 1 23 45 67 89' }, 'person')
    const seen = readCrmData(file).contacts.find((c) => c.name === 'Nora Vance')
    assert.equal(seen.phone, '+33 1 23 45 67 89', 'a base edit shows in the CRM')
    const gone = createContact(file, { name: 'Temp Row' }, { author: 'person' })
    const tempRow = db().list('contact', {}).find((r) => r.values.crm_ref === gone.contact.id)
    assert.ok(tempRow)
    assert.equal(deleteContact(file, gone.contact.id, { author: 'person' }).ok, true)
    assert.notEqual(db().get('contact', tempRow.id).deleted, null, 'removed in the base, restorable there')
  })

  unpublish()
  await ok('the base gone, the CRM still reads its mirror', () => {
    const data = readCrmData(file)
    assert.ok(data.contacts.some((c) => c.name === 'Nora Vance'))
  })
} finally {
  rmSync(root, { recursive: true, force: true })
}
console.log('\n' + count + ' checks passed')
if (existsSync(root)) process.exit(1)

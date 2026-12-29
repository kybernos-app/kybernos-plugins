// Tests of the CRM change journal and undo (crm-store.mjs), on throw-away files only.
// Run: node --test packages/kybernos-plugin/test-crm-journal.mjs

import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  CRM_JOURNAL_MAX_ENTRIES,
  addActivity,
  createCompany,
  createContact,
  crmJournalPath,
  crmToolDefinitions,
  deleteContact,
  handleCrmRequest,
  listJournal,
  mergeAssetEventsIntoCrm,
  readCrmData,
  undoEntry,
  updateActivity,
  updateCompany,
  updateContact,
  upsertCompany,
  upsertContact,
  buildSeedCrmData,
  writeCrmData
} from './crm-store.mjs'

/** A throw-away data file whose bytes are already what the store writes (a first write normalises the seed). */
function fresh () {
  const dir = mkdtempSync(join(tmpdir(), 'kb-crm-journal-test-'))
  const file = join(dir, 'crm-data.json')
  writeCrmData(file, buildSeedCrmData())
  updateContact(file, 'ct_1', { needsAction: true }, { author: 'person' })
  const bytes = () => readFileSync(file, 'utf8')
  return { dir, file, bytes, done: () => rmSync(dir, { recursive: true, force: true }) }
}

const journalLines = (file) => readFileSync(crmJournalPath(file), 'utf8').split('\n').filter(Boolean)
const last = (file) => listJournal(file, { limit: 1 }).entries[0]

test('contact creation and upsert refuse partial writes without losing the UI creation marker', async () => {
  const t = fresh()
  try {
    const post = input => handleCrmRequest(t.file, 'POST', '/kybernos/crm/contacts', input)
    const upsert = crmToolDefinitions(t.file).find(d => d.name === 'crm_upsert_contact')
    const contact = { id: 'ct_test', name: 'Example', email: 'one@example.invalid', phone: '+12025550144' }
    assert.equal(post({ ...contact, _isNew: true }).status, 200)
    const before = t.bytes(), journal = journalLines(t.file)
    for (const input of [{ name: 'New' }, contact]) {
      const r = post({ ...input, _isNew: true, role: 'Buyer', marketingConsent: false })
      assert.deepEqual([r.status, r.body.error], [400, 'unsupported_contact_field'])
    }
    for (const input of [{ name: 'New' }, { id: contact.id }, { email: contact.email }, { name: contact.name, phone: contact.phone }]) {
      const r = await upsert.execute({ ...input, role: 'Buyer', optOut: true })
      assert.deepEqual([r.ok, r.error], [false, 'unsupported_contact_field'])
    }
    assert.equal(t.bytes(), before)
    assert.deepEqual(journalLines(t.file), journal)
    assert.equal((await upsert.execute({ email: contact.email, role: 'Buyer' })).matchedBy, 'email')
  } finally { t.done() }
})

test('contact PATCH rejects unsupported fields atomically before any journal or contact write', () => {
  const t = fresh()
  try {
    const patch = body => handleCrmRequest(t.file, 'PATCH', '/kybernos/crm/contacts/ct_2', body)
    assert.ok(patch({ role: 'Initial' }).body.changeId)
    const before = t.bytes(), journal = journalLines(t.file)
    for (const body of [{ marketingConsent: false }, { optOut: true }, { unsubscribe: true }, { role: 'Buyer', optOut: false }, { arbitrary: 1 }, { id: 'ct_1', role: 'Buyer' }]) {
      const { status, body: result } = patch(body)
      assert.deepEqual([status, result.ok, result.error], [400, false, 'unsupported_contact_field'])
      assert.equal(t.bytes(), before)
      assert.deepEqual(journalLines(t.file), journal)
    }
    const valid = patch({ id: 'ct_2', role: 'Buyer', source: 'Example' })
    assert.equal(valid.status, 200)
    assert.ok(valid.body.changeId)
    assert.equal(patch({ role: 'Buyer', source: 'Example' }).body.changeId, null)
    assert.equal(journalLines(t.file).length, journal.length + 1)
  } finally { t.done() }
})

test('every write is journaled with author, before, after and a label, and each one is undone byte for byte', () => {
  const t = fresh()
  try {
    const journaledBefore = listJournal(t.file).total
    const steps = [
      ['create_contact', () => createContact(t.file, { name: 'Elena Vance', email: 'elena@vance.io', stage: 'Qualified' }, { author: 'kaby' })],
      ['update_contact', () => updateContact(t.file, 'ct_2', { phone: '+46 8 555 0000', stage: 'Proposal' }, { author: 'person' })],
      ['upsert_contact', () => upsertContact(t.file, { email: 'sofia@apexlogistics.com', dealValue: 1 }, { author: 'kaby' })],
      ['delete_contact', () => deleteContact(t.file, 'ct_3', { author: 'person' })],
      ['create_company', () => createCompany(t.file, { name: 'Vance Systems', industry: 'Robotics' }, { author: 'kaby' })],
      ['update_company', () => updateCompany(t.file, 'co_apex', { arr: 1 }, { author: 'person' })],
      ['add_activity', () => addActivity(t.file, { contactId: 'ct_5', type: 'email', body: 'Ready for quote', unhandled: true }, { author: 'kaby' })],
      ['update_activity', () => updateActivity(t.file, 'act_1', { unhandled: false }, { author: 'person' })]
    ]
    for (const [op, run] of steps) {
      const bytesBefore = t.bytes()
      const dataBefore = readCrmData(t.file)
      const res = run()
      assert.equal(res.ok, true, op)
      assert.equal(typeof res.changeId, 'string', op)
      const entry = last(t.file)
      assert.equal(entry.id, res.changeId)
      assert.equal(entry.op, op)
      assert.ok(['kaby', 'person'].includes(entry.author))
      assert.ok(entry.label.length > 0 && entry.label.length <= 160)
      assert.ok(!Number.isNaN(Date.parse(entry.at)))
      assert.ok(entry.before !== null || entry.after !== null)
      assert.notEqual(t.bytes(), bytesBefore, op)

      const undo = undoEntry(t.file, entry.id, { author: 'person' })
      assert.equal(undo.ok, true, op + ': ' + JSON.stringify(undo))
      assert.deepEqual(readCrmData(t.file), dataBefore, op)
      assert.equal(t.bytes(), bytesBefore, op + ': the data file is back byte for byte')
      assert.equal(last(t.file).op, 'undo')
      // Put the change back (undo of the undo) so the next step starts from a different state.
      assert.equal(undoEntry(t.file, last(t.file).id).ok, true, op + ' redo')
      assert.notEqual(t.bytes(), bytesBefore, op + ' redone')
    }
    assert.equal(listJournal(t.file).total, journaledBefore + steps.length * 3)
    assert.doesNotThrow(() => JSON.parse(t.bytes()))
  } finally { t.done() }
})

test('a write that changes nothing writes no entry; an unknown author is never recorded as person', () => {
  const t = fresh()
  try {
    const total = listJournal(t.file).total
    assert.equal(updateContact(t.file, 'ct_1', { needsAction: true }, { author: 'kaby' }).changeId, null)
    assert.equal(listJournal(t.file).total, total)

    updateContact(t.file, 'ct_2', { role: 'CTO' })
    assert.equal(last(t.file).author, 'unknown')
    updateContact(t.file, 'ct_2', { role: 'CEO' }, { author: 'admin' })
    assert.equal(last(t.file).author, 'unknown')
    updateContact(t.file, 'ct_2', { role: 'CFO' }, null)
    assert.equal(last(t.file).author, 'unknown')

    handleCrmRequest(t.file, 'PATCH', '/kybernos/crm/contacts/ct_2', { role: 'COO' }, { author: 'person' })
    assert.equal(last(t.file).author, 'person')
    handleCrmRequest(t.file, 'PATCH', '/kybernos/crm/contacts/ct_2', { role: 'CMO' })
    assert.equal(last(t.file).author, 'unknown')
  } finally { t.done() }
})

test('the Kaby tools journal as kaby, and crm_upsert_contact can change a phone without the name', async () => {
  const t = fresh()
  try {
    const tools = Object.fromEntries(crmToolDefinitions(t.file).map((d) => [d.name, d]))
    assert.equal(tools.crm_upsert_contact.parameters.required, undefined)

    const res = await tools.crm_upsert_contact.execute({ id: 'ct_4', phone: '+1 617-555-0000' })
    assert.equal(res.ok, true)
    assert.equal(res.created, false)
    assert.equal(res.contact.name, 'David Chen')
    assert.equal(res.contact.phone, '+1 617-555-0000')
    assert.equal(last(t.file).author, 'kaby')

    const noName = await tools.crm_upsert_contact.execute({ phone: '+1 000' })
    assert.equal(noName.ok, false)
    assert.equal(noName.error, 'invalid_contact')

    const act = await tools.crm_add_activity.execute({ contactId: 'ct_4', type: 'note', body: 'Called back' })
    assert.equal(act.ok, true)
    assert.equal(last(t.file).author, 'kaby')
    assert.equal(last(t.file).op, 'add_activity')
  } finally { t.done() }
})

test('adding an activity touches its contact; undo puts both back, and leaves a contact edited since alone', () => {
  const t = fresh()
  try {
    const bytes0 = t.bytes()
    const added = addActivity(t.file, { contactId: 'ct_5', type: 'email', body: 'Ready for quote', unhandled: true }, { author: 'kaby' })
    const entry = last(t.file)
    assert.equal(entry.kind, 'activity')
    assert.equal(entry.effects.length, 1)
    assert.equal(entry.effects[0].kind, 'contact')
    assert.equal(entry.effects[0].entityId, 'ct_5')
    assert.equal(readCrmData(t.file).contacts.find((c) => c.id === 'ct_5').needsAction, true)
    assert.equal(undoEntry(t.file, added.changeId).ok, true)
    assert.equal(t.bytes(), bytes0)

    // Same again, but the contact is edited in between: the activity goes, the contact edit stays, the skip is reported.
    const again = addActivity(t.file, { contactId: 'ct_5', type: 'note', body: 'Second note', unhandled: true }, { author: 'kaby' })
    updateContact(t.file, 'ct_5', { phone: '+1 312-555-0001' }, { author: 'person' })
    const undo = undoEntry(t.file, again.changeId)
    assert.equal(undo.ok, true)
    assert.deepEqual(undo.skipped, [{ kind: 'contact', entityId: 'ct_5' }])
    const data = readCrmData(t.file)
    assert.equal(data.activities.some((a) => a.id === again.activity.id), false)
    assert.equal(data.contacts.find((c) => c.id === 'ct_5').phone, '+1 312-555-0001')
  } finally { t.done() }
})

test('undo is refused, and changes nothing, once the entity has changed since', () => {
  const t = fresh()
  try {
    const first = updateContact(t.file, 'ct_2', { stage: 'Proposal' }, { author: 'kaby' })
    const second = updateContact(t.file, 'ct_2', { stage: 'Customer' }, { author: 'person' })
    const bytes = t.bytes()
    const total = listJournal(t.file).total

    const refused = undoEntry(t.file, first.changeId)
    assert.equal(refused.ok, false)
    assert.equal(refused.error, 'changed_since')
    assert.equal(refused.entityId, 'ct_2')
    assert.equal(refused.current.stage, 'Customer')
    assert.equal(t.bytes(), bytes)
    assert.equal(listJournal(t.file).total, total)

    // In reverse order the chain unwinds.
    assert.equal(undoEntry(t.file, second.changeId).ok, true)
    assert.equal(undoEntry(t.file, first.changeId).ok, true)
    assert.equal(readCrmData(t.file).contacts.find((c) => c.id === 'ct_2').stage, 'Qualified')

    // A deleted contact brought back by hand under the same id is not silently overwritten either.
    const del = deleteContact(t.file, 'ct_6', { author: 'kaby' })
    createContact(t.file, { id: 'ct_6', name: 'Someone Else' }, { author: 'person' })
    assert.equal(undoEntry(t.file, del.changeId).error, 'changed_since')
    assert.equal(readCrmData(t.file).contacts.find((c) => c.id === 'ct_6').name, 'Someone Else')
  } finally { t.done() }
})

test('the undo is itself an entry that can be undone, and an entry is undone once at a time', () => {
  const t = fresh()
  try {
    const upd = updateContact(t.file, 'ct_2', { dealValue: 99 }, { author: 'kaby' })
    const undo = undoEntry(t.file, upd.changeId, { author: 'person' })
    assert.equal(undo.ok, true)
    const listed = listJournal(t.file).entries
    assert.equal(listed[0].id, undo.changeId)
    assert.equal(listed[0].undoOf, upd.changeId)
    assert.equal(listed[0].author, 'person')
    assert.equal(listed[1].undoneBy, undo.changeId)
    assert.equal(undoEntry(t.file, upd.changeId).error, 'already_undone')

    const redo = undoEntry(t.file, undo.changeId)
    assert.equal(redo.ok, true)
    assert.equal(readCrmData(t.file).contacts.find((c) => c.id === 'ct_2').dealValue, 99)
    const after = listJournal(t.file).entries
    assert.equal(after.find((e) => e.id === upd.changeId).undoneBy, null)
    assert.equal(after.find((e) => e.id === undo.changeId).undoneBy, redo.changeId)
    // The original can be undone again, since it is back in force.
    assert.equal(undoEntry(t.file, upd.changeId).ok, true)
  } finally { t.done() }
})

test('a sync run writes one summary entry, none when it changes nothing, and is not undoable', () => {
  const t = fresh()
  try {
    const events = [
      { id: 'ev-a', kind: 'call', direction: 'inbound', remote_address: '+33644770765', subject: 'Call note — Client +33644770765', status: 'completed', created_at: '2026-12-02T14:32:25.510Z' },
      { id: 'ev-b', kind: 'call', direction: 'outbound', remote_address: '+33612345678', subject: 'Call note — Miled', status: 'completed', created_at: '2026-12-02T14:33:00.000Z' },
      { id: 'ev-c', kind: 'email', direction: 'inbound', remote_address: 'claire@apexlogistics.com', subject: 'SOC 2', created_at: '2026-12-02T14:34:00.000Z' }
    ]
    const total = listJournal(t.file).total
    const run = mergeAssetEventsIntoCrm(t.file, events, { nowMs: Date.parse('2026-12-03T10:00:00Z') })
    assert.equal(run.added, 3)
    assert.equal(run.contactsCreated, 2)
    const all = listJournal(t.file)
    assert.equal(all.total, total + 1)
    const entry = all.entries[0]
    assert.equal(entry.kind, 'sync')
    assert.equal(entry.author, 'sync')
    assert.equal(entry.op, 'sync_asset_events')
    assert.equal(entry.before, null)
    assert.equal(entry.summary.activityIdsCreated.length, 3)
    assert.equal(entry.summary.contactIdsCreated.length, 2)
    assert.ok(entry.summary.activityIdsCreated.includes('ae_ev-a'))
    assert.match(entry.label, /3 new/)

    const again = mergeAssetEventsIntoCrm(t.file, events, { nowMs: Date.parse('2026-12-03T10:00:00Z') })
    assert.equal(again.added, 0)
    assert.equal(listJournal(t.file).total, total + 1, 'an idempotent run journals nothing')

    assert.equal(undoEntry(t.file, entry.id).error, 'not_undoable')
    assert.equal(listJournal(t.file, { kind: 'sync' }).total, 1)
  } finally { t.done() }
})

test('listJournal pages newest first and filters by entity, kind and author', () => {
  const t = fresh()
  try {
    const base = listJournal(t.file).total
    for (let i = 0; i < 5; i++) updateContact(t.file, 'ct_2', { dealValue: 100 + i }, { author: 'kaby' })
    updateCompany(t.file, 'co_apex', { arr: 5 }, { author: 'person' })
    addActivity(t.file, { contactId: 'ct_6', type: 'note', body: 'hello' }, { author: 'kaby' })

    const page1 = listJournal(t.file, { limit: 3 })
    assert.equal(page1.entries.length, 3)
    assert.equal(page1.total, base + 7)
    assert.equal(page1.hasMore, true)
    assert.equal(page1.entries[0].op, 'add_activity')
    const page2 = listJournal(t.file, { limit: 3, offset: 3 })
    assert.equal(page2.entries.length, 3)
    assert.notEqual(page2.entries[0].id, page1.entries[0].id)
    assert.ok(Date.parse(page1.entries[0].at) >= Date.parse(page2.entries[0].at))

    assert.equal(listJournal(t.file, { entityId: 'ct_2' }).entries.every((e) => e.entityId === 'ct_2'), true)
    assert.equal(listJournal(t.file, { entityId: 'ct_2' }).total, 5)
    assert.equal(listJournal(t.file, { entityId: 'ct_6' }).total, 1, 'an entity touched as a side effect is found too')
    assert.equal(listJournal(t.file, { kind: 'company' }).total, 1)
    assert.equal(listJournal(t.file, { author: 'person' }).entries.some((e) => e.author !== 'person'), false)
    assert.equal(listJournal(t.file, { author: 'nobody' }).total, 0)
  } finally { t.done() }
})

test('the journal keeps the newest CRM_JOURNAL_MAX_ENTRIES entries and no more', () => {
  const t = fresh()
  try {
    const first = updateContact(t.file, 'ct_2', { dealValue: 1 }, { author: 'kaby' })
    for (let i = 2; i <= CRM_JOURNAL_MAX_ENTRIES + 20; i++) updateContact(t.file, 'ct_2', { dealValue: i }, { author: 'kaby' })
    const all = listJournal(t.file, { limit: 200 })
    assert.equal(all.total, CRM_JOURNAL_MAX_ENTRIES)
    assert.equal(journalLines(t.file).length, CRM_JOURNAL_MAX_ENTRIES)
    assert.equal(all.entries[0].after.dealValue, CRM_JOURNAL_MAX_ENTRIES + 20)
    assert.equal(undoEntry(t.file, first.changeId).error, 'entry_not_found')
    assert.equal(readCrmData(t.file).contacts.find((c) => c.id === 'ct_2').dealValue, CRM_JOURNAL_MAX_ENTRIES + 20)
    assert.deepEqual(readdirSync(t.dir).filter((f) => f.includes('.tmp-')), [])
  } finally { t.done() }
})

test('hostile input: very long text, malformed ids, unknown entries and hostile list options never crash or lose data', () => {
  const t = fresh()
  try {
    const huge = 'x'.repeat(200000)
    const res = createContact(t.file, { name: huge, role: huge, email: huge, phone: huge }, { author: 'kaby' })
    assert.equal(res.ok, true)
    const act = addActivity(t.file, { contactId: 'ct_1', type: 'note', body: huge, summary: huge, subject: huge }, { author: 'kaby' })
    assert.equal(act.ok, true)
    for (const line of journalLines(t.file).slice(-2)) assert.ok(line.length < 40000, 'an entry stays bounded however long the text')
    assert.equal(undoEntry(t.file, act.changeId).ok, true)
    assert.equal(undoEntry(t.file, res.changeId).ok, true)

    const bytes = t.bytes()
    for (const bad of [undefined, null, 42, {}, [], '', '   ', '../../etc/passwd', 'a b', 'x'.repeat(65), 'chg_é']) {
      assert.equal(undoEntry(t.file, bad).error, 'invalid_id', String(bad))
    }
    assert.equal(undoEntry(t.file, 'chg_doesnotexist').error, 'entry_not_found')
    assert.equal(undoEntry(t.file, 'chg_doesnotexist', null).error, 'entry_not_found')

    for (const opts of [undefined, null, 'x', 42, [], { limit: -5 }, { limit: 'abc' }, { limit: 1e30, offset: 1e30 }, { offset: NaN }, { kind: 7, entityId: {}, author: [] }]) {
      const list = listJournal(t.file, opts)
      assert.equal(list.ok, true)
      assert.ok(list.entries.length <= 200)
    }
    assert.equal(t.bytes(), bytes)
    assert.equal(readCrmData(t.file).contacts.length >= 6, true)
  } finally { t.done() }
})

test('hostile journal: lines that are not JSON, a torn last line, forged entries and a deleted journal', () => {
  const t = fresh()
  try {
    const good = updateContact(t.file, 'ct_2', { dealValue: 7 }, { author: 'kaby' })
    const path = crmJournalPath(t.file)
    appendFileSync(path, 'this is not json\n{"id":1}\n[]\nnull\n42\n{"id":"chg_forged","at":"nope","author":"kaby","op":"x","label":"x","kind":"contact","entityId":"ct_2","before":null,"after":null}\n')
    appendFileSync(path, '{"id":"chg_torn","at":"2026-12-03T10:00:00Z","author":"kaby","op":"update_contact","la')

    const list = listJournal(t.file)
    assert.equal(list.ok, true)
    assert.ok(list.skipped >= 6)
    assert.equal(list.entries.some((e) => e.id === 'chg_torn' || e.id === 'chg_forged'), false)

    // A write after the torn line: the new entry is on its own line and readable, the old ones still undo.
    const next = updateContact(t.file, 'ct_2', { dealValue: 8 }, { author: 'person' })
    assert.equal(listJournal(t.file).entries[0].id, next.changeId)
    assert.equal(undoEntry(t.file, next.changeId).ok, true)
    assert.equal(undoEntry(t.file, good.changeId).ok, true)
    assert.equal(readCrmData(t.file).contacts.find((c) => c.id === 'ct_2').dealValue, 42000)

    // A forged entry that looks valid but carries a `before` that is not a contact: refused, nothing changes.
    const ct = readCrmData(t.file).contacts.find((c) => c.id === 'ct_2')
    const forged = { id: 'chg_forged2', at: new Date().toISOString(), author: 'kaby', op: 'update_contact', kind: 'contact', entityId: 'ct_2', before: { name: 5 }, after: ct, label: 'forged' }
    appendFileSync(path, JSON.stringify(forged) + '\n')
    const bytes = t.bytes()
    assert.equal(undoEntry(t.file, 'chg_forged2').error, 'corrupt_entry')
    assert.equal(t.bytes(), bytes)

    // A forged `before` that names another id is restored under the entry's own entity id, never under a new one.
    const forged3 = { ...forged, id: 'chg_forged3', before: { ...ct, id: 'ct_1', name: 'Forged' } }
    appendFileSync(path, JSON.stringify(forged3) + '\n')
    assert.equal(undoEntry(t.file, 'chg_forged3').ok, true)
    const data = readCrmData(t.file)
    assert.equal(data.contacts.find((c) => c.id === 'ct_2').name, 'Forged')
    assert.equal(data.contacts.filter((c) => c.id === 'ct_1').length, 1)

    // A journal deleted by hand starts again; the data is untouched.
    rmSync(path)
    assert.equal(listJournal(t.file).total, 0)
    const fresh1 = updateContact(t.file, 'ct_2', { dealValue: 9 }, { author: 'kaby' })
    assert.equal(listJournal(t.file).total, 1)
    assert.equal(undoEntry(t.file, fresh1.changeId).ok, true)
    assert.doesNotThrow(() => JSON.parse(t.bytes()))
  } finally { t.done() }
})

test('a write whose journal entry cannot be written changes nothing and leaves no temp file', () => {
  const t = fresh()
  try {
    const bytes = t.bytes()
    mkdirSync(crmJournalPath(t.file)) // a directory where the journal should be: the append fails
    assert.throws(() => updateContact(t.file, 'ct_2', { dealValue: 5 }, { author: 'kaby' }))
    assert.equal(t.bytes(), bytes)
    assert.deepEqual(readdirSync(t.dir).filter((f) => f.includes('.tmp-')), [])
    assert.equal(listJournal(t.file).total, 0, 'an unreadable journal reads as empty, never throws')
  } finally { t.done() }
})

test('the journal sits beside the data file and its path follows the data file name', () => {
  assert.equal(crmJournalPath('/x/y/crm-data.json'), '/x/y/crm-data.journal.jsonl')
  assert.equal(crmJournalPath('/x/y/other'), '/x/y/other.journal.jsonl')
  const dir = mkdtempSync(join(tmpdir(), 'kb-crm-journal-path-'))
  try {
    const file = join(dir, 'crm.json')
    writeFileSync(file, '{not json', 'utf8')
    createContact(file, { name: 'A B' }, { author: 'person' })
    assert.deepEqual(readdirSync(dir).map((f) => f.replace(/\d{10,}/, 'N')).sort(), ['crm.journal.jsonl', 'crm.json', 'crm.unreadable-N.json'])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// ── Tools, routes and the merge report (the journal exposed) ──────────────────────────────────────────────────────

const toolsOf = (file) => Object.fromEntries(crmToolDefinitions(file).map((d) => [d.name, d]))
const contactOf = (file, id) => readCrmData(file).contacts.find((c) => c.id === id)

test('an upsert says whether it created, which way it found the existing contact, and what changed: never a silent merge', () => {
  const t = fresh()
  try {
    const byEmail = upsertContact(t.file, { name: 'Claire B', email: 'CLAIRE@apexlogistics.com', phone: '+1 000' }, { author: 'kaby' })
    assert.deepEqual([byEmail.created, byEmail.matchedBy, byEmail.merged], [false, 'email', true])
    assert.deepEqual(byEmail.changed.sort(), ['name', 'phone'], 'the e-mail that matched is not an edit: its stored spelling stays')
    assert.equal(byEmail.contact.email, 'claire@apexlogistics.com')
    assert.equal(byEmail.contact.id, 'ct_1')
    assert.equal(readCrmData(t.file).contacts.filter((c) => c.email.toLowerCase() === 'claire@apexlogistics.com').length, 1, 'no duplicate')
    assert.equal(last(t.file).id, byEmail.changeId, 'the journal holds what it overwrote')
    assert.equal(last(t.file).before.name, 'Claire Bennett')

    const byId = upsertContact(t.file, { id: 'ct_2', role: 'CTO' }, { author: 'kaby' })
    assert.deepEqual([byId.created, byId.matchedBy, byId.merged, byId.changed], [false, 'id', false, ['role']])

    // An id nobody has, an e-mail somebody has: found by e-mail, and said so.
    const stray = upsertContact(t.file, { id: 'ct_nope', email: 'liam@nordiccloud.net', stage: 'Proposal' }, { author: 'kaby' })
    assert.deepEqual([stray.matchedBy, stray.merged, stray.contact.id], ['email', true, 'ct_6'])

    const noop = upsertContact(t.file, { id: 'ct_2', role: 'CTO' }, { author: 'kaby' })
    assert.deepEqual([noop.created, noop.changed, noop.changeId], [false, [], null])

    const created = upsertContact(t.file, { name: 'Elena Vance', email: 'elena@vance.io' }, { author: 'kaby' })
    assert.deepEqual([created.created, created.matchedBy, created.merged, created.changed], [true, null, false, []])

    // A call gives a name and a number, never an e-mail: said twice, however it is written, it stays one contact (recette 2026-12-22, two « Nora Petit »).
    const nora = upsertContact(t.file, { name: 'Nora Petit', phone: '0600000001' }, { author: 'kaby' })
    const again = upsertContact(t.file, { name: 'nora  PETIT', phone: '+33 6 00 00 00 01', role: 'Acheteuse', email: 'nora@halles.fr' }, { author: 'kaby' })
    assert.deepEqual([again.created, again.matchedBy, again.merged, again.contact.id, again.changed.sort()], [false, 'phone', true, nora.contact.id, ['email', 'role']])
    assert.deepEqual([again.contact.name, again.contact.phone], ['Nora Petit', '0600000001'])
    // The same name with another number, another person on a shared line, or the same line with another e-mail: other contacts.
    assert.equal(upsertContact(t.file, { name: 'Nora Petit', phone: '0600000002' }, { author: 'kaby' }).created, true)
    assert.equal(upsertContact(t.file, { name: 'Paul Petit', phone: '0600000001' }, { author: 'kaby' }).created, true)
    assert.equal(upsertContact(t.file, { name: 'Nora Petit', phone: '0600000001', email: 'autre@halles.fr' }, { author: 'kaby' }).created, true)

    // The plain create route overwrites a known id as before, and now says so.
    assert.equal(createContact(t.file, { id: 'ct_2', name: 'Replaced' }, { author: 'person' }).replaced, true)
    assert.equal(createContact(t.file, { name: 'Brand New' }, { author: 'person' }).replaced, false)
    assert.equal(createCompany(t.file, { id: 'co_apex', name: 'Apex 2' }, { author: 'person' }).replaced, true)
  } finally { t.done() }
})

test('upsertCompany matches by id, then domain, then name (blank never matches), says which, and is journaled and undone', () => {
  const t = fresh()
  try {
    const bytes0 = t.bytes()
    const byDomain = upsertCompany(t.file, { domain: 'ApexLogistics.COM', size: '300 people' }, { author: 'kaby' })
    assert.deepEqual([byDomain.created, byDomain.matchedBy, byDomain.company.id, byDomain.changed], [false, 'domain', 'co_apex', ['size']])
    assert.equal(byDomain.company.domain, 'apexlogistics.com', 'the domain that matched is not an edit')
    const byName = upsertCompany(t.file, { name: '  nordic CLOUD ', industry: 'Cloud' }, { author: 'kaby' })
    assert.deepEqual([byName.matchedBy, byName.company.id, byName.changed], ['name', 'co_nordic', ['industry']])
    assert.equal(byName.company.name, 'Nordic Cloud', 'the name that matched is not an edit')
    const byId = upsertCompany(t.file, { id: 'co_helios', arr: 1 }, { author: 'kaby' })
    assert.deepEqual([byId.matchedBy, byId.changed], ['id', ['arr']])
    assert.equal(last(t.file).author, 'kaby')
    assert.equal(last(t.file).op, 'upsert_company')

    // A blank domain does not match a company that has none; a company with no name cannot be created.
    createCompany(t.file, { name: 'No Domain Inc' }, { author: 'person' })
    const blank = upsertCompany(t.file, { name: 'Another One', domain: '' }, { author: 'kaby' })
    assert.deepEqual([blank.created, blank.matchedBy], [true, null])
    assert.equal(upsertCompany(t.file, { domain: 'orphan.io' }, { author: 'kaby' }).error, 'invalid_company')
    assert.equal(upsertCompany(t.file, null, { author: 'kaby' }).error, 'invalid_payload')
    assert.equal(upsertCompany(t.file, 'x', { author: 'kaby' }).error, 'invalid_payload')

    // Every change of this test undone, newest first (the unwinding order): the data file is back byte for byte.
    const journaled = listJournal(t.file, { limit: 200 }).entries.filter((e) => e.op !== 'undo')
    assert.equal(journaled.length, 5)
    for (const e of journaled) assert.equal(undoEntry(t.file, e.id).ok, true, e.op)
    assert.equal(t.bytes(), bytes0)
  } finally { t.done() }
})

test('the Kaby tool set: delete, company upsert, activities, changes and undo, through the real tools on a throw-away file', async () => {
  const t = fresh()
  try {
    const tools = toolsOf(t.file)
    assert.deepEqual(Object.keys(tools).sort(), [
      'crm_add_activity', 'crm_delete_contact', 'crm_list_activities', 'crm_list_changes', 'crm_list_companies',
      'crm_list_contacts', 'crm_undo_change', 'crm_upsert_company', 'crm_upsert_contact'
    ])
    for (const d of Object.values(tools)) {
      assert.ok(d.description.length > 20 && d.parameters.type === 'object' && typeof d.execute === 'function' && typeof d.output.render === 'function', d.name)
    }
    assert.deepEqual(tools.crm_delete_contact.parameters.required, ['id'])
    assert.deepEqual(tools.crm_undo_change.parameters.required, ['changeId'])
    assert.match(tools.crm_add_activity.parameters.properties.direction.description, /Inbound.*Outbound.*Internal/)
    assert.match(tools.crm_add_activity.parameters.properties.unhandled.description, /Inbox/)

    // Delete: journaled as kaby, the timeline stays, undo brings the contact back byte for byte.
    const bytes0 = t.bytes()
    const activitiesBefore = readCrmData(t.file).activities.length
    const del = await tools.crm_delete_contact.execute({ id: 'ct_3' })
    assert.equal(del.ok, true)
    assert.equal(contactOf(t.file, 'ct_3'), undefined)
    assert.equal(readCrmData(t.file).activities.length, activitiesBefore)
    assert.match(del.text, new RegExp('crm_undo_change ' + del.changeId))
    assert.equal(last(t.file).author, 'kaby')
    assert.equal(last(t.file).op, 'delete_contact')
    assert.equal((await tools.crm_delete_contact.execute({ id: 'ct_3' })).error, 'not_found')
    assert.equal((await tools.crm_delete_contact.execute({})).error, 'invalid_id')
    assert.equal((await tools.crm_delete_contact.execute(null)).error, 'invalid_id')
    assert.equal((await tools.crm_delete_contact.execute({ id: '../etc' })).error, 'invalid_id')

    const undone = await tools.crm_undo_change.execute({ changeId: del.changeId })
    assert.equal(undone.ok, true)
    assert.equal(t.bytes(), bytes0)
    assert.equal(last(t.file).author, 'kaby')
    assert.equal(last(t.file).op, 'undo')
    const again = await tools.crm_undo_change.execute({ changeId: del.changeId })
    assert.deepEqual([again.ok, again.error], [false, 'already_undone'])
    assert.match(again.text, /already undone/)

    // Refusals say a plain sentence and change nothing.
    const bytes1 = t.bytes()
    assert.match((await tools.crm_undo_change.execute({ changeId: 'chg_nope' })).text, /No change has that id/)
    assert.match((await tools.crm_undo_change.execute({ changeId: '../x' })).text, /not a change id/)
    assert.match((await tools.crm_undo_change.execute({})).text, /not a change id/)
    assert.match((await tools.crm_undo_change.execute(undefined)).text, /not a change id/)
    const first = await tools.crm_upsert_contact.execute({ id: 'ct_2', stage: 'Proposal' })
    await tools.crm_upsert_contact.execute({ id: 'ct_2', stage: 'Customer' })
    const stale = await tools.crm_undo_change.execute({ changeId: first.changeId })
    assert.deepEqual([stale.ok, stale.error], [false, 'changed_since'])
    assert.match(stale.text, /Tell the user/)
    assert.equal(contactOf(t.file, 'ct_2').stage, 'Customer')
    assert.notEqual(t.bytes(), bytes1) // (the two upserts above did change it)

    // The upsert answers say what happened.
    const viaMail = await tools.crm_upsert_contact.execute({ name: 'Sofia A.', email: 'SOFIA@apexlogistics.com' })
    assert.equal(viaMail.created, false)
    assert.equal(viaMail.merged, true)
    assert.match(viaMail.text, /NOT a new one/)
    assert.match(viaMail.text, /changed: name/)
    const fresh1 = await tools.crm_upsert_contact.execute({ name: 'Elena Vance', email: 'elena@vance.io' })
    assert.equal(fresh1.created, true)
    assert.match(fresh1.text, /^Created CRM contact/)
    const nothing = await tools.crm_upsert_contact.execute({ id: 'ct_2', stage: 'Customer' })
    assert.match(nothing.text, /nothing changed/)
    assert.equal(nothing.changeId, null)
    assert.doesNotMatch(nothing.text, /Undo with/)

    // Companies.
    const co = await tools.crm_upsert_company.execute({ name: 'Vance Systems', industry: 'Robotics' })
    assert.equal(co.created, true)
    const co2 = await tools.crm_upsert_company.execute({ name: 'vance systems', size: '10 people' })
    assert.equal(co2.created, false)
    assert.equal(co2.matchedBy, 'name')
    assert.match(co2.text, /NOT a new one/)
    assert.equal(readCrmData(t.file).companies.filter((c) => c.name === 'Vance Systems').length, 1)
    assert.equal((await tools.crm_upsert_company.execute({})).error, 'invalid_company')
    assert.equal((await tools.crm_upsert_company.execute(null)).error, 'invalid_company')
    assert.equal(last(t.file).author, 'kaby')
  } finally { t.done() }
})

test('crm_list_activities filters, orders newest first, caps and cuts, and never throws on hostile arguments', async () => {
  const t = fresh()
  try {
    const tools = toolsOf(t.file)
    const all = await tools.crm_list_activities.execute({})
    assert.equal(all.ok, true)
    assert.equal(all.total, 13)
    assert.equal(all.activities.length, 13)
    const times = all.activities.map((a) => Date.parse(a.createdAt))
    assert.deepEqual([...times].sort((a, b) => b - a), times, 'newest first')

    const mine = await tools.crm_list_activities.execute({ contactId: 'ct_1' })
    assert.ok(mine.activities.length >= 3 && mine.activities.every((a) => a.contactId === 'ct_1'))
    const calls = await tools.crm_list_activities.execute({ type: 'call' })
    assert.ok(calls.activities.every((a) => a.type === 'call'))
    const inbox = await tools.crm_list_activities.execute({ unhandled: true })
    assert.deepEqual(inbox.activities.map((a) => a.id).sort(), ['act_1', 'act_2', 'act_3'])
    assert.match(inbox.text, /\[needs review\]/)
    const handled = await tools.crm_list_activities.execute({ unhandled: false })
    assert.equal(handled.total, 10)
    assert.equal((await tools.crm_list_activities.execute({ companyId: 'co_nordic' })).activities.every((a) => a.companyId === 'co_nordic'), true)
    assert.equal((await tools.crm_list_activities.execute({ query: 'SOC 2' })).activities[0].id, 'act_1')
    assert.equal((await tools.crm_list_activities.execute({ limit: 2 })).activities.length, 2)
    assert.equal((await tools.crm_list_activities.execute({ limit: 2 })).total, 13)
    assert.equal((await tools.crm_list_activities.execute({ contactId: 'nobody' })).text, 'No matching CRM activities found.')

    // Hostile arguments: wrong types and out-of-range numbers are ignored or clamped, never an exception.
    for (const args of [null, undefined, 'x', 5, [], { limit: -5 }, { limit: 1e9 }, { limit: 'many' }, { type: 5 }, { unhandled: 'yes' }, { contactId: { $ne: 1 } }, { query: 7 }]) {
      const r = await tools.crm_list_activities.execute(args)
      assert.equal(r.ok, true, JSON.stringify(args))
    }
    assert.equal((await tools.crm_list_activities.execute({ limit: 1e9 })).activities.length, 13)

    // A long body is cut in the answer, never in the store.
    const long = 'x'.repeat(3900)
    const added = await tools.crm_add_activity.execute({ contactId: 'ct_4', type: 'note', body: long })
    assert.equal(added.ok, true)
    const listed = await tools.crm_list_activities.execute({ contactId: 'ct_4', type: 'note' })
    assert.equal(listed.activities[0].body.length, 500)
    assert.equal(readCrmData(t.file).activities.find((a) => a.id === added.activity.id).body.length, 3900)
    assert.match(added.text, /Undo with crm_undo_change chg_/)
  } finally { t.done() }
})

test('crm_list_changes pages, filters, shows what was undone, and gives values only when asked', async () => {
  const t = fresh()
  try {
    const tools = toolsOf(t.file)
    const a = await tools.crm_upsert_contact.execute({ id: 'ct_2', role: 'CTO' })
    updateContact(t.file, 'ct_4', { role: 'CEO' }, { author: 'person' })
    await tools.crm_undo_change.execute({ changeId: a.changeId })
    for (let i = 0; i < 5; i++) await tools.crm_upsert_contact.execute({ id: 'ct_5', dealValue: 100 + i })

    const top = await tools.crm_list_changes.execute({})
    assert.equal(top.ok, true)
    assert.equal(top.entries.length, 8)
    assert.equal(top.total, 8)
    assert.deepEqual(Object.keys(top.entries[0]).sort(), ['author', 'at', 'entityId', 'id', 'kind', 'label', 'op', 'undoneBy'].sort())
    assert.ok(!('before' in top.entries[0]))
    assert.match(top.text, /newest first/)

    const small = await tools.crm_list_changes.execute({ limit: 2 })
    assert.equal(small.entries.length, 2)
    assert.equal((await tools.crm_list_changes.execute({ limit: 9999 })).entries.length, Math.min(50, top.total))

    const people = await tools.crm_list_changes.execute({ author: 'person' })
    assert.ok(people.entries.length >= 1 && people.entries.every((e) => e.author === 'person'))
    const ct2 = await tools.crm_list_changes.execute({ entityId: 'ct_2', limit: 50 })
    assert.ok(ct2.entries.every((e) => e.entityId === 'ct_2'))
    const undoneRow = ct2.entries.find((e) => e.id === a.changeId)
    assert.ok(undoneRow.undoneBy)
    assert.match(ct2.text, /undone by chg_/)
    assert.equal((await tools.crm_list_changes.execute({ kind: 'company' })).text, 'No changes recorded.')

    const withValues = await tools.crm_list_changes.execute({ entityId: 'ct_4', includeValues: true })
    assert.equal(withValues.entries[0].before.role, 'CTO')
    assert.equal(withValues.entries[0].after.role, 'CEO')
    assert.ok(!('before' in (await tools.crm_list_changes.execute({ entityId: 'ct_4', includeValues: 'true' })).entries[0]))

    for (const args of [null, undefined, 'x', 5, [], { limit: 'a' }, { kind: 5 }, { author: {} }, { entityId: ['x'] }, { includeValues: 1 }]) {
      assert.equal((await tools.crm_list_changes.execute(args)).ok, true, JSON.stringify(args))
    }
  } finally { t.done() }
})

test('the journal routes: list with a query, undo with the right status for each refusal, and the author is the person', () => {
  const t = fresh()
  try {
    const a = updateContact(t.file, 'ct_2', { stage: 'Proposal' }, { author: 'kaby' })
    const b = deleteContact(t.file, 'ct_6', { author: 'kaby' })
    const get = (query) => handleCrmRequest(t.file, 'GET', '/kybernos/crm/journal', null, { query })

    const list = get({ limit: '2' })
    assert.equal(list.status, 200)
    assert.equal(list.body.ok, true)
    assert.equal(list.body.entries.length, 2)
    assert.equal(list.body.entries[0].id, b.changeId)
    assert.equal(get({ author: 'kaby', kind: 'contact', entityId: 'ct_6' }).body.entries.length, 1)
    assert.equal(get({ offset: '1', limit: '1' }).body.entries[0].id, a.changeId)
    for (const q of [undefined, null, 'x', [], { limit: 'abc' }, { limit: ['1'] }, { kind: {} }, { author: '' }, { offset: '-9' }, { limit: '1e99' }]) {
      assert.equal(get(q).status, 200, JSON.stringify(q))
    }
    assert.equal(handleCrmRequest(t.file, 'GET', '/kybernos/crm/journal/', null).status, 200, 'a trailing slash is the list')
    assert.equal(handleCrmRequest(t.file, 'POST', '/kybernos/crm/journal', {}, {}).status, 405)
    assert.equal(handleCrmRequest(t.file, 'DELETE', '/kybernos/crm/journal', null, {}).status, 405)

    const undoUrl = (id) => '/kybernos/crm/journal/' + encodeURIComponent(id) + '/undo'
    assert.equal(handleCrmRequest(t.file, 'GET', undoUrl(b.changeId), null, {}).status, 405)
    assert.equal(handleCrmRequest(t.file, 'PATCH', undoUrl(b.changeId), {}, {}).status, 405)

    const ok = handleCrmRequest(t.file, 'POST', undoUrl(b.changeId), {}, { author: 'person' })
    assert.equal(ok.status, 200)
    assert.equal(ok.body.ok, true)
    assert.equal(ok.body.undone, b.changeId)
    assert.ok(Array.isArray(ok.body.data.contacts) && ok.body.data.contacts.some((c) => c.id === 'ct_6'))
    assert.equal(last(t.file).author, 'person')
    assert.equal(last(t.file).undoOf, b.changeId)

    assert.equal(handleCrmRequest(t.file, 'POST', undoUrl(b.changeId), {}, {}).status, 409, 'already undone')
    assert.equal(handleCrmRequest(t.file, 'POST', undoUrl('chg_missing'), {}, {}).status, 404)
    assert.equal(handleCrmRequest(t.file, 'POST', '/kybernos/crm/journal/%E0%A4%A/undo', {}, {}).status, 400, 'a malformed escape is a 400, not a throw')
    assert.equal(handleCrmRequest(t.file, 'POST', undoUrl('../../x'), {}, {}).status, 400)
    assert.equal(handleCrmRequest(t.file, 'POST', undoUrl('a b'), {}, {}).status, 400)
    assert.equal(handleCrmRequest(t.file, 'POST', '/kybernos/crm/journal/undo', {}, {}).status, 404)
    assert.equal(handleCrmRequest(t.file, 'POST', '/kybernos/crm/journal//undo', {}, {}).status, 404)

    updateContact(t.file, 'ct_2', { stage: 'Customer' }, { author: 'person' })
    const bytes = t.bytes()
    const stale = handleCrmRequest(t.file, 'POST', undoUrl(a.changeId), {}, { author: 'person' })
    assert.equal(stale.status, 409)
    assert.equal(stale.body.error, 'changed_since')
    assert.equal(stale.body.current.stage, 'Customer')
    assert.equal(t.bytes(), bytes)

    // A sync entry is listed but not undoable (409), never a 500.
    mergeAssetEventsIntoCrm(t.file, [{ id: 'ev-z', kind: 'call', direction: 'inbound', remote_address: '+33699999999', subject: 'Call note', status: 'completed', created_at: '2026-12-02T14:32:25.510Z' }])
    const sync = get({ kind: 'sync' }).body.entries[0]
    assert.equal(handleCrmRequest(t.file, 'POST', undoUrl(sync.id), {}, {}).status, 409)
    assert.equal(handleCrmRequest(t.file, 'POST', undoUrl(sync.id), {}, {}).body.error, 'not_undoable')
  } finally { t.done() }
})

test('the wiring: index.js serves the journal routes with the query, the host bridge forwards both actions, the CRM dashboard leads to Changes', () => {
  const here = new URL('.', import.meta.url).pathname
  const indexSrc = readFileSync(join(here, 'index.js'), 'utf8')
  assert.match(indexSrc, /path:\s*'\/kybernos\/crm\/journal'/)
  assert.equal((indexSrc.match(/path:\s*'\/kybernos\/crm\/journal'/g) || []).length, 2, 'exact and prefix (for /journal/:id/undo)')
  assert.match(indexSrc, /handleCrmRequest\(filePath, req\.method, pathname, body, \{ author: 'person', query: Object\.fromEntries\(parsedUrl\.searchParams\) \}\)/)
  const clientSrc = readFileSync(join(here, 'client.js'), 'utf8')
  assert.match(clientSrc, /action === 'crm:journal'/)
  assert.match(clientSrc, /action === 'crm:undo'/)
  assert.match(clientSrc, /\/kybernos\/crm\/journal\/' \+ encodeURIComponent\(String\(payload\.id \|\| ''\)\) \+ '\/undo'/)
  const page = readFileSync(join(here, 'apps/crm/index.html'), 'utf8')
  assert.match(page, /tile\('changes', [^]{0,2000}data-go="changes"/)
  assert.match(page, /bridgeCall\('crm:journal'/)
  assert.match(page, /bridgeCall\('crm:undo'/)
  assert.match(page, /ui\.page === 'changes'/)
})

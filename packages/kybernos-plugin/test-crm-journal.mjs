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
  upsertContact
} from './crm-store.mjs'

/** A throw-away data file whose bytes are already what the store writes (a first write normalises the seed). */
function fresh () {
  const dir = mkdtempSync(join(tmpdir(), 'kb-crm-journal-test-'))
  const file = join(dir, 'crm-data.json')
  readCrmData(file)
  updateContact(file, 'ct_1', { needsAction: true }, { author: 'person' })
  const bytes = () => readFileSync(file, 'utf8')
  return { dir, file, bytes, done: () => rmSync(dir, { recursive: true, force: true }) }
}

const journalLines = (file) => readFileSync(crmJournalPath(file), 'utf8').split('\n').filter(Boolean)
const last = (file) => listJournal(file, { limit: 1 }).entries[0]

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
    assert.deepEqual(readdirSync(dir).sort(), ['crm.journal.jsonl', 'crm.json'])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

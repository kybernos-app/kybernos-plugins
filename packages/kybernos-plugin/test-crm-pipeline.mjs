// CRM deals and planned tasks through handleCrmRequest, on throw-away files only.
// Run: node --test packages/kybernos-plugin/test-crm-pipeline.mjs

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handleCrmRequest, writeCrmData } from './crm-store.mjs'

const PLANNED_SOURCES = ['plan_call', 'plan_followup', 'plan_meeting', 'plan_task']

function fresh (t) {
  const dir = mkdtempSync(join(tmpdir(), 'kb-crm-pipeline-test-'))
  const file = join(dir, 'crm-data.json')
  writeCrmData(file, {
    version: 1,
    companies: [{
      id: 'co_test', name: 'Example Company', domain: '', industry: 'Testing',
      workspaceLine: '', size: '', location: '', arr: 1000
    }],
    contacts: [{
      id: 'ct_test', name: 'Example Contact', role: 'Buyer', companyId: 'co_test',
      email: '', phone: '', stage: 'Lead', dealValue: 500, agent: 'Test Agent',
      needsAction: false, lastTouch: '2026-12-01'
    }],
    activities: []
  })
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, file }
}

const call = (file, method, path, body, opts = {}) =>
  handleCrmRequest(file, method, path, body, { author: 'person', ...opts })

const dataOf = (file) => {
  const res = call(file, 'GET', '/kybernos/crm/data')
  assert.equal(res.status, 200)
  return res.body
}

const dealBody = (overrides = {}) => ({
  title: 'Example Deal', contactId: 'ct_test', companyId: 'co_test',
  stage: 'Qualified', amount: 1200, odds: 40, notes: 'Initial scope',
  ...overrides
})

test('deals: create, full edit, stale revision, invalid links/odds, Won 100 and Lost 0', (t) => {
  const { file } = fresh(t)
  const created = call(file, 'POST', '/kybernos/crm/deals', dealBody())
  assert.equal(created.status, 200, JSON.stringify(created.body))
  assert.equal(created.body.ok, true)
  assert.equal(typeof created.body.deal.id, 'string')
  assert.equal(typeof created.body.deal.revision, 'string')
  assert.equal(typeof created.body.changeId, 'string')
  assert.equal(created.body.deal.stage, 'Qualified')
  assert.equal(created.body.deal.odds, 40)
  assert.equal(created.body.data.deals.length, 1)
  const original = created.body.deal

  const edited = call(file, 'POST', '/kybernos/crm/deals', {
    ...original, amount: 1500, odds: 55, notes: 'Updated scope'
  })
  assert.equal(edited.status, 200, JSON.stringify(edited.body))
  assert.equal(edited.body.deal.id, original.id)
  assert.equal(edited.body.deal.amount, 1500)
  assert.equal(edited.body.deal.odds, 55)
  assert.equal(edited.body.deal.notes, 'Updated scope')
  assert.notEqual(edited.body.deal.revision, original.revision)

  const stale = call(file, 'POST', '/kybernos/crm/deals', {
    ...original, amount: 999
  })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.ok, false)
  assert.equal(dataOf(file).deals.find((d) => d.id === original.id).amount, 1500)

  for (const bad of [
    { contactId: 'ct_missing' },
    { companyId: 'co_missing' },
    { odds: -1 },
    { odds: 101 }
  ]) {
    const res = call(file, 'POST', '/kybernos/crm/deals', dealBody(bad))
    assert.equal(res.status, 400, JSON.stringify(bad))
    assert.equal(res.body.ok, false)
  }
  assert.equal(dataOf(file).deals.length, 1)

  const won = call(file, 'POST', '/kybernos/crm/deals', {
    ...edited.body.deal, stage: 'Won', odds: 25
  })
  assert.equal(won.status, 200, JSON.stringify(won.body))
  assert.equal(won.body.deal.stage, 'Won')
  assert.equal(won.body.deal.odds, 100)

  const lost = call(file, 'POST', '/kybernos/crm/deals', {
    ...won.body.deal, stage: 'Lost', odds: 90
  })
  assert.equal(lost.status, 200, JSON.stringify(lost.body))
  assert.equal(lost.body.deal.stage, 'Lost')
  assert.equal(lost.body.deal.odds, 0)
})

test('deals: multiple rows reload, journal/undo works, and the legacy contact is preserved', (t) => {
  const { file } = fresh(t)
  const legacy = dataOf(file).contacts.find((c) => c.id === 'ct_test')
  const first = call(file, 'POST', '/kybernos/crm/deals', dealBody({ title: 'First Example Deal', stage: 'Lead', amount: 800, odds: 20 }))
  assert.equal(first.status, 200, JSON.stringify(first.body))
  const second = call(file, 'POST', '/kybernos/crm/deals', dealBody({ title: 'Second Example Deal', stage: 'Proposal', amount: 2400, odds: 65 }))
  assert.equal(second.status, 200, JSON.stringify(second.body))

  const loaded = dataOf(file)
  assert.deepEqual(loaded.deals.map((d) => d.id).sort(), [first.body.deal.id, second.body.deal.id].sort())
  assert.equal(loaded.deals.every((d) => d.contactId === 'ct_test'), true)
  assert.deepEqual(loaded.contacts.find((c) => c.id === 'ct_test'), legacy)
  assert.equal(loaded.contacts.find((c) => c.id === 'ct_test').dealValue, 500)

  const updated = call(file, 'POST', '/kybernos/crm/deals', {
    ...first.body.deal, amount: 2000, notes: 'Revised'
  })
  assert.equal(updated.status, 200, JSON.stringify(updated.body))
  const filtered = call(file, 'GET', '/kybernos/crm/journal', null, {
    query: { kind: 'deal', entityId: first.body.deal.id }
  })
  assert.equal(filtered.status, 200)
  const ids = filtered.body.entries.map((e) => e.id)
  assert.equal(ids.includes(first.body.changeId), true)
  assert.equal(ids.includes(updated.body.changeId), true)

  const undoUpdate = call(file, 'POST', `/kybernos/crm/journal/${updated.body.changeId}/undo`, {})
  assert.equal(undoUpdate.status, 200, JSON.stringify(undoUpdate.body))
  assert.equal(dataOf(file).deals.find((d) => d.id === first.body.deal.id).amount, 800)

  const undoCreate = call(file, 'POST', `/kybernos/crm/journal/${first.body.changeId}/undo`, {})
  assert.equal(undoCreate.status, 200, JSON.stringify(undoCreate.body))
  const afterUndo = dataOf(file)
  assert.deepEqual(afterUndo.deals.map((d) => d.id), [second.body.deal.id])
  assert.deepEqual(afterUndo.contacts.find((c) => c.id === 'ct_test'), legacy)
})

test('activities: planned task sources, done/reopen, invalid time/status, lastTouch unchanged', (t) => {
  const { file } = fresh(t)
  const legacy = dataOf(file).contacts.find((c) => c.id === 'ct_test')
  const planned = []
  for (const source of PLANNED_SOURCES) {
    const res = call(file, 'POST', '/kybernos/crm/activities', {
      type: 'task', source,
      time: '2026-12-20T09:00:00.000Z', status: 'planned',
      body: 'Prepare the next step', contactId: 'ct_test'
    })
    assert.equal(res.status, 200, source + ': ' + JSON.stringify(res.body))
    assert.equal(res.body.ok, true)
    assert.equal(res.body.activity.type, 'task')
    assert.equal(res.body.activity.source, source)
    assert.equal(res.body.activity.status, 'planned')
    assert.equal(res.body.activity.time, '2026-12-20T09:00:00.000Z')
    planned.push(res.body.activity)
  }
  assert.equal(dataOf(file).activities.length, PLANNED_SOURCES.length)

  const first = planned[0]
  const done = call(file, 'PATCH', `/kybernos/crm/activities/${first.id}`, { status: 'done' })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.equal(done.body.activity.status, 'done')
  const reopened = call(file, 'PATCH', `/kybernos/crm/activities/${first.id}`, { status: 'planned' })
  assert.equal(reopened.status, 200, JSON.stringify(reopened.body))
  assert.equal(reopened.body.activity.status, 'planned')

  const badTime = call(file, 'POST', '/kybernos/crm/activities', {
    type: 'task', source: 'plan_task',
    time: 'not-a-date', status: 'planned',
    body: 'Prepare the next step', contactId: 'ct_test'
  })
  assert.equal(badTime.status, 400, JSON.stringify(badTime.body))
  const badStatus = call(file, 'POST', '/kybernos/crm/activities', {
    type: 'task', source: 'plan_task',
    time: '2026-12-20T09:00:00.000Z', status: 'waiting',
    body: 'Prepare the next step', contactId: 'ct_test'
  })
  assert.equal(badStatus.status, 400, JSON.stringify(badStatus.body))
  const badPatch = call(file, 'PATCH', `/kybernos/crm/activities/${first.id}`, { status: 'waiting' })
  assert.equal(badPatch.status, 400, JSON.stringify(badPatch.body))

  const loaded = dataOf(file)
  assert.equal(loaded.activities.length, PLANNED_SOURCES.length)
  assert.equal(loaded.activities.find((a) => a.id === first.id).status, 'planned')
  assert.deepEqual(loaded.contacts.find((c) => c.id === 'ct_test'), legacy)
  assert.equal(loaded.contacts.find((c) => c.id === 'ct_test').lastTouch, '2026-12-01')
})


test('pipeline uses the shared displays and excludes closed deals from both totals', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const page = read('./apps/crm/index.html')
  assert.ok(page.includes(read('../kybernos-db/screens/display.js').match(/function docDisplay\([\s\S]*?\n}/)[0]))
  const render = new Function('db','docDisplay','esc','fmtMoney','contactById','companyById',
    page.slice(page.indexOf('  const dealStages ='),page.indexOf('  function planRow(')) + 'return renderDeals()')
  const html = render({contacts:[{dealValue:999}], deals:[dealBody(),dealBody({stage:'Won',odds:100}),dealBody({stage:'Lost',odds:0})]},
    () => '', String, String, () => null, () => null)
  assert.match(html,/Open pipeline<\/span><b>1200<\/b>/)
  assert.match(html,/Weighted forecast<\/span><b>480<\/b>/)
  assert.match(html,/not included.*999/)
})

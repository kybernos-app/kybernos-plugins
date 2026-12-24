import test from 'node:test'
import assert from 'node:assert/strict'
import { projectLab } from './lib-project-gate-test.mjs'

const path = '/kybernos-db/project-assignment'
const unix = { skip: process.platform === 'win32' }
async function session (lab, role, endpoint = path) {
  const login = await fetch(lab.link(role))
  assert.equal(login.status, 200)
  const cookie = login.headers.getSetCookie().map(s => s.split(';')[0]).join('; ')
  const headers = { cookie, origin: lab.origin, 'content-type': 'application/json' }
  return {
    read: async () => (await fetch(lab.origin + '/kybernos-db/projects', { headers })).json(),
    post: (body, extra) => fetch(lab.origin + endpoint, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) }),
  }
}

const editPath = '/kybernos-db/project-edit'

test('Task deadlines are distinct from hidden fields and project end dates through Gate', unix, async t => {
  const lab = await projectLab(true, false, true, false, false, null, { calendar: true, hideDue: true }); t.after(lab.close)
  const owner = await (await session(lab, 'owner')).read()
  const reader = await (await session(lab, 'reader')).read()
  assert.deepEqual(owner.tasks.map(r => r.values.due_date).sort(), ['2028-02-01', '2028-02-09', '2028-02-29', '2028-02-29', '2028-03-01', null])
  assert.equal(reader.tasks.length, 6)
  assert.ok(reader.tasks.every(r => r.values.title && !Object.hasOwn(r.values, 'due_date')))
  assert.ok(reader.projects.every(r => r.values.end_date === '2028-02-14'))
  assert.doesNotMatch(JSON.stringify(reader), /2028-02-29|2028-03-01/)
  assert.ok(lab.unchanged())
})

const create = { action: 'preview', object: 'project', op: 'create', values: { title: 'Launch', progress: 0 } }
const approval = token => ({ action: 'confirm', token, confirm: true })

test('Owner-only suggestions through Gate: no model access for readers, no supplied patch, exact reopen', unix, async t => {
  const { proposeProjectView } = await import('../packages/kybernos-plugin/project-view-native.mjs')
  const requests = []
  const propose = opts => {
    requests.push(Object.keys(opts).sort())
    return proposeProjectView({ ...opts, selectModel: () => ({ provider: 'fake', model: 'fake' }), llm: { async * stream () {
      yield { type: 'text-delta', text: JSON.stringify({ name: 'Risk', mode: 5, filters: [['statut', '=', 'À risque']], sort: [['budget', -1]] }) }
    } } })
  }
  const lab = await projectLab(true, false, false, false, false, propose); t.after(lab.close)
  const endpoint = '/kybernos-db/project-views'
  const owner = await session(lab, 'owner', endpoint), reader = await session(lab, 'reader', endpoint)
  const send = async (input, who = owner) => (await who.post(input)).json()
  const ask = { action: 'preview', text: 'Budget' }
  const data = await owner.read()
  assert.equal(data.viewSuggestions, true); assert.deepEqual(data.savedViews, [])
  assert.equal((await reader.read()).viewSuggestions, undefined)
  for (const extra of [{ actor: 'owner' }, { view: {} }, { model: 'other' }, { text: 'a'.repeat(701) }]) assert.equal((await send({ ...ask, ...extra })).ok, false)
  assert.equal((await send(ask, reader)).ok, false); assert.deepEqual(requests, [])
  const a = await send(ask); assert.equal(a.ok, true, a.error)
  assert.deepEqual(requests, [['signal', 'text']]); assert.deepEqual(a.ids.map(id => data.projects.find(p => p.id === id).values.budget), [24000, 17293])
  assert.ok((await send({ action: 'cancel', token: a.token })).ok); assert.equal((await send(approval(a.token))).ok, false)
  const b = await send(ask); lab.access.allowed = false
  assert.equal((await send(approval(b.token))).ok, false); lab.access.allowed = true
  assert.equal((await send(approval(b.token))).ok, false)
  const c = await send(ask); const saved = await send(approval(c.token))
  assert.ok(saved.id, saved.error); assert.equal((await send(approval(c.token))).ok, false)
  assert.deepEqual((await owner.read()).savedViews, [{ id: saved.id, name: 'Risk' }])
  const open = { action: 'open', id: saved.id }
  assert.deepEqual(await send(open), { ok: true, view: a.view, ids: a.ids })
  assert.equal((await send(open, reader)).ok, false); lab.revokeOwner(); assert.equal((await send(open)).ok, false)
})

test('Only visible form hints cross Gate; previews enforce the resulting row and catalogue version', unix, async t => {
  const lab = await projectLab(true, true, true, false, true); t.after(lab.close)
  const edits = await session(lab, 'owner', editPath); const assignments = await session(lab, 'owner')
  const reader = await session(lab, 'reader', editPath)
  const data = await edits.read()
  assert.equal((await reader.read()).hints, undefined)
  assert.doesNotMatch(JSON.stringify(data), /Server only|beforeUpdate|beforeCreate/)
  assert.deepEqual(data.hints.project.object.fields, [{ key: 'progress', type: 'number' }])
  assert.deepEqual(data.hints.project.rules.map(r => r.id), ['open', 'edit'])
  assert.equal(data.hints.project_task.rules[0].id, 'task')
  const id = n => data.projects.find(p => p.values.progress === n).id
  const assign = n => ({ action: 'preview', field: 'responsible', id: id(n), person: 'member-001' })
  for (const [door, input] of [[edits, { ...create, values: { title: 'Denied', progress: 13 } }], [edits, { ...create, op: 'update', id: id(100), values: { title: 'Denied' } }], [assignments, assign(100)]]) {
    const result = await (await door.post(input)).json()
    assert.equal(result.ok, false); assert.equal(result.token, undefined); assert.doesNotMatch(JSON.stringify(result), /Server only/)
  }
  const a = await (await assignments.post(assign(42))).json(); const b = await (await edits.post(create)).json()
  assert.ok(a.token && b.token); assert.ok(lab.unchanged())
  lab.disableRules()
  assert.equal((await assignments.post(approval(a.token))).ok, false)
  assert.equal((await edits.post(approval(b.token))).ok, false)
  assert.equal((await edits.read()).hints.project, undefined); assert.equal(lab.changes(), 0)
})

for (const enabled of [false, true]) test(`Project edits require both opt-ins: gate=${enabled}, edit=${!enabled}`, unix, async t => {
  const lab = await projectLab(enabled, true, !enabled); t.after(lab.close)
  const owner = await session(lab, 'owner', editPath)
  assert.equal((await owner.read()).edits, undefined)
  assert.equal((await owner.post(create)).status, enabled ? 404 : 403)
  assert.equal(lab.unchanged(), true)
})

test('Only scoped customer names cross Gate; losing visibility invalidates a preview', unix, async t => {
  const lab = await projectLab(true, false, true, true); t.after(lab.close)
  const owner = await session(lab, 'owner', editPath); const reader = await session(lab, 'reader', editPath)
  const data = await owner.read()
  assert.equal((await reader.read()).customers, undefined)
  assert.deepEqual(data.customers.map(c => c.name), ['Studio Azur', 'Maison Alba', 'Maison Alba'])
  assert.ok(data.customers.every(c => Object.keys(c).sort().join() === 'id,name'))
  const input = { ...create, values: { ...create.values, customer: data.customers[1].id } }
  const draft = await (await owner.post(input)).json()
  assert.deepEqual(draft.customerNames, { before: null, after: 'Maison Alba' })
  lab.access.visible = false
  assert.equal((await owner.post(approval(draft.token))).ok, false)
  assert.equal((await owner.post(input)).ok, false); assert.ok(lab.unchanged())
  lab.access.allowed = false
  assert.equal((await owner.read()).customers, undefined)
})

test('Edit-only host: create and edit a linked pair once, without assignment rights', unix, async t => {
  const lab = await projectLab(true, false, true); t.after(lab.close)
  const owner = await session(lab, 'owner', editPath); const reader = await session(lab, 'reader', editPath)
  const data = await owner.read()
  assert.ok(data.edits.project.create.includes('title')); assert.ok(!data.edits.project_task.update.includes('project'))
  assert.equal(data.customers, undefined); assert.ok(!data.edits.project.create.includes('customer'))
  assert.equal(data.assignments, undefined); assert.equal((await reader.read()).edits, undefined)
  assert.equal((await reader.post(create)).ok, false)
  for (const extra of [{ actor: 'fixture-owner' }, { db: data.db }, { id: null }, { op: 'delete' }, { values: { title: 'Other', responsible: 'member-001' } }]) assert.equal((await owner.post({ ...create, ...extra })).ok, false)
  for (const headers of [{ origin: 'https://other.invalid' }, { 'content-type': 'application/jsonp' }]) assert.equal((await owner.post(create, headers)).ok, false)
  const draft = async input => {
    const r = await owner.post(input); assert.equal(r.headers.get('cache-control'), 'no-store')
    const p = await r.json(); assert.equal(p.ok, true, p.error); assert.deepEqual(p.after, input.values)
    return p.token
  }
  const save = async token => {
    const results = await Promise.all([owner.post(approval(token)), owner.post(approval(token))])
    assert.equal(results.filter(r => r.ok).length, 1)
    return (await results.find(r => r.ok).json()).id
  }
  const cancelled = await draft(create)
  assert.equal((await owner.post({ action: 'cancel', token: cancelled })).ok, true)
  assert.equal((await owner.post(approval(cancelled))).ok, false)
  const token = await draft(create); assert.equal((await reader.post(approval(token))).ok, false)
  assert.equal((await owner.post({ ...approval(token), values: { title: 'Other' } })).ok, false)
  assert.ok(lab.unchanged())
  const project = await save(token)
  const task = await save(await draft({ ...create, object: 'project_task', values: { title: 'Prepare', project } }))
  const change = { ...create, op: 'update', id: project, values: { progress: 65 } }
  await save(await draft(change))
  await save(await draft({ ...change, object: 'project_task', id: task, values: { status: 'done' } }))
  const after = await owner.read()
  assert.equal(after.projects.length, data.projects.length + 1); assert.equal(after.tasks.length, data.tasks.length + 1)
  assert.equal(after.projects.find(p => p.id === project).values.progress, 65)
  const row = after.tasks.find(p => p.id === task).values
  assert.equal(row.project, project); assert.equal(row.status, 'done')
  const stale = await draft({ ...change, values: { progress: 80 } }); lab.revokeOwner()
  assert.equal((await owner.post(approval(stale))).ok, false); assert.equal(lab.changes(), 2)
})

test('An assignment and an edit never share approvals or overwrite a later change', unix, async t => {
  const lab = await projectLab(true, true, true); t.after(lab.close)
  const edits = await session(lab, 'owner', editPath); const assignments = await session(lab, 'owner')
  const id = (await edits.read()).projects[0].id
  const a = await (await assignments.post({ action: 'preview', field: 'responsible', id, person: 'member-001' })).json()
  const e = await (await edits.post({ ...create, op: 'update', id, values: { progress: 71 } })).json()
  assert.ok(a.ok && e.ok)
  assert.equal((await edits.post(approval(a.token))).ok, false); assert.equal((await assignments.post(approval(e.token))).ok, false)
  assert.ok(lab.unchanged()); assert.ok((await assignments.post(approval(a.token))).ok)
  assert.equal((await edits.post(approval(e.token))).status, 409); assert.equal(lab.changes(), 1)
})

test('The default dedicated reader has no assignment endpoint or directory', unix, async t => {
  const lab = await projectLab(); t.after(lab.close)
  const owner = await session(lab, 'owner')
  assert.equal((await owner.read()).assignments, undefined)
  assert.equal((await owner.post({ action: 'preview' })).status, 404)
})

test('A disabled Project Gate never signs assignments even when the host offers them', unix, async t => {
  const lab = await projectLab(false, true); t.after(lab.close)
  const owner = await session(lab, 'owner')
  assert.equal((await owner.post({ action: 'preview' })).status, 403)
  assert.deepEqual(lab.seen.at(-1), [path, false])
  assert.equal(lab.unchanged(), true)
})

test('Gate: assignment previews, cancellation and repeated confirmations on a disposable base', unix, async t => {
  const lab = await projectLab(true, true); t.after(lab.close)
  const owner = await session(lab, 'owner'); const reader = await session(lab, 'reader')
  const data = await owner.read()
  assert.deepEqual(data.assignments.fields, ['responsible', 'assignee'])
  assert.deepEqual(data.assignments.people.map(p => p.id), ['member-001', 'member-002'])
  assert.doesNotMatch(JSON.stringify(await reader.read()), /assignments|Lina Martin|Sam Noël/)
  const preview = { action: 'preview', field: 'responsible', id: data.projects[0].id, person: 'member-001' }
  const confirm = token => ({ action: 'confirm', confirm: true, token })
  assert.equal((await reader.post(preview)).status, 403)
  assert.equal((await owner.post({ ...preview, actor: 'fixture-owner' })).status, 400)
  assert.equal((await owner.post(preview, { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await owner.post(preview, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await owner.post({ ...preview, person: 'member-003' })).ok, false)
  const start = async () => {
    const response = await owner.post(preview)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const p = await response.json(); assert.equal(p.ok, true, p.error)
    assert.deepEqual([p.id, p.before, p.after], [preview.id, null, preview.person])
    return p.token
  }
  const cancelled = await start()
  assert.equal((await reader.post({ action: 'cancel', token: cancelled })).ok, false)
  assert.equal((await owner.post({ action: 'cancel', token: cancelled })).ok, true)
  assert.equal((await owner.post(confirm(cancelled))).ok, false)
  for (const key of ['allowed', 'active', 'visible']) {
    const token = await start()
    lab.access[key] = false
    assert.equal((await owner.post(confirm(token))).ok, false)
    lab.access[key] = true
    assert.equal((await owner.post(confirm(token))).ok, false)
  }
  const token = await start()
  assert.equal((await owner.post({ ...confirm(token), person: 'member-002' })).ok, false)
  assert.equal(lab.unchanged(), true)
  const attempts = await Promise.all([owner.post(confirm(token)), owner.post(confirm(token))])
  assert.equal(attempts.filter(r => r.ok).length, 1)
  assert.equal(lab.changes(), 1)
  assert.equal((await owner.read()).projects.find(p => p.id === preview.id).values.responsible, preview.person)
  const next = await (await owner.post({ ...preview, person: null })).json()
  assert.equal(next.ok, true)
  lab.revokeOwner()
  assert.equal((await owner.post(confirm(next.token))).ok, false)
  assert.equal(lab.changes(), 1)
})

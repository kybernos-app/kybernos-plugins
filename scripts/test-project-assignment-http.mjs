import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { projectPreferenceStore } from '../packages/kybernos-db/modules/project-preferences.mjs'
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

const discussionPath = '/kybernos-db/project-discussion'
test('Discussion binds audience, sender and record, rolls back a changed audience and deduplicates retries', unix, async t => {
  const lab = await projectLab(true, false, false, false, false, null, { chat: true, hideDue: true }); t.after(lab.close)
  const owner = await session(lab, 'owner', discussionPath), reader = await session(lab, 'reader', discussionPath)
  const data = await reader.read()
  assert.equal(data.discussion, true)
  const id = data.projects[0].id
  const read = { action: 'read', object: 'project', id }
  const task = { action: 'read', object: 'project_task', id: data.tasks.find(r => r.values.project === id).id }
  const send = async (input, who = owner) => (await who.post(input)).json()
  const initial = await send(read)
  const { audience } = initial
  assert.match(audience, /^[a-f0-9]{64}$/)
  assert.deepEqual(initial, { ok: true, object: 'project', id, audience, post: true, participants: ['Lina Martin', 'Sam Noël'], messages: [], more: false })
  const post = { ...read, action: 'post', audience, nonce: randomUUID(), text: 'Check <example> @Kaby' }
  for (const bad of [{ sender: 'fixture-owner' }, { text: '' }, { text: 'x'.repeat(1001) }, { text: 'a\u0000b' }, { nonce: 'one' }, { participants: [] }]) assert.equal((await send({ ...post, ...bad })).error, 'invalid')
  for (const bad of [{ audience: 'fake' }, { id: data.projects[1].id }, { object: task.object, id: task.id }]) assert.equal((await send({ ...post, ...bad })).error, 'forbidden')
  assert.equal((await send(post, reader)).error, 'forbidden')
  assert.equal(lab.access.messages(), 0)
  const [a, b] = await Promise.all([send(post), send(post)])
  assert.deepEqual(a, b); assert.equal(lab.access.messages(), 1)
  assert.deepEqual(a.messages, [{ author: 'Lina Martin', text: post.text, at: a.messages[0].at }])
  assert.deepEqual(await send(read, reader), { ...a, post: false })
  assert.equal((await send({ ...post, text: 'replaced' })).error, 'invalid')
  assert.deepEqual((await send(task)).messages, [])
  lab.access.allowed = false
  assert.equal((await send(read)).post, false)
  assert.equal((await send(post)).error, 'forbidden')
  lab.access.allowed = true
  const people = lab.access.people
  lab.access.people = people.slice(0, 1)
  assert.equal((await send(read, reader)).error, 'forbidden')
  assert.deepEqual((await send(read)).messages, [])
  assert.equal((await send(post)).error, 'forbidden')
  lab.access.people = [people[0], { ...people[1], name: people[0].name }]
  assert.equal((await send(read)).error, 'forbidden')
  lab.access.people = people
  lab.access.rotate = true
  assert.equal((await send({ ...post, nonce: randomUUID() })).error, 'forbidden')
  assert.equal(lab.access.messages(), 1)
  lab.access.rotate = false
  assert.deepEqual((await send(read)).messages, [])
  const next = (await send(task)).audience
  let latest
  for (let i = 0; i < 31; i++) latest = await send({ ...task, action: 'post', audience: next, text: String(i), nonce: randomUUID() })
  assert.equal(latest.more, true)
  assert.deepEqual(latest.messages.map(m => m.text), Array.from({ length: 30 }, (_, i) => String(i + 1)))
  lab.access.publishing = true
  assert.equal((await send(task)).error, 'forbidden')
  lab.access.publishing = false; lab.revokeOwner()
  assert.equal((await send(task)).error, 'forbidden')
  assert.equal((await send(task, reader)).error, 'forbidden')
  assert.equal(lab.access.messages(), 32); assert.ok(lab.unchanged())
})

test('Discussion requires Gate opt-in and permission for the specific record', unix, async t => {
  const lab = await projectLab(true, false, false, false, false, null, { chat: true }); t.after(lab.close)
  const reader = await session(lab, 'reader', discussionPath), owner = await session(lab, 'owner', discussionPath)
  const task = (await owner.read()).tasks[0]
  const request = { action: 'read', object: 'project_task', id: task.id }
  assert.equal((await (await reader.post(request)).json()).error, 'forbidden')
  assert.equal((await (await owner.post(request)).json()).error, 'forbidden', 'one participant cannot see this task')
  lab.access.people = lab.access.people.slice(0, 1)
  assert.equal((await (await owner.post(request)).json()).ok, true)
  await lab.close()
  const off = await projectLab(false, false, false, false, false, null, { chat: true }); t.after(off.close)
  const other = await session(off, 'owner', discussionPath)
  assert.equal((await (await other.post(request)).json()).error, 'forbidden')
  assert.deepEqual(off.seen.at(-1), [discussionPath, false])
})

const activityPath = '/kybernos-db/project-activity'
test('Activity filters before limiting; no hidden fields, values, identities, or global sequence', unix, async t => {
  const lab = await projectLab(true, false, false, false, false, null, { history: true, hideDue: true }); t.after(lab.close)
  const owner = await session(lab, 'owner', activityPath), reader = await session(lab, 'reader', activityPath)
  const data = await reader.read()
  assert.equal(data.activity, true)
  const id = data.projects.find(p => p.values.progress === 51).id
  const task = data.tasks.find(row => row.values.project === id).id
  const request = { action: 'read', object: 'project', id }
  const send = async (input, who = reader) => (await who.post(input)).json()
  const get = async (who, object, id, more) => {
    const result = await send({ action: 'read', object, id }, who)
    assert.deepEqual(result, { ok: true, object, id, more, events: result.events })
    assert.doesNotMatch(JSON.stringify(result.events), /Private operator|Revue du dossier/)
    return result.events.map(({ kind, at, fields, ...extra }) => {
      assert.deepEqual(extra, {}); assert.equal(new Date(at).toISOString(), at)
      return [kind, ...fields]
    })
  }
  assert.deepEqual(await get(reader, 'project', id, false), [['restore'], ['delete'], ['update', 'progress'], ['create']])
  assert.deepEqual(await get(owner, 'project', id, true), Array(20).fill(['update', 'budget']))
  assert.deepEqual(await get(reader, 'project_task', task, false), [['update', 'status'], ['create']])
  assert.deepEqual(await get(owner, 'project_task', task, false), [['update', 'status'], ['update', 'due_date'], ['create']])
  for (const bad of [{ actor: 'fixture-owner' }, { fields: ['budget'] }, { object: 'contact' }, { action: 'confirm' }, { id: 'bad' }]) assert.equal((await send({ ...request, ...bad })).error, 'invalid')
  for (const other of [task, '0'.repeat(26)]) assert.deepEqual(await send({ ...request, id: other }), { ok: false, error: 'forbidden' })
  lab.access.publishing = true
  assert.equal((await send(request)).error, 'forbidden')
  lab.access.publishing = false; lab.access.active = false
  assert.equal((await reader.read()).activity, undefined)
  assert.equal((await send(request)).error, 'forbidden')
  lab.access.active = true; lab.revokeOwner()
  assert.equal((await send(request, owner)).error, 'forbidden')
  assert.ok(lab.unchanged())
})

test('Activity needs Gate opt-in and does not follow from edit rights', unix, async t => {
  const lab = await projectLab(false, false, true, false, false, null, { history: true }); t.after(lab.close)
  const owner = await session(lab, 'owner', activityPath)
  assert.equal((await (await owner.post({ action: 'read', object: 'project', id: '0'.repeat(26) })).json()).error, 'forbidden')
  assert.deepEqual(lab.seen.at(-1), [activityPath, false])
})

test('Linked navigation uses distinct customer identities and cannot reveal contacts to a task reader', unix, async t => {
  const lab = await projectLab(true, false, true, true, false, null, { calendar: true, hideDue: true }); t.after(lab.close)
  const owner = await session(lab, 'owner'), reader = await session(lab, 'reader')
  const { customers, projects } = await owner.read()
  assert.equal((await owner.read()).activity, undefined)
  assert.equal((await owner.read()).discussion, undefined)
  const twins = customers.filter(c => c.name === 'Maison Alba')
  assert.equal(twins.length, 2)
  assert.deepEqual(twins.map(c => projects.filter(p => p.values.customer === c.id).length).sort(), [1, 2])
  const limited = await reader.read()
  assert.ok(limited.tasks.length && limited.tasks.every(r => limited.projects.some(p => p.id === r.values.project)))
  assert.ok(limited.projects.every(p => !Object.hasOwn(p.values, 'customer')))
  assert.ok(twins.every(c => !JSON.stringify(limited).includes(c.id)))
  assert.doesNotMatch(JSON.stringify(limited), /Maison Alba|Studio Azur|Not listed/)
  lab.access.visible = false
  assert.doesNotMatch(JSON.stringify(await owner.read()), /Maison Alba|Studio Azur|Not listed/)
  assert.ok(lab.unchanged())
})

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

const personalPath = '/kybernos-db/project-preferences'
test('Private SQLite persists by space, base, actor kind and person; stale connections cannot replace it', t => {
  const root = mkdtempSync(join(tmpdir(), 'project-choices-'))
  const path = join(root, 'test.sqlite')
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const scope = ['space', 'base', 'member', 'person-1']
  const first = new DatabaseSync(path), second = new DatabaseSync(path)
  const state = { revision: 0, favorites: ['0'.repeat(26)], start: { mode: 'cards' } }
  try {
    const one = projectPreferenceStore(first), two = projectPreferenceStore(second)
    assert.ok(one.replace(scope, state)); assert.equal(two.replace(scope, state), false)
    const current = two.load(scope)
    assert.equal(current.revision, 1)
    assert.ok(one.replace(scope, { ...current, start: null }))
    assert.equal(two.replace(scope, current), false)
    second.exec('BEGIN')
    assert.equal(two.replace(scope, { ...current, revision: 2 }), false)
    second.exec('ROLLBACK')
  } finally { first.close(); second.close() }
  const reopened = new DatabaseSync(path)
  try {
    const store = projectPreferenceStore(reopened)
    assert.deepEqual(store.load(scope), { ...state, revision: 2, start: null })
    for (const index of scope.keys()) assert.deepEqual(store.load(scope.map((v, i) => i === index ? 'other' : v)), { revision: 0, favorites: [], start: null })
  } finally { reopened.close() }
})

test('Personal choices use a dedicated grant, an authenticated identity and one revision across tabs', unix, async t => {
  const lab = await projectLab(true, false, false, false, false, null, { personal: true }); t.after(lab.close)
  const owner = await session(lab, 'owner', personalPath), reader = await session(lab, 'reader', personalPath)
  const initial = await reader.read()
  const empty = { revision: 0, favorites: [], start: null }
  assert.deepEqual(initial.preferences, empty)
  const id = initial.projects[0].id
  const favorite = { action: 'favorite', revision: 0, id, value: true }
  const choose = { action: 'start', revision: 0, value: { mode: 'calendar' } }
  const save = async (input, as = reader) => (await as.post(input)).json()
  for (const input of [choose, { ...choose, value: { view: id } }, { ...choose, value: { mode: 'list', shared: true } }, { ...favorite, id: '0'.repeat(26) }, { ...favorite, actor: 'fixture-owner' }, { ...favorite, revision: '0' }, { ...favorite, value: 1 }, approval('bad')]) assert.equal((await save(input)).error, 'invalid')
  assert.deepEqual((await reader.read()).preferences, empty)
  const pair = await Promise.all([save(favorite), save(favorite)])
  assert.deepEqual(pair.map(r => r.ok).sort(), [false, true]); assert.equal(pair.find(r => !r.ok).error, 'changed')
  assert.deepEqual((await owner.read()).preferences, empty)
  assert.deepEqual((await save(choose, owner)).preferences.start, choose.value)
  const mine = { revision: 1, favorites: [id], start: null }
  assert.deepEqual((await reader.read()).preferences, mine)
  lab.access.active = false
  assert.equal((await reader.read()).preferences, undefined)
  const remove = { ...favorite, revision: 1, value: false }
  assert.equal((await save(remove)).error, 'forbidden')
  lab.access.active = true
  assert.deepEqual((await reader.read()).preferences, mine)
  assert.deepEqual((await save(remove)).preferences, { ...empty, revision: 2 })
  lab.revoke(); assert.equal((await save({ ...favorite, revision: 2 })).error, 'forbidden')
  assert.ok(lab.unchanged())
})

test('Personal preferences require Gate opt-in even when configured upstream', unix, async t => {
  const lab = await projectLab(false, false, false, false, false, null, { personal: true }); t.after(lab.close)
  const owner = await session(lab, 'owner', personalPath)
  assert.equal((await (await owner.post({ action: 'start', revision: 0, value: null })).json()).error, 'forbidden')
  assert.deepEqual(lab.seen.at(-1), [personalPath, false])
})

test('Shared actions through Gate never call the model or alter personal choices or unrelated views', unix, async t => {
  let calls = 0
  const propose = () => {
    calls++
    return { ok: true, view: { name: 'Cards', kind: 'cards', columns: ['title'], filter: { conj: 'and', items: [] }, sorts: [] } }
  }
  const lab = await projectLab(true, false, false, false, false, propose, { personal: true, manage: true }); t.after(lab.close)
  const endpoint = '/kybernos-db/project-views'
  const owner = await session(lab, 'owner', endpoint), reader = await session(lab, 'reader', endpoint)
  const send = async (input, who = owner) => (await who.post(input)).json()
  const id = (await send(approval((await send({ action: 'preview', text: 'Cards' })).token))).id
  const preference = await send({ action: 'start', value: { view: id }, revision: 0 }, await session(lab, 'owner', personalPath))
  assert.ok(preference.ok)
  const before = lab.viewState()
  const request = { action: 'manage', id, revision: 1, op: 'rename', name: 'All cards' }
  for (const extra of [{ actor: 'someone' }, { op: 'delete' }, { op: 'pin' }, { id: 'project-all' }, { revision: '1' }, { fav: true }, { view: {} }, { confirm: true }]) assert.equal((await send({ ...request, ...extra })).ok, false)
  assert.equal((await send(request, reader)).error, 'forbidden')
  const plan = await send(request)
  assert.deepEqual(plan.impact, { id, op: 'rename', before: { name: 'Cards', pinned: false }, after: { name: 'All cards', pinned: false } })
  assert.equal(plan.ids.length, 4)
  assert.ok((await send({ action: 'cancel', token: plan.token })).ok)
  assert.equal((await send(approval(plan.token))).ok, false)
  assert.deepEqual(lab.viewState(), before)
  const action = approval((await send(request)).token)
  const results = await Promise.all([send(action), send(action)])
  assert.deepEqual(results.filter(r => r.ok), [{ ok: true, id }])
  assert.equal((await send(request)).error, 'changed')
  const pin = { action: 'manage', op: 'pin', id, revision: 2 }
  const pending = await send(pin)
  lab.revokeOwner(); assert.equal((await send(approval(pending.token))).error, 'forbidden')
  lab.restoreGrants(); assert.equal((await send(approval(pending.token))).error, 'expired')
  assert.deepEqual((await owner.read()).preferences, preference.preferences)
  assert.deepEqual(lab.viewState(), { ...before, views: before.views.map(v => v.id === id ? { ...v, name: request.name } : v) })
  assert.equal(calls, 1)
})

test('Owner-only suggestions through Gate: no model access for readers, no supplied patch, exact reopen', unix, async t => {
  const { proposeProjectView } = await import('../packages/kybernos-plugin/project-view-native.mjs')
  const requests = []
  const propose = opts => {
    requests.push(Object.keys(opts).sort())
    return proposeProjectView({ ...opts, selectModel: () => ({ provider: 'fake', model: 'fake' }), llm: { async * stream () {
      yield { type: 'text-delta', text: JSON.stringify({ name: 'Risk', mode: 5, filters: [['statut', '=', 'À risque']], sort: [['budget', -1]] }) }
    } } })
  }
  const lab = await projectLab(true, false, false, false, false, propose, { personal: true }); t.after(lab.close)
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
  const before = lab.viewState()
  const pref = await session(lab, 'owner', personalPath)
  const choice = { action: 'start', revision: 0, value: { view: saved.id } }
  assert.deepEqual((await send(choice, pref)).preferences.start, choice.value)
  assert.equal((await send(choice, await session(lab, 'reader', personalPath))).error, 'invalid')
  lab.access.allowed = false
  assert.deepEqual((await owner.read()).preferences, { revision: 1, start: null, unavailableStart: true, favorites: [] })
  lab.access.allowed = true
  assert.deepEqual((await owner.read()).preferences.start, choice.value)
  assert.deepEqual(lab.viewState(), before)
  const open = { action: 'open', id: saved.id }
  assert.equal((await send({ action: 'manage', id: saved.id, revision: 1, op: 'pin' })).error, 'forbidden')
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

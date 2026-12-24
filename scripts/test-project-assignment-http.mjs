import test from 'node:test'
import assert from 'node:assert/strict'
import { projectLab } from './lib-project-gate-test.mjs'

const path = '/kybernos-db/project-assignment'
const unix = { skip: process.platform === 'win32' }
async function session (lab, role) {
  const login = await fetch(lab.link(role))
  assert.equal(login.status, 200)
  const cookie = login.headers.getSetCookie().map(s => s.split(';')[0]).join('; ')
  const headers = { cookie, origin: lab.origin, 'content-type': 'application/json' }
  return {
    read: async () => (await fetch(lab.origin + '/kybernos-db/projects', { headers })).json(),
    post: (body, extra) => fetch(lab.origin + path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) }),
  }
}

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

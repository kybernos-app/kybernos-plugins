import test from 'node:test'
import assert from 'node:assert/strict'
import { projectSession, projectLabel } from './launcher/demos.js'

function fixture () {
  const state = new Map()
  const storage = { getItem: k => state.get(k), setItem: (k, v) => state.set(k, v) }
  const byId = {}
  const sessions = {
    list: { getSnapshot: () => ({ byId }) },
    create: async ({ workspaceId }) => {
      const id = workspaceId + '-' + Object.keys(byId).length
      byId[id] = { workspaceId }
      return id
    }
  }
  const ws = { workspaceId: 'one', sessionIds: [] }
  return { ws, state, sessions, open: (project, folder = ws) => projectSession(sessions, folder, project, storage) }
}

test('project discussion and Ask Kaby share one session but never the current unrelated chat', async () => {
  const { ws, state, open } = fixture()
  const [a, b] = await Promise.all([open('pri'), open('pri')])
  assert.equal(a, b)
  ws.sessionIds.push(a)
  assert.equal(await open('pri'), a)
  assert.notEqual(await open('mar'), a)
  assert.notEqual(await open('pri', { workspaceId: 'two', sessionIds: [] }), a)
  assert.equal(state.size, 3)
  ws.sessionIds = []
  assert.notEqual(await open('pri'), a)
})

test('only project identifiers can cross the sandbox boundary; no default session on failure', async () => {
  const { sessions, open, state } = fixture()
  for (const id of ['__proto__', 'session:abc', '../pri', null, { id: 'pri' }]) await assert.rejects(open(id))
  assert.equal(projectLabel('pri'), 'Collection de printemps')
  sessions.create = async () => ({ ok: false })
  await assert.rejects(open('pri'))
  assert.equal(state.size, 0)
  sessions.create = async () => ({ ok: true, value: { sessionId: 'created' } })
  assert.equal(await open('pri'), 'created')
})

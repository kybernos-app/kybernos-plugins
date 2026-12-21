import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createComputerTurn } from './computer-turn.mjs'
import { createCloudTasks } from './cloud-tasks.mjs'

// Only in-process fakes. A chat abort must never be treated as a blanket stop.
const scenario = async mode => {
  const control = new AbortController()
  const id = randomUUID(), workspace = randomUUID(), thread = randomUUID(), computer = randomUUID()
  const calls = []
  let release, card
  const deps = {
    token: () => 'fixture', target: () => computer, turnId: randomUUID, now: Date.now,
    load: () => [], save () {},
    async sleep () {
      if (mode === 'card') return deps.tasks.stop({ id })
      if (mode === 'race') card = deps.tasks.stop({ id })
      control.abort()
      return new Promise(() => {})
    },
    async apiCall (path) {
      calls.push(path)
      if (path === '/v1/me/kyby') return { status: 200, body: { kyber_id: 'kyby_abc123', thread_id: thread } }
      if (path === '/v1/threads') return { status: 404 }
      if (path.endsWith('/dispatch')) {
        if (mode === 'dispatch') control.abort()
        return { status: 202, body: { job: { id, workspace_id: workspace }, message: { position: 1 } } }
      }
      if (path.endsWith('/cancel')) {
        if (mode === 'refused') return { status: 403 }
        return { status: 200, body: { job: { id, status: mode === 'queued' ? 'canceled' : 'claimed' } } }
      }
      if (path.endsWith('/' + id)) return new Promise(resolve => { release = resolve })
      return { status: 200, body: { events: [] } }
    }
  }
  deps.tasks = createCloudTasks(deps)
  if (mode === 'before') control.abort()
  const result = await createComputerTurn(deps).run({ mission: 'fixture' }, { signal: control.signal })
  if (mode === 'before') { assert.equal(calls.length, 0); assert.equal(result.error, 'cancelled'); return }
  await card
  assert.deepEqual(calls.filter(p => p.endsWith('/cancel')), [`/v1/workspaces/${workspace}/runner/jobs/${id}/cancel`])
  assert.equal(result.error, mode === 'queued' ? 'cancelled' : mode === 'refused' ? 'stop_unconfirmed' : 'stopping')
  if (mode === 'race') {
    const refresh = deps.tasks.refresh()
    release({ status: 200, body: { job: { status: 'claimed', cancel_requested: false } } })
    await refresh
    assert.equal(deps.tasks.state(id), 'stopping')
  }
}
for (const mode of ['before', 'dispatch', 'race', 'card', 'queued', 'refused']) await scenario(mode)
console.log('Six local cancellation scenarios passed')

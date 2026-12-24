import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewLab } from './lib-project-review-test.mjs'

test('Review lab counts only ordered completions, rejects stale consent and never saves a view', async t => {
  const lab = await reviewLab(); t.after(lab.close)
  const { origin, session } = lab
  const headers = { origin, cookie: 'editor=' + session, 'content-type': 'application/json' }
  const get = async () => (await fetch(origin + '/state', { headers })).json()
  let state = await get()
  const post = (action, patch = {}) => fetch(origin + '/review', { method: 'POST', headers, body: JSON.stringify({ action, revision: state.revision, ...patch }) })
  async function act (...actions) {
    for (const action of actions) {
      state = await (await post(action)).json()
      assert.equal(state.ok, true, action); assert.ok(!JSON.stringify(state).includes('token'))
    }
  }
  assert.equal((await fetch(origin + '/state')).status, 403)
  assert.equal(state.phase, 'off')
  for (const action of ['finish', 'filter', 'accept']) assert.equal((await post(action)).status, 409)
  await act('enable')
  for (let i = 0; i < 3; i++) {
    await act('filter', 'sort')
    assert.deepEqual(state.rows.map(r => r.budget), [18000, 900])
    assert.equal((await post('finish', { steps: 99 })).status, 409)
    const results = await Promise.all([post('finish'), post('finish')])
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
    state = await get(); assert.equal(state.reviews, i + 1)
  }
  assert.equal(state.phase, 'suggested'); assert.equal(state.evidence.steps, 9)
  assert.equal((await post('accept')).status, 409)
  await act('preview'); const revision = state.revision
  await act('cancel', 'preview'); assert.equal((await post('accept', { revision })).status, 409)
  await act('accept', 'open'); assert.equal(state.measure.effect, null)
  await act('finish'); assert.equal(state.measure.effect.saved, 1)
  await act('filter', 'sort', 'finish'); assert.equal(state.measure.effect.saved, 0.5)
  lab.revoke(); assert.equal((await post('open')).status, 403)
  assert.deepEqual(lab.inspect(), { unchanged: true, phase: 'stopped', reviews: 0 })
})

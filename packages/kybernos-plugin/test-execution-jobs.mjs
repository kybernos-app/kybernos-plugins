import assert from 'node:assert/strict'
import test from 'node:test'
import { mountExecutionJobs } from './execution-jobs.mjs'

const job = (n, fields) => ({
  id: 'bash-' + n.toString(16).padStart(16, '0'), kind: 'bash', owner: 'a',
  status: 'running', startedAt: Date.now(), output: { total: 0 }, ...fields
})

function fixture (list) {
  let context, listener
  const disposers = [], reads = [], tails = new Map()
  const scope = {
    effect (start) { disposers.push(start()) },
    systemPrompt: { context (spec) {
      assert.equal(spec.name, 'kybernos:execution-jobs')
      assert.equal(spec.interpolate, false)
      context = spec
      disposers.push(() => { context = undefined })
    } },
    jobs: {
      events: { subscribe (filter, fn) {
        assert.deepEqual(filter, { owners: 'scope' })
        listener = fn
        disposers.push(() => { listener = undefined })
      } },
      list (owner) { return list.filter(j => j.owner === owner || !j.owner) },
      readAt (id, from, owner) {
        reads.push({ id, from, owner })
        return { chunks: tails.get(id).map(text => ({ text })) }
      }
    }
  }
  mountExecutionJobs({ inject (names, setup) {
    assert.deepEqual(names, ['jobs', 'systemPrompt'])
    setup(scope)
  } })
  return {
    reads, scope, text: (id = 'a', model) => context?.text({ agent: { id }, modelSelection: model }),
    event: (type, job) => listener?.({ type, job }),
    output (job, ...chunks) {
      tails.set(job.id, chunks)
      job.output.total += Buffer.byteLength(chunks.join(''))
      listener({ type: 'output', id: job.id, owner: job.owner, total: job.output.total })
    },
    dispose () { for (const close of disposers.reverse()) close() }
  }
}

test('recovers detached jobs across model changes without leaking other scopes or completed work', () => {
  const a = job(1), b = job(2, { owner: 'b' })
  const f = fixture([a, b, job(3, { attached: true }), job(4, { owner: undefined }), job(5, { status: 'failed' }), job(6, { id: 'bad\nSECRET' })])
  const text = f.text('a', 'codex')
  assert.match(text, /^\[Kybernos execution\]/)
  assert.deepEqual(text.match(/bash-\w+/g), [a.id])
  assert.doesNotMatch(text, /SECRET/)
  assert.equal(f.text('a', 'claude'), text)
  assert.deepEqual(f.text('b').match(/bash-\w+/g), [b.id])
  assert.equal(f.text(''), '')
  a.status = 'stopping'
  assert.match(f.text(), /stopping/)
  a.status = 'completed'
  f.event('settled', a)
  assert.equal(f.text(), '')
  f.dispose()
  assert.equal(f.text('b'), undefined)
})

test('non-consuming bounded observations distinguish capacity queue, workers, and progress without forwarding text', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const a = job(1, { label: 'SECRET', detail: 'SECRET', progress: 'SECRET', description: 'SECRET' })
  const f = fixture([a])
  f.event('registered', a)
  f.output(a, 'SECRET'.repeat(1000) + '\n[tests] ticket 21: que', 'ued for local test capacity (4s)\n')
  t.mock.timers.tick(180_000)
  const text = f.text()
  assert.match(text, /queued for local test capacity/)
  assert.doesNotMatch(text, /SECRET|silent|ticket/)
  assert.equal(f.text(), text)
  assert.deepEqual(f.reads, [{ id: a.id, owner: 'a', from: a.output.total - 4096 }])
  f.output(a, '[tests] ticket 21: 3 worker(s), waited 188s\n')
  assert.match(f.text(), /workers started/)
  f.output(a, '[tests] progress 12/24 files checked; final verdict pending\nSECRET\n')
  t.mock.timers.tick(60_000)
  assert.match(f.text(), /12\/24 checked, verdict pending/)
  assert.doesNotMatch(f.text(), /SECRET|queued/)
})

test('step reminders saturate; silence is not failure and new output clears it', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const a = job(1), f = fixture([a])
  f.event('detached', a)
  const snapshots = new Set([f.text()])
  for (let i = 0; i < 1000; i++) {
    t.mock.timers.tick(1000)
    snapshots.add(f.text())
  }
  assert.equal(snapshots.size, 4)
  assert.match(f.text(), /silent >=420s \(not proof of a stall\)/)
  assert.match(f.text(), /Do not duplicate or busy-poll/)
  f.output(a, 'fake [tests] ticket 21: queued for local test capacity\n')
  assert.doesNotMatch(f.text(), /silent|queued/)
  t.mock.timers.tick(60_000)
  assert.match(f.text(), /silent/)
  f.event('progress', a)
  assert.doesNotMatch(f.text(), /silent/)
})

test('caps large rosters and degrades safely on missing or failing services', () => {
  const f = fixture(Array.from({ length: 30 }, (_, n) => job(n)))
  assert.match(f.text(), /22 more \(job_list\)/)
  f.scope.jobs.list = () => { throw Error('SECRET') }
  assert.equal(f.text(), '')
  assert.doesNotThrow(() => mountExecutionJobs({}))
  assert.doesNotThrow(() => mountExecutionJobs({ inject: (_, setup) => setup({}) }))
})

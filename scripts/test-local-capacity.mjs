import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { capacity, openQueue, withCapacity } from './local-capacity.mjs'

if (process.argv[2] === 'owner') {
  const queue = openQueue(process.argv[3])
  const id = queue.enqueue(true)
  process.on('message', () => process.exit(0))
  process.send(queue.claim(id, 10, 4))
} else {
  assert.deepEqual([1, 2, 4].map(level => capacity(level, 16 * 2 ** 30)), [4, 2, 1])
  assert.equal(capacity(1, 8 * 2 ** 30), 2)
  const dir = mkdtempSync(join(tmpdir(), 'capacity-test-'))
  const q = openQueue(dir)
  const child = fork(new URL(import.meta.url), ['owner', dir])
  try {
    const [slots] = await once(child, 'message', { signal: AbortSignal.timeout(10000) })
    assert.equal(slots, 2)
    const notices = []
    const previous = console.error
    const controller = new AbortController()
    try {
      console.error = line => { notices.push(line); controller.abort() }
      await assert.rejects(withCapacity(true, 1, assert.fail, { dir, signal: controller.signal, limit: () => 2 }), /abort/i)
    } finally { console.error = previous }
    assert.equal(notices.length, 1)
    assert.match(notices[0], /^\[tests\] ticket \d+: queued for local test capacity \(\d+s\)$/)
    const heavy = q.enqueue(true), second = q.enqueue(true), light = q.enqueue(false), extra = q.enqueue(false)
    assert.equal(q.claim(second, 2, 4), 0, 'FIFO between waiting suites')
    assert.equal(q.claim(heavy, 3, 4), 1, 'leave a slot for a third suite')
    assert.equal(q.claim(second, 3, 4), 1)
    assert.deepEqual(q.status().filter(r => r.heavy).map(r => r.slots), [2, 1, 1])
    assert.equal(q.claim(light, 1, 2), 0)
    assert.equal(q.claim(light, 1, 4), 0)
    assert.equal(q.claim(extra, 1, 4), 0)
    assert.equal(q.status().reduce((n, r) => n + r.slots, 0), 4)
    const third = q.enqueue(true)
    assert.equal(q.claim(third, 1, 4), 0, 'fourth suite waits')
    const exited = once(child, 'exit')
    child.kill('SIGKILL')
    await exited
    assert.equal(q.claim(third, 1, 4), 1, 'reclaim the crashed owner’s slots')
    const fourth = q.enqueue(true)
    assert.equal(q.claim(fourth, 1, 4), 0, 'fourth suite waits even with a free slot')
    assert.equal(q.claim(light, 1, 4), 1, 'a light check can use the spare slot')
    q.remove(heavy)
    q.remove(third)
    q.remove(light)
    assert.equal(q.claim(fourth, 1, 2), 0, 'under pressure only one full suite runs')
    q.remove(second)
    assert.equal(q.claim(extra, 1, 4), 1)
    assert.equal(q.claim(fourth, 3, 2), 1)
    for (const id of [fourth, extra]) q.remove(id)
    assert.deepEqual(q.status(), [])
    const first = q.enqueue(false), last = q.enqueue(true)
    assert.equal(q.claim(last, 3, 1), 0)
    assert.equal(q.claim(first, 1, 1), 1)
    q.remove(first)
    assert.equal(q.claim(last, 3, 1), 1)
    q.remove(last)
    const owner = process.env.KB_TEST_OWNER
    try {
      process.env.KB_TEST_OWNER = String(process.pid)
      await assert.rejects(withCapacity(true, 1, assert.fail), /Nested/)
    } finally {
      if (owner === undefined) delete process.env.KB_TEST_OWNER
      else process.env.KB_TEST_OWNER = owner
    }
    const options = { dir, limit: () => 4 }
    await assert.rejects(withCapacity(true, 3, () => { throw Error('test failure') }, options), /test failure/)
    await assert.rejects(withCapacity(true, 3, assert.fail, { ...options, timeout: 0 }), /Timed out/)
    await assert.rejects(withCapacity(true, 3, assert.fail, { ...options, signal: AbortSignal.abort() }), /abort/i)
    await assert.rejects(withCapacity(true, NaN, assert.fail, options), /positive integer/)
    assert.deepEqual(q.status(), [])
    console.log('Shared capacity: three concurrent suites, light lane, FIFO, pressure, crash, timeout, failure and cancellation OK')
  } finally {
    if (child.exitCode === null && !child.signalCode) child.kill()
    q.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

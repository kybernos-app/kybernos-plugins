import assert from 'node:assert/strict'
import { test } from 'node:test'
import { zstdCompressSync } from 'node:zlib'
import * as host from './index.js'
import * as crew from './journal-crew.mjs'
import * as log from './journal-log.mjs'

test('host keeps the public projection API and not the internal helpers', () => {
  for (const key of ['deriveRuns', 'deriveCalls']) assert.equal(host[key], crew[key])
  for (const key of ['decodeZstdFrames', 'eventsFromLogText', 'routeFactFromEvents']) assert.equal(host[key], log[key])
  for (const key of ['callArgsOf', 'countLogMarkers', 'countRunStarts', 'cwdOfLogText']) assert.equal(key in host, false)
})

test('log indexing and event replay tolerate a broken frame and malformed rows', () => {
  const first = zstdCompressSync('{"type":"session","cwd":"/demo"}\ninvalid\n')
  const last = zstdCompressSync('{"type":"tool-workflow/run-start","data":{"runId":"r"}}\n')
  const text = log.decodeZstdFrames(Buffer.concat([first, first.subarray(0, 5), last]))
  assert.equal(log.cwdOfLogText(text), '/demo')
  assert.equal(log.countRunStarts(text), 1)
  assert.equal(log.countLogMarkers(text, ''), 0)
  assert.deepEqual(log.eventsFromLogText(text), [{ type: 'tool-workflow/run-start', data: { runId: 'r' } }])
})

test('workspace lookup respects the five physical line limit', () => {
  const header = '{"type":"session","cwd":"/demo"}\r\n'
  const prefix = 'bad\r\n\r\n{}\n\n'
  assert.equal(log.cwdOfLogText(prefix + header + '{}\n'.repeat(10000)), '/demo')
  assert.equal(log.cwdOfLogText(prefix + '\n' + header), null)
})

test('workflow projections attach actual child usage only when available', () => {
  const actual = log.routeFactFromEvents([
    { type: 'request/header', data: { header: { config: { provider: 'local', model: 'fallback' } } } },
    { type: 'request/context', data: { model: 'selected' } },
    { type: 'assistant/message', data: { usage: { inputTokens: 2, outputTokens: 3, cacheReadTokens: 1, cacheWriteTokens: -1 } } },
  ])
  const events = [
    { type: 'tool-workflow/run-start', time: 10, data: { runId: 'r' } },
    { type: 'tool-workflow/agent-start', time: 11, data: { runId: 'r', childId: 'child', seq: 1 } },
    { type: 'tool-workflow/run-end', time: 15, data: { runId: 'r' } },
  ]
  assert.equal(crew.deriveRuns(events)[0].members[0].actual, null)
  const [run] = crew.deriveRuns(events, { child: actual })
  assert.equal(run.members[0].actual.model, 'selected')
  assert.equal(run.members[0].actual.provider, 'local')
  assert.equal(run.totals.tokens, 6)
})

test('board tasks yield one call and one run until deleted', () => {
  const task = { id: 'a', subject: '[design] Draft' }
  const events = [{ type: 'team/task', seq: 1, time: 10, data: { task } }]
  assert.deepEqual(crew.deriveCalls(events, ['design']).calls.map(call => call.team), ['design'])
  assert.equal(crew.deriveRuns(events).length, 1)
  events.push({ type: 'team/task', seq: 2, time: 20, data: { task: { ...task, status: 'deleted' } } })
  assert.deepEqual(crew.deriveCalls(events, ['design']).calls, [])
  assert.deepEqual(crew.deriveRuns(events), [])
})

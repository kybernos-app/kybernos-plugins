#!/usr/bin/env node
// Who used which model, when (answer-ledger.mjs). No DSH, no disk.   node packages/kybernos-cloud/test-answer-ledger.mjs
import assert from 'node:assert/strict'
import { createAnswerLedger, DAYS_KEPT, dayOf } from './answer-ledger.mjs'

let kept = null
let t = new Date(2026, 11, 28, 10).getTime()
const make = () => createAnswerLedger({ file: { load: () => kept, save: (v) => { kept = JSON.parse(JSON.stringify(v)) } }, now: () => t, later: (f) => f() })
const a = make()
const use = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 5, cacheWriteTokens: 0 }
a.note({ chat: 's1', agent: 'nina', provider: 'mistral', model: 'large', usage: use, usd: 0.5 })
a.note({ chat: 's1', agent: 'nina', provider: 'mistral', model: 'large', usage: use, usd: null })
a.note({ chat: 's1', agent: '', provider: 'openrouter', model: 'a/b:free', usage: use, usd: 0 })
assert.equal(a.note({ chat: 's1', provider: 'x', model: '' }), false, 'an answer that names no model is not counted')
let v = make().view(30)
assert.equal(v.since, '2026-12-28')
assert.deepEqual(v.lines.map((l) => [l.chat, l.agent, l.model, l.n, l.input, l.output, l.cacheRead, l.usd]), [['s1', 'nina', 'mistral/large', 2, 200, 40, 10, 0.5], ['s1', '', 'openrouter/a/b:free', 1, 100, 20, 5, 0]], 'the same day, chat, agent and model add up, and survive a restart')

t += 40 * 864e5
const b = make()
b.note({ chat: 's2', provider: 'p', model: 'm', usage: {}, usd: 1 })
assert.equal(b.view(30).lines.length, 1, 'only the days asked for')
assert.equal(b.view(60).lines.length, 3)
t += (DAYS_KEPT - 20) * 864e5
const c = make()
c.note({ chat: 's3', provider: 'p', model: 'm', usage: {}, usd: 1 })
assert.equal(Object.keys(kept.days).length, 2, 'the days past the ones kept are dropped')
assert.equal(kept.since, '2026-12-28')

kept = { version: 1, days: { x: {}, [dayOf(t)]: { bad: [1], 'a - p/m': [1, 2, 3, 4, 5, 'x'] } } }
assert.deepEqual(make().view(1).lines.map((l) => [l.chat, l.n, l.usd]), [['a', 1, 0]], 'a damaged file loses its bad lines only')
console.log('answer ledger: ok')

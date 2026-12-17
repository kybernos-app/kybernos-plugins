// The questions of a connected app in a chat set to never ask (connector-ask.mjs): held until the person taps, stopped with the turn, bounded.
import assert from 'node:assert/strict'
import { createConnectorAsks } from './connector-ask.mjs'

const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms))
const text = { en: 'Connected app: github: create an issue', fr: 'Application connectée : github: create an issue' }
// The module's timers are unref'd (a pending question must not keep a process alive): the test holds the loop open itself.
const keepAlive = setInterval(() => {}, 1000)
let passed = 0
const ok = (name) => { passed += 1; console.log('  ✓ ' + name) }

// Allow, reject, and what a chat sees.
{
  const asks = createConnectorAsks()
  const a = asks.ask({ sessionId: 'chat-1', text })
  const b = asks.ask({ sessionId: 'chat-2', text })
  const anywhere = asks.ask({ sessionId: '', text })
  await tick()
  assert.equal(asks.size(), 3)
  assert.equal(asks.list('chat-1').length, 2, 'a chat sees its own questions and those of a call whose chat is not known')
  assert.equal(asks.list('chat-2').length, 2)
  assert.equal(asks.list('chat-3').length, 1, 'a chat with none of its own sees only the unknown-chat one')
  assert.deepEqual(Object.keys(asks.list('chat-1')[0]).sort(), ['at', 'id', 'text'], 'the page gets an id, the words and the time: no session, no function')
  assert.ok(asks.list('chat-1')[0].at <= asks.list('chat-1')[1].at, 'the oldest first')
  const first = asks.list('chat-1').find((q) => q.id !== undefined)
  assert.deepEqual(asks.answer(first.id, 'allow'), { ok: true })
  assert.equal(await a, 'allowed')
  assert.deepEqual(asks.answer(first.id, 'allow'), { ok: false, error: 'unknown' }, 'a question is answered once')
  assert.deepEqual(asks.answer(asks.list('chat-2')[0].id, 'reject'), { ok: true })
  assert.equal(await b, 'rejected')
  assert.deepEqual(asks.answer('x', 'perhaps'), { ok: false, error: 'bad_answer' })
  assert.deepEqual(asks.answer(undefined, 'allow'), { ok: false, error: 'unknown' })
  asks.answer(asks.list('')[0].id, 'allow')
  assert.equal(await anywhere, 'allowed')
  assert.equal(asks.size(), 0)
  ok('a question waits for the tap, a chat sees its own, an answer settles it once')
}

// What another bundle may know: whether exactly this chat waits.
{
  const asks = createConnectorAsks()
  const held = asks.ask({ sessionId: 'task', text })
  const unknown = asks.ask({ sessionId: '', text })
  await tick()
  assert.equal(asks.waits('task'), true)
  assert.equal(asks.waits('another'), false, 'a question whose chat is not known makes no other chat wait')
  assert.equal(asks.waits(''), false)
  assert.equal(asks.waits(undefined), false)
  for (const q of asks.list('task')) asks.answer(q.id, 'reject')
  await Promise.all([held, unknown])
  assert.equal(asks.waits('task'), false, 'answered, the chat waits no more')
  ok('a chat is said to wait while a question of its own is held, and only then')
}

// The turn is stopped: the question goes with it.
{
  const asks = createConnectorAsks()
  const stop = new AbortController()
  const held = asks.ask({ sessionId: 'c', text, signal: stop.signal })
  await tick()
  assert.equal(asks.size(), 1)
  stop.abort()
  assert.equal(await held, 'cancelled')
  assert.equal(asks.size(), 0)
  const done = new AbortController(); done.abort()
  assert.equal(await asks.ask({ sessionId: 'c', text, signal: done.signal }), 'cancelled', 'a turn already stopped asks nothing')
  assert.equal(asks.size(), 0)
  ok('a stopped turn takes its question with it')
}

// Too long unanswered, too many at once.
{
  process.env.KYBERNOS_CONNECTOR_ASK_WAIT_MS = '60'
  const asks = createConnectorAsks()
  assert.equal(await asks.ask({ sessionId: 'c', text }), 'timeout', 'no answer in time: the call is refused, nothing piles up')
  assert.equal(asks.size(), 0)
  delete process.env.KYBERNOS_CONNECTOR_ASK_WAIT_MS
  const many = createConnectorAsks()
  const held = Array.from({ length: 50 }, () => many.ask({ sessionId: 'c', text }))
  assert.equal(await many.ask({ sessionId: 'c', text }), 'overflow', 'the fifty-first is refused')
  for (const q of many.list('c')) many.answer(q.id, 'reject')
  assert.deepEqual(new Set(await Promise.all(held)), new Set(['rejected']))
  ok('a question that is not answered times out, at most fifty are held')
}

// A turn question may be allowed for the rest of the turn; a normal question keeps its exact shape.
{
  const asks = createConnectorAsks()
  const normal = asks.ask({ sessionId: 'chat-1', text })
  const turn = asks.ask({ sessionId: 'chat-1', text, turn: true })
  const other = asks.ask({ sessionId: 'chat-1', text, turn: false })
  await tick()
  const listed = asks.list('chat-1')
  assert.equal(listed.length, 3)
  assert.deepEqual(Object.keys(listed[0]).sort(), ['at', 'id', 'text'], 'a normal ask still exposes only id, text and at')
  assert.deepEqual(Object.keys(listed[2]).sort(), ['at', 'id', 'text'], 'turn: false is not a turn ask')
  assert.equal(listed[1].turn, true, 'a turn ask says so')
  assert.deepEqual(Object.keys(listed[1]).sort(), ['at', 'id', 'text', 'turn'])
  assert.deepEqual(asks.answer(listed[0].id, 'allow_turn'), { ok: false, error: 'bad_answer' }, 'allow_turn is refused on a non-turn ask')
  assert.deepEqual(asks.answer(listed[2].id, 'allow_turn'), { ok: false, error: 'bad_answer' }, '...and when turn is false')
  assert.equal(asks.size(), 3, 'those refusals settle nothing')
  assert.deepEqual(asks.answer(listed[1].id, 'allow_turn'), { ok: true })
  assert.equal(await turn, 'allowed_turn')
  assert.deepEqual(asks.answer(listed[0].id, 'allow'), { ok: true })
  assert.equal(await normal, 'allowed')
  assert.deepEqual(asks.answer(listed[2].id, 'reject'), { ok: true })
  assert.equal(await other, 'rejected')
  assert.equal(asks.size(), 0)
  ok('allow_turn settles a turn ask to allowed_turn, is refused on a normal ask, and list adds turn only for turn asks')
}

clearInterval(keepAlive)
console.log('\nconnector-ask — ' + passed + ' groups OK')

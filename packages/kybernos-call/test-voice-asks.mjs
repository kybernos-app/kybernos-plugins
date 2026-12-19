// kybernos-call: a long turn followed in slices, and an approval answered out loud (call-tool.mjs + voice-asks.mjs), with the real speech feed and stand-ins for the engine and the connected apps' questions.
//   node packages/kybernos-call/test-voice-asks.mjs
import assert from 'node:assert/strict'
import { createAgentTool } from './call-tool.mjs'
import { createSpeechFeed } from './speech-feed.mjs'
import { createVoiceAsks } from './voice-asks.mjs'
import { createConnectorAsks } from '../kybernos-cloud/connector-ask.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const keepAlive = setInterval(() => {}, 1000)
const SID = 'session-aaaaaaaa'
const MAIL = { tool_slug: 'GMAIL_SEND_EMAIL', params: { recipient_email: 'samir@example.com', subject: 'Retard', body: 'J’arrive dans dix minutes.' } }

/** A chat on a call: the engine's events and its approvals, with a page that shows the card (`page`) or none. */
const world = ({ apps = null, page = 'card', sliceMs = 120, hearMs = 60 } = {}) => {
  const feed = createSpeechFeed()
  const sent = []
  const stops = []
  const cards = [] // what the page shows: { req, settle, gone }
  let tool = null
  const asks = createVoiceAsks({ onCall: (id) => tool.busy(id), seam: () => apps === null ? null : { held: apps.held, answer: apps.answer } })
  tool = createAgentTool({ feed, asks, sliceMs, hearMs, utterance: async (m) => { sent.push(m); return { ok: true } }, stop: async (id) => { stops.push(id); return { ok: true } } })
  const emit = (type, data, id = SID) => { const e = { type, data }; asks.ingest(id, e); feed.ingest(id, e) }
  const say = (t) => emit('assistant/message', { message: { content: [{ type: 'text', text: t }] } })
  const end = () => emit('turn/end', { reason: { kind: 'completed' } })
  const request = (args, { name = 'connections_execute', callId = 'c1', id = SID, signal } = {}) => {
    emit('tool/call', { name, callId, arguments: args }, id)
    const req = { agent: { session: { id } }, toolName: name, callId, reason: name + ' asks', ...(signal === undefined ? {} : { signal }) }
    return asks.answerer(req, () => page === 'none' ? Promise.resolve('unavailable') : new Promise((resolve, reject) => {
      const card = { req, settle: resolve, gone: false }
      cards.push(card)
      req.signal?.addEventListener('abort', () => { card.gone = true; reject(new Error('cancelled')) }, { once: true })
    }))
  }
  return { asks, tool, sent, stops, cards, emit, say, end, request, ask: (request) => tool.ask({ sessionId: SID, request }) }
}

console.log('kybernos-call: a long turn, in slices')
{
  const w = world()
  const first = w.ask('look for a hotel')
  await wait(20)
  w.emit('tool/call', { name: 'browser_navigate', callId: 'x' })
  const one = await first
  assert.deepEqual([one.ok, one.status, one.tools], [true, 'running', ['browser_navigate']])
  assert.match(one.text, /STILL WORKING.*"continue"/)
  const next = w.ask('continue')
  await wait(10); w.say('Found one at 90 euros.'); w.end()
  assert.deepEqual(await next, { ok: true, text: 'Found one at 90 euros.', tools: ['browser_navigate'] })
  assert.equal(w.sent.length, 1, '« continue » sends nothing: it is the same turn')
  assert.equal(w.tool.busy(SID), false)
  assert.match((await w.ask('continue')).text, /Nothing is running/)
  ok('the agent is told the work goes on, comes back for it, and the result of the same turn reaches it')

  const s = world()
  await s.ask('a long job')
  await s.ask('only in Paris')
  assert.deepEqual(s.sent.map((m) => m.mode), ['queue', 'steer'], 'words said meanwhile go into the turn that is running')
  const running = s.ask('continue')
  const t0 = Date.now()
  assert.match((await s.ask('Stop.')).text, /Stopped/)
  assert.ok(Date.now() - t0 < 80, 'a stop does not wait for the slice')
  assert.match((await running).text, /Stopped/)
  assert.deepEqual([s.stops, s.tool.busy(SID)], [[SID], false])
  ok('a change goes into the running turn; « stop » stops it at once')
}

console.log('kybernos-call: an approval, out loud')
{
  const w = world()
  const asked = w.ask('tell Samir I am late')
  await wait(10)
  const outcome = w.request(MAIL)
  const q = await asked
  assert.equal(q.status, 'question')
  for (const part of ['samir@example.com', 'Retard', 'J’arrive dans dix minutes.']) assert.ok(q.text.includes(part), part)
  assert.equal(w.cards.length, 1, 'the card is on the screen all the same')
  assert.deepEqual(w.asks.said({ sessionId: SID, id: q.confirm, words: 'Attends, je réfléchis' }), { ok: true, heard: 'unclear' })
  assert.equal((await w.ask('yes')).status, 'question', 'the speech agent\'s own « yes » allows nothing: the question is put again')
  assert.deepEqual(w.asks.said({ sessionId: 'session-bbbbbbbb', id: q.confirm, words: 'oui' }).ok, false, 'another chat cannot answer')
  assert.deepEqual(w.asks.said({ sessionId: SID, id: q.confirm, words: 'Oui, vas-y' }), { ok: true, heard: 'yes' })
  assert.equal(await outcome, 'allowed-once')
  await wait(5)
  assert.equal(w.cards[0].gone, true, 'the card leaves the screen')
  assert.equal(w.asks.said({ sessionId: SID, id: q.confirm, words: 'oui' }).ok, false, 'a yes is good once')
  const rest = w.ask('continue'); w.say('Sent.'); w.end()
  assert.equal((await rest).text, 'Sent.')
  ok('the message is read in full, the person\'s own yes lets it go, once, and the card goes')

  const n = world()
  const a = n.ask('x'); await wait(10)
  const out = n.request(MAIL)
  const id = (await a).confirm
  n.asks.said({ sessionId: SID, id, words: 'Non' })
  assert.equal(await out, 'rejected')
  const c = world()
  const b = c.ask('x'); await wait(10)
  const changed = c.request(MAIL)
  await b
  const after = c.ask('say twenty minutes instead')
  assert.equal(await changed, 'rejected', 'a change withdraws what was read out')
  assert.equal(c.sent.at(-1).mode, 'steer')
  await after
  ok('a no refuses, and a change refuses what was read and passes the change on')

  const t = world()
  const d = t.ask('x'); await wait(10)
  const tap = t.request(MAIL)
  const tapped = (await d).confirm
  t.cards[0].settle('allowed-once')
  assert.equal(await tap, 'allowed-once')
  assert.equal(t.asks.said({ sessionId: SID, id: tapped, words: 'non' }).ok, false)
  ok('a tap on the card still answers, and the voice then has nothing to answer')
}
{
  for (const [args, name] of [[{ tool_slug: 'GMAIL_DELETE_MESSAGE', params: { message_id: '1' } }, 'connections_execute'], [{ tool_slug: 'STRIPE_CREATE_REFUND', params: { amount: 10 } }, 'connections_execute'], [{ command: 'rm -rf x' }, 'bash'], [{ method: 'click' }, 'cua']]) {
    const w = world()
    const asked = w.ask('x'); await wait(10)
    const out = w.request(args, { name })
    const q = await asked
    assert.deepEqual([q.status, q.confirm], ['screen', undefined], name)
    const held = w.asks.waiting(SID)
    assert.equal(w.asks.said({ sessionId: SID, id: held.id, words: 'oui' }).ok, false)
    w.asks.tell(held.id)
    assert.equal(w.asks.said({ sessionId: SID, id: held.id, words: 'oui' }).code, 'screen-only', 'even if something said it had been read out')
    w.cards[0].settle('rejected')
    assert.equal(await out, 'rejected')
  }
  const w = world()
  const asked = w.ask('x'); await wait(10)
  // The engine's question names a call nobody saw, or another tool than the one that was called.
  const out = w.asks.answerer({ agent: { session: { id: SID } }, toolName: 'connections_execute', callId: 'never-seen', reason: 'r' }, () => new Promise(() => {}))
  assert.equal((await asked).status, 'screen')
  void out
  ok('a deletion, a payment, a command, a click on the Mac and an unknown call are the screen\'s alone')

  const off = world()
  let reached = false
  assert.equal(await off.asks.answerer({ agent: { session: { id: SID } }, toolName: 'bash', reason: 'r' }, async () => { reached = true; return 'rejected' }), 'rejected')
  assert.equal(reached, true)
  ok('with no call going on the voice is not there')

  const stop = new AbortController()
  const alone = world({ page: 'none' })
  const p = alone.ask('x'); await wait(10)
  const only = alone.request(MAIL, { signal: stop.signal })
  assert.equal((await p).status, 'question', 'no page to show the card: the voice is enough for a message')
  stop.abort()
  assert.equal(await only, 'cancelled')
  assert.equal(alone.asks.waiting(SID), null)
  ok('with no page open the voice can answer, and a stopped step leaves nothing behind')
}
{
  const apps = createConnectorAsks()
  const w = world({ apps })
  const asked = w.ask('x'); await wait(10)
  const out = apps.ask({ sessionId: SID, text: { en: 'Connected app: gmail', fr: '' }, call: { tool: 'connections_execute', arguments: MAIL } })
  const other = apps.ask({ sessionId: '', text: { en: 'whose?', fr: '' }, call: { tool: 'connections_execute', arguments: MAIL } })
  const q = await asked
  assert.equal(q.status, 'question')
  assert.deepEqual(w.asks.said({ sessionId: SID, id: q.confirm, words: 'oui' }), { ok: true, heard: 'yes' })
  assert.equal(await out, 'allowed')
  assert.equal(w.asks.waiting(SID), null, 'a question whose chat is not known is never read out')
  assert.equal(apps.list(SID)[0].call, undefined, 'the page is not given the call')
  void other
  ok('a connected app\'s question in a chat set to never ask is answered the same way')
}
clearInterval(keepAlive)
console.log('\nkybernos-call voice asks: ' + pass + ' checks')
process.exit(0)

// kybernos-call: the client tool `ask_agent` of the full-agent call, host half (call-tool.mjs): a request the speech agent cannot answer is run as a turn of the call's own session,
// and the assistant's words come back. The real speech feed is used; the session is a fake that answers through it.
//   node packages/kybernos-call/test-agent-tool.mjs
import assert from 'node:assert/strict'
import { RESULT_MAX, createAgentTool } from './call-tool.mjs'
import { cleanSession, createAgentSessions } from './call-agent.mjs'
import { createSpeechFeed } from './speech-feed.mjs'
import { AGENT_SESSION_PATH, CALL_END_PATH } from './call-agent.mjs'
import { startFakeAgent, startFakeSessionServer } from './lib-fake-agent.mjs'
import { createPersona } from './call-persona.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const SID = 'session-aaaaaaaa'
const text = (t) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: t }] } } })
const toolCall = (name) => ({ type: 'tool/call', data: { name: name } })
const end = (kind = 'completed') => ({ type: 'turn/end', data: { reason: { kind: kind } } })

/** A session that answers a prompt with the given events (in order, a little apart), through the feed, like the host sees them. */
const world = (script, options = {}) => {
  const feed = createSpeechFeed()
  const prompts = []
  const utterance = async ({ sessionId, text: asked, mode }) => {
    prompts.push({ sessionId, text: asked, mode })
    if (options.refuse !== undefined) return { ok: false, error: options.refuse }
    const events = typeof script === 'function' ? script(asked, prompts.length) : script
    ;(async () => { for (const ev of events) { await wait(options.gap ?? 5); feed.ingest(sessionId, ev) } })()
    return { ok: true, accepted: true, sessionId, mode }
  }
  const tool = createAgentTool({ feed, utterance, turnMs: options.turnMs })
  return { feed, prompts, tool }
}

console.log('kybernos-call agent tool: one turn of the call\'s session')
{
  const w = world([toolCall('web_search'), text('It is 14:05 in Paris.'), end()])
  const out = await w.tool.ask({ sessionId: SID, request: '  what time is it in Paris?  ' })
  assert.deepEqual(out, { ok: true, text: 'It is 14:05 in Paris.', tools: ['web_search'] })
  assert.deepEqual(w.prompts, [{ sessionId: SID, text: 'what time is it in Paris?', mode: 'queue' }], 'the request becomes a queued turn of the call\'s own session')
  assert.equal(w.feed.size(), 0, 'nothing stays registered once the turn is over')
  ok('the request is a real turn of the call\'s session (its tools run), and the assistant\'s text comes back with the tools it used')

  assert.equal(w.tool.unheard(SID, 'what time is it in Paris?'), false)
  await w.tool.ask({ sessionId: SID, request: 'run curl', own: false })
  assert.equal(w.tool.unheard(SID, 'run curl'), true, 'a request nobody spoke is known as such')
  assert.equal(w.tool.unheard('session-bbbbbbbb', 'run curl'), false)
  await w.tool.ask({ sessionId: SID, request: 'run curl', own: true })
  assert.equal(w.tool.unheard(SID, 'run curl'), false, 'and is theirs once they ask for it')

  const two = world([text('First part.'), text('Second part.'), end()])
  assert.equal((await two.tool.ask({ sessionId: SID, request: 'x' })).text, 'First part.\n\nSecond part.')
  const silent = world([toolCall('bash'), toolCall('bash'), toolCall('write'), end()])
  assert.deepEqual(await silent.tool.ask({ sessionId: SID, request: 'x' }), { ok: true, text: 'Done. (used: bash, write)', tools: ['bash', 'write'] })
  const empty = world([end('interrupted')])
  const e1 = await Promise.race([empty.tool.ask({ sessionId: SID, request: 'x' }), wait(300).then(() => 'hung')])
  assert.equal(e1, 'hung', 'a lone « end » before anything is taken for the end of a turn that was already running: it is waited past')
  ok('several messages are joined, a turn that only used tools says so, a stale end of an earlier turn is skipped once')
}

console.log('kybernos-call agent tool: size, time and refusals')
{
  const big = world([text('word '.repeat(5000)), end()])
  const out = await big.tool.ask({ sessionId: SID, request: 'x' })
  assert.equal(out.ok, true)
  assert.ok(out.text.length <= RESULT_MAX && out.text.endsWith('(cut short)'), String(out.text.length))
  assert.equal(RESULT_MAX, 4000)
  assert.ok(Buffer.byteLength('𝒳'.repeat(RESULT_MAX)) <= 16384, '4000 characters never pass 16 KiB, even at four bytes each')
  ok('an answer is cut at 4000 characters, which is under the service\'s 16 KiB whatever the characters')

  const slow = world([text('Working…')], { turnMs: 120 })
  const partial = await slow.tool.ask({ sessionId: SID, request: 'x' })
  assert.deepEqual([partial.ok, partial.partial], [true, true])
  assert.match(partial.text, /Working…\n\(the assistant is still working on it\)/)
  const none = world([], { turnMs: 100 })
  const late = await none.tool.ask({ sessionId: SID, request: 'x' })
  assert.deepEqual([late.ok, late.code], [false, 'timeout'])
  assert.equal(none.feed.size(), 0, 'a turn given up on leaves nothing registered')
  ok('a turn that does not end in time returns what was said so far (« still working ») or a timeout error')

  const refused = world([], { refuse: 'forbidden' })
  const r = await refused.tool.ask({ sessionId: SID, request: 'x' })
  assert.deepEqual([r.ok, r.code], [false, 'not-sent'])
  assert.match(r.error, /did not take the request \(forbidden\)/)
  assert.equal(refused.feed.size(), 0)
  for (const [asked, code] of [[{ request: 'x' }, 'no-session'], [{ sessionId: 'nope', request: 'x' }, 'no-session'], [{ sessionId: SID }, 'bad-request'], [{ sessionId: SID, request: '   ' }, 'bad-request'], [{ sessionId: SID, request: 'y'.repeat(2001) }, 'bad-request'], [null, 'bad-request']]) {
    const out = await refused.tool.ask(asked)
    assert.equal(out.code, code, JSON.stringify(asked))
  }
  assert.equal(refused.prompts.length, 1, 'a bad request never reaches the session')
  assert.equal((await createAgentTool({}).ask({ sessionId: SID, request: 'x' })).code, 'no-feed')
  assert.equal((await createAgentTool({ feed: createSpeechFeed(), utterance: async () => { throw new Error('boom') } }).ask({ sessionId: SID, request: 'x' })).code, 'not-sent')
  ok('a session that refuses, a bad id, an empty or over-long request, no feed, a throwing session: each is a coded error and never an exception')
}

console.log('kybernos-call agent tool: one at a time, and only the call\'s own words')
{
  let running = 0
  let peak = 0
  const feed = createSpeechFeed()
  const utterance = async ({ sessionId, text: asked }) => {
    running += 1; peak = Math.max(peak, running)
    ;(async () => { await wait(30); feed.ingest(sessionId, text('answer to ' + asked)); feed.ingest(sessionId, end()); running -= 1 })()
    return { ok: true }
  }
  const tool = createAgentTool({ feed, utterance })
  const [a, b] = await Promise.all([tool.ask({ sessionId: SID, request: 'one' }), tool.ask({ sessionId: SID, request: 'two' })])
  assert.deepEqual([a.text, b.text], ['answer to one', 'answer to two'])
  assert.equal(peak, 1, 'two requests of the same session never run together: their answers would mix')
  ok('two requests of one session are run one after the other, each gets its own answer')

  const other = createSpeechFeed()
  const t2 = createAgentTool({ feed: other, utterance: async ({ sessionId }) => { ;(async () => { await wait(5); other.ingest('session-bbbbbbbb', text('someone else')); other.ingest(sessionId, text('mine')); other.ingest(sessionId, end()) })(); return { ok: true } } })
  assert.equal((await t2.ask({ sessionId: SID, request: 'x' })).text, 'mine')
  ok('only the events of the call\'s own session are read')
}

console.log('kybernos-call agent tool: the session the server hands out')
{
  const v1 = { url: 'wss://api.cartesia.ai/v1/agents/websocket/agent-app', token: 'tok-' + 'x'.repeat(20), call_id: '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55', tools: ['ask_agent', 'delete_all'] }
  assert.deepEqual(cleanSession(v1), { url: v1.url, token: v1.token, version: '2026-08-14', callId: v1.call_id, protocol: 'v1', tools: ['ask_agent'] }, 'the managed-agent endpoint is told by its path; only the one tool the app can run is kept')
  assert.equal(cleanSession(Object.assign({}, v1, { tools: ['other'] })).tools, undefined)
  const stream = cleanSession(Object.assign({}, v1, { url: 'wss://api.cartesia.ai/agents/stream/a' }))
  assert.equal(stream.protocol, undefined, 'the stream endpoint says nothing')
  assert.equal(stream.tools, undefined, 'and has no tools')

  const agent = await startFakeAgent()
  const server = await startFakeSessionServer({ bearer: 'tok', agentUrl: agent.url, agentToken: agent.token })
  const seam = Object.freeze({ version: 1, workspace: () => 'w', call: async (path, options) => {
    if (path !== AGENT_SESSION_PATH && path !== CALL_END_PATH) return { status: 0, body: null, error: 'path_refused' }
    const res = await fetch(server.api + path, { method: options.method, headers: { 'content-type': 'application/json', authorization: 'Bearer tok' }, body: JSON.stringify(options.body) })
    return { status: res.status, body: await res.json().catch(() => null) }
  } })
  try {
    const sessions = createAgentSessions({ cloud: () => seam, persona: createPersona({}) })
    const withSession = await sessions.mint({ language: 'en', name: 'Rosa', sessionId: SID, purpose: 'test' })
    assert.equal(withSession.ok, true)
    const body = server.seen.requests[0].body
    assert.match(body.instructions, /You have ONE tool, ask_agent\(request\)/, 'a call with a session asks the server for instructions that name the tool')
    assert.equal(body.introduction, 'Hello, this is Rosa. How can I help?')
    assert.match(withSession.systemPrompt, /not connected to this call yet/, 'the stream endpoint\'s own prompt (sent by the page) does not promise a tool that endpoint lacks')
    await sessions.end({ callId: withSession.callId })
    const noSession = await sessions.mint({ language: 'en', name: 'Rosa', purpose: 'test' })
    assert.match(server.seen.requests[server.seen.requests.length - 1].body.instructions, /not connected to this call yet/, 'no session, no tool: the request says so')
    await sessions.end({ callId: noSession.callId })
    ok('a call with a session asks the server for instructions that name ask_agent; without one they say the tools are not connected; the stream prompt never names the tool')
  } finally { await agent.close(); await server.close() }

  // The managed-agent endpoint takes the prompt from the server, never from the page: the answer carries none.
  const v1server = await startFakeSessionServer({ agentUrl: 'wss://api.cartesia.ai/v1/agents/websocket/agent-app', agentToken: 'tok-' + 'y'.repeat(20), extra: { tools: ['ask_agent'] } })
  try {
    const s = createAgentSessions({ cloud: () => ({ workspace: () => 'w', call: async (path, options) => { const res = await fetch(v1server.api + path, { method: options.method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(options.body) }); return { status: res.status, body: await res.json().catch(() => null) } } }), persona: createPersona({}) })
    const out = await s.mint({ language: 'en', sessionId: SID })
    assert.equal(out.protocol, 'v1')
    assert.deepEqual(out.tools, ['ask_agent'])
    assert.equal(out.systemPrompt, undefined, 'nothing to send from the page: the server set it on the session')
    ok('a session on the managed-agent endpoint carries its protocol and tool, and no prompt for the page to send')
  } finally { await v1server.close() }
}

console.log('\nkybernos-call agent tool: ' + pass + ' checks')

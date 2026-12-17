import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildAgyPrompt, buildCheckpoint } from './agy-context.mjs'

const text = text => ({ type: 'text', text })
const user = (...content) => ({ role: 'user', source: { kind: 'user' }, content })
const assistant = (...content) => ({ role: 'assistant', source: { kind: 'model' }, content })
const checkpoint = (...content) => ({ role: 'user', source: { kind: 'compact-checkpoint' }, content })
const opts = (provider, ...messages) => ({ provider, model: 'example', sessionId: 'session', messages })
const build = (provider, ...messages) => buildAgyPrompt(opts(provider, ...messages))
const historyOf = chunks => chunks.find(b => b.type === 'text')?.text ?? ''
const promptChars = chunks => chunks.reduce((sum, b) => sum + (b.type === 'text' ? b.text.length : 0), 0)
const promptBytes = chunks => chunks.reduce((sum, b) => sum + (b.type === 'text' ? Buffer.byteLength(b.text) : 0), 0)
const id = 'sha256:' + '0'.repeat(64)
const fileBlock = { type: 'file', attachment: { attachmentId: id, name: 'note.txt', bytes: 5 } }
const imageBlock = { type: 'image', attachment: { attachmentId: id, mediaType: 'image/png', bytes: 5, width: 1, height: 1 } }

test('Claude keeps more than eight short messages; AgY stays at eight', async () => {
  const past = Array.from({ length: 12 }, (_, i) => user(text(`turn ${i}`)))
  const messages = [checkpoint(text('earlier checkpoint decision')), ...past, user(text('now'))]
  const claude = await build('claude-local', ...messages)
  const claudeHistory = historyOf(claude)
  for (let i = 0; i < 12; i++) assert.match(claudeHistory, new RegExp(`user: turn ${i}\\n`))
  assert.match(claudeHistory, /earlier checkpoint decision/)
  assert.doesNotMatch(claudeHistory, /omitted/)
  const agy = await build('agy-local', ...messages)
  const agyHistory = historyOf(agy)
  assert.match(agyHistory, /turn 4[\s\S]*turn 11/)
  assert.doesNotMatch(agyHistory, /turn [0-3]\n|earlier checkpoint decision|omitted/)
})

test('Claude history keeps privacy exclusions and attachment placeholders out', async () => {
  const messages = [
    user(text('visible prior'), fileBlock, imageBlock),
    user(text('[File "note.txt" (5 bytes, sha256:00000000): private]')),
    { role: 'user', source: { kind: 'notice' }, content: [text('private notice')] },
    { role: 'user', source: { kind: 'runtime-context', form: 'snapshot' }, content: [text('private snapshot')] },
    { role: 'assistant', source: { kind: 'model' }, content: [text('answer'), { type: 'reasoning', text: 'private reasoning' }] },
    { role: 'assistant', source: { kind: 'other' }, content: [text('private assistant')] },
    { role: 'tool', source: { kind: 'tool' }, content: [text('private tool')] },
    { role: 'system', content: [text('private system')] },
    checkpoint(text('checkpoint decision'), fileBlock),
    user(text('now'))
  ]
  const prompt = await buildAgyPrompt(opts('claude-local', ...messages), undefined, true)
  const prior = historyOf(prompt)
  assert.match(prior, /visible prior/)
  assert.match(prior, /assistant: answer/)
  assert.match(prior, /checkpoint decision/)
  assert.doesNotMatch(JSON.stringify(prompt), /private|note\.txt/)
  assert.doesNotMatch(prior, /omitted/)
  assert.deepEqual(prompt.at(-1), text('now'))
})

test('Claude caps prior history at 64000 characters and marks omitted messages', async () => {
  const payload = i => `m${i} ` + 'x'.repeat(20000)
  const messages = [
    user(text(payload(0))),
    user(text(payload(1))),
    user(text(payload(2))),
    user(text(payload(3))),
    user(text(payload(4))),
    user(text('now'))
  ]
  const prompt = await build('claude-local', ...messages)
  const prior = historyOf(prompt)
  assert.match(prior, /^Prior conversation \(context only\):\n\[2 earlier messages omitted\]\n/)
  assert.match(prior, /m2 /)
  assert.match(prior, /m3 /)
  assert.match(prior, /m4 /)
  assert.doesNotMatch(prior, /m[01] /)
  assert.ok(prior.length <= 64000, `history length ${prior.length}`)
  assert.ok(Buffer.byteLength(prior) <= 64000, `history bytes ${Buffer.byteLength(prior)}`)
  assert.ok(promptChars(prompt) <= 80000)
  assert.equal(promptChars(prompt), prior.length + 'now'.length)
})

test('Claude keeps a clipped newest prior line and respects UTF-8 byte limits', async () => {
  const huge = user(text('START ' + 'y'.repeat(70000) + ' END'))
  const clipped = await build('claude-local', huge, user(text('now')))
  const prior = historyOf(clipped)
  assert.match(prior, /START /)
  assert.doesNotMatch(prior, / END/)
  assert.match(prior, /\.\.\.\n\nCurrent user message:\n$/)
  assert.ok(prior.length <= 64000, `history length ${prior.length}`)
  assert.ok(Buffer.byteLength(prior) <= 64000, `history bytes ${Buffer.byteLength(prior)}`)

  const accented = 'é'.repeat(20000)
  const bytesPrompt = await build('claude-local',
    user(text(accented)), user(text(accented)), user(text('é'.repeat(16000))))
  const bytesPrior = historyOf(bytesPrompt)
  assert.match(bytesPrior, /\[1 earlier message omitted\]/)
  assert.ok(Buffer.byteLength(bytesPrior) <= 64000, `history bytes ${Buffer.byteLength(bytesPrior)}`)
  assert.ok(promptBytes(bytesPrompt) <= 96000, `prompt bytes ${promptBytes(bytesPrompt)}`)
  assert.ok(promptChars(bytesPrompt) <= 80000, `prompt chars ${promptChars(bytesPrompt)}`)
})

test('Claude long history still leaves 15000 characters for tool results', async () => {
  const messages = [0, 1, 2, 3].map(i => user(text(`p${i} ` + 'a'.repeat(20000))))
  messages.push(user(text('b'.repeat(16000))))
  const prompt = await build('claude-local', ...messages)
  const prior = historyOf(prompt)
  assert.ok(prior.length > 16000, 'Claude history must exceed the old 16000 character budget')
  assert.ok(prior.length <= 64000, `history length ${prior.length}`)
  const total = promptChars(prompt)
  assert.ok(total <= 80000, `prompt length ${total}`)
  assert.ok(95000 - total >= 15000, `tool result room ${95000 - total}`)
  assert.equal(prompt.at(-1).text.length, 16000)
})

test('Claude checkpoint retains earliest decisions and recent text with an explicit count', async () => {
  const middles = Array.from({ length: 6 }, (_, i) => user(text(`MID${i} ` + 'z'.repeat(40000))))
  const messages = [
    user(text('EARLY0 choose alpha')),
    assistant(text('EARLY1 keep alpha'), { type: 'reasoning', text: 'PRIVATE-REASONING' }),
    checkpoint(text('EARLY2 restored decision')),
    { role: 'user', source: { kind: 'notice' }, content: [text('PRIVATE-NOTICE')] },
    { role: 'tool', source: { kind: 'tool' }, content: [text('PRIVATE-TOOL')] },
    user(text('[File "note.txt" (5 bytes, sha256:00000000): PRIVATE-FILE]')),
    ...middles,
    user(text('RECENT0 latest request')),
    assistant(text('RECENT1 latest answer')),
    user(text('summarize this conversation'))
  ]
  const { prompt } = buildCheckpoint({ messages, sessionId: 'session' })
  const history = prompt[0].text
  assert.match(history, /EARLY0 choose alpha[\s\S]*EARLY1 keep alpha[\s\S]*EARLY2 restored decision/)
  assert.match(history, /RECENT0 latest request[\s\S]*RECENT1 latest answer/)
  assert.doesNotMatch(JSON.stringify(prompt), /PRIVATE|note\.txt|summarize this conversation/)
  const marker = /\[(\d+) messages? omitted\]/.exec(history)
  assert.ok(marker, 'the checkpoint must mark omitted middle messages')
  const missing = middles.filter((_, i) => !history.includes(`MID${i} `)).length
  assert.equal(Number(marker[1]), missing)
  assert.ok(missing > 0)
  assert.ok(history.indexOf('EARLY0') < marker.index && marker.index < history.indexOf('RECENT0'))
  assert.ok(history.length <= 64000, `checkpoint length ${history.length}`)
  assert.ok(Buffer.byteLength(history) <= 64000, `checkpoint bytes ${Buffer.byteLength(history)}`)
})

test('Claude checkpoint keeps small conversations whole and rejects invalid requests', async () => {
  const messages = [
    { role: 'system', content: [text('hidden')] },
    user(text('project goal')),
    assistant(text('chosen decision')),
    user(text('summarize this conversation'))
  ]
  const { prompt, toolProtocol } = buildCheckpoint({ messages, sessionId: 'session' })
  assert.match(prompt[0].text, /project goal[\s\S]*assistant: chosen decision/)
  assert.doesNotMatch(prompt[0].text, /hidden|omitted/)
  assert.match(toolProtocol, /Summarize the conversation/)
  assert.throws(() => buildCheckpoint({ messages, sessionId: '' }), /Missing checkpoint/)
  assert.throws(() => buildCheckpoint({ messages: messages.slice(0, -1), sessionId: 'session' }), /Missing checkpoint/)
})

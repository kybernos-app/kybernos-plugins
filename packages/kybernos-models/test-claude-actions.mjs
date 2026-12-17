import assert from 'node:assert/strict'
import { claudeTurn } from './claude-tools.mjs'
import { deliverTool, writeCard } from '../kybernos-office/deliver.mjs'

const options = text => ({
  provider: 'claude-local', sessionId: 'fixture',
  tools: ['read', 'edit', 'write', 'workflow', 'cloud_computer_task'].map(name => ({ name })),
  messages: [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }]
})
const ask = (turn, tool, args) => turn.parse(JSON.stringify({ token: turn.toolProtocol.split('Request token: ')[1], tool, args }))
const add = (o, call, text, isError = false) => o.messages.push(
  { role: 'assistant', source: { kind: 'model' }, content: [call] },
  { role: 'tool', source: { kind: 'tool' }, toolCallId: call.id, isError, content: [{ type: 'text', text }] })
const o = options('[edit doc.md] Change title')
const args = { file_path: 'doc.md', old_string: 'Old', new_string: 'New\nTitle' }
const initial = await claudeTurn(o)
assert.throws(() => ask(initial, 'edit', args))
add(o, ask(initial, 'read', { file_path: 'doc.md' }), 'Old')
const next = await claudeTurn(o)
assert.throws(() => ask(next, 'edit', { ...args, file_path: 'other' }))
const edit = ask(next, 'edit', args)
assert.deepEqual(JSON.parse(edit.arguments), args)
add(o, edit, 'Success')
assert.equal((await claudeTurn(o)).parse, undefined)
const natural = options('Fais la maquette déjà')
const journey = options('Explore AI Routing')
journey.tools.push({ name: 'present' })
const discovery = await claudeTurn(journey)
add(journey, ask(discovery, 'read', { file_path: 'routing/client.js' }), 'DO_NOT_REPLAY')
journey.messages[1].source.provider = 'claude-local'
journey.messages.push({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'Je propose une maquette AI Routing.' }] }, options('Maquette').messages[0])
let step = await claudeTurn(journey)
assert.match(step.prompt[0].text, /routing\/client.js/)
assert.doesNotMatch(JSON.stringify(step.prompt), /DO_NOT_REPLAY/)
assert.match(step.toolProtocol, /inspect relevant sources first/)
const restricted = structuredClone(journey)
restricted.tools = [{ name: 'read' }]
const readOnly = await claudeTurn(restricted)
assert.doesNotMatch(readOnly.toolProtocol, /write\(/)
assert.throws(() => ask(readOnly, 'write', { file_path: 'file.html', content: 'no' }))
await assert.rejects(claudeTurn({ ...options('[edit doc.md] Change title'), tools: restricted.tools }))
assert.equal(step.parse(JSON.stringify({ token: discovery.token, tool: 'read', args: { file_path: 'x' } })), undefined)
for (let i = 0; i < 11; i++) {
  add(journey, ask(step, 'read', { file_path: 'routing/client.js', offset: i + 1 }), 'a'.repeat(8100) + 'KEEP_THIS')
  step = await claudeTurn(journey)
  assert.match(step.prompt.at(-1).text, /KEEP_THIS/)
  const encoded = step.prompt.at(-1).text.split('truncated): ')[1]
  const records = JSON.parse(encoded)
  assert.equal(records.length, i + 1)
  assert.ok(encoded.length <= 32000)
  assert.ok(records.every(row => row.result.length && row.args.includes('routing/client.js')))
  if (i > 3) assert.ok(records.some(row => row.truncated))
}
const target = step.toolProtocol.match(/artifacts\/claude-[a-f0-9]+\/index\.html/)[0]
add(journey, ask(step, 'write', { file_path: target, content: '<title>AI Routing</title>' }), 'Success')
const presented = (await claudeTurn(journey)).direct
assert.equal(presented.name, 'present')
add(journey, presented, 'Success')
assert.match((await claudeTurn(journey)).prompt.at(-1).text, /Delivered to sidebar/)
assert.doesNotMatch((await claudeTurn(options('Maquette'))).toolProtocol, /write\(/)
assert.match((await claudeTurn(options('Fais une maquette sans script'))).toolProtocol, /write\(/)
assert.doesNotMatch((await claudeTurn(options('Fais une maquette sans écrire'))).toolProtocol, /write\(/)
natural.tools.push({ name: 'deliver_files' })
const create = await claudeTurn(natural)
const file_path = create.toolProtocol.match(/artifacts\/claude-[a-f0-9]+\/index\.html/)[0]
assert.throws(() => ask(create, 'write', { file_path: 'existing.html', content: 'overwrite' }))
const draft = ask(create, 'write', { file_path, content: '<title>Demo</title>' })
const denied = structuredClone(natural)
add(denied, draft, 'Rejected', true)
assert.equal((await claudeTurn(denied)).direct, undefined)
add(natural, draft, 'Success')
const native = structuredClone(natural)
native.tools = native.tools.filter(t => t.name !== 'deliver_files')
assert.equal((await claudeTurn(native)).direct, undefined)
native.tools.push({ name: 'present' })
const card = (await claudeTurn(native)).direct
assert.equal(card.name, 'present')
assert.deepEqual(JSON.parse(card.arguments), { files: [{ path: file_path }] })
add(native, card, 'Denied', true)
const refusal = await claudeTurn(native)
assert.equal(refusal.direct, undefined)
assert.match(refusal.prompt.at(-1).text, /Delivery failed/)
natural.tools.push({ name: 'present' })
const delivery = (await claudeTurn(natural)).direct
assert.equal(delivery.name, 'deliver_files')
assert.deepEqual(JSON.parse(delivery.arguments), { files: [{ path: file_path }] })
const cards = []
const exec = { agent: { session: { append: (...args) => cards.push(args) } }, callId: delivery.id }
const office = deliverTool(() => ({
  agents: { turnBoundaryOf: () => ({ openTurnStartSeq: 1, lastTurn: 1 }) },
  workingDirectory: { ensure: () => '/fixture' },
  fs: { lstat: () => ({ type: 'file' }), resolve: path => '/fixture/' + path,
    stat: path => path === '/fixture/' + file_path ? { type: 'file' } : undefined, processPath: path => path }
}))
const recorded = await office.options.execute(JSON.parse(delivery.arguments), exec)
assert.ok(writeCard(office.pending, exec, recorded))
assert.equal(writeCard(office.pending, exec, recorded), false)
assert.deepEqual(cards, [['deliverables/presented', { turn: 1, callId: delivery.id, files: [{ path: '/fixture/' + file_path }] }]])
add(natural, delivery, 'OK')
assert.match((await claudeTurn(natural)).prompt.at(-1).text, /Delivered to sidebar/)
delivery.arguments = JSON.stringify({ files: [{ path: 'unrelated.md' }] })
await assert.rejects(claudeTurn(natural), /Unexpected delivery/)
for (const text of ['Ne fais pas la maquette', 'Comment créer la maquette ?', 'Relis le texte : fais la maquette']) {
  const turn = await claudeTurn(options(text))
  assert.throws(() => ask(turn, 'write', { file_path, content: 'x' }))
}
const change = options('Modifie doc.md : change le titre')
const before = await claudeTurn(change)
assert.throws(() => ask(before, 'edit', args))
add(change, ask(before, 'read', { file_path: 'doc.md' }), 'Old')
assert.equal(ask(await claudeTurn(change), 'edit', args).name, 'edit')
const write = await claudeTurn(options('[write doc.md] Replace file'))
assert.equal(ask(write, 'write', { file_path: 'doc.md', content: 'first\nsecond' }).name, 'write')
for (const path of ['../foo', '/root', '.env', 'a/.git/config']) await assert.rejects(claudeTurn(options(`[write ${path}] Replace`)))
await assert.rejects(claudeTurn(options('[team dev-team] review')), /Only/)
const delegated = await claudeTurn(options('Délègue à DeepSeek : évalue la proposition'))
assert.equal(JSON.parse(delegated.direct.arguments).args.task, 'évalue la proposition')
for (const [prefix, name] of [['worker deepseek', 'workflow'], ['team review', 'workflow'], ['cloud-team dev-team', 'cloud_computer_task']]) {
  const task = 'Review the spec; `return false`'
  const opts = options(`[${prefix}] ${task}`)
  await assert.rejects(claudeTurn({ ...opts, tools: [] }))
  const { direct } = await claudeTurn(opts)
  assert.equal(direct.name, name)
  const input = JSON.parse(direct.arguments)
  if (name === 'workflow') {
    assert.equal(input.args.task, task)
    assert.ok(!input.script.includes(task))
  } else assert.deepEqual(input, { team: 'dev-team', mission: task })
  add(opts, direct, 'fixture output')
  const final = await claudeTurn(opts)
  assert.equal(final.parse, undefined)
  assert.match(final.prompt.at(-1).text, /fixture output/)
}

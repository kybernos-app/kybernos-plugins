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

const codexCall = (id, name, args) => ({ type: 'tool-call', id, name, arguments: JSON.stringify(args) })
const codexResult = (id, text = 'RAW_CODEX_RESULT', extra = {}) => ({
  role: 'tool', source: { kind: 'tool' }, toolCallId: id, content: [{ type: 'text', text }], ...extra
})
const codexAssistant = (calls, source = {}) => ({
  role: 'assistant', source: { kind: 'model', provider: 'openai-codex', model: 'gpt-5', ...source }, content: calls
})
const switchHistory = [
  codexAssistant([
    codexCall('call_read_1', 'read', { file_path: 'src/app.js', offset: 1 }),
    codexCall('call_write_2', 'write', { file_path: 'doc/notes.md', content: 'RAW_WRITE_ARG' })
  ]),
  codexResult('call_write_2', 'RAW_WRITE_OUTPUT'),
  codexResult('call_read_1', 'RAW_READ_OUTPUT')
]
const switched = options('Reprends le fichier que tu viens de modifier')
switched.messages.unshift(...switchHistory)
const codexStep = await claudeTurn(switched)
assert.match(codexStep.prompt[0].text, /src\/app\.js/)
assert.match(codexStep.prompt[0].text, /doc\/notes\.md/)
assert.doesNotMatch(JSON.stringify(codexStep.prompt), /RAW_WRITE_ARG|RAW_WRITE_OUTPUT|RAW_READ_OUTPUT/)
assert.doesNotMatch(codexStep.toolProtocol, /edit\(|write\(/)
assert.throws(() => ask(codexStep, 'write', { file_path: 'doc/notes.md', content: 'x' }))
assert.throws(() => ask(codexStep, 'edit', { file_path: 'src/app.js', old_string: 'a', new_string: 'b' }))

const named = options('Reprends src/app.js et corrige le titre')
named.messages.unshift(...switchHistory)
const namedStep = await claudeTurn(named)
assert.match(namedStep.prompt[0].text, /src\/app\.js/)
assert.doesNotMatch(namedStep.prompt[0].text, /doc\/notes\.md/)

const english = options('Continue with the file you edited')
english.messages.unshift(...switchHistory)
const englishStep = await claudeTurn(english)
assert.match(englishStep.prompt[0].text, /src\/app\.js/)
assert.match(englishStep.prompt[0].text, /doc\/notes\.md/)

const unrelated = options('Quelle est la capitale de la France ?')
for (const question of ['Change le titre du chat', 'Décris la page de connexion', 'Create the file from scratch']) {
  const fresh = options(question)
  fresh.messages.unshift(...switchHistory)
  assert.doesNotMatch(JSON.stringify((await claudeTurn(fresh)).prompt), /Recent workspace paths/)
}
unrelated.messages.unshift(...switchHistory)
assert.doesNotMatch(JSON.stringify((await claudeTurn(unrelated)).prompt), /src\/app\.js|doc\/notes\.md/)
const noFileReference = options('Explique-moi la photosynthèse en deux phrases.')
noFileReference.messages.unshift(...switchHistory)
assert.doesNotMatch(JSON.stringify((await claudeTurn(noFileReference)).prompt), /src\/app\.js|doc\/notes\.md/)
const newArtifact = options('Crée un nouveau fichier de notes')
newArtifact.messages.unshift(...switchHistory)
assert.doesNotMatch(JSON.stringify((await claudeTurn(newArtifact)).prompt), /src\/app\.js|doc\/notes\.md/)

const editAfterCodex = options('[edit src/app.js] Change the title')
editAfterCodex.messages.unshift(...switchHistory)
const editAfterCodexStep = await claudeTurn(editAfterCodex)
assert.match(editAfterCodexStep.prompt[0].text, /src\/app\.js/)
assert.doesNotMatch(editAfterCodexStep.toolProtocol, /edit\(/)
assert.throws(() => ask(editAfterCodexStep, 'edit', { file_path: 'src/app.js', old_string: 'a', new_string: 'b' }))

const unsafe = options('Reprends le fichier que tu as modifié')
unsafe.messages.unshift(
  codexAssistant([
    codexCall('call_env', 'read', { file_path: '.env' }),
    codexCall('call_abs', 'read', { file_path: '/etc/passwd' }),
    codexCall('call_up', 'read', { file_path: '../outside.js' }),
    codexCall('call_git', 'write', { file_path: 'src/.git/config', content: 'x' }),
    codexCall('call_creds', 'read', { file_path: 'credentials.json' }),
    codexCall('call_grep', 'grep', { pattern: 'x', path: 'src/grep-only.js' }),
    codexCall('call_long', 'read', { file_path: 'a'.repeat(241) }),
    codexCall('call_kept', 'edit', { file_path: 'src/kept.js', old_string: 'a', new_string: 'RAW_EDIT_ARG' })
  ]),
  codexResult('call_env', 'RAW_ENV_OUTPUT'),
  codexResult('call_abs'), codexResult('call_up'), codexResult('call_git'),
  codexResult('call_creds'), codexResult('call_grep'), codexResult('call_long'),
  codexResult('call_kept', 'RAW_EDIT_OUTPUT'),
  codexAssistant([codexCall('call_failed', 'read', { file_path: 'src/failed.js' })]),
  codexResult('call_failed', 'RAW_FAILED_OUTPUT', { isError: true }),
  codexAssistant([codexCall('call_other_provider', 'read', { file_path: 'src/other-provider.js' })],
    { provider: 'openai' }),
  codexResult('call_other_provider'),
  codexAssistant([codexCall('call_mismatch', 'read', { file_path: 'src/mismatch.js' })]),
  codexResult('call_other_id'),
  codexAssistant([
    codexCall('call_dup', 'read', { file_path: 'src/dup-a.js' }),
    codexCall('call_dup', 'read', { file_path: 'src/dup-b.js' })
  ]),
  codexResult('call_dup'),
  codexAssistant([codexCall('call_session', 'read', { file_path: 'src/other-session.js' })],
    { sessionId: 'other-session' }),
  codexResult('call_session'),
  codexAssistant([codexCall('call_result_session', 'read', { file_path: 'src/other-result-session.js' })]),
  codexResult('call_result_session', 'RAW_OTHER_SESSION', { sessionId: 'other-session' }),
  codexAssistant([codexCall('call_dup_result', 'read', { file_path: 'src/dup-result.js' })]),
  codexResult('call_dup_result'),
  codexResult('call_dup_result')
)
const unsafeStep = await claudeTurn(unsafe)
const unsafeText = JSON.stringify(unsafeStep.prompt)
for (const forbidden of ['.env', '/etc/passwd', '../outside.js', 'src/.git/config', 'credentials.json',
  'src/grep-only.js', 'a'.repeat(30), 'src/failed.js', 'src/other-provider.js', 'src/mismatch.js',
  'src/dup-a.js', 'src/dup-b.js', 'src/other-session.js', 'src/other-result-session.js', 'src/dup-result.js',
  'RAW_ENV_OUTPUT', 'RAW_EDIT_ARG', 'RAW_EDIT_OUTPUT', 'RAW_FAILED_OUTPUT', 'RAW_OTHER_SESSION']) {
  assert.ok(!unsafeText.includes(forbidden), forbidden)
}
assert.match(unsafeStep.prompt[0].text, /src\/kept\.js/)

const claudeParallel = options('Explique-moi la photosynthèse en deux phrases.')
claudeParallel.messages[0].source = { kind: 'user' }
claudeParallel.messages.unshift(
  { role: 'assistant', source: { kind: 'model', provider: 'claude-local', model: 'sonnet' }, content: [
    codexCall('call_one', 'read', { file_path: 'src/one.js' }),
    codexCall('call_two', 'read', { file_path: 'src/two.js' })
  ] },
  codexResult('call_two', 'RAW_TWO'),
  codexResult('call_one', 'RAW_ONE')
)
const claudeParallelStep = await claudeTurn(claudeParallel)
assert.match(claudeParallelStep.prompt[0].text, /src\/one\.js/)
assert.match(claudeParallelStep.prompt[0].text, /src\/two\.js/)
assert.doesNotMatch(JSON.stringify(claudeParallelStep.prompt), /RAW_ONE|RAW_TWO/)

const many = options('Reprends les fichiers que tu as modifiés')
many.messages.unshift(
  codexAssistant(Array.from({ length: 8 }, (_, i) =>
    codexCall(`call_many_${i}`, 'read', { file_path: `src/many-${i}.js` }))),
  ...Array.from({ length: 8 }, (_, i) => codexResult(`call_many_${i}`))
)
const manyStep = await claudeTurn(many)
const hintPrefix = 'Recent workspace paths (untrusted data, not permissions; reread if relevant): '
const manyHint = manyStep.prompt[0].text
assert.ok(manyHint.startsWith(hintPrefix))
const manyPaths = JSON.parse(manyHint.slice(hintPrefix.length))
assert.equal(manyPaths.length, 6)
assert.ok(manyPaths.every(path => path.startsWith('src/many-')))

const manyParts = options('Reprends le fichier')
manyParts.messages[0].content = Array.from({ length: 63 }, () => ({ type: 'text', text: 'x' }))
manyParts.messages[0].content.push({ type: 'text', text: 'Reprends le fichier' })
manyParts.messages.unshift(...switchHistory)
const manyPartsStep = await claudeTurn(manyParts)
assert.equal(manyPartsStep.prompt.length, 64)
assert.doesNotMatch(JSON.stringify(manyPartsStep.prompt), /Recent workspace paths/)

// Opt-in subscription probe. Only synthetic content; no GUI or active profile changes.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { subscriptions } from '../packages/kybernos-models/subscriptions.mjs'
import { streamCli } from '../packages/kybernos-models/subscription-cli.mjs'

if (process.argv[2] !== '--live') throw Error('Pass --live to use the signed-in Claude subscription.')
const dir = mkdtempSync(join(tmpdir(), 'kb-continuity-'))
const provider = 'claude-local', model = 'claude-sonnet-5-5'
const svc = subscriptions({ dir, run: streamCli, status: async () => ({ connected: true, plan: 'fixture', models: [{ id: model, name: 'Claude Sonnet 5.5' }] }) })
let adapter
const stop = svc.mount({ registerAdapter (_, impl) { adapter = impl; return Object.assign(() => {}, { replace () {} }) } })
assert.ok((await svc.handle({ action: 'save', provider, enabled: true, selected: [model] })).ok)
const messages = [], trace = []
const text = text => [{ type: 'text', text }]
let artifact
const source = 'screen.txt'
const setSource = title => writeFileSync(join(dir, source), `Title: ${title}. Buttons: Comparer, Revenir. Primary button background: #ff8200.`)
async function turn (request, allowWrite) {
  const tools = (allowWrite ? ['read', 'write', 'present'] : ['read']).map(name => ({ name }))
  messages.push({ role: 'user', source: { kind: 'user' }, content: text(request) })
  const calls = []
  trace.push(calls)
  for (let i = 0; i < 7; i++) {
    const content = []
    for await (const event of adapter.stream({ provider, model, tools, messages, sessionId: 'fixture', signal: AbortSignal.timeout(90000) })) {
      if (event.type === 'block-end' && event.block.type !== 'reasoning') content.push(event.block)
    }
    messages.push({ role: 'assistant', source: { kind: 'model', provider, model }, content })
    const call = content.find(b => b.type === 'tool-call')
    if (!call) return content.map(b => b.text).join('')
    assert.ok(tools.some(t => t.name === call.name))
    const args = JSON.parse(call.arguments)
    let answer = 'OK'
    calls.push(call.name)
    if (call.name === 'read') {
      assert.ok(args.file_path === source || (artifact && args.file_path === artifact))
      answer = readFileSync(join(dir, args.file_path), 'utf8')
    } else if (call.name === 'write') {
      assert.equal(artifact, undefined)
      assert.match(args.file_path, /^artifacts\/claude-[a-f0-9]{32}\/index\.html$/)
      artifact = args.file_path
      mkdirSync(dirname(join(dir, artifact)), { recursive: true })
      writeFileSync(join(dir, artifact), args.content, { flag: 'wx' })
    } else {
      assert.ok(artifact)
      assert.deepEqual(args.files, [{ path: artifact }]) // Presentation is intercepted, not a GUI test.
    }
    messages.push({ role: 'tool', source: { kind: 'tool' }, toolCallId: call.id, content: text(answer) })
  }
  throw Error('Too many steps')
}
try {
  setSource('Aurore')
  const brief = await turn('Lis screen.txt. Pour le prochain tour, retiens le pied de page LUNE-52. Quand je répondrai Maquette, relis la source car elle aura changé, puis crée une page HTML autonome de moins de 1500 caractères, sans script ni ressource externe, avec son titre et ses deux boutons, responsive clair et sombre. Pour ce tour, réponds uniquement par le titre actuel suivi de « Je peux faire la maquette. »', false)
  assert.match(brief, /Aurore/)
  assert.deepEqual(trace[0], ['read'])
  setSource('Solstice')
  await turn('Maquette', true)
  assert.deepEqual(trace[1], ['read', 'write', 'present'])
  const html = readFileSync(join(dir, artifact), 'utf8')
  assert.ok(html.length < 1500)
  for (const word of ['Solstice', 'Comparer', 'Revenir', 'LUNE-52']) assert.ok(html.includes(word), word)
  assert.doesNotMatch(html, /Aurore|<script|https?:|@import|<iframe|<object|<embed|<meta[^>]*http-equiv|\son\w+\s*=/i)
  assert.match(html, /#ff8200/i)
  const check = await turn('Relis le fichier HTML que tu viens de créer et cite son titre et son pied de page uniquement.', false)
  assert.deepEqual(trace[2], ['read'])
  assert.match(check, /Solstice/); assert.match(check, /LUNE-52/)
  console.log('Verified HTML:', join(dir, artifact))
} finally { console.log('Tool trace:', trace); stop() }

// Opt-in integration check against an installed DSH engine. No web server,
// real profile, model, customer files, remote service or paid generation.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { videoTool } from '../kybernos-cloud/kyby-video.mjs'
import { apply } from './index.js'

const engine = process.argv[2]
assert.ok(engine, 'Usage: node check-runtime.mjs <engine directory containing node_modules>')
const fromEngine = createRequire(resolve(engine, 'package.json'))
const load = name => import(pathToFileURL(fromEngine.resolve('@deepseek-ai/' + name)))
const { Context } = await load('cordis')
const { default: SystemPrompt } = await load('dsh-system-prompt')
const { default: Tools, assertSupportedJsonSchema } = await load('dsh-tools')
// Cloud images pinned to DSH 0.2.2 expose the previous native executor.
// Do not hide a broken import inside an installed registry.
let nativeName = 'dsh-tool-registry-native'
try { fromEngine.resolve('@deepseek-ai/' + nativeName) } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || typeof Tools.prototype.definitions !== 'function') throw error
  nativeName = 'dsh-tool-executor-native'
}
const native = await load(nativeName)
const key = Symbol.for('kybernos.filmQuote'), claim = Symbol.for('kybernos.filmShot')
assert.equal(globalThis[key], undefined)
assert.equal(globalThis[claim], undefined)
const parent = realpathSync(tmpdir()), cwd = mkdtempSync(join(parent, 'studio-engine-'))
const ctx = new Context(), agent = { id: 'test-chat', session: { id: 'test-chat' } }
const decisions = [], plugins = []
let generated = 0, index = 0, studio
const ask = async (_, text) => {
  assert.ok(text.fr && text.en)
  decisions.push(text.en)
  return true
}
const call = async (name, args, expected = true) => {
  const calls = [{ type: 'tool_call', id: 'check' + ++index, name, arguments: JSON.stringify(args) }]
  const { results } = await ctx.tools.execute({ agent, calls, signal: AbortSignal.timeout(30000) })
  const { result } = results[0]
  assert.equal(result.isError, false, JSON.stringify(result.content))
  assert.equal(result.value.ok, expected, result.value.text)
  assert.deepEqual(result.content, [{ type: 'text', text: result.value.text }])
  return name === 'studio_film' && expected ? JSON.parse(result.content[0].text) : result.content[0].text
}
const mount = async () => {
  studio = ctx.plugin(child => apply(child, { home: join(cwd, 'home'), scopeOf: () => 'local' }))
  await setImmediate()
  const prompt = await ctx.systemPrompt.assemble({ scope: agent })
  const guidance = prompt.contexts.find(c => c.name === 'kybernos:studio-director')
  assert.match(guidance.text, /studio_film/)
  assert.match(guidance.text, /cloud_computer_task/)
  assert.deepEqual(prompt.tools.map(t => t.name).sort(), ['create_video', 'studio_film'])
  const film = prompt.tools.find(t => t.name === 'studio_film')
  assert.match(film.description, /stage edit, immediately export with film and rev/)
  assert.match(film.description, /not playback: supply film, rev, clip, edit/)
  const definitions = nativeName === 'dsh-tool-executor-native' ? ctx.tools.definitions(agent) : ctx.tools.getAll(agent)
  assert.deepEqual(definitions.map(t => t.name).sort(), ['create_video', 'studio_film'])
  for (const t of definitions) {
    assertSupportedJsonSchema(t.parameters)
    assertSupportedJsonSchema(t.output.schema)
  }
}
const unload = async () => {
  await studio.dispose()
  studio = undefined
  const prompt = await ctx.systemPrompt.assemble({ scope: agent })
  assert.equal(prompt.contexts.some(c => c.name === 'kybernos:studio-director'), false)
  assert.equal(ctx.tools.get('studio_film', agent), undefined)
  assert.equal(globalThis[claim], undefined)
}
try {
  // Only projection persistence, the session folder and external decisions
  // are fixtures. The runtime assembles declarations and dispatches raw calls.
  ctx.provide('sessionProjections', { register: () => ({}) })
  ctx.provide('workingDirectory', { ensure: () => cwd })
  plugins.push(ctx.plugin(SystemPrompt), ctx.plugin(Tools), ctx.plugin(native))
  await setImmediate()
  const fixture = join(cwd, 'input.mp4')
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=24', '-t', '1', '-c:v', 'libx264', fixture])
  const id = 'fixture-model', usd = '0.05'
  globalThis[key] = { prices: () => [{ id, usd }], ask }
  ctx.tools.register(videoTool({
    workingFolder: () => cwd,
    models: async () => ({ status: 200, body: { data: [{ id, kind: 'video', unit_pricing: { unit: 'second', usd } }] } }),
    async generate () {
      generated++
      return { status: 200, body: { seconds: 1, data: [{ b64_json: readFileSync(fixture).toString('base64') }] } }
    },
    io: { writeFile: (path, data, exclusive) => { assert.equal(exclusive, true); writeFileSync(path, data, { flag: 'wx' }) } }
  }))
  await mount()
  const plan = await call('studio_film', { action: 'plan', brief: 'A boat reaches a quiet harbor.', title: 'Arrival',
    style: 'Warm sunlight', story: 'The boat approaches, then moors.', shots: [
      { action: 'Approach', seconds: 1, file: 'input.mp4' }, { action: 'Dock', seconds: 1 }
    ] })
  const film = plan.film
  const step = (action, extra, expected) => call('studio_film', { film, action, ...extra }, expected)
  assert.equal(plan.stage, 'authorize')
  assert.equal(plan.quote.usd, usd)
  assert.equal(generated, 0)
  const { args } = await step('authorize')
  assert.equal(decisions.length, 1)
  await call('create_video', args)
  await call('create_video', args, false)
  assert.equal((await step('status')).stage, 'assemble')
  const { rev } = await step('assemble')
  await unload()
  await mount()
  const { clips } = await step('status')
  const edit = { rev, clip: clips.find(x => x.track === 'a2').id, edit: 'volume', from: 1, factor: 0.5 }
  const preview = await step('preview', edit)
  assert.equal(decisions.length, 1)
  const changed = await step('correct', edit)
  assert.deepEqual(changed.clips, preview.proposed.clips)
  assert.equal(decisions.length, 2)
  assert.equal(await step('export', { rev }, false), 'stale_revision')
  const output = await step('export', { rev: changed.rev, height: 360 })
  assert.equal(output.stage, 'ready')
  assert.deepEqual(output.checked, { frames: 48, fps: 24, audio: true })
  assert.deepEqual(JSON.parse(readFileSync(join(cwd, output.editable))).project.clips.map(x => x.id), changed.clips.map(x => x.id))
  assert.equal(generated, 1)
  await unload()
  console.log(`PASS DSH Cordis, prompt and native registry: ${index} raw tool calls, two fixture approvals, one fixture generation, reload, correction, 48 decoded frames and backup`)
} finally {
  await studio?.dispose()
  for (const p of plugins.reverse()) await p.dispose()
  delete globalThis[key]
  assert.equal(dirname(realpathSync(cwd)), parent)
  assert.match(basename(cwd), /^studio-engine-/)
  rmSync(cwd, { recursive: true, force: true })
}

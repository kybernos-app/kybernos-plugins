// THE CONTRACT WITH THE INSIDE OF OLLAMA. ollama-engine.mjs leans on three things Ollama promises to nobody (its header lists them). This test
// says clearly WHICH ONE changed, so that an Ollama update that breaks the reading of names is found here and not by a person.
//   Always: the shapes, on recorded answers.
//   With an Ollama on this computer: where its inner engine is, and the options it takes. A computer without Ollama says so and goes on
//   (KYBERNOS_PII_CONTRACT=strict makes that a failure).
//   With PII-Tracer pulled too: the model's file, the engine started for real, and a name found.
//   After an Ollama update: `node packages/kybernos-pii/test-ollama-contract.mjs`; green → put its version in CHECKED_WITH.
import { execFileSync, spawn } from 'node:child_process'
import { CHECKED_WITH, EngineError, VECTOR, createEngine, engineArgs, enginePlaces, findEngine, findModel, missingFlags, modelFile, ollamaBase, ollamaPrograms, readTokens, readVectors } from './ollama-engine.mjs'
import { findByTracer, loadHeads } from './tracer.mjs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '\n      ' + detail)); if (!cond) bad++ }
const code = (f) => { try { f(); return 'none' } catch (e) { return e instanceof EngineError ? e.code : 'other: ' + e.message } }
const codeOf = (p) => p.then(() => 'none', (e) => (e instanceof EngineError ? e.code : 'other: ' + e.message))

console.log('shapes')
const blob = '/Users/x/.ollama/models/blobs/sha256-' + 'a'.repeat(64)
ok('/api/show: the file of the model', modelFile({ modelfile: '# FROM hf.co/x\n\nFROM ' + blob + '\nTEMPLATE x' }) === blob)
ok('/api/show without it: SHOW_CHANGED', code(() => modelFile({ modelfile: 'FROM qwen3:4b' })) === 'SHOW_CHANGED' && code(() => modelFile(null)) === 'SHOW_CHANGED')
ok('/tokenize: the pieces', readTokens({ tokens: [{ id: 1, piece: 'É' }, { id: 2, piece: [240, 159] }] }).length === 2)
ok('/tokenize without pieces: TOKENIZE_CHANGED', code(() => readTokens({ tokens: [1, 2] })) === 'TOKENIZE_CHANGED' && code(() => readTokens({})) === 'TOKENIZE_CHANGED')
const vec = new Array(VECTOR).fill(0)
ok('/embeddings: one vector per token', readVectors([{ index: 0, embedding: [vec, vec] }]).length === 2)
ok('/embeddings with one vector for the text, or another size: EMBEDDINGS_CHANGED', code(() => readVectors([{ embedding: vec }])) === 'EMBEDDINGS_CHANGED' && code(() => readVectors([{ embedding: [[1]] }])) === 'EMBEDDINGS_CHANGED' && code(() => readVectors({ data: [] })) === 'EMBEDDINGS_CHANGED')

console.log('places')
const here = (list) => ({ env: { PATH: '/opt/homebrew/bin' }, real: (p) => p.replace('/opt/homebrew/bin', '/opt/homebrew/Cellar/ollama/9/bin'), exists: (p) => list.includes(p) })
ok('Homebrew, the Mac app and a Linux archive are known', findEngine(here(['/opt/homebrew/bin/ollama', '/opt/homebrew/Cellar/ollama/9/libexec/lib/ollama/llama-server'])).endsWith('/libexec/lib/ollama/llama-server') &&
  enginePlaces('/Applications/Ollama.app/Contents/Resources/ollama').includes('/Applications/Ollama.app/Contents/Resources/llama-server') && enginePlaces('/usr/local/bin/ollama').includes('/usr/local/lib/ollama/llama-server'))
ok('no Ollama: OLLAMA_ABSENT; Ollama without its engine: ENGINE_MOVED', code(() => findEngine(here([]))) === 'OLLAMA_ABSENT' && code(() => findEngine(here(['/opt/homebrew/bin/ollama']))) === 'ENGINE_MOVED')
ok('only an Ollama of this computer is asked', ollamaBase({ OLLAMA_HOST: '127.0.0.1:11500' }) === 'http://127.0.0.1:11500' && ['0.0.0.0', 'http://gpu.example.com:11434', '192.168.1.4:11434', '127.0.0.1.example.com'].every((h) => ollamaBase({ OLLAMA_HOST: h }) === 'http://127.0.0.1:11434'))
ok('the engine listens to this computer only', engineArgs('/m', 5).join(' ').includes('--host 127.0.0.1 --port 5 '))
ok('a model that is not pulled: MODEL_ABSENT; a silent Ollama: OLLAMA_STOPPED', await codeOf(findModel({ ask: async () => ({ status: 404, ok: false }) })) === 'MODEL_ABSENT' && await codeOf(findModel({ ask: async () => { throw new Error('refused') } })) === 'OLLAMA_STOPPED')

console.log('the engine’s life, on a fake one')
{
  const kills = []
  const fake = (asks) => {
    const on = {}
    const child = { once: (k, f) => { on[k] = f }, kill: () => { kills.push(1); if (on.exit) on.exit() } }
    let starts = 0
    const e = createEngine({ idleMs: 60, startMs: 400, locate: () => '/x', model: async () => '/m', port: async () => 7, start: () => { starts++; return child }, ask: async (u, o) => asks(u.replace('http://127.0.0.1:7', ''), o) })
    return { e, starts: () => starts }
  }
  const json = (x) => ({ ok: true, status: 200, json: async () => x })
  const good = fake(async (u) => json(u === '/tokenize' ? { tokens: [{ piece: 'hi' }] } : [{ embedding: [vec] }]))
  const [a, b] = await Promise.all([good.e.read('hi'), good.e.read('hi')])
  ok('two texts at once start one engine', a.vectors.length === 1 && b.tokens.length === 1 && good.starts() === 1)
  await new Promise((resolve) => { setTimeout(resolve, 150) })
  ok('it stops after its idle time', kills.length === 1 && !good.e.running())
  const long = fake(async (u) => (u === '/embeddings' ? { ok: false, status: 500, text: async () => 'input (1052 tokens) is too large to process' } : json({ tokens: [{ piece: 'hi' }] })))
  ok('a text too long has its own code', await codeOf(long.e.read('hi')) === 'TOO_LONG'); long.e.stop()
  const mute = fake(async () => { throw new Error('no') })
  ok('an engine that never answers: ENGINE_SLOW, and it is stopped', await codeOf(mute.e.read('hi')) === 'ENGINE_SLOW' && !mute.e.running())
}

console.log('the Ollama of this computer (checked with ' + CHECKED_WITH + ')')
const program = ollamaPrograms().find((p) => { try { execFileSync(p, ['--version'], { stdio: 'ignore', timeout: 8000 }); return true } catch (e) { return false } })
if (program === undefined) {
  console.log('  – no Ollama here: its inside is not checked on this computer')
  ok('strict mode asks for an Ollama', process.env.KYBERNOS_PII_CONTRACT !== 'strict')
} else {
  const version = /(\d+\.\d+\.\d+\S*)/.exec(execFileSync(program, ['--version'], { encoding: 'utf8', timeout: 8000 }))?.[1] ?? '?'
  const why = 'OLLAMA CHANGED INSIDE (version ' + version + ', last checked ' + CHECKED_WITH + '): '
  let path = null
  try { path = findEngine() } catch (e) { ok('its inner engine is where it was', false, why + e.message + ' → enginePlaces()') }
  if (path !== null) {
    ok('its inner engine is where it was', true)
    let gone = null
    try { gone = await missingFlags(path) } catch (e) { gone = [e.message] }
    ok('it takes the same options', gone.length === 0, why + 'missing ' + gone.join(', ') + ' → engineArgs()')
    const state = await codeOf(findModel())
    if (state === 'MODEL_ABSENT' || state === 'OLLAMA_STOPPED') console.log('  – ' + (state === 'MODEL_ABSENT' ? 'PII-Tracer is not pulled' : 'Ollama is not running') + ': the engine is not started here')
    else if (state !== 'none') ok('it names the file of a model', false, why + state + ' → modelFile()')
    else {
      const engine = createEngine()
      try {
        const text = 'Bonjour, je suis Camille Verdier 👋 et j’habite Lyon.'
        const found = (await findByTracer(text, engine.read, loadHeads())).map((s) => s.kind + ':' + text.slice(s.start, s.end))
        ok('PII-Tracer runs in it and finds a name', found.includes('person:Camille Verdier'), why + 'found ' + JSON.stringify(found) + ' (another model file, or other vectors)')
        // The app is killed: its engine goes too.
        const orphan = spawn(process.execPath, ['--input-type=module', '-e', 'import { createEngine } from ' + JSON.stringify(new URL('./ollama-engine.mjs', import.meta.url).href) + '; const e = createEngine(); await e.read("Bonjour"); console.log("ready"); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'inherit'] })
        await new Promise((resolve) => { orphan.stdout.once('data', resolve); orphan.once('exit', resolve) })
        const count = () => { try { return execFileSync('pgrep', ['-P', String(orphan.pid)], { encoding: 'utf8' }).trim().split('\n') } catch (e) { return [] } }
        const shell = count()[0]
        const alive = () => { try { process.kill(Number(shell), 0); return true } catch (e) { return false } }
        const before = alive()
        orphan.kill('SIGKILL')
        for (let i = 0; i < 40 && alive(); i++) await new Promise((resolve) => { setTimeout(resolve, 100) })
        ok('an app that is killed leaves no engine behind', before && !alive())
      } catch (e) { ok('PII-Tracer runs in it and finds a name', false, why + (e.code ?? '') + ' ' + e.message) } finally { engine.stop() }
    }
  }
}
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)

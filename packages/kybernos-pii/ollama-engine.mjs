// THE ONLY FILE THAT KNOWS THE INSIDE OF OLLAMA.
//
// Ollama's public API has no way to label the tokens of a text, nor to give one vector per token. The program it ships beside itself, the
// `llama-server` of llama.cpp, does. So: Ollama downloads and keeps the model (public: `ollama pull`, `/api/show`), and this file starts that
// inner program on the model's file, on a port of this computer only. What is not a promise of Ollama, and may move in any release:
//   1. where `llama-server` is (`enginePlaces`) and the options it takes (`ENGINE_FLAGS`);
//   2. that `/api/show` names the model's file in its Modelfile (`modelFile`);
//   3. the shape of `POST /tokenize` and `POST /embeddings` (`readTokens`, `readVectors`).
// test-ollama-contract.mjs checks the three against the Ollama of this computer and says which one changed. At run time the same break is an
// EngineError with a code, and the plugin goes on with its rules alone.
import { execFile, spawn } from 'node:child_process'
import { accessSync, constants, realpathSync } from 'node:fs'
import { createServer } from 'node:net'
import { delimiter, dirname, join } from 'node:path'

/** The last Ollama this was checked with. A newer one is used all the same: the contract is read, not the number. */
export const CHECKED_WITH = '0.40.5'
export const MODEL = 'hf.co/perplexity-ai/PII-Tracer-GGUF'
export const VECTOR = 1024
const BATCH = 1024
export const ENGINE_FLAGS = ['--embeddings', '--pooling', '--host', '--port', '--ctx-size', '--batch-size', '--ubatch-size', '--parallel', '--gpu-layers']

export class EngineError extends Error {
  constructor (code, message) { super(message); this.code = code }
}

/** Ollama's own address: $OLLAMA_HOST when it is on this computer, else the default one. Never another machine: the text would go there. */
export function ollamaBase (env = process.env) {
  const raw = typeof env.OLLAMA_HOST === 'string' ? env.OLLAMA_HOST.trim() : ''
  const m = /^(?:http:\/\/)?(127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?\/?$/.exec(raw)
  return m === null ? 'http://127.0.0.1:11434' : 'http://' + m[1] + ':' + (m[2] || '11434')
}

const runnable = (p) => { try { accessSync(p, constants.X_OK); return true } catch (e) { return false } }
/** Where the `ollama` program is: the PATH, then the usual places (an app started from the Dock has a short PATH). */
export function ollamaPrograms (env = process.env) {
  const dirs = String(env.PATH || '').split(delimiter).filter((d) => d !== '').concat(['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/Applications/Ollama.app/Contents/Resources'])
  return [...new Set(dirs.map((d) => join(d, 'ollama')))]
}
/** Where `llama-server` may be beside an `ollama` program: Homebrew, the Mac app, a Linux archive. */
export const enginePlaces = (program) => {
  const dir = dirname(program)
  return [join(dir, '..', 'libexec', 'lib', 'ollama'), dir, join(dir, 'lib', 'ollama'), join(dir, '..', 'lib', 'ollama')].map((d) => join(d, 'llama-server'))
}
/** The inner engine of the Ollama installed here. Throws OLLAMA_ABSENT, or ENGINE_MOVED when Ollama is here without it. */
export function findEngine ({ env = process.env, exists = runnable, real = realpathSync } = {}) {
  const programs = ollamaPrograms(env).filter(exists)
  if (programs.length === 0) throw new EngineError('OLLAMA_ABSENT', 'Ollama is not installed on this computer')
  const tried = []
  for (const p of programs) {
    let r = p
    try { r = real(p) } catch (e) { /* the link itself is tried */ }
    for (const place of enginePlaces(r)) { tried.push(place); if (exists(place)) return place }
  }
  throw new EngineError('ENGINE_MOVED', 'Ollama is installed but its inner engine is not where version ' + CHECKED_WITH + ' keeps it. Tried: ' + tried.join(', '))
}

/** The model's file, read in the answer of `/api/show`. */
export function modelFile (body) {
  const m = /^FROM (\S.*)$/m.exec(String(body !== null && typeof body === 'object' ? body.modelfile : '').replace(/^#.*$/gm, ''))
  if (m === null || !/[\\/]blobs[\\/]sha256-[0-9a-f]{64}$/.test(m[1].trim())) throw new EngineError('SHOW_CHANGED', 'Ollama no longer names the file of a model in /api/show')
  return m[1].trim()
}
/** Asks Ollama for the model: its file, or OLLAMA_STOPPED / MODEL_ABSENT. */
export async function findModel ({ base = ollamaBase(), ask = fetch, model = MODEL } = {}) {
  let r
  try { r = await ask(base + '/api/show', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model }), signal: AbortSignal.timeout(4000) }) } catch (e) { throw new EngineError('OLLAMA_STOPPED', 'Ollama does not answer') }
  if (r.status === 404) throw new EngineError('MODEL_ABSENT', 'PII-Tracer is not installed in Ollama')
  if (!r.ok) throw new EngineError('OLLAMA_STOPPED', 'Ollama answered ' + r.status)
  return modelFile(await r.json())
}

export const engineArgs = (file, port) => ['--model', file, '--host', '127.0.0.1', '--port', String(port), '--embeddings', '--pooling', 'none',
  '--ctx-size', String(BATCH), '--batch-size', String(BATCH), '--ubatch-size', String(BATCH), '--parallel', '1', '--gpu-layers', '99']

export function readTokens (body) {
  const t = body !== null && typeof body === 'object' ? body.tokens : undefined
  if (!Array.isArray(t) || t.some((x) => x === null || typeof x !== 'object' || (typeof x.piece !== 'string' && !Array.isArray(x.piece)))) throw new EngineError('TOKENIZE_CHANGED', 'the inner engine of Ollama no longer answers /tokenize with the pieces of the text')
  return t
}
export function readVectors (body) {
  const v = Array.isArray(body) && body[0] !== null && typeof body[0] === 'object' ? body[0].embedding : undefined
  if (!Array.isArray(v) || v.some((x) => !Array.isArray(x) || x.length !== VECTOR)) throw new EngineError('EMBEDDINGS_CHANGED', 'the inner engine of Ollama no longer answers /embeddings with one vector of ' + VECTOR + ' numbers per token')
  return v
}

// The engine never outlives the app, even one that is killed: a small shell holds the other end of a pipe, and ends the engine when it closes.
const LEASH = 'exec 3<&0; "$@" </dev/null 3<&- & p=$!; (cat <&3 >/dev/null; kill $p 2>/dev/null) & wait $p'
const leashed = (path, args) => (process.platform === 'win32' ? spawn(path, args, { stdio: 'ignore', windowsHide: true }) : spawn('/bin/sh', ['-c', LEASH, 'kybernos-pii', path, ...args], { stdio: ['pipe', 'ignore', 'ignore'] }))

const freePort = () => new Promise((resolve, reject) => { const s = createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
/** The options of the engine that this file needs and that its `--help` no longer lists. */
export const missingFlags = (path) => new Promise((resolve, reject) => execFile(path, ['--help'], { timeout: 10000, maxBuffer: 4e6 }, (e, out, err) => {
  const help = String(out) + String(err)
  if (help.trim() === '') return reject(new EngineError('ENGINE_CHANGED', 'the inner engine of Ollama does not start: ' + String(e && e.message)))
  resolve(ENGINE_FLAGS.filter((f) => !new RegExp('(?:^|[\\s,])' + f + '(?:[\\s,]|$)', 'm').test(help)))
}))

/**
 * The engine, started at the first text and stopped after `idleMs` without one (it holds about 1.7 GB while it runs). Its text goes by the
 * loopback address only and it writes no log. `read(text)` answers { tokens, vectors }.
 */
export function createEngine ({ idleMs = 10 * 60 * 1000, startMs = 20000, start = leashed, ask = fetch, locate = findEngine, model = findModel, port = freePort } = {}) {
  let child = null
  let base = ''
  let starting = null
  let idle = null
  let turn = Promise.resolve()
  const stop = () => { clearTimeout(idle); const c = child; child = null; if (c !== null) { try { if (c.stdin) c.stdin.end(); else c.kill('SIGTERM') } catch (e) { /* already gone */ } } }
  const rest = () => { clearTimeout(idle); idle = setTimeout(stop, idleMs); if (typeof idle.unref === 'function') idle.unref() }
  const launch = async () => {
    const path = locate()
    const file = await model()
    const n = await port()
    const c = start(path, engineArgs(file, n))
    if (c.stdin) c.stdin.on('error', () => {})
    let dead = false
    c.once('error', () => { dead = true })
    c.once('exit', () => { dead = true; if (child === c) child = null })
    child = c
    base = 'http://127.0.0.1:' + n
    for (const end = Date.now() + startMs; Date.now() < end;) {
      if (dead) throw new EngineError('ENGINE_CHANGED', 'the inner engine of Ollama stopped at once: its options may have changed')
      try { if ((await ask(base + '/health', { signal: AbortSignal.timeout(1000) })).ok) return } catch (e) { /* not yet */ }
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    stop()
    throw new EngineError('ENGINE_SLOW', 'the inner engine of Ollama did not answer in ' + Math.round(startMs / 1000) + ' s')
  }
  const ready = async () => {
    if (child !== null && starting === null) return
    if (starting === null) starting = launch().finally(() => { starting = null })
    await starting
  }
  const post = async (path, body, signal) => {
    const limit = AbortSignal.timeout(15000)
    const r = await ask(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: signal === undefined ? limit : AbortSignal.any([signal, limit]) })
    if (r.ok) return r.json()
    const said = (await r.text()).slice(0, 300)
    throw new EngineError(/too large|exceeds?/i.test(said) ? 'TOO_LONG' : 'ENGINE_CHANGED', 'the inner engine of Ollama answered ' + r.status + (/too large|exceeds?/i.test(said) ? ' (text too long)' : ''))
  }
  const one = async (text, signal) => {
    await ready()
    rest()
    const tokens = readTokens(await post('/tokenize', { content: text, with_pieces: true, add_special: false }, signal))
    if (tokens.length > BATCH) throw new EngineError('TOO_LONG', 'text too long')
    return { tokens, vectors: readVectors(await post('/embeddings', { content: text }, signal)) }
  }
  return {
    /** One text at a time: the engine has one seat. */
    read: (text, signal) => { const r = turn.then(() => one(text, signal)); turn = r.catch(() => {}); return r },
    stop,
    running: () => child !== null
  }
}

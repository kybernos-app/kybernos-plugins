// The ONNX engine: downloads a small model on the person's click, keeps it under the DSH home, runs it in a thread. No terminal, no installer, no
// program of the computer is used, and the same files run on a Mac, on Windows and on Linux.
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { open, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { ENGINE, ONNX_MODELS } from './onnx-models.mjs'

const IDLE_MS = 5 * 60 * 1000
const RUN_MS = 60 * 1000
const TRIES = 4
const WORKER = fileURLToPath(new URL('./onnx-worker.mjs', import.meta.url))
const oops = (code, message) => Object.assign(new Error(message || code), { code })

const hashOf = (file) => new Promise((resolve, reject) => { const h = createHash('sha256'); createReadStream(file).on('error', reject).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))) })

/** One pinned file → `to`. A cut connection goes on where it stopped; what does not match its size and its sha256 is thrown away. */
export async function download (file, to, { fetch = globalThis.fetch, signal, onBytes = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last = null
  for (let n = 0; n < TRIES; n++) {
    if (signal !== undefined && signal.aborted) throw oops('CANCELLED')
    let have = existsSync(to) ? statSync(to).size : 0
    if (have >= file.bytes) { rmSync(to, { force: true }); have = 0 }
    let out = null
    try {
      const r = await fetch(file.url, { signal, headers: have > 0 ? { range: 'bytes=' + have + '-' } : {} })
      if (!r.ok || r.body === null) throw oops(r.status === 404 ? 'GONE' : 'NETWORK', 'HTTP ' + r.status + ' for ' + file.name)
      if (r.status !== 206) have = 0
      out = await open(to, have > 0 ? 'a' : 'w')
      onBytes(have)
      for await (const chunk of r.body) {
        have += chunk.length
        if (have > file.bytes) throw oops('MISMATCH', file.name + ' is larger than expected')
        await out.write(chunk)
        onBytes(have)
      }
      await out.close()
      out = null
      if (have < file.bytes) throw oops('NETWORK', file.name + ': connection reset')
      if (await hashOf(to) !== file.sha256) throw oops('MISMATCH', file.name + ' is not the file expected')
      return
    } catch (e) {
      if (out !== null) await out.close().catch(() => {})
      if (signal !== undefined && signal.aborted) throw oops('CANCELLED')
      if (e !== null && typeof e === 'object' && (e.code === 'MISMATCH' || e.code === 'GONE')) { rmSync(to, { force: true }); throw e }
      if (e !== null && typeof e === 'object' && e.code === 'ENOSPC') throw oops('DISK', 'no space left on device')
      last = e
      if (n + 1 < TRIES) await wait(1000 * (n + 1))
    }
  }
  throw last !== null && typeof last === 'object' && last.code === 'NETWORK' ? last : oops('NETWORK', 'connection reset')
}

/**
 * `home`: () => the DSH home. The rest are seams for the tests.
 * A folder is either whole or not there: files arrive in `<name>.part`, each is checked, then the folder takes its name.
 */
export function createOnnx ({ home, fetch, models = ONNX_MODELS, engine = ENGINE, worker = (data) => new Worker(WORKER, { workerData: data }), idleMs = IDLE_MS, runMs = RUN_MS, freeBytes = async (dir) => { const s = await statfs(dir); return s.bavail * s.bsize } }) {
  const root = () => { const h = home(); if (typeof h !== 'string' || h === '') throw oops('NO_HOME'); return join(h, 'kybernos', 'onnx') }
  const engineDir = () => join(root(), 'engine', engine.version)
  const modelDir = (m) => join(root(), 'models', m.id)
  // The pins are the identity: a model whose files changed with a new version of this bundle is downloaded again.
  const print = (files) => createHash('sha256').update(files.map((f) => f.name + f.sha256).join()).digest('hex')
  const whole = (dir, files) => { try { return readFileSync(join(dir, 'whole'), 'utf8') === print(files) && files.every((f) => statSync(join(dir, f.name)).size === f.bytes) } catch (e) { return false } }
  const known = (id) => { const m = models.find((x) => x.id === id); if (m === undefined) throw oops('UNKNOWN_MODEL', String(id)); return m }
  const running = new Map() // id → { w, waiting, timer, next }

  const installed = (id) => { try { return whole(modelDir(known(id)), known(id).files) && whole(engineDir(), engine.files) } catch (e) { return false } }
  const halt = (id) => {
    const r = running.get(id)
    if (r === undefined) return
    running.delete(id)
    clearTimeout(r.timer)
    for (const one of r.waiting.values()) one.reject(oops('STOPPED'))
    try { r.w.terminate() } catch (e) { /* already gone */ }
  }
  const start = async (m) => {
    // The engine is code: it is read again against its pins before it runs.
    for (const f of engine.files) if (await hashOf(join(engineDir(), f.name)) !== f.sha256) throw oops('MISMATCH', f.name + ' changed on the disk')
    const there = running.get(m.id)
    if (there !== undefined) return there
    const r = { w: worker({ engineDir: engineDir(), modelDir: modelDir(m), task: m.task, labels: m.labels }), waiting: new Map(), timer: null, next: 1 }
    running.set(m.id, r)
    r.w.on('message', (x) => { const one = r.waiting.get(x.id); if (one === undefined) return; r.waiting.delete(x.id); if (x.ok) one.resolve(x.result); else one.reject(oops('ENGINE', x.error)) })
    const gone = (e) => { if (running.get(m.id) === r) running.delete(m.id); clearTimeout(r.timer); for (const one of r.waiting.values()) one.reject(oops('ENGINE', String(e && e.message ? e.message : 'the engine stopped'))); r.waiting.clear() }
    r.w.on('error', gone)
    r.w.on('exit', gone)
    if (typeof r.w.unref === 'function') r.w.unref()
    return r
  }

  return {
    installed,
    /** Downloads the engine if it is not there, then the model. `onProgress({ got, total })`. */
    async install (id, { signal, onProgress = () => {} } = {}) {
      const m = known(id)
      const sets = [[engineDir(), engine.files], [modelDir(m), m.files]].filter(([dir, files]) => !whole(dir, files))
      const total = sets.reduce((n, [, files]) => n + files.reduce((k, f) => k + f.bytes, 0), 0)
      mkdirSync(root(), { recursive: true })
      if (total > 0 && await freeBytes(root()) < total + 500e6) throw oops('DISK', 'no space left on device')
      let done = 0
      for (const [dir, files] of sets) {
        const part = dir + '.part'
        mkdirSync(part, { recursive: true })
        for (const f of files) {
          const to = join(part, f.name)
          if (!(existsSync(to) && statSync(to).size === f.bytes && await hashOf(to) === f.sha256)) await download(f, to, { fetch, signal, onBytes: (b) => onProgress({ got: done + b, total }) })
          done += f.bytes
          onProgress({ got: done, total })
        }
        writeFileSync(join(part, 'whole'), print(files))
        halt(id)
        rmSync(dir, { recursive: true, force: true })
        renameSync(part, dir)
      }
    },
    /** Takes a model's files away (the engine stays: it weighs 15 MB and serves the others). */
    remove (id) { const m = known(id); halt(id); rmSync(modelDir(m), { recursive: true, force: true }); rmSync(modelDir(m) + '.part', { recursive: true, force: true }) },
    async run (id, input, { signal } = {}) {
      const m = known(id)
      if (!installed(id)) throw oops('NOT_INSTALLED', id)
      if (signal !== undefined && signal.aborted) throw oops('CANCELLED')
      const r = await start(m)
      clearTimeout(r.timer)
      const n = r.next++
      let late = null
      let off = () => {}
      try {
        return await new Promise((resolve, reject) => {
          r.waiting.set(n, { resolve, reject })
          late = setTimeout(() => { reject(oops('TOO_SLOW')); halt(id) }, runMs)
          if (signal !== undefined) { const stop = () => { r.waiting.delete(n); reject(oops('CANCELLED')) }; if (signal.aborted) { stop(); return } signal.addEventListener('abort', stop, { once: true }); off = () => signal.removeEventListener('abort', stop) }
          r.w.postMessage({ id: n, input })
        })
      } finally {
        clearTimeout(late)
        off()
        // A model nobody asked for five minutes gives its memory back.
        if (r.waiting.size === 0 && running.get(id) === r) { clearTimeout(r.timer); r.timer = setTimeout(() => halt(id), idleMs); if (typeof r.timer.unref === 'function') r.timer.unref() }
      }
    },
    stop () { for (const id of [...running.keys()]) halt(id) }
  }
}

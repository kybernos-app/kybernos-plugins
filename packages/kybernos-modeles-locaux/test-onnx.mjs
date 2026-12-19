// The ONNX engine without the network nor a real model: what the numbers mean, the pins, the download (resume, refusal, cancel), the thread.
//   node packages/kybernos-modeles-locaux/test-onnx.mjs
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createOnnx, download } from './onnx-engine.mjs'
import { ENGINE, ONNX_MODELS } from './onnx-models.mjs'
import { path, pieces, places, spans, verdict } from './onnx-read.mjs'

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const code = async (p) => { try { await p; return 'none' } catch (e) { return e.code } }
const dir = mkdtempSync(join(tmpdir(), 'kb-onnx-test-'))
const sha = (b) => createHash('sha256').update(b).digest('hex')

try {
  console.log('the pins')
  const files = ENGINE.files.concat(ONNX_MODELS.flatMap((m) => m.files))
  check('every file has an https address, a size and a sha256', files.every((f) => /^https:\/\/(?:cdn\.jsdelivr\.net|huggingface\.co)\//.test(f.url) && f.bytes > 0 && /^[0-9a-f]{64}$/.test(f.sha256)))
  check('a fixed version, never « main » or « latest »', files.every((f) => /@\d+\.\d+\.\d+\/|\/resolve\/[0-9a-f]{40}\//.test(f.url)))
  check('every model says its use, its capability, its licence and its role in both languages', ONNX_MODELS.every((m) => /^(?:privacy|classify)$/.test(m.use) && /^(?:pii|classify)\.[a-z]+$/.test(m.capability) && m.licence !== '' && m.role.fr !== '' && m.role.en !== ''))

  console.log('where a word stands')
  const text = 'Élodie 😀 à Lyon'
  const at = places(text, ['<bos>', '▁Élo', 'die', '▁', '<0xF0>', '<0x9F>', '<0x98>', '<0x80>', '▁à', '▁Lyon', '<eos>'], [true, ...Array(9).fill(false), true])
  check('accents and emoji are counted as the text counts them', text.slice(at[1][0], at[2][1]) === 'Élodie' && text.slice(at[9][0], at[9][1]) === ' Lyon' && text.slice(at[4][0], at[7][1]) === '😀', at)
  check('a text shorter than its first piece (« ok »)', places('ok', ['▁ok'], [false])[0].join() === '0,2')
  let threw = false
  try { places('abc', ['▁xyz'], [false]) } catch (e) { threw = true }
  check('pieces that do not add up are refused, never guessed', threw)

  console.log('the labels')
  const L = ['O', 'B-PERSON', 'I-PERSON', 'B-PHONE', 'I-PHONE', 'B-AGE']
  const row = (i, v = 5) => L.map((x, k) => (k === i ? v : 0))
  check('an I- that follows nothing of its kind is not a path', path([...row(0), ...row(2, 1), ...row(0)], L).join() === 'O,O,O' && path([...row(1), ...row(2), ...row(0)], L).join() === 'B-PERSON,I-PERSON,O')
  check('no token, no label', path([], L).length === 0)
  const t2 = 'Léa, 06 12 34 56'
  const w = [[0, 3], [3, 4], [4, 7], [7, 10], [10, 13], [13, 16]]
  check('a number cut in two by the model is one number, edges trimmed', JSON.stringify(spans(t2, ['B-PERSON', 'I-PERSON', 'B-PHONE', 'I-PHONE', 'B-PHONE', 'I-PHONE'], w)) === JSON.stringify([{ kind: 'person', start: 0, end: 3 }, { kind: 'phone', start: 5, end: 16 }]))
  check('an age, a town or a company is not a personal value', spans(t2, ['B-AGE', 'O', 'O', 'O', 'O', 'O'], w).length === 0)
  const long = 'Une phrase. '.repeat(400)
  const cut = pieces(long)
  check('a long text is cut at a sentence and nothing is lost', cut.length > 3 && cut.map((p) => p.text).join('') === long && cut.every((p) => long.startsWith(p.text, p.at) && p.text.length <= 1200 && /\. $/.test(p.text)))
  check('no space to cut at: an emoji is never split', pieces('😀'.repeat(900)).map((p) => p.text).join('') === '😀'.repeat(900) && pieces('a' + '😀'.repeat(900)).every((p) => !/^[\udc00-\udfff]/.test(p.text)))
  const v = verdict([1, 3, 1, 2], ['ok', 'bad', 'ok', 'bad'])
  check('labels of one name are added, chances sum to 1', v.label === 'bad' && v.score > 0.8 && Math.abs(v.scores.ok + v.scores.bad - 1) < 1e-9)

  console.log('the download')
  const body = Buffer.from('a model file of a few bytes')
  const file = { name: 'm', url: 'https://x/m', bytes: body.length, sha256: sha(body) }
  const wait = async () => {}
  const stream = (b, cut) => new ReadableStream({ start (c) { c.enqueue(new Uint8Array(b)); if (cut) c.error(new Error('reset')); else c.close() } })
  const to = join(dir, 'm')
  const asked = []
  const pull = async (url, o) => { asked.push(o.headers.range || 'all'); return asked.length === 1 ? { ok: true, status: 200, body: { async * [Symbol.asyncIterator] () { yield body.subarray(0, 10); throw new Error('reset') } } } : { ok: true, status: 206, body: stream(body.subarray(10)) } }
  await download(file, to, { fetch: pull, wait })
  check('a cut connection goes on where it stopped', asked.join() === 'all,bytes=10-' && readFileSync(to).equals(body), asked)
  rmSync(to)
  check('another file than the one expected is refused and erased', await code(download({ ...file, sha256: sha('other') }, to, { fetch: async () => ({ ok: true, status: 200, body: stream(body) }), wait })) === 'MISMATCH' && !existsSync(to))
  check('a larger one too', await code(download({ ...file, bytes: 5 }, to, { fetch: async () => ({ ok: true, status: 200, body: stream(body) }), wait })) === 'MISMATCH' && !existsSync(to))
  let tries = 0
  check('no network: four tries, then it says so', await code(download(file, to, { fetch: async () => { tries++; throw new TypeError('fetch failed') }, wait })) === 'NETWORK' && tries === 4, tries)
  check('a page that is gone is not asked twice', await code(download(file, to, { fetch: async () => ({ ok: false, status: 404, body: null }), wait })) === 'GONE')
  const stop = new AbortController()
  stop.abort()
  check('cancelled is cancelled', await code(download(file, to, { fetch: pull, wait, signal: stop.signal })) === 'CANCELLED')

  console.log('the engine')
  const served = { 'https://x/e': Buffer.from('engine'), 'https://x/m1': Buffer.from('weights') }
  const pin = (name, url) => ({ name, url, bytes: served[url].length, sha256: sha(served[url]) })
  const engine = { version: '1', files: [pin('ort.mjs', 'https://x/e')] }
  const models = [{ id: 'one', task: 'spans', files: [pin('model.onnx', 'https://x/m1')] }]
  const workers = []
  class Fake extends EventEmitter { constructor (data) { super(); this.data = data; this.dead = false; workers.push(this) } postMessage (x) { if (x.input === 'hang') return; setImmediate(() => { if (x.input === 'crash') this.emit('error', new Error('out of memory')); else this.emit('message', { id: x.id, ok: x.input !== 'bad', result: 'read ' + x.input, error: 'no' }) }) } terminate () { this.dead = true } unref () {} }
  let calls = 0
  const make = (more = {}) => createOnnx({ home: () => dir, models, engine, fetch: async (u) => { calls++; return { ok: true, status: 200, body: stream(served[u]) } }, worker: (d) => new Fake(d), freeBytes: async () => 1e12, ...more })
  const onnx = make()
  check('nothing installed: it says so, and starts nothing', onnx.installed('one') === false && await code(onnx.run('one', 'x')) === 'NOT_INSTALLED' && workers.length === 0)
  check('a full disk is said before the first byte', await code(make({ freeBytes: async () => 10 }).install('one')) === 'DISK' && calls === 0)
  const seen = []
  await onnx.install('one', { onProgress: (p) => seen.push(p.got + '/' + p.total) })
  check('the engine comes with its first model, the progress counts both', onnx.installed('one') && calls === 2 && seen[seen.length - 1] === '13/13', seen)
  await onnx.install('one')
  check('installed again: nothing is downloaded', calls === 2)
  check('it answers, in one thread for two questions', (await Promise.all([onnx.run('one', 'a'), onnx.run('one', 'b')])).join() === 'read a,read b' && workers.length === 1)
  check('a failed reading is an error, the thread stays', await code(onnx.run('one', 'bad')) === 'ENGINE' && await onnx.run('one', 'c') === 'read c' && workers.length === 1)
  check('a thread that dies is an error, the next question starts another', await code(onnx.run('one', 'crash')) === 'ENGINE' && await onnx.run('one', 'd') === 'read d' && workers.length === 2)
  const slow = make({ runMs: 20 })
  check('a reading that never ends is stopped, its thread too', await code(slow.run('one', 'hang')) === 'TOO_SLOW' && workers[2].dead)
  const idle = make({ idleMs: 10 })
  await idle.run('one', 'a')
  await new Promise((resolve) => { setTimeout(resolve, 40) })
  check('a model nobody uses gives its memory back', workers[3].dead)
  const ctrl = new AbortController()
  const asking = onnx.run('one', 'hang', { signal: ctrl.signal })
  setImmediate(() => ctrl.abort())
  check('a question can be cancelled', await code(asking) === 'CANCELLED')
  writeFileSync(join(dir, 'kybernos', 'onnx', 'engine', '1', 'ort.mjs'), 'ENGINE')
  onnx.stop()
  check('an engine changed on the disk never runs', await code(onnx.run('one', 'a')) === 'MISMATCH' && workers.length === 4)
  onnx.remove('one')
  check('removed: the files are gone', onnx.installed('one') === false && !existsSync(join(dir, 'kybernos', 'onnx', 'models', 'one')))
  check('an unknown name is refused', await code(onnx.install('../one')) === 'UNKNOWN_MODEL' && onnx.installed('../one') === false)
} finally { rmSync(dir, { recursive: true, force: true }) }

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)

// What this computer can do, asked by its name: who answers, what is said when nobody can; LM Studio, Ollama's setup, and a picture as pixels.
//   node packages/kybernos-modeles-locaux/test-capabilities.mjs
import { createCapabilities } from './capabilities.mjs'
import { capabilities, localModels } from './index.js'
import { readLmStudio } from './lmstudio.mjs'
import { ensureServer, installCommand, ollamaProgram } from './ollama-setup.mjs'
import { pixels, readBmp } from './picture.mjs'

let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }

console.log('capabilities')
{
  const c = createCapabilities()
  check('nobody can: « none », never an exception', (await c.run('ocr', 'x')).error === 'none' && await c.best('ocr') === null)
  let here = false
  c.provide({ capability: 'pii.detect', id: 'small', engine: 'onnx', rank: 1, run: async (x) => 'small ' + x })
  const off = c.provide({ capability: 'pii.detect', id: 'big', engine: 'ollama', rank: 2, ready: () => here, run: async () => { throw Object.assign(new Error('secret text'), { code: 'ENGINE' }) } })
  check('the best one that is ready answers', (await c.best('pii.detect')).id === 'small' && (await c.run('pii.detect', 'x')).result === 'small x')
  here = true
  const r = await c.run('pii.detect', 'x')
  check('one installed later takes over; its failure is a code, never its words', r.ok === false && r.by === 'big' && r.error === 'ENGINE' && !JSON.stringify(r).includes('secret'), r)
  check('the list says who is ready, the best first', JSON.stringify(await c.list()) === JSON.stringify([{ capability: 'pii.detect', id: 'big', engine: 'ollama', ready: true }, { capability: 'pii.detect', id: 'small', engine: 'onnx', ready: true }]))
  off()
  check('taken away, it no longer answers', (await c.best('pii.detect')).id === 'small')
  c.provide({ capability: 'ocr', id: 'broken', ready: () => { throw new Error('x') }, run: async () => 1 })
  check('a provider that cannot say if it is ready is not', await c.best('ocr') === null)
  let threw = 0
  for (const bad of [{ capability: 'OCR!', id: 'a', run () {} }, { capability: 'ocr', id: '', run () {} }, { capability: 'ocr', id: 'a' }]) { try { c.provide(bad) } catch (e) { threw++ } }
  check('a provider with no name or no run() is refused', threw === 3)
  check('the plugin offers its own through the seam', localModels.capabilities === capabilities && (await capabilities.list()).map((p) => p.capability).join() === 'classify.document,classify.language,classify.mood,classify.phishing,ocr,picture.cover,pii.detect')
}
console.log('LM Studio')
{
  const asked = []
  const serve = (body, ok = true) => async (u) => { asked.push(u); return { ok, json: async () => body } }
  const at = (p) => ({ home: '/h', env: {}, platform: 'darwin', exists: (x) => x === p })
  const none = await readLmStudio({ ...at('/nowhere'), fetch: serve({ data: [{ id: 'x' }] }) })
  check('absent: its port is not even asked (another program may hold it)', none.present === false && asked.length === 0)
  const on = await readLmStudio({ ...at('/h/.lmstudio'), fetch: serve({ data: [{ id: 'qwen/qwen3-8b' }, { id: 'text-embedding-nomic' }, { id: 'bad id\n' }, null] }) })
  check('its models, without the embedding ones nor odd names', on.server === true && on.models.join() === 'qwen/qwen3-8b', on)
  const off = await readLmStudio({ ...at('/Applications/LM Studio.app'), fetch: async () => { throw new Error('refused') } })
  check('installed, server off', off.present === true && off.server === false && off.models.length === 0)
  const win = await readLmStudio({ home: 'C', env: { LOCALAPPDATA: 'L' }, platform: 'win32', exists: (x) => x.includes('LM Studio'), fetch: serve('odd') })
  check('Windows: seen in its usual place; an odd answer is « server off »', win.present === true && win.server === false)
}
console.log('Ollama, without a terminal')
{
  check('Mac: Homebrew; Windows: winget; elsewhere none', installCommand('darwin').cmd === 'brew' && installCommand('win32').cmd === 'winget' && installCommand('win32').args.includes('Ollama.Ollama') && installCommand('linux') === null)
  check('Windows: the program is found before the PATH knows it', ollamaProgram('win32', { LOCALAPPDATA: 'L' }, () => true).endsWith('ollama.exe') && ollamaProgram('win32', { LOCALAPPDATA: 'L' }, () => false) === 'ollama' && ollamaProgram('darwin', {}, () => true) === 'ollama')
  let started = 0
  let up = 0
  const wait = async () => {}
  check('a server that answers is left alone', await ensureServer({ fetch: async () => ({ ok: true }), start: () => { started++ }, wait }) === true && started === 0)
  check('else it is started and waited for', await ensureServer({ fetch: async () => { if (++up < 4) throw new Error('refused'); return { ok: true } }, start: () => { started++ }, wait }) === true && started === 1)
  check('one that never answers is a « no », after 30 tries', await ensureServer({ fetch: async () => { throw new Error('refused') }, start: () => {}, wait }) === false)
}
console.log('a picture')
{
  const bmp = (rows, bits) => { const step = Math.ceil(2 * bits / 32) * 4; const b = Buffer.alloc(54 + step * 2); b.write('BM'); b.writeUInt32LE(54, 10); b.writeInt32LE(2, 18); b.writeInt32LE(rows, 22); b.writeUInt16LE(bits, 28); b[54] = 1; b[55] = 2; b[56] = 3; return b }
  const up = readBmp(bmp(2, 24))
  check('rows are read from the bottom, colours as red, green, blue', up.width === 2 && up.height === 2 && [...up.rgb.slice(6, 9)].join() === '3,2,1')
  check('or from the top when the file says so, 32 bits too', [...readBmp(bmp(-2, 32)).rgb.slice(0, 3)].join() === '3,2,1')
  let bad = 0
  for (const b of [Buffer.from('GIF'), bmp(2, 8), bmp(2, 24).subarray(0, 60)]) { try { readBmp(b) } catch (e) { bad += e.code === 'PICTURE' ? 1 : 0 } }
  check('anything else is refused', bad === 3)
  if (process.platform === 'darwin') {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
    const p = await pixels({ bytes: png }, 8)
    check('this Mac turns a PNG into 8 × 8 pixels', p.width === 8 && p.rgb.length === 192)
  } else console.log('  · the Mac reader is not tried here')
}
console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)

// One model in a thread of its own (onnx-engine.mjs starts it): a long reading never holds the app, and stopping the thread gives most of its memory back.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parentPort, workerData } from 'node:worker_threads'
import { path, pieces, places, spans, verdict } from './onnx-read.mjs'

const { engineDir, modelDir, task, labels: ownLabels } = workerData
const json = (name) => JSON.parse(readFileSync(join(modelDir, name), 'utf8'))
const load = async () => {
  const ort = await import(pathToFileURL(join(engineDir, 'ort.mjs')).href)
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = readFileSync(join(engineDir, 'ort.wasm'))
  const id2label = json('config.json').id2label
  const labels = Object.keys(id2label).map((k) => id2label[k])
  const session = await ort.InferenceSession.create(readFileSync(join(modelDir, 'model.onnx')))
  let tokenizer = null
  if (task !== 'image') {
    const { Tokenizer } = await import(pathToFileURL(join(engineDir, 'tokenizers.mjs')).href)
    tokenizer = new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json'))
  }
  return { ort, session, tokenizer, labels: Array.isArray(ownLabels) ? ownLabels : labels }
}
const ready = load()

const tokensOf = async (m, ids) => {
  const n = ids.length
  const feeds = { input_ids: new m.ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, n]), attention_mask: new m.ort.Tensor('int64', new BigInt64Array(n).fill(1n), [1, n]) }
  const out = await m.session.run(feeds)
  return out[m.session.outputNames[0]].data
}

const readers = {
  // pii.detect: every personal value of the text, by its place.
  spans: async (m, written) => {
    // « ▁ » is how the tokenizer writes a space: one in the text itself would be read as one.
    const text = written.replaceAll('▁', '_')
    const found = []
    const read = async (p) => {
      if (p.text.trim() === '') return
      const e = m.tokenizer.encode(p.text)
      if (e.ids.length > 500 && p.text.length > 100) { for (const q of pieces(p.text, Math.floor(p.text.length / 2))) await read({ text: q.text, at: p.at + q.at }); return }
      const skip = e.tokens.map((t, i) => (i === 0 || i === e.tokens.length - 1) && /^<(?:bos|eos|s|\/s)>$|^\[(?:CLS|SEP)\]$/.test(t))
      const where = places(p.text, e.tokens, skip)
      const names = path(await tokensOf(m, e.ids), m.labels)
      for (const s of spans(p.text, names, where)) found.push({ kind: s.kind, start: s.start + p.at, end: s.end + p.at })
    }
    for (const p of pieces(text)) await read(p)
    return found
  },
  // classify.*: one label for the text. The first 500 tokens say it; the last one closes the sentence for the model.
  label: async (m, text) => {
    const ids = Array.from(m.tokenizer.encode(text.slice(0, 8000)).ids)
    return verdict(await tokensOf(m, ids.length > 500 ? ids.slice(0, 499).concat(ids[ids.length - 1]) : ids), m.labels)
  },
  // classify.document: { width, height, rgb }, each colour from 0 to 255.
  image: async (m, picture) => {
    const n = picture.width * picture.height
    const x = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = picture.rgb[i * 3 + c] / 127.5 - 1
    const out = await m.session.run({ [m.session.inputNames[0]]: new m.ort.Tensor('float32', x, [1, 3, picture.height, picture.width]) })
    return verdict(out[m.session.outputNames[0]].data, m.labels)
  }
}

parentPort.on('message', async ({ id, input }) => {
  try { parentPort.postMessage({ id, ok: true, result: await readers[task](await ready, input) }) } catch (e) { parentPort.postMessage({ id, ok: false, error: String(e && e.message ? e.message : e).slice(0, 300) }) }
})

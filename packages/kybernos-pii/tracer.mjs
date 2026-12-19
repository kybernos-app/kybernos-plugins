// PII-Tracer (Perplexity, MIT): a small bidirectional encoder that reads a text and labels every token (a name, an address, an account…).
// The encoder runs in Ollama's engine (ollama-engine.mjs), which answers one vector per token; the last layer is here: the « heads » of
// heads/heads.safetensors (vendored with their licence), then the best legal path through the labels (BIOES). It never writes a word, so
// what it finds is always a piece of the text itself. Pure: the engine is a function given by the caller.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
/** The labels kept, and their kind here. A date or a web address is left alone: a chat without its dates is no use, and neither names anybody. */
export const KINDS = { private_person: 'person', private_email: 'email', private_phone: 'phone', private_address: 'address', account_number: 'account', secret: 'secret', other_pii: 'other' }
/** The engine refuses a text longer than its batch (1,024 tokens): longer texts are read in pieces of about this many characters. */
export const PIECE = 1600

/** The last layer, read from a safetensors file: { labels, weight, bias, size }. Throws when the file is not the one expected. */
export function loadHeads (dir = join(HERE, 'heads')) {
  const b = readFileSync(join(dir, 'heads.safetensors'))
  const n = Number(b.readBigUInt64LE(0))
  const head = JSON.parse(b.subarray(8, 8 + n).toString('utf8'))
  const { labels, hidden_size: size } = JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8'))
  const tensor = (name) => {
    const t = head[name]
    if (t === undefined || t.dtype !== 'F32') throw new Error('PII-Tracer heads: ' + name + ' is missing or not F32')
    const part = b.subarray(8 + n + t.data_offsets[0], 8 + n + t.data_offsets[1])
    return new Float32Array(part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength))
  }
  const weight = tensor('token_cls_head.weight')
  const bias = tensor('token_cls_head.bias')
  if (weight.length !== labels.length * size || bias.length !== labels.length) throw new Error('PII-Tracer heads: the sizes do not match the labels')
  return { labels, weight, bias, size }
}

/** The best legal path of labels for these per-token vectors (constrained BIOES Viterbi). */
export function decode (vectors, heads) {
  const { labels, weight, bias, size } = heads
  const N = labels.length
  if (vectors.length === 0) return []
  const part = labels.map((l) => l[0])
  const type = labels.map((l) => l.slice(2))
  const closes = part.map((p) => p === 'O' || p === 'E' || p === 'S')
  const opens = part.map((p) => p === 'O' || p === 'B' || p === 'S')
  const legal = (i, j) => (closes[i] ? opens[j] : (part[j] === 'I' || part[j] === 'E') && type[i] === type[j])
  const from = labels.map((_, j) => labels.map((__, i) => i).filter((i) => legal(i, j)))
  const score = (v, j) => { let s = bias[j]; const o = j * size; for (let k = 0; k < size; k++) s += v[k] * weight[o + k]; return s }
  let best = labels.map((_, j) => (opens[j] ? score(vectors[0], j) : -Infinity))
  const back = []
  for (let t = 1; t < vectors.length; t++) {
    const next = new Array(N)
    const prev = new Array(N)
    for (let j = 0; j < N; j++) {
      let top = -Infinity
      let arg = from[j][0]
      for (const i of from[j]) if (best[i] > top) { top = best[i]; arg = i }
      next[j] = top + score(vectors[t], j)
      prev[j] = arg
    }
    best = next
    back.push(prev)
  }
  let at = 0
  for (let j = 0, top = -Infinity; j < N; j++) if (closes[j] && best[j] > top) { top = best[j]; at = j }
  const path = [at]
  for (let t = back.length - 1; t >= 0; t--) { at = back[t][at]; path.push(at) }
  return path.reverse().map((i) => labels[i])
}

/** Where each token stands in the text, in characters. The engine gives a piece as text, or as bytes when it cuts a character in two. */
export function offsets (text, tokens) {
  const bytes = Buffer.from(text, 'utf8')
  const at = new Map() // byte → character, for the bytes that start a character
  let b = 0
  let c = 0
  for (const ch of text) { at.set(b, c); b += Buffer.byteLength(ch, 'utf8'); c += ch.length }
  at.set(b, c)
  const floor = (x) => { while (!at.has(x)) x--; return at.get(x) }
  const ceil = (x) => { while (!at.has(x)) x++; return at.get(x) }
  const out = []
  let pos = 0
  for (const t of tokens) {
    const piece = typeof t.piece === 'string' ? Buffer.from(t.piece, 'utf8') : Buffer.from(t.piece)
    if (bytes.compare(piece, 0, piece.length, pos, pos + piece.length) !== 0) throw new Error('PII-Tracer: the pieces of the text do not add up')
    out.push([floor(pos), ceil(pos + piece.length)])
    pos += piece.length
  }
  if (pos !== bytes.length) throw new Error('PII-Tracer: the pieces of the text do not add up')
  return out
}

/** The spans a labelled text holds: [{ kind, start, end }], without the spaces and punctuation a token carries at its edges. */
export function spans (text, labels, places) {
  const raw = []
  labels.forEach((l, i) => {
    const p = l[0]
    if (p === 'B' || p === 'S') raw.push({ kind: KINDS[l.slice(2)], start: places[i][0], end: places[i][1] })
    else if ((p === 'I' || p === 'E') && raw.length > 0) raw[raw.length - 1].end = places[i][1]
  })
  const out = []
  for (const s of raw) {
    if (s.kind === undefined) continue
    while (s.start < s.end && /[\s,;:.!?"'’«»“”]/.test(text[s.start])) s.start++
    while (s.end > s.start && /[\s,;:.!?"'’«»“”]/.test(text[s.end - 1])) s.end--
    if (s.end > s.start) out.push(s)
  }
  return out
}

/** A long text in pieces that end on a line, else a sentence, else a word: [{ text, at }]. */
export function pieces (text, size = PIECE) {
  const out = []
  let at = 0
  while (text.length - at > size) {
    const part = text.slice(at, at + size)
    let cut = part.lastIndexOf('\n') + 1
    if (cut < size / 2) cut = Math.max(part.lastIndexOf('. '), part.lastIndexOf('? '), part.lastIndexOf('! ')) + 2
    if (cut < size / 2) cut = part.lastIndexOf(' ') + 1
    if (cut < size / 2) { cut = size; if (/[\ud800-\udbff]/.test(part[cut - 1])) cut-- }
    out.push({ text: text.slice(at, at + cut), at })
    at += cut
  }
  if (at < text.length) out.push({ text: text.slice(at), at })
  return out
}

/** Reads a text: `read(piece)` is the engine, it answers { tokens, vectors }. A piece too long for the engine (code TOO_LONG) is cut in two. */
export async function findByTracer (text, read, heads, size = PIECE) {
  const out = []
  for (const p of pieces(text, size)) {
    if (p.text.trim() === '') continue
    let r
    try { r = await read(p.text) } catch (e) {
      if (e === null || typeof e !== 'object' || e.code !== 'TOO_LONG' || size < 100) throw e
      for (const s of await findByTracer(p.text, read, heads, Math.floor(size / 2))) out.push({ ...s, start: s.start + p.at, end: s.end + p.at })
      continue
    }
    if (r.tokens.length !== r.vectors.length) throw new Error('PII-Tracer: ' + r.tokens.length + ' pieces for ' + r.vectors.length + ' vectors')
    for (const s of spans(p.text, decode(r.vectors, heads), offsets(p.text, r.tokens))) out.push({ ...s, start: s.start + p.at, end: s.end + p.at })
  }
  return out
}

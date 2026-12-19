// What the numbers of a model mean. Pure: no engine, no file.

/** The kinds kept by `pii.detect`, the same words as PII-Tracer's (kybernos-pii). An age, a plain date, a town, a company or a web address names nobody. */
export const KINDS = Object.freeze({
  PERSON: 'person', EMAIL: 'email', PHONE: 'phone', STREET_ADDRESS: 'address', POSTCODE: 'address',
  BANK_ACCOUNT: 'account', CREDIT_CARD: 'account', CREDIT_CARD_CVV: 'account', ACCOUNT_ID: 'account', NATIONAL_ID: 'account', TAX_ID: 'account', PASSPORT: 'account',
  DRIVER_LICENSE: 'account', LICENSE_NUMBER: 'account', MEDICAL_ID: 'account', VEHICLE_ID: 'account',
  PASSWORD: 'secret', SECRET: 'secret', DATE_OF_BIRTH: 'other', USERNAME: 'other'
})
const EDGE = /[\s,;:.!?"'’«»“”()[\]]/

/** Where each token stands in the text, in characters. `skip` marks the tokens the tokenizer adds itself. Throws when the pieces do not add up. */
export function places (text, tokens, skip) {
  const bytes = Buffer.from(text, 'utf8')
  const starts = new Map()
  let b = 0
  let c = 0
  for (const ch of text) { starts.set(b, c); b += Buffer.byteLength(ch, 'utf8'); c += ch.length }
  starts.set(b, c)
  const floor = (x) => { while (!starts.has(x)) x--; return starts.get(x) }
  const ceil = (x) => { while (!starts.has(x)) x++; return starts.get(x) }
  const out = []
  let pos = 0
  tokens.forEach((token, i) => {
    if (skip[i]) { out.push(null); return }
    const raw = /^<0x([0-9A-Fa-f]{2})>$/.exec(token)
    let piece = raw !== null ? Buffer.from([parseInt(raw[1], 16)]) : Buffer.from(token.replaceAll('▁', ' '), 'utf8')
    const fits = (p) => pos + p.length <= bytes.length && bytes.compare(p, 0, p.length, pos, pos + p.length) === 0
    // The tokenizer puts a space before the first word.
    if (!fits(piece) && piece[0] === 0x20) piece = piece.subarray(1)
    if (!fits(piece)) throw new Error('the pieces of the text do not add up')
    out.push([floor(pos), ceil(pos + piece.length)])
    pos += piece.length
  })
  if (pos !== bytes.length) throw new Error('the pieces of the text do not add up')
  return out
}

/** The best legal path of B-/I-/O labels: an I- only follows a B- or an I- of its own kind. `scores` is tokens × labels, in a row. */
export function path (scores, labels) {
  const K = labels.length
  const T = scores.length / K
  if (T === 0) return []
  const before = labels.map((l) => (l[0] === 'I' ? [labels.indexOf('B-' + l.slice(2)), labels.indexOf(l)].filter((i) => i >= 0) : null))
  let best = labels.map((l, k) => (l[0] === 'I' ? -Infinity : scores[k]))
  const back = []
  for (let t = 1; t < T; t++) {
    let top = 0
    for (let k = 1; k < K; k++) if (best[k] > best[top]) top = k
    const next = new Array(K)
    const from = new Array(K)
    for (let k = 0; k < K; k++) {
      let i = top
      if (before[k] !== null) { i = before[k][0]; for (const j of before[k]) if (best[j] > best[i]) i = j }
      next[k] = best[i] + scores[t * K + k]
      from[k] = i
    }
    back.push(from)
    best = next
  }
  let at = 0
  for (let k = 1; k < K; k++) if (best[k] > best[at]) at = k
  const out = [at]
  for (let t = back.length - 1; t >= 0; t--) { at = back[t][at]; out.push(at) }
  return out.reverse().map((k) => labels[k])
}

/** The spans of a labelled text: [{ kind, start, end }], without the spaces and the punctuation at their edges. Two pieces of one kind that touch are one. */
export function spans (text, names, where) {
  const raw = []
  let open = null
  names.forEach((l, i) => {
    if (where[i] === null || l === 'O') { open = null; return }
    const kind = KINDS[l.slice(2)]
    if (kind === undefined) { open = null; return }
    if (l[0] === 'I' && open !== null) { open.end = where[i][1]; return }
    open = { kind, start: where[i][0], end: where[i][1] }
    raw.push(open)
  })
  const out = []
  for (const s of raw) {
    while (s.start < s.end && EDGE.test(text[s.start])) s.start++
    while (s.end > s.start && EDGE.test(text[s.end - 1])) s.end--
    if (s.end <= s.start) continue
    const last = out[out.length - 1]
    if (last !== undefined && last.kind === s.kind && /^\s?$/.test(text.slice(last.end, s.start))) last.end = s.end
    else out.push(s)
  }
  return out
}

/** A long text in pieces that end on a line, else a sentence, else a word: [{ text, at }]. The models read 512 tokens at most. */
export function pieces (text, size = 1200) {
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

/** Scores → { label, score, scores }: the chances add up to 1; labels that share a name are added together. */
export function verdict (scores, labels) {
  const top = Math.max(...scores)
  const e = Array.from(scores, (x) => Math.exp(x - top))
  const sum = e.reduce((a, b) => a + b, 0)
  const all = {}
  e.forEach((x, i) => { all[labels[i]] = (all[labels[i]] || 0) + x / sum })
  const label = Object.keys(all).reduce((a, b) => (all[b] > all[a] ? b : a))
  return { label, score: all[label], scores: all }
}

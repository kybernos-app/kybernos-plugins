// Epoch AI's benchmarking hub, read once a day beside Artificial Analysis and BenchLM (owner, 2026-12-09: « on utilise les benchmarks »).
//
// Epoch publishes every result as one ZIP of CSV files (https://epoch.ai/data/benchmark_data.zip, about 2 MB). Its own data is under
// CC BY 4.0 (credit: « Epoch AI, Capabilities & benchmarking », epoch.ai/benchmarks); the files named `*_external.csv` come from other
// projects and keep their own licences, so only Epoch's own runs are read here:
//   simpleqa-verified  factual knowledge: is the answer right (legal and medical, where a made-up fact costs most)
//   gpqa-diamond       graduate-level science questions (the general score)
//   mirrorcode         a coding task run by Epoch (coding)
// A row names a model version with its effort (« gpt-6.2-sol_max »): a model keeps the best of its versions, under its name without the effort.
// No dependency: the ZIP is read with Node's own zlib (stored or deflated entries, the two kinds a ZIP of CSV files holds).

import { inflateRawSync } from 'node:zlib'

export const EPOCH_URL = 'https://epoch.ai/data/benchmark_data.zip'
export const EPOCH_CREDIT = 'Epoch AI, Capabilities & benchmarking (CC BY 4.0)'
/** The files read and the evaluation key each one gives (Epoch's own runs only). */
export const EPOCH_FILES = { 'simpleqa_verified.csv': 'simpleqa-verified', 'gpqa_diamond.csv': 'gpqa-diamond', 'mirrorcode.csv': 'mirrorcode' }

/** The entries of a ZIP whose names are wanted, as text. Reads the central directory, so a data descriptor after an entry does not matter. */
export const unzipText = (buf, wanted) => {
  const out = {}
  if (!Buffer.isBuffer(buf) || buf.length < 22) return out
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return out
  const total = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let n = 0; n < total && p + 46 <= buf.length; n += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const full = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const name = full.split('/').pop()
    p += 46 + nameLen + extraLen + commentLen
    if (wanted.indexOf(name) < 0 || full.indexOf('/') >= 0 || local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) continue
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const data = buf.subarray(start, start + csize)
    try {
      if (method === 0) out[name] = data.toString('utf8')
      else if (method === 8) out[name] = inflateRawSync(data).toString('utf8')
    } catch (e) { /* a damaged entry is left out */ }
  }
  return out
}

/** RFC 4180 CSV: quoted fields, doubled quotes, line breaks inside quotes. Rows as objects keyed by the header. */
export const parseCsv = (text) => {
  const rows = []
  let row = []
  let cell = ''
  let q = false
  const s = String(text || '')
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i += 1 } else q = false } else cell += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row) }
  const head = rows.shift() || []
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] === undefined ? '' : r[i]])))
}

const slugOf = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

/** The snapshot part: `{ <slug>: { slug, name, evals: { key: 0..1 } } }`, each model at the best of its versions. Null when nothing was read. */
export const epochFromCsv = (files) => {
  const out = {}
  for (const [file, key] of Object.entries(EPOCH_FILES)) {
    const text = files[file]
    if (typeof text !== 'string') continue
    for (const r of parseCsv(text)) {
      const version = String(r['Model version'] || '').trim()
      const v = Number(r.mean_score)
      if (version === '' || !Number.isFinite(v) || v < 0 || v > 1) continue
      const name = version.replace(/_[A-Za-z0-9-]+$/, '') // the effort suffix: _max, _xhigh, _high…
      const slug = slugOf(name)
      if (slug === '') continue
      const e = out[slug] || (out[slug] = { slug, name, evals: {} })
      if (e.evals[key] === undefined || v > e.evals[key]) e.evals[key] = v
    }
  }
  return Object.keys(out).length === 0 ? null : out
}

/** Fetches the ZIP with Node's own fetch (never the engine's web.fetch: see test-no-engine-fetch), 30 s and 12 MB at most. Null on any failure. */
export const loadEpoch = async (url = EPOCH_URL, headers = {}) => {
  const control = new AbortController()
  const timer = setTimeout(() => { try { control.abort() } catch (e) { /* already done */ } }, 30000)
  try {
    const res = await fetch(url, { signal: control.signal, headers })
    if (!res || res.ok === false) return null
    const ab = await res.arrayBuffer()
    if (ab.byteLength === 0 || ab.byteLength > 12000000) return null
    return epochFromCsv(unzipText(Buffer.from(ab), Object.keys(EPOCH_FILES)))
  } catch (e) { return null } finally { clearTimeout(timer) }
}

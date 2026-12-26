// kybernos-vault — what one shown gesture becomes: an action that can be done again. Pure: no browser, no disk (hands-ops-learn.mjs has both).
//
// The person shows a gesture in the dedicated browser. Hands keeps the exchanges the site made meanwhile, and here:
//   · the noise is put aside (images, statistics, advertising), and each exchange is tied to the step that caused it;
//   · one exchange becomes a TEMPLATE: the address, the fields (what the person typed or chose is free, the rest stays as it was), the shape of the answer;
//   · what is private is marked: its value never leaves Hands, only its name does (`viewOf`, `forModel`).
// The idea of tying a click to its request and of putting the noise aside first comes from Spectral (MIT, github.com/spectral-mcp/spectral); no code of it is here.

export const MAX_FIELDS = 60
export const MAX_COLUMNS = 40
export const MAX_ROWS = 200
export const MAX_TEXT = 60_000
export const LINK_MS = 6000

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

// ── noise ───────────────────────────────────────────────────────────────────────────────────────────────────
const NOISE_HOST = /(^|\.)(google-analytics\.com|googletagmanager\.com|analytics\.google\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|facebook\.net|connect\.facebook\.com|hotjar\.com|hotjar\.io|segment\.(io|com)|mixpanel\.com|amplitude\.com|heapanalytics\.com|fullstory\.com|sentry\.io|bugsnag\.com|datadoghq\.(com|eu)|browser-intake-datadoghq\.(com|eu)|nr-data\.net|newrelic\.com|intercom\.io|clarity\.ms|matomo\.cloud|plausible\.io|posthog\.com|cloudflareinsights\.com|logrocket\.(io|com)|launchdarkly\.com|crisp\.chat|hs-analytics\.net|bing\.com|tiktok\.com)$/i
const NOISE_PATH = /(^|\/)(analytics|telemetry|collect|beacon|rum|pixel|heartbeat|metrics|sentry|cspreport|csp-report|web-vitals)(\/|$|\?)/i
const NOISE_TYPE = new Set(['Image', 'Media', 'Font', 'Stylesheet', 'Script', 'Manifest', 'TextTrack', 'Prefetch', 'CSPViolationReport', 'Preflight', 'SignedExchange', 'Other'])

export function isNoise ({ url, type = '' }) {
  if (NOISE_TYPE.has(type)) return true
  let u
  try { u = new URL(url) } catch (e) { return true }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return true
  return NOISE_HOST.test(u.hostname) || NOISE_PATH.test(u.pathname)
}
/** A statistics or advertising service of somebody else: the only requests that change data and are let through while a gesture is shown. */
export const isTracker = (url) => { try { return NOISE_HOST.test(new URL(url).hostname) } catch (e) { return false } }

// ── reading or changing ─────────────────────────────────────────────────────────────────────────────────────
/** GET and HEAD read. A GraphQL call says itself what it does. Any other request is taken for a change until the person says otherwise. */
export function changes (method, body) {
  const m = String(method).toUpperCase()
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false
  let j = null
  try { j = JSON.parse(body ?? '') } catch (e) { return true }
  const one = (q) => isObj(q) && typeof q.query === 'string' && /^\s*(#[^\n]*\n\s*)*(query\b|\{)/.test(q.query) && !/\b(mutation|subscription)\b\s*[\w({]/.test(q.query)
  if (Array.isArray(j)) return !(j.length > 0 && j.every(one))
  return !one(j)
}

// ── what is private ─────────────────────────────────────────────────────────────────────────────────────────
const PRIVATE_NAME = /(pass(word|wd)?|mot_?de_?passe|secret|token|csrf|xsrf|nonce|session|sess_?id|\bsid\b|api_?key|auth|credential|signature|e-?mail|courriel|phone|telephone|mobile|address|adresse|street|\brue\b|zip|postal|iban|\bbic\b|card|\bcvv\b|\bcvc\b|birth|naissance|\bssn\b|siret|contact)/i
const TICKET_NAME = /(csrf|xsrf|nonce|authenticity|request_?verification|__viewstate|__eventvalidation|token)/i
const words = (name) => String(name).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_')
const looksSecret = (v) => /^eyJ[\w-]+\.[\w-]+\./.test(v) || (v.length >= 24 && /^[A-Za-z0-9+/=_.-]+$/.test(v) && /\d/.test(v) && /[A-Za-z]/.test(v) && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v))
/** The form of a shown value, never the value: a month is « YYYY-MM », an order is « AA-0000 ». Words alone have none: what they say is the site's. */
export function formOf (value) {
  const v = typeof value === 'string' ? value : ''
  if (v.length > 30 || !/\d/.test(v) || /^\d+([.,]\d+)?$/.test(v)) return ''
  if (/^(19|20)\d\d-\d\d(-\d\d)?$/.test(v)) return v.length === 7 ? 'YYYY-MM' : 'YYYY-MM-DD'
  if (/^\d\d\/\d\d\/(19|20)\d\d$/.test(v)) return '00/00/0000'
  return v.replace(/\d/g, '0').replace(/\p{Lu}/gu, 'A').replace(/\p{Ll}/gu, 'a')
}
export function isPrivate (name, value, known = () => false) {
  if (PRIVATE_NAME.test(words(name))) return true
  const v = typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
  if (v === '') return false
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v) || /^\+?\d[\d .()-]{8,}\d$/.test(v) && /^(\+|0\d)/.test(v) || /^[A-Z]{2}\d{2}[A-Z0-9 ]{11,30}$/.test(v) || looksSecret(v) || known(v)
}
/** A ticket the site gives with each page (a form's token): kept as it was it would be refused the next day, so it is read again in the page before each use. */
export const isTicket = (name) => TICKET_NAME.test(words(name))

// ── the fields of a request ─────────────────────────────────────────────────────────────────────────────────
export const labelOf = (name) => {
  const s = words(name).split('_').filter(Boolean).join(' ').toLowerCase()
  return s === '' ? 'Valeur' : s[0].toUpperCase() + s.slice(1)
}
const leaves = (v, at = [], out = []) => {
  if (out.length >= MAX_FIELDS) return out
  if (Array.isArray(v)) v.slice(0, 20).forEach((x, i) => leaves(x, at.concat(i), out))
  else if (isObj(v)) for (const k of Object.keys(v)) leaves(v[k], at.concat(k), out)
  else out.push({ at, value: v })
  return out
}
const PAGING = /^(page|limit|offset|per_?page|size|page_?size|sort|order_?by|direction|lang|locale|format|version|v|_|t|ts|cb|cursor)$/i
const norm = (v) => String(v ?? '').trim().toLowerCase()
const isId = (s) => /^\d{2,}$/.test(s) || /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(s) || /^[0-9a-f]{24}$/i.test(s) || (/\d/.test(s) && /^[A-Z]{1,5}[-_]?\d{2,}$/i.test(s))

/** `{ kind, value }` of a body: json, form, none, or other (a file being sent: it cannot be done again from here). */
export function bodyOf (text, contentType = '') {
  if (text === undefined || text === null || text === '') return { kind: 'none', value: null }
  const type = String(contentType).toLowerCase()
  if (type.includes('multipart/')) return { kind: 'other', value: null }
  if (type.includes('json') || /^\s*[[{]/.test(text)) { try { return { kind: 'json', value: JSON.parse(text) } } catch (e) { /* not JSON after all */ } }
  if (type.includes('x-www-form-urlencoded') || (type === '' && /^[^\s=&]+=/.test(text))) return { kind: 'form', value: [...new URLSearchParams(text)] }
  return { kind: 'other', value: null }
}

/**
 * The template of one exchange. `steps`: what the person did (`{ k: 'click'|'set', label, name, value, text }`), so a value they typed or chose becomes a field Kaby chooses.
 * `known(value)`: is this one of the values of the vault?
 */
export function templateOf ({ method, url, body, contentType, headers = {} }, steps = [], known = () => false) {
  const u = new URL(url)
  const b = bodyOf(body, contentType)
  const fields = []
  const typed = steps.filter((s) => s.k === 'set' && norm(s.value) !== '')
  const clicked = steps.filter((s) => s.k === 'click')
  const from = (value, name) => {
    const v = norm(value)
    if (v === '' || value === null || typeof value === 'boolean') return null
    const hits = typed.filter((s) => norm(s.value) === v || (s.text !== undefined && norm(s.text) === v))
    return hits.find((s) => norm(s.name) === norm(name)) ?? hits.at(-1) ?? null
  }
  const add = (where, at, name, value) => {
    if (fields.length >= MAX_FIELDS) return null
    const step = from(value, name)
    const secret = isPrivate(name, value, known)
    const ticket = secret && isTicket(name)
    const free = !ticket && (step !== null || (where === 'path' && isId(String(value))))
    const label = step !== null && step.label ? clip(step.label, 60) : labelOf(name)
    const f = {
      id: 'f' + fields.length, in: where, at, name: clip(name, 80), label, value, free, private: secret, ticket,
      type: typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : value === null ? 'null' : 'string',
      // What nobody needs to decide: kept as it was, told as a count.
      quiet: !free && (secret || value === null || value === '' || typeof value === 'boolean' || PAGING.test(name) || String(value).length > 80 || (Array.isArray(at) && at[0] === 'query' && at.length === 1))
    }
    if (step !== null && step.text !== undefined && step.text !== String(value)) f.shown = clip(step.text, 60)
    fields.push(f)
    return f
  }
  const segments = u.pathname.split('/')
  segments.forEach((s, i) => {
    let text = s
    try { text = decodeURIComponent(s) } catch (e) { /* as it is */ }
    if (text === '') return
    const step = from(text, '')
    const click = clicked.some((c) => norm(c.label) === norm(text))
    if (step !== null || click || isId(text)) add('path', i, segments[i - 1] ? segments[i - 1].replace(/s$/, '') : 'n°', text)
  })
  for (const [k, v] of u.searchParams) add('query', k, k, v)
  if (b.kind === 'form') b.value.forEach(([k, v], i) => add('form', i, k, v))
  if (b.kind === 'json') for (const l of leaves(b.value)) add('json', l.at, String([...l.at].reverse().find((x) => typeof x === 'string') ?? 'valeur'), l.value)
  // Two fields with the same words would be two boxes nobody can tell apart.
  for (const f of fields) { const twins = fields.filter((x) => !x.quiet && !f.quiet && x.label === f.label); if (twins.length > 1) twins.forEach((x) => { const own = labelOf(x.name); if (own !== x.label) x.label += ' (' + own.toLowerCase() + ')' }) }
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]))
  const own = Object.keys(lower).filter((k) => (k === 'authorization' || k.startsWith('x-') || /(csrf|xsrf|token|api-?key)/.test(k)) && !/^x-(client-data|devtools)/.test(k))
  return {
    origin: u.origin, method: String(method).toUpperCase(), path: segments, body: b.kind, base: b.value, fields, write: changes(method, body),
    accept: clip(lower.accept ?? '', 200), live: own.filter((k) => k === 'authorization' || isPrivate(k, lower[k], known)), fixed: Object.fromEntries(own.filter((k) => !(k === 'authorization' || isPrivate(k, lower[k], known))).map((k) => [k, lower[k].slice(0, 300)]))
  }
}

/** The names of the free fields as the arguments of a tool: short, in ASCII, each different. */
export function argNames (fields) {
  const seen = new Set()
  const out = {}
  for (const f of fields.filter((x) => x.free)) {
    const base = f.label.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'valeur'
    let n = base
    for (let i = 2; seen.has(n); i++) n = base + '_' + i
    seen.add(n)
    out[f.id] = n
  }
  return out
}

const put = (root, at, value) => { let o = root; for (const k of at.slice(0, -1)) o = o[k]; o[at.at(-1)] = value }
const cast = (f, v) => {
  if (f.type === 'number') { const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : undefined }
  if (f.type === 'boolean') return v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined
}

/**
 * The request of one use: `{ url, method, headers, body }`, or `{ error, field }`. `values`: by field id; `tickets`: what was read again in the page, by field id.
 * The address keeps its origin and its number of parts whatever the values are.
 */
export function requestOf (t, values = {}, tickets = {}) {
  const path = t.path.slice()
  const u = new URL(t.origin)
  const query = []
  const base = t.body === 'none' ? null : structuredClone(t.base)
  for (const f of t.fields) {
    let v = f.value
    if (f.free) {
      const given = values[f.id]
      if (given === undefined || given === null || given === '') return { error: 'missing_value', field: f.label }
      v = cast(f, given)
      if (v === undefined || String(v).length > 4000) return { error: 'bad_value', field: f.label }
      if (f.max !== undefined && f.max !== null && Number(v) > f.max) return { error: 'over_limit', field: f.label, max: f.max }
    } else if (f.ticket && tickets[f.id] !== undefined) v = tickets[f.id]
    if (f.in === 'path') {
      const s = String(v)
      if (s.trim() === '' || s === '.' || s === '..') return { error: 'bad_value', field: f.label }
      path[f.at] = encodeURIComponent(s)
    } else if (f.in === 'query') query.push([f.at, String(v)])
    else if (f.in === 'form') base[f.at][1] = String(v)
    else put(base, f.at, v)
  }
  u.pathname = path.join('/')
  for (const [k, v] of query) u.searchParams.append(k, v)
  if (u.origin !== t.origin || u.pathname.split('/').length !== path.length) return { error: 'bad_value', field: 'adresse' }
  const headers = { ...(t.accept ? { accept: t.accept } : {}), ...t.fixed }
  let body
  if (t.body === 'json') { headers['content-type'] = 'application/json'; body = JSON.stringify(base) }
  if (t.body === 'form') { headers['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8'; body = new URLSearchParams(base).toString() }
  return { url: u.href, method: t.method, headers, ...(body === undefined ? {} : { body }) }
}

// ── the answer ──────────────────────────────────────────────────────────────────────────────────────────────
const scalar = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)
const flat = (row, pre = '', depth = 0, out = {}) => {
  if (scalar(row)) { out[pre || 'valeur'] = row; return out }
  if (Array.isArray(row)) { if (row.every(scalar)) out[pre || 'valeur'] = row.slice(0, 20).join(', '); else out[pre || 'valeur'] = row.length; return out }
  if (isObj(row)) for (const k of Object.keys(row)) { const key = pre === '' ? k : pre + '.' + k; if (scalar(row[k])) out[key] = row[k]; else if (depth < 2) flat(row[k], key, depth + 1, out) }
  return out
}
const at = (v, path) => path.reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), v)
/** The list an answer is about: the one with the most to say, not too deep. `null`: the answer is one thing. */
function listIn (v, path = [], depth = 0) {
  if (depth > 5) return null
  if (Array.isArray(v)) return v.length > 0 && v.every(isObj) ? { path, weight: v.length * Object.keys(v[0]).length / (depth + 1) } : null
  if (!isObj(v)) return null
  let best = null
  for (const k of Object.keys(v)) { const r = listIn(v[k], path.concat(k), depth + 1); if (r !== null && (best === null || r.weight > best.weight)) best = r }
  return best
}

const columnsOf = (rows, known) => {
  const cols = new Map()
  for (const r of rows.slice(0, 30)) for (const [k, v] of Object.entries(r)) if (!cols.has(k) || (cols.get(k) === null && v !== null)) { if (cols.size < MAX_COLUMNS || cols.has(k)) cols.set(k, v) }
  return [...cols].map(([key, v]) => { const secret = isPrivate(key, v, known); return { key, label: labelOf(key.split('.').slice(-2).join(' ')), on: !secret, private: secret, sample: clip(v, 60) } })
}

/** `data`: `{ json }`, `{ rows, text }` of a page, or `{ file: { mime, name } }`. Returns `{ kind, list, columns }`. */
export function shapeOf (data, known = () => false) {
  if (data.file !== undefined) return { kind: 'file', columns: [], list: null, file: data.file }
  if (data.json !== undefined) {
    const l = listIn(data.json)
    const single = isObj(data.json) ? Object.values(data.json).filter(scalar).length : 0
    const list = l !== null && !(single > 4 && l.weight < single) ? l.path : null
    const rows = (list === null ? [data.json] : at(data.json, list)).map((r) => flat(r))
    return { kind: 'json', list, columns: columnsOf(rows, known) }
  }
  if (Array.isArray(data.rows) && data.rows.length > 0) return { kind: 'table', list: null, columns: columnsOf(data.rows, known) }
  return { kind: 'text', list: null, columns: [] }
}

/** What an answer gives once cut to the chosen columns: `{ rows, more, text }`, or `{ changed }` when it no longer looks like what was learned. */
export function readAnswer (out, data) {
  if (out.kind === 'file') return data.file === undefined ? { changed: 'not_a_file' } : { file: data.file }
  if (out.kind === 'text') return typeof data.text === 'string' ? { text: data.text.slice(0, MAX_TEXT) } : { changed: 'no_text' }
  let rows
  if (out.kind === 'table') { if (!Array.isArray(data.rows)) return { changed: 'no_table' }; rows = data.rows } else {
    if (data.json === undefined) return { changed: 'not_json' }
    const v = out.list === null ? [data.json] : at(data.json, out.list)
    if (!Array.isArray(v)) return { changed: 'no_list' }
    rows = v.map((r) => flat(r))
  }
  const on = out.columns.filter((c) => c.on)
  if (rows.length > 0 && on.length > 0) {
    const here = on.filter((c) => rows.slice(0, 50).some((r) => c.key in r))
    if (here.length * 2 < on.length) return { changed: 'columns' }
  }
  const cut = rows.slice(0, MAX_ROWS).map((r) => Object.fromEntries(on.filter((c) => c.key in r).map((c) => [c.label, r[c.key]])))
  const fits = []
  let size = 0
  for (const r of cut) { size += JSON.stringify(r).length + 1; if (size > MAX_TEXT) break; fits.push(r) }
  return { rows: fits, more: rows.length - fits.length }
}

// ── which exchange is the gesture ───────────────────────────────────────────────────────────────────────────
/** The best first. A held change is always the gesture; then a file; then the last answer that holds data and follows a step. */
export function rank (list) {
  const score = (x) => (x.held ? 1000 : 0) + (x.out?.kind === 'file' ? 500 : 0) + (x.step !== null && x.step !== undefined ? 100 : 0) + (x.out?.kind === 'json' ? 60 : x.out?.kind === 'table' ? 55 : x.out?.kind === 'text' ? 5 : 0) + Math.min(30, x.out?.columns.length ?? 0) + (x.t.fields.some((f) => f.free) ? 40 : 0)
  return list.map((x, i) => ({ x, i, s: score(x) })).sort((a, b) => b.s - a.s || b.i - a.i).map((e) => e.x)
}

// ── what the person and the model are told ──────────────────────────────────────────────────────────────────
export const slug = (s, n = 24) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, n).replace(/_+$/, '')

/** The person's screen: names, what they typed, never a private value. */
export function viewOf (t, out) {
  return {
    write: t.write, method: t.method, host: new URL(t.origin).host,
    fields: t.fields.filter((f) => !f.quiet).map((f) => ({ id: f.id, label: f.label, type: f.type, ...(f.like ? { like: f.like } : {}), free: f.free, private: f.private, value: f.private ? '' : clip(f.shown ?? f.value, 80), raw: f.private ? '' : clip(f.value, 200), ...(f.max !== undefined ? { max: f.max } : {}) })),
    fixed: t.fields.filter((f) => f.quiet && !f.private).length,
    masked: [...new Set([...(t.live.length > 0 ? ['session'] : []), ...t.fields.filter((f) => f.private).map((f) => f.label), ...out.columns.filter((c) => c.private).map((c) => c.label)])].slice(0, 20),
    out: { kind: out.kind, ...(out.file ? { file: out.file } : {}), columns: out.columns.map((c) => ({ key: c.key, label: c.label, on: c.on, private: c.private, sample: c.private ? '' : c.sample })) }
  }
}
/** The model: names only, no value the person typed and none of the answer. */
export function forModel (view) {
  return { changes_data: view.write, site: view.host, asks_for: view.fields.filter((f) => f.free).map((f) => ({ label: f.label, type: f.type })), always_the_same: view.fields.filter((f) => !f.free).map((f) => f.label), gives: view.out.kind === 'file' ? 'a file' : view.out.kind === 'text' ? 'the text of a page' : view.out.columns.filter((c) => c.on).map((c) => c.label), hidden_from_you: view.masked }
}

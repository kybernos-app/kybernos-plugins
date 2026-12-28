// Source connections of the Apps page: a public HTTPS web stream, a public HTTPS audio
// stream, an anonymous MQTT over TLS subscription and an inbound webhook.
//
// These are configurations only: adding one starts no listener, no subscription and no
// network request. The store lives under the DSH home and is read back by the workspace
// half through globalThis[Symbol.for('kybernos.sourceCatalog')] (the seam is published by
// index.js): metadata without credentials for lists, and the local-only configuration
// for the readers.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { isIPv4, isIPv6 } from 'node:net'
import { keepCorruptCopy } from './corrupt-copy.mjs'

export const SOURCE_KINDS = ['web-stream', 'audio-stream', 'mqtt', 'webhook']
export const SOURCE_ID_RE = /^src_[a-f0-9]{12}$/
export const SOURCE_NAME_MAX = 65
export const SOURCE_URL_MAX = 2048
export const SOURCE_TOPIC_MAX = 256
/** The address the core bundle serves for incoming webhook events, called by the sender with the connection's secret. */
export const WEBHOOK_PATH = '/kybernos/workspace-event'
/** The global seam the core bundle reads (metadata list and local-only reader config). */
export const SOURCE_CATALOG_SEAM = Symbol.for('kybernos.sourceCatalog')

export const sourcesStorePath = (home) => join(home, 'kybernos', 'source-connections.json')

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// ── the store on disk ───────────────────────────────────────────────────────────────────

/**
 * The store in one of three shapes (same contract as openapi.mjs):
 *   `{ v, items }`           the store; a MISSING or blank file is an empty one
 *   `{ corrupt: true, text }` present but not such a store (truncated, hand-edited)
 *   `{ corrupt: true, unreadable }` present but cannot be read (permissions, a directory…)
 */
const readStore = (home) => {
  const file = sourcesStorePath(home)
  let text = null
  try { text = readFileSync(file, 'utf8') } catch (e) {
    if (e !== null && e !== undefined && e.code === 'ENOENT') return { v: 1, items: {} }
    return { corrupt: true, unreadable: e && e.code ? String(e.code) : 'unknown error' }
  }
  if (text.trim() === '') return { v: 1, items: {} }
  let v = null
  try { v = JSON.parse(text) } catch (e) { return { corrupt: true, text } }
  return isObj(v) && isObj(v.items) ? { v: 1, items: v.items } : { corrupt: true, text }
}

const storeProblem = (state, home, saving) => {
  const name = basename(sourcesStorePath(home))
  const tail = saving === true ? 'so nothing was saved' : 'so the saved sources cannot be listed from it'
  if (state.unreadable !== undefined) return name + ' cannot be read (' + state.unreadable + '), ' + tail + '. Check its permissions, then try again.'
  const copy = keepCorruptCopy(sourcesStorePath(home), state.text)
  return name + ' is not a valid list of sources, ' + tail + (copy === null ? '' : ' (a copy is kept as ' + basename(copy) + ')') + '. Fix or remove the file, then try again.'
}

const corrupt = (state, home, saving) => ({ ok: false, error: 'store_corrupt', corrupt: true, message: storeProblem(state, home, saving) })

/** Writes the store atomically (0600); refuses to write over a file that is declared corrupt. */
const writeStore = (home, store) => {
  const file = sourcesStorePath(home)
  const current = readStore(home)
  if (current.items === undefined) return corrupt(current, home, true)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid
  writeFileSync(tmp, JSON.stringify({ v: 1, items: store.items }, null, 2) + '\n', { mode: 0o600 })
  try { chmodSync(tmp, 0o600) } catch (e) { /* best effort */ }
  renameSync(tmp, file)
  return { ok: true }
}

// ── validation ──────────────────────────────────────────────────────────────────────────

const CONTROL_RE = /[\u0000-\u001f\u007f]/

const publicIPv4 = (h) => {
  if (isIPv4(h) !== true) return false
  const p = h.split('.').map(Number)
  if (p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224) return false
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return false
  if (p[0] === 169 && p[1] === 254) return false
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return false
  if (p[0] === 192 && p[1] === 168) return false
  if (p[0] === 192 && p[1] === 0 && (p[2] === 0 || p[2] === 2)) return false
  if (p[0] === 198 && (p[1] === 18 || p[1] === 19)) return false
  if (p[0] === 198 && p[1] === 51 && p[2] === 100) return false
  if (p[0] === 203 && p[1] === 0 && p[2] === 113) return false
  return true
}

const publicIPv6 = (h) => {
  if (isIPv6(h) !== true) return false
  const low = h.toLowerCase()
  if (low === '::' || low === '::1') return false
  if (low.startsWith('::ffff:')) return false
  if (low.startsWith('::') || low.startsWith('0:')) return false
  const lead = parseInt(low.split(':')[0], 16)
  if (!Number.isFinite(lead)) return false
  if ((lead & 0xfe00) === 0xfc00) return false // unique local fc00::/7
  if ((lead & 0xffc0) === 0xfe80) return false // link-local fe80::/10
  if ((lead & 0xff00) === 0xff00) return false // multicast
  if ((lead & 0xffc0) === 0xfec0) return false // deprecated site-local
  if (lead === 0x2001 && low.startsWith('2001:db8:')) return false // documentation
  return true
}

/** True only for a host a public HTTPS/MQTTs endpoint can live on: no localhost, private, link-local or single-label name. */
export const isPublicHostname = (raw) => {
  let h = String(raw === null || raw === undefined ? '' : raw).toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1)
  if (h.endsWith('.')) h = h.slice(0, -1)
  if (h === '' || h.length > 253) return false
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localdomain') || h.endsWith('.home.arpa')) return false
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return publicIPv4(h)
  if (h.includes(':')) return publicIPv6(h)
  if (h.includes('.') !== true) return false
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(h)
}

/** Validates a public HTTPS stream address: https, port 443 (or none), no query, no credentials, public host. */
export const checkStreamUrl = (raw) => {
  if (typeof raw !== 'string') return { ok: false, error: 'bad_url' }
  const s = raw.trim()
  if (s === '' || s.length > SOURCE_URL_MAX || CONTROL_RE.test(s)) return { ok: false, error: 'bad_url' }
  let u = null
  try { u = new URL(s) } catch (e) { return { ok: false, error: 'bad_url' } }
  if (u.protocol !== 'https:') return { ok: false, error: u.protocol === 'http:' ? 'https_required' : 'bad_url' }
  if (u.username !== '' || u.password !== '') return { ok: false, error: 'credentials_in_url' }
  if (u.port !== '' && u.port !== '443') return { ok: false, error: 'port_not_allowed' }
  if (u.search !== '' || u.href.includes('?')) return { ok: false, error: 'search_not_allowed' }
  if (isPublicHostname(u.hostname) !== true) return { ok: false, error: 'public_host_required' }
  return { ok: true, url: u.href }
}

/** Validates an MQTT over TLS broker address: mqtts://, port 8883 (or none), no query or credentials, public host. */
export const checkBrokerUrl = (raw) => {
  if (typeof raw !== 'string') return { ok: false, error: 'bad_broker' }
  const s = raw.trim()
  if (s === '' || s.length > SOURCE_URL_MAX || CONTROL_RE.test(s)) return { ok: false, error: 'bad_broker' }
  let u = null
  try { u = new URL(s) } catch (e) { return { ok: false, error: 'bad_broker' } }
  if (u.protocol === 'mqtt:') return { ok: false, error: 'tls_required' }
  if (u.protocol !== 'mqtts:') return { ok: false, error: 'bad_broker' }
  if (u.username !== '' || u.password !== '') return { ok: false, error: 'credentials_in_url' }
  if (u.port !== '' && u.port !== '8883') return { ok: false, error: 'port_not_allowed' }
  if (u.pathname !== '' && u.pathname !== '/') return { ok: false, error: 'bad_broker' }
  if (u.search !== '' || u.href.includes('?') || u.hash !== '') return { ok: false, error: 'bad_broker' }
  if (isPublicHostname(u.hostname) !== true) return { ok: false, error: 'public_host_required' }
  return { ok: true, brokerUrl: 'mqtts://' + u.host }
}

/** Validates an exact MQTT topic (no + or # wildcard): 1 to 256 characters, no control character. */
export const checkTopic = (raw) => {
  if (typeof raw !== 'string') return { ok: false, error: 'bad_topic' }
  const s = raw.trim()
  if (s === '' || s.length > SOURCE_TOPIC_MAX || CONTROL_RE.test(s)) return { ok: false, error: 'bad_topic' }
  if (s.includes('#') || s.includes('+')) return { ok: false, error: 'bad_topic' }
  return { ok: true, topic: s }
}

const checkName = (raw) => {
  if (typeof raw !== 'string') return { ok: false, error: 'bad_name' }
  const s = raw.trim()
  if (s === '' || s.length > SOURCE_NAME_MAX || CONTROL_RE.test(s)) return { ok: false, error: 'bad_name' }
  return { ok: true, name: s }
}

const SECRET_RE = /^[a-f0-9]{32,128}$/

/** Normalises one stored item; null when anything is missing or fails the current validation. */
const cleanItem = (id, raw) => {
  if (SOURCE_ID_RE.test(id) !== true || isObj(raw) !== true) return null
  if (SOURCE_KINDS.indexOf(raw.kind) < 0) return null
  const nm = checkName(raw.name)
  if (nm.ok !== true) return null
  const out = {
    id,
    kind: raw.kind,
    name: nm.name,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
  }
  if (raw.kind === 'web-stream' || raw.kind === 'audio-stream') {
    const u = checkStreamUrl(raw.url)
    if (u.ok !== true) return null
    out.url = u.url
  } else if (raw.kind === 'mqtt') {
    const b = checkBrokerUrl(raw.brokerUrl)
    if (b.ok !== true) return null
    const t = checkTopic(raw.topic)
    if (t.ok !== true) return null
    out.brokerUrl = b.brokerUrl
    out.topic = t.topic
  } else {
    if (typeof raw.secret !== 'string' || SECRET_RE.test(raw.secret) !== true) return null
    out.secret = raw.secret
  }
  return out
}

const nameTaken = (items, name, exceptId) => {
  const low = name.toLowerCase()
  return Object.keys(items).some((id) => id !== exceptId && cleanItem(id, items[id]) !== null && cleanItem(id, items[id]).name.toLowerCase() === low)
}

/** The public view of a source for the page: no password, no secret. */
const publicItem = (item) => {
  const out = { id: item.id, name: item.name, kind: item.kind, createdAt: item.createdAt, updatedAt: item.updatedAt }
  if (item.kind === 'web-stream' || item.kind === 'audio-stream') {
    out.url = item.url
    try { out.host = new URL(item.url).host } catch (e) { out.host = '' }
  } else if (item.kind === 'mqtt') {
    out.brokerUrl = item.brokerUrl
    out.topic = item.topic
    try { out.host = new URL(item.brokerUrl).host } catch (e) { out.host = '' }
  } else {
    out.hasSecret = true
  }
  return out
}

// ── the public helpers for the workspace half (no credentials in the list) ──────────────

/** Metadata of every valid saved source: id, name, kind and updatedAt. Never a credential. */
export const readSources = (home) => {
  const store = readStore(home)
  if (store.items === undefined) return []
  const out = []
  for (const id of Object.keys(store.items)) {
    const item = cleanItem(id, store.items[id])
    if (item !== null) out.push({ id: item.id, name: item.name, kind: item.kind, updatedAt: item.updatedAt })
  }
  return out
}

/** Full local-only configuration of one source for a reader (includes the webhook secret), or null. */
export const readSourceConfig = (home, id) => {
  if (typeof id !== 'string' || SOURCE_ID_RE.test(id) !== true) return null
  const store = readStore(home)
  if (store.items === undefined) return null
  const item = cleanItem(id, store.items[id])
  if (item === null) return null
  return Object.assign({}, item)
}

// ── the store operations behind the host route ──────────────────────────────────────────

export const createSources = ({ home }) => {
  const list = () => {
    const store = readStore(home)
    if (store.items === undefined) return corrupt(store, home, false)
    const items = []
    for (const id of Object.keys(store.items)) {
      const item = cleanItem(id, store.items[id])
      if (item !== null) items.push(publicItem(item))
    }
    return { ok: true, items }
  }

  const add = (input) => {
    if (isObj(input) !== true) return { ok: false, error: 'bad_input' }
    const kind = input.kind
    if (SOURCE_KINDS.indexOf(kind) < 0) return { ok: false, error: 'bad_kind' }
    const nm = checkName(input.name)
    if (nm.ok !== true) return { ok: false, error: nm.error }
    const store = readStore(home)
    if (store.items === undefined) return corrupt(store, home, true)
    if (nameTaken(store.items, nm.name, null)) return { ok: false, error: 'name_taken' }
    let fields = null
    if (kind === 'web-stream' || kind === 'audio-stream') {
      const u = checkStreamUrl(input.url)
      if (u.ok !== true) return { ok: false, error: u.error }
      fields = { url: u.url }
    } else if (kind === 'mqtt') {
      const b = checkBrokerUrl(input.brokerUrl)
      if (b.ok !== true) return { ok: false, error: b.error }
      const t = checkTopic(input.topic)
      if (t.ok !== true) return { ok: false, error: t.error }
      fields = { brokerUrl: b.brokerUrl, topic: t.topic }
    } else {
      fields = { secret: randomBytes(24).toString('hex') }
    }
    let id = 'src_' + randomBytes(6).toString('hex')
    while (store.items[id] !== undefined) id = 'src_' + randomBytes(6).toString('hex')
    const now = new Date().toISOString()
    const item = Object.assign({ id, kind, name: nm.name }, fields, { createdAt: now, updatedAt: now })
    store.items[id] = item
    try {
      const written = writeStore(home, store)
      if (written.ok !== true) return written
    } catch (e) { return { ok: false, error: 'store_write_failed' } }
    const out = { ok: true, item: publicItem(item) }
    // The webhook secret is shown ONCE, here, and never returned by list again.
    if (kind === 'webhook') { out.secret = item.secret; out.path = WEBHOOK_PATH }
    return out
  }

  const update = (input) => {
    if (isObj(input) !== true) return { ok: false, error: 'bad_input' }
    const id = input.id
    if (typeof id !== 'string' || SOURCE_ID_RE.test(id) !== true) return { ok: false, error: 'bad_id' }
    const store = readStore(home)
    if (store.items === undefined) return corrupt(store, home, true)
    const current = cleanItem(id, store.items[id])
    if (current === null) return { ok: false, error: 'not_found' }
    const nm = checkName(input.name)
    if (nm.ok !== true) return { ok: false, error: nm.error }
    if (nameTaken(store.items, nm.name, id)) return { ok: false, error: 'name_taken' }
    let fields = null
    if (current.kind === 'web-stream' || current.kind === 'audio-stream') {
      const u = checkStreamUrl(input.url)
      if (u.ok !== true) return { ok: false, error: u.error }
      fields = { url: u.url }
    } else if (current.kind === 'mqtt') {
      const b = checkBrokerUrl(input.brokerUrl)
      if (b.ok !== true) return { ok: false, error: b.error }
      const t = checkTopic(input.topic)
      if (t.ok !== true) return { ok: false, error: t.error }
      fields = { brokerUrl: b.brokerUrl, topic: t.topic }
    } else {
      fields = { secret: input.newSecret === true ? randomBytes(24).toString('hex') : current.secret }
    }
    const item = Object.assign({}, current, fields, { name: nm.name, updatedAt: new Date().toISOString() })
    store.items[id] = item
    try {
      const written = writeStore(home, store)
      if (written.ok !== true) return written
    } catch (e) { return { ok: false, error: 'store_write_failed' } }
    // A new secret is shown once too; the old one stops working.
    return { ok: true, item: publicItem(item), ...(current.kind === 'webhook' && input.newSecret === true ? { secret: item.secret, path: WEBHOOK_PATH } : {}) }
  }

  const remove = (input) => {
    if (isObj(input) !== true) return { ok: false, error: 'bad_input' }
    const id = input.id
    if (typeof id !== 'string' || SOURCE_ID_RE.test(id) !== true) return { ok: false, error: 'bad_id' }
    const store = readStore(home)
    if (store.items === undefined) return corrupt(store, home, true)
    if (store.items[id] === undefined) return { ok: false, error: 'not_found' }
    delete store.items[id]
    try {
      const written = writeStore(home, store)
      if (written.ok !== true) return written
    } catch (e) { return { ok: false, error: 'store_write_failed' } }
    return { ok: true }
  }

  return { list, add, update, remove }
}

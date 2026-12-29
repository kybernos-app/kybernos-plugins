// The evidence store of the native e-signature: its OWN SQLite file, mode 0600, beside the dbs folder, written only by this service.
//
// Two stores, one truth (the spec, §4.1): the business base is the mirror the person sees and can edit; this file is the evidence and no one edits it by hand. A
// signing request lives here as a request, its signers and fields, an append-only audit chain and an outbox of events. The business base is kept in step by the
// outbox (outbox.mjs), never by a transaction across the two files.
//
//   requests  one row per document to sign: the original's hash, the status, and once sealed the final hash and the installation's Ed25519 signature over it
//   signers   who must sign: the SHA-256 of their one-time token (never the token), when it expires, when they signed
//   fields    where each field sits on the page, as percentages, and its filled value
//   audit     every step, append-only: hash = SHA-256(prev_hash + the canonical row), chained per request, so a changed or dropped row is seen
//   events    the outbox: signature.sent | viewed | completed | declined, each delivered at least once to the in-process subscribers (outbox.mjs)
//
// Rules kept here: a token is 32 random bytes, stored only as a hash, dead once used or past its expiry; a state change, its audit row and its event are one
// transaction; the whole document (original and, once sealed, the final artifact) is kept in files beside the db so `verify` can re-hash them.
//
// `sign` is the one asynchronous call: stamping a PDF takes time and a transaction must not wait for it. It plans the audit lines, builds the sealed copy from that plan, then
// commits both only if the request's audit chain has not moved meanwhile (every state change writes a line there); if it has, it plans again.

import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeUlid } from '../store/ulid.mjs'
import { sqliteOf } from '../store/sqlite.mjs'
import { CONSENT, consentLang as langOf } from './consent.mjs'
import { cleanLine, readSignature } from './ink.mjs'
import { canonical, defaultRandom, loadOrCreateKey, newToken, sha256, sha256hex, signDigest, tokenHash, verifyDigest } from './keys.mjs'

export const STATUSES = Object.freeze(['draft', 'sent', 'viewed', 'completed', 'declined', 'cancelled'])
export const FIELD_KINDS = Object.freeze(['signature', 'date', 'text', 'name'])
// `signature.cancelled` was added for lot 2: the owner's cancel reaches the mirror through the outbox like every other state change, so its state change, audit line and event stay one transaction.
export const EVENT_TYPES = Object.freeze(['signature.sent', 'signature.viewed', 'signature.completed', 'signature.declined', 'signature.cancelled'])
/** A token lasts thirty days unless the caller says otherwise. */
export const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** A signer may fetch the sealed copy for thirty days after the last signature. */
export const COPY_TTL_MS = 30 * 24 * 60 * 60 * 1000

const SCHEMA = [
  'CREATE TABLE meta (k TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL) WITHOUT ROWID',
  `CREATE TABLE requests (
  id TEXT PRIMARY KEY NOT NULL,
  record_id TEXT,
  title TEXT,
  doc_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'sent', 'viewed', 'completed', 'declined', 'cancelled')),
  created_at TEXT NOT NULL,
  completed_at TEXT,
  final_sha256 TEXT,
  signature TEXT,
  public_key TEXT,
  cert_json TEXT
) WITHOUT ROWID`,
  `CREATE TABLE signers (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL,
  contact_id TEXT,
  name TEXT,
  email TEXT,
  token_sha256 TEXT,
  expires_at TEXT,
  signed_at TEXT
) WITHOUT ROWID`,
  'CREATE INDEX signers_request ON signers (request_id)',
  'CREATE UNIQUE INDEX signers_token ON signers (token_sha256) WHERE token_sha256 IS NOT NULL',
  `CREATE TABLE fields (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL,
  signer_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('signature', 'date', 'text', 'name')),
  page INTEGER NOT NULL,
  x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
  value TEXT
) WITHOUT ROWID`,
  'CREATE INDEX fields_request ON fields (request_id)',
  `CREATE TABLE audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  type TEXT NOT NULL,
  at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  data_json TEXT,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
)`,
  'CREATE INDEX audit_request ON audit (request_id, seq)',
  `CREATE TABLE events (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
) WITHOUT ROWID`,
  'CREATE INDEX events_pending ON events (id) WHERE delivered_at IS NULL',
]

const APP_ID = 0x45534947 // « ESIG »
const refuse = (code, message) => ({ ok: false, code, message })
const asBytes = (v) => (v instanceof Uint8Array ? Buffer.from(v) : typeof v === 'string' ? Buffer.from(v, 'utf8') : null)

/**
 * Opens (or creates) the evidence store in `dir`: the db at `<dir>/evidence.sqlite`, the documents under `<dir>/docs/`, the key at `<dir>/evidence-key`.
 * `ports`: `now()` epoch ms, `random(n)` n random bytes, `sqlite` the binding (tests). Answers the service, or throws only on a broken environment.
 */
export function openEvidence ({ dir, ports = {} } = {}) {
  if (typeof dir !== 'string' || dir === '') throw new RangeError('openEvidence: a directory')
  const lib = sqliteOf(ports)
  if (lib === null) throw new Error('node:sqlite is not available in this Node')
  const now = typeof ports.now === 'function' ? ports.now : Date.now
  const random = typeof ports.random === 'function' ? ports.random : defaultRandom
  const nextId = makeUlid({ now, random })
  const file = join(dir, 'evidence.sqlite')
  const docsDir = join(dir, 'docs')
  const keyFile = join(dir, 'evidence-key')

  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const fresh = !existsSync(file)
  if (fresh) { try { closeSync(openSync(file, 'wx', 0o600)) } catch (e) { if (!(e && e.code === 'EEXIST')) throw e } }
  const handle = new lib.DatabaseSync(file)
  handle.exec('PRAGMA busy_timeout = 3000')
  try { chmodSync(file, 0o600) } catch (e) { /* private to the owner where the platform allows it */ }
  if (fresh) { handle.exec('BEGIN IMMEDIATE'); for (const sql of SCHEMA) handle.exec(sql); handle.exec('PRAGMA application_id = ' + APP_ID); handle.prepare('INSERT INTO meta (k, v) VALUES (?, ?)').run('created_at', new Date(now()).toISOString()); handle.exec('COMMIT') }

  // Lot 4: the key each signer gets, when they sign, to fetch the sealed copy later. A table of its own, added to a store made before it: nothing of the first tables changes, and a key
  // that is only here can never open, sign or decline anything.
  handle.exec('CREATE TABLE IF NOT EXISTS copies (token_sha256 TEXT PRIMARY KEY NOT NULL, request_id TEXT NOT NULL, signer_id TEXT NOT NULL) WITHOUT ROWID')

  const key = loadOrCreateKey(keyFile)
  let closed = false
  let depth = 0
  const live = () => { if (closed) throw new Error('the evidence store is closed') }
  const stamp = () => new Date(now()).toISOString()
  const prepare = (sql) => handle.prepare(sql)

  // One state change = one transaction; a nested call joins it, so the row, its audit line and its event always stand or fall together.
  const write = (fn) => {
    live()
    if (depth > 0) return fn()
    handle.exec('BEGIN IMMEDIATE')
    depth = 1
    try { const out = fn(); handle.exec('COMMIT'); return out } catch (e) { try { handle.exec('ROLLBACK') } catch (e2) { /* already undone */ } throw e } finally { depth = 0 }
  }

  const docPath = (id, which) => join(docsDir, id + '.' + which)
  const putDoc = (id, which, bytes) => { mkdirSync(docsDir, { recursive: true, mode: 0o700 }); writeFileSync(docPath(id, which), bytes, { mode: 0o600 }) }
  const readDoc = (id, which) => { try { return readFileSync(docPath(id, which)) } catch (e) { return null } }

  // The audit chain of one request: the new line's hash folds in the previous line's, so the order and the content cannot change unseen.
  const auditHead = (requestId) => { const last = prepare('SELECT hash FROM audit WHERE request_id = ? ORDER BY seq DESC LIMIT 1').get(requestId); return last === undefined ? '' : last.hash }
  /** A line as it will stand after `prevHash`, written nowhere yet: `sign` needs its hash before it can print the certificate. */
  const auditLine = (requestId, prevHash, type, at, { ip = null, userAgent = null, data = null } = {}) => {
    const dataJson = data === null ? null : canonical(data)
    const content = canonical({ request_id: requestId, type, at, ip, user_agent: userAgent, data: data === null ? null : JSON.parse(dataJson) })
    return { requestId, type, at, ip, userAgent, dataJson, prevHash, hash: sha256hex(prevHash + content) }
  }
  const writeAudit = (l) => { prepare('INSERT INTO audit (request_id, type, at, ip, user_agent, data_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(l.requestId, l.type, l.at, l.ip, l.userAgent, l.dataJson, l.prevHash, l.hash); return l.hash }
  const appendAudit = (requestId, type, meta) => writeAudit(auditLine(requestId, auditHead(requestId), type, stamp(), meta))
  const emit = (type, payload) => {
    const id = nextId()
    prepare('INSERT INTO events (id, type, payload_json, created_at) VALUES (?, ?, ?, ?)').run(id, type, canonical(payload), stamp())
    return id
  }

  const requestRow = (id) => prepare('SELECT * FROM requests WHERE id = ?').get(id)
  const signerRows = (requestId) => prepare('SELECT * FROM signers WHERE request_id = ? ORDER BY id').all(requestId)
  const fieldRows = (requestId) => prepare('SELECT * FROM fields WHERE request_id = ? ORDER BY id').all(requestId)

  // What the owner sees of a request: no token, nothing of the evidence chain.
  const publicSigner = (s) => ({ id: s.id, name: s.name, email: s.email, signed: s.signed_at !== null })
  const publicRequest = (r) => ({ id: r.id, title: r.title, status: r.status, docSha256: r.doc_sha256, signers: signerRows(r.id).map(publicSigner), fields: fieldRows(r.id).map((f) => ({ id: f.id, signerId: f.signer_id, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, value: f.value })) })

  // What a signer sees of it, which is less: their own name and the places they fill, and what already stands on the document (they sign it as it is). No other signer is named, no
  // address of anyone, no id of the request.
  const place = (f) => ({ kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h })
  const fillable = (requestId, signerId) => fieldRows(requestId).filter((f) => f.value === null && (f.signer_id === signerId || f.signer_id === null))
  const signerView = (r, s) => ({
    title: r.title, status: r.status, expiresAt: s.expires_at, signer: { name: s.name },
    fields: fillable(r.id, s.id).map((f) => ({ id: f.id, ...place(f) })),
    filled: fieldRows(r.id).filter((f) => f.value !== null && f.page > 0).map((f) => ({ ...place(f), value: f.value })),
  })
  /** The fields a signer filled, hashed with their places: their « signed » audit line pins it, so a value changed afterwards is seen. */
  const fieldsHash = (rows) => sha256hex(canonical(rows.map((f) => ({ id: f.id, ...place(f), value: f.value })).sort((a, b) => (a.id < b.id ? -1 : 1))))

  const signersHash = (rows) => sha256hex(canonical(rows.map((s) => ({ id: s.id, contact_id: s.contact_id, name: s.name, email: s.email })).sort((a, b) => (a.id < b.id ? -1 : 1))))
  /** Everything a person approves when they send: the title, the document, who signs, and each place. One text for one content, so a draft changed after it was shown is seen. */
  const contentHash = (r) => sha256hex(canonical({ title: r.title, doc_sha256: r.doc_sha256, signers: signersHash(signerRows(r.id)), fields: fieldRows(r.id).map((f) => ({ id: f.id, signer_id: f.signer_id, ...place(f) })) }))
  /** A request as its owner's screen shows it: no token, no drawing, no audit line. `digest` (a draft's) is what `send` takes back as `approve`. */
  const ownerView = (r) => ({
    id: r.id, recordId: r.record_id, title: r.title, status: r.status, createdAt: r.created_at, completedAt: r.completed_at,
    signers: signerRows(r.id).map((s) => ({ id: s.id, contactId: s.contact_id, name: s.name, email: s.email, signed: s.signed_at !== null && r.status !== 'declined', expiresAt: s.expires_at })),
    fields: fieldRows(r.id).filter((f) => f.page > 0).map((f) => ({ id: f.id, signerId: f.signer_id, ...place(f) })),
    ...(r.status === 'draft' ? { digest: contentHash(r) } : {}),
  })

  /** Creates a request from a document (bytes): status `draft`, the original kept and hashed, an audit line, no event yet. `{ ok, request }`. */
  const createRequest = ({ recordId = null, document, title = null, by = 'owner' } = {}) => {
    const bytes = asBytes(document)
    if (bytes === null) return refuse('document', 'a document is bytes (a Buffer or a Uint8Array)')
    return write(() => {
      const id = nextId()
      prepare('INSERT INTO requests (id, record_id, title, doc_sha256, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, recordId, title, sha256hex(bytes), 'draft', stamp())
      appendAudit(id, 'created', { data: { by, record_id: recordId } })
      putDoc(id, 'orig', bytes) // last: a row that is refused leaves no file behind
      return { ok: true, request: { id, status: 'draft', docSha256: sha256hex(bytes) } }
    })
  }

  const addSigner = (requestId, { contactId = null, name = null, email = null } = {}) => write(() => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    if (r.status !== 'draft') return refuse('status', 'a signer is added while the request is a draft')
    const id = nextId()
    prepare('INSERT INTO signers (id, request_id, contact_id, name, email) VALUES (?, ?, ?, ?, ?)').run(id, requestId, contactId, name, email)
    appendAudit(requestId, 'signer-added', { data: { signer_id: id, contact_id: contactId } })
    return { ok: true, signer: { id, name, email } }
  })

  const addField = (requestId, { signerId = null, kind, page = 1, x = 0, y = 0, w = 0, h = 0 } = {}) => write(() => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    if (r.status !== 'draft') return refuse('status', 'a field is placed while the request is a draft')
    if (!FIELD_KINDS.includes(kind)) return refuse('kind', 'a field is one of ' + FIELD_KINDS.join(', '))
    if (signerId !== null && prepare('SELECT 1 AS x FROM signers WHERE id = ? AND request_id = ?').get(signerId, requestId) === undefined) return refuse('signer', 'no such signer on this request')
    const id = nextId()
    prepare('INSERT INTO fields (id, request_id, signer_id, kind, page, x, y, w, h) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, requestId, signerId, kind, page, x, y, w, h)
    return { ok: true, field: { id } }
  })

  /**
   * A whole draft at once: the document, its signers (`[{ contactId?, name?, email? }]`) and its fields (`signerIndex` points at a signer by position). One transaction: a signer or a
   * field that is refused leaves no request, no audit line and no document. The only file ever removed is the one this very call wrote, under an id nobody has seen.
   * `{ ok, request, signers: [{ id, contactId }] }` or the refusal.
   */
  const createDraft = ({ signers = [], fields = [], ...base } = {}) => {
    let id = null
    let refusal = null
    const must = (r) => { if (!r.ok) { refusal = r; throw new Error('draft refused') } return r }
    try {
      return write(() => {
        const { request } = must(createRequest(base))
        id = request.id
        const added = signers.map((s) => ({ id: must(addSigner(id, { contactId: s.contactId ?? null, name: s.name ?? null, email: s.email ?? null })).signer.id, contactId: s.contactId ?? null }))
        for (const f of fields) {
          const signerId = Number.isInteger(f.signerIndex) && added[f.signerIndex] !== undefined ? added[f.signerIndex].id : (f.signerId ?? null)
          must(addField(id, { signerId, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h }))
        }
        return { ok: true, request, signers: added }
      })
    } catch (e) {
      if (id !== null) { try { rmSync(docPath(id, 'orig'), { force: true }) } catch (e2) { /* a file no row names */ } }
      if (refusal !== null) return refusal
      throw e
    }
  }

  /**
   * Changes a draft: its title, and its signers and fields, each list whole. A signer given with the `id` it has keeps it. A draft is not evidence yet, so a change leaves no audit
   * line; the « sent » line pins what the draft had become. `{ ok, request }` or the refusal, which changed nothing.
   */
  const updateDraft = (requestId, { title, signers, fields } = {}) => {
    let refusal = null
    const no = (r) => { refusal = r; throw new Error('change refused') }
    try {
      return write(() => {
        const r = requestRow(requestId)
        if (r === undefined) no(refuse('missing', 'no such request'))
        if (r.status !== 'draft') no(refuse('status', 'only a draft is changed'))
        if (title !== undefined) prepare('UPDATE requests SET title = ? WHERE id = ?').run(title, requestId)
        if (signers !== undefined && fields !== undefined) {
          const had = new Set(signerRows(requestId).map((s) => s.id))
          const ids = signers.map((s) => (had.has(s.id) ? s.id : nextId()))
          if (new Set(ids).size !== ids.length) no(refuse('signer', 'a signer is given twice'))
          prepare('DELETE FROM signers WHERE request_id = ?').run(requestId)
          prepare('DELETE FROM fields WHERE request_id = ?').run(requestId)
          signers.forEach((s, i) => prepare('INSERT INTO signers (id, request_id, contact_id, name, email) VALUES (?, ?, ?, ?, ?)').run(ids[i], requestId, s.contactId ?? null, s.name ?? null, s.email ?? null))
          for (const f of fields) { const a = addField(requestId, { signerId: Number.isInteger(f.signerIndex) ? (ids[f.signerIndex] ?? 'nobody') : null, ...place(f) }); if (!a.ok) no(a) }
        }
        return { ok: true, request: ownerView(requestRow(requestId)) }
      })
    } catch (e) { if (refusal !== null) return refusal; throw e }
  }

  /**
   * Sends a draft: status `sent`, a fresh one-time token per signer (only its hash stored), an audit line and a `signature.sent` event, all in one transaction.
   * Answers `{ ok, tokens: { [signerId]: rawToken } }` — the only time a token is seen. `expiresInMs` overrides the 30-day default. `approve` is the `digest` of the draft the person was
   * shown: given, anything else than that very content is refused (`changed`).
   */
  const send = (requestId, { expiresInMs = DEFAULT_TTL_MS, by = 'owner', approve } = {}) => write(() => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    if (r.status !== 'draft') return refuse('status', 'only a draft is sent')
    if (approve !== undefined && approve !== contentHash(r)) return refuse('changed', 'the draft has changed since it was shown')
    const signers = signerRows(requestId)
    if (signers.length === 0) return refuse('no-signers', 'add at least one signer before sending')
    // The approval covers the stored digest. Recheck the file before issuing any links.
    const checked = original(requestId)
    if (!checked.ok) return checked
    const expiresAt = new Date(now() + expiresInMs).toISOString()
    const tokens = {}
    const setTok = prepare('UPDATE signers SET token_sha256 = ?, expires_at = ? WHERE id = ?')
    for (const s of signers) { const raw = newToken(random); tokens[s.id] = raw; setTok.run(tokenHash(raw), expiresAt, s.id) }
    prepare('UPDATE requests SET status = ? WHERE id = ?').run('sent', requestId)
    appendAudit(requestId, 'sent', { data: { by, approved: approve !== undefined, signers: signers.length, expires_at: expiresAt, content_sha256: contentHash(r), signers_sha256: signersHash(signers) } })
    emit('signature.sent', { requestId, recordId: r.record_id, signers: signers.length })
    return { ok: true, tokens }
  })

  /**
   * A new link for a signer who has not signed yet (the first one was lost, or has expired): a new token, and the one before is dead. A signer who signed or declined never gets one: a
   * spent token is not brought back. `{ ok, token }` or a refusal.
   */
  const renew = (requestId, signerId, { expiresInMs = DEFAULT_TTL_MS, by = 'owner' } = {}) => write(() => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    const s = signerRows(requestId).find((x) => x.id === signerId)
    if (s === undefined) return refuse('signer', 'no such signer on this request')
    if (!['sent', 'viewed'].includes(r.status) || s.signed_at !== null) return refuse('status', 'this signer has nothing left to sign')
    const raw = newToken(random)
    const expiresAt = new Date(now() + expiresInMs).toISOString()
    prepare('UPDATE signers SET token_sha256 = ?, expires_at = ? WHERE id = ?').run(tokenHash(raw), expiresAt, signerId)
    appendAudit(requestId, 'link-renewed', { data: { by, signer_id: signerId, expires_at: expiresAt } })
    return { ok: true, token: raw }
  })

  // The one answer a signing surface ever gets for a token it cannot use: unknown, expired and already used are the same refusal (the spec, §4.7).
  const noToken = () => refuse('invalid', 'this link is not valid')
  /** Finds the signer a live token belongs to (read-only): `{ ok, request, signer }` or the one refusal. */
  const claim = (rawToken) => {
    live()
    if (typeof rawToken !== 'string' || rawToken === '') return noToken()
    const s = prepare('SELECT * FROM signers WHERE token_sha256 = ?').get(tokenHash(rawToken))
    if (s === undefined || s.signed_at !== null) return noToken()
    if (s.expires_at !== null && s.expires_at <= stamp()) return noToken()
    const r = requestRow(s.request_id)
    if (r === undefined || !['sent', 'viewed'].includes(r.status)) return noToken()
    return { ok: true, request: r, signer: s }
  }

  const view = (rawToken, { ip = null, userAgent = null } = {}) => write(() => {
    const c = claim(rawToken)
    if (!c.ok) return c
    const seen = canonical({ signer_id: c.signer.id })
    // the first time each signer opens it is evidence; only the first of all is a change of state, so only that one is an event
    if (prepare("SELECT 1 AS x FROM audit WHERE request_id = ? AND type = 'viewed' AND data_json = ?").get(c.request.id, seen) === undefined) appendAudit(c.request.id, 'viewed', { ip, userAgent, data: { signer_id: c.signer.id } })
    if (c.request.status === 'sent') {
      prepare('UPDATE requests SET status = ? WHERE id = ?').run('viewed', c.request.id)
      emit('signature.viewed', { requestId: c.request.id, recordId: c.request.record_id, signerId: c.signer.id })
    }
    return { ok: true, request: signerView(requestRow(c.request.id), c.signer) }
  })

  const damaged = () => refuse('evidence', 'this document can no longer be signed: its evidence does not match')
  /** The document a live token opens, checked against the hash it was sent with: `{ ok, bytes }` or a refusal. */
  const documentFor = (rawToken) => {
    const c = claim(rawToken)
    if (!c.ok) return c
    const bytes = readDoc(c.request.id, 'orig')
    return bytes === null || sha256hex(bytes) !== c.request.doc_sha256 ? damaged() : { ok: true, bytes }
  }

  // Everything a signature will write, worked out before anything is written: the filled fields, the audit lines with their hashes and, for the last signer, the certificate.
  const planSignature = (c, { mark, values, lang, ip, userAgent }) => {
    const { request: r, signer: s } = c
    const at = stamp()
    const wanted = fillable(r.id, s.id)
    const known = new Set(wanted.filter((f) => f.kind === 'text' || f.kind === 'name').map((f) => f.id))
    const wrong = Object.keys(values).filter((id) => !known.has(id))
    if (wrong.length > 0) return refuse('values', 'a value is given for a field that is not yours to fill')
    const filled = wanted.map((f) => ({ ...f, signer_id: s.id, value: f.kind === 'signature' ? canonical(mark) : f.kind === 'date' ? at.slice(0, 10) : cleanLine(values[f.id]) }))
    const empty = filled.filter((f) => f.value === '').map((f) => f.id)
    if (empty.length > 0) return { ...refuse('values', 'every field must be filled'), fields: empty }
    // a signer with no signature box in the document signs all the same: their ink stands on the certificate (page 0)
    if (!filled.some((f) => f.kind === 'signature')) filled.push({ id: nextId(), request_id: r.id, signer_id: s.id, kind: 'signature', page: 0, x: 0, y: 0, w: 0, h: 0, value: canonical(mark), fresh: true })
    const head = auditHead(r.id)
    const signed = auditLine(r.id, head, 'signed', at, { ip, userAgent, data: { signer_id: s.id, consent: { lang, text: CONSENT[lang] }, fields_sha256: fieldsHash(filled) } })
    const plan = { ok: true, at, head, filled, lines: [signed], cert: null, stamped: [] }
    const others = signerRows(r.id).filter((x) => x.id !== s.id)
    if (others.some((x) => x.signed_at === null)) return plan
    // the last signer: the document will be sealed
    const all = auditLine(r.id, signed.hash, 'all-signed', at, { data: { signers: others.length + 1 } })
    plan.lines.push(all)
    const done = fieldRows(r.id).filter((f) => !filled.some((x) => x.id === f.id)).concat(filled)
    const trail = prepare("SELECT ip, user_agent, data_json FROM audit WHERE request_id = ? AND type = 'signed'").all(r.id).concat([{ ip, user_agent: userAgent, data_json: signed.dataJson }])
    plan.stamped = done
    plan.cert = {
      request_id: r.id, title: r.title, doc_sha256: r.doc_sha256, provider: 'native',
      level: 'simple electronic signature (eIDAS)',
      sealed_by: 'this Kybernos installation, not a certification authority',
      installation_key: key.publicSpki, completed_at: at, last_audit_hash: all.hash,
      signers: signerRows(r.id).map((x) => {
        const line = trail.find((l) => JSON.parse(l.data_json).signer_id === x.id)
        const own = done.find((f) => f.signer_id === x.id && f.kind === 'signature')
        return { name: x.name, email: x.email, contact_id: x.contact_id, signed_at: x.id === s.id ? at : x.signed_at, ip: line.ip, user_agent: line.user_agent, consent: JSON.parse(line.data_json).consent.text, signature: JSON.parse(own.value) }
      }),
    }
    return plan
  }

  /**
   * A signer signs with their token: `{ signature (ink.mjs), values: { [fieldId]: text }, consent: true, lang }`. Consent and a signature are required, every field of theirs is
   * filled (the date by this computer, in UTC), and their token is dead afterwards. When the last one signs, the evidence is checked, the document is stamped, its certificate
   * added, the result hashed and signed with the installation key, and `signature.completed` is emitted: the state, the audit lines and the event in one transaction.
   * `{ ok, completed, copy }` (`copy` is this signer's key to the sealed copy, seen this once: `copyFor`), or a refusal that changed nothing: 'invalid', 'consent', 'signature', 'values' (`fields`), 'characters' or 'too-long' (`fields`), 'evidence', 'document'.
   */
  const sign = async (rawToken, { signature = null, values = {}, consent = false, lang = 'en', ip = null, userAgent = null } = {}) => {
    const first = claim(rawToken)
    if (!first.ok) return first
    if (consent !== true) return refuse('consent', 'the signer must agree before signing')
    const mark = readSignature(signature)
    if (mark === null) return refuse('signature', 'a signature is typed or drawn')
    const given = values !== null && typeof values === 'object' && !Array.isArray(values) ? values : {}
    const id = first.request.id
    const { openForSigning } = await import('./pdf.mjs') // half a megabyte of PDF library: read when somebody signs, never when DSH starts
    // Someone else may sign, open or cancel while the PDF is being made: the plan is then out of date and is made again. A few rounds are plenty for people.
    for (let round = 0; round < 5; round += 1) {
      const c = claim(rawToken)
      if (!c.ok) return c
      const intact = verify(id)
      const original = readDoc(id, 'orig')
      if (!intact.ok || original === null) return damaged()
      const plan = planSignature(c, { mark, values: given, lang: langOf(lang), ip, userAgent })
      if (!plan.ok) return plan
      const pdf = await openForSigning(original)
      if (pdf === null) return refuse('document', 'this document cannot be stamped')
      for (const why of ['page', 'characters', 'too-long']) {
        const bad = plan.filled.filter((f) => pdf.check(f, f.kind === 'signature' ? mark : f.value) === why)
        if (bad.length > 0) return why === 'page' ? refuse('document', 'a field is on a page this document does not have') : { ...refuse(why, why === 'characters' ? 'a value uses letters that cannot be printed' : 'a value is too long for its place'), fields: bad.map((f) => f.id) }
      }
      const finalBytes = plan.cert === null ? null : await pdf.seal({ fields: plan.stamped, certificate: plan.cert })
      let wrote = false
      try {
        const out = write(() => {
          const still = claim(rawToken)
          if (!still.ok) return still
          if (auditHead(id) !== plan.head) return null // moved while the PDF was made
          for (const f of plan.filled) {
            if (f.fresh === true) prepare('INSERT INTO fields (id, request_id, signer_id, kind, page, x, y, w, h, value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(f.id, id, f.signer_id, f.kind, f.page, f.x, f.y, f.w, f.h, f.value)
            else prepare('UPDATE fields SET value = ?, signer_id = ? WHERE id = ?').run(f.value, f.signer_id, f.id)
          }
          // the token dies with the signature: it is cleared, so the same link refuses like an unknown one
          prepare('UPDATE signers SET signed_at = ?, token_sha256 = NULL WHERE id = ?').run(plan.at, c.signer.id)
          for (const l of plan.lines) writeAudit(l)
          // another key, for one thing only: the sealed copy, once there is one
          const copy = newToken(random)
          prepare('INSERT INTO copies (token_sha256, request_id, signer_id) VALUES (?, ?, ?)').run(tokenHash(copy), id, c.signer.id)
          if (finalBytes === null) return { ok: true, completed: false, copy } // nothing leaves until every signer has signed
          const finalSha = sha256hex(finalBytes)
          wrote = true
          putDoc(id, 'final', finalBytes)
          prepare('UPDATE requests SET status = ?, completed_at = ?, final_sha256 = ?, signature = ?, public_key = ?, cert_json = ? WHERE id = ?')
            .run('completed', plan.at, finalSha, signDigest(key.privateKey, sha256(finalBytes)), key.publicSpki, canonical(plan.cert), id)
          appendAudit(id, 'completed', { data: { final_sha256: finalSha } })
          emit('signature.completed', { requestId: id, recordId: c.request.record_id, finalSha256: finalSha })
          return { ok: true, completed: true, copy }
        })
        if (out !== null) return out
      } catch (e) { if (wrote) { try { rmSync(docPath(id, 'final'), { force: true }) } catch (e2) { /* the transaction rolled back, the file is orphaned */ } } throw e }
    }
    return refuse('busy', 'this request is being signed by someone else, try again')
  }

  const decline = (rawToken, { reason = null, ip = null, userAgent = null } = {}) => write(() => {
    const c = claim(rawToken)
    if (!c.ok) return c
    prepare('UPDATE signers SET signed_at = ?, token_sha256 = NULL WHERE id = ?').run(stamp(), c.signer.id)
    prepare('UPDATE requests SET status = ? WHERE id = ?').run('declined', c.request.id)
    appendAudit(c.request.id, 'declined', { ip, userAgent, data: { signer_id: c.signer.id, reason } })
    emit('signature.declined', { requestId: c.request.id, recordId: c.request.record_id, signerId: c.signer.id })
    return { ok: true }
  })

  /** The owner cancels a request that has not completed: tokens die, status `cancelled`, an audit line and a `signature.cancelled` event, all in one transaction. */
  const cancel = (requestId, { by = 'owner', reason = null } = {}) => write(() => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    if (['completed', 'declined', 'cancelled'].includes(r.status)) return refuse('status', 'this request can no longer be cancelled')
    prepare('UPDATE signers SET token_sha256 = NULL WHERE request_id = ?').run(requestId)
    prepare('UPDATE requests SET status = ? WHERE id = ?').run('cancelled', requestId)
    appendAudit(requestId, 'cancelled', { data: { by, reason } })
    emit('signature.cancelled', { requestId, recordId: r.record_id })
    return { ok: true }
  })

  /**
   * Checks a request against its own evidence and names the FIRST thing that does not match, in order: the original document, the sealed document, the audit
   * chain, the signers it was sent to, the values each one filled, then the Ed25519 signature over the final hash. `{ ok: true }` or `{ ok: false, problem, detail, seq? }`.
   */
  const verify = (requestId) => {
    live()
    const r = requestRow(requestId)
    if (r === undefined) return { ok: false, problem: 'request', detail: 'no such request' }
    const orig = readDoc(requestId, 'orig')
    if (orig === null) return { ok: false, problem: 'document', detail: 'the original document is missing' }
    if (sha256hex(orig) !== r.doc_sha256) return { ok: false, problem: 'document', detail: 'the original document does not match its recorded hash' }
    if (r.status === 'completed') {
      const final = readDoc(requestId, 'final')
      if (final === null) return { ok: false, problem: 'document', detail: 'the sealed document is missing' }
      if (sha256hex(final) !== r.final_sha256) return { ok: false, problem: 'document', detail: 'the sealed document does not match its recorded hash' }
    }
    // the audit chain, line by line
    let expectedPrev = ''
    let last = ''
    for (const row of prepare('SELECT * FROM audit WHERE request_id = ? ORDER BY seq').all(requestId)) {
      if (row.prev_hash !== expectedPrev) return { ok: false, problem: 'audit', seq: row.seq, detail: 'audit line ' + row.seq + ' does not follow the one before it' }
      const content = canonical({ request_id: row.request_id, type: row.type, at: row.at, ip: row.ip, user_agent: row.user_agent, data: row.data_json === null ? null : JSON.parse(row.data_json) })
      if (sha256hex(row.prev_hash + content) !== row.hash) return { ok: false, problem: 'audit', seq: row.seq, detail: 'audit line ' + row.seq + ' has been changed' }
      expectedPrev = row.hash
      last = row.hash
      if (row.type === 'sent') {
        const said = JSON.parse(row.data_json)
        if (typeof said.signers_sha256 === 'string' && signersHash(signerRows(requestId)) !== said.signers_sha256) return { ok: false, problem: 'signers', seq: row.seq, detail: 'the signers do not match audit line ' + row.seq }
      }
      if (row.type === 'signed') {
        const said = JSON.parse(row.data_json)
        const own = fieldRows(requestId).filter((f) => f.signer_id === said.signer_id)
        if (typeof said.fields_sha256 === 'string' && fieldsHash(own) !== said.fields_sha256) return { ok: false, problem: 'fields', seq: row.seq, detail: 'a value filled by a signer does not match audit line ' + row.seq }
      }
    }
    if (r.status === 'completed') {
      let cert = null
      try { cert = JSON.parse(r.cert_json) } catch (e) { cert = null }
      if (cert === null) return { ok: false, problem: 'audit', detail: 'the certificate cannot be read' }
      // the sealed certificate pinned the last audit hash: a line removed after sealing is caught here
      const sealed = prepare('SELECT hash FROM audit WHERE request_id = ? AND type = ? ORDER BY seq DESC LIMIT 1').get(requestId, 'all-signed')
      if (sealed === undefined || sealed.hash !== cert.last_audit_hash) return { ok: false, problem: 'audit', detail: 'the audit chain no longer matches the sealed certificate' }
      if (last === '') return { ok: false, problem: 'audit', detail: 'the audit chain is empty' }
      if (!verifyDigest(r.public_key, sha256(readDoc(requestId, 'final')), r.signature)) return { ok: false, problem: 'signature', detail: 'the signature over the final document is not valid' }
    }
    return { ok: true }
  }

  /** The sealed copy of a completed request, handed out only once its evidence checks: `{ ok, bytes, title }` or a refusal that says what does not match. */
  const sealed = (requestId) => {
    const r = requestRow(requestId)
    if (r === undefined || r.status !== 'completed') return refuse('status', 'this request is not completed')
    const v = verify(requestId)
    return v.ok ? { ok: true, bytes: readDoc(requestId, 'final'), title: r.title } : refuse('evidence', v.problem + ': ' + v.detail)
  }

  /**
   * What a signer's copy key opens: `{ ok, ready: false, title }` while others still have to sign, `{ ok, ready: true, title, bytes }` once all have, for COPY_TTL_MS. A key that is unknown,
   * too old, or of a request that was declined or cancelled gets the one refusal every link gets. `take` says the copy is really handed over: each signer's first time is evidence.
   */
  const copyFor = (rawToken, { take = false, ip = null, userAgent = null } = {}) => write(() => {
    if (typeof rawToken !== 'string' || rawToken === '') return noToken()
    const k = prepare('SELECT * FROM copies WHERE token_sha256 = ?').get(tokenHash(rawToken))
    const r = k === undefined ? undefined : requestRow(k.request_id)
    if (r === undefined || !['sent', 'viewed', 'completed'].includes(r.status)) return noToken()
    if (r.status !== 'completed') return { ok: true, ready: false, title: r.title }
    if (Date.parse(r.completed_at) + COPY_TTL_MS <= now()) return noToken()
    const s = sealed(r.id)
    if (!s.ok) return damaged()
    const line = canonical({ signer_id: k.signer_id })
    if (take && prepare("SELECT 1 AS x FROM audit WHERE request_id = ? AND type = 'copy-taken' AND data_json = ?").get(r.id, line) === undefined) appendAudit(r.id, 'copy-taken', { ip, userAgent, data: { signer_id: k.signer_id } })
    return { ok: true, ready: true, title: r.title, bytes: s.bytes }
  })
  /** The original as it was given, for its owner: `{ ok, bytes, title }`, or a refusal when it is no longer what was hashed. */
  const original = (requestId) => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    const bytes = readDoc(requestId, 'orig')
    return bytes === null || sha256hex(bytes) !== r.doc_sha256 ? damaged() : { ok: true, bytes, title: r.title }
  }

  // ---- the outbox, as plain rows; the dispatcher (outbox.mjs) drives delivery ----
  const pendingEvents = () => { live(); return prepare('SELECT id, type, payload_json, attempts, created_at FROM events WHERE delivered_at IS NULL ORDER BY id').all().map((e) => ({ id: e.id, type: e.type, payload: JSON.parse(e.payload_json), attempts: e.attempts, createdAt: e.created_at })) }
  const markDelivered = (id) => { live(); return Number(prepare('UPDATE events SET delivered_at = ? WHERE id = ? AND delivered_at IS NULL').run(stamp(), id).changes) > 0 }
  const recordFailure = (id, message) => { live(); prepare('UPDATE events SET attempts = attempts + 1, last_error = ? WHERE id = ?').run(String(message).slice(0, 300), id) }

  return Object.freeze({
    file, dir,
    createRequest, createDraft, updateDraft, addSigner, addField, send, renew, claim, view, documentFor, sign, decline, cancel, verify, sealed, copyFor, original,
    // reads
    ownerRequest: (id) => { live(); const r = requestRow(id); return r === undefined ? null : ownerView(r) },
    ownerRequests: () => { live(); return prepare('SELECT * FROM requests ORDER BY id DESC LIMIT 500').all().map(ownerView) },
    getRequest: (id) => { live(); const r = requestRow(id); return r === undefined ? null : publicRequest(r) },
    rawRequest: (id) => { live(); const r = requestRow(id); return r === undefined ? null : { ...r } },
    listAudit: (id) => { live(); return prepare('SELECT seq, request_id, type, at, ip, user_agent, data_json, prev_hash, hash FROM audit WHERE request_id = ? ORDER BY seq').all(id) },
    originalPath: (id) => docPath(id, 'orig'),
    finalPath: (id) => docPath(id, 'final'),
    // outbox
    pendingEvents, markDelivered, recordFailure,
    close () { if (!closed) { closed = true; handle.close() } },
  })
}

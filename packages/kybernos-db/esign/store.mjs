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
// transaction; the whole document (original and, once sealed, the final artifact) is kept in files beside the db so `verify` can re-hash them. No UI, no routes,
// no provider but « native »: those are later lots.

import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeUlid } from '../store/ulid.mjs'
import { sqliteOf } from '../store/sqlite.mjs'
import { canonical, defaultRandom, loadOrCreateKey, newToken, sha256, sha256hex, signDigest, tokenHash, verifyDigest } from './keys.mjs'

export const STATUSES = Object.freeze(['draft', 'sent', 'viewed', 'completed', 'declined', 'cancelled'])
export const FIELD_KINDS = Object.freeze(['signature', 'date', 'text', 'name'])
// `signature.cancelled` was added for lot 2: the owner's cancel reaches the mirror through the outbox like every other state change, so its state change, audit line and event stay one transaction.
export const EVENT_TYPES = Object.freeze(['signature.sent', 'signature.viewed', 'signature.completed', 'signature.declined', 'signature.cancelled'])
/** A token lasts thirty days unless the caller says otherwise. */
export const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000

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
  const appendAudit = (requestId, type, { ip = null, userAgent = null, data = null } = {}) => {
    const prev = prepare('SELECT hash FROM audit WHERE request_id = ? ORDER BY seq DESC LIMIT 1').get(requestId)
    const prevHash = prev === undefined ? '' : prev.hash
    const at = stamp()
    const dataJson = data === null ? null : canonical(data)
    const content = canonical({ request_id: requestId, type, at, ip, user_agent: userAgent, data: data === null ? null : JSON.parse(dataJson) })
    const hash = sha256hex(prevHash + content)
    prepare('INSERT INTO audit (request_id, type, at, ip, user_agent, data_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(requestId, type, at, ip, userAgent, dataJson, prevHash, hash)
    return hash
  }
  const emit = (type, payload) => {
    const id = nextId()
    prepare('INSERT INTO events (id, type, payload_json, created_at) VALUES (?, ?, ?, ?)').run(id, type, canonical(payload), stamp())
    return id
  }

  const requestRow = (id) => prepare('SELECT * FROM requests WHERE id = ?').get(id)
  const signerRows = (requestId) => prepare('SELECT * FROM signers WHERE request_id = ? ORDER BY id').all(requestId)
  const fieldRows = (requestId) => prepare('SELECT * FROM fields WHERE request_id = ? ORDER BY id').all(requestId)

  // What a signer is allowed to see of a request: no token, no other signer's contact details, nothing of the evidence chain.
  const publicSigner = (s) => ({ id: s.id, name: s.name, email: s.email, signed: s.signed_at !== null })
  const publicRequest = (r) => ({ id: r.id, title: r.title, status: r.status, docSha256: r.doc_sha256, signers: signerRows(r.id).map(publicSigner), fields: fieldRows(r.id).map((f) => ({ id: f.id, signerId: f.signer_id, kind: f.kind, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, value: f.value })) })

  /** Creates a request from a document (bytes): status `draft`, the original kept and hashed, an audit line, no event yet. `{ ok, request }`. */
  const createRequest = ({ recordId = null, document, title = null, by = 'owner' } = {}) => {
    const bytes = asBytes(document)
    if (bytes === null) return refuse('document', 'a document is bytes (a Buffer or a Uint8Array)')
    return write(() => {
      const id = nextId()
      putDoc(id, 'orig', bytes)
      prepare('INSERT INTO requests (id, record_id, title, doc_sha256, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, recordId, title, sha256hex(bytes), 'draft', stamp())
      appendAudit(id, 'created', { data: { by, record_id: recordId } })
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
   * Sends a draft: status `sent`, a fresh one-time token per signer (only its hash stored), an audit line and a `signature.sent` event, all in one transaction.
   * Answers `{ ok, tokens: { [signerId]: rawToken } }` — the only time a token is seen. `expiresInMs` overrides the 30-day default.
   */
  const send = (requestId, { expiresInMs = DEFAULT_TTL_MS, by = 'owner' } = {}) => write(() => {
    const r = requestRow(requestId)
    if (r === undefined) return refuse('missing', 'no such request')
    if (r.status !== 'draft') return refuse('status', 'only a draft is sent')
    const signers = signerRows(requestId)
    if (signers.length === 0) return refuse('no-signers', 'add at least one signer before sending')
    const expiresAt = new Date(now() + expiresInMs).toISOString()
    const tokens = {}
    const setTok = prepare('UPDATE signers SET token_sha256 = ?, expires_at = ? WHERE id = ?')
    for (const s of signers) { const raw = newToken(random); tokens[s.id] = raw; setTok.run(tokenHash(raw), expiresAt, s.id) }
    prepare('UPDATE requests SET status = ? WHERE id = ?').run('sent', requestId)
    appendAudit(requestId, 'sent', { data: { by, signers: signers.length, expires_at: expiresAt } })
    emit('signature.sent', { requestId, recordId: r.record_id, signers: signers.length })
    return { ok: true, tokens }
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
    if (c.request.status === 'sent') {
      prepare('UPDATE requests SET status = ? WHERE id = ?').run('viewed', c.request.id)
      appendAudit(c.request.id, 'viewed', { ip, userAgent, data: { signer_id: c.signer.id } })
      emit('signature.viewed', { requestId: c.request.id, recordId: c.request.record_id, signerId: c.signer.id })
    }
    return { ok: true, request: publicRequest(requestRow(c.request.id)) }
  })

  // The final artifact of a completed request: the original followed by a plain-text certificate. No PDF library yet (lot 3), so it is bytes, hashed and signed
  // the same way a stamped PDF will be. The certificate names this installation's key, never a certification authority.
  const buildFinal = (r, signers, lastAuditHash) => {
    const cert = {
      request_id: r.id,
      doc_sha256: r.doc_sha256,
      provider: 'native',
      level: 'simple electronic signature (eIDAS)',
      sealed_by: 'this Kybernos installation, not a certification authority',
      installation_key: key.publicSpki,
      completed_at: stamp(),
      last_audit_hash: lastAuditHash,
      signers: signers.map((s) => ({ name: s.name, email: s.email, contact_id: s.contact_id, signed_at: s.signed_at })),
    }
    const original = readDoc(r.id, 'orig') || Buffer.alloc(0)
    const certText = '\n%%KYBERNOS-CERTIFICATE\n' + canonical(cert) + '\n'
    const finalBytes = Buffer.concat([original, Buffer.from(certText, 'utf8')])
    return { cert, finalBytes }
  }

  /**
   * A signer signs with their token: fields filled, consent required, their token dead afterwards. When every signer has signed, the request is sealed (final
   * artifact built, hashed, signed with the installation key) and `signature.completed` is emitted — all in one transaction. `{ ok, completed }`.
   */
  const sign = (rawToken, { fields = {}, consent = false, ip = null, userAgent = null } = {}) => write(() => {
    const c = claim(rawToken)
    if (!c.ok) return c
    if (consent !== true) return refuse('consent', 'the signer must agree before signing')
    const signedAt = stamp()
    for (const [fieldId, value] of Object.entries(fields || {})) {
      prepare('UPDATE fields SET value = ? WHERE id = ? AND request_id = ? AND (signer_id = ? OR signer_id IS NULL)').run(String(value), fieldId, c.request.id, c.signer.id)
    }
    // the token dies with the signature: it is cleared, so the same link refuses like an unknown one
    prepare('UPDATE signers SET signed_at = ?, token_sha256 = NULL WHERE id = ?').run(signedAt, c.signer.id)
    appendAudit(c.request.id, 'signed', { ip, userAgent, data: { signer_id: c.signer.id, consent: true } })
    const signers = signerRows(c.request.id)
    const remaining = signers.filter((s) => s.signed_at === null).length
    if (remaining > 0) return { ok: true, completed: false } // nothing leaves until every signer has signed
    // last signer: seal the document
    const lastAuditHash = appendAudit(c.request.id, 'all-signed', { data: { signers: signers.length } })
    const { cert, finalBytes } = buildFinal(requestRow(c.request.id), signers, lastAuditHash)
    const finalSha = sha256hex(finalBytes)
    const signature = signDigest(key.privateKey, sha256(finalBytes))
    putDoc(c.request.id, 'final', finalBytes)
    try {
      prepare('UPDATE requests SET status = ?, completed_at = ?, final_sha256 = ?, signature = ?, public_key = ?, cert_json = ? WHERE id = ?')
        .run('completed', signedAt, finalSha, signature, key.publicSpki, canonical(cert), c.request.id)
      appendAudit(c.request.id, 'completed', { data: { final_sha256: finalSha } })
      emit('signature.completed', { requestId: c.request.id, recordId: c.request.record_id, finalSha256: finalSha })
    } catch (e) { try { rmSync(docPath(c.request.id, 'final'), { force: true }) } catch (e2) { /* the transaction rolled back, the file is orphaned */ } throw e }
    return { ok: true, completed: true }
  })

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
   * chain, then the Ed25519 signature over the final hash. `{ ok: true }` or `{ ok: false, problem, detail, seq? }`.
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

  // ---- the outbox, as plain rows; the dispatcher (outbox.mjs) drives delivery ----
  const pendingEvents = () => { live(); return prepare('SELECT id, type, payload_json, attempts, created_at FROM events WHERE delivered_at IS NULL ORDER BY id').all().map((e) => ({ id: e.id, type: e.type, payload: JSON.parse(e.payload_json), attempts: e.attempts, createdAt: e.created_at })) }
  const markDelivered = (id) => { live(); return Number(prepare('UPDATE events SET delivered_at = ? WHERE id = ? AND delivered_at IS NULL').run(stamp(), id).changes) > 0 }
  const recordFailure = (id, message) => { live(); prepare('UPDATE events SET attempts = attempts + 1, last_error = ? WHERE id = ?').run(String(message).slice(0, 300), id) }

  return Object.freeze({
    file, dir,
    createRequest, addSigner, addField, send, claim, view, sign, decline, cancel, verify,
    // reads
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

// kybernos-vault — the routes of the Vault page (Settings › Vault), under /kybernos-vault/. Host code: it holds no key and opens nothing by itself; every route asks
// `seam.hands()` only when a request comes, and Hands does the work.
//
// Fences, every route (reads too: a list of names is private):
//   1. the engine's Host fence (host-routes.mjs, before the handler);
//   2. `writeGuard`: a strict same-origin request AND DSH's signed browser session (docs/dev/route-origin-rule.md). A GET carries no Origin, so for a read it is the
//      session alone; a POST that came through the phone link is refused (`refused_on_phone`): a phone can look at the list, never reveal, add, change or unlock.
//   3. a body of at most BODY_LIMIT bytes, JSON only; every field checked before Hands is asked.
//
// Answers are `{ ok: true, … }` or `{ ok: false, error: '<code>', message: '<sentence>', field?: '<form field>' }`. A message is a sentence: it never holds a value (a value the
// caller sent is scrubbed from it), and a secret is in an answer only for `reveal` (one field, after a confirmation) and `totp` (a six-digit code). Hands that is gone
// (`hands_gone`, `hands_timeout`) is reported as such and the call is NOT sent again: a mutation or a private operation may already have been done.
import { writeGuard } from './session-guard.mjs'
import { originOfUrl } from './vault-checker.mjs'
import { normalizeOrigin } from './vault-origin.mjs'
import { paymentCard } from './vault-pay-text.mjs'
import { AccessError, normalizeAccess, switchGrant } from './vault-access.mjs'
import { INVENTORY, eligible, validTask } from './vault-automation.mjs'
import { learnedChanged } from './learned-tools.mjs'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const BODY_LIMIT = 24 * 1024
export const VIEW_LIMIT = 256 * 1024 // a text the person pastes into the page of the live view
export const IMPORT_LIMIT = 900 * 1024 // Hands refuses a line of more than 1 MiB: the CSV, once in JSON, must fit in one
export const KINDS = ['login', 'apikey', 'secret', 'card', 's3']
export const FORMATS = ['chrome', '1password', 'bitwarden']

// What each kind holds (vault-store.mjs). The 2FA seed travels as `authenticator` of a login: it is the field every version of the store reads.
const SECRET_KEYS = { login: ['username', 'password'], apikey: ['value'], secret: ['value'], card: ['holder', 'number', 'expiry'], s3: ['bucket', 'accessKeyId', 'secretAccessKey'] }
// A card may also carry its security code, its payment mode and the limit of the automatic one (decision 2026-12-04). Optional; an edit can remove the code or the limit with null.
const OPTIONAL_KEYS = { card: ['cvv', 'payMode', 'autoLimit', 'currency'] }
// What `reveal` may return, and which of those need the owner's explicit confirmation (the page asks; the route refuses a secret without it).
const REVEALABLE = new Set(['username', 'password', 'value', 'holder', 'number', 'expiry', 'cvv', 'note'])
const CONFIRMED = new Set(['password', 'value', 'number', 'cvv'])
const CODE_ALIAS = /^(cvc|csc|cid|security_?code)$/i // another name for the security code: refused whatever the kind
const MAX_AUTO_LIMIT = 10_000_000
const SUMMARY_KEYS = ['id', 'kind', 'name', 'origin', 'origins', 'hint', 'createdAt', 'updatedAt', 'status', 'hasTotp', 'brand', 'last4', 'expiry', 'holder', 'hasCvv', 'payMode', 'autoLimit', 'currency', 'access']
const ACTIVITY_KEYS = ['id', 'at', 'action', 'itemId', 'kind', 'origin', 'purpose', 'task', 'reason', 'by']
const MAX_NAME = 80
const MAX_NOTE = 10000
const MAX_VALUE = 4096

const HTTP = {
  bad_access: 400, too_many_grants: 400, no_grant: 400, late: 410, refused: 403, relay_failed: 502, on_cloud_computer: 409,
  bad_request: 400, bad_kind: 400, bad_name: 400, bad_secret: 400, bad_origin: 400, bad_origins: 400, too_many_origins: 400, bad_card_number: 400, bad_card_expiry: 400, bad_totp: 400, bad_note: 400,
  bad_field: 400, bad_format: 400, bad_csv: 400, bad_passphrase: 400, bad_kit: 400, cvv_refused: 400, bad_cvv: 400, bad_pay_mode: 400, bad_auto_limit: 400, bad_currency: 400, auto_needs_cvv: 400, auto_limit_required: 400, confirm_required: 400, not_revealable: 400, no_totp: 400, not_supported: 400,
  json_required: 415, too_large: 413, not_found: 404, method_not_allowed: 405, locked: 423, wrong_key: 409, wrong_kit: 409, no_vault: 404, damaged: 409, cannot_be_opened: 409,
  no_chrome: 503, crash_loop: 503, browser_unavailable: 503, chrome_failed: 503, profile_in_use: 409, no_window: 409, view_gone: 410, private_step: 409, nothing_typed: 409, several_password_fields: 409, no_username: 409, bad_url: 400,
  unknown_request: 404, expired: 410, replaced: 409, cancelled: 409, already_used: 409, card_changed: 409, cvv_required: 400, approval_needed: 409, not_approved: 409,
  no_lesson: 409, right_needed: 400, held: 409, nothing_seen: 409, no_draft: 409, not_tried: 409, too_many: 409, missing_value: 400, bad_value: 400, over_limit: 400, switched_off: 409, needs_signin: 409, changed: 409, site_unreachable: 502, site_error: 502, uncertain: 504, no_field: 409, no_form: 409, origin_mismatch: 409,
  not_implemented: 501, not_available: 503, hands_gone: 503, hands_timeout: 504, hands_unavailable: 503
}
const FIELD_OF = { bad_access: 'access', too_many_grants: 'access', no_grant: 'access', bad_kit: 'kit', wrong_kit: 'kit', bad_name: 'name', bad_origin: 'origin0', bad_origins: 'origin0', too_many_origins: 'origin0', bad_card_number: 'number', bad_card_expiry: 'expiry', bad_totp: 'totp', bad_note: 'note', cvv_refused: 'cvv', bad_cvv: 'cvv', bad_pay_mode: 'payMode', bad_auto_limit: 'autoLimit', bad_currency: 'currency', cvv_required: 'cvv', auto_needs_cvv: 'cvv', auto_limit_required: 'autoLimit' }

class Refusal extends Error {
  constructor (code, message, field) { super(message); this.code = code; this.field = field }
}
const refuse = (code, message, field) => new Refusal(code, message, field ?? FIELD_OF[code])

const send = (res, status, body) => {
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    res.end(JSON.stringify(body))
  } catch (e) { /* the connection is closed */ }
}

const isText = (v) => typeof v === 'string'
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const pick = (obj, keys) => { const out = {}; for (const k of keys) if (obj?.[k] !== undefined) out[k] = obj[k]; return out }

/** Every string value of a request body, flattened, longest first: what must never come back inside a message. */
const valuesOf = (body) => {
  const out = []
  const walk = (v) => { if (isText(v)) { if (v.length >= 4) out.push(v) } else if (Array.isArray(v)) v.forEach(walk); else if (isPlain(v)) Object.values(v).forEach(walk) }
  walk(body)
  return out.sort((a, b) => b.length - a.length)
}
const scrub = (text, secrets) => {
  let out = String(text ?? '').replace(/\s+/g, ' ').slice(0, 240)
  for (const s of secrets) if (out.includes(s)) out = out.split(s).join('[hidden]')
  return out
}

/** One read of the request body, capped: more than `limit` bytes stops the read and answers 413 (the rest of the upload is dropped). */
function readBody (req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let done = false
    req.on('data', (chunk) => {
      if (done) return
      size += chunk.length
      if (size > limit) { done = true; chunks.length = 0; try { req.pause?.() } catch (e) { /* closed */ } reject(refuse('too_large', 'The request is too large.')); return }
      chunks.push(chunk)
    })
    req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks).toString('utf8')) } })
    req.on('error', () => { if (!done) { done = true; reject(refuse('bad_request', 'The request could not be read.')) } })
  })
}

// ── validation ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
function checkId (id) {
  if (!isText(id) || !/^[A-Za-z0-9-]{8,64}$/.test(id)) throw refuse('bad_request', 'The item is missing.', 'id')
  return id
}
function checkName (name) {
  if (!isText(name) || name.trim() === '' || name.length > MAX_NAME) throw refuse('bad_name', 'The title must be 1 to ' + MAX_NAME + ' characters.')
  return name.trim()
}
function checkOrigins (list, kind) {
  if (!Array.isArray(list)) throw refuse('bad_origins', 'The allowed sites must be a list.')
  const out = []
  list.forEach((raw, i) => {
    if (isText(raw) && raw.trim() === '') return // an empty line of the form
    if (!isText(raw) || raw.length > 300) throw refuse('bad_origin', 'The website address is not valid.', 'origin' + i)
    let n
    try { n = normalizeOrigin(raw) } catch (e) { throw refuse('bad_origin', String(e.message).slice(0, 200), 'origin' + i) }
    if (!out.includes(n)) out.push(n)
  })
  if (out.length > 3) throw refuse('too_many_origins', 'At most 3 websites can be allowed for one item.')
  if (kind === 'login' && out.length === 0) throw refuse('bad_origin', 'A login needs a website.', 'origin0')
  return out
}
/** The secret fields the caller sent: only the fields of this kind, only text (a card's limit is a number); a security code is accepted on a card only, and under the name `cvv` only. */
function checkSecret (kind, secret, { partial }) {
  if (!isPlain(secret)) throw refuse('bad_secret', 'The secret is missing.')
  const required = SECRET_KEYS[kind]
  const optional = OPTIONAL_KEYS[kind] ?? []
  const out = {}
  for (const [k, v] of Object.entries(secret)) {
    if (CODE_ALIAS.test(k) || (k === 'cvv' && kind !== 'card')) throw refuse('cvv_refused', 'Only a card has a security code, and it is called "cvv".')
    if (!required.includes(k) && !optional.includes(k)) throw refuse('bad_secret', 'This kind of item has no field "' + String(k).slice(0, 30) + '".')
    if (k === 'autoLimit') {
      if (v === null && partial) { out.autoLimit = null; continue } // an edit removes the limit
      if (v === '' || v === undefined) continue
      const n = typeof v === 'number' ? v : (isText(v) && /^\d{1,9}([.,]\d{1,2})?$/.test(v.trim()) ? Number(v.trim().replace(',', '.')) : NaN)
      if (!Number.isFinite(n) || n <= 0 || n > MAX_AUTO_LIMIT) throw refuse('bad_auto_limit', 'The limit is a number above 0, like 50 or 49.90.')
      out.autoLimit = Math.round(n * 100) / 100
      continue
    }
    if (k === 'cvv' && v === null && partial) { out.cvv = null; continue } // an edit removes the saved code
    if (k === 'currency' && v === null && partial) { out.currency = null; continue } // an edit removes the currency
    if (!isText(v) || v.length > MAX_VALUE) throw refuse('bad_secret', 'The field "' + k + '" must be text.', k)
    if (v === '') { if (!partial) { if (required.includes(k)) throw refuse('bad_secret', 'The field "' + k + '" is required.', k) } continue } // an empty field of an edit keeps what is saved
    if (k === 'cvv' && !/^\d{3,4}$/.test(v)) throw refuse('bad_cvv', 'The security code is 3 or 4 digits.')
    if (k === 'currency') { const c = v.trim().toUpperCase(); if (!/^[A-Z]{3}$/.test(c)) throw refuse('bad_currency', 'The currency is a three-letter code like EUR or USD.'); out.currency = c; continue }
    if (k === 'payMode' && v !== 'ask' && v !== 'auto') throw refuse('bad_pay_mode', 'Choose “ask me each time” or “automatic”.')
    out[k] = v
  }
  if (!partial) for (const k of required) if (out[k] === undefined) throw refuse('bad_secret', 'The field "' + k + '" is required.', k)
  return out
}
function checkNote (note) {
  if (!isText(note) || note.length > MAX_NOTE) throw refuse('bad_note', 'The note must be text of at most ' + MAX_NOTE + ' characters.')
  return note
}
function checkSeed (seed) {
  if (!isText(seed) || seed.length > 500) throw refuse('bad_totp', 'The 2FA key is not valid.')
  const t = seed.trim()
  if (t === '') return ''
  if (/^otpauth:\/\/totp\//i.test(t)) return t
  if (!/^[A-Za-z2-7\s-]{8,200}=*$/.test(t)) throw refuse('bad_totp', 'The 2FA key is not valid: it is letters and digits from the authenticator setup (or an otpauth:// link).')
  return t
}

/** « Allowed for » as the page sent it, checked (vault-access.mjs); undefined when the page said nothing. */
function checkAccess (raw) {
  if (raw === undefined) return undefined
  try { return normalizeAccess(raw) } catch (e) { throw refuse(e instanceof AccessError ? e.code : 'bad_access', e.message) }
}

/**
 * What « Allowed for » can name: the AI Agent Teams of this computer (`<DSH home>/kybers/<id>/kyber.yml`, their name from the editor's sidecar) and DSH's workspaces
 * (`<DSH home>/storages/workspace.json`). Names and ids only. Never throws: what cannot be read is left out.
 */
export function readScopes (home) {
  const teams = []
  let ui = {}
  try { const j = JSON.parse(readFileSync(join(home, 'kybers', '.kyber-ui.json'), 'utf8')); if (j !== null && typeof j === 'object') ui = j } catch (e) { /* no names */ }
  try {
    for (const d of readdirSync(join(home, 'kybers'), { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.') || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(d.name)) continue
      let name = d.name
      if (typeof ui[d.name]?.name === 'string' && ui[d.name].name.trim() !== '') name = ui[d.name].name.trim().slice(0, 80)
      try { readFileSync(join(home, 'kybers', d.name, 'kyber.yml')) } catch (e) { continue } // a folder with no definition is not a team
      teams.push({ id: d.name, name })
    }
  } catch (e) { /* no teams */ }
  const workspaces = []
  try {
    const j = JSON.parse(readFileSync(join(home, 'storages', 'workspace.json'), 'utf8'))
    const table = j?.tables?.workspaces
    if (table !== null && typeof table === 'object') {
      for (const [id, w] of Object.entries(table)) {
        if (!/^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,119}$/.test(id)) continue
        workspaces.push({ id, name: typeof w?.title === 'string' && w.title.trim() !== '' ? w.title.trim().slice(0, 80) : id })
      }
    }
  } catch (e) { /* no workspaces */ }
  const byName = (a, b) => a.name.localeCompare(b.name)
  return { teams: teams.sort(byName).slice(0, 200), workspaces: workspaces.sort(byName).slice(0, 200) }
}

const SEAM_GONE = () => { const e = new Error('The vault is not running.'); e.code = 'hands_unavailable'; return e }

const CHAT = /^session-[0-9a-zA-Z-]{8,60}$/
/** The title a person reads for a chat, from the index the engine keeps of it; '' when it is gone or has none. */
export function chatTitleOf (home, id) {
  try {
    const f = join(home, 'storages', 'session_projcache', 'sessions', id + '.json')
    if (!CHAT.test(id) || statSync(f).size > 8 * 1024 * 1024) return ''
    const t = JSON.parse(readFileSync(f, 'utf8'))?.record?.rows?.title?.val
    return typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  } catch (e) { return '' }
}
/** The uses of a taught app with the title of each chat instead of its id: `by` is « chat » when there is no title to show. Read when the sheet asks, so a renamed chat has its new name. */
const named = (home, uses) => {
  const seen = new Map()
  const of = (id) => { if (!seen.has(id)) seen.set(id, chatTitleOf(home, id)); return seen.get(id) }
  return (Array.isArray(uses) ? uses : []).map((u) => (typeof u.by === 'string' && u.by.startsWith('session-') ? { ...u, by: 'chat', chat: of(u.by) } : u))
}

/**
 * `seam`: the object index.js publishes (`keySource()`, `hands()`). Returns `{ path: { methods, handle(req, res) } }`; nothing here starts Hands.
 * `guard` is `writeGuard` unless a test passes another; `now` is for the status only.
 */
// On a cloud computer (vault lot 2) the person's secrets are never stored: its vault tools ask the owner's own computer (relay-host.mjs). Only these routes answer there,
// so the page can say what the vault is and nothing is saved, revealed or imported on the machine.
export const CLOUD_COMPUTER_ROUTES = ['/kybernos-vault/status', '/kybernos-vault/list', '/kybernos-vault/scopes', '/kybernos-vault/activity']
export function createVaultRoutes ({ seam, guard = writeGuard, home = process.env.DSH_HOME || join(homedir(), '.dsh'), relay = null, cloudComputer = false, feeds = null, scheduler = () => globalThis[Symbol.for('kybernos.vaultAutomation')] } = {}) {
  const hands = async () => {
    if (seam === undefined || seam === null || typeof seam.hands !== 'function') throw SEAM_GONE()
    try { return await seam.hands() } catch (e) { const err = new Error('The vault could not be started.'); err.code = e?.code === 'hands_gone' ? 'hands_gone' : 'hands_unavailable'; throw err }
  }
  /** One call to Hands, never repeated. */
  const call = async (op, params) => (await hands()).call(op, params)

  const keySource = () => { try { return String(seam.keySource()) } catch (e) { return 'file' } }

  /** Run `work(body)` behind every fence and turn what it throws into an answer. `secrets` of the body are scrubbed from any message. */
  const route = (methods, { body: wantsBody = false, limit = BODY_LIMIT } = {}, work) => ({
    methods,
    async handle (req, res) {
      let body = null
      try {
        const method = String(req.method ?? 'GET').toUpperCase()
        if (!methods.includes(method)) throw refuse('method_not_allowed', 'This route does not answer ' + method + '.')
        const refusal = guard(req)
        if (refusal !== null) { send(res, refusal.status, { ok: false, error: refusal.error === 'refused_on_phone' ? 'refused_on_phone' : (refusal.status === 401 ? 'sign_in_required' : 'refused'), message: refusal.error === 'refused_on_phone' ? 'This is only done on the computer, not through the phone.' : 'This request is not allowed.' }); return }
        if (wantsBody && method === 'POST') {
          if (!String(req.headers?.['content-type'] ?? '').toLowerCase().startsWith('application/json')) throw refuse('json_required', 'The request must be JSON.')
          const text = await readBody(req, limit)
          try { body = text.trim() === '' ? {} : JSON.parse(text) } catch (e) { throw refuse('bad_request', 'The request is not valid JSON.') }
          if (!isPlain(body)) throw refuse('bad_request', 'The request must be a JSON object.')
        }
        const url = new URL(req.url ?? '/', 'http://localhost')
        const out = await work({ body, query: url.searchParams, req })
        send(res, 200, { ok: true, ...out })
      } catch (e) {
        const code = typeof e?.code === 'string' ? e.code : 'error'
        const known = e instanceof Refusal || code in HTTP
        const message = known ? scrub(e.message, valuesOf(body)) : 'The vault could not do this. Nothing was repeated.'
        send(res, HTTP[code] ?? 500, { ok: false, error: known ? code : 'error', message, ...(FIELD_OF[code] !== undefined || e?.field !== undefined ? { field: e.field ?? FIELD_OF[code] } : {}) })
      }
    }
  })

  const summary = (row) => pick(row, row?.kind === 's3' ? [...SUMMARY_KEYS, 'bucket'] : SUMMARY_KEYS)
  /** The kind of an item, from Hands (the page does not get to say). */
  const kindOf = async (id) => {
    const rows = await call('list', {})
    const row = (Array.isArray(rows) ? rows : []).find((r) => r?.id === id)
    if (row === undefined) throw refuse('not_found', 'No such item.')
    return row
  }
  /** What the page is told after a save: the summary, and a warning when the store this host talks to does not keep what was sent (an older store keeps one site and no note). */
  const warnings = (row, { origins, note }) => {
    const out = []
    const newModel = Array.isArray(row?.origins)
    if (!newModel && origins !== undefined && origins.length > 1) out.push('origins_not_saved')
    if (!newModel && isText(note) && note !== '') out.push('note_not_saved')
    return out
  }

  const routes = {}

  routes['/kybernos-vault/status'] = route(['GET'], {}, async ({ req }) => {
    if (cloudComputer === true) return { available: false, cloudComputer: true, readOnly: true, locked: false, unlockable: false, open: false, entries: null }
    // Inform the UI before it offers any write. The request guard still enforces this on every POST.
    const base = { keySource: keySource(), ...(req.headers?.['x-kybernos-tunnel'] !== undefined ? { readOnly: true } : {}) }
    try {
      const s = await call('status', {})
      return { ...base, available: true, locked: s?.locked === true, unlockable: s?.unlockable === true, entries: Number.isInteger(s?.entries) ? s.entries : null, open: s?.open === true }
    } catch (e) {
      return { ...base, available: false, locked: false, unlockable: false, entries: null, open: false, error: typeof e?.code === 'string' ? e.code : 'hands_unavailable', message: scrub(e?.message, []) }
    }
  })

  routes['/kybernos-vault/list'] = route(['GET'], {}, async () => {
    const rows = await call('list', {})
    return { entries: (Array.isArray(rows) ? rows : []).map(summary) }
  })

  routes['/kybernos-vault/scopes'] = route(['GET'], {}, async () => readScopes(home))

  routes['/kybernos-vault/notices'] = route(['GET', 'POST'], { body: true }, async ({ req, body, query }) => {
    if (req.method === 'GET') return call('notices', { op: 'view', history: query.get('history') === '1' })
    if (body.op === 'confirm' && body.confirm === true) return call('notices', { op: 'confirm' })
    if (body.op === 'dismiss') return call('notices', { op: 'dismiss', id: checkId(body.id) })
    throw refuse('bad_request', 'Unknown reminder.')
  })

  const catalog = async () => {
    try {
      const tasks = await scheduler()?.list()
      if (!Array.isArray(tasks)) return null
      const ids = new Set(), clean = []
      for (const t of tasks) {
        if (!validTask(t) || typeof t.name !== 'string' || ids.has(t.id)) return null
        ids.add(t.id); clean.push({ id: t.id, name: t.name.slice(0, 100), workspace: t.workspace, revision: t.revision })
      }
      return clean
    } catch { return null }
  }
  routes['/kybernos-vault/automation-access'] = route(['GET', 'POST'], { body: true }, async ({ req, body, query }) => {
    if (req.headers?.['x-kybernos-tunnel'] !== undefined) throw refuse('refused', 'Use the owner’s computer.')
    if (req.method === 'GET') {
      const entryId = query.has('entry') ? checkId(query.get('entry')) : undefined
      const taskId = query.get('task') || undefined
      if (!!entryId === !!taskId) throw refuse('bad_request', 'Choose one item or one automation.')
      const tasks = await catalog()
      const entry = entryId && await kindOf(entryId)
      const { grants } = await call('automationView', { entryId, taskId, tasks: (tasks || []).filter(t => !taskId || t.id === taskId) })
      if (taskId) return { grants, available: tasks !== null }
      return { grants, available: tasks !== null, action: INVENTORY.action, origin: INVENTORY.origin,
        tasks: (tasks || []).filter(t => eligible(entry, t) && !grants.some(g => g.taskId === t.id)) }
    }
    const entryId = checkId(body.entryId), taskId = body.taskId
    if (body.op === 'revoke') return call('changeAutomation', { op: 'revoke', id: checkId(body.id), entryId, taskId })
    if (body.op !== 'allow' || body.confirm !== true || body.action !== INVENTORY.action || body.origin !== INVENTORY.origin || ![7, 30, 90].includes(body.days)) throw refuse('bad_access', 'Confirm the exact inventory read.')
    const task = (await catalog())?.find(t => t.id === taskId)
    if (!task || task.revision !== body.revision || task.workspace !== body.workspace) throw refuse('changed', 'The automation changed. Review it again.')
    return call('changeAutomation', { op: 'allow', entryId, taskId, task, action: body.action, origin: body.origin, days: body.days, updatedAt: body.updatedAt, confirm: true })
  })

  function accessPatch (row, access, body) {
    const prior = row.access ?? ['chats']
    if (['card', 'secret'].includes(row.kind) && access.some(g => g.startsWith('team:') && !prior.includes(g))) throw refuse('bad_access', 'Cards and local secrets cannot be shared with a new team.')
    const widening = prior.some(g => g.startsWith('workspace:')) && !access.some(g => g.startsWith('workspace:'))
    if (widening && (body.allWorkspaces !== true || body.updatedAt !== row.updatedAt)) throw refuse('confirm_required', 'Confirm access in all workspaces on the current item.', 'access')
    if (body.updatedAt !== undefined && body.updatedAt !== row.updatedAt) throw refuse('changed', 'This item changed. Reload it first.')
    return { access, expectedAccess: prior, allWorkspaces: widening }
  }

  routes['/kybernos-vault/activity'] = route(['GET'], {}, async ({ query }) => {
    const limit = Math.min(Math.max(parseInt(query.get('limit') ?? '100', 10) || 100, 1), 500)
    const rows = await call('activity', { limit })
    return { activity: (Array.isArray(rows) ? rows : []).map((r) => { const o = pick(r, ACTIVITY_KEYS); for (const k of ['purpose', 'task', 'reason', 'by']) if (isText(o[k])) o[k] = o[k].slice(0, 120); return o }) }
  })

  routes['/kybernos-vault/add'] = route(['POST'], { body: true }, async ({ body }) => {
    if (!KINDS.includes(body.kind)) throw refuse('bad_kind', 'Choose a login, an API key, an S3 pair, a secret or a card.')
    const kind = body.kind
    const name = checkName(body.name)
    const origins = kind === 'login' || kind === 'apikey' ? checkOrigins(body.origins ?? [], kind) : []
    if (kind !== 'login' && kind !== 'apikey' && body.origins !== undefined && Array.isArray(body.origins) && body.origins.some((o) => isText(o) && o.trim() !== '')) throw refuse('bad_origins', 'Only a login or an API key has a website.')
    const secret = checkSecret(kind, body.secret, { partial: false })
    const note = body.note === undefined || body.note === '' ? undefined : checkNote(body.note)
    const seed = body.totp === undefined ? '' : checkSeed(body.totp)
    if (seed !== '' && kind !== 'login') throw refuse('bad_totp', 'Only a login has a 2FA key.')
    if (seed !== '') secret.authenticator = seed
    const access = checkAccess(body.access)
    if (access) accessPatch({ kind }, access, body)
    const row = await call('add', { kind, name, origin: origins[0] ?? null, origins, ...(access !== undefined ? { access } : {}), secret, ...(note !== undefined ? { note } : {}), ...(seed !== '' ? { totp: seed } : {}) })
    return { entry: summary(row), warnings: warnings(row, { origins, note }) }
  })

  routes['/kybernos-vault/update'] = route(['POST'], { body: true }, async ({ body }) => {
    const id = checkId(body.id)
    const row = await kindOf(id)
    const kind = row.kind
    const params = { id }
    if (body.name !== undefined) params.name = checkName(body.name)
    const access = checkAccess(body.access)
    if (access !== undefined) Object.assign(params, accessPatch(row, access, body))
    else if (body.updatedAt !== undefined && body.updatedAt !== row.updatedAt) throw refuse('changed', 'This item changed. Reload it first.')
    let origins
    if (body.origins !== undefined) {
      if (kind !== 'login' && kind !== 'apikey') throw refuse('bad_origins', 'Only a login or an API key has a website.')
      origins = checkOrigins(body.origins, kind)
      params.origin = origins[0] ?? null
      params.origins = origins
    }
    const note = body.note === undefined ? undefined : (body.note === '' ? '' : checkNote(body.note))
    if (note !== undefined) params.note = note
    const seed = body.totp === undefined ? undefined : checkSeed(body.totp)
    if (seed !== undefined && kind !== 'login') throw refuse('bad_totp', 'Only a login has a 2FA key.')
    const partial = body.secret === undefined ? {} : checkSecret(kind, body.secret, { partial: kind !== 's3' })
    const touchesSecret = Object.keys(partial).length > 0 || (seed !== undefined && seed !== '')
    if (touchesSecret && kind === 's3') {
      params.secret = partial // Already checked as a complete replacement. Never read credentials back into the host.
    } else if (touchesSecret && kind === 'card') {
      params.secret = partial // the store patches a card field by field: the number does not have to travel to change the holder, the code or the payment mode
    } else if (touchesSecret) {
      // A change of one field needs the others: the store replaces the whole secret. They are read here, for this request only, and sent straight back.
      const keys = SECRET_KEYS[kind]
      let current = {}
      if (keys.some((k) => partial[k] === undefined)) {
        const revealed = (await call('reveal', { id, reason: 'owner:edit' }))?.secret
        if (!isPlain(revealed)) throw refuse('cannot_be_opened', 'This item cannot be opened with the current key.')
        current = revealed
      }
      const merged = {}
      for (const k of keys) merged[k] = partial[k] ?? current[k]
      if (kind === 'login') {
        const kept = isText(current.totp) && current.totp !== '' ? current.totp : (isText(current.authenticator) ? current.authenticator : '')
        const next = seed === undefined ? kept : seed
        if (next !== '') merged.authenticator = next
      }
      params.secret = merged
    }
    if (seed !== undefined) params.totp = seed
    if (Object.keys(params).length === 1) throw refuse('bad_request', 'Nothing to change.')
    if (body.updatedAt !== undefined) params.expectedUpdatedAt = body.updatedAt
    const updated = await call('update', params)
    return { entry: summary(updated), warnings: warnings(updated, { origins, note }) }
  })

  // One switch of the « Coffre » page of a team (`team:<id>`) or a workspace (`workspace:<id>`): the same « Allowed for » list as Settings › Vault, changed by one grant.
  // A card is for the owner's own chat (vault-tools.mjs), so it is not opened to a team here.
  routes['/kybernos-vault/grant'] = route(['POST'], { body: true }, async ({ body }) => {
    const id = checkId(body.id)
    const row = await kindOf(id)
    if (row.kind === 's3') throw refuse('bad_access', 'An S3 pair cannot be shared.')
    if (body.on === true && row.kind === 'card' && typeof body.grant === 'string' && body.grant.startsWith('team:')) throw refuse('bad_access', 'A card is used in your own chat only, not by a team.')
    let access
    try { access = switchGrant(row.access, body.grant, body.on === true) } catch (e) { throw refuse(e instanceof AccessError ? e.code : 'bad_access', e.message) }
    const updated = await call('update', { id, ...accessPatch(row, access, body), expectedUpdatedAt: body.updatedAt })
    return { entry: summary(updated) }
  })

  // Listing and stopping a live card never polls its provider, even if a cached read has expired.
  routes['/kybernos-vault/feeds'] = route(['GET', 'POST'], { body: true }, async ({ req, body }) => {
    if (req.headers?.['x-kybernos-tunnel'] !== undefined) throw refuse('refused', 'Use the owner’s computer.')
    if (!feeds?.management) return { available: false, feeds: [] }
    const status = await call('status', {})
    if (status?.locked !== false) throw refuse('locked', 'Unlock the vault first.')
    if (req.method === 'POST') {
      if (body.op !== 'stop' || body.confirm !== true || !isText(body.stopId) || !/^[a-f0-9]{32}$/.test(body.stopId)) throw refuse('bad_request', 'Choose one live card.')
      return { stopped: feeds.stopOne(body.stopId) }
    }
    const titles = new Map()
    return { available: true, feeds: feeds.management().map(({ stopId, label, chat, every, entryId, expiresAt }) => {
      if (!titles.has(chat)) titles.set(chat, chatTitleOf(home, chat))
      return { stopId, label, every, entryId, expiresAt, title: titles.get(chat) }
    }) }
  })
  // A live card reads its feed (Adaptive UI 1.2). Numbers and times only; the grant id is the whole subject, and an unknown or ended one says so.
  routes['/kybernos-vault/feed'] = route(['GET'], {}, async ({ query }) => {
    if (feeds === null) throw refuse('not_available', 'Live feeds are not available here.')
    return { feed: await feeds.read(String(query.get('id') ?? '')) }
  })
  // The vault relay (vault lot 2): what the person's cloud computers ask of this vault, for the card above the message box (relay-host.mjs). The list hands the card a
  // one-time value per request that « Allow » must carry back, so the read is behind the same session as the write; a phone can read, never answer (writeGuard).
  routes['/kybernos-vault/relay'] = route(['GET'], {}, async () => ({ requests: relay === null ? [] : relay.list() }))
  routes['/kybernos-vault/relay/decide'] = route(['POST'], { body: true }, async ({ body }) => {
    if (relay === null) throw refuse('not_found', 'Nothing waits.')
    if (!isText(body.id) || !/^[0-9a-f-]{36}$/.test(body.id)) throw refuse('bad_request', 'Name the request.')
    if (body.decision !== 'allowed' && body.decision !== 'denied') throw refuse('bad_request', 'Allow or deny.')
    const r = await relay.decide({ id: body.id, decision: body.decision, nonce: isText(body.nonce) ? body.nonce : undefined })
    if (r.ok !== true) throw refuse(r.error === 'late' ? 'late' : r.error === 'refused' ? 'refused' : 'relay_failed', r.error === 'late' ? 'This request is not waiting any more.' : r.error === 'refused' ? 'Answer from the card.' : 'The call could not be made.')
    return { state: r.state }
  })

  routes['/kybernos-vault/remove'] =route(['POST'], { body: true }, async ({ body }) => {
    const id = checkId(body.id)
    if (body.updatedAt !== undefined && body.updatedAt !== (await kindOf(id)).updatedAt) throw refuse('changed', 'This item changed. Reload it first.')
    await call('remove', { id, expectedUpdatedAt: body.updatedAt })
    return {}
  })

  routes['/kybernos-vault/reveal'] = route(['POST'], { body: true }, async ({ body }) => {
    const id = checkId(body.id)
    if (!isText(body.field) || !REVEALABLE.has(body.field)) throw refuse('not_revealable', 'This field is not shown here.', 'field')
    if (CONFIRMED.has(body.field) && body.confirm !== true) throw refuse('confirm_required', 'Confirm it is you first.', 'field')
    const purpose = body.purpose === 'copy' ? 'copy' : (body.purpose === 'view' ? 'view' : 'show')
    const secret = (await call('reveal', { id, reason: 'owner:' + purpose + ':' + body.field }))?.secret
    const value = isPlain(secret) ? secret[body.field] : undefined
    if (!isText(value)) {
      if (body.field === 'note') return { field: 'note', value: '' }
      throw refuse('not_found', 'This item has no such field.', 'field')
    }
    return { field: body.field, value }
  })

  routes['/kybernos-vault/totp'] = route(['POST'], { body: true }, async ({ body }) => {
    const id = checkId(body.id)
    if (body.confirm !== true) throw refuse('confirm_required', 'Confirm it is you first.')
    const r = await call('totp', { id })
    if (!isPlain(r) || !isText(r.code) || !/^\d{6,8}$/.test(r.code) || !Number.isInteger(r.expiresIn) || r.expiresIn < 0 || r.expiresIn > 3600) throw refuse('bad_totp', 'The vault gave no valid code.')
    return { code: r.code, expiresIn: r.expiresIn }
  })

  routes['/kybernos-vault/import'] = route(['POST'], { body: true, limit: IMPORT_LIMIT + 4096 }, async ({ body }) => {
    if (!isText(body.text) || body.text.trim() === '') throw refuse('bad_csv', 'The file is empty.')
    if (body.text.length > IMPORT_LIMIT) throw refuse('too_large', 'This file is too large to import in one go (about 900 KB at most).')
    if (body.format !== undefined && !FORMATS.includes(body.format)) throw refuse('bad_format', 'Choose Chrome, 1Password or Bitwarden, or let the vault detect it.')
    const dryRun = body.dryRun !== false // a dry run unless the page says it is for real
    const r = await call('importCsv', { text: body.text, ...(body.format !== undefined ? { format: body.format } : {}), dryRun })
    const items = (Array.isArray(r?.items) ? r.items : []).slice(0, 5000).map((it) => ({
      kind: KINDS.includes(it?.kind) ? it.kind : 'login', name: scrub(it?.name, []).slice(0, MAX_NAME), origins: (Array.isArray(it?.origins) ? it.origins : []).filter(isText).slice(0, 3).map((o) => o.slice(0, 300)), user: isText(it?.user) ? it.user.slice(0, 120) : ''
    }))
    const skipped = (Array.isArray(r?.skipped) ? r.skipped : []).slice(0, 500).map((s) => ({ line: Number.isInteger(s?.line) ? s.line : null, why: scrub(s?.why, []) }))
    return { dryRun, format: isText(r?.format) ? r.format : null, items, skipped, added: Number.isInteger(r?.added) ? r.added : 0 }
  })

  routes['/kybernos-vault/icon'] = route(['POST'], { body: true }, async ({ body }) => {
    const r = await call('icon', { id: checkId(body.id) })
    return { found: r?.found === true }
  })

  routes['/kybernos-vault/iconget'] = route(['GET'], {}, async ({ query }) => {
    let origin
    try { origin = normalizeOrigin(query.get('origin') ?? '') } catch (e) { throw refuse('bad_origin', 'The website address is not valid.') }
    const r = await call('iconGet', { origin })
    const uri = r?.dataUri
    const ok = isText(uri) && uri.length <= 24_000 && /^data:image\/(png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/.test(uri)
    return { dataUri: ok ? uri : null }
  })

  routes['/kybernos-vault/unlock'] = route(['POST'], { body: true }, async ({ body }) => {
    if (!isText(body.passphrase) || body.passphrase.length < 10 || body.passphrase.length > 1024) throw refuse('bad_passphrase', 'The passphrase must be at least 10 characters.', 'passphrase')
    await call('unlock', { passphrase: body.passphrase })
    return { locked: false }
  })

  // « I have my recovery kit »: the kit is the key itself; Hands checks it against this vault before it writes anything.
  routes['/kybernos-vault/recover'] = route(['POST'], { body: true }, async ({ body }) => {
    const kit = isText(body.kit) ? body.kit.replace(/\s+/g, '').toUpperCase() : ''
    if (!/^KBV1-[A-Z2-7-]{20,120}$/.test(kit)) throw refuse('bad_kit', 'This is not a recovery kit: it starts with KBV1-.')
    const r = await call('recover', { kit })
    return { locked: false, entries: Number.isInteger(r?.entries) ? r.entries : null }
  })

  routes['/kybernos-vault/lock'] = route(['POST'], { body: true }, async () => {
    await call('lock', {})
    return { locked: true }
  })

  routes['/kybernos-vault/kit'] = route(['POST'], { body: true }, async ({ body }) => {
    if (body.confirm !== true) throw refuse('confirm_required', 'Confirm it is you first.')
    const r = await call('kit', {})
    if (!isText(r?.kit) || !/^KBV1-[A-Z2-7-]{20,120}$/.test(r.kit)) throw refuse('bad_request', 'The vault gave no recovery kit.')
    return { kit: r.kit }
  })

  // ── the dedicated browser (lot 4): the page shows its state, switches the assistant's use of it on and off, signs the owner in by hand, and forgets its sessions ──────────────────────
  // `seam.browser` is host-browser.mjs. Nothing here starts the browser by itself except « connect » and « owner-open », which the owner presses.
  const browser = () => {
    if (seam === undefined || seam === null || seam.browser === undefined || seam.browser === null) throw SEAM_GONE()
    return seam.browser
  }
  const asked = async (work) => { try { return await work() } catch (e) { if (e instanceof Refusal) throw e; const err = new Error(String(e?.message ?? 'The browser could not do this.').slice(0, 300)); err.code = typeof e?.code === 'string' ? e.code : 'hands_unavailable'; throw err } }

  routes['/kybernos-vault/browser/status'] = route(['GET'], {}, async () => {
    const st = await browser().status()
    const b = isPlain(st.browser) ? st.browser : {}
    const u = isPlain(st.browserUse) ? st.browserUse : {}
    return {
      browser: {
        state: isText(b.state) ? b.state : 'unavailable', headed: b.headed === true, chromeFound: b.chrome?.found === true, ownerWindow: b.ownerWindow === true,
        modelHeld: b.relay?.held === true, restarts: Number.isInteger(b.restarts) ? b.restarts : 0, profile: b.profile === true, ...(isText(b.reason) ? { reason: b.reason.slice(0, 200) } : {})
      },
      browserUse: { installed: u.installed === true, mounted: u.mounted === true, on: u.attached === true && u.disabled === false, error: isText(u.error) ? u.error : undefined }
    }
  })

  routes['/kybernos-vault/browser/connect'] = route(['POST'], { body: true }, async () => {
    const r = await asked(() => browser().connect())
    return { browserUse: r.browserUse, ...(isText(r.message) ? { note: r.message.slice(0, 300) } : {}) }
  })

  routes['/kybernos-vault/browser/disconnect'] = route(['POST'], { body: true }, async () => {
    const r = await asked(() => browser().disconnect())
    if (r.ok !== true) throw refuse('bad_request', isText(r.message) ? r.message : 'Browser Use could not be switched off.')
    return { browserUse: 'off' }
  })

  routes['/kybernos-vault/browser/forget'] = route(['POST'], { body: true }, async ({ body }) => {
    if (body.confirm !== true) throw refuse('confirm_required', 'Confirm it is you first.')
    await asked(() => browser().forget())
    return { forgotten: true }
  })

  routes['/kybernos-vault/browser/hide'] = route(['POST'], { body: true }, async () => {
    await asked(() => browser().hide())
    return { hidden: true }
  })

  routes['/kybernos-vault/browser/owner-open'] = route(['POST'], { body: true }, async ({ body }) => {
    const o = originOfUrl(body.url)
    if (o.ok !== true) throw refuse('bad_url', o.reason.en, 'url')
    const r = await asked(() => browser().ownerOpen({ url: o.url, reason: 'the owner signs in by hand' }))
    return { opened: r?.opened === true, origin: isText(r?.origin) ? r.origin : o.origin }
  })

  routes['/kybernos-vault/browser/owner-save'] = route(['POST'], { body: true }, async ({ body }) => {
    const name = checkName(body.name)
    const r = await asked(() => browser().ownerSave({ name }))
    if (r?.saved !== true) return { saved: false, duplicate: r?.duplicate === true }
    return { saved: true, entry: pick(r.entry ?? {}, ['id', 'name', 'origins']) }
  })

  routes['/kybernos-vault/browser/owner-done'] = route(['POST'], { body: true }, async () => {
    await asked(() => browser().ownerDone())
    return { done: true }
  })

  // ── the live view (hands-ops-view.mjs): the dedicated browser in the right pane. The page asks for one picture after the other and sends the person's mouse and keyboard back. The first call
  // that starts anything is « open », a write: the person asked for that page.
  const VIEW_ID = /^v\d+-[a-z0-9]{1,8}$/
  const checkView = (id) => { if (!isText(id) || !VIEW_ID.test(id)) throw refuse('bad_request', 'The page is missing.', 'id'); return id }
  const view = (name, params) => asked(() => browser().view(name, params))

  routes['/kybernos-vault/browser/view/list'] = route(['GET'], {}, async () => {
    const r = await view('list', {})
    return { state: r.state, pages: r.pages }
  })

  routes['/kybernos-vault/browser/view/open'] = route(['POST'], { body: true }, async ({ body }) => {
    if (body.targetId !== undefined && !(isText(body.targetId) && /^[A-Za-z0-9-]{8,64}$/.test(body.targetId))) throw refuse('bad_request', 'The page is missing.', 'targetId')
    return view('open', pick(body, ['url', 'targetId', 'width', 'height', 'scale']))
  })

  routes['/kybernos-vault/browser/view/frame'] = route(['GET'], {}, async ({ query }) => view('frame', { id: checkView(query.get('id')), after: Number(query.get('after') ?? 0), waitMs: Number(query.get('wait') ?? 0) }))

  routes['/kybernos-vault/browser/view/act'] = route(['POST'], { body: true, limit: VIEW_LIMIT }, async ({ body }) => view('act', { id: checkView(body.id), acts: body.acts }))

  routes['/kybernos-vault/browser/view/close'] = route(['POST'], { body: true }, async ({ body }) => view('close', { id: checkView(body.id) }))

  // ── the learned apps (hands-ops-learn.mjs): a gesture shown in the live view, read again, tried, kept. Everything here is the person's: the assistant has its own tools (learned-tools.mjs).
  // `run` is a try from the app's sheet: a reading is done, a change of data only goes as far as the moment before it is sent.
  const learn = (name, op, keys, { timeoutMs = 30_000, after = null, methods = ['POST'], more = {}, shape = (r) => r } = {}) => {
    routes['/kybernos-vault/learn/' + name] = route(methods, { body: methods[0] === 'POST', limit: 64 * 1024 }, async ({ body, query }) => {
      const params = { ...pick(body ?? Object.fromEntries(query), keys), ...more }
      const r = await asked(async () => (await hands()).call(op, params, { timeoutMs }))
      if (after !== null) learnedChanged(after)
      return shape(r)
    })
  }
  learn('state', 'learnState', [], { methods: ['GET'] })
  learn('apps', 'learnedList', [], { methods: ['GET'] })
  learn('uses', 'learnedUses', ['app'], { methods: ['GET'], shape: (r) => ({ ...r, uses: named(home, r.uses) }) })
  learn('look', 'learnLook', ['url'], { timeoutMs: 90_000 })
  learn('start', 'learnStart', ['url', 'right', 'name', 'goal', 'width', 'height', 'scale', 'appId', 'actionId'], { timeoutMs: 60_000, after: { lesson: true } })
  learn('record', 'learnRecord', ['on', 'goal'])
  learn('held', 'learnHeld', ['keep'])
  learn('fill', 'learnFill', ['entryId'], { timeoutMs: 90_000 })
  learn('done', 'learnDone', [])
  learn('pick', 'learnPick', ['index'])
  learn('edit', 'learnEdit', ['name', 'description', 'fields', 'columns'])
  learn('try', 'learnTry', ['values'], { timeoutMs: 75_000 })
  learn('keep', 'learnKeep', [], { after: {} })
  learn('stop', 'learnStop', [], { after: { lesson: false } })
  learn('set', 'learnedSet', ['app', 'action', 'name', 'on', 'access', 'unattended', 'limits', 'restore'], { after: {} })
  learn('remove', 'learnedRemove', ['app', 'action'], { after: {} })
  learn('run', 'learnedRun', ['app', 'action', 'args'], { timeoutMs: 75_000, more: { by: 'try', trial: true } })
  learn('repair', 'learnedRepair', ['app', 'action'], { timeoutMs: 75_000 })

  // ── payments (lot 5): the payment panel beside the chat ─────────────────────────────────────────────────────────────────────────────────────
  // The panel lists the requests that wait for the OWNER (summaries and their words: never the card number, the expiry or a code), approves one (with the code the owner typed, when none is saved)
  // or cancels it. Approving is a write: the signed session of this browser, a strict same-origin request, and never through the phone link: a payment is approved on this computer.
  // The code travels in this one request body to Hands and is kept in Hands' memory until the payment is made or the request ends; it is in no answer.
  const REQUEST_ID = /^pay-[0-9a-f]{24}$/
  const checkRequest = (id) => { if (!isText(id) || !REQUEST_ID.test(id)) throw refuse('bad_request', 'The payment request is missing.', 'requestId'); return id }

  // Home is a link to the single approval surface, never a second approval panel.
  routes['/kybernos-vault/pay/links'] = route(['GET'], {}, async ({ req }) => {
    if (req.headers?.['x-kybernos-tunnel'] !== undefined) return { links: [] }
    const pending = await call('payPending', { chat: '' })
    return { links: pending.filter(r => typeof r.chat === 'string' && r.chat && r.expiresAt > Date.now()).slice(0, 10)
      .map(r => ({ chat: r.chat, requestId: r.requestId, expiresAt: r.expiresAt, shop: r.shop?.origin, itemId: r.card?.id,
        title: chatTitleOf(home, r.chat), ...(Number.isFinite(r.amount?.value) && /^[A-Z]{3}$/.test(r.amount.currency) ? { amount: { value: r.amount.value, currency: r.amount.currency } } : {}) })) }
  })

  routes['/kybernos-vault/pay/pending'] = route(['GET'], {}, async ({ query }) => {
    const chat = (query.get('session') ?? '').slice(0, 200)
    const rows = await call('payPending', { chat })
    return {
      requests: (Array.isArray(rows) ? rows : []).slice(0, 10).map((r) => ({
        requestId: r.requestId, expiresAt: r.expiresAt, needsCvv: r.needsCvv === true, amount: r.amount, shop: r.shop?.origin, card: { name: r.card?.name, last4: r.card?.last4, brand: r.card?.brand }, view: paymentCard(r)
      }))
    }
  })

  routes['/kybernos-vault/pay/approve'] = route(['POST'], { body: true }, async ({ body }) => {
    const requestId = checkRequest(body.requestId)
    const params = { requestId }
    if (body.cvv !== undefined && body.cvv !== '') {
      if (!isText(body.cvv) || !/^\d{3,4}$/.test(body.cvv)) throw refuse('bad_cvv', 'The security code is 3 or 4 digits.')
      params.cvv = body.cvv
    }
    await call('payApprove', params)
    return { approved: true }
  })

  routes['/kybernos-vault/pay/cancel'] = route(['POST'], { body: true }, async ({ body }) => {
    const r = await call('payCancel', { requestId: checkRequest(body.requestId), reason: 'owner' })
    return { cancelled: Number.isInteger(r?.cancelled) ? r.cancelled : 0 }
  })

  if (cloudComputer === true) {
    const closed = route(['GET', 'POST'], {}, async () => { throw refuse('on_cloud_computer', 'This is a cloud computer: your secrets stay in the vault of your own Kybernos. Add them there; this computer asks it for each use.') })
    for (const path of Object.keys(routes)) if (!CLOUD_COMPUTER_ROUTES.includes(path)) routes[path] = closed
  }
  return routes
}

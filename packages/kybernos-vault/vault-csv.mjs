// kybernos-vault — import of a password manager's CSV export (Chrome, 1Password, Bitwarden). Host code: no disk, no network.
//
//   parseCsv(text)                      -> [{ line, cells }]            RFC 4180: quotes, "" escapes, embedded newlines, CRLF/LF/CR, a BOM
//   parseExport(text, { format? })      -> { format, rows, skipped }    rows hold values (they go to the vault); skipped = [{ line, why }]
//   runImport(vault, text, opts)        -> { format, items, skipped, added }   the result of the Hands `importCsv` operation
//
// What is imported: logins only. Skipped, each with its line and a reason: archived items, items that are not logins (cards, notes, identities), items with
// no valid website (an address that is not an https site, an app, a `javascript:` address…), a missing user name or password, and a repeat (in the file or already
// in the vault). A 2FA key is taken when the export carries a valid one. Cells are data: a cell that looks like a formula (`=…`, `+…`, `@…`) is kept as text and
// is never evaluated or altered. The result never holds a password, a note or a 2FA key: only names, websites, user names and counts.
import { loginFingerprint } from './vault-store.mjs'
import { isValidSeed } from './vault-totp.mjs'
import { normalizeOrigin } from './vault-origin.mjs'

export const MAX_CSV_BYTES = 5 * 1024 * 1024
export const MAX_ROWS = 5000
export const FORMATS = ['chrome', '1password', 'bitwarden']

export class CsvError extends Error {
  constructor (message, code = 'bad_csv') { super(message); this.code = code }
}

/** RFC 4180. `line` is the line of the file (1-based) where the record starts. Blank lines are dropped. */
export function parseCsv (input) {
  let text = String(input)
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const rows = []
  let cells = []
  let cell = ''
  let quoted = false // inside a quoted cell
  let afterQuote = false // a quoted cell just closed
  let started = false // the current cell has content or was quoted
  let line = 1
  let rowLine = 1
  const endCell = () => { cells.push(cell); cell = ''; quoted = false; afterQuote = false; started = false }
  const endRow = () => {
    endCell()
    if (!(cells.length === 1 && cells[0] === '')) rows.push({ line: rowLine, cells })
    cells = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else { quoted = false; afterQuote = true }
      } else { if (ch === '\n') line++; cell += ch }
      continue
    }
    if (ch === ',') { endCell(); continue }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRow()
      line++
      rowLine = line
      continue
    }
    if (ch === '"' && !started && !afterQuote) { quoted = true; started = true; continue }
    // A stray quote or text after a closing quote: kept as it is (exports in the wild are not always clean).
    started = true
    cell += ch
  }
  if (quoted) throw new CsvError('A quoted cell that starts on line ' + rowLine + ' is never closed: the file looks cut or damaged.')
  if (started || cell !== '' || cells.length > 0) endRow()
  return rows
}

const norm = (s) => String(s).trim().toLowerCase()
const has = (header, ...names) => names.every((n) => header.includes(n))

/** `chrome`, `1password` or `bitwarden` from the header cells; null when none fits. */
export function detectFormat (headerCells) {
  const h = headerCells.map(norm)
  if (has(h, 'login_uri', 'login_username', 'login_password')) return 'bitwarden'
  if (h.includes('title') && (h.includes('website') || h.includes('url')) && has(h, 'username', 'password')) return '1password'
  if (has(h, 'name', 'url', 'username', 'password')) return 'chrome'
  return null
}

// Per format: which header gives which field, and what makes a row not a login.
const COLUMNS = {
  chrome: { name: ['name'], url: ['url'], user: ['username'], password: ['password'], note: ['note', 'notes'], totp: [] },
  '1password': { name: ['title'], url: ['website', 'url'], user: ['username'], password: ['password'], note: ['notes'], totp: ['otpauth', 'one-time password', 'otp', 'totp'], archived: ['archived'], type: ['type'] },
  bitwarden: { name: ['name'], url: ['login_uri'], user: ['login_username'], password: ['login_password'], note: ['notes'], totp: ['login_totp'], type: ['type'] }
}

const truthy = (v) => /^(true|yes|1|archived|y)$/i.test(String(v ?? '').trim())
const SCHEME_ONLY = /^[a-z][a-z0-9+.-]*:(?!\/\/|\d)/i // `javascript:`, `mailto:`, `data:` … but not `localhost:3000`

/** The websites of a URL cell (Bitwarden can hold several, one per line), as origins. Returns { origins, why } — `why` when there is none. */
function originsFrom (cell, max = 3) {
  const parts = String(cell ?? '').split(/[\r\n]+/).map((x) => x.trim()).filter((x) => x !== '')
  if (parts.length === 0) return { origins: [], why: 'no website' }
  const origins = []
  let why = null
  for (const part of parts) {
    if (SCHEME_ONLY.test(part)) { why = why ?? 'the address is not a website'; continue }
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(part) && !/^https?:\/\//i.test(part)) { why = why ?? 'the address is not a website (an app or another kind of link)'; continue }
    try {
      const o = normalizeOrigin(part)
      if (!origins.includes(o)) origins.push(o)
    } catch (e) { why = why ?? e.message }
  }
  return { origins: origins.slice(0, max), why: origins.length === 0 ? (why ?? 'no valid website') : null }
}

/** Rows of a CSV export to logins ready for the vault, and the skipped ones with their line. Pure. */
export function parseExport (text, { format } = {}) {
  const size = typeof text === 'string' ? Buffer.byteLength(text) : -1
  if (typeof text !== 'string') throw new CsvError('The file is not text.', 'bad_params')
  if (size > MAX_CSV_BYTES) throw new CsvError('This file is too large to import (' + Math.round(MAX_CSV_BYTES / 1048576) + ' MB at most). Split it in two.', 'too_large')
  const records = parseCsv(text)
  if (records.length === 0) throw new CsvError('The file is empty.', 'empty')
  if (records.length - 1 > MAX_ROWS) throw new CsvError('This file has more than ' + MAX_ROWS + ' rows. Split it in two.', 'too_many_rows')
  const header = records[0].cells.map(norm)
  const detected = detectFormat(records[0].cells)
  const chosen = format === undefined || format === null || format === '' ? detected : String(format)
  if (chosen === null) throw new CsvError('This file is not a Chrome, 1Password or Bitwarden export (its first line does not match any of them).', 'unknown_format')
  if (!FORMATS.includes(chosen)) throw new CsvError('Unknown format: ' + chosen + '. Use chrome, 1password or bitwarden.', 'bad_params')
  const cols = COLUMNS[chosen]
  const idx = {}
  for (const [field, names] of Object.entries(cols)) idx[field] = header.findIndex((h) => names.includes(h))
  for (const field of ['url', 'user', 'password']) {
    if (idx[field] < 0) throw new CsvError('The first line has no "' + cols[field][0] + '" column: this is not a ' + chosen + ' export.', 'unknown_format')
  }
  const rows = []
  const skipped = []
  for (const { line, cells } of records.slice(1)) {
    const get = (field) => (idx[field] >= 0 ? String(cells[idx[field]] ?? '') : '')
    if (idx.archived >= 0 && truthy(get('archived'))) { skipped.push({ line, why: 'archived item' }); continue }
    if (idx.type >= 0) {
      const type = get('type').trim().toLowerCase()
      const login = chosen === 'bitwarden' ? type === 'login' : (type === '' || type === 'login' || type === 'password')
      if (!login) { skipped.push({ line, why: 'not a login (' + (type.replace(/[^a-z0-9 _-]/g, '').slice(0, 24) || 'unknown type') + ')' }); continue }
    }
    const site = originsFrom(get('url'))
    if (site.origins.length === 0) { skipped.push({ line, why: site.why }); continue }
    const username = get('user')
    const password = get('password')
    if (username.trim() === '' || password === '') { skipped.push({ line, why: username.trim() === '' ? 'no user name' : 'no password' }); continue }
    const warnings = []
    let totp = get('totp').trim()
    if (totp !== '' && !isValidSeed(totp)) { totp = ''; warnings.push('the 2FA key was not valid and was left out') }
    const name = (get('name').trim() || new URL(site.origins[0]).hostname).slice(0, 80).trim() || 'Imported login'
    rows.push({ line, name, origins: site.origins, username, password, note: get('note'), totp, warnings })
  }
  return { format: chosen, rows, skipped }
}

/** What the result shows of a row: never the password, the note or the 2FA key. */
const publicItem = (r) => {
  const item = { kind: 'login', name: r.name, origins: r.origins, user: r.username, hasTotp: r.totp !== '', hasNote: r.note !== '', line: r.line }
  if (r.warnings.length > 0) item.warnings = r.warnings
  return item
}

/**
 * The whole import against a vault (`openVault`'s result). `dryRun` returns the plan and adds nothing. Rows already in the vault or repeated in the file are
 * skipped; a row the vault itself refuses is skipped with its reason (the vault's messages never hold a value).
 */
export async function runImport (vault, text, { format, dryRun = false } = {}) {
  const parsed = parseExport(text, { format })
  const seen = vault.loginFingerprints()
  const first = new Map()
  const items = []
  const skipped = [...parsed.skipped]
  let added = 0
  for (const r of parsed.rows) {
    const fp = loginFingerprint(r.origins[0], r.username, r.password)
    if (first.has(fp)) { skipped.push({ line: r.line, why: 'same as line ' + first.get(fp) }); continue }
    first.set(fp, r.line)
    if (seen.has(fp)) { skipped.push({ line: r.line, why: 'already in the vault' }); continue }
    if (!dryRun) {
      try {
        await vault.add({ kind: 'login', name: r.name, origins: r.origins, secret: { username: r.username, password: r.password }, note: r.note === '' ? undefined : r.note, totp: r.totp === '' ? undefined : r.totp })
        added += 1
      } catch (e) { skipped.push({ line: r.line, why: String(e.message || 'refused by the vault') }); continue }
    }
    items.push(publicItem(r))
  }
  skipped.sort((a, b) => a.line - b.line)
  return { format: parsed.format, items, skipped, added, dryRun: dryRun === true }
}

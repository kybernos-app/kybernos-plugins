// kybernos-vault — the vault: sealed entries on disk, one file, plus its activity log. Host code, no DSH.
//
//   const vault = await openVault({ dir, keyStore })
//
// Fail closed: the key is checked against the vault's own sealed check (or, for a vault that has entries but no check yet, against
// an entry) BEFORE anything is read or written. A wrong or missing key throws and leaves every byte of the vault as it was.
//
// No method returns a secret by default. `list()` gives summaries (name, origin, a two-character hint, status). The only doors to a
// value are `withSecret` (host code uses it and gets the result of its own function, the value never leaves) and `reveal` (the owner
// asked to see it: re-authentication belongs to the caller, the vault only records it). Both write the activity log, which never
// holds a value. A card's security code is never stored: a `card` entry with a `cvv`/`cvc` field is refused.
//
// The entry model (lot 3). `add({ kind, name, origin?, origins?, secret, note?, totp? })` and `update(id, { name?, origin?, origins?, secret?, note?, totp? })`:
//   - `origins`: a login (1 to 3, required) or an API key (0 to 3) is bound to exact origins; the single `origin` still works and an entry saved before
//     this model is read as one origin. A summary has `origins` and, as before, `origin` (the first one).
//   - `note` (any kind) and `totp` (a login: a base32 seed or an `otpauth://` URI) are sealed INSIDE the secret, so `reveal` returns them and no summary ever
//     does. `secret` itself keeps its strict shape (a `note` inside it is refused). `update` keeps the previous note and seed unless they are given; an empty
//     text removes them. The old `authenticator` field is read as `totp`.
//   - A summary adds `hasTotp` (bool) and, for a card, `brand` (id from vault-brand.mjs or null), `last4`, `expiry` and `holder`: never the number.
//   - `totp(id)` gives the current code and logs a `totp` action; the seed does not leave the vault.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync, openSync, closeSync, fsyncSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { binding, keyMatches, openValue, sealKeyCheck, sealValue } from './vault-crypto.mjs'
import { normalizeOrigin } from './vault-origin.mjs'
import { createMasker } from './vault-mask.mjs'
import { cardBrand } from './vault-brand.mjs'
import { isValidSeed, totp as totpCode } from './vault-totp.mjs'

export class VaultError extends Error {
  constructor (message, code) { super(message); this.code = code }
}

// What each kind holds. Anything else in a secret is refused, so a stray field (a card security code above all) is never sealed.
const SHAPES = {
  login: { required: ['username', 'password'], optional: ['authenticator', 'totp'] },
  apikey: { required: ['value'], optional: [] },
  secret: { required: ['value'], optional: [] },
  card: { required: ['holder', 'number', 'expiry'], optional: [] }
}

function checkSecret (kind, secret) {
  const shape = SHAPES[kind]
  if (shape === undefined) throw new VaultError('Unknown kind: ' + kind, 'bad_kind')
  if (secret === null || typeof secret !== 'object' || Array.isArray(secret)) throw new VaultError('The secret is missing.', 'bad_secret')
  for (const k of Object.keys(secret)) {
    if (/^(cvv|cvc|csc|cid|security_?code)$/i.test(k)) throw new VaultError('A card security code is never saved: it is typed for each payment.', 'cvv_refused')
    if (!shape.required.includes(k) && !shape.optional.includes(k)) throw new VaultError('Unexpected field: ' + k, 'bad_secret')
  }
  for (const k of shape.required) if (typeof secret[k] !== 'string' || secret[k] === '') throw new VaultError('The field "' + k + '" is required.', 'bad_secret')
  for (const k of shape.optional) if (secret[k] !== undefined && typeof secret[k] !== 'string') throw new VaultError('The field "' + k + '" must be text.', 'bad_secret')
  if (kind === 'card') {
    const digits = secret.number.replace(/[\s-]/g, '')
    if (!/^\d{12,19}$/.test(digits) || !luhn(digits)) throw new VaultError('The card number is not valid.', 'bad_card_number')
    if (!/^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/.test(secret.expiry)) throw new VaultError('The expiry date must look like 08/29.', 'bad_card_expiry')
  }
}

function luhn (digits) {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return sum % 10 === 0
}

const hintOf = (kind, secret) => {
  if (kind === 'login') return String(secret.username).slice(0, 2)
  if (kind === 'card') return '•••• ' + String(secret.number).replace(/[\s-]/g, '').slice(-4)
  return ''
}

const purposeOf = (kind) => (kind === 'card' ? 'card' : 'entry')

/** A one-way fingerprint of a login (origin, user name, password) to spot a repeat on import. Kept in memory for the length of one import, never stored or returned. */
export const loginFingerprint = (origin, username, password) => createHash('sha256').update(JSON.stringify([origin, username, password])).digest('hex')

const MAX_NOTE = 10000
const MAX_ORIGINS = 3
const HAS_ORIGINS = new Set(['login', 'apikey'])

/** The origins of a stored entry: the list, or the single origin of an entry saved before the list existed. */
export const originsOf = (e) => (Array.isArray(e.origins) ? e.origins : (typeof e.origin === 'string' ? [e.origin] : []))
const seedOf = (secret) => (typeof secret?.totp === 'string' && secret.totp !== '' ? secret.totp : (typeof secret?.authenticator === 'string' && secret.authenticator !== '' ? secret.authenticator : ''))

/** `origins` (or the single `origin`) to a list of normalised, distinct origins; undefined when the caller said nothing about them. */
function parseOrigins (kind, { origin, origins }) {
  if (origins === undefined && origin === undefined) return undefined
  const given = origins !== undefined ? origins : (origin === null || origin === '' ? [] : [origin])
  if (!Array.isArray(given)) throw new VaultError('The websites must be a list.', 'bad_origins')
  if (given.length > 0 && !HAS_ORIGINS.has(kind)) throw new VaultError('Only a login or an API key has a website.', 'bad_secret')
  const list = []
  for (const o of given) {
    let n
    try { n = normalizeOrigin(o) } catch (err) { throw new VaultError(err.message, 'bad_origin') }
    if (!list.includes(n)) list.push(n)
  }
  if (list.length > MAX_ORIGINS) throw new VaultError('At most ' + MAX_ORIGINS + ' websites can be allowed for one entry.', 'too_many_origins')
  if (kind === 'login' && list.length === 0) throw new VaultError('A login needs a website.', 'bad_origin')
  return list
}

/** The secret as it is sealed: the checked fields plus the note and the 2FA seed (the previous ones when the caller gave none). */
function compose (kind, core, { note, totp }, previous = {}) {
  checkSecret(kind, core)
  const out = { ...core }
  delete out.authenticator
  delete out.totp
  let seed = totp !== undefined ? totp : (seedOf(core) !== '' ? seedOf(core) : seedOf(previous))
  if (seed !== '' && seed !== null && seed !== undefined) {
    if (kind !== 'login') throw new VaultError('Only a login has a 2FA key.', 'bad_secret')
    if (typeof seed !== 'string' || !isValidSeed(seed)) throw new VaultError('The 2FA key is not valid.', 'bad_totp')
    out.totp = seed.trim()
  }
  const text = note !== undefined ? note : previous.note
  if (text !== undefined && text !== null && text !== '') {
    if (typeof text !== 'string') throw new VaultError('The note must be text.', 'bad_note')
    if (text.length > MAX_NOTE) throw new VaultError('The note is too long (' + MAX_NOTE + ' characters at most).', 'bad_note')
    out.note = text
  }
  return out
}

export async function openVault ({ dir, keyStore, now = () => Date.now() }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, 'vault.json')
  const activityFile = join(dir, 'activity.jsonl')
  const key = await keyStore.getKey()
  const doc = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { v: 1, keyCheck: null, entries: [] }
  if (!Array.isArray(doc.entries)) throw new VaultError('The vault file is damaged.', 'damaged')

  // ── fail closed: nothing below runs on a key that does not open this vault ──
  const opensAnEntry = () => doc.entries.some((e) => { try { openValue(key, binding(purposeOf(e.kind), e.id), e.ciphertext); return true } catch (err) { return false } })
  if (doc.keyCheck !== null && doc.keyCheck !== undefined) {
    if (!keyMatches(key, doc.keyCheck)) throw new VaultError('The vault key does not match this vault.', 'wrong_key')
  } else if (doc.entries.length > 0 && !opensAnEntry()) {
    throw new VaultError('The vault key does not match this vault.', 'wrong_key')
  }
  let chain = Promise.resolve()
  const save = () => {
    const next = chain.then(() => {
      const tmp = file + '.' + process.pid + '.tmp'
      writeFileSync(tmp, JSON.stringify(doc), { mode: 0o600 })
      renameSync(tmp, file)
      try { chmodSync(file, 0o600) } catch (e) { /* not on every platform */ }
    })
    chain = next.catch(() => {})
    return next
  }
  if (doc.keyCheck === null || doc.keyCheck === undefined) { doc.keyCheck = sealKeyCheck(key); await save() }

  const log = (action, item, extra = {}) => {
    const line = { id: randomUUID(), at: now(), action, itemId: item?.id ?? null, kind: item?.kind ?? null, origin: item?.origin ?? null, ...extra }
    const fd = openSync(activityFile, 'a', 0o600)
    try { appendFileSync(fd, JSON.stringify(line) + '\n'); fsyncSync(fd) } finally { closeSync(fd) }
  }

  const find = (id) => {
    const e = doc.entries.find((x) => x.id === id)
    if (e === undefined) throw new VaultError('No such entry.', 'not_found')
    return e
  }
  const secretOf = (e) => JSON.parse(openValue(key, binding(purposeOf(e.kind), e.id), e.ciphertext))
  const summary = (e) => {
    let secret = null
    try { secret = secretOf(e) } catch (err) { /* listed as « cannot_be_opened » */ }
    const origins = originsOf(e)
    const row = { id: e.id, kind: e.kind, name: e.name, origin: origins[0] ?? null, origins, hint: e.hint, createdAt: e.createdAt, updatedAt: e.updatedAt, status: secret !== null ? 'ok' : 'cannot_be_opened', hasTotp: secret !== null && seedOf(secret) !== '' }
    if (e.kind === 'card') {
      const digits = secret !== null ? String(secret.number).replace(/[\s-]/g, '') : ''
      row.brand = secret !== null ? (cardBrand(digits)?.id ?? null) : null
      row.last4 = secret !== null ? digits.slice(-4) : null
      row.expiry = secret !== null ? secret.expiry : null
      row.holder = secret !== null ? secret.holder : null
    }
    return row
  }
  const unseal = (e) => { try { return secretOf(e) } catch (err) { throw new VaultError('This entry can\'t be opened with the current key.', 'cannot_be_opened') } }

  const checkName = (name) => {
    if (typeof name !== 'string' || name.trim() === '' || name.length > 80) throw new VaultError('The name must be 1 to 80 characters.', 'bad_name')
    return name.trim()
  }

  return {
    keyStoreId: keyStore.id,
    list: () => doc.entries.map(summary),

    async add ({ kind, name, origin, origins, secret, note, totp }) {
      if (SHAPES[kind] === undefined) throw new VaultError('Unknown kind: ' + kind, 'bad_kind')
      const sealed = compose(kind, secret, { note, totp })
      const list = parseOrigins(kind, { origin, origins }) ?? []
      if (kind === 'login' && list.length === 0) throw new VaultError('A login needs a website.', 'bad_origin')
      const e = { id: randomUUID(), kind, name: checkName(name), origin: list[0] ?? null, origins: list, hint: hintOf(kind, secret), createdAt: now(), updatedAt: now(), ciphertext: '' }
      e.ciphertext = sealValue(key, binding(purposeOf(kind), e.id), JSON.stringify(sealed))
      doc.entries.push(e)
      await save()
      log('add', e)
      return summary(e)
    },

    /**
     * Change the name, the websites, the note, the 2FA key, or replace the secret (its note and 2FA key stay unless given; an empty text removes them).
     * A card changes version when its number, expiry or holder changes (a pending payment then dies).
     */
    async update (id, { name, origin, origins, secret, note, totp } = {}) {
      const e = find(id)
      if (name !== undefined) e.name = checkName(name)
      const list = parseOrigins(e.kind, { origin, origins })
      if (list !== undefined) { e.origins = list; e.origin = list[0] ?? null }
      if (secret !== undefined || note !== undefined || totp !== undefined) {
        const { note: oldNote, totp: oldTotp, authenticator: oldAuth, ...oldCore } = unseal(e)
        const previous = { note: oldNote, totp: oldTotp ?? oldAuth }
        const core = secret !== undefined ? secret : oldCore
        const sealed = compose(e.kind, core, { note, totp }, previous)
        e.ciphertext = sealValue(key, binding(purposeOf(e.kind), e.id), JSON.stringify(sealed))
        if (secret !== undefined) {
          e.hint = hintOf(e.kind, secret)
          const same = e.kind === 'card' && ['number', 'expiry', 'holder'].every((k) => String(oldCore[k]).replace(/[\s-]/g, '') === String(secret[k]).replace(/[\s-]/g, ''))
          if (!same) e.version = (e.version ?? 1) + 1
        }
      }
      e.updatedAt = now()
      await save()
      log('update', e)
      return summary(e)
    },

    async remove (id) {
      const e = find(id)
      doc.entries = doc.entries.filter((x) => x.id !== id)
      await save()
      log('delete', e)
    },

    version: (id) => find(id).version ?? 1,

    /** Host code that needs the value: it gets the result of its own `fn`; the value stays inside. `purpose` and `task` go to the log. */
    async withSecret (id, { purpose, task } = {}, fn) {
      const e = find(id)
      const secret = unseal(e)
      log('use', e, { purpose: purpose ?? null, task: task ?? null })
      return fn(secret)
    },

    /** The owner asked to see it. The caller has re-authenticated them; the vault records that it happened. */
    reveal (id, { reason } = {}) {
      const e = find(id)
      const secret = unseal(e)
      log('reveal', e, { reason: reason ?? null })
      return secret
    },

    /** The fingerprints of the logins already saved (one per website), so an import can skip a repeat without revealing anything. Not logged: it opens no value to anyone. */
    loginFingerprints () {
      const out = new Set()
      for (const e of doc.entries) {
        if (e.kind !== 'login') continue
        let s
        try { s = secretOf(e) } catch (err) { continue }
        for (const o of originsOf(e)) out.add(loginFingerprint(o, s.username, s.password))
      }
      return out
    },

    /** The current 2FA code of a login that has a seed: `{ code, expiresIn }`. The seed stays inside; the activity log gets a `totp` line with no value. */
    totp (id, { at = now() } = {}) {
      const e = find(id)
      const secret = unseal(e)
      const seed = seedOf(secret)
      if (seed === '') throw new VaultError('This entry has no 2FA key.', 'no_totp')
      const result = totpCode(seed, at)
      log('totp', e)
      return result
    },

    /** Every value the vault holds, as strings, for the masker only (it never leaves the host). An entry that cannot be opened adds nothing. */
    maskSecrets () {
      const out = []
      for (const e of doc.entries) { try { for (const [k, v] of Object.entries(secretOf(e))) if (typeof v === 'string' && (k !== 'note' || v.length >= 8)) { out.push(v); if (k === 'totp' && /secret=/i.test(v)) out.push(decodeURIComponent((/secret=([^&]*)/i.exec(v) ?? [])[1] ?? '')) } } catch (err) { /* skipped */ } }
      return out
    },
    masker () { return createMasker(this.maskSecrets()) },

    activity ({ limit = 100 } = {}) {
      if (!existsSync(activityFile)) return []
      const rows = readFileSync(activityFile, 'utf8').split('\n').filter((l) => l.trim() !== '').map((l) => { try { return JSON.parse(l) } catch (e) { return null } }).filter(Boolean)
      return rows.slice(-limit).reverse()
    }
  }
}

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
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync, openSync, closeSync, fsyncSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { binding, keyMatches, openValue, sealKeyCheck, sealValue } from './vault-crypto.mjs'
import { normalizeOrigin } from './vault-origin.mjs'
import { createMasker } from './vault-mask.mjs'

export class VaultError extends Error {
  constructor (message, code) { super(message); this.code = code }
}

// What each kind holds. Anything else in a secret is refused, so a stray field (a card security code above all) is never sealed.
const SHAPES = {
  login: { required: ['username', 'password'], optional: ['authenticator'] },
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
  const openable = (e) => { try { secretOf(e); return true } catch (err) { return false } }
  const summary = (e) => ({ id: e.id, kind: e.kind, name: e.name, origin: e.origin, hint: e.hint, createdAt: e.createdAt, updatedAt: e.updatedAt, status: openable(e) ? 'ok' : 'cannot_be_opened' })

  const checkName = (name) => {
    if (typeof name !== 'string' || name.trim() === '' || name.length > 80) throw new VaultError('The name must be 1 to 80 characters.', 'bad_name')
    return name.trim()
  }

  return {
    keyStoreId: keyStore.id,
    list: () => doc.entries.map(summary),

    async add ({ kind, name, origin, secret }) {
      checkSecret(kind, secret)
      const e = { id: randomUUID(), kind, name: checkName(name), origin: kind === 'login' ? normalizeOrigin(origin) : null, hint: hintOf(kind, secret), createdAt: now(), updatedAt: now(), ciphertext: '' }
      e.ciphertext = sealValue(key, binding(purposeOf(kind), e.id), JSON.stringify(secret))
      doc.entries.push(e)
      await save()
      log('add', e)
      return summary(e)
    },

    /** Change the name, the website, or replace the whole secret. A card changes version when its secret changes (a pending payment then dies). */
    async update (id, { name, origin, secret }) {
      const e = find(id)
      if (name !== undefined) e.name = checkName(name)
      if (origin !== undefined) { if (e.kind !== 'login') throw new VaultError('Only a login has a website.', 'bad_secret'); e.origin = normalizeOrigin(origin) }
      if (secret !== undefined) {
        checkSecret(e.kind, secret)
        e.ciphertext = sealValue(key, binding(purposeOf(e.kind), e.id), JSON.stringify(secret))
        e.hint = hintOf(e.kind, secret)
        e.version = (e.version ?? 1) + 1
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
      let secret
      try { secret = secretOf(e) } catch (err) { throw new VaultError('This entry can\'t be opened with the current key.', 'cannot_be_opened') }
      log('use', e, { purpose: purpose ?? null, task: task ?? null })
      return fn(secret)
    },

    /** The owner asked to see it. The caller has re-authenticated them; the vault records that it happened. */
    reveal (id, { reason } = {}) {
      const e = find(id)
      let secret
      try { secret = secretOf(e) } catch (err) { throw new VaultError('This entry can\'t be opened with the current key.', 'cannot_be_opened') }
      log('reveal', e, { reason: reason ?? null })
      return secret
    },

    /** Every value the vault holds, as strings, for the masker only (it never leaves the host). An entry that cannot be opened adds nothing. */
    maskSecrets () {
      const out = []
      for (const e of doc.entries) { try { for (const v of Object.values(secretOf(e))) if (typeof v === 'string') out.push(v) } catch (err) { /* skipped */ } }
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

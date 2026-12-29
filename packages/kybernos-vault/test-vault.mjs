// The vault core (lot 1 of docs/dev/vault-and-payments-target.md): sealing, the key check, the recovery kit, the entries, the
// activity log, the masker, the origin rule and the ledger of private operations. No DSH, no network: a temp folder.
//   node packages/kybernos-vault/test-vault.mjs
import { mkdtempSync, readFileSync, writeFileSync, statSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { binding, keyFromRecoveryKit, keyMatches, newKey, openValue, recoveryKit, sealKeyCheck, sealValue } from './vault-crypto.mjs'
import { envKeyStore, fileKeyStore } from './key-store.mjs'
import { openVault } from './vault-store.mjs'
import { createMasker } from './vault-mask.mjs'
import { normalizeOrigin, originMatches } from './vault-origin.mjs'
import { openUses, UseError } from './vault-uses.mjs'

let failed = 0
let total = 0
const ok = (name, cond, detail) => {
  total += 1
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const bare = (text) => String(text).replace(/"(id|itemId|at|createdAt|updatedAt|ciphertext|keyCheck)":("[^"]*"|\d+)/g, '"$1":0') // ids, times and sealed text are random and can hold any digits: a leak is looked for in the rest
const throwsWith = async (fn, code) => { try { await fn(); return false } catch (e) { return e.code === code } }
const tmp = () => mkdtempSync(join(tmpdir(), 'kbvault-'))
const memStore = (key) => ({ id: 'memory', configured: true, getKey: async () => Buffer.from(key) })
const SECRET = 'hunter2-Correct-Horse'
const login = { kind: 'login', name: 'Work reports', origin: 'https://www.example.com/uk/?x=1', secret: { username: 'ada@example.com', password: SECRET, authenticator: 'JBSWY3DPEHPK3PXP' } }

console.log('activity snapshots and concurrent edits')
{
  const dir = tmp()
  try {
    const vault = await openVault({ dir, keyStore: memStore(newKey()) })
    const row = await vault.add(login), file = join(dir, 'activity.jsonl')
    const seed = readFileSync(file, 'utf8')
    writeFileSync(file, seed + (JSON.stringify({ at: Date.now(), action: 'use', itemId: row.id, by: 'direct ws:West Coast' }) + '\n').repeat(501))
    const index = vault.reviewIndex()
    ok('one cached index includes activity beyond the visible page', index === vault.reviewIndex() && index.get(row.id).added && index.get(row.id).count === 501 && vault.activity({ limit: 500 }).length === 500)
    ok('large internal reads still see the original add', vault.activity({ limit: 600 }).at(-1).action === 'add')
    const next = await vault.update(row.id, { expectedUpdatedAt: row.updatedAt, name: 'Updated' })
    ok('the store rechecks a revision after the route has read it', await throwsWith(() => vault.update(row.id, { expectedUpdatedAt: row.updatedAt, name: 'Stale' }), 'changed') && await throwsWith(() => vault.remove(row.id, row.updatedAt), 'changed') && vault.list()[0].updatedAt === next.updatedAt)
    ok('an append refreshes the snapshot and the latest event', vault.reviewIndex() !== index && vault.activity()[0].action === 'update')
    writeFileSync(file, seed + '{broken\n')
    ok('a damaged journal still shows valid rows but cannot justify advice', !vault.reviewIndex().size && vault.activity().length === 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
console.log('sealing')
{
  const key = newKey()
  const bind = binding('entry', 'r1')
  const sealed = sealValue(key, bind, 'abc')
  ok('a value opens with its key and binding', openValue(key, bind, sealed) === 'abc')
  ok('the ciphertext holds no plain text', !Buffer.from(sealed, 'base64').toString('latin1').includes('abc'))
  ok('two seals of one value differ (random nonce)', sealValue(key, bind, 'abc') !== sealed)
  ok('another record id does not open it (a copied value is useless)', (() => { try { openValue(key, binding('entry', 'r2'), sealed); return false } catch (e) { return true } })())
  ok('another purpose does not open it', (() => { try { openValue(key, binding('card', 'r1'), sealed); return false } catch (e) { return true } })())
  ok('another key does not open it', (() => { try { openValue(newKey(), bind, sealed); return false } catch (e) { return true } })())
  const tampered = Buffer.from(sealed, 'base64'); tampered[tampered.length - 1] ^= 1
  ok('a changed byte does not open', (() => { try { openValue(key, bind, tampered.toString('base64')); return false } catch (e) { return true } })())
  ok('the key check matches its key and only that one', keyMatches(key, sealKeyCheck(key)) && !keyMatches(newKey(), sealKeyCheck(key)))
}

console.log('the recovery kit')
{
  const key = newKey()
  const kit = recoveryKit(key)
  ok('a kit starts with KBV1 and is grouped', /^KBV1-([A-Z2-7]{1,6}-?)+$/.test(kit), kit)
  ok('it gives the key back, in any case and with spaces', keyFromRecoveryKit(kit.toLowerCase().replace(/-/g, ' - ')).equals(key))
  const bad = kit.slice(0, 8) + (kit[8] === 'A' ? 'B' : 'A') + kit.slice(9)
  ok('a typing mistake is caught by the checksum', (() => { try { keyFromRecoveryKit(bad); return false } catch (e) { return /typing mistake|Not a recovery kit/.test(e.message) } })())
  ok('text that is not a kit is refused', (() => { try { keyFromRecoveryKit('hello'); return false } catch (e) { return true } })())
}

console.log('key stores')
{
  const dir = tmp()
  const store = fileKeyStore(join(dir, 'sub', 'key'))
  const k1 = await store.getKey()
  ok('the file store creates a 32-byte key with mode 0600', k1.length === 32 && (process.platform === 'win32' || (statSync(join(dir, 'sub', 'key')).mode & 0o777) === 0o600))
  ok('a new store on the same file returns the same key', (await fileKeyStore(join(dir, 'sub', 'key')).getKey()).equals(k1))
  ok('a store that must not create refuses a missing key', await throwsWith(async () => { try { await fileKeyStore(join(dir, 'none'), { create: false }).getKey() } catch (e) { e.code = 'x'; throw e } }, 'x'))
  ok('the environment store reads a given key and reports unset', (await envKeyStore({ KYBERNOS_VAULT_KEY: k1.toString('base64') }).getKey()).equals(k1) && envKeyStore({}).configured === false)
  rmSync(dir, { recursive: true, force: true })
}

console.log('the vault')
{
  const dir = tmp()
  const key = newKey()
  let t = 1000
  const vault = await openVault({ dir, keyStore: memStore(key), now: () => ++t })
  const row = await vault.add(login)
  ok('a login is saved with its origin cut to protocol and host (no path, no query)', row.origin === 'https://www.example.com' && row.kind === 'login')
  ok('the summary holds the name, two characters of the user and no secret', row.hint === 'ad' && !JSON.stringify(vault.list()).includes(SECRET) && !JSON.stringify(vault.list()).includes('JBSWY'))
  const onDisk = readFileSync(join(dir, 'vault.json'), 'utf8')
  ok('the file holds no password, no user name and no authenticator key', !onDisk.includes(SECRET) && !onDisk.includes('ada@example.com') && !onDisk.includes('JBSWY'))
  ok('the vault file is mode 0600', process.platform === 'win32' || (statSync(join(dir, 'vault.json')).mode & 0o777) === 0o600)
  ok('withSecret hands the value to host code and returns only what that code returns', await vault.withSecret(row.id, { purpose: 'sign-in', task: 't1' }, (s) => s.password.length) === SECRET.length)
  const shown = vault.reveal(row.id, { reason: 'owner asked' })
  ok('reveal returns the secret (the owner asked) ', shown.password === SECRET)
  const log = vault.activity()
  ok('the activity log lists add, use and reveal, newest first', log.map((r) => r.action).join() === 'reveal,use,add', log.map((r) => r.action))
  ok('the activity log holds no value', !JSON.stringify(log).includes(SECRET) && !JSON.stringify(log).includes('ada@example.com'))
  ok('a use records its purpose and task', log[1].purpose === 'sign-in' && log[1].task === 't1')
  ok('the masker hides the password, its URL form and its base64 form', (() => { const m = vault.masker(); const enc = encodeURIComponent('a b' + SECRET); return !m('pw=' + SECRET).includes(SECRET) && !m(enc).includes(encodeURIComponent(SECRET)) && !m(Buffer.from(SECRET).toString('base64')).includes(Buffer.from(SECRET).toString('base64')) })())

  ok('a wrong key stops the vault', await throwsWith(() => openVault({ dir, keyStore: memStore(newKey()) }), 'wrong_key'))
  ok('and leaves every byte of the vault as it was', readFileSync(join(dir, 'vault.json'), 'utf8') === onDisk)
  ok('a missing key stops it too (the store throws, nothing is written)', await (async () => { try { await openVault({ dir, keyStore: { id: 'x', configured: false, getKey: async () => { throw new Error('The vault key is not set.') } } }); return false } catch (e) { return readFileSync(join(dir, 'vault.json'), 'utf8') === onDisk } })())
  const again = await openVault({ dir, keyStore: memStore(key) })
  ok('the right key reopens it with its entries', again.list().length === 1 && again.list()[0].status === 'ok')

  const card = await vault.add({ kind: 'card', name: 'Company card', secret: { holder: 'Ada Lovelace', number: '4242 4242 4242 4242', expiry: '08/29' } })
  ok('a card shows its brand-less hint (last four) and no number', card.hint === '•••• 4242' && !JSON.stringify(vault.list()).includes('4242 4242'))
  ok('a card security code under another name (cvc, csc, cid, security_code) is refused, on a card and on any other kind', await Promise.all(['cvc', 'csc', 'cid', 'security_code', 'securityCode'].map((n) => throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { holder: 'A', number: '4242424242424242', expiry: '08/29', [n]: '123' } }), 'cvv_refused'))).then((r) => r.every(Boolean)) && await throwsWith(() => vault.add({ kind: 'login', name: 'x', origin: 'example.com', secret: { username: 'u', password: 'pass', cvv: '123' } }), 'cvv_refused') && await throwsWith(() => vault.add({ kind: 'secret', name: 'x', secret: { value: 'v', cvv: '123' } }), 'cvv_refused') && await throwsWith(() => vault.add({ kind: 'apikey', name: 'x', secret: { value: 'v', cvv: '123' } }), 'cvv_refused'))
  ok('a card number that fails the check digit is refused', await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { holder: 'A', number: '4242424242424241', expiry: '08/29' } }), 'bad_card_number'))
  ok('an expiry that is not MM/YY is refused', await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { holder: 'A', number: '4242424242424242', expiry: '13/29' } }), 'bad_card_expiry'))
  ok('a stray field is refused', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origin: 'example.com', secret: { username: 'u', password: 'p', note: 'n' } }), 'bad_secret'))
  ok('a card has a version that moves when its secret changes (a pending payment dies)', (() => { const v = vault.version(card.id); return v === 1 })() && await (async () => { await vault.update(card.id, { secret: { holder: 'Ada Lovelace', number: '5555 5555 5555 4444', expiry: '09/30' } }); return vault.version(card.id) === 2 })())
  ok('a name change keeps the version', await (async () => { await vault.update(card.id, { name: 'Renamed' }); return vault.version(card.id) === 2 })())
  ok('an api key and a generic secret are kept like the rest', (await vault.add({ kind: 'apikey', name: 'Stripe', secret: { value: 'sk_live_abcdef123456' } })).kind === 'apikey' && !readFileSync(join(dir, 'vault.json'), 'utf8').includes('sk_live_abcdef'))
  ok('a name over 80 characters is refused', await throwsWith(() => vault.add({ kind: 'secret', name: 'x'.repeat(81), secret: { value: 'v' } }), 'bad_name'))
  ok('an http website is refused, an address on this computer is not', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origin: 'http://example.com', secret: { username: 'u', password: 'p' } }), 'bad_origin') && (await vault.add({ kind: 'login', name: 'local', origin: 'http://localhost:4310/a', secret: { username: 'u', password: 'pass' } })).origin === 'http://localhost:4310')

  // A damaged entry: listed as « can't be opened », and still deletable.
  const doc = JSON.parse(readFileSync(join(dir, 'vault.json'), 'utf8'))
  doc.entries[0].ciphertext = Buffer.alloc(40, 7).toString('base64')
  writeFileSync(join(dir, 'vault.json'), JSON.stringify(doc))
  const damaged = await openVault({ dir, keyStore: memStore(key) })
  ok('an entry the key cannot open is listed as such', damaged.list()[0].status === 'cannot_be_opened' && damaged.list()[1].status === 'ok')
  ok('it cannot be used or revealed', await throwsWith(() => damaged.withSecret(damaged.list()[0].id, {}, () => 1), 'cannot_be_opened') && (() => { try { damaged.reveal(damaged.list()[0].id); return false } catch (e) { return e.code === 'cannot_be_opened' } })())
  ok('it can still be deleted', await (async () => { const id = damaged.list()[0].id; await damaged.remove(id); return damaged.list().every((r) => r.id !== id) })())
  ok('the masker skips what cannot be opened and does not throw', typeof damaged.masker() === 'function')
  rmSync(dir, { recursive: true, force: true })
}

console.log('the entry model (lot 3): origins, note, 2FA seed, card summary')
{
  const dir = tmp()
  const key = newKey()
  let t = 5000
  const vault = await openVault({ dir, keyStore: memStore(key), now: () => ++t })
  const NOTE = 'recovery code: 7788-9900-AAAA'
  const SEED = 'JBSWY3DPEHPK3PXP'
  const multi = await vault.add({ kind: 'login', name: 'Multi', origins: ['https://example.com/a', 'https://www.example.org', 'https://example.com'], secret: { username: 'ada@example.com', password: SECRET }, note: NOTE, totp: SEED })
  ok('a login keeps up to three exact origins, without a path or a duplicate', multi.origins.join() === 'https://example.com,https://www.example.org' && multi.origin === 'https://example.com')
  ok('the summary has hasTotp and no secret, no note and no seed', multi.hasTotp === true && !JSON.stringify(vault.list()).includes(NOTE) && !JSON.stringify(vault.list()).includes(SEED) && !JSON.stringify(vault.list()).includes(SECRET))
  const disk = readFileSync(join(dir, 'vault.json'), 'utf8')
  ok('the file holds neither the note nor the seed', !disk.includes(NOTE) && !disk.includes(SEED) && !disk.includes('recovery'))
  const shown = vault.reveal(multi.id)
  ok('reveal gives the note and the seed back, inside the secret', shown.note === NOTE && shown.totp === SEED && shown.password === SECRET)
  ok('a fourth origin is refused', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origins: ['a.com', 'b.com', 'c.com', 'd.com'], secret: { username: 'u', password: 'pass' } }), 'too_many_origins'))
  ok('a login with no website is refused', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origins: [], secret: { username: 'u', password: 'pass' } }), 'bad_origin') && await throwsWith(() => vault.add({ kind: 'login', name: 'x', secret: { username: 'u', password: 'pass' } }), 'bad_origin'))
  ok('an http origin and a non-list are refused', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origins: ['http://example.com'], secret: { username: 'u', password: 'pass' } }), 'bad_origin') && await throwsWith(() => vault.add({ kind: 'login', name: 'x', origins: 'example.com', secret: { username: 'u', password: 'pass' } }), 'bad_origins'))
  ok('a note inside the secret object is still a stray field', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origin: 'example.com', secret: { username: 'u', password: 'pass', note: 'n' } }), 'bad_secret'))
  ok('a bad 2FA key is refused and a card cannot have one', await throwsWith(() => vault.add({ kind: 'login', name: 'x', origin: 'example.com', secret: { username: 'u', password: 'pass' }, totp: 'not a key!' }), 'bad_totp') && await throwsWith(() => vault.add({ kind: 'secret', name: 'x', secret: { value: 'v' }, totp: SEED }), 'bad_secret'))
  ok('an over-long note is refused', await throwsWith(() => vault.add({ kind: 'secret', name: 'x', secret: { value: 'v' }, note: 'x'.repeat(10001) }), 'bad_note'))
  const key1 = await vault.add({ kind: 'apikey', name: 'Stripe', origin: 'https://api.stripe.com/v1', secret: { value: 'sk_live_abcdef123456' }, note: 'billing' })
  ok('an API key can have origins, optionally', key1.origins.join() === 'https://api.stripe.com' && (await vault.add({ kind: 'apikey', name: 'k2', secret: { value: 'sk_live_zzzzzz' } })).origins.length === 0)
  ok('a card or a generic secret cannot have a website', await throwsWith(() => vault.add({ kind: 'secret', name: 'x', origins: ['example.com'], secret: { value: 'v' } }), 'bad_secret'))

  // update keeps the note and the seed unless told
  const v0 = vault.version(multi.id)
  await vault.update(multi.id, { secret: { username: 'ada@example.com', password: 'a-new-password-1' } })
  const after = vault.reveal(multi.id)
  ok('replacing the secret keeps the note and the 2FA key', after.password === 'a-new-password-1' && after.note === NOTE && after.totp === SEED)
  await vault.update(multi.id, { note: 'changed' })
  ok('changing only the note keeps the password and the seed', vault.reveal(multi.id).note === 'changed' && vault.reveal(multi.id).password === 'a-new-password-1' && vault.reveal(multi.id).totp === SEED)
  await vault.update(multi.id, { note: '', totp: '' })
  ok('an empty text removes the note and the seed', (() => { const r = vault.reveal(multi.id); return r.note === undefined && r.totp === undefined && vault.list().find((x) => x.id === multi.id).hasTotp === false })())
  await vault.update(multi.id, { origins: ['https://one.example.com'] })
  ok('origins can be replaced', vault.list().find((x) => x.id === multi.id).origins.join() === 'https://one.example.com')
  await vault.update(multi.id, { origin: 'two.example.com' })
  ok('the single origin still works on update', vault.list().find((x) => x.id === multi.id).origin === 'https://two.example.com')

  // cards
  const cd = await vault.add({ kind: 'card', name: 'Visa', secret: { holder: 'Ada Martin', number: '4242 4242 4242 4242', expiry: '08/29' }, note: 'team card' })
  ok('a card summary has brand, last4, expiry and holder, never the number', cd.brand === 'visa' && cd.last4 === '4242' && cd.expiry === '08/29' && cd.holder === 'Ada Martin' && !JSON.stringify(vault.list()).includes('4242 4242') && !JSON.stringify(vault.list()).includes('4242424242424242') && cd.hasTotp === false)
  ok('the card note is sealed', !JSON.stringify(vault.list()).includes('team card') && !readFileSync(join(dir, 'vault.json'), 'utf8').includes('team card'))
  ok('a card with an unknown brand has brand null', (await vault.add({ kind: 'card', name: 'Other', secret: { holder: 'A', number: '6759649826438453', expiry: '08/29' } })).brand === null)
  ok('a website on a card is refused', await throwsWith(() => vault.update(cd.id, { origins: ['example.com'] }), 'bad_secret'))
  const c1 = vault.version(cd.id)
  await vault.update(cd.id, { note: 'only a note' })
  ok('a note change keeps the card version', vault.version(cd.id) === c1)
  await vault.update(cd.id, { secret: { holder: 'Ada Martin', number: '4242424242424242', expiry: '08/29' } })
  ok('the same card details sent again keep the version', vault.version(cd.id) === c1 && vault.reveal(cd.id).note === 'only a note')
  await vault.update(cd.id, { secret: { holder: 'Ada Martin', number: '4242424242424242', expiry: '09/30' } })
  ok('a new expiry moves the version', vault.version(cd.id) === c1 + 1)
  await vault.update(cd.id, { secret: { holder: 'Ada Martin', number: '5555555555554444', expiry: '09/30' } })
  ok('a new number moves the version and the brand', vault.version(cd.id) === c1 + 2 && vault.list().find((x) => x.id === cd.id).brand === 'mastercard' && vault.list().find((x) => x.id === cd.id).last4 === '4444')

  // the optional security code and the payment mode (decision 2026-12-04)
  const CARD = { holder: 'Ada Martin', number: '4242 4242 4242 4242', expiry: '09/30' }
  const noCode = await vault.add({ kind: 'card', name: 'No code', secret: { ...CARD } })
  ok('a card saved without a code says so, asks each time and has no limit', noCode.hasCvv === false && noCode.payMode === 'ask' && noCode.autoLimit === undefined)
  const withCode = await vault.add({ kind: 'card', name: 'With code', secret: { ...CARD, cvv: '737' } })
  ok('a card may hold a 3-digit code: the summary says hasCvv and never shows it', withCode.hasCvv === true && withCode.payMode === 'ask' && !bare(JSON.stringify(withCode)).includes('737') && !bare(JSON.stringify(vault.list())).includes('737') && !('cvv' in withCode))
  ok('the code is sealed: neither the vault file nor the activity log holds it', !bare(readFileSync(join(dir, 'vault.json'), 'utf8')).includes('737') && !bare(readFileSync(join(dir, 'vault.json'), 'utf8')).includes('cvv') && !bare(readFileSync(join(dir, 'activity.jsonl'), 'utf8')).includes('737'))
  ok('reveal and withSecret give the code back to the owner and to host code only', vault.reveal(withCode.id).cvv === '737' && await vault.withSecret(withCode.id, { purpose: 'card' }, (sec) => sec.cvv) === '737')
  ok('the log of a reveal holds no value', !bare(JSON.stringify(vault.activity({ limit: 500 }))).includes('737'))
  ok('a 4-digit code is accepted; 2, 5 digits and letters are not', (await vault.add({ kind: 'card', name: 'Amex', secret: { holder: 'A', number: '378282246310005', expiry: '09/30', cvv: '1234' } })).hasCvv === true
    && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '12' } }), 'bad_cvv') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '12345' } }), 'bad_cvv') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '12a' } }), 'bad_cvv') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: 123 } }), 'bad_secret'))
  ok('automatic payment needs a saved code and a limit; the limit is a number above 0', await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, payMode: 'auto', autoLimit: 50 } }), 'auto_needs_cvv') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '737', payMode: 'auto' } }), 'auto_limit_required')
    && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '737', payMode: 'auto', autoLimit: 0 } }), 'bad_auto_limit') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '737', payMode: 'auto', autoLimit: '50' } }), 'bad_auto_limit') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '737', payMode: 'auto', autoLimit: -5 } }), 'bad_auto_limit') && await throwsWith(() => vault.add({ kind: 'card', name: 'x', secret: { ...CARD, cvv: '737', payMode: 'sometimes' } }), 'bad_pay_mode'))
  const auto = await vault.add({ kind: 'card', name: 'Auto', secret: { ...CARD, cvv: '737', payMode: 'auto', autoLimit: 49.9 } })
  ok('an automatic card shows its mode and its limit in the summary, still no code', auto.payMode === 'auto' && auto.autoLimit === 49.9 && auto.hasCvv === true && !bare(JSON.stringify(auto)).includes('737'))
  const av = vault.version(auto.id)
  await vault.update(auto.id, { secret: { payMode: 'ask' } })
  ok('going back to « ask » drops the limit and keeps the code; the number was not needed to say it', (() => { const r = vault.reveal(auto.id); const row = vault.list().find((x) => x.id === auto.id); return row.payMode === 'ask' && row.autoLimit === undefined && r.cvv === '737' && r.number === CARD.number && r.autoLimit === undefined && r.payMode === undefined })())
  ok('a patch of the payment mode does not move the version', vault.version(auto.id) === av)
  await vault.update(auto.id, { secret: { payMode: 'auto', autoLimit: 20 } })
  ok('« auto » again with a new limit, on the code that is still there', vault.list().find((x) => x.id === auto.id).autoLimit === 20 && vault.list().find((x) => x.id === auto.id).payMode === 'auto')
  ok('removing the code while the card is automatic is refused; with « ask » it works', await throwsWith(() => vault.update(auto.id, { secret: { cvv: null } }), 'auto_needs_cvv'))
  await vault.update(auto.id, { secret: { cvv: null, payMode: 'ask' } })
  ok('a null code removes it; the card is back to « no code, ask »', (() => { const row = vault.list().find((x) => x.id === auto.id); return row.hasCvv === false && row.payMode === 'ask' && vault.reveal(auto.id).cvv === undefined })())
  const v2 = vault.version(withCode.id)
  await vault.update(withCode.id, { secret: { cvv: '737' } })
  ok('the same code sent again keeps the version', vault.version(withCode.id) === v2)
  await vault.update(withCode.id, { note: 'only a note' })
  ok('a note change keeps the code', vault.reveal(withCode.id).cvv === '737')
  await vault.update(withCode.id, { secret: { cvv: '838' } })
  ok('another code moves the version and replaces the code', vault.version(withCode.id) === v2 + 1 && vault.reveal(withCode.id).cvv === '838')
  ok('a code cannot be put on another kind by an update', await throwsWith(() => vault.update(multi.id, { secret: { username: 'u', password: 'pass-word-1', cvv: '123' } }), 'cvv_refused'))
  ok('the masker hides the 4-digit code, the number and its grouped forms; not the word « auto »', (() => { const m = vault.masker(); return m('code 1234.').includes('[hidden]') && !m('n 4242 4242 4242 4242 / 4242-4242-4242-4242 / 4242424242424242').includes('4242') && m('automatic payMode auto ask') === 'automatic payMode auto ask' })())

  // 2FA code
  const lg = await vault.add({ kind: 'login', name: 'Totp', origin: 'example.net', secret: { username: 'u', password: 'pass-word-1' }, totp: 'otpauth://totp/Acme:u?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8' })
  const r = vault.totp(lg.id, { at: 59000 })
  ok('totp gives the code and the seconds left', r.code === '94287082' && r.expiresIn === 1, r)
  ok('the activity log gets a totp line with no value', (() => { const a = vault.activity()[0]; return a.action === 'totp' && a.itemId === lg.id && !JSON.stringify(a).includes('GEZDG') && !JSON.stringify(a).includes('94287082') })())
  ok('totp on an entry with no seed or an unknown id says so', await (async () => { try { vault.totp(key1.id); return false } catch (e) { return e.code === 'no_totp' } })() && (() => { try { vault.totp('nope'); return false } catch (e) { return e.code === 'not_found' } })())
  ok('the masker hides the seed and a long note, not a short one', (() => { const m = vault.masker(); return !m('x ' + 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ').includes('GEZDG') && !m('only a note').includes('only a note') && m('billing').includes('billing') })())

  // An entry saved before the model (single origin, `authenticator`) still reads.
  const raw = JSON.parse(readFileSync(join(dir, 'vault.json'), 'utf8'))
  const old = raw.entries.find((x) => x.id === lg.id)
  delete old.origins
  writeFileSync(join(dir, 'vault.json'), JSON.stringify(raw))
  const reopened = await openVault({ dir, keyStore: memStore(key) })
  ok('an entry with a single origin and no list reads as one origin', reopened.list().find((x) => x.id === lg.id).origins.join() === 'https://example.net' && reopened.list().find((x) => x.id === lg.id).origin === 'https://example.net')
  ok('a login sealed with the old authenticator field has a 2FA key', await (async () => {
    const e = raw.entries.find((x) => x.id === lg.id)
    const sec = reopened.reveal(lg.id); delete sec.totp; sec.authenticator = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    e.ciphertext = sealValue(key, binding('entry', e.id), JSON.stringify(sec))
    writeFileSync(join(dir, 'vault.json'), JSON.stringify(raw))
    const v2 = await openVault({ dir, keyStore: memStore(key) })
    return v2.list().find((x) => x.id === lg.id).hasTotp === true && v2.totp(lg.id, { at: 59000 }).code.length === 6
  })())
  rmSync(dir, { recursive: true, force: true })
}

console.log('an old vault with entries and no key check')
{
  const dir = tmp()
  const key = newKey()
  const v = await openVault({ dir, keyStore: memStore(key) })
  await v.add({ kind: 'secret', name: 'a', secret: { value: 'value-aaaa' } })
  const doc = JSON.parse(readFileSync(join(dir, 'vault.json'), 'utf8')); doc.keyCheck = null
  writeFileSync(join(dir, 'vault.json'), JSON.stringify(doc))
  ok('a wrong key is caught by an entry, not accepted', await throwsWith(() => openVault({ dir, keyStore: memStore(newKey()) }), 'wrong_key'))
  ok('the right key reopens it and writes the check', (await openVault({ dir, keyStore: memStore(key) })).list().length === 1 && JSON.parse(readFileSync(join(dir, 'vault.json'), 'utf8')).keyCheck !== null)
  rmSync(dir, { recursive: true, force: true })
}

console.log('the origin rule')
{
  ok('a domain becomes an https origin', normalizeOrigin('Example.com') === 'https://example.com')
  ok('path, query and fragment are dropped, the port is kept', normalizeOrigin('https://example.com:8443/a?b#c') === 'https://example.com:8443')
  ok('a user name or password in the address is refused', (() => { try { normalizeOrigin('https://u:p@example.com'); return false } catch (e) { return true } })())
  ok('a name without a dot is incomplete', (() => { try { normalizeOrigin('example'); return false } catch (e) { return /incomplete/.test(e.message) } })())
  ok('http works only on this computer', (() => { try { normalizeOrigin('http://example.com'); return false } catch (e) { return normalizeOrigin('http://localhost:4310/x') === 'http://localhost:4310' } })())
  const saved = 'https://example.com'
  ok('the same origin matches', originMatches(saved, 'https://example.com'))
  ok('the www host matches the root, both ways', originMatches(saved, 'https://www.example.com') && originMatches('https://www.example.com', saved))
  ok('another subdomain does not', !originMatches(saved, 'https://login.example.com'))
  ok('another protocol does not', !originMatches(saved, 'http://example.com'))
  ok('another port does not', !originMatches(saved, 'https://example.com:8443'))
  ok('an approval for example.com is not one for another site', !originMatches(saved, 'https://example.org') && !originMatches(saved, 'https://example.com.evil.test'))
  ok('an IP address and a local name keep exact matching', !originMatches('http://127.0.0.1:3000', 'http://localhost:3000') && originMatches('http://localhost:3000', 'http://localhost:3000'))
}

console.log('the masker')
{
  const m = createMasker(['supersecret-token', 'ab', 'second-value-9'])
  ok('known values are hidden wherever they appear', m('x supersecret-token y supersecret-token').split('[hidden]').length === 3)
  ok('a value under 4 characters is not searched', m('ab cd') === 'ab cd')
  ok('the longest value goes first so no tail is left', createMasker(['abcd1234', 'abcd']).call(null, 'abcd1234') === '[hidden]')
  ok('a non-string and an empty list pass through', createMasker([])('plain') === 'plain' && createMasker(['abcd1234'])(42) === 42)
  ok('a JSON-escaped form is hidden', createMasker(['pa"ss-word-1']).call(null, JSON.stringify({ p: 'pa"ss-word-1' })) === '{"p":"[hidden]"}')
}

console.log('one use, one result')
{
  const dir = tmp()
  const path = join(dir, 'uses.jsonl')
  let n = 0
  const uses = openUses({ path, now: () => ++n })
  ok('a use runs once and ends submitted', await uses.run({ id: 'u1', kind: 'password', origin: 'https://example.com', itemId: 'i1', task: 't' }, async () => 'done') === 'done' && uses.get('u1').status === 'submitted')
  ok('the same use cannot be claimed again', await (async () => { try { await uses.run({ id: 'u1', kind: 'password' }, async () => 'again'); return false } catch (e) { return e instanceof UseError && e.code === 'already_used' } })())
  ok('a step that throws becomes uncertain and says to check first', await (async () => { try { await uses.run({ id: 'u2', kind: 'password' }, async () => { throw new Error('socket hang up') }); return false } catch (e) { return e.code === 'uncertain' && /Check its result/.test(e.message) && uses.get('u2').status === 'uncertain' } })())
  ok('an uncertain use is not replayed', await (async () => { try { await uses.run({ id: 'u2', kind: 'password' }, async () => 'x'); return false } catch (e) { return e.code === 'already_used' } })())
  ok('a step stopped before entry is not_entered, and nothing was performed', await (async () => { const c = new AbortController(); c.abort(); let ran = false; try { await uses.run({ id: 'u3', kind: 'card' }, async () => { ran = true }, c.signal); return false } catch (e) { return e.code === 'stopped' && e.notEntered === true && ran === false && uses.get('u3') === null } })())
  ok('a step stopped inside perform before entry records not_entered', await (async () => { try { await uses.run({ id: 'u4', kind: 'card' }, async () => { throw new UseError('stopped', 'stopped', true) }); return false } catch (e) { return e.notEntered === true && uses.get('u4').status === 'not_entered' } })())
  // A power cut in the middle of a step: the claim is on disk, no outcome.
  writeFileSync(path, readFileSync(path, 'utf8') + JSON.stringify({ type: 'claim', id: 'u5', kind: 'payment', at: 99, payment: { amount: 1200, currency: 'EUR' } }) + '\n{"type":"stat')
  const after = openUses({ path, now: () => 1000 })
  ok('after a restart, what was running is uncertain', after.get('u5').status === 'uncertain' && after.get('u5').payment.amount === 1200)
  ok('a torn last line is skipped and the rest is kept', after.get('u1').status === 'submitted' && after.get('u2').status === 'uncertain')
  const recovered = readFileSync(path, 'utf8')
  ok('the restart is persisted once, not reconstructed again', openUses({ path }).get('u5').status === 'uncertain' && readFileSync(path, 'utf8') === recovered)
  for (const [id, tail] of [['u6', '{"type":"cla'], ['u7', '{"type":"status","id":"u1","status":"submitted"}']]) {
    writeFileSync(path, readFileSync(path, 'utf8') + tail)
    await openUses({ path }).run({ id, kind: 'payment' }, async () => 'sent')
    const reopened = openUses({ path })
    let calls = 0
    const code = await reopened.run({ id, kind: 'payment' }, async () => ++calls).catch(e => e.code)
    ok('a new claim after an unterminated line survives restart: ' + id, reopened.get(id)?.status === 'submitted' && code === 'already_used' && calls === 0)
  }
  ok('the ledger holds no secret value, only ids, kinds and origins', !readFileSync(path, 'utf8').includes('hunter2'))
  ok('a claim file is mode 0600', process.platform === 'win32' || (statSync(path).mode & 0o777) === 0o600)
  rmSync(dir, { recursive: true, force: true })
}

console.log('\n' + (total - failed) + ' ✓  ' + failed + ' ✗')
process.exit(failed === 0 ? 0 : 1)

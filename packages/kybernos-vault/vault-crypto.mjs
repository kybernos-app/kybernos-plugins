// kybernos-vault — sealing of one value, the key check and the recovery kit. Pure: no disk, no DSH.
//
// A value is sealed with AES-256-GCM under a random 12-byte nonce. The associated data binds it to its purpose and its
// record, so a ciphertext copied onto another record, or opened for another purpose, fails to open. The idea and the
// layout (nonce | tag | bytes, base64) follow the open vault of the Nod assistant (Apache-2.0, `vault-crypto.ts`); the
// binding names are ours.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export const KEY_BYTES = 32
export const BINDING_VERSION = 'kb-vault-v1'

/** The associated data of a value: its purpose (`entry`, `card`, `key-check`…) and the id of its record. */
export const binding = (purpose, id) => [BINDING_VERSION, String(purpose), String(id)]

export const newKey = () => randomBytes(KEY_BYTES)

const assertKey = (key) => {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) throw new Error('The vault key must be 32 bytes.')
}

export function sealValue (key, bind, value) {
  assertKey(key)
  if (typeof value !== 'string') throw new Error('Only a string is sealed.')
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from(JSON.stringify(bind)))
  const bytes = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), bytes]).toString('base64')
}

export function openValue (key, bind, ciphertext) {
  assertKey(key)
  const bytes = Buffer.from(String(ciphertext), 'base64')
  if (bytes.length < 28) throw new Error('Invalid encrypted value.')
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), { authTagLength: 16 })
  decipher.setAAD(Buffer.from(JSON.stringify(bind)))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}

// ── The key check: a sealed known value. A wrong key fails it, so a wrong or missing key stops the vault before
//    anything is read or written (fail closed). ─────────────────────────────────────────────────────────────────────
const CHECK_PLAIN = 'kybernos-vault:key-check'
const CHECK_BINDING = binding('key-check', 'vault')

export const sealKeyCheck = (key) => sealValue(key, CHECK_BINDING, CHECK_PLAIN)

export function keyMatches (key, keyCheck) {
  try { return openValue(key, CHECK_BINDING, keyCheck) === CHECK_PLAIN } catch (e) { return false }
}

// ── The recovery kit: the key as grouped base32 text with a checksum, to print or write down. Losing the key loses the
//    vault (there is no copy on any server), so the kit is part of the vault, not an extra. ─────────────────────────────
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32 (bytes) {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5 }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

function unbase32 (text) {
  let bits = 0
  let value = 0
  const out = []
  for (const ch of text) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error('Not a recovery kit.')
    value = (value << 5) | i
    bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}

const checksum = (key) => createHash('sha256').update('kb-vault-recovery-v1').update(key).digest().subarray(0, 3)

export function recoveryKit (key) {
  assertKey(key)
  const body = base32(Buffer.concat([key, checksum(key)]))
  return 'KBV1-' + body.match(/.{1,6}/g).join('-')
}

export function keyFromRecoveryKit (kit) {
  const text = String(kit).trim().toUpperCase().replace(/\s+/g, '')
  if (!text.startsWith('KBV1-')) throw new Error('Not a recovery kit.')
  const raw = unbase32(text.slice(5).replace(/-/g, ''))
  if (raw.length < KEY_BYTES + 3) throw new Error('The recovery kit is incomplete.')
  const key = raw.subarray(0, KEY_BYTES)
  const sum = raw.subarray(KEY_BYTES, KEY_BYTES + 3)
  const want = checksum(key)
  if (sum.length !== want.length || !timingSafeEqual(sum, want)) throw new Error('The recovery kit has a typing mistake.')
  return Buffer.from(key)
}

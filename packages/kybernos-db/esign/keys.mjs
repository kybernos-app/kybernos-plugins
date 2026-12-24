// The cryptography of the evidence store: canonical JSON, SHA-256, the signing tokens and the installation's Ed25519 key.
//
// Everything here is a leaf the store leans on, kept apart so the store reads as plain bookkeeping. The key belongs to THIS installation, not to a
// certification authority: it only proves that the final document is the one this computer sealed, and that it has not changed since.
//
// A token is 32 random bytes shown once; only its SHA-256 is ever stored or compared, so a token appears in no table and in no log.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign as edSign, verify as edVerify } from 'node:crypto'

/** The SHA-256 of some bytes, as 64 hex characters. */
export const sha256hex = (bytes) => createHash('sha256').update(bytes).digest('hex')
/** The SHA-256 of some bytes, as the 32-byte digest. */
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest()

/**
 * A value written the same way every time: object keys sorted, no spaces. Two equal values give the same string on any machine, which is what a hash chain and a
 * signature need. `undefined` is dropped from objects (as `JSON.stringify` does); the input is plain JSON (no cycles, no functions).
 */
export function canonical (value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map((v) => canonical(v === undefined ? null : v)).join(',') + ']'
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort()
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
}

/** A fresh token: 32 random bytes as a URL-safe string, shown once to the caller and never stored. `random(n)` is the store's randomness port. */
export const newToken = (random) => Buffer.from(random(32)).toString('base64url')
/** The hash a token is stored and compared by. Never store the token itself. */
export const tokenHash = (raw) => sha256hex(Buffer.from(String(raw), 'utf8'))

/**
 * The installation's Ed25519 key: read from `file` if it is there, else made and written with mode 0600. Answers `{ privateKey, publicKey, publicSpki }`, where
 * `publicSpki` is the public key as base64 DER (SPKI), kept beside each sealed request so `verify` can check the signature even if the key file later changes.
 */
export function loadOrCreateKey (file) {
  if (existsSync(file)) {
    const privateKey = createPrivateKey({ key: readFileSync(file), format: 'der', type: 'pkcs8' })
    const publicKey = createPublicKey(privateKey)
    return { privateKey, publicKey, publicSpki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') }
  }
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  writeFileSync(file, privateKey.export({ format: 'der', type: 'pkcs8' }), { mode: 0o600 })
  try { chmodSync(file, 0o600) } catch (e) { /* private to the owner where the platform allows it */ }
  return { privateKey, publicKey, publicSpki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') }
}

/** Signs a digest with the installation key; the signature as base64. */
export const signDigest = (privateKey, digest) => edSign(null, digest, privateKey).toString('base64')

/** Whether `signatureB64` over `digest` is the public key's (base64 DER SPKI). Never throws: a malformed key or signature is simply false. */
export function verifyDigest (publicSpki, digest, signatureB64) {
  try {
    const publicKey = createPublicKey({ key: Buffer.from(String(publicSpki), 'base64'), format: 'der', type: 'spki' })
    return edVerify(null, digest, publicKey, Buffer.from(String(signatureB64), 'base64'))
  } catch (e) { return false }
}

/** The default randomness port. */
export const defaultRandom = (n) => randomBytes(n)

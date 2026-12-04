// kybernos-vault — one-time codes (RFC 6238, built on the HOTP of RFC 4226) from a 2FA seed. Pure: no clock of its own, no disk.
//
//   parseSeed('JBSWY3DPEHPK3PXP')                                   -> { secret: Buffer, algorithm: 'SHA1', digits: 6, period: 30 }
//   parseSeed('otpauth://totp/Acme:ada?secret=…&digits=8&period=60&algorithm=SHA256')
//   totp(seed, nowMs)                                               -> { code: '482913', expiresIn: 17 }
//
// The seed is a base32 text (spaces, dashes and lower case allowed, padding optional) or an `otpauth://totp/…` URI that carries the
// parameters. Defaults are the ones every authenticator app assumes: SHA-1, 6 digits, 30 seconds. The seed never appears in an error message.
import { createHmac } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const ALGORITHMS = { SHA1: 'sha1', SHA256: 'sha256', SHA512: 'sha512' }

export class TotpError extends Error {
  constructor (message, code = 'bad_totp') { super(message); this.code = code }
}

/** base32 (RFC 4648) to bytes; tolerant of case, spaces, dashes and missing padding. */
export function base32Decode (text) {
  const clean = String(text).replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  if (clean === '' || /[^A-Z2-7]/.test(clean)) throw new TotpError('The 2FA key is not valid (it should be letters A-Z and digits 2-7).')
  let bits = 0
  let value = 0
  const out = []
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch)
    bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8 }
  }
  if (out.length < 10) throw new TotpError('The 2FA key is too short.')
  return Buffer.from(out)
}

/** A seed (base32 or otpauth URI) to its parameters. Throws a TotpError with a sentence and no part of the seed. */
export function parseSeed (input) {
  const raw = String(input ?? '').trim()
  if (raw === '') throw new TotpError('The 2FA key is empty.')
  let secretText = raw
  let algorithm = 'SHA1'
  let digits = 6
  let period = 30
  if (/^otpauth:/i.test(raw)) {
    let url
    try { url = new URL(raw) } catch (e) { throw new TotpError('The 2FA address is not valid.') }
    if (url.hostname.toLowerCase() !== 'totp') throw new TotpError('Only time-based 2FA keys (otpauth://totp) are supported.')
    const q = url.searchParams
    secretText = q.get('secret') ?? ''
    if (q.has('algorithm')) {
      algorithm = q.get('algorithm').toUpperCase().replace('-', '')
      if (ALGORITHMS[algorithm] === undefined) throw new TotpError('The 2FA algorithm is not supported.')
    }
    if (q.has('digits')) { digits = Number(q.get('digits')); if (digits !== 6 && digits !== 7 && digits !== 8) throw new TotpError('The 2FA code length must be 6, 7 or 8.') }
    if (q.has('period')) { period = Number(q.get('period')); if (!Number.isInteger(period) || period < 1 || period > 3600) throw new TotpError('The 2FA period is not valid.') }
  }
  return { secret: base32Decode(secretText), algorithm, digits, period }
}

/** HOTP (RFC 4226) for one counter. `counter` is a BigInt or a safe integer. */
export function hotp ({ secret, algorithm = 'SHA1', digits = 6 }, counter) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const mac = createHmac(ALGORITHMS[algorithm], secret).update(buf).digest()
  const offset = mac[mac.length - 1] & 0x0f
  const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]
  return String(bin % 10 ** digits).padStart(digits, '0')
}

/** The code at time `nowMs` and the whole seconds left before it changes (1..period). */
export function totp (seedOrParams, nowMs = Date.now()) {
  const p = typeof seedOrParams === 'string' ? parseSeed(seedOrParams) : seedOrParams
  const seconds = Math.floor(nowMs / 1000)
  return { code: hotp(p, Math.floor(seconds / p.period)), expiresIn: p.period - (seconds % p.period) }
}

/** Is this text a usable seed? (Used to refuse a bad key when the entry is saved.) */
export function isValidSeed (input) {
  try { parseSeed(input); return true } catch (e) { return false }
}

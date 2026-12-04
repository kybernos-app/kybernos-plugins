// RFC 6238 / RFC 4226 vectors, otpauth parsing and the card brand rules. No network, no disk.
//   node packages/kybernos-vault/test-totp.mjs
import { parseSeed, totp, hotp, base32Decode, isValidSeed, TotpError } from './vault-totp.mjs'
import { cardBrand } from './vault-brand.mjs'

let failed = 0
let total = 0
const ok = (name, cond, detail) => {
  total += 1
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const b32 = (buf) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0; let v = 0; let out = ''; for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += A[(v >>> (bits - 5)) & 31]; bits -= 5 } } if (bits > 0) out += A[(v << (5 - bits)) & 31]; return out }

console.log('RFC 6238 appendix B (8 digits)')
{
  const seeds = { SHA1: '12345678901234567890', SHA256: '12345678901234567890123456789012', SHA512: '1234567890123456789012345678901234567890123456789012345678901234' }
  const vectors = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826']
  ]
  for (const [t, s1, s256, s512] of vectors) {
    const got = ['SHA1', 'SHA256', 'SHA512'].map((alg) => totp({ secret: Buffer.from(seeds[alg]), algorithm: alg, digits: 8, period: 30 }, t * 1000).code)
    ok('T=' + t + ' gives the three published codes', got.join() === [s1, s256, s512].join(), got)
  }
}

console.log('RFC 4226 appendix D (HOTP)')
{
  const secret = Buffer.from('12345678901234567890')
  const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489']
  ok('the ten published HOTP values', expected.every((c, i) => hotp({ secret }, i) === c))
}

console.log('seeds')
{
  const seed = b32(Buffer.from('12345678901234567890'))
  ok('a base32 seed gives SHA-1, 6 digits, 30 s by default', (() => { const p = parseSeed(seed); return p.algorithm === 'SHA1' && p.digits === 6 && p.period === 30 && p.secret.equals(Buffer.from('12345678901234567890')) })())
  ok('the classic example seed gives the known code', totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000).code === '287082')
  ok('lower case, spaces, dashes and padding are accepted', parseSeed(seed.toLowerCase().replace(/(.{4})/g, '$1 ') + '====').secret.equals(Buffer.from('12345678901234567890')) && parseSeed(seed.replace(/(.{4})/g, '$1-')).secret.length === 20)
  const uri = 'otpauth://totp/Acme%20Co:ada@example.com?secret=' + b32(Buffer.from(' '.repeat(0) + '12345678901234567890123456789012')) + '&issuer=Acme%20Co&algorithm=SHA256&digits=8&period=30'
  ok('an otpauth URI carries the algorithm, digits and period', (() => { const p = parseSeed(uri); return p.algorithm === 'SHA256' && p.digits === 8 && p.period === 30 && totp(p, 59000).code === '46119246' })())
  ok('a 60 s period and a 7-digit code are honoured', (() => { const p = parseSeed('otpauth://totp/x?secret=' + seed + '&period=60&digits=7'); const r = totp(p, 59000); return p.period === 60 && r.code.length === 7 && r.expiresIn === 1 })())
  ok('expiresIn counts down from the period to 1', totp(seed, 0).expiresIn === 30 && totp(seed, 29000).expiresIn === 1 && totp(seed, 30000).expiresIn === 30)
  ok('the code does not change inside a window and changes at the next', totp(seed, 30000).code === totp(seed, 59999).code && totp(seed, 59999).code !== totp(seed, 60000).code)
  ok('an hotp URI is refused (only time-based keys)', (() => { try { parseSeed('otpauth://hotp/x?secret=' + seed + '&counter=1'); return false } catch (e) { return e instanceof TotpError } })())
  const bad = ['', '   ', 'not base32!', 'ABC', 'otpauth://totp/x', 'otpauth://totp/x?secret=' + seed + '&algorithm=MD5', 'otpauth://totp/x?secret=' + seed + '&digits=12', 'otpauth://totp/x?secret=' + seed + '&period=0', 'otpauth://']
  ok('bad seeds are refused', bad.every((s) => !isValidSeed(s)), bad.filter((s) => isValidSeed(s)))
  ok('an error never carries the seed', (() => { try { parseSeed('QWERTY1!QWERTY1!QWERTY1!') } catch (e) { return !e.message.includes('QWERTY') } return false })())
  ok('base32Decode needs at least 80 bits', (() => { try { base32Decode('JBSWY3DP'); return false } catch (e) { return e.code === 'bad_totp' } })())
}

console.log('card brand')
{
  const brand = (n) => cardBrand(n)?.id ?? null
  const cases = [
    ['4242424242424242', 'visa'], ['4242 4242 4242 4242', 'visa'], ['4', 'visa'],
    ['5555555555554444', 'mastercard'], ['5105105105105100', 'mastercard'], ['2221000000000009', 'mastercard'], ['2720990000000007', 'mastercard'], ['2500000000000000', 'mastercard'],
    ['2220999999999999', null], ['2721000000000000', null], ['5000000000000000', null], ['5600000000000000', null],
    ['378282246310005', 'amex'], ['340000000000009', 'amex'],
    ['36227206271667', 'diners'], ['30569309025904', 'diners'], ['30600000000000', null],
    ['3530111333300000', 'jcb'], ['3528000000000000', 'jcb'], ['3589000000000000', 'jcb'], ['3527000000000000', null],
    ['6011111111111117', 'discover'], ['6500000000000002', 'discover'], ['6440000000000000', 'discover'], ['6430000000000000', null],
    ['6200000000000005', 'unionpay'], ['', null], ['abcd', null], ['9999999999999999', null], [null, null]
  ]
  for (const [n, want] of cases) ok(JSON.stringify(n) + ' -> ' + want, brand(n) === want, brand(n))
  ok('a brand carries a display name', cardBrand('378282246310005').name === 'American Express' && cardBrand('4242424242424242').name === 'Visa')
}

console.log('\n' + (total - failed) + ' ✓  ' + failed + ' ✗')
process.exit(failed === 0 ? 0 : 1)

// The QR encoder lives in several bundles, on purpose: bundles do not import each other (each ships alone in its archive), so each keeps a
// byte-for-byte copy of kybernos-mobile's. This test is the only thing that keeps them together.
//
//   node scripts/test-qr-drift.mjs     (exit 0 = identical)
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages')
const a = readFileSync(join(root, 'kybernos-mobile', 'qr.mjs'), 'utf8')
const copies = ['kybernos-cloud', 'kybernos-kyber', 'kybernos-adaptive-ui']
for (const dir of copies) {
  if (readFileSync(join(root, dir, 'qr.mjs'), 'utf8') === a) continue
  console.error('FAIL ' + dir + '/qr.mjs differs from kybernos-mobile/qr.mjs: copy the one you edited over the others')
  process.exit(1)
}
console.log('ok   the QR encoders are identical (' + a.length + ' bytes, ' + copies.length + ' copies)')

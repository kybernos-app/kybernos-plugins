// The macOS Keychain helper and its key store. It writes a throwaway item in the person's login Keychain (and removes it), so it only runs
// when asked: `KB_TEST_KEYCHAIN=1 node packages/kybernos-vault/test-keychain.mjs` on a Mac that has built `keychain-macos/build.sh`.
// Without that it checks what needs no Keychain (the source, the refusals) and says SKIPPED for the rest: a skip is not a pass.
import { readFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { keychainKeyStore, HELPER } from './key-store-keychain.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

const swift = readFileSync(new URL('./keychain-macos/kybernos-keychain.swift', import.meta.url), 'utf8')
ok('the helper takes the secret on stdin and prints it on stdout, never in the arguments', /readDataToEndOfFile/.test(swift) && !/--value|--secret|--password/.test(swift))
ok('it refuses to replace an item that exists (exit 4)', /errSecDuplicateItem[^\n]*fail\("the item already exists", 4\)/.test(swift))
ok('it sets no explicit access list, so the Keychain trusts only the creating program', !/SecAccessCreate|kSecAttrAccess\b|SecTrustedApplication/.test(swift))
ok('the node store never calls /usr/bin/security', !/\/usr\/bin\/security|find-generic-password/.test(readFileSync(new URL('./key-store-keychain.mjs', import.meta.url), 'utf8').replace(/^\/\/.*$/gm, '')))
ok('on another platform the store says it is unavailable, and is not configured', await (async () => { const s = keychainKeyStore({ platform: 'linux' }); try { await s.getKey(); return false } catch (e) { return e.code === 'keychain_unavailable' && s.configured === false } })())
ok('a missing helper is a sentence that says how to build it', await (async () => { const s = keychainKeyStore({ helper: '/nonexistent/helper', platform: 'darwin' }); try { await s.getKey(); return false } catch (e) { return /build\.sh/.test(e.message) } })())

if (process.env.KB_TEST_KEYCHAIN !== '1' || process.platform !== 'darwin' || !existsSync(HELPER)) {
  console.log('SKIPPED: the round trip through the real Keychain (set KB_TEST_KEYCHAIN=1 on a Mac with the helper built)')
} else {
  const service = 'app.kybernos.vault.test.' + randomBytes(6).toString('hex')
  const store = keychainKeyStore({ service })
  try {
    const k1 = await store.getKey()
    ok('the first call creates a 32-byte key in the Keychain', k1.length === 32 && store.configured === true)
    ok('the second call returns the same key', (await store.getKey()).equals(k1))
    ok('a store on the same item returns it too', (await keychainKeyStore({ service }).getKey()).equals(k1))
  } finally {
    ok('the throwaway item is removed', await store.remove() === true)
  }
}
process.exit(failed === 0 ? 0 : 1)

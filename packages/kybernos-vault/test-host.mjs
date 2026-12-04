// The host entry never touches the disk at start-up, never throws, holds no key, serves the vault through Hands, and removes its seam on unload.
//   node packages/kybernos-vault/test-host.mjs
import { mkdtempSync, readdirSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

const home = mkdtempSync(join(tmpdir(), 'kbvault-host-'))
process.env.DSH_HOME = home
process.env.KYBERNOS_VAULT_KEY_SOURCE = 'file' // the test never touches the real Keychain
delete process.env.KYBERNOS_HANDS_SOCKET
const { apply, name, pickKeySource } = await import('./index.js')
const cleanups = []
const ctx = { effect: (fn) => { const off = fn(); if (typeof off === 'function') cleanups.push(off) } }

ok('apply does not throw with no ctx or a ctx without effect', apply(undefined) !== undefined && apply({}) !== undefined)
delete globalThis[Symbol.for('kybernos.vault')]
const out = apply(ctx)
ok('the bundle has its name', name === 'kybernos-vault')
ok('apply publishes the seam (version 2: no open(), the host holds no key)', out !== null && globalThis[Symbol.for('kybernos.vault')] === out.seam && out.seam.version === 2 && out.seam.open === undefined)
ok('the vault lives under the DSH home', out.seam.dir === join(home, 'kybernos', 'vault'))
ok('start-up writes nothing and starts nothing (no folder, no key, no vault, no child)', !existsSync(join(home, 'kybernos')) && readdirSync(home).length === 0)

ok('key source: the owner\'s choice wins', pickKeySource({ KYBERNOS_VAULT_KEY_SOURCE: 'passphrase' }, 'darwin', true) === 'passphrase')
ok('key source: an unknown choice is ignored', pickKeySource({ KYBERNOS_VAULT_KEY_SOURCE: 'cloud' }, 'linux', false) === 'file')
ok('key source: Keychain on a Mac with the helper built, the file otherwise', pickKeySource({}, 'darwin', true) === 'keychain' && pickKeySource({}, 'darwin', false) === 'file' && pickKeySource({}, 'linux', true) === 'file')

const [a, b] = await Promise.all([out.seam.hands(), out.seam.hands()])
ok('two simultaneous calls to hands() share one child', a === b)
const row = await a.call('add', { kind: 'secret', name: 'n', secret: { value: 'value-1234' } })
ok('the vault is created on demand by Hands and works', row.kind === 'secret' && existsSync(join(home, 'kybernos', 'vault', 'vault.json')))
ok('the key file is made by Hands in the vault folder', existsSync(join(home, 'kybernos', 'vault', 'key')))
ok('the host never gets the secret from a list', !JSON.stringify(await a.call('list')).includes('value-1234'))
a.close()
ok('after Hands is gone, hands() starts a fresh one that sees the same vault', await (async () => { const c = await out.seam.hands(); return c !== a && (await c.call('list')).length === 1 })())
cleanups.forEach((off) => off())
ok('unloading removes the seam', globalThis[Symbol.for('kybernos.vault')] === undefined)
ok('the host entry imports no key store and no vault code', !/key-store\.mjs|vault-store|vault-crypto/.test(readFileSync(new URL('./index.js', import.meta.url), 'utf8').replace(/^\/\/.*$/gm, '')))
await new Promise((r) => setTimeout(r, 200))
rmSync(home, { recursive: true, force: true })
process.exit(failed === 0 ? 0 : 1)

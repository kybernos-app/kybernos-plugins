// The host entry never touches the disk at start-up, never throws, and publishes its seam (and removes it on unload).
//   node packages/kybernos-vault/test-host.mjs
import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

const home = mkdtempSync(join(tmpdir(), 'kbvault-host-'))
process.env.DSH_HOME = home
const { apply, name } = await import('./index.js')
const cleanups = []
const ctx = { effect: (fn) => { const off = fn(); if (typeof off === 'function') cleanups.push(off) } }

ok('apply does not throw with no ctx or a ctx without effect', apply(undefined) !== undefined && apply({}) !== undefined)
delete globalThis[Symbol.for('kybernos.vault')]
const out = apply(ctx)
ok('the bundle has its name', name === 'kybernos-vault')
ok('apply publishes the seam', out !== null && globalThis[Symbol.for('kybernos.vault')] === out.seam && out.seam.version === 1)
ok('the vault lives under the DSH home', out.seam.dir === join(home, 'kybernos', 'vault'))
ok('start-up writes nothing (no folder, no key, no vault)', !existsSync(join(home, 'kybernos')) && readdirSync(home).length === 0)

const vault = await out.seam.open()
ok('open() creates the vault on demand and it works', (await vault.add({ kind: 'secret', name: 'n', secret: { value: 'value-1234' } })).kind === 'secret' && existsSync(join(home, 'kybernos', 'vault', 'vault.json')))
ok('openUses() gives a ledger', typeof out.seam.openUses().run === 'function')
cleanups.forEach((off) => off())
ok('unloading removes the seam', globalThis[Symbol.for('kybernos.vault')] === undefined)
rmSync(home, { recursive: true, force: true })
process.exit(failed === 0 ? 0 : 1)

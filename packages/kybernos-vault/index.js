// kybernos-vault — host entry. Lot 1 is the core only: no route, no tool, no hook yet (the sign-in tools, the Vault page and the payment
// panel come in later lots of docs/dev/vault-and-payments-target.md). It never opens, creates or writes anything at start-up: the vault is
// opened on demand by the code that needs it, so a missing key or a damaged vault can never stop DSH from starting.
//
// It publishes one read-only seam for peer bundles: `globalThis[Symbol.for('kybernos.vault')]` = { version, dir, open }.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileKeyStore } from './key-store.mjs'
import { openVault } from './vault-store.mjs'
import { openUses } from './vault-uses.mjs'

export const name = 'kybernos-vault'

const vaultDir = () => join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', 'vault')

export function apply (ctx) {
  try {
    const dir = vaultDir()
    const seam = Object.freeze({
      version: 1,
      dir,
      // The default key store is the floor (a 0600 file); the stronger stores of lot 2 replace it. Never called at start-up.
      open: (options = {}) => openVault({ dir, keyStore: options.keyStore ?? fileKeyStore(join(dir, 'key')) }),
      openUses: () => openUses({ path: join(dir, 'uses.jsonl') })
    })
    globalThis[Symbol.for('kybernos.vault')] = seam
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') {
      ctx.effect(() => () => { if (globalThis[Symbol.for('kybernos.vault')] === seam) delete globalThis[Symbol.for('kybernos.vault')] }, 'kybernos-vault: seam')
    }
    return { seam }
  } catch (e) {
    console.log('[kybernos-vault] disabled: ' + String(e && e.message ? e.message : e))
    return null
  }
}

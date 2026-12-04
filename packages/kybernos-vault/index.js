// kybernos-vault — host entry. Lot 2: the vault is served by Hands, a process of its own that holds the key (hands.mjs). This entry
// holds NO key and opens nothing at start-up: a missing key, a damaged vault or a missing helper can never stop DSH from starting.
// The sign-in tools, the Vault page and the payment panel come in later lots of docs/dev/vault-and-payments-target.md.
//
// It publishes one read-only seam for peer bundles: `globalThis[Symbol.for('kybernos.vault')]` =
//   { version: 2, dir, keySource(), hands() }
// `hands()` starts Hands on first use (a child on stdio, or the socket named by KYBERNOS_HANDS_SOCKET) and gives its client:
// `client.call(op, params)`. A client whose Hands died is replaced by a new one on the next `hands()`; a request in flight is never replayed.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { connectHands, spawnHands } from './hands-client.mjs'
import { HELPER } from './key-store-keychain.mjs'
import { mountRoutes } from './host-routes.mjs'
import { mountTools } from './host-tools.mjs'

export const name = 'kybernos-vault'

const vaultDir = () => join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', 'vault')

const KEY_SOURCES = new Set(['file', 'env', 'passphrase', 'keychain'])

/** Where the master key lives: the owner's choice (KYBERNOS_VAULT_KEY_SOURCE), else the macOS Keychain when its helper is built, else a 0600 file. */
export function pickKeySource (env = process.env, platform = process.platform, helperBuilt = existsSync(HELPER)) {
  const wanted = env.KYBERNOS_VAULT_KEY_SOURCE
  if (typeof wanted === 'string' && KEY_SOURCES.has(wanted)) return wanted
  return platform === 'darwin' && helperBuilt ? 'keychain' : 'file'
}

export function apply (ctx) {
  try {
    const dir = vaultDir()
    let current = null
    let starting = null
    const hands = () => {
      if (current !== null && !current.client.gone) return Promise.resolve(current.client)
      if (starting !== null) return starting
      starting = (async () => {
        const socket = process.env.KYBERNOS_HANDS_SOCKET
        if (typeof socket === 'string' && socket !== '') {
          current = { client: await connectHands(socket), stop: () => {} }
        } else {
          const h = spawnHands({ dir, keySource: pickKeySource(), env: process.env.KYBERNOS_VAULT_KEY_SOURCE === 'env' && process.env.KYBERNOS_VAULT_KEY ? { KYBERNOS_VAULT_KEY: process.env.KYBERNOS_VAULT_KEY } : {} })
          current = { client: h.client, stop: h.stop }
        }
        return current.client
      })().finally(() => { starting = null })
      return starting
    }
    const seam = Object.freeze({ version: 2, dir, keySource: () => pickKeySource(), hands })
    globalThis[Symbol.for('kybernos.vault')] = seam
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        try { current?.stop() } catch (e) { /* already gone */ }
        current = null
        if (globalThis[Symbol.for('kybernos.vault')] === seam) delete globalThis[Symbol.for('kybernos.vault')]
      }, 'kybernos-vault: seam and Hands')
    }
    // Each half is mounted on its own: a failure in one never takes down the other, and never DSH itself.
    for (const [label, mount] of [['routes', mountRoutes], ['tools', mountTools]]) {
      try { mount(ctx, seam) } catch (e) { console.log('[kybernos-vault] ' + label + ' disabled: ' + String(e && e.message ? e.message : e)) }
    }
    return { seam }
  } catch (e) {
    console.log('[kybernos-vault] disabled: ' + String(e && e.message ? e.message : e))
    return null
  }
}

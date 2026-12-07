// kybernos-vault — the master key in the macOS Keychain, through the helper of `keychain-macos/` (never through `/usr/bin/security`, whose
// access list any program of the user shares). `{ id, configured, getKey() }` like the other stores. Creates the key on first use.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { KEY_BYTES, newKey } from './vault-crypto.mjs'

export const HELPER = fileURLToPath(new URL('./keychain-macos/build/kybernos-keychain', import.meta.url))
export const SERVICE = 'app.kybernos.vault'
export const ACCOUNT = 'master-key-v1'

const run = (helper, args, input) => new Promise((resolve, reject) => {
  const child = spawn(helper, args, { stdio: ['pipe', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', (d) => { out += d })
  child.on('error', () => reject(Object.assign(new Error('The macOS Keychain helper could not be started.'), { code: 'keychain_unavailable' })))
  child.on('close', (status) => resolve({ status, out }))
  child.stdin.end(input ?? '')
  setTimeout(() => child.kill(), 30_000).unref()
})

export function keychainKeyStore ({ helper = HELPER, service = SERVICE, account = ACCOUNT, platform = process.platform } = {}) {
  const args = (command) => [command, '--service', service, '--account', account]
  return {
    id: 'macos-keychain',
    get configured () { return platform === 'darwin' && existsSync(helper) },
    async getKey () {
      if (platform !== 'darwin') throw Object.assign(new Error('The macOS Keychain is unavailable here.'), { code: 'keychain_unavailable' })
      if (!existsSync(helper)) throw Object.assign(new Error('The Keychain helper is not built: run keychain-macos/build.sh.'), { code: 'keychain_unavailable' })
      const got = await run(helper, args('get'))
      if (got.status === 0) {
        const key = Buffer.from(got.out.trim(), 'base64')
        if (key.length !== KEY_BYTES) throw Object.assign(new Error('The vault key in the Keychain is not 32 bytes.'), { code: 'keychain_damaged' })
        return key
      }
      if (got.status !== 3) throw Object.assign(new Error('The macOS Keychain refused to give the vault key.'), { code: 'keychain_refused' })
      const key = newKey()
      const set = await run(helper, args('set'), key.toString('base64'))
      if (set.status === 4) { // another process made it in the meantime: use that one
        const again = await run(helper, args('get'))
        if (again.status === 0) return Buffer.from(again.out.trim(), 'base64')
      }
      if (set.status !== 0) { key.fill(0); throw Object.assign(new Error('The macOS Keychain could not save the vault key.'), { code: 'keychain_refused' }) }
      return key
    },
    /** Put back the key of a recovery kit (Hands checks first that it opens this vault): the item is replaced. */
    async restore (key) {
      if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) throw new Error('The vault key must be 32 bytes.')
      if (platform !== 'darwin' || !existsSync(helper)) throw Object.assign(new Error('The macOS Keychain is unavailable here.'), { code: 'keychain_unavailable' })
      await run(helper, args('delete'))
      const set = await run(helper, args('set'), key.toString('base64'))
      if (set.status !== 0) throw Object.assign(new Error('The macOS Keychain could not save the vault key.'), { code: 'keychain_refused' })
    },
    /** For the tests and for a reset by the owner: remove the item. */
    async remove () { return (await run(helper, args('delete'))).status === 0 }
  }
}

// kybernos-vault — where the master key lives. One small interface, `{ id, configured, getKey() }`, so that the stronger stores
// of lot 2 (a separate OS user on Linux, a native Keychain helper on macOS) replace these two without touching the vault.
//
// What is here is the floor, and it is honest about it: a file of mode 0600 only stops OTHER users. The model's shell runs as the
// same user, so on a machine where it can read that file the vault is protected against a stolen disk, not against the agent.
// The vault page says so until a store that closes that gap is active (docs/dev/vault-and-payments-target.md, section 5).
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { KEY_BYTES, newKey } from './vault-crypto.mjs'

const parseKey = (text) => {
  const key = Buffer.from(String(text).trim(), 'base64')
  if (key.length !== KEY_BYTES) throw new Error('The vault key is not 32 bytes.')
  return key
}

/** The key given by the environment (a deployment that injects it): never created, never written. */
export function envKeyStore (env = process.env, name = 'KYBERNOS_VAULT_KEY') {
  return {
    id: 'environment',
    configured: typeof env[name] === 'string' && env[name].trim() !== '',
    async getKey () {
      if (typeof env[name] !== 'string' || env[name].trim() === '') throw new Error('The vault key is not set.')
      return parseKey(env[name])
    }
  }
}

/** The key in a file of mode 0600. Created on first use when `create` is true; refused when another user could read it. */
export function fileKeyStore (path, { create = true } = {}) {
  let cached = null
  return {
    id: 'file',
    get configured () { return existsSync(path) },
    async getKey () {
      if (cached !== null) return Buffer.from(cached)
      if (!existsSync(path)) {
        if (!create) throw new Error('The vault key is missing.')
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
        const key = newKey()
        writeFileSync(path, key.toString('base64') + '\n', { mode: 0o600, flag: 'wx' })
        cached = key
        return Buffer.from(key)
      }
      if (process.platform !== 'win32' && (statSync(path).mode & 0o077) !== 0) {
        // The engine's own credentials file does the same: it refuses a file other users can read.
        try { chmodSync(path, 0o600) } catch (e) { /* the refusal below stands */ }
        if ((statSync(path).mode & 0o077) !== 0) throw new Error('The vault key file can be read by other users: chmod 600 it.')
      }
      cached = parseKey(readFileSync(path, 'utf8'))
      return Buffer.from(cached)
    }
  }
}

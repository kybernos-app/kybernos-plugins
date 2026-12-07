// kybernos-vault — where the master key lives. One small interface, `{ id, configured, getKey() }`, so that the stronger stores
// of lot 2 (a separate OS user on Linux, a native Keychain helper on macOS) replace these two without touching the vault.
//
// What is here is the floor, and it is honest about it: a file of mode 0600 only stops OTHER users. The model's shell runs as the
// same user, so on a machine where it can read that file the vault is protected against a stolen disk, not against the agent.
// The vault page says so until a store that closes that gap is active (docs/dev/vault-and-payments-target.md, section 5).
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomBytes, scryptSync } from 'node:crypto'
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
    },
    /** Put back the key of a recovery kit (Hands checks first that it opens this vault). The key it replaces is kept beside, `<file>.replaced-<time>`. */
    async restore (key) {
      if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) throw new Error('The vault key must be 32 bytes.')
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      if (existsSync(path)) renameSync(path, path + '.replaced-' + Date.now())
      const tmp = path + '.' + process.pid + '.tmp'
      writeFileSync(tmp, key.toString('base64') + '\n', { mode: 0o600 })
      renameSync(tmp, path)
      cached = Buffer.from(key)
    }
  }
}

/**
 * The key derived from a passphrase the owner types (scrypt, a random salt kept in `<dir>/kdf.json`). The key is never on disk: it
 * exists only in the memory of the process that unlocked it, so a shell that reads every file of the user finds nothing to open the
 * vault with. A wrong passphrase gives a wrong key, which the vault's own key check refuses (`wrong_key`); nothing is written.
 * Locked until `unlock(passphrase)`; `lock()` wipes the key from memory.
 */
export function passphraseKeyStore (dir, { cost = 2 ** 15 } = {}) {
  const file = join(dir, 'kdf.json')
  let key = null
  const params = () => {
    if (existsSync(file)) {
      const p = JSON.parse(readFileSync(file, 'utf8'))
      if (typeof p.salt !== 'string' || !Number.isInteger(p.N) || !Number.isInteger(p.r) || !Number.isInteger(p.p)) throw new Error('The passphrase settings are damaged.')
      return p
    }
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const fresh = { v: 1, salt: randomBytes(16).toString('base64'), N: cost, r: 8, p: 1 }
    writeFileSync(file, JSON.stringify(fresh), { mode: 0o600 })
    return fresh
  }
  return {
    id: 'passphrase',
    get configured () { return existsSync(file) },
    get locked () { return key === null },
    unlock (passphrase) {
      if (typeof passphrase !== 'string' || passphrase.length < 10) throw new Error('The passphrase must be at least 10 characters.')
      const p = params()
      key = scryptSync(passphrase.normalize('NFKC'), Buffer.from(p.salt, 'base64'), KEY_BYTES, { N: p.N, r: p.r, p: p.p, maxmem: 256 * 1024 * 1024 })
    },
    lock () { if (key !== null) key.fill(0); key = null },
    /** Open with the key of a recovery kit instead of the passphrase (a forgotten phrase). In memory only, like an unlock; the phrase is unchanged. */
    async restore (k) {
      if (!Buffer.isBuffer(k) || k.length !== KEY_BYTES) throw new Error('The vault key must be 32 bytes.')
      if (key !== null) key.fill(0)
      key = Buffer.from(k)
    },
    async getKey () {
      if (key === null) { const e = new Error('The vault is locked: enter the passphrase.'); e.code = 'locked'; throw e }
      return Buffer.from(key)
    }
  }
}

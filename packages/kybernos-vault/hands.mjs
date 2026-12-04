#!/usr/bin/env node
// kybernos-vault — the Hands process. Started by the host (stdio) or by a service manager (a Unix socket).
//
//   node hands.mjs --dir <vault folder> --key-source file|env|passphrase|keychain
//                  [--listen <socket path>[:agent|owner] ...] [--socket-gid <n>]
//
// With no `--listen` it serves its stdin/stdout: nothing else can reach it. With `--listen` it serves each socket with the profile
// named after the colon (`owner` by default; see `hands-server.mjs`) and the socket file is mode 0600, or 0660 with `--socket-gid`.
// The key is read here and nowhere else; nothing it prints (stdout is the protocol, stderr is for one-line status) holds a value.
import { chmodSync, chownSync, existsSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { createHandsServer, serveStream } from './hands-server.mjs'
import { envKeyStore, fileKeyStore, passphraseKeyStore } from './key-store.mjs'

const args = process.argv.slice(2)
const take = (flag) => { const out = []; for (let i = 0; i < args.length; i++) if (args[i] === flag && args[i + 1] !== undefined) out.push(args[i + 1]); return out }
const dir = take('--dir')[0]
const source = take('--key-source')[0] ?? 'file'
if (dir === undefined) { process.stderr.write('hands: --dir is required\n'); process.exit(2) }

const keyStoreFor = async () => {
  if (source === 'file') return fileKeyStore(join(dir, 'key'))
  if (source === 'env') return envKeyStore()
  if (source === 'passphrase') return passphraseKeyStore(dir)
  if (source === 'keychain') {
    const { keychainKeyStore } = await import('./key-store-keychain.mjs')
    return keychainKeyStore()
  }
  throw new Error('Unknown key source: ' + source)
}

const handle = createHandsServer({ dir, keyStore: await keyStoreFor() })
const listens = take('--listen')

if (listens.length === 0) {
  serveStream(process.stdin, process.stdout, handle, 'owner').done.then(() => process.exit(0))
} else {
  const gid = take('--socket-gid')[0]
  // No window between the creation of the socket file and its chmod where another user could connect (a socket needs the owner's x
  // bit as a folder would, so the mask is 077, or 007 when a group is meant to reach it).
  process.umask(gid !== undefined ? 0o007 : 0o077)
  for (const spec of listens) {
    const m = /^(.*?)(?::(agent|owner))?$/.exec(spec)
    const path = m[1]
    const profile = m[2] ?? 'owner'
    if (existsSync(path)) unlinkSync(path)
    const server = createServer((socket) => { serveStream(socket, socket, handle, profile) })
    server.listen(path, () => {
      chmodSync(path, gid !== undefined ? 0o660 : 0o600)
      if (gid !== undefined) chownSync(path, process.getuid(), Number(gid))
      process.stderr.write('hands: listening on ' + path + ' (' + profile + ')\n')
    })
  }
}

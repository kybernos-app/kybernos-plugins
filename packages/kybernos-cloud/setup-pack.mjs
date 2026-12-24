// ── « Your setup »: the file a setup travels in ─────────────────────────────────────────────────────────────────────
//
// A person's setup (agent teams, skills, lessons, workspaces, databases, automations) goes from one computer to another as ONE file, whether it is downloaded and imported by hand or
// sent straight to another computer of the account. This module is that file: writing it, checking it, sealing it with a passphrase, and cutting it in parts for the way. What goes in
// it is setup-store.mjs; how it is sent is setup-host.mjs.
//
//   KYBERNOS-SETUP\n
//   { "v": 1, "sealed": false }\n          a header line; a sealed file adds the salt and the cost of its key
//   <the body>                             gzip of: a 4-byte length, the manifest (JSON), then the bytes of each file the manifest lists, one after the other
//
// A sealed body is the same gzip cut in frames of 1 MB, each one `[4-byte length][AES-256-GCM of the frame]`. The key is scrypt of the passphrase with a fresh salt, so a frame's number
// is a safe nonce; the header, the number and « last frame or not » are authenticated with each frame, so a frame moved, repeated, dropped or cut off is refused.
//
// Everything streams through the disk: a database of several hundred MB is never held in memory. Reading is suspicious of the file: the sizes are bounded before they are believed, a
// path cannot leave the folder it is opened in, and each file's digest is checked. Needs only Node's own modules.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

export const SETUP_FORMAT = 'kybernos-setup/1'
export const SETUP_EXT = '.kybernos'
/** What one setup may weigh, opened: past it the person is told to choose less. */
export const SETUP_MAX_BYTES = 500 * 1024 * 1024
export const SETUP_FILES_MAX = 20000
const MANIFEST_MAX_BYTES = 16 * 1024 * 1024
/** A part on its way to another computer: under the server's 25 MB for one file. */
export const PART_BYTES = 24 * 1024 * 1024
export const PASSPHRASE_MIN = 12
const MAGIC = 'KYBERNOS-SETUP\n'
const FRAME = 1024 * 1024
const TAG = 16
const SCRYPT = { N: 1 << 16, r: 8, p: 1 }

export class SetupError extends Error {
  constructor (code) { super(code); this.code = code }
}
const fail = (code) => { throw new SetupError(code) }

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The folders a setup is made of; nothing else is written when one is opened. */
const TOPS = new Set(['teams', 'skills', 'lessons', 'dbs', 'data'])
/** Is this a path a setup may hold? Relative, plain names only, at most twelve deep, under one of the known folders. */
export const setupPath = (path) => {
  if (typeof path !== 'string' || path.length > 600) return false
  const parts = path.split('/')
  if (parts.length < 2 || parts.length > 12 || !TOPS.has(parts[0])) return false
  return parts.every((p) => p !== '' && p !== '.' && p !== '..' && !p.startsWith('.') && !/[\u0000-\u001f\u007f\\:*?"<>|]/u.test(p) && !/[. ]$/u.test(p) && p.length <= 200)
}

const keyOf = (passphrase, salt, cost) => new Promise((resolve, reject) => {
  scrypt(Buffer.from(String(passphrase).normalize('NFKC'), 'utf8'), salt, 32, { ...cost, maxmem: 256 * 1024 * 1024 }, (e, key) => (e ? reject(e) : resolve(key)))
})
const nonceOf = (n) => { const b = Buffer.alloc(12); b.writeBigUInt64BE(BigInt(n), 4); return b }
const aadOf = (header, n, last) => Buffer.concat([Buffer.from(header, 'utf8'), nonceOf(n), Buffer.from([last ? 1 : 0])])

/** Cuts a stream in chunks of exactly `size` (the last one shorter), each with whether it is the last. */
async function * frames (source, size) {
  let held = []
  let have = 0
  for await (const chunk of source) {
    held.push(chunk)
    have += chunk.length
    // Strictly more than a frame: what is left is never empty, so the last frame always knows it is the last.
    while (have > size) {
      const all = Buffer.concat(held)
      yield { bytes: all.subarray(0, size), last: false }
      const rest = all.subarray(size)
      held = [rest]
      have = rest.length
    }
  }
  yield { bytes: Buffer.concat(held), last: true }
}

const seal = (key, header) => async function * (source) {
  let n = 0
  for await (const { bytes, last } of frames(source, FRAME)) {
    const c = createCipheriv('aes-256-gcm', key, nonceOf(n))
    c.setAAD(aadOf(header, n, last))
    const out = Buffer.concat([c.update(bytes), c.final(), c.getAuthTag()])
    yield Buffer.concat([u32(out.length), out])
    n += 1
  }
}

const unseal = (key, header) => async function * (source) {
  let held = Buffer.alloc(0)
  let n = 0
  let closed = false
  const open = (body, last) => {
    const d = createDecipheriv('aes-256-gcm', key, nonceOf(n))
    d.setAAD(aadOf(header, n, last))
    d.setAuthTag(body.subarray(body.length - TAG))
    return Buffer.concat([d.update(body.subarray(0, body.length - TAG)), d.final()])
  }
  for await (const chunk of source) {
    held = held.length === 0 ? chunk : Buffer.concat([held, chunk])
    for (;;) {
      if (held.length < 4) break
      const size = held.readUInt32BE(0)
      if (size < TAG || size > FRAME + TAG) fail(n === 0 ? 'not_a_setup' : 'damaged')
      if (held.length < 4 + size) break
      if (closed) fail('damaged')
      const body = held.subarray(4, 4 + size)
      held = held.subarray(4 + size)
      let bytes = null
      try { bytes = open(body, false) } catch (e) {
        try { bytes = open(body, true); closed = true } catch (e2) { fail(n === 0 ? 'passphrase_wrong' : 'damaged') }
      }
      n += 1
      yield bytes
    }
  }
  if (!closed || held.length > 0) fail('damaged')
}

/** The digest and size of a file, read as a stream. */
export async function digestFile (file) {
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(file)) { hash.update(chunk); size += chunk.length }
  return { size, sha256: hash.digest('hex') }
}

/**
 * Writes a setup to `file`. `manifest` is what setup-store.mjs collected, `entries` its files `[{ path, size, sha256, bytes | abs }]` in the order they are written. A file that changed since
 * it was collected stops the writing (`changed`): a setup is one moment, never two halves. `{ size }`: what the file weighs.
 */
export async function writeSetup ({ file, manifest, entries, passphrase }) {
  const sealed = typeof passphrase === 'string' && passphrase !== ''
  const salt = sealed ? randomBytes(16) : null
  const header = JSON.stringify(sealed ? { v: 1, sealed: true, salt: salt.toString('base64'), ...SCRYPT } : { v: 1, sealed: false }) + '\n'
  const listed = { ...manifest, format: SETUP_FORMAT, files: entries.map((e) => ({ path: e.path, size: e.size, sha256: e.sha256 })) }
  const head = Buffer.from(JSON.stringify(listed), 'utf8')
  const total = entries.reduce((n, e) => n + e.size, 0)
  if (head.length > MANIFEST_MAX_BYTES || total > SETUP_MAX_BYTES || entries.length > SETUP_FILES_MAX) fail('too_large')
  const body = async function * () {
    yield Buffer.concat([u32(head.length), head])
    for (const e of entries) {
      if (e.bytes !== undefined) { if (e.bytes.length > 0) yield e.bytes; continue }
      const hash = createHash('sha256')
      let size = 0
      for await (const chunk of createReadStream(e.abs)) { size += chunk.length; if (size > e.size) fail('changed'); hash.update(chunk); yield chunk }
      if (size !== e.size || hash.digest('hex') !== e.sha256) fail('changed')
    }
  }
  const key = sealed ? await keyOf(passphrase, salt, SCRYPT) : null
  await fsp.mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.part'
  try {
    const out = createWriteStream(tmp, { mode: 0o600 })
    out.write(MAGIC + header)
    const steps = [Readable.from(body(), { objectMode: false }), createGzip({ level: 6 })]
    if (sealed) steps.push(seal(key, MAGIC + header))
    await pipeline(...steps, out)
    await fsp.rename(tmp, file)
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => null)
    throw e
  }
  return { size: (await fsp.stat(file)).size }
}

/** The header of a file: `{ sealed, start, header, salt?, cost? }`. Refuses what is not a setup, and one made by a newer Kybernos. */
export async function readHeader (file) {
  const fd = await fsp.open(file, 'r')
  let head
  try {
    const b = Buffer.alloc(1024)
    const { bytesRead } = await fd.read(b, 0, b.length, 0)
    head = b.subarray(0, bytesRead).toString('latin1')
  } finally { await fd.close() }
  if (!head.startsWith(MAGIC)) fail('not_a_setup')
  const end = head.indexOf('\n', MAGIC.length)
  if (end < 0) fail('not_a_setup')
  let h = null
  try { h = JSON.parse(head.slice(MAGIC.length, end)) } catch (e) { fail('not_a_setup') }
  if (!plain(h) || !Number.isInteger(h.v)) fail('not_a_setup')
  if (h.v !== 1) fail('newer_version')
  const base = { sealed: h.sealed === true, start: end + 1, header: head.slice(0, end + 1) }
  if (!base.sealed) return base
  const salt = Buffer.from(String(h.salt || ''), 'base64')
  // The cost is read from the file, so it is bounded: a file must not be able to ask for the whole memory of the computer.
  const okCost = [1 << 14, 1 << 15, 1 << 16, 1 << 17].includes(h.N) && h.r === 8 && h.p === 1
  if (salt.length !== 16 || !okCost) fail('not_a_setup')
  return { ...base, salt, cost: { N: h.N, r: h.r, p: h.p } }
}

/** The manifest as the rest may use it: its files checked (path, size, digest, none twice), its total bounded. */
const checkManifest = (m, maxBytes) => {
  if (!plain(m) || typeof m.format !== 'string' || !Array.isArray(m.files)) fail('not_a_setup')
  if (m.format !== SETUP_FORMAT) fail('newer_version')
  if (m.files.length > SETUP_FILES_MAX) fail('too_large')
  const seen = new Set()
  let total = 0
  for (const f of m.files) {
    if (!plain(f) || !setupPath(f.path) || !Number.isInteger(f.size) || f.size < 0 || !/^[0-9a-f]{64}$/.test(String(f.sha256))) fail('damaged')
    // Two names that differ by their case are one file on a Mac or on Windows.
    const key = f.path.toLowerCase()
    if (seen.has(key)) fail('damaged')
    seen.add(key)
    total += f.size
  }
  if (total > maxBytes) fail('too_large')
  return m
}

/**
 * Opens a setup into the empty folder `dir`, every file checked, and returns its manifest. Nothing is left in `dir` when it fails. Throws a SetupError: `not_a_setup`, `newer_version`,
 * `passphrase_needed`, `passphrase_wrong`, `damaged`, `too_large`.
 */
export async function openSetup ({ file, dir, passphrase, maxBytes = SETUP_MAX_BYTES }) {
  const h = await readHeader(file)
  if (h.sealed && (typeof passphrase !== 'string' || passphrase === '')) fail('passphrase_needed')
  const key = h.sealed ? await keyOf(passphrase, h.salt, h.cost) : null
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 })
  let manifest = null
  const sink = async (source) => {
    let need = 4
    let step = 'length'
    let held = []
    let have = 0
    let at = -1
    let fd = null
    let hash = null
    let left = 0
    const next = async () => {
      // Moves to the next file; the empty ones are made on the way.
      for (;;) {
        if (fd !== null) {
          await fd.close(); fd = null
          if (hash.digest('hex') !== manifest.files[at].sha256) fail('damaged')
        }
        at += 1
        if (at >= manifest.files.length) { step = 'end'; return }
        const f = manifest.files[at]
        const target = join(dir, ...f.path.split('/'))
        await fsp.mkdir(dirname(target), { recursive: true, mode: 0o700 })
        fd = await fsp.open(target, 'wx', 0o600)
        hash = createHash('sha256')
        left = f.size
        if (left > 0) { step = 'file'; return }
      }
    }
    const take = () => { const all = Buffer.concat(held); held = [all.subarray(need)]; have = all.length - need; return all.subarray(0, need) }
    try {
      for await (const chunk of source) {
        let bytes = chunk
        while (bytes.length > 0) {
          if (step === 'end') fail('damaged')
          if (step === 'file') {
            const piece = bytes.subarray(0, left)
            await fd.write(piece)
            hash.update(piece)
            left -= piece.length
            bytes = bytes.subarray(piece.length)
            if (left === 0) await next()
            continue
          }
          held.push(bytes)
          have += bytes.length
          bytes = Buffer.alloc(0)
          if (step === 'length' && have >= need) {
            const size = take().readUInt32BE(0)
            if (size < 2 || size > MANIFEST_MAX_BYTES) fail('not_a_setup')
            need = size
            step = 'manifest'
          }
          if (step === 'manifest' && have >= need) {
            let m = null
            try { m = JSON.parse(take().toString('utf8')) } catch (e) { fail('damaged') }
            manifest = checkManifest(m, maxBytes)
            bytes = held[0]
            held = []
            have = 0
            await next()
          }
        }
      }
      if (step !== 'end') fail('damaged')
    } finally { if (fd !== null) await fd.close().catch(() => null) }
  }
  try {
    const steps = [createReadStream(file, { start: h.start })]
    if (h.sealed) steps.push(unseal(key, h.header))
    await pipeline(...steps, createGunzip(), sink)
  } catch (e) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => null)
    if (e instanceof SetupError) throw e
    // What zlib says of a body that is cut or altered is not for a person.
    if (e !== null && typeof e === 'object' && typeof e.code === 'string' && /^(Z_|ERR_|ZLIB)/.test(e.code)) throw new SetupError('damaged')
    throw e
  }
  return manifest
}

/** The name of a part on its way: `<id>` is the copy's. */
export const partName = (id, n) => 'kybernos-setup-' + id + '.part' + String(n + 1).padStart(2, '0')

/** Cuts `file` in parts written to `dir`: `[{ name, abs, size, sha256 }]`. */
export async function splitSetup ({ file, dir, id, partBytes = PART_BYTES }) {
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 })
  const { size } = await fsp.stat(file)
  const parts = []
  for (let from = 0; from < size; from += partBytes) {
    const name = partName(id, parts.length)
    const abs = join(dir, name)
    await pipeline(createReadStream(file, { start: from, end: Math.min(size, from + partBytes) - 1 }), createWriteStream(abs, { mode: 0o600 }))
    parts.push({ name, abs, ...(await digestFile(abs)) })
  }
  return parts
}

/** Puts `count` parts of `dir` back together as `file`, and checks the whole: `missing_part` or `damaged` when it is not the file that was cut. */
export async function joinSetup ({ dir, id, count, sha256, file }) {
  await fsp.rm(file, { force: true })
  for (let n = 0; n < count; n += 1) {
    const part = join(dir, partName(id, n))
    try { await fsp.access(part) } catch (e) { fail('missing_part') }
    await pipeline(createReadStream(part), createWriteStream(file, { flags: 'a', mode: 0o600 }))
  }
  if ((await digestFile(file)).sha256 !== sha256) { await fsp.rm(file, { force: true }); fail('damaged') }
}

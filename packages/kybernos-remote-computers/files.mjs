// The files that travel between a chat's folder and a remote computer, of any kind and up to 2 GB each: never held in memory, never from or to outside the folder,
// and a file that looks like a secret stays here (the rules of mission-files.mjs, shared with the cloud computer).
import { createWriteStream, openAsBlob } from 'node:fs'
import { lstat, mkdir, readFile, realpath, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { FILES_MAX, safeName, secretName, secretText } from './mission-files.mjs'

export const FILE_MAX = 2 * 1024 ** 3
export const TOTAL_MAX = 5 * 1024 ** 3
const SCAN_MAX = 1024 * 1024

const inside = (root, path) => { const rel = relative(root, path); return rel !== '' && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel) }

/** Which of `paths` may leave the folder `root`: `{ files: [{ path, real, size }], left: [{ path, why }] }`. `path` is relative to the folder, with `/`. */
export const pick = async (root, paths, { fileMax = FILE_MAX, totalMax = TOTAL_MAX } = {}) => {
  const files = []
  const left = []
  let total = 0
  let realRoot = null
  try { realRoot = await realpath(root) } catch (e) { /* no folder */ }
  for (const raw of Array.isArray(paths) ? paths : []) {
    const shown = typeof raw === 'string' ? raw.slice(0, 300) : ''
    const stay = (why) => left.push({ path: shown, why })
    if (shown === '' || realRoot === null) { stay('missing'); continue }
    let real
    let st
    try { real = await realpath(resolve(realRoot, raw)); st = await stat(real) } catch (e) { stay(inside(realRoot, resolve(realRoot, raw)) ? 'missing' : 'outside'); continue }
    if (!inside(realRoot, real)) { stay('outside'); continue }
    if (!st.isFile()) { stay('not_a_file'); continue }
    if (secretName(real) || secretName(raw)) { stay('secret'); continue }
    if (st.size > fileMax) { stay('too_large'); continue }
    if (files.length >= FILES_MAX) { stay('too_many'); continue }
    if (total + st.size > totalMax) { stay('too_much'); continue }
    if (st.size <= SCAN_MAX && secretText(await readFile(real))) { stay('secret'); continue }
    total += st.size
    files.push({ path: relative(realRoot, real).split(sep).join('/'), real, size: st.size })
  }
  return { files, left }
}

/** A file of the disk as a Blob that is read while it is sent. */
export const blobOf = (path) => openAsBlob(path)

/** The folder the files of a computer come back to, under `remote/` of the chat's folder; null when that is not a plain folder inside it (a link would lead elsewhere). */
export const backFolder = async (root, name) => {
  const realRoot = await realpath(root)
  const dir = join(realRoot, 'remote', safeName(name) ?? 'computer')
  await mkdir(dir, { recursive: true })
  return (await realpath(dir)) === dir ? dir : null
}

const exists = async (path) => { try { await lstat(path); return true } catch (e) { return false } }

/** Writes a download under `dir` with its own file name, never over another file: `{ path, size }`. Over `max` bytes: an error with code `too_large`, and nothing is left behind. */
export const save = async (dir, remotePath, body, { max = FILE_MAX, signal } = {}) => {
  const name = safeName(remotePath) ?? 'file'
  const dot = name.lastIndexOf('.')
  let path = join(dir, name)
  for (let i = 2; await exists(path); i += 1) path = join(dir, dot > 0 ? name.slice(0, dot) + ' (' + i + ')' + name.slice(dot) : name + ' (' + i + ')')
  const part = join(dirname(path), '.' + basename(path) + '.part')
  let size = 0
  const count = async function * (source) {
    for await (const chunk of source) {
      size += chunk.length
      if (size > max) throw Object.assign(new Error('too large'), { code: 'too_large' })
      yield chunk
    }
  }
  try {
    await pipeline(Readable.fromWeb(body), count, createWriteStream(part, { mode: 0o600 }), { signal })
    await rename(part, path)
  } catch (e) { await rm(part, { force: true }); throw e }
  return { path, size }
}

const WHY = { outside: 'outside the chat\'s folder', missing: 'not found', not_a_file: 'a folder, not a file: zip it', secret: 'looks like a secret', too_large: 'over 2 GB', too_many: 'more than 20 files at once', too_much: 'over 5 GB at once', failed: 'the transfer failed' }
export const leftLine = (left) => left.map((l) => l.path + ' (' + (WHY[l.why] ?? l.why) + ')').join(', ')

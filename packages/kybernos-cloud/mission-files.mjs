// The files of a mission handed to a cloud computer (step 2, 2026-12-08): what may travel and what stays where it is. Used on both sides: by the plugin on the person's
// own computer (the files that go) and by the cloud computer's runner (the files that come back). services/computer-image/mission-files.mjs is the same file, byte for byte
// (test-mission-files.mjs checks it). Pure: the file system is handed in, nothing here reads the disk on its own.
import { createHash } from 'node:crypto'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'

export const FILE_MAX_BYTES = 25 * 1024 * 1024
export const MISSION_MAX_BYTES = 100 * 1024 * 1024
export const FILES_MAX = 20
/** A text file is looked into for a key only up to this size; a bigger one is judged by its name alone. */
const SCAN_MAX_BYTES = 1024 * 1024

/** Names that hold secrets by what they are: they never leave the machine they are on, whatever the mission says. */
const SECRET_NAMES = [
  /^\.env(\..*)?$/i, /\.pem$/i, /\.key$/i, /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i, /\.tfvars(\.json)?$/i, /credential/i, /\.p12$/i, /\.pfx$/i,
  /^\.npmrc$/i, /^\.pypirc$/i, /^\.netrc$/i, /^\.git-credentials$/i, /\.kdbx$/i, /^secrets?\.(json|ya?ml|toml)$/i, /\.keystore$/i, /\.jks$/i,
]
/** Keys that are recognisable in a file's text (a private key block, the usual provider tokens). */
const SECRET_TEXT = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/, /\b[rs]k_(live|test)_[0-9a-zA-Z]{16,}/, /\bsk-[A-Za-z0-9_-]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/, /\bAIza[0-9A-Za-z_-]{35}\b/, /\bglpat-[A-Za-z0-9_-]{20,}/,
]

export const secretName = (name) => typeof name === 'string' && SECRET_NAMES.some((re) => re.test(basename(name)))

/** Does this content carry a key? Only a text file up to 1 MB is looked into (a NUL in the first 8 KB says it is not text). */
export const secretText = (bytes) => {
  if (!bytes || bytes.length === 0 || bytes.length > SCAN_MAX_BYTES) return false
  const head = bytes.subarray(0, 8192)
  if (head.includes(0)) return false
  const text = Buffer.from(bytes).toString('utf8')
  return SECRET_TEXT.some((re) => re.test(text))
}

/** The file name a file travels under: its own name, plain (no folder, no control character, at most 200 characters), or null when nothing plain is left. */
export const safeName = (name) => {
  if (typeof name !== 'string') return null
  const plain = basename(name.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, '').trim().slice(0, 200)
  if (plain === '' || plain === '.' || plain === '..' || plain.includes('/')) return null
  return plain
}

/** Two files of one mission never share a name: the second `notes.txt` becomes `notes (2).txt`. */
export const uniqueName = (name, taken) => {
  if (!taken.has(name)) { taken.add(name); return name }
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let i = 2; ; i += 1) {
    const next = stem + ' (' + i + ')' + ext
    if (!taken.has(next)) { taken.add(next); return next }
  }
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const inside = (root, path) => {
  const rel = relative(root, path)
  return rel === '' ? false : !(rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
}

/**
 * The files of `paths` that may travel from `root` (a chat's working folder, or a mission's `out` folder on the computer), read once, with what stays and why:
 * `outside` (not in the folder, also through a link), `missing`, `not_a_file` (a folder: zip it), `secret` (by its name or a key in its text), `too_large` (over 25 MB),
 * `too_many` (past 20) and `mission_too_large` (past 100 MB in all). io: `{ realpath, stat, readFile }` (node:fs/promises). Never throws.
 */
export async function pickFiles ({ root, paths, io }) {
  const files = []
  const left = []
  const taken = new Set()
  let total = 0
  let realRoot = null
  try { realRoot = await io.realpath(root) } catch (e) { realRoot = null }
  for (const raw of Array.isArray(paths) ? paths : []) {
    const shown = typeof raw === 'string' ? raw.slice(0, 300) : ''
    if (shown === '' || realRoot === null) { left.push({ path: shown, why: realRoot === null ? 'missing' : 'outside' }); continue }
    const asked = resolve(root, raw)
    let real = null
    try { real = await io.realpath(asked) } catch (e) { left.push({ path: shown, why: inside(resolve(root), asked) ? 'missing' : 'outside' }); continue }
    if (!inside(realRoot, real)) { left.push({ path: shown, why: 'outside' }); continue }
    let st = null
    try { st = await io.stat(real) } catch (e) { left.push({ path: shown, why: 'missing' }); continue }
    if (!st.isFile()) { left.push({ path: shown, why: 'not_a_file' }); continue }
    if (secretName(real)) { left.push({ path: shown, why: 'secret' }); continue }
    if (st.size > FILE_MAX_BYTES) { left.push({ path: shown, why: 'too_large' }); continue }
    if (files.length >= FILES_MAX) { left.push({ path: shown, why: 'too_many' }); continue }
    if (total + st.size > MISSION_MAX_BYTES) { left.push({ path: shown, why: 'mission_too_large' }); continue }
    let bytes = null
    try { bytes = await io.readFile(real) } catch (e) { left.push({ path: shown, why: 'missing' }); continue }
    if (secretText(bytes)) { left.push({ path: shown, why: 'secret' }); continue }
    const name = safeName(real)
    if (name === null) { left.push({ path: shown, why: 'not_a_file' }); continue }
    total += bytes.length
    files.push({ path: shown, name: uniqueName(name, taken), size: bytes.length, sha256: sha256(bytes), bytes })
  }
  return { files, left }
}

/** The regular files under `dir`, three levels deep at most and 200 at most, as paths relative to it (what a mission's `out` folder holds). io: `{ readdir }`. */
export async function listFiles (dir, io, depth = 3) {
  const out = []
  const walk = async (rel, level) => {
    if (level > depth || out.length >= 200) return
    let entries = []
    try { entries = await io.readdir(rel === '' ? dir : resolve(dir, rel), { withFileTypes: true }) } catch (e) { return }
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (out.length >= 200) return
      const next = rel === '' ? e.name : rel + '/' + e.name
      if (e.isDirectory()) await walk(next, level + 1)
      else if (e.isFile()) out.push(next)
    }
  }
  await walk('', 1)
  return out
}

/** What stays, said in one line for the person: « .env (secret), big.zip (over 25 MB) ». */
const WHY = { outside: 'outside the folder', missing: 'not found', not_a_file: 'a folder, not a file', secret: 'looks like a secret', too_large: 'over 25 MB', too_many: 'more than 20 files', mission_too_large: 'over 100 MB in all', refused: 'refused by the server' }
export const leftLine = (left) => (Array.isArray(left) ? left : []).map((l) => (l.path || '?') + ' (' + (WHY[l.why] || l.why) + ')').join(', ')

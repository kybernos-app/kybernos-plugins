// Filing in Kaby's knowledge folder (`kaby_file`): the one tool that WRITES there. The folder is the person's own place on this computer, read by `kaby_knowledge` (kyby-knowledge.mjs)
// and shown by the Documents page; a photo or a file sent in the chat only appears there once Kaby has filed it. Pure and dependency-free: the folder is given, so that it is tested without DSH.
//
// What it will do: save a file (copy a file the person sent, or write a note from text), make a folder, move or rename a file INSIDE the folder.
// What it will never do: overwrite (a taken name gets « (2) »), delete, leave the folder (`..`, an absolute path, a link), write a hidden or secret-looking name, an executable, a folder
// deeper than 4 levels (the listing stops there), a file over 20 MB, or more than 500 files in all. The call is ASKED in the chat (index.js, NATIVE_ASK_TOOLS): this module is the second wall.
import { copyFileSync, constants, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, sep } from 'node:path'

export const MAX_FOLDER_DEPTH = 4
export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const MAX_NOTE_CHARS = 200_000
export const MAX_FILES = 500
const MAX_PART = 120
const MAX_PATH = 400

const SECRET = /^(\.env.*|.*\.key|.*\.pem|\.credentials.*|id_rsa.*|id_ed25519.*|kyby-mandate.*)$/iu
const BLOCKED_EXT = new Set(['.sh', '.bash', '.zsh', '.command', '.exe', '.bat', '.cmd', '.com', '.msi', '.app', '.dmg', '.pkg', '.scpt', '.jar', '.ps1', '.vbs'])
// A source the person cannot have meant: the places a machine keeps its keys. Friction, not a wall: the question put to the person is the wall.
const KEY_DIRS = new Set(['.ssh', '.aws', '.gnupg', '.kube', 'Keychains'])

const fail = (text) => ({ ok: false, text })

/** A relative folder or file path as clean parts, or a reason string. */
export function cleanParts (rel, { allowEmpty = false } = {}) {
  if (rel === undefined || rel === null || rel === '') return allowEmpty ? [] : 'a name is needed'
  if (typeof rel !== 'string' || rel.includes('\0') || rel.length > MAX_PATH) return 'that path is not valid'
  const norm = rel.replace(/\\/gu, '/')
  if (norm.startsWith('/') || /^[A-Za-z]:/u.test(norm)) return 'the path must be inside the folder, not absolute'
  const parts = norm.split('/').map((x) => x.trim()).filter((x) => x !== '' && x !== '.')
  if (parts.length === 0) return allowEmpty ? [] : 'a name is needed'
  for (const p of parts) {
    if (p === '..') return 'the path may not climb out of the folder'
    if (p.startsWith('.')) return 'a name may not start with a dot'
    if (SECRET.test(p)) return 'that name looks like a secret and is not filed'
    if (p.length > MAX_PART) return 'a name is too long (' + MAX_PART + ' characters at most)'
  }
  return parts
}

/** A file name from whatever the model or the person gave: no slashes, no control characters. */
export const safeName = (name) => String(name ?? '').replace(/[\\/\0-\x1f]/gu, '-').replace(/\s+/gu, ' ').trim().slice(0, MAX_PART)

const realRoot = (root) => { mkdirSync(root, { recursive: true, mode: 0o700 }); return realpathSync(root) }

/** The folder `parts` inside the real root, created on the way, each step checked to stay inside (a link in the way is refused). */
function ensureFolder (base, parts, create) {
  let cur = base
  for (const p of parts) {
    const next = join(cur, p)
    let st = null
    try { st = lstatSync(next) } catch (e) { st = null }
    if (st === null) {
      if (!create) return null
      mkdirSync(next, { mode: 0o700 })
    } else if (st.isSymbolicLink() || !st.isDirectory()) return null
    cur = next
  }
  const real = realpathSync(cur)
  return real === base || real.startsWith(base + sep) ? real : null
}

/** A name that is free in `dir`: the one asked, else « name (2).ext », « name (3).ext »… */
function freeName (dir, name) {
  if (!existsSync(join(dir, name))) return name
  const ext = extname(name)
  const stem = ext === '' ? name : name.slice(0, -ext.length)
  for (let i = 2; i < 1000; i += 1) {
    const candidate = stem + ' (' + i + ')' + ext
    if (!existsSync(join(dir, candidate))) return candidate
  }
  return null
}

function countFiles (dir, depth = 0) {
  let n = 0
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch (e) { return 0 }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    if (e.isDirectory() && depth < MAX_FOLDER_DEPTH) n += countFiles(join(dir, e.name), depth + 1)
    else if (e.isFile()) n += 1
  }
  return n
}

const nameOk = (name) => {
  if (name === '' || name === '.' || name === '..' || name.startsWith('.')) return 'a file name may not be empty or start with a dot'
  if (SECRET.test(name)) return 'that name looks like a secret and is not filed'
  if (BLOCKED_EXT.has(extname(name).toLowerCase())) return 'programs and scripts are not filed here'
  return null
}

/** Where a file the person sent is: an absolute path of a regular file, not a link, not in the places keys live, not already in the folder. */
function sourceOf (from, base) {
  if (typeof from !== 'string' || from === '' || from.includes('\0') || !isAbsolute(from)) return { reason: '`from` must be the full path of a file' }
  let st
  try { st = lstatSync(from) } catch (e) { return { reason: 'that file is not there' } }
  if (st.isSymbolicLink() || !st.isFile()) return { reason: 'that is not a plain file' }
  if (st.size > MAX_FILE_BYTES) return { reason: 'that file is over ' + MAX_FILE_BYTES / 1024 / 1024 + ' MB' }
  const parts = from.split(/[\\/]/u)
  if (parts.some((x) => KEY_DIRS.has(x)) || SECRET.test(basename(from))) return { reason: 'that file is not one to file here' }
  let real
  try { real = realpathSync(from) } catch (e) { return { reason: 'that file is not there' } }
  if (real.startsWith(base + sep)) return { reason: 'that file is already in the folder: use move' }
  return { real, size: st.size }
}

/** Saves a file: `from` is copied, or `text` written; into `folder` (made if needed) under `name`. */
export function saveFile (root, { from, text, name, folder }) {
  const base = realRoot(root)
  const dest = cleanParts(folder, { allowEmpty: true })
  if (typeof dest === 'string') return fail('Not filed: ' + dest + '.')
  if (dest.length > MAX_FOLDER_DEPTH) return fail('Not filed: folders go ' + MAX_FOLDER_DEPTH + ' levels deep at most.')
  const haveText = typeof text === 'string' && text !== ''
  const haveFrom = typeof from === 'string' && from !== ''
  if (haveText === haveFrom) return fail('Not filed: give either `from` (the path of a file to copy) or `text` (the words of a note), not both and not neither.')
  let source = null
  if (haveFrom) {
    source = sourceOf(from, base)
    if (source.reason !== undefined) return fail('Not filed: ' + source.reason + '.')
  } else if (text.length > MAX_NOTE_CHARS) return fail('Not filed: a note is ' + MAX_NOTE_CHARS + ' characters at most.')
  let fileName = safeName(name)
  if (fileName === '' && haveFrom) fileName = safeName(basename(from))
  if (fileName === '') return fail('Not filed: a note needs a `name`.')
  if (!haveFrom && extname(fileName) === '') fileName += '.md'
  const bad = nameOk(fileName)
  if (bad !== null) return fail('Not filed: ' + bad + '.')
  if (countFiles(base) >= MAX_FILES) return fail('Not filed: the folder already holds ' + MAX_FILES + ' files.')
  const dir = ensureFolder(base, dest, true)
  if (dir === null) return fail('Not filed: that folder cannot be used.')
  const final = freeName(dir, fileName)
  if (final === null) return fail('Not filed: too many files with that name.')
  const target = join(dir, final)
  try {
    if (haveFrom) copyFileSync(source.real, target, constants.COPYFILE_EXCL)
    else writeFileSync(target, text, { flag: 'wx', mode: 0o600 })
  } catch (e) { return fail('Not filed: the file could not be written.') }
  const shown = [...dest, final].join('/')
  return { ok: true, path: shown, text: 'Filed: ' + shown + (final !== fileName ? ' (the name was taken, so it was numbered)' : '') + '.' }
}

/** Makes a folder (and the ones above it). */
export function makeFolder (root, { folder }) {
  const base = realRoot(root)
  const parts = cleanParts(folder)
  if (typeof parts === 'string') return fail('No folder made: ' + parts + '.')
  if (parts.length > MAX_FOLDER_DEPTH) return fail('No folder made: folders go ' + MAX_FOLDER_DEPTH + ' levels deep at most.')
  const dir = ensureFolder(base, parts, true)
  return dir === null ? fail('No folder made: that path cannot be used.') : { ok: true, path: parts.join('/'), text: 'Folder ready: ' + parts.join('/') + '.' }
}

/** Moves or renames a FILE inside the folder: `path` is where it is, `folder` the folder it goes to (kept if absent), `name` its new name (kept if absent). Never over another file. */
export function moveFile (root, { path, folder, name }) {
  const base = realRoot(root)
  const from = cleanParts(path)
  if (typeof from === 'string') return fail('Not moved: ' + from + '.')
  let src
  try { src = realpathSync(join(base, ...from)) } catch (e) { return fail('Not moved: that file is not in the folder.') }
  let st
  try { st = lstatSync(join(base, ...from)) } catch (e) { return fail('Not moved: that file is not in the folder.') }
  if (!src.startsWith(base + sep) || st.isSymbolicLink() || !st.isFile()) return fail('Not moved: only plain files inside the folder can be moved.')
  const toParts = folder === undefined || folder === null ? from.slice(0, -1) : cleanParts(folder, { allowEmpty: true })
  if (typeof toParts === 'string') return fail('Not moved: ' + toParts + '.')
  if (toParts.length > MAX_FOLDER_DEPTH) return fail('Not moved: folders go ' + MAX_FOLDER_DEPTH + ' levels deep at most.')
  const newName = name === undefined || name === null || name === '' ? from[from.length - 1] : safeName(name)
  const bad = nameOk(newName)
  if (bad !== null) return fail('Not moved: ' + bad + '.')
  const dir = ensureFolder(base, toParts, true)
  if (dir === null) return fail('Not moved: that folder cannot be used.')
  if (join(dir, newName) === src) return { ok: true, path: from.join('/'), text: 'It is already there: ' + from.join('/') + '.' }
  const final = freeName(dir, newName)
  if (final === null) return fail('Not moved: too many files with that name.')
  try { renameSync(src, join(dir, final)) } catch (e) { return fail('Not moved: the file could not be moved.') }
  const shown = [...toParts, final].join('/')
  return { ok: true, path: shown, text: 'Moved to: ' + shown + (final !== newName ? ' (the name was taken, so it was numbered)' : '') + '.' }
}

/** The tool. `dir` is a path, or a function giving it at each use. */
export function fileTool ({ dir }) {
  return {
    name: 'kaby_file',
    description: 'Files things in the person\'s knowledge folder (the folder `kaby_knowledge` reads and the Documents page shows). `action: "save"` puts a file there: give `from` (the full path of a file the person sent you, which is COPIED) or `text` (a note you write) with a `name`, and `folder` (like "Clients/Dupont", made if needed; no folder = the top). `action: "folder"` makes a folder. `action: "move"` moves or renames a file already in the folder (`path`, then `folder` and/or `name`). It never overwrites (a taken name is numbered), never deletes, and never leaves the folder. Choose the folder from what the folder already holds (call `kaby_knowledge` first), and say in your answer where the file went.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['save', 'folder', 'move'], description: 'What to do.' },
        from: { type: 'string', description: 'save: the full path of the file to copy into the folder.' },
        text: { type: 'string', description: 'save: the text of a note to write instead of copying a file.' },
        name: { type: 'string', description: 'save: the file name (a note without an extension becomes .md). move: the new name.' },
        folder: { type: 'string', description: 'The folder inside the knowledge folder, like "Clients/Dupont". folder: the one to make. move: where the file goes.' },
        path: { type: 'string', description: 'move: where the file is now, inside the knowledge folder, like "A trier/devis.pdf".' },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean' }, text: { type: 'string' }, path: { type: 'string' } }, required: ['ok'] },
      render: (args, value) => [{ type: 'text', text: typeof value.text === 'string' ? value.text : 'The knowledge folder could not be written.' }],
    },
    async execute (args) {
      try {
        const root = typeof dir === 'function' ? dir() : dir
        const a = args !== null && typeof args === 'object' ? args : {}
        if (a.action === 'save') return saveFile(root, a)
        if (a.action === 'folder') return makeFolder(root, a)
        if (a.action === 'move') return moveFile(root, a)
        return fail('Say what to do: `action` is "save", "folder" or "move".')
      } catch (e) { return fail('The knowledge folder could not be written.') }
    },
  }
}

// What the person is asked, in one plain sentence (index.js, turnApprovalSubject).
export function fileShown (args) {
  const a = args !== null && typeof args === 'object' ? args : {}
  const cut = (v, n) => { const s = String(v ?? '').replace(/\s+/gu, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
  const where = cut(a.folder, 80)
  if (a.action === 'folder') return 'Kaby makes the folder « ' + where + ' » in your documents'
  if (a.action === 'move') return 'Kaby moves « ' + cut(a.path, 80) + ' » to « ' + (where === '' ? cut(a.name, 60) || 'the top' : where) + ' » in your documents'
  const what = cut(a.name, 60) || cut(basename(String(a.from ?? '')), 60) || 'a file'
  return 'Kaby files « ' + what + ' » in your documents' + (where === '' ? '' : ', folder « ' + where + ' »')
}

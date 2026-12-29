// Workspace context: the folders a workspace may work in, like the context of a Claude project.
//
//  - DSH's workspace has ONE main directory: a v2 record's path, or the first resource of its owned v3
//    environment (resolved by workspace-path.mjs). That directory is Kaby's own folder (memory, files it makes).
//    The context is a list of other folders, kept PRIVATELY here: <DSH home>/kybernos/workspace-context.json (0600), keyed by workspace id.
//  - The first folder of the list is the default one. An empty list means « no context of its own »: nothing is added to the prompt and
//    the workspace works as before, in its directory.
//  - Injected through the `systemPrompt.context` seam (no engine patch), found from DSH's own workspace table like the instructions.
//    Kaby reads the list and decides, for each sub-agent, which folder(s) to hand it (absolute paths in the sub-agent's task).
//
// Everything is synchronous and guarded: a missing or broken file is « no context », never an error in a turn.
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, normalize } from 'node:path'
import { createWorkspaceHosts, workspaceOfSession } from './workspace-path.mjs'

export const MAX_FOLDERS = 20
export const MAX_PATH = 1024

/** A list of absolute folder paths, without duplicates, at most MAX_FOLDERS. `null` when the input is not a list of such strings. */
export function cleanFolders (raw) {
  if (!Array.isArray(raw)) return null
  const out = []
  for (const v of raw) {
    if (typeof v !== 'string') return null
    const p = v.replace(/\u0000/g, '').trim()
    if (p === '' || p.length > MAX_PATH || !isAbsolute(p)) return null
    const n = normalize(p).replace(/(.)[\\/]+$/, '$1')
    if (out.indexOf(n) < 0) out.push(n)
  }
  return out.length > MAX_FOLDERS ? null : out
}

const isDir = (p) => { try { return statSync(p).isDirectory() } catch (e) { return false } }

/** The block the model reads. `{{` is broken with a zero-width space: the system prompt interpolates `{{name}}`. */
export function renderContext (title, folders, own, exists = isDir) {
  const safe = (s) => String(s).replace(/\{\{/g, '{​{')
  const lines = folders.map((p, i) => '- ' + safe(p) + (i === 0 ? ' (default)' : '') + (exists(p) ? '' : ' (folder not found: tell the person, do not use it)'))
  return [
    'Context of the workspace "' + safe(String(title).replace(/"/g, "'")) + '": the folders the person gave it. Use these folders for the work of this workspace.',
    ...lines,
    ...(typeof own === 'string' && own !== '' && exists(own) ? ['Your own folder for this workspace (your notes, plans and the files you create): ' + safe(own)] : []),
    'For each request, choose which folder(s) each sub-agent needs and give it their absolute paths in its task; end the sub-agent\'s short description with the folder name in parentheses, e.g. "measure the API (kybernos-server)". Only use another folder when the person asks.'
  ].join('\n')
}

export function createWorkspaceContext ({ home, now = () => Date.now() }) {
  const storeFile = join(home, 'kybernos', 'workspace-context.json')
  const hosts = createWorkspaceHosts({ home })
  let storeCache = { signature: null, state: null }
  const workspaces = () => hosts.table()
  /** `{ ok: true, items }` or `{ ok: false }` when the file exists but cannot be trusted. A missing file is empty, not broken. */
  const readStore = () => {
    try {
      const st = statSync(storeFile)
      const signature = [st.mtimeMs, st.ctimeMs, st.size, st.ino].join(':')
      if (storeCache.signature === signature && storeCache.state !== null) return storeCache.state
      let state
      try {
        const j = JSON.parse(readFileSync(storeFile, 'utf8'))
        const ok = j !== null && typeof j === 'object' && !Array.isArray(j) && j.v === 1 &&
          j.items !== null && typeof j.items === 'object' && !Array.isArray(j.items)
        state = ok ? { ok: true, items: j.items } : { ok: false }
      } catch (e) { state = { ok: false } }
      storeCache = { signature, state }
      return state
    } catch (e) {
      storeCache = { signature: null, state: null }
      return e !== null && e !== undefined && e.code === 'ENOENT' ? { ok: true, items: {} } : { ok: false }
    }
  }
  const write = (obj) => {
    mkdirSync(dirname(storeFile), { recursive: true })
    const tmp = storeFile + '.tmp-' + process.pid
    writeFileSync(tmp, JSON.stringify({ v: 1, items: obj }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, storeFile)
    storeCache = { signature: null, state: null }
  }
  const known = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(workspaces(), id) ? workspaces()[id] : null)
  const foldersOf = (items, id) => {
    const it = items[id]
    const list = it !== undefined && it !== null ? cleanFolders(it.folders) : null
    return list === null ? [] : list
  }

  return {
    /** The workspace's folders, each with whether it exists now, and its own directory. */
    get (workspaceId) {
      const w = known(workspaceId)
      if (w === null) return { ok: false, error: 'unknown-workspace' }
      const store = readStore()
      if (store.ok !== true) return { ok: false, error: 'store-unreadable' }
      const own = typeof w.path === 'string' ? w.path : ''
      return {
        ok: true, workspaceId, own, ownExists: own !== '' && isDir(own),
        folders: foldersOf(store.items, workspaceId).map((p) => ({ path: p, exists: isDir(p) })),
        max: MAX_FOLDERS
      }
    },
    /** Replaces the list (first = default). An empty list removes the entry. */
    set ({ workspaceId, folders }) {
      if (known(workspaceId) === null) return { ok: false, error: 'unknown-workspace' }
      const list = cleanFolders(folders)
      if (list === null) return { ok: false, error: 'bad-folders', max: MAX_FOLDERS }
      const store = readStore()
      if (store.ok !== true) return { ok: false, error: 'store-unreadable' }
      const all = Object.assign({}, store.items)
      if (list.length === 0) delete all[workspaceId]
      else all[workspaceId] = { folders: list, updatedAt: now() }
      try { write(all) } catch (e) { return { ok: false, error: 'store-write-failed' } }
      return this.get(workspaceId)
    },
    /** The block for a session's prompt, '' when its workspace has no context. Synchronous: the prompt assembly calls it each step. */
    promptFor (sessionId) {
      try {
        const id = workspaceOfSession(workspaces(), sessionId)
        if (id === null) return ''
        const store = readStore()
        if (store.ok !== true) return ''
        const list = foldersOf(store.items, id)
        if (list.length === 0) return ''
        const w = workspaces()[id]
        if (w === undefined) return ''
        return renderContext(typeof w.title === 'string' && w.title !== '' ? w.title : id, list, typeof w.path === 'string' ? w.path : '')
      } catch (e) { return '' }
    }
  }
}

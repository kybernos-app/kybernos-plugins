// kybernos-call: a call that leaves no text behind (owner, 2026-12-19: « sometimes the person does not want the text kept, or no history at all, or exactly that audit »).
//
// The call's « history » setting: `all` (the call's requests are turns of the chat, as always), `actions` (what was done stays in the Journal, the words do not) or `nothing`.
// For the last two the call works in a TEMPORARY chat: a side chat of the one it was started from (it knows that chat, and adds nothing to it), removed when the call ends. A chat the person
// already had is never touched, whatever happens here: only an id this module wrote on its own list is ever removed, and it writes one there only for a chat it has just had made.
//
// The engine has no way to delete a chat (« pruning is out-of-band »): the chat is stopped and archived, then its own folder goes. The list is on disk, so a chat left by a crash goes at the next start.
// Other bundles that keep something of what is said ask `keep(sessionId)` first (the `kybernos.temporarySessions` seam): the Journal, the memory's capture.
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const KEEPS = Object.freeze(['all', 'actions', 'nothing'])
const ID = /^session-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const AGAIN_MS = 60000 // what the engine still had to write is looked for once more
const LONGEST_MS = 6 * 3600000 // no call lasts this long: its page is gone

/**
 * deps: `home()` (the DSH folder, async), `fork(sourceId)` → the id of a new side chat, or throws; `archive(id)`, `stop(id)` (both may throw), `now()`, `againMs`.
 */
export function createTemporary ({ home, fork, archive = async () => {}, stop = async () => {}, now = Date.now, againMs = AGAIN_MS } = {}) {
  const known = new Map() // id → { keep, top, at, ended } (`top`: the call's chat; its sub-agents' chats have it as theirs). Kept after the end: a late event must still find it.
  const making = new Map() // the chat a side chat is being made from → its keep
  const file = async () => join(await home(), 'kybernos', 'calls', 'temporary.json')
  let writing = Promise.resolve()
  const listed = async () => { try { const l = JSON.parse(await readFile(await file(), 'utf8')); return Array.isArray(l) ? l.filter((id) => ID.test(id)) : [] } catch (e) { return [] } }
  const change = (fn) => {
    const run = writing.then(async () => {
      const path = await file()
      const next = [...new Set(fn(await listed()))]
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path + '.tmp', JSON.stringify(next), { mode: 0o600 })
      await rename(path + '.tmp', path)
    })
    writing = run.catch(() => {})
    return run
  }

  const note = (id, keep, top) => { if (!known.has(id)) known.set(id, { keep, top, at: now(), ended: false }) }
  /** A `session/created` listener: a side chat being made, and the chats a temporary one starts (its sub-agents), are known from their first event. */
  const created = (session) => {
    try {
      const id = session?.id
      const parent = session?.header?.parentSession
      if (!ID.test(id) || typeof parent !== 'string') return
      const above = known.get(parent)
      if (above !== undefined) { note(id, above.keep, above.top); change((l) => [...l, id]).catch(() => {}) } else if (making.has(parent) && session.header.origin === 'side') note(id, making.get(parent), id)
    } catch (e) { /* a listener never breaks the engine */ }
  }

  /** The folder and the list's cache of one chat. Never through a link. */
  const erase = async (id) => {
    if (!ID.test(id)) return
    const root = await home()
    const isDir = async (p) => { try { return (await lstat(p)).isDirectory() } catch (e) { return false } }
    const sessions = join(root, 'sessions')
    if (await isDir(sessions)) {
      for (const project of await readdir(sessions)) {
        const at = join(sessions, project)
        if (await isDir(at) && await isDir(join(at, id))) await rm(join(at, id), { recursive: true, force: true })
      }
    }
    await rm(join(root, 'storages', 'session_projcache', 'sessions', id + '.json'), { force: true })
  }

  /** Erased now and once more later: the engine writes its cache of a chat back just after it is archived. Off the list only then. */
  const remove = async (ids) => {
    const gone = async () => { for (const x of ids) await erase(x) }
    await gone()
    setTimeout(() => { gone().then(() => change((l) => l.filter((x) => !ids.includes(x)))).catch(() => { /* still on the list: the next start */ }) }, againMs).unref?.()
  }

  const end = async (id) => {
    const top = known.get(id)
    if (top === undefined || top.top !== id || top.ended) return { ok: true, removed: 0 }
    top.ended = true
    try { await stop(id) } catch (e) { /* over already */ }
    const ids = [...known.entries()].filter(([, k]) => k.top === id).map(([x]) => x)
    for (const x of ids) { try { await archive(x) } catch (e) { /* the folder goes all the same */ } }
    await remove(ids)
    return { ok: true, removed: ids.length }
  }

  /** A temporary chat for a call started from `sessionId`. Throws when there can be none: the call then does not start, it never falls back on the chat itself. */
  const start = async ({ sessionId, keep }) => {
    if (keep !== 'actions' && keep !== 'nothing') throw Error('keep')
    for (const [id, k] of known) if (k.top === id && !k.ended && now() - k.at > LONGEST_MS) void end(id).catch(() => {})
    making.set(sessionId, keep)
    let id
    try { id = await fork(sessionId) } finally { making.delete(sessionId) }
    if (!ID.test(id) || id === sessionId) throw Error('no temporary chat')
    note(id, keep, id)
    await change((l) => [...l, id])
    return id
  }

  /** At the start of the app: what a crash left. */
  const sweep = async () => {
    const left = (await listed()).filter((id) => !known.has(id))
    for (const id of left) { try { await archive(id) } catch (e) { /* unknown to the engine */ } }
    if (left.length > 0) await remove(left)
    return left.length
  }

  /** What may be kept of a chat: 'actions', 'nothing', or null when it is an ordinary one. */
  const keep = (id) => known.get(id)?.keep ?? null
  return { start, end, sweep, created, keep }
}

// What the plugin keeps, in `<DSH home>/kybernos/remote-computers.json` (0600): the servers, the one chosen for the work IN EACH CHAT, the computers started and their tasks. Never a key:
// keys live in DSH's credentials, under the name `refOf` gives.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const EMPTY = () => ({ version: 2, chosenBySession: {}, servers: [], computers: [], uses: { tasks: 0, files: 0 } })
export const refOf = (id) => 'KYBERNOS_REMOTE_COMPUTER_' + String(id).toUpperCase().replace(/[^A-Z0-9]/g, '_')

const list = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && typeof x === 'object' && typeof x.id === 'string') : [])

export const createStore = (file) => {
  let state = null
  const read = () => {
    if (state !== null) return state
    state = EMPTY()
    if (!existsSync(file)) return state
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'))
      state.servers = list(raw.servers)
      state.computers = list(raw.computers).map((c) => ({ ...c, tasks: list(c.tasks) }))
      // Version 1 kept ONE server for every chat (the bug): that global value is not applied to any chat.
      const chosen = raw.chosenBySession !== null && typeof raw.chosenBySession === 'object' && !Array.isArray(raw.chosenBySession) ? raw.chosenBySession : {}
      state.chosenBySession = {}
      for (const [session, server] of Object.entries(chosen)) {
        if (/^[A-Za-z0-9_:.-]{1,128}$/.test(session) && state.servers.some((s) => s.id === server)) state.chosenBySession[session] = server
      }
      if (raw.uses !== null && typeof raw.uses === 'object') state.uses = { tasks: Number(raw.uses.tasks) || 0, files: Number(raw.uses.files) || 0 }
    } catch (e) {
      // Unreadable: set aside, never written over (it may be the only trace of a computer that still runs).
      try { renameSync(file, file + '.unreadable-' + Date.now()) } catch (e2) { /* read-only */ }
    }
    return state
  }
  return {
    get: read,
    save () {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
      const tmp = file + '.tmp'
      writeFileSync(tmp, JSON.stringify(read(), null, 2) + '\n', { mode: 0o600 })
      renameSync(tmp, file)
    },
  }
}

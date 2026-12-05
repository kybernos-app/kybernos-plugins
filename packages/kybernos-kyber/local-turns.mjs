// How a message from the person's own bot becomes a turn of THIS computer's Kaby: one conversation of the person's Kybernos, opened in a folder of its own and put under
// « ask first » (the core plugin's `kybernos.askSessions` seam, as a task from outside: kybernos-door does the same) before every message. A step that needs a yes waits for the
// person on the Kybernos screen; Telegram can never give it. No seam, no turn. The engine's services are read at each call: they may not be there yet.
//
// The few calls below are the door's (kybernos-door/index.js `sessionsFacade`), kept apart because bundles import nothing from one another.
import { mkdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const TURN_SPACE = 'Kaby Telegram'
export const turnDir = (home) => join(home, 'kybernos', 'kaby-telegram')

const unwrap = (res) => {
  if (res === null || typeof res !== 'object') return null
  if (res.ok === false) return null
  return res.value !== undefined && res.value !== null && typeof res.value === 'object' ? res.value : res
}
const realFolder = (path) => { try { return realpathSync(path) } catch (e) { return resolve(path) } }
const seam = () => { try { return globalThis[Symbol.for('kybernos.askSessions')] ?? null } catch (e) { return null } }

async function placeIn (get, dir, log) {
  mkdirSync(dir, { recursive: true })
  try {
    const spaces = get('workspaceRegistry')
    if (spaces !== undefined && spaces !== null && typeof spaces.create === 'function') {
      const space = await spaces.create(dir, TURN_SPACE)
      const id = space?.id ?? space?.workspaceId
      if (typeof id === 'string' && id !== '') return { workspaceId: id }
    }
  } catch (e) { log('the « ' + TURN_SPACE + ' » space could not be made, the folder is used alone: ' + String(e?.message ?? e)) }
  return { cwd: dir }
}

/** `{ create, exists, askFirst, prompt, state, events }` over the engine, or null while its sessions are not there. */
export function turnsFacade (get, { folder, log = () => {} }) {
  return () => {
    const sc = get('sessionController')
    if (sc === undefined || sc === null || typeof sc.create !== 'function' || typeof sc.prompt !== 'function' || typeof sc.state !== 'function') return null
    const look = async (sessionId) => {
      const st = unwrap(await sc.state({ sessionId }, new AbortController().signal))
      if (st === null) return null
      const pendingInput = Array.isArray(st.pendingInput) ? st.pendingInput : []
      let elsewhere = false
      try { elsewhere = globalThis[Symbol.for('kybernos.connectorAsks')]?.waits?.(sessionId) === true } catch (e) { elsewhere = false }
      return { running: st.running === true, queue: Array.isArray(st.queue) ? st.queue : [], pendingInput: elsewhere && !pendingInput.includes('approval') ? [...pendingInput, 'approval'] : pendingInput }
    }
    return {
      async create () {
        try {
          const dir = folder()
          let preset = null
          try { const s = seam(); if (s !== null && typeof s.toolset === 'function') { const id = await s.toolset(); preset = typeof id === 'string' && id !== '' ? id : null } } catch (e) { preset = null }
          const place = await placeIn(get, dir, log)
          const v = unwrap(await sc.create(preset === null ? place : { ...place, agentPreset: preset }))
          const id = v !== null && typeof v.sessionId === 'string' ? v.sessionId : null
          if (id === null) return null
          const cwd = get('sessions')?.get?.(id)?.header?.cwd
          return typeof cwd === 'string' && realFolder(cwd) !== realFolder(dir) ? null : id
        } catch (e) {
          log('no conversation could be opened: ' + String(e?.message ?? e))
          return null
        }
      },
      /** Whether the engine still knows this conversation. */
      async exists (sessionId) { try { return (await look(sessionId)) !== null } catch (e) { return false } },
      askFirst (sessionId) {
        try {
          const s = seam()
          if (s === null || typeof s.begin !== 'function') return { ok: false, error: 'seam_missing' }
          const r = s.begin(sessionId, { door: true })
          return r !== null && typeof r === 'object' && r.ok === true ? { ok: true } : { ok: false, error: r !== null && typeof r === 'object' && typeof r.error === 'string' ? r.error : 'failed' }
        } catch (e) { return { ok: false, error: 'failed' } }
      },
      async prompt (sessionId, text) {
        const ack = await sc.prompt({
          requestId: 'kb-tg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text }],
        }, new AbortController().signal)
        return !(ack !== null && typeof ack === 'object' && ack.ok === false)
      },
      state: (sessionId) => look(sessionId),
      async events (sessionId) {
        const persistence = get('sessionPersistence')
        if (persistence === undefined || persistence === null || typeof persistence.open !== 'function') return []
        const handle = await persistence.open(sessionId, 'read')
        try {
          const read = await handle.read()
          return read !== null && read !== undefined && Array.isArray(read.events) ? read.events : []
        } finally {
          try { if (handle !== null && handle !== undefined && typeof handle.close === 'function') await handle.close() } catch (e) { /* already closed */ }
        }
      },
    }
  }
}

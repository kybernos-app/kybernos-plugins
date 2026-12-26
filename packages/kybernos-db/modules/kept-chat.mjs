// A DSH session that a screen keeps and reopens: the chat of a ticket (ticket-chat.mjs), the chat of an app (screen-comments.mjs). Whether it is still there, and how a new one is made.
import { mkdirSync } from 'node:fs'

export const WAIT_MS = 15000
const valueOf = (r) => (r !== null && typeof r === 'object' && 'ok' in r ? (r.ok === true ? r.value ?? r : null) : r ?? null)

/** `controller()` is DSH's session controller, `archived()` the ids of the chats put away, `folder` where the new ones start. */
export function makeKeptChats ({ controller, archived = () => [], folder = null }) {
  return {
    /** `there`, `deleted`, `archived`, or null when DSH does not say. */
    async stateOf (session) {
      try {
        if (archived().includes(session)) return 'archived'
        const r = await controller().projections({ sessionId: session }, AbortSignal.timeout(WAIT_MS))
        if (r?.ok === false) return /not.?found/i.test(String(r.error?.code ?? r.code ?? r.error)) ? 'deleted' : null
        return valueOf(r) === null ? 'deleted' : 'there'
      } catch (e) { return /not.?found/i.test(String(e?.code ?? '') + ' ' + String(e?.message ?? '')) ? 'deleted' : null }
    },
    /** The id of a new session, or null. */
    async create () {
      // Its own folder: started in a checkout, DSH's default, the chat would be taken for coding and lose the tools that read the records.
      try { if (folder !== null) mkdirSync(folder, { recursive: true, mode: 0o700 }) } catch (e) { /* create says so below */ }
      let session = null
      try { session = valueOf(await controller().create(folder === null ? {} : { cwd: folder }))?.sessionId ?? null } catch (e) { session = null }
      return typeof session === 'string' && session !== '' ? session : null
    },
    // a title is a comfort: without it the chat is the same one
    async name (session, title) { try { await controller().rename({ sessionId: session, title }) } catch (e) { /* DSH names it */ } },
  }
}

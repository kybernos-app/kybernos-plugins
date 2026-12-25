// Wakes the main chat of a subtask (2026-12-25).
//
// The engine records a model choice made in a subtask's chat through the main chat above it, and only while that one is loaded. After a restart nothing is
// loaded until its page is opened, so the choice was refused with `subagent/model-selection-unavailable`, « temporarily unavailable », for as long as the
// person stayed on the subtask. `resolveAgent` is the engine's own door to load an ordinary chat: it starts no turn and writes no message.
const MAX_DEPTH = 32

/** The main chat above `sessionId`, read from the stored headers; '' for a chat that is not a subtask, or that leads nowhere. */
export async function mainChatOf (query, sessionId) {
  const seen = new Set()
  let id = sessionId
  while (id !== '' && !seen.has(id) && seen.size < MAX_DEPTH) {
    seen.add(id)
    const seenAt = await query.observeSession(id)
    let header
    try { header = seenAt.header } finally { if (typeof seenAt[Symbol.dispose] === 'function') seenAt[Symbol.dispose](); else if (typeof seenAt[Symbol.asyncDispose] === 'function') await seenAt[Symbol.asyncDispose]() }
    if (header.origin !== 'subagent') return id === sessionId ? '' : id
    id = typeof header.parentSession === 'string' ? header.parentSession : ''
  }
  return ''
}

/** `{ ok }`, or `{ ok: false, error }` with `not-a-subtask`, `unavailable` or `failed`. */
export async function wakeMainChat ({ controller, query, sessionId }) {
  if (typeof sessionId !== 'string' || sessionId === '' || sessionId.length > 200) return { ok: false, error: 'not-a-subtask' }
  if (typeof controller?.resolveAgent !== 'function' || typeof query?.observeSession !== 'function') return { ok: false, error: 'unavailable' }
  try {
    const main = await mainChatOf(query, sessionId)
    if (main === '') return { ok: false, error: 'not-a-subtask' }
    const found = await controller.resolveAgent(main)
    return found?.agent !== undefined ? { ok: true } : { ok: false, error: 'failed' }
  } catch (e) { return { ok: false, error: 'failed' } }
}

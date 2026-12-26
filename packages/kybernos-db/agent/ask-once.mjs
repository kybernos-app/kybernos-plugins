// One question to the model the person uses, outside any chat: no tool, no session of theirs, one bounded answer. Null whenever there is no answer (no model, an error, too slow): the caller
// has another way. The services are read at each call, and may be absent.

import { randomUUID } from 'node:crypto'

export const ASK_MS = 15000

/** `get(name)` gives a service of the host. Returns `ask(prompt) → Promise<string|null>`. */
export function makeAskOnce ({ get, purpose, maxTokens = 800, ms = ASK_MS }) {
  const service = (name) => { try { return get(name) ?? null } catch (e) { return null } }
  return async (prompt) => {
    const llm = service('llm')
    let to = null
    try { to = service('agentDefaultModel')?.currentSelection() } catch (e) { /* none chosen */ }
    if (typeof llm?.stream !== 'function' || typeof to?.provider !== 'string' || typeof to?.model !== 'string') return null
    const stop = new AbortController()
    let timer
    // the race covers a stream that does not heed the signal
    const late = new Promise((resolve) => { timer = setTimeout(() => { resolve(null); stop.abort() }, ms) })
    const read = async () => {
      let text = ''
      try {
        const stream = llm.stream({
          provider: to.provider, model: to.model,
          // OpenCode routes by session: this one is its own, never the chat in progress
          ...(['opencode-go', 'opencode'].includes(to.provider) ? { sessionId: randomUUID() } : {}),
          messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }], maxTokens, temperature: 0, purpose, signal: stop.signal,
        })
        for await (const x of stream) {
          if (x?.type === 'text-delta' && typeof x.text === 'string') text += x.text
          else if (x?.type === 'finish' && ['error', 'aborted'].includes(x.reason?.kind)) return null
        }
      } catch (e) { return null }
      return text === '' ? null : text
    }
    try { return await Promise.race([read(), late]) } finally { clearTimeout(timer) }
  }
}

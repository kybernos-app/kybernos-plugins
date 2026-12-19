// kybernos-guard: the small model that picks an element for `computer_do` when its words fit nothing in the window (computer-match.mjs writes the question and reads the answer).
//
// Which one: the person's choice (`computerDecisionModel`, « provider/model », or « off »), else the fast one of the chat's own provider when it is known to have one, else the chat's
// own model. Never by itself a provider the chat does not use: the question holds the names of the buttons of a window.
import { randomUUID } from 'node:crypto'

const FAST = { 'opencode-go': 'deepseek-v4.1-flash-fast' }
const WAIT_MS = 6000

/** The models to try, in order, for a chat on `own` ({ provider, model }). */
export function deciders (choice, own) {
  if (choice === 'off') return []
  const cut = String(choice || '').indexOf('/')
  if (cut > 0) return [{ provider: choice.slice(0, cut), model: choice.slice(cut + 1) }]
  if (!own || typeof own.provider !== 'string' || typeof own.model !== 'string') return []
  const fast = FAST[own.provider]
  return fast === undefined || fast === own.model ? [own] : [{ provider: own.provider, model: fast }, own]
}

/** `decide(agent, prompt, signal)`: the text of the answer, or null. `spend(agent, model, usage)` counts every call in the task's allowance. */
export function createDecider ({ llm, choice, spend, waitMs = WAIT_MS }) {
  const missing = new Set() // a model this computer does not offer is tried once
  const ask = async (to, agent, prompt, signal) => {
    const limit = AbortSignal.timeout(waitMs)
    let text = '', usage = null
    try {
      const stream = llm().stream({
        ...to, maxTokens: 1000, purpose: 'kybernos-computer', signal: signal ? AbortSignal.any([signal, limit]) : limit,
        messages: [{ id: randomUUID(), role: 'user', content: [{ type: 'text', text: prompt }], source: { kind: 'kybernos-computer' } }]
      })
      for await (const c of stream) {
        if (c === null || typeof c !== 'object') continue
        if (c.type === 'text-delta' && typeof c.text === 'string') text += c.text
        if (c.usage !== null && typeof c.usage === 'object') usage = c.usage
      }
    } catch { text = '' }
    if (usage !== null || text !== '') spend(agent, to, usage || {})
    return text.trim() === '' ? null : text
  }
  return async (agent, prompt, signal) => {
    const service = llm()
    if (service === null || service === undefined || typeof service.stream !== 'function') return null
    let own = null
    try { own = agent.model.current() } catch { /* no model known: only the person's choice is left */ }
    for (const to of deciders(choice(), own)) {
      const key = to.provider + '/' + to.model
      if (missing.has(key)) continue
      const text = await ask(to, agent, prompt, signal)
      if (text !== null) return text
      if (signal && signal.aborted) return null
      if (own === null || key !== own.provider + '/' + own.model) missing.add(key)
    }
    return null
  }
}

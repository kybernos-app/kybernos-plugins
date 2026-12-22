// Reliable chat identity for the Android USB plugin. A selection belongs to one
// DSH chat session and is never inherited from an agent id, a workspace or the
// previous global setting.
export const CHAT_ID_RE = /^[A-Za-z0-9_.:-]{1,160}$/u
const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype'])

export const isChatId = (value) => (
  typeof value === 'string' &&
  CHAT_ID_RE.test(value) &&
  !RESERVED_IDS.has(value)
)

/** The session id carried by a DSH agent, or null when it is missing or unsafe. */
export const chatIdOfAgent = (agent) => {
  try {
    if (!agent || typeof agent !== 'object') return null
    const session = agent.session
    if (!session || typeof session !== 'object') return null
    // DSH 0.3.0-rc.3 marks a subagent with `agent.session.header.origin === 'subagent'`.
    // It must never borrow its parent's or its own session id as a chat identity.
    const header = session.header
    if (header !== null && typeof header === 'object' && header.origin === 'subagent') return null
    const id = session.id
    return isChatId(id) ? id : null
  } catch (e) { return null }
}

/** Only `exec.agent.session.id` identifies a chat: `agent.id` is not chat-scoped. */
export const chatIdOfExec = (exec) => {
  try { return chatIdOfAgent(exec && typeof exec === 'object' ? exec.agent : null) } catch (e) { return null }
}

/** systemPrompt.context passes `{ agent }`; require the real session id there too. */
export const chatIdOfContext = (context) => {
  try { return chatIdOfAgent(context && typeof context === 'object' ? context.agent : null) } catch (e) { return null }
}

export const safeSerial = (value) => (
  typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/u.test(value) ? value : null
)

// What each task given through the door did, for the Kaby MCP page (batch 6, owner 2026-12-09: « l'un des bugs c'est le manque de log et visibilité qd on utilise Kaby
// via MCP »). Pure: a task record, its session's events and Auto Mode's decision for that session in, one plain summary out. Never the words of the task's answer, never
// a tool's arguments: the request's first line (what the assistant asked, as the conversation's title shows it), the model, why that model, the tools called by name, the
// tokens, and how it ended.
export const JOURNAL_MAX = 12
const TITLE_MAX = 140
const TOOLS_MAX = 40

const obj = (v) => (v !== null && v !== undefined && typeof v === 'object' ? v : {})
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
const word = (v) => (typeof v === 'string' && /^[A-Za-z0-9_.:/ -]{1,80}$/.test(v) ? v : '')

/** The first line of the task as the assistant wrote it, cut short: the first user message of the conversation. */
const titleOf = (events) => {
  for (const ev of events) {
    if (obj(ev).type !== 'user/message') continue
    const content = obj(ev.data).content
    const parts = Array.isArray(content) ? content : []
    for (const p of parts) {
      const text = obj(p).type === 'text' && typeof p.text === 'string' ? p.text : ''
      // The door may prefix the task with its own framing: the first line that is not a tag is the person's request.
      const line = text.split('\n').map((l) => l.trim()).find((l) => l !== '' && !l.startsWith('<'))
      if (line !== undefined) return line.length > TITLE_MAX ? line.slice(0, TITLE_MAX - 1) + '…' : line
    }
  }
  return ''
}

/** Why Auto Mode gave this model, in words the page can show: its reading of the task (field, level, style), or why it did not choose. */
export const routeOf = (decision) => {
  const d = obj(decision)
  if (d.routed === true) {
    const sig = obj(d.sig)
    return { routed: true, pick: word(d.pick), field: word(sig.field), level: word(sig.level), style: word(sig.style), via: word(d.via) }
  }
  if (d.routed === false) return { routed: false, cause: word(d.cause) || 'not_routed' }
  return null
}

/**
 * @param rec the door's own record of the task (`{ id, session, at, stopped? }`)
 * @param events the session's events (engine persistence), possibly empty
 * @param decision Auto Mode's record for that session (`routing-decisions.json`), or undefined
 */
export function summaryOf (rec, events, decision) {
  const list = Array.isArray(events) ? events : []
  const models = {}
  const tools = []
  let toolCount = 0
  let lastAt = Number.isFinite(rec.at) ? rec.at : 0
  let open = 0
  let end = ''
  let failure = ''
  for (const ev of list) {
    const e = obj(ev)
    // The end is the last answer or end of turn: a title written later, or a look at the conversation, is not part of the task.
    if (Number.isFinite(e.time) && e.time > lastAt && (e.type === 'turn/end' || e.type === 'assistant/message')) lastAt = e.time
    if (e.type === 'turn/start') open += 1
    if (e.type === 'turn/end') { open = Math.max(0, open - 1); end = word(obj(obj(e.data).reason).kind) }
    if (e.type === 'llm/retry') failure = word(obj(obj(obj(e.data).failure)).code) || 'model_error'
    if (e.type !== 'assistant/message') continue
    const data = obj(e.data)
    const message = obj(data.message)
    const source = obj(message.source)
    const key = (word(source.provider) || '?') + '/' + (word(source.model) || '?')
    const u = obj(data.usage)
    const m = models[key] || (models[key] = { steps: 0, in: 0, out: 0, cacheRead: 0 })
    m.steps += 1
    m.in += num(u.inputTokens)
    m.out += num(u.outputTokens)
    m.cacheRead += num(u.cacheReadTokens)
    for (const block of Array.isArray(message.content) ? message.content : []) {
      if (obj(block).type !== 'tool-call') continue
      toolCount += 1
      if (tools.length < TOOLS_MAX) tools.push(word(block.name) || 'tool')
    }
    if (Array.isArray(message.content) && message.content.some((b) => obj(b).type === 'text' && String(b.text || '').trim() !== '')) failure = ''
  }
  const status = rec.stopped === true ? 'stopped'
    : open > 0 ? 'running'
      : end === 'completed' ? (failure !== '' ? 'failed' : 'done')
        : end === 'blocked' ? 'waiting'
          : end === '' ? (list.length === 0 ? 'unknown' : 'running')
            : 'failed'
  return {
    id: rec.id,
    session: rec.session,
    at: rec.at,
    lastAt,
    title: titleOf(list),
    status,
    end,
    failure,
    models: Object.entries(models).map(([key, v]) => ({ key, ...v })),
    steps: Object.values(models).reduce((n, v) => n + v.steps, 0),
    toolCount,
    tools,
    route: routeOf(decision),
  }
}

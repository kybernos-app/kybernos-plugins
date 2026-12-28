// How a message from the person's own bot becomes a turn of THIS computer's Kaby: one conversation of the person's Kybernos, opened in a folder of its own and put under
// « ask first » (the core plugin's `kybernos.askSessions` seam, as a task from outside: kybernos-door does the same) before every message. A step that needs a yes waits for the
// person on the Kybernos screen; Telegram can never give it. No seam, no turn. The engine's services are read at each call: they may not be there yet.
//
// The few calls below are the door's (kybernos-door/index.js `sessionsFacade`), kept apart because bundles import nothing from one another.
import { mkdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { answerOf } from './answer.mjs'
import { BRIEF, bubbles } from './local-words.mjs'
import { splitQuote } from './local-react.mjs'
import { DEFAULT_AGENT, agentOf } from './local-agents.mjs'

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
      const before = typeof spaces.list === 'function' ? spaces.list().map((x) => x?.id ?? x?.workspaceId) : []
      const space = await spaces.create(dir, TURN_SPACE)
      const id = space?.id ?? space?.workspaceId
      // Just made beside others: the engine puts it first and would open the person's new chats there, so it goes last (R22-05).
      if (typeof id === 'string' && before.length > 0 && !before.includes(id)) try { await spaces.insertBefore?.(id) } catch (e) { /* its place is a detail */ }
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
      /** The conversation's model, `{ provider, model, reasoningEffort? }`; false when the engine refuses it (the default then answers). */
      async model (sessionId, route) {
        const { reasoningEffort, ...plain } = route
        // A level this model does not have is refused with the model: the model alone is then asked for.
        for (const wanted of reasoningEffort === undefined ? [plain] : [route, plain]) {
          try {
            if (typeof sc.selectModel !== 'function') return false
            const r = await sc.selectModel({ sessionId, ...wanted })
            if (r === null || typeof r !== 'object' || r.ok !== false) return true
          } catch (e) { /* refused */ }
        }
        log('the agent\'s model ' + route.provider + '/' + route.model + ' is refused: the default answers')
        return false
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

/** The conversation a connection keeps, with the agent it belongs to: given to another agent, the connection has none until that one opens its own. */
export const conversationOf = (store) => ({
  get: (agentId) => { const s = store.read(); return s.agent === agentId ? s.session : null },
  set: (id, agentId) => store.patch({ session: id, agent: agentId, route: null }),
  /** The model and the thinking level this conversation was last given: changed on the agent since, it gets the new ones at its next message. */
  route: () => store.read().route ?? null,
  routed: (route) => store.patch({ route }),
})

/** How long a turn may go before the person is told it is long (it keeps going). */
export const TURN_MAX_MS = 15 * 60 * 1000

/** Whether the person lets this agent work now (kybernos-cloud, agent-limits.mjs): null, or `paused`, `manager`, `budget`, `unreadable`. */
const heldBack = (id) => { try { const r = globalThis[Symbol.for('kybernos.agentLimits')]?.start(id); return r?.ok === false ? r.why : null } catch (e) { return null } }
const sayHeld = (send, say, agent, held) => send(say(held === 'budget' ? 'spent' : held === 'paused' ? 'paused' : held === 'manager' ? 'nobody' : 'unavailable', { name: agent.name }))
const routeKey = (r) => r === null || r === undefined ? '' : String(r.provider) + '\u0000' + String(r.model)
const isModelFailure = (failure) => typeof failure === 'string' && /^model_/.test(failure)

/**
 * One message of the owner, from start to answer, for any of their own bots. `agent` is who answers (local-agents.mjs), `session` keeps its conversation's id (`get(agentId)`, `set(id, agentId)`); `send(text)` and `typing()` reach the
 * person (`send(text, { quote })` for a reply to the person's message those words come from); `say(key)` gives the bot's words in their language. The conversation is opened once, then put under « ask first » before EVERY message (a restarted Kybernos forgets
 * which conversations ask first, and one from outside never runs without asking). A step waiting for a yes is said once, the answer is what was said since this message.
 * When the agent names a replacement model (`fallbackRoute`), it is tried at most once: first when the engine refuses the primary before the prompt, else after a model failure
 * of the answer. The limits are checked again before that retry and the engine still decides whether the route is allowed; an identical or missing fallback is never used.
 */
export async function runTurn ({ facade, agent = agentOf(DEFAULT_AGENT), session, send, typing = async () => {}, say, text, app = '', sleep, now = Date.now, pollMs = 1000, quietMs = 1500, gapMs = 1100 }) {
  const f = facade()
  if (f === null) { await send(say('unavailable')); return }
  const held = heldBack(agent.id)
  if (held !== null) { await sayHeld(send, say, agent, held); return }
  let id = session.get(agent.id)
  if (id !== null && !(await f.exists(id))) id = null
  let opened = false
  if (id === null) {
    id = await f.create()
    if (id === null) { await send(say('unavailable')); return }
    session.set(id, agent.id)
    opened = true
  }
  // The agent's own model, when its conversation opens and when the person changed it since; the replacement is tried once when the engine refuses it.
  // Refused or gone, the person's default answers.
  const primary = agent.route ?? null
  const replacement = agent.fallbackRoute && routeKey(agent.fallbackRoute) !== routeKey(primary) ? agent.fallbackRoute : null
  const route = JSON.stringify(primary)
  let onReplacement = false
  if (primary !== null && typeof f.model === 'function' && (opened || (typeof session.route === 'function' && session.route() !== route))) {
    let used = await f.model(id, primary)
    let tag = route
    if (used !== true && replacement !== null) {
      const stillHeld = heldBack(agent.id)
      if (stillHeld !== null) { await sayHeld(send, say, agent, stillHeld); return }
      const backup = await f.model(id, replacement)
      if (backup === true) { used = true; onReplacement = true; tag = JSON.stringify(replacement) }
    }
    session.routed?.(tag)
  }
  const asking = f.askFirst(id)
  if (asking.ok !== true) { await send(say('unavailable')); return }
  let before = 0
  try { before = (await f.events(id)).length } catch (e) { before = 0 }
  let queued = false
  // A phone wants a chat, not a document: the agent is told so with each message (a restarted conversation, or a long one, would forget it).
  // A reaction keeps its marker line first, so that the chat draws it as a reaction (kybernos-reactions): the brief goes after it.
  const brief = app !== '' ? BRIEF.split('{app}').join(app) : ''
  const asked = brief === '' ? text : text.startsWith('[[kb-react ') ? text + '\n\n' + brief : brief + '\n\n' + text
  const waitForAnswer = async (from) => {
    const t0 = now()
    let told = ''
    let longTold = false
    let typingAt = 0
    let seen = false
    for (;;) {
      const st = await f.state(id)
      const waiting = st === null || st.pendingInput.length === 0 ? '' : (st.pendingInput.includes('approval') ? 'approval' : 'question')
      const busy = st !== null && (st.running || st.queue.length > 0)
      if (busy || waiting !== '') seen = true
      if (waiting !== '' && told !== waiting) { told = waiting; await send(say(waiting)) }
      if (waiting === '') told = ''
      if (!busy && waiting === '' && (seen || now() - t0 > 5000)) {
        await sleep(quietMs)
        const later = await f.state(id)
        if (later === null || (!later.running && later.queue.length === 0 && later.pendingInput.length === 0)) break
        continue
      }
      if (!longTold && now() - t0 > TURN_MAX_MS) { longTold = true; await send(say('long')) }
      if (busy && now() - typingAt > 5000) { typingAt = now(); await typing() }
      await sleep(pollMs)
    }
    let events = []
    try { events = (await f.events(id)).slice(from) } catch (e) { events = [] }
    const answer = answerOf(events)
    // Never replay a request whose tools could already have produced side effects.
    const attempted = answer.tools > 0 || events.some(e => e?.type === 'assistant/message' && Array.isArray(e.data?.message?.content) && e.data.message.content.some(b => /^tool/i.test(b?.type)))
    return { ...answer, attempted }
  }
  try { queued = await f.prompt(id, asked) } catch (e) { queued = false }
  if (!queued) { await send(say('failed', { why: 'prompt' })); return }
  let a = await waitForAnswer(before)
  if (a.text === '' && !a.attempted && replacement !== null && !onReplacement && isModelFailure(a.failure)) {
    // The replacement never bypasses the person's limits, and it is tried once per turn only.
    const again = heldBack(agent.id)
    if (again !== null) { await sayHeld(send, say, agent, again); return }
    if (typeof f.model === 'function' && await f.model(id, replacement) === true) {
      session.routed?.(JSON.stringify(replacement))
      let next = 0
      try { next = (await f.events(id)).length } catch (e) { next = 0 }
      let againQueued = false
      try { againQueued = await f.prompt(id, asked) } catch (e) { againQueued = false }
      if (!againQueued) { await send(say('failed', { why: 'prompt' })); return }
      a = await waitForAnswer(next)
    }
  }
  if (a.text === '') { await send(say('failed', { why: a.failure !== '' ? a.failure : 'no_answer' })); return }
  // Several short messages, with « typing… » and a short pause between them, as a person would write (and under Telegram's one message a second to a chat).
  // An answer that opens with a `> ` quote answers one message of the person: the app shows it as a reply to that message (`send`'s second argument), without the quote.
  const { quote, body } = splitQuote(a.text)
  const parts = bubbles(body)
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) { try { await typing() } catch (e) { /* only a hint */ } await sleep(gapMs) }
    if (i === 0 && quote !== '') await send(parts[i], { quote })
    else await send(parts[i])
  }
}

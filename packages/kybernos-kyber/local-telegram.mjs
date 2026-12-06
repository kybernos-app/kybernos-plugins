// The person's own Telegram bot, answered by THIS computer's Kaby: no account, no Kybernos server, no open port.
//
// The computer asks Telegram for new messages (`getUpdates`, long polling, outbound only). The first person who writes /start to the bot becomes its owner, and from then on the bot
// answers that chat alone. Each message of the owner is a turn of one conversation of their Kybernos (local-turns.mjs), under « ask first »: a step that needs a yes waits for the
// person on the Kybernos screen, and the bot says so. It works while this computer is on and Kybernos is open, and says so on the page.
//
// Pure where it can be: Telegram is reached through `fetchImpl`, the engine through `facade()`, time through `sleep` and `now`. Never throws out of `start`.
import { runTurn } from './local-turns.mjs'
import { say } from './local-words.mjs'

export const API = 'https://api.telegram.org'
export const POLL_SECONDS = 25
export const TEXT_MAX = 8000

/** The few Bot API calls the bot needs. Throws an Error whose `code` is Telegram's (401 = a token Telegram refuses). The token is never in a message. */
export function createApi ({ token, fetchImpl = globalThis.fetch, signal = null }) {
  const call = async (method, body, timeoutMs = 15000) => {
    const r = await fetchImpl(API + '/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal: signal === null ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    })
    let j = null
    try { j = await r.json() } catch (e) { j = null }
    if (j === null || j.ok !== true) {
      const err = new Error('telegram ' + method + ': ' + (j !== null && typeof j.description === 'string' ? j.description.slice(0, 120) : 'HTTP ' + r.status))
      err.code = j !== null && Number.isInteger(j.error_code) ? j.error_code : r.status
      throw err
    }
    return j.result
  }
  return {
    me: () => call('getMe'),
    updates: (offset) => call('getUpdates', { offset, timeout: POLL_SECONDS, allowed_updates: ['message'] }, (POLL_SECONDS + 10) * 1000),
    send: (chatId, text) => call('sendMessage', { chat_id: chatId, text }),
    typing: (chatId) => call('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => null),
  }
}

export { chunks } from './local-words.mjs'

/**
 * The bot. `store` is local-store.mjs; `facade()` gives local-turns.mjs's calls (or null). `status()` says where it stands for the page:
 * `off` | `starting` | `waiting_owner` | `ready` | `error` (with `error`: `token_refused`, `network`).
 */
export function createBot ({ store, facade, fetchImpl = globalThis.fetch, sleep = (ms) => new Promise((resolve) => { const t = setTimeout(resolve, ms); if (typeof t?.unref === 'function') t.unref() }), now = Date.now, log = () => {}, onTurn = () => {}, pollMs = 1000, quietMs = 1500 }) {
  let run = null
  let phase = 'off'
  let error = ''
  let lastSeen = 0

  /** One update. Only private chats are read: a bot added to a group stays silent there. */
  const handle = async (api, u) => {
    const m = u.message
    if (m === null || typeof m !== 'object' || m.chat === undefined || m.chat.type !== 'private') return
    const chatId = String(m.chat.id)
    const lang = m.from && typeof m.from.language_code === 'string' ? m.from.language_code : ''
    const text = typeof m.text === 'string' ? m.text.trim() : ''
    const s = store.read()
    if (s.owner === null) {
      if (/^\/start\b/.test(text)) {
        const name = [m.from?.first_name, m.from?.last_name].filter((x) => typeof x === 'string' && x !== '').join(' ').slice(0, 80)
        store.patch({ owner: { chatId, name } })
        phase = 'ready'
        await api.send(chatId, say('claimed', lang))
      } else await api.send(chatId, say('needStart', lang))
      return
    }
    if (s.owner.chatId !== chatId) { await api.send(chatId, say('notOwner', lang)); return }
    if (/^\/start\b/.test(text)) { await api.send(chatId, say('claimed', lang)); return }
    if (/^\/new\b/.test(text)) { store.patch({ session: null }); await api.send(chatId, say('fresh', lang)); return }
    if (text === '') { await api.send(chatId, say('textOnly', lang)); return }
    try { onTurn() } catch (e) { /* a count is never worth a lost answer */ }
    await runTurn({ facade, session: { get: () => store.read().session, set: (id) => store.patch({ session: id }) }, send: (t) => api.send(chatId, t), typing: () => api.typing(chatId), say: (k, v) => say(k, lang, v), text: text.slice(0, TEXT_MAX), app: 'Telegram', sleep, now, pollMs, quietMs })
  }

  const loop = async (signal) => {
    const token = store.token()
    if (token === null) { phase = 'off'; return }
    const api = createApi({ token, fetchImpl, signal })
    phase = 'starting'
    error = ''
    let backoff = 2000
    try {
      const me = await api.me()
      const s = store.read()
      if (s.bot === null || s.bot.id !== me.id || s.bot.username !== (me.username ?? '')) store.patch({ bot: { id: me.id, username: me.username ?? '' } })
    } catch (e) {
      phase = 'error'
      error = e.code === 401 || e.code === 404 ? 'token_refused' : 'network'
      log('bot not started: ' + error)
      if (error === 'token_refused') return
    }
    while (!signal.aborted) {
      try {
        const updates = await api.updates(store.read().offset)
        lastSeen = now()
        phase = store.read().owner === null ? 'waiting_owner' : 'ready'
        error = ''
        backoff = 2000
        for (const u of Array.isArray(updates) ? updates : []) {
          if (signal.aborted) return
          // The offset moves on BEFORE the message is handled: a message that breaks the bot must not come back at every restart.
          store.patch({ offset: u.update_id + 1 })
          try { await handle(api, u) } catch (e) { log('a message could not be handled: ' + String(e?.message ?? e).slice(0, 160)) }
        }
      } catch (e) {
        if (signal.aborted) return
        if (e.code === 401 || e.code === 404) { phase = 'error'; error = 'token_refused'; log('the bot\'s token is refused: stopped'); return }
        // 409: another program reads this bot (a webhook, another computer). It is said on the page; we keep trying.
        phase = 'error'
        error = e.code === 409 ? 'conflict' : 'network'
        await sleep(backoff)
        backoff = Math.min(backoff * 2, 60000)
      }
    }
  }

  return {
    /** Starts the bot when a token is kept and it is on; a second call while it runs does nothing. */
    start () {
      if (run !== null) return
      const s = store.read()
      if (!s.on || store.token() === null) { phase = 'off'; return }
      const controller = new AbortController()
      run = { controller, done: loop(controller.signal).catch((e) => { phase = 'error'; error = 'network'; log('bot stopped: ' + String(e?.message ?? e).slice(0, 160)) }).finally(() => { if (run !== null && run.controller === controller) run = null }) }
    },
    async stop () {
      const r = run
      run = null
      phase = 'off'
      // A turn that is going is left to finish in Kybernos; the bot just stops reading Telegram. Never waits more than a few seconds.
      if (r !== null) { r.controller.abort(); await Promise.race([r.done, sleep(3000)]) }
    },
    status () {
      const s = store.read()
      return { state: s.on && store.token() !== null ? phase : 'off', error, bot: s.bot === null ? null : s.bot.username, owner: s.owner === null ? null : s.owner.name, lastSeen }
    },
    /** Checks a token with Telegram before it is kept: `{ ok, bot }` or `{ ok: false, error }`. */
    async check (token) {
      try {
        const me = await createApi({ token, fetchImpl }).me()
        return { ok: true, bot: { id: me.id, username: me.username ?? '' } }
      } catch (e) { return { ok: false, error: e.code === 401 || e.code === 404 ? 'token_refused' : 'network' } }
    },
  }
}

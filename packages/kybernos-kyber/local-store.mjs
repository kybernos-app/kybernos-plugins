// The person's own Telegram bot, answered from THIS computer (no account, no Kybernos server): what is kept in the profile.
//
//   <dsh home>/kybernos/kaby-connect/telegram.json   what is not secret: on or off, the bot's name, the owner's chat, the conversation, the last update read
//   <dsh home>/kybernos/kaby-connect/secrets.json    0600: the bot's token. It never leaves this file except to call Telegram; no route ever gives it back.
//
// Files written atomically and readable by the owner alone. A file that cannot be read is « nothing set »: never fatal.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** A @BotFather token: the bot's number, a colon, 35 characters. */
export const TOKEN_RE = /^[0-9]{5,12}:[A-Za-z0-9_-]{30,50}$/
const CHAT = /^-?[0-9]{1,20}$/
const SESSION = /^[A-Za-z0-9_-]{1,80}$/

export const connectDir = (home) => join(home, 'kybernos', 'kaby-connect')

const readJson = (file) => {
  try {
    const v = JSON.parse(readFileSync(file, 'utf8'))
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch (e) { return {} }
}
const writeAtomic = (file, value) => {
  mkdirSync(join(file, '..'), { recursive: true, mode: 0o700 })
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, file)
  try { chmodSync(file, 0o600) } catch (e) { /* not fatal */ }
}

/** Whose conversation `session` is: a connection given to another agent starts a conversation of its own. One kept before this was written is Kaby's. */
const agentIn = (j) => (typeof j.agent === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(j.agent) ? j.agent : 'kaby')
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : null)

/** `home()` is read at each use (the profile can move). `dir(home)` is the connection's folder: the first bot lived in kaby-connect itself, later ones in kaby-connect/c/<id>. */
export function createStore ({ home, dir = connectDir }) {
  const file = () => join(dir(home()), 'telegram.json')
  const secretsFile = () => join(dir(home()), 'secrets.json')

  /** The state, cleaned: unknown or malformed fields are dropped. */
  const read = () => {
    const j = readJson(file())
    const bot = j.bot !== null && typeof j.bot === 'object' && Number.isSafeInteger(j.bot.id) ? { id: j.bot.id, username: str(j.bot.username, 64) ?? '' } : null
    const owner = j.owner !== null && typeof j.owner === 'object' && CHAT.test(String(j.owner.chatId)) ? { chatId: String(j.owner.chatId), name: str(j.owner.name, 80) ?? '' } : null
    return {
      on: j.on === true,
      bot,
      owner,
      session: typeof j.session === 'string' && SESSION.test(j.session) ? j.session : null,
      agent: agentIn(j),
      route: str(j.route, 400),
      offset: Number.isSafeInteger(j.offset) && j.offset >= 0 ? j.offset : 0,
    }
  }
  const patch = (changes) => {
    const next = { ...read(), ...changes }
    writeAtomic(file(), next)
    return next
  }
  return {
    read,
    patch,
    token () {
      const t = readJson(secretsFile()).telegramToken
      return typeof t === 'string' && TOKEN_RE.test(t) ? t : null
    },
    /** Keeps a new bot: its token in the secrets file, a fresh state (a new bot has no owner yet and its conversation starts over). */
    setBot (token, bot) {
      writeAtomic(secretsFile(), { ...readJson(secretsFile()), telegramToken: token })
      return patch({ on: true, bot, owner: null, session: null, offset: 0 })
    },
    /** Forgets the bot: its token is removed, nothing of it is kept. */
    clear () {
      const s = readJson(secretsFile())
      delete s.telegramToken
      writeAtomic(secretsFile(), s)
      writeAtomic(file(), { on: false, bot: null, owner: null, session: null, offset: 0 })
    },
  }
}

/**
 * The person's own WhatsApp on this computer: <dsh home>/kybernos/kaby-connect/whatsapp.json (on or off, the linked number, the owner's chat, the one-time code that claims it,
 * the conversation). The link's keys are not here: they are in the `auth` folder beside it, written by WhatsApp's client (wa-child.mjs).
 */
const JID = /^[0-9]{5,20}(:[0-9]+)?@(s\.whatsapp\.net|lid)$/
export function createWaStore ({ home, dir = connectDir }) {
  const file = () => join(dir(home()), 'whatsapp.json')
  const read = () => {
    const j = readJson(file())
    const owner = j.owner !== null && typeof j.owner === 'object' && JID.test(String(j.owner.chat)) ? { chat: j.owner.chat, alt: JID.test(String(j.owner.alt)) ? j.owner.alt : null } : null
    return {
      on: j.on === true,
      me: typeof j.me === 'string' && JID.test(j.me) ? j.me : null,
      owner,
      code: typeof j.code === 'string' && /^[0-9]{6}$/.test(j.code) ? j.code : null,
      session: typeof j.session === 'string' && SESSION.test(j.session) ? j.session : null,
      agent: agentIn(j),
      route: str(j.route, 400),
    }
  }
  const patch = (changes) => {
    const next = { ...read(), ...changes }
    writeAtomic(file(), next)
    return next
  }
  return {
    read,
    patch,
    authDir: () => join(dir(home()), 'whatsapp', 'auth'),
    // WhatsApp's client is installed once for every number of this computer.
    runtimeDir: () => join(connectDir(home()), 'whatsapp', 'runtime'),
    clear: () => writeAtomic(file(), { on: false, me: null, owner: null, code: null, session: null }),
  }
}

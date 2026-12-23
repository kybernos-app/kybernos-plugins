// The person's own Telegram bot on this computer: the store, the bot over a fake Telegram and a fake engine, and the host half (the route is in test-connections.mjs).
import { mkdtempSync, rmSync, statSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TMP = mkdtempSync(join(tmpdir(), 'kbky-local-'))
process.env.DSH_HOME = join(TMP, 'dsh')
const { createStore, TOKEN_RE } = await import('./local-store.mjs')
const { createBot, chunks } = await import('./local-telegram.mjs')
const { bubbles } = await import('./local-words.mjs')
const { buildLocal, apply } = await import('./index.js')

let fail = 0
const ok = (n, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + n + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const TOKEN = '123456789:AAHfake_token_for_tests_only_0123456'
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(10) } return false }

/** A Telegram that answers getMe, hands out queued updates once, and records what the bot sent. */
function fakeTelegram ({ refuse = false } = {}) {
  const queue = []
  const sent = []
  let nextId = 1
  const fetchImpl = async (url, init) => {
    const method = url.split('/').pop()
    const body = JSON.parse(init.body || '{}')
    const reply = (result) => ({ status: 200, json: async () => ({ ok: true, result }) })
    if (!url.includes('/bot' + TOKEN + '/') || refuse) return { status: 401, json: async () => ({ ok: false, error_code: 401, description: 'Unauthorized' }) }
    if (method === 'getMe') return reply({ id: 4242, username: 'MonKabyBot', is_bot: true })
    if (method === 'getUpdates') {
      const out = queue.filter((u) => u.update_id >= (body.offset || 0)).splice(0)
      queue.length = 0
      if (out.length === 0) {
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, 30)
          init.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })) }, { once: true })
        })
      }
      return reply(out)
    }
    if (method === 'sendMessage') { sent.push({ chat: String(body.chat_id), text: body.text }); return reply({ message_id: sent.length }) }
    if (method === 'sendChatAction') return reply(true)
    return { status: 404, json: async () => ({ ok: false, error_code: 404 }) }
  }
  const say = (chatId, text, extra = {}) => queue.push({ update_id: nextId++, message: { message_id: nextId, chat: { id: chatId, type: chatId < 0 ? 'group' : 'private' }, from: { id: chatId, first_name: 'Miled', language_code: 'fr' }, text, ...extra } })
  return { fetchImpl, say, sent }
}

/** An engine with one session at a time: a prompt becomes an answer after a short run, or waits for an approval first. */
function fakeEngine ({ approval = false, askFirst = true } = {}) {
  const sessions = new Map()
  const asked = []
  const prompts = []
  let n = 0
  const facade = {
    create: async () => { n += 1; const id = 'session-' + n; sessions.set(id, { events: [], running: false, pending: [] }); return id },
    exists: async (id) => sessions.has(id),
    askFirst: (id) => { asked.push(id); return askFirst ? { ok: true } : { ok: false, error: 'seam_missing' } },
    prompt: async (id, asked) => {
      prompts.push(asked)
      const text = asked.replace(/^\[From [^\]]*\]\n\n/, '')
      const s = sessions.get(id)
      s.running = true
      setTimeout(() => {
        if (approval) { s.running = false; s.pending = ['approval']; setTimeout(() => { s.pending = []; s.running = true; setTimeout(() => finish(s, text), 30) }, 120) } else finish(s, text)
      }, 30)
      return true
    },
    state: async (id) => { const s = sessions.get(id); return s === undefined ? null : { running: s.running, queue: [], pendingInput: s.pending } },
    events: async (id) => sessions.get(id)?.events ?? [],
  }
  const finish = (s, text) => { s.events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Réponse à : ' + text }] } } }); s.running = false }
  return { facade, sessions, asked, prompts }
}

const fastBot = (store, tg, engine, onTurn) => createBot({ store, facade: () => engine.facade, fetchImpl: tg.fetchImpl, pollMs: 10, quietMs: 20, ...(onTurn ? { onTurn } : {}) })

console.log('the store')
{
  const home = join(TMP, 'store')
  const store = createStore({ home: () => home })
  ok('nothing set at first', store.read().on === false && store.token() === null && store.read().owner === null)
  ok('a BotFather token is recognised, other text is not', TOKEN_RE.test(TOKEN) && !TOKEN_RE.test('hello') && !TOKEN_RE.test(TOKEN + ' x'))
  store.setBot(TOKEN, { id: 1, username: 'b' })
  const secrets = join(home, 'kybernos', 'kaby-connect', 'secrets.json')
  ok('the token is kept in a file only its owner can read', store.token() === TOKEN && (statSync(secrets).mode & 0o077) === 0)
  ok('the state file never holds the token', !readFileSync(join(home, 'kybernos', 'kaby-connect', 'telegram.json'), 'utf8').includes(TOKEN))
  store.patch({ owner: { chatId: '77', name: 'M' }, session: 'session-1', offset: 9 })
  store.setBot(TOKEN, { id: 2, username: 'c' })
  ok('a new bot starts over: no owner, no conversation, offset 0', store.read().owner === null && store.read().session === null && store.read().offset === 0)
  store.clear()
  ok('forgetting removes the token and switches it off', store.token() === null && store.read().on === false)
}

console.log('the bot: owner, answers, approvals')
{
  // The first long poll lasts 25 s when nobody writes: « tap Start » must not wait for it.
  const st = createStore({ home: () => join(TMP, 'silent-telegram') })
  st.setBot(TOKEN, { id: 7, username: 'SilentBot' })
  const silent = async (url, o) => (String(url).endsWith('/getMe') ? { status: 200, json: async () => ({ ok: true, result: { id: 7, username: 'SilentBot' } }) } : new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('aborted')))))
  const b = createBot({ store: st, facade: () => null, fetchImpl: silent })
  b.start()
  ok('the page is told to tap Start as soon as Telegram takes the token, before the first poll ends', await until(() => b.status().state === 'waiting_owner'), JSON.stringify(b.status()))
  await b.stop()
}
{
  const home = join(TMP, 'bot')
  const store = createStore({ home: () => home })
  store.setBot(TOKEN, { id: 4242, username: 'MonKabyBot' })
  const tg = fakeTelegram()
  const engine = fakeEngine()
  let turns = 0
  const bot = fastBot(store, tg, engine, () => { turns += 1 })
  bot.start()
  ok('it comes up waiting for its owner', await until(() => bot.status().state === 'waiting_owner'), JSON.stringify(bot.status()))
  tg.say(500, 'bonjour')
  ok('before /start, a message is told to write /start', await until(() => tg.sent.some((m) => m.chat === '500' && m.text.includes('/start'))))
  tg.say(500, '/start')
  ok('/start makes the first person its owner', await until(() => store.read().owner?.chatId === '500') && bot.status().owner === 'Miled')
  ok('and says it answers while the computer is on (in French for a French sender)', tg.sent.some((m) => m.chat === '500' && m.text.includes('ordinateur est allumé')))
  tg.say(600, '/start')
  ok('another person is told the bot answers its owner only', await until(() => tg.sent.some((m) => m.chat === '600' && m.text.includes('propriétaire'))) && store.read().owner.chatId === '500')
  tg.say(600, 'fais un truc')
  await wait(150)
  ok('a stranger never starts a turn', engine.sessions.size === 0)
  tg.say(500, 'quelle heure est-il ?')
  ok("the owner's message is answered by the local Kaby", await until(() => tg.sent.some((m) => m.chat === '500' && m.text === 'Réponse à : quelle heure est-il ?')))
  ok('Kaby is asked to answer briefly, like a chat on the phone', /^\[From Telegram on the phone\. Reply briefly/.test(engine.prompts[0]) && engine.prompts[0].endsWith('\n\nquelle heure est-il ?'), engine.prompts[0])
  ok('in one conversation, put under « ask first » before the message', engine.sessions.size === 1 && engine.asked.length === 1 && store.read().session === 'session-1')
  tg.say(500, 'et demain ?')
  ok('the next message goes to the same conversation, asked first again', await until(() => tg.sent.some((m) => m.text === 'Réponse à : et demain ?')) && engine.sessions.size === 1 && engine.asked.length === 2)
  ok('the answer is only what was said since that message', !tg.sent.some((m) => m.text.includes('quelle heure') && m.text.includes('demain')))
  tg.say(500, '/new')
  ok('/new starts a new conversation', await until(() => store.read().session === null))
  tg.say(500, 'photo', { text: undefined, photo: [{}] })
  ok('a message with no text is told the bot reads text only', await until(() => tg.sent.some((m) => m.text.includes('que le texte'))))
  tg.say(-100123, 'group')
  await wait(100)
  ok('a group chat is ignored', !tg.sent.some((m) => m.chat === '-100123'))
  ok('only the owner\'s real messages are counted (not /start, /new, a stranger, a photo)', turns === 2, String(turns))
  await bot.stop()
  ok('stopped, it says off', bot.status().state === 'off')
}

console.log('the bot: waiting for an approval, a refused seam, a refused token')
{
  const home = join(TMP, 'bot2')
  const store = createStore({ home: () => home })
  store.setBot(TOKEN, { id: 4242, username: 'MonKabyBot' })
  store.patch({ owner: { chatId: '500', name: 'Miled' } })
  const tg = fakeTelegram()
  const engine = fakeEngine({ approval: true })
  const bot = fastBot(store, tg, engine)
  bot.start()
  tg.say(500, 'envoie un mail')
  ok('a step waiting for a yes is said in Telegram, pointing at the screen', await until(() => tg.sent.some((m) => m.text.includes('écran de Kybernos'))))
  ok('and the answer comes once it is given there', await until(() => tg.sent.some((m) => m.text === 'Réponse à : envoie un mail')))
  await bot.stop()

  const home3 = join(TMP, 'bot3')
  const store3 = createStore({ home: () => home3 })
  store3.setBot(TOKEN, { id: 4242, username: 'MonKabyBot' })
  store3.patch({ owner: { chatId: '500', name: 'Miled' } })
  const tg3 = fakeTelegram()
  const engine3 = fakeEngine({ askFirst: false })
  const bot3 = fastBot(store3, tg3, engine3)
  bot3.start()
  tg3.say(500, 'efface tout')
  ok('without « ask first », no message is sent to Kaby and the person is told', await until(() => tg3.sent.some((m) => m.text.includes('pas prêt'))) && [...engine3.sessions.values()].every((s) => s.events.length === 0 && s.running === false))
  await bot3.stop()

  const bot4 = createBot({ store: store3, facade: () => null, fetchImpl: fakeTelegram({ refuse: true }).fetchImpl })
  const r = await bot4.check(TOKEN)
  ok('a token Telegram refuses is said so, and kept nowhere', r.ok === false && r.error === 'token_refused')
  bot4.start()
  ok('a kept token Telegram refuses stops the bot with token_refused', await until(() => bot4.status().state === 'error' && bot4.status().error === 'token_refused'))
  await bot4.stop()
}

console.log('the bot: a paused connection (golden J.14)')
{
  const home = join(TMP, 'bot-muted')
  const store = createStore({ home: () => home })
  store.setBot(TOKEN, { id: 4242, username: 'MonKabyBot' })
  store.patch({ owner: { chatId: '500', name: 'Miled' } })
  const tg = fakeTelegram()
  const engine = fakeEngine()
  let muted = true
  let turns = 0
  const bot = createBot({ store, facade: () => engine.facade, fetchImpl: tg.fetchImpl, pollMs: 10, quietMs: 20, onTurn: () => { turns += 1 }, muted: () => muted })
  bot.start()
  tg.say(500, 'tu es là ?')
  tg.say(777, 'hello')
  tg.say(500, '/new')
  ok('paused: the messages are read (nothing piles up for later)', await until(() => store.read().offset === 4))
  await wait(120)
  ok('paused: nothing at all is sent on this bot — no answer, no « not the owner », no reply to /new', tg.sent.length === 0, JSON.stringify(tg.sent))
  ok('paused: no message becomes a turn of Kaby, none is counted', engine.prompts.length === 0 && turns === 0 && engine.sessions.size === 0)
  ok('paused: the link stays (owner, bot and token kept)', store.read().owner !== null && store.token() === TOKEN && bot.status().state === 'ready')
  muted = false
  tg.say(500, 'et maintenant ?')
  ok('resumed: the next message is answered as before', await until(() => tg.sent.some((m) => m.text === 'Réponse à : et maintenant ?')))
  // An answer still being written when the pause comes is not sent.
  const engineSlow = engine
  tg.say(500, 'une longue question')
  ok('a turn starts', await until(() => engineSlow.prompts.length === 2))
  muted = true
  await wait(200)
  ok('paused during a turn: its answer is not sent', !tg.sent.some((m) => m.text === 'Réponse à : une longue question'))
  await bot.stop()
}

console.log('long answers')
{
  const parts = chunks('a'.repeat(9000))
  ok('a long answer is cut in Telegram-sized messages', parts.length === 3 && parts.every((p) => p.length <= 4000) && parts.join('').length === 9000)
  const b = bubbles('**Salut** !\n\nDeux mots.\n\n## Plan\n' + 'x'.repeat(400) + '\n\n```js\na()\n\nb()\n```\n\n1\n\n' + 'y'.repeat(400) + '\n\n' + 'z'.repeat(400) + '\n\n' + 'w'.repeat(400) + '\n\nfin')
  ok('an answer becomes a few short messages, short paragraphs joined', b[0] === 'Salut !\n\nDeux mots.', JSON.stringify(b))
  ok('heading and bold marks go, a code block stays whole', b[1].startsWith('Plan\n') && b[2] === '```js\na()\n\nb()\n```', JSON.stringify(b))
  ok('never more than six messages, nothing lost', b.length === 6 && b[5].endsWith('fin') && b.join('').includes('w'.repeat(400)), JSON.stringify(b))
  ok('a short answer stays one message', JSON.stringify(bubbles('Il est 15 h.')) === '["Il est 15 h."]')
}

console.log('the host half')
{
  ok('apply does not throw with a bare context', (() => { try { apply({}); return true } catch (e) { return false } })())
  ok('apply does not throw without a context', (() => { try { apply(undefined); return true } catch (e) { return false } })())
  const routes = []
  const effects = []
  apply({ get: (s) => (s === 'webServer' ? { register: (r) => { routes.push(r); return () => {} } } : undefined), inject () {}, effect: (fn) => { effects.push(fn()) } })
  ok('apply mounts its one route (the connections), behind the browser session (not anonymous)', routes.length === 1 && routes[0].path === '/kybernos-kyber/local/connections' && routes[0].auth === undefined)
  ok('and stops the connections when the plugin goes', effects.some((e) => typeof e === 'function'))
  ok('and offers Agent Team the list through its seam', typeof globalThis[Symbol.for('kybernos.connect')]?.list === 'function')
  const built = buildLocal(() => undefined, { home: () => join(TMP, 'built') })
  ok('with nothing set, nothing starts and the list is empty', (built.conns.startAll(), built.conns.statuses().length === 0))
}

rmSync(TMP, { recursive: true, force: true })
process.exit(fail > 0 ? 1 : 0)

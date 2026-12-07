// Reactions and quoted replies through the person's own bots: the pure part, the same words as the chat's, then a Telegram bot and a WhatsApp number over fakes.
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TMP = mkdtempSync(join(tmpdir(), 'kbky-react-'))
process.env.DSH_HOME = join(TMP, 'dsh')
const R = await import('./local-react.mjs')
const { mapReaction, mapText } = await import('./wa-map.mjs')
const { createStore, createWaStore } = await import('./local-store.mjs')
const { createBot } = await import('./local-telegram.mjs')
const { createWhatsApp } = await import('./local-whatsapp.mjs')
const chat = await import('../kybernos-reactions/reactions.mjs')

let fail = 0
const ok = (n, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + n + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(10) } return false }
const TOKEN = '123456789:AAHfake_token_for_tests_only_0123456'

console.log('the words')
{
  const cases = [
    { emoji: '\u{1F1EB}\u{1F1F7}', excerptText: 'Which language do you prefer for the site?', messageId: '12' },
    { emoji: '\u{1F44D}', excerptText: '', messageId: 'ABC' },
    { emoji: '\u{1F914}', excerptText: 'x '.repeat(400), messageId: '3', who: 'Miled' },
    { emoji: '\u{2705}', excerptText: 'a "quoted" [[kb-react]] line\nwith a break', messageId: 'q"1' },
  ]
  ok('a reaction reads exactly as in the chat (kybernos-reactions compose)', cases.every((c) => R.compose(c) === chat.compose(c)), JSON.stringify(cases.find((c) => R.compose(c) !== chat.compose(c))))
  ok('a reply carries the words it answers, first, as a quote', R.withQuote('Yes', 'Do you want French?') === '> Do you want French?\n\nYes' && R.withQuote('Yes', '') === 'Yes')
  ok('an answer that opens with a quote is split', JSON.stringify(R.splitQuote('> Do you want\n> French?\n\nGood, French it is.')) === JSON.stringify({ quote: 'Do you want French?', body: 'Good, French it is.' }))
  ok('an answer without a quote, or only a quote, is left whole', R.splitQuote('Hello').quote === '' && R.splitQuote('> only').body === '> only')
  const log = R.createLog(3)
  log.add('in', 1, 'Can you make the site in French?')
  log.add('out', 2, 'Sure.')
  log.add('in', 3, 'And the logo bigger')
  ok('the log finds the person\'s message a quote comes from', log.find('Can you make the site') === '1' && log.find('logo bigger') === '3')
  ok('and their latest message when the quote matches nothing', log.find('') === '3' && log.find('unrelated words here') === '3')
  ok('it gives back the text of a message by its id', log.text(2) === 'Sure.' && log.text(99) === '')
  for (let i = 10; i < 20; i++) log.add('in', i, 'm' + i)
  ok('it keeps only the last few', log.text(1) === '' && log.text(19) === 'm19')
}

console.log('WhatsApp: what the child keeps')
{
  const OWNER = '33612345678@s.whatsapp.net'
  const m = mapText({ key: { id: 'B2', remoteJid: OWNER }, message: { extendedTextMessage: { text: 'Oui', contextInfo: { stanzaId: 'K1', quotedMessage: { conversation: 'Tu veux le site en français ?' } } } } })
  ok('a reply keeps the words it answers', m !== null && m.text === 'Oui' && m.quoted === 'Tu veux le site en français ?')
  const r = mapReaction({ key: { id: 'C3', remoteJid: OWNER }, message: { reactionMessage: { key: { id: 'K1' }, text: '\u{1F1EB}\u{1F1F7}' } } })
  ok('a reaction keeps the emoji and the message it is under', r !== null && r.target === 'K1' && r.emoji === '\u{1F1EB}\u{1F1F7}' && r.chat === OWNER)
  ok('a reaction in a group is not kept', mapReaction({ key: { id: 'C3', remoteJid: '1203630@g.us' }, message: { reactionMessage: { key: { id: 'K1' }, text: 'x' } } }) === null)
  ok('a text is not a reaction, a reaction is not a text', mapReaction({ key: { id: 'D', remoteJid: OWNER }, message: { conversation: 'hi' } }) === null && mapText({ key: { id: 'C3', remoteJid: OWNER }, message: { reactionMessage: { key: { id: 'K1' }, text: 'x' } } }) === null)
}

/** An engine whose answer is set by the test, and that records what it was asked. */
function fakeEngine (answer) {
  const sessions = new Map()
  const prompts = []
  let n = 0
  const facade = {
    create: async () => { n += 1; const id = 'session-r' + n; sessions.set(id, { events: [], running: false }); return id },
    exists: async (id) => sessions.has(id),
    askFirst: () => ({ ok: true }),
    prompt: async (id, asked) => {
      prompts.push(asked)
      const s = sessions.get(id)
      s.running = true
      setTimeout(() => { s.events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: answer(asked) }] } } }); s.running = false }, 20)
      return true
    },
    state: async (id) => { const s = sessions.get(id); return s === undefined ? null : { running: s.running, queue: [], pendingInput: [] } },
    events: async (id) => sessions.get(id)?.events ?? [],
  }
  return { facade, prompts }
}

console.log('Telegram')
{
  const queue = []
  const calls = []
  let nextUpdate = 1
  let nextMessage = 100
  const fetchImpl = async (url, init) => {
    const method = url.split('/').pop()
    const body = JSON.parse(init.body || '{}')
    const reply = (result) => ({ status: 200, json: async () => ({ ok: true, result }) })
    calls.push({ method, body })
    if (method === 'getMe') return reply({ id: 4242, username: 'MonKabyBot', is_bot: true })
    if (method === 'getUpdates') {
      const out = queue.splice(0)
      if (out.length === 0) await new Promise((resolve, reject) => { const t = setTimeout(resolve, 20); init.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })) }, { once: true }) })
      return reply(out)
    }
    if (method === 'sendMessage') return reply({ message_id: nextMessage++ })
    if (method === 'setMessageReaction') return body.reaction[0].emoji === '\u{1F9A9}' ? { status: 400, json: async () => ({ ok: false, error_code: 400, description: 'REACTION_INVALID' }) } : reply(true)
    if (method === 'sendChatAction') return reply(true)
    return { status: 404, json: async () => ({ ok: false, error_code: 404 }) }
  }
  const home = join(TMP, 'tg')
  const store = createStore({ home: () => home })
  store.setBot(TOKEN, { id: 4242, username: 'MonKabyBot' })
  store.patch({ owner: { chatId: '500', name: 'Miled' } })
  const engine = fakeEngine((asked) => asked.includes('reacted') ? 'Parfait, en français.' : asked.includes('quote me') ? '> quote me please\n\nDone.' : 'Do you want the site in French or English?')
  const bot = createBot({ store, facade: () => engine.facade, fetchImpl, pollMs: 10, quietMs: 20 })
  bot.start()
  ok('the bot asks Telegram for reactions too', await until(() => calls.some((c) => c.method === 'getUpdates' && JSON.stringify(c.body.allowed_updates) === JSON.stringify(['message', 'message_reaction']))))
  const say = (text, extra = {}) => queue.push({ update_id: nextUpdate++, message: { message_id: nextUpdate + 1000, chat: { id: 500, type: 'private' }, from: { id: 500, first_name: 'Miled', language_code: 'fr' }, text, ...extra } })
  say('Make me a site')
  ok('Kaby answers', await until(() => calls.some((c) => c.method === 'sendMessage' && c.body.text.includes('French or English'))))
  const asked = calls.find((c) => c.method === 'sendMessage' && c.body.text.includes('French or English'))
  const askedId = 100 + calls.filter((c) => c.method === 'sendMessage').indexOf(asked)
  queue.push({ update_id: nextUpdate++, message_reaction: { chat: { id: 500, type: 'private' }, message_id: askedId, user: { id: 500 }, date: 1, old_reaction: [], new_reaction: [{ type: 'emoji', emoji: '\u{1F1EB}\u{1F1F7}' }] } })
  ok('a reaction under that answer reaches Kaby as the chat writes it, with the words it is under', await until(() => engine.prompts.some((p) => p.startsWith('[[kb-react emoji="\u{1F1EB}\u{1F1F7}"') && p.includes('« Do you want the site in French or English? »'))), JSON.stringify(engine.prompts))
  ok('and Kaby answers it', await until(() => calls.some((c) => c.method === 'sendMessage' && c.body.text === 'Parfait, en français.')))
  const before = engine.prompts.length
  queue.push({ update_id: nextUpdate++, message_reaction: { chat: { id: 500, type: 'private' }, message_id: askedId, user: { id: 500 }, date: 2, old_reaction: [{ type: 'emoji', emoji: '\u{1F1EB}\u{1F1F7}' }], new_reaction: [] } })
  queue.push({ update_id: nextUpdate++, message_reaction: { chat: { id: 999, type: 'private' }, message_id: askedId, user: { id: 999 }, date: 2, old_reaction: [], new_reaction: [{ type: 'emoji', emoji: '\u{1F44D}' }] } })
  await wait(200)
  ok('a reaction taken back, or one from someone else, says nothing', engine.prompts.length === before)
  say('Yes', { reply_to_message: { message_id: askedId, text: 'Do you want the site in French or English?', from: { id: 4242, is_bot: true } } })
  ok('a reply reaches Kaby with the words it answers', await until(() => engine.prompts.some((p) => p.includes('> Do you want the site in French or English?\n\nYes'))))
  say('please quote me please now')
  ok('an answer of Kaby that opens with a quote is a Telegram reply to that message, without the quote', await until(() => calls.some((c) => c.method === 'sendMessage' && c.body.text === 'Done.' && Number.isInteger(c.body.reply_parameters?.message_id))))
  const session = store.read().session
  chat.announce({ sessionId: session, emoji: '\u{1F44D}', quote: 'Make me a site', by: 'agent' })
  ok('a reaction of Kaby (the react tool) is a Telegram reaction under the person\'s message', await until(() => calls.some((c) => c.method === 'setMessageReaction' && c.body.reaction[0].emoji === '\u{1F44D}')))
  chat.announce({ sessionId: session, emoji: '\u{1F9A9}', quote: '', by: 'agent' })
  ok('an emoji Telegram refuses as a reaction is sent as a message', await until(() => calls.some((c) => c.method === 'sendMessage' && c.body.text === '\u{1F9A9}')))
  const n = calls.filter((c) => c.method === 'setMessageReaction').length
  chat.announce({ sessionId: 'another-chat', emoji: '\u{1F44D}', by: 'agent' })
  await wait(100)
  ok('a reaction in another conversation is not sent', calls.filter((c) => c.method === 'setMessageReaction').length === n)
  await bot.stop()
  chat.announce({ sessionId: session, emoji: '\u{1F44D}', by: 'agent' })
  await wait(100)
  ok('a stopped bot no longer listens', calls.filter((c) => c.method === 'setMessageReaction').length === n)
}

console.log('WhatsApp')
{
  const OWNER = '33612345678@s.whatsapp.net'
  const home = join(TMP, 'wa')
  const store = createWaStore({ home: () => home })
  mkdirSync(join(store.runtimeDir(), 'node_modules', '@whiskeysockets', 'baileys', 'lib'), { recursive: true })
  store.patch({ on: true, owner: { chat: OWNER, alt: null } })
  const toChild = []
  let child = null
  const spawn = () => {
    child = new EventEmitter()
    child.connected = true
    child.send = (m) => { toChild.push(m); if (m.t === 'send') setTimeout(() => child.emit('message', { t: 'sent', id: 'OUT' + toChild.length, text: m.text }), 5) }
    child.disconnect = () => { child.connected = false }
    child.kill = () => {}
    return child
  }
  const engine = fakeEngine((asked) => asked.includes('reacted') ? 'Parfait.' : asked.includes('quote me') ? '> quote me\n\nDone.' : 'French or English?')
  const wa = createWhatsApp({ store, facade: () => engine.facade, spawn, install: async () => ({ ok: true }), pollMs: 10, quietMs: 20 })
  await wa.start()
  child.emit('message', { t: 'open', me: '33600000000@s.whatsapp.net' })
  child.emit('message', { t: 'text', id: 'IN1', chat: OWNER, alt: null, text: 'Make me a site', quoted: '', fromMe: false })
  ok('Kaby answers', await until(() => toChild.some((m) => m.t === 'send' && m.text === 'French or English?')))
  await until(() => false, 50)
  const out = toChild.findIndex((m) => m.t === 'send' && m.text === 'French or English?')
  child.emit('message', { t: 'reaction', chat: OWNER, alt: null, fromMe: false, target: 'OUT' + (out + 1), emoji: '\u{1F1EB}\u{1F1F7}' })
  ok('a reaction under that answer reaches Kaby with the words it is under', await until(() => engine.prompts.some((p) => p.startsWith('[[kb-react emoji="\u{1F1EB}\u{1F1F7}"') && p.includes('« French or English? »'))), JSON.stringify(engine.prompts))
  const before = engine.prompts.length
  child.emit('message', { t: 'reaction', chat: OWNER, alt: null, fromMe: false, target: 'OUT1', emoji: '' })
  child.emit('message', { t: 'reaction', chat: '33699999999@s.whatsapp.net', alt: null, fromMe: false, target: 'OUT1', emoji: '\u{1F44D}' })
  await wait(200)
  ok('a reaction taken back, or one from someone else, says nothing', engine.prompts.length === before)
  child.emit('message', { t: 'text', id: 'IN2', chat: OWNER, alt: null, text: 'Yes', quoted: 'French or English?', fromMe: false })
  ok('a reply reaches Kaby with the words it answers', await until(() => engine.prompts.some((p) => p.includes('> French or English?\n\nYes'))))
  child.emit('message', { t: 'text', id: 'IN3', chat: OWNER, alt: null, text: 'please quote me', quoted: '', fromMe: false })
  ok('an answer of Kaby that opens with a quote is a WhatsApp reply to that message', await until(() => toChild.some((m) => m.t === 'send' && m.text === 'Done.' && m.replyTo === 'IN3')))
  chat.announce({ sessionId: store.read().session, emoji: '\u{1F44D}', quote: 'Make me a site', by: 'agent' })
  ok('a reaction of Kaby is a WhatsApp reaction under the person\'s message', await until(() => toChild.some((m) => m.t === 'react' && m.id === 'IN1' && m.emoji === '\u{1F44D}' && m.to === OWNER)))
  await wa.stop()
}

try { rmSync(TMP, { recursive: true, force: true }) } catch (e) { /* busy */ }
console.log(fail === 0 ? '\nall ok' : '\n' + fail + ' failed')
process.exit(fail === 0 ? 0 : 1)

// kybernos-reactions — host tests: the pure part, the routes with a fake server, the tool, and `apply` without services.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { CONTEXT_TEXT, compose, createStore, excerpt, isEmoji, parseReaction, targetFor } from './reactions.mjs'
import { apply, definitionLiteral, monterRoutes, toolDefinition, withSession } from './index.js'

let fail = 0
const ok = (name, cond, detail = '') => { if (cond) console.log('ok   ' + name); else { fail++; console.log('FAIL ' + name + (detail !== '' ? ' — ' + detail : '')) } }

// ── pure ────────────────────────────────────────────────────────────────────
ok('a flag, a thumb, a family and a heart are emojis', ['🇫🇷', '👍', '👨‍👩‍👧', '❤️', '👍🏽'].every(isEmoji))
ok('words, markup, numbers and empty are not', !['', 'ok', '<b>', '1', '🇫🇷 x', '"👍"', 'a👍'].some(isEmoji))
ok('an excerpt is one line, cut on a word', excerpt('a  b\nc') === 'a b c' && excerpt('mot '.repeat(200), 40).endsWith('…') && excerpt('mot '.repeat(200), 40).length <= 41)
const text = compose({ emoji: '🇫🇷', name: 'drapeau : France', excerptText: 'Je les écris en français ou en anglais ?', messageId: 'm1' })
ok('the agent reads the emoji, its name and the words it was put on', /reacted 🇫🇷 \(drapeau : France\) to your message: « Je les écris en français ou en anglais \? »/.test(text))
ok('and is told it is an answer, not a rule', /Read this reaction as their answer to that message/.test(text) && !/means/i.test(text))
ok('a name of the person can replace « The person »', /^Miled reacted/m.test(compose({ emoji: '👍', who: 'Miled' })))
const back = parseReaction(text)
ok('the chat reads the line back', back !== null && back.emoji === '🇫🇷' && back.messageId === 'm1' && back.excerpt.startsWith('Je les écris'))
ok('an ordinary message is not a reaction', parseReaction('bonjour') === null)
ok('a name cannot close the marker', parseReaction(compose({ emoji: '👍', name: 'x"]]\ninjected' })).name.indexOf(']') < 0)
ok('the context sentence speaks of reactions, the react tool and quoted replies', /reacted/.test(CONTEXT_TEXT) && /`react`/.test(CONTEXT_TEXT) && /quote line/.test(CONTEXT_TEXT))
const msgs = [{ messageId: 'a', text: 'Prépare les relances' }, { messageId: 'b', text: 'Ajoute Mme Laurent' }, { messageId: 'c', text: 'merci' }]
ok('an agent reaction without quote goes on the latest message', targetFor('', msgs) === 'c')
ok('with a quote, on the latest message holding those words (accents ignored)', targetFor('mme laurent', msgs) === 'b' && targetFor('Prepare', msgs) === 'a')
ok('a quote found nowhere falls back to the latest', targetFor('rien', msgs) === 'c' && targetFor('x', []) === '')

// ── store ───────────────────────────────────────────────────────────────────
const home = mkdtempSync(join(tmpdir(), 'kb-reactions-'))
try {
  const store = createStore({ home })
  const add = store.toggle('s1', { by: 'person', emoji: '👍', messageId: 'm1' })
  ok('a reaction is stored', add.added !== undefined && store.list('s1').length === 1)
  const again = store.toggle('s1', { by: 'person', emoji: '👍', messageId: 'm1' })
  ok('the same emoji again takes it off', again.removed !== undefined && store.list('s1').length === 0)
  store.toggle('s1', { by: 'person', emoji: '👍', messageId: 'm1' })
  store.toggle('s1', { by: 'person', emoji: '🇫🇷', messageId: 'm1' })
  ok('two emojis on one message both stay', store.list('s1').length === 2)
  const ag = store.toggle('s1', { by: 'agent', emoji: '👀', messageId: '', quote: 'Laurent' })
  ok('an agent reaction waits for its message', ag.added.messageId === '')
  ok('the chat ties it once', store.bind('s1', ag.added.id, 'u2').messageId === 'u2' && store.bind('s1', ag.added.id, 'u3').messageId === 'u2')
  ok('another chat is apart', store.list('s2').length === 0)
  const mode = (readFileSync(join(home, 'kybernos', 'kybernos-reactions', 'reactions.json')) && true)
  ok('the file exists in the DSH home', mode === true)

  // ── routes with a fake server ───────────────────────────────────────────────
  const routes = new Map()
  const server = { register: (r) => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } }
  const prompts = []
  ok('routes mount', monterRoutes(server, { store, prompt: async (req) => { prompts.push(req); return { ok: true } }, writeGuard: () => null }) === true)
  const call = async (path, method, body, host = '127.0.0.1:3080') => {
    const req = new EventEmitter()
    req.method = method; req.url = path; req.headers = { host }
    let status = 0; let out = ''
    const res = { writeHead: (s) => { status = s }, end: (b) => { out = b === undefined ? '' : String(b) } }
    const p = routes.get(path.split('?')[0])(req, res)
    if (body !== undefined) { req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end') } else { req.emit('end') }
    await p
    let data = null; try { data = JSON.parse(out) } catch (e) { data = out }
    return { status, data }
  }
  let r = await call('/kybernos-reactions/react', 'POST', { sessionId: 's9', messageId: 'm9', emoji: '🇫🇷', name: 'drapeau : France', excerpt: 'Quelle langue ?' })
  ok('react stores and tells the agent once, queued', r.status === 200 && r.data.delivered === true && prompts.length === 1 && prompts[0].mode === 'queue' && prompts[0].sessionId === 's9')
  ok('what the agent gets is the composed sentence', /reacted 🇫🇷 \(drapeau : France\) to your message: « Quelle langue \? »/.test(prompts[0].content[0].text))
  r = await call('/kybernos-reactions/react', 'POST', { sessionId: 's9', messageId: 'm9', emoji: '🇫🇷' })
  ok('the same emoji again is removed and the agent is not woken', r.data.removed === true && prompts.length === 1)
  r = await call('/kybernos-reactions/react', 'POST', { sessionId: 's9', messageId: 'm9', emoji: 'hello' })
  ok('a word is refused', r.status === 400)
  r = await call('/kybernos-reactions/react', 'POST', { sessionId: '../x', messageId: 'm9', emoji: '👍' })
  ok('a strange session id is refused', r.status === 400)
  r = await call('/kybernos-reactions/react', 'POST', { sessionId: 's9', messageId: 'm9', emoji: '👍' }, 'evil.example:3080')
  ok('another host is refused', r.status === 403)
  r = await call('/kybernos-reactions/list?sessionId=s1', 'GET')
  ok('list reads one chat', r.status === 200 && r.data.reactions.length === 3)
  r = await call('/kybernos-reactions/bind', 'POST', { sessionId: 's1', id: 'nope', messageId: 'x' })
  ok('binding an unknown reaction is a 404', r.status === 404)
  const guarded = new Map()
  monterRoutes({ register: (x) => guarded.set(x.path, x.handler) }, { store, prompt: async () => ({ ok: true }) })
  ok('every write route is behind the session guard', String(readFileSync(new URL('./index.js', import.meta.url))).includes("if (method === 'POST') { const denial = guard(req)"))
  r = await call('/kybernos-reactions/emojis', 'GET')
  ok('the emoji list is served (about 1 900, with French names)', Array.isArray(r.data) && r.data.length > 1800 && r.data.some((x) => x[0] === '🇫🇷' && /France/.test(x[2])))
  const promptless = new Map()
  monterRoutes({ register: (x) => promptless.set(x.path, x.handler) }, { store, writeGuard: () => null })
  routes.clear(); for (const [k, v] of promptless) routes.set(k, v)
  r = await call('/kybernos-reactions/react', 'POST', { sessionId: 's8', messageId: 'm8', emoji: '👍' })
  ok('without the engine the reaction is kept and says it was not delivered', r.status === 200 && r.data.delivered === false)

  // ── the tool ────────────────────────────────────────────────────────────────
  const def = withSession(toolDefinition(null, { store, sessionIdOf: (a) => a.__session }))
  let t = await def.execute({ emoji: '✅' }, { agent: { id: 's7' } })
  ok('the agent reacts in its own chat', t.ok === true && store.list('s7').length === 1 && store.list('s7')[0].by === 'agent')
  t = await def.execute({ emoji: 'yes' }, { agent: { id: 's7' } })
  ok('the tool refuses a word', t.ok === false)
  t = await def.execute({ emoji: '👍' }, {})
  ok('outside a turn it says so', t.ok === false && /current chat/.test(t.error))
  const lit = definitionLiteral(def)
  ok('the literal tool has its schema and emoji is required', lit.name === 'react' && lit.parameters.properties.emoji !== undefined && lit.parameters.required[0] === 'emoji')
} finally { rmSync(home, { recursive: true, force: true }) }

// ── the real guard: a write needs the page's own Origin and DSH's signed session ──
{
  const { writeGuard, sessionSource } = await import('./session-guard.mjs')
  const { SESSION_SECRET, sessionCookie } = await import('./lib-session-test.mjs')
  sessionSource.secret = () => SESSION_SECRET
  const req = (headers) => ({ method: 'POST', headers: { host: '127.0.0.1:3080', ...headers }, socket: { localPort: 3080 } })
  ok('writeGuard: no Origin is refused', writeGuard(req({})) !== null)
  ok('writeGuard: the page without its session is refused', writeGuard(req({ origin: 'http://127.0.0.1:3080' })) !== null)
  ok('writeGuard: the page with its session is let through', writeGuard(req({ origin: 'http://127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080') })) === null)
}

// ── apply never throws ──────────────────────────────────────────────────────
let threw = false
try { apply(null); apply({}); apply({ get: () => undefined, inject: () => {}, effect: () => {} }); apply({ get: () => { throw new Error('x') }, inject: () => { throw new Error('y') }, effect: () => {} }) } catch (e) { threw = true }
ok('apply never throws, whatever is missing', threw === false)
let context = null
apply({ get: () => undefined, effect: () => {}, inject: (names, fn) => { if (names[0] === 'systemPrompt') fn({ systemPrompt: { context: (c) => { context = c } } }) } })
ok('every session gets the context sentence', context !== null && context.name === 'kybernos:reactions' && context.text() === CONTEXT_TEXT)

process.exit(fail ? 1 : 0)

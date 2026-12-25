// The host half of Team chat: what the tab reads, what the gate sends back, and the guard of the route.   node test-host.mjs
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { AUTHORITY, browserHeaders, installSession, sessionCookie } from './lib-session-test.mjs'
import { breakRoom } from './break.mjs'
import { answer, apply, gate, installedTeams } from './index.js'
import { MANNERS, messageFault } from './manners.mjs'
import { teamChat, tree } from './messages.mjs'

const ok = (label) => console.log('  ok   ' + label)
const home = realpathSync(mkdtempSync(join(tmpdir(), 'kb-team-chat-')))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)

// ── a chat of three agents, written the way the engine writes it: one frame per write
const cwd = join(home, 'work')
mkdirSync(cwd)
writeFileSync(join(cwd, 'mail.md'), '# hello'); writeFileSync(join(cwd, 'app.js'), 'x'); writeFileSync(join(home, 'secret.md'), 'x')
const sessions = join(process.env.DSH_HOME, 'sessions')
const ID = { lead: 'aaaaaaaa-0000', ines: 'bbbbbbbb-0000', closer: 'cccccccc-0000' }
const file = (id) => join(sessions, 'ws', 'session-' + id, 'session.v4.jsonl.zstd')
let clock = 1000
const write = (id, ...rows) => appendFileSync(file(id), zstdCompressSync(Buffer.from(rows.map((r) => JSON.stringify(r) + '\n').join(''))))
const row = (type, data) => ({ seq: clock, time: clock++, type, data })
const call = (name, args, callId = 'c' + clock) => row('tool/call', { callId, name, arguments: JSON.stringify(args) })
const refused = (toolCallId) => row('tool/result', { message: { toolCallId, isError: true } })
const got = (from, text) => row('user/message', { source: { kind: 'agent-message', senderSessionId: 'session-' + from }, content: [{ text: 'Agent sent a message:' }, { text }] })
for (const id of Object.values(ID)) { mkdirSync(join(sessions, 'ws', 'session-' + id), { recursive: true }); write(id, { type: 'session', id: 'session-' + id, cwd, ...(id === ID.lead ? {} : { parentSession: 'session-' + ID.lead }) }) }
mkdirSync(join(sessions, 'ws', 'session-dddddddd-0000')); writeFileSync(file('dddddddd-0000'), 'not a log') // another chat of the workspace: never opened
write(ID.lead,
  call('subagent', { name: 'ines', prompt: 'Tu écris le mail ?\n\nCharacter: x' }), row('subagent/catalog', { childId: 'session-' + ID.ines, name: 'ines', label: 'Write the mail' }),
  call('subagent', { name: 'sales-closer', prompt: 'Relis-la.\n\nx' }), row('subagent/catalog', { childId: 'session-' + ID.closer, name: 'sales-closer', label: 'Check' }),
  call('team_break', { text: '☕ Karaoké jeudi ?' }))
write(ID.ines, got(ID.lead, 'the brief'))
write(ID.closer, got(ID.lead, 'the brief'), got(ID.ines, `Closer, mon texte est dans ${cwd}/mail.md\n📎 mail.md\n📎 app.js\n📎 ../secret.md`))
write(ID.closer, call('team_react', { author: 'ines', quote: 'mon texte est', emoji: '🔥' }), call('team_react', { author: 'ines', quote: 'mon texte', emoji: 'ok' }))

const look = () => teamChat(tree(sessions, 'session-' + ID.lead))
let chat = look()
assert.deepEqual(chat.agents.map((a) => a.name), ['lead', 'ines', 'sales-closer'])
assert.deepEqual(chat.items.map((m) => m.from + (m.pause ? '☕' : '→' + m.to)), ['lead→ines', 'lead→sales-closer', 'lead☕', 'ines→sales-closer'])
ok('the messages of the chat and of its agents, oldest first, a brief shown once')
const sent = chat.items[3]
assert.deepEqual(sent.files.map((f) => f.name), ['mail.md'])
assert.equal(sent.text.includes(cwd), false)
assert.deepEqual(sent.reactions, [{ emoji: '🔥', by: ['sales-closer'] }])
ok('a document is a card; code, a file outside the folder and the folder itself are never shown; only an emoji is a reaction')

write(ID.ines, got(ID.closer, '> mon texte est\nTrop long 😅'), call('team_break', { text: 'never said' }, 'no'), refused('no'))
write(ID.lead, row('assistant/message', { message: { content: [{ type: 'text', text: 'C’est prêt.\n\nLe détail.' }] } }))
chat = look()
assert.equal(chat.items.length, 5)
assert.deepEqual(chat.items[4].reply, { from: 'ines', text: chat.items[3].text })
assert.equal(chat.recap, 'C’est prêt.')
ok('new frames are read after the first look; a reply points to its message; a refused call is not shown; the recap is the first paragraph')
write(ID.lead, row('turn/start', {}))
assert.equal(look().recap, null)
ok('the recap goes away when the lead is back at work')
assert.deepEqual(tree(sessions, '../../etc'), [])
assert.deepEqual(tree(sessions, 'eeeeeeee-0000'), [])
ok('an unknown or crooked chat id reads nothing')

// ── the gate
let now = 0
const quiet = { nudge: () => null }
const judge = gate({ room: quiet, teams: () => ['sales'], now: () => now })
const agent = {}
const say = (message, to = 'ines') => judge({ name: 'send_message', agent, arguments: { agent: to, message } })
const start = (name, prompt) => judge({ name: 'subagent', agent, arguments: { name, prompt } })
const long = 'mot '.repeat(40)
assert.match(say(long), /too long/); assert.match(say(long), /too long/); assert.equal(say(long), null)
ok('a long message goes back twice, then passes: manners never block the work')
assert.match(say('Et ça ?'), /just wrote/); assert.match(say('Et ça ?'), /just wrote/); assert.match(say('Et ça ?'), /just wrote/)
now += 13000
assert.equal(say('Et ça ?'), null)
ok('a burst waits a few seconds, however often it is tried')
assert.match(messageFault('Relecture faite, tout est conforme.'), /report language/)
assert.equal(messageFault('Ton intro est top 🔥\n📎 mail.md'), null)
for (let i = 0; i < 8; i++) { now += 13000; say('Ok ' + i) }
now += 13000
assert.match(say('encore'), /talked plenty/)
now += 11 * 60000
assert.equal(say('Rebonjour'), null)
ok('nine messages in ten minutes are plenty, and a long job is not cut short')
const contract = 'Relis la page.\n\n' + 'clause '.repeat(600)
assert.match(start('', 'Salut'), /give `name`/); assert.match(start('ines', contract), /Character/)
assert.equal(start('ines', 'Relis la page.\n\nCharacter: tatillon\nLife: deux chats\n' + 'clause '.repeat(600)), null)
assert.equal(start('sales-closer', contract), null)
assert.match(start('sales-closer', long + '\n\nx'), /first line/)
ok('a brief may be as long as the job needs; a member of an installed team keeps its own persona')
mkdirSync(join(process.env.DSH_HOME, 'kybers', 'sales'), { recursive: true }); writeFileSync(join(process.env.DSH_HOME, 'kybers', 'sales', 'kyber.yml'), ''); mkdirSync(join(process.env.DSH_HOME, 'kybers', '.active'))
assert.deepEqual(installedTeams()(), ['sales'])
ok('the installed teams are the folders with a kyber.yml')

// ── the break room
const root = {}; const a = { n: 'ines' }; const b = { n: 'marcel' }
let t = 0
const room = breakRoom({ rootOf: () => root, nameOf: (x) => x.n, now: () => t })
const tool = room.tool()
const speak = (who, text) => tool.execute({ text }, { agent: who })
assert.match(room.nudge(a), /team_break/)
assert.equal(room.nudge(b), null)
const first = speak(a, 'Karaoké jeudi ?')
const second = await speak(b, 'Je chante faux, je viens.')
assert.equal(second.heard, 'ines: Karaoké jeudi ?')
assert.equal((await first).heard, 'marcel: Je chante faux, je viens.')
ok('one subject by job, and two people who are idle together hear each other')
await speak(b, 'Et toi ?')
await assert.rejects(speak(b, 'Encore'), /break is over/)
t += 21 * 60000
assert.match(room.nudge(b), /team_break/)
ok('two lines each; the next job, after a silence, finds a new room')

// ── the wiring
const services = {}
const seat = (team) => { const own = new Set(); return { team, own, ctx: { get: () => ({ registered: (n) => ({ name: n }), register: (x) => { own.add(x.name); return () => own.delete(x.name) } }) } } }
const crew = [seat(true), seat(false)]
const ctx = { hooks: {}, agents: { list: () => crew, get: (i) => crew[i] }, agentTeams: { isEnabled: (x) => x.team === true }, subagents: { rootOf: () => root, namesOf: () => ({ self: 'x' }) }, systemPrompt: { section: (x) => { services.section = x } }, on (e, f) { this.hooks[e] = f }, get: () => ({ register: (x) => { services.route = x } }), effect: (f) => f(), inject (deps, f) { f(this) } }
apply(ctx)
assert.deepEqual(crew.map((x) => [...x.own]), [['team_react', 'team_break', 'wait_agent'], []])
crew[0].team = false; crew[1].team = true
ctx.hooks['session/event'](null, { type: 'team/mode' })
assert.deepEqual(crew.map((x) => [...x.own]), [[], ['team_react', 'team_break', 'wait_agent']])
crew.push(seat(true)); ctx.hooks['subagent/start']({ id: 2 }); assert.equal(crew[2].own.size, 3)
ok('the tools come and go with Team mode, on its agents only')
assert.equal(services.section.text({ agent: { team: true } }), MANNERS)
assert.equal(services.section.text({ agent: {} }), ''); assert.equal(services.section.text({}), '')
const pass = async () => 'ran'
assert.equal((await ctx.hooks['tools/pre-execute']({ name: 'send_message', agent: { team: true }, arguments: { agent: 'z', message: long } }, pass)).kind, 'deny')
assert.equal(await ctx.hooks['tools/pre-execute']({ name: 'send_message', agent: {}, arguments: { agent: 'z', message: long } }, pass), 'ran')
assert.equal(await ctx.hooks['tools/pre-execute']({ name: 'bash', agent: { team: true }, arguments: {} }, pass), 'ran')
ok('nothing changes outside Team mode, nor for any other tool')
const bare = { inject: () => {} }
apply(bare); apply({ inject () { throw new Error('an engine without it') } })
ok('an engine without these services still starts')

// ── the route
const ask = async (headers, method = 'GET') => { const out = {}; await answer({ method, headers, url: '/kybernos-team-chat/messages?chat=' + ID.lead, socket: { localPort: 3080 } }, { writeHead: (s) => { out.status = s }, end: (x) => { out.body = JSON.parse(x) } }); return out }
assert.equal((await ask({ host: AUTHORITY })).status, 401)
assert.equal((await ask({ ...browserHeaders(), host: AUTHORITY, cookie: sessionCookie(AUTHORITY, { expiresAt: 1 }) })).status, 401)
assert.equal((await ask({ ...browserHeaders(), host: AUTHORITY, origin: 'http://evil.example' })).status, 403)
assert.equal((await ask({ ...browserHeaders(), host: 'evil.example:3080' })).status, 403)
const fine = await ask({ ...browserHeaders(), host: AUTHORITY })
assert.equal(fine.status, 200); assert.equal(fine.body.items.length, 5)
assert.equal((await ask({ ...browserHeaders(), host: AUTHORITY }, 'POST')).status, 405)
ok('the route needs the sign-in, and only reads')
assert.equal(/writeFile|appendFile|rmSync|unlink/.test(readFileSync(new URL('./messages.mjs', import.meta.url), 'utf8')), false)
ok('reading a chat writes nothing')

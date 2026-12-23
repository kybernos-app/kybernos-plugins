// The connections of this computer (Kybernos Connect): the list and its first adoption, several Telegram bots and WhatsApp numbers side by side, the agent of each one,
// the seam other bundles read, and the page's route behind the signed session. Telegram and WhatsApp are fakes; nothing leaves this machine.
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TMP = mkdtempSync(join(tmpdir(), 'kbky-conn-'))
process.env.DSH_HOME = join(TMP, 'dsh')
const { createConnections, publishSeam, folderOf, SEAM, countTurn, readCounts, DAYS } = await import('./local-connections.mjs')
const { connectDir } = await import('./local-store.mjs')
const { createConnectionsHandler, CONNECT_ROUTE } = await import('./local-routes.mjs')
const { installSession, sessionCookie } = await import('./lib-session-test.mjs')

let fail = 0
const ok = (n, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + n + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(10) } return false }
const BOTS = { '111111111:AAHfake_token_one_for_tests_0123456': 'ShopBot', '222222222:AAHfake_token_two_for_tests_0123456': 'HomeBot' }
const [T1, T2] = Object.keys(BOTS)

/** A Telegram that knows two bots and has nothing to say. */
const fetchImpl = async (url, init) => {
  const token = (url.match(/\/bot([^/]+)\//) || [])[1]
  const method = url.split('/').pop()
  if (BOTS[token] === undefined) return { status: 401, json: async () => ({ ok: false, error_code: 401 }) }
  if (method === 'getMe') return { status: 200, json: async () => ({ ok: true, result: { id: Number(token.split(':')[0]), username: BOTS[token] } }) }
  if (method === 'getUpdates') {
    await new Promise((resolve, reject) => { const t = setTimeout(resolve, 30); init.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })) }, { once: true }) })
    return { status: 200, json: async () => ({ ok: true, result: [] }) }
  }
  return { status: 200, json: async () => ({ ok: true, result: true }) }
}
/** WhatsApp's child, faked: it records how it was started. */
const kids = []
const spawn = (cmd, args) => {
  const c = new EventEmitter()
  c.args = args; c.connected = true; c.sent = []
  c.send = (m) => { c.sent.push(m) }
  c.disconnect = () => { c.connected = false }
  c.kill = () => { c.connected = false; setTimeout(() => c.emit('exit', 0), 5) }
  kids.push(c)
  return c
}
let installs = 0
const install = async ({ dir }) => { installs += 1; await wait(20); const d = join(dir, 'node_modules', '@whiskeysockets', 'baileys', 'lib'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'index.js'), ''); return { ok: true } }
const build = (home) => createConnections({ home: () => home, facade: () => null, fetchImpl, spawn, install, timing: { sleep: () => wait(5) } })

console.log('the list, and the bot and number made before it')
{
  const home = join(TMP, 'old')
  mkdirSync(connectDir(home), { recursive: true })
  writeFileSync(join(connectDir(home), 'telegram.json'), JSON.stringify({ on: true, bot: { id: 1, username: 'OldBot' } }))
  writeFileSync(join(connectDir(home), 'whatsapp.json'), JSON.stringify({ on: false }))
  const conns = build(home)
  const l = conns.list()
  ok('the first bot and number are adopted as tg-1 and wa-1, answered by Kaby', l.length === 2 && l[0].id === 'tg-1' && l[1].id === 'wa-1' && l.every((c) => c.agent === 'kaby'), JSON.stringify(l))
  ok('their files stay where they were', folderOf(home, 'tg-1') === connectDir(home) && conns.status('tg-1').bot === 'OldBot')
  ok('the list is kept', JSON.parse(readFileSync(join(connectDir(home), 'connections.json'), 'utf8')).list.length === 2)
  ok('an empty profile has an empty list (and writes nothing)', build(join(TMP, 'empty')).list().length === 0 && !existsSync(join(connectDir(join(TMP, 'empty')), 'connections.json')))
}

console.log('several bots and numbers side by side')
{
  const home = join(TMP, 'multi')
  let n = 0
  const conns = createConnections({ home: () => home, facade: () => null, fetchImpl, spawn, install, newId: () => 'n' + (++n), timing: { sleep: () => wait(5) } })
  const a = conns.add('telegram')
  const b = conns.add('telegram')
  const w1 = conns.add('whatsapp')
  const w2 = conns.add('whatsapp')
  ok('a new connection is added empty, of its kind', a.ok && a.id === 'tg-n1' && b.id === 'tg-n2' && w1.id === 'wa-n3' && conns.status('tg-n1').state === 'off')
  ok('an unknown kind is refused', conns.add('fax').ok === false)
  ok('each has a folder of its own', folderOf(home, 'tg-n1') !== folderOf(home, 'tg-n2') && folderOf(home, 'tg-n1').endsWith(join('c', 'tg-n1')))
  const r1 = conns.runner('tg-n1'); r1.store.setBot(T1, { id: 1, username: 'ShopBot' }); r1.bot.start()
  const r2 = conns.runner('tg-n2'); r2.store.setBot(T2, { id: 2, username: 'HomeBot' }); r2.bot.start()
  ok('two bots run at once, each with its own token', await until(() => conns.status('tg-n1').state === 'waiting_owner' && conns.status('tg-n2').state === 'waiting_owner'))
  ok('each token is in its own folder', JSON.parse(readFileSync(join(folderOf(home, 'tg-n2'), 'secrets.json'), 'utf8')).telegramToken === T2)
  await Promise.all([conns.runner('wa-n3').wa.start(), conns.runner('wa-n4').wa.start()])
  ok('two numbers linked at once share one install of WhatsApp', installs === 1 && kids.length === 2, String(installs))
  ok('each number has its own keys, the client is shared', kids[0].args[2] !== kids[1].args[2] && kids[0].args[1] === kids[1].args[1])
  ok('Agent Team can say who answers', conns.setAgent('tg-n2', 'support').ok && conns.status('tg-n2').agent === 'support' && conns.status('tg-n1').agent === 'kaby')
  globalThis[Symbol.for('kybernos.agentTeams')] = { version: 1, list: () => [{ id: 'support', name: 'Équipe support', members: 2 }], resolve: (id) => (id === 'support' ? { id, name: 'Équipe support', mission: '', skills: [], file: '/x/kyber.yml', roles: [], stages: [] } : null) }
  ok('the page gets the agent\'s name from Agent Team when it has one', conns.status('tg-n2').agentName === 'Équipe support' && conns.status('tg-n1').agentName === undefined)
  ok('the page gets the agents a connection can be given to', JSON.stringify(conns.agents()) === JSON.stringify([{ id: 'support', name: 'Équipe support', members: 2 }]))
  delete globalThis[Symbol.for('kybernos.agentTeams')]
  ok('a team that is gone is said, and nobody else is offered', conns.status('tg-n2').agentGone === true && conns.status('tg-n2').agentName === undefined && conns.agents().length === 0)
  ok('a bad agent name or connection is refused', conns.setAgent('tg-n2', '../x').ok === false && conns.setAgent('tg-zz', 'kaby').ok === false)
  ok('J.14: one connection is paused, the others are not, and its agent is kept', conns.setMuted('tg-n2', true).ok && conns.status('tg-n2').muted === true && conns.status('tg-n2').agent === 'support' && conns.status('tg-n1').muted === false && conns.status('wa-n3').muted === false)
  ok('J.14: the pause is kept in the list file (it survives a restart)', JSON.parse(readFileSync(join(home, 'kybernos', 'kaby-connect', 'connections.json'), 'utf8')).list.find((c) => c.id === 'tg-n2').muted === true)
  ok('J.14: setting the agent again keeps the pause; resuming takes it off the file', conns.setAgent('tg-n2', 'support').ok && conns.status('tg-n2').muted === true && conns.setMuted('tg-n2', false).ok && conns.status('tg-n2').muted === false && JSON.parse(readFileSync(join(home, 'kybernos', 'kaby-connect', 'connections.json'), 'utf8')).list.find((c) => c.id === 'tg-n2').muted === undefined)
  ok('J.14: a pause that is not a yes or no, or an unknown connection, is refused', conns.setMuted('tg-n2', 'yes').ok === false && conns.setMuted('tg-zz', true).ok === false)
  const before = folderOf(home, 'tg-n1')
  await conns.remove('tg-n1')
  ok('removing one stops it, erases its folder and takes it off the list; the others run on', !existsSync(before) && conns.find('tg-n1') === null && conns.status('tg-n2').state === 'waiting_owner')
  const unpublish = publishSeam(conns)
  const seam = globalThis[SEAM]
  ok('the seam lists the connections, nothing secret', seam.list().length === 3 && seam.list().every((c) => Object.keys(c).join() === 'id,kind,label,agent'))
  ok('each with the name the person knows it by: the bot\'s @name, empty until linked', /^@/.test(seam.list().find((c) => c.id === 'tg-n2').label) && seam.list().filter((c) => c.kind === 'whatsapp').every((c) => typeof c.label === 'string'), JSON.stringify(seam.list()))
  ok('and sets an agent', seam.setAgent('wa-n3', 'compta').ok && conns.status('wa-n3').agent === 'compta')
  unpublish()
  ok('and goes with the plugin', globalThis[SEAM] === undefined)
  await conns.stopAll()
}

console.log("the page's route")
{
  installSession(process.env.DSH_HOME)
  const home = join(TMP, 'route')
  const conns = build(home)
  const server = createServer(createConnectionsHandler({ conns }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const authority = '127.0.0.1:' + port
  const browser = { origin: 'http://' + authority, cookie: sessionCookie(authority) }
  const call = (method, headers, body) => new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: CONNECT_ROUTE, method, headers: { ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) } }, (res) => {
      let data = ''
      res.on('data', (c) => { data += c })
      res.on('end', () => { let json = null; try { json = JSON.parse(data) } catch (e) { /* none */ } resolve({ status: res.statusCode, json, text: data }) })
    })
    req.on('error', reject)
    if (body !== undefined) req.write(JSON.stringify(body))
    req.end()
  })
  ok('no signed session, nothing (401)', (await call('GET', { origin: browser.origin })).status === 401)
  ok('a foreign Origin cannot add (403)', (await call('POST', { origin: 'http://evil.example', cookie: browser.cookie }, { add: 'telegram' })).status === 403 && conns.list().length === 0)
  ok('nor a request through the phone link', (await call('POST', { ...browser, 'x-kybernos-tunnel': '1' }, { add: 'telegram' })).status === 403 && conns.list().length === 0)
  ok('the list starts empty', (await call('GET', browser)).json.list.length === 0)
  const added = await call('POST', browser, { add: 'telegram' })
  const id = added.json.id
  ok('{ add } makes one and says its id, with BotFather\'s link', added.status === 200 && /^tg-/.test(id) && added.json.list[0].father === 'https://t.me/BotFather')
  ok('a text that is not a token is refused', (await call('POST', browser, { id, token: 'nope' })).json.error === 'bad_token')
  const linked = await call('POST', browser, { id, token: T1 })
  ok('a good token is checked, kept and the bot started', linked.status === 200 && linked.json.list[0].bot === 'ShopBot' && !linked.text.includes(T1), linked.text)
  const other = (await call('POST', browser, { add: 'telegram' })).json.id
  ok('the same bot in a second connection is refused (it would read the same messages)', (await call('POST', browser, { id: other, token: T1 })).status === 409)
  ok('another bot goes in', (await call('POST', browser, { id: other, token: T2 })).json.list.find((c) => c.id === other).bot === 'HomeBot')
  ok('the bot\'s own link comes with it', await until(async () => (await call('GET', browser)).json.list.find((c) => c.id === other).botUrl === 'https://t.me/HomeBot?start=kaby'))
  ok('{ agent } sets who answers', (await call('POST', browser, { id: other, agent: 'support' })).json.list.find((c) => c.id === other).agent === 'support')
  const paused = await call('POST', browser, { id: other, muted: true })
  ok('J.14: { muted: true } pauses that connection only, its bot still linked', paused.status === 200 && paused.json.list.find((c) => c.id === other).muted === true && paused.json.list.find((c) => c.id === other).bot === 'HomeBot' && paused.json.list.find((c) => c.id === id).muted === false)
  ok('J.14: { muted: false } resumes it', (await call('POST', browser, { id: other, muted: false })).json.list.find((c) => c.id === other).muted === false)
  ok('an unknown connection is 404', (await call('POST', browser, { id: 'tg-nothere', off: true })).status === 404)
  const wa = (await call('POST', browser, { add: 'whatsapp' })).json.id
  const k = kids.length
  ok('{ on: true } links a WhatsApp number and answers at once', (await call('POST', browser, { id: wa, on: true })).status === 200 && await until(() => kids.length === k + 1))
  ok('{ off: true } unlinks and keeps the connection', (await call('POST', browser, { id, off: true })).json.list.find((c) => c.id === id).state === 'off' && conns.find(id) !== null)
  ok('a disconnected bot keeps its name (`was`), so the page still lists it; one never linked has none', (await call('GET', browser)).json.list.find((c) => c.id === id).was === '@ShopBot' && (await call('POST', browser, { add: 'telegram' })).json.list.filter((c) => c.kind === 'telegram' && c.was === undefined && c.bot === null).length >= 1)
  ok('{ remove: true } erases it', (await call('POST', browser, { id: wa, remove: true })).json.list.every((c) => c.id !== wa))
  ok('an unknown body is refused', (await call('POST', browser, { id: other, hello: 1 })).status === 400)
  await conns.stopAll()
  server.close()
}

console.log('counts for the chart')
{
  const home = join(TMP, 'counts')
  const day = (s) => Date.parse(s + 'T12:00:00Z')
  ok('nothing counted yet, nothing read', Object.keys(readCounts(home, 'tg-a', day('2026-12-05'))).length === 0)
  countTurn(home, 'tg-a', day('2026-12-05'))
  countTurn(home, 'tg-a', day('2026-12-05'))
  countTurn(home, 'tg-a', day('2026-12-04'))
  countTurn(home, 'wa-1', day('2026-12-05'))
  const c = readCounts(home, 'tg-a', day('2026-12-05'))
  ok('each answered message adds one to its day, per connection', c['2026-12-05'] === 2 && c['2026-12-04'] === 1 && readCounts(home, 'wa-1', day('2026-12-05'))['2026-12-05'] === 1, JSON.stringify(c))
  ok('the first number keeps its counts beside its files', existsSync(join(folderOf(home, 'wa-1'), 'counts.json')))
  const later = readCounts(home, 'tg-a', day('2026-12-05') + DAYS * 86400000)
  ok('only the last ' + DAYS + ' days are read', later['2026-12-05'] === undefined && Object.keys(later).length === 0, JSON.stringify(later))
  writeFileSync(join(folderOf(home, 'tg-a'), 'counts.json'), '{"days":{"nope":3,"2026-12-05":-1,"2026-12-04":"9"}}')
  ok('a damaged file gives nothing, never a throw', Object.keys(readCounts(home, 'tg-a', day('2026-12-05'))).length === 0)
  const conns = createConnections({ home: () => home, facade: () => null, fetchImpl, spawn, install, now: () => day('2026-12-05'), timing: { sleep: () => wait(5) } })
  const id = conns.add('telegram').id
  countTurn(home, id, day('2026-12-05'))
  ok('a connection\'s status carries its counts', conns.status(id).counts['2026-12-05'] === 1)
  await conns.stopAll()
}

rmSync(TMP, { recursive: true, force: true })
process.exit(fail > 0 ? 1 : 0)

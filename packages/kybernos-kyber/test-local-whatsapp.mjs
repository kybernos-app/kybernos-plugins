// The person's own WhatsApp on this computer: what the child keeps of a message, the install, the link and its code, who is answered, the unlink, and the page's route.
// WhatsApp is never reached: the child is a fake that speaks the same messages as wa-child.mjs.
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TMP = mkdtempSync(join(tmpdir(), 'kbky-wa-'))
process.env.DSH_HOME = join(TMP, 'dsh')
const { mapText, oneToOne } = await import('./wa-map.mjs')
const { createWaStore } = await import('./local-store.mjs')
const { createWhatsApp, installRuntime, runtimeReady } = await import('./local-whatsapp.mjs')
const { createWaHandler, WA_ROUTE } = await import('./local-routes.mjs')
const { installSession, sessionCookie } = await import('./lib-session-test.mjs')

let fail = 0
const ok = (n, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + n + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(10) } return false }
const OWNER = '33611111111@s.whatsapp.net'
const STRANGER = '33622222222@s.whatsapp.net'
const ME = '33733333333@s.whatsapp.net'

console.log('what the child keeps of a message')
{
  const msg = (key, message) => ({ key: { id: 'A1', fromMe: false, ...key }, message })
  ok('a plain text of a one-to-one chat is kept, with where to answer', JSON.stringify(mapText(msg({ remoteJid: OWNER }, { conversation: 'salut' }))) === JSON.stringify({ id: 'A1', chat: OWNER, alt: null, text: 'salut', fromMe: false }))
  ok('an extended text is kept too, and its other address', mapText(msg({ remoteJid: '123456789@lid', remoteJidAlt: OWNER }, { extendedTextMessage: { text: 'yo' } }))?.alt === OWNER)
  ok('a group is not kept', mapText(msg({ remoteJid: '1203630@g.us' }, { conversation: 'x' })) === null && !oneToOne('status@broadcast'))
  ok('a picture, even with a caption, is not kept', mapText(msg({ remoteJid: OWNER }, { imageMessage: { caption: 'x' } })) === null)
  ok('an empty text is not kept', mapText(msg({ remoteJid: OWNER }, { conversation: '  ' })) === null)
  ok('a wrapped text is looked through by the normalizer', mapText(msg({ remoteJid: OWNER }, { ephemeralMessage: { message: { conversation: 'z' } } }), (m) => m.ephemeralMessage?.message ?? m)?.text === 'z')
}

/** A child that speaks wa-child.mjs's messages; `sent` records what the parent asked it to send. */
function fakeChildren () {
  const made = []
  const spawn = (cmd, args) => {
    const c = new EventEmitter()
    c.args = args
    c.connected = true
    c.sent = []
    c.send = (m) => { c.sent.push(m) }
    c.disconnect = () => { c.connected = false }
    c.kill = () => { c.connected = false; setTimeout(() => c.emit('exit', 0), 5) }
    c.say = (m) => c.emit('message', m)
    made.push(c)
    return c
  }
  return { spawn, made, last: () => made[made.length - 1] }
}
function fakeEngine () {
  const sessions = new Map()
  let n = 0
  const facade = {
    create: async () => { n += 1; const id = 'session-' + n; sessions.set(id, { events: [], running: false }); return id },
    exists: async (id) => sessions.has(id),
    askFirst: () => ({ ok: true }),
    prompt: async (id, asked) => { const text = asked.replace(/^\[From WhatsApp on the phone[^\]]*\]\n\n/, ''); const s = sessions.get(id); s.running = true; setTimeout(() => { s.events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Réponse : ' + text }] } } }); s.running = false }, 20); return true },
    state: async (id) => { const s = sessions.get(id); return s === undefined ? null : { running: s.running, queue: [], pendingInput: [] } },
    events: async (id) => sessions.get(id)?.events ?? [],
  }
  return { facade, sessions }
}
const makeRuntime = (store) => { const d = join(store.runtimeDir(), 'node_modules', '@whiskeysockets', 'baileys', 'lib'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'index.js'), '') }

console.log('the install')
{
  const dir = join(TMP, 'install')
  const calls = []
  const spawnOk = (cmd, args, opts) => { calls.push({ cmd, args, cwd: opts.cwd }); const c = new EventEmitter(); setTimeout(() => c.emit('exit', 0), 5); return c }
  const r = await installRuntime({ dir, spawn: spawnOk, npm: 'npm' })
  ok('npm ci runs in the runtime folder, with no install script', r.ok === true && calls[0].args.join(' ') === 'ci --ignore-scripts --omit=dev --no-audit --no-fund' && calls[0].cwd === dir)
  ok('with the pinned lockfile beside it', existsSync(join(dir, 'package-lock.json')) && JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).dependencies['@whiskeysockets/baileys'] !== undefined)
  const failed = await installRuntime({ dir: join(TMP, 'install2'), spawn: () => { const c = new EventEmitter(); setTimeout(() => c.emit('exit', 1), 5); return c }, npm: 'npm' })
  ok('a failed install says so', failed.ok === false && failed.error === 'install_failed')
  const missing = await installRuntime({ dir: join(TMP, 'install3'), spawn: () => { const c = new EventEmitter(); setTimeout(() => c.emit('error', new Error('ENOENT')), 5); return c }, npm: 'npm' })
  ok('no npm says so', missing.ok === false && missing.error === 'npm_missing')
  ok('an empty folder is not a runtime', runtimeReady(join(TMP, 'install')) === false)
}

console.log('linking, the code, who is answered')
{
  const store = createWaStore({ home: () => join(TMP, 'link') })
  const kids = fakeChildren()
  const engine = fakeEngine()
  let installs = 0
  const wa = createWhatsApp({ store, facade: () => engine.facade, spawn: kids.spawn, install: async () => { installs += 1; makeRuntime(store); return { ok: true } }, pollMs: 10, quietMs: 20, newCode: () => '482913' })
  ok('off at first', wa.status().state === 'off')
  await wa.start()
  ok('the runtime is installed once, then the child starts', installs === 1 && kids.made.length === 1 && wa.status().state === 'starting')
  ok('the child gets the runtime and the auth folders of the profile', kids.last().args[1] === store.runtimeDir() && kids.last().args[2] === store.authDir())
  kids.last().say({ t: 'qr', qr: '2@abcdefghijklmnopqrstuvwxyz0123456789,abcdefghijklmnop,abcdefgh' })
  const qr = wa.status()
  ok('a scan code is shown as a QR', qr.state === 'qr' && qr.qr !== null && Array.isArray(qr.qr.modules) && qr.qr.size > 20)
  kids.last().say({ t: 'open', me: ME })
  const w = wa.status()
  ok('once linked, it waits for the owner with a 6-digit code and says the number', w.state === 'waiting_owner' && w.code === '482913' && w.me === '+33733333333' && w.qr === null)
  kids.last().say({ t: 'text', id: '1', chat: STRANGER, alt: null, text: 'salut', fromMe: false })
  kids.last().say({ t: 'text', id: '2', chat: STRANGER, alt: null, text: '000000', fromMe: false })
  await wait(80)
  ok('before the code, nobody is answered, and a wrong code claims nothing', kids.last().sent.length === 0 && store.read().owner === null)
  kids.last().say({ t: 'text', id: '3', chat: OWNER, alt: null, text: ' 482913 ', fromMe: false })
  ok('the right code makes its sender the owner and is answered', await until(() => store.read().owner?.chat === OWNER && kids.last().sent.some((m) => m.t === 'send' && m.to === OWNER)))
  ok('the code is used up', store.read().code === null && wa.status().state === 'ready')
  kids.last().say({ t: 'text', id: '4', chat: OWNER, alt: null, text: 'quel temps ?', fromMe: false })
  ok("the owner's message is answered by the local Kaby", await until(() => kids.last().sent.some((m) => m.t === 'send' && m.to === OWNER && m.text === 'Réponse : quel temps ?')))
  const before = kids.last().sent.length
  kids.last().say({ t: 'text', id: '5', chat: STRANGER, alt: null, text: 'tu es là ?', fromMe: false })
  kids.last().say({ t: 'text', id: '6', chat: OWNER, alt: null, text: 'moi-même', fromMe: true })
  await wait(100)
  ok('a contact who writes gets no answer at all, and our own sends are not read', kids.last().sent.length === before && engine.sessions.size === 1)
  kids.last().say({ t: 'text', id: '7', chat: '99999@lid', alt: OWNER, text: 'par lid', fromMe: false })
  ok('the owner writing from their other address is still the owner', await until(() => kids.last().sent.some((m) => m.text === 'Réponse : par lid')))

  // A crash: the child is started again.
  const first = kids.last()
  first.emit('exit', 1)
  ok('a crash starts the child again', await until(() => kids.made.length === 2, 6000))

  // Logged out from the phone: the link and its keys are gone.
  mkdirSync(store.authDir(), { recursive: true })
  kids.last().emit('exit', 3)
  ok('logged out from the phone: off, the keys erased, the page told', !existsSync(store.authDir()) && store.read().on === false && wa.status().error === 'logged_out')
}

console.log('unlinking')
{
  const store = createWaStore({ home: () => join(TMP, 'unlink') })
  const kids = fakeChildren()
  const wa = createWhatsApp({ store, facade: () => null, spawn: kids.spawn, install: async () => { makeRuntime(store); return { ok: true } }, sleep: () => wait(5) })
  await wa.start()
  kids.last().say({ t: 'open', me: ME })
  mkdirSync(store.authDir(), { recursive: true })
  const child = kids.last()
  await wa.forget()
  ok('the device is logged out on WhatsApp, the child stopped, the keys erased, nothing kept', child.sent.some((m) => m.t === 'logout') && child.connected === false && !existsSync(store.authDir()) && store.read().on === false && store.read().me === null && wa.status().state === 'off')
}

console.log('an install that fails')
{
  const store = createWaStore({ home: () => join(TMP, 'fail') })
  const wa = createWhatsApp({ store, facade: () => null, spawn: fakeChildren().spawn, install: async () => ({ ok: false, error: 'install_failed' }) })
  await wa.start()
  ok('the page says the install failed', wa.status().state === 'error' && wa.status().error === 'install_failed')
}

console.log("the page's route")
{
  installSession(process.env.DSH_HOME)
  const store = createWaStore({ home: () => join(TMP, 'route') })
  const kids = fakeChildren()
  const wa = createWhatsApp({ store, facade: () => null, spawn: kids.spawn, install: async () => { makeRuntime(store); return { ok: true } }, sleep: () => wait(5) })
  const server = createServer(createWaHandler({ wa }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const authority = '127.0.0.1:' + port
  const browser = { origin: 'http://' + authority, cookie: sessionCookie(authority) }
  const call = (method, headers, body) => new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: WA_ROUTE, method, headers: { ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) } }, (res) => {
      let data = ''
      res.on('data', (c) => { data += c })
      res.on('end', () => { let json = null; try { json = JSON.parse(data) } catch (e) { /* none */ } resolve({ status: res.statusCode, json }) })
    })
    req.on('error', reject)
    if (body !== undefined) req.write(JSON.stringify(body))
    req.end()
  })
  ok('no signed session, nothing (401)', (await call('GET', { origin: browser.origin })).status === 401)
  ok('a foreign Origin cannot link (403)', (await call('POST', { origin: 'http://evil.example', cookie: browser.cookie }, { on: true })).status === 403 && kids.made.length === 0)
  ok('nor a request through the phone link', (await call('POST', { ...browser, 'x-kybernos-tunnel': '1' }, { on: true })).status === 403 && kids.made.length === 0)
  ok('the state starts off', (await call('GET', browser)).json.state === 'off')
  const on = await call('POST', browser, { on: true })
  ok('{ on: true } starts the link and answers at once', on.status === 200 && (await until(() => kids.made.length === 1)))
  ok('an unknown body is refused', (await call('POST', browser, { hello: 1 })).status === 400)
  const off = await call('POST', browser, { off: true })
  ok('{ off: true } unlinks', off.json.state === 'off' && store.read().on === false)
  server.close()
}

rmSync(TMP, { recursive: true, force: true })
process.exit(fail > 0 ? 1 : 0)

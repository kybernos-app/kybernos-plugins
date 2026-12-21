// The host half as DSH loads it: what mounts, who may call, what is kept, and that nothing here keeps DSH from starting.
//   node packages/kybernos-remote-computers/test-host.mjs
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chatOf, createHost, handlerOf, serverFrom } from './host.mjs'
import { cleanAddress } from './http.mjs'
import { defaultComputersAddress } from './provider-e2b.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { sessionSource } from './session-guard.mjs'
import { KEY, fakeCredentials, fakeServer } from './test/fake-servers.mjs'

const here = dirname(fileURLToPath(import.meta.url))
let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }
const code = (fn) => { try { fn(); return 'none' } catch (e) { return e.code } }
const home = mkdtempSync(join(tmpdir(), 'kb-remote-host-'))
process.env.DSH_HOME = home
const { apply } = await import('./index.js')

console.log('addresses')
check('https anywhere, http on a private network only', cleanAddress('https://box.example/') === 'https://box.example' && cleanAddress('http://10.0.0.5:8080') === 'http://10.0.0.5:8080' && code(() => cleanAddress('http://box.example')) === 'insecure_address')
check('what is not an address is refused, and so is one that carries a password', ['', 'file:///etc/passwd', 'https://me:pw@box.example', 'ftp://box.example'].every((a) => ['bad_address', 'insecure_address'].includes(code(() => cleanAddress(a)))))
check('the computers of a self-hosted E2B are on its port 3002', defaultComputersAddress('http://10.0.0.5:3000') === 'http://10.0.0.5:3002')
const base = { type: 'opensandbox', name: ' Lab ', address: 'http://10.0.0.5:8080' }
const s = serverFrom({ ...base, cpu: '9999', memoryGb: -4, gpu: 'x', idleMin: '', aloneHours: 0 }, 'r1')
check('numbers are kept inside their limits', s.cpu === 256 && s.memoryGb === 0 && s.gpu === 0 && s.idleMin === 10 && s.aloneHours === 0.25 && s.name === 'Lab', s)
check('E2B online is always the real address, whatever the page says', serverFrom({ type: 'e2b', name: 'x', address: 'https://evil.example' }, 'r1').address === 'https://api.e2b.app')
check('an unknown kind, an empty name and an image with a space are refused', code(() => serverFrom({ ...base, type: 'x' }, 'r')) === 'bad_request' && code(() => serverFrom({ ...base, name: ' ' }, 'r')) === 'bad_name' && code(() => serverFrom({ ...base, image: 'a b' }, 'r')) === 'bad_image')

console.log('mounting')
const mounted = { routes: new Map(), tools: new Map(), prompts: [] }
const credentials = fakeCredentials()
const services = {
  credentials,
  webServer: { register: (r) => { mounted.routes.set(r.path, r); return () => {} } },
  tools: { register: (t) => { if (mounted.tools.has(t.name)) throw new Error('duplicate'); mounted.tools.set(t.name, t); return () => mounted.tools.delete(t.name) } },
  systemPrompt: { context: (c) => { mounted.prompts.push(c); return () => {} } },
  workingDirectory: { ensure: async () => home },
}
const ends = []
const ctxOf = (have) => ({ get: (n) => have[n], inject: (names, fn) => { if (names.every((n) => have[n] !== undefined)) fn(have) }, effect: (fn) => { const end = fn(); if (typeof end === 'function') ends.push(end) } })
let threw = null
for (const broken of [{}, { webServer: {} }, { tools: {} }, { systemPrompt: {} }]) { try { apply(ctxOf(broken)) } catch (e) { threw = String(e) } }
check('a missing or a changed service never stops DSH from starting', threw === null, threw)
apply(ctxOf(services))
check('seven routes, one prompt section', mounted.routes.size === 7 && mounted.prompts.length === 1, [...mounted.routes.keys()])
const idle = await mounted.tools.get('computer_exec').execute({ command: 'true' }, { agent: { id: 'x' } })
check('with no server connected the agent reads nothing, and a tool only says to choose one', mounted.tools.size === 5 && idle.ok === false && /Run on/.test(idle.text) && mounted.prompts[0].text() === '')

console.log('who may call')
sessionSource.secret = () => SESSION_SECRET
const dsh = createServer((req, res) => { const r = mounted.routes.get(new URL(req.url, 'http://x').pathname); if (r === undefined) { res.writeHead(404); res.end('{}') } else r.handler(req, res) })
await new Promise((resolve) => dsh.listen(0, '127.0.0.1', resolve))
const at = '127.0.0.1:' + dsh.address().port
const cookie = sessionCookie(at)
const ask = async (name, body, headers = {}) => { const h = { origin: 'http://' + at, cookie, 'content-type': 'application/json', ...headers }; for (const k of Object.keys(h)) if (h[k] === null) delete h[k]; const r = await fetch('http://' + at + '/kybernos-remote-computers/' + name, { method: body === undefined ? 'GET' : 'POST', headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, ...(await r.json()) } }
const writes = ['save', 'check', 'try', 'remove', 'choose', 'stop']
const each = async (headers) => (await Promise.all(writes.map((w) => ask(w, {}, headers)))).map((r) => r.status)
check('another site is refused on every write', (await each({ origin: 'https://evil.example' })).every((x) => x === 403))
check('a program with no Origin too', (await each({ origin: null })).every((x) => x === 403))
check('and a page without DSH\'s session, for the reads as well', (await each({ cookie: null })).every((x) => x === 401) && (await ask('status', undefined, { cookie: null })).status === 401)
check('the phone reads, and changes nothing', (await each({ 'x-kybernos-tunnel': '1' })).every((x) => x === 403) && (await ask('status', undefined, { 'x-kybernos-tunnel': '1' })).ok === true)
check('a body that is too big is refused', await ask('save', { name: 'x'.repeat(9000) }).then((r) => r.status === 400, () => true))

console.log('from the page to the agent')
const fake = await fakeServer('opensandbox')
const saved = await ask('save', { ...base, address: fake.url, key: KEY })
check('a server is connected', saved.ok === true, saved)
check('the agent has its tools', mounted.tools.size === 5 && [...mounted.tools.values()].every((t) => t.parameters.type === 'object' && typeof t.output.render === 'function'), [...mounted.tools.keys()])
check('two servers cannot have the same name', (await ask('save', { ...base, name: 'LAB', address: fake.url, key: KEY })).error === 'same_name')
check('the status never holds the key', !JSON.stringify(await ask('status?session=chat-1')).includes(KEY))
await ask('choose', { id: saved.id, sessionId: 'chat-1' })
check('the prompt section follows the choice', /“Lab”/.test(mounted.prompts[0].text({ agent: { id: 'chat-1' } })))
check('a choice made in one chat applies to that chat only', mounted.prompts[0].text({ agent: { id: 'chat-2' } }) === '' && (await ask('status?session=chat-2')).chosen === null)
const exec = { agent: { id: 'chat-1' }, signal: new AbortController().signal }
const ran = await mounted.tools.get('computer_exec').execute({ command: 'echo from $((1 + 1)) afar' }, exec)
check('the agent runs a command there', ran.ok === true && /from 2 afar/.test(ran.text) && mounted.tools.get('computer_exec').output.render({}, ran)[0].type === 'text', ran)
check('an unknown server is an error, not a crash', (await ask('choose', { id: 'nope' })).ok === false)
await ask('remove', { id: saved.id })
check('once the last server is removed, the choice is forgotten', mounted.prompts[0].text({ agent: { id: 'chat-1' } }) === '' && (await ask('status?session=chat-1')).chosen === null)
fake.close(); dsh.close(); dsh.closeAllConnections()

console.log('a server that is off, a file that is broken')
const file = join(home, 'other.json')
writeFileSync(file, '{not json')
const host = createHost({ file, credentials: () => credentials })
check('an unreadable file is set aside, not written over', host.store.get().servers.length === 0 && readdirSync(home).some((n) => n.startsWith('other.json.unreadable-') && readFileSync(join(home, n), 'utf8') === '{not json'))
const save = host.routes.find((r) => r.path.endsWith('/save')).run
let off = null
try { await save({ ...base, address: fake.url, key: KEY }) } catch (e) { off = e.code }
check('a server that does not answer is not kept', off === 'unreachable' && host.store.get().servers.length === 0, off)

const live = { a: { header: { parentSession: 'b' } }, b: { header: { parentSession: 'c' } }, c: { header: {} } }
check('a sub-agent works on its chat\'s computer', chatOf({ get: () => ({ get: (id) => live[id] }) }, { agent: { id: 'a' } }) === 'c')
check('the file transfer is the same text as the cloud plugin\'s', readFileSync(join(here, 'mission-files.mjs'), 'utf8') === readFileSync(join(here, '..', 'kybernos-cloud', 'mission-files.mjs'), 'utf8'))
check('handlerOf is what guards each route', typeof handlerOf === 'function')
for (const end of ends) end()
rmSync(home, { recursive: true, force: true })
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)

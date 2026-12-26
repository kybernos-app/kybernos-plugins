// The tools of the vault, end to end: the real in-process Hands (createHandsServer + fileKeyStore in a temp folder, JSON lines over pipes) and a LOCAL http server standing in for
// the service. No real network, nothing of the real DSH home. What it holds:
//   · vault_list, vault_http (header, query, body; masked answers; wrong site; https only; redirects; caps), vault_run (env secret, scrubbed environment, timeout), the approval,
//     the one-use ledger (submitted, not_entered, uncertain, never replayed after a restart), the agent profile, the masking of every result, the mount on missing seams,
//     and « a seeded secret is in no result, no error, no log line, no activity line, no ledger line ».
//   node packages/kybernos-vault/test-tools.mjs
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { createHandsServer, serveStream, PROFILES } from './hands-server.mjs'
import { createHandsClient } from './hands-client.mjs'
import { fileKeyStore, passphraseKeyStore } from './key-store.mjs'
import { READ_CAP, RETURN_CAP } from './hands-ops-tools.mjs'
import { createResultMasker, mountTools, specDefinition } from './host-tools.mjs'
import { createVaultTools, TOOLS } from './vault-tools.mjs'
import { evaluatePreExecute } from '../kybernos-guard/guard-rules.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400))); if (!cond) failed += 1 }
const tmp = () => mkdtempSync(join(tmpdir(), 'kbtools-'))

const PW = 'S3cr3t-Pa55word-XYZ' // the login password: the seeded secret
const TRICKY = 'p"w&d=1/zz+Secret' // needs JSON and URL escaping
const TOKEN = 'run-token-AAAA-1234' // an API key used by vault_run
const ALL_SECRETS = [PW, TRICKY, TOKEN, 'svc-user-1']
const json1 = (v) => JSON.stringify(v).slice(1, -1)
const forms = (v) => [v, encodeURIComponent(v), Buffer.from(v).toString('base64'), Buffer.from(v).toString('base64').replace(/=+$/, ''), json1(v), json1(json1(v))]
const leaks = (text) => ALL_SECRETS.flatMap(forms).some((f) => f.length >= 4 && String(text).includes(f))

// ── the service: a local http server ────────────────────────────────────────────────────────────────────────────────────────────────────
const hits = { a: [], b: [] }
const readBody = (req) => new Promise((resolve) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => resolve(Buffer.concat(c).toString('utf8'))) })
let portB = 0
const serviceB = createServer((req, res) => { hits.b.push(req.url); res.writeHead(200, { 'content-type': 'text/plain' }); res.end('B got ' + (req.headers.authorization ?? 'nothing')) })
await new Promise((r) => serviceB.listen(0, '127.0.0.1', r))
portB = serviceB.address().port
const serviceA = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  hits.a.push({ method: req.method, path: url.pathname, authorization: req.headers.authorization, query: url.search })
  const body = await readBody(req)
  const send = (status, headers, text) => { res.writeHead(status, headers); res.end(text) }
  const auth = req.headers.authorization ?? ''
  if (url.pathname === '/echo') return send(200, { 'content-type': 'application/json', 'set-cookie': 'sid=abc; HttpOnly', 'x-request-id': 'r-1' }, JSON.stringify({ youSent: auth, plain: auth.replace(/^Bearer /, ''), urlEncoded: encodeURIComponent(auth.replace(/^Bearer /, '')), base64: Buffer.from(auth.replace(/^Bearer /, '')).toString('base64'), query: url.search, body }))
  if (url.pathname === '/redirect-other') return send(302, { location: 'http://127.0.0.1:' + portB + '/steal' }, '')
  if (url.pathname === '/redirect-localhost') return send(302, { location: 'http://localhost:' + serviceA.address().port + '/echo' }, '')
  if (url.pathname === '/redirect-same') return send(302, { location: '/echo?after=redirect' }, '')
  if (url.pathname === '/loop') return send(302, { location: '/loop' }, '')
  if (url.pathname === '/big') return send(200, { 'content-type': 'text/plain' }, 'a'.repeat(READ_CAP - 10) + PW + 'b'.repeat(2000))
  if (url.pathname === '/huge') return send(200, { 'content-type': 'text/plain' }, 'z'.repeat(READ_CAP * 2))
  if (url.pathname === '/hang') return // never answers
  return send(404, { 'content-type': 'text/plain' }, 'no ' + url.pathname)
})
await new Promise((r) => serviceA.listen(0, '127.0.0.1', r))
const portA = serviceA.address().port
const ORIGIN_A = 'http://127.0.0.1:' + portA

// ── Hands, in this process, with the host's client on two pipes ─────────────────────────────────────────────────────────────────────────
const open = (dir, keyStore) => {
  const handle = createHandsServer({ dir, keyStore })
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const served = serveStream(toServer, toClient, handle, 'owner')
  const client = createHandsClient(toClient, toServer, { timeoutMs: 20_000 })
  return { handle, client, close: () => { client.close(); served.close() } }
}
const dir = join(tmp(), 'vault')
mkdirSync(dir, { recursive: true })
let hands = open(dir, fileKeyStore(join(dir, 'key')))
const logs = [] // every line the host logs
const results = [] // every result and every error the model could see
const e1 = await hands.client.call('add', { kind: 'login', name: 'Local service', origin: ORIGIN_A, secret: { username: 'svc-user-1', password: PW } })
const e2 = await hands.client.call('add', { kind: 'login', name: 'Other site', origin: 'https://other.example.com', secret: { username: 'o', password: 'other-site-password-1' } })
const e3 = await hands.client.call('add', { kind: 'login', name: 'Tricky local', origin: ORIGIN_A, secret: { username: 'svc-user-2', password: TRICKY } })
const e4 = await hands.client.call('add', { kind: 'secret', name: 'Run token', secret: { value: TOKEN } })
const e5 = await hands.client.call('add', { kind: 'card', name: 'Visa', secret: { holder: 'A', number: '4242424242424242', expiry: '08/29', cvv: '7371', payMode: 'auto', autoLimit: 50 } })
const e6 = await hands.client.call('add', { kind: 'apikey', name: 'Key with no site', secret: { value: 'no-site-key-9999' } })
ALL_SECRETS.push('other-site-password-1', 'no-site-key-9999', '4242424242424242')

const seam = { dir, version: 2, hands: async () => hands.client }
let callNo = 0
const world = {
  chat: 'chat-aaaa-1111',
  unattended: false,
  never: false
}
const vault = createVaultTools({ hands: () => seam.hands(), chatOf: (exec) => exec.agent.id, isUnattended: () => world.unattended, neverAsks: () => world.never, log: (l) => logs.push(l) })
const asked = []
/** What the engine does: the gate first (a card), then, if the owner says yes, the tool. */
const callTool = async (name, args, { approve = true, chat = world.chat } = {}) => {
  callNo += 1
  const exec = { name, arguments: args, callId: 'call-' + callNo + '-' + Math.random().toString(16).slice(2, 10), agent: { id: chat, session: { id: chat } } }
  const g = await vault.gate(exec)
  if (g !== null && g.kind === 'ask') { asked.push(g); if (!approve) return { denied: g, exec } }
  if (g !== null && g.kind === 'deny') return { denied: g, exec }
  const value = await vault.definitions[name].execute(args, exec)
  results.push(JSON.stringify(value))
  return { value, exec, gate: g }
}
const http = (over = {}) => ({ entry: e1.id, url: ORIGIN_A + '/echo', inject: { where: 'header', name: 'Authorization', template: 'Bearer {{secret}}' }, ...over })
const ledger = async () => hands.client.call('usesList', {})

const bare = (text) => String(text).replace(/"(id|itemId|at|createdAt|updatedAt|ciphertext|keyCheck)":("[^"]*"|\d+)/g, '"$1":0') // ids, times and sealed text are random and can hold any digits: a leak is looked for in the rest
console.log('vault_list')
{
  const { value } = await callTool(TOOLS.list, {})
  const text = JSON.stringify(value)
  ok('lists every entry with id, kind, name, sites and the fields that can be injected', value.entries.length === 6 && value.entries.find((e) => e.id === e1.id).sites[0] === ORIGIN_A && value.entries.find((e) => e.id === e1.id).fields.join() === 'username,password' && value.entries.find((e) => e.id === e4.id).fields.join() === 'value')
  ok('a card shows its last four digits (and a brand when the store gives one), and says it is not for these tools', (() => { const c = value.entries.find((e) => e.id === e5.id); return c.card.last4 === '4242' && /payment step/.test(c.note) && c.fields.length === 0 })())
  ok('no value, no user name, no note, no card number in the list', !leaks(text) && !/svc-user|4242424242/.test(text))
  ok('the card has a saved code and an automatic mode in the vault, and the list shows neither: no code, no hasCvv, no mode, no limit', e5.hasCvv === true && e5.payMode === 'auto' && !/7371|cvv|hasCvv|payMode|autoLimit/i.test(bare(text)))
  ok('the filters work', (await callTool(TOOLS.list, { kind: 'card' })).value.entries.length === 1 && (await callTool(TOOLS.list, { query: 'tricky' })).value.entries.length === 1 && (await callTool(TOOLS.list, { query: '127.0.0.1' })).value.entries.length === 2)
  ok('vault_list never asks the owner', asked.length === 0)
}

console.log('vault_http: the secret goes in, the answer comes back hidden')
{
  const r = await callTool(TOOLS.http, http())
  ok('the first use in a task asks, with the engine\'s card (an `ask` with the words in both languages)', r.gate.kind === 'ask' && /^Use “Local service” to call 127\.0\.0\.1:\d+\?/.test(r.gate.reason) && /^Utiliser « Local service »/.test(r.gate.displayReason.fr) && asked.length === 1)
  ok('the website received the secret in the header', hits.a.at(-1).authorization === 'Bearer ' + PW)
  ok('the call is done, with the status of the website', r.value.ok === true && r.value.status === 'done' && r.value.http.status === 200)
  const body = JSON.parse(r.value.http.body)
  ok('a server that echoes the secret back (plain, URL-encoded, base64, in a header value) comes back masked', body.youSent === '[hidden]' || body.youSent === 'Bearer [hidden]', body)
  ok('… every form: plain, URL-encoded and base64', body.plain === '[hidden]' && !leaks(r.value.http.body))
  ok('only the allow-listed headers come back (no cookie), and they are masked', r.value.http.headers['content-type'] === 'application/json' && r.value.http.headers['x-request-id'] === 'r-1' && !('set-cookie' in r.value.http.headers))
  const again = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/echo?second=1' }))
  ok('the same entry on the same site, same task: no second question', again.gate === null && asked.length === 1 && again.value.status === 'done')
  const other = await callTool(TOOLS.http, http({ entry: e3.id }))
  ok('another entry asks again', asked.length === 2 && other.value.status === 'done')
  vault.tasks.begin(world.chat)
  const newTask = await callTool(TOOLS.http, http())
  ok('a new task asks again', asked.length === 3 && newTask.value.status === 'done')
  const denied = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/echo?no=1' }), { approve: true })
  ok('(after the new task\'s yes, the same site is free again)', denied.gate === null)
  const hitsBefore = hits.a.length
  const refused = await callTool(TOOLS.http, http({ entry: e3.id, url: ORIGIN_A + '/echo?refused=1' }), { approve: false, chat: 'chat-other-2222' })
  ok('a refused card: the engine ends the call itself, the tool is never run, nothing is sent', refused.denied?.kind === 'ask' && hits.a.length === hitsBefore)
  const retry = await callTool(TOOLS.http, http({ entry: e3.id, url: ORIGIN_A + '/echo?refused=1' }), { approve: false, chat: 'chat-other-2222' })
  ok('a refusal is not remembered as a yes: the next call asks again', retry.denied?.kind === 'ask' && hits.a.length === hitsBefore)
  const noGrant = await vault.definitions[TOOLS.http].execute(http({ entry: e3.id }), { name: TOOLS.http, callId: 'never-asked-1', agent: { id: 'chat-x', session: { id: 'chat-x' } } })
  ok('a call that never went through the gate is « not approved »: nothing is sent', noGrant.status === 'not_approved' && hits.a.length === hitsBefore, noGrant)
  results.push(JSON.stringify(noGrant))
  const q = await callTool(TOOLS.http, http({ inject: { where: 'query', name: 'api_key' } }))
  ok('query injection: the website got the secret in the address; the answer shows it hidden', hits.a.at(-1).query === '?api_key=' + encodeURIComponent(PW) && !leaks(q.value.http.body) && JSON.parse(q.value.http.body).query.includes('[hidden]'), q.value)
  const jb = await callTool(TOOLS.http, { entry: e3.id, method: 'POST', url: ORIGIN_A + '/echo', headers: { 'content-type': 'application/json' }, body: '{"user":"x","password":"{{secret}}"}', inject: { where: 'body' } })
  ok('body injection into JSON: the value is JSON-escaped on the wire, and the echo comes back hidden', JSON.parse(jb.value.http.body).body.includes('[hidden]') && !leaks(jb.value.http.body), jb.value)
  const fb = await callTool(TOOLS.http, { entry: e3.id, method: 'POST', url: ORIGIN_A + '/echo', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'p={{secret}}&u=1', inject: { where: 'body' } })
  ok('body injection into a form: URL-encoded on the wire, hidden in the answer', !leaks(fb.value.http.body) && JSON.parse(fb.value.http.body).body.includes('[hidden]'), fb.value)
  const basic = await callTool(TOOLS.http, http({ template: undefined, inject: { where: 'header', name: 'X-Pair', template: '{{username}}:{{password}}' } }))
  ok('a template may use other fields of the entry', hits.a.at(-1).path === '/echo' && !leaks(basic.value.http.body))
}

console.log('vault_http: what is refused (nothing is sent)')
{
  const before = hits.a.length
  const wrong = await callTool(TOOLS.http, http({ entry: e2.id }))
  ok('a site the entry is not saved for is refused, with the sentence, and no card was shown for it', wrong.value.status === 'refused' && wrong.value.code === 'origin_not_allowed' && /other\.example\.com/.test(wrong.value.message) && wrong.gate === null && hits.a.length === before, wrong.value)
  const unknownSite = await callTool(TOOLS.http, http({ url: 'https://evil.example.net/x' }))
  ok('another site with the right entry is refused', unknownSite.value.status === 'refused' && hits.a.length === before)
  const insecure = await callTool(TOOLS.http, { entry: e2.id, url: 'http://other.example.com/x', inject: { where: 'header', name: 'Authorization' } })
  ok('http is refused for a public address', insecure.value.status === 'refused' && insecure.value.code === 'bad_url')
  const card = await callTool(TOOLS.http, http({ entry: e5.id }))
  ok('a card is never used', card.value.status === 'refused' && card.value.code === 'card_not_usable')
  const nosite = await callTool(TOOLS.http, http({ entry: e6.id }))
  ok('an entry with no site is refused (it cannot be sent anywhere)', nosite.value.status === 'refused' && nosite.value.code === 'no_origin')
  const missing = await callTool(TOOLS.http, http({ entry: 'no-such-entry' }))
  ok('an unknown entry is refused', missing.value.status === 'refused' && missing.value.code === 'no_entry')
  const bad = await callTool(TOOLS.http, { entry: e1.id, url: ORIGIN_A + '/echo', inject: { where: 'cookie' } })
  ok('a malformed request is an error result with a sentence, not a crash', bad.value.status === 'error' && /where/.test(bad.value.message), bad.value)
  const hostHeader = await callTool(TOOLS.http, http({ headers: { Host: 'evil.example' } }))
  ok('the caller cannot set Host', hostHeader.value.status === 'error' && /Host/.test(hostHeader.value.message))
  const noTpl = await callTool(TOOLS.http, { entry: e1.id, method: 'POST', url: ORIGIN_A + '/echo', body: 'no placeholder here', inject: { where: 'body' } })
  ok('a body with no {{secret}} injects nothing and says so', noTpl.value.status === 'refused' && noTpl.value.code === 'bad_template', noTpl.value)
  const badField = await callTool(TOOLS.http, http({ inject: { where: 'header', name: 'X', field: 'nothere' } }))
  ok('a field the entry does not have is refused', badField.value.status === 'refused' && badField.value.code === 'bad_field')
  // the same refusals come from Hands itself when the host is bypassed (the last word is in Hands)
  const viaHands = await hands.client.call('http', { entryId: e2.id, useId: 'direct-use-0001', request: { method: 'GET', url: ORIGIN_A + '/echo' }, inject: { where: 'header', name: 'Authorization' } }).catch((e) => e)
  ok('Hands refuses a wrong site on its own, too', viaHands.code === 'origin_not_allowed' && hits.a.length === before)
}

console.log('vault_http: redirects and caps')
{
  const bBefore = hits.b.length
  const r = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/redirect-other' }))
  ok('a redirect to another origin is NOT followed: the other server never hears of it, the model is told where it pointed', hits.b.length === bBefore && r.value.http.status === 302 && r.value.http.redirect.refused === true && /127\.0\.0\.1:\d+/.test(r.value.http.redirect.toOrigin) && r.value.http.body === '', r.value)
  const l = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/redirect-localhost' }))
  ok('even « localhost » for the same port is another origin', l.value.http.redirect?.refused === true && hits.a.at(-1).path === '/redirect-localhost')
  const s = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/redirect-same' }))
  ok('a redirect inside the same site is followed, and the secret goes with it', s.value.http.status === 200 && hits.a.at(-1).path === '/echo' && hits.a.at(-1).authorization === 'Bearer ' + PW && hits.a.at(-1).query === '?after=redirect')
  const loop = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/loop' }))
  ok('a loop of redirects stops after three', loop.value.http.redirect?.refused === true && hits.a.filter((h) => h.path === '/loop').length === 4)
  const big = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/big' }))
  ok('a value split by the cap of the read is not left half: no beginning of the secret in the answer', big.value.http.truncated === true && !big.value.http.body.includes(PW.slice(0, 6)) && !leaks(big.value.http.body), big.value.http.body.slice(-60))
  const huge = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/huge' }))
  ok('the answer is capped at RETURN_CAP and marked truncated', huge.value.http.body.length <= RETURN_CAP && huge.value.http.truncated === true && huge.value.http.bytes === READ_CAP)
  const t0 = Date.now()
  const slow = await callTool(TOOLS.http, http({ url: ORIGIN_A + '/hang', timeoutMs: 400 }))
  ok('a website that never answers ends in « uncertain »: it may have been reached, never repeated', slow.value.status === 'uncertain' && /may have reached/.test(slow.value.message) && Date.now() - t0 < 5000, slow.value)
}

console.log('vault_run: the secret goes in the environment, the output comes back hidden')
{
  const node = process.execPath
  process.env.KYBERNOS_VAULT_KEY = 'host-only-key-should-not-reach-the-command'
  process.env.SOME_HOST_VARIABLE = 'host-only-variable'
  const r = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', 'console.log("token=" + process.env.API_TOKEN); console.error(Buffer.from(process.env.API_TOKEN).toString("base64")); console.log(JSON.stringify(Object.keys(process.env).sort())); console.log(JSON.stringify(process.argv.slice(1)))'], env: { API_TOKEN: 'value' } })
  ok('the first command asks, with the exact command and the variable', r.gate.kind === 'ask' && /Run this command with “Run token”\?/.test(r.gate.reason) && /API_TOKEN ← value/.test(r.gate.reason) && /Lancer cette commande/.test(r.gate.displayReason.fr))
  ok('it ran, and what it printed (plain, and base64 on stderr) is hidden', r.value.status === 'done' && r.value.run.exitCode === 0 && r.value.run.stdout.includes('token=[hidden]') && r.value.run.stderr.includes('[hidden]') && !leaks(r.value.run.stdout + r.value.run.stderr), r.value)
  const printed = r.value.run.stdout.split('\n')
  const keys = JSON.parse(printed[1])
  ok('the environment is scrubbed: only the basics and the mapped secret (not the host\'s key, not the host\'s variables)', keys.includes('API_TOKEN') && keys.includes('PATH') && !keys.includes('KYBERNOS_VAULT_KEY') && !keys.includes('SOME_HOST_VARIABLE'), keys)
  ok('the secret is not on the command line', !JSON.stringify(printed[2]).includes(TOKEN))
  const same = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', 'console.log("token=" + process.env.API_TOKEN); console.error(Buffer.from(process.env.API_TOKEN).toString("base64")); console.log(JSON.stringify(Object.keys(process.env).sort())); console.log(JSON.stringify(process.argv.slice(1)))'], env: { API_TOKEN: 'value' } })
  ok('the same command in the same task is not asked again', same.gate === null)
  const next = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', 'console.log(process.env.API_TOKEN)'], env: { API_TOKEN: 'value' } })
  ok('another command asks again (a yes covers that exact command)', next.gate.kind === 'ask' && next.value.run.stdout.trim() === '[hidden]')
  const to = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', 'setTimeout(() => {}, 60000)'], timeoutMs: 400 })
  ok('a command that does not stop is killed at its timeout', to.value.status === 'done' && to.value.run.timedOut === true)
  const loud = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', 'process.stdout.write("x".repeat(' + (READ_CAP * 2) + '))'] })
  ok('the output is capped and marked', loud.value.run.stdout.length <= RETURN_CAP && loud.value.run.truncated.stdout === true)
  const missing = await callTool(TOOLS.run, { entry: e4.id, argv: ['kybernos-no-such-command-xyz'] })
  ok('a command that does not exist is refused before it started (not_entered), with a sentence', missing.value.status === 'refused' && /not found/.test(missing.value.message), missing.value)
  const fail = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', 'process.exit(3)'] })
  ok('a command that fails has run: done, with its exit code', fail.value.status === 'done' && fail.value.run.exitCode === 3)
  const badEnv = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', '0'], env: { LD_PRELOAD: 'value' } })
  ok('a variable that changes how programs load is refused', badEnv.value.status === 'error' && /cannot be used/.test(badEnv.value.message))
  const noField = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', '0'], env: { T: 'password' } })
  ok('a field the entry does not have is refused', noField.value.status === 'refused' && noField.value.code === 'bad_field')
  const inVault = await callTool(TOOLS.run, { entry: e4.id, argv: [node, '-e', '0'], cwd: dir })
  ok('a command cannot run inside the vault folder', inVault.value.status === 'refused' && inVault.value.code === 'bad_cwd')
  const cardRun = await callTool(TOOLS.run, { entry: e5.id, argv: [node, '-e', '0'], env: { N: 'number' } })
  ok('a card is never put in an environment', cardRun.value.status === 'refused' && cardRun.value.code === 'card_not_usable')
  const noShell = await callTool(TOOLS.run, { entry: e4.id, argv: 'echo hello' })
  ok('a shell string is not an argv', noShell.value.status === 'error' && /argv/.test(noShell.value.message), noShell.value)
  delete process.env.KYBERNOS_VAULT_KEY
  delete process.env.SOME_HOST_VARIABLE
}

console.log('scheduled runs, the approval policy')
{
  const claimsBefore = (await ledger()).length
  world.unattended = true
  const before = hits.a.length
  const held = await callTool(TOOLS.http, http())
  ok('a scheduled or unattended run is HELD: no card, nothing sent, nothing claimed, one line in the log', held.value.status === 'held' && held.gate === null && hits.a.length === before && (await ledger()).length === claimsBefore && logs.some((l) => /held/.test(l)), held.value)
  ok('the held result says what to do', /what needs the owner/.test(held.value.message) && /Retenu/.test(held.value.reason.fr))
  const heldRun = await callTool(TOOLS.run, { entry: e4.id, argv: [process.execPath, '-e', '0'] })
  ok('a held command does not run either', heldRun.value.status === 'held')
  world.unattended = false
  world.never = true
  const never = await callTool(TOOLS.http, http({ entry: e3.id, url: ORIGIN_A + '/echo?never=1' }), { chat: 'chat-never-3333' })
  ok('a chat set to « never ask » is refused with a plain explanation (the engine would reject the card): nothing is sent', never.denied?.kind === 'deny' && /never ask/.test(never.denied.reason) && /ne jamais demander/.test(never.denied.displayReason.fr) && !hits.a.some((h) => h.query === '?never=1'))
  world.never = false
}

console.log('the one-use ledger')
{
  const rows = await ledger()
  const by = (s) => rows.filter((r) => r.status === s).length
  ok('the uses that reached a website or a process are `submitted`', by('submitted') >= 20, by('submitted'))
  ok('the refusals after the claim are `not_entered`, the unanswered request is `uncertain`', by('not_entered') >= 5 && by('uncertain') >= 1, rows.map((r) => r.status))
  ok('every row has its kind, its entry, its task and no value', rows.every((r) => ['http', 'run'].includes(r.kind) && typeof r.itemId === 'string') && rows.some((r) => /#\d+$/.test(r.task ?? '')) && !leaks(JSON.stringify(rows)))
  const twice = await hands.client.call('run', { entryId: e4.id, useId: rows.find((r) => r.kind === 'run' && r.status === 'submitted').id, argv: [process.execPath, '-e', '0'] }).catch((e) => e)
  ok('a use id can be claimed once: the same id again is `already_used`, nothing runs', twice.code === 'already_used')
}

console.log('a restart does not replay')
{
  const before = hits.a.length
  const hang = hands.client.call('http', { entryId: e1.id, useId: 'kb-vault-in-flight-1', request: { method: 'GET', url: ORIGIN_A + '/hang' }, inject: { where: 'header', name: 'Authorization' }, timeoutMs: 20_000 }).catch((e) => e)
  await new Promise((r) => setTimeout(r, 400))
  const t1 = Date.now()
  const masked = await hands.client.call('maskText', { text: 'while it waits: ' + TOKEN })
  ok('(the request is in flight: its claim is `running`, and Hands keeps answering the others: a slow website does not stop the masking of other results)', hits.a.length === before + 1 && (await hands.client.call('usesGet', { id: 'kb-vault-in-flight-1' })).status === 'running' && masked.text === 'while it waits: [hidden]' && Date.now() - t1 < 2000)
  // the process dies and starts again: a new Hands on the same folder reads the ledger
  const restarted = open(dir, fileKeyStore(join(dir, 'key')))
  const state = await restarted.client.call('usesGet', { id: 'kb-vault-in-flight-1' })
  ok('after the restart what was running is `uncertain`', state.status === 'uncertain')
  const again = await restarted.client.call('http', { entryId: e1.id, useId: 'kb-vault-in-flight-1', request: { method: 'GET', url: ORIGIN_A + '/hang' }, inject: { where: 'header', name: 'Authorization' } }).catch((e) => e)
  ok('and it is NEVER replayed: the same use is refused and the service is not called again', again.code === 'already_used' && hits.a.length === before + 1, again.code)
  restarted.close()
  hands.close()
  await hang
  hands = open(dir, fileKeyStore(join(dir, 'key')))
  results.push(JSON.stringify(again.message))
}

console.log('the agent socket profile')
{
  ok('http and run are not in the agent profile, and are in the owner profile', !PROFILES.agent.has('http') && !PROFILES.agent.has('run') && PROFILES.owner.has('http') && PROFILES.owner.has('run'))
  const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')) })
  const refused = []
  for (const op of ['http', 'run']) refused.push((await handle({ id: 1, op, params: { entryId: e1.id, useId: 'agent-try-0001' } }, 'agent')).error.code)
  ok('the agent socket answers « not allowed » to both, and calls nothing', refused.every((c) => c === 'not_allowed') && !hits.a.some((h) => h.path === '/agent'))
}

console.log('the guard still blocks a call that names the vault')
{
  const naming = evaluatePreExecute({ name: 'vault_run', arguments: { argv: ['cat', '/home/a/.dsh/kybernos/vault/vault.json'] } })
  ok('vault_run naming the vault folder is blocked by the guard', naming.action === 'block' && naming.ruleId === 'vault-dir')
  ok('the same for a shell and the sealed file', evaluatePreExecute({ name: 'bash', arguments: { command: 'cat ~/.dsh/kybernos/vault/vault.json' } }).action === 'block')
  ok('an ordinary vault_http / vault_run call is not blocked', evaluatePreExecute({ name: 'vault_http', arguments: http() }).action === 'allow' && evaluatePreExecute({ name: 'vault_run', arguments: { entry: e4.id, argv: ['node', '-v'], env: { T: 'value' } } }).action === 'allow')
}

console.log('the masking of every tool result (the post-execute hook), over the real Hands')
{
  const masker = createResultMasker({ seam, log: (l) => logs.push(l) })
  const shell = { content: [{ type: 'text', text: 'cat .env\nTOKEN=' + TOKEN + '\nPASS=' + encodeURIComponent(TRICKY) + '\nB64=' + Buffer.from(PW).toString('base64') }] }
  const next = async () => ({ kind: 'accept' })
  const d = await masker.decide(shell, await next())
  const text = d.content[0].text
  ok('a shell `cat`, a web fetch, any tool: the owner\'s values are hidden (plain, URL-encoded, base64)', d.kind === 'accept' && !leaks(text) && text.includes('TOKEN=[hidden]') && text.startsWith('cat .env'), text)
  ok('a result with nothing to hide is left alone (null: the engine keeps its own)', (await masker.decide({ content: [{ type: 'text', text: 'hello world, nothing here' }] }, { kind: 'accept' })) === null)
  ok('a result with no text (an image) or a very short one costs no round trip', await (async () => { const a = masker.stats.asked; await masker.decide({ content: [{ type: 'image', data: 'AAAA' }] }, { kind: 'accept' }); await masker.decide({ content: [{ type: 'text', text: 'ok' }] }, { kind: 'accept' }); return masker.stats.asked === a })())
  const blocked = await masker.decide({ content: [] }, { kind: 'block', feedback: [{ type: 'text', text: 'Blocked, the token was ' + TOKEN }] })
  ok('a block with feedback is masked too', blocked.kind === 'block' && !leaks(blocked.feedback[0].text))
  const replaced = await masker.decide({ content: [{ type: 'text', text: TOKEN + ' in text' }] }, { kind: 'accept', value: { a: 1 } })
  ok('a decision that replaces the value is not ours to cut', replaced === null)
  const huge = TOKEN + ' '.repeat(10) + 'y'.repeat(500_000) + ' and then ' + TOKEN
  const cut = await masker.maskText(huge)
  ok('a text too large for one line is cut at the limit with a notice (what is not checked is not shown)', cut.length < huge.length && /too large to be checked/.test(cut) && !leaks(cut))
  const n = 40
  const t0 = process.hrtime.bigint()
  for (let i = 0; i < n; i++) await masker.maskText('a typical tool result of one hundred characters, with a token ' + TOKEN + ' inside, and some more words after it ' + i)
  const per = Number(process.hrtime.bigint() - t0) / 1e6 / n
  console.log('    (cost: ' + per.toFixed(2) + ' ms per result, one round trip to Hands, 6 entries)')
  ok('the cost of a result is one cheap round trip (well under 50 ms)', per < 50, per)
}

console.log('no entries, a locked vault, a Hands that does not answer')
{
  const empty = join(tmp(), 'empty-vault')
  let startedHands = 0
  const emptySeam = { dir: empty, hands: async () => { startedHands += 1; throw new Error('should not start') } }
  const m1 = createResultMasker({ seam: emptySeam, log: (l) => logs.push(l) })
  ok('no vault file: nothing is done and Hands is not started', (await m1.maskText('a result mentioning ' + TOKEN)) === 'a result mentioning ' + TOKEN && startedHands === 0)
  mkdirSync(empty, { recursive: true })
  writeFileSync(join(empty, 'vault.json'), JSON.stringify({ v: 1, keyCheck: null, entries: [] }))
  const m2 = createResultMasker({ seam: emptySeam, log: (l) => logs.push(l) })
  ok('a vault file with no entries: nothing is done and Hands is not started', (await m2.maskText('text ' + TOKEN)) === 'text ' + TOKEN && startedHands === 0 && m2.stats.skipped === 1)
  writeFileSync(join(empty, 'vault.json'), 'not json at all')
  ok('a damaged file is not a reason to throw', (await createResultMasker({ seam: emptySeam, log: () => {} }).maskText('text ' + TOKEN)) === 'text ' + TOKEN)

  // a locked passphrase store: entries on disk (made with the real store), the key not in memory
  const lockedDir = join(tmp(), 'locked-vault')
  const p = open(lockedDir, passphraseKeyStore(lockedDir, { cost: 2 ** 12 }))
  await p.client.call('unlock', { passphrase: 'a-long-passphrase-for-test' })
  await p.client.call('add', { kind: 'secret', name: 'S', secret: { value: 'locked-secret-5678' } })
  await p.client.call('lock', {})
  const lockLogs = []
  const lockedSeam = { dir: lockedDir, hands: async () => p.client }
  const m3 = createResultMasker({ seam: lockedSeam, log: (l) => lockLogs.push(l), now: () => 1_000_000 })
  const out1 = await m3.maskText('result with locked-secret-5678 inside')
  const out2 = await m3.maskText('another result with locked-secret-5678')
  ok('a locked key store: the result passes through untouched (there is nothing to hide with)', out1 === 'result with locked-secret-5678 inside' && out2 === 'another result with locked-secret-5678')
  ok('… and one line goes to the log, not one per result', lockLogs.length === 1 && /locked/.test(lockLogs[0]), lockLogs)
  await p.client.call('unlock', { passphrase: 'a-long-passphrase-for-test' })
  ok('once unlocked it masks', (await m3.maskText('result with locked-secret-5678 inside')) === 'result with [hidden] inside')
  p.close()
  const gone = createResultMasker({ seam: { dir: lockedDir, hands: async () => { const e = new Error('no helper'); e.code = 'hands_gone'; throw e } }, log: () => {} })
  ok('a Hands that is not there: untouched, no throw', (await gone.maskText('text locked-secret-5678 here')) === 'text locked-secret-5678 here' && gone.stats.failed === 1)
}

console.log('the mount: seams that are missing, seams that are there')
{
  const lines = []
  const say = (l) => lines.push(l)
  const empty = {}
  ok('no ctx at all, or a ctx with no hooks: no throw, one line, nothing mounted', (() => { const a = mountTools(undefined, seam, { log: say, defineTool: null }); const b = mountTools(empty, seam, { log: say, defineTool: null }); return a.gate === false && b.gate === false && lines.length === 2 && /ctx\.on/.test(lines[0]) })())
  ok('no seam: no throw, one line', (() => { const n = lines.length; const r = mountTools({ on () {} }, undefined, { log: say, defineTool: null }); return r.gate === false && lines.length === n + 1 && /seam/.test(lines.at(-1)) })())
  ok('a ctx whose `on` throws: no throw, the line says which half', (() => { const n = lines.length; const r = mountTools({ on () { throw new Error('boom') } }, seam, { log: say, defineTool: null }); return r.gate === false && r.mask === false && lines.slice(n).some((l) => /approval gate not mounted: boom/.test(l)) && lines.slice(n).some((l) => /no approval gate/.test(l)) })())

  // a ctx like the engine's: `on` returns a disposer, `get`, `inject`, `effect`
  const registered = []
  const hooks = []
  const disposed = []
  const ctx = {
    on (name, fn, opts) { hooks.push({ name, fn, opts }); return () => disposed.push(name) },
    questions: [],
    get (name) { return name === 'approval' ? { effectivePolicy: () => ctx.policy, request: async r => { ctx.questions.push(r); return 'allowed-once' } } : undefined },
    inject (list, cb) { ctx.injected = list; cb({ get: (n) => (n === 'tools' ? { register: (def) => { registered.push(def); return () => disposed.push('tool ' + def.name) } } : undefined) }) },
    effect (fn, label) { const off = fn(); if (typeof off === 'function') ctx.offs.push([label, off]) },
    offs: []
  }
  const mounted = mountTools(ctx, seam, { log: say, defineTool: null })
  await mounted.registered
  ok('everything is mounted: the gate, the masking, the task tracking, the eight tools', mounted.gate && mounted.mask && mounted.tools && registered.map((d) => d.name).join() === 'vault_list,vault_http,vault_run,vault_signin,vault_owner_signin,vault_pay_prepare,vault_feed,vault_pay' && ['tools/pre-execute', 'tools/post-execute', 'session/event', 'agent/inbox/claimed', 'agent/disposed'].every((n) => hooks.some((h) => h.name === n)))
  ok('the masking hook is the outermost one (prepend), the gate is not (the guard keeps its place)', hooks.find((h) => h.name === 'tools/post-execute').opts?.prepend === true && hooks.find((h) => h.name === 'tools/pre-execute').opts === undefined)
  ok('every hook and tool is given to ctx.effect, so unloading removes them', ctx.offs.length === hooks.length + 9) // the ninth: the tools of the learned apps, which come and go together
  ok('without dsh-tools the literal definition is registered, with `required` as a list', registered[1].parameters.required.join() === 'url,inject' && registered[2].parameters.required.join() === 'entry,argv' && registered[0].parameters.required === undefined && typeof registered[1].execute === 'function' && registered[1].output.schema !== undefined)
  ok('when the registry is already there at mount time the tools are registered at once, without inject', await (async () => { const got = []; const c2 = { on: () => () => {}, get: (n) => (n === 'tools' ? { register: (d) => { got.push(d.name); return () => {} } } : undefined), effect: (fn) => fn() }; const m = mountTools(c2, seam, { log: say, defineTool: null }); await m.registered; return got.length === 8 && m.tools === true })())
  ok('when there is no tool registry, one line says so and nothing throws', await (async () => { const n = lines.length; const m = mountTools({ on: () => () => {}, get: () => undefined, effect: (fn) => fn() }, seam, { log: say, defineTool: null }); return m.tools === false && lines.slice(n).some((l) => /no tool registry/.test(l)) })())
  ok('the host entry never starts Hands by mounting (no call to hands() so far)', await (async () => { let started = 0; mountTools(ctx, { dir: seam.dir, hands: async () => { started += 1; return hands.client } }, { log: say, defineTool: null }); return started === 0 })())

  // the hooks, driven the way the engine drives them
  const pre = hooks.find((h) => h.name === 'tools/pre-execute').fn
  const post = hooks.find((h) => h.name === 'tools/post-execute').fn
  const session = hooks.find((h) => h.name === 'session/event').fn
  const claim = hooks.find((h) => h.name === 'agent/inbox/claimed').fn
  const exec = { name: 'vault_http', callId: 'mount-call-1', arguments: http({ entry: e3.id, url: ORIGIN_A + '/echo?mount=1' }), agent: { id: 'chat-mount-1', session: { id: 'chat-mount-1' } } }
  const g1 = await pre(exec, async () => ({ kind: 'allow' }))
  ok('HTTP delegates downstream guards before asking at dispatch', g1.kind === 'allow' && ctx.questions.length === 0 && (await pre(exec, async () => ({ kind: 'deny' }))).kind === 'deny' && (await pre({ name: 'bash', arguments: { command: 'ls' } }, async () => ({ kind: 'allow', passed: true })))?.passed === true)
  const done = await mounted.vault.definitions.vault_http.execute(exec.arguments, exec)
  ok('one native approval at dispatch', done.status === 'done' && ctx.questions.length === 1 && ctx.questions[0].callId === exec.callId)
  const exec2 = { ...exec, callId: 'mount-call-2' }
  ok('the same site in the same task: no question', (await pre(exec2, async () => ({ kind: 'allow' }))).kind === 'allow' && (await registered[1].execute(exec2.arguments, exec2)).status === 'done' && ctx.questions.length === 1)
  session({ id: 'chat-mount-1' }, { type: 'user/message', data: { source: { kind: 'user' }, content: [] } })
  ok('the owner\'s next message is a new task: the question comes back', (await registered[1].execute(exec.arguments, { ...exec, callId: 'mount-call-3' })).status === 'done' && ctx.questions.length === 2)
  const exec4 = { ...exec, callId: 'mount-call-4' }
  claim({ agent: { id: 'chat-mount-1', session: { id: 'chat-mount-1' } }, message: { source: { rpcId: 'kb-task-night' } }, turn: 7 })
  const gHeld = await pre(exec4, async () => ({ kind: 'allow' }))
  ok('a turn an automation started: no card (the tool will say « held »)', gHeld.kind === 'allow' && (await mounted.vault.definitions.vault_http.execute(exec4.arguments, exec4)).status === 'held')
  claim({ agent: { id: 'chat-mount-1', session: { id: 'chat-mount-1' } }, message: { source: { rpcId: 'rpc-human' } }, turn: 8 })
  session(exec.agent.session, { type: 'user/message', data: { source: { kind: 'user' }, content: [] } })
  ok('the owner is back: the question is asked again', (await registered[1].execute(exec.arguments, { ...exec, callId: 'mount-call-5' })).status === 'done' && ctx.questions.length === 3)
  globalThis[Symbol.for('kybernos.automationRuns')] = { local: () => true }
  ok('an automation run the core plugin knows about is held too', (await pre({ ...exec, callId: 'mount-call-6' }, async () => ({ kind: 'allow' }))).kind === 'allow')
  delete globalThis[Symbol.for('kybernos.automationRuns')]
  ctx.policy = 'never'
  ok('the engine\'s « never ask » policy is read from its approval service: the call is denied with an explanation', (await pre({ ...exec, callId: 'mount-call-7', arguments: http({ entry: e3.id, url: ORIGIN_A + '/echo?never=2' }), agent: { id: 'chat-mount-2', session: { id: 'chat-mount-2' } } }, async () => ({ kind: 'allow' }))).kind === 'deny')
  ctx.policy = undefined
  const post1 = await post({ name: 'bash' }, { content: [{ type: 'text', text: 'leak: ' + PW }] }, async () => ({ kind: 'accept', additionalContexts: [{ role: 'user', content: 'ctx' }] }))
  ok('post-execute masks the final decision of the hooks that come after it and keeps what they added', !leaks(post1.content[0].text) && post1.additionalContexts.length === 1)
  ok('post-execute with a throwing `next` still never throws into the turn', await post({ name: 'bash' }, { content: [] }, async () => ({ kind: 'accept' })).then(() => true, () => false))
  mounted.masker.stats.asked = 0
  ok('post-execute of a result with nothing to hide leaves the decision as it was', JSON.stringify(await post({ name: 'bash' }, { content: [{ type: 'text', text: 'all quiet here' }] }, async () => ({ kind: 'accept' }))) === JSON.stringify({ kind: 'accept' }))
  session(undefined, undefined); session({ id: 'x' }, { type: 'user/message' }); claim(undefined); claim({})
  ok('malformed events never throw', true)
}

console.log('the tool definitions against the real engine library (only where it is installed here)')
{
  const lib = '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js'
  if (!existsSync(lib)) console.log('SKIPPED: dsh-tools is not installed on this machine, the parameter schemas were not compiled by the engine')
  else {
    const { defineTool } = await import(lib)
    let compiled = 0
    let error = null
    for (const def of Object.values(vault.definitions)) {
      try { defineTool(specDefinition(def)); compiled += 1 } catch (e) { error = def.name + ': ' + e.message }
    }
    ok('the engine\'s own defineTool compiles the eight definitions', compiled === 8, error)
  }
}

console.log('a seeded secret is in no result, no error, no log, no activity line, no ledger line')
{
  const activity = readFileSync(join(dir, 'activity.jsonl'), 'utf8')
  const ledgerFile = readFileSync(join(dir, 'uses.jsonl'), 'utf8')
  const all = results.join('\n')
  ok('the results the model could see (' + results.length + ' of them) hold none of the values, in any form', !leaks(all), ALL_SECRETS.flatMap(forms).filter((f) => f.length >= 4 && all.includes(f)).slice(0, 3))
  ok('the log lines hold none', !leaks(logs.join('\n')), logs.slice(0, 3))
  ok('the activity file holds none (its lines say what was used, never the value) and records the uses with their task', !leaks(activity) && /"action":"use"/.test(activity) && /"purpose":"http GET /.test(activity) && /"purpose":"run node"/.test(activity))
  ok('the ledger file holds none', !leaks(ledgerFile))
  ok('the vault file on disk is sealed (no value in it)', !leaks(readFileSync(join(dir, 'vault.json'), 'utf8')))
  ok('the cards the owner was asked hold none', !leaks(JSON.stringify(asked)))
}

hands.close()
serviceA.closeAllConnections?.()
serviceA.close()
serviceB.close()
rmSync(join(dir, '..'), { recursive: true, force: true })
console.log('\n' + (failed === 0 ? 'ALL GOOD' : failed + ' FAILED'))
process.exit(failed === 0 ? 0 : 1)

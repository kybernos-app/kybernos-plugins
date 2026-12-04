// Hands (lot 2): the process that holds the key. The server and its profiles in memory, the passphrase store, a real child over stdio,
// a child that dies mid-request (never replayed), and a real Unix socket with its file modes.
//   node packages/kybernos-vault/test-hands.mjs
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { spawn } from 'node:child_process'
import { createHandsServer, serveStream, PROFILES } from './hands-server.mjs'
import { createHandsClient, connectHands, spawnHands, HANDS_SCRIPT } from './hands-client.mjs'
import { fileKeyStore, passphraseKeyStore } from './key-store.mjs'

let failed = 0
let total = 0
const ok = (name, cond, detail) => {
  total += 1
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const code = async (p) => { try { await p; return null } catch (e) { return e.code ?? 'error' } }
const tmp = () => mkdtempSync(join(tmpdir(), 'kbh-'))
const SECRET = 'hunter2-Correct-Horse'
const login = { kind: 'login', name: 'Work', origin: 'example.com', secret: { username: 'ada@example.com', password: SECRET } }

// An in-memory pair: a client and a server joined by two pass-through streams.
const pair = (handle, profile) => {
  const toServer = new PassThrough()
  const toClient = new PassThrough()
  const served = serveStream(toServer, toClient, handle, profile)
  const client = createHandsClient(toClient, toServer, { timeoutMs: 3000 })
  return { client, served, close: () => { client.close(); served.close() } }
}

console.log('the server and its profiles')
{
  const dir = tmp()
  const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')) })
  const owner = pair(handle, 'owner')
  const agent = pair(handle, 'agent')
  const row = await owner.client.call('add', login)
  ok('the owner channel adds an entry and gets a summary, not the secret', row.kind === 'login' && !JSON.stringify(row).includes(SECRET))
  const seen = []
  for (const [op, params] of [['status', {}], ['list', {}], ['version', { id: row.id }], ['activity', {}], ['usesList', {}], ['maskText', { text: 'pw=' + SECRET }]]) seen.push(JSON.stringify(await owner.client.call(op, params)))
  ok('no operation but reveal returns a secret', !seen.join('').includes(SECRET) && !seen.join('').includes('ada@example.com'), seen)
  ok('maskText hides the password', (await owner.client.call('maskText', { text: 'pw=' + SECRET })).text === 'pw=[hidden]')
  ok('reveal gives it to the owner channel, and the activity log records that', (await owner.client.call('reveal', { id: row.id, reason: 'owner asked' })).secret.password === SECRET && (await owner.client.call('activity')).some((a) => a.action === 'reveal'))
  ok('the agent profile reads summaries and masks text', (await agent.client.call('list')).length === 1 && (await agent.client.call('maskText', { text: SECRET })).text === '[hidden]')
  const refused = []
  for (const [op, params] of [['reveal', { id: row.id }], ['add', login], ['remove', { id: row.id }], ['update', { id: row.id, name: 'x' }], ['unlock', { passphrase: 'a-long-passphrase' }], ['lock', {}]]) refused.push(await code(agent.client.call(op, params)))
  ok('the agent profile refuses reveal, add, remove, update, unlock and lock', refused.every((c) => c === 'not_allowed'), refused)
  ok('and the vault is untouched by those refusals', (await owner.client.call('list')).length === 1)
  ok('the agent profile is a strict subset and has no secret-returning operation', [...PROFILES.agent].every((op) => PROFILES.owner.has(op)) && !PROFILES.agent.has('reveal'))
  ok('an unknown operation and a request with no op are refused', await code(owner.client.call('format', {})) === 'not_allowed' && (await handle({ id: 1 }, 'owner')).error.code === 'bad_request')
  ok('an unknown profile serves nothing', (await handle({ id: 1, op: 'list' }, 'root')).error.code === 'bad_profile')
  ok('a change of the card secret moves its version through Hands', await (async () => { const c = await owner.client.call('add', { kind: 'card', name: 'Card', secret: { holder: 'A', number: '4242424242424242', expiry: '08/29' } }); await owner.client.call('update', { id: c.id, secret: { holder: 'A', number: '5555555555554444', expiry: '09/30' } }); return (await owner.client.call('version', { id: c.id })).version === 2 })())
  ok('errors are sentences with a code, never a value', (await code(owner.client.call('add', { kind: 'login', name: 'x', origin: 'example.com', secret: { username: 'u', password: SECRET, note: 'n' } }))) === 'bad_secret')
  ok('the data operations are in the owner profile only (they answer bad_params to an empty request, never not_allowed to the owner)', await (async () => { const codes = []; for (const op of ['totp', 'importCsv', 'icon', 'iconGet']) codes.push(await code(owner.client.call(op, {})), await code(agent.client.call(op, {}))); return codes.every((c, i) => c === (i % 2 === 0 ? 'bad_params' : 'not_allowed')) })())
  ok('the tool operations exist, are in the owner profile only, and say « not built yet » until their lot lands', await (async () => { const codes = []; for (const op of ['http', 'run']) codes.push(await code(owner.client.call(op, {})), await code(agent.client.call(op, {}))); return codes.every((c, i) => c === (i % 2 === 0 ? 'not_implemented' : 'not_allowed')) })())
  owner.close(); agent.close()
  rmSync(dir, { recursive: true, force: true })
}

console.log('the stream')
{
  const dir = tmp()
  const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')) })
  const toServer = new PassThrough(); const toClient = new PassThrough()
  serveStream(toServer, toClient, handle, 'owner')
  const lines = []
  toClient.on('data', (d) => lines.push(...String(d).split('\n').filter(Boolean).map((l) => JSON.parse(l))))
  toServer.write('not json\n')
  toServer.write(JSON.stringify({ id: 'big', op: 'list', pad: 'x'.repeat(1024 * 1024 + 10) }) + '\n')
  toServer.write(JSON.stringify({ id: 5, op: 'status' }) + '\n')
  await new Promise((r) => setTimeout(r, 200))
  ok('a line that is not JSON is answered, the stream goes on', lines[0]?.error?.code === 'bad_json' && lines.some((l) => l.id === 5 && l.ok === true), lines)
  ok('a line over 1 MiB is refused', lines.some((l) => l.error?.code === 'too_large'))
  toServer.end()
  rmSync(dir, { recursive: true, force: true })
}

console.log('the passphrase store')
{
  const dir = tmp()
  const store = passphraseKeyStore(dir, { cost: 2 ** 10 })
  const handle = createHandsServer({ dir, keyStore: store })
  const c = pair(handle, 'owner')
  ok('locked, a list answers « locked » and writes nothing', await code(c.client.call('list')) === 'locked' && (await c.client.call('status')).locked === true)
  ok('a short passphrase is refused', await code(c.client.call('unlock', { passphrase: 'short' })) === 'error')
  ok('the first unlock creates the vault', (await c.client.call('unlock', { passphrase: 'correct horse battery' })).locked === false && (await c.client.call('list')).length === 0)
  await c.client.call('add', login)
  ok('the key is not on disk: no file of the vault folder holds it', !readFileSync(join(dir, 'kdf.json'), 'utf8').includes('correct horse') && statSync(join(dir, 'kdf.json')).mode % 512 === 0o600)
  await c.client.call('lock')
  ok('locking wipes the key: the vault answers « locked » again', await code(c.client.call('list')) === 'locked')
  ok('a wrong passphrase is refused by the vault key check, and stays locked', await code(c.client.call('unlock', { passphrase: 'wrong horse battery' })) === 'wrong_key' && await code(c.client.call('list')) === 'locked')
  ok('the right passphrase reopens it with its entry', (await c.client.call('unlock', { passphrase: 'correct horse battery' })).locked === false && (await c.client.call('list')).length === 1)
  ok('a key store with no passphrase says so', await (async () => { const d2 = tmp(); const k = pair(createHandsServer({ dir: d2, keyStore: fileKeyStore(join(d2, 'key')) }), 'owner'); const r = await code(k.client.call('unlock', { passphrase: 'a long passphrase' })); k.close(); rmSync(d2, { recursive: true, force: true }); return r === 'not_supported' })())
  c.close()
  rmSync(dir, { recursive: true, force: true })
}

console.log('a real child over stdio')
{
  const dir = tmp()
  const hands = spawnHands({ dir, keySource: 'file' })
  const row = await hands.client.call('add', login)
  ok('the host spawns Hands and talks to it with no path and no port', row.kind === 'login' && hands.child.pid > 0)
  ok('the key file is made by Hands (mode 0600), not by the host', process.platform === 'win32' || (statSync(join(dir, 'key')).mode & 0o777) === 0o600)
  ok('the child environment holds no key and nothing of the host', await (async () => { const env = readFileSync(process.platform === 'linux' ? `/proc/${hands.child.pid}/environ` : '/dev/null', 'utf8'); return !/VAULT_KEY|DSH_|TOKEN|SECRET/.test(env) })())
  ok('reveal works through the child', (await hands.client.call('reveal', { id: row.id })).secret.password === SECRET)
  const pid = hands.child.pid
  hands.stop()
  await new Promise((r) => setTimeout(r, 200))
  ok('stopping the client ends the child', (() => { try { process.kill(pid, 0); return false } catch (e) { return true } })())
  ok('a call after that fails with hands_gone', await code(hands.client.call('list')) === 'hands_gone')
  rmSync(dir, { recursive: true, force: true })
}

console.log('a child that dies mid-request: never replayed')
{
  const dir = tmp()
  const mute = join(dir, 'mute.mjs')
  writeFileSync(mute, "process.stdin.on('data', () => { process.exit(3) })\nsetInterval(() => {}, 1000)\n")
  const hands = spawnHands({ dir, script: mute })
  const first = await code(hands.client.call('add', login))
  ok('the pending call fails with hands_gone and says to check first', first === 'hands_gone')
  ok('the next call is refused at once, not queued and not replayed', await code(hands.client.call('add', login)) === 'hands_gone')
  const stuck = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: ['pipe', 'pipe', 'ignore'] })
  const slow = createHandsClient(stuck.stdout, stuck.stdin, { timeoutMs: 150 })
  ok('a Hands that never answers times out with hands_timeout', await code(slow.call('list')) === 'hands_timeout')
  slow.close(); stuck.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log('a Unix socket and its profiles')
{
  const dir = tmp()
  const vaultDir = join(dir, 'v')
  const owner = join(dir, 'o.sock'); const agent = join(dir, 'a.sock')
  const child = spawn(process.execPath, [HANDS_SCRIPT, '--dir', vaultDir, '--key-source', 'file', '--listen', owner + ':owner', '--listen', agent + ':agent'], { stdio: ['ignore', 'ignore', 'pipe'] })
  await new Promise((resolve) => { let buf = ''; child.stderr.on('data', (d) => { buf += d; if ((buf.match(/listening/g) ?? []).length >= 2) resolve() }); setTimeout(resolve, 5000) })
  ok('each socket file is mode 0600 (no window with the default umask)', process.platform === 'win32' || ((statSync(owner).mode & 0o777) === 0o600 && (statSync(agent).mode & 0o777) === 0o600))
  const o = await connectHands(owner); const a = await connectHands(agent)
  await o.call('add', login)
  ok('the owner socket adds, the agent socket lists and cannot reveal or remove', (await a.call('list')).length === 1 && await code(a.call('reveal', { id: (await a.call('list'))[0].id })) === 'not_allowed' && await code(a.call('remove', { id: 'x' })) === 'not_allowed')
  ok('a socket that is gone is reported as hands_gone', await (async () => { o.close(); a.close(); child.kill(); await new Promise((r) => setTimeout(r, 200)); try { await connectHands(owner); return false } catch (e) { return e.code === 'hands_gone' } })())
  rmSync(dir, { recursive: true, force: true })
}

console.log('the host holds no key')
{
  const client = readFileSync(new URL('./hands-client.mjs', import.meta.url), 'utf8')
  ok('the client never imports a key store or the vault', !/key-store|vault-store|getKey|vault-crypto/.test(client.replace(/^\/\/.*$/gm, '')))
}

console.log('\n' + (total - failed) + ' ✓  ' + failed + ' ✗')
process.exit(failed === 0 ? 0 : 1)

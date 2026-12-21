// The supervisor of the own-number WhatsApp bridge (whatsapp-own.mjs, server ADR 0082). A stand-in platform (a loopback HTTP server) and a stand-in bridge (a small node
// program that records what it was given and exits as told): nothing reaches WhatsApp, nothing leaves the machine.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { authKeyOf, backoffMs, bridgeEnv, createSupervisor, readAssignment } from './whatsapp-own.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const ID = '0b6f6a3e-4c1d-4f7a-9d2e-1a2b3c4d5e6f'
const ID2 = '7c1e2d3f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
const LINK_TOKEN = 'kwo_k1.' + ID + '.pc1.c2lnbmF0dXJlX29mX3RoZV9saW5r'
const COMPUTER_TOKEN = 'kyd_computer_token_for_the_test_0001'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function until (what, check, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await check()) return; await sleep(25) }
  assert.fail('timed out waiting for: ' + what)
}

// ── the stand-in bridge ──────────────────────────────────────────────────────────────────────────
// It writes one line per start (its argv, its environment, the address its health server got), then exits with the code in `exit.json` after `after_ms` (none: it runs until
// SIGTERM, which it records and answers with 0, as the real bridge does).
const FAKE = `
import { appendFileSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
const rec = (x) => appendFileSync(new URL('../runs.jsonl', import.meta.url), JSON.stringify(x) + '\\n')
const h = createServer((q, s) => s.end('ok'))
h.listen(Number(process.env.PORT), () => {
  rec({ pid: process.pid, argv: process.argv, env: process.env, cwd: process.cwd(), address: h.address().address })
  let plan = {}
  try { plan = JSON.parse(readFileSync(new URL('../exit.json', import.meta.url), 'utf8')) } catch (e) {}
  if (typeof plan.code === 'number') setTimeout(() => process.exit(plan.code), plan.after_ms || 0)
})
process.on('SIGTERM', () => { rec({ pid: process.pid, signal: 'SIGTERM' }); process.exit(0) })
`

function fakeBridge () {
  const dir = mkdtempSync(join(tmpdir(), 'kb-wa-bridge-'))
  mkdirSync(join(dir, 'src'))
  mkdirSync(join(dir, 'node_modules'))
  writeFileSync(join(dir, 'src', 'main.mjs'), FAKE)
  const runs = () => existsSync(join(dir, 'runs.jsonl')) ? readFileSync(join(dir, 'runs.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
  const plan = (p) => writeFileSync(join(dir, 'exit.json'), JSON.stringify(p))
  return { dir, runs, starts: () => runs().filter((r) => r.argv), plan }
}

/** The supervisor as a program, against a stand-in platform whose answer the test sets. */
async function program ({ answer, bridge, data = mkdtempSync(join(tmpdir(), 'kb-wa-data-')) }) {
  const seen = []
  const platform = createServer((req, res) => {
    seen.push({ path: req.url, method: req.method, authorization: req.headers.authorization })
    const a = answer()
    res.writeHead(a.status ?? 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(a.body ?? a))
  })
  await new Promise((resolve) => platform.listen(0, '127.0.0.1', resolve))
  let out = ''
  const child = spawn(process.execPath, [join(here, 'whatsapp-own.mjs')], {
    env: {
      PATH: process.env.PATH,
      HOME: tmpdir(),
      KYBERNOS_API: `http://127.0.0.1:${platform.address().port}`,
      KYBERNOS_COMPUTER_TOKEN: COMPUTER_TOKEN,
      KYBERNOS_DATA: data,
      KYBERNOS_WHATSAPP_BRIDGE: bridge.dir,
      KYBERNOS_WHATSAPP_POLL_MS: '100'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  child.stdout.on('data', (b) => { out += b })
  child.stderr.on('data', (b) => { out += b })
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)))
  const close = async () => {
    if (child.exitCode === null) { child.kill('SIGTERM'); await exited }
    platform.closeAllConnections(); platform.close()
  }
  return { api: `http://127.0.0.1:${platform.address().port}`, seen, data, root: join(data, 'whatsapp-own'), output: () => out, close, exited }
}

// ── pure parts ───────────────────────────────────────────────────────────────────────────────────

test('the server\'s answer: run false, or run true with a UUID link and a kwo_ token; anything else changes nothing', () => {
  assert.deepEqual(readAssignment({ run: false }), { run: false })
  assert.deepEqual(readAssignment({ run: true, connection_id: ID, token: LINK_TOKEN, state: 'paired' }), { run: true, connectionId: ID, token: LINK_TOKEN, state: 'paired' })
  assert.equal(readAssignment({ run: true, connection_id: ID, token: LINK_TOKEN }).state, 'pairing')
  for (const bad of [null, [], 'run', {}, { run: 'yes' },
    { run: true, connection_id: '../../etc', token: LINK_TOKEN },
    { run: true, connection_id: ID + '/x', token: LINK_TOKEN },
    { run: true, connection_id: ID, token: COMPUTER_TOKEN },
    { run: true, connection_id: ID, token: 'kwo_a b' },
    { run: true, connection_id: ID }]) {
    assert.equal(readAssignment(bad), null, JSON.stringify(bad))
  }
})

test('the back-off: 1 s doubling, never above 60 s', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 50].map(backoffMs), [1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000])
})

test('the bridge\'s environment is built from nothing: the link\'s token, never the computer\'s', () => {
  const env = bridgeEnv({ api: 'https://api.example', token: LINK_TOKEN, authDir: '/data/whatsapp-own/' + ID, authKey: 'a'.repeat(64), port: 41000, base: { PATH: '/bin', HOME: '/home/node', KYBERNOS_COMPUTER_TOKEN: COMPUTER_TOKEN, ANTHROPIC_API_KEY: 'x' } })
  assert.deepEqual(env, { PATH: '/bin', HOME: '/home/node', NODE_ENV: 'production', KYBERNOS_API: 'https://api.example', WHATSAPP_BRIDGE_MODE: 'own', WHATSAPP_BRIDGE_TOKEN: LINK_TOKEN, WHATSAPP_AUTH_DIR: '/data/whatsapp-own/' + ID, WHATSAPP_AUTH_KEY: 'a'.repeat(64), PORT: '41000' })
})

test('the auth key is made once, 0600, and kept; a file that is not a key is refused, never replaced', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'kb-wa-key-')), 'whatsapp-own')
  const k = authKeyOf(root)
  assert.match(k, /^[0-9a-f]{64}$/)
  assert.equal(statSync(join(root, 'auth.key')).mode & 0o777, 0o600)
  assert.equal(statSync(root).mode & 0o777, 0o700)
  assert.equal(authKeyOf(root), k)
  writeFileSync(join(root, 'auth.key'), 'not a key')
  assert.throws(() => authKeyOf(root), /not a key/)
  assert.equal(readFileSync(join(root, 'auth.key'), 'utf8'), 'not a key')
})

// ── the supervisor with a scripted platform and scripted children ─────────────────────────────────

function scripted () {
  const children = []
  let answer = { status: 200, json: { run: true, connection_id: ID, token: LINK_TOKEN, state: 'pairing' } }
  let clock = 1_000_000
  const start = ({ env, cwd }) => {
    const listeners = {}
    const proc = {
      env, cwd, killed: [], exitCode: null, signalCode: null,
      on (ev, fn) { (listeners[ev] ||= []).push(fn); return proc },
      once (ev, fn) { return proc.on(ev, fn) },
      kill (sig) { proc.killed.push(sig); return true },
      exit (code, signal = null) { proc.exitCode = code; proc.signalCode = signal; for (const fn of listeners.exit || []) fn(code, signal) }
    }
    children.push(proc)
    return proc
  }
  const root = join(mkdtempSync(join(tmpdir(), 'kb-wa-sup-')), 'whatsapp-own')
  const make = () => createSupervisor({ api: 'https://api.example', root, bridgeDir: '/opt/b', ask: async () => answer, start, now: () => clock, port: async () => 40000 + children.length })
  return { children, root, make, set: (a) => { answer = a }, advance: (ms) => { clock += ms } }
}

test('run true starts one bridge for the link; asking again does not start a second', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  await sup.tick()
  assert.equal(s.children.length, 1)
  const env = s.children[0].env
  assert.equal(env.WHATSAPP_AUTH_DIR, join(s.root, ID))
  assert.equal(env.WHATSAPP_BRIDGE_TOKEN, LINK_TOKEN)
  assert.equal(s.children[0].cwd, '/opt/b')
  assert.equal(statSync(join(s.root, ID)).mode & 0o777, 0o700)
  assert.equal(sup.status().running, ID)
  assert.ok(!readFileSync(join(s.root, 'status.json'), 'utf8').includes('kwo_'), 'the status file holds no token')
})

test('run false sends SIGTERM, keeps the folder, and does not start it again until the server says run', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  s.set({ status: 200, json: { run: false } })
  await sup.tick()
  assert.deepEqual(s.children[0].killed, ['SIGTERM'])
  s.children[0].exit(0)
  await sup.tick()
  assert.equal(s.children.length, 1)
  assert.equal(existsSync(join(s.root, ID)), true, 'the folder is kept')
  s.set({ status: 200, json: { run: true, connection_id: ID, token: LINK_TOKEN, state: 'paired' } })
  await sup.tick()
  assert.equal(s.children.length, 2, 'back when the server says run again')
})

test('an answer that is not a 200, or not usable, stops nothing', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  for (const a of [{ status: 0, json: null }, { status: 500, json: { run: false } }, { status: 429, json: null }, { status: 200, json: { run: 'no' } }]) {
    s.set(a)
    await sup.tick()
  }
  assert.deepEqual(s.children[0].killed, [])
  assert.equal(s.children.length, 1)
})

test('exit 4: the folder is deleted and that link is never started again, even by a new supervisor', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  s.children[0].exit(4)
  assert.equal(existsSync(join(s.root, ID)), false)
  s.advance(600_000)
  await sup.tick()
  assert.equal(s.children.length, 1)
  await s.make().tick()
  assert.equal(s.children.length, 1, 'a restarted supervisor remembers the link is over')
  // A new link (a new id) runs.
  s.set({ status: 200, json: { run: true, connection_id: ID2, token: LINK_TOKEN, state: 'pairing' } })
  await sup.tick()
  assert.equal(s.children.length, 2)
})

for (const code of [2, 3]) {
  test(`exit ${code}: not started again, the folder kept, said in the status`, async () => {
    const s = scripted()
    const sup = s.make()
    await sup.tick()
    s.children[0].exit(code)
    s.advance(600_000)
    await sup.tick()
    assert.equal(s.children.length, 1)
    assert.equal(existsSync(join(s.root, ID)), true)
    const status = JSON.parse(readFileSync(join(s.root, 'status.json'), 'utf8'))
    assert.equal(status.last.state, 'failed')
    assert.equal(status.last.exit_code, code)
  })
}

test('exit 1 or a crash: started again after the back-off, which doubles and starts over after a stable run', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  s.children[0].exit(1)
  await sup.tick()
  assert.equal(s.children.length, 1, 'not before the back-off')
  s.advance(1000)
  await sup.tick()
  assert.equal(s.children.length, 2, 'after 1 s')
  s.children[1].exit(null, 'SIGKILL')
  s.advance(1000)
  await sup.tick()
  assert.equal(s.children.length, 2, 'the second pause is 2 s')
  s.advance(1000)
  await sup.tick()
  assert.equal(s.children.length, 3)
  s.advance(120_000) // a stable run
  s.children[2].exit(1)
  s.advance(1000)
  await sup.tick()
  assert.equal(s.children.length, 4, 'after a stable run the pause is 1 s again')
})

test('a crashed bridge is not started again once the server says run false', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  s.children[0].exit(1)
  s.set({ status: 200, json: { run: false } })
  s.advance(5000)
  await sup.tick()
  assert.equal(s.children.length, 1)
})

test('another link: the running bridge is stopped, then the new one starts', async () => {
  const s = scripted()
  const sup = s.make()
  await sup.tick()
  s.set({ status: 200, json: { run: true, connection_id: ID2, token: LINK_TOKEN, state: 'pairing' } })
  await sup.tick()
  assert.deepEqual(s.children[0].killed, ['SIGTERM'])
  assert.equal(s.children.length, 1, 'one bridge at a time')
  s.children[0].exit(0)
  await sup.tick()
  assert.equal(s.children.length, 2)
  assert.equal(s.children[1].env.WHATSAPP_AUTH_DIR, join(s.root, ID2))
})

// ── the program, with real processes ──────────────────────────────────────────────────────────────

test('the program: asks with the computer\'s token, starts the bridge with the link\'s token in its environment only, on the loopback, and stops it on run false', async (t) => {
  const bridge = fakeBridge()
  let answer = { run: true, connection_id: ID, token: LINK_TOKEN, state: 'pairing' }
  const p = await program({ answer: () => answer, bridge })
  t.after(p.close)
  await until('the bridge started', () => bridge.starts().length === 1)
  const run = bridge.starts()[0]
  assert.equal(p.seen[0].path, '/v1/computer/whatsapp/own')
  assert.equal(p.seen[0].authorization, 'Bearer ' + COMPUTER_TOKEN)
  assert.equal(run.env.WHATSAPP_BRIDGE_TOKEN, LINK_TOKEN)
  assert.equal(run.env.WHATSAPP_BRIDGE_MODE, 'own')
  assert.equal(run.env.KYBERNOS_API, p.api)
  assert.equal(run.env.WHATSAPP_AUTH_DIR, join(p.root, ID))
  assert.match(run.env.WHATSAPP_AUTH_KEY, /^[0-9a-f]{64}$/)
  assert.equal(readFileSync(join(p.root, 'auth.key'), 'utf8').trim(), run.env.WHATSAPP_AUTH_KEY)
  assert.equal(statSync(join(p.root, 'auth.key')).mode & 0o777, 0o600)
  assert.equal(run.env.KYBERNOS_COMPUTER_TOKEN, undefined, 'the computer\'s token never reaches the bridge')
  assert.ok(!run.argv.join(' ').includes('kwo_'), 'the token is not on the command line')
  assert.equal(run.address, '127.0.0.1', 'its health server is on the loopback only')
  assert.equal(realpathSync(run.cwd), realpathSync(bridge.dir))

  answer = { run: false }
  await until('SIGTERM', () => bridge.runs().some((r) => r.signal === 'SIGTERM'))
  await sleep(400)
  assert.equal(bridge.starts().length, 1, 'not started again while run is false')
  assert.equal(existsSync(join(p.root, ID)), true, 'the folder is kept')
  assert.ok(!p.output().includes('kwo_'), 'the token is never logged')
  assert.ok(!p.output().includes(COMPUTER_TOKEN), 'nor the computer\'s')
})

test('the program: exit 4 deletes the link\'s folder and the bridge is not started again', async (t) => {
  const bridge = fakeBridge()
  bridge.plan({ code: 4, after_ms: 50 })
  const p = await program({ answer: () => ({ run: true, connection_id: ID, token: LINK_TOKEN, state: 'paired' }), bridge })
  t.after(p.close)
  await until('the bridge started', () => bridge.starts().length === 1)
  await until('the folder deleted', () => !existsSync(join(p.root, ID)))
  await sleep(500)
  assert.equal(bridge.starts().length, 1)
  assert.match(p.output(), /the link is over/)
})

test('the program: exit 1 is started again after the back-off', async (t) => {
  const bridge = fakeBridge()
  bridge.plan({ code: 1, after_ms: 20 })
  const p = await program({ answer: () => ({ run: true, connection_id: ID, token: LINK_TOKEN, state: 'paired' }), bridge })
  t.after(p.close)
  await until('started twice', () => bridge.starts().length >= 2, 6000)
  const [a, b] = bridge.starts()
  assert.notEqual(a.pid, b.pid)
  assert.equal(a.env.WHATSAPP_AUTH_KEY, b.env.WHATSAPP_AUTH_KEY, 'the same key at every start')
})

test('the program: a machine that stops ends the bridge with SIGTERM', async () => {
  const bridge = fakeBridge()
  const p = await program({ answer: () => ({ run: true, connection_id: ID, token: LINK_TOKEN, state: 'paired' }), bridge })
  try {
    await until('the bridge started', () => bridge.starts().length === 1)
  } finally { await p.close() }
  assert.ok(bridge.runs().some((r) => r.signal === 'SIGTERM'))
})

test('the program: an image with no bridge ends at once and asks nothing', async (t) => {
  const empty = { dir: mkdtempSync(join(tmpdir(), 'kb-wa-none-')) }
  const p = await program({ answer: () => ({ run: false }), bridge: empty })
  t.after(p.close)
  assert.equal(await p.exited, 0)
  assert.equal(p.seen.length, 0)
  assert.match(p.output(), /carries no WhatsApp bridge/)
})

// ── the image ─────────────────────────────────────────────────────────────────────────────────────

test('the image ships the supervisor, its preload and the pinned bridge, and post-claim starts it', () => {
  const docker = readFileSync(join(here, 'Dockerfile'), 'utf8')
  for (const f of ['whatsapp-own.mjs', 'loopback-listen.mjs']) assert.ok(docker.includes('services/computer-image/' + f), f)
  assert.match(docker, /FROM scratch AS whatsapp-bridge/)
  assert.match(docker, /npm ci --omit=dev --ignore-scripts/)
  assert.match(docker, /COPY --from=whatsapp-bridge-install \/opt\/kybernos-whatsapp-bridge \/opt\/kybernos-whatsapp-bridge/)
  const post = readFileSync(join(here, 'post-claim.sh'), 'utf8')
  assert.ok(post.indexOf('whatsapp-own.mjs" &') > post.indexOf('runner.mjs" &'))
  assert.ok(post.indexOf('whatsapp-own.mjs" &') < post.indexOf('exec sh /opt/kybernos-plugins'))
  const pin = JSON.parse(readFileSync(join(here, 'whatsapp-bridge.pin.json'), 'utf8'))
  assert.match(pin.commit, /^[0-9a-f]{40}$/)
  assert.match(pin.tree, /^[0-9a-f]{40}$/)
  assert.equal(pin.path, 'services/whatsapp-bridge')
})

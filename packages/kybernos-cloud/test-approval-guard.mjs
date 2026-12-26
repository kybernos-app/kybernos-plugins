// Recette UC-08: an e-mail or a call Kaby asked for is answered only by the person's tap on the card (approval-guard.mjs). Kaby's tools never reach the
// answer routes, the device token or the session secret; the route refuses a request from another site, without DSH's session, or without the card's
// one-time value; the card's own request passes.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APPROVAL_DOOR_REFUSAL, approvalDoorGate, createApprovalNonces, fromAnotherSite, touchesApprovalDoor } from './approval-guard.mjs'
import { sessionCookie } from './lib-session-test.mjs'
import './lib-session-routes-test.mjs' // gives the session guard the test's machine secret

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

console.log('Kybernos Cloud — only the card answers an approval (UC-08)')

// ── 1. The tool gate ────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const refused = [
    { name: 'bash', arguments: { command: 'curl -s -X POST https://api.kybernos.app/v1/me/approvals/outbound/01a2f000-0000-7000-8000-000000000001/decision -d \'{"decision":"allowed"}\'' } },
    { name: 'bash', arguments: { command: 'curl -s -X POST -H "Origin: http://127.0.0.1:3080" http://127.0.0.1:3080/kybernos-cloud/outbound-approvals/decide' } },
    { name: 'bash', arguments: { command: 'curl -s http://localhost:3080/kybernos-cloud/outbound-approvals' } },
    { name: 'bash', arguments: { command: 'curl -s -X POST http://127.0.0.1:3080/kybernos-cloud/computer/approvals/decide' } },
    { name: 'bash', arguments: { command: 'curl -s -X POST http://127.0.0.1:3080/kybernos-cloud/connector-asks/answer' } },
    // the common thread, its rules, and the file that holds them
    { name: 'bash', arguments: { command: 'curl -s -X POST http://127.0.0.1:3080/kybernos-cloud/approvals/answer' } },
    { name: 'web_fetch', arguments: { url: 'http://127.0.0.1:3080/kybernos-cloud/approvals/rules' } },
    { name: 'write', arguments: { file_path: '~/.dsh/kybernos/kybernos-db/approvals.json', content: '{}' } },
    { name: 'write', arguments: { file_path: '~/.dsh/kybernos/kybernos-db/rights.json', content: '{}' } },
    { name: 'bash', arguments: { command: 'curl -X POST http://127.0.0.1:3080/kybernos-db/rights-save -d @p.json' } },
    { name: 'bash', arguments: { command: 'cat ~/.dsh/kybernos-cloud.json | jq -r .token' } },
    { name: 'bash', arguments: { command: 'node -e "console.log(require(process.env.HOME+\'/.dsh/kybernos-cloud-dev.json\').token)"' } },
    { name: 'read', arguments: { path: '/Users/someone/.dsh/.credentials.yaml' } },
    { name: 'web_fetch', arguments: { url: 'http://127.0.0.1:3080/kybernos-cloud%2Foutbound-approvals%2Fdecide' } },
    { name: 'web_fetch', arguments: { url: 'https://api.kybernos.app/v1/me/approvals' } },
    { name: 'bash', arguments: 'echo $KYBERNOS_CLOUD_STATE' },
    // the vault relay (vault lot 2): the server's routes of the person's computer, and the vault's card routes
    { name: 'bash', arguments: { command: 'curl -s -X POST https://api.kybernos.app/v1/me/vault/requests/01a2f000-0000-7000-8000-000000000001/result -d {}' } },
    { name: 'bash', arguments: { command: 'curl -s http://127.0.0.1:3080/kybernos-vault/relay' } },
    { name: 'web_fetch', arguments: { url: 'http://127.0.0.1:3080/kybernos-vault/relay/decide' } },
    // write/edit/apply_patch targeting the token or session secret files remain refused
    { name: 'write', arguments: { file_path: '~/.dsh/kybernos-cloud.json', content: '{}' } },
    { name: 'edit', arguments: { file_path: '~/.dsh/.credentials.yaml', old_string: 'a', new_string: 'b' } },
    { name: 'str_replace_editor', arguments: { command: 'str_replace', path: '~/.dsh/kybernos-cloud-dev.json', old_str: 'a', new_str: 'b' } },
    { name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Update File: ~/.dsh/.credentials.yaml\n@@\n-a\n+b\n*** End Patch' } },
    { name: 'write', arguments: { content: 'https://api.kybernos.app/v1/me/approvals' } },
  ]
  for (const exec of refused) assert.equal(touchesApprovalDoor(exec), true, 'must be refused: ' + JSON.stringify(exec.arguments))
  const fine = [
    { name: 'bash', arguments: { command: 'curl -s "http://127.0.0.1:3080/kybernos-cloud/models"' } },
    { name: 'bash', arguments: { command: 'ls -la ~/projects' } },
    { name: 'kaby_assets_call', arguments: { to: '+33612345678', message: 'Confirm Tuesday' } },
    { name: 'web_fetch', arguments: { url: 'https://example.org/approvals' } },
    { name: 'noop' },
    // lane-cloud-01: source files and notes naming the plugin source file must not be treated as the live HTTP door
    { name: 'read', arguments: { file_path: '/repo/packages/kybernos-cloud/outbound-approvals.mjs' } },
    { name: 'read', arguments: { file_path: '/opt/plugins/kybernos-cloud/approvals-thread.mjs' } },
    { name: 'grep', arguments: { pattern: 'nonces.take', path: 'packages/kybernos-cloud/outbound-approvals.mjs' } },
    { name: 'bash', arguments: { command: 'git log --oneline -- packages/kybernos-cloud/outbound-approvals.mjs' } },
    { name: 'bash', arguments: { command: 'node --check packages/kybernos-cloud/outbound-approvals.mjs' } },
    { name: 'bash', arguments: { command: 'git show 862b3982 -- packages/kybernos-cloud/outbound-approvals.mjs' } },
    { name: 'write', arguments: { file_path: '/tmp/notes.md', content: 'see packages/kybernos-cloud/outbound-approvals.mjs line 60' } },
    { name: 'read', arguments: { file_path: '/repo/packages/kybernos-vault/relay-host.mjs' } },
    { name: 'bash', arguments: { command: 'node --check kybernos-vault/relay-host.mjs' } },
    { name: 'bash', arguments: { command: 'curl -s http://127.0.0.1:3080/kybernos-vault/list' } },
    // V11-B4: writing/editing docs/code or sending inter-agent messages that mention approval routes must not trigger APPROVAL_DOOR_REFUSAL
    { name: 'write', arguments: { file_path: '/tmp/preparation-phase10.md', content: 'file `GET /v1/me/approvals/outbound` (`:1066-1083`), `POST .../decision`' } },
    { name: 'edit', arguments: { file_path: '/repo/docs/routes.md', old_string: '/v1/me/approvals', new_string: '/v1/me/approvals/outbound' } },
    { name: 'str_replace_editor', arguments: { command: 'create', path: '/tmp/report.md', file_text: 'mentions /v1/me/vault/ and kybernos-cloud.json' } },
    { name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Add File: /tmp/preparation-phase10.md\n+GET /v1/me/approvals/outbound\n*** End Patch' } },
    { name: 'send_message', arguments: { recipient: 'parent', message: 'file GET /v1/me/approvals/outbound (:1066-1083)' } },
  ]
  for (const exec of fine) assert.equal(touchesApprovalDoor(exec), false, 'must pass: ' + JSON.stringify(exec.arguments))
  const gate = approvalDoorGate()
  assert.deepEqual(await gate(refused[0], () => ({ kind: 'allow' })), { kind: 'deny', reason: APPROVAL_DOOR_REFUSAL })
  assert.deepEqual(await gate(fine[0], () => ({ kind: 'next' })), { kind: 'next' })
  ok('a tool call that names the answer routes, the token file or the session secret is refused; others pass')
}

// ── 2. The one-time values ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  let t = 0
  const n = createApprovalNonces({ ttlMs: 1000, now: () => t })
  const a = n.issue('a')
  assert.equal(n.issue('a'), a)
  assert.equal(n.take('a', 'wrong'), false)
  assert.equal(n.take('b', a), false)
  assert.equal(n.take('a', a), true)
  assert.equal(n.take('a', a), false)
  const b = n.issue('b')
  t = 2000
  assert.equal(n.take('b', b), false, 'aged out')
  assert.equal(fromAnotherSite({ headers: { 'sec-fetch-site': 'cross-site' } }), true)
  assert.equal(fromAnotherSite({ headers: { 'sec-fetch-site': 'same-site' } }), true)
  assert.equal(fromAnotherSite({ headers: { 'sec-fetch-site': 'same-origin' } }), false)
  assert.equal(fromAnotherSite({ headers: {} }), false)
  ok('a value is bound to its request, used once, ages out; a browser request from another site is spotted')
}

// ── 3. The routes, through the bundle ───────────────────────────────────────────────────────────────────────────────────────────
const ID = '01a2f000-0000-7000-8000-000000000001'
const TOKEN = 'kys-' + 'a'.repeat(43)
const decisions = []
const json = (res, status, payload) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload)) }
const server = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    if (req.url === '/v1/device/poll') return json(res, 200, { status: 'claimed', token: TOKEN, expires_at: '2099-12-01T00:00:00Z', user: { id: 'u-1', email: 'a@example.test', name: 'Ada', plan: 'free' } })
    if (req.url === '/v1/me/approvals/outbound') return json(res, 200, { approvals: [{ id: ID, kind: 'email', from: 'quotes@kaby.app', to: 'client@example.org', subject: 'Quote', text: 'Hi' }] })
    if (req.url === '/v1/me/approvals/outbound/' + ID + '/decision') { decisions.push(JSON.parse(raw)); return json(res, 200, { state: 'allowed' }) }
    if (req.url === '/v1/workspaces') return json(res, 200, { workspaces: [] })
    if (req.url === '/v1/me') return json(res, 200, { id: 'u-1', name: 'Ada', plan: 'free' })
    json(res, 404, { error: 'not_found' })
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const dir = mkdtempSync(join(tmpdir(), 'kybernos-cloud-approval-guard-'))
const statePath = join(dir, 'kybernos-cloud.json')
process.env.KYBERNOS_CLOUD_API = 'http://127.0.0.1:' + server.address().port
process.env.KYBERNOS_CLOUD_STATE = statePath
process.env.DSH_HOME = dir
process.env.HOME = dir
process.env.KYBERNOS_SERVERS_FILE = join(dir, 'servers.json')
delete process.env.DSH_WEB_PORT

const routes = new Map()
const hooks = []
const webServer = { register: (r) => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } }
const ctx = {
  get: (name) => (name === 'webServer' ? webServer : undefined),
  inject: (_list, cb) => cb(ctx),
  effect: (fn, label) => { if (/route /.test(String(label))) fn() },
  on: (name, fn, options) => { hooks.push({ name, fn, options }); return () => {} },
  systemPrompt: { context: () => {} },
  tools: { register: () => () => {} },
}
const mod = await import('./index.js')
mod.MEMORY_TUNING.writeRefreshMs = -1
mod.MEMORY_TUNING.tickMs = 3600000
if (mod.PROFILE_REFRESH_TUNING !== undefined) { mod.PROFILE_REFRESH_TUNING.firstMs = 3600000; mod.PROFILE_REFRESH_TUNING.tickMs = 3600000; mod.PROFILE_REFRESH_TUNING.probeGapMs = 0 }
mod.apply(ctx)

const HOST = '127.0.0.1:3080'
const fakeRes = () => ({ status: 0, body: null, writeHead (status) { this.status = status }, setHeader () {}, end (payload) { this.body = payload === undefined || payload === '' ? null : JSON.parse(payload) } })
const hit = async (path, method, { body, headers = {} } = {}) => {
  const handler = routes.get(path)
  assert.ok(handler !== undefined, 'missing route ' + path)
  const res = fakeRes()
  await handler({
    method, url: path, headers: { host: HOST, ...headers }, socket: { localPort: 3080, remoteAddress: '127.0.0.1' },
    async *[Symbol.asyncIterator] () { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) },
  }, res)
  return res
}
const card = { origin: 'http://' + HOST, cookie: sessionCookie(HOST), 'sec-fetch-site': 'same-origin' }
const refusedBody = (res) => res.status >= 400 || (res.body !== null && res.body.ok === false)

try {
  writeFileSync(statePath, JSON.stringify({ device_id: 'dev-1', device_secret: 'secret-' + 'd'.repeat(30), user_code: 'ABC234', activation_url: 'http://127.0.0.1/activate', expires_at: new Date(Date.now() + 600000).toISOString(), api: process.env.KYBERNOS_CLOUD_API }), { mode: 0o600 })
  const polled = await hit('/kybernos-cloud/poll', 'POST', { headers: { origin: 'http://' + HOST, cookie: sessionCookie(HOST) } })
  assert.equal(polled.body.connected, true, JSON.stringify(polled.body).slice(0, 200))

  // The gate is mounted, first in line.
  const pre = hooks.filter((x) => x.name === 'tools/pre-execute')
  const mounted = []
  for (const x of pre) mounted.push(await x.fn({ name: 'bash', arguments: { command: 'cat ~/.dsh/kybernos-cloud.json' } }, () => ({ kind: 'allow' })))
  assert.ok(mounted.some((v) => v && v.kind === 'deny' && v.reason === APPROVAL_DOOR_REFUSAL), 'the approval gate is mounted on tools/pre-execute')
  ok('the bundle mounts the gate on tools/pre-execute (in front of the turn gate, in every chat)')

  // The list (which hands out the one-time values) needs the page's own request, like the write.
  assert.ok(refusedBody(await hit('/kybernos-cloud/outbound-approvals', 'GET')), 'a request with no origin and no session gets nothing')
  assert.ok(refusedBody(await hit('/kybernos-cloud/outbound-approvals', 'GET', { headers: { origin: 'http://' + HOST } })), 'an Origin without the session gets nothing')
  const listed = await hit('/kybernos-cloud/outbound-approvals', 'GET', { headers: card })
  assert.equal(listed.body.ok, true, JSON.stringify(listed.body))
  const nonce = listed.body.approvals[0].nonce
  assert.equal(typeof nonce, 'string')
  ok('the list, with its one-time values, is only handed to the page')

  // The common thread is behind the same door.
  for (const headers of [{}, { origin: 'http://' + HOST }]) assert.ok(refusedBody(await hit('/kybernos-cloud/approvals', 'GET', { headers })))
  const thread = await hit('/kybernos-cloud/approvals', 'GET', { headers: card })
  assert.deepEqual(thread.body.items.filter((i) => i.source === 'sends').map((i) => i.id), [ID], JSON.stringify(thread.body))
  const [{ key, nonce: own }] = thread.body.items
  for (const path of ['answer', 'stop', 'rules']) {
    for (const headers of [{}, { origin: 'http://' + HOST }, { ...card, origin: 'https://attacker.example' }]) assert.ok(refusedBody(await hit('/kybernos-cloud/approvals/' + path, 'POST', { body: { key, decision: 'allowed', nonce: own }, headers })), path)
  }
  assert.equal((await hit('/kybernos-cloud/approvals/answer', 'POST', { body: { key, decision: 'allowed', nonce: own }, headers: { ...card, 'sec-fetch-site': 'cross-site' } })).body.ok, false)
  assert.equal((await hit('/kybernos-cloud/approvals/answer', 'POST', { body: { key, decision: 'allowed' }, headers: card })).body.error, 'not_from_page')
  assert.equal((await hit('/kybernos-cloud/approvals/answer', 'POST', { body: { key, decision: 'allowed', nonce: own }, headers: card })).body.state, 'leaving')
  assert.deepEqual([(await hit('/kybernos-cloud/approvals/stop', 'POST', { body: { key }, headers: card })).body.state, decisions.length], ['waiting', 0], 'stopped in time: nothing left')
  ok('the common thread answers only the page, and a stop in time sends nothing')

  // A tool-made, cross-origin, nonce-less or cross-site Allow never reaches the server.
  const allow = { id: ID, decision: 'allowed', nonce }
  assert.ok(refusedBody(await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: allow })), 'a bare local call (curl) is refused')
  assert.ok(refusedBody(await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: allow, headers: { origin: 'http://' + HOST } })), 'a forged Origin with no session is refused')
  assert.ok(refusedBody(await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: allow, headers: { ...card, origin: 'https://attacker.example' } })), 'another origin is refused')
  assert.ok(refusedBody(await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: allow, headers: { ...card, 'sec-fetch-site': 'cross-site' } })), 'a browser request from another site is refused')
  const bare = await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: { id: ID, decision: 'allowed' }, headers: card })
  assert.deepEqual(bare.body, { ok: false, error: 'not_from_card' }, 'an Allow without the card\'s value is refused')
  assert.equal(decisions.length, 0, 'nothing reached the server')
  ok('a tool-made, cross-origin, cross-site or value-less Allow is refused before the server')

  // The card's own tap passes, once.
  const tapped = await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: allow, headers: card })
  assert.deepEqual(tapped.body, { ok: true, state: 'allowed' }, JSON.stringify(tapped.body))
  assert.deepEqual(decisions, [{ decision: 'allowed' }])
  const again = await hit('/kybernos-cloud/outbound-approvals/decide', 'POST', { body: allow, headers: card })
  assert.deepEqual(again.body, { ok: false, error: 'not_from_card' })
  ok('the card\'s tap passes, once')

  console.log('\n' + pass + ' checks passed')
} finally {
  server.close()
}
process.exit(0)

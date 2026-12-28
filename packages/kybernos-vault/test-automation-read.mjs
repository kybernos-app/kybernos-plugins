// Real store, owner/agent profiles, routes, task dispatch and journal. No connection to a provider.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { fileKeyStore } from './key-store.mjs'
import { createHandsServer } from './hands-server.mjs'
import { createVaultRoutes } from './vault-routes.mjs'
import { createRuns, createVaultTools } from './vault-tools.mjs'
import { INVENTORY, inventoryURL } from './vault-automation.mjs'
import { mountTools } from './host-tools.mjs'
import { automationProof } from '../kybernos-plugin/automation-vault-proof.mjs'

const dir = mkdtempSync(join(tmpdir(), 'vault-read-'))
const realFetch = globalThis.fetch
let clock = Date.now(), hits = 0, stopped = 0, redirect = false
const synthetic = 'synthetic-only-not-a-real-value'
globalThis.fetch = async (url, opts) => {
  hits++
  assert.equal(String(url), inventoryURL); assert.equal(opts.redirect, 'manual'); assert.equal(opts.method, 'GET')
  assert.equal(opts.headers['X-Auth-Token'] === synthetic, true)
  return redirect ? new Response('', { status: 302, headers: { location: 'https://other.example' } }) : Response.json({ total_count: 7, servers: [{ name: 'not-for-the-model' }] })
}
const start = () => createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), now: () => clock })
let handle = start()
const client = { async call (op, params) {
  const r = await handle({ id: 1, op, params }, 'owner')
  if (!r.ok) throw Object.assign(new Error(r.error.code), { code: r.error.code })
  return r.result
} }
const hands = async () => client
const task = { id: 'job-1', revision: 'a'.repeat(64), name: 'Inventory', workspace: 'w1' }
let current = task
const scheduler = () => ({ list: async () => [current, { ...task, id: 'job-2' }] })
const routes = createVaultRoutes({ seam: { hands, keySource: () => 'file' }, scheduler, home: dir, guard: () => null })
const request = async (path, body, headers = {}) => {
  const url = '/kybernos-vault/' + path
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method: body ? 'POST' : 'GET', url, headers: { 'content-type': 'application/json', ...headers } })
  let r
  await routes[url.split('?')[0]].handle(req, { writeHead () {}, end (text) { r = JSON.parse(text) } })
  return r
}
try {
  const runs = createRuns(); runs.noteClaim('s', 1, { source: { rpcId: 'kb-task-job-1-demo' } }); assert.equal(runs.rpc('s'), 'kb-task-job-1-demo')
  runs.noteClaim('s', 1, { source: { rpcId: 'other' } }); assert.equal(runs.rpc('s'), null)
  const entry = await client.call('add', { kind: 'apikey', name: 'Inventory key', secret: { value: synthetic }, origins: [INVENTORY.origin], access: ['team:sales', 'workspace:w1'] })
  const empty = await client.call('add', { kind: 'apikey', name: 'Unbound', secret: { value: synthetic } })
  const path = 'automation-access', list = () => request(path + '?entry=' + entry.id)
  const body = { op: 'allow', taskId: task.id, entryId: entry.id, revision: task.revision, workspace: task.workspace, action: INVENTORY.action, origin: INVENTORY.origin, confirm: true, days: 7, updatedAt: entry.updatedAt }
  assert.equal((await list()).tasks.length, 2)
  for (const patch of [{ confirm: false }, { entryId: empty.id }, { revision: 'older' }, { origin: 'https://other.example' }, { action: 'upload' }, { days: 91 }, { workspace: 'other' }]) assert.equal((await request(path, { ...body, ...patch })).ok, false)
  assert.equal((await request(path, body, { 'x-kybernos-tunnel': '1' })).ok, false)
  assert.equal((await request(path, body)).expiresAt, clock + 7 * 86400000)
  assert.equal((await request(path, body)).ok, false)
  assert.equal((await request(path + '?task=job-1')).grants[0].state, 'active')
  assert.equal((await request(path + '?task=job-2')).grants.length, 0)
  const storage = readFileSync(join(dir, 'vault.json'), 'utf8')
  assert(!storage.includes('job-1') && !storage.includes(synthetic))
  handle = start(); assert.equal((await list()).grants.length, 1)
  let runId = 'kb-task-job-1-run1', caller = { via: 'automation', sub: false, teams: [], workspace: 'w1' }
  const ticket = async id => (await client.call('beginScheduledRead', { task: current, runId: id, sessionId: 'fixture-session', until: clock + 60000 })).token
  let token = await ticket(runId)
  const tools = createVaultTools({ hands, callerOf: () => caller, isUnattended: () => true, automation: { verify: async () => ({ task: current, runId, token, sessionId: 'fixture-session', stop: () => { stopped++ } }) } })
  const exec = { name: 'vault_http', callId: 'fixture' }
  const read = patch => tools.definitions.vault_http.execute({ entry: entry.id, url: inventoryURL, inject: { where: 'header', name: 'X-Auth-Token' }, ...patch }, exec)
  assert.equal((await tools.definitions.vault_list.execute({}, exec)).entries.length, 1)
  for (const patch of [{ method: 'POST' }, { url: inventoryURL + '&more=1' }, { headers: {} }, { inject: { where: 'header', name: 'X-Auth-Token', field: 'other' } }]) assert.equal((await read(patch)).status, 'held')
  assert.equal(hits, 0)
  assert.deepEqual(await read(), { ok: true, status: 'done', count: 7 }); assert.equal(hits, 1)
  assert.equal((await read()).status, 'held'); assert.equal(hits, 1)
  const second = await client.call('add', { kind: 'apikey', name: 'Other inventory', secret: { value: synthetic }, origins: [INVENTORY.origin] })
  assert((await request(path, { ...body, entryId: second.id, updatedAt: second.updatedAt })).allowed)
  token = await ticket(runId)
  assert.equal((await read({ entry: second.id })).status, 'uncertain'); assert.equal(hits, 1)
  const attempt = async (patch, n) => {
    const rpc = 'kb-task-job-1-step' + n
    return handle({ id: 1, op: 'automationRead', params: { entryId: entry.id, task, caller, action: INVENTORY.action, runId: rpc, sessionId: 'fixture-session', token: await ticket(rpc), ...patch } })
  }
  let n = 0
  for (const patch of [{ action: 'other' }, { caller: { ...caller, sub: true } }, { caller: { ...caller, teams: ['sales'] } }, { caller: { ...caller, workspace: 'wrong' } }, { task: { ...task, revision: 'b'.repeat(64) } }, { task: { ...task, id: 'job-2' }, runId: 'kb-task-job-2-copy' }, { url: 'https://other.example' }]) assert.equal((await attempt(patch, ++n)).ok, false)
  assert.equal(hits, 1)
  for (const op of ['automationRead', 'automationView', 'changeAutomation', 'notices', 'beginScheduledRead', 'endScheduledRead']) assert.equal((await handle({ id: 1, op }, 'agent')).error.code, 'not_allowed')
  assert.equal((await attempt({ token: 'untrusted' }, ++n)).ok, false)
  assert.equal((await attempt({ sessionId: 'different' }, ++n)).ok, false)
  redirect = true; runId = 'kb-task-job-1-run2'; token = await ticket(runId); assert.equal((await read()).ok, false); assert.equal(hits, 2); redirect = false
  current = { ...task, name: 'Renamed' }; assert.equal((await list()).grants[0].state, 'active')
  current = { ...task, revision: 'b'.repeat(64) }; assert.equal((await list()).grants[0].state, 'review'); current = task
  clock += 7 * 86400000; assert.equal((await list()).grants[0].state, 'expired'); assert.equal((await attempt({}, ++n)).ok, false)
  const revoke = async () => request(path, { op: 'revoke', taskId: task.id, entryId: entry.id, id: (await list()).grants[0].id })
  assert((await revoke()).revoked); assert((await request(path, body)).allowed)
  await client.call('update', { id: entry.id, origins: [] }); const updated = await client.call('update', { id: entry.id, origins: [INVENTORY.origin] })
  assert.equal((await list()).grants[0].state, 'review'); assert.equal((await attempt({}, ++n)).ok, false)
  assert((await revoke()).revoked); assert((await request(path, { ...body, updatedAt: updated.updatedAt })).allowed)
  runId = 'kb-task-job-1-revoked'; token = await ticket(runId); assert((await revoke()).revoked); assert.equal((await read()).status, 'held'); assert(stopped > 0); assert.equal(hits, 2)
  assert.equal((await list()).grants.length, 0)
  const events = (await request('activity')).activity
  for (const action of ['automation_allow', 'automation_revoke', 'automation_denied', 'use']) assert(events.some(e => e.action === action && e.task === task.id))
  assert(!JSON.stringify(events).includes(synthetic))
  const initial = await request('notices'); assert.equal(initial.kit.shownAt, null); assert.equal(initial.suggestions.length, 1)
  assert.equal((await request('notices', { op: 'confirm', confirm: true })).ok, false)
  await client.call('kit', {}); handle = start(); assert.equal((await request('notices')).kit.confirmedAt, null)
  assert.equal((await request('notices', { op: 'confirm', confirm: true })).kit.confirmedAt, clock)
  await request('notices', { op: 'dismiss', id: entry.id }); handle = start(); const final = await request('notices')
  assert.equal(final.suggestions.length, 0); assert.equal(final.kit.confirmedAt, clock)
  const file = join(dir, 'notices.json'); assert.equal(statSync(file).mode & 0o777, 0o600); assert(!/KBV1|synthetic/.test(readFileSync(file, 'utf8')))
  const sessionId = 'session-fixture', rpcId = 'kb-task-st-demo-fixture', agent = { id: sessionId, session: { id: sessionId } }
  const cron = { id: 'st-demo', name: 'Count', prompt: 'Count Paris servers', active: true, runsOn: 'local', workspaceHint: 'w1', schedule: { mode: 'cron', cron: '0 8 * * *' } }
  const proof = automationProof({ read: async () => [cron], workspaces: () => ['w1'], running: () => true, stop: () => { stopped++; return { ok: true } }, now: () => clock })
  mkdirSync(join(dir, 'storages')); writeFileSync(join(dir, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: { sessionIds: [sessionId] } } } }))
  const hooks = {}, cleanup = []
  const ctx = { get: k => k === 'approval' ? { effectivePolicy: () => 'ask' } : undefined,
    on: (name, fn) => { hooks[name] = fn; return () => {} }, effect: fn => cleanup.push(fn()) }
  const symbol = Symbol.for('kybernos.vaultAutomation')
  globalThis[symbol] = proof.api
  try {
    const mounted = mountTools(ctx, { hands, dir }, { home: dir, env: {}, log: () => {}, defineTool: null })
    const [trusted] = await proof.api.list()
    current = trusted
    assert((await request(path, { ...body, taskId: trusted.id, revision: trusted.revision, updatedAt: updated.updatedAt })).allowed)
    const claimed = () => hooks['agent/inbox/claimed']({ agent, turn: 1, message: { source: { rpcId } } })
    const { vault_http: http, vault_list: items } = mounted.vault.definitions
    const input = { entry: entry.id, url: inventoryURL, inject: { where: 'header', name: 'X-Auth-Token' } }
    const readFromHost = () => http.execute(input, { agent, name: 'vault_http', callId: 'a-call' })
    claimed(); assert.equal((await readFromHost()).status, 'held')
    proof.begin(cron, sessionId, rpcId, 'w1'); claimed()
    assert.equal((await items.execute({}, { agent })).entries.length, 1)
    assert.equal((await readFromHost()).count, 7)
    assert.equal(hits, 3)
    const g = (await list()).grants[0]; assert((await request(path, { op: 'revoke', id: g.id, entryId: entry.id, taskId: trusted.id })).revoked)
    const next = 'kb-task-st-demo-next'; proof.begin(cron, sessionId, next, 'w1'); hooks['agent/inbox/claimed']({ agent, turn: 2, message: { source: { rpcId: next } } })
    const stopsBefore = stopped; assert.equal((await readFromHost()).status, 'held'); assert.equal(stopped, stopsBefore + 1); assert.equal(hits, 3)
  } finally { delete globalThis[symbol]; for (const off of cleanup) if (typeof off === 'function') off() }
  console.log('OK: fixed read, one use, grant isolation, refusal, expiry, site changes, audit, recovery and suggestions; no outbound traffic')
} finally {
  globalThis.fetch = realFetch
  if (dir.startsWith(join(tmpdir(), 'vault-read-'))) rmSync(dir, { recursive: true, force: true })
}

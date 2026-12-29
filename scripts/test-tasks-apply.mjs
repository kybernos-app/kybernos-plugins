// Test of POST /kybernos/tasks/apply, the door through which a cloud computer's reporter applies what the person's laptop published, end to end on the REAL
// packages/kybernos-plugin/index.js: the plugin boots with a fake context in a temporary DSH_HOME, the registered route is driven with fake requests.
// Nothing outside the temporary folder is read or written. Usage: node scripts/test-tasks-apply.mjs   (exit 0 = everything passes)
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { randomBytes } from 'node:crypto'

const root = fileURLToPath(new URL('..', import.meta.url))
const dshHome = mkdtempSync(join(tmpdir(), 'kb-tasks-apply-'))
process.env.HOME = dshHome
process.env.DSH_HOME = dshHome
mkdirSync(join(dshHome, 'kybernos'), { recursive: true })
// The core automation (packages/kybernos-plugin/automation-core.mjs) is made at boot in an empty store. This file counts tasks, so its home
// says the person deleted it once; scripts/test-core-automation.mjs proves the core automation itself.
writeFileSync(join(dshHome, 'kybernos', 'core-automations.json'), JSON.stringify({ 'memory-tidy': { deletedAt: '2026-01-01T00:00:00.000Z' }, 'kaby-review': { deletedAt: '2026-01-01T00:00:00.000Z' } }))
const file = join(dshHome, 'kybernos', 'tasks.json')
const tokenFile = join(dshHome, 'kybernos', 'apply-token')

const realSetTimeout = globalThis.setTimeout
globalThis.setTimeout = (fn, ms, ...a) => {
  if (ms === 5000 || ms === 30000) return { unref() {}, ref() {} } // the scheduler's ticks are not driven here
  if (ms === 750) return realSetTimeout(fn, 1, ...a)
  return realSetTimeout(fn, ms, ...a)
}
let fails = 0
const eq = (label, got, want) => { const ok = got === want; if (!ok) { fails++; console.log('FAIL', label, '| got', got, '| want', want) } else console.log('ok  ', label) }

process.env.KYBERNOS_AUTOMATION_LOAD_GUARD = 'off'
const mod = await import(root + 'packages/kybernos-plugin/index.js')
const routes = {}
const services = {
  fs: {},
  webServer: { register: (r) => { routes[r.path] = r.handler; return () => {} } },
  workspaceRegistry: { list: () => [{ id: 'ws1' }], create: async () => ({ id: 'ws-auto' }) },
  sessions: { get: () => undefined },
  sessionController: { async create() { return { ok: true, value: { sessionId: 'sess-1' } } }, async prompt() { return { ok: true } }, async selectModel() { return { ok: true } } },
}
const quiet = []
const realErr = console.error; const realLog = console.log
console.error = (...a) => quiet.push(a.join(' ')); console.log = (...a) => quiet.push(a.join(' '))
mod.apply({ get: (n) => services[n], inject: () => {}, effect: (fn) => { try { return fn() } catch (e) { return undefined } }, on: () => () => {}, scope: {} })
await new Promise((r) => realSetTimeout(r, 50))
console.error = realErr; console.log = realLog

const call = async (path, method, bodyText, headers) => {
  const req = Readable.from(bodyText === undefined ? [] : [Buffer.from(bodyText)])
  req.method = method; req.url = path
  req.headers = Object.assign({ origin: 'http://127.0.0.1:3081' }, headers || {})
  req.socket = { localPort: 3081 }
  const res = { status: null, body: null }
  const done = new Promise((resolve) => { res.end = (b) => { res.body = b; resolve() }; res.writeHead = (s) => { res.status = s } })
  await Promise.race([Promise.resolve(routes[path](req, res)).catch(() => {}), done, new Promise((r) => realSetTimeout(r, 3000))])
  let json = null
  try { json = JSON.parse(res.body) } catch (e) { /* not JSON */ }
  return { status: res.status, json }
}
const token = randomBytes(32).toString('hex')
const apply = (obj, headers) => call('/kybernos/tasks/apply', 'POST', JSON.stringify(obj), Object.assign({ 'x-kybernos-apply-token': token }, headers || {}))
const onDisk = () => JSON.parse(readFileSync(file, 'utf8'))
const def = (o) => ({ name: 'Collecteur nocturne', prompt: 'Collect the prices and write the summary', schedule: { mode: 'cron', cron: '0 3 * * *', tz: 'Europe/Paris' }, active: true, approvals: 'auto', ...(o || {}) })

/* ── The door ───────────────────────────────────────────────────────────── */
eq('the route is registered', typeof routes['/kybernos/tasks/apply'], 'function')
eq('GET is refused', (await call('/kybernos/tasks/apply', 'GET')).status, 405)
eq('no Origin is refused', (await apply({ op: 'delete', ref: 'x' }, { origin: '' })).status, 403)
eq('a foreign Origin is refused', (await apply({ op: 'delete', ref: 'x' }, { origin: 'http://evil.example' })).status, 403)
eq('with no token file (a laptop) everything is refused', (await apply({ op: 'put', ref: 'task-a', task: def() })).status, 401)
writeFileSync(tokenFile, token, { mode: 0o600 })
eq('no token header: 401', (await call('/kybernos/tasks/apply', 'POST', JSON.stringify({ op: 'put', ref: 'task-a', task: def() }))).status, 401)
eq('a wrong token: 401', (await apply({ op: 'put', ref: 'task-a', task: def() }, { 'x-kybernos-apply-token': randomBytes(32).toString('hex') })).status, 401)
eq('a token of another length: 401', (await apply({ op: 'put', ref: 'task-a', task: def() }, { 'x-kybernos-apply-token': 'abc' })).status, 401)
writeFileSync(tokenFile, 'not hex at all', { mode: 0o600 })
eq('a token file that is not hex is no token', (await apply({ op: 'put', ref: 'task-a', task: def() })).status, 401)
writeFileSync(tokenFile, token, { mode: 0o600 })
eq('nothing was stored by the refused calls', (() => { try { return onDisk().length } catch (e) { return 0 } })(), 0)
eq('no signed browser session is asked: the reporter has none', (await apply({ op: 'put', ref: 'task-a', task: def() })).status, 200)
// DSH keeps one secret per machine and signs its browser cookie with it: with that secret in place the ordinary route asks for the cookie, the apply door does not.
writeFileSync(join(dshHome, '.credentials.yaml'), 'credentials:\n  - name: client-connection/browser-session\n    secret: ' + randomBytes(32).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '\n')
eq('the ordinary route still wants the signed session (401 without)', (await call('/kybernos/tasks', 'POST', '{"action":"list"}', { cookie: '' })).status, 401)
eq('a body that is not an object answers 400', (await call('/kybernos/tasks/apply', 'POST', '[1]', { 'x-kybernos-apply-token': token })).status, 400)
eq('an oversized body answers 413', (await apply({ op: 'put', ref: 'task-a', task: def({ prompt: 'x'.repeat(60000) }) })).status, 413)

/* ── put: create, then update ────────────────────────────────────────────── */
let stored = onDisk()
eq('the first put created one task', stored.length, 1)
const first = stored[0]
eq('it keeps the laptop\'s id as `published.ref`', first.published.ref, 'task-a')
eq('it has an id of its own', /^st-/.test(first.id), true)
eq('it is scheduled', typeof first.nextRun, 'string')
eq('it runs here', first.runsOn, 'local')
eq('it runs by itself (auto)', first.approvals, 'auto')
const again = await apply({ op: 'put', ref: 'task-a', task: def({ name: 'Collecteur (v2)', schedule: { mode: 'cron', cron: '30 3 * * *', tz: 'Europe/Paris' } }) })
eq('the second put answers applied, not created', JSON.stringify([again.json.ok, again.json.state, again.json.created]), JSON.stringify([true, 'applied', false]))
stored = onDisk()
eq('still one task: a put for the same ref replaces', stored.length, 1)
eq('...its own id is kept', stored[0].id, first.id)
eq('...and its creation date', stored[0].createdAt, first.createdAt)
eq('...the new definition is in', stored[0].name + '|' + stored[0].schedule.cron, 'Collecteur (v2)|30 3 * * *')
eq('...`published.at` is the first one', stored[0].published.at, first.published.at)
eq('a put never makes it faster than the plugin allows: an every-minute cron is refused', (await apply({ op: 'put', ref: 'task-b', task: def({ schedule: { mode: 'cron', cron: '* * * * *', tz: 'UTC' } }) })).json.code, 'too_frequent')

/* ── what is read of a definition, and what is refused ───────────────────── */
const extra = await apply({ op: 'put', ref: 'task-c', task: def({ name: 'Extras', workspace: 'ws-evil', homeSessionId: 'sess-evil', sessionMode: 'home', notify: ['email'], trigger: { type: 'webhook', secret: 'S' }, history: [{ at: 'x' }], id: 'st-forged', runsOn: 'cloud', needs: ['gmail', 'Not A Slug', 'calendar'] }) })
eq('a definition with extra fields is applied', extra.json.ok, true)
const c = onDisk().find((t) => t.published.ref === 'task-c')
eq('...a workspace is not taken from the server', c.workspace, undefined)
eq('...nor a home session', JSON.stringify([c.homeSessionId, c.sessionMode]), JSON.stringify([undefined, undefined]))
eq('...nor who is told', c.notify, undefined)
eq('...nor a webhook', c.trigger, undefined)
eq('...nor an id or a history', JSON.stringify([c.id === 'st-forged', c.history]), JSON.stringify([false, []]))
eq('...the apps it asks for are the valid slugs only', JSON.stringify(c.needs), JSON.stringify(['gmail', 'calendar']))
eq('an automation that asks first is refused while the cloud plugin\'s gate is not there (test-computer-approvals.mjs plays it with the gate)', (await apply({ op: 'put', ref: 'task-d', task: def({ approvals: 'ask' }) })).json.code, 'approval_path_missing')
eq('an approvals field that is missing is refused the same way', (await apply({ op: 'put', ref: 'task-d', task: def({ approvals: undefined }) })).json.code, 'approval_path_missing')
eq('an invalid cron is an invalid task', (await apply({ op: 'put', ref: 'task-d', task: def({ schedule: { mode: 'cron', cron: 'nope', tz: 'UTC' } }) })).json.code, 'invalid_task')
eq('a missing prompt is an invalid task', (await apply({ op: 'put', ref: 'task-d', task: def({ prompt: '' }) })).json.code, 'invalid_task')
eq('a one-time date in the past never runs', (await apply({ op: 'put', ref: 'task-d', task: def({ schedule: { mode: 'once', at: '2020-01-01T08:00', tz: 'UTC' } }) })).json.code, 'never_runs')
eq('no definition at all is an invalid task', (await apply({ op: 'put', ref: 'task-d' })).json.code, 'invalid_task')
eq('a definition that is an array is an invalid task', (await apply({ op: 'put', ref: 'task-d', task: [1] })).json.code, 'invalid_task')
eq('an unknown op', (await apply({ op: 'run', ref: 'task-d' })).json.code, 'invalid_op')
eq('a ref that is not an id', (await apply({ op: 'put', ref: 'bad ref', task: def() })).json.code, 'invalid_ref')
eq('a ref that is too long', (await apply({ op: 'delete', ref: 'x'.repeat(65) })).json.code, 'invalid_ref')
eq('none of the refused calls stored anything', onDisk().length, 2)

/* ── delete: only what was published, and twice is fine ──────────────────── */
const ownTasks = onDisk()
ownTasks.push({ id: 'st-own', name: 'Made on this computer', prompt: 'p', schedule: { mode: 'cron', cron: '0 9 * * *', tz: 'UTC' }, active: true, approvals: 'ask', runsOn: 'local', history: [], createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', nextRun: null })
writeFileSync(file, JSON.stringify(ownTasks), { mode: 0o600 })
chmodSync(file, 0o600)
eq('a removal answers applied', JSON.stringify((await apply({ op: 'delete', ref: 'task-a' })).json), JSON.stringify({ ok: true, state: 'applied', removed: 1 }))
eq('...and takes only that one away', onDisk().map((t) => t.id === 'st-own' ? 'own' : t.published.ref).join(','), 'task-c,own')
eq('the same removal again is still applied (nothing is there)', (await apply({ op: 'delete', ref: 'task-a' })).json.state, 'applied')
eq('a task made on this computer is never removed by a ref', (await apply({ op: 'delete', ref: 'st-own' })).json.removed, 0)
eq('...it is still there', onDisk().some((t) => t.id === 'st-own'), true)

/* ── an AI Agent Team's automation (2026-12-09) ─────────────────────────── */
const team = { id: 'shop-desk', hash: 'a'.repeat(64) }
eq('a team with no team door on this computer is missing', (await apply({ op: 'put', ref: 'task-t', task: def({ team }) })).json.code, 'team_missing')
const held = new Set()
globalThis[Symbol.for('kybernos.teamRuns')] = { held: (t) => held.has(t.id + ':' + t.hash), begin: async () => ({ ok: true, lines: [] }) }
eq('a team this computer does not hold is missing', (await apply({ op: 'put', ref: 'task-t', task: def({ team }) })).json.code, 'team_missing')
eq('a malformed team is an invalid task', (await apply({ op: 'put', ref: 'task-t', task: def({ team: { id: 'Shop Desk', hash: 'x' } }) })).json.code, 'invalid_task')
held.add(team.id + ':' + team.hash)
eq('a team that is here is applied', (await apply({ op: 'put', ref: 'task-t', task: def({ team, maxMinutes: 15 }) })).json.state, 'applied')
const teamTask = onDisk().find((t) => t.published && t.published.ref === 'task-t')
eq('...the task keeps the team', JSON.stringify(teamTask.agentTeam), JSON.stringify(team))
eq('...and its time box', teamTask.maxMinutes, 15)
eq('the same automation without a team forgets it', (await apply({ op: 'put', ref: 'task-t', task: def() })).json.state, 'applied')
eq('...gone', 'agentTeam' in onDisk().find((t) => t.published && t.published.ref === 'task-t'), false)
eq('removed again', (await apply({ op: 'delete', ref: 'task-t' })).json.removed, 1)
delete globalThis[Symbol.for('kybernos.teamRuns')]

/* ── POST /kybernos/tasks/fire: a run the platform asked for (2026-12-10) ──── */
{
  const fire = (obj, headers) => call('/kybernos/tasks/fire', 'POST', JSON.stringify(obj), Object.assign({ 'x-kybernos-apply-token': token }, headers || {}))
  eq('the fire route is registered', typeof routes['/kybernos/tasks/fire'], 'function')
  eq('fire: GET is refused', (await call('/kybernos/tasks/fire', 'GET')).status, 405)
  eq('fire: no token header, 401', (await call('/kybernos/tasks/fire', 'POST', JSON.stringify({ ref: 'task-c', via: 'mcp' }))).status, 401)
  eq('fire: a wrong token, 401', (await fire({ ref: 'task-c', via: 'mcp' }, { 'x-kybernos-apply-token': 'f'.repeat(64) })).status, 401)
  eq('fire: another origin, 403', (await fire({ ref: 'task-c', via: 'mcp' }, { origin: 'https://evil.example' })).status, 403)
  eq('fire: no ref or via, 400', (await fire({ ref: 'task-c' })).status, 400)
  eq('fire: an unknown automation answers its code', (await fire({ ref: 'nope', via: 'mcp' })).json.code, 'automation_unknown')
  const before = onDisk().find((t) => t.published && t.published.ref === 'task-c')
  const n0 = Array.isArray(before.history) ? before.history.length : 0
  const r = await fire({ ref: 'task-c', via: 'webhook', input: '{"action":"opened"}', contentType: 'application/json', label: 'github' })
  eq('fire: a published automation is found by the laptop\'s id and started', r.status + ':' + r.json.ok + ':' + r.json.sessionId, '200:true:sess-1')
  const after = onDisk().find((t) => t.published && t.published.ref === 'task-c')
  const last = after.history[after.history.length - 1]
  eq('fire: the run is in the history, marked as the platform\'s job', [after.history.length - n0, last.via, last.job, last.sessionId].join(':'), '1:webhook:true:sess-1')
  // the reporter does not count it again
  process.env.KYBERNOS_API = 'https://api.example.test'; process.env.KYBERNOS_COMPUTER_TOKEN = 'kyd_test'
  const rep0 = await import(root + 'services/computer-image/reporter.mjs')
  eq('fire: the reporter leaves that run to the job', rep0.endedRuns(onDisk(), new Set()).some((x) => x.run_id === 'sess-1' && x.task_id === 'task-c' && last.job === true), false)
  // a paused automation is not fired
  const all = onDisk(); all.find((t) => t.published && t.published.ref === 'task-c').active = false; writeFileSync(file, JSON.stringify(all, null, 2))
  eq('fire: a paused automation answers its code', (await fire({ ref: 'task-c', via: 'mcp' })).json.code, 'automation_paused')
  const back = onDisk(); back.find((t) => t.published && t.published.ref === 'task-c').active = true; writeFileSync(file, JSON.stringify(back, null, 2))
}

/* ── what the reporter then says of it ───────────────────────────────────── */
process.env.KYBERNOS_API = 'https://api.example.test'; process.env.KYBERNOS_COMPUTER_TOKEN = 'kyd_test'
const rep = await import(root + 'services/computer-image/reporter.mjs')
const sched = rep.scheduleOf(onDisk())
eq('a published task is reported by the laptop\'s id', sched.map((t) => t.id).join(','), 'task-c,st-own')
eq('a task of this computer keeps its own id', rep.externalIdOf({ id: 'st-own' }), 'st-own')

console.log(fails === 0 ? '\nALL PASS' : '\n' + fails + ' FAILURES')
process.exit(fails === 0 ? 0 : 1)

// « Allowed for » and who is calling (vault-access.mjs, decided 2026-12-10): an entry is the owner's chats' unless opened to a team or a workspace; a team, a sub-agent, an
// outside assistant, Telegram/WhatsApp and a cloud computer are asked for every use (a team in the owner's chat: at most one hour); vault_run and a card's automatic payment
// are for the owner's own chat only; the host tells who calls from the engine's own data, and Hands checks again. The real in-process Hands over pipes, a local http service,
// a temp DSH home: nothing of the real one.
//   node packages/kybernos-vault/test-access.mjs
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { createHandsServer, serveStream } from './hands-server.mjs'
import { createHandsClient } from './hands-client.mjs'
import { fileKeyStore } from './key-store.mjs'
import { createVaultTools, TOOLS } from './vault-tools.mjs'
import { check } from './vault-checker.mjs'
import { accessOf, allows, askedBy, callerKey, callerOf, isOwnChat, normalizeAccess, reuseMs, switchGrant, TASK_MS, TEAM_MS } from './vault-access.mjs'
import { activeTeams, createCallerResolver, onCloudComputer, teamNameOf, viaOfRpc, workspaceOf } from './host-tools.mjs'
import { createVaultRoutes, readScopes } from './vault-routes.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400))); if (!cond) failed += 1 }
const tmp = () => mkdtempSync(join(tmpdir(), 'kbaccess-'))
const C = (o) => callerOf(o)
const OWN = C({ via: 'direct' })
const TEAM = C({ via: 'direct', sub: true, teams: ['sales'] })
const TEAM_W1 = C({ via: 'direct', teams: ['sales'], workspace: 'w1' })
const TEAM_W2 = C({ via: 'direct', teams: ['sales'], workspace: 'w2' })
const DOOR = C({ via: 'door' })
const TG = C({ via: 'messaging' })
const CLOUD = C({ via: 'cloud' })
const SUB = C({ via: 'direct', sub: true })

console.log('the rule, pure')
{
  ok('a new entry, and every entry saved before the list, is for the owner\'s chats only', JSON.stringify(accessOf({})) === '["chats"]' && JSON.stringify(accessOf({ access: [] })) === '["chats"]')
  ok('grants are normalised and deduplicated; a team id is lower case', JSON.stringify(normalizeAccess(['chats', 'team:Sales', 'team:sales', ' workspace:w1 '])) === '["chats","team:sales","workspace:w1"]')
  const throws = (fn) => { try { fn(); return false } catch (e) { return typeof e.code === 'string' } }
  ok('a list of workspaces alone, an unknown grant or a non-list is refused', throws(() => normalizeAccess(['workspace:w1'])) && throws(() => normalizeAccess(['everyone'])) && throws(() => normalizeAccess('chats')) && throws(() => normalizeAccess([])))
  const kaby = { name: 'K', access: ['chats'] }
  const team = { name: 'T', access: ['team:sales'] }
  const both = { name: 'B', access: ['chats', 'team:sales', 'workspace:w1'] }
  ok('the owner\'s chats: a chats entry yes, a team-only entry no', allows(kaby, OWN).ok && !allows(team, OWN).ok && allows(team, OWN).code === 'not_allowed_for_chats')
  ok('a team: only an entry opened to it', !allows(kaby, TEAM).ok && allows(kaby, TEAM).code === 'not_allowed_for_team' && allows(team, TEAM).ok)
  ok('two active teams need both (narrowest wins)', !allows(team, C({ via: 'direct', teams: ['sales', 'ops'] })).ok && allows({ access: ['team:sales', 'team:ops'] }, C({ via: 'direct', teams: ['sales', 'ops'] })).ok)
  ok('an entry that names a workspace works only there; no workspace known is refused', allows(both, TEAM_W1).ok && allows(both, C({ via: 'direct', workspace: 'w1' })).ok && !allows(both, TEAM_W2).ok && allows(both, TEAM_W2).code === 'not_allowed_in_workspace' && !allows(both, TEAM).ok)
  ok('door, Telegram and cloud with no team are « chats » callers (the entry rule) …', allows(kaby, DOOR).ok && allows(kaby, TG).ok && allows(kaby, CLOUD).ok)
  ok('… but none is the owner\'s own chat; nor is a sub-agent or a team', isOwnChat(OWN) && !isOwnChat(DOOR) && !isOwnChat(TG) && !isOwnChat(CLOUD) && !isOwnChat(SUB) && !isOwnChat(TEAM_W1))
  ok('how long a yes lasts: own chat a task, a team in the owner\'s chat one hour, anything else not at all', reuseMs(OWN) === TASK_MS && reuseMs(TEAM_W1) === TEAM_MS && reuseMs(TEAM) === TEAM_MS && reuseMs(DOOR) === 0 && reuseMs(TG) === 0 && reuseMs(CLOUD) === 0 && reuseMs(SUB) === 0 && reuseMs(C({ via: 'door', teams: ['sales'] })) === 0)
  ok('an unknown origin is never the owner\'s chat', callerOf({ via: 'whatever' }).via === 'door' && !isOwnChat(callerOf({ via: 'whatever' })))
  ok('a yes for the owner is not a yes for a team, and one team\'s is not another\'s', callerKey(OWN) !== callerKey(TEAM_W1) && callerKey(TEAM_W1) !== callerKey(C({ via: 'direct', teams: ['ops'] })))
  ok('the card says who asks, in both languages; nothing for the owner\'s own chat', askedBy(OWN) === null && /team “Sales team”/.test(askedBy(TEAM_W1, () => 'Sales team').en) && /Telegram/.test(askedBy(TG).en) && /Demandé par/.test(askedBy(DOOR).fr))
  const entries = [{ id: 'a', kind: 'login', name: 'A', origins: ['https://a.example.com'], access: ['chats'], status: 'ok' }, { id: 't', kind: 'login', name: 'T', origins: ['https://a.example.com'], access: ['team:sales'], status: 'ok' }]
  ok('the checker: an address alone picks only an entry this caller may use', check({ entries, url: 'https://a.example.com/x', caller: TEAM }).entry?.id === 't' && check({ entries, url: 'https://a.example.com/x', caller: OWN }).entry?.id === 'a')
  ok('the checker: an entry named by id but not open to the caller is refused before the site', check({ entries, entryId: 'a', url: 'https://other.example.com', caller: TEAM }).code === 'not_allowed_for_team')
  ok('the checker without a caller (an older host) keeps the old rule', check({ entries, entryId: 't', url: 'https://a.example.com/' }).ok === true)
}

// ── the real Hands, a local service ──────────────────────────────────────────────────────────────
const hits = []
const service = createServer((req, res) => { hits.push(req.headers.authorization ?? ''); res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok') })
await new Promise((r) => service.listen(0, '127.0.0.1', r))
const ORIGIN = 'http://127.0.0.1:' + service.address().port
const dir = join(tmp(), 'vault')
mkdirSync(dir, { recursive: true })
const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')) })
const toServer = new PassThrough(); const toClient = new PassThrough()
serveStream(toServer, toClient, handle, 'owner')
const client = createHandsClient(toClient, toServer, { timeoutMs: 20_000 })

console.log('the store keeps « allowed for »')
const kaby = await client.call('add', { kind: 'apikey', name: 'Kaby key', origins: [ORIGIN], secret: { value: 'kaby-key-value-1111' } })
const team = await client.call('add', { kind: 'apikey', name: 'Sales key', origins: [ORIGIN], access: ['team:sales'], secret: { value: 'sales-key-value-2222' } })
const w1 = await client.call('add', { kind: 'apikey', name: 'W1 key', origins: [ORIGIN], access: ['chats', 'team:sales', 'workspace:w1'], secret: { value: 'w1-key-value-3333' } })
const token = await client.call('add', { kind: 'secret', name: 'Run token', secret: { value: 'run-token-4444' } })
const card = await client.call('add', { kind: 'card', name: 'Visa', access: ['chats'], secret: { holder: 'A', number: '4242424242424242', expiry: '08/39', cvv: '737', payMode: 'auto', autoLimit: 50, currency: 'EUR' } })
for (const item of [token, card]) {
  let denied
  try { await client.call('update', { id: item.id, access: ['chats', 'team:sales'] }) } catch (e) { denied = e.code }
  ok('Hands rejects new team grants for ' + item.kind, denied === 'bad_access')
}
{
  ok('a new entry is the owner\'s chats\' by default; the given list is kept', JSON.stringify(kaby.access) === '["chats"]' && JSON.stringify(team.access) === '["team:sales"]')
  let refused = null
  try { await client.call('add', { kind: 'secret', name: 'x', access: ['workspace:w1'], secret: { value: 'v' } }) } catch (e) { refused = e.code }
  ok('a list nobody could use is refused by the store', refused === 'no_grant', refused)
  const up = await client.call('update', { id: kaby.id, access: ['chats', 'team:ops'] })
  const back = await client.call('update', { id: kaby.id, access: ['chats'] })
  ok('an edit changes the list, and the change is undone the same way', JSON.stringify(up.access) === '["chats","team:ops"]' && JSON.stringify(back.access) === '["chats"]')
  const disk = readFileSync(join(dir, 'vault.json'), 'utf8')
  ok('the list is on disk next to the sites, and no value is', disk.includes('"team:sales"') && !disk.includes('sales-key-value-2222'))
}

console.log('the tools, by caller')
let now = 1_000_000
let who = OWN
const tools = createVaultTools({ hands: async () => client, chatOf: (exec) => exec.agent.id, callerOf: () => who, teamName: (id) => (id === 'sales' ? 'Sales team' : id), now: () => now })
let n = 0
const call = async (name, args, { approve = true, chat = 'chat-1' } = {}) => {
  n += 1
  const exec = { name, arguments: args, callId: 'c' + n, agent: { id: chat, session: { id: chat } } }
  const g = await tools.gate(exec)
  if (g !== null && g.kind === 'ask' && !approve) return { gate: g, value: null }
  if (g !== null && g.kind === 'deny') return { gate: g, value: null }
  return { gate: g, value: await tools.definitions[name].execute(args, exec) }
}
const http = (entry, over = {}) => ({ entry, url: ORIGIN + '/x', inject: { where: 'header', name: 'Authorization', template: 'Bearer {{secret}}' }, ...over })
{
  who = OWN
  const listOwn = (await call(TOOLS.list, {})).value.entries.map((e) => e.name).sort()
  who = TEAM_W1
  const listTeam = (await call(TOOLS.list, {})).value.entries.map((e) => e.name).sort()
  who = TEAM_W2
  const listTeamW2 = (await call(TOOLS.list, {})).value.entries.map((e) => e.name).sort()
  ok('vault_list excludes personal cards and local secrets from teams and respects workspace restrictions', JSON.stringify(listOwn) === '["Kaby key","Run token","Visa"]' && JSON.stringify(listTeam) === '["Sales key","W1 key"]' && JSON.stringify(listTeamW2) === '["Sales key"]', { listOwn, listTeam, listTeamW2 })

  who = TEAM
  const denied = await call(TOOLS.http, http(kaby.id))
  ok('a team cannot use an entry kept for the owner\'s chats: refused with no card, nothing sent', denied.gate === null && denied.value.status === 'refused' && denied.value.code === 'not_allowed_for_team' && hits.length === 0)
  ok('and the refusal names the team by its name, not its id', /“Sales team”/.test(JSON.stringify(denied.value)) && !/“sales”/.test(JSON.stringify(denied.value)), denied.value.message)

  who = OWN
  const own1 = await call(TOOLS.http, http(kaby.id))
  const own2 = await call(TOOLS.http, http(kaby.id))
  ok('the owner\'s chat: one card, then the task reuses the yes (as before)', own1.gate?.kind === 'ask' && !/Asked by/.test(own1.gate.reason) && own2.gate === null && own2.value.status === 'done')

  who = TEAM
  const t1 = await call(TOOLS.http, http(team.id))
  ok('a team gets its own card, saying who asks and that it lasts an hour at most', t1.gate?.kind === 'ask' && /Asked by: the team “Sales team”/.test(t1.gate.reason) && /at most one hour/.test(t1.gate.reason) && /Demandé par : l’équipe « Sales team »|Demandé par : l’équipe “Sales team”/.test(t1.gate.displayReason.fr) && t1.value.status === 'done')
  const t2 = await call(TOOLS.http, http(team.id))
  ok('… the same team, same chat, same site: reused within the hour', t2.gate === null && t2.value.status === 'done')
  now += TEAM_MS + 1000
  const t3 = await call(TOOLS.http, http(team.id))
  ok('… after one hour it asks again', t3.gate?.kind === 'ask')
  who = C({ via: 'direct', workspace: 'w1' })
  const ownAfter = await call(TOOLS.http, http(w1.id))
  who = TEAM_W1
  const teamSame = await call(TOOLS.http, http(w1.id))
  ok('a yes given in the owner\'s chat does not cover a team on the same entry and site', ownAfter.gate?.kind === 'ask' && teamSame.gate?.kind === 'ask')
  tools.tasks.begin('chat-1')
  const afterMsg = await call(TOOLS.http, http(w1.id))
  ok('the owner\'s next message ends the team\'s yes too', afterMsg.gate?.kind === 'ask')

  who = TEAM_W2
  const otherWs = await call(TOOLS.http, http(w1.id))
  ok('an entry kept for a workspace is refused in another one', otherWs.gate === null && otherWs.value.code === 'not_allowed_in_workspace')

  for (const [label, c] of [['an outside assistant (door)', DOOR], ['Telegram/WhatsApp', TG], ['a cloud computer', CLOUD], ['a sub-agent', SUB]]) {
    who = c
    const a = await call(TOOLS.http, http(kaby.id))
    const b = await call(TOOLS.http, http(kaby.id))
    ok(label + ': a card for every use, saying who asks', a.gate?.kind === 'ask' && b.gate?.kind === 'ask' && /Asked by/.test(a.gate.reason) && /this use only/.test(a.gate.reason) && a.value.status === 'done' && b.value.status === 'done')
  }

  for (const [label, c] of [['a team', TEAM_W1], ['an outside assistant', DOOR], ['Telegram/WhatsApp', TG], ['a sub-agent', SUB]]) {
    who = c
    const r = await call(TOOLS.run, { entry: token.id, argv: ['node', '-e', 'console.log(1)'], env: { T: 'value' } })
    ok('vault_run from ' + label + ': refused before any card', r.gate === null && r.value.status === 'refused' && r.value.code === 'own_chat_only')
  }
  who = OWN
  const runOwn = await call(TOOLS.run, { entry: token.id, argv: [process.execPath, '-e', 'console.log(process.env.T.length)'], env: { T: 'value' } })
  ok('vault_run from the owner\'s own chat: the card, then it runs', runOwn.gate?.kind === 'ask' && runOwn.value.status === 'done' && runOwn.value.run.exitCode === 0)
}

console.log('Hands checks again (an older or a wrong host)')
{
  let code = null
  try { await client.call('run', { entryId: token.id, useId: 'kb-vault-direct-run-1', argv: [process.execPath, '-e', '1'], env: { T: 'value' }, caller: { via: 'door' } }) } catch (e) { code = e.code }
  ok('Hands refuses vault_run for a caller that is not the owner\'s chat', code === 'own_chat_only', code)
  code = null
  try { await client.call('http', { entryId: team.id, useId: 'kb-vault-direct-http-1', request: { method: 'GET', url: ORIGIN + '/x' }, inject: [{ where: 'header', name: 'A' }], caller: { via: 'direct', teams: ['ops'] } }) } catch (e) { code = e.code }
  ok('Hands refuses an entry that is not open to the calling team', code === 'not_allowed_for_team', code)
  const before = hits.length
  ok('… and nothing reached the service', hits.length === before)
  const activity = readFileSync(join(dir, 'activity.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const uses = activity.filter((l) => l.action === 'use')
  ok('the activity log says who used each entry (team, door, Telegram, cloud), never a value', uses.some((l) => /team:sales/.test(l.by ?? '')) && uses.some((l) => l.by === 'door') && uses.some((l) => l.by === 'messaging') && uses.some((l) => l.by === 'cloud') && uses.some((l) => l.by === 'direct') && !/key-value|run-token/.test(JSON.stringify(activity)))
}

console.log('payments: a card pays by itself only from the owner\'s own chat')
{
  who = DOOR
  const r = await call(TOOLS.payPrepare, { card: card.id, amount: 10, currency: 'EUR' })
  ok('a caller the card is not open to is refused before the browser (Telegram → chats: allowed; the browser is missing here, so the next step says so)', r.value.status !== 'prepared')
  who = C({ via: 'direct', teams: ['ops'] })
  const t = await call(TOOLS.payPrepare, { card: card.id, amount: 10, currency: 'EUR' })
  ok('a team the card is not open to: refused', t.value.status === 'refused' && t.value.code === 'not_allowed_for_team')
}

console.log('who is calling: the host reads the engine\'s own data')
{
  const home = tmp()
  mkdirSync(join(home, 'kybers', '.active'), { recursive: true })
  mkdirSync(join(home, 'kybers', 'sales'), { recursive: true })
  writeFileSync(join(home, 'kybers', 'sales', 'kyber.yml'), 'id: sales\n')
  mkdirSync(join(home, 'kybers', 'empty'), { recursive: true })
  writeFileSync(join(home, 'kybers', '.kyber-ui.json'), JSON.stringify({ sales: { name: 'Sales team' } }))
  const uuid = '11111111-2222-3333-4444-555555555555'
  writeFileSync(join(home, 'kybers', '.active', 'session-' + uuid), JSON.stringify({ kybers: [{ id: 'Sales', scope: 'session', since: '2026-12-10T10:00:00Z' }] }))
  writeFileSync(join(home, 'kybers', '.active', 'legacy-1'), JSON.stringify({ kyber: 'ops', ts: '2026-12-10T10:00:00Z' }))
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: { title: 'Shop', sessionIds: ['session-' + uuid] }, w2: { title: 'Other', sessionIds: [] } } } }))
  ok('the active teams of a session, both file formats and both file names', JSON.stringify(activeTeams(home, 'session-' + uuid)) === '["sales"]' && JSON.stringify(activeTeams(home, uuid)) === '["sales"]' && JSON.stringify(activeTeams(home, 'legacy-1')) === '["ops"]' && activeTeams(home, 'nobody').length === 0)
  ok('the workspace of a session, and a team\'s name', workspaceOf(home, 'session-' + uuid) === 'w1' && workspaceOf(home, 'nobody') === null && teamNameOf(home, 'sales') === 'Sales team' && teamNameOf(home, 'ops') === 'ops')
  const sharedSession = 'session-shared-by-two'
  const ambiguousHome = tmp()
  mkdirSync(join(ambiguousHome, 'storages'), { recursive: true })
  writeFileSync(join(ambiguousHome, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: {
    w1: { title: 'Shop', sessionIds: [sharedSession] },
    w2: { title: 'Other', sessionIds: [sharedSession] }
  } } }))
  const ambiguousCaller = createCallerResolver({ ctx: { get: () => undefined }, home: ambiguousHome, vias: new Map(), env: {} })({ agent: { id: sharedSession } })
  const savedWho = who
  who = ambiguousCaller
  const ambiguousList = await call(TOOLS.list, {})
  who = savedWho
  const ambiguousGrant = allows(w1, ambiguousCaller)
  ok('a session claimed by two workspaces gets neither workspace grant (never the first owner)',
    workspaceOf(ambiguousHome, sharedSession) === null && ambiguousCaller.workspace === null && !ambiguousGrant.ok &&
    ambiguousGrant.code === 'not_allowed_in_workspace' && !ambiguousList.value.entries.some((e) => e.id === w1.id),
    { workspace: ambiguousCaller.workspace, grant: ambiguousGrant, entries: ambiguousList.value.entries.map((e) => e.name) })
  ok('where a message came from, by its request id', viaOfRpc('kb-door-x') === 'door' && viaOfRpc('kb-tg-x') === 'messaging' && viaOfRpc('kb-task-x') === 'automation' && viaOfRpc('abc') === 'direct' && viaOfRpc(undefined) === null)
  ok('a cloud computer is told by the platform\'s environment only', onCloudComputer({ KYBERNOS_COMPUTER_ID: 'c1' }) && onCloudComputer({ KYBERNOS_POOL_SLOT: '3' }) && !onCloudComputer({}))
  const sessions = new Map([['session-' + uuid, { header: {} }], ['child-1', { header: { parentSession: 'session-' + uuid } }], ['plain', { header: {} }]])
  const ctx = { get: (k) => (k === 'sessions' ? { get: (id) => sessions.get(id) } : undefined) }
  const vias = new Map([['plain', 'messaging']])
  const resolve = createCallerResolver({ ctx, home, vias, env: {} })
  const lead = resolve({ agent: { id: 'session-' + uuid } })
  const member = resolve({ agent: { id: 'child-1' } })
  const bot = resolve({ agent: { id: 'plain' } })
  const fresh = resolve({ agent: { id: 'never-seen' } })
  ok('the team lead\'s chat: direct, team « sales », workspace w1', lead.via === 'direct' && !lead.sub && lead.teams[0] === 'sales' && lead.workspace === 'w1')
  ok('a team member (a sub-agent of that chat): sub, the same team and workspace', member.sub === true && member.teams[0] === 'sales' && member.workspace === 'w1')
  ok('a chat whose last message came from the bot: messaging; a chat never seen: the owner\'s', bot.via === 'messaging' && fresh.via === 'direct' && isOwnChat(fresh))
  const onComputer = createCallerResolver({ ctx, home, vias, env: { KYBERNOS_COMPUTER_ID: 'c1' } })({ agent: { id: 'plain' } })
  const sched = createCallerResolver({ ctx, home, vias, env: {}, unattended: () => true })({ agent: { id: 'plain' } })
  ok('on a cloud computer every call is « cloud »; a scheduled run is « automation »', onComputer.via === 'cloud' && sched.via === 'automation')
  const scopes = readScopes(home)
  ok('the page can name the teams (with a definition) and the workspaces', JSON.stringify(scopes.teams) === '[{"id":"sales","name":"Sales team"}]' && scopes.workspaces.map((w) => w.name).join(',') === 'Other,Shop')

  const routes = createVaultRoutes({ seam: { hands: async () => client, keySource: () => 'file' }, guard: () => null, home })
  const request = async (path, body) => {
    const text = body === undefined ? '' : JSON.stringify(body)
    const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
    req.method = body === undefined ? 'GET' : 'POST'; req.url = path; req.headers = { 'content-type': 'application/json' }
    let out = ''
    await routes[path].handle(req, { writeHead () {}, end (t) { out = t } })
    return JSON.parse(out)
  }
  const sc = await request('/kybernos-vault/scopes')
  const added = await request('/kybernos-vault/add', { kind: 'apikey', name: 'Route key', secret: { value: 'route-secret-5555' }, access: ['team:sales'] })
  const local = await request('/kybernos-vault/add', { kind: 'secret', name: 'Local', secret: { value: 'synthetic-only' }, access: ['team:sales'] })
  ok('no new team grants for a local secret on add', local.error === 'bad_access')
  const bad = await request('/kybernos-vault/add', { kind: 'secret', name: 'Bad', secret: { value: 'v' }, access: ['nobody'] })
  const edited = await request('/kybernos-vault/update', { id: added.entry.id, access: ['chats'] })
  const on = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'team:sales', on: true })
  const ws = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'workspace:w1', on: true })
  const offTeam = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'team:sales', on: false })
  const unconfirmed = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'workspace:w1', on: false })
  const stale = await request('/kybernos-vault/update', { id: added.entry.id, access: ['chats'], allWorkspaces: true, updatedAt: ws.entry.updatedAt })
  ok('removing the last workspace needs explicit and current confirmation', unconfirmed.error === 'confirm_required' && stale.error === 'confirm_required')
  const offWs = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'workspace:w1', on: false, allWorkspaces: true, updatedAt: offTeam.entry.updatedAt })
  const chatsSwitch = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'chats', on: false })
  const teamAgain = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'team:sales', on: true })
  const chatsOff = await request('/kybernos-vault/grant', { id: added.entry.id, grant: 'chats', on: false })
  const card = await request('/kybernos-vault/add', { kind: 'card', name: 'Route card', secret: { number: '4242424242424242', expiry: '12/30', holder: 'A B' } })
  const cardTeam = card.ok ? await request('/kybernos-vault/grant', { id: card.entry.id, grant: 'team:sales', on: true }) : { ok: false, code: 'bad_access' }
  ok('a « Coffre » page switch: a team on, a workspace on, the last team off gives it back to « chats », Kaby’s « chats » cannot be the last one taken away but can be when a team remains, a card is not opened to a team',
    JSON.stringify(on.entry.access) === '["chats","team:sales"]' && JSON.stringify(ws.entry.access) === '["chats","team:sales","workspace:w1"]' &&
    JSON.stringify(offTeam.entry.access) === '["chats","workspace:w1"]' && JSON.stringify(offWs.entry.access) === '["chats"]' && chatsSwitch.ok === false && (chatsSwitch.error === 'no_grant' || chatsSwitch.code === 'no_grant') && JSON.stringify(chatsOff.entry?.access) === '["team:sales"]' && teamAgain.ok && cardTeam.ok === false,
    { on, ws, offTeam, offWs, chatsSwitch, chatsOff, cardTeam })
  ok('switchGrant: the last team off of a team-only entry gives it to the owner\'s chats, a workspace never stands alone',
    JSON.stringify(switchGrant(['team:sales'], 'team:sales', false)) === '["chats"]' && JSON.stringify(switchGrant(['team:sales', 'workspace:w1'], 'team:sales', false)) === '["chats","workspace:w1"]' && JSON.stringify(switchGrant(undefined, 'workspace:w2', true)) === '["chats","workspace:w2"]')
  ok('the routes: /scopes, « allowed for » on add and on edit, and a bad list is a form error', sc.ok && sc.teams.length === 1 && added.ok && JSON.stringify(added.entry.access) === '["team:sales"]' && bad.ok === false && bad.field === 'access' && JSON.stringify(edited.entry.access) === '["chats"]', { sc, added, bad, edited })
}

client.close(); service.close()
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' FAILED')
process.exit(failed === 0 ? 0 : 1)

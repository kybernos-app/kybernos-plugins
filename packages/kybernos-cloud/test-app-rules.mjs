// What the person lets their agents do with each app (app-rules.mjs): the access and the modes hold on the real gate, an agent cannot move them, and what has no rule is as before.
//
//   node packages/kybernos-cloud/test-app-rules.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { jsonFile } from './agent-limits-host.mjs'
import { actionsOf, createAppGate, createAppRules, usesOf } from './app-rules.mjs'

const dir = mkdtempSync(join(tmpdir(), 'kb-app-rules-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
let n = 0
const names = { app: (s) => (s.toLowerCase().startsWith('google_ads_') ? 'google_ads' : s.toLowerCase().split('_')[0]), api: (t) => (t === 'api_velo_parts_postOrders' ? { name: 'velo-parts', id: 'postOrders', write: true } : null) }
const world = ({ policy = 'never', answer = 'allowed', asksItself = false } = {}) => {
  const at = join(dir, String(++n)); const clock = { now: Date.UTC(2026, 11, 28, 12) }; const asked = []
  const rules = createAppRules({ files: { rules: jsonFile(() => join(at, 'app-rules.json')), calls: jsonFile(() => join(at, 'app-calls.json')) }, now: () => clock.now })
  const host = createAppGate({ rules, names: () => names, safe: (t) => t === 'mcp__files__stat', agentsOf: (id) => (id === 'chat' ? [] : id.split('+')), nameOf: (id) => id.toUpperCase(), titleOf: (k) => k, shown: (e) => e.name, policy: () => policy, asksItself: async () => asksItself,
    ask: async (q) => { asked.push(q); return typeof answer === 'function' ? answer(q) : answer } })
  return { at, clock, rules, host, asked, call: (id, name, args = {}, next = async () => 'ran') => host.gate({ agent: { id }, name, arguments: args }, next) }
}
const denied = (r) => r?.kind === 'deny'
const mail = (slug = 'GMAIL_SEND_EMAIL') => ['connections_execute', { tool_slug: slug }]

test('a pinned agent needs its explicit account, even in a team or a batch', async () => {
  const { rules, call, asked, at } = world()
  const account = '0b1c2d3e-aaaa-4bbb-8ccc-1234567890ab'
  const other = account.replace('aaaa', 'bbbb')
  const pin = { key: 'app:gmail', agent: 'sales', account }
  const run = (id, connection_id) => call(id, 'connections_execute', { tool_slug: 'GMAIL_LIST_MESSAGES', connection_id })
  assert.equal(rules.set(pin).ok, true)
  assert.equal(rules.set({ ...pin, account: 'bad' }).ok, false)
  assert.equal(await run('sales', account.toUpperCase()), 'ran')
  assert.equal(await run('other', other), 'ran')
  assert.ok(denied(await run('sales', undefined)))
  assert.ok(denied(await run('sales+other', other)))
  assert.ok(denied(await call('sales', 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'GMAIL_LIST_MESSAGES', connection_id: account }] })))
  assert.ok(denied(await call('sales', 'mcp__composio__COMPOSIO_REMOTE_BASH_TOOL')))
  assert.equal(asked.length, 0)
  rules.set({ key: pin.key, who: 'pick', pick: [] })
  assert.ok(denied(await run('sales', account)))
  rules.set({ ...pin, account: null, who: 'all' })
  assert.equal(await run('sales'), 'ran')
  writeFileSync(join(at, 'app-rules.json'), JSON.stringify({ apps: { [pin.key]: { accounts: { sales: '' } } } }))
  assert.ok(denied(await run('sales', other)))
})

test('personal account ids are case sensitive and every action in a batch must match', async () => {
  const { rules, call } = world()
  const batch = (...ids) => call('chat', 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', { tools: ids.map(connected_account_id => ({ tool_slug: 'GMAIL_LIST_MESSAGES', connected_account_id })) })
  assert.equal(rules.set({ key: 'app:gmail', agent: 'kaby', account: 'ca_Office' }).ok, true)
  assert.equal(await batch('ca_Office'), 'ran')
  assert.ok(denied(await batch('ca_Office', 'ca_office')))
  assert.ok(denied(await batch(undefined)))
  assert.ok(denied(await call('chat', 'mcp__composio__GMAIL_LIST_MESSAGES')))
  assert.ok(denied(await call('chat', 'connections_execute', { tool_slug: 'GMAIL_LIST_MESSAGES', connection_id: 'ca_Office' })))
})

test('turn approval does not follow a change of account', async () => {
  const { rules, call, asked } = world({ answer: 'allowed_turn' })
  rules.set({ key: 'app:gmail', writes: 'ask' })
  for (const suffix of ['aaaa', 'aaaa', 'bbbb']) await call('chat', 'connections_execute', { tool_slug: 'GMAIL_SEND_EMAIL', connection_id: `0b1c2d3e-${suffix}-4bbb-8ccc-1234567890ab` })
  assert.equal(asked.length, 2)
})

test('what a call uses: an app, a server, an API, the web; nothing for the rest', () => {
  const u = (name, args) => usesOf(name, args, { names, safe: (t) => t === 'mcp__files__stat' })
  assert.deepEqual(u(...mail()), [{ key: 'app:gmail', act: 'GMAIL_SEND_EMAIL', write: true }])
  assert.deepEqual(u(...mail('GMAIL_FETCH_EMAILS')), [{ key: 'app:gmail', act: 'GMAIL_FETCH_EMAILS', write: false }])
  assert.equal(u(...mail('GOOGLE_ADS_CREATE_CAMPAIGN'))[0].key, 'app:google_ads')
  assert.deepEqual(u('mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'SLACK_SEND_MESSAGE' }, { tool_slug: 'GMAIL_GET_PROFILE' }] }).map((x) => [x.key, x.write]), [['app:slack', true], ['app:gmail', false]])
  assert.deepEqual(u('mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', JSON.stringify({ tools: [{ tool_slug: 'SLACK_SEND_MESSAGE' }] })).length, 1)
  assert.deepEqual(u('mcp__composio__COMPOSIO_SEARCH_TOOLS', {}), [])
  assert.equal(u('mcp__composio__COMPOSIO_REMOTE_WORKBENCH', {})[0].key, 'app:*')
  assert.deepEqual([u('mcp__files__write_file')[0], u('mcp__files__stat')[0].write], [{ key: 'mcp:files', act: 'write_file', write: true }, false])
  assert.deepEqual(u('api_velo_parts_postOrders'), [{ key: 'api:velo-parts', act: 'postOrders', write: true }])
  for (const x of ['api_unknown_x', 'bash', 'mcp__playwright-mcp__browser_click', 'connections_list']) assert.deepEqual(u(x), [], x)
  assert.deepEqual(u('web_search')[0], { key: 'web', act: 'web_search', write: false })
  assert.doesNotThrow(() => u('connections_execute', null))
})

test('nothing written is as before; « off » refuses everyone, « ask » asks, Kaby included', async () => {
  const w = world()
  assert.equal(await w.call('chat', ...mail()), 'ran')
  assert.equal(w.rules.set({ key: 'app:gmail', acts: { GMAIL_SEND_EMAIL: 'no', GMAIL_CREATE_DRAFT: 'ask' } }).ok, true)
  const no = await w.call('chat', ...mail()); assert.ok(denied(no) && /turned « send email » off/.test(no.reason))
  assert.ok(denied(await w.call('nora', 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS' }, { tool_slug: 'GMAIL_SEND_EMAIL' }] })), 'one refused action holds the whole call')
  assert.equal(await w.call('nora', ...mail('GMAIL_CREATE_DRAFT')), 'ran')
  assert.equal(w.asked.length, 1); assert.match(w.asked[0].text.fr, /NORA veut lancer « create draft »/)
  assert.equal(await w.call('nora', ...mail('GMAIL_FETCH_EMAILS')), 'ran'); assert.equal(w.asked.length, 1)
})

test('what changes something asks, an action that has its own mode keeps it', async () => {
  const w = world({ answer: 'rejected' })
  w.rules.set({ key: 'mcp:files', writes: 'ask', acts: { move_file: 'yes' } })
  assert.ok(denied(await w.call('chat', 'mcp__files__write_file')))
  assert.equal(await w.call('chat', 'mcp__files__move_file'), 'ran')
  assert.equal(await w.call('chat', 'mcp__files__read_file'), 'ran')
  // a program that runs any app without naming it: only an app under a rule makes it ask
  assert.equal(await w.call('chat', 'mcp__composio__COMPOSIO_REMOTE_WORKBENCH'), 'ran')
  w.rules.set({ key: 'app:gmail', writes: 'ask' })
  assert.ok(denied(await w.call('chat', 'mcp__composio__COMPOSIO_REMOTE_WORKBENCH')))
})

test('only the chosen ones: every agent a session works for must be among them', async () => {
  const w = world()
  w.rules.set({ key: 'app:stripe', who: 'pick', pick: ['paul'] })
  assert.equal(await w.call('paul', ...mail('STRIPE_LIST_PAYMENTS')), 'ran')
  assert.match((await w.call('chat', ...mail('STRIPE_LIST_PAYMENTS'))).reason, /does not let Kaby use app:stripe/)
  assert.ok(denied(await w.call('paul+nora', ...mail('STRIPE_LIST_PAYMENTS'))))
  w.rules.set({ key: 'app:stripe', pick: [] }); assert.ok(denied(await w.call('paul', ...mail('STRIPE_LIST_PAYMENTS'))), 'nobody chosen is nobody')
  w.rules.set({ key: 'app:stripe', who: 'all' }); assert.equal(await w.call('chat', ...mail('STRIPE_LIST_PAYMENTS')), 'ran')
})

test('one question, not two; the yes of this work ends with it; a rule changed while the person was away holds', async () => {
  const w = world({ answer: 'allowed_turn' })
  w.rules.set({ key: 'web', acts: { web_search: 'ask' } })
  await w.call('chat', 'web_search'); await w.call('chat', 'web_search'); assert.equal(w.asked.length, 1)
  w.host.event({ id: 'chat' }, { type: 'turn/end' }); await w.call('chat', 'web_search'); assert.equal(w.asked.length, 2)
  const q = world({ asksItself: true }); q.rules.set({ key: 'app:gmail', writes: 'ask' })
  assert.equal(await q.call('chat', ...mail()), 'ran'); assert.equal(q.asked.length, 0)
  const c = world({ policy: 'ask' }); c.rules.set({ key: 'app:gmail', writes: 'ask' })
  assert.equal((await c.call('chat', ...mail())).kind, 'ask')
  assert.deepEqual(await c.call('chat', ...mail(), async () => ({ kind: 'ask', reason: 'the gate of the chat' })), { kind: 'ask', reason: 'the gate of the chat' })
  const late = world({ answer: () => { late.rules.set({ key: 'app:gmail', acts: { GMAIL_SEND_EMAIL: 'no' } }); return 'allowed' } }); late.rules.set({ key: 'app:gmail', writes: 'ask' })
  assert.ok(denied(await late.call('chat', ...mail())))
})

test('a file that cannot be read stops the apps and is never written over; the page keeps only what differs', async () => {
  const w = world()
  w.rules.set({ key: 'app:gmail', title: '  Work   mail ', about: '', acts: { A_B: 'yes' } }); w.rules.set({ key: 'app:gmail', acts: { A_B: 'ask' }, title: '' })
  assert.deepEqual(w.rules.view().apps['app:gmail'], { acts: { A_B: 'ask' } })
  for (const bad of [null, {}, { key: '../x', who: 'all' }, { key: 'app:__proto__', who: 'pick' }, { key: 'app:x', who: 'x' }, { key: 'app:x', pick: ['A B'] }, { key: 'app:x', acts: { a: 'maybe' } }, { key: 'app:x', acts: { 'a b': 'no' } }]) assert.equal(w.rules.set(bad).ok, false, JSON.stringify(bad))
  assert.equal(w.rules.set({ key: 'app:gmail', gone: true }).apps['app:gmail'], undefined)
  assert.deepEqual([w.rules.set({ news: false }).news, w.rules.set({ fresh: 'yes' }).fresh, w.rules.view().news], [false, 'yes', false])
  writeFileSync(join(w.at, 'app-rules.json'), '{ "apps": ')
  assert.ok(denied(await w.call('chat', ...mail()))); assert.equal(await w.call('chat', 'bash'), 'ran')
  assert.equal(w.rules.set({ key: 'app:gmail', who: 'all' }).error, 'unreadable'); assert.equal(readFileSync(join(w.at, 'app-rules.json'), 'utf8'), '{ "apps": ')
})

test('what was used is counted for 30 days, by name only', () => {
  const w = world()
  const done = (id, name, args, r) => w.host.result({ agent: { id }, name, arguments: args }, r)
  done('nora', 'connections_execute', { tool_slug: 'GMAIL_SEND_EMAIL', params: { to: 'someone@example.com' } }, { isError: false }); done('chat', 'bash', {}, {}); done('chat', 'web_search', { query: 'secret words' }, { isError: true })
  const v = w.rules.view(); assert.deepEqual(v.n, { 'app:gmail': 1, web: 1 }); assert.deepEqual(v.last.map((x) => [x.k, x.a, x.by, x.ok]), [['web', 'web_search', 'Kaby', false], ['app:gmail', 'GMAIL_SEND_EMAIL', 'NORA', true]])
  assert.doesNotMatch(readFileSync(join(w.at, 'app-calls.json'), 'utf8'), /someone|secret/)
  w.clock.now += 31 * 86400000; assert.deepEqual(w.rules.view().n, {})
})

test('the actions of an app, whatever the server calls its fields', () => {
  assert.deepEqual(actionsOf(JSON.stringify({ tools: [{ slug: 'GMAIL_SEND_EMAIL', name: 'Send email', description: 'Sends.' }, { tool_slug: 'GMAIL_ODD', read_only: true }, { slug: 'a b' }] }), 'gmail'), [{ id: 'GMAIL_SEND_EMAIL', name: 'Send email', about: 'Sends.', write: true }, { id: 'GMAIL_ODD', name: '', about: '', write: false }])
  assert.equal(actionsOf('not json', 'gmail'), null); assert.equal(actionsOf('{"x":1}', 'gmail'), null)
})

test('an agent never moves them: the files and the route are doors only the person opens', async () => {
  const { approvalDoorGate } = await import('./approval-guard.mjs')
  const gate = approvalDoorGate(); const run = async () => 'ran'
  for (const command of ['cat ~/.dsh/kybernos/app-rules.json', 'echo {} > ~/.dsh/kybernos/app-calls.json', 'curl -X POST http://127.0.0.1:3080/kybernos-cloud/app-rules/set']) assert.equal((await gate({ name: 'bash', arguments: { command } }, run)).kind, 'deny', command)
  assert.equal(await gate({ name: 'bash', arguments: { command: 'cat packages/kybernos-cloud/app-rules.mjs' } }, run), 'ran')
  const route = readFileSync(new URL('./index.js', import.meta.url), 'utf8').split('\n').find((l) => l.includes("'/kybernos-cloud/app-rules/set'"))
  for (const word of ['strict: true', 'session: true', 'fromAnotherSite(req)']) assert.ok(route.includes(word), word)
})

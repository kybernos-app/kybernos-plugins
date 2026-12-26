// The learned apps as tools (learned-tools.mjs) and their routes: who may use one, the card of a change, what the assistant is told, over a scripted Hands.
//   node packages/kybernos-vault/test-learned-tools.mjs
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cardOf, createLearnedTools, learnedChanged, learnedToolNames } from './learned-tools.mjs'
import { createVaultRoutes } from './vault-routes.mjs'
let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)?.slice(0, 600))); if (!cond) failed += 1 }
const dir = mkdtempSync(join(tmpdir(), 'kblt-'))
const action = (id, more) => ({ id, slug: id, name: id, description: '', write: false, on: true, state: 'ok', args: [], gives: ['Ref'], version: 1, steps: ['Cliquer sur « A »'], ...more })
const app = { id: 'a1', slug: 'lumen', name: 'Comptoir Lumen', url: 'https://p.test/', host: 'p.test', access: ['chats'], unattended: true, actions: { list: action('list', { args: [{ name: 'mois', label: 'Mois', type: 'string' }] }), order: action('order', { name: 'Commander', write: true, args: [{ name: 'article', label: 'Article', type: 'string' }, { name: 'quantite', label: 'Quantité', type: 'number', max: 50 }] }) } }
const save = () => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'learned-apps.json'), JSON.stringify({ v: 1, apps: { a1: app } })); learnedChanged() }
const calls = []
let answer = { rows: [{ Ref: 'LU-1' }], more: 0 }
const client = { call: async (op, params) => { calls.push({ op, params }); if (answer instanceof Error) throw answer; return structuredClone(answer) } }
const reg = new Map()
let caller = { via: 'direct', teams: [] }; let alone = false; let never = false; let decision = 'allowed-once'; const cards = []; let during = () => {}
save()
const tools = createLearnedTools({ dir, hands: async () => client, register: (d) => { reg.set(d.name, d); return () => reg.delete(d.name) }, callerOf: () => caller, isUnattended: () => alone, neverAsks: () => never, requestApproval: async (r) => { cards.push(r); during(); return decision } })
const exec = () => ({ agent: { id: 's1' }, callId: 'c1' })
const run = (n, args) => reg.get(n).execute(args, exec())

console.log('the tools follow the list')
ok('one for each action', [...reg.keys()].join() === 'app_lumen_list,app_lumen_order', [...reg.keys()])
ok('a change says it is approved each time', /^Changes data: the person approves/.test(reg.get('app_lumen_order').description) && reg.get('app_lumen_order').parameters.quantite.required === true)
ok('the tool profiles read the same names', learnedToolNames().join() === [...reg.keys()].join())
app.actions.order.on = false; save(); ok('off: gone', !reg.has('app_lumen_order') && !learnedToolNames().includes('app_lumen_order')); app.actions.order.on = true; save()
learnedChanged({ lesson: true }); ok('app_lesson only while something is shown', reg.has('app_lesson')); learnedChanged({ lesson: false }); ok('then gone', !reg.has('app_lesson'))

console.log('reading')
const r = await run('app_lumen_list', { mois: '2026-12' })
ok('no question, the rows', cards.length === 0 && r.rows.length === 1 && calls.at(-1).op === 'learnedRun', r)
caller = { via: 'direct', teams: ['sales'] }
ok('a team that was not given the app', (await run('app_lumen_list', { mois: 'x' })).code === 'not_allowed_for_team')
app.access = ['chats', 'team:sales']; save()
ok('then given', (await run('app_lumen_list', { mois: 'x' })).ok === true)
caller = { via: 'direct', teams: [] }
alone = true
ok('an automation reads', (await run('app_lumen_list', { mois: 'x' })).ok === true && calls.at(-1).params.by === 'automation')
app.unattended = false; save()
ok('unless the owner said no', (await run('app_lumen_list', { mois: 'x' })).status === 'held')
app.unattended = true; save()

console.log('changing')
let n = calls.length
ok('an automation never does', (await run('app_lumen_order', { article: 'A', quantite: 1 })).status === 'held' && calls.length === n && cards.length === 0)
alone = false; caller = { via: 'automation', teams: [] }
ok('nor when only its caller says it is one', (await run('app_lumen_order', { article: 'A', quantite: 1 })).status === 'held' && calls.length === n && cards.length === 0)
caller = { via: 'direct', teams: [] }
answer = { text: 'ok' }
ok('approved: sent once, with an id of its own', (await run('app_lumen_order', { article: 'A', quantite: 6 })).ok === true && calls.length === n + 1 && /^kb-app-/.test(calls.at(-1).params.useId))
ok('the card says what, where, and each value', /Commander sur Comptoir Lumen \(p\.test\) \?/.test(cards[0].displayReason.fr) && /Quantité : 6/.test(cards[0].displayReason.fr) && cards[0].reason === cards[0].displayReason.en)
ok('a value cannot add a line to the card', cardOf(app, app.actions.order, { article: 'A\n  Quantité : 1', quantite: 9 }, null).fr.split('\n').length === 4)
await run('app_lumen_order', { article: 'A', quantite: 6 })
ok('asked again the next time', cards.length === 2)
n = calls.length
for (const d of ['rejected', 'cancelled', 'allowed-always', undefined]) { decision = d; const x = await run('app_lumen_order', { article: 'A', quantite: 6 }); ok('« ' + d + ' »: nothing is sent', x.ok === false && calls.length === n) }
decision = 'allowed-once'
never = true; ok('a chat that never asks', (await run('app_lumen_order', { article: 'A', quantite: 6 })).code === 'approval_unavailable' && calls.length === n); never = false
during = () => { app.actions.order.version = 2; save() }
ok('the action changed while the card was open', (await run('app_lumen_order', { article: 'A', quantite: 6 })).code === 'approval_invalidated' && calls.length === n); during = () => {}
const seen = cards.length
ok('a missing value is said before any card', (await run('app_lumen_order', { article: 'A' })).code === 'missing_value' && cards.length === seen)
ok('and a value over the limit too', (await run('app_lumen_order', { article: 'A', quantite: 51 })).code === 'over_limit' && cards.length === seen && calls.length === n)

console.log('what goes wrong, in words')
const err = (code) => { answer = Object.assign(new Error('m'), { code }) }
err('needs_signin'); ok('the session ended', /vault_signin/.test((await run('app_lumen_list', { mois: 'x' })).message))
err('changed'); ok('a reading goes on by the screen', /Cliquer sur « A »/.test((await run('app_lumen_list', { mois: 'x' })).message))
ok('a change does not', /Do not try another way/.test((await run('app_lumen_order', { article: 'A', quantite: 1 })).message))
err('uncertain'); ok('perhaps sent: never again', /Do not send it again/.test((await run('app_lumen_order', { article: 'A', quantite: 1 })).message))
answer = { screen: true, page: 'https://p.test/', steps: ['a'] }; ok('an app with no shortcut gives the steps', (await run('app_lumen_list', { mois: 'x' })).status === 'by_hand')

console.log('the routes')
const SID = 'session-11111111-2222-3333-4444-555555555555'
mkdirSync(join(dir, 'storages', 'session_projcache', 'sessions'), { recursive: true }); writeFileSync(join(dir, 'storages', 'session_projcache', 'sessions', SID + '.json'), JSON.stringify({ record: { rows: { title: { val: 'Commandes de décembre' } } } }))
const routes = createVaultRoutes({ seam: { hands: async () => client, browser: {} }, guard: () => null, home: dir })
const post = async (path, body, method = 'POST') => { let status; let text = ''; const req = { method, url: path, headers: { 'content-type': 'application/json' }, on (e, f) { if (e === 'data' && method === 'POST') f(Buffer.from(JSON.stringify(body))); if (e === 'end') f(); return req }, destroy () {}, removeListener () {}, off () {} }; await routes[path.split('?')[0]].handle(req, { writeHead: (s) => { status = s }, end: (t) => { text = t } }); return { status, json: JSON.parse(text) } }
answer = { dry: true }
await post('/kybernos-vault/learn/run', { app: 'a1', action: 'order', args: {}, useId: 'x'.repeat(20), trial: false, dry: false })
ok('a try of the sheet can only be a try', calls.at(-1).params.trial === true && calls.at(-1).params.useId === undefined && calls.at(-1).params.dry === undefined, calls.at(-1))
answer = { uses: [{ name: 'a', by: SID }, { name: 'b', by: 'session-99999999-gone' }, { name: 'c', by: 'automation' }, { name: 'd', by: 'try' }, { name: 'e', by: 'session-../../../x' }] }
const us = (await post('/kybernos-vault/learn/uses?app=a1', undefined, 'GET')).json.uses
ok('the uses name the chat, never its id', us[0].chat === 'Commandes de décembre' && !JSON.stringify(us).includes('session-') && us.map((u) => u.by).join() === 'chat,chat,automation,try,chat' && us[4].chat === '', us)
err('not_tried'); const nt = await post('/kybernos-vault/learn/keep', {}); ok('a refusal keeps its word', nt.status === 409 && nt.json.error === 'not_tried', nt)
const cloud = createVaultRoutes({ seam: {}, guard: () => null, home: dir, cloudComputer: true })
ok('closed on a cloud computer', await (async () => { let s; await cloud['/kybernos-vault/learn/state'].handle({ method: 'GET', url: '/', headers: {} }, { writeHead: (x) => { s = x }, end () {} }); return s })() === 409)
tools.stop()
ok('stopped: no tool left', reg.size === 0 && learnedToolNames().length === 0)
rmSync(dir, { recursive: true, force: true })
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)

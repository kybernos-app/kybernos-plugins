// The one « To approve » thread (approvals-thread.mjs): every circuit in one list, once each; an answer carries what was read; a delay that really stops; nothing after the deadline.
// Hermetic: the real circuits over a fake server, a fake clock, a temp folder.
//
//   node packages/kybernos-cloud/test-approvals-thread.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computersSource, connectorsSource, createApprovalsThread, sendsSource } from './approvals-thread.mjs'
import { createComputerAsks } from './computer-turn.mjs'
import { createPublish } from './computers-publish.mjs'
import { createConnectorAsks } from './connector-ask.mjs'
import { createOutboundApprovals } from './outbound-approvals.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-thread-'))
const uuid = (n) => '01a2f000-0000-7000-8000-' + String(n).padStart(12, '0')
const PC = uuid(900)
let n = 0

/** The three circuits as they are, over a server held in memory. */
const world = () => {
  const clock = { at: Date.now() }
  const iso = (inMs) => new Date(clock.at + inMs).toISOString()
  const mail = { id: uuid(1), kind: 'email', from: 'kaby@example.org', to: 'ines@example.org', subject: 'Quote', text: 'Hello Inès,\nhere it is.', expires_at: iso(3600000) }
  const auto = { id: uuid(2), task_ref: 'task-1', kind: 'connector', summary: 'Pay the invoice F-12', state: 'pending', created_at: iso(-60000), expires_at: iso(600000), computer_id: PC }
  const server = { sends: [mail], autos: [auto], missions: [{ id: uuid(3), kind: 'shell', summary: 'git push', expires_at: iso(1200000), computer_id: PC }], got: [], down: false }
  const apiCall = async (path, { method, body }) => {
    if (server.down) return { status: 0, body: null }
    if (path === '/v1/workspaces') return { status: 200, body: { workspaces: [{ id: uuid(800), personal: true }] } }
    if (method === 'GET' && path === '/v1/me/approvals/outbound') return { status: 200, body: { approvals: server.sends } }
    // the platform tells an automation's question by both doors
    if (method === 'GET' && path === '/v1/me/approvals') return { status: 200, body: { approvals: [...server.missions, ...server.autos] } }
    if (method === 'GET' && path.endsWith('/approvals')) return { status: 200, body: { approvals: server.autos } }
    server.got.push([path.replace(/^.*\/approvals\//, ''), body.decision])
    for (const k of ['sends', 'autos', 'missions']) server[k] = server[k].filter((a) => !path.includes(a.id))
    return { status: 200, body: { state: body.decision } }
  }
  const account = { readState: () => ({ token: 't' }), isConnected: () => true, apiCall }
  const asks = createConnectorAsks()
  const own = [
    sendsSource(createOutboundApprovals(account)),
    computersSource({ computers: async () => [{ id: PC, name: 'Home' }], publish: createPublish({ ...account, installTeam: async () => ({}) }), missions: createComputerAsks({ apiCall, token: () => 't', target: () => null }) }),
    connectorsSource(asks),
  ]
  const extra = []
  const timers = []
  const file = join(root, 'd' + (n++), 'done.json')
  const make = () => createApprovalsThread({ sources: () => [...own, ...extra], file: () => file, now: () => clock.at, schedule: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t }, unschedule: (t) => { timers.splice(timers.indexOf(t), 1) } })
  const thread = make()
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
  /** The delay runs out. */
  const pass = async () => { for (const t of timers.splice(0)) { clock.at += t.ms; t.fn() } await settle() }
  const of = async (source) => (await thread.list()).items.filter((i) => i.source === source)
  const allow = (item, decision = 'allowed', by = { name: 'Nora' }) => thread.answer({ key: item.key, decision, nonce: item.nonce }, by)
  return { clock, server, asks, extra, thread, make, pass, of, allow, file, timers }
}

await ok('a request of each circuit is in the list, once, with what it would do word for word', async () => {
  const w = world()
  const asked = w.asks.ask({ sessionId: 'ses-1', text: { en: 'Create an issue', fr: 'Créer un ticket' }, turn: true })
  const r = await w.thread.list()
  assert.deepEqual(r.unreachable, [])
  assert.deepEqual(r.items.map((i) => [i.source, i.module.en, i.id]).slice(0, 3), [['sends', 'E-mail', uuid(1)], ['computers', 'Automations', uuid(2)], ['computers', 'Cloud computer', uuid(3)]])
  assert.equal(r.items.length, 4, 'the automation the platform tells twice is there once')
  const [mail, auto, , app] = r.items
  assert.deepEqual([mail.title.fr, mail.text, mail.facts.map((f) => f.now.en)], ['Envoyer un e-mail à ines@example.org', 'Hello Inès,\nhere it is.', ['kaby@example.org', 'ines@example.org', 'Quote']])
  assert.deepEqual([auto.text, auto.facts[0].now.en], ['Pay the invoice F-12', 'Home'])
  assert.deepEqual([app.text.fr, app.session, app.turn], ['Créer un ticket', 'ses-1', true])
  for (const i of r.items) assert.ok(i.nonce && i.expiresAt > w.clock.at, i.key)
  assert.equal((await w.allow(app, 'allowed_turn')).state, 'leaving')
  await w.pass()
  assert.equal(await asked, 'allowed_turn')
})

await ok('each circuit gets its own answer, through its own door', async () => {
  const w = world()
  const [mail, auto, mission] = (await w.thread.list()).items
  for (const i of [mail, auto, mission]) assert.equal((await w.allow(i)).ok, true)
  assert.deepEqual(w.server.got, [], 'nothing leaves before the delay')
  assert.deepEqual((await w.thread.list()).items.map((i) => i.decision), ['allowed', 'allowed', 'allowed'], 'the page can count down')
  await w.pass()
  assert.deepEqual(w.server.got.sort(), [['outbound/' + uuid(1) + '/decision', 'allowed'], [uuid(2) + '/decide', 'allowed'], [uuid(3) + '/decision', 'allowed']].sort())
  const r = await w.thread.list()
  assert.deepEqual([r.items.length, r.done.map((d) => d.outcome), r.done[0].by], [0, ['approved', 'approved', 'approved'], { name: 'Nora' }])
})

await ok('« Do not send » during the delay: nothing left, and it waits again; after it, too late', async () => {
  const w = world()
  const [mail] = await w.of('sends')
  await w.allow(mail)
  assert.equal((await w.allow(mail)).error, 'leaving', 'a second tap is not a second send')
  assert.deepEqual(w.thread.stop({ key: mail.key }), { ok: true, state: 'waiting' })
  await w.pass()
  assert.deepEqual(w.server.got, [])
  const [again] = await w.of('sends')
  assert.equal(again.leavesAt, undefined)
  await w.allow(again)
  await w.pass()
  assert.equal(w.server.got.length, 1)
  assert.equal(w.thread.stop({ key: mail.key }).error, 'late')
})

await ok('an approval without the value of what was read is refused; the value of another content too', async () => {
  const w = world()
  const [mail] = await w.of('sends')
  assert.equal((await w.thread.answer({ key: mail.key, decision: 'allowed' })).error, 'not_from_page')
  w.server.sends[0].text = 'Something else'
  assert.equal((await w.allow(mail)).error, 'not_from_page')
  const [fresh] = await w.of('sends')
  await w.allow(fresh)
  w.server.sends[0].to = 'other@example.org'
  await w.pass()
  assert.deepEqual(w.server.got, [], 'changed during the delay')
  assert.deepEqual([(await w.thread.list()).done[0].outcome, (await w.thread.list()).done[0].error], ['failed', 'changed'])
  for (const body of [null, {}, { key: mail.key, decision: 'yes' }, { key: 3, decision: 'denied' }]) assert.equal((await w.thread.answer(body)).error, 'invalid_request')
  assert.equal((await w.allow((await w.of('sends'))[0], 'allowed_turn')).error, 'invalid_request')
})

await ok('past its deadline a request does nothing, even approved in time; it is told as run out', async () => {
  const w = world()
  const [auto] = (await w.of('computers')).filter((i) => i.module.en === 'Automations')
  w.clock.at = auto.expiresAt
  assert.equal((await w.allow(auto)).error, 'late')
  const r = await w.thread.list()
  assert.equal(r.items.some((i) => i.key === auto.key), false)
  assert.deepEqual(r.done.map((d) => [d.key, d.outcome]), [[auto.key, 'expired']])
  const [mail] = await w.of('sends')
  w.clock.at = mail.expiresAt - 1000
  await w.allow(mail)
  await w.pass()
  assert.deepEqual(w.server.got, [])
  assert.deepEqual((await w.thread.list()).done.filter((d) => d.key === mail.key).map((d) => [d.outcome, d.error]), [['failed', 'late']])
})

await ok('a refusal is immediate, and may say why', async () => {
  const w = world()
  const [mail] = await w.of('sends')
  assert.deepEqual(await w.thread.answer({ key: mail.key, decision: 'denied', reason: ' Wrong\nprice ' }, { name: 'Nora' }), { ok: true, state: 'denied' })
  assert.deepEqual(w.server.got, [['outbound/' + uuid(1) + '/decision', 'denied']])
  assert.deepEqual([(await w.thread.list()).done[0].outcome, (await w.thread.list()).done[0].reason], ['denied', 'Wrong price'])
})

await ok('what was answered stays after a restart, without the text of the message; a stopped host sends nothing', async () => {
  const w = world()
  const [mail] = await w.of('sends')
  await w.thread.answer({ key: mail.key, decision: 'denied' })
  assert.equal(readFileSync(w.file, 'utf8').includes('here it is'), false)
  assert.equal((await w.make().list()).done.length, 1)
  await w.allow((await w.of('computers'))[0])
  w.thread.close()
  assert.equal(w.timers.length, 0)
  assert.equal(w.server.got.length, 1)
})

await ok('a circuit that cannot be read hides nobody else’s, and is said', async () => {
  const w = world()
  w.extra.push({ name: 'products', list: () => ({ ok: true, items: [{ id: 'p1', module: { en: 'Products', fr: 'Produits' }, kind: 'price', title: { en: 'x', fr: 'x' }, facts: [] }] }), decide: () => { throw new Error('no') }, rules: { view: () => ({ price: 20 }), set: () => {} } }, { name: 'broken', list: () => { throw new Error('no') } })
  w.server.down = true
  const r = await w.thread.list()
  assert.deepEqual([r.items.map((i) => i.key), r.unreachable, r.rules], [['products:p1'], ['sends', 'computers', 'broken'], { products: { price: 20 } }])
  assert.deepEqual(r.done, [], 'what cannot be read has not run out')
  await w.allow(r.items[0])
  await w.pass()
  assert.equal((await w.thread.list()).done[0].error, 'failed')
  assert.equal(w.thread.setRules({ source: 'sends', rules: {} }).error, 'invalid_request')
  assert.equal(w.thread.setRules({ source: 'products', rules: { price: 5 } }).ok, true)
})

await ok('a source that knows rights shows each person what is theirs to answer, and what was answered to whom it says', async () => {
  const w = world()
  const item = { id: 'r1', module: { en: 'Issues', fr: 'Issues' }, kind: 'rights', title: { en: 'Delete: A', fr: 'Supprimer : A' }, person: 'Sam', facts: [] }
  const got = []
  const may = (v) => v === undefined || v.viewer.person?.name === 'Nora'
  w.extra.push({ name: 'products', list: (v) => ({ ok: true, items: may(v) ? [item] : [] }), remembers: ({ person }) => person?.name === 'Nora', decide: ({ by }) => { got.push(by.name); return { ok: true } }, rules: { view: () => ({}), set: (r, by) => { if (by?.name !== 'Nora') throw new Error('no') } } })
  const of = async (name) => { const r = await w.thread.list({ person: { name } }); return [r.items.filter((i) => i.source === 'products').length, r.done.filter((d) => d.source === 'products').length] }
  assert.deepEqual([await of('Nora'), await of('Sam')], [[1, 0], [0, 0]])
  await w.allow((await w.of('products'))[0], 'denied')
  assert.deepEqual([got, await of('Nora'), await of('Sam')], [['Nora'], [1, 1], [0, 0]])
  assert.equal((await w.thread.list()).done.find((d) => d.source === 'products').person, 'Sam', 'who asked is remembered with the answer')
  assert.deepEqual([w.thread.setRules({ source: 'products', rules: {} }, { name: 'Sam' }).ok, w.thread.setRules({ source: 'products', rules: {} }, { name: 'Nora' }).ok], [false, true])
})

await ok('the page: the soonest deadline first, the standard bar narrows, the deadline is said in words', () => {
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  const from = src.indexOf("const APPROVALS_ID = 'approvals'")
  const block = src.slice(from, src.indexOf('// <join-link:begin>', from))
  const { pick, when } = new Function('React', 'h', 'pageHead', block + '\nreturn makeApprovals')({}, () => null, () => null)({ lang: () => 'en', call: async () => ({}) })
  const item = (key, module, expiresAt, at) => ({ key, title: { en: key }, module: { en: module }, facts: [{ label: { en: 'Price' }, was: { en: '€20' }, now: { en: '€' + at } }], expiresAt, at })
  const items = [item('a', 'Products', 300, 3), item('b', 'E-mail', 100, 1), item('c', 'Products', undefined, 2)]
  const keys = (bar) => pick(items, { sort: 'deadline', dir: 'asc', ...bar }).map((i) => i.key).join('')
  assert.deepEqual([keys({}), keys({ sort: 'arrival', dir: 'desc' }), keys({ groups: { module: ['Products'] } }), keys({ query: '€3' }), keys({ groups: { module: [] } })], ['bac', 'acb', 'ac', 'a', 'bac'])
  const t = new Date(2026, 11, 22, 10).getTime()
  assert.match(when(t + 3600000, t), /^today at 11:00/)
  assert.match(when(t + 2 * 86400000, t), /^Thursday at /)
  assert.match(when(t + 17 * 86400000, t), /January 8 at /)
})

rmSync(root, { recursive: true, force: true })
console.log('\n' + count + ' checks passed')

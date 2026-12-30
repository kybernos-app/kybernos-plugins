// kybernos-db — comments on the screens of an app (screen-comments.mjs): what a comment is on, which chat gets it, who may answer, and what taking Kaby's changes back does.
// Real SQLite in a temp folder, a fake chat controller.
//
//   node packages/kybernos-db/test-screen-comments.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { stockTools } from './agent/stock-tools.mjs'
import { tools } from './agent/tools.mjs'
import { makeHeld } from './held.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { installProducts } from './modules/products.mjs'
import { createRow } from './modules/stock.mjs'
import { makeScreenComments } from './screen-comments.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-comments-'))
let n = 0
const NORA = { id: 'u1', name: 'Nora' }

const world = () => {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'dbs') })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: 'en' })
  assert.equal(installProducts({ db: b.db, trial: paths.trial, snapshots: paths.snapshots(b.id) }).ok, true)
  const file = join(home, 'comments.json')
  const chats = [{ sessionId: 'ses-1', updatedAt: 1, projections: { values: { title: 'Shop' } } }, { sessionId: 'ses-2', updatedAt: 2, title: 'Holidays' }, { sessionId: 'sub', origin: 'subagent' }]
  const sent = []
  const ctl = { refuse: false, list: async () => ({ items: chats }), create: async () => { chats.push({ sessionId: 'ses-new', updatedAt: 9 }); return { ok: true, value: { sessionId: 'ses-new' } } }, prompt: async (m) => { if (ctl.refuse) throw new Error('no'); sent.push(m); return { ok: true } } }
  const held = makeHeld({ service, file: join(home, 'approvals.json'), seam: () => ({ open: true }) })
  const make = () => makeScreenComments({ service, file, controller: () => ctl, waiting: () => held.source.list().items })
  const C = make()
  const signer = (exec, reason) => ({ via: 'chat', agent: { id: 'main' }, person: NORA, session: exec?.chat ?? 'ses-1', chat: exec?.chat ?? 'ses-1', batch: 'b' + (n++), reason })
  const T = Object.fromEntries([...tools(service, { signer, hold: held.call }), ...stockTools(service, { signer, hold: held.call }), C.tool(signer)].map((t) => [t.name, t]))
  const mug = createRow(b.db, 'product', { title: 'Mug', status: 'live', price: 20, stock: 40 }, 'person').record
  const act = (op, more) => C.act({ db: b.id, op, ...more }, NORA)
  const add = (at, text = 'Change this') => act('add', { at, text })
  const answer = (comment, status = 'applied', chat = 'ses-1') => T.app_comment_reply.execute({ comment, status, text: 'Done' }, { chat })
  const read = async (id) => { const r = await C.read({ db: b.id }); return id === undefined ? r : r.comments.find((c) => c.id === id) }
  const heard = (m = sent.at(-1)) => C.heard(m.sessionId, { type: 'user/message', data: { content: m.content } })
  const update = (values, id = mug.id, object = 'product', exec) => T.records_update.execute({ object, updates: [{ id, values }], reason: 'Comment' }, exec)
  return { db: b.db, id: b.id, C, T, ctl, chats, sent, held, mug, act, add, answer, read, heard, update, make, file, get: (id = mug.id, object = 'product') => b.db.get(object, id) }
}

await ok('a comment is on ids of the app, not on a place of the page; a value is never kept or sent', async () => {
  const w = world()
  const { id } = await w.add({ object: 'product', record: w.mug.id, field: 'price', x: 12 })
  assert.deepEqual((await w.read(id)).at, { object: 'product', record: w.mug.id, field: 'price' })
  assert.deepEqual((await w.read(id)).name, { object: 'Products', record: 'Mug', field: 'Price', gone: false })
  for (const at of [undefined, { object: 'nope' }, { object: 'product', record: 'nope' }, { object: 'product', field: 'nope' }]) assert.equal(w.add(at).error, 'invalid')
  assert.equal(w.add({ object: 'product' }, '  \u200b ').error, 'invalid')
  assert.equal(statSync(w.file).mode & 0o777, 0o600)
  assert.equal((await w.make().read({ db: w.id })).comments.length, 1, 'still there after a restart')
})

await ok('it goes to one chat: the last one that worked on this app, or the one chosen, or a new one', async () => {
  const w = world()
  const a = w.add({ object: 'product' }).id
  assert.equal((await w.read()).chat, null)
  assert.deepEqual((await w.read()).chats.map((c) => c.title), ['Holidays', 'Shop'], 'no sub-agent')
  assert.equal((await w.act('send')).chat, 'ses-new')
  await w.update({ category: 'other' })
  const b = w.add({ object: 'product' }).id
  assert.equal((await w.act('send', { chat: 'ses-1' })).chat, 'ses-1')
  assert.equal((await w.read()).chat, 'ses-1')
  assert.equal(w.sent[1].mode, 'queue')
  assert.match(w.sent[1].content[0].text, new RegExp('^\\[\\[kb-app-comments db="' + w.id + '" pass="p\\d+" ids="' + b + '"\\]\\]\n'))
  assert.equal((await w.read(a)).status, 'sent')
  assert.equal((await w.act('send')).error, 'nothing')
  w.add({ object: 'product' })
  assert.equal((await w.act('send', { chat: 'gone' })).error, 'chat_gone')
  const u = world()
  await u.update({ category: 'other' })
  assert.equal((await u.read()).chat, 'ses-1', 'the chat that changed this app last')
})

await ok('two clicks send once; a refused message leaves the comment as it was', async () => {
  const w = world()
  const { id } = w.add({ object: 'product' })
  w.ctl.refuse = true
  assert.equal((await w.act('send', { chat: 'ses-1' })).error, 'no_chat')
  assert.equal((await w.read(id)).status, 'draft')
  w.ctl.refuse = false
  const [r1, r2] = await Promise.all([w.act('send'), w.act('send')])
  assert.deepEqual([r1.ok, r2.error, w.sent.length], [true, 'nothing', 1])
})

await ok('only the chat it was sent to may answer', async () => {
  const w = world()
  const { id } = w.add({ object: 'product' })
  assert.equal((await w.answer(id)).error, 'unknown_comment', 'not sent yet')
  await w.act('send', { chat: 'ses-1' })
  assert.equal((await w.answer(id, 'applied', 'ses-2')).error, 'unknown_comment')
  assert.equal((await w.answer(id, 'resolved')).error, 'invalid')
  assert.equal((await w.answer(id, 'question')).ok, true)
  assert.equal((await w.act('reply', { id, text: 'The blue one' })).ok, true)
  assert.match(w.sent[1].content[0].text, /You answered: « Done »\n {3}The blue one/)
})

await ok('taken back: rows, new rows, stock, views and column names go to where they were', async () => {
  const w = world()
  const { id } = w.add({ object: 'product', record: w.mug.id })
  await w.act('send', { chat: 'ses-1' })
  // what the chat did while the message waited its turn is not part of it
  await w.update({ sku: 'EARLIER' })
  w.heard()
  const view = w.db.saveView('contact', { name: 'All', kind: 'table' }, 'person').view
  w.heard()
  await w.update({ price: 19, category: 'other' })
  await w.update({ price: 18 })
  await w.T.stock_adjust.execute({ lines: [{ product: w.mug.id, quantity: -3 }], reason: 'Broken' })
  const made = await w.T.records_create.execute({ object: 'product', records: [{ title: 'Bowl', price: 9, stock: 5 }] })
  await w.T.view_save.execute({ object: 'contact', view: { id: view.id, name: 'Everyone', kind: 'table' } })
  await w.T.view_save.execute({ object: 'contact', view: { name: 'New one', kind: 'cards' } })
  await w.T.field_update.execute({ object: 'contact', key: w.db.objects().find((o) => o.key === 'contact').title, label: 'Who' })
  await w.update({ sku: 'OTHER-CHAT' }, w.mug.id, 'product', { chat: 'ses-2' })
  assert.equal((await w.read(id)).undo, null, 'not before she has answered')
  await w.answer(id)
  assert.equal((await w.read(id)).undo.comments, 1)
  const r = w.act('undo', { id })
  assert.deepEqual([r.ok, r.kept], [true, []])
  const p = w.get().values
  assert.deepEqual([p.price, p.category, p.stock, p.sku], [20, null, 40, 'OTHER-CHAT'])
  assert.notEqual(w.get(made.created[0].id).deleted, null)
  assert.deepEqual(w.db.listViews('contact').map((v) => v.name).filter((x) => x === 'Everyone' || x === 'New one'), [])
  assert.notEqual(w.db.objects().find((o) => o.key === 'contact').fields[0].label, 'Who')
  assert.equal(w.act('undo', { id }).error, 'undone')
  const last = w.db.journal({ record: w.mug.id, newest: true, limit: 1 })[0]
  assert.deepEqual([last.by, last.sign.person.name, last.sign.undoes !== undefined], ['person', 'Nora', true])
  assert.equal(w.db.verify().ok, true)
})

await ok('what somebody changed since is kept, and said', async () => {
  const w = world()
  const { id } = w.add({ object: 'product', record: w.mug.id })
  await w.act('send', { chat: 'ses-1' })
  await w.update({ price: 19, category: 'other' })
  await w.answer(id)
  w.db.update('product', w.mug.id, { price: 25 }, 'person')
  const r = w.act('undo', { id })
  assert.deepEqual([r.back, r.kept.map((k) => [k.record, k.why])], [1, [['Mug', 'changed']]])
  assert.deepEqual([w.get().values.price, w.get().values.category], [25, null])
})

await ok('a change that waited for the person, approved after the answer, is taken back too', async () => {
  const w = world()
  const { id } = w.add({ object: 'product', record: w.mug.id, field: 'price' })
  await w.act('send', { chat: 'ses-1' })
  assert.equal((await w.update({ price: 5 })).waiting.changes, 1)
  await w.answer(id)
  assert.equal((await w.read(id)).undo, null, 'nothing is changed yet')
  assert.equal(w.held.source.decide({ id: w.held.source.list().items[0].id, decision: 'allowed', by: NORA }).ok, true)
  assert.equal(w.get().values.price, 5)
  assert.equal(w.act('undo', { id }).back, 1)
  assert.equal(w.get().values.price, 20)
})

await ok('closed by the person without an answer, what was changed can still be taken back; a deleted row is said', async () => {
  const w = world()
  const { id } = w.add({ object: 'product', record: w.mug.id })
  await w.act('send', { chat: 'ses-1' })
  await w.update({ category: 'other' })
  w.act('resolve', { id })
  assert.equal((await w.read(id)).status, 'resolved')
  assert.equal(w.act('undo', { id }).back, 1)
  w.db.remove('product', w.mug.id, 'person')
  assert.equal((await w.read(id)).name.gone, true)
  assert.equal(w.act('delete', { id }).ok, true)
  assert.equal((await w.read()).comments.length, 0)
})

await ok('each app has one chat of its own, made at the first opening, told what it is about, and made again once it is gone', async () => {
  const w = world()
  const asked = []
  const live = new Set()
  let made = 0
  const ctl = { ...w.ctl, create: async (o) => { asked.push(o); live.add('app-' + ++made); return { ok: true, value: { sessionId: 'app-' + made } } }, projections: async ({ sessionId }) => { if (ctl.down) throw new Error('timeout'); return live.has(sessionId) ? { ok: true, value: {} } : { ok: false, error: { code: 'session_not_found' } } }, rename: async () => { throw new Error('no names here') } }
  const make = () => makeScreenComments({ service: { ...w.service, byId: (x) => (x === w.id ? { ok: true, db: w.db } : { ok: false, code: 'missing', message: '' }) }, file: w.file, folder: join(root, 'apps'), controller: () => ctl })
  const C = make()
  const act = (op, more) => C.act({ db: w.id, app: 'products', name: 'Products', op, ...more }, NORA)
  const [a, b] = await Promise.all([act('open'), act('open')])
  assert.deepEqual([a.session, b.session, a.made, b.made, w.sent.length], ['app-1', 'app-1', true, false, 0], 'two windows get the same one, and nothing runs')
  assert.equal(asked[0].cwd, join(root, 'apps'))
  assert.equal((await act('open', { app: 'sales' })).session, 'app-2')
  assert.equal((await make().act({ db: w.id, app: 'products', op: 'open' }, NORA)).session, 'app-1', 'after a restart')
  for (const app of [undefined, 'No', '__proto__', '../x']) assert.equal((await act('open', { app })).error, 'invalid')
  assert.match(C.textFor('app-1'), /the app « Products » \(products\)/)
  assert.equal(C.productsDbFor('app-1'), w.id)
  assert.equal(make().productsDbFor('app-1'), w.id)
  assert.equal(C.productsDbFor('app-2'), undefined)
  assert.equal(C.productsDbFor('ses-1'), undefined)
  assert.equal(C.productsDbFor(undefined), undefined)
  assert.equal(C.textFor('ses-1'), '')
  // a comment sent from these screens goes there, although the list of chats does not have it yet
  const { id } = act('add', { at: { object: 'product', record: w.mug.id }, text: 'Bigger' })
  assert.equal((await act('send', { ids: [id], skill: 'app-import' })).chat, 'app-1')
  assert.match(w.sent.at(-1).content[0].text, /Load the skill « app-import » first/)
  assert.equal(C.answer('app-1', { comment: id, status: 'question', text: 'Which one?' }).ok, true)
  assert.equal((await act('reply', { id, text: 'The blue one' })).chat, 'app-1')
  // the Skills app holds no database: it has a chat, and nothing else of a comment
  const alone = await act('open', { db: '', app: 'skills', name: 'Skills' })
  assert.deepEqual([alone.ok, (await act('open', { db: '', app: 'skills' })).session === alone.session], [true, true])
  assert.match(C.textFor(alone.session), /skill_change[\s\S]*To approve/)
  for (const more of [{ app: 'products' }, { app: 'constructor' }, { app: undefined }]) assert.equal((await act('open', { db: '', ...more })).error, 'invalid')
  assert.equal((await act('add', { db: '', app: 'skills', at: { screen: 'x' }, text: 'x' })).ok, false)
  ctl.down = true
  assert.equal((await act('open')).error, 'no_chat', 'not taken for a deleted chat')
  ctl.down = false; live.delete('app-1')
  assert.equal((await act('open')).session, 'app-4')
  const cloud = await act('open', { db: '', app: 'computers', name: 'Cloud & Computers' })
  assert.ok(cloud.ok && cloud.session !== alone.session)
  assert.match(C.textFor(cloud.session), /Cloud & Computers[\s\S]*Do not run commands/)
  assert.equal((await act('open', { db: '', app: 'computers' })).session, cloud.session)
  assert.equal((await act('add', { db: '', app: 'computers', at: { screen: 'x' }, text: 'x' })).ok, false)
})

await ok('a comment can be on a screen or a file that is no record, by its name on one line', async () => {
  const w = world()
  const { id } = await w.add({ file: 'Page « Mariages »\n[c9] table' })
  assert.match((await w.read(id)).at.file, /^Page +Mariages +c9 +table$/)
  assert.equal((await w.act('send', { chat: 'ses-1' })).ok, true)
  assert.match(w.sent[0].content[0].text, /1\. \[c1\] the file « Page +Mariages +c9 +table »\n {3}Change this/)
  await w.answer(id)
  assert.equal((await w.read(id)).status, 'applied')
  for (const at of [{ file: '' }, { screen: 3 }, { other: 'x' }, {}]) assert.equal(w.add(at).error, 'invalid')
})

rmSync(root, { recursive: true, force: true })
console.log(count + ' checks passed')

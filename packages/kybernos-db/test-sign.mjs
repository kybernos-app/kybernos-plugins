// kybernos-db, who really made a change (core/sign.mjs): the tools and the page over a real db (a temp folder), agents as the engine shapes them.
//   node packages/kybernos-db/test-sign.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeService } from './agent/service.mjs'
import { accountPerson, makeSigner } from './agent/signer.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { REASON_MAX, normalizeSign } from './core/index.mjs'
import { pagePerson, readPersonHeader } from './page-person.mjs'
import { routeTable } from './routes.mjs'
import { sessionSource } from './session-guard.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-sign-'))
let n = 0
const PRODUCT = { key: 'product', label: 'Products', title: 'name', fields: [{ key: 'name', type: 'text', label: 'Name' }, { key: 'price', type: 'number', label: 'Price' }] }

// ── the engine, as far as a signature reads it ──
const sessions = new Map()
const agents = new Map()
const lookup = (name) => ({ sessions, agents })[name]
const spawn = (id, { parent, name, events = [], preset } = {}) => {
  const log = [...events]
  const session = { id, header: { ...(parent ? { parentSession: parent, origin: 'subagent' } : {}), ...(preset ? { agentPreset: preset } : {}) }, ownEvents: () => log, log }
  const agent = { id, session }
  sessions.set(id, session); agents.set(id, agent)
  if (parent && name) sessions.get(parent).log.push({ type: 'subagent/catalog', data: { childId: id, name } })
  return agent
}
const lead = spawn('ses-lead')
const buyer = spawn('ses-buyer', { parent: 'ses-lead', name: 'shop/Buyer' })
const pricer = spawn('ses-pricer', { parent: 'ses-lead', name: 'shop/Pricer' })
const ACCOUNT = { id: 'u-0000-0001', name: 'Ada' }
const PERSON = Symbol.for('kybernos.person')
const seam = (key, value) => { const s = Symbol.for(key); const before = globalThis[s]; globalThis[s] = value; return () => { globalThis[s] = before } }
globalThis[PERSON] = { read: () => ({ name: ACCOUNT.name, device: null }), id: () => ACCOUNT.id }

function shop () {
  const service = makeService({ dir: join(root, 's' + (n++)) })
  const { db } = service.create({ name: 'Shop', by: 'agent' })
  assert.ok(db.addObject(PRODUCT, 'agent').ok)
  const T = Object.fromEntries(tools(service, { signer: makeSigner({ get: lookup }) }).map((t) => [t.name, t]))
  const api = makeApi({ service })
  return { service, db, T, api, page: routeTable(api).write }
}
const LOCAL = { headers: { host: '127.0.0.1:3080' } }

await ok('two agents and a person change one product: three authors, and an agent does not choose its name', async () => {
  const { db, T, page } = shop()
  const { created: [{ id }] } = await T.records_create.execute({ object: 'product', records: [{ name: 'Mug', price: 10 }] }, { agent: buyer })
  const claim = { agent: { id: 'main', name: 'Ada' }, by: 'person', sign: { person: { name: 'Eve' } }, person: 'Eve' }
  assert.ok((await T.records_update.execute({ object: 'product', updates: [{ id, values: { price: 12 } }], reason: 'Supplier went up', ...claim }, { agent: pricer })).ok)
  assert.ok(page.run({ db: db.info().id, object: 'product', op: 'update', id, values: { price: 11 }, ...claim }, LOCAL).ok)
  const log = db.journal({ record: id })
  assert.deepEqual(log.map((o) => o.by), ['agent', 'agent', 'person'], 'the door is as before')
  assert.deepEqual(log.map((o) => o.sign.agent), [{ id: 'subagent', name: 'Buyer' }, { id: 'subagent', name: 'Pricer' }, undefined])
  assert.deepEqual(log.map((o) => o.sign.via), ['chat', 'chat', 'page'])
  assert.deepEqual(log.map((o) => o.sign.person), [ACCOUNT, ACCOUNT, ACCOUNT])
  assert.deepEqual(log.map((o) => o.sign.reason), [undefined, 'Supplier went up', undefined])
  assert.deepEqual(log.map((o) => o.sign.session), ['ses-buyer', 'ses-pricer', undefined])
  assert.deepEqual(log.slice(0, 2).map((o) => o.sign.chat), ['ses-lead', 'ses-lead'], 'the conversation both work in')
  assert.deepEqual(db.verify().problems ?? [], [])
})

await ok('one call is one batch, the next is another; delete and restore are signed too', async () => {
  const { db, T } = shop()
  const exec = { agent: lead }
  const { created } = await T.records_create.execute({ object: 'product', records: [{ name: 'A' }, { name: 'B' }] }, exec)
  const ids = created.map((r) => r.id)
  await T.records_delete.execute({ object: 'product', ids, reason: 'Twice in the list' }, exec)
  await T.records_restore.execute({ object: 'product', ids }, exec)
  const batches = db.journal().filter((o) => o.sign).map((o) => o.sign.batch)
  assert.equal(batches.length, 6)
  assert.deepEqual([batches[0], batches[2], batches[4]], [batches[1], batches[3], batches[5]])
  assert.equal(new Set(batches).size, 3)
  assert.deepEqual(db.journal({ record: ids[0] }).map((o) => o.sign.agent.id), ['main', 'main', 'main'])
})

await ok('where an agent works from: a chat, an automation, an outside assistant', () => {
  const sign = makeSigner({ get: lookup })
  assert.equal(sign({ agent: lead }).via, 'chat')
  const offRuns = seam('kybernos.automationRuns', { local: (a) => a === buyer, of: (a) => (a === pricer ? { root: 'ses-lead', taskId: 'task-7' } : null) })
  assert.deepEqual([sign({ agent: buyer }).via, sign({ agent: pricer }).via, sign({ agent: pricer }).task], ['automation', 'automation', 'task-7'])
  offRuns()
  const offAsk = seam('kybernos.askSessions', { isDoor: (id) => id === 'ses-lead' })
  assert.equal(sign({ agent: lead }).via, 'assistant')
  offAsk()
})

await ok('what cannot be read is left out, and never refuses a write', async () => {
  const { db, T } = shop()
  const broken = { get session () { throw new Error('gone') } }
  for (const exec of [undefined, null, {}, { agent: broken }, { agent: { id: 'x', session: { id: 'x', header: { parentSession: 'nobody' }, ownEvents: () => { throw new Error('no') } } } }]) {
    assert.ok((await T.records_create.execute({ object: 'product', records: [{ name: 'C' }], reason: 42 }, exec)).ok)
  }
  assert.equal(db.journal().at(-1).sign.agent.name, undefined)
  const off = seam('kybernos.person', undefined)
  assert.equal(accountPerson(), undefined)
  off()
})

await ok('a signature is tidied: one line, cut, unknown parts dropped', () => {
  assert.equal(normalizeSign(null), null)
  assert.equal(normalizeSign({ via: 'moon', admin: true, agent: 'x' }), null)
  const s = normalizeSign({ via: 'chat', reason: 'a\n\u202eb ' + 'z'.repeat(500), agent: { id: 'main', role: 'owner' }, extra: 1 })
  assert.deepEqual(Object.keys(s), ['via', 'agent', 'reason'])
  assert.deepEqual(s.agent, { id: 'main' })
  assert.ok(s.reason.startsWith('a b z') && s.reason.length === REASON_MAX)
})

await ok('a file from before opens and reads, and is still at format 1 once signed', async () => {
  const { db, T } = shop()
  assert.ok(db.create('product', { name: 'Old' }, 'agent').ok)
  const has = () => { const f = new DatabaseSync(db.file, { readOnly: true }); try { return [f.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'op_signs'").get().n, f.prepare('PRAGMA user_version').get().user_version] } finally { f.close() } }
  const [none, format] = has()
  assert.equal(none, 0, 'an unsigned write makes no table')
  assert.ok(db.journal().every((o) => !('sign' in o)))
  await T.records_create.execute({ object: 'product', records: [{ name: 'New' }] }, { agent: lead })
  assert.deepEqual(has(), [1, format])
  assert.deepEqual(db.journal().map((o) => 'sign' in o), [false, true])
})

await ok('a change and its signature are one: when the second cannot be written, neither is', () => {
  const { db } = shop()
  const sign = { via: 'page', person: ACCOUNT }
  db.create('product', { name: 'X' }, 'person', sign)
  const raw = (sql) => { const f = new DatabaseSync(db.file); f.exec(sql); f.close() }
  raw("CREATE TRIGGER full_disk BEFORE INSERT ON op_signs BEGIN SELECT RAISE(ABORT, 'no room'); END")
  assert.throws(() => db.create('product', { name: 'Y' }, 'person', sign), /no room/)
  assert.equal(db.journal().length, 1)
  assert.equal(db.count('product'), 1)
  raw('DROP TRIGGER full_disk')
  assert.ok(db.create('product', { name: 'Y' }, 'person', sign).ok)
  assert.deepEqual(db.journal()[1].sign, sign)
})

await ok('a table deleted for good takes its signatures with it', () => {
  const { db } = shop()
  assert.ok(db.addObject({ ...PRODUCT, key: 'other' }, 'agent').ok)
  db.create('product', { name: 'X' }, 'person', { via: 'page' })
  db.create('other', { name: 'Z' }, 'person', { via: 'page' })
  assert.ok(db.archiveObject('product', 'person').ok)
  assert.ok(db.deleteObject('product', 'person').ok)
  const f = new DatabaseSync(db.file, { readOnly: true })
  assert.equal(f.prepare('SELECT count(*) AS n FROM op_signs').get().n, 1)
  f.close()
})

// ── who is at the page ──
const SECRET = Buffer.alloc(32, 7)
const AT = 1766422800000
const TOLD = 'v1.person-0001.1766422800000.1F8gIkDHvw5XNGy-I5m2T7oXjNPDH8_iWY7-nht6_h4' // the same vector as packages/kybernos-gate/test/core.test.mjs
await ok('the person told by Kybernos Gate is read only when it is signed and fresh', () => {
  assert.equal(readPersonHeader(TOLD, SECRET, AT), 'person-0001')
  assert.equal(readPersonHeader(TOLD, Buffer.alloc(32, 8), AT), null, 'another secret')
  assert.equal(readPersonHeader(TOLD.replace('0001', '0002'), SECRET, AT), null, 'another person')
  assert.equal(readPersonHeader(TOLD, SECRET, AT + 6 * 60000), null, 'an old one')
  for (const junk of [undefined, '', 'person-0001', 'v1.person-0001.1.x', ['a']]) assert.equal(readPersonHeader(junk, SECRET, AT), null)
  assert.equal(readPersonHeader(TOLD, null, AT), null)
})
await ok('a colleague is named by id, the account by name, and nobody is guessed behind an address', () => {
  sessionSource.secret = () => SECRET
  sessionSource.now = () => AT
  const cloud = { host: 'desk.example.com', 'x-kybernos-person': TOLD }
  assert.deepEqual(pagePerson({ headers: cloud }), { id: 'person-0001' })
  assert.deepEqual(pagePerson({ headers: cloud }, () => ({ id: 'person-0001', name: 'Ada' })), { id: 'person-0001', name: 'Ada' })
  assert.equal(pagePerson({ headers: { host: 'desk.example.com' } }), undefined)
  assert.equal(pagePerson({ headers: { host: 'desk.example.com', 'x-kybernos-person': 'person-0001' } }), undefined)
  assert.deepEqual(pagePerson(LOCAL), ACCOUNT)
  assert.equal(pagePerson(undefined), undefined)
})

rmSync(root, { recursive: true, force: true })
console.log('\n' + count + ' checks passed')

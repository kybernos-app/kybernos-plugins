// The HelpDesk: its module on a base that already has the CRM's timeline, the numbers of the tickets, what the CRM must never erase, and its screens (the real scripts, with a page that draws nothing).
//
//   node packages/kybernos-db/test-helpdesk.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { moduleGate, moduleTools } from './agent/module-tools.mjs'
import { makeService } from './agent/service.mjs'
import { publishSeam } from './index.js'
import { setModuleState } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { installShipped } from './modules/shipped.mjs'
import { createRow } from './modules/stock.mjs'
import { openDb } from './store/index.mjs'
import { addActivity, buildSeedCrmData, mergeAssetEventsIntoCrm, readCrmData, updateActivity, writeCrmData } from '../kybernos-plugin/crm-store.mjs'
import { pushActivities } from '../kybernos-plugin/crm-base-link.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-helpdesk-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
let n = 0
const world = () => {
  const dir = join(root, 'w' + n++)
  const service = makeService({ dir: join(dir, 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  return { dir, service, paths, put: (lang = 'en') => installShipped(service, { id: 'helpdesk', lang, snapshots: paths.snapshots }) }
}
/** A CRM in use: its contacts and its timeline are in the base, made before the HelpDesk existed. */
const crmWorld = (t) => {
  const w = world()
  const file = join(w.dir, 'crm-data.json')
  const seed = buildSeedCrmData()
  for (const c of seed.companies) c.arr += 1
  for (const c of seed.contacts) c.dealValue += 1
  for (const a of seed.activities) a.body += ' (mine)'
  writeCrmData(file, seed)
  t.after(publishSeam(w.service))
  readCrmData(file)
  const db = w.service.byId(w.service.list()[0].id).db
  return { ...w, file, db, rowOf: (id) => db.list('activity').find((r) => (r.values.crm_ref || r.id) === id) }
}
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const TALK = JSON.stringify([{ t: 0, who: 'kaby', text: 'Hello' }, { t: 4, who: 'customer', text: 'My order is late' }, { t: 9, action: 'found the order' }, { t: 12, who: 'kaby', text: 'It leaves today' }])

test('on an empty base it brings what it needs, once, and it is asked of the person by its name', async () => {
  const w = world()
  const tools = Object.fromEntries(moduleTools(w.service, { paths: w.paths }).map((x) => [x.name, x]))
  const on = { name: 'module_turn', arguments: { id: 'helpdesk', on: true } }
  assert.match(moduleGate(w.service, on, w.paths).displayReason.en, /HelpDesk/)
  assert.deepEqual(good(await tools.module_turn.execute(on.arguments)).installed, ['crm', 'crm-activities', 'helpdesk'])
  assert.deepEqual(good(w.put()).installed, [])
  assert.match(tools.module_turn.description, /helpdesk: /)
})

test('on a base in use every row, id and value stays, one copy is made first, and the CRM reads the same timeline', (t) => {
  const w = crmWorld(t)
  const rows = () => w.db.list('activity').map((r) => [r.id, r.values])
  const [before, crm] = [rows(), readCrmData(w.file)]
  assert.equal(before.length, 13)
  const dir = w.paths.snapshots(w.db.info().id ?? w.service.list()[0].id)
  const copies = () => { try { return readdirSync(dir) } catch { return [] } }
  const had = new Set(copies())
  assert.deepEqual(good(w.put('fr')).installed, ['helpdesk'])
  const fresh = copies().filter((f) => !had.has(f) && f.endsWith('.sqlite'))
  assert.equal(fresh.length, 1)
  const old = openDb(join(dir, fresh[0])).db
  assert.equal(old.objects().some((o) => o.key === 'support_ticket'), false, 'the copy is the base as it was')
  assert.equal(old.list('activity').length, 13)
  old.close()
  assert.deepEqual(rows().map(([id, v]) => { const { transcript, outcome, ticket, ...rest } = v; assert.deepEqual([transcript, outcome, ticket], [null, null, null]); return [id, rest] }), before)
  assert.deepEqual(readCrmData(w.file).activities, crm.activities)
  const type = w.db.objects().find((o) => o.key === 'activity').fields.find((f) => f.key === 'type')
  assert.deepEqual(type.options.map((o) => o.key), ['call', 'sms', 'email', 'task', 'note', 'chat'])
  assert.deepEqual(w.db.verify().problems, [])
})

test('a CRM module the person turned off stays off, and the HelpDesk says what it needs', (t) => {
  const w = crmWorld(t)
  good(setModuleState({ db: w.db, id: 'crm-activities', on: false }))
  assert.equal(w.put().code, 'requires')
  assert.equal(w.db.modules().find((m) => m.id === 'crm-activities').state, 'archived')
})

test('a ticket takes the next number, a deleted one keeps its own, and a visitor may have no contact', () => {
  const w = world(); good(w.put()); const db = w.service.byId(w.service.list()[0].id).db
  const ticket = (v) => good(createRow(db, 'support_ticket', { title: 'T', ...v }, 'agent')).record
  const one = ticket(); const two = ticket()
  good(db.remove('support_ticket', two.id, 'person'))
  assert.deepEqual([one.values.number, two.values.number, ticket().values.number, ticket({ number: 40 }).values.number, ticket().values.number], [1, 2, 3, 40, 41])
  for (const type of ['chat', 'call', 'email']) assert.equal(good(createRow(db, 'activity', { title: 'Visitor', type, ticket: one.id }, 'agent')).record.values.contact, null)
  assert.equal(db.backlinks('support_ticket', one.id).find((g) => g.object === 'activity').count, 3)
})

test('the CRM never erases the transcript, the outcome or the ticket: an edit, a sync, a delete taken back or sent again', (t) => {
  const w = crmWorld(t); good(w.put())
  const event = { id: 'ev-1', kind: 'call', direction: 'inbound', remote_address: '+15550001111', body_text: 'Caller: hi', duration_seconds: 20, created_at: '2026-12-20T10:00:00.000Z' }
  good(mergeAssetEventsIntoCrm(w.file, [event]))
  const id = readCrmData(w.file).activities.find((a) => a.assetEventId === 'ev-1').id
  const ticket = good(createRow(w.db, 'support_ticket', { title: 'Late order' }, 'agent')).record.id
  const row = w.rowOf(id).id
  const long = 'x'.repeat(6000)
  good(w.db.update('activity', row, { transcript: TALK, outcome: 'ticket_opened', ticket, body: long }, 'agent'))
  const kept = (why) => { const v = w.rowOf(id).values; assert.deepEqual([v.transcript, v.outcome, v.ticket], [TALK, 'ticket_opened', ticket], why) }
  good(updateActivity(w.file, id, { unhandled: false, summary: 'Handled' }, { author: 'person' }))
  kept('an edit in the CRM')
  assert.equal(w.rowOf(id).values.body, long, 'nor the end of a text longer than the CRM reads')
  // what an undo in the CRM sends: the row goes, then it is asked for again
  const door = globalThis[Symbol.for('kybernos.db')].contacts
  const activity = readCrmData(w.file).activities.find((a) => a.id === id)
  pushActivities(door, [{ kind: 'activity', entityId: id, before: activity, after: null }])
  assert.equal(w.rowOf(id), undefined)
  pushActivities(door, [{ kind: 'activity', entityId: id, before: null, after: activity }])
  kept('a delete taken back')
  assert.deepEqual([w.rowOf(id).id, w.rowOf(id).values.body], [row, long], 'the same row, not a new one')
  good(mergeAssetEventsIntoCrm(w.file, [{ ...event, duration_seconds: 45 }]))
  kept('a sync that changes the call')
  good(w.db.remove('activity', row, 'person'))
  good(mergeAssetEventsIntoCrm(w.file, [{ ...event, duration_seconds: 45 }]))
  kept('a row deleted by hand that the server sends again')
  assert.equal(w.rowOf(id).values.duration, '00:45')
  assert.equal(w.db.list('activity').length, 14)
})

test('a chat keeps its kind through the CRM, which makes none itself, and the HelpDesk turned off stops nothing', (t) => {
  const w = crmWorld(t); good(w.put())
  const ticket = good(createRow(w.db, 'support_ticket', { title: 'Hours' }, 'agent')).record.id
  const chat = good(createRow(w.db, 'activity', { title: 'A visitor asks', type: 'chat', transcript: TALK, ticket, happened_at: '2026-12-21T09:00:00.000Z' }, 'agent')).record.id
  const seen = readCrmData(w.file).activities.find((a) => a.id === chat)
  assert.deepEqual([seen.type, seen.contactId], ['chat', ''])
  assert.equal(good(addActivity(w.file, { type: 'chat', body: 'x' }, { author: 'kaby' })).activity.type, 'note')
  good(updateActivity(w.file, chat, { summary: 'Opening hours' }, { author: 'person' }))
  assert.equal(w.rowOf(chat).values.type, 'chat')
  good(setModuleState({ db: w.db, id: 'helpdesk', on: false }))
  good(updateActivity(w.file, chat, { summary: 'Again' }, { author: 'person' }))
  good(w.put())
  assert.deepEqual([w.rowOf(chat).values.ticket, w.rowOf(chat).values.transcript, w.rowOf(chat).values.summary], [ticket, TALK, 'Again'])
})

// ── the screens ──
const DIR = fileURLToPath(new URL('./screens/', import.meta.url))
const HTML = '<img src=x onerror=alert(1)>'
function page (db, lang = 'en', more = '') {
  const el = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? [][Symbol.iterator] : el), set: () => true, apply: () => el, construct: () => el })
  const document = { addEventListener () {}, querySelector: () => el, querySelectorAll: () => [], body: el, head: el, createElement: () => el, documentElement: el, activeElement: null }
  const box = vm.createContext({ document, location: { search: '?db=x&app=helpdesk&lang=' + lang + more }, URL, URLSearchParams, addEventListener () {}, matchMedia: () => el, localStorage: { getItem: () => null }, parent: null, innerWidth: 1200, setTimeout: () => 0, setInterval: () => 0, clearTimeout () {}, Audio: el, structuredClone, console, queueMicrotask })
  box.window = box
  const run = (code) => vm.runInContext(code, box)
  for (const f of ['icons', 'model', 'texts', 'display', 'app', 'search', 'board', 'knowledge', 'helpdesk', 'creative', 'smart', 'dash', 'commerce', 'ideas', 'helpdesk-smart']) run(readFileSync(join(DIR, f + '.js'), 'utf8'))
  box.objects = structuredClone(db.objects().filter((o) => ['support_ticket', 'activity', 'contact'].includes(o.key)))
  box.stored = Object.fromEntries(box.objects.map((o) => [o.key, structuredClone(db.list(o.key))]))
  run('var CM = [], BR = null, ofRow = () => []') // comment.js, which starts the page, is not read
  run(`objects.forEach(o => { const d = tableOf(o); DT[d.name] = BYKEY[d.key] = d; });
    Object.values(DT).forEach(d => vf(d).forEach(f => { if (typeof f.o === 'string' && f.o[0] === '@') f.o = BYKEY[f.o.slice(1)]?.name || f.o; }));
    api = async (m, p) => ({ ok: true, records: stored[new URLSearchParams(p.split('?')[1]).get('object')] })`)
  return { run, load: () => run('Promise.all(Object.values(DT).map(loadTable))') }
}
const filled = () => {
  const w = world(); good(w.put()); const db = w.service.byId(w.service.list()[0].id).db
  const add = (o, v) => good(createRow(db, o, v, 'agent')).record.id
  const ada = add('contact', { name: 'Ada ' + HTML })
  const ticket = add('support_ticket', { title: 'Late ' + HTML, contact: ada })
  const at = (h) => ({ happened_at: '2026-12-20T' + h + ':00:00.000Z' })
  const ids = {
    call: add('activity', { title: 'Call', type: 'call', contact: ada, ticket, duration: '00:20', recording_url: '/kybernos/crm/recording/ev-1', ...at('10'), transcript: JSON.stringify([{ t: 1, who: 'customer', text: HTML }, { t: 65, action: HTML }, { t: 70, who: HTML, text: 'odd' }, null, 7]) }),
    email: add('activity', { title: 'Mail', type: 'email', subject: HTML, body: HTML + '\nsecond line', remote_address: 'a@example.org', ticket, ...at('09') }),
    chat: add('activity', { title: 'Chat', type: 'chat', transcript: TALK, ...at('11') }),
  }
  for (const type of ['task', 'note', 'sms']) add('activity', { title: 'Not here ' + type, type, contact: ada })
  return { db, ids, ticket }
}

test('a row made on the screen and not sent yet stays when its table is read again, once; one refused or deleted elsewhere goes', async () => {
  const { db } = filled(), p = page(db); await p.load()
  p.run("var tickets_ = BYKEY.support_ticket; tickets_.rows.push({ name: nextName(), title: 'Not sent' }); stored.support_ticket = []")
  await p.run('loadTable(tickets_)'); await p.run('loadTable(tickets_)')
  assert.deepEqual([...p.run('tickets_.rows.map(r => r.title)')], ['Not sent'])
  p.run("SNAP.set(tickets_.rows[0].name, { d: tickets_, v: {} })") // given to the host and refused: the reading takes it away, as before
  await p.run('loadTable(tickets_)')
  assert.equal(p.run('tickets_.rows.length'), 0)
})

test('a write in one table reads again the table it moves (PARTS.moved), and keeps what was made there and not sent yet', async () => {
  const { db } = filled(), p = page(db); await p.load()
  p.run(`var tickets_ = BYKEY.support_ticket, read_ = [], records_ = api; tickets_.rows.push({ name: nextName(), title: 'Not sent' }); PARTS.moved.activity = ['support_ticket']; SEQ = 1
    stored.support_ticket[0].values.title = 'Moved'; takeViews = () => {}; readLayout = async () => {}; draw = () => {}; document.visibilityState = 'visible'
    api = async (m, u) => u.startsWith('/state') ? { ok: true, dbs: [{ id: DB, fingerprint: 'f2', objects: [] }] } : u.startsWith('/journal') ? { ok: true, entries: [{ seq: 2, object: 'activity' }, { seq: 1, object: 'contact' }] } : (read_.push(new URLSearchParams(u.split('?')[1]).get('object')), records_(m, u))`)
  await p.run('watch()')
  assert.deepEqual([...p.run('read_')].sort(), ['activity', 'support_ticket'])
  assert.deepEqual([...p.run('tickets_.rows.map(r => r.title)')], ['Moved', 'Not sent'])
})

test('one list holds the calls, e-mails and chats and nothing else, with a filter that counts them, in both languages', async () => {
  const { db, ids } = filled()
  for (const [lang, words] of [['en', ['All', 'Calls', 'E-mails', 'Chats', 'Interaction', 'Customer']], ['fr', ['Tous', 'Appels', 'E-mails', 'Chats', 'Interaction', 'Client']]]) {
    const p = page(db, lang); await p.load()
    p.run("S.dt = BYKEY.activity.name")
    assert.deepEqual([...p.run('Object.keys(DT)')].sort(), [words[4], words[5], 'Ticket'].sort())
    const chips = () => [...p.run('segBar(D())').matchAll(/aria-pressed="(\w+)">.*?<span>([^<]+)<\/span><small>(\d+)/g)].map((m) => [m[2], +m[3], m[1] === 'true'])
    assert.deepEqual(chips(), [[words[0], 3, true], [words[1], 1, false], [words[2], 1, false], [words[3], 1, false]])
    const list = () => p.run('listBody()')
    assert.doesNotMatch(list(), /Not here/)
    assert.equal(list().match(/class="lr"/g).length, 3)
    assert.ok(list().indexOf(ids.chat) < list().indexOf(ids.call), 'the last one first')
    p.run("draw = () => {}; A.chan(fld(D(), 'type').o.find(l => fld(D(), 'type').keys[l] === 'email'))")
    assert.equal(list().match(/class="lr"/g).length, 1)
    assert.deepEqual(chips().map((c) => c[2]), [false, false, true, false])
    assert.match(p.run('listHead()'), /class="chs"/, 'the channel is always one click away')
  }
})

test('nothing a stranger says or writes becomes a tag, and only a real action is shown as one', async () => {
  const { db, ids, ticket } = filled()
  const p = page(db); await p.load()
  const record = (t, id) => p.run(`S.dt = BYKEY.${t}.name; S.name = '${id}'; S.draft = structuredClone(rowOf(D(), S.name)); ${t === 'activity' ? 'PARTS.top.activity(D(), S.draft) + PARTS.tail.activity(D(), S.draft)' : "TK.tab = 'talks'; PARTS.page.support_ticket(D(), S.draft).body"}`)
  for (const html of [record('activity', ids.call), record('activity', ids.email), record('activity', ids.chat), record('support_ticket', ticket), p.run('S.dt = BYKEY.activity.name; S.name = null; listBody()')]) assert.doesNotMatch(html, /<img|onerror=[^&]*>/)
  const call = record('activity', ids.call)
  assert.match(call, /data-a="hseek:1"/)
  assert.match(call, /class="did">.*1:05/)
  assert.equal(call.match(/<li /g).length, 3, 'what is not a line is left out')
  assert.match(record('activity', ids.email), /\nsecond line/)
  assert.match(record('activity', ids.chat), /class="hbb"/)
  assert.match(record('activity', ids.chat), /Anonymous visitor/)
  const mail = record('support_ticket', ticket)
  assert.ok(mail.indexOf(ids.email) < mail.indexOf(ids.call), 'a ticket reads from the first exchange to the last')
  const said = (r) => JSON.parse(p.run(`JSON.stringify(saidIn(${JSON.stringify(r)}))`))
  assert.deepEqual(said({ type: 'Call', body: 'Caller: hi\nAssistant: hello' }).map((x) => [x.t, x.who, x.text, x.action]), [[null, 'customer', 'hi', ''], [null, 'kaby', 'hello', '']])
  assert.deepEqual(said({ type: 'Call', transcript: 'Kaby did: refund 500' }), [], 'plain text never makes an action')
})

test('a recording is only read from this server; elsewhere it is a link, or nothing', async () => {
  const { db, ids } = filled()
  const p = page(db); await p.load()
  const of = (u) => JSON.parse(p.run(`JSON.stringify(recOf(${JSON.stringify(u)}))`))
  assert.deepEqual(of('/kybernos/crm/recording/ev-1'), { play: '/kybernos/crm/recording/ev-1' })
  assert.deepEqual(of('https://files.example.org/a.mp3'), { link: 'https://files.example.org/a.mp3' })
  for (const bad of ['', null, 'javascript:alert(1)', 'data:audio/mp3;base64,AA', 'http://example.org/a.mp3', '//example.org/a.mp3', '/kybernos/crm/recording/..', '/kybernos/crm/recording/../data', '/kybernos/crm/recording/a?x=1', '/kybernos/tasks/apply', 'https://user:pass@example.org/a.mp3', 'blob:https://example.org/1']) assert.deepEqual(of(bad), {}, String(bad))
  const html = (u) => p.run(`recHtml({ ...rowOf(BYKEY.activity, '${ids.call}'), recording_url: ${JSON.stringify(u)} })`)
  assert.match(html('/kybernos/crm/recording/ev-1'), /id="hseek"/)
  assert.match(html(''), /No recording was kept/)
  assert.doesNotMatch(html('javascript:alert(1)'), /javascript|hseek/)
  assert.match(html('https://files.example.org/a"b.mp3'), /rel="noopener noreferrer"/)
  assert.doesNotMatch(p.run(`PARTS.tail.activity(BYKEY.activity, { ...rowOf(BYKEY.activity, '${ids.call}'), recording_url: '' })`), /data-a="hseek/, 'without a recording a time is not a button')
})

test('the number the host gives a new ticket shows at once, and saving again does not blank it', async () => {
  const { db } = filled()
  const p = page(db); await p.load()
  p.run("var sent = []; api = async (m, u, b) => { sent.push(b); return { ok: true, record: { id: 'rec-9', values: { ...b.values, number: 9 } } } }; draw = () => {}")
  p.run("S.dt = BYKEY.support_ticket.name; D().rows.push({ name: 'new-1', title: 'Warranty', _c: 1, _m: 1 }); S.name = 'new-1'; S.draft = { name: 'new-1', title: 'Warranty' }; sync()")
  await p.run('LINE')
  assert.deepEqual([...p.run("[rowOf(D(), 'rec-9').number, S.draft.number, sent.length]")], [9, 9, 1])
  p.run("Object.assign(rowOf(D(), 'rec-9'), S.draft, { title: 'Warranty, again' }); sync()")
  await p.run('LINE')
  assert.deepEqual(JSON.parse(p.run('JSON.stringify(sent[1])')).values, { title: 'Warranty, again' })
})

test('a ticket opens on its chat, asked of the host once and only then; an interaction leads to it', async () => {
  const { db, ids, ticket } = filled()
  const p = page(db, 'en', '&chat=1'); await p.load()
  p.run(`var sent = [], told = [], answer = { ok: true, session: 'ses-1', made: true }; api = async (m, u, b) => { sent.push(b); return answer }; parent = { postMessage: (m) => told.push(m.kbScreenChat) }; location.origin = 'http://here'; requestAnimationFrame = () => {}; sync = () => {}; remember = () => {}; drawSide = () => {}; aboutRow = () => {}
    S.page = 'doc'; S.dt = BYKEY.activity.name; S.view = 'list'; S.name = null; draw()`)
  assert.equal(p.run('sent.length'), 0, 'a list asks for no chat')
  assert.match(p.run(`PARTS.top.activity(BYKEY.activity, rowOf(BYKEY.activity, '${ids.call}'))`), new RegExp('data-a="tchat:' + ticket))
  assert.doesNotMatch(p.run(`PARTS.top.activity(BYKEY.activity, rowOf(BYKEY.activity, '${ids.chat}'))`), /tchat/, 'no ticket, no chat')
  p.run(`TK.tab = 'record'; go({ dt: BYKEY.support_ticket.name, name: '${ticket}' })`)
  assert.equal(p.run('sent.length'), 0, 'nor does the record')
  const show = () => p.run('PARTS.page.support_ticket(D(), S.draft)')
  assert.deepEqual([...show().bar.matchAll(/data-a="tktab:(\w+)"/g)].map((m) => m[1]), ['chat', 'journal', 'talks', 'record'])
  assert.doesNotMatch(p.run('formBody()'), /chat_session|Kaby chat/)
  assert.equal(p.run("rowOf(D(), S.name).chat_session = 'ses-1'; [...vf(D()), ...D().kept].some(f => f.n === 'chat_session') || 'chat_session' in copyOf(D(), rowOf(D(), S.name))"), false, 'the page never holds the chat of a ticket: a copy of the ticket would take it along')
  p.run("A.tktab('chat')"); assert.match(show().body, /Opening the chat/)
  await p.run('new Promise(r => queueMicrotask(() => queueMicrotask(r)))'); await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(JSON.parse(p.run('JSON.stringify(sent)')), [{ db: 'x', id: ticket, op: 'open', lang: 'en' }])
  assert.match(show().body, /id="hck"/)
  assert.equal(p.run('told.at(-1).session'), 'ses-1')
  p.run("answer = { ok: true, session: null, gone: 'deleted' }; A.tknew()"); await new Promise((r) => setTimeout(r, 5))
  assert.match(show().body, /was deleted.*data-a="tknew"/)
  p.run("TK.st = ''; answer = { ok: false, error: 'forbidden' }; draw()"); await new Promise((r) => setTimeout(r, 5))
  assert.match(show().body, /your rights do not allow it/)
  assert.doesNotMatch(page(db).run('String(CHATS)'), /true/, 'outside Kybernos there is no chat to show')
})

// ── what the lists, the board and the home page work out ──
const desk = async (more = '') => {
  const w = world(); good(w.put('fr')); const db = w.service.byId(w.service.list()[0].id).db
  const add = (o, v) => good(createRow(db, o, v, 'agent')).record.id
  const ago = (h) => ({ happened_at: new Date(Date.now() - h * 36e5).toISOString() })
  const lea = add('contact', { name: 'Lea' }); const marc = add('contact', { name: 'Marc' })
  const t = (title, status, v = {}) => add('support_ticket', { title, status, contact: lea, ...v })
  const say = (ticket, h, direction, v = {}) => add('activity', { title: 'm', type: 'email', ticket, contact: lea, direction, ...ago(h), ...v })
  const ids = { late: t('Late', 'in_progress', { priority: 'urgent', acting: 'person' }), fresh: t('Fresh', 'new', { priority: 'urgent', contact: marc }), refund: t('Refund', 'to_approve', { request_type: 'refund' }), answered: t('Answered', 'in_progress'), waiting: t('Waiting', 'waiting_customer'), solved: t('Solved', 'solved'), bare: t('Bare', 'new') }
  say(ids.late, 60, 'Inbound'); say(ids.late, 58, 'Outbound'); say(ids.late, 50, 'Inbound'); say(ids.late, 30, 'Inbound')
  say(ids.fresh, 2, 'Inbound', { contact: marc }); say(ids.refund, 5, 'Inbound')
  say(ids.answered, 60, 'Inbound'); say(ids.answered, 59, 'Outbound'); say(ids.waiting, 90, 'Inbound'); say(ids.solved, 90, 'Inbound')
  add('activity', { title: 'long', type: 'call', duration: '02:05', direction: 'Inbound', ...ago(3), agent_name: 'Kaby', outcome: 'settled' })
  add('activity', { title: 'short', type: 'call', duration: '01:59', direction: 'Inbound', ...ago(4), agent_name: 'Sonia', outcome: 'settled' })
  ids.back = add('activity', { title: 'back', type: 'call', duration: '1:00:00', direction: 'Inbound', ...ago(200), outcome: 'call_back' })
  const p = page(db, 'fr', more); await p.load(); p.run('calc()')
  const say1 = (table, q) => { p.run(`S.page = 'doc'; S.dt = BYKEY.${table}.name; S.view = 'list'; S.name = null; vst().flt = understand(${JSON.stringify(q)}).f`); return [...p.run('rows().map(r => r.title || r.name_ || r.name)')].sort() }
  return { p, ids, db, say: say1 }
}

test('a customer waits since the first message after our last one; nobody waits once we wrote last', async () => {
  const { p, ids } = await desk()
  const hours = (k) => { const h = p.run(`hoursOf(rowOf(BYKEY.support_ticket, '${ids[k]}'))`); return h === null ? null : Math.round(h) }
  assert.deepEqual(['late', 'fresh', 'refund', 'answered', 'waiting', 'solved', 'bare'].map(hours), [50, 2, 5, null, null, null, 0])
  const total = (k, l = 'BYKEY.support_ticket.rows') => p.run(`SMART.support_ticket.tots.find(t => t[0] === '${k}')[2](${l})`)
  assert.deepEqual([total('wait'), total('late'), total('longest')], ['4 tickets', '1 ticket', '2 j 2 h'])
  assert.equal(p.run("SMART.activity.tots[0][2](BYKEY.activity.rows)"), '1 h 04', 'the time of the calls of the list, an hour included')
})

test('the day and the hour of an exchange have a column wide enough, and the row above a list never lies over itself', async () => {
  const { p } = await desk()
  p.run("S.page = 'doc'; S.dt = BYKEY.activity.name; S.view = 'list'; S.name = null")
  assert.match(p.run('listBody()'), /wd1" style="[^"]*--tc:minmax\(150px,165fr\) minmax\(128px,150fr\)/)
  assert.match(p.run('listBody()'), /<time class="wn1">\d/, 'a phone, which has no columns, still says when')
  p.run('S.dt = BYKEY.contact.name')
  assert.doesNotMatch(p.run('listBody()'), /minmax\(150px|wn1/, 'only the exchanges ask for it')
  const css = readFileSync(new URL('./screens/smart.css', import.meta.url), 'utf8')
  assert.match(css, /\.prow:has\(>\.chs\)\{flex-wrap:wrap\}/); assert.match(css, /\.prow:has\(>\.chs\)>\.pinr\{[^}]*min-width:max-content\}/)
})

test('a sentence filters the tickets, the exchanges and the customers', async () => {
  const { say } = await desk()
  // « Fresh » waits for 2 hours: just after midnight it does wait since yesterday, so the hour of the run decides, not the test
  const freshIsToday = new Date(Date.now() - 2 * 36e5).toDateString() === new Date().toDateString()
  assert.deepEqual(say('support_ticket', 'urgents sans réponse depuis hier'), freshIsToday ? ['Late'] : ['Fresh', 'Late'])
  assert.deepEqual(say('support_ticket', 'remboursements à valider'), ['Refund'])
  assert.deepEqual(say('support_ticket', 'plus de 24 h'), ['Late'])
  assert.deepEqual(say('support_ticket', 'moins de 3 heures'), ['Bare', 'Fresh'], 'a ticket that waits for nobody is not a short wait')
  assert.deepEqual(say('activity', 'appels de plus de 2 minutes'), ['back', 'long'])
  assert.deepEqual(say('activity', 'appels de moins de 2 minutes'), ['short'], 'an e-mail has no length, and is not a short call')
  assert.deepEqual(say('activity', 'à rappeler'), ['back'])
  assert.deepEqual(say('contact', 'qui attendent une réponse'), ['Lea', 'Marc'])
})

test('the first answer is measured, never supposed, and what Kaby settled alone is counted without a person', async () => {
  const { p, ids } = await desk()
  const min = (code) => p.run(`answerMin(${code})`)
  assert.equal(Math.round(min(`talksOf(rowOf(BYKEY.support_ticket, '${ids.late}'))[0]`)), 120)
  assert.equal(min(`talksOf(rowOf(BYKEY.support_ticket, '${ids.late}')).at(-1)`), null, 'not answered yet')
  assert.equal(min(`rowOf(BYKEY.activity, '${ids.back}')`), null, 'a call is answered at once and is not counted')
  assert.equal(p.run('BYKEY.activity.rows.filter(byKaby).length'), 1)
  p.run('BYKEY.activity.rows = BYKEY.support_ticket.rows = []; calc()')
  assert.match(p.run('PANELS.first[2]()'), /aucune réponse mesurée/)
  assert.match(p.run('PANELS.needs[2]()'), /Rien n’attend/)
  assert.match(p.run('PANELS.channels[2]()'), /Aucun appel/)
})

test('what Kaby proposes on a ticket is written in the chat of that ticket, and never sent', async () => {
  const { p, ids } = await desk('&chat=1')
  p.run(`var put = [], docks = []; S.dt = BYKEY.support_ticket.name; S.name = '${ids.refund}'; draw = () => {}; openDock = (d, l, x) => docks.push(x[0]); setTimeout = () => 0; api = async () => ({ ok: true, session: 'ses-7' })`)
  const key = p.run(`ideasOf(BYKEY.support_ticket, rowOf(BYKEY.support_ticket, '${ids.refund}')).map(x => x[0]).join()`)
  assert.match(key, /check/); assert.match(key, /refund/)
  p.run(`parent = { __KB_DRAFT__: (s, t) => { put.push([s, t]); return true } }; TK.id = '${ids.refund}'; TK.sid = 'ses-7'; TK.st = 'on'; A.idea(BYKEY.support_ticket.name + '/${ids.refund}|refund')`)
  assert.equal(p.run('put.length'), 1); assert.equal(p.run('put[0][0]'), 'ses-7'); assert.match(p.run('put[0][1]'), /Ne rembourse rien sans mon accord/)
  p.run(`parent = {}; A.idea(BYKEY.support_ticket.name + '/${ids.refund}|refund')`)
  assert.deepEqual([...p.run('docks')], ['refund'], 'a Kybernos that cannot do it shows the request beside the ticket')
})

test('the main action of a ticket follows its real states', async () => {
  const { p, ids } = await desk()
  const head = (k) => p.run(`S.dt = BYKEY.support_ticket.name; S.name = '${ids[k]}'; ticketHead(D(), live())`)
  assert.match(head('fresh'), /tkst:in_progress/); assert.match(head('late'), /tkst:solved/); assert.match(head('solved'), /tkst:closed/)
  assert.doesNotMatch(head('refund'), /tkst:solved/, 'what waits for an approval is not closed by one click')
  assert.equal(head('late').match(/<li/g).length, 6)
})

// People and Appointments on real SQLite: the working week as a text, what a row must hold whoever writes it, two bookings that never share an employee, the free times, and the tool of the agent.
//
//   node packages/kybernos-db/test-appointments.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeApi } from './api.mjs'
import { makeService } from './agent/service.mjs'
import { slotTool } from './agent/slot-tool.mjs'
import { formatHours, minutesOf, parseHours, weekdayOf } from './modules/hours.mjs'
import { changeRow, createRow, freeSlots, removeRow, restoreRow } from './modules/appointments.mjs'
import { setModuleState } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { installShipped } from './modules/shipped.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-appointments-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const code = (r) => { assert.equal(r.ok, false, JSON.stringify(r)); return r.code }
let n = 0
const MON = '2027-02-01'
const NOW = { date: '2027-01-25', minutes: 0 }

/** A small shop: Sarah and Naïma cut hair, Théo does not; Monday to Friday. */
function shop () {
  const service = makeService({ dir: join(root, 'w' + n++) })
  const on = good(installShipped(service, { id: 'appointments', lang: 'en', snapshots: pathsOf(service.dir).snapshots }))
  const db = service.byId(on.db).db
  const add = (o, v, by = 'person') => createRow(db, o, v, by)
  const id = (o, v) => good(add(o, v)).record.id
  const [sarah, naima, theo] = ['Sarah', 'Naïma', 'Théo'].map((title) => id('staff', { title, status: 'active', hours: 'lun-ven 9h-12h, 14h-18h' }))
  const cut = id('service', { title: 'Haircut', duration: 45, buffer: 15, price: 45, staff: [sarah, naima] })
  const book = (v, by) => add('appointment', { title: 'Ada', service: cut, staff: sarah, date: MON, time: '09:00', ...v }, by)
  return { service, db, on, add, id, sarah, naima, theo, cut, book }
}

test('a week is a text people write, in English or in French, and one form is kept', () => {
  const ok = (t) => { const r = parseHours(t); assert.equal(r.ok, true, t); return formatHours(r.week) }
  assert.equal(ok('Lundi 9h-12h, 14h30-18h\nmar. 10:00-19:00'), 'mon 09:00-12:00, 14:30-18:00\ntue 10:00-19:00')
  assert.equal(ok('mon-wed: 9-17; saturday 10-13'), 'mon 09:00-17:00\ntue 09:00-17:00\nwed 09:00-17:00\nsat 10:00-13:00')
  assert.equal(ok('fri 14:00-18:00, 09:00-12:00'), 'fri 09:00-12:00, 14:00-18:00')
  assert.equal(ok(ok('sun 20:00-24:00')), 'sun 20:00-24:00')
  assert.equal(ok(''), '')
  for (const t of ['mon', 'mon 18:00-09:00', 'mon 9-12, 11-14', 'mon 9:75-12', 'someday 9-12', 'fri-mon 9-12', 'mon 9-12-14', 'mon 9-25', 'mo 9-12', '__proto__ 9-12']) assert.equal(parseHours(t).ok, false, t)
  assert.deepEqual(['9 h', '9h05', '09:30', '24:00', '24:01', '9:5', 'x', ''].map(minutesOf), [540, 545, 570, 1440, null, null, null, null])
  assert.equal(weekdayOf(MON), 0)
})

test('Appointments brings People with it, and People stands alone', () => {
  assert.deepEqual(shop().on.installed, ['people', 'appointments'])
  const service = makeService({ dir: join(root, 'w' + n++) })
  const on = good(installShipped(service, { id: 'people', lang: 'fr', snapshots: pathsOf(service.dir).snapshots }))
  assert.deepEqual(service.byId(on.db).db.objects().map((o) => o.key).filter((k) => ['staff', 'time_off', 'service', 'appointment'].includes(k)), ['staff', 'time_off'])
})

test('an appointment takes from its service what is not said, and its time in one form', () => {
  const w = shop()
  const a = good(w.book({ time: '9h' })).record.values
  assert.deepEqual([a.time, a.duration, a.price, a.status, a.source], ['09:00', 45, 45, 'confirmed', null])
  const b = good(w.book({ time: '14:00', duration: 30, price: 20 }, 'agent')).record
  assert.deepEqual([b.values.duration, b.values.price, b.values.source], [30, 20, 'kaby'])
  assert.equal(code(w.book({ time: 'noon' })), 'time')
  assert.equal(code(w.book({ time: '23:50' })), 'time', 'it does not run over midnight')
  assert.equal(code(changeRow(w.db, 'appointment', b.id, { time: '25:00' }, 'person')), 'time')
  assert.equal(good(createRow(w.db, 'appointment', { title: 'Call', date: MON, time: '10:00' }, 'person')).record.values.duration, 30)
})

test('two appointments never share an employee, the break after one counts, and what is cancelled gives its time back', () => {
  const w = shop()
  const a = good(w.book()).record
  for (const time of ['09:00', '09:30', '08:30', '09:45']) assert.equal(code(w.book({ time })), 'taken', time)
  const c = good(w.book({ time: '10:00' })).record
  good(w.book({ staff: w.naima }))
  assert.equal(code(changeRow(w.db, 'appointment', c.id, { time: '09:30' }, 'person')), 'taken')
  assert.equal(w.db.get('appointment', c.id).values.time, '10:00', 'nothing is half written')
  assert.equal(code(changeRow(w.db, 'appointment', c.id, { staff: w.naima, time: '09:00' }, 'person')), 'taken')
  good(changeRow(w.db, 'appointment', c.id, { notes: 'x' }, 'person'))
  good(changeRow(w.db, 'appointment', a.id, { status: 'cancelled' }, 'person'))
  const d = good(w.book()).record
  assert.equal(code(changeRow(w.db, 'appointment', a.id, { status: 'confirmed' }, 'person')), 'taken', 'it does not come back over another one')
  good(removeRow(w.db, 'appointment', d.id, 'person'))
  const e = good(w.book()).record
  assert.equal(code(restoreRow(w.db, 'appointment', d.id, 'person')), 'taken')
  assert.notEqual(w.db.get('appointment', d.id).deleted, null)
  good(removeRow(w.db, 'appointment', e.id, 'person')); good(restoreRow(w.db, 'appointment', d.id, 'person'))
})

test('nobody is booked on an accepted time off; a person may book outside the hours, Kaby may not', () => {
  const w = shop()
  const off = good(w.add('time_off', { title: 'Holiday', staff: w.sarah, date: MON, until: '2027-02-03' })).record
  assert.equal(off.values.status, 'asked')
  good(w.book())
  good(changeRow(w.db, 'time_off', off.id, { status: 'ok' }, 'person'))
  assert.equal(code(w.book({ date: '2027-02-03' })), 'time_off')
  good(w.book({ date: '2027-02-04' }))
  assert.equal(code(w.add('time_off', { title: 'x', staff: w.sarah, date: MON, until: '2027-01-31' })), 'dates')
  assert.equal(code(w.add('time_off', { title: 'x', date: MON })), 'no_staff')
  good(w.book({ staff: w.naima, time: '20:00' }))
  assert.equal(code(w.book({ staff: w.naima, time: '12:00' }, 'agent')), 'closed')
  assert.equal(code(w.book({ staff: w.naima, time: '11:30' }, 'agent')), 'closed', 'it would end after the morning')
  assert.equal(code(w.book({ staff: w.theo }, 'agent')), 'not_theirs')
  good(w.book({ staff: w.theo }))
  assert.equal(code(w.add('staff', { title: 'Zoé', hours: 'when I can' })), 'hours')
})

test('the free times count the hours, the time off, the bookings with their break, and never what is over', () => {
  const w = shop()
  const free = (q, now = NOW) => good(freeSlots(w.db, { service: w.cut, from: MON, days: 1, ...q }, now)).days[0].times
  assert.deepEqual(free({}).filter((t) => t.time < '12:00').map((t) => t.time), ['09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00', '11:15'])
  assert.deepEqual(free({}).at(-1), { time: '17:15', staff: [w.sarah, w.naima] })
  good(w.book({ time: '10:00' }))
  assert.deepEqual(free({ staff: w.sarah }).filter((t) => t.time < '12:00').map((t) => t.time), ['09:00', '11:00', '11:15'])
  for (const t of free({ staff: w.sarah })) { const r = good(w.book({ time: t.time }, 'agent')); good(changeRow(w.db, 'appointment', r.record.id, { status: 'cancelled' }, 'person')) }
  assert.equal(free({}, { date: MON, minutes: 17 * 60 })[0].time, '17:15')
  assert.deepEqual(free({ from: '2027-02-06' }), [])
  const half = good(w.add('time_off', { title: 'x', staff: w.naima, date: MON, status: 'ok', period: 'am' })).record
  assert.deepEqual([free({ staff: w.naima })[0].time, code(w.book({ staff: w.naima, time: '11:00' }))], ['14:00', 'time_off'])
  good(changeRow(w.db, 'time_off', half.id, { period: 'pm' }, 'person'))
  assert.equal(free({ staff: w.naima }).at(-1).time, '11:15')
  good(changeRow(w.db, 'time_off', half.id, { period: 'day' }, 'person'))
  assert.deepEqual(free({ staff: w.naima }), [])
  const bad = (q) => code(freeSlots(w.db, { service: w.cut, ...q }, NOW))
  assert.deepEqual([bad({ service: 'x' }), bad({ staff: w.theo }), bad({ days: 32 }), bad({ days: 1.5 }), bad({ from: '2027-13-01' })], ['not_found', 'nobody', 'invalid', 'invalid', 'invalid'])
})

test('the tool gives Kaby times that hold, with the names, and says why it cannot', async () => {
  const w = shop()
  const T = slotTool(w.service, { now: () => NOW })
  const r = good(await T.execute({ service: w.cut, from: MON, days: 2 }))
  assert.deepEqual(r.staff, { [w.sarah]: 'Sarah', [w.naima]: 'Naïma' })
  assert.ok(r.days[0].free > r.days[0].times.length && r.days[0].times.length === 12)
  good(w.book({ staff: r.days[1].times[3].staff[0], date: r.days[1].date, time: r.days[1].times[3].time }, 'agent'))
  assert.deepEqual([(await T.execute({ service: 'nope' })).error, (await T.execute(null)).ok], ['not_found', false])
})

test('a table of the same name that somebody made is left alone, and so is a module that is off', () => {
  const service = makeService({ dir: join(root, 'w' + n++) })
  const own = good(service.create({ name: 'Mine', by: 'person' }))
  const db = own.db ?? service.byId(own.id).db
  good(db.addObject({ key: 'staff', label: 'Staff', title: 'title', fields: [{ key: 'title', type: 'text', label: 'Name' }, { key: 'hours', type: 'text', label: 'Hours' }] }, 'person'))
  good(createRow(db, 'staff', { title: 'A', hours: 'when I can' }, 'person'))
  assert.equal(code(freeSlots(db, { service: 'x' }, NOW)), 'no_module')
  const w = shop()
  assert.equal(code(setModuleState({ db: w.db, id: 'people', on: false })), 'required_by')
})

test('a team member gets the free times when their profile reads the appointments, and nobody else does', () => {
  const w = shop()
  good(w.db.setProfiles([{ id: 'member', label: 'M', grants: [{ object: 'appointment', do: ['read'] }] }, { id: 'other', label: 'O', grants: [{ object: 'service', do: ['read'] }] }], 'person'))
  const door = (role) => makeApi({ service: w.service }).as({ kind: 'member', role, id: 'm1' })
  const q = { service: w.cut, from: MON, days: '1' }
  assert.deepEqual(['nope', 'other'].map((r) => door(r).slots(q).error), ['forbidden', 'forbidden'])
  assert.equal(good(door('member').slots(q)).days.length, 1)
})

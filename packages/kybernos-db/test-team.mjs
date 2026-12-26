// Project work, Time, Leave and Payroll on real SQLite: what a row must hold whoever writes it, what a person decides and Kaby may not, the balances, the month of pay and its file.
//
//   node packages/kybernos-db/test-team.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeApi } from './api.mjs'
import { makeService } from './agent/service.mjs'
import { teamTool } from './agent/team-tools.mjs'
import { countedDays, frenchHolidays, overtimeOf, payFile, weeksOf } from './core/workdays.mjs'
import { changeRow, createRow, removeRow, restoreRow } from './modules/appointments.mjs'
import { act } from './modules/team-acts.mjs'
import { projectsDoor } from './modules/projects.mjs'
import { pathsOf } from './modules/host.mjs'
import { installShipped } from './modules/shipped.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-team-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const code = (r) => { assert.equal(r.ok, false, JSON.stringify(r)); return r.code ?? r.error }
let n = 0
const YES = { approval: { id: 'x' } }

function world (...modules) {
  const service = makeService({ dir: join(root, 'w' + n++) })
  const got = modules.map((id) => good(installShipped(service, { id, lang: 'fr', snapshots: pathsOf(service.dir).snapshots })))
  const db = service.byId(got[0].db).db
  const add = (o, v, by = 'person', sign) => createRow(db, o, v, by, sign)
  const id = (o, v) => good(add(o, v)).record.id
  const put = (o, i, v, by = 'person', sign) => changeRow(db, o, i, v, by, sign)
  return { service, db, got, add, id, put, get: (o, i) => db.get(o, i).values }
}

test('each module stands alone: it brings the tables it needs, and nothing else', () => {
  assert.deepEqual(world('project-work').got[0].installed, ['people', 'project-work'])
  const keys = (w) => w.db.objects().map((o) => o.key)
  const leave = keys(world('leave'))
  assert.ok(['staff', 'time_off', 'leave_move', 'closed_day'].every((k) => leave.includes(k)) && !leave.includes('project'))
  assert.ok(!keys(world('payroll')).includes('time_entry'))
  const all = world('payroll', 'leave', 'time', 'project-work')
  assert.deepEqual(good(installShipped(all.service, { id: 'time', snapshots: pathsOf(all.service.dir).snapshots })).installed, [])
  assert.equal(all.db.verify().problems.length, 0)
})

test('a task: its bigger task, its dates, and who says that it is done', () => {
  const w = world('project-work')
  const [p, q] = ['Rue des Lilas', 'École'].map((title) => w.id('project', { title }))
  const a = w.id('project_task', { title: 'Tableau', project: p })
  assert.equal(w.get('project_task', a).status, 'todo')
  const b = w.id('project_task', { title: 'Câbles', project: p, parent: a })
  assert.equal(code(w.put('project_task', a, { parent: b })), 'parent')
  assert.equal(code(w.put('project_task', a, { parent: a })), 'parent')
  assert.equal(code(w.add('project_task', { title: 'x', project: q, parent: a })), 'parent')
  assert.equal(code(w.add('project_task', { title: 'x', project: q, start: '2027-01-05', due_date: '2027-01-04' })), 'dates')
  assert.equal(code(w.put('project_task', a, { status: 'done' })), 'subtasks')
  good(w.put('project_task', b, { kaby: true }))
  assert.equal(code(w.put('project_task', b, { status: 'done' }, 'agent')), 'person_only')
  good(w.put('project_task', b, { status: 'review', result: 'Trois choix' }, 'agent'))
  good(w.put('project_task', b, { status: 'done' }))
  good(w.put('project_task', a, { status: 'done' }, 'agent'))
})

test('hours: a day holds 24 of them, none on a time off, and what is approved is closed', () => {
  const w = world('time')
  const contact = w.id('contact', { name: 'Famille Aubert' })
  const [paid, own] = [{ title: 'Lilas', customer: contact }, { title: 'Site' }].map((v) => w.id('project', v))
  const task = w.id('project_task', { title: 'Tableau', project: paid })
  const karim = w.id('staff', { title: 'Karim' })
  const e = good(w.add('time_entry', { title: 'Pose', staff: karim, date: '2027-01-04', hours: 7.333333, task })).record
  assert.deepEqual([e.values.hours, e.values.project, e.values.billable, e.values.status], [7.33, paid, true, 'draft'])
  assert.equal(good(w.add('time_entry', { title: 'Photos', staff: karim, date: '2027-01-04', hours: 1, project: own })).record.values.billable, false)
  assert.equal(code(w.add('time_entry', { title: 'x', staff: karim, date: '2027-01-04', hours: 16 })), 'hours')
  for (const hours of [0, -1, 25]) assert.equal(code(w.add('time_entry', { title: 'x', staff: karim, date: '2027-01-06', hours })), 'hours')
  assert.equal(code(w.add('time_entry', { title: 'x', staff: karim, date: '2027-01-06', hours: 1, project: own, task })), 'project')
  w.id('time_off', { title: 'Congé', staff: karim, date: '2027-01-05', status: 'ok' })
  assert.equal(code(w.add('time_entry', { title: 'x', staff: karim, date: '2027-01-05', hours: 1 })), 'time_off')
  assert.equal(code(w.put('time_entry', e.id, { status: 'ok' }, 'agent')), 'person_only')
  good(w.put('time_entry', e.id, { status: 'ok' }))
  assert.equal(code(w.put('time_entry', e.id, { hours: 3 })), 'locked')
  assert.equal(code(removeRow(w.db, 'time_entry', e.id, 'person')), 'locked')
  good(w.put('time_entry', e.id, { status: 'draft', hours: 3 }))
  good(removeRow(w.db, 'time_entry', e.id, 'person'))
})

test('the days that count: Monday to Saturday until the day before they are back, or the days worked; a closed day never', () => {
  const four = 'mon 9-17\ntue 9-17\nthu 9-17\nfri 9-17'
  const of = (q) => countedDays({ hours: four, count: 'open', ...q }).days
  assert.equal(of({ from: '2027-02-01', until: '2027-02-05' }), 6, 'Friday off: Saturday counts')
  assert.equal(of({ from: '2027-02-02', until: '2027-02-02' }), 2, 'Wednesday is not worked, and counts')
  assert.equal(of({ from: '2027-02-03', until: '2027-02-03' }), 0)
  assert.equal(of({ from: '2027-02-01', until: '2027-02-05', count: 'worked' }), 4)
  assert.equal(of({ from: '2027-02-01', until: '2027-02-05', closed: new Set(['2027-02-04']) }), 5)
  assert.equal(of({ from: '2027-02-01', period: 'am' }), 0.5)
  assert.equal(of({ from: '2027-02-05', until: '2027-02-01' }), 0)
  assert.deepEqual(frenchHolidays(2027).filter(([, t]) => /Pâques|Ascension|Pentecôte/.test(t.fr)).map(([d]) => d), ['2027-03-29', '2027-05-06', '2027-05-17'])
})

test('a balance follows an accepted time off, and every line of it stays', () => {
  const w = world('leave')
  const lucie = w.id('staff', { title: 'Lucie', hours: 'lun-ven 9h-12h, 14h-18h' })
  const balance = () => w.db.list('leave_move').filter((m) => m.values.kind === 'cp').reduce((s, m) => s + m.values.days, 0)
  assert.equal(good(act(w.db, { op: 'leave_earn', month: '2027-01' }, 'person', {})).added, 1)
  assert.equal(good(act(w.db, { op: 'leave_earn', month: '2027-01' }, 'person', {})).added, 0)
  assert.equal(code(act(w.db, { op: 'leave_earn', month: '2027-02' }, 'agent', {})), 'person_only')
  const off = good(w.add('time_off', { title: 'Vacances', staff: lucie, date: '2027-02-01', until: '2027-02-02' }, 'agent')).record
  assert.deepEqual([off.values.status, off.values.kind, off.values.days, balance()], ['asked', 'cp', 2, 2.5])
  assert.equal(code(w.put('time_off', off.id, { status: 'ok' }, 'agent')), 'person_only')
  good(w.put('time_off', off.id, { status: 'ok' }, 'agent', YES))
  assert.equal(balance(), 0.5)
  good(w.put('time_off', off.id, { until: '2027-02-01' }))
  assert.equal(balance(), 1.5)
  good(w.put('time_off', off.id, { days: 0.5 }))
  assert.equal(balance(), 2)
  good(w.put('time_off', off.id, { kind: 'rtt' }))
  assert.equal(balance(), 2.5)
  good(w.put('time_off', off.id, { kind: 'cp' })); good(removeRow(w.db, 'time_off', off.id, 'person'))
  assert.equal(balance(), 2.5)
  good(restoreRow(w.db, 'time_off', off.id, 'person'))
  assert.equal(balance(), 1.5)
  const line = w.db.list('leave_move')[0]
  assert.deepEqual([code(removeRow(w.db, 'leave_move', line.id, 'person')), code(w.put('leave_move', line.id, { days: 9 }))], ['locked', 'locked'])
  assert.equal(code(w.add('leave_move', { title: 'x', staff: lucie, kind: 'cp', days: 1, date: '2027-01-01' }, 'agent')), 'person_only')
  assert.equal(good(act(w.db, { op: 'closed_year', year: 2027 }, 'agent', {})).added, 11)
  assert.equal(good(w.add('time_off', { title: 'x', staff: lucie, date: '2027-03-29' })).record.values.days, 0)
  assert.equal(w.db.verify().problems.length, 0)
})

test('the month of pay: gathered, settled, closed, and one file', async () => {
  const w = world('payroll', 'leave', 'time')
  const hours = 'lun-ven 9h-12h, 14h-18h'
  const [karim, lucie] = [w.id('staff', { title: 'Karim', hours, payref: 'M002' }), w.id('staff', { title: 'Lucie', hours })]
  for (const d of [4, 5, 6, 7, 8]) for (const [s, h] of [[karim, 9], [lucie, 7]]) w.id('time_entry', { title: 'Chantier', staff: s, date: '2027-01-0' + d, hours: h, status: 'ok' })
  w.id('time_entry', { title: 'Chantier', staff: karim, date: '2027-01-11', hours: 7 })
  w.id('time_off', { title: 'Repos', staff: lucie, date: '2027-01-29', until: '2027-02-02', status: 'ok' })
  const first = good(act(w.db, { op: 'pay_gather', month: '2027-01' }, 'agent', {}))
  assert.deepEqual([first.added, first.waiting], [3, [karim]])
  const items = () => w.db.list('pay_item').map((i) => [i.values.kind, i.values.quantity, i.values.origin]).sort((a, b) => (a[0] < b[0] ? -1 : 1))
  assert.deepEqual(items(), [['cp', 2, 'leave'], ['ot25', 8, 'time'], ['ot50', 2, 'time']])
  const typed = good(w.add('pay_item', { title: 'Prime', staff: karim, kind: 'bonus', amount: 150 })).record
  assert.deepEqual([typed.values.run, typed.values.origin, typed.values.status], [first.id, 'typed', 'ready'])
  assert.deepEqual((({ added, changed, removed }) => [added, changed, removed])(good(act(w.db, { op: 'pay_gather', month: '2027-01' }, 'person', {}))), [0, 0, 0])
  const no = w.put('pay_run', first.id, { status: 'ok' })
  assert.deepEqual([code(no), no.refs, no.codes.length], ['not_ready', [lucie], 4])
  good(w.put('staff', lucie, { payref: '=M;3' }))
  for (const [kind, title] of [['cp', 'AB-CP'], ['ot25', 'HS-25'], ['ot50', 'HS-50'], ['bonus', 'EV-PRIME']]) w.id('pay_code', { kind, title })
  assert.equal(code(w.add('pay_code', { kind: 'cp', title: 'x' })), 'code')
  assert.equal(code(w.put('pay_run', first.id, { status: 'ok' }, 'agent')), 'person_only')
  good(w.put('pay_run', first.id, { status: 'ok' }))
  assert.equal(code(w.put('pay_item', typed.id, { amount: 1 })), 'closed_month')
  assert.equal(code(act(w.db, { op: 'pay_gather', month: '2027-01' }, 'person', {})), 'closed_month')
  const T = teamTool({ resolve: () => ({ ok: true, db: w.db }) })
  const file = good(await T.execute({ op: 'pay_file', about: { id: first.id } }))
  assert.equal(file.name, 'paie-2027-01-v1.csv')
  assert.deepEqual(file.text.trim().split('\n').sort(), ['"M;3";AB-CP;2;;2027-01', 'M002;EV-PRIME;;150;2027-01', 'M002;HS-25;8;;2027-01', 'M002;HS-50;2;;2027-01', 'matricule;code;quantite;montant;mois'])
  good(w.put('pay_run', first.id, { status: 'sent' })); good(w.put('pay_run', first.id, { status: 'open' }))
  assert.equal(w.get('pay_run', first.id).version, 2)
  good(act(w.db, { op: 'pay_gather', month: '2027-02' }, 'person', {}))
  const odd = good(w.add('pay_item', { title: 'Prime', staff: karim, kind: 'bonus', amount: 1500, run: w.db.list('pay_run').find((r) => r.values.month === '2027-02').id })).record
  assert.equal(odd.values.status, 'check')
  assert.equal(code(w.put('pay_item', odd.id, { status: 'ready' }, 'agent')), 'person_only')
  assert.equal((await T.execute({ op: 'leave_earn', about: {} })).error, 'invalid')
})

test('the numbers under it', () => {
  assert.deepEqual([overtimeOf(35), overtimeOf(39), overtimeOf(45.5), overtimeOf(20, 24)], [{ ot25: 0, ot50: 0 }, { ot25: 4, ot50: 0 }, { ot25: 8, ot50: 2.5 }, { ot25: 0, ot50: 0 }])
  assert.deepEqual(weeksOf('2027-01').map((x) => x[1]), ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31'])
  assert.equal(payFile({ month: '2027-01', items: [{ staff: 'a', kind: 'cp', quantity: 2.5, status: 'ready' }, { staff: 'a', kind: 'cp', quantity: 1, status: 'out' }], staff: [{ id: 'a', payref: 'M1' }], codes: [{ kind: 'cp', title: 'CP' }] }).split('\n')[1], 'M1;CP;2,5;;2027-01')
})

test('a table of the same name that somebody made is left alone, and a base with old projects is brought up to date', () => {
  const service = makeService({ dir: join(root, 'w' + n++) })
  const own = good(service.create({ name: 'Mine', by: 'person' }))
  const db = own.db ?? service.byId(own.id).db
  good(db.addObject({ key: 'time_entry', label: 'T', title: 'title', fields: [{ key: 'title', type: 'text', label: 'Name' }, { key: 'hours', type: 'number', label: 'Hours' }] }, 'person'))
  good(createRow(db, 'time_entry', { title: 'A', hours: 99 }, 'person'))
  assert.equal(code(act(db, { op: 'pay_gather', month: '2027-01' }, 'person', {})), 'no_module')
  const w = world('people')
  good(projectsDoor(w.service).link({ lang: 'fr' }))
  good(installShipped(w.service, { id: 'time', snapshots: pathsOf(w.service.dir).snapshots }))
})

test('a team member makes a gesture only with the right on its table', () => {
  const w = world('payroll', 'leave')
  good(w.db.setProfiles([{ id: 'member', label: 'M', grants: [{ object: 'time_off', do: ['read', 'create'] }] }, { id: 'pay', label: 'P', grants: [{ object: 'pay_item', do: ['read', 'create'] }] }], 'person'))
  const door = (role) => makeApi({ service: w.service }).as({ kind: 'member', role, id: 'm1' })
  assert.equal(door('member').team({ op: 'pay_gather', month: '2027-01' }).error, 'forbidden')
  assert.equal(door('member').team({ op: 'nope' }).error, 'invalid')
  good(door('pay').team({ op: 'pay_gather', month: '2027-01' }, { via: 'page' }))
})

test('a table opens on a view its app draws: an employee has no schedule in Payroll', () => {
  const src = readFileSync(new URL('./screens/app.js', import.meta.url), 'utf8')
  const first = (more) => new Function('MORE_VIEWS', 'VIEWS', 'vf', /^const viewsOf = .*$/m.exec(src)[0] + '\n' + /^const firstView = .*$/m.exec(src)[0] + '\nreturn firstView')(more, { list: 1, report: 1, ...more }, () => [])
  const staff = { key: 'staff', off: [], dview: 'planning' }
  assert.equal(first({})(staff), 'list')
  assert.equal(first({ planning: { fits: (d) => d.key === 'staff' } })(staff), 'planning')
  assert.match(src, /S\.view = firstView\(D\(\)\)/)
})

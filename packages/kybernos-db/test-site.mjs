// What of an app is published, on real SQLite: the copy that is shown, the hour an article waits for, the fields that stay at home, the files for a host of static pages, and what a visitor may do.
//
//   node packages/kybernos-db/test-site.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { changeRow, createRow, removeRow } from './modules/appointments.mjs'
import { pathsOf } from './modules/host.mjs'
import { installShipped } from './modules/shipped.mjs'
import { siteHandler } from './routes.mjs'
import { SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
import { sessionSource } from './session-guard.mjs'
import { makeSite } from './web/register.mjs'

sessionSource.secret = () => SESSION_SECRET
const root = mkdtempSync(join(tmpdir(), 'kb-site-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const code = (r) => { assert.equal(r.ok, false, JSON.stringify(r)); return r.error }
let n = 0
const MON = '2027-02-01'

function world (...modules) {
  const dir = join(root, 'w' + n++)
  const service = makeService({ dir: join(dir, 'dbs') })
  let id
  for (const m of modules) id = good(installShipped(service, { id: m, lang: 'fr', snapshots: pathsOf(service.dir).snapshots })).db
  const db = service.byId(id).db
  const at = { date: '2027-01-25', minutes: 600 }
  const make = (more) => makeSite({ service, file: join(dir, 'site.json'), folder: join(dir, 'apps'), now: () => at, ...more })
  const site = make()
  const add = (o, v) => good(createRow(db, o, v, 'person')).record.id
  const act = (op, more) => site.act({ db: id, op, ...more })
  const page = (path) => good(site.view({ db: id, path })).html
  return { dir, service, db, id, at, make, site, add, act, page, read: () => good(site.read({ db: id })), state: (r) => good(site.read({ db: id })).records[r]?.state ?? 'off', set: (o, r, v) => good(changeRow(db, o, r, v, 'person')) }
}

test('each module stands alone', () => {
  for (const [m, tables] of [['website', ['site_page']], ['blog', ['blog_post']], ['forms', ['form', 'form_question', 'form_answer']]]) {
    const keys = world(m).db.objects().map((o) => o.key)
    for (const t of tables) assert.ok(keys.includes(t), t)
    assert.equal(['site_page', 'blog_post', 'form', 'staff'].filter((k) => keys.includes(k)).length, 1, m)
  }
})

test('visitors see the copy that was published, until it is published again', () => {
  const w = world('website')
  const p = w.add('site_page', { title: 'Accueil', path: '/', html: '<h1>Bonjour</h1>', menu: true })
  assert.equal(w.state(p), 'off')
  assert.ok(!w.page('/').includes('Bonjour'))
  good(w.act('publish', { object: 'site_page', id: p }))
  assert.equal(w.db.get('site_page', p).values.status, 'live')
  assert.equal(w.state(p), 'live')
  w.set('site_page', p, { html: '<h1>Bonsoir</h1>' })
  assert.equal(w.state(p), 'changed')
  assert.ok(w.page('/').includes('Bonjour'))
  assert.ok(good(w.site.view({ db: w.id, object: 'site_page', id: p })).html.includes('Bonsoir'))
  good(w.act('publish', { object: 'site_page', id: p }))
  assert.ok(w.page('/').includes('Bonsoir'))
  // it is kept in a file, and read back
  assert.ok(good(w.make().view({ db: w.id, path: '/' })).html.includes('Bonsoir'))
  good(w.act('unpublish', { object: 'site_page', id: p }))
  assert.equal(w.db.get('site_page', p).values.status, 'draft')
  assert.ok(!w.page('/').includes('Bonsoir'))
})

test('two pages never share an address, and a page leaves the addresses of the other modules alone', () => {
  const w = world('website')
  const [a, b, c] = [['Tarifs', '/tarifs'], ['Prix', 'Tarifs'], ['Blog', '/blog']].map(([title, path]) => w.add('site_page', { title, path, html: '<p>x</p>' }))
  good(w.act('publish', { object: 'site_page', id: a }))
  assert.equal(code(w.act('publish', { object: 'site_page', id: b })), 'address')
  assert.equal(code(w.act('publish', { object: 'site_page', id: c })), 'address')
  assert.equal(w.db.get('site_page', b).values.status ?? 'draft', 'draft')
})

test('an article waits for its day and its hour, and goes out as it was when it was planned', () => {
  const w = world('blog')
  const a = w.add('blog_post', { title: 'Les soins d’hiver', body: 'Premier **texte**', sources: 'note privée' })
  assert.equal(code(w.act('schedule', { id: a, at: '2027-01-25T10:00' })), 'time')
  assert.equal(code(w.act('schedule', { id: a, at: 'demain' })), 'time')
  good(w.act('schedule', { id: a, at: '2027-01-26T09:30' }))
  assert.equal(w.read().records[a].on, '2027-01-26T09:30')
  assert.equal(w.db.get('blog_post', a).values.status, 'sched')
  w.set('blog_post', a, { body: 'Pas fini' })
  w.at.date = '2027-01-26'; w.at.minutes = 569; w.site.tick()
  assert.equal(w.db.get('blog_post', a).values.status, 'sched')
  w.at.minutes = 570; w.site.tick()
  assert.equal(w.db.get('blog_post', a).values.status, 'live')
  const path = w.read().records[a].path
  assert.equal(path, '/blog/les-soins-d-hiver')
  assert.ok(w.page(path).includes('<strong>texte</strong>'))
  assert.ok(!w.page(path).includes('note privée') && !w.page(path).includes('Pas fini'))
  assert.equal(w.state(a), 'changed')
  // a link somebody has keeps working when the title changes; two articles with one title have two addresses
  w.set('blog_post', a, { title: 'Autre titre' })
  assert.equal(good(w.act('publish', { object: 'blog_post', id: a })).records[a].path, path)
  const b = w.add('blog_post', { title: 'Les soins d’hiver', body: 'x' })
  assert.equal(good(w.act('publish', { object: 'blog_post', id: b })).records[b].path, path + '-2')
  const c = w.add('blog_post', { title: 'C', body: 'x' })
  good(w.act('schedule', { id: c, at: '2027-02-01T08:00' })); good(w.act('unschedule', { id: c }))
  w.at.date = '2027-02-02'; w.site.tick()
  assert.equal(w.db.get('blog_post', c).values.status, 'draft')
})

test('the site follows the status, whoever writes it', () => {
  const w = world('blog', 'website', 'forms')
  const a = w.add('blog_post', { title: 'Un', body: 'x', status: 'sched', date: '2027-01-26' })
  assert.equal(w.read().records[a].on, '2027-01-26T08:00')
  w.at.date = '2027-01-26'; w.site.tick()
  assert.equal(w.db.get('blog_post', a).values.status, 'live')
  w.set('blog_post', a, { status: 'draft' })
  assert.equal(w.state(a), 'off')
  const p = w.add('site_page', { title: 'Accueil', path: '/', html: '<p>x</p>', status: 'live' }), q = w.add('site_page', { title: 'Autre', path: '/', html: '<p>y</p>', status: 'live' })
  assert.equal([w.state(p), w.state(q)].sort().join(), 'live,off')
  assert.ok(Object.values(w.read().records).some((x) => x.state === 'off' && x.why === 'address'))
  for (const id of [p, q]) good(removeRow(w.db, 'site_page', id, 'person'))
  assert.deepEqual(w.read().paths, [])
  const f = w.add('form', { title: 'Vide', status: 'live' })
  assert.equal(w.read().records[f].why, 'no_question')
})

test('a form takes answers in the trial: what is asked is checked, a contact is made only if wanted, a quiz is marked', () => {
  const w = world('forms')
  const f = w.add('form', { title: 'Devis', kind: 'quiz', after: 'contact', thanks: 'Merci !' })
  assert.equal(code(w.act('publish', { object: 'form', id: f })), 'no_question')
  const ask = (title, kind, more) => w.add('form_question', { title, kind, form: f, ...more })
  ask('Ton nom', 'short', { must: true, order: 1 }); ask('E-mail', 'email', { order: 2 }); ask('Capitale ?', 'one', { order: 3, choices: 'Paris\nLyon', answer: 'Paris' }); ask('Une île', 'short', { order: 4, answer: 'Zanzibar' })
  assert.equal(code(w.site.visit({ db: w.id, form: f, answers: { q0: 'Ada' } })), 'missing')
  good(w.act('publish', { object: 'form', id: f }))
  assert.ok(!w.page('/f/devis').includes('Zanzibar') && w.page('/f/devis').includes('Capitale'))
  assert.equal(code(w.site.visit({ db: w.id, form: f, answers: { q1: 'a@b.fr' } })), 'required')
  assert.equal(code(w.site.visit({ db: w.id, form: f, answers: { q0: 'Ada', q1: 'non' } })), 'email')
  assert.equal(good(w.site.visit({ db: w.id, form: f, answers: { q0: 'Ada', q1: 'ada@b.fr', q2: 'Paris', q9: 'x' } })).said, 'Merci !')
  good(w.site.visit({ db: w.id, form: f, answers: { q0: 'Ada', q1: 'ADA@b.fr', q2: 'Rome' } }))
  const got = w.db.list('form_answer').map((r) => r.values)
  assert.deepEqual(got.map((v) => v.score).sort(), ['0 / 2', '1 / 2'])
  assert.ok(got.every((v) => v.status === 'new' && v.title === 'Ada') && !got.some((v) => v.answers.includes('Rome')))
  if (w.db.objects().some((o) => o.key === 'contact')) assert.equal(w.db.list('contact').length, 1)
})

test('a service is booked at a free time only, and the hidden fields stay hidden', () => {
  const w = world('appointments', 'website')
  const sarah = w.add('staff', { title: 'Sarah', status: 'active', hours: 'lun-ven 9h-12h' })
  const cut = w.add('service', { title: 'Coupe', status: 'live', duration: 60, price: 45, staff: [sarah] })
  assert.equal(code(w.site.visit({ db: w.id, slots: cut, date: MON })), 'missing')
  good(w.act('publish', { object: 'service' }))
  assert.ok(w.page('/rdv').includes('45'))
  good(w.act('field', { object: 'service', field: 'price' }))
  assert.ok(!w.page('/rdv').includes('45'))
  assert.equal(code(w.act('field', { object: 'service', field: 'title' })), 'invalid')
  assert.deepEqual(good(w.site.visit({ db: w.id, slots: cut, date: MON })).times.slice(0, 1), ['09:00'])
  const book = (v) => w.site.visit({ db: w.id, book: { service: cut, date: MON, time: '09:00', name: 'Ada', email: 'ada@b.fr', ...v } })
  assert.equal(code(book({ email: 'x' })), 'email')
  assert.equal(code(book({ time: '03:00' })), 'taken')
  good(book())
  assert.equal(code(book()), 'taken')
  const [a] = w.db.list('appointment').map((r) => r.values)
  assert.deepEqual([a.status, a.source, a.staff], ['pending', 'online', sarah])
})

test('the files for the host: what needs an answer is left out and said, links and pictures are of the folder', () => {
  const w = world('website', 'blog', 'forms')
  assert.equal(code(w.act('export')), 'empty')
  const png = w.db.attach(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), { name: 'a.png', type: 'image/png' })
  assert.equal(png.ok, true, JSON.stringify(png))
  const p = w.add('site_page', { title: 'Accueil', path: '/', html: '<a href="/tarifs">Tarifs</a><kybernos-bloc type="blog"></kybernos-bloc>', menu: true })
  const q = w.add('site_page', { title: 'Tarifs', path: '/tarifs', html: '<p>10</p>', menu: true })
  const a = w.add('blog_post', { title: 'Un', body: 'x', cover: [png.file] })
  const f = w.add('form', { title: 'Devis' }); w.add('form_question', { title: 'Nom', form: f })
  for (const [object, id] of [['site_page', p], ['site_page', q], ['blog_post', a], ['form', f]]) good(w.act('publish', { object, id }))
  const r = good(w.act('export'))
  const names = readdirSync(r.dir).sort()
  assert.deepEqual(names.filter((x) => x.endsWith('.html')), ['blog-un.html', 'blog.html', 'index.html', 'tarifs.html'])
  assert.equal(names.filter((x) => x.startsWith('img-')).length, 1)
  assert.deepEqual(r.left, ['form'])
  assert.match(r.slug, /^[a-z0-9-]{1,32}$/)
  const home = readFileSync(join(r.dir, 'index.html'), 'utf8')
  assert.ok(home.includes('href="tarifs.html"') && home.includes('blog-un.html') && !/href="\/(tarifs|blog)/.test(home))
  good(w.act('unpublish', { object: 'site_page', id: q })); good(w.act('export'))
  assert.ok(!existsSync(join(r.dir, 'tarifs.html')))
})

test('somebody whose rights are limited publishes only what they may change', () => {
  const w = world('website')
  const p = w.add('site_page', { title: 'Accueil', path: '/', html: '<h1>Bonjour</h1>' })
  let verdict = { ok: false, code: 'forbidden' }
  const limited = { ...w.db, limited: true, may: () => verdict, objects: () => w.db.objects(), list: (...a) => w.db.list(...a), get: (...a) => w.db.get(...a) }
  const site = w.make({ service: { byId: (id) => (id === w.id ? { ok: true, db: limited } : w.service.byId(id)), list: () => w.service.list() }, owner: w.service })
  const act = (op, more) => site.act({ db: w.id, op, ...more })
  assert.equal(code(act('publish', { object: 'site_page', id: p })), 'forbidden')
  for (const op of ['site', 'export']) assert.equal(code(act(op, { name: 'x' })), 'forbidden')
  verdict = 'allow'
  good(act('publish', { object: 'site_page', id: p }))
})

test('a page is served without an origin: its scripts reach nothing of the computer', async () => {
  const w = world('website')
  const p = w.add('site_page', { title: 'Accueil', path: '/', html: '<h1>Bonjour</h1>' })
  good(w.act('publish', { object: 'site_page', id: p }))
  const ask = async (url, headers) => { const out = {}; await siteHandler(w.site)({ url, method: 'GET', socket: { localPort: 3080 }, headers: { host: '127.0.0.1:3080', ...browserHeaders(), ...headers } }, { setHeader () {}, writeHead (s, h) { out.status = s; out.headers = h }, end (b) { out.body = String(b) } }); return out }
  const r = await ask('/kybernos-db/site-view?db=' + w.id + '&path=/')
  assert.equal(r.status, 200, JSON.stringify(r).slice(0, 300))
  assert.match(r.headers['content-security-policy'], /^sandbox allow-scripts allow-forms; default-src 'none'.*form-action 'none'/)
  assert.ok(!r.headers['content-security-policy'].includes('allow-same-origin') && !r.headers['content-security-policy'].includes('connect-src'))
  assert.notEqual((await ask('/kybernos-db/site-view?db=' + w.id + '&path=/', { origin: 'http://evil.example' })).status, 200)
})

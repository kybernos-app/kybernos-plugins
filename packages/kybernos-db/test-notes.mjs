// The Notes module: its tables (modules/notes.json), the notes a person keeps for themselves (access/guard.mjs), and its page (screens/notes.html, notes*.js, notes.css).
// Real SQLite in a temp folder.
//
//   node packages/kybernos-db/test-notes.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-notes-'))
process.env.DSH_HOME = join(root, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { makeService } = await import('./agent/service.mjs')
const { makeAccess } = await import('./access/index.mjs')
const { makeApi } = await import('./api.mjs')
const { ensureBusiness } = await import('./modules/engine.mjs')
const { pathsOf } = await import('./modules/host.mjs')
const { makeScreenComments } = await import('./screen-comments.mjs')
const { NOTES, installShipped } = await import('./modules/shipped.mjs')
test.after(() => rmSync(root, { recursive: true, force: true }))

const OWNER = 'owner-00000000', NORA = 'nora-00000000', SAM = 'sam-00000000'
let n = 0
/** A base with Notes, where Nora and Sam may do everything on notes and boards. */
const world = (on = true) => {
  const home = join(root, 'w' + n++), service = makeService({ dir: join(home, 'kybernos-db', 'dbs') }), paths = pathsOf(service.dir)
  const base = ensureBusiness({ service, file: paths.business, lang: 'en' }), db = base.db
  const old = db.create('note', { body: 'Written before the module' }, 'person', { via: 'page', person: { id: SAM } }).record.id
  const put = installShipped(service, { id: NOTES, lang: 'en', snapshots: paths.snapshots })
  assert.equal(put.ok, true, JSON.stringify(put))
  const access = makeAccess({ file: join(home, 'kybernos-db', 'rights.json'), account: () => ({ id: OWNER, name: 'Owner' }), seat: (req) => ({ owner: req.id === OWNER, person: { id: req.id } }), signer: () => ({ via: 'chat' }) })
  const grants = ['note', 'note_board', 'contact'].map((object) => ({ db: base.id, object, see: 'yes', create: 'yes', edit: 'yes', delete: 'yes' }))
  const policy = { on, roles: [{ id: 'writer', label: 'Writer', grants }], profiles: [{ id: 'team', label: 'Team', roles: ['writer'] }], people: [NORA, SAM].map((id) => ({ id, name: id, profiles: ['team'] })), agents: { default: ['team'], named: [] } }
  const saved = access.save({ id: OWNER }, { policy, revision: 'none' }); assert.equal(saved.ok, true, JSON.stringify(saved))
  const seen = access.guardService(service), api = makeApi({ service: seen })
  const as = (id, call, q) => access.asPage({ id }, () => api[call]({ db: base.id, ...q }))
  const row = (object, values, by) => { const r = db.create(object, values, 'person', { via: 'page', person: { id: by } }); assert.equal(r.ok, true, JSON.stringify(r)); return r.record.id }
  return { db, base, service, seen, access, as, row, old, paths }
}
const names = (r, f = 'body') => { assert.equal(r.ok, true, JSON.stringify(r)); return r.records.map((x) => x.values[f]).sort() }

test('the module adds the whiteboards and the fields of a page to the notes already there, and changes nothing when asked again', () => {
  const w = world(), note = w.db.objects().find((o) => o.key === 'note')
  assert.deepEqual(['body', 'contact', 'kind', 'book', 'scope', 'day', 'tags', 'text', 'about', 'cover', 'files'].filter((k) => !note.fields.some((f) => f.key === k)), [])
  assert.ok(w.db.objects().some((o) => o.key === 'note_board'))
  assert.equal(w.db.get('note', w.old).values.body, 'Written before the module')
  assert.deepEqual(installShipped(w.service, { id: NOTES, lang: 'en', snapshots: w.paths.snapshots }).installed, [])
})

test('a note or a board kept for oneself is not shown to somebody else of the team, by any door', () => {
  const w = world()
  const mine = w.row('note', { body: 'Mine', scope: 'me' }, NORA), ours = w.row('note', { body: 'Ours', scope: 'team' }, NORA)
  w.row('note_board', { title: 'My board', scope: 'me' }, NORA); w.row('note_board', { title: 'Our board', scope: 'team' }, NORA)
  assert.deepEqual(names(w.as(NORA, 'records', { object: 'note' })), ['Mine', 'Ours', 'Written before the module'])
  assert.deepEqual(names(w.as(SAM, 'records', { object: 'note' })), ['Ours', 'Written before the module'], 'a note without a choice stays the note of everybody')
  assert.deepEqual(names(w.as(SAM, 'records', { object: 'note_board' }), 'title'), ['Our board'])
  const write = (id, by, values) => w.as(by, 'write', { object: 'note', op: 'update', id, values })
  assert.equal(write(mine, SAM, { body: 'Taken' }).ok, false)
  assert.equal(write(ours, SAM, { body: 'Ours too' }).ok, true)
  assert.equal(w.as(SAM, 'write', { object: 'note', op: 'delete', id: mine }).ok, false)
  assert.equal(w.db.get('note', mine).values.body, 'Mine')
  assert.equal(write(mine, NORA, { scope: 'team' }).ok, true)
  assert.ok(names(w.as(SAM, 'records', { object: 'note' })).includes('Mine'), 'shared by its author, it is there')
  const told = JSON.stringify(w.as(SAM, 'journal', { limit: 100 }))
  w.row('note', { body: 'A second secret', scope: 'me' }, NORA)
  assert.doesNotMatch(JSON.stringify(w.as(SAM, 'journal', { limit: 100 })), /A second secret/); assert.equal(typeof told, 'string')
})

test('a kept note is not told by the record it is about either', () => {
  const w = world(), contact = w.row('contact', { name: 'Claire' }, OWNER)
  w.row('note', { body: 'About Claire, private', scope: 'me', contact }, NORA); w.row('note', { body: 'About Claire, shared', scope: 'team', contact }, NORA)
  const links = (id) => JSON.stringify(w.as(id, 'links', { object: 'contact', id: contact }))
  assert.match(links(NORA), /private/); assert.match(links(SAM), /shared/); assert.doesNotMatch(links(SAM), /private/)
})

test('what is said about a kept note, and its pictures, stay with its author', async () => {
  const w = world(), mine = w.row('note', { body: 'Mine', scope: 'me' }, NORA)
  const comments = makeScreenComments({ service: w.seen, file: join(root, 'c' + n + '.json') })
  const said = await w.access.asPage({ id: NORA }, () => comments.act({ db: w.base.id, op: 'add', at: { object: 'note', record: mine }, text: 'Keep this quiet' })); assert.equal(said.ok, true, JSON.stringify(said))
  const read = async (id) => JSON.stringify((await w.access.asPage({ id }, () => comments.read({ db: w.base.id }))).comments)
  assert.match(await read(NORA), /Keep this quiet/); assert.doesNotMatch(await read(SAM), /Keep this quiet/)
  const up = w.as(NORA, 'upload', { object: 'note', field: 'files', name: 'a.png', type: 'image/png', bytes: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1]) }); assert.equal(up.ok, true, JSON.stringify(up))
  const file = up.value ?? up.file; assert.equal(w.as(NORA, 'write', { object: 'note', op: 'update', id: mine, values: { files: [file].flat() } }).ok, true)
  const open = (id) => w.as(id, 'file', { object: 'note', id: mine, field: 'files', hash: [file].flat()[0].hash }).ok
  assert.deepEqual([open(NORA), open(SAM)], [true, false])
})

test('a text of 100 000 characters is kept whole, a longer one is refused', () => {
  const w = world(), id = w.row('note', { body: 'Long' }, OWNER)
  assert.equal(w.db.update('note', id, { text: 'a'.repeat(100000) }, 'person').ok, true)
  assert.equal(w.db.update('note', id, { text: 'a'.repeat(100001) }, 'person').ok, false)
  assert.equal(w.db.get('note', id).values.text.length, 100000)
})

// ── the page ──
const src = (f) => readFileSync(new URL('./screens/' + f, import.meta.url), 'utf8')
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200, body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]) || 3080, remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const scripts = [...src('notes.html').matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const OURS = ['notes.js', 'notes-graph.js', 'notes-editor.js', 'notes-board.js', 'notes-scene.js'], ours = OURS.map(src).join('\n')

test('the page is served with a session only and holds no script of its own', async () => {
  const r = await get(SCREENS_ROUTE + 'notes.html?app=notes&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-6), [...OURS, 'comment.js'])
  for (const f of [...scripts, 'notes.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'notes.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, and every icon exists', () => {
  assert.doesNotThrow(() => new Script(scripts.map(src).join('\n;\n')))
  const icons = new Set([...src('icons.js').matchAll(/["']([a-z0-9-]+)["']: ?["']</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\bic\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g), ...ours.matchAll(/\bmi\('([a-z0-9-]+)'/g), ...ours.matchAll(/\? '([a-z]+)' : '(?:users)'/g), ...between(src('notes.js'), 'const TYPES', '\n});').matchAll(/'(?:blue|green|teal|orange|purple|gray|pink)', '([a-z-]+)'/g)].map((m) => m[1]))
  assert.ok(asked.size > 30, String(asked.size))
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
})

test('every button has its action', () => {
  const all = scripts.map(src).join('\n')
  const named = new Set([...ours.matchAll(/data-a="([a-zA-Z0-9]+)[:"]/g), ...ours.matchAll(/\bb1\('([a-zA-Z0-9]+)[:']/g), ...ours.matchAll(/\bmi\('[a-z0-9-]+', [^\n]{2,90}?, '([a-z][a-zA-Z0-9]*)[:']/g)].map((m) => m[1]))
  assert.ok(named.size > 60, String(named.size))
  assert.deepEqual([...named].filter((a) => !new RegExp('\\bA\\.' + a + '\\b|(?:^|[\\s{,])' + a + ': (?:async )?(?:\\(|[a-zA-Z_0-9]+ =>|A\\.)|(?:^|[\\s{,])' + a + '\\(', 'm').test(all)), [])
})

test('the text of a note goes through the editor without a change, empty lines apart', () => {
  const s = src('notes.js'), body = between(s, 'const LNK', '\n') + '\n' + between(s, 'function toB(md)', '\n}\n') + '\n}\n' + between(s, 'const ofB =', '\n')
  const { toB, ofB } = runInNewContext(body + '; ({ toB, ofB })')
  const md = ['Plain **bold** *it* ==mark== [[contact/01HZZZZZZZZZZZZZZZZZZZZZZZ]]', '# One', '## Two', '- a', '1. first', '- [ ] to do', '- [x] done', '> [!] remember', '> quoted', '---', '![[photo:' + 'a'.repeat(64) + ']] a caption', '{{orders:01HZZZZZZZZZZZZZZZZZZZZZZZ}}', '{{board:01HZZZZZZZZZZZZZZZZZZZZZZZ}}', '| a | b |\n|---|---|\n| 1 | 2 |', 'end'].join('\n')
  assert.equal(toB(md).map(ofB).join('\n'), md)
})

// The screens of the Skills app (screens/skills.html, skills.js, skills-kaby.js): the page is served by the same rule as the others, what it names exists, it asks only for routes that are there, every refusal
// of kybernos-skills has a sentence, the settings are a table of one record, and the activity log reads the journal of the skills.
//
//   node packages/kybernos-db/test-skills-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-skills-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]) || 3080, remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('skills.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const ours = src('skills.js') + src('skills-kaby.js')

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'skills.html?app=skills&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-4), ['skills.js', 'kaby.js', 'skills-kaby.js', 'comment.js'])
  for (const f of [...scripts, 'skills.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'skills.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, and every icon exists', () => {
  assert.doesNotThrow(() => new Script(scripts.map(src).join('\n;\n')))
  const icons = new Set(scripts.flatMap((f) => [...src(f).matchAll(/^\s*'([a-z0-9-]+)': '</gm)].map((m) => m[1])).concat([...src('icons.js').matchAll(/["']([a-z0-9-]+)["']: ?["']</g)].map((m) => m[1])))
  const asked = new Set([...ours.matchAll(/\bic\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g), ...ours.matchAll(/pill1\('p\w+', '([a-z0-9-]+)'/g), ...ours.matchAll(/icon: '([a-z0-9-]+)'/g)].map((m) => m[1]))
  assert.ok(asked.size > 15)
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
})

test('every button has its action', () => {
  const all = scripts.map(src).join('\n')
  const named = new Set([...ours.matchAll(/data-a="([a-zA-Z0-9]+)[:"]/g), ...ours.matchAll(/\bb1\('([a-zA-Z0-9]+)[:']/g)].map((m) => m[1]))
  assert.ok(named.size > 40, String(named.size))
  assert.deepEqual([...named].filter((a) => !new RegExp('\\bA\\.' + a + '\\b|(?:^|[\\s{,])' + a + ': (?:async )?(?:\\(|[a-z_]+ =>|A\\.)|(?:^|[\\s{,])' + a + '\\(', 'm').test(all)), [])
})

test('every gesture drawn by a shared script has its action on this page too: the shelves of the catalogue once had theirs in the HelpDesk only', () => {
  const all = scripts.map(src).join('\n')
  const drawn = new Set([...all.matchAll(/data-a="([a-zA-Z0-9]+)[:"]/g)].map((m) => m[1]))
  assert.ok(drawn.size > 100 && drawn.has('chan'), String(drawn.size))
  assert.deepEqual([...drawn].filter((a) => !new RegExp('\\bA\\.' + a + '\\b\\s*(?:=|\\?)|(?:^|[\\s{,])' + a + '(?:: |\\([^)]*\\) ?\\{)', 'm').test(all)), [])
  // the shelf is a field of the table, whatever its name
  const calls = []
  const chan = runInNewContext('(' + between(src('smart.js'), 'chan: v =>', ', flag:').slice('chan: '.length) + ')', { smart: () => ({ seg: ['src'] }), setF: (...a) => calls.push(a) })
  chan('Équipe'); chan('')
  assert.equal(JSON.stringify(calls), JSON.stringify([['src', ['src', '=', 'Équipe']], ['src', null]]))
})

test('the two buttons of the catalogue keep their name when they are drawn as icons', () => {
  for (const a of ['kimp', 'kscout']) assert.match(src('skills.js'), new RegExp('data-a="' + a + '" title="\\$\\{\\w+\\}" aria-label="\\$\\{\\w+\\}"'))
})

test('it asks only for routes that kybernos-skills and kybernos-cloud serve', () => {
  const host = read('../kybernos-skills/index.js')
  const paths = new Set([...ours.matchAll(/HERE \+ '([a-z/-]+)'/g)].map((m) => m[1]))
  assert.ok(paths.size > 30, String(paths.size))
  assert.deepEqual([...paths].filter((p) => p !== 'cover/' && !host.includes("'/kybernos-skills/" + p + "'")), [])
})

test('every refusal it can meet has a sentence, in both languages', () => {
  const say = between(src('skills.js'), 'const SAY', 'const sayS')
  const have = new Set([...say.matchAll(/([a-z_]+): fe\(/g)].map((m) => m[1]))
  const host = ['skill-app.mjs', 'skill-desk.mjs', 'learned.mjs', 'index.js'].map((f) => read('../kybernos-skills/' + f)).join('\n')
  const codes = new Set([...host.matchAll(/\berror: '([a-z_]+)'/g)].map((m) => m[1]))
  // `rule` opens a dialog that names the rule. The others are what a wrong request gets, which this page does not send, or a folder in a state only a person can make by hand: the page then says that it did not work, with the code.
  const plain = new Set(['rule', 'active_required', 'double_marker', 'path_outside_root', 'real_path_outside_root', 'tar_missing', 'copy_incomplete', 'bad_name', 'bad_root', 'bad_path', 'bad_target', 'get_required', 'post_required', 'request_failed', 'origin_refused', 'root_missing', 'skill_not_in_registry', 'no_cover', 'cover_unreadable', 'bad_op', 'no_lessons', 'already_proposed', 'not_improvable',
    // said to the agent whose change cannot be made, never to the page
    'bad_edit', 'edit_not_found', 'edit_twice', 'too_many_edits'])
  assert.deepEqual([...codes].filter((c) => !have.has(c) && !plain.has(c)), [])
})

test('the settings are a table of one record, opened at once, and no list of it is drawn', () => {
  const app = src('app.js')
  const oneOf = runInNewContext('(LAY) => { ' + between(app, 'const oneOf =', '\n') + '; return oneOf }')({ settings: { single: true }, bug: {} })
  assert.deepEqual([oneOf({ key: 'settings' }), oneOf({ key: 'bug' }), oneOf(null)], [true, false, false])
  assert.match(src('skills.js'), /settings: \{[^\n]*single: true/)
  const others = scripts.filter((f) => !['skills.js', 'app.js'].includes(f)).map(src).join('\n')
  assert.doesNotMatch(others, /single: true/)
})

test('the activity log has the journal of the skills, for an administrator, and every act it can hold has a word', () => {
  const log = src('activity.js')
  assert.ok(log.indexOf("fetch('/kybernos-skills/learned/journal") > log.indexOf('if (!YOU?.administrator) return l;'))
  const words = between(log, 'const SKILLED = {', '};')
  const host = read('../kybernos-skills/learned.mjs') + read('../kybernos-skills/skill-app.mjs')
  const acts = new Set([...host.matchAll(/\bact: '([a-z]+)'/g), ...host.matchAll(/\bnote\('([a-z]+)'/g)].map((m) => m[1]))
  assert.ok(acts.size > 8, String(acts.size))
  assert.deepEqual([...acts].filter((a) => !words.includes(a + ':')), [])
  assert.deepEqual([...acts].filter((a) => !between(src('skills.js'), 'const ACTS', ']];').includes("'" + a + "'")), [])
})

test('Kaby is asked in the one window of all the apps: no panel of its own, no model called from the page or its host', () => {
  assert.doesNotMatch(src('skills-kaby.js'), /createElement|innerHTML|'kb1'|\/app\/kaby/)
  for (const f of ['skill-app.mjs', 'index.js']) assert.doesNotMatch(read('../kybernos-skills/' + f), /skill-kaby|ask-once|app\/kaby/)
  const calls = []; const asked = []; let chat = true
  const row = { name: 'c_1', title: 'Site <report>' }
  const box = { SIDES: {}, A: {}, S: { dirty: false }, SK: { seen: [{ id: 'f1', label: 'a quote' }] }, KW: { open: true, ask: null, side: 'snew' }, BR: null, HERE: '/h/', K: () => ({ name: 'T', rows: [row] }), rec: (k, n) => (n === 'c_1' ? row : null), to1: (k, n) => 'openRec:' + n,
    fe: (fr, en) => en, h: (x) => String(x).replace(/</g, '&lt;'), toast: (t) => calls.push(['toast', t]), kaby: (o) => { calls.push(o); return chat }, askKaby: (t) => asked.push(t), live: () => ({ name: 'pdf', title: 'PDF' }), lock: () => false, call: (...a) => calls.push(a), drawKw: () => calls.push('draw') }
  runInNewContext(src('skills-kaby.js') + '\nthis.heard = kHeard', box)
  box.A.knew(); box.A.kimp(); box.A.kedit(); box.A.kwhat('f1')
  assert.deepEqual(calls.filter((c) => c.side).map((c) => c.side), ['snew', 'simp', 'sedit', 'snew'])
  assert.match(calls[2].text, /“PDF” \(pdf\)/)
  assert.match(calls.at(-1).text, /a quote$/)
  assert.equal(asked.length, 0)
  chat = false; box.A.knew()
  assert.equal(asked.length, 1, 'without the window a new chat gets the words')
  assert.match(src('skills.js'), /const newChat = [^\n]*__KB_ASK__[^\n]*\nA\.use = n => newChat\(/, '« Use » opens an ordinary chat, not the one about the skills')
  box.heard(new Set(['c_1'])); assert.equal(box.KW.side, 'snew', 'what was already there is not news')
  box.heard(new Set()); assert.equal(box.KW.side, 'sready')
  assert.match(box.SIDES.sready(), /Site &lt;report>[\s\S]*openRec:c_1/)
  box.S = { dirty: true, name: 'pdf' }; const n = calls.length; box.A.knew()
  assert.deepEqual([calls.length - n, calls.at(-1)[0]], [1, 'toast'], 'what was typed on the page is saved first')
})

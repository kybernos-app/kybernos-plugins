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
const ours = src('skills-team.js') + src('skills.js') + src('skills-kaby.js')

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'skills.html?app=skills&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-5), ['skills-team.js', 'skills.js', 'kaby.js', 'skills-kaby.js', 'comment.js'])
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

test('the Skills screen never draws the sparkles icon, and its app icon is an authorised one', () => {
  for (const f of ['skills.html', 'skills.js', 'skills-team.js', 'skills-kaby.js', 'skills.css']) assert.doesNotMatch(src(f), /sparkles/i, f)
  const skillsApp = between(src('model.js'), 'SCREEN_APPS.skills = {', '};')
  assert.doesNotMatch(skillsApp, /sparkles/i)
  assert.match(skillsApp, /icon: 'book-open'/)
  // the table icon and the rail entry follow the same authorised icon
  assert.match(src('skills.js'), /icon: 'book-open'/)
  assert.match(src('skills.js'), /\['Skills', K\('skill'\)\.icon, K\('skill'\)\.name\]/)
})

test('every signalled description carries its full text as a tooltip, in two readable lines', () => {
  assert.match(src('skills.js'), /<small title="\$\{h\(r\.desc\)\}">\$\{h\(r\.desc\)\}<\/small>/)
  assert.match(src('skills.css'), /\.t2>small\{[^}]*-webkit-line-clamp:2[^}]*overflow-wrap:anywhere/)
})

test('a code block in a skill body stays in its frame and wraps its long lines', () => {
  const css = src('skills.css')
  assert.match(css, /\.md\{[^}]*min-width:0[^}]*max-width:min\(76ch,100%\)/)
  const pre = css.match(/\.md pre\{([^}]*)\}/)
  assert.ok(pre, 'the .md pre rule is present')
  assert.match(pre[1], /max-width:100%/)
  assert.match(pre[1], /overflow-x:auto/)
  assert.match(pre[1], /white-space:pre-wrap/)
  assert.match(pre[1], /overflow-wrap:anywhere/)
  assert.match(css, /\.md pre code\{white-space:inherit\}/)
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

test('the menu, the Applications page and every link open these screens: no way back to the page they replace', () => {
  const core = read('../../sources/kybernos-plugin-client/21-satellite-pages-themes-skills.js')
  const view = between(core, 'const KbSkillsView =', '// Unified bar')
  assert.ok(view.indexOf('h(screens, { chat: kbScreenChat(props) })') > 0 && view.indexOf('h(screens,') < view.indexOf('h(SkillsMount'))
  assert.match(read('./client.js'), /id: 'skills', [^\n]*over: 14, view: 'skills'/, 'one card on the Applications page, the one of the core')
  assert.doesNotMatch(ours, /__KB_OPEN__'\)\?\.\(\{ view: 'skills'/)
})

/** skills-team.js on its own, with what it reads of the page around it. */
const team = (over = {}) => {
  const calls = []; const said = []
  const box = { LANG: 'en', fe: (fr, en) => en, SK: { team: { role: 'admin' }, queue: [], props: new Map(), mine: [] }, S: { dt: 'T', name: null, draft: null }, A: {}, CLOUD: '/c/', params: (o) => '?' + new URLSearchParams(o), URLSearchParams,
    call: async (m, p, b) => { calls.push([m, p, b]); return (over.answer || (() => ({ ok: true })))(p, b) }, act1: async (run) => { const r = await run(); return r.ok ? r : false }, readShelves: async () => {}, follow () {}, draw () {}, go () {}, nextAsk: (t) => said.push(t), toast: (t) => said.push(t),
    mk: (name, at, v) => ({ name, _c: 1, ...v }), opt: (t, n, k) => k, nice: (x) => x, iso: (x) => x, K: () => ({ name: 'T' }), T: (x) => x, h: (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), plu: (n, w) => n + ' ' + w, nt: (t) => `<p>${t}</p>`, ic: () => '', tileI: () => '',
    b1: (a, l, c = '') => `<button class="${c}" data-a="${a}">${l}</button>`, sect: (t, b) => `<h3>${t}</h3>${b}`, ban: (t) => `<b>${t}</b>`, okL: (t, ok) => `<li class="${ok ? 'ok' : 'warn'}">${t}</li>`, sayS: (r) => r.error, agoL: () => 'today', dlg: (t, b, f) => said.push([t, b, f]), $: () => ({ value: ' too vague ' }), ...over.box }
  runInNewContext(src('skills-team.js') + '\nObject.assign(this, { linesBetween, diffOf, teamPage, readQueue, queueRows, openProposal, teamYes, teamNo, refusedOf })', box)
  return { box, calls, said }
}

test('what the team proposes waits with the other requests, for an administrator only', async () => {
  const row = { id: 7, name: 'house-style', description: 'How we write', status: 'proposed', proposedName: 'Ana', proposedAt: '2026-12-01', replaces: null }
  const a = team({ answer: () => ({ ok: true, skills: [row, { ...row, id: 8, status: 'approved' }] }) })
  await a.box.readQueue()
  assert.equal(a.calls[0][1], '/c/team/skills?view=proposed&limit=200')
  assert.deepEqual(JSON.parse(JSON.stringify(a.box.queueRows())).map((r) => [r.name, r.k, r.src, r.skill]), [['team_7', 'team', 'Ana', 'house-style']])
  a.box.SK.team = { role: 'member' }; await a.box.readQueue()
  assert.deepEqual([a.calls.length, a.box.queueRows().length], [1, 0], 'a member is not asked, and the server is not either')
})

test('the administrator reads every file and what changed before answering; nothing is sent before the files are there', async () => {
  const files = { 7: [{ path: 'SKILL.md', content: 'a\nb\nNEW <i>\nc' }, { path: 'run.sh', content: 'echo' }], 3: [{ path: 'SKILL.md', content: 'a\nb\nold\nc' }, { path: 'gone.md', content: 'x' }] }
  const t = team({ answer: (p) => p.includes('item') ? { ok: true, skill: { files: files[/id=(\d+)/.exec(p)[1]], hidden: false, check: { verdict: 'doubtful', findings: [{ file: 'SKILL.md', by: 'model', quote: 'ignore <b>', why: 'odd' }] } } } : { ok: true } })
  const q = { id: 7, name: 'house-style', replaces: 3, note: 'please' }; const a = { ...q, k: 'team', skill: 'house-style', title: 'House style', desc: '', src: 'Ana', q, _c: 1 }; t.box.S.draft = a
  assert.match(t.box.teamPage(a).body, /class="dark dis" data-a="yes"/)
  t.box.teamYes(); assert.equal(t.calls.length, 0)
  await t.box.openProposal(q)
  const page = t.box.teamPage(a).body
  assert.match(page, /<del>- old<\/del><ins>\+ NEW &lt;i><\/ins>/)
  assert.match(page, /run\.sh[\s\S]*New[\s\S]*gone\.md[\s\S]*Removed/)
  assert.match(page, /class="warn">Holds a program: run\.sh/)
  assert.match(page, /ignore &lt;b>/)
  assert.doesNotMatch(page, /<i>\n|ignore <b>/)
  t.box.teamYes(); await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(JSON.parse(JSON.stringify(t.calls.at(-1))), ['POST', '/c/team/skills/review', { id: 7, decision: 'approve' }])
  await t.box.openProposal(q); t.box.teamNo(); t.box.A.close = () => {}; t.box.A.tno(); await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(JSON.parse(JSON.stringify(t.calls.at(-1)[2])), { id: 7, decision: 'reject', note: 'too vague' })
})

test('the comparison gives back both texts, and gives up on what is too long', () => {
  const { linesBetween, diffOf } = team().box
  for (const [a, b] of [['', ''], ['a', 'a\nb'], ['x\ny\nz', 'y\nz\nw'], ['1\n2\n3\n4', '1\n3\n2\n4'], ['a\na\na', 'a']]) { const l = linesBetween(a, b); assert.equal(l.filter((x) => x[0] !== '+').map((x) => x[1]).join('\n'), a); assert.equal(l.filter((x) => x[0] !== '-').map((x) => x[1]).join('\n'), b) }
  assert.equal(linesBetween(Array.from({ length: 3000 }, (_, i) => 'a' + i).join('\n'), Array.from({ length: 3000 }, (_, i) => 'b' + i).join('\n')), null)
  assert.match(diffOf(Array.from({ length: 30 }, (_, i) => i).join('\n'), Array.from({ length: 30 }, (_, i) => i === 15 ? 'x' : i).join('\n')), /12 unchanged line/)
})

test('a member reads why the team refused, until the next proposal', () => {
  const { box } = team(); const m = (status, at, reviewNote) => ({ name: 'pdf', status, proposedAt: at, reviewNote })
  box.SK.mine = [m('rejected', '2026-12-01', 'no'), m('approved', '2026-11-01')]
  assert.equal(box.refusedOf('pdf').reviewNote, 'no')
  box.SK.mine.push(m('proposed', '2026-12-05')); assert.equal(box.refusedOf('pdf'), null)
})

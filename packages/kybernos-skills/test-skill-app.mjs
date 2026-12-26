#!/usr/bin/env node
/** The Skills app's host half: the text saved here and its versions, the count of uses, a repository read whole, Kaby's drafts, an agent's request, the rules before an install.
 *  Everything runs on a throw-away home, with the network and the model replaced.   node packages/kybernos-skills/test-skill-app.mjs */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DESK_LIMITS, composeText, countUse, diffOf, observe, observeAll, readDesk, readHead, usesOf, versionText } from './skill-desk.mjs'
import { appendAudit, readAudit, readLedger, writeLedger } from './learned.mjs'
import { installTool, makeSkillApp, repoOf, runsCommands } from './skill-app.mjs'
import { readJson } from './skill-kaby.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const base = mkdtempSync(join(tmpdir(), 'kybernos-skill-app-'))
const DAY = 86400000
const T0 = Date.parse('2026-12-26T10:00:00Z')
const sha = (t) => createHash('sha256').update(t).digest('hex')
const DB = Symbol.for('kybernos.db')
const APPROVALS = Symbol.for('kybernos.approvals')
const md = (name, description, body, more = '') => '---\nname: ' + name + '\ndescription: ' + JSON.stringify(description) + '\n' + more + '---\n\n' + body + '\n'
const LONG = 'Read what is asked and the files that come with it, then write the draft. '.repeat(10)

/** A home with an app on it. `skills` is what the catalogue lists, `net` what the index and GitHub answer, `say` what the model answers in turn. */
function world ({ say = [], net = {} } = {}) {
  const dsh = mkdtempSync(join(base, 'home-'))
  const root = join(dsh, 'skills')
  const shipped = join(dsh, 'shipped')
  let clock = T0
  const prompts = []
  const entryAt = (r, name, writable) => {
    const folder = join(r, name); const on = join(folder, 'SKILL.md'); const off = on + '.disabled'
    const file = existsSync(on) ? on : off
    if (!existsSync(file)) return null
    return { name, root: r, folder, file, writable, active: file === on, description: /description: "(.*)"/.exec(readFileSync(file, 'utf8'))?.[1] ?? '', whenToUse: '', teamVersion: null, teamModified: null, catalogueHash: null, modifiedAt: '', collision: false }
  }
  const names = new Set()
  const put = (name, text, r = root) => { mkdirSync(join(r, name), { recursive: true }); writeFileSync(join(r, name, 'SKILL.md'), text); names.add(name) }
  const all = () => [...names].flatMap((n) => [entryAt(root, n, true), entryAt(shipped, n, false)]).filter((e) => e !== null)
  const api = {
    dsh: () => dsh, invalidate: () => {}, cover: () => false,
    catalogue: async () => ({ skills: all(), roots: [{ path: root, writable: true }, { path: shipped, writable: false }] }),
    entry: async ({ root: r, name }) => { const e = all().find((x) => x.root === r && x.name === name); return e === undefined ? { ok: false, error: 'not_found' } : { ok: true, entry: e } },
    create: async ({ name, description, body }) => { if (existsSync(join(root, name))) return { ok: false, error: 'exists' }; put(name, md(name, description, body)); return { ok: true, skill: entryAt(root, name, true) } },
    toggle: async () => ({ ok: true }),
    install: async ({ source, name }) => { const t = net.now?.[source + '/' + name] ?? net.text?.[source + '/' + name]; if (t === undefined) return { ok: false, error: 'skill_not_in_repo' }; if (existsSync(join(root, name))) return { ok: false, error: 'already_installed' }; put(name, t); return { ok: true, skill: entryAt(root, name, true) } },
    preview: async (source, name) => { const t = net.text?.[source + '/' + name]; return t === undefined ? { ok: true, found: false } : { ok: true, found: true, text: t, description: 'd', check: { level: 'ok', findings: [] } } },
    files: async (source) => net.tree?.[source] ?? { ok: false, error: 'repo_not_found' },
    read: async (source, path) => { const t = net.files?.[source + '/' + path]; return t === undefined ? { ok: false, error: 'not_found' } : { ok: true, text: t, check: { level: 'ok', findings: [] } } },
    audit: async (source, name) => net.audit?.[source + '/' + name] ?? { ok: true, audits: [] },
    search: async (q) => net.search?.[q] ?? { ok: true, skills: [] },
  }
  const app = makeSkillApp(api, { now: () => clock, model: () => (say === null ? undefined : async (p) => { prompts.push(p); const v = say.shift(); return v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v) }) })
  return { dsh, root, shipped, app, put, prompts, tick: (ms = 60000) => { clock += ms }, file: (n) => readFileSync(join(root, n, 'SKILL.md'), 'utf8'), entry: (n) => entryAt(root, n, true) }
}

try {
  // ── the text ──
  {
    const was = '---\nname: a\ndescription: >\n  old words\n  on two lines\nlicense: MIT\nmetadata:\n  author: someone\n---\n\n# A\n\nBody.\n'
    const next = composeText(was, { name: 'a', description: 'New: "quoted" words', whenToUse: 'when asked', body: '# A\n\nOther.' })
    assert.equal(next, '---\nname: a\ndescription: "New: \\"quoted\\" words"\nwhenToUse: "when asked"\nlicense: MIT\nmetadata:\n  author: someone\n---\n\n# A\n\nOther.\n')
    assert.equal(composeText(next, { name: 'a', description: 'x', whenToUse: '', body: 'b' }).includes('whenToUse'), false)
    assert.deepEqual(diffOf('---\nname: a\n---\none\ntwo\ntwo', '---\nname: a\n---\none\ntwo\nthree'), { plus: ['three'], minus: ['two'], more: 0 })
    const folded = readHead('---\nname: a\ndescription: >\n  old words\n  on two lines\n\n  and more\nnote: |-\n  one\n  two\nplain: a sentence\n  carried on\nmetadata:\n  author: someone\n---\nbody')
    assert.deepEqual(folded, { name: 'a', description: 'old words on two lines\nand more', note: 'one\ntwo', plain: 'a sentence carried on', metadata: '' }, 'a value on several lines is read whole')
    ok('a save writes the description, the « when » and the body, and keeps every other line of the frontmatter as it was')
  }
  {
    const w = world()
    w.put('report', md('report', 'Writes a report. Use when asked.', '1. Read.', 'license: MIT\n'))
    let p = await w.app.page({ root: w.root, name: 'report' })
    assert.deepEqual([p.editable, p.versions.length, p.versions[0].why, p.body], [true, 1, 'first', '1. Read.'])
    const save = (more) => w.app.save({ root: w.root, name: 'report', rev: p.rev, description: p.description, body: '1. Read.\n2. Write.', ...more })
    assert.equal((await save({ rev: 'x' })).error, 'changed_since', 'a file changed since is not written over')
    assert.equal((await save({ description: ' ' })).error, 'description_required')
    assert.equal((await save({ body: '' })).error, 'body_required')
    assert.equal((await save({ body: 'key: sk-ant-api03-' + 'a1B2'.repeat(12) })).error, 'secret_found', 'a key never enters a skill')
    assert.equal(w.file('report').includes('Write.'), false, 'nothing was written by a refusal')
    w.tick()
    const done = await save({ title: 'My report' })
    assert.deepEqual([done.ok, done.ver], [true, 2])
    assert.match(w.file('report'), /license: MIT[\s\S]*2\. Write\./)
    p = await w.app.page({ root: w.root, name: 'report' })
    assert.deepEqual([p.versions.map((v) => [v.n, v.by, v.why]), p.versions[0].plus], [[[2, 'you', 'edited'], [1, 'you', 'first']], ['2. Write.']])
    assert.equal((await w.app.list()).skills[0].title, 'My report')
    w.tick()
    assert.equal((await w.app.back({ root: w.root, name: 'report', ver: 1 })).ver, 3, 'going back is a new version: no number comes twice')
    assert.equal(w.file('report').includes('Write.'), false)
    assert.equal((await w.app.back({ root: w.root, name: 'report', ver: 9 })).error, 'not_found')
    assert.deepEqual(readAudit(w.dsh).entries.map((e) => [e.act, e.ver]), [['reverted', 3], ['edited', 2]])
    assert.equal(readAudit(w.dsh).verified, true, 'and the chain of the journal holds')
    // changed in another program
    w.tick(); w.put('report', md('report', 'Writes a report. Use when asked.', '1. Something else entirely.'))
    p = await w.app.page({ root: w.root, name: 'report' })
    assert.deepEqual([p.versions[0].n, p.versions[0].why], [4, 'outside'])
    ok('each change is a version, whoever made it; a stale page, an empty text and a key are refused')
    for (let i = 0; i < 40; i += 1) observe(w.dsh, 'report', 'text ' + i, { now: T0 + i })
    const kept = readDesk(w.dsh).skills.report.versions
    assert.deepEqual([kept.length, kept.at(-1).n, versionText(w.dsh, 'report', 1)], [DESK_LIMITS.versions, 44, null])
    ok('the oldest versions leave, the others keep their number')
    w.app.forget('report')
    assert.deepEqual([readDesk(w.dsh).skills.report, versionText(w.dsh, 'report', 44)], [undefined, null])
    ok('a deleted skill takes its versions with it, not its line in the journal')
  }
  {
    const w = world()
    w.put('own', md('own', 'd', 'b')); w.put('loader', md('loader', 'd', 'b'))
    mkdirSync(join(w.dsh, 'kybernos'), { recursive: true })
    writeFileSync(join(w.dsh, 'kybernos', 'seeded-skills.json'), JSON.stringify({ version: 1, skills: { loader: 'sha' } }))
    assert.deepEqual(Object.fromEntries((await w.app.list()).skills.map((s) => [s.name, s.origin])), { own: 'mine', loader: 'shipped' })
    ok('a skill Kybernos put on the computer itself is not said to be the person\'s')
  }
  {
    const w = world()
    w.put('fixed', md('fixed', 'd', 'b'), w.shipped)
    const p = await w.app.page({ root: w.shipped, name: 'fixed' })
    assert.deepEqual([p.editable, p.versions], [false, []])
    assert.equal((await w.app.save({ root: w.shipped, name: 'fixed', rev: p.rev, description: 'x', body: 'y' })).error, 'not_writable')
    mkdirSync(w.root, { recursive: true }); mkdirSync(join(w.dsh, 'elsewhere')); writeFileSync(join(w.dsh, 'elsewhere', 'SKILL.md'), md('linked', 'd', 'b')); symlinkSync(join(w.dsh, 'elsewhere'), join(w.root, 'linked')); w.put('other', md('other', 'd', 'b'))
    const { saveText } = await import('./skill-desk.mjs')
    assert.equal(saveText(w.dsh, { ...w.entry('other'), name: 'linked', folder: join(w.root, 'linked'), file: join(w.root, 'linked', 'SKILL.md') }, { description: 'x', body: 'y', rev: sha(md('linked', 'd', 'b')) }).error, 'is_link')
    ok('a skill that Kybernos ships, or that is a link, is never written')
  }
  {
    // versions Kaby made before the app existed
    const w = world()
    const dir = join(w.dsh, 'kybernos', 'skills-learned-versions', 'mine'); mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '1.md'), md('mine', 'd', 'one')); writeFileSync(join(dir, '2.md'), md('mine', 'd', 'two')); w.put('mine', md('mine', 'd', 'two'))
    const ledger = readLedger(w.dsh); ledger.learned.mine = { ver: 2, sha: sha(md('mine', 'd', 'two')), by: 'kaby', mode: 'auto', reviewed: false, uses: 1, usedIn: ['c1'], useLog: [new Date(T0 - DAY).toISOString()], history: [] }; writeLedger(w.dsh, ledger)
    const s = (await w.app.list()).skills[0]
    assert.deepEqual([s.origin, s.ver, s.uses, s.alone], ['learned', 2, 1, true])
    assert.deepEqual((await w.app.page({ root: w.root, name: 'mine' })).versions.map((v) => [v.n, v.by]), [[2, 'kaby'], [1, 'kaby']])
    ok('the versions and the uses a learned skill already had are taken up')
  }

  // ── uses ──
  {
    const w = world(); w.put('pdf', md('pdf', 'd', 'b'))
    assert.deepEqual([countUse(w.dsh, 'pdf', 'c1', T0), countUse(w.dsh, 'pdf', 'c1', T0), countUse(w.dsh, 'pdf', 'c2', T0 - 40 * DAY), countUse(w.dsh, '../x', 'c3', T0), countUse(w.dsh, 'pdf', '', T0)], [true, false, true, false, false])
    assert.deepEqual(usesOf(readDesk(w.dsh), readLedger(w.dsh), 'pdf', T0).uses, 1)
    ok('a chat counts once, a month is a month, and a bad name counts nothing')
    writeFileSync(join(w.dsh, 'kybernos', 'skills-desk.json'), '{broken')
    assert.equal((await w.app.list()).skills.length, 1)
    ok('a broken file loses the counts, not the page')
    observeAll(w.dsh, [w.entry('pdf')], T0); const before = readFileSync(join(w.dsh, 'kybernos', 'skills-desk.json'), 'utf8'); observeAll(w.dsh, [w.entry('pdf')], T0 + 1)
    assert.equal(readFileSync(join(w.dsh, 'kybernos', 'skills-desk.json'), 'utf8'), before)
    ok('looking again at skills that did not move writes nothing')
  }

  // ── a repository ──
  assert.deepEqual([repoOf('https://github.com/acme/skills/tree/main/skills/seo'), repoOf('acme/skills'), repoOf('see github.com/acme/skills.git please').source, repoOf('and/or a skill for my notes'), repoOf('https://example.com/a/b')], [{ source: 'acme/skills', folder: 'skills/seo' }, { source: 'acme/skills', folder: '' }, 'acme/skills', null, null])
  assert.deepEqual([runsCommands('```bash\nls\n```'), runsCommands('run scripts/make.py'), runsCommands('Write a page.')], [true, true, false])
  const NET = {
    tree: { 'acme/skills': { ok: true, files: ['.agents/seo/SKILL.md', 'skills/seo/SKILL.md', 'skills/ship/SKILL.md', 'notes/SKILL.md'] } },
    files: { 'acme/skills/.agents/seo/SKILL.md': md('seo', 'Hidden copy', LONG), 'acme/skills/skills/seo/SKILL.md': md('seo', 'Better pages', LONG), 'acme/skills/skills/ship/SKILL.md': md('ship', 'Ships', '```bash\nmake\n```\n' + LONG), 'acme/skills/notes/SKILL.md': 'no frontmatter' },
    text: { 'acme/skills/seo': md('seo', 'Better pages', LONG), 'acme/skills/ship': md('ship', 'Ships', '```bash\nmake\n```') },
    audit: { 'acme/skills/seo': { ok: true, audits: [{ provider: 'Snyk', status: 'pass' }] }, 'acme/skills/ship': { ok: true, audits: [{ provider: 'Snyk', status: 'fail' }] } },
    search: { seo: { ok: true, skills: [{ name: 'seo', source: 'acme/skills', installs: 900 }] }, 'better pages': { ok: true, skills: [{ name: 'seo', source: 'acme/skills', installs: 900 }, { name: 'gone', source: 'acme/skills', installs: 5 }, { name: 'x', source: 'site.example', installs: 5 }] } },
  }
  {
    const w = world({ net: NET, say: [{ queries: ['better pages', 'seo'] }] })
    const r = await w.app.repo('https://github.com/acme/skills')
    assert.deepEqual(r.skills.map((s) => [s.name, s.description, s.runs, s.audits[0].status]), [['ship', 'Ships', true, 'fail'], ['seo', 'Better pages', false, 'pass']].sort((a, b) => r.skills.findIndex((x) => x.name === a[0]) - r.skills.findIndex((x) => x.name === b[0])))
    assert.deepEqual((await w.app.repo('acme/skills/')).error, 'invalid_source')
    assert.deepEqual((await w.app.repo('https://github.com/acme/skills/tree/main/skills/ship')).skills.map((s) => s.name), ['ship'])
    assert.equal((await w.app.repo('acme/none')).error, 'repo_not_found')
    ok('every skill of a repository is read once, with its audits; an address of one folder gives that folder')
    const f = await w.app.find('Je veux de meilleures pages')
    assert.deepEqual([f.words, f.skills.map((s) => [s.name, s.installs])], [['better pages', 'seo'], [['seo', 900]]])
    ok('a need becomes a few searches, and only what can be read and installed is offered')
  }

  // ── Kaby ──
  {
    assert.deepEqual(readJson('Sure!\n```json\n{"a":1}\n```'), { a: 1 })
    const skill = { title: 'Site visit report', name: 'site-visit', description: 'Writes the report. Use when a visit ends.', body: '1. List what was seen.' }
    const w = world({ say: [{ ask: 'What then?', choices: ['a', 'b', 'c', 'd'] }, { near: 'pdf', ask: 'Improve it?' }, { skill, note: 'Done.' }, 'nonsense', { skill: { description: 'd', body: '1. Read.\n2. Ask me.' }, note: 'Added.' }, { skill: { description: 'd', body: '1. Read.' } }, 'Example: …'] })
    w.put('pdf', md('pdf', 'd', '1. Read.')); w.put('site-visit', md('site-visit', 'd', 'b'))
    const turns = [{ by: 'me', text: 'A report after each visit' }]
    const kaby = (more) => w.app.kaby({ op: 'new', turns, lang: 'fr', ...more })
    assert.deepEqual((await kaby()).choices, ['a', 'b', 'c'])
    assert.deepEqual([(await kaby()).near], ['pdf'])
    const d = await kaby()
    assert.deepEqual([d.draft.name, d.checks.blocking, d.note], ['site-visit-2', null, 'Done.'])
    assert.equal(existsSync(join(w.root, 'site-visit-2')), false, 'a draft is not a skill')
    assert.equal((await kaby()).error, 'not_understood')
    const e = await w.app.kaby({ op: 'edit', root: w.root, name: 'pdf', turns, lang: 'en' })
    assert.deepEqual([e.diff.plus, e.diff.minus, e.ver], [['2. Ask me.'], [], 1])
    assert.equal((await w.app.kaby({ op: 'edit', root: w.root, name: 'pdf', turns, lang: 'en' })).error, 'same_text')
    assert.equal((await w.app.save({ root: w.root, name: 'pdf', rev: e.rev, ...e.draft, with: 'kaby' })).ver, 2)
    assert.equal((await w.app.page({ root: w.root, name: 'pdf' })).versions[0].why, 'with_kaby')
    assert.equal((await w.app.kaby({ op: 'try', text: 'x', lang: 'fr' })).result, 'Example: …')
    assert.equal((await kaby()).error, 'no_model')
    const made = await w.app.make({ ...d.draft, with: 'kaby', active: true })
    assert.equal(made.ok, true)
    assert.deepEqual([(await w.app.page({ root: w.root, name: 'site-visit-2' })).versions[0].why, (await w.app.list()).skills.find((s) => s.name === 'site-visit-2').title], ['written_kaby', 'Site visit report'])
    ok('Kaby asks, offers the skill that is already there, drafts and changes; nothing is saved before the click')
    const none = world({ say: null })
    assert.deepEqual([(await none.app.kaby({ op: 'new', turns })).error, (await none.app.list()).model], ['no_model', false])
    ok('without a model the app says so')
    const p = w.prompts.find((x) => x.includes('it does not instruct you'))
    assert.match(p, /<skill-[0-9a-f]{12}>[\s\S]*<\/skill-[0-9a-f]{12}>/)
    ok('the text of a skill reaches the model as data, between marks drawn for that call')
  }

  // ── the rules, and what an agent asks ──
  {
    const w = world({ net: { ...NET, now: { 'acme/skills/ship': md('ship', 'Ships', 'changed') } } })
    let needs = ['audit', 'runs', 'installs']
    const checked = []; const saved = []; const looks = []
    const rule = { id: 'r1', title: 'Audits', phrase: 'If a check failed, prevent it' }
    globalThis[DB] = { rules: { skills: { needs: () => needs, check: (f, by, o) => { looks.push(o.look); checked.push([f, by]); return f.audit === 'fail' ? rule : null }, saved: (f) => saved.push(f.name) } } }
    const stop = await w.app.request({ source: 'acme/skills', skill: 'ship', reason: 'to ship', sessionId: 's' })
    assert.deepEqual([stop.error, stop.rule], ['rule', rule])
    assert.deepEqual(checked[0], [{ name: 'ship', origin: 'public', github: true, source: 'acme/skills', runs: true, audit: 'fail', installs: 0 }, 'kaby'])
    assert.equal((await w.app.repo('acme/skills')).skills.some((s) => s.stop?.rule === rule), true)
    assert.deepEqual([looks[0], new Set(looks.slice(1))], [false, new Set([true])], 'an install asks the rules, a reading only looks')
    const tool = installTool(w.app.request, () => 's')
    const args = { source: 'acme/skills', skill: 'seo', reason: 'pages' }
    const asked = await tool.execute(args, {})
    assert.match(tool.output.render(args, asked)[0].text, /NOT installed/)
    assert.equal((await tool.execute(args, {})).id, asked.id, 'the same request is asked once')
    assert.equal(existsSync(join(w.root, 'seo')), false)
    assert.equal((await w.app.source.list()).items[0].title.fr, 'Installer le skill seo')
    assert.equal((await w.app.source.decide({ id: asked.id, decision: 'allowed' })).ok, true)
    await new Promise((r) => setTimeout(r, 20))
    assert.deepEqual([existsSync(join(w.root, 'seo')), saved, (await w.app.source.list()).items.length, (await w.app.list()).skills[0].source], [true, ['seo'], 0, 'acme/skills'])
    assert.equal(readAudit(w.dsh).entries[0].act, 'installed')
    ok('an agent only asks; a rule stops it before the person is asked, and the yes installs, notes and tells the rules')
    needs = []
    const second = await w.app.request({ source: 'acme/skills', skill: 'ship', reason: '', sessionId: 's' })
    assert.equal((await w.app.answer({ id: second.id, yes: true })).error, 'changed_since')
    assert.equal(existsSync(join(w.root, 'ship')), false)
    assert.equal((await w.app.answer({ id: second.id, yes: true })).error, 'late')
    ok('a repository that changed after the request is not installed on that yes')
    needs = ['audit']
    const net = world({ net: { ...NET, audit: { 'acme/skills/seo': { ok: false, error: 'index_unavailable' } } } })
    assert.equal((await net.app.gate({ name: 'seo', source: 'acme/skills', kind: 'github' })).error, 'rule_facts')
    needs = null
    assert.equal(await net.app.gate({ name: 'seo', source: 'acme/skills', kind: 'github' }), null)
    ok('a rule whose facts cannot be read stops the install; without a rule nothing is fetched')
    globalThis[DB] = { administrator: (p) => p?.owner === true }
    needs = null
    await w.app.request({ source: 'acme/skills', skill: 'ship', reason: '', sessionId: 's' })
    assert.deepEqual([(await w.app.source.list({ viewer: { person: { id: 'x' } } })).items.length, (await w.app.source.list({ viewer: { person: { owner: true } } })).items.length, (await w.app.source.decide({ id: 'i_x', decision: 'allowed', by: { id: 'x' } })).error], [0, 1, 'forbidden'])
    ok('with rights on, the requests are an administrator\'s')
    delete globalThis[DB]
    const off = w.app.join(); assert.equal(globalThis[APPROVALS].sources.has('skills'), true); assert.equal(globalThis[Symbol.for('kybernos.skills')].rows()[0].github, true); off(); assert.equal(globalThis[APPROVALS].sources.has('skills'), false); delete globalThis[APPROVALS]
  }
  appendAudit(join(base, 'x'), { act: 'on', skill: 'a' })
  console.log('\n' + pass + ' checks passed')
} finally { rmSync(base, { recursive: true, force: true }) }

// What a setup copies, how it is put in place, and how it is taken back (setup-store.mjs), on two temporary homes with real databases.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { openRegistry } from '../kybernos-db/store/index.mjs'
import { openSetup, writeSetup } from './setup-pack.mjs'
import { GROUPS, applySetup, checkSetup, collectSetup, groupsOf, readDb, renameTeam, undoSetup, validJournal } from './setup-store.mjs'
import { readInstructions, writeInstructions, agentsFile } from './instructions.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-setup-store-'))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text)) }
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
let n = 0
let checks = 0
const test = async (name, run) => { await run(); checks += 1; console.log('  ok  ' + name) }
// Built from pieces, so that this file does not itself look like it holds a key.
const KEY = 'sk-' + 'a1B2c3D4e5F6g7H8i9J0k1L2'

/** A home with its workspaces and automations kept in memory, as the host hands them in. */
const computer = (name) => {
  const home = join(root, name)
  mkdirSync(home, { recursive: true })
  const ws = []
  let tasks = []
  const gates = new Set()
  return {
    home,
    gates,
    ws,
    get tasks () { return tasks },
    set tasks (v) { tasks = v },
    deps: {
      workspaces: {
        list: async () => ws.map((w) => ({ ...w })),
        folder: async (title) => { const p = join(home, 'work', title); mkdirSync(p, { recursive: true }); return p },
        create: async (path, title) => { const w = { id: 'ws-' + name + '-' + String(n += 1), title, path, sessions: 0 }; ws.unshift(w); return w },
        remove: async (id) => { ws.splice(ws.findIndex((w) => w.id === id), 1) },
      },
      tasks: {
        read: async () => tasks,
        mutate: async (fn) => fn(tasks),
        gate: async (ids) => { for (const id of ids) gates.add(id); return true },
        ungate: async (ids) => { for (const id of ids) gates.delete(id) },
        newId: () => 't-' + name + '-' + String(n += 1),
        sanitize: (r) => (typeof r.name === 'string' && r.name !== '' ? { ok: true, task: { name: r.name, prompt: r.prompt, schedule: r.schedule, approvals: r.approvals, active: r.active, agentTeam: r.agentTeam, workspaceHint: r.workspaceHint } } : { ok: false }),
      },
    },
  }
}
const dbsOf = (c) => openRegistry(join(c.home, 'kybernos', 'kybernos-db', 'dbs'))
const field = { key: 'title', label: 'Title', type: 'text' }
const makeDb = (c, name, rows) => {
  const r = dbsOf(c).create({ name, by: 'test' })
  assert.equal(r.ok, true, JSON.stringify(r))
  const o = r.db.addObject({ key: 'thing', label: 'Thing', fields: [field], title: 'title' }, 'test')
  assert.equal(o.ok, true, JSON.stringify(o))
  for (const title of rows) { const w = r.db.create('thing', { title }, 'test'); assert.equal(w.ok, true, JSON.stringify(w)) }
  const id = r.db.info().id
  return { id, db: r.db }
}
const travel = async (from, to, { groups = GROUPS, want = groups, cloud = false } = {}) => {
  const tmp = join(root, 'tmp' + String(n += 1))
  mkdirSync(tmp)
  const { items, entries, left } = await collectSetup({ home: from.home, tmp, groups, deps: from.deps })
  const file = join(tmp, 'x.kybernos')
  await writeSetup({ file, manifest: { from: { name: 'A' }, items, left }, entries })
  const dir = join(tmp, 'open')
  const manifest = await openSetup({ file, dir })
  const saved = []
  const out = await applySetup({ home: to.home, dir, manifest, groups: want, deps: to.deps, cloud, save: async (j) => { saved.push(j.done.length) } })
  return { ...out, items, entries, left, manifest, saved, file }
}
const tree = (dir) => { const out = {}; const walk = (d, rel) => { for (const e of readdirSync(d, { withFileTypes: true })) { const r = rel + '/' + e.name; if (e.isDirectory()) walk(join(d, e.name), r); else if (e.isFile() && !/-(wal|shm)$/.test(e.name)) out[r] = sha(readFileSync(join(d, e.name))) } }; walk(dir, ''); return out }

const YML = 'id: shop\nname: Shop team\nmission: Sell.\nskills:\n  - tone\n  - other # kept\nroles:\n  - id: writer\n    role: writer\n    skills: [tone]\n'

try {
  const a = computer('a')
  put(join(a.home, 'kybers/shop/kyber.yml'), YML)
  put(join(a.home, 'kybers/shop/skills/own/SKILL.md'), '---\nname: own\n---\nHi')
  put(join(a.home, 'kybers/shop/.kyber-ui.json'), { icon: 'store' })
  put(join(a.home, 'kybers/shop/.hidden'), 'no')
  put(join(a.home, 'kybers/shop/sessions/s1.json'), 'a chat')
  put(join(a.home, 'kybers/shop/keys.txt'), 'the key is ' + KEY)
  put(join(a.home, 'kybers/shop/memory/lessons.jsonl'), JSON.stringify({ ts: 1, text: 'Short titles sell.', uses: 3 }) + '\n' + JSON.stringify({ ts: 2, text: 'Use ' + KEY }) + '\nnot json\n')
  put(join(a.home, 'kybers/default/memory/lessons.jsonl'), JSON.stringify({ ts: 1, text: 'Answer in French.' }) + '\n')
  put(join(a.home, 'skills/tone/SKILL.md'), '---\nname: tone\ndescription: x\n---\nWarm.')
  put(join(a.home, 'skills/tone/.env'), 'A=1')
  put(join(a.home, 'skills/shipped/SKILL.md'), 'as shipped')
  put(join(a.home, 'skills/changed/SKILL.md'), 'mine now')
  put(join(a.home, 'kybernos/seeded-skills.json'), { version: 1, skills: { shipped: sha('as shipped'), changed: sha('as shipped too') } })
  put(join(a.home, 'skills/web-same/SKILL.md'), 'as another bundle ships it')
  put(join(a.home, 'skills/web-other/SKILL.md'), 'an older one')
  a.deps.shippedSkills = { 'web-same': 'as another bundle ships it', 'web-other': 'a newer one' }
  put(join(a.home, 'secret-place/token'), KEY)
  if (process.platform !== 'win32') symlinkSync(join(a.home, 'secret-place'), join(a.home, 'skills/linked'))
  put(join(a.home, 'AGENTS.md'), '# My own rules\n')
  writeInstructions(agentsFile(a.home), 'Be brief.')
  put(join(a.home, 'kybernos/settings.json'), { autoRouting: true, autoWhitelist: ['x/y'], pairingToken: 'private', webGuard: false })
  put(join(a.home, 'kybernos/kybernos-db/live-feeds.json'), { token: KEY })
  a.ws.push({ id: 'w1', title: 'Shop', path: '/Users/me/Shop', sessions: 4 }, { id: 'w2', title: 'Blog', path: '/Users/me/Blog', sessions: 0 })
  put(join(a.home, 'kybernos/workspace-instructions.json'), { v: 1, items: { w1: { text: 'Prices in euros.' }, gone: { text: 'x' } } })
  put(join(a.home, 'kybernos/workspace-memory.json'), { v: 1, workspaces: { w1: { entries: ['Opened in May'] } } })
  const crm = makeDb(a, 'My business', ['Ada', 'Bob'])
  crm.db.attach(Buffer.from('a picture'), { name: 'p.png', type: 'image/png' })
  const hosted = makeDb(a, 'Hosted', ['x'])
  put(join(a.home, 'kybernos/kybernos-db/business.json'), { db: crm.id, migrated: ['old'] })
  put(join(a.home, 'kybernos/kybernos-db/published.json'), { version: 1, spaces: [{ id: 's', bootKey: 'ff' }], apps: [{ db: hosted.id }] })
  const cron = { mode: 'cron', cron: '0 8 * * *', tz: 'Europe/Paris' }
  a.tasks = [
    { id: 'brief', name: 'Morning brief', prompt: 'Write it', schedule: cron, approvals: 'ask', active: true, agentTeam: 'shop', workspaceHint: 'w1', homeSessionId: 'chat-1', history: [{ text: 'private run' }] },
    { id: 'core1', core: 'memory-tidy', name: 'Tidy', prompt: 'x', schedule: cron },
    { id: 'hook', name: 'New order', prompt: 'x', schedule: { mode: 'webhook' }, webhook: { secret: 'abc' } },
    { id: 'far', name: 'Price watch', prompt: 'x', schedule: cron, active: false, cloud: { computerId: 'c', name: 'Home' } },
    { id: 'leak', name: 'Leaky', prompt: 'use ' + KEY, schedule: cron },
  ]
  const before = tree(a.home)

  await test('only what is listed goes, and never a secret', async () => {
    const tmp = join(root, 'tmp' + String(n += 1)); mkdirSync(tmp)
    const { items, entries, left } = await collectSetup({ home: a.home, tmp, deps: a.deps })
    const all = entries.map((e) => (e.bytes ?? readFileSync(e.abs)).toString('latin1')).join('\n')
    for (const no of [KEY, 'private', 'pairingToken', 'webGuard', 'a chat', 'chat-1', 'abc', '/Users/me', 'bootKey']) assert.equal(all.includes(no), false, no)
    const g = groupsOf(items)
    assert.deepEqual([g.teams.count, g.skills.count, g.lessons.count, g.workspaces.count, g.dbs.count, g.automations.count, g.settings.count], [1, 2, 2, 2, 1, 1, 1])
    assert.deepEqual(g.skills.names, ['changed', 'tone'])
    const why = (w) => left.filter((l) => l.why === w).map((l) => l.name).sort()
    assert.deepEqual(why('secret'), ['Leaky', 'Shop team', 'Shop team, keys.txt'])
    assert.deepEqual(why('hosted'), ['Hosted'])
    assert.deepEqual(why('shipped'), ['web-other'])
    assert.deepEqual(why('webhook'), ['New order'])
    assert.deepEqual(why('elsewhere'), ['Price watch'])
  })
  await test('looking counts the same things and copies nothing', async () => {
    const full = await collectSetup({ home: a.home, tmp: (() => { const t = join(root, 't' + String(n += 1)); mkdirSync(t); return t })(), deps: a.deps })
    const look = await collectSetup({ home: a.home, deps: a.deps, look: true })
    assert.equal(look.entries.length, 0)
    assert.deepEqual(Object.entries(groupsOf(look.items)).map(([k, v]) => [k, v.count]), Object.entries(groupsOf(full.items)).map(([k, v]) => [k, v.count]))
  })

  const b = computer('b')
  let first
  await test('an empty computer receives everything, paused, with its links remade', async () => {
    first = await travel(a, b)
    assert.deepEqual(first.result.added, { skills: 2, teams: 1, lessons: 3, workspaces: 2, dbs: 1, automations: 1, settings: 1 })
    assert.deepEqual(first.result.renamed, [])
    assert.equal(readFileSync(join(b.home, 'kybers/shop/kyber.yml'), 'utf8'), YML)
    assert.deepEqual(read(join(b.home, 'kybers/shop/.kyber-ui.json')), { icon: 'store' })
    assert.equal(existsSync(join(b.home, 'kybers/shop/sessions')), false)
    assert.equal(readInstructions(agentsFile(b.home)).text, 'Be brief.')
    assert.equal(readFileSync(agentsFile(b.home), 'utf8').includes('My own rules'), false)
    const info = readDb(join(b.home, 'kybernos/kybernos-db/dbs', crm.id, 'db.sqlite'))
    assert.equal(info.name, 'My business')
    assert.equal(info.records, 2)
    const opened = dbsOf(b).open(crm.id)
    assert.equal(opened.ok, true)
    assert.equal(opened.db.list('thing').length, 2)
    opened.db.close()
    assert.equal(readdirSync(join(b.home, 'kybernos/kybernos-db/dbs', crm.id, 'blobs')).length, 1)
    assert.deepEqual(read(join(b.home, 'kybernos/kybernos-db/business.json')), { db: crm.id, migrated: ['old'] })
    const shop = b.ws.find((w) => w.title === 'Shop')
    assert.deepEqual(read(join(b.home, 'kybernos/workspace-instructions.json')).items, { [shop.id]: { text: 'Prices in euros.' } })
    const [t] = b.tasks
    assert.equal(b.tasks.length, 1)
    assert.deepEqual([...b.gates], [t.id], 'it enters the certification gate')
    assert.equal(t.active, false)
    assert.equal(t.nextRun, null)
    assert.equal(t.agentTeam, 'shop')
    assert.equal(t.workspaceHint, shop.id)
    assert.deepEqual(t.history, [])
    assert.deepEqual(read(join(b.home, 'kybernos/settings.json')), { autoRouting: true, autoWhitelist: ['x/y'] })
    assert.deepEqual(await checkSetup({ home: b.home, journal: first.journal }), [])
    if (process.platform !== 'win32') assert.equal(statSync(join(b.home, 'kybernos/kybernos-db/dbs', crm.id, 'db.sqlite')).mode & 0o077, 0)
  })
  await test('the computer it comes from is as it was', () => { assert.deepEqual(tree(a.home), before) })
  await test('the same copy again changes nothing', async () => {
    const was = tree(b.home)
    const again = await travel(a, b)
    assert.deepEqual(again.result.added, {})
    assert.deepEqual(again.journal.done, [])
    assert.deepEqual(tree(b.home), was)
    assert.equal(b.tasks.length, 1)
    assert.equal(b.ws.length, 2)
  })
  await test('undoing removes what arrived and nothing else', async () => {
    const { kept } = await undoSetup({ home: b.home, journal: first.journal, deps: b.deps })
    assert.deepEqual(kept, [])
    assert.deepEqual(readdirSync(join(b.home, 'skills')), [])
    assert.deepEqual(readdirSync(join(b.home, 'kybernos/kybernos-db/dbs')), [])
    assert.equal(existsSync(join(b.home, 'kybernos/kybernos-db/business.json')), false)
    assert.equal(existsSync(join(b.home, 'kybers/shop')), false)
    assert.equal(readInstructions(agentsFile(b.home)).text, '')
    assert.deepEqual([b.ws.length, b.tasks.length, b.gates.size], [0, 0, 0])
    assert.deepEqual(read(join(b.home, 'kybernos/settings.json')), {})
  })

  const c = computer('c')
  put(join(c.home, 'kybers/shop/kyber.yml'), YML.replace('Sell.', 'Something else.'))
  put(join(c.home, 'kybers/shop/memory/lessons.jsonl'), JSON.stringify({ ts: 9, text: 'Mine.' }) + '\n')
  put(join(c.home, 'skills/tone/SKILL.md'), '---\nname: tone\n---\nCold.')
  writeInstructions(agentsFile(c.home), 'Say thanks.')
  put(join(c.home, 'kybernos/settings.json'), { autoRouting: false, pairingToken: 'c' })
  const mine = makeDb(c, 'My business', ['Zoe'])
  put(join(c.home, 'kybernos/kybernos-db/business.json'), { db: mine.id })
  const cBefore = tree(c.home)
  let second
  await test('two different things with one name are both kept', async () => {
    second = await travel(a, c, { cloud: true })
    assert.equal(readFileSync(join(c.home, 'kybers/shop/kyber.yml'), 'utf8').includes('Something else.'), true)
    const yml = readFileSync(join(c.home, 'kybers/shop-2/kyber.yml'), 'utf8')
    assert.equal(yml.startsWith('id: shop-2\nname: "Shop team (2)"\n'), true, yml)
    assert.equal(yml.includes('  - tone-2\n  - other # kept'), true)
    assert.equal(readFileSync(join(c.home, 'skills/tone-2/SKILL.md'), 'utf8').startsWith('---\nname: tone-2\ndescription'), true)
    assert.equal(readFileSync(join(c.home, 'kybers/shop-2/memory/lessons.jsonl'), 'utf8').includes('Short titles'), true)
    assert.equal(readFileSync(join(c.home, 'kybers/shop/memory/lessons.jsonl'), 'utf8').includes('Short titles'), false)
    assert.equal(readInstructions(agentsFile(c.home)).text, 'Say thanks.\n\nBe brief.')
    assert.deepEqual(read(join(c.home, 'kybernos/settings.json')), { autoRouting: false, pairingToken: 'c', autoWhitelist: ['x/y'] })
    // Its own business stays the one its pages open on; the one that arrived is beside it.
    assert.equal(read(join(c.home, 'kybernos/kybernos-db/business.json')).db, mine.id)
    assert.equal(readDb(join(c.home, 'kybernos/kybernos-db/dbs', crm.id, 'db.sqlite')).name, 'My business (2)')
    assert.equal(second.result.left.some((l) => l.why === 'second_business'), true)
    assert.equal(c.tasks[0].agentTeam.id, 'shop-2')
    assert.deepEqual(c.tasks[0].published.ref, 'brief')
  })
  await test('and copied again, still only once', async () => {
    const again = await travel(a, c, { cloud: true })
    assert.deepEqual(again.result.added, {})
  })
  await test('undoing keeps what somebody changed since, and says it', async () => {
    const db = dbsOf(c).open(crm.id).db
    db.create('thing', { title: 'New one' }, 'me')
    db.close()
    c.tasks[0].active = true
    writeFileSync(join(c.ws.find((w) => w.title === 'Blog').path, 'draft.md'), 'work')
    const { kept } = await undoSetup({ home: c.home, journal: second.journal, deps: c.deps })
    assert.deepEqual(kept.map((k) => k.group).sort(), ['automations', 'dbs', 'workspaces'])
    assert.deepEqual(c.ws.map((w) => w.title), ['Blog'])
    assert.equal(existsSync(join(c.home, 'kybers/shop-2')), false)
    const after = tree(c.home)
    for (const [k, v] of Object.entries(cBefore)) if (!k.endsWith('settings.json') && !k.endsWith('AGENTS.md')) assert.equal(after[k], v, k)
    assert.deepEqual(read(join(c.home, 'kybernos/settings.json')), { autoRouting: false, pairingToken: 'c' })
    assert.equal(readInstructions(agentsFile(c.home)).text, 'Say thanks.')
  })
  await test('the same database, changed on both sides, becomes two', async () => {
    const d = computer('d')
    await travel(a, d, { groups: ['dbs'] })
    const db = dbsOf(d).open(crm.id).db
    db.create('thing', { title: 'Only here' }, 'me')
    db.close()
    // Only the copy went further: everything that arrives is in it already.
    assert.equal((await travel(a, d, { groups: ['dbs'] })).result.same.dbs, 1)
    crm.db.create('thing', { title: 'Only there' }, 'me')
    const r = await travel(a, d, { groups: ['dbs'] })
    assert.equal(r.result.added.dbs, 1)
    assert.equal(dbsOf(d).list().length, 2)
    assert.equal((await travel(a, d, { groups: ['dbs'] })).result.same.dbs, 1)
  })
  await test('a business nobody wrote in yet gives its place', async () => {
    const e = computer('e')
    const empty = makeDb(e, 'My business', [])
    put(join(e.home, 'kybernos/kybernos-db/business.json'), { db: empty.id })
    const r = await travel(a, e, { groups: ['dbs'] })
    assert.equal(read(join(e.home, 'kybernos/kybernos-db/business.json')).db, crm.id)
    await undoSetup({ home: e.home, journal: r.journal, deps: e.deps })
    assert.equal(read(join(e.home, 'kybernos/kybernos-db/business.json')).db, empty.id)
  })
  await test('only the chosen groups arrive', async () => {
    const f = computer('f')
    const r = await travel(a, f, { want: ['skills'] })
    assert.deepEqual(r.result.added, { skills: 2 })
    assert.equal(existsSync(join(f.home, 'kybers')), false)
  })
  await test('fifty lessons at most: what is here stays, the most used of the rest comes in', async () => {
    const g = computer('g')
    const h = computer('h')
    const rows = (p, k) => Array.from({ length: k }, (_, i) => JSON.stringify({ ts: i, text: p + String(i), uses: i })).join('\n') + '\n'
    put(join(g.home, 'kybers/default/memory/lessons.jsonl'), rows('new ', 10))
    put(join(h.home, 'kybers/default/memory/lessons.jsonl'), rows('old ', 45))
    const r = await travel(g, h, { groups: ['lessons'] })
    const now = readFileSync(join(h.home, 'kybers/default/memory/lessons.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).text)
    assert.equal(now.length, 50)
    assert.deepEqual(now.slice(45), ['new 5', 'new 6', 'new 7', 'new 8', 'new 9'])
    assert.deepEqual(r.result.left, [{ group: 'lessons', name: '', why: 'no_room', count: 5 }])
    assert.equal(existsSync(join(h.home, 'kybers/default/memory/lessons.jsonl.lock')), false)
  })
  await test('a copy that fails half way leaves the computer as it was', async () => {
    const k = computer('k')
    put(join(k.home, 'skills/other/SKILL.md'), 'x')
    const was = tree(k.home)
    k.deps.workspaces.create = async () => { throw new Error('disk full') }
    await assert.rejects(() => travel(a, k), /disk full/)
    assert.deepEqual(Object.keys(tree(k.home)).filter((f) => !/lessons.jsonl$|AGENTS.md$/.test(f)), Object.keys(was))
    assert.equal(existsSync(join(k.home, 'kybers/shop')), false)
  })
  await test('OS-65: skill filenames that resemble object keys do not invalidate mixed imports', async () => {
    const source = computer('mixed-source')
    const target = computer('mixed-target')
    const keys = ['alpha', 'beta', 'constructor', 'prototype']
    for (const key of keys) put(join(source.home, 'skills', key, 'SKILL.md'), key)
    const { journal } = await travel(source, target, { groups: ['skills'] })
    assert.deepEqual(journal.done.map((e) => e.key), keys)
    assert.equal(validJournal(journal, journal.id), true)
    for (const key of ['constructor', 'prototype', '__proto__']) {
      assert.equal(validJournal({ ...journal, done: [{ kind: 'workspace-memory', key }] }, journal.id), false)
    }
    await undoSetup({ home: target.home, journal })
    assert.deepEqual(readdirSync(join(target.home, 'skills')), [])
  })
  await test('OS-65: restarting across the second skill rename rolls back the whole import', async () => {
    const dir = join(root, 'incoming')
    const keys = ['alpha', 'constructor', 'prototype', 'beta']
    for (const key of keys) put(join(dir, 'skills', key, 'SKILL.md'), key)
    for (const scenario of ['after', 'before', 'staged', 'saved', 'replaced', 'edited', 'recycled', 'occupied', 'retry', 'mixed']) {
      const items = (scenario === 'mixed' ? keys : ['alpha', 'beta']).map((key) => ({ group: 'skills', key }))
      const cut = ({ replaced: 'saved', edited: 'saved', recycled: 'staged', occupied: 'after', retry: 'saved', mixed: 'after' })[scenario] ?? scenario
      const { home } = computer('restart-' + scenario)
      const file = join(home, 'journal.json')
      const skills = join(home, 'skills')
      const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
        import { applySetup } from ${JSON.stringify(new URL('./setup-store.mjs', import.meta.url).href)}
        import { existsSync, writeFileSync } from 'node:fs'
        const [cut, file, beta, options] = process.argv.slice(1)
        await applySetup({ ...JSON.parse(options), save: async (journal) => {
          if (cut === 'after' && existsSync(beta)) process.exit(73)
          writeFileSync(file, JSON.stringify(journal))
          if (cut === 'before' && journal.pending?.key === 'beta') process.exit(73)
          if (cut === 'staged' && journal.pending?.key === 'beta' && journal.pending.ino) process.exit(73)
          if (cut === 'saved' && existsSync(beta)) process.exit(73)
        } })
      `, cut, file, join(skills, 'beta'), JSON.stringify({ home, dir, manifest: { items }, groups: ['skills'] })], { encoding: 'utf8' })
      assert.equal(child.status, 73, child.stderr)
      const journal = read(file)
      assert.equal(journal.state, 'running')
      assert.equal(validJournal(journal, journal.id), true)
      if (scenario === 'mixed') assert.deepEqual(journal.done.map((e) => e.key), keys.slice(0, -1))
      assert.equal(existsSync(join(skills, 'alpha')), true)
      const local = cut === 'before' || cut === 'staged'
      assert.equal(existsSync(join(skills, 'beta')), !local)
      if (local) put(join(skills, 'beta/SKILL.md'), 'beta') // Same content, different directory.
      const save = async (j) => put(file, j)
      if (scenario === 'retry') {
        await assert.rejects(undoSetup({ home, journal, force: true, save: async () => { throw new Error('interrupted') } }), /interrupted/)
        assert.deepEqual(readdirSync(skills), [])
        assert.equal(read(file).state, 'running')
        put(join(skills, 'alpha/SKILL.md'), 'new')
        const { kept } = await undoSetup({ home, journal: read(file), force: true, save })
        assert.deepEqual(kept, [{ group: 'skills', name: 'alpha' }])
        assert.equal(readFileSync(join(skills, 'alpha/SKILL.md'), 'utf8'), 'new')
        continue
      }
      if (scenario === 'replaced' || scenario === 'edited') {
        // Keep the old directories alive so the filesystem cannot reuse their inodes.
        if (scenario === 'replaced') {
          for (const { key } of items) renameSync(join(skills, key), join(home, key))
          put(join(skills, 'alpha/SKILL.md'), 'alpha')
        } else put(join(skills, 'alpha/SKILL.md'), 'edited')
        put(join(skills, 'beta/SKILL.md'), 'local')
        const before = tree(skills)
        const { kept } = await undoSetup({ home, journal, force: true, save })
        assert.deepEqual(tree(skills), before)
        assert.deepEqual(kept.map((k) => k.name).sort(), ['alpha', 'beta'])
        continue
      }
      if (scenario === 'recycled' || scenario === 'occupied') {
        const stage = join(skills, journal.pending.stage)
        if (scenario === 'recycled') renameSync(stage, join(home, 'old-stage'))
        put(join(stage, 'SKILL.md'), 'local')
        const { kept } = await undoSetup({ home, journal, force: true, save })
        assert.equal(readFileSync(join(stage, 'SKILL.md'), 'utf8'), 'local')
        assert.equal(kept.some((k) => k.name === 'beta'), true)
        assert.equal(existsSync(join(skills, 'alpha')), false)
        assert.equal(existsSync(join(skills, 'beta')), local)
        continue
      }
      await undoSetup({ home, journal, force: true, save })
      assert.deepEqual(readdirSync(skills), local ? ['beta'] : [])
      assert.equal(read(file).state, 'undone')
      assert.equal(read(file).pending, undefined)
      put(join(skills, 'alpha/SKILL.md'), 'new')
      await undoSetup({ home, journal: read(file), force: true, save })
      assert.equal(readFileSync(join(skills, 'alpha/SKILL.md'), 'utf8'), 'new')
      if (local) assert.equal(readFileSync(join(skills, 'beta/SKILL.md'), 'utf8'), 'beta')
    }
  })
  await test('the skills of a team follow their new names, wherever they are written', () => {
    const map = new Map([['a', 'a-2']])
    assert.equal(renameTeam('id: t\nskills: [a, "b"]\nname: T\r\nroles:\n  - id: a\n', { skills: map }), 'id: t\nskills: [a-2, "b"]\nname: T\r\nroles:\n  - id: a\n')
    assert.equal(renameTeam('skills:\n  - "a"\n  - ab\n', { skills: map }), 'skills:\n  - "a-2"\n  - ab\n')
  })
  console.log('test-setup-store: ' + String(checks) + ' checks ok')
} finally { try { chmodSync(root, 0o700) } catch (e) { /* its own */ } rmSync(root, { recursive: true, force: true }) }

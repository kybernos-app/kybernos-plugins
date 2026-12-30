// The copies of « Your setup » from the page to the other computer and back (setup-host.mjs), with the runner's part played here: the real one is services/computer-image/runner.test.mjs.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { SETUP_CAPABILITY, createSetupHost, setupAnswer, setupAnswerOf, setupJobOf, setupLine } from './setup-host.mjs'
import { applySetup } from './setup-store.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-setup-host-'))
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text) }
let checks = 0
const test = async (name, run) => { await run(); checks += 1; console.log('  ok  ' + name) }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const OLD = '33333333-3333-4333-8333-333333333333'
const GROUPS = ['teams', 'skills', 'lessons', 'workspaces', 'dbs', 'automations', 'settings']

const hosts = new Map()
const wire = { cut: null, seen: [] }
const sentBack = new Map()
let jobN = 0
/** What the server and a computer's runner do of one job. */
const runner = async ({ computer, line, files, stopped, onSent }) => {
  wire.seen.push(setupJobOf(line).op)
  if (wire.cut !== null) { const e = wire.cut; wire.cut = null; return { ok: false, error: e } }
  const missions = join(root, 'missions-' + computer)
  const id = 'job' + String(jobN += 1)
  const dirs = { in: join(missions, id, 'in'), out: join(missions, id, 'out') }
  mkdirSync(dirs.in, { recursive: true }); mkdirSync(dirs.out, { recursive: true })
  for (const f of files) { if (stopped()) return { ok: false, error: 'stopped' }; writeFileSync(join(dirs.in, f.name), await f.read()); onSent(f) }
  const host = hosts.get(computer)
  const first = await host.jobRoute({ line, ...dirs }, { missions })
  if (first.ok !== true) return { ok: true, answer: setupAnswer({ ok: false, error: first.error }), jobId: id }
  for (;;) {
    const r = await host.jobRoute({ line, wait: true }, { missions })
    if (r.state === 'done') { sentBack.set(id, dirs.out); return { ok: true, answer: r.answer, jobId: id } }
    await sleep(5)
  }
}
const computer = (name, id, account = 'me') => {
  const home = join(root, name)
  mkdirSync(home, { recursive: true })
  const host = createSetupHost({
    home: () => home,
    self: () => ({ id, name, cloud: id !== '' }),
    account: () => account,
    store: () => ({ tasks: null, workspaces: null }),
    computers: async () => ({ connected: true, computers: [{ id: A, name: 'Home', state: 'awake', isHome: true, capabilities: [SETUP_CAPABILITY] }, { id: B, name: 'Studio', state: 'asleep', isHome: false, capabilities: [SETUP_CAPABILITY, 'ask_approvals'] }, { id: OLD, name: 'Old', state: 'awake', isHome: false, capabilities: [] }] }),
    job: runner,
    partBytes: 64 * 1024,
    bring: async (jobId, dir) => { const names = readdirSync(sentBack.get(jobId)); for (const n of names) cpSync(join(sentBack.get(jobId), n), join(dir, n)); return { saved: names, failed: 0, listed: true } },
    log: (line) => { if (!/disk full/.test(line)) console.error(line) },
  })
  if (id !== '') hosts.set(id, host)
  return { home, host }
}
const until = async (host, started) => {
  assert.equal(started.ok, true, JSON.stringify(started))
  for (;;) { const r = host.jobStateRoute(started.job.id); if (r.job.state !== 'running') { await sleep(20); return r.job } await sleep(5) }
}
const skill = (home, name, text = name) => put(join(home, 'skills', name, 'SKILL.md'), '---\nname: ' + name + '\n---\n' + text)
const workOf = (home) => { try { return readdirSync(join(home, 'kybernos/setup/work')) } catch (e) { return [] } }

try {
  const mac = computer('MacBook', '')
  const home = computer('Home', A)
  const studio = computer('Studio', B)
  skill(mac.home, 'tone')
  put(join(mac.home, 'kybers/shop/kyber.yml'), 'id: shop\nname: Shop team\n')
  // Bigger than one job holds: five parts, on their way in two jobs.
  put(join(mac.home, 'skills/tone/one.bin'), Buffer.concat([Buffer.alloc(1), randomBytes(60e3)]))
  for (const n of ['two', 'three', 'four', 'five']) put(join(mac.home, 'skills/tone/' + n + '.bin'), Buffer.concat([Buffer.alloc(1), randomBytes(60e3)]))

  await test('the line of a job is exact, and says nothing else can be one', () => {
    const job = { op: 'look', id: A }
    assert.deepEqual(setupJobOf(setupLine(job)), job)
    for (const bad of ['hello ' + setupLine(job), setupLine(job) + ' and more', setupLine({ op: 'run', id: A }), setupLine({ op: 'look', id: '../x' }), '[kybernos-setup ****]', null]) assert.equal(setupJobOf(bad), null)
    assert.deepEqual(setupAnswerOf(setupAnswer({ ok: true, x: 'é' })), { ok: true, x: 'é' })
  })
  await test('the page is told what is here and which computers can take a copy', async () => {
    const s = await mac.host.stateRoute()
    assert.deepEqual([s.here.name, s.here.groups.teams.count, s.here.groups.skills.count], ['MacBook', 1, 1])
    assert.deepEqual(s.computers.map((c) => [c.name, c.able]), [['Home', true], ['Studio', true], ['Old', false]])
    assert.equal(s.job, null)
  })
  let done
  await test('this computer to a cloud computer, in several jobs', async () => {
    wire.seen = []
    done = await until(mac.host, await mac.host.copyRoute({ from: '', to: A, groups: GROUPS }))
    assert.equal(done.state, 'done', JSON.stringify(done))
    assert.deepEqual(wire.seen, ['parts', 'apply'])
    assert.deepEqual(done.out.result.added, { teams: 1, skills: 1 })
    assert.equal(done.out.result.safety, true)
    assert.ok(readFileSync(join(home.home, 'skills/tone/five.bin')).equals(readFileSync(join(mac.home, 'skills/tone/five.bin'))))
    assert.deepEqual([workOf(mac.home), workOf(home.home)], [[], []])
    assert.equal(readdirSync(join(home.home, 'kybernos/setup/safety')).length, 1)
  })
  await test('undone from the page', async () => {
    assert.equal((await mac.host.stateRoute()).last.id, done.id)
    const u = await until(mac.host, await mac.host.undoRoute({ id: done.id }))
    assert.deepEqual([u.state, u.out.kept], ['done', []])
    assert.equal(existsSync(join(home.home, 'skills/tone')), false)
    assert.equal((await mac.host.stateRoute()).last, null)
    assert.equal((await mac.host.undoRoute({ id: done.id })).ok, true)
    await sleep(50)
  })
  for (const n of ['one', 'two', 'three', 'four']) rmSync(join(mac.home, 'skills/tone/' + n + '.bin'))
  await test('a cloud computer to this one, and to another cloud computer', async () => {
    skill(studio.home, 'edit')
    for (const n of ['a', 'b', 'c', 'd', 'e']) cpSync(join(mac.home, 'skills/tone/five.bin'), join(studio.home, 'skills/edit/' + n + '.bin'))
    // Five copies of one file weigh as much as five files here: each is past what gzip looks back at.
    wire.seen = []
    const back = await until(mac.host, await mac.host.copyRoute({ from: B, to: '', groups: ['skills'] }))
    assert.equal(back.state, 'done', JSON.stringify(back))
    assert.deepEqual(wire.seen, ['pack', 'fetch'])
    assert.equal(existsSync(join(mac.home, 'skills/edit/e.bin')), true)
    wire.seen = []
    const over = await until(mac.host, await mac.host.copyRoute({ from: B, to: A, groups: ['skills'] }))
    assert.equal(over.state, 'done', JSON.stringify(over))
    assert.deepEqual(wire.seen, ['pack', 'fetch', 'parts', 'apply'])
    assert.equal(existsSync(join(home.home, 'skills/edit/e.bin')), true)
    assert.deepEqual([workOf(mac.home), workOf(studio.home), workOf(home.home)], [[], [], []])
  })
  await test('looking inside a cloud computer is remembered', async () => {
    const r = await until(mac.host, await mac.host.lookRoute({ computer: B }))
    assert.equal(r.out.groups.skills.count, 1)
    assert.equal((await mac.host.stateRoute()).computers[1].seen.groups.skills.names[0], 'edit')
  })
  await test('refusals: an old image, an unknown computer, nothing chosen, the same computer twice, two at once', async () => {
    assert.equal((await mac.host.copyRoute({ from: '', to: OLD, groups: GROUPS })).error, 'update_needed')
    assert.equal((await mac.host.copyRoute({ from: '', to: '44444444-4444-4444-8444-444444444444', groups: GROUPS })).error, 'no_computer')
    assert.equal((await mac.host.copyRoute({ from: '', to: A, groups: ['chats'] })).error, 'invalid_request')
    assert.equal((await mac.host.copyRoute({ from: A, to: A, groups: GROUPS })).error, 'invalid_request')
    const one = await mac.host.copyRoute({ from: '', to: A, groups: ['teams'] })
    assert.equal((await mac.host.copyRoute({ from: '', to: B, groups: ['teams'] })).error, 'busy')
    await until(mac.host, one)
  })
  await test('stopped before it is put in place: nothing changed over there', async () => {
    skill(mac.home, 'late')
    const r = await mac.host.copyRoute({ from: '', to: A, groups: ['skills'] })
    assert.equal(mac.host.stopRoute({ id: r.job.id }).ok, true)
    const j = await until(mac.host, r)
    assert.deepEqual([j.state, j.error], ['failed', 'stopped'])
    assert.equal(existsSync(join(home.home, 'skills/late')), false)
  })
  await test('what fails over there is said here', async () => {
    wire.cut = 'not_answering'
    assert.equal((await until(mac.host, await mac.host.copyRoute({ from: '', to: A, groups: ['skills'] }))).error, 'not_answering')
  })

  const download = async (id) => {
    const res = new PassThrough()
    const heads = {}
    res.writeHead = (status, h) => { heads.status = status; Object.assign(heads, h) }
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    await mac.host.fileRoute(id, res)
    return { heads, bytes: Buffer.concat(chunks) }
  }
  const upload = (host, bytes) => host.uploadRoute(Readable.from([bytes]))
  let file
  await test('a file: protected unless the person says otherwise, downloaded once', async () => {
    rmSync(join(mac.home, 'skills/edit'), { recursive: true })
    assert.equal((await mac.host.saveRoute({ groups: GROUPS })).error, 'passphrase_needed')
    assert.equal((await mac.host.saveRoute({ groups: GROUPS, passphrase: 'short' })).error, 'passphrase_short')
    assert.equal((await mac.host.saveRoute({ groups: GROUPS, unprotected: true })).ok, true)
    const r = await mac.host.saveRoute({ groups: GROUPS, passphrase: 'correct horse battery' })
    assert.match(r.name, /^kybernos-setup-\d{4}-\d\d-\d\d\.kybernos$/)
    const d = await download(r.id)
    assert.equal(d.heads.status, 200)
    assert.equal(d.bytes.length, r.size)
    file = d.bytes
    assert.equal((await download(r.id)).heads.status, 404)
  })
  const other = computer('Other', '', 'somebody')
  await test('imported on a computer of another account: opened, read, then put in place', async () => {
    const up = await upload(other.host, file)
    assert.equal(up.sealed, true)
    assert.equal((await other.host.openRoute({ id: up.id })).error, 'passphrase_needed')
    assert.equal((await other.host.openRoute({ id: up.id, passphrase: 'not this one at all' })).error, 'passphrase_wrong')
    const o = await other.host.openRoute({ id: up.id, passphrase: 'correct horse battery' })
    assert.deepEqual([o.ok, o.mine, o.from.name, o.groups.teams.count], [true, false, 'MacBook', 1])
    assert.equal(existsSync(join(other.home, 'skills')), false)
    assert.equal((await other.host.readRoute({ id: up.id, path: 'skills/tone/SKILL.md' })).text.includes('tone'), true)
    assert.equal((await other.host.readRoute({ id: up.id, path: '../../../state' })).ok, false)
    const j = await until(other.host, other.host.importRoute({ id: up.id, groups: ['teams'] }))
    assert.deepEqual([j.state, j.out.result.added], ['done', { teams: 1 }])
    assert.equal(existsSync(join(other.home, 'skills')), false)
    assert.deepEqual(workOf(other.home), [])
    assert.equal((await until(other.host, await other.host.undoRoute({ id: j.id }))).state, 'done')
    assert.equal(existsSync(join(other.home, 'kybers/shop')), false)
  })
  await test('what is not a setup is refused at once', async () => {
    assert.equal((await upload(other.host, Buffer.from('a picture'))).error, 'not_a_setup')
    assert.deepEqual(workOf(other.home), [])
  })
  await test('an import cut by a restart is taken back when DSH starts again', async () => {
    const id = '55555555-5555-4555-8555-555555555555'
    const dir = join(root, 'half-source')
    const journals = join(other.home, 'kybernos/setup/journals')
    skill(dir, 'half')
    const install = async () => {
      const { journal } = await applySetup({ id, home: other.home, dir, groups: ['skills'], manifest: { items: [{ group: 'skills', key: 'half' }] } })
      return { ...journal, state: 'running' }
    }
    put(join(journals, id + '.json'), JSON.stringify(await install()))
    await Promise.all([other.host.recover(), other.host.recover()])
    assert.equal(existsSync(join(other.home, 'skills/half')), false)
    assert.equal(JSON.parse(readFileSync(join(other.home, 'kybernos/setup/journals', id + '.json'))).state, 'undone')
    const next = await install()
    put(join(journals, id + '.json.tmp'), JSON.stringify(next))
    put(join(journals, A + '.json'), JSON.stringify(next)) // Wrong file name.
    put(join(journals, B + '.json'), JSON.stringify({ ...next, id: B, done: [null, ...next.done] }))
    put(join(journals, OLD + '.json'), '{')
    await other.host.recover()
    assert.equal(existsSync(join(other.home, 'skills/half')), true, 'never replay a stale temporary journal')
    put(join(journals, A + '.json'), JSON.stringify({ ...next, id: A, done: [{ kind: 'automations', tasks: [] }] })) // No task store here.
    put(join(journals, id + '.json'), JSON.stringify(next))
    await other.host.recover()
    assert.equal(existsSync(join(other.home, 'skills/half')), false, 'one failing journal cannot block the next')
    assert.equal(JSON.parse(readFileSync(join(journals, A + '.json'))).state, 'running')
  })
  await test('the runner cannot name a folder outside its missions', async () => {
    const missions = join(root, 'missions-' + A)
    assert.equal((await home.host.jobRoute({ line: setupLine({ op: 'look', id: A }), in: home.home, out: home.home }, { missions })).error, 'invalid_request')
  })
  if (process.platform !== 'win32') assert.equal(statSync(join(mac.home, 'kybernos/setup')).mode & 0o077, 0)
  console.log('test-setup-host: ' + String(checks) + ' checks ok')
} finally { rmSync(root, { recursive: true, force: true }) }

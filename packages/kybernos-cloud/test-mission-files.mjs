// The files of a mission handed to a cloud computer (mission-files.mjs, mission-transfer.mjs, step 2 of 2026-12-08): what may travel, what stays and why, and the way back
// into the chat's folder. Real files in a throw-away folder; the server is a fake.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FILE_MAX_BYTES, FILES_MAX, leftLine, listFiles, pickFiles, safeName, secretName, secretText, sha256, uniqueName } from './mission-files.mjs'
import { backFolderName, createMissionTransfer } from './mission-transfer.mjs'
import { createComputerTurn, renderAnswer } from './computer-turn.mjs'

const here = dirname(fileURLToPath(import.meta.url))
let passed = 0
const ok = (name) => { passed += 1; console.log('  ✓ ' + name) }
const io = { realpath: fsp.realpath, stat: fsp.stat, readFile: fsp.readFile, readdir: fsp.readdir, mkdir: fsp.mkdir, writeFile: fsp.writeFile, rename: fsp.rename }

{
  assert.equal(readFileSync(join(here, 'mission-files.mjs'), 'utf8'), readFileSync(join(here, '..', '..', 'services', 'computer-image', 'mission-files.mjs'), 'utf8'))
  const docker = readFileSync(join(here, '..', '..', 'services', 'computer-image', 'Dockerfile'), 'utf8')
  assert.ok(/services\/computer-image\/mission-files\.mjs/.test(docker), 'the image copies it next to the runner')
  ok('the cloud computer\'s copy is the same file, byte for byte, and the image carries it')
}

{
  for (const n of ['.env', '.env.local', 'prod.pem', 'server.key', 'id_rsa', 'id_ed25519.pub', 'main.tfvars', 'aws-credentials.json', 'cert.p12', '.npmrc', '.netrc', 'secrets.yaml', 'sub/dir/.env']) assert.equal(secretName(n), true, n)
  for (const n of ['report.pdf', 'notes.txt', 'environment.md', 'keyboard.png', 'data.csv']) assert.equal(secretName(n), false, n)
  assert.equal(secretText(Buffer.from('hello\n-----BEGIN OPENSSH PRIVATE KEY-----\nabc')), true)
  assert.equal(secretText(Buffer.from('key = AKIA' + 'ABCDEFGHIJKLMNOP')), true)
  assert.equal(secretText(Buffer.from('token: ghp_' + 'a'.repeat(36))), true)
  assert.equal(secretText(Buffer.from('a plain report about keys and tokens')), false)
  assert.equal(secretText(Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('AKIA' + 'ABCDEFGHIJKLMNOP')])), false, 'a binary file is judged by its name only')
  ok('a secret is known by its name (.env, keys, credentials) or by a key in its text')
}

{
  assert.equal(safeName('a/b/report.pdf'), 'report.pdf')
  assert.equal(safeName('..'), null)
  assert.equal(safeName('bad' + String.fromCharCode(10) + 'name.txt'), 'badname.txt')
  assert.equal(safeName('x'.repeat(300)).length, 200)
  const taken = new Set()
  assert.deepEqual(['a.txt', 'a.txt', 'a.txt', 'b'].map((n) => uniqueName(n, taken)), ['a.txt', 'a (2).txt', 'a (3).txt', 'b'])
  ok('a file travels under its own plain name, never a path, and two files never share one')
}

{
  const root = mkdtempSync(join(tmpdir(), 'kb-mission-'))
  const outside = mkdtempSync(join(tmpdir(), 'kb-outside-'))
  mkdirSync(join(root, 'docs'))
  writeFileSync(join(root, 'docs', 'brief.md'), '# Brief\nDo the thing.')
  writeFileSync(join(root, 'data.csv'), 'a,b\n1,2\n')
  writeFileSync(join(root, '.env'), 'X=1')
  writeFileSync(join(root, 'config.txt'), 'token sk-' + 'x'.repeat(30))
  writeFileSync(join(outside, 'private.txt'), 'not yours')
  symlinkSync(join(outside, 'private.txt'), join(root, 'link.txt'))
  const got = await pickFiles({ root, paths: ['docs/brief.md', 'data.csv', '.env', 'config.txt', '../' + outside.split('/').pop() + '/private.txt', outside + '/private.txt', 'link.txt', 'docs', 'nope.txt', 'docs/../data.csv'], io })
  assert.deepEqual(got.files.map((f) => f.name), ['brief.md', 'data.csv', 'data (2).csv'])
  assert.equal(got.files[0].sha256, sha256(Buffer.from('# Brief\nDo the thing.')))
  assert.deepEqual(got.left.map((l) => l.path.endsWith('private.txt') ? 'private:' + l.why : l.path + ':' + l.why), ['.env:secret', 'config.txt:secret', 'private:outside', 'private:outside', 'link.txt:outside', 'docs:not_a_file', 'nope.txt:missing'])
  assert.match(leftLine(got.left.slice(0, 2)), /^\.env \(looks like a secret\), config\.txt \(looks like a secret\)$/)
  ok('only files of the chat\'s folder go: a secret, a path or a link that leads out, a folder and a missing file stay, each with its reason')

  writeFileSync(join(root, 'big.bin'), Buffer.alloc(FILE_MAX_BYTES + 1))
  const many = []
  for (let i = 0; i < FILES_MAX + 2; i += 1) { writeFileSync(join(root, 'f' + i + '.txt'), 'x' + i); many.push('f' + i + '.txt') }
  const limited = await pickFiles({ root, paths: ['big.bin', ...many], io })
  assert.equal(limited.files.length, FILES_MAX)
  assert.deepEqual(limited.left.map((l) => l.why), ['too_large', 'too_many', 'too_many'])
  ok('a file over 25 MB and the files past 20 stay')

  mkdirSync(join(root, 'out', 'deep', 'er'), { recursive: true })
  writeFileSync(join(root, 'out', 'a.txt'), 'a')
  writeFileSync(join(root, 'out', 'deep', 'b.txt'), 'b')
  writeFileSync(join(root, 'out', 'deep', 'er', 'c.txt'), 'c')
  assert.deepEqual(await listFiles(join(root, 'out'), io), ['a.txt', 'deep/b.txt', 'deep/er/c.txt'])
  assert.deepEqual(await listFiles(join(root, 'nothing'), io), [])
  ok('the computer lists what a mission wrote in its out folder, three levels deep')
}

{
  assert.equal(backFolderName('Résume le rapport Q3, s\'il te plaît !', Date.UTC(2026, 11, 8)), '2026-12-08-resume-le-rapport-q3-s-il-te-plait')
  assert.equal(backFolderName('!!!', Date.UTC(2026, 11, 8)), '2026-12-08-mission')
  ok('files come back into cloud/<date>-<what the mission said> of the chat\'s folder')
}

/** A fake server for the transfer: files the person sent, and files a job made. */
const fakeServer = () => {
  const calls = []
  const store = new Map()
  const outOf = new Map()
  let n = 0
  const id = () => 'aaaaaaaa-0000-4000-8000-' + String(++n).padStart(12, '0')
  const binary = async (o) => {
    calls.push({ method: o.method, path: o.path, size: o.bytes ? o.bytes.length : 0, headers: o.headers })
    if (o.method === 'POST' && o.path.startsWith('/v1/me/mission-files?name=')) {
      if (o.headers['x-content-sha256'] !== sha256(o.bytes)) return { status: 400, json: { error: 'checksum_mismatch' }, bytes: null }
      const i = id(); store.set(i, { name: decodeURIComponent(o.path.split('=')[1]), bytes: o.bytes }); return { status: 201, json: { id: i }, bytes: null }
    }
    const m = o.path.match(/^\/v1\/me\/mission-files\?job_id=(.+)$/)
    if (o.method === 'GET' && m) return { status: 200, json: { files: (outOf.get(m[1]) || []).filter((i) => store.has(i)).map((i) => ({ id: i, name: store.get(i).name, size: store.get(i).bytes.length, sha256: sha256(store.get(i).bytes) })) }, bytes: null }
    const f = o.path.match(/^\/v1\/me\/mission-files\/(.+)$/)
    if (o.method === 'GET' && f) return store.has(f[1]) ? { status: 200, json: null, bytes: store.get(f[1]).bytes } : { status: 404, json: null, bytes: null }
    if (o.method === 'DELETE' && f) { store.delete(f[1]); return { status: 204, json: null, bytes: null } }
    return { status: 404, json: null, bytes: null }
  }
  const made = (jobId, name, bytes) => { const i = id(); store.set(i, { name, bytes: Buffer.from(bytes) }); outOf.set(jobId, [...(outOf.get(jobId) || []), i]) }
  return { calls, store, binary, made }
}

{
  const root = mkdtempSync(join(tmpdir(), 'kb-turn-'))
  writeFileSync(join(root, 'brief.md'), 'the brief')
  writeFileSync(join(root, '.env'), 'X=1')
  const srv = fakeServer()
  let clock = 1_800_000_000_000
  const transfer = createMissionTransfer({ binary: srv.binary, io, workingDir: async (exec) => (exec && exec.agent ? root : null), now: () => clock })
  const JOB = 'bbbbbbbb-0000-4000-8000-000000000001'
  const posted = []
  let answered = false
  const turn = createComputerTurn({
    apiCall: async (path, o) => {
      if (path === '/v1/me/kyby') return { status: 200, body: { kyber_id: 'kyby_abc123', thread_id: '7a6b5c4d-1111-4222-8333-444455556666' } }
      if (o.method === 'POST' && path.includes('/dispatch')) { posted.push(o.body); return { status: 202, body: { job: { id: JOB }, message: { position: 3 } } } }
      if (answered) { srv.made(JOB, 'summary.md', '# Summary'); srv.made(JOB, '../evil.sh', 'x'); return { status: 200, body: { messages: [{ role: 'assistant', content: 'Done: summary.md' }] } } }
      answered = true
      return { status: 200, body: { messages: [] } }
    },
    token: () => 'tok', target: () => '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01', sleep: async (ms) => { clock += ms }, now: () => clock, turnId: () => 'dshct_1', transfer,
  })
  const out = await turn.run({ mission: 'Summarise the brief', context: 'The person wants it in French. ' + 'x'.repeat(3000), files: ['brief.md', '.env'] }, { agent: {} })
  assert.equal(out.ok, true)
  assert.deepEqual(out.files_sent, ['brief.md'])
  assert.deepEqual(out.files_left_here, [{ path: '.env', why: 'secret' }])
  assert.equal(posted[0].file_ids.length, 1, 'the dispatch names the file sent')
  assert.ok(posted[0].message.startsWith('Summarise the brief\n\nWhat the person\'s chat already settled (for context):\nThe person wants it in French.'))
  assert.ok(posted[0].message.length < 'Summarise the brief'.length + 2100, 'the context is clipped to 2,000 characters')
  assert.equal(srv.calls.filter((c) => c.method === 'POST').length, 1, '.env never left the machine')
  const folder = join('cloud', '2027-01-15-summarise-the-brief')
  assert.deepEqual(out.files_back, [join(folder, 'summary.md'), join(folder, 'evil.sh')], 'a name with a path comes back as a plain name, inside the folder')
  assert.equal(readFileSync(join(root, folder, 'summary.md'), 'utf8'), '# Summary')
  assert.equal(existsSync(join(root, 'evil.sh')), false)
  assert.deepEqual([...srv.store.values()].map((f) => f.name), ['brief.md'], 'what came back is deleted on the server once written here (the brief waits for the computer, which deletes it once taken)')
  assert.match(renderAnswer(out), /Files sent: brief\.md\.\nStayed on this machine: \.env \(looks like a secret\)\.\nFiles it made, now in this chat's folder: cloud\//)
  ok('a mission carries the chat\'s context and its files, keeps the secret here, and brings back what the computer made into the chat\'s folder')

  // A refused dispatch: the files sent for it are withdrawn at once.
  const srv2 = fakeServer()
  const t2 = createComputerTurn({
    apiCall: async (path, o) => (path === '/v1/me/kyby' ? { status: 200, body: { kyber_id: 'kyby_abc123', thread_id: '7a6b5c4d-1111-4222-8333-444455556666' } } : { status: 402, body: { error: 'insufficient_quota' } }),
    token: () => 'tok', target: () => '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01', sleep: async () => {}, now: () => clock, turnId: () => 'dshct_2',
    transfer: createMissionTransfer({ binary: srv2.binary, io, workingDir: async () => root, now: () => clock }),
  })
  const refused = await t2.run({ mission: 'x', files: ['brief.md'] }, { agent: {} })
  assert.equal(refused.ok, false)
  assert.equal(srv2.store.size, 0, 'nothing waits on the server for a mission that did not go')
  assert.deepEqual(srv2.calls.map((c) => c.method), ['POST', 'DELETE'])
  ok('a mission the server refused leaves no file on the server')

  // The tool stopped waiting: the files come back at the next look.
  const srv3 = fakeServer()
  const tr3 = createMissionTransfer({ binary: srv3.binary, io, workingDir: async () => root, now: () => clock })
  const JOB3 = 'bbbbbbbb-0000-4000-8000-000000000003'
  const t3 = createComputerTurn({
    apiCall: async (path, o) => (path === '/v1/me/kyby' ? { status: 200, body: { kyber_id: 'kyby_abc123', thread_id: '7a6b5c4d-1111-4222-8333-444455556666' } } : o.method === 'POST' ? { status: 202, body: { job: { id: JOB3 }, message: { position: 3 } } } : { status: 200, body: { messages: [] } }),
    token: () => 'tok', target: () => '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01', sleep: async (ms) => { clock += ms }, now: () => clock, turnId: () => 'dshct_3', transfer: tr3,
  })
  const slow = await t3.run({ mission: 'Long job' }, { agent: {} })
  assert.equal(slow.error, 'toujours_en_cours')
  assert.match(slow.hint, /under cloud\//)
  assert.deepEqual(await t3.collect(), [], 'nothing made yet: still waited for')
  srv3.made(JOB3, 'result.txt', 'later')
  const later = await t3.collect()
  assert.equal(later.length, 1)
  assert.equal(readFileSync(join(root, later[0].saved[0]), 'utf8'), 'later')
  assert.equal(tr3.waiting(), 0)
  ok('a mission that answers after the wait still brings its files back, at the next look')

  // No folder for the chat: nothing is read, the files are said to stay.
  const t4 = createComputerTurn({
    apiCall: async (path, o) => (path === '/v1/me/kyby' ? { status: 200, body: { kyber_id: 'kyby_abc123', thread_id: '7a6b5c4d-1111-4222-8333-444455556666' } } : o.method === 'POST' ? { status: 202, body: { job: { id: JOB3 }, message: { position: 3 } } } : { status: 200, body: { messages: [{ role: 'assistant', content: 'ok' }] } }),
    token: () => 'tok', target: () => '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01', sleep: async () => {}, now: () => clock, turnId: () => 'dshct_4',
    transfer: createMissionTransfer({ binary: fakeServer().binary, io, workingDir: async () => null, now: () => clock }),
  })
  const none = await t4.run({ mission: 'x', files: ['brief.md'] }, {})
  assert.deepEqual(none.files_left_here, [{ path: 'brief.md', why: 'missing' }])
  ok('with no working folder nothing is read, and the file is said to have stayed')
  void readdirSync
}

{
  // A run of a team's automation (2026-12-09): its answer and files come into Creations' cloud/<day>-<automation>/, and are deleted on the server.
  const root = mkdtempSync(join(tmpdir(), 'kb-runs-'))
  const listed = []
  const store = new Map([['cccccccc-0000-4000-8000-000000000001', { name: 'answer.md', bytes: Buffer.from('Done\n') }], ['cccccccc-0000-4000-8000-000000000002', { name: 'rapport.md', bytes: Buffer.from('# R') }]])
  const binary = async (o) => {
    if (o.method === 'GET' && o.path.startsWith('/v1/me/mission-files?')) { listed.push(o.path); return { status: 200, json: { files: [...store].map(([id, f]) => ({ id, name: f.name, size: f.bytes.length, sha256: sha256(f.bytes) })) }, bytes: null } }
    const f = o.path.match(/^\/v1\/me\/mission-files\/(.+)$/)
    if (o.method === 'GET' && f) return { status: 200, json: null, bytes: store.get(f[1]).bytes }
    if (o.method === 'DELETE' && f) { store.delete(f[1]); return { status: 204, json: null, bytes: null } }
    return { status: 404, json: null, bytes: null }
  }
  const tr = createMissionTransfer({ binary, io, workingDir: async () => null, now: () => 0 })
  const C = '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01'
  const got = await tr.bringRun('tok', { computer: C, runKey: 'session-1a', root, name: 'Veille des prix', endedAt: '2026-12-09T08:00:00Z' })
  assert.deepEqual(got.saved, [join('cloud', '2026-12-09-veille-des-prix', 'answer.md'), join('cloud', '2026-12-09-veille-des-prix', 'rapport.md')])
  assert.equal(listed[0], '/v1/me/mission-files?computer_id=' + C + '&run_key=session-1a')
  assert.equal(readFileSync(join(root, 'cloud', '2026-12-09-veille-des-prix', 'answer.md'), 'utf8'), 'Done\n')
  assert.equal(store.size, 0, 'taken, so deleted on the server')
  assert.equal((await tr.bringRun('tok', { computer: 'nope', runKey: 'session-1a', root, name: 'x' })).listed, false)
  assert.equal((await tr.bringRun('tok', { computer: C, runKey: 'bad key/', root, name: 'x' })).listed, false)
  ok('a team automation run\'s answer and files come into Creations, under cloud/<day>-<automation>')
}

console.log('\nmission files: ' + passed + ' groups of checks OK')

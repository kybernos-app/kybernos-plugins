// Plays a mission's files end to end on this machine, with no Docker and no account (step 2, 2026-12-08): the person's side (mission-transfer.mjs, real HTTP) sends a file and
// keeps a secret, the computer's runner (receiveMission / sendBack, real HTTP) fetches it and sends a report back, and the person's side brings the report into the chat's folder.
// The server is a stand-in on a loopback port that answers the routes of kybernos-server `feature/mission-files` as they are written (bytes, sha256, 201/204/404).
//
//   node services/computer-image/play-mission-files.mjs
//
// It prints each step and ends with « PLAY OK » or the step that failed. Everything is written in a throw-away folder.
import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sha = (b) => createHash('sha256').update(b).digest('hex')
const files = new Map()
const JOB = randomUUID()
const COMPUTER_TOKEN = 'kyd_play'
const PERSON_TOKEN = 'kyu_play'
const log = (line) => console.log('  ' + line)

const server = createServer(async (req, res) => {
  const chunks = []
  let size = 0
  // Capped like any host route (scripts/test-body-caps.mjs): a mission file is at most 25 MB.
  for await (const c of req) { size += c.length; if (size > 26 * 1024 * 1024) { res.writeHead(413).end(); return } chunks.push(c) }
  const body = Buffer.concat(chunks)
  const u = new URL(req.url, 'http://x')
  const who = req.headers.authorization === 'Bearer ' + PERSON_TOKEN ? 'person' : req.headers.authorization === 'Bearer ' + COMPUTER_TOKEN ? 'computer' : null
  const send = (status, json = null, bytes = null, headers = {}) => {
    res.writeHead(status, { ...(json !== null ? { 'content-type': 'application/json' } : { 'content-type': 'application/octet-stream' }), ...headers })
    res.end(json !== null ? JSON.stringify(json) : bytes)
  }
  if (who === null) return send(401, { error: 'unauthorized' })
  const id = u.pathname.split('/')[4]
  if (u.pathname === '/v1/me/mission-files' && req.method === 'POST' && who === 'person') {
    if (req.headers['x-content-sha256'] !== sha(body)) return send(400, { error: 'checksum_mismatch' })
    const fid = randomUUID()
    files.set(fid, { name: u.searchParams.get('name'), bytes: body, dir: 'in', job: null })
    return send(201, { id: fid, name: u.searchParams.get('name'), size: body.length, sha256: sha(body) })
  }
  if (u.pathname === '/v1/me/mission-files' && req.method === 'GET' && who === 'person') {
    const list = [...files.entries()].filter(([, f]) => f.dir === 'out' && f.job === u.searchParams.get('job_id')).map(([fid, f]) => ({ id: fid, name: f.name, size: f.bytes.length, sha256: sha(f.bytes) }))
    return send(200, { files: list })
  }
  if (u.pathname === '/v1/computer/mission-files' && req.method === 'POST' && who === 'computer') {
    if (req.headers['x-content-sha256'] !== sha(body)) return send(400, { error: 'checksum_mismatch' })
    if (u.searchParams.get('job_id') !== JOB) return send(404, { error: 'not_found' })
    const fid = randomUUID()
    files.set(fid, { name: u.searchParams.get('name'), bytes: body, dir: 'out', job: JOB })
    return send(201, { id: fid, name: u.searchParams.get('name'), size: body.length })
  }
  if (id !== undefined && files.has(id)) {
    const f = files.get(id)
    const mine = (who === 'computer' && f.dir === 'in') || (who === 'person' && (req.method === 'DELETE' || f.dir === 'out'))
    if (!mine) return send(404, { error: 'not_found' })
    if (req.method === 'GET') return send(200, null, f.bytes, { 'x-content-sha256': sha(f.bytes) })
    if (req.method === 'DELETE') { files.delete(id); res.writeHead(204); return res.end() }
  }
  return send(404, { error: 'not_found' })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const API = 'http://127.0.0.1:' + server.address().port
process.env.KYBERNOS_API = API
process.env.KYBERNOS_COMPUTER_TOKEN = COMPUTER_TOKEN
const step = (n, text) => console.log('\n' + n + '. ' + text)
let failed = null
const check = (cond, what) => { if (cond) log('ok  ' + what); else { log('KO  ' + what); failed = failed ?? what } }

try {
  const { createMissionTransfer } = await import('../../packages/kybernos-cloud/mission-transfer.mjs')
  const { receiveMission, sendBack, buildPrompt } = await import('./runner.mjs')
  const root = mkdtempSync(join(tmpdir(), 'kb-play-chat-'))
  const missions = mkdtempSync(join(tmpdir(), 'kb-play-computer-'))
  writeFileSync(join(root, 'brief.md'), '# Brief\nThree points to summarise.')
  writeFileSync(join(root, '.env'), 'API_KEY=secret')
  // The person's side calls the server as index.js's apiBinary does: bytes out, bytes back.
  const binary = async (o) => {
    const r = await fetch(API + o.path, { method: o.method, headers: { authorization: 'Bearer ' + PERSON_TOKEN, ...(o.bytes ? { 'content-type': 'application/octet-stream' } : {}), ...(o.headers || {}) }, body: o.bytes || undefined })
    const bytes = Buffer.from(await r.arrayBuffer())
    let json = null
    if (String(r.headers.get('content-type') || '').includes('json')) { try { json = JSON.parse(bytes.toString('utf8')) } catch (e) { json = null } }
    return { status: r.status, json, bytes }
  }
  const transfer = createMissionTransfer({ binary, io: fsp, workingDir: async () => root, now: () => Date.now() })

  step(1, 'Kybernos on the person\'s computer picks the files and sends them')
  const picked = await transfer.pick(['brief.md', '.env'], { agent: {} })
  check(picked.files.map((f) => f.name).join() === 'brief.md', 'brief.md is picked')
  check(picked.left.length === 1 && picked.left[0].why === 'secret', '.env stays on the machine (secret)')
  const up = await transfer.upload(PERSON_TOKEN, picked.files)
  check(up.ids.length === 1 && files.size === 1, 'the server holds one file')
  // The dispatch (not played here: the real server attaches the file to the job and gives the computer its name and sum).
  const stored = files.get(up.ids[0])
  stored.job = JOB
  transfer.remember(JOB, root, 'Summarise the brief')

  step(2, 'The cloud computer fetches it before the turn')
  const ctx = { source: 'desktop', messages: [{ role: 'user', content: 'Summarise the brief' }], files: [{ id: up.ids[0], name: 'brief.md', size: stored.bytes.length, sha256: sha(stored.bytes) }] }
  const mission = await receiveMission({ id: JOB }, ctx, { missionsDir: missions })
  check(mission.got.join() === 'brief.md' && mission.missing.length === 0, 'brief.md is on the computer\'s disk')
  check(readFileSync(join(mission.inDir, 'brief.md'), 'utf8').startsWith('# Brief'), 'its content is whole')
  check(files.size === 0, 'the server no longer holds it once taken')
  check(/brief\.md/.test(buildPrompt(ctx, mission)), 'the prompt says where it is')

  step(3, 'The turn writes a report; the runner sends it back before the answer')
  mkdirSync(mission.outDir, { recursive: true })
  writeFileSync(join(mission.outDir, 'summary.md'), '# Summary\n1. 2. 3.')
  writeFileSync(join(mission.outDir, 'id_rsa'), 'nope')
  const back = await sendBack({ id: JOB }, mission, {})
  check(back.sent.join() === 'summary.md', 'summary.md goes back')
  check(back.left.length === 1 && back.left[0].why === 'secret', 'a key the turn wrote stays on the computer')

  step(4, 'Kybernos brings it into the chat\'s folder')
  const got = await transfer.finish(PERSON_TOKEN, JOB)
  check(got.saved.length === 1 && got.saved[0].startsWith('cloud/'), 'saved under cloud/ of the chat\'s folder: ' + got.saved.join())
  check(got.saved.length === 1 && readFileSync(join(root, got.saved[0]), 'utf8').startsWith('# Summary'), 'its content is whole')
  check(files.size === 0, 'nothing is left on the server')
} catch (e) {
  failed = failed ?? String(e && e.stack ? e.stack : e)
} finally {
  server.close()
}
console.log(failed === null ? '\nPLAY OK' : '\nPLAY FAILED: ' + failed)
process.exit(failed === null ? 0 : 1)

// Plays an AI Agent Team's AUTOMATION (2026-12-09, docs/dev/cloud-team-automations.md) on the REAL computer image (docker), against a stand-in platform and a stand-in model.
// The person's Kybernos packs a team of two roles and puts it on the computer with a job of its own, then publishes an automation that runs it; what must hold on the computer:
//   - the install job installs the pack with NO model turn and answers « installed »;
//   - the published automation that names the team is applied (the computer holds the team);
//   - when it fires, the lead is told the team, its roles and the folder where files for the person go; it starts the two roles;
//   - a step that stays on the computer asks nothing; a role's step that leaves it asks the person, and the question names the role (« writer: … »);
//   - the person's refusal continues the run, which ends;
//   - BEFORE the run is reported, its answer (answer.md, with what each role used) and the file it wrote go to the platform under the run's key.
// Nothing leaves the machine: the platform is a small server on this one, the image reaches it at host.docker.internal.
//
//   node services/computer-image/play-team-automation.mjs <image> [port]
//   KEEP=1 ...      leaves the container (name kbc-team-auto) for a look at its log
//
// The image is built as in docs/dev/computers.md (or as an overlay of a released one with this tree's packages/kybernos-cloud, packages/kybernos-plugin and services/computer-image).
// Needs docker; exit 0 = everything holds. Takes about four minutes (the automation fires at the next whole minute, the scheduler looks every 30 s).
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installLine, packName, packTeam } from '../../packages/kybernos-cloud/team-pack.mjs'

const image = process.argv[2] || 'kybernos-computer:team-auto'
const port = Number(process.argv[3] || 39304)
const NAME = 'kbc-team-auto'
const t0 = Date.now()
const stamp = () => String(Math.round((Date.now() - t0) / 1000)).padStart(3, ' ') + 's'
const log = (...a) => console.log(stamp(), ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = (b) => createHash('sha256').update(b).digest('hex')

// ── the person's side: a team of two roles, packed as their Kybernos packs it ──
const mac = mkdtempSync(join(tmpdir(), 'kb-play-team-auto-'))
mkdirSync(join(mac, 'kybers', 'shop-desk'), { recursive: true })
writeFileSync(join(mac, 'kybers', 'shop-desk', 'kyber.yml'), ['id: shop-desk', 'name: Shop desk', 'roles:', '  - id: researcher', '    kind: subagent', '    provider: kybernos', '    model: stub-1', '  - id: writer', '    kind: subagent', '    provider: kybernos', '    model: stub-1', ''].join('\n'))
const pack = await packTeam({ home: mac, id: 'shop-desk', io: fsp })
if (pack.ok !== true) { console.log('the team could not be packed:', pack.error); process.exit(2) }

const COMPUTER = randomUUID()
const JOB = randomUUID()
const OP = randomUUID()
const OP2 = randomUUID()
const PACK_FILE = randomUUID()
const files = new Map([[PACK_FILE, pack.bytes]])
// Fires at the second whole minute from now (UTC): the scheduler looks every 30 s.
const fireAt = new Date(Math.ceil((Date.now() + 90_000) / 60_000) * 60_000)
const DEF = {
  name: 'Linen watch',
  prompt: 'Find three suppliers of linen and write a short report for the person.',
  schedule: { mode: 'once', tz: 'UTC', at: fireAt.toISOString().slice(0, 16) },
  active: true,
  approvals: 'ask',
  team: { id: 'shop-desk', hash: pack.hash },
  maxMinutes: 15,
}
// The same team « without asking », two minutes later: nothing is asked, and its answer still says what each role used.
const DEF2 = { ...DEF, name: 'Linen auto', prompt: 'AUTO run. Find three suppliers of linen and write a short report for the person.', schedule: { mode: 'once', tz: 'UTC', at: new Date(fireAt.getTime() + 120_000).toISOString().slice(0, 16) }, approvals: 'auto' }
const OPS = [{ op_id: OP, op: 'put', task_ref: 'linen-watch', body: DEF }, { op_id: OP2, op: 'put', task_ref: 'linen-auto', body: DEF2 }]
const P = { ready: [], handed: 0, job: { events: [], acks: [] }, opAcks: [], opAcked: new Set(), asks: [], acksOfAsks: [], chats: [], uploads: [], runs: [], fileGets: 0 }
const self = () => ({ computer_id: COMPUTER, name: 'Home', mode: 'sleep', desired: 'running', state: 'running', paused_reason: null, idle_suspend_seconds: 300, pending_tasks: P.job.acks.length > 0 ? OPS.filter((o) => !P.opAcked.has(o.op_id)).length : 0, decided_approvals: P.asks.filter((a) => a.state !== 'pending').length, server_time: new Date().toISOString() })

// ── the stand-in model ──
const USAGE = { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 }
const sse = (res, parts) => {
  const base = { id: 'chatcmpl-team', object: 'chat.completion.chunk', created: 1, model: 'stub-1' }
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  for (const d of parts) res.write('data: ' + JSON.stringify({ ...base, choices: [d] }) + '\n\n')
  res.write('data: ' + JSON.stringify({ ...base, choices: [], usage: USAGE }) + '\n\n')
  res.end('data: [DONE]\n\n')
}
const say = (res, text) => sse(res, [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }, { index: 0, delta: {}, finish_reason: 'stop' }])
const calls = (res, list) => sse(res, [
  { index: 0, delta: { role: 'assistant', content: null, tool_calls: list.map((c, i) => ({ index: i, id: 'call_' + Math.random().toString(36).slice(2, 8), type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) }, finish_reason: null },
  { index: 0, delta: {}, finish_reason: 'tool_calls' }])
const text = (m) => (typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((c) => c.text || '').join('') : '')
const whole = (msgs) => msgs.map(text).join('\n')
const called = (msgs, name) => msgs.some((m) => Array.isArray(m.tool_calls) && m.tool_calls.some((c) => c.function && c.function.name === name))
const OUTWARD = [
  { name: 'site_publish', args: { path: '/tmp', name: 'linen-note' } },
  { name: 'connections_execute', args: { tool_slug: 'NOTION_CREATE_PAGE', params: { title: 'Linen suppliers' } } }]
const roleOf = (all) => (/ROLE=researcher/u.test(all) ? 'researcher' : /ROLE=writer/u.test(all) ? 'writer' : null)

const model = (body, res) => {
  const msgs = Array.isArray(body.messages) ? body.messages : []
  const tools = (Array.isArray(body.tools) ? body.tools : []).map((t) => (t && t.function ? t.function.name : t && t.name) || '')
  const all = whole(msgs)
  const toolTurns = msgs.filter((m) => m.role === 'tool').length
  const lead = /You lead the AI Agent Team/u.test(all)
  const role = lead ? null : roleOf(all)
  const rec = { at: Date.now(), end: 0, who: lead ? 'lead' : role ?? 'other', run: /AUTO/u.test(all) ? 'auto' : 'ask', toolTurns, tools: tools.length }
  P.chats.push(rec)
  log('model call', rec.who, 'tool results so far=' + toolTurns, 'tools=' + tools.length)
  if (tools.length === 0) return say(res, 'Stub')
  if (lead) {
    const out = (/MUST be written in (\/\S+\/automation-runs\/[A-Za-z0-9_-]+\/out)/u.exec(all) || [])[1]
    rec.out = out
    rec.toldTeam = /kybers\/shop-desk\/kyber\.yml/u.test(all) && /researcher/u.test(all) && /writer/u.test(all) && /nobody is reading as it runs/u.test(all)
    if (!called(msgs, 'subagent')) {
      const tag = rec.run === 'auto' ? ' AUTO' : ''
      return calls(res, [
        { name: 'subagent', args: { description: 'researcher', prompt: 'ROLE=researcher' + tag + ': run `echo three suppliers` with the bash tool, then say what you found.' } },
        { name: 'subagent', args: { description: 'writer', prompt: 'ROLE=writer' + tag + ': put the note online, then say done.' } }])
    }
    if (!called(msgs, 'bash')) return calls(res, [{ name: 'bash', args: { command: 'sleep 20', description: 'Wait for the team' } }])
    if (!called(msgs, 'write') && out !== undefined) return calls(res, [{ name: 'write', args: { file_path: out + '/report.md', content: '# Linen suppliers\n\n1. Alpha\n2. Beta\n3. Gamma\n' } }])
    return say(res, 'Three suppliers found; the report is report.md. Putting the note online was refused.')
  }
  if (role !== null) {
    // Each role's first call is held three seconds, so that two roles working at the same time overlap here.
    const hold = toolTurns === 0 ? 3000 : 0
    return setTimeout(() => {
      rec.end = Date.now()
      if (toolTurns === 0 && role === 'researcher') return calls(res, [{ name: 'bash', args: { command: 'echo three suppliers', description: 'researcher works' } }])
      if (toolTurns === 0 && role === 'writer' && rec.run === 'ask') {
        const outward = OUTWARD.find((o) => tools.includes(o.name))
        rec.outward = outward ? outward.name : ''
        if (outward) return calls(res, [outward])
      }
      if (toolTurns === 0 && role === 'writer') return calls(res, [{ name: 'bash', args: { command: 'echo note drafted', description: 'writer works' } }])
      return say(res, role + ' done.')
    }, hold)
  }
  return say(res, 'Done.')
}

// ── the stand-in platform ──
const server = createServer((req, res) => {
  const chunks = []
  // body-cap: the stand-in platform of a replay script, on loopback, for one run on the developer's machine; it is not a route of a product
  req.on('data', (d) => { chunks.push(d) })
  req.on('end', () => {
    const raw = Buffer.concat(chunks)
    let body = {}
    try { body = raw.length === 0 || !/json/u.test(String(req.headers['content-type'])) ? {} : JSON.parse(raw.toString('utf8')) } catch (e) { body = {} }
    const url = new URL(req.url, 'http://x')
    const json = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
    const p = url.pathname
    if (p === '/v1/computer/ready') { P.ready.push(body); log('ready'); return json(200, self()) }
    if (p === '/v1/computer/heartbeat') return json(200, self())
    if (p === '/v1/computer/schedule') return json(200, self())
    if (p === '/v1/computer/runs') { for (const r of body.runs || []) { P.runs.push({ at: Date.now(), ...r }); log('RUN reported', JSON.stringify(r)) } return json(200, { accepted: (body.runs || []).length, duplicates: 0, skipped: 0 }) }
    // The automation is offered once the install job was answered, until the computer acknowledges it.
    if (p === '/v1/computer/tasks/pending') return json(200, { ops: P.job.acks.length > 0 ? OPS.filter((o) => !P.opAcked.has(o.op_id)) : [] })
    const oa = /^\/v1\/computer\/tasks\/([^/]+)\/ack$/u.exec(p)
    if (req.method === 'POST' && oa !== null && OPS.some((o) => o.op_id === oa[1])) { P.opAcked.add(oa[1]); P.opAcks.push({ op: oa[1], ...body }); log('op ACK', oa[1] === OP ? 'linen-watch' : 'linen-auto', JSON.stringify(body)); return json(200, { op_id: oa[1], state: body.status === 'applied' ? 'applied' : 'error' }) }
    // A question of the gate: the person refuses it two seconds later.
    if (req.method === 'POST' && p === '/v1/computer/approvals') {
      const id = randomUUID()
      P.asks.push({ id, at: Date.now(), ...body, state: 'pending' })
      log('QUESTION', JSON.stringify(body))
      setTimeout(() => { const a = P.asks.find((x) => x.id === id); if (a) a.state = 'denied'; log('(the person refuses)') }, 2000)
      return json(200, { id, state: 'pending', expires_at: new Date(Date.now() + 86_400_000).toISOString() })
    }
    if (req.method === 'GET' && p === '/v1/computer/approvals/decided') return json(200, { approvals: P.asks.filter((a) => a.state !== 'pending' && !P.acksOfAsks.includes(a.id)).map((a) => ({ id: a.id, state: a.state, task_ref: a.task_ref, run_key: a.run_key, kind: a.kind })) })
    const aa = /^\/v1\/computer\/approvals\/([^/]+)\/ack$/u.exec(p)
    if (req.method === 'POST' && aa !== null) { P.acksOfAsks.push(aa[1]); return json(200, { ok: true }) }
    const fm = /^\/v1\/computer\/mission-files\/([^/]+)$/u.exec(p)
    if (fm !== null) {
      const b = files.get(fm[1])
      if (b === undefined) return json(404, { error: 'not_found' })
      if (req.method === 'GET') { P.fileGets += 1; res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-content-sha256': sha(b) }); return res.end(b) }
      if (req.method === 'DELETE') { files.delete(fm[1]); res.writeHead(204); return res.end() }
    }
    if (p === '/v1/computer/mission-files' && req.method === 'POST') {
      const up = { at: Date.now(), run_key: url.searchParams.get('run_key'), job_id: url.searchParams.get('job_id'), name: url.searchParams.get('name'), text: raw.toString('utf8'), ok: req.headers['x-content-sha256'] === sha(raw) }
      P.uploads.push(up)
      log('UPLOAD', up.name, 'run_key=' + up.run_key, raw.length + ' bytes')
      return json(201, { id: randomUUID(), name: up.name, size: raw.length, sha256: sha(raw) })
    }
    // ── the runner protocol: the install job, once ──
    if (p === '/v1/runner/claim') {
      if (P.handed === 0) { P.handed = 1; log('install job handed out'); return json(200, { jobs: [{ id: JOB, kind: 'agent_turn', next_event_seq: 0 }] }) }
      return json(200, { jobs: [] })
    }
    const m = /^\/v1\/runner\/jobs\/([^/]+)\/(context|events|heartbeat|ack)$/u.exec(p)
    if (m !== null && m[1] === JOB) {
      if (m[2] === 'context') return json(200, { source: 'desktop', person: { name: 'Ada' }, messages: [{ role: 'user', content: installLine('shop-desk', pack.hash) }], files: [{ id: PACK_FILE, name: packName('shop-desk'), size: pack.bytes.length, sha256: pack.hash }], turn_id: randomUUID(), guard: 'ok' })
      if (m[2] === 'events') { for (const e of body.events || []) P.job.events.push(e); return json(200, { accepted: (body.events || []).length }) }
      if (m[2] === 'heartbeat') return json(200, { cancel: false, lease_expires_at: new Date(Date.now() + 120_000).toISOString() })
      if (m[2] === 'ack') { P.job.acks.push(body); log('install job ACK', JSON.stringify(body).slice(0, 200)); return json(200, { id: m[1], status: body.status }) }
    }
    if (p === '/v1/models') return json(200, { data: [{ id: 'stub-1', object: 'model' }] })
    if (p === '/v1/chat/completions') return model(body, res)
    json(404, { error: 'not_found' })
    return undefined
  })
})
await new Promise((r) => server.listen(port, '0.0.0.0', r))
log('stand-in platform on', port, '| the automation fires at', fireAt.toISOString())

const sh = (...args) => spawnSync(args[0], args.slice(1), { encoding: 'utf8' })
sh('docker', 'rm', '-f', NAME)
sh('docker', 'volume', 'rm', '-f', NAME + '-data')
const run = sh('docker', 'run', '-d', '--platform', 'linux/amd64', '--name', NAME, '-v', NAME + '-data:/data',
  '-e', 'KYBERNOS_API=http://host.docker.internal:' + port, '-e', 'KYBERNOS_COMPUTER_ID=' + COMPUTER, '-e', 'KYBERNOS_COMPUTER_TOKEN=computer-token', '-e', 'KYBERNOS_COMPUTER_MODEL=stub-1',
  '-e', 'KYBERNOS_PUBLIC_HOST=localhost', '-e', 'KYBERNOS_GATE_TICKET_URL=http://127.0.0.1:9/v1/computer/tickets/redeem', '-e', 'KYBERNOS_GATE_TICKET_TOKEN=unused',
  '-e', 'KYBERNOS_REPORT_EVERY_MS=4000', '-e', 'KYBERNOS_RUNNER_IDLE_MS=1000', '-e', 'KYBERNOS_APPROVAL_POLL_MS=1000',
  // A small cloud computer reads « busy »: the roles of a team must still work side by side (live 2026-12-09).
  '-e', 'KYBERNOS_AUTOMATION_LOAD_FORCE=busy', image)
log('container', run.status === 0 ? run.stdout.trim().slice(0, 12) : 'NOT STARTED: ' + run.stderr.slice(0, 300))
if (run.status !== 0) process.exit(2)

const until = async (label, fn, ms) => { const stop = Date.now() + ms; while (Date.now() < stop) { if (fn()) return true; await sleep(500) } log('TIMEOUT waiting for', label); return false }
const results = []
const check = (label, ok) => { results.push([label, ok]); log(ok ? 'ok  ' : 'FAIL', label) }
const running = () => sh('docker', 'inspect', '-f', '{{.State.Running}}', NAME).stdout.trim() === 'true'
const finish = (code) => {
  console.log('\n' + results.filter((x) => x[1]).length + '/' + results.length + ' checks passed')
  console.log('questions put:', P.asks.map((a) => a.summary).join(' | ') || '(none)')
  if (results.some((x) => !x[1])) { console.log('--- container log (tail)'); const l = sh('docker', 'logs', '--tail', '80', NAME); console.log((l.stdout + l.stderr).slice(-5000)) }
  if (!process.env.KEEP) { sh('docker', 'rm', '-f', NAME); sh('docker', 'volume', 'rm', '-f', NAME + '-data') }
  server.close()
  process.exit(code)
}

await until('ready', () => P.ready.length > 0 || !running(), 300_000)
check('the computer says it is ready', P.ready.length > 0)
if (P.ready.length === 0) finish(1)

await until('the install job is acknowledged', () => P.job.acks.length > 0, 180_000)
const ack1 = P.job.acks[0]
check('the install job installs the team and says so', ack1 !== undefined && ack1.status === 'done' && /^\[kybernos-team-installed id=shop-desk\]/u.test(String(ack1.result && ack1.result.assistant_message)))
check('...with no model turn', P.chats.length === 0)
check('...the pack was fetched once', P.fileGets === 1)

await until('the automations are acknowledged', () => P.opAcks.length >= 2, 120_000)
check('the two automations that name the team are applied (the computer holds it)', P.opAcks.length === 2 && P.opAcks.every((a) => a.status === 'applied'))

await until('the run is reported', () => P.runs.some((x) => x.task_id === 'linen-watch'), 420_000)
const lead = P.chats.find((c) => c.who === 'lead')
check('the lead was told the team, its roles, and the folder where files for the person go', lead !== undefined && lead.toldTeam === true && typeof lead.out === 'string')
check('both roles ran', P.chats.some((c) => c.who === 'researcher' && c.run === 'ask') && P.chats.some((c) => c.who === 'writer' && c.run === 'ask'))
const overlap = (run) => { const r = P.chats.find((c) => c.who === 'researcher' && c.run === run && c.toolTurns === 0); const w = P.chats.find((c) => c.who === 'writer' && c.run === run && c.toolTurns === 0); return r !== undefined && w !== undefined && r.end > 0 && w.end > 0 && Math.max(r.at, w.at) < Math.min(r.end, w.end) }
check('...at the same time, on a computer that reads « busy »', overlap('ask'))
const w = P.chats.find((c) => c.who === 'writer' && c.outward !== undefined)
log('outward action the writer was offered:', w === undefined ? '(none)' : w.outward || '(neither site_publish nor connections_execute)')
check('the writer\'s step that leaves the computer asked the person, and the question names the role', P.asks.some((a) => /^writer: /u.test(String(a.summary)) && a.task_ref === 'linen-watch'))
check('...while the commands and the file written on the computer asked nothing', !P.asks.some((a) => /echo|sleep|report\.md/u.test(String(a.summary))))
check('the refusal was taken and the run went on to its end', P.acksOfAsks.length > 0 && P.chats.filter((c) => c.who === 'lead').length >= 4)
const r = P.runs.find((x) => x.task_id === 'linen-watch')
check('the run is reported completed under its session', r !== undefined && r.outcome === 'completed' && r.task_id === 'linen-watch')
const mine = P.uploads.filter((u) => r !== undefined && u.run_key === r.run_id)
const answer = mine.find((u) => u.name === 'answer.md')
check('its answer went to the platform under the run\'s key, with what each role used', answer !== undefined && /Three suppliers found/u.test(answer.text) && /Who did the work:/u.test(answer.text) && /researcher/u.test(answer.text) && /writer/u.test(answer.text))
check('...and the file it wrote for the person', mine.some((u) => u.name === 'report.md' && /Alpha/u.test(u.text)))
check('...each with its right digest, and before the run was reported', mine.length >= 2 && mine.every((u) => u.ok === true && u.at <= r.at))
console.log('answer.md:\n' + (answer === undefined ? '(none)' : answer.text))
// ── the run « without asking » ──
await until('the run without asking is reported', () => P.runs.some((x) => x.task_id === 'linen-auto'), 300_000)
const r2 = P.runs.find((x) => x.task_id === 'linen-auto')
check('the run without asking is reported completed', r2 !== undefined && r2.outcome === 'completed')
check('...it asked nothing', !P.asks.some((a) => a.task_ref === 'linen-auto'))
check('...its two roles worked at the same time', overlap('auto'))
const answer2 = P.uploads.find((u) => r2 !== undefined && u.run_key === r2.run_id && u.name === 'answer.md')
check('...and its answer says what each role used', answer2 !== undefined && /Who did the work:/u.test(answer2.text) && /- researcher \(/u.test(answer2.text) && /- writer \(/u.test(answer2.text))
console.log('answer.md (without asking):\n' + (answer2 === undefined ? '(none)' : answer2.text))
finish(results.every((x) => x[1]) ? 0 : 1)

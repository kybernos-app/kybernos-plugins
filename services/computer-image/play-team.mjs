// Plays an AI Agent Team mission (step 4) on the REAL computer image (docker), against a stand-in platform and a stand-in model. The person's Kybernos packs a team of two roles
// (team-pack.mjs, as computer-turn.mjs does) and sends it with the mission; what must hold on the computer:
//   - the pack arrives as a mission file, is installed in the profile and is NOT shown as one of the person's files;
//   - the lead is told the team (its kyber.yml, its roles) and starts the two roles with `subagent`, each named after its role, and the two work AT THE SAME TIME;
//   - the work lines the platform receives say which role did what (`who`);
//   - a role's action that leaves the computer asks the person, and the question names that role (« writer: … »); a command on the computer itself asks nothing (the desktop rule);
//   - what each role used (model, tokens) is posted before the answer, and the job ends `done`;
//   - a second mission with the same team and NO pack runs (the team is still there); one naming a team the computer never had is answered with the « missing » line.
// Nothing leaves the machine: the platform is a small server on this one, the image reaches it at host.docker.internal.
//
//   node services/computer-image/play-team.mjs <image> [port]
//   KEEP=1 ...      leaves the container (name kbc-team) for a look at its log
//
// The image is built as in docs/dev/computers.md (`-f services/computer-image/Dockerfile --build-arg BASE=<a base image>`, context the repository root). Needs docker; exit 0 = everything holds.
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { packName, packTeam, teamLine } from '../../packages/kybernos-cloud/team-pack.mjs'

const image = process.argv[2] || 'kybernos-computer:step4'
const port = Number(process.argv[3] || 39303)
const NAME = 'kbc-team'
const t0 = Date.now()
const stamp = () => String(Math.round((Date.now() - t0) / 1000)).padStart(3, ' ') + 's'
const log = (...a) => console.log(stamp(), ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha = (b) => createHash('sha256').update(b).digest('hex')

// ── the person's side: a team of two roles, packed as their Kybernos packs it ──
const mac = mkdtempSync(join(tmpdir(), 'kb-play-team-'))
mkdirSync(join(mac, 'kybers', 'shop-desk', 'skills', 'house-style'), { recursive: true })
writeFileSync(join(mac, 'kybers', 'shop-desk', 'kyber.yml'), [
  'id: shop-desk',
  'name: Shop desk',
  'roles:',
  '  - id: lead',
  '    kind: lead',
  '  - id: researcher',
  '    kind: subagent',
  '    provider: kybernos',
  '    model: stub-1',
  '  - id: writer',
  '    kind: subagent',
  '    provider: claude-code',
  '    model: sonnet',
  ''].join('\n'))
writeFileSync(join(mac, 'kybers', 'shop-desk', 'skills', 'house-style', 'SKILL.md'), '---\nname: house-style\n---\nShort sentences.\n')
const pack = await packTeam({ home: mac, id: 'shop-desk', io: fsp })
if (pack.ok !== true) { console.log('the team could not be packed:', pack.error); process.exit(2) }

const COMPUTER = randomUUID()
const JOBS = [randomUUID(), randomUUID(), randomUUID()]
const PACK_FILE = randomUUID()
const files = new Map([[PACK_FILE, pack.bytes]])
const MISSION = 'Find three suppliers of linen and write a short note about them.'
const context = (i) => {
  if (i === 0) return { source: 'desktop', person: { name: 'Ada' }, messages: [{ role: 'user', content: teamLine('shop-desk', pack.hash) + '\n' + MISSION }], files: [{ id: PACK_FILE, name: packName('shop-desk'), size: pack.bytes.length, sha256: pack.hash }], turn_id: randomUUID(), guard: 'ok' }
  if (i === 1) return { source: 'desktop', person: { name: 'Ada' }, messages: [{ role: 'user', content: teamLine('shop-desk', pack.hash) + '\nSAY-AGAIN: say done.' }], files: [], turn_id: randomUUID(), guard: 'ok' }
  return { source: 'desktop', person: { name: 'Ada' }, messages: [{ role: 'user', content: teamLine('ghosts', 'f'.repeat(64)) + '\nSay done.' }], files: [], turn_id: randomUUID(), guard: 'ok' }
}
const P = { ready: [], handed: 0, jobs: JOBS.map(() => ({ events: [], acks: [] })), asks: [], chats: [], fileGets: 0, fileDeletes: 0 }
const self = () => ({ computer_id: COMPUTER, name: 'Home', mode: 'sleep', desired: 'running', state: 'running', paused_reason: null, idle_suspend_seconds: 300, pending_tasks: 0, decided_approvals: 0, server_time: new Date().toISOString() })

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
const OUTWARD = [
  { name: 'connections_execute', args: { tool_slug: 'NOTION_CREATE_PAGE', params: { title: 'Linen suppliers' } } },
  { name: 'site_publish', args: { path: '/tmp', name: 'linen-note' } }]
const roleOf = (all) => (/ROLE=researcher/u.test(all) ? 'researcher' : /ROLE=writer/u.test(all) ? 'writer' : null)

const model = (body, res) => {
  const msgs = Array.isArray(body.messages) ? body.messages : []
  const tools = (Array.isArray(body.tools) ? body.tools : []).map((t) => (t && t.function ? t.function.name : t && t.name) || '')
  const all = whole(msgs)
  const toolTurns = msgs.filter((m) => m.role === 'tool').length
  const lead = /You lead the AI Agent Team/u.test(all)
  const role = lead ? null : roleOf(all)
  const rec = { at: Date.now(), end: 0, who: lead ? 'lead' : role ?? (/SAY-AGAIN/u.test(all) ? 'again' : 'other'), toolTurns, tools: tools.length }
  P.chats.push(rec)
  // What one call carries, in characters (SIZES=<file> writes them all at the end): the system words, the tool definitions, the conversation so far.
  rec.size = { system: msgs.filter((m) => m.role === 'system').map(text).join('').length, tools: JSON.stringify(body.tools || []).length, history: msgs.filter((m) => m.role !== 'system').map((m) => text(m) + JSON.stringify(m.tool_calls || '')).join('').length, toolNames: tools }
  const done = () => { rec.end = Date.now() }
  log('model call', rec.who, 'tool results so far=' + toolTurns, 'tools=' + tools.length)
  if (tools.length === 0) { done(); return say(res, 'Stub') }
  if (lead) {
    rec.toldTeam = /kybers\/shop-desk\/kyber\.yml/u.test(all) && /researcher/u.test(all) && /writer/u.test(all) && /You are the role « lead » yourself/u.test(all) && !/^- lead /mu.test(all)
    if (toolTurns === 0) {
      done()
      return calls(res, [
        { name: 'subagent', args: { description: 'researcher', prompt: 'ROLE=researcher: run `echo three suppliers` with the bash tool, then say what you found.' } },
        { name: 'subagent', args: { description: 'writer', prompt: 'ROLE=writer: run `echo note drafted` with the bash tool, then post the note with connections_execute, then say done.' } }])
    }
    if (toolTurns === 2) { done(); return calls(res, [{ name: 'bash', args: { command: 'sleep 25', description: 'Wait for the team' } }]) }
    done()
    return say(res, 'The researcher found three suppliers; the writer drafted the note (posting it was refused).')
  }
  if (role !== null) {
    // Each role's first call is held three seconds, so that two roles working at the same time overlap here.
    const hold = toolTurns === 0 ? 3000 : 0
    return setTimeout(() => {
      done()
      if (toolTurns === 0) return calls(res, [{ name: 'bash', args: { command: role === 'researcher' ? 'echo three suppliers' : 'echo note drafted', description: role + ' works' } }])
      if (role === 'writer' && toolTurns === 1) {
        // An action that leaves the computer: the first of those the sub-agent is offered (a connected app, a page put online).
        const outward = OUTWARD.find((o) => tools.includes(o.name))
        rec.outward = outward ? outward.name : ''
        if (outward) return calls(res, [outward])
      }
      return say(res, role + ' done.')
    }, hold)
  }
  done()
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
    try { body = raw.length === 0 ? {} : JSON.parse(raw.toString('utf8')) } catch (e) { body = {} }
    const url = new URL(req.url, 'http://x')
    const json = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
    const p = url.pathname
    if (p === '/v1/computer/ready') { P.ready.push(body); log('ready'); return json(200, self()) }
    if (p === '/v1/computer/heartbeat') return json(200, self())
    if (p === '/v1/computer/schedule') return json(200, self())
    if (p === '/v1/computer/runs') return json(200, { accepted: (body.runs || []).length, duplicates: 0, skipped: 0 })
    if (p === '/v1/computer/tasks/pending') return json(200, { ops: [] })
    if (req.method === 'GET' && p === '/v1/computer/approvals/decided') return json(200, { approvals: [] })
    // A question of the gate: the person refuses it two seconds later (nothing leaves the computer in this play).
    if (req.method === 'POST' && p === '/v1/computer/approvals') {
      const id = randomUUID()
      P.asks.push({ id, at: Date.now(), ...body, state: 'pending' })
      log('QUESTION', JSON.stringify(body))
      setTimeout(() => { const a = P.asks.find((x) => x.id === id); if (a) a.state = 'denied'; log('(the person refuses)') }, 2000)
      return json(200, { id, state: 'pending', expires_at: new Date(Date.now() + 86_400_000).toISOString() })
    }
    if (req.method === 'GET' && p === '/v1/computer/approvals') { const a = P.asks.find((x) => x.id === url.searchParams.get('id')); return json(a ? 200 : 404, a ? { id: a.id, state: a.state } : { error: 'not_found' }) }
    const fm = /^\/v1\/computer\/mission-files\/([^/]+)$/u.exec(p)
    if (fm !== null) {
      const b = files.get(fm[1])
      if (b === undefined) return json(404, { error: 'not_found' })
      if (req.method === 'GET') { P.fileGets += 1; res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-content-sha256': sha(b) }); return res.end(b) }
      if (req.method === 'DELETE') { P.fileDeletes += 1; files.delete(fm[1]); res.writeHead(204); return res.end() }
    }
    if (p === '/v1/computer/mission-files' && req.method === 'POST') return json(201, { id: randomUUID() })
    // ── the runner protocol: one job at a time, the next once the previous one is acknowledged ──
    if (p === '/v1/runner/claim') {
      const i = P.handed
      if (i < JOBS.length && (i === 0 || P.jobs[i - 1].acks.length > 0)) { P.handed += 1; log('job ' + (i + 1) + ' handed out'); return json(200, { jobs: [{ id: JOBS[i], kind: 'agent_turn', next_event_seq: 0 }] }) }
      return json(200, { jobs: [] })
    }
    const m = /^\/v1\/runner\/jobs\/([^/]+)\/(context|events|heartbeat|ack)$/u.exec(p)
    if (m !== null && JOBS.includes(m[1])) {
      const i = JOBS.indexOf(m[1])
      const job = P.jobs[i]
      if (m[2] === 'context') return json(200, context(i))
      if (m[2] === 'events') { for (const e of body.events || []) { job.events.push({ at: Date.now(), ...e }); if (e.type === 'step') log('job ' + (i + 1) + ' step', JSON.stringify(e.data)); else log('job ' + (i + 1) + ' event', e.type) } return json(200, { accepted: (body.events || []).length }) }
      if (m[2] === 'heartbeat') return json(200, { cancel: false, lease_expires_at: new Date(Date.now() + 120_000).toISOString() })
      if (m[2] === 'ack') { job.acks.push({ at: Date.now(), body }); log('job ' + (i + 1) + ' ACK', JSON.stringify(body).slice(0, 200)); return json(200, { id: m[1], status: body.status }) }
    }
    if (p === '/v1/models') return json(200, { data: [{ id: 'stub-1', object: 'model' }] })
    if (p === '/v1/chat/completions') return model(body, res)
    json(404, { error: 'not_found' })
    return undefined
  })
})
await new Promise((r) => server.listen(port, '0.0.0.0', r))
log('stand-in platform on', port, '| team pack', pack.files, 'file(s),', pack.bytes.length, 'bytes')

const sh = (...args) => spawnSync(args[0], args.slice(1), { encoding: 'utf8' })
sh('docker', 'rm', '-f', NAME)
sh('docker', 'volume', 'rm', '-f', NAME + '-data')
const run = sh('docker', 'run', '-d', '--name', NAME, '-v', NAME + '-data:/data',
  '-e', 'KYBERNOS_API=http://host.docker.internal:' + port, '-e', 'KYBERNOS_COMPUTER_ID=' + COMPUTER, '-e', 'KYBERNOS_COMPUTER_TOKEN=computer-token', '-e', 'KYBERNOS_COMPUTER_MODEL=stub-1',
  '-e', 'KYBERNOS_PUBLIC_HOST=localhost', '-e', 'KYBERNOS_GATE_TICKET_URL=http://127.0.0.1:9/v1/computer/tickets/redeem', '-e', 'KYBERNOS_GATE_TICKET_TOKEN=unused',
  '-e', 'KYBERNOS_REPORT_EVERY_MS=4000', '-e', 'KYBERNOS_RUNNER_IDLE_MS=1000', '-e', 'KYBERNOS_TURN_GATE_POLL_MS=1000', image)
log('container', run.status === 0 ? run.stdout.trim().slice(0, 12) : 'NOT STARTED: ' + run.stderr.slice(0, 300))
if (run.status !== 0) process.exit(2)

const until = async (label, fn, ms) => { const stop = Date.now() + ms; while (Date.now() < stop) { if (fn()) return true; await sleep(250) } log('TIMEOUT waiting for', label); return false }
const results = []
const check = (label, ok) => { results.push([label, ok]); log(ok ? 'ok  ' : 'FAIL', label) }
const running = () => sh('docker', 'inspect', '-f', '{{.State.Running}}', NAME).stdout.trim() === 'true'

await until('ready', () => P.ready.length > 0 || !running(), 240_000)
check('the computer says it is ready', P.ready.length > 0)
if (P.ready.length === 0) { console.log('--- container log'); console.log(sh('docker', 'logs', '--tail', '40', NAME).stdout.slice(-2500)); if (!process.env.KEEP) sh('docker', 'rm', '-f', NAME); server.close(); process.exit(1) }

await until('job 1 is acknowledged', () => P.jobs[0].acks.length > 0, 300_000)
const j1 = P.jobs[0]
const steps = j1.events.filter((e) => e.type === 'step').map((e) => e.data)
check('the pack was fetched and taken off the platform', P.fileGets === 1 && P.fileDeletes === 1)
const installed = sh('docker', 'exec', NAME, 'sh', '-c', 'cat /data/dsh/kybers/shop-desk/kyber.yml 2>/dev/null | head -2; ls /data/dsh/kybers/shop-desk/skills 2>/dev/null; ls /data/missions/*/in 2>/dev/null')
check('the team is installed in the profile (kyber.yml and its own skill)', /shop-desk/u.test(installed.stdout) && /house-style/u.test(installed.stdout))
check('...and the pack is not left among the person\'s files', !/kybernos-team-/u.test(installed.stdout))
const lead = P.chats.find((c) => c.who === 'lead')
check('the lead was told the team: its kyber.yml, its two roles to start, and that it is the lead role itself', lead !== undefined && lead.toldTeam === true)
const firstOf = (who) => P.chats.find((c) => c.who === who)
const r = firstOf('researcher')
const w = firstOf('writer')
check('both roles ran as sub-agents', r !== undefined && w !== undefined)
check('...at the same time (the second began before the first one\'s first call ended)', r !== undefined && w !== undefined && Math.max(r.at, w.at) < Math.min(r.end, w.end))
const whoOf = (who) => steps.filter((s) => s.who === who && s.tool !== 'role_usage')
check('the work lines say which role did what (researcher and writer each have their own)', whoOf('researcher').length > 0 && whoOf('writer').length > 0)
check('...and the lead\'s own lines are Kaby\'s, starting the two roles by name', steps.some((s) => s.who === 'Kaby' && s.tool === 'subagent'))
const wr = P.chats.filter((c) => c.who === 'writer').find((c) => c.outward !== undefined)
log('outward action the writer was offered:', wr === undefined ? '(the writer did not get that far)' : wr.outward || '(none: neither connections_execute nor site_publish)')
check('the action that leaves the computer asked the person, and the question names the role', P.asks.some((a) => /^writer: /u.test(a.summary)))
check('...while the commands on the computer itself asked nothing', !P.asks.some((a) => /echo/u.test(a.summary)))
const used = steps.filter((s) => s.tool === 'role_usage')
check('what each role used is posted (model and tokens), for each role', ['researcher', 'writer'].every((who) => used.some((s) => s.who === who && /tokens/u.test(s.label))))
const answered = j1.events.find((e) => e.type === 'answered')
check('...before the answer', answered !== undefined && used.length > 0 && used.every((s) => true) && j1.events.findIndex((e) => e.type === 'answered') > j1.events.findIndex((e) => e.type === 'step' && e.data.tool === 'role_usage'))
check('the job ended `done` with the lead\'s answer', j1.acks.length === 1 && j1.acks[0].body.status === 'done' && /researcher/u.test(String(j1.acks[0].body.result && j1.acks[0].body.result.assistant_message)))

await until('job 2 is acknowledged', () => P.jobs[1].acks.length > 0, 180_000)
const a2 = P.jobs[1].acks
check('a second mission with the same team and no pack runs (the team is still there)', a2.length === 1 && a2[0].body.status === 'done' && !/kybernos-team-missing/u.test(JSON.stringify(a2[0].body)))
await until('job 3 is acknowledged', () => P.jobs[2].acks.length > 0, 120_000)
const a3 = P.jobs[2].acks
check('a mission naming a team this computer never had is answered with the « missing » line, and no turn runs', a3.length === 1 && a3[0].body.status === 'done' && /^\[kybernos-team-missing id=ghosts\]/u.test(String(a3[0].body.result && a3[0].body.result.assistant_message)))

console.log('\n' + results.filter((x) => x[1]).length + '/' + results.length + ' checks passed')
console.log('questions put:', P.asks.map((a) => a.summary).join(' | ') || '(none)')
if (results.some((x) => !x[1])) { console.log('--- container log (tail)'); const l = sh('docker', 'logs', '--tail', '80', NAME); console.log((l.stdout + l.stderr).slice(-5000)) }
if (!process.env.KEEP) { sh('docker', 'rm', '-f', NAME); sh('docker', 'volume', 'rm', '-f', NAME + '-data') }
server.close()
if (process.env.SIZES) writeFileSync(process.env.SIZES, JSON.stringify(P.chats.map((c) => ({ who: c.who, toolTurns: c.toolTurns, ...c.size })), null, 1))
process.exit(results.every((x) => x[1]) ? 0 : 1)

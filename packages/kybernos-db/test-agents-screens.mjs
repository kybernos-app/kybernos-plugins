// The screens of « AI Agents » and « Teams » (screens/agents.html, agents.js, agents-pages.js): served by the same rule as the others, what they name exists, the lists are made of what the core gives, and only the
// person's page moves what an agent may do. The Agent Teams page of the core shows them, and keeps its gallery when this bundle is not there.
//
//   node packages/kybernos-db/test-agents-screens.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Script, runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-agents-screens-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
const { ALONE } = await import('./screen-comments.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => { let status = 200; let body = ''; const res = { setHeader () {}, writeHead (s) { status = s }, end (b) { body = String(b ?? '') } }; await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res); return { status, body } }
const page = src('agents.html')
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1])
const ours = src('agents.js') + '\n' + src('agents-pages.js') + '\n' + src('agents-trial.js')
const core = read('../kybernos-plugin/client.js')

test('communication choices stay within the catalog; the private widget draft is scoped to one agent', () => {
  const rows = [{ slug: 'GMAIL' }, { slug: 'slack' }, { slug: 'unknown' }]
  const context = { localStorage: { getItem: k => k.endsWith(':one') ? '{"greeting":"Hello","position":"left"}' : null }, aeT: (_, en) => en }
  const api = runInNewContext(between(ours, 'const aeServices =', 'const aeBubble =') + '\n;({ aeMatches, aeDraft })', context)
  assert.deepEqual(api.aeMatches('mail', rows), [rows[0]])
  assert.deepEqual(api.aeMatches('slack', rows), [rows[1]])
  assert.equal(api.aeDraft({ name: 'one' }).greeting, 'Hello')
  assert.equal(api.aeDraft({ name: 'two' }).position, 'right')
  context.localStorage.getItem = () => '{'
  assert.equal(api.aeDraft({ name: 'one' }).position, 'right')
})

test('incoming email/Slack/phone routing is opt-in per agent, written only through Connect, and Slack stays unavailable', () => {
  const ctx = { aeT: (_, en) => en }
  const state = runInNewContext(between(ours, 'const aeInboundState =', 'const aeInbound =') + '\n;aeInboundState', ctx)
  assert.equal(state({ available: false, state: 'ingress_absent' }, 'sales'), 'unavailable')
  assert.equal(state({ available: true, state: 'agent_gone', enabled: true, agent: 'sales' }, 'sales'), 'gone')
  assert.equal(state({ available: true, state: 'off', enabled: false }, 'sales'), 'off')
  assert.equal(state({ available: true, state: 'on', enabled: true, agent: 'sales' }, 'sales'), 'mine')
  assert.equal(state({ available: true, state: 'on', enabled: true, agent: 'support' }, 'sales'), 'other')
  assert.match(ours, /const AE_INBOUND = \[\['email', 'mail'\], \['slack', 'message-circle'\], \['phone', 'phone'\]\]/)
  assert.match(ours, /\+ aeInbound\(r\) \+ aeCommunication\(d\)/)
  assert.match(ours, /aeLocal\('POST', want \? \{ inbound: \{ channel, agent: r\.t\.id, enabled: true \} \} : \{ inbound: \{ channel, enabled: false \} \}\)/)
  assert.match(ours, /if \(x && x\.inbound\) \{ AE\.inboundKey = aeKey\(r\); AE\.inbound = x\.inbound/)
  assert.match(ours, /state === 'unavailable'.*No verified ingress on this computer yet/)
  assert.match(ours, /aeLocal\('GET'\)\.then\(done, \(\) => done\(null\)\)/)
})

test('the page is served with a session only, holds no script of its own, and starts last', async () => {
  const r = await get(SCREENS_ROUTE + 'agents.html?app=agents&lang=fr')
  assert.equal(r.status, 200)
  assert.doesNotMatch(r.body, /<script>|\son[a-z]+=/)
  assert.deepEqual(scripts.slice(-5), ['agents.js', 'agents-pages.js', 'agents-trial.js', 'kaby.js', 'comment.js'])
  for (const f of [...scripts, 'agents.css']) assert.equal((await get(SCREENS_ROUTE + f)).status, 200, f)
  assert.equal((await get(SCREENS_ROUTE + 'agents.html', {})).status, 401)
})

test('the files share one page: no name is declared twice, every icon and every action exists', () => {
  assert.doesNotThrow(() => new Script(scripts.map(src).join('\n;\n')))
  const all = scripts.map(src).join('\n')
  const icons = new Set([...all.matchAll(/[{,\s]["']?([a-z0-9-]+)["']?: ?["']</g)].map((m) => m[1]))
  const asked = new Set([...ours.matchAll(/\bic\('([a-z0-9-]+)'/g), ...ours.matchAll(/'(?:soft|dark)', '([a-z0-9-]+)'\)/g), ...ours.matchAll(/\bmi\('([a-z0-9-]+)'/g), ...ours.matchAll(/icon: '([a-z0-9-]+)'/g)].map((m) => m[1]))
  assert.ok(asked.size > 12)
  assert.deepEqual([...asked].filter((i) => !icons.has(i)), [])
  const named = new Set([...ours.matchAll(/data-a="((?:ag|ae|fl)[a-z0-9]+)[:"]/g), ...ours.matchAll(/btnS\('((?:ag|ae|fl)[a-z0-9]+)/g), ...ours.matchAll(/, '(ag[a-z0-9]+):' \+ n/g)].map((m) => m[1]))
  assert.ok(named.size > 12)
  assert.deepEqual([...named].filter((a) => !new RegExp('[\\s{,]' + a + ': ').test(ours)), [])
})

test('what it asks of the page around, the core answers; what an agent may do is written on one route only', () => {
  const act = between(core, 'screenAct.current = (op, arg) => {', "if (hubTab === 'teams' && screens === undefined")
  const ops = new Set([...ours.matchAll(/agHost\((?:r\.kaby \? )?'([a-z]+)'/g)].map((m) => m[1]))
  assert.ok(ops.size >= 10)
  for (const op of [...ops, 'open']) assert.ok(act.includes("op === '" + op + "'"), op)
  assert.equal([...ours.matchAll(/\bfetch\(/g)].length, 1)
  // the other routes: the vault, the lessons and Kybernos Connect answer for themselves; the requests are only read
  const asked = [...ours.matchAll(/agCall\('?(\w+)'?, (.*?), .*?'(\/kybernos-[a-z/-]+)'\)/g)].map((m) => [m[1], m[3]].join(' '))
  assert.deepEqual([...new Set(asked)].sort(), ['GET /kybernos-cloud/approvals', 'GET /kybernos-memory/lessons', 'GET /kybernos-vault', 'POST /kybernos-memory', 'POST /kybernos-vault', 'method /kybernos-kyber/local/connections'])
  // every setting a page changes is one the core writes; none of them is a rule, a budget, a pause or the manager
  const writes = between(core, 'const KB_AGENT_WRITES = {', '\n    }\n')
  const puts = new Set([...ours.matchAll(/aePut\((?:r|aeMe\(\)), '([a-z]+)'/g), ...ours.matchAll(/what: '([a-z]+)'/g)].map((m) => m[1]))
  assert.ok(puts.size >= 14)
  for (const what of puts) assert.match(writes, new RegExp('\\n      ' + what + ': '), what)
  assert.doesNotMatch(writes, /agent-limits|approvals/)
  // nothing sends the person back to the pages of before, but the line of the menu that says so
  assert.doesNotMatch(ours, /agpg:|agTo\(/)
  assert.ok(ours.includes("AG_ROUTE = '/kybernos-cloud/agent-limits'"))
  const host = read('../kybernos-cloud/index.js')
  for (const p of ['', '/set']) assert.ok(host.includes("'/kybernos-cloud/agent-limits" + p + "'"), p)
})

test('one role is an agent; several are a team, and each of them an agent that follows it', () => {
  const T = { agent: { rows: [] }, agent_team: { rows: [] } }
  const AG = { kaby: { name: 'Kaby', job: '' }, teams: [
    { key: '/k/a', id: 'a', name: 'Nora', mission: 'Answers.', category: 'Care', tags: [], at: 5, members: [{ id: 'lead', name: 'lead', job: '', model: 'm1' }] },
    { key: '/k/b', id: 'b', name: 'Content', mission: '', category: 'Web', tags: ['x'], at: 0, members: [{ id: 'w', name: 'Maya', job: 'Writes.', model: '' }, { id: 'd', name: '', job: '', model: 'm2' }] },
    { key: '/k/c', id: 'c', name: 'Empty', mission: '', category: '', tags: [], at: 0, members: [] }],
  limits: { agents: { b: { manager: null, spent: { usd: 3 } }, a: { budget: { usd: 2 }, over: true, spent: { usd: 2 } } } } }
  const fields = {}
  runInNewContext(between(ours, 'const agBoss =', '\n/* ---------- reading and writing') + ';agFill()', { AG, fe: (f, e) => e, agT: (k) => T[k], agLim: (id) => AG.limits.agents[id] || {}, agLab: (k) => k, fld: (d, n) => (fields[n] ??= {}) })
  const plain = (v) => JSON.parse(JSON.stringify(v))
  assert.deepEqual(plain(T.agent.rows).map((r) => [r.name, r.title, r.team, r.model, r.state]), [
    ['kaby', 'Kaby', '', 'The chat’s own', 'ready'], ['/k/a', 'Nora', '', 'm1', 'over'], ['/k/b#w', 'Maya', 'Content', 'Default model', 'nobody'], ['/k/b#d', 'd', 'Content', 'm2', 'nobody'], ['/k/c', 'Empty', '', 'Default model', 'ready']])
  assert.deepEqual(plain(T.agent_team.rows).map((r) => [r.name, r.members, r.spent, r.boss]), [['/k/b', 2, 3, '']])
  assert.equal(T.agent.rows.reduce((n, r) => n + r.spent, 0), 2, 'what a team spent is counted once')
})

test('its chat tells Kaby that only the person starts, pauses and frees an agent', () => {
  assert.match(ALONE.agents('AI Agents'), /never start, pause or free an agent/)
  assert.match(ours, /kaby\(\{ skill, text: t \}\)/)
})

test('the Machines section edits size, GPU and the agent\'s monthly budget, with no provisioning control', () => {
  assert.match(ours, /const aeMachines = r => \{/)
  assert.match(ours, /aeSel\('machine:size', sizes, m\.size, aeT\('Taille maximale', 'Largest machine'\), off\)/)
  assert.match(ours, /aeSel\('machine:gpu', gpus, m\.gpu, aeT\('Cartes graphiques', 'Graphics cards'\), off\)/)
  assert.match(ours, /data-agn="\$\{h\(r\.name\)\}" data-k="agmb"/)
  assert.match(ours, /'machine:size': \(v, r\) => aePut\(r, 'machine'/)
  assert.match(ours, /'machine:gpu': \(v, r\) => aePut\(r, 'machine'/)
  assert.match(ours, /Aucune machine n’est créée ni facturée ici/)
  assert.doesNotMatch(ours, /Taille, durée et budget par machine|Size, time and budget per machine/)
})

test('the core shows these screens, waits a second for them, and keeps its gallery without them', () => {
  assert.match(read('./client.js'), /Agents: Page\.Agents, Skills: Page\.Skills\b/)
  const hub = between(core, 'const TeamsHub = (props) => {', "h('h1', { className: 'kb6-title' }, kbDomainTitle('aiteams'")
  assert.match(hub, /screens === undefined\) return/)
  assert.match(hub, /h\(screens, \{ chat: kbScreenChat\(props\), at: /)
  assert.match(hub, /delete window\.__KB_AGENTS__/)
  const row = new Function('kbTeamFailedRoles', 'kbHasAvatar', 'kbAvatarUrl', 'kbHex', 'kbIconCache', 'KB_DEFAULT_ICON', between(core, 'const kbAgentRow =', '/** The screens kybernos-db draws') + ';return kbAgentRow')(() => 1, () => false, () => '', () => '#112233', { bot: [['path', { d: 'M0 0' }]] }, 'x')
  const r = row({ rootId: 'r', rootPath: '/k', k: { id: 'a', file: '/secret/path', ui: { name: 'Nora', icon: 'bot' }, roles: [{ id: 'lead', prompt: 'p'.repeat(900) }, null] } }, 'LIVE', true)
  assert.deepEqual([r.key, r.name, r.live, r.fav, r.failed, r.members.length, r.members[0].job.length, r.look.nodes.length], ['/k/a', 'Nora', 'live', true, 1, 1, 600, 1])
  assert.doesNotMatch(JSON.stringify(r), /secret/)
})

test('the Marketplace stays in the module: trusted catalogues only, one install at a time, and a real answer', () => {
  assert.doesNotMatch(ours, /setTimeout\(\(\) => \{ agHost\('reload'\)/)
  assert.doesNotMatch(ours, /agHost\('market'\)/)
  assert.match(ours, /const x = agMkt\(\)\.find\(y => y\.id === id\); if \(!x\)/)
  assert.match(ours, /if \(x\.installed \|\| AG\.teams\.some\(t => t\.id === id\)\)/)
  assert.match(ours, /await agHost\('install', \{ id \}\)/)
  assert.match(ours, /await agHost\('cloudinstall', \{ slug \}\)/)
  assert.match(ours, /const agCloudItems = \(\) => \{ const c = AG\.cloud; return c && c\.ok === true/)
  // the host seam checks the built-in id against the shipped list, waits for the write and reloads before answering
  const act2 = between(core, 'screenAct.current = (op, arg) => {', "if (hubTab === 'teams' && screens === undefined")
  assert.match(act2, /KB_MARKET_TEAMS\.find\(\(x\) => x\.id === \(arg && arg\.id\)\)/)
  assert.match(act2, /return tpl === undefined \? Promise\.resolve\(\{ ok: false, error: 'unknown template' \}\) : installTemplate\(tpl, \{ quiet: true \}\)/)
  assert.match(act2, /op === 'cloud'/)
  const inst = between(core, 'const installTemplate = async', '// Cloner un kyber')
  assert.match(inst, /host\.call\('kybers\/create'/)
  assert.match(inst, /teamsOf\(state\.data\)\.some\(\(y\) => y\.k\.id === tpl\.id\)/)
  assert.match(inst, /await load\(undefined, true\)/)
  assert.match(inst, /return \{ ok: true, id: tpl\.id/)
  // a published install names only a slug the host's own catalogue reading returned, refuses overwrites, and reloads
  const cloud = between(act2, "op === 'cloud'", "else if (op === 'apps')")
  assert.match(cloud, /marketCloudRef\.current/)
  assert.match(cloud, /cat\.items\.find\(\(x\) => .*x\.slug === slug/)
  assert.match(cloud, /teams\.some\(\(y\) => y\.k\.id === slug\)/)
  assert.match(cloud, /fetch\('\/kybernos-cloud\/marketplace\/install'/)
  assert.match(cloud, /await load\(undefined, true\)/)
  // creation stays in Kaby's skill and is never sent by the page itself
  assert.match(ours, /const agMake = \(text, team\) => \{ const skill = 'skill-ai-team-creator'/)
  assert.match(ours, /kaby\(\{ skill, text: t \}\)/)
  assert.doesNotMatch(ours, /kaby\(\{[^}]*send\s*:/)
})

test('quality trend draws only real numeric days, and misses are left out', () => {
  const pure = between(ours, 'const aeTrendPts =', '\nconst aeModel =')
  const ctx = { aeT: (f, e) => e, h: (x) => String(x), LANG: 'en' }
  Object.assign(ctx, runInNewContext(pure + ';({ aeTrendPts, aeMissionRows, aeSpark })', ctx))
  const plain = (v) => JSON.parse(JSON.stringify(v))
  const pts = ctx.aeTrendPts([
    { day: '2026-12-03', score: 90 }, { day: '2026-12-01', score: 80 }, { day: '2026-12-02', score: null },
    { day: 'bad', score: 99 }, { day: '2026-12-04', score: '85' }, null,
  ])
  assert.deepEqual(plain(pts), [{ day: '2026-12-01', score: 80 }, { day: '2026-12-03', score: 90 }])
  assert.equal(ctx.aeSpark([]), '')
  assert.equal(ctx.aeSpark(pts.slice(0, 1)), '')
  const svg = ctx.aeSpark(pts)
  assert.match(svg, /<svg class="agtr"/)
  assert.match(svg, /aria-label="Quality trend: from 80 to 90/)
  assert.match(svg, /<polyline points="2,34 158,4"/)
  assert.doesNotMatch(svg, /2026-12-02/, 'a day without a score is not drawn')
  // the figure carries the score and shows the trend only once there are two real points
  const ctx2 = { aeOf: (r) => r.sheet, agRuns: (r) => r.runs, aeT: (f, e) => e, numF: (v) => String(v), aeTrendPts: ctx.aeTrendPts, aeSpark: ctx.aeSpark }
  ctx2.aeQual = runInNewContext(between(ours, 'const aeQual = r =>', 'const aeMissions =') + ';aeQual', ctx2)
  const withTrend = ctx2.aeQual({ sheet: { quality: { score: 82, tendance: [{ day: '2026-12-01', score: 80 }, { day: '2026-12-02', score: 90 }] } }, runs: 3 })
  assert.match(withTrend, /data-ag-quality="82"/)
  assert.match(withTrend, /data-ag-trend="2"/)
  assert.equal(ctx2.aeQual({ sheet: { quality: { score: 82, tendance: [{ day: '2026-12-01', score: 80 }] } }, runs: 3 }).includes('data-ag-trend'), false)
  assert.equal(ctx2.aeQual({ sheet: { quality: { score: 82, tendance: [{ day: '2026-12-01', score: 80 }] } }, runs: 0 }), '')
})

test('missions come from the run ledger only, with the role filter and no invented task', () => {
  const pure = between(ours, 'const aeTrendPts =', '\nconst aeModel =')
  const ctx = { aeT: (f, e) => e, h: (x) => String(x), LANG: 'en' }
  Object.assign(ctx, runInNewContext(pure + ';({ aeTrendPts, aeMissionRows, aeSpark })', ctx))
  const plain = (v) => JSON.parse(JSON.stringify(v))
  const rows = [
    { task: 'Answer two tickets', role: 'support', at: 5, outcome: 'success' },
    { task: '   ', role: 'support', at: 4, outcome: 'success' },
    { role: 'support', at: 3, outcome: 'success' },
    { task: 'Write the weekly report', role: 'writer', at: 2, outcome: 'failed' },
    null,
  ]
  assert.deepEqual(plain(ctx.aeMissionRows(rows, 'support').map((x) => x.task)), ['Answer two tickets'])
  assert.deepEqual(plain(ctx.aeMissionRows(rows, '').map((x) => x.task)), ['Answer two tickets', 'Write the weekly report'])
  assert.deepEqual(plain(ctx.aeMissionRows(null, 'support')), [])
  assert.match(ours, /const aeMissions = r =>/)
  assert.match(ours, /const l = aeMissionRows\(aeRuns\(r\), r\.role\)/)
  assert.match(ours, /Reprises de l’historique réel de ses travaux\./)
  assert.match(ours, /Aucune mission dans l’historique\./)
  assert.match(ours, /agFigs\(\[[^\]]*\baeQual\(r\)/, 'the overview shows the quality figure')
  assert.match(ours, /\$\{aeMissions\(r\)\}/, 'the record shows its missions')
})

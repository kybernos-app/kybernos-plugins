// The seam the other bundles use to make ONE authenticated call to the active server (kybernos-mobile's phone link).
//   node packages/kybernos-cloud/test-cloud-seam.mjs
// What is proven: only /v1/remote/ and the three team-space routes of the ACTIVE workspace are reachable, the account token is added by the cloud host and never handed over,
// a signed-out DSH gets `not_connected` without any network call, and a body or method outside the rules is refused.
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

const seen = []
const api = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || null, space: req.headers['x-kybernos-workspace'] || null, body: raw === '' ? null : JSON.parse(raw) })
    res.writeHead(req.url.endsWith('/denied') ? 403 : 201, { 'content-type': 'application/json' })
    res.end(JSON.stringify(req.url.endsWith('/denied') ? { error: 'remote_not_in_plan' } : { sid: 's1' }))
  })
})
await new Promise((r) => api.listen(0, '127.0.0.1', r))
const home = mkdtempSync(join(tmpdir(), 'kb-cloud-seam-'))
const stateFile = join(home, 'kybernos-cloud.json')
process.env.HOME = home
process.env.DSH_HOME = join(home, '.dsh')
process.env.KYBERNOS_CLOUD_API = 'http://127.0.0.1:' + api.address().port
process.env.KYBERNOS_CLOUD_STATE = stateFile
delete process.env.KYBERNOS_SERVERS_FILE

const TOKEN = 'kyd_' + 's'.repeat(40)
try {
  const { cloudSeamCall, publishCloudSeam, SEAM_PREFIXES } = await import('./index.js')

  const target = {}
  publishCloudSeam(target)
  const seam = target[Symbol.for('kybernos.cloud')]
  check('the seam is published, frozen, with only `call`, `computer` and `workspace`', seam !== undefined && Object.isFrozen(seam) && typeof seam.call === 'function' && typeof seam.computer === 'function' && Object.keys(seam).sort().join(',') === 'call,computer,version,workspace' && typeof seam.workspace === 'function')
  check('only the remote routes are reachable', SEAM_PREFIXES.length === 1 && SEAM_PREFIXES[0] === '/v1/remote/')

  let r = await cloudSeamCall('/v1/remote/pairings', { method: 'POST', body: { label: 'x' } })
  check('signed out: not_connected, and no network call', r.status === 0 && r.error === 'not_connected' && seen.length === 0)
  check('signed out: no active workspace', seam.workspace() === null)
  r = await cloudSeamCall('/v1/workspaces/ws_main/team-space/hosts', { method: 'GET' })
  check('signed out: the team-space routes answer not_connected too, with no network call', r.status === 0 && r.error === 'not_connected' && seen.length === 0)

  writeFileSync(stateFile, JSON.stringify({ token: TOKEN, api: process.env.KYBERNOS_CLOUD_API }) + '\n', { mode: 0o600 })
  r = await cloudSeamCall('/v1/remote/pairings', { method: 'POST', body: { label: 'My Mac' } })
  check('signed in: the call reaches the server with the account token', r.status === 201 && r.body.sid === 's1' && seen.length === 1 && seen[0].auth === 'Bearer ' + TOKEN && seen[0].body.label === 'My Mac')
  check('the answer never carries the token', JSON.stringify(r).includes(TOKEN) === false)
  r = await cloudSeamCall('/v1/remote/devices/d1/ticket', { method: 'POST', body: {} })
  check('a path below the prefix works', r.status === 201 && seen.length === 2 && seen[1].url === '/v1/remote/devices/d1/ticket')
  r = await cloudSeamCall('/v1/remote/denied', { method: 'GET' })
  check('a refusal of the server is passed on as it is', r.status === 403 && r.body.error === 'remote_not_in_plan')

  // The vault relay (vault lot 2): the person's computer reaches its five routes, with their own methods only; a cloud computer's routes are not reachable from here.
  {
    const mark = seen.length
    const U = '01a2f000-0000-7000-8000-000000000001'
    const reach = [['/v1/me/vault/catalogue', 'PUT', { items: [] }], ['/v1/me/vault/requests?device=Ab-3_x', 'GET'], ['/v1/me/vault/requests/' + U + '/claim?device=Ab-3_x', 'POST'], ['/v1/me/vault/requests/' + U + '/result', 'POST', { outcome: 'refused' }]]
    for (const [path, method, body] of reach) { const x = await cloudSeamCall(path, { method, body }); check('vault relay: ' + method + ' ' + path.replace(U, '<id>') + ' reaches the server with the account token', x.status === 201 && seen[seen.length - 1].url === path && seen[seen.length - 1].auth === 'Bearer ' + TOKEN) }
    check('vault relay: four calls, no more', seen.length === mark + 4)
    for (const [label, path, method] of [['GET of the catalogue', '/v1/me/vault/catalogue', 'GET'], ['POST on the list', '/v1/me/vault/requests', 'POST'], ['GET of a claim', '/v1/me/vault/requests/' + U + '/claim', 'GET'], ['an id that is not one', '/v1/me/vault/requests/../../x/claim', 'POST'], ['another query than the device', '/v1/me/vault/requests?team=x', 'GET'], ['a device id with a slash', '/v1/me/vault/requests?device=a/b', 'GET'], ['another vault route', '/v1/me/vault/secrets', 'GET'], ['a cloud computer\'s route', '/v1/computer/vault/requests', 'POST']]) {
      const x = await cloudSeamCall(path, { method })
      check('vault relay refused: ' + label, x.status === 0 && (x.error === 'method_refused' || x.error === 'path_refused'))
    }
    check('vault relay: nothing refused reached the server', seen.length === mark + 4)
    const c = await seam.computer('/v1/computer/vault/items?team=sales', { method: 'GET' })
    check('on this computer (not a cloud computer) the computer\'s relay routes answer not_a_cloud_computer, with no call', c.status === 0 && c.error === 'not_a_cloud_computer' && seen.length === mark + 4)
    for (const [label, path, method] of [['a route that is not the relay', '/v1/computer/approvals', 'POST'], ['GET on requests', '/v1/computer/vault/requests', 'GET'], ['a bad team', '/v1/computer/vault/items?team=Bad!', 'GET']]) {
      const x = await seam.computer(path, { method })
      check('computer relay refused: ' + label, x.status === 0 && (x.error === 'method_refused' || x.error === 'path_refused'))
    }
  }

  // The speech-agent session of the "full agent" call mode (kybernos-call): one path, POST only.
  const callMark = seen.length
  r = await cloudSeamCall('/v1/calls/agent-sessions', { method: 'POST', body: { language: 'fr', purpose: 'test' } })
  check('the agent-session route is reachable with POST, the token added here', r.status === 201 && seen.length === callMark + 1 && seen[callMark].method === 'POST' && seen[callMark].url === '/v1/calls/agent-sessions' && seen[callMark].auth === 'Bearer ' + TOKEN && seen[callMark].body.language === 'fr')
  check('its answer never carries the token', JSON.stringify(r).includes(TOKEN) === false)
  for (const [label, path, method] of [['GET on it', '/v1/calls/agent-sessions', 'GET'], ['DELETE on it', '/v1/calls/agent-sessions', 'DELETE'], ['a sub-path', '/v1/calls/agent-sessions/x', 'POST'], ['another call route', '/v1/calls/other', 'POST'], ['a query', '/v1/calls/agent-sessions?a=1', 'POST']]) {
    const x = await cloudSeamCall(path, { method })
    check('refused: ' + label, x.status === 0 && (x.error === 'method_refused' || x.error === 'path_refused'))
  }
  check('none of those refused calls reached the server', seen.length === callMark + 1)

  // The Kybernos face of that mode: two more exact paths, POST only, the token added here.
  const faceMark = seen.length
  for (const path of ['/v1/calls/face-sessions', '/v1/calls/face-wake']) {
    const x = await cloudSeamCall(path, { method: 'POST', body: { quality: 'smooth' } })
    check(path + ' is reachable with POST, the token added here', x.status === 201 && seen[seen.length - 1].url === path && seen[seen.length - 1].method === 'POST' && seen[seen.length - 1].auth === 'Bearer ' + TOKEN && seen[seen.length - 1].body.quality === 'smooth' && JSON.stringify(x).includes(TOKEN) === false)
  }
  check('both face paths reached the server', seen.length === faceMark + 2)
  for (const [label, path, method] of [['GET on face-sessions', '/v1/calls/face-sessions', 'GET'], ['DELETE on face-wake', '/v1/calls/face-wake', 'DELETE'], ['a sub-path of face-wake', '/v1/calls/face-wake/x', 'POST'], ['a query on face-sessions', '/v1/calls/face-sessions?a=1', 'POST'], ['a look-alike path', '/v1/calls/face-session', 'POST']]) {
    const x = await cloudSeamCall(path, { method })
    check('refused: ' + label, x.status === 0 && (x.error === 'method_refused' || x.error === 'path_refused'))
  }
  check('none of those refused face calls reached the server', seen.length === faceMark + 2)

  // « Help improve Kybernos »: one exact path, POST only.
  const totalsMark = seen.length
  const totals = await cloudSeamCall('/v1/feedback/experience', { method: 'POST', body: { days: 'x'.repeat(30000) } })
  check('the anonymous totals go with POST, the token added here', totals.status !== 0 && seen.length === totalsMark + 1 && seen[totalsMark].url === '/v1/feedback/experience' && seen[totalsMark].auth === 'Bearer ' + TOKEN && JSON.stringify(totals).includes(TOKEN) === false)
  for (const [label, path, o] of [['a GET', '/v1/feedback/experience', {}], ['no body', '/v1/feedback/experience', { method: 'POST' }], ['too much', '/v1/feedback/experience', { method: 'POST', body: { x: 'x'.repeat(70000) } }], ['the feedback relay', '/v1/feedback', { method: 'POST', body: {} }]])
    check('anonymous totals refused: ' + label, (await cloudSeamCall(path, o)).status === 0)
  check('none of those reached the server', seen.length === totalsMark + 1)

  // A call session may carry the call's instructions (6000 characters, twice that once escaped): 16 KB for the call paths, 8 KB for the rest.
  const bigMark = seen.length
  const big = await cloudSeamCall('/v1/calls/agent-sessions', { method: 'POST', body: { language: 'fr', instructions: '"\n'.repeat(3000) } })
  check('a call session may carry a body of up to 16 KB (the call\'s instructions)', big.status === 201 && seen.length === bigMark + 1)
  const tooBig = await cloudSeamCall('/v1/calls/agent-sessions', { method: 'POST', body: { instructions: 'x'.repeat(17000) } })
  check('…and no more than that', tooBig.status === 0 && tooBig.error === 'body_refused' && seen.length === bigMark + 1)
  const stillSmall = await cloudSeamCall('/v1/remote/devices', { method: 'POST', body: { x: 'y'.repeat(9000) } })
  check('the other seam paths keep their 8 KB cap', stillSmall.status === 0 && stillSmall.error === 'body_refused')

  // « This call is over »: one more exact path, POST only, the token added here.
  const endMark = seen.length
  const ended = await cloudSeamCall('/v1/calls/end', { method: 'POST', body: { call_id: '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55' } })
  check('/v1/calls/end is reachable with POST, the token added here', ended.status === 201 && seen.length === endMark + 1 && seen[endMark].url === '/v1/calls/end' && seen[endMark].method === 'POST' && seen[endMark].auth === 'Bearer ' + TOKEN && seen[endMark].body.call_id === '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55' && JSON.stringify(ended).includes(TOKEN) === false)
  for (const [label, path, method] of [['GET on end', '/v1/calls/end', 'GET'], ['DELETE on end', '/v1/calls/end', 'DELETE'], ['a sub-path of end', '/v1/calls/end/x', 'POST'], ['a query on end', '/v1/calls/end?a=1', 'POST']]) {
    const x = await cloudSeamCall(path, { method })
    check('refused: ' + label, x.status === 0 && (x.error === 'method_refused' || x.error === 'path_refused'))
  }
  check('none of those refused end calls reached the server', seen.length === endMark + 1)

  const before = seen.length
  const refusals = [
    ['another prefix', '/v1/me'],
    ['the workspaces', '/v1/workspaces'],
    ['a traversal', '/v1/remote/../me'],
    ['a double slash', '/v1/remote//x'],
    ['a query string', '/v1/remote/devices?x=1'],
    ['a host in the path', '/v1/remote/@evil.test'],
    ['an absolute URL', 'http://evil.test/v1/remote/x'],
    ['no path', undefined],
  ]
  for (const [label, path] of refusals) {
    const x = await cloudSeamCall(path, { method: 'GET' })
    check('refused: ' + label, x.status === 0 && x.error === 'path_refused')
  }
  check('an odd method is refused', (await cloudSeamCall('/v1/remote/x', { method: 'PUT' })).error === 'method_refused')
  check('an array body is refused', (await cloudSeamCall('/v1/remote/x', { method: 'POST', body: [1] })).error === 'body_refused')
  check('a huge body is refused', (await cloudSeamCall('/v1/remote/x', { method: 'POST', body: { a: 'x'.repeat(9000) } })).error === 'body_refused')
  check('none of the refused calls reached the server', seen.length === before)

  // The team-space routes (Publish onto the person's own cloud computer): the active workspace only, three method/route pairs, one query.
  check('signed in, with no workspace known: no active workspace, and the team-space routes are refused', seam.workspace() === null && (await cloudSeamCall('/v1/workspaces/ws_main/team-space/hosts', { method: 'GET' })).error === 'workspace_refused')
  writeFileSync(stateFile, JSON.stringify({ token: TOKEN, api: process.env.KYBERNOS_CLOUD_API, workspaces: [{ id: 'ws_main', name: 'Main' }, { id: 'ws_other', name: 'Other' }], active_workspace_id: 'ws_main' }) + '\n', { mode: 0o600 })
  check('workspace() is the active workspace\'s id', seam.workspace() === 'ws_main')
  const mark = seen.length
  r = await cloudSeamCall('/v1/workspaces/ws_main/team-space/hosts', { method: 'GET' })
  check('the computers are read with GET on the active workspace, with the token added here', r.status === 201 && seen.length === mark + 1 && seen[mark].method === 'GET' && seen[mark].url === '/v1/workspaces/ws_main/team-space/hosts' && seen[mark].auth === 'Bearer ' + TOKEN)
  r = await cloudSeamCall('/v1/workspaces/ws_main/team-space', { method: 'POST', body: { host: 'srv_1' } })
  check('a space is made with POST and the computer in the body', r.status === 201 && seen[mark + 1].method === 'POST' && seen[mark + 1].url === '/v1/workspaces/ws_main/team-space' && seen[mark + 1].body.host === 'srv_1')
  r = await cloudSeamCall('/v1/workspaces/ws_main/team-space?space=sp_1', { method: 'DELETE' })
  check('a space is given back with DELETE and the space named in the query', r.status === 201 && seen[mark + 2].method === 'DELETE' && seen[mark + 2].url === '/v1/workspaces/ws_main/team-space?space=sp_1')
  r = await cloudSeamCall('/v1/workspaces/ws_main/team-space', { method: 'DELETE' })
  check('(with no space named, DELETE is the workspace\'s only space)', r.status === 201 && seen[mark + 3].url === '/v1/workspaces/ws_main/team-space')
  check('the answers never carry the token', JSON.stringify(r).includes(TOKEN) === false)

  const afterTeam = seen.length
  const teamRefusals = [
    ['another workspace than the active one', '/v1/workspaces/ws_other/team-space/hosts', 'GET', 'workspace_refused'],
    ['a workspace that does not exist', '/v1/workspaces/ws_nope/team-space', 'POST', 'workspace_refused'],
    ['PUT on the space', '/v1/workspaces/ws_main/team-space', 'PUT', 'method_refused'],
    ['POST on the computers', '/v1/workspaces/ws_main/team-space/hosts', 'POST', 'method_refused'],
    ['DELETE on the computers', '/v1/workspaces/ws_main/team-space/hosts', 'DELETE', 'method_refused'],
    ['GET on the space itself', '/v1/workspaces/ws_main/team-space', 'GET', 'method_refused'],
    ['a query on POST', '/v1/workspaces/ws_main/team-space?space=sp_1', 'POST', 'method_refused'],
    ['a query on the computers', '/v1/workspaces/ws_main/team-space/hosts?space=sp_1', 'GET', 'method_refused'],
    ['another team-space route (freeze)', '/v1/workspaces/ws_main/team-space/freeze', 'POST', 'path_refused'],
    ['another team-space route (open link)', '/v1/workspaces/ws_main/team-space/open-link', 'POST', 'path_refused'],
    ['the space\'s settings', '/v1/workspaces/ws_main/team-space/settings', 'PUT', 'path_refused'],
    ['the workspace itself', '/v1/workspaces/ws_main', 'GET', 'path_refused'],
    ['the plan', '/v1/workspaces/ws_main/plan', 'GET', 'path_refused'],
    ['a second query parameter', '/v1/workspaces/ws_main/team-space?space=sp_1&x=1', 'DELETE', 'path_refused'],
    ['another query parameter', '/v1/workspaces/ws_main/team-space?other=sp_1', 'DELETE', 'path_refused'],
    ['an empty space', '/v1/workspaces/ws_main/team-space?space=', 'DELETE', 'path_refused'],
    ['a traversal in the space', '/v1/workspaces/ws_main/team-space?space=../x', 'DELETE', 'path_refused'],
    ['a traversal in the workspace', '/v1/workspaces/../team-space', 'POST', 'path_refused'],
    ['a slash in the workspace', '/v1/workspaces/ws_main/x/team-space', 'POST', 'path_refused'],
    ['a trailing slash', '/v1/workspaces/ws_main/team-space/', 'POST', 'path_refused'],
    ['a fragment', '/v1/workspaces/ws_main/team-space#x', 'POST', 'path_refused'],
    ['a host in the path', '/v1/workspaces/@evil.test/team-space', 'POST', 'path_refused'],
    ['an absolute URL', 'http://evil.test/v1/workspaces/ws_main/team-space', 'POST', 'path_refused'],
  ]
  for (const [label, path, method, error] of teamRefusals) {
    const x = await cloudSeamCall(path, { method })
    check('refused: ' + label, x.status === 0 && x.error === error, JSON.stringify(x))
  }
  check('a huge body on the space is refused', (await cloudSeamCall('/v1/workspaces/ws_main/team-space', { method: 'POST', body: { host: 'x'.repeat(9000) } })).error === 'body_refused')
  check('none of the refused team-space calls reached the server', seen.length === afterTeam)
  // The Cloud GPU (kybernos-gpu): its offer, its models, a task opened and ended, with the active space named; the workspace's instances and a team's rules.
  const gpuMark = seen.length
  const JOB = '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55'
  for (const [path, method] of [['/v1/gpu/offer', 'GET'], ['/v1/gpu/models', 'GET'], ['/v1/gpu/jobs', 'POST'], ['/v1/gpu/jobs/' + JOB + '/end', 'POST'], ['/v1/workspaces/ws_main/gpu/instances', 'GET'], ['/v1/workspaces/ws_main/gpu/instances', 'POST'], ['/v1/workspaces/ws_main/gpu/instances/' + JOB, 'PATCH'], ['/v1/workspaces/ws_main/gpu/instances/' + JOB, 'DELETE'], ['/v1/workspaces/ws_main/gpu/policy', 'GET'], ['/v1/workspaces/ws_main/gpu/policy', 'PUT']]) {
    const x = await cloudSeamCall(path, { method, body: method === 'GET' || method === 'DELETE' ? undefined : { a: 1 } })
    const last = seen[seen.length - 1]
    check('GPU: ' + method + ' ' + path + ' reaches the server with the token', x.status === 201 && last.url === path && last.method === method && last.auth === 'Bearer ' + TOKEN && JSON.stringify(x).includes(TOKEN) === false, JSON.stringify(x))
  }
  check('GPU: the person\'s routes name the active space (its credits pay)', seen.slice(gpuMark, gpuMark + 4).every((c) => c.space === 'ws_main'))
  const gpuRefusedMark = seen.length
  for (const [label, path, method, error] of [
    ['POST on the offer', '/v1/gpu/offer', 'POST', 'method_refused'],
    ['GET on the jobs', '/v1/gpu/jobs', 'GET', 'method_refused'],
    ['the report (the gateway\'s, never the app\'s)', '/v1/gpu/report', 'POST', 'path_refused'],
    ['a bad job id', '/v1/gpu/jobs/x/end', 'POST', 'path_refused'],
    ['another workspace\'s instances', '/v1/workspaces/ws_other/gpu/instances', 'GET', 'workspace_refused'],
    ['DELETE on the list', '/v1/workspaces/ws_main/gpu/instances', 'DELETE', 'method_refused'],
    ['POST on one instance', '/v1/workspaces/ws_main/gpu/instances/' + JOB, 'POST', 'method_refused'],
    ['DELETE on the rules', '/v1/workspaces/ws_main/gpu/policy', 'DELETE', 'method_refused'],
    ['a query', '/v1/gpu/offer?x=1', 'GET', 'path_refused'],
  ]) {
    const x = await cloudSeamCall(path, { method })
    check('GPU refused: ' + label, x.status === 0 && x.error === error, JSON.stringify(x))
  }
  check('none of the refused GPU calls reached the server', seen.length === gpuRefusedMark)
  writeFileSync(stateFile, JSON.stringify({ token: TOKEN, api: process.env.KYBERNOS_CLOUD_API, workspaces: [{ id: 'ws_main' }, { id: 'ws_other' }], active_workspace_id: 'ws_other' }) + '\n', { mode: 0o600 })
  check('switching the active workspace moves what is reachable', seam.workspace() === 'ws_other' && (await cloudSeamCall('/v1/workspaces/ws_main/team-space/hosts', { method: 'GET' })).error === 'workspace_refused' && (await cloudSeamCall('/v1/workspaces/ws_other/team-space/hosts', { method: 'GET' })).status === 201)
  writeFileSync(stateFile, JSON.stringify({ token: TOKEN, api: process.env.KYBERNOS_CLOUD_API }) + '\n', { mode: 0o600 })

  // The server does not answer (a closed port): the caller can say WHICH server (label and host) and whether another one could be chosen (audit V-41).
  // Not the address in full, and never the token.
  const closed = await new Promise((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) })
  process.env.KYBERNOS_CLOUD_API = 'http://127.0.0.1:' + closed
  r = await cloudSeamCall('/v1/remote/pairings', { method: 'POST', body: { label: 'My Mac' } })
  check('an unreachable server: status 0 and the answer names it (label, host)', r.status === 0 && r.server !== undefined && r.server.name === 'Kybernos Cloud' && r.server.host === '127.0.0.1:' + closed, JSON.stringify(r))
  check('and says whether there is another server to switch to (none: only the built-in one)', r.server !== undefined && r.server.can_switch === false, JSON.stringify(r))
  check('the answer still never carries the token', JSON.stringify(r).includes(TOKEN) === false)
  r = await cloudSeamCall('/v1/other', { method: 'GET' })
  check('a refused call does not name a server (it never left)', r.error === 'path_refused' && r.server === undefined)
} catch (e) {
  console.log('  ✗ exception — ' + (e && e.stack ? e.stack : e))
  failed += 1
} finally {
  api.close()
  if (typeof api.closeAllConnections === 'function') api.closeAllConnections()
  rmSync(home, { recursive: true, force: true })
}
console.log(failed === 0 ? '\nOK' : '\n' + failed + ' failure(s)')
process.exit(failed === 0 ? 0 : 1)

// The routes: origin fence, validation, persistence through the injected I/O, apply() never throws.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore, mountRoutes, originOk, hostOk, resolveProjectOfSession } from './usage-host.mjs'
import { dayKey } from './usage-ledger.mjs'
import { apply } from './index.js'

let fail = 0
const ok = (name, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }

const disk = { value: null, writes: 0 }
const store = createStore({ read: () => disk.value, write: (l) => { disk.value = JSON.parse(JSON.stringify(l)); disk.writes++ }, now: () => new Date(2026, 9, 12, 9, 30) })
const routes = {}
mountRoutes({ register: (r) => { routes[r.path] = r.handler } }, store)

const call = async (path, { method = 'POST', headers = {}, body, url } = {}) => {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  const req = { method, url: url || path, headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080', 'content-type': 'application/json', ...headers }, socket: { localPort: 3080 },
    [Symbol.asyncIterator]: async function * () { for (const c of chunks) yield c } }
  let status = 0; let out = ''
  const res = { writeHead: (s) => { status = s }, end: (b) => { out = b } }
  await routes[path](req, res)
  return { status, json: out === '' ? null : JSON.parse(out) }
}
const U = (u, o, cr) => ({ uncachedInputTokens: u, outputTokens: o, cacheReadTokens: cr, cacheWriteTokens: 0 })

ok('four routes mounted', Object.keys(routes).sort().join() === '/kybernos-usage/budget,/kybernos-usage/context,/kybernos-usage/observe,/kybernos-usage/summary')
{
  const foreign = await call('/kybernos-usage/observe', { headers: { origin: 'https://evil.example' }, body: { sessionId: 's', model: 'm', usage: U(1, 1, 1) } })
  ok('observe: foreign origin refused', foreign.status === 403)
  const none = await call('/kybernos-usage/observe', { headers: { origin: '' , referer: '' }, body: { sessionId: 's', model: 'm', usage: U(1, 1, 1) } })
  ok('observe: no Origin and no Referer refused (strict)', none.status === 403)
  const get = await call('/kybernos-usage/observe', { method: 'GET' })
  ok('observe: GET refused', get.status === 405)
  const notJson = await call('/kybernos-usage/observe', { headers: { 'content-type': 'text/plain' }, body: 'x' })
  ok('observe: non-JSON refused', notJson.status === 415)
  const bad = await call('/kybernos-usage/observe', { body: '{not json' })
  ok('observe: bad JSON refused', bad.status === 400)
  const big = await call('/kybernos-usage/observe', { body: JSON.stringify({ sessionId: 's', model: 'm', title: 'x'.repeat(9000), usage: U(1, 1, 1) }) })
  ok('observe: oversized body refused', big.status === 400)
  const invalid = await call('/kybernos-usage/observe', { body: { sessionId: '', model: 'm', usage: U(1, 1, 1) } })
  ok('observe: invalid body 400', invalid.status === 400 && invalid.json.ok === false)
}
{
  const a = await call('/kybernos-usage/observe', { body: { sessionId: 's1', provider: 'deepseek', model: 'pro', title: 'Note', usage: U(100, 10, 1000) } })
  ok('observe: baseline accepted and written', a.status === 200 && disk.writes === 1)
  const b = await call('/kybernos-usage/observe', { body: { sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(160, 25, 1900) } })
  ok('observe: delta accepted and written', b.status === 200 && disk.writes === 2)
  const c = await call('/kybernos-usage/observe', { body: { sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(160, 25, 1900) } })
  ok('observe: unchanged counters do not write', c.status === 200 && disk.writes === 2)
}
{
  const s = await call('/kybernos-usage/summary', { method: 'GET', url: '/kybernos-usage/summary?days=7', headers: { origin: '' } })
  ok('summary: lax origin accepts a missing header', s.status === 200 && s.json.ok === true && s.json.daily.length === 7)
  ok('summary: carries the booked delta', s.json.models['deepseek/pro'].cr === 900, JSON.stringify(s.json.models))
  const f = await call('/kybernos-usage/summary', { method: 'GET', headers: { origin: 'https://evil.example' } })
  ok('summary: foreign origin refused', f.status === 403)
  const p = await call('/kybernos-usage/summary', { method: 'POST' })
  ok('summary: POST refused', p.status === 405)
}
{
  const b = await call('/kybernos-usage/budget', { body: { usd: 25, alert: true } })
  ok('budget: saved', b.status === 200 && disk.value.budget.usd === 25)
  const no = await call('/kybernos-usage/budget', { body: { usd: -3 } })
  ok('budget: negative refused', no.status === 400)
}
{ // persistence: a new store over the same disk sees the same ledger
  const again = createStore({ read: () => disk.value, write: () => {}, now: () => new Date(2026, 9, 12, 9, 40) })
  ok('reload: ledger survives', again.summary(7).models['deepseek/pro'].cr === 900)
  const corrupt = createStore({ read: () => { throw new Error('boom') }, write: () => { throw new Error('ro') } })
  ok('corrupt or unreadable disk: empty ledger, observe does not throw', corrupt.observe({ sessionId: 's', model: 'm', usage: U(1, 1, 1) }).ok === true)
}
{ // DNS rebinding: a foreign Host is refused on every route, with or without an Origin, GET or POST
  const rebound = { host: 'attacker.example:3080' }
  const g = await call('/kybernos-usage/summary', { method: 'GET', headers: { ...rebound, origin: '' } })
  ok('summary: foreign Host without Origin refused', g.status === 403)
  const p1 = await call('/kybernos-usage/observe', { headers: { ...rebound, origin: '' }, body: { sessionId: 's', model: 'm', usage: U(1, 1, 1) } })
  ok('observe: foreign Host without Origin refused', p1.status === 403)
  const p2 = await call('/kybernos-usage/budget', { headers: { host: 'attacker.example:3080', origin: 'http://attacker.example:3080' }, body: { usd: 5 } })
  ok('budget: foreign Host AND Origin refused', p2.status === 403)
  ok('hostOk: own authority only', hostOk({ headers: { host: '127.0.0.1:3080' }, socket: { localPort: 3080 } }) === true && hostOk({ headers: { host: 'attacker.example:3080' }, socket: { localPort: 3080 } }) === false)
}
{
  ok('originOk(strict) needs a header', originOk({ headers: {}, socket: { localPort: 3080 } }, true) === false)
  ok('originOk(lax) tolerates none', originOk({ headers: {}, socket: { localPort: 3080 } }, false) === true)
  ok('originOk accepts the page itself via Referer', originOk({ headers: { referer: 'http://localhost:3080/x' }, socket: { localPort: 3080 } }, true) === true)
}
{ // apply never throws, with or without the web server
  let threw = false
  try { apply({ get: () => undefined, inject: () => {} }); apply({ get: () => ({ register: () => { throw new Error('x') } }), inject: () => {} }); apply({}) } catch (e) { threw = true }
  ok('apply never throws', threw === false)
}
{ // dynamic local workspace resolution through the registry, uniquely by workspace record id
  let registry = { list: () => [
    { id: 'proj-A', title: 'A', path: '/secret/a', sessionIds: ['s1', 's2'] },
    { id: 'proj-B', title: 'B', path: '/secret/b', sessionIds: ['s3'] },
  ] }
  const get = (name) => (name === 'workspaceRegistry' ? registry : undefined)
  ok('resolver: a unique session owner resolves by record id', resolveProjectOfSession(get, 's1') === 'proj-A' && resolveProjectOfSession(get, 's3') === 'proj-B')
  ok('resolver: unknown session resolves to none', resolveProjectOfSession(get, 'nope') === '')
  registry = { list: () => [
    { id: 'proj-A', sessionIds: ['moved'] },
    { id: 'proj-B', sessionIds: ['moved'] },
  ] }
  ok('resolver: a session listed by two workspaces is ambiguous', resolveProjectOfSession(get, 'moved') === '')
  ok('resolver: missing registry, bad list and throwing get fail closed', resolveProjectOfSession(() => undefined, 's1') === '' && resolveProjectOfSession(() => ({ list: () => 'bad' }), 's1') === '' && resolveProjectOfSession(() => { throw new Error('x') }, 's1') === '')
  ok('resolver: workspace without id is not guessed', resolveProjectOfSession(() => ({ list: () => [{ sessionIds: ['s1'] }] }), 's1') === '')
  let reads = 0
  const dynamic = (name) => { reads++; return { list: () => [{ id: 'proj-' + reads, sessionIds: ['s1'] }] } }
  ok('resolver: registry is read again on every call', resolveProjectOfSession(dynamic, 's1') === 'proj-1' && resolveProjectOfSession(dynamic, 's1') === 'proj-2')
}
{ // store attribution: dynamic resolver, forged POST ids ignored, moved intervals omitted, reload keeps exact state
  const d2 = { value: null, writes: 0 }
  let spaces = [{ id: 'proj-A', title: 'A', path: '/secret/a', sessionIds: ['s1'] }]
  const get = (name) => (name === 'workspaceRegistry' ? { list: () => spaces } : undefined)
  const resolveProject = (sid) => resolveProjectOfSession(get, sid)
  const r2 = {}
  const st = createStore({ read: () => d2.value, write: (l) => { d2.value = JSON.parse(JSON.stringify(l)); d2.writes++ }, now: () => new Date(2026, 9, 12, 9, 30), resolveProject })
  mountRoutes({ register: (r) => { r2[r.path] = r.handler } }, st)
  const postObs = async (body) => {
    const chunks = [Buffer.from(JSON.stringify(body))]
    const req = { method: 'POST', url: '/kybernos-usage/observe', headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080', 'content-type': 'application/json' }, socket: { localPort: 3080 }, [Symbol.asyncIterator]: async function * () { for (const c of chunks) yield c } }
    let status = 0; let out = ''
    const res = { writeHead: (s) => { status = s }, end: (b) => { out = b } }
    await r2['/kybernos-usage/observe'](req, res)
    return { status, json: JSON.parse(out) }
  }
  await postObs({ sessionId: 's1', provider: 'deepseek', model: 'pro', title: 'Note', workspaceId: 'forged', projectId: 'forged', usage: U(100, 10, 1000) })
  await postObs({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(160, 25, 1900) })
  ok('store attribution: registry id is used, POST workspaceId ignored', d2.value.days['2026-10-12'].projects['proj-A'].models['deepseek/pro'].u === 60 && !JSON.stringify(d2.value).includes('forged'))
  ok('store attribution: only the workspace id is stored, never its path or title', !JSON.stringify(d2.value).includes('/secret/a') && !JSON.stringify(d2.value).includes('"title":"A"'))
  spaces = [{ id: 'proj-A', sessionIds: [] }, { id: 'proj-B', sessionIds: ['s1'] }]
  await postObs({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(200, 30, 2100) })
  ok('store attribution: interval spanning a chat move is omitted from both projects', d2.value.days['2026-10-12'].projects['proj-A'].models['deepseek/pro'].u === 60 && d2.value.days['2026-10-12'].projects['proj-B'] === undefined && d2.value.days['2026-10-12'].models['deepseek/pro'].u === 100)
  await postObs({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(230, 35, 2400) })
  ok('store attribution: later deltas follow the new owner', d2.value.days['2026-10-12'].projects['proj-B'].models['deepseek/pro'].u === 30)
  spaces = [{ id: 'proj-A', sessionIds: ['s1'] }, { id: 'proj-B', sessionIds: ['s1'] }]
  await postObs({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(250, 37, 2500) })
  ok('store attribution: ambiguous session is not attributed', d2.value.days['2026-10-12'].projects['proj-B'].models['deepseek/pro'].u === 30 && d2.value.days['2026-10-12'].models['deepseek/pro'].u === 150)
  const again = createStore({ read: () => d2.value, write: (l) => { d2.value = l }, now: () => new Date(2026, 9, 12, 9, 40), resolveProject })
  spaces = [{ id: 'proj-B', sessionIds: ['s1'] }]
  again.observe({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(260, 38, 2600) })
  ok('store attribution: after reload the interval spanning ambiguity is still omitted', again.summary(7).models['deepseek/pro'].u === 160 && d2.value.days['2026-10-12'].projects['proj-B'].models['deepseek/pro'].u === 30)
  again.observe({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(280, 40, 2600) })
  ok('store attribution: reload keeps counters and resumes exact attribution', again.summary(7).models['deepseek/pro'].u === 180 && d2.value.days['2026-10-12'].projects['proj-B'].models['deepseek/pro'].u === 50)
}
{ // apply wires the resolver through ctx.get('workspaceRegistry').list() on every observation
  const savedHome = process.env.DSH_HOME
  const dir = mkdtempSync(join(tmpdir(), 'kb-usage-'))
  const appRoutes = {}
  let spaces = [{ id: 'proj-A', title: 'A', path: '/secret/a', sessionIds: ['s1'] }]
  const ctx = {
    get: (name) => {
      if (name === 'workspaceRegistry') return { list: () => spaces }
      if (name === 'webServer') return { register: (r) => { appRoutes[r.path] = r.handler; return () => {} } }
      return undefined
    },
    effect: () => {},
  }
  try {
    process.env.DSH_HOME = dir
    apply(ctx)
    const observe = async (body) => {
      const chunks = [Buffer.from(JSON.stringify(body))]
      const req = { method: 'POST', url: '/kybernos-usage/observe', headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080', 'content-type': 'application/json' }, socket: { localPort: 3080 }, [Symbol.asyncIterator]: async function * () { for (const c of chunks) yield c } }
      let status = 0; let out = ''
      const res = { writeHead: (s) => { status = s }, end: (b) => { out = b } }
      await appRoutes['/kybernos-usage/observe'](req, res)
      return { status, json: JSON.parse(out) }
    }
    const today = dayKey(new Date())
    await observe({ sessionId: 's1', provider: 'deepseek', model: 'pro', workspaceId: 'forged', usage: U(10, 1, 0) })
    await observe({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(25, 3, 0) })
    const saved = JSON.parse(readFileSync(join(dir, 'kybernos', 'usage', 'ledger.json'), 'utf8'))
    ok('apply wiring: dynamic workspaceRegistry resolver attributes the observed delta', saved.days[today].projects['proj-A'].models['deepseek/pro'].u === 15 && !JSON.stringify(saved).includes('forged'))
    spaces = [{ id: 'proj-A', sessionIds: [] }, { id: 'proj-B', sessionIds: ['s1'] }]
    await observe({ sessionId: 's1', provider: 'deepseek', model: 'pro', usage: U(35, 4, 0) })
    const afterMove = JSON.parse(readFileSync(join(dir, 'kybernos', 'usage', 'ledger.json'), 'utf8'))
    ok('apply wiring: ctx.get is called again and the moved interval is omitted', afterMove.days[today].projects['proj-B'] === undefined && afterMove.days[today].models['deepseek/pro'].u === 25)
  } finally {
    if (savedHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = savedHome
    rmSync(dir, { recursive: true, force: true })
  }
}
process.exit(fail ? 1 : 0)

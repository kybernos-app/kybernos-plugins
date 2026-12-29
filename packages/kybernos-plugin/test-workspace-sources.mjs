// Offline integration: bind one catalogue to two independent workspaces. No real network, sessions or devices.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createWorkspaceSources } from './workspace-sources.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-workspace-sources-'))
try {
  const put = (path, data) => { mkdirSync(dirname(join(home, path)), { recursive: true }); writeFileSync(join(home, path), JSON.stringify(data)) }
  const token = 'f'.repeat(48)
  const feeds = [
    { kind: 'web-stream', name: 'Weather', url: 'https://weather.example/feed' },
    { kind: 'webhook', name: 'Orders', secret: token },
    { kind: 'audio-stream', name: 'Radio', url: 'https://radio.example/live' },
    { kind: 'mqtt', name: 'Temperature', brokerUrl: 'mqtts://room.example', topic: 'room/temp' }
  ].map((item, i) => ({ ...item, id: 'src_' + i, updatedAt: 'v1' }))
  const catalog = () => ({ list: () => feeds, get: id => feeds.find(x => x.id === id) })
  const table = { a: { title: 'Shop', path: '/work/shop', sessionIds: ['one', 'either'] }, b: { title: 'Care', path: '/work/care', sessionIds: ['two', 'either'] } }
  put('storages/workspace.json', { tables: { workspaces: table } })
  put('.kyber-workspaces.json', { a: { connectors: ['gmail'] } })
  put('kybernos/openapi-connectors.json', { items: { public: { key: token, operations: [{ method: 'GET', write: false }] }, writeonly: { operations: [{ method: 'POST' }] } } })
  put('kybernos/connecteurs.json', [{ nom: 'demo', secret: token }])
  let count = 0; let delayed = false
  const ws = createWorkspaceSources({ home, catalog, read: async (target, { signal }) => {
    count++
    if (delayed) await new Promise(resolve => signal.addEventListener('abort', resolve))
    return { ok: true, text: target.kind + ':' + (target.topic || '') + 'x'.repeat(16000) }
  } })
  const run = (sid, id) => ws.tool.execute({ id, workspaceId: 'a', url: 'https://wrong.example' }, { agent: { session: { id: sid } } })
  const change = (params, workspaceId = 'a') => ws.update({ workspaceId, rev: ws.get(workspaceId).rev, ...params })
  const add = (ref, name, wid = 'a') => {
    const revision = ws.get(wid).choices.find(c => c.ref === ref).revision
    const result = change({ action: 'add', ref, name, revision, enabled: true }, wid)
    assert.ok(result.ok); const row = result.rows.at(-1); assert.equal(row.enabled, false); return row
  }
  const edit = (row, enabled, wid = 'a') => change({ action: 'edit', id: row.id, name: row.name, enabled }, wid)
  assert.equal(ws.get('__proto__').ok, false); assert.equal(ws.get('unknown').ok, false)
  assert.equal((await run('none')).ok, false); assert.equal((await run('either')).ok, false)
  const snapshot = ws.get('a'); assert.equal(snapshot.choices.length, 7)
  assert.ok(!JSON.stringify(snapshot).includes(token)); assert.ok(!JSON.stringify(snapshot).includes('://'))
  assert.equal(change({ action: 'add', ref: 'api:writeonly', name: 'no', revision: '' }).ok, false)
  const row = add('web-stream:src_0', 'Weather')
  assert.equal(change({ action: 'remove', rev: 0, id: row.id }).error, 'changed')
  assert.equal((await run('one', row.id)).ok, false); assert.equal(count, 0)
  assert.ok(edit(row, true).ok); assert.equal((await run('one')).sources.length, 1)
  assert.equal((await run('two', row.id)).ok, false); assert.equal(count, 0)
  const data = await run('one', row.id); assert.equal(data.truncated, true); assert.equal(data.untrustedData.length, 12000); assert.equal(count, 1)
  delayed = true; const pending = run('one', row.id); assert.equal((await run('one', row.id)).error, 'busy'); assert.ok(edit(row, false).ok)
  assert.equal((await pending).ok, false); delayed = false
  assert.ok(edit(row, true).ok); feeds[0].updatedAt = 'v2'
  assert.equal((await run('one', row.id)).ok, false); assert.equal(edit(row, true).ok, false)
  assert.ok(change({ action: 'remove', id: row.id }).ok); assert.equal(feeds.length, 4)
  for (const [ref, prefix] of [['mqtt:src_3', 'mqtt:room/temp'], ['audio-stream:src_2', 'audio:']]) {
    const source = add(ref, ref); assert.ok(edit(source, true).ok); assert.ok((await run('one', source.id)).untrustedData.startsWith(prefix))
  }
  const mcp = add('mcp:demo', 'Docs'); edit(mcp, true); assert.equal((await run('one', mcp.id)).connection, 'demo')
  const hook = add('webhook:src_1', 'Incoming'); const second = add('webhook:src_1', 'Others', 'b')
  const send = (payload, headers = {}, method = 'POST') => ws.receive({ method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...headers } }, async () => Buffer.from(payload))
  assert.equal(await send('{}'), 409); edit(hook, true)
  assert.equal(await send('{}', { authorization: '' }), 401); assert.equal(await send('{}', { origin: 'https://example.org' }), 403)
  assert.equal(await send('{}', { cookie: 'ignored' }), 403); assert.equal(await send('bad JSON'), 400)
  assert.equal(await send('0'.repeat(16385)), 413); assert.equal(await send('{}', { 'content-type': 'text/html' }), 415)
  assert.equal(await send('{"count":1}'), 202); edit(second, true, 'b'); assert.equal((await run('two', second.id)).error, 'no-event')
  assert.equal(await send('{"count":2}'), 202); assert.equal((await run('one', hook.id)).untrustedData, '{"count":2}')
  edit(hook, false); edit(hook, true); assert.equal((await run('one', hook.id)).error, 'no-event'); assert.equal((await run('two', second.id)).untrustedData, '{"count":2}')
  // the page « Apps »: what a source last gave, the workspaces that use it by name, and one read on demand; never a secret
  const seen = ws.overview(); assert.equal(seen.items.src_1.text, '{"count":2}'); assert.ok(seen.used['webhook:src_1'].length === 2 && seen.used['app:gmail'].length === 1)
  assert.ok(!JSON.stringify(seen).includes(token)); assert.equal((await ws.check('src_1')).text, '{"count":2}')
  const before = count; assert.ok((await ws.check('src_3')).text.startsWith('mqtt:room/temp')); assert.equal(count, before + 1); assert.equal(ws.overview().items.src_3.text.length, 2000)
  for (const id of ['src_99', '__proto__', '', null]) assert.equal((await ws.check(id)).ok, false)
  const file = join(home, 'kybernos', 'workspace-sources.json')
  assert.equal(statSync(file).mode & 0o777, 0o600); assert.ok(!readFileSync(file, 'utf8').includes(token))
  writeFileSync(file, '{'); assert.equal(ws.get('a').ok, false); assert.equal(ws.update({ workspaceId: 'a', rev: 0 }).ok, false); assert.equal(readFileSync(file, 'utf8'), '{')
  console.log('Workspace sources: scope, 7 kinds, stale edits, pause, abort, data caps, webhook auth & isolation, secret-free storage passed')
} finally {
  if (dirname(home) === tmpdir() && home.startsWith(join(tmpdir(), 'kb-workspace-sources-'))) rmSync(home, { recursive: true, force: true })
}

// ── normalized membership: valid v2/v3 records work; pending, invalid and ambiguous ones are denied ──
{
  const root = mkdtempSync(join(tmpdir(), 'kb-workspace-sources-membership-'))
  try {
    const putFile = (rel, data) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data)) }
    const token = 'e'.repeat(48)
    const feeds = [
      { kind: 'web-stream', id: 'src_web', name: 'Web', url: 'https://web.example/feed', updatedAt: 'v1' },
      { kind: 'webhook', id: 'src_hook', name: 'Hook', secret: token, updatedAt: 'v1' }
    ]
    const catalog = () => ({ list: () => feeds, get: id => feeds.find(x => x.id === id) })
    const doc = () => ({
      global: { pendingMutation: { operation: 'delete', workspaceId: 'pendw' } },
      tables: {
        workspaces: {
          v2w: { title: 'V2', path: '/work/v2', sessionIds: ['s-v2', 's-amb', 's-amb-invalid'] },
          v3w: { title: 'V3', defaultEnvironmentId: 'env-v3', sessionIds: ['s-v3', 's-amb'] },
          pendw: { title: 'Pending', path: '/work/pend', sessionIds: ['s-pend'] },
          badpath: { title: 'Bad path', path: 'relative', sessionIds: ['s-bad', 's-amb-invalid'] },
          missingenv: { title: 'Missing env', defaultEnvironmentId: 'env-missing', sessionIds: ['s-missing'] }
        },
        environments: { 'env-v3': { resources: [{ kind: 'dir', path: '/work/v3' }] } }
      }
    })
    putFile('storages/workspace.json', doc())
    putFile('.kyber-workspaces.json', { v2w: { connectors: ['gmail'] }, v3w: { connectors: ['gmail'] }, pendw: { connectors: ['gmail'] }, badpath: { connectors: ['gmail'] }, missingenv: { connectors: ['gmail'] } })
    const reads = []
    const ws = createWorkspaceSources({ home: root, catalog, read: async () => { reads.push(1); return { ok: true, text: 'data' } } })
    assert.equal(ws.scope('s-v2'), 'v2w')
    assert.equal(ws.scope('s-v3'), 'v3w')
    assert.equal(ws.get('v2w').ok, true)
    assert.equal(ws.get('v3w').ok, true)
    const addSource = (wid, ref, name) => {
      const revision = ws.get(wid).choices.find(c => c.ref === ref).revision
      let r = ws.update({ workspaceId: wid, rev: ws.get(wid).rev, action: 'add', ref, name, revision })
      assert.equal(r.ok, true); const row = r.rows.at(-1)
      r = ws.update({ workspaceId: wid, rev: ws.get(wid).rev, action: 'edit', id: row.id, name: row.name, enabled: true })
      assert.equal(r.ok, true)
      return row
    }
    const web = addSource('v3w', 'web-stream:src_web', 'Web')
    const listed = await ws.tool.execute({}, { agent: { session: { id: 's-v3' } } })
    assert.deepEqual(listed.sources.map(s => s.id), [web.id])
    assert.equal((await ws.tool.execute({ id: web.id }, { agent: { session: { id: 's-v3' } } })).untrustedData, 'data')
    const readsBeforeDenied = reads.length
    for (const sid of ['s-pend', 's-bad', 's-missing', 's-amb', 's-amb-invalid', 'unknown', '']) {
      assert.equal(ws.scope(sid), null, 'scope denied for ' + sid)
      assert.equal((await ws.tool.execute({}, { agent: { session: { id: sid } } })).error, 'no-workspace', 'tool denied for ' + sid)
    }
    for (const wid of ['pendw', 'badpath', 'missingenv']) {
      assert.equal(ws.get(wid).error, 'unknown-workspace', 'get denied for ' + wid)
      assert.equal(ws.update({ workspaceId: wid, rev: 0 }).ok, false, 'update denied for ' + wid)
    }
    assert.deepEqual(ws.overview().used['app:gmail'], ['V2', 'V3'], 'overview lists only valid workspaces')
    assert.equal(reads.length, readsBeforeDenied, 'a denied scope never reads a source')
    putFile('storages/workspace.json', { unit: { name: 'workspace', version: 4 }, tables: doc().tables })
    assert.equal(ws.scope('s-v2'), null); assert.equal(ws.get('v2w').ok, false)
    putFile('storages/workspace.json', { global: { workspaceIds: ['v2w'] }, tables: doc().tables })
    assert.equal(ws.scope('s-v2'), null); assert.equal(ws.scope('s-v3'), null)
    putFile('storages/workspace.json', doc())
    putFile('kybernos/workspace-sources.json', { v: 1, items: { pendw: { rev: 1, rows: [{ id: 'hookpend', ref: 'webhook:src_hook', name: 'Incoming', revision: 'v1', enabled: true }] } } })
    const send = (payload) => ws.receive({ method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' } }, async () => Buffer.from(payload))
    assert.equal(await send('{}'), 409, 'a pending workspace receives no webhook event')
    const valid = doc(); delete valid.global.pendingMutation
    putFile('storages/workspace.json', valid)
    assert.equal(await send('{"a":1}'), 202, 'the same workspace once valid receives the event')
    assert.equal((await ws.sample('pendw', 'hookpend')).untrustedData, '{"a":1}')
    console.log('Workspace sources membership: v2/v3 valid, pending/invalid/ambiguous denied, overview and webhook scoped passed')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

// When a cloud computer is awake and what it may reach (computer-settings.mjs), with a fake server.   node packages/kybernos-cloud/test-computer-settings.mjs
import assert from 'node:assert/strict'
import { cleanHosts, createComputerSettings } from './computer-settings.mjs'

const ID = '3f0c2a52-8d2f-4a35-9c11-0a5e6f6a7b01'
let row; let answer; let calls; let connected; let changed
const reset = () => { row = { id: ID, name: 'Home', mode: 'sleep', network: { mode: 'closed', allow: [] }, secret: 'x' }; answer = null; calls = []; connected = true; changed = 0 }
const s = createComputerSettings({
  readState: () => ({ token: 'tok' }), isConnected: () => connected, changed: () => { changed += 1 },
  apiCall: async (path, o) => {
    calls.push([o.method, path, o.body])
    if (o.method === 'PATCH') { if (answer !== null) return answer; Object.assign(row, o.body); return { status: 200, body: { computer: row } } }
    return path === '/v1/workspaces' ? { status: 200, body: { workspaces: [{ id: 'team', personal: false }, { id: 'mine', personal: true }] } } : { status: 200, body: { computers: [row] } }
  },
})
assert.deepEqual(cleanHosts(['https://GitHub.com/north', 'github.com', 'registry.npmjs.org']), ['github.com', 'registry.npmjs.org'])
for (const bad of ['localhost', '10.0.0.1', '*.example.com', 'a b.com', '']) assert.equal(cleanHosts([bad]), null, bad)
assert.equal(cleanHosts(Array.from({ length: 21 }, (_, i) => 'h' + i + '.example.com')), null)
reset()
assert.deepEqual(await s.get(ID), { ok: true, computer: { id: ID, name: 'Home', mode: 'sleep', network: { mode: 'closed', allow: [] } } })
assert.equal((await s.get('x')).error, 'invalid_request')
assert.equal((await s.get(ID.replace('3f', '4f'))).error, 'not_found')
reset()
assert.deepEqual((await s.set({ id: ID, mode: 'always' })).computer.mode, 'always')
assert.deepEqual(calls.at(-1), ['PATCH', '/v1/workspaces/mine/computers/' + ID, { mode: 'always' }], 'only what was changed is sent, in the personal space')
assert.equal(changed, 1)
assert.deepEqual((await s.set({ id: ID, network: { mode: 'list', allow: ['github.com'] } })).computer.network, { mode: 'list', allow: ['github.com'] })
assert.deepEqual((await s.set({ id: ID, network: { mode: 'public', allow: ['github.com'] } })).computer.network, { mode: 'public', allow: [] })
reset()
for (const bad of [{}, { mode: 'x' }, { network: { mode: 'x' } }]) assert.equal((await s.set({ id: ID, ...bad })).error, 'invalid_request')
assert.equal((await s.set({ id: ID, network: { mode: 'list', allow: ['localhost'] } })).error, 'invalid_network_allow')
assert.deepEqual(calls, [], 'nothing is asked of the server for a bad request')
answer = { status: 409, body: { error: 'always_on_limit' } }
assert.equal((await s.set({ id: ID, mode: 'always' })).error, 'always_on_limit')
answer = { status: 500, body: { error: 'words of the server' } }
assert.equal((await s.set({ id: ID, mode: 'always' })).error, 'refused')
assert.equal(changed, 0)
connected = false
assert.equal((await s.get(ID)).error, 'not_connected')
console.log('computer-settings: all checks OK')

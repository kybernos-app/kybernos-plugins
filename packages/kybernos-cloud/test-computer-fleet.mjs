import assert from 'node:assert/strict'
import { createFleetReader } from './computer-fleet.mjs'

let now = Date.UTC(2026, 11, 28)
let state = { space: 'team', token: 'test' }
const load = { level: 'ok', pressure: 12, cpu_per_core: 0.36, mem_total_mb: 1000, mem_avail_mb: 580, running: 0, waiting: 1, allowed: 3 }
const machine = { id: 'one', name: 'Home', state: 'running', heartbeat_at: new Date(now).toISOString(), load, origin_host: 'private' }
Object.assign(machine, { region: 'par', shape: '1x2g', disk_gb: 10, installed_apps: 0, access: 'some', access_members: ['private'],
  network: { mode: 'list', allow: ['private'] }, backup_at: new Date(now).toISOString(), repair: 'team', reported_version: '<private>' })
const computers = [machine, ...Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, name: `Cloud ${i}`, state: 'suspended' })), machine, null, { id: 'bad id' }, { id: '..' }]
let answer = () => ({ status: 200, body: { computers } })
const calls = []
const read = createFleetReader({
  clock: () => now, readState: () => state, activeSpace: s => s.space, isConnected: Boolean, server: () => 'test',
  apiCall: (path, options) => { calls.push([path, options.method]); return answer() },
})
const page = (q = '') => read({ url: '/kybernos-cloud/fleet?' + q })
const first = async () => (await page()).computers[0]
const result = await page('workspace_id=other')
assert.deepEqual(calls, [['/v1/workspaces/team/computers', 'GET']])
assert.equal(result.total, 21)
assert.equal(result.computers.length, 20)
assert.equal((await page('page=2')).computers.length, 1)
const filtered = await page('q=CLOUD%2019')
assert.equal(filtered.total, 1)
assert.deepEqual(filtered.summary, { total: 21, awake: 1, asleep: 20, reporting: 1, high: 0, repairing: 1 })
assert.deepEqual(result.summary, filtered.summary)
const { info } = result.computers[0]
assert.equal(info.apps, 0)
assert.equal(info.backup, now)
assert.equal(info.network, 'list')
assert.equal(info.runSeconds, null)
assert.equal(info.version, null)
assert.equal(info.repair, 'team')
assert.equal(JSON.stringify(result).includes('private'), false)
assert.deepEqual(result.computers[0].stats, { at: now, level: 'ok', pressure: 12, cpuPerCore: 0.36, memoryUsedPct: 42, running: 0, waiting: 1, allowed: 3 })
assert.equal((await first()).history.length, 1)
for (let i = 0; i < 32; i++) {
  now += 10000
  machine.heartbeat_at = new Date(now).toISOString()
  await page(i % 2 ? 'q=missing' : 'page=2')
}
assert.equal((await first()).history.length, 30)
state = { ...state, space: 'other' }
assert.equal((await first()).history.length, 1)
machine.load = { level: 'ok', pressure: 1 }
assert.equal((await first()).stats.running, null)
assert.equal((await first()).stats.cpuPerCore, null)
assert.equal((await first()).stats.memoryUsedPct, null)
machine.state = 'suspended'
assert.equal((await first()).stats, null)
assert.deepEqual((await first()).history, [])
machine.state = 'running'
now += 151000
assert.equal((await first()).stats, null)
answer = () => ({ status: 403, body: { error: 'private' } })
assert.equal((await page()).error, 'unavailable')
answer = () => { state = null; return { status: 200, body: { computers } } }
assert.equal((await page()).error, 'unavailable')
const before = calls.length
assert.equal((await page()).connected, false)
assert.equal(calls.length, before)
console.log('Fleet: pagination, stats, history, missing data, workspace isolation and refusals passed')

// Machine limits of an AI agent (agent-machines.mjs): size, GPU and the runtime refusal of machine tools, with no network, no provisioning and no charge.
//   node packages/kybernos-cloud/test-agent-machines.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createAgentMachines, parseMachinePolicy } from './agent-machines.mjs'

const tmp = mkdtempSync(join(tmpdir(), 'kb-agent-machines-'))
test.after(() => rmSync(tmp, { recursive: true, force: true }))

const homeWith = (name, { agents = {}, servers = [], chosen = {}, rawRemote = null } = {}) => {
  const home = join(tmp, name)
  mkdirSync(home, { recursive: true })
  for (const [id, yaml] of Object.entries(agents)) {
    mkdirSync(join(home, 'kybers', id), { recursive: true })
    writeFileSync(join(home, 'kybers', id, 'kyber.yml'), yaml)
  }
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  writeFileSync(join(home, 'kybernos', 'remote-computers.json'), rawRemote !== null ? rawRemote : JSON.stringify({ version: 2, chosenBySession: chosen, servers }))
  return home
}

const policyYaml = (id, size, gpu) => 'id: ' + id + '\nmission: Test.\nmachine:\n  size: ' + size + '\n  gpu: ' + gpu + '\nroles:\n  - id: lead\n'
const gateOf = (home, { agents = ['shop'], chat = 'chat-1', cloud = null } = {}) => {
  let nextCalls = 0
  const made = createAgentMachines({
    home: () => home,
    agentsOf: () => agents,
    chatOf: () => chat,
    cloudComputerOf: () => cloud,
  })
  return { ...made, call: (name, extra = {}) => made.gate({ name, agent: { id: 's1' }, ...extra }, () => { nextCalls += 1; return 'next' }), calls: () => nextCalls }
}

test('an agent without a machine block is unrestricted, and the policy reader keeps its defaults', () => {
  const home = homeWith('default', { agents: { shop: 'id: shop\nmission: Test.\nroles:\n  - id: lead\n' }, servers: [{ id: 'r1', type: 'e2b-own', cpu: 2, memoryGb: 4, gpu: 0 }], chosen: { 'chat-1': 'r1' } })
  const g = gateOf(home)
  assert.deepEqual(g.policyOf('shop'), { size: 'any', gpu: 'any', invalid: false, missing: false })
  assert.equal(g.call('computer_exec'), 'next')
  assert.equal(g.call('gpu_generate_image'), 'next')
  assert.equal(g.call('cloud_computer_task'), 'next')
  assert.deepEqual(g.policyOf('missing'), { size: 'any', gpu: 'any', invalid: false, missing: true })
  assert.equal(g.call('computer_exec', { agent: { id: 's2' } }), 'next', 'no agent: as before')
})

test('GPU never refuses GPU tools and GPU machines, leaves reads and no-GPU machines alone', () => {
  const home = homeWith('nogpu', { agents: { shop: policyYaml('shop', 'any', 'no'), other: 'id: other\nroles:\n  - id: lead\n' }, servers: [{ id: 'nogpu', type: 'e2b-own', cpu: 2, memoryGb: 4, gpu: 0 }, { id: 'card', type: 'opensandbox', cpu: 2, memoryGb: 4, gpu: 1 }], chosen: { 'chat-1': 'card' } })
  const card = gateOf(home)
  const denied = card.call('gpu_generate_image')
  assert.equal(denied.kind, 'deny')
  assert.match(denied.reason, /may not use graphics cards/)
  assert.equal(card.call('gpu_status'), 'next', 'a reading is not a use')
  assert.equal(card.call('computer_exec').kind, 'deny', 'a GPU server is refused for a non-GPU-only policy')
  assert.equal(card.call('computer_stop'), 'next', 'stopping stays possible after a limit is lowered')
  const noCard = gateOf(home, { chat: 'chat-2' })
  writeFileSync(join(home, 'kybernos', 'remote-computers.json'), JSON.stringify({ chosenBySession: { 'chat-1': 'card', 'chat-2': 'nogpu' }, servers: [{ id: 'nogpu', type: 'e2b-own', cpu: 2, memoryGb: 4, gpu: 0 }, { id: 'card', type: 'opensandbox', cpu: 2, memoryGb: 4, gpu: 1 }] }))
  assert.equal(noCard.call('computer_exec', { chat: 'chat-2' }), 'next')
})

test('a size cap allows a small enough remote computer and refuses a bigger or undeclared one', () => {
  const servers = [{ id: 'small', type: 'e2b-own', cpu: 1, memoryGb: 2, gpu: 0 }, { id: 'big', type: 'opensandbox', cpu: 4, memoryGb: 8, gpu: 0 }, { id: 'unknown', type: 'e2b', cpu: 0, memoryGb: 0, gpu: 0 }]
  const chosen = { 'chat-small': 'small', 'chat-big': 'big', 'chat-unknown': 'unknown' }
  const home = homeWith('size', { agents: { shop: policyYaml('shop', 'small', 'any') }, servers, chosen })
  const g = gateOf(home, { chat: 'chat-small' })
  assert.equal(g.call('computer_exec'), 'next')
  assert.equal(g.call('computer_write'), 'next')
  const big = gateOf(home, { chat: 'chat-big' })
  const r = big.call('computer_exec')
  assert.equal(r.kind, 'deny')
  assert.match(r.reason, /bigger than small/)
  assert.equal(big.call('computer_stop'), 'next')
  assert.equal(big.call('bash'), 'next', 'other tools keep working')
  const unknown = gateOf(home, { chat: 'chat-unknown' })
  const u = unknown.call('computer_exec')
  assert.equal(u.kind, 'deny')
  assert.match(u.reason, /declare its CPU and memory/)
})

test('a cloud computer task is checked against the size already known, never fetched, and unknown size is refused under a cap', () => {
  const home = homeWith('cloud', { agents: { shop: policyYaml('shop', 'small', 'any') } })
  assert.equal(gateOf(home, { cloud: { memoryMb: 2048 } }).call('cloud_computer_task', { arguments: { mission: 'x' } }), 'next')
  const tooBig = gateOf(home, { cloud: { memoryMb: 8192 } }).call('cloud_computer_task')
  assert.equal(tooBig.kind, 'deny')
  assert.match(tooBig.reason, /bigger than small/)
  const unknown = gateOf(home, { cloud: null }).call('cloud_computer_task')
  assert.equal(unknown.kind, 'deny')
  assert.match(unknown.reason, /no size is known/)
  const anySize = homeWith('cloud-any', { agents: { shop: policyYaml('shop', 'any', 'any') } })
  assert.equal(gateOf(anySize, { cloud: null }).call('cloud_computer_task'), 'next')
})

test('the strictest of several agents wins, an invalid block fails closed for machines only, and a broken remote file never throws', () => {
  const strict = homeWith('strict', { agents: { a: policyYaml('a', 'any', 'any'), b: policyYaml('b', 'any', 'no') } })
  assert.equal(gateOf(strict, { agents: ['a', 'b'] }).call('gpu_chat').kind, 'deny')
  const invalid = homeWith('invalid', { agents: { a: 'id: a\nmachine:\n  size: huge\n  gpu: any\n' } })
  const g = gateOf(invalid, { agents: ['a'] })
  assert.equal(g.call('computer_exec').kind, 'deny')
  assert.equal(g.call('bash'), 'next')
  const broken = homeWith('broken', { agents: { a: policyYaml('a', 'small', 'any') }, rawRemote: '{ not json' })
  assert.equal(gateOf(broken, { agents: ['a'] }).call('computer_exec').kind, 'deny', 'unreadable server under a cap')
  assert.equal(parseMachinePolicy('machine:\n  gpu: yes\n').invalid, true)
})

test('a workspace team follows the host resolution, never a path supplied by a tool', () => {
  const home = homeWith('workspace')
  const file = join(home, 'workspace-team.yml')
  writeFileSync(file, policyYaml('shop', 'small', 'no'))
  const g = createAgentMachines({ home, agentsOf: () => ['shop'], teamFile: id => id === 'shop' ? file : null })
  assert.equal(g.check({ agent: { id: 's1' }, name: 'gpu_chat', arguments: { file: 'another' } }).kind, 'deny')
})

test('a direct team mission cannot skip limits; a refusal reports the team only', () => {
  const home = homeWith('mission', { agents: { shop: policyYaml('shop', 'small', 'no') } })
  const stops = []
  const g = createAgentMachines({ home, agentsOf: () => [], onStop: (...a) => stops.push(a) })
  const r = g.gate({ agent: { id: 's1' }, name: 'cloud_computer_task', arguments: { team: 'shop', mission: 'private' } }, () => assert.fail('must not execute'))
  assert.equal(r.kind, 'deny')
  assert.deepEqual(stops, [['shop']])
  assert.equal(gateOf(home, { cloud: { memoryMb: 1024, gpu: 1 } }).call('cloud_computer_task').kind, 'deny')
  assert.equal(gateOf(home, { cloud: { memoryMb: 1024, gpu: 0 } }).call('cloud_computer_task'), 'next')
})

test('a GPU model call is refused for an agent whose GPU limit is Never, and allowed otherwise', () => {
  const strict = homeWith('model-gpu', { agents: { a: policyYaml('a', 'any', 'no'), b: policyYaml('b', 'any', 'any') } })
  assert.match(gateOf(strict, { agents: ['a'] }).modelRefusal('s1'), /may not use graphics cards/)
  assert.equal(gateOf(strict, { agents: ['b'] }).modelRefusal('s1'), null)
  assert.match(gateOf(strict, { agents: ['a', 'b'] }).modelRefusal('s1'), /may not use graphics cards/)
  assert.equal(gateOf(strict, { agents: [] }).modelRefusal('s1'), null)
})

test('the gate reads local files only and is wired after the existing limits', () => {
  const source = readFileSync(new URL('./agent-machines.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /\bfetch\s*\(|apiCall\s*\(|openJob\s*\(|create\s*\(/)
  const host = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(host, /import \{ createAgentMachines \} from '\.\/agent-machines\.mjs'/)
  assert.match(host, /const limited = mountAgentLimits\(ctx\)[\s\S]*?const machines = createAgentMachines\(\{[\s\S]*?ctx\.on\('tools\/pre-execute', \(exec, next\) => approvals\(exec, \(\) => limited\(exec, \(\) => machines\.gate\(exec, \(\) => ruled\(exec, \(\) => gate\(exec, next\)\)\)\)\)\)/)
  assert.match(host, /sel\.provider === GPU_ROUTE[\s\S]*?const refused = machines\.modelRefusal\(id\)[\s\S]*?throw new Error\(refused\)/)
})

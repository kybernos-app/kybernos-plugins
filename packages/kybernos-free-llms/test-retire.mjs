#!/usr/bin/env node
// The old OpenCode free route is retired once (owner's call 2026-12-07): only when the person had wired it, never twice.
//
//   node packages/kybernos-free-llms/test-retire.mjs
import assert from 'node:assert/strict'
import { retireDecision, retiredState, OLD_ROUTE } from './retire.mjs'

assert.equal(OLD_ROUTE, 'opencode-free')
assert.equal(retireDecision(null), 'nothing', 'no marker: nothing to do')
assert.equal(retireDecision({ wired: false }), 'nothing', 'never wired: nothing to do')
assert.equal(retireDecision({ wired: true }), 'retire', 'wired: retire it')
const done = retiredState({ wired: true, acknowledged: true }, new Date('2026-12-07T20:00:00Z'))
assert.equal(done.wired, false)
assert.equal(typeof done.retiredAt, 'string')
assert.equal(retireDecision(done), 'nothing', 'retired once: never again')
console.log('test-retire: OK')

// The host half, against a temporary DSH home and a recording settings service.
{
  const { mkdtempSync, writeFileSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const home = mkdtempSync(join(tmpdir(), 'kfl-retire-'))
  process.env.DSH_HOME = home
  const { apply, retireOnce } = await import('./index.js')
  const ops = []
  apply({ inject: (_n, f) => f({ settings: { mutate: async (ns, list) => { ops.push({ ns, list }) } } }), effect: () => {} })
  assert.equal(await retireOnce(), 'nothing', 'no marker: the settings are not touched')
  assert.equal(ops.length, 0)
  const { mkdirSync } = await import('node:fs')
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  writeFileSync(join(home, 'kybernos', 'free-llms.json'), JSON.stringify({ wired: true, acknowledged: true }))
  assert.equal(await retireOnce(), 'retired')
  assert.deepEqual(ops, [{ ns: 'llm-pi-ai', list: [{ op: 'unset', path: ['providers', 'opencode-free'] }] }])
  assert.equal(JSON.parse(readFileSync(join(home, 'kybernos', 'free-llms.json'), 'utf8')).retired, true)
  assert.equal(await retireOnce(), 'nothing', 'a second boot does nothing')
  assert.equal(ops.length, 1)
  console.log('test-retire host: OK')
}

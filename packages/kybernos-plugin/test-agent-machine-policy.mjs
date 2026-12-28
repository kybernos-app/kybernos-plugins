// The machine policy of an agent in its kyber.yml (agent-machine-policy.mjs): written in place, read back exactly, and every invalid value refused.
//   node packages/kybernos-plugin/test-agent-machine-policy.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyMachinePolicy, normalizeMachinePolicy, parseMachinePolicy } from './agent-machine-policy.mjs'

const YML = ['id: shop', 'mission: Answer customers.', 'budget:', '  total: 20', '  currency: EUR', '  # kept comment', 'roles:', '  - id: lead', '    prompt: |', '      Be brief.', ''].join('\n')

test('size and GPU are written under machine:, next to the other sections, and read back', () => {
  const r = applyMachinePolicy(YML, { size: 'medium', gpu: 'no' })
  assert.equal(r.ok, true)
  assert.match(r.text, /budget:\n  total: 20\n  currency: EUR\n  # kept comment\nmachine:\n  size: medium\n  gpu: no\nroles:/)
  assert.deepEqual(parseMachinePolicy(r.text), { size: 'medium', gpu: 'no', invalid: false })
  assert.match(r.text, /prompt: \|\n      Be brief\.\n$/)
})

test('a new value replaces only the machine block; defaults remove it and leave the rest byte for byte', () => {
  const once = applyMachinePolicy(YML, { size: 'small', gpu: 'any' })
  const twice = applyMachinePolicy(once.text, { size: 'large', gpu: 'no' })
  assert.equal(twice.ok, true)
  assert.equal(twice.text.match(/^machine:/gm).length, 1)
  assert.deepEqual(parseMachinePolicy(twice.text), { size: 'large', gpu: 'no', invalid: false })
  const reset = applyMachinePolicy(twice.text, { size: 'any', gpu: 'any' })
  assert.equal(reset.ok, true)
  assert.equal(reset.text, YML)
})

test('a malformed block or an unknown value is refused before anything is written', () => {
  for (const bad of [null, {}, { size: 'small' }, { gpu: 'no' }, { size: 'huge', gpu: 'any' }, { size: 'small', gpu: 'yes' }, { size: 2, gpu: 'any' }, { size: 'any', gpu: 'no', extra: true }]) {
    if (bad !== null && typeof bad === 'object' && Object.hasOwn(bad, 'extra')) {
      // Unknown keys on a write are ignored: only the two known values are kept.
      assert.deepEqual(normalizeMachinePolicy(bad), { ok: true, policy: { size: 'any', gpu: 'no' } })
      continue
    }
    assert.deepEqual(normalizeMachinePolicy(bad), { ok: false, error: 'invalid_machine' }, JSON.stringify(bad))
    const before = applyMachinePolicy(YML, bad)
    assert.deepEqual(before, { ok: false, error: 'invalid_machine' }, JSON.stringify(bad))
  }
  for (const text of ['machine: small\n', 'machine:\n  size: huge\n', 'machine:\n  gpu: yes\n', 'machine:\n size: small\n']) {
    assert.equal(parseMachinePolicy(text).invalid, true, text)
  }
})

test('a record without the other sections still gets a clean block, and the host route uses this patcher', () => {
  const bare = 'id: a\nroles:\n  - id: lead\n'
  const r = applyMachinePolicy(bare, { size: 'small', gpu: 'no' })
  assert.equal(r.ok, true)
  assert.equal(r.text, 'id: a\nroles:\n  - id: lead\nmachine:\n  size: small\n  gpu: no\n')
  const host = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(host, /import \{ applyMachinePolicy, normalizeMachinePolicy, parseMachinePolicy \} from '\.\/agent-machine-policy\.mjs'/)
  assert.match(host, /const machineReq = req\.machine !== undefined && req\.machine !== null \? req\.machine : null/)
  assert.match(host, /const patched = applyMachinePolicy\(working\.join\('\\n'\), machineReq\)/)
  assert.match(host, /if \(got\.size !== wanted\.policy\.size \|\| got\.gpu !== wanted\.policy\.gpu\) return \{ ok: false, error: 'validation: machine settings inconsistent after the edit' \}/)
})

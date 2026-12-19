#!/usr/bin/env node
// The switch of Computer Use in Settings > Tools, on the shapes of a real profile: the second driver inserted, rows switched off further down, ui-cua with its config.
//   node packages/kybernos-plugin/test-computer-use-switch.mjs
import assert from 'node:assert/strict'
import { computerUseState, setComputerUse } from './computer-use-switch.mjs'
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const OLD = `# comment
- insert:
    - id: computer-use
      name: '@deepseek-ai/dsh-computer-use'
    - id: computer-use-cua-native
      name: '@deepseek-ai/dsh-experimental-computer-use-cua-driver-native'

    - id: browser-use
      name: '@deepseek-ai/dsh-browser-use'
- insert:
    - id: computer-use-cua-mcp
      name: '@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp'
- id: computer-use
  disabled: true
- id: cua-provider-registry
  disabled: true
- id: cua-macos
  disabled: true
- id: kybernos-atlas
  disabled: true
- id: ui-cua
  name: "@deepseek-ai/dsh-cua"
  config:
    enabled: false
    blockPreview: true`
assert.deepEqual(computerUseState(''), { on: false, can: true, why: null, old: false })
assert.deepEqual(computerUseState(OLD), { on: false, can: true, why: null, old: true })
ok('off when the file says nothing (the guard’s layer switches it off), and off on the real shape, where the second driver is seen')
const on = setComputerUse(OLD, true)
assert.ok(on.ok && on.changed && computerUseState(on.after).on === true && computerUseState(on.after).old === false)
assert.ok(!/computer-use/.test(on.after) && on.after.includes("- insert:\n\n    - id: browser-use\n") && (on.after.match(/- insert:/g) || []).length === 1)
ok('on: every row of the second driver goes, Browser Use in the same block stays, the emptied block goes')
assert.ok(on.after.includes('- id: kybernos-atlas\n  disabled: true') && on.after.includes('enabled: true\n    blockPreview: true') && (on.after.match(/id: cua-macos/g) || []).length === 1)
ok('on: the engine’s own switch is turned on with its other settings kept, the neighbours are untouched, one entry per row')
assert.equal(setComputerUse(on.after, true).changed, false)
const off = setComputerUse(on.after, false)
assert.ok(off.ok && computerUseState(off.after).on === false && off.after.includes('- id: cua-macos\n  disabled: true\n') && off.after.includes('blockPreview: true'))
assert.equal(setComputerUse(off.after, true).after, on.after)
ok('off, then on again gives the same file')
const custom = '- id: cua-macos\n  config:\n    agentPreset: false\n  disabled: false\n- id: cua-provider-registry\n  disabled: false\n'
assert.equal(computerUseState(custom).on, true)
assert.ok(setComputerUse(custom, false).after.startsWith('- id: cua-macos\n  config:\n    agentPreset: false\n'))
ok('a row that holds more than its switch keeps the rest')
assert.equal(setComputerUse('- id: cua-macos\n  disabled: !!js process.platform\n', true).error, 'expression')
ok('an expression is never touched')
assert.ok(setComputerUse(OLD.replaceAll('\n', '\r\n'), true).after.includes('- id: cua-macos\r\n  disabled: false\r\n'))
ok('a file with Windows line ends keeps them')
const stale = setComputerUse('- insert:\n    - id: computer-use-cua-native\n      name: x\n- id: cua-macos\n  disabled: false\n- id: cua-provider-registry\n  disabled: false\n', true)
assert.ok(stale.changed && !stale.after.includes('cua-native'))
ok('already on beside the second driver: the second driver still goes')
console.log('\n' + pass + ' passed')

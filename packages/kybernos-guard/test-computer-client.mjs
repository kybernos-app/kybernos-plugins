#!/usr/bin/env node
// The banner « Kaby is using your Mac »: what it says, how often it asks, which keys stop. Its drawing is seen in a sandbox (docs/dev/computer-use/prototype.md).
//   node packages/kybernos-guard/test-computer-client.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
let mod = null
const window = { __ModuleLoader__: { load: (m) => { mod = m.factory() } }, __KB_LANG_RESOLVE__: () => 'en' }
vm.runInNewContext(readFileSync(new URL('./client.js', import.meta.url), 'utf8'), { window })
const { detailOf, pauseOf, waitOf, isShortcut, machineOf } = mod.__test
const S = { active: true, on: true, app: 'Notes', steps: 4, maxSteps: 120, usd: 0.123, maxUsd: 2 }
assert.equal(detailOf(S), 'Notes · step 4/120 · $0.12 of $2.00')
assert.equal(detailOf({ ...S, app: null, usd: null }), 'step 4/120 · cost unknown')
window.__KB_LANG_RESOLVE__ = () => 'fr'
assert.equal(detailOf(S), 'Notes · étape 4/120 · $0.12 sur $2.00')
assert.deepEqual([waitOf(S), waitOf({ ...S, active: false }), waitOf({ on: false }), waitOf(null)], [1000, 2000, 15000, 15000])
assert.equal(pauseOf(S), null)
assert.ok(/tu utilises Notes/.test(pauseOf({ paused: 'typing', app: 'Notes' })[0]) && /clavier/.test(pauseOf({ paused: 'front', app: 'Notes' })[1]))
assert.deepEqual([machineOf(S), machineOf({ ...S, cloud: true }), machineOf(null)], ['ton Mac', 'ton ordinateur cloud', 'ton Mac'])
const K = { ctrlKey: true, altKey: true, metaKey: false, code: 'KeyS' }
assert.ok(isShortcut(K) && !isShortcut({ ...K, altKey: false }) && !isShortcut({ ...K, metaKey: true }) && !isShortcut({ ...K, code: 'KeyD' }))
console.log('4 groups passed (text, pause, rhythm, shortcut)')

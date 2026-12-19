import { strict as assert } from 'node:assert'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRecetteGate, recetteEnd } from './recette-gate.mjs'

const dir = mkdtempSync(join(tmpdir(), 'recette-'))
const file = join(dir, 'screen.json')
const T = Date.parse('2026-12-11T10:00:00Z')
const say = (o) => writeFileSync(file, JSON.stringify(o))
let n = 0
const ok = (what, f) => { f(); n += 1; console.log('✓', what) }

ok('no file, no recette', () => assert.equal(recetteEnd(join(dir, 'none.json'), T), 0))
say({ screen: true, recette_until: '2026-12-18T10:00:00Z' })
ok('reads the end while it lasts', () => assert.equal(recetteEnd(file, T), Date.parse('2026-12-18T10:00:00Z')))
ok('over is off', () => assert.equal(recetteEnd(file, Date.parse('2026-12-19T00:00:00Z')), 0))
say({ screen: false, recette_until: '2026-12-18T10:00:00Z' })
ok('the screen not allowed wins', () => assert.equal(recetteEnd(file, T), 0))
say({ screen: true, recette_until: null })
ok('null is off', () => assert.equal(recetteEnd(file, T), 0))
say({ screen: true, recette_until: '2026-12-18T10:00:00Z' })
ok('a screen tool passes, anything else does not', () => {
  const g = createRecetteGate({ file, now: () => T })
  assert.equal(g.allows('mcp__playwright-mcp__browser_click'), true)
  assert.equal(g.allows('mcp__cua-driver-mcp__list_windows'), true)
  assert.equal(g.allows('mcp__cua-driver-mcp__install_extension'), false)
  assert.equal(g.allows('bash'), false)
  assert.equal(g.allows('write_file'), false)
  assert.equal(g.allows('connections_execute'), false)
})
ok('the day count stops it, and a new UTC day starts again', () => {
  let t = T
  const g = createRecetteGate({ file, now: () => t, perDay: 2 })
  assert.equal(g.allows('mcp__playwright-mcp__browser_navigate'), true)
  assert.equal(g.allows('mcp__playwright-mcp__browser_navigate'), true)
  assert.equal(g.allows('mcp__playwright-mcp__browser_navigate'), false)
  t = T + 86_400_000
  assert.equal(g.allows('mcp__playwright-mcp__browser_navigate'), true)
})
ok('a look does not count, and says what a use would get', () => {
  const g = createRecetteGate({ file, now: () => T, perDay: 1 })
  assert.deepEqual([g.lasts(), g.lasts(), g.usedToday()], [true, true, 0])
  g.allows('mcp__cua-driver-mcp__click')
  assert.equal(g.lasts(), false)
})
console.log(`${n} passed`)

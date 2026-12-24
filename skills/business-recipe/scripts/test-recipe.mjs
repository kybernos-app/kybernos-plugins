import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, realpathSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { plan } from '../plan.mjs'

const [project, stock] = ['project', 'stock'].map(name => JSON.parse(readFileSync(new URL('../' + name + '.json', import.meta.url))))
const cli = fileURLToPath(new URL('recipe.mjs', import.meta.url))
test('Different decisions require different tests and exact deltas', () => {
  const a = plan(Object.freeze(project)), b = plan(Object.freeze(stock))
  assert.deepEqual(a.impact, { before: 42, after: 57, delta: 15 })
  assert.deepEqual(b.impact, { before: 10, after: 8, delta: -2 })
  assert.ok(a.checks.length && b.checks.length)
  assert.notDeepEqual(a.checks, b.checks)
  assert.deepEqual(plan({ ...stock, before: null, after: 0 }).impact, { before: null, after: 0, delta: 0 })
  assert.equal(plan({ ...stock, before: 0.3, after: 0.1 }).impact.delta, -0.2)
  assert.equal(plan({ ...stock, before: -2, after: 1 }).impact.delta, 3)
  assert.ok(plan({ ...stock, before: 8 }).checks.includes('matching_count_is_recorded_once'))
  assert.equal(plan({ ...project, before: 57 }).ok, false)
})
test('Reject unsafe or incomplete designs without echoing input', () => {
  for (const patch of [{ approval: false }, { approval: 1 }, { conflict: 'revision' }, { relation: null },
    { hidden: ['stock'] }, { hidden: ['product'] }, { after: -1 }, { after: 1e-7 }, { after: Infinity },
    { note: 'SECRET' }, { role: 'SECRET!' }, { relation: { ...stock.relation, sql: 'SECRET' } }]) {
    const result = plan({ ...stock, ...patch })
    assert.ok(!result.ok && result.issues.length && !JSON.stringify(result).includes('SECRET'))
  }
  assert.equal(plan({ ...project, after: 101 }).ok, false)
  assert.equal(plan({ ...project, before: null }).ok, false)
})
test('CLI is silent on disk by default; count only opted-in successes', t => {
  const root = realpathSync(tmpdir()), dir = mkdtempSync(join(root, 'kb-recipe-'))
  t.after(() => {
    assert.equal(realpathSync(dir), dir); assert.equal(dirname(dir), root)
    assert.ok(dir.startsWith(join(root, 'kb-recipe-'))); rmSync(dir, { recursive: true })
  })
  const run = (input, args = [], status = 0) => {
    const r = spawnSync(process.execPath, [cli, ...args], { input, cwd: dir, encoding: 'utf8' })
    assert.equal(r.status, status, r.stderr); return JSON.parse(r.stdout)
  }
  const value = JSON.stringify(stock), opt = ['--count-in', dir]
  assert.deepEqual(run(value), plan(stock))
  for (const bad of ['{', '{}', 'x'.repeat(17000)]) assert.equal(run(bad, opt, 1).ok, false)
  assert.deepEqual(readdirSync(dir), [])
  if (!process.getuid) return
  for (const example of [stock, project]) assert.equal(run(JSON.stringify(example), opt).counted, true)
  const names = readdirSync(dir)
  assert.equal(names.map(n => {
    assert.match(n, /^business-recipe-\d{4}-\d{2}-\d{2}\.count$/)
    return readFileSync(join(dir, n), 'utf8')
  }).join(''), '..')
  const alias = join(dir, 'alias'); symlinkSync(dir, alias)
  assert.equal(run(value, ['--count-in', alias], 2).counted, false)
})

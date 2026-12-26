import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { batchReceipt, impact, planDev, snapshot } from './impact-plan.mjs'
import { discover, runAll } from './run-all-tests.mjs'

function fixture (t) {
  const root = mkdtempSync(join(tmpdir(), 'kb-impact-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root })
  const put = (path, text = '') => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  git('init', '-q', '-b', 'dev')
  for (const name of ['a','b','c','other']) put(`packages/${name}/test.mjs`)
  put('packages/a/data.js')
  put('packages/b/index.js', "export * from '../a/data.js'")
  put('packages/b/package.json', '{"name":"@local/b"}')
  put('packages/c/index.js', "import '@local/b'")
  put('packages/other/index.js', "const label = '@local/b'")
  put('scripts/test-common.mjs')
  put('scripts/impact-plan.mjs', "const mapping = 'packages/a/data.js'")
  git('add', '.'); git('commit', '-qm', 'base'); git('checkout', '-qb', 'candidate')
  put('packages/a/data.js', 'export const value = 2')
  git('commit', '-qam', 'change')
  return { root, git, put }
}

test('whole owners, transitive consumers and repository checks; no cache pollution', async t => {
  const { root, git, put } = fixture(t)
  const all = discover(root)
  const plan = planDev(root, snapshot(root, true), all)
  assert.deepEqual(plan.jobs, all.filter(j => !j.rel.includes('/other/')))
  const r = await runAll({ root, jobs: 1, selection: plan.jobs })
  assert.equal(r.total, 4); assert.equal(r.cached, 0); assert.deepEqual(r.red, [])
  for (const files of [[], ['scripts/edit.mjs'], ['packages/a/package.json'], ['packages/unknown/code.js'], ['packages/a/x.sql']]) {
    assert.equal(impact(files, all, () => []).full, true)
  }
  git('checkout', '-q', 'dev'); put('other', 'new'); git('add', '.'); git('commit', '-qm', 'advance'); git('checkout', '-q', 'candidate')
  assert.throws(() => snapshot(root, true), /Merge dev/)
  put('untracked', 'x'); assert.throws(() => snapshot(root, false), /pending changes/)
})

test('only an overlapping clean full run on the same commit is shared', t => {
  const { root } = fixture(t)
  const { head } = snapshot(root, false)
  const first = batchReceipt(root, head, 5, Date.now() - 1)
  const second = batchReceipt(root, head, 5, Date.now() - 1)
  const green = { total: 5, cached: 0, red: [], flaky: [], skips: new Map([['reason', 1]]) }
  for (const change of [{ cached: 1 }, { total: 4 }, { red: ['x'] }, { flaky: ['x'] }]) {
    first.record({ ...green, ...change }); assert.equal(second.joined(), null)
  }
  first.record(green)
  assert.equal(second.joined().skips, 1)
  assert.equal(batchReceipt(root, head, 5).joined(), null)
  assert.equal(batchReceipt(root, 'other', 5, 0).joined(), null)
})

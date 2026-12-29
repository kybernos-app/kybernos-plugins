import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runOne } from './run-all-tests.mjs'

const sample = async (body, options = []) => {
  const cwd = mkdtempSync(join(tmpdir(), 'skip-fixture-'))
  const rel = 'sample.mjs'
  writeFileSync(join(cwd, rel), body)
  const result = await runOne({ cwd, rel, args: [...options, rel] }, 15000, cwd)
  assert.equal(result.ok, true, result.tail.join('\n'))
  return result.skips
}
const fixture = `import test from 'node:test'
test('one', { skip: 'no fixture' }, () => {})
test.skip('two', () => {})
test('three', () => {})`
for (const options of [[], ['--test', '--test-reporter=tap'], ['--test', '--test-reporter=spec']]) {
  test(`native skips in ${options.join(' ') || 'direct Node execution'}`, async () => {
    assert.deepEqual(await sample(fixture, options), ['SKIPPED: node:test sample.mjs (2)'])
  })
}
test('zero skipped tests and unrelated diagnostics are not skips', async () => {
  assert.deepEqual(await sample(`import test from 'node:test'; test('ok', t => t.diagnostic('message: skipped 1'))`), [])
})
test('custom skip notices are still reported verbatim', async () => {
  assert.deepEqual(await sample(`console.log('SKIPPED: no browser'); console.log('SAUTÉE (pas verte)')`), ['SKIPPED: no browser', 'SAUTÉE (pas verte)'])
})

// DSH headless --json reserves stdout for its JSONL event stream. A startup
// message before the first event breaks readers even when the turn succeeds.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

for (const file of ['index.js', 'tool-profiles.mjs']) {
  test(`${file} keeps host diagnostics off the headless event stream`, () => {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    const writes = source.split('\n').filter(line => /\bconsole\.(?:log|info|debug)\s*\(\s*['"`]\[kyber(?:s|nos)\]/.test(line))
    assert.deepEqual(writes, [])
  })
}

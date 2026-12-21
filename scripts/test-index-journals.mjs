import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'

// Exercise the private scanner without activating the plugin or opening a profile.
const source = readFileSync(new URL('../packages/kybernos-plugin/index.js', import.meta.url), 'utf8')
const scanner = source.match(/    const listIndexJournals = async \(\) => \{[\s\S]*?\n    \}/)?.[0]
assert.ok(scanner)
const root = '/synthetic/sessions'
const dirs = {
  [root]: ['one', 'two'],
  [`${root}/one`]: ['current', 'legacy', 'empty'],
  [`${root}/two`]: ['old', 'broken'],
}
const files = new Map([
  [`${root}/one/current/session.v4.jsonl.zstd`, 3],
  [`${root}/one/current/session.v3.jsonl.zstd`, 99],
  [`${root}/one/legacy/session.v3.jsonl.zstd`, 5],
  [`${root}/two/old/session.jsonl.zstd`, 1],
])
const probes = []
const list = Function('dshHomeOrNull', 'joinPath', 'readdirSync', 'statSync', 'existsSync', 'errText',
  `${scanner}\nreturn listIndexJournals`)(
  async () => '/synthetic', posix.join,
  path => dirs[path].map(name => ({ name, isDirectory: () => true })),
  (path, options) => {
    probes.push(path)
    if (path.includes('/broken/')) throw new Error('unreadable')
    if (files.has(path)) return { mtimeMs: files.get(path), size: 12 }
    if (options?.throwIfNoEntry !== false) throw new Error('missing')
  },
  path => { probes.push(path); return files.has(path) }, String)

assert.deepEqual(await list(), {
  notes: [],
  journals: [
    { path: `${root}/one/legacy/session.v3.jsonl.zstd`, sessionId: 'legacy', mtimeMs: 5, size: 12 },
    { path: `${root}/one/current/session.v4.jsonl.zstd`, sessionId: 'current', mtimeMs: 3, size: 12 },
    { path: `${root}/two/old/session.jsonl.zstd`, sessionId: 'old', mtimeMs: 1, size: 12 },
  ],
})
assert.equal(probes.length, new Set(probes).size, 'one metadata probe per candidate')
assert.equal(probes.filter(path => path.includes('/current/')).length, 1, 'stop on v4')

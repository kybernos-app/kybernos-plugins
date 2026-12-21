import assert from 'node:assert/strict'
import { catalogue, matchAa, matchBl } from './scores.mjs'

const first = { slug: 'first', name: 'Écho (low)', intelligenceIndex: 42 }
const second = { slug: 'second', release: 'Alpha', intelligenceIndex: 42 }
const aa = { first, second, old: { name: 'Echo', deprecated: true, intelligenceIndex: 99 } }
assert.equal(matchAa(aa, ['alpha', 'echo', 'first']), first)
second.suffix = 'Default'
assert.equal(matchAa(aa, ['alpha', 'echo']), second)
const benchlm = { a: { name: 'Echo' }, b: { name: 'Écho' } }
assert.equal(matchBl(benchlm, ['echo']), null)
assert.equal(matchBl(benchlm, ['echo', 'b']), benchlm.b)
let reads = 0
Object.defineProperty(benchlm.a, 'name', { get () { reads++; return 'Echo' } })
const options = { snap: { aa, benchlm }, cles: Array.from({ length: 100 }, (_, i) => `provider${i}/echo`) }
const result = catalogue(options)
assert.equal(result.length, 100)
assert.equal(reads, 1, 'one name read per snapshot row, not per route')
first.name = 'New name'
assert.notDeepEqual(catalogue(options), result, 'no stale index after a snapshot change')

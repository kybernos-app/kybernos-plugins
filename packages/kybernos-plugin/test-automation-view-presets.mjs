import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const model = source.slice(source.indexOf('const avModes ='), source.indexOf('const AvPanel ='))
const state = { viewMode: 'cards', hidden: ['trigger'], sort: 'sessions', dir: 'desc', thenBy: [{ sort: 'name', dir: 'asc' }] }
const condition = (field, op, value = '') => ({ field, op, value })
const a = { name: 'Private', active: true, sessions: 2, failed: false }
const filters = { types: [], logic: 'and', rules: [
  { logic: 'or', rows: [condition('name', 'contains', 'Private'), condition('failed', 'yes')] },
  { logic: 'and', rows: [condition('active', 'yes'), condition('sessions', '>', '1')] }
] }
const storage = { items: [{ name: 'Test', value: { ...state, filters } }], start: 'Test' }
const { avMatches, avInitial, avShare, avImport } = new Function('localStorage', 'kbNorm', model + '\nreturn {avMatches,avInitial,avShare,avImport}')({ getItem: () => JSON.stringify(storage) }, s => s.toLowerCase())
assert.equal(avMatches(a, filters), true)
assert.equal(avMatches({ ...a, sessions: 1 }, filters), false)
assert.equal(avMatches({ ...a, sessions: 1 }, { ...filters, logic: 'or' }), true)
assert.equal(avMatches(a, { rules: [{ logic: 'and', rows: [condition('favorite', 'yes')] }] }, false), false)
const restored = avInitial({ query: 'stale', fav: true })
assert.equal(restored.query, '')
assert.deepEqual(restored.rules, filters.rules)
assert.deepEqual(restored.thenBy, state.thenBy)
assert.deepEqual(restored.hidden, ['trigger'])
const code = avShare({ ...restored, name: 'Private', query: 'stale', filters })
assert.doesNotMatch(code, /Private|stale|filters|rules|start/)
assert.deepEqual(avImport(code), state)
for (const bad of ['{}', 'null', 'broken', code.replace('cards', 'map'), code.replace('trigger', 'unexpected'), code.replace('name', 'sessions')]) assert.equal(avImport(bad), null)
delete storage.items[0].value.filters
assert.deepEqual(avInitial(restored).rules, [])
assert.equal(avInitial(restored).fav, false)

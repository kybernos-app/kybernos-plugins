import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Exercise the actual client closure with controlled network ordering.
const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const body = source.slice(source.indexOf('let pendingList ='), source.indexOf('const lireJournalSession ='))
const invalidate = source.match(/LISTE\.t = 0\s+pendingList = null/)[0]
const requests = []
const { list, commit } = new Function('appelApi', `
  let LISTE = { t: 0, items: [] }
  ${body}
  return { list: listerSessions, commit () { ${invalidate} } }
`)(() => new Promise((resolve, reject) => requests.push({ resolve, reject })))
const burst = Promise.all(Array.from({ length: 10 }, () => list(30000)))
assert.equal(requests.length, 1)
requests[0].resolve({ items: ['initial'] })
assert.deepEqual(await burst, Array(10).fill(['initial']))
await list(40000)
assert.equal(requests.length, 1)
const slow = list(60000)
commit()
const latest = list(62000)
requests[2].resolve({ items: ['new'] })
await latest
requests[1].resolve({ items: ['old'] })
await slow
assert.deepEqual(await list(63000), ['new'])
const failed = list(90000)
requests[3].reject(new Error('offline'))
await assert.rejects(failed, /offline/)
const retry = list(91000)
requests[4].resolve({ items: ['recovered'] })
assert.deepEqual(await retry, ['recovered'])

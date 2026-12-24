#!/usr/bin/env node
// Integration check of the sidebar refresh: projected/indexed session/list,
// shared session/events reads with the pills' journal read, hidden-page skip,
// and before/after counters measured on real API calls.
//
//   node packages/kybernos-sessions/test-session-refresh.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SOURCE = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const React = { createElement: () => null, useState: (v) => [v, () => {}], useEffect: () => {}, useRef: () => ({ current: null }), useCallback: (f) => f, useMemo: (f) => f(), Fragment: 'fragment' }

const rows = []
const titleEl = (text) => ({ textContent: text, querySelector: () => null, getAttribute: () => '', parentNode: null })
const makeRow = (text, id) => {
  const el = titleEl(text)
  return {
    className: '', parentNode: null,
    querySelector: (sel) => (String(sel).indexOf('title') !== -1 ? el : null),
    getAttribute: (name) => (name === 'data-row-key' && id ? 'session:' + id : ''),
    setAttribute() {}
  }
}
const fakeDocument = {
  hidden: false,
  documentElement: { lang: 'en' },
  querySelectorAll: (sel) => (String(sel).indexOf('sessionRow') !== -1 ? rows : []),
  querySelector: () => null,
  addEventListener() {},
  removeEventListener() {}
}
let definition = null
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } } }
globalThis.document = fakeDocument
new Function('window', SOURCE)(globalThis.window)
const mod = definition.factory((spec) => { if (spec === 'react') return React; throw new Error('unexpected require ' + spec) })
const test = mod.__test

const calls = { list: 0, page: 0 }
const pendingPages = []
const rawItem = (sessionId, title, asOfSeq) => ({
  sessionId,
  cwd: '/tmp/' + sessionId,
  updatedAt: 1000 + asOfSeq,
  parentSessionId: null,
  projections: { asOfSeq, values: { title, huge: 'p'.repeat(2048) }, extra: 'x'.repeat(2048) },
  messages: Array.from({ length: 30 }, () => ({ text: 'payload' }))
})
const answer = (value) => ({ ok: true, json: async () => ({ result: { ok: true, value } }) })
const records = [{ event: { type: 'tool/call', time: '2026-12-21T10:00:00Z', data: { name: 'bash', callId: 'c1', arguments: JSON.stringify({ command: 'git commit -m test' }) } } }]
let listItems = [rawItem('session-a', '🎨 Alpha', 7), rawItem('session-b', 'Beta', 7)]
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body)
  if (body.method === 'session/list') {
    calls.list += 1
    return answer({ items: listItems })
  }
  if (body.method === 'session/events') {
    calls.page += 1
    return new Promise((resolve) => pendingPages.push({ resolve, request: body.payload.args.request }))
  }
  return { ok: false, json: async () => ({}) }
}

const waitFor = async (cond) => {
  for (let i = 0; i < 100; i++) {
    if (cond()) return
    await new Promise((r) => setTimeout(r, 5))
  }
  assert.fail('condition not reached')
}
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// Hidden sidebar: no list or page read at all.
test.invalidateSessions()
fakeDocument.hidden = true
assert.equal(await test.rafraichirEtats(), 0)
assert.equal(calls.list, 0)
assert.equal(calls.page, 0)
ok('a hidden page performs no session/list or session/events read')

// Visible sidebar and the pills ask for the same session journal at once.
fakeDocument.hidden = false
rows.length = 0
rows.push(makeRow('Alpha', 'session-a'))
const refresh = test.rafraichirEtats()
const journal = test.lireJournalSession('session-a')
await waitFor(() => pendingPages.length === 1)
assert.equal(calls.list, 1, 'the list is shared between the refresh and the journal read')
assert.equal(calls.page, 1, 'the session/events read is shared between the refresh and the journal read')
assert.equal(pendingPages[0].request.address.sessionId, 'session-a')
assert.equal(pendingPages[0].request.throughSeq, 7)
const readCalls = calls.page
pendingPages.shift().resolve(answer({ records }))
const [changed, j] = await Promise.all([refresh, journal])
assert.equal(changed, 1, 'the row state was refreshed once')
assert.equal(j.events.length, 1)
assert.equal(j.cwd, '/tmp/session-a')
assert.equal(test.sessionList().items[0].projections.values.title, '🎨 Alpha')
assert.equal('huge' in test.sessionList().items[0].projections.values, false, 'unused list fields are dropped')
assert.equal('messages' in test.sessionList().items[0], false, 'unused row fields are dropped')
assert.equal(test.sessionList().parTitre.get('Alpha')[0].sessionId, 'session-a')
console.log('    concurrent refresh+journal page reads: before 2 → after ' + calls.page + ' (API calls shared)')
ok('sidebar refresh and journal read share one page request (before 2, after 1)')

// Same list and sequence: memoized row + cached page mean no new read.
const second = await test.rafraichirEtats()
assert.equal(second, 0)
assert.equal(calls.list, 1)
assert.equal(calls.page, 1)
const beforeBytes = JSON.stringify([rawItem('session-a', '🎨 Alpha', 7)]).length
const afterBytes = JSON.stringify(test.sessionList().items).length
assert.ok(afterBytes * 5 < beforeBytes * 2)
console.log('    projected session list size: before ' + beforeBytes + ' → after ' + afterBytes + ' bytes per session')
ok('a fresh memo skips the row and the projection shrinks the cached list')
assert.equal(calls.page, readCalls)

// Duplicate titles across projects: each row resolves by its session id and
// keeps its own state instead of sharing the first matching title.
listItems = [rawItem('session-c', '🎨 Shared', 17), rawItem('session-d', '🎨 Shared', 18)]
rows.length = 0
rows.push(makeRow('Shared', 'session-c'))
rows.push(makeRow('Shared', 'session-d'))
test.invalidateSessions()
const duplicates = test.rafraichirEtats()
await waitFor(() => pendingPages.length === 1)
assert.equal(pendingPages[0].request.address.sessionId, 'session-c')
pendingPages.shift().resolve(answer({ records: [{ event: { type: 'tool/call', time: '2026-12-21T10:00:00Z', data: { name: 'bash', callId: 'c3', arguments: JSON.stringify({ command: 'git commit -m c' }) } } }] }))
await waitFor(() => pendingPages.length === 1)
assert.equal(pendingPages[0].request.address.sessionId, 'session-d')
pendingPages.shift().resolve(answer({ records: [] }))
assert.equal(await duplicates, 2)
assert.equal(test.sessionList().parTitre.get('Shared').length, 2, 'both same-title sessions remain indexed')
assert.equal(test.sessionCacheGet('session-c', 'Shared').id, 'session-c')
assert.equal(test.sessionCacheGet('session-c', 'Shared').fait, true)
assert.equal(test.sessionCacheGet('session-d', 'Shared').id, 'session-d')
assert.equal(test.sessionCacheGet('session-d', 'Shared').fait, false)
ok('duplicate titles across projects resolve per row id and keep separate verdicts')

// Hidden again: the refresh returns immediately, nothing is read.
fakeDocument.hidden = true
const callsBeforeHidden = { list: calls.list, page: calls.page }
assert.equal(await test.rafraichirEtats(), 0)
assert.equal(calls.list, callsBeforeHidden.list)
assert.equal(calls.page, callsBeforeHidden.page)
ok('returning to a hidden page stops reads again')

console.log('\n' + String(pass) + ' verifications passed')

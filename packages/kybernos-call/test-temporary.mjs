// kybernos-call: the temporary chat of a call that keeps no text (temporary.mjs), on real folders.   node packages/kybernos-call/test-temporary.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createTemporary } from './temporary.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const root = mkdtempSync(join(tmpdir(), 'kb-temporary-'))
const id = () => 'session-' + randomUUID()
const folder = (s, project = '--work--') => join(root, 'sessions', project, s)
const cache = (s) => join(root, 'storages', 'session_projcache', 'sessions', s + '.json')
const write = (s) => { mkdirSync(folder(s), { recursive: true }); writeFileSync(join(folder(s), 'session.v4.jsonl'), 'words'); mkdirSync(join(cache(s), '..'), { recursive: true }); writeFileSync(cache(s), '{}') }
const list = () => JSON.parse(readFileSync(join(root, 'kybernos', 'calls', 'temporary.json'), 'utf8'))
const calls = []
const make = (over = {}) => {
  const t = createTemporary({ home: async () => root, againMs: 30, archive: async (x) => { calls.push('archive ' + x) }, stop: async (x) => { calls.push('stop ' + x) }, fork: async (source) => {
    const child = id()
    t.created({ id: child, header: { parentSession: source, origin: 'side' } })
    assert.equal(t.keep(child), 'actions', 'known from its first event')
    write(child)
    return child
  }, ...over })
  return t
}
try {
  const source = id(); const other = id()
  write(source); write(other)
  const t = make()
  const temp = await t.start({ sessionId: source, keep: 'actions' })
  const helper = id()
  t.created({ id: helper, header: { parentSession: temp, origin: 'subagent' } })
  t.created({ id: id(), header: { parentSession: other } })
  write(helper)
  await wait(10)
  assert.deepEqual([t.keep(temp), t.keep(helper), t.keep(source), t.keep(other)], ['actions', 'actions', null, null])
  assert.deepEqual(list().sort(), [temp, helper].sort())
  assert.deepEqual(await t.end(source), { ok: true, removed: 0 })
  assert.deepEqual(await t.end(helper), { ok: true, removed: 0 })
  assert.deepEqual(await t.end(temp), { ok: true, removed: 2 })
  for (const s of [temp, helper]) assert.deepEqual([existsSync(folder(s)), existsSync(cache(s))], [false, false])
  for (const s of [source, other]) assert.deepEqual([existsSync(folder(s)), existsSync(cache(s))], [true, true], 'the person\'s own chats are untouched')
  assert.equal(calls[0], 'stop ' + temp)
  write(temp) // the engine had one more thing to write
  await wait(80)
  assert.equal(existsSync(folder(temp)), false)
  assert.deepEqual(list(), [])
  assert.equal(t.keep(temp), 'actions', 'a late event still finds it')
  ok('the call\'s chat and its sub-agents\' go with the call; the chat it was started from stays whole')

  const crashed = await make().start({ sessionId: source, keep: 'actions' })
  assert.equal(await make().sweep(), 1)
  assert.deepEqual([existsSync(folder(crashed)), existsSync(folder(source)), list()], [false, true, [crashed]])
  writeFileSync(cache(crashed), '{}') // the engine writes its cache back once the chat is archived (seen on the real one, 2026-12-19)
  for (let i = 0; i < 100 && list().length > 0; i += 1) await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual([existsSync(cache(crashed)), list()], [false, []])
  ok('what a crash left goes at the next start')

  await assert.rejects(make({ fork: async () => { throw Error('session/fork-unavailable') } }).start({ sessionId: source, keep: 'nothing' }))
  await assert.rejects(make({ fork: async (s) => s }).start({ sessionId: source, keep: 'nothing' }), /no temporary chat/)
  await assert.rejects(make().start({ sessionId: source, keep: 'all' }))
  writeFileSync(join(root, 'kybernos', 'calls', 'temporary.json'), JSON.stringify(['../../etc', 'session-x', 7]))
  assert.equal(await make().sweep(), 0)
  const linked = id()
  symlinkSync(folder(source), folder(linked))
  writeFileSync(join(root, 'kybernos', 'calls', 'temporary.json'), JSON.stringify([linked]))
  await make().sweep()
  assert.equal(existsSync(join(folder(source), 'session.v4.jsonl')), true)
  ok('no temporary chat: no call; a list that was written by something else removes nothing it should not')
} finally { rmSync(root, { recursive: true, force: true }) }
console.log('\nkybernos-call temporary chats: ' + pass + ' checks')

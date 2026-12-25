import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync, symlinkSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { memberStore } from './member_store.mjs'

function fixture (t) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'business-storage-'))
  t.after(() => tmp.remove())
  return tmp.path
}

test('only the original workspace may reopen its existing database, never two writers', t => {
  const root = fixture(t)
  const workspace = randomUUID()
  const other = randomUUID()
  const owner = randomUUID()
  assert.throws(() => memberStore(root, workspace, false), { code: 'ENOENT' })
  const first = memberStore(root, workspace, true)
  const id = first.add(owner, Buffer.from('snapshot'))
  try {
    assert.throws(() => memberStore(root, workspace, false), /locked/)
  } finally { first.close() }
  assert.throws(() => memberStore(root, other, true), { code: 'EEXIST' })
  assert.throws(() => memberStore(root, other, false), /Invalid workspace/)
  const second = memberStore(root, workspace, false)
  try {
    assert.equal(second.remove(id, randomUUID()), false)
    assert.equal(Buffer.from(second.get(id)).toString(), 'snapshot')
    assert.equal(second.remove(id, owner), true)
  } finally { second.close() }
  const third = memberStore(root, workspace, false)
  try { assert.deepEqual(third.list(), []) } finally { third.close() }
})

test('reject unsafe or corrupt storage without resetting it', t => {
  const root = fixture(t)
  const workspace = randomUUID()
  const file = join(root, 'shares.sqlite')
  writeFileSync(file, 'invalid database', { mode: 0o600 })
  assert.throws(() => memberStore(root, workspace, false), /not a database/)
  const alias = fixture(t)
  symlinkSync(file, join(alias, 'shares.sqlite'))
  assert.throws(() => memberStore(alias, workspace, false), /private database/)
  chmodSync(file, 0o644)
  assert.throws(() => memberStore(root, workspace, false), /private database/)
})

test('per-author and total quotas hold independently; withdrawal frees a slot', t => {
  const store = memberStore(fixture(t), randomUUID(), true)
  const bytes = Buffer.from([1])
  try {
    for (let i = 0; i < 3; i++) {
      const owner = randomUUID()
      for (let j = 0; j < 4; j++) assert.ok(store.add(owner, bytes))
      assert.equal(store.add(owner, bytes), null)
    }
    assert.equal(store.add(randomUUID(), bytes), null)
    const { id, owner } = store.list()[0]
    assert.ok(store.remove(id, owner))
    assert.throws(() => store.add(owner, Buffer.alloc(65537)), /CHECK/)
    assert.ok(store.add(owner, Buffer.alloc(65536)))
    assert.equal(store.list().length, 12)
  } finally { store.close() }
})

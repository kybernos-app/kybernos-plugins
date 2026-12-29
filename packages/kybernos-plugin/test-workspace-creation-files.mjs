import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creationResolver } from './workspace-creation-files.mjs'

test('only exact regular files inside the right workspace are eligible for a receipt', async t => {
  const base = await mkdtemp(join(tmpdir(), 'ws-present-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'shop'), sibling = join(base, 'shop-old')
  for (const dir of [root, sibling, join(root, '.private')]) {
    await mkdir(dir); await writeFile(join(dir, 'quote.txt'), 'test')
  }
  await symlink(sibling, join(root, 'outside'))
  await symlink(join(root, 'quote.txt'), join(root, 'alias.txt'))
  const lookup = creationResolver({ environments: { mainDirectory: id => id === 'env' ? root : null } },
    [{ id: 'one', defaultEnvironmentId: 'env' }, { workspaceId: 'two', path: sibling }], () => true, n => n.endsWith('.txt'))
  const file = join(root, 'quote.txt')
  assert.equal((await lookup(file, 'one')).size, 4)
  assert.equal(await lookup(file, 'two'), null)
  assert.equal(await lookup(file, 'unknown'), null)
  for (const path of ['quote.txt', join(sibling, 'quote.txt'), join(root, 'outside', 'quote.txt'), join(root, '.private', 'quote.txt'), join(root, 'alias.txt'), root + '/sub/../quote.txt']) {
    assert.equal(await lookup(path, 'one'), null)
  }
})

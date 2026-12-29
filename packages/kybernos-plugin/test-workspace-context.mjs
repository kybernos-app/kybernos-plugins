// Workspace context: the folders of a workspace (first = default), private store and prompt block.   node packages/kybernos-plugin/test-workspace-context.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_FOLDERS, cleanFolders, createWorkspaceContext, renderContext } from './workspace-context.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

assert.deepEqual(cleanFolders(['/a/b/', '/a/b', '/c']), ['/a/b', '/c'])
assert.deepEqual(cleanFolders(['/']), ['/'])
assert.equal(cleanFolders(['relative/path']), null)
assert.equal(cleanFolders('nope'), null)
assert.equal(cleanFolders([42]), null)
assert.equal(cleanFolders(Array.from({ length: MAX_FOLDERS + 1 }, (_, i) => '/f' + i)), null)
assert.deepEqual(cleanFolders([]), [])
ok('folders are absolute, deduplicated, without a trailing slash, at most ' + MAX_FOLDERS + '; anything else is refused')

{
  const b = renderContext('proj "x" {{a}}', ['/srv', '/gone'], '/own', (p) => p !== '/gone')
  assert.ok(b.includes('workspace "proj \'x\'') && b.includes('- /srv (default)') && b.includes('- /gone (folder not found'))
  assert.ok(b.includes('Your own folder') && b.includes('/own') && b.includes('sub-agent'))
  assert.ok(!/\{\{/.test(b), 'no interpolation group survives')
  const c = renderContext('p', ['/srv'], '/own', (p) => p === '/srv')
  assert.ok(!c.includes('Your own folder'), 'a missing own folder is not offered')
  ok('the block lists the folders, marks the default and the missing ones, names the own folder, tells how to brief sub-agents')
}

const home = mkdtempSync(join(tmpdir(), 'kb-wsctx-'))
try {
  const own = join(home, 'own'); const a = join(home, 'a'); const b = join(home, 'b')
  for (const d of [own, a, b]) mkdirSync(d)
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: { path: own, title: 'API', sessionIds: ['s1'] } } } }))
  let t = 1000
  const c = createWorkspaceContext({ home, now: () => t })
  assert.equal(c.get('nope').ok, false)
  assert.equal(c.set({ workspaceId: 'nope', folders: [a] }).error, 'unknown-workspace')
  ok('an unknown workspace is refused')

  let g = c.get('w1')
  assert.deepEqual([g.ok, g.own, g.ownExists, g.folders], [true, own, true, []])
  assert.equal(c.promptFor('s1'), '', 'no context: nothing added to the prompt, the workspace works as before')
  ok('a workspace without context reads empty and adds nothing to the prompt')

  assert.equal(c.set({ workspaceId: 'w1', folders: ['x'] }).error, 'bad-folders')
  g = c.set({ workspaceId: 'w1', folders: [a, join(home, 'missing'), b] })
  assert.equal(g.ok, true)
  assert.deepEqual(g.folders.map((f) => f.exists), [true, false, true])
  assert.equal(statSync(join(home, 'kybernos', 'workspace-context.json')).mode & 0o777, 0o600)
  const p = c.promptFor('s1')
  assert.ok(p.includes('- ' + a + ' (default)') && p.includes('missing (folder not found') && p.includes(own))
  assert.equal(c.promptFor('s-other'), '')
  ok('the list is stored privately (0600), the missing folder is marked, the prompt of the workspace\'s chats carries it')

  g = c.set({ workspaceId: 'w1', folders: [b, a] })
  assert.ok(c.promptFor('s1').includes('- ' + b + ' (default)'), 'the first folder is the default one')
  g = c.set({ workspaceId: 'w1', folders: [] })
  assert.deepEqual(g.folders, [])
  assert.equal(c.promptFor('s1'), '')
  ok('reordering changes the default; an empty list removes the context')

  // A replaced store with the same size and mtime is read again.
  assert.equal(c.set({ workspaceId: 'w1', folders: [a] }).ok, true)
  const storeFile = join(home, 'kybernos', 'workspace-context.json')
  assert.ok(c.promptFor('s1').includes('- ' + a + ' (default)'))
  const storeStat = statSync(storeFile)
  const rawStore = readFileSync(storeFile, 'utf8')
  const swappedStore = rawStore.replace(a, b)
  assert.equal(swappedStore.length, rawStore.length)
  writeFileSync(storeFile, swappedStore)
  utimesSync(storeFile, storeStat.atime, storeStat.mtime)
  const refreshed = c.promptFor('s1')
  assert.ok(refreshed.includes('- ' + b + ' (default)') && !refreshed.includes('- ' + a + ' (default)'), 'a replaced store with the same mtime is read again')
  assert.deepEqual(c.get('w1').folders.map((f) => f.path), [b])
  ok('a replaced context store with the same mtime refreshes the prompt and the view')

  // A corrupt store after a valid cache read: no stale prompt, no stale view, no overwrite.
  const corrupt = '{"v":1,"items":{broken'
  writeFileSync(storeFile, corrupt)
  assert.equal(c.promptFor('s1'), '', 'a corrupt store puts no context in the prompt')
  assert.deepEqual(c.get('w1'), { ok: false, error: 'store-unreadable' })
  assert.deepEqual(c.set({ workspaceId: 'w1', folders: [a] }), { ok: false, error: 'store-unreadable' })
  assert.equal(readFileSync(storeFile, 'utf8'), corrupt, 'a corrupt store cannot be silently overwritten')
  writeFileSync(storeFile, JSON.stringify({ v: 1, items: [] }))
  assert.equal(c.get('w1').error, 'store-unreadable')
  assert.equal(c.set({ workspaceId: 'w1', folders: [a] }).error, 'store-unreadable')
  ok('a corrupt or malformed context store fails closed and is never overwritten')

  // A repaired store is read again; deleting it drops the cached context.
  writeFileSync(storeFile, swappedStore)
  assert.ok(c.promptFor('s1').includes('- ' + b + ' (default)'))
  rmSync(storeFile, { force: true })
  assert.equal(c.promptFor('s1'), '', 'a missing store serves no stale cached context')
  const gone = c.get('w1')
  assert.equal(gone.ok, true)
  assert.deepEqual(gone.folders, [])
  ok('a repaired store is read again and a missing store serves no stale cached context')
} finally { rmSync(home, { recursive: true, force: true }) }

{
  // Version 3: two workspaces own distinct environments for the SAME folder.
  // Their contexts, prompt blocks and identities stay separate.
  const home3 = mkdtempSync(join(tmpdir(), 'kb-wsctx-v3-'))
  try {
    const shared = join(home3, 'shared'); const other = join(home3, 'other')
    for (const d of [shared, other]) mkdirSync(d)
    mkdirSync(join(home3, 'storages'), { recursive: true })
    const stamp = '2026-12-23T00:00:00.000Z'
    const environment = (path) => ({ resources: [{ kind: 'dir', path }], createdAt: stamp, updatedAt: stamp })
    writeFileSync(join(home3, 'storages', 'workspace.json'), JSON.stringify({
      unit: { name: 'workspace', version: 3 },
      global: { initialized: true, workspaceIds: ['w-a', 'w-b', 'w-bad', 'w-c', 'w-v2'], archivedSessionIds: [], pinnedSessionIds: [] },
      tables: {
        workspaces: {
          'w-a': { title: 'A', defaultEnvironmentId: 'env-a', sessionIds: ['s-a'], createdAt: stamp, updatedAt: stamp },
          'w-b': { title: 'B', defaultEnvironmentId: 'env-b', sessionIds: ['s-b'], createdAt: stamp, updatedAt: stamp },
          'w-bad': { title: 'Bad', defaultEnvironmentId: 'env-shared', sessionIds: ['s-bad'], createdAt: stamp, updatedAt: stamp },
          'w-c': { title: 'Shared env', defaultEnvironmentId: 'env-shared', sessionIds: ['s-c'], createdAt: stamp, updatedAt: stamp },
          'w-v2': { title: 'Old', path: other, sessionIds: ['s-v2'], createdAt: stamp, updatedAt: stamp },
        },
        environments: {
          'env-a': environment(shared),
          'env-b': environment(shared),
          'env-shared': environment(other),
        },
      },
    }))
    const c3 = createWorkspaceContext({ home: home3, now: () => 42 })
    const a = c3.get('w-a'); const b = c3.get('w-b'); const bad = c3.get('w-bad'); const old = c3.get('w-v2')
    assert.deepEqual([a.ok, a.own, a.ownExists, b.ok, b.own, b.ownExists], [true, shared, true, true, shared, true])
    assert.deepEqual([bad.ok, bad.own, bad.ownExists], [true, '', false], 'a missing/shared environment resolves no folder')
    assert.deepEqual([old.ok, old.own, old.ownExists], [true, other, true], 'v2 records still resolve in the same file')

    assert.equal(c3.set({ workspaceId: 'w-a', folders: [shared] }).ok, true)
    assert.equal(c3.set({ workspaceId: 'w-b', folders: [other] }).ok, true)
    const pa = c3.promptFor('s-a'); const pb = c3.promptFor('s-b')
    assert.ok(pa.includes('- ' + shared + ' (default)') && pa.includes('workspace "A"') && pa.includes(shared))
    assert.ok(pb.includes('- ' + other + ' (default)') && pb.includes('workspace "B"') && pb.includes(shared))
    assert.ok(!pb.includes('- ' + shared + ' (default)'), 'identical paths do not leak one workspace context into the other')
    assert.equal(c3.promptFor('s-bad'), '', 'an unresolved environment has no stored context and no path')
    assert.equal(c3.get('w-c').own, '', 'a shared environment resolves no path for either workspace')
    assert.equal(c3.set({ workspaceId: 'w-bad', folders: [other] }).ok, true, 'private context still belongs to the known workspace id')
    const pbad = c3.promptFor('s-bad')
    assert.ok(pbad.includes('- ' + other + ' (default)') && !pbad.includes('Your own folder'))
    ok('v3: distinct workspaces sharing one path keep distinct identities; an unowned environment resolves no folder; v2 records still work')
  } finally { rmSync(home3, { recursive: true, force: true }) }
}

console.log('\n' + pass + ' checks passed')

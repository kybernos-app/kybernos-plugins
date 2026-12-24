// Workspace host resolution across the engine's v2 and v3 workspace files.
//   node packages/kybernos-plugin/test-workspace-path.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkspaceHosts, normalizeWorkspaceHosts, workspaceOfSession } from './workspace-path.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const stamp = '2026-12-23T00:00:00.000Z'
const env = (path, extra = []) => ({
  resources: [{ kind: 'dir', path }, ...extra],
  createdAt: stamp,
  updatedAt: stamp,
})
const v3 = (workspaces, environments, extra = {}) => ({
  unit: { name: 'workspace', version: 3 },
  global: {
    initialized: true,
    workspaceIds: Object.keys(workspaces).filter((id) => !extra.omitOrder?.includes(id)),
    archivedSessionIds: [],
    pinnedSessionIds: [],
    ...(extra.global ?? {}),
  },
  tables: { workspaces, environments },
})
const row = (sessionIds, environmentId) => ({
  title: 'T',
  defaultEnvironmentId: environmentId,
  sessionIds,
  createdAt: stamp,
  updatedAt: stamp,
})

// ── pure v2 and v3 resolution ────────────────────────────────────────────────
{
  const doc = {
    unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: ['w-a', 'w-b'], archivedSessionIds: [], pinnedSessionIds: [] },
    tables: {
      workspaces: {
        'w-a': { path: '/work/shared', title: 'A', sessionIds: ['s-a'], createdAt: stamp, updatedAt: stamp },
        'w-b': { path: '/work/shared', title: 'B', sessionIds: ['s-b'], createdAt: stamp, updatedAt: stamp },
      },
    },
  }
  const snap = normalizeWorkspaceHosts(doc)
  assert.equal(snap.valid, true)
  assert.equal(snap.version, 2)
  assert.deepEqual([...snap.order], ['w-a', 'w-b'])
  assert.equal(snap.workspaces['w-a'].path, '/work/shared')
  assert.equal(snap.workspaces['w-b'].path, '/work/shared')
  assert.notEqual(snap.workspaces['w-a'], snap.workspaces['w-b'], 'identical directories do not merge workspace records')
  assert.equal(snap.workspaces['w-a'].sharedPath, true)
  assert.equal(workspaceOfSession(snap.workspaces, 's-a'), 'w-a')
  assert.equal(workspaceOfSession(snap.workspaces, 's-b'), 'w-b')
  ok('v2 paths stay per workspace id, even when two workspaces share one directory')
}

{
  const doc = v3(
    {
      'w-a': row(['s-a'], 'env-a'),
      'w-b': row(['s-b'], 'env-b'),
    },
    {
      'env-a': env('/work/shared'),
      'env-b': env('/work/shared', [{ kind: 'dir', path: '/work/extra' }]),
    })
  const snap = normalizeWorkspaceHosts(doc)
  assert.equal(snap.valid, true)
  assert.equal(snap.version, 3)
  assert.equal(snap.workspaces['w-a'].source, 'v3')
  assert.equal(snap.workspaces['w-a'].path, '/work/shared')
  assert.equal(snap.workspaces['w-b'].path, '/work/shared', 'only the first resource is the main directory')
  assert.equal(snap.workspaces['w-a'].environmentId, 'env-a')
  assert.equal(snap.workspaces['w-b'].environmentId, 'env-b')
  assert.equal(snap.workspaces['w-a'].sharedPath, true)
  assert.equal(snap.workspaces['w-b'].sharedPath, true)
  assert.equal(workspaceOfSession(snap.workspaces, 's-a'), 'w-a')
  assert.equal(workspaceOfSession(snap.workspaces, 's-b'), 'w-b')
  ok('v3 resolves each owned environment independently, even for identical paths; extra resources are not the own folder')
}

{
  const snap = normalizeWorkspaceHosts(v3(
    { 'w-a': row(['s-a'], 'env-a'), 'w-b': row(['s-b'], 'env-b') },
    { 'env-a': env('/work/shared'), 'env-b': env('/work/shared/') }))
  assert.equal(snap.valid, true)
  assert.equal(snap.workspaces['w-a'].sharedPath, true)
  assert.equal(snap.workspaces['w-b'].sharedPath, true)
  ok('v3 paths with a trailing slash are one shared physical directory')
}

{
  const home = mkdtempSync(join(tmpdir(), 'kb-wspath-alias-'))
  try {
    const real = join(home, 'real')
    const alias = join(home, 'alias')
    mkdirSync(real)
    symlinkSync(real, alias)
    mkdirSync(join(home, 'storages'), { recursive: true })
    writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify(v3(
      { 'w-a': row(['s-a'], 'env-a'), 'w-b': row(['s-b'], 'env-b') },
      { 'env-a': env(real + '/'), 'env-b': env(alias) })))
    const hosts = createWorkspaceHosts({ home })
    assert.equal(hosts.pathFor('w-a'), real + '/')
    assert.equal(hosts.pathFor('w-b'), alias)
    assert.equal(hosts.workspace('w-a').sharedPath, true)
    assert.equal(hosts.workspace('w-b').sharedPath, true)
    assert.equal(hosts.isSharedPath(alias), true)
    assert.equal(hosts.isSharedPath(real + '/'), true)
    assert.equal(hosts.isSharedPath(join(home, 'elsewhere')), false)
    ok('v3 symlink and trailing-slash aliases share one physical directory at runtime')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

{
  const doc = v3(
    {
      'w-v2': {
        title: 'Old record',
        path: '/work/migrating',
        sessionIds: ['s-v2'],
        createdAt: stamp,
        updatedAt: stamp,
      },
      'w-v3': row(['s-v3'], 'env-a'),
    },
    { 'env-a': env('/work/new') })
  const snap = normalizeWorkspaceHosts(doc)
  assert.equal(snap.valid, true)
  assert.equal(snap.version, 3)
  assert.equal(snap.workspaces['w-v2'].source, 'v2')
  assert.equal(snap.workspaces['w-v2'].path, '/work/migrating')
  assert.equal(snap.workspaces['w-v3'].source, 'v3')
  assert.equal(snap.workspaces['w-v3'].path, '/work/new')
  ok('a half-migrated v3 file still resolves untouched v2 records and migrated v3 records')
}

// ── ownership and malformed environments fail closed ────────────────────────
{
  const snap = normalizeWorkspaceHosts(v3(
    { 'w-a': row(['s-a'], 'env-missing') },
    {}))
  assert.equal(snap.valid, true)
  assert.equal(snap.workspaces['w-a'].path, '')
  assert.equal(snap.workspaces['w-a'].error, 'environment-missing')
  assert.equal(workspaceOfSession(snap.workspaces, 's-a'), 'w-a', 'identity remains even without a trusted path')
  ok('a missing environment gives no path, while workspace identity stays known')
}

{
  const snap = normalizeWorkspaceHosts(v3(
    {
      'w-a': row(['s-a'], 'env-shared'),
      'w-b': row(['s-b'], 'env-shared'),
      'w-c': row(['s-c'], 'env-ok'),
    },
    {
      'env-shared': env('/work/shared'),
      'env-ok': env('/work/ok'),
    }))
  assert.equal(snap.workspaces['w-a'].path, '')
  assert.equal(snap.workspaces['w-a'].error, 'environment-shared')
  assert.equal(snap.workspaces['w-b'].path, '')
  assert.equal(snap.workspaces['w-b'].error, 'environment-shared')
  assert.equal(snap.workspaces['w-c'].path, '/work/ok', 'another workspace is not poisoned by a shared environment')
  ok('one environment named by two workspaces belongs to neither; unrelated workspaces still resolve')
}

{
  const baseWorkspaces = (environmentId) => v3({ 'w-a': row(['s-a'], environmentId) }, { 'env-a': { resources: [] } })
  assert.equal(normalizeWorkspaceHosts(baseWorkspaces('env-a')).workspaces['w-a'].error, 'environment-invalid')
  for (const bad of [
    { resources: 'nope' },
    { resources: [] },
    { resources: [{ kind: 'file', path: '/work/a' }] },
    { resources: [{ kind: 'dir', path: 'relative/path' }] },
    { resources: [{ kind: 'dir', path: '/ok' }, { kind: 'dir', path: '' }] },
  ]) {
    const snap = normalizeWorkspaceHosts(v3({ 'w-a': row(['s-a'], 'env-a') }, { 'env-a': bad }))
    assert.equal(snap.workspaces['w-a'].path, '')
    assert.equal(snap.workspaces['w-a'].error, 'environment-invalid', JSON.stringify(bad))
  }
  const both = {
    unit: { name: 'workspace', version: 3 },
    global: { workspaceIds: ['w-a'] },
    tables: {
      workspaces: { 'w-a': { ...row(['s-a'], 'env-missing'), path: '/work/legacy-fallback' } },
      environments: {},
    },
  }
  const noFallback = normalizeWorkspaceHosts(both)
  assert.equal(noFallback.workspaces['w-a'].source, 'v3')
  assert.equal(noFallback.workspaces['w-a'].path, '', 'a v3 record never falls back to a stray path')
  ok('malformed environments and a v3 record carrying an old path fail closed without guessing')
}

{
  const snap = normalizeWorkspaceHosts(v3(
    { 'w-a': row(['s-a'], 'env-a'), 'w-b': row(['s-b'], 'env-b') },
    { 'env-a': env('/work/a'), 'env-b': env('/work/b') },
    { global: { pendingMutation: { operation: 'delete', workspaceId: 'w-a' } } }))
  assert.equal(snap.workspaces['w-a'].path, '')
  assert.equal(snap.workspaces['w-a'].error, 'pending-mutation')
  assert.equal(snap.workspaces['w-b'].path, '/work/b')
  const badPending = v3({ 'w-a': row(['s-a'], 'env-a') }, { 'env-a': env('/work/a') }, { global: { pendingMutation: { operation: 'x' } } })
  assert.equal(normalizeWorkspaceHosts(badPending).valid, false)
  ok('an interrupted create/delete marker removes the affected path; a malformed marker invalidates the snapshot')
}

// ── session identity and invalid documents ──────────────────────────────────
{
  assert.equal(workspaceOfSession({ 'w-a': { sessionIds: ['s-1'] }, 'w-b': { sessionIds: ['s-1'] } }, 's-1'), null)
  assert.equal(workspaceOfSession({ 'w-a': { sessionIds: ['s-1'] } }, 's-1'), 'w-a')
  assert.equal(workspaceOfSession({ 'w-a': { sessionIds: [42] } }, 's-1'), null)
  assert.equal(workspaceOfSession(null, 's-1'), null)
  assert.equal(workspaceOfSession({ 'w-a': { sessionIds: ['s-1'] } }, ''), null)
  assert.equal(workspaceOfSession({ 'w-a': { sessionIds: ['s-1'] } }, 42), null)
  ok('session ownership is by the accounting table; ambiguous membership fails closed')
}

{
  for (const invalid of [
    null,
    [],
    { unit: { name: 'other', version: 3 }, tables: { workspaces: {} } },
    { unit: { name: 'workspace', version: 4 }, tables: { workspaces: {} } },
    { tables: null },
    { tables: { workspaces: [], environments: {} } },
    { tables: { workspaces: {}, environments: [] } },
    { unit: { name: 'workspace', version: 3 }, global: { workspaceIds: ['w-a'] }, tables: { workspaces: {}, environments: {} } },
    { unit: { name: 'workspace', version: 3 }, global: { workspaceIds: ['w-a', 'w-a'] }, tables: { workspaces: { 'w-a': row([], 'e') }, environments: { e: env('/x') } } },
    { unit: { name: 'workspace', version: 3 }, global: { workspaceIds: 'w-a' }, tables: { workspaces: { 'w-a': row([], 'e') }, environments: { e: env('/x') } } },
  ]) {
    const snap = normalizeWorkspaceHosts(invalid)
    assert.equal(snap.valid, false, JSON.stringify(invalid))
    assert.equal(snap.order.length, 0)
    assert.equal(Object.keys(snap.workspaces).length, 0)
  }
  ok('unknown units, malformed tables, and inconsistent or duplicate workspace order invalidate the whole snapshot')
}

// ── file reader: fresh, cached, fail closed ─────────────────────────────────
{
  const home = mkdtempSync(join(tmpdir(), 'kb-wspath-'))
  try {
    const file = join(home, 'storages', 'workspace.json')
    const hosts = createWorkspaceHosts({ home })
    assert.equal(hosts.snapshot().valid, false)
    assert.equal(hosts.snapshot().error, 'missing')
    assert.equal(hosts.pathFor('w-a'), null)
    assert.equal(hosts.ownerOfSession('s-a'), null)
    assert.deepEqual(hosts.list(), [])

    mkdirSync(join(home, 'storages'), { recursive: true })
    const valid = v3(
      { 'w-a': row(['s-a'], 'env-a'), 'w-b': row(['s-b'], 'env-b') },
      { 'env-a': env('/work/shared'), 'env-b': env('/work/shared') })
    writeFileSync(file, JSON.stringify(valid))
    assert.equal(hosts.pathFor('w-a'), '/work/shared')
    assert.equal(hosts.pathFor({ id: 'w-a', defaultEnvironmentId: 'env-a' }), '/work/shared')
    assert.equal(hosts.pathFor({ id: 'w-a', defaultEnvironmentId: 'env-b' }), null, 'a mismatched environment is not trusted')
    assert.equal(hosts.pathFor({ workspaceId: 'w-b' }), '/work/shared')
    assert.equal(hosts.directoryOf({ id: 'w-a', defaultEnvironmentId: 'env-a' }), '/work/shared')
    assert.equal(hosts.directoryOf({ id: 'w-a', defaultEnvironmentId: 'wrong' }), '')
    assert.equal(hosts.ownerOfSession('s-b'), 'w-b')
    assert.equal(hosts.isSharedPath('/work/shared'), true)
    assert.deepEqual(hosts.list().map((w) => w.id), ['w-a', 'w-b'])
    assert.equal(hosts.list()[0] === hosts.list()[1], false)

    writeFileSync(file, '{not json at all')
    assert.equal(hosts.snapshot().valid, false)
    assert.equal(hosts.pathFor('w-a'), null, 'a broken file never keeps the previous path alive')
    assert.equal(hosts.ownerOfSession('s-a'), null)
    assert.deepEqual(hosts.list(), [])

    const repaired = v3(
      { 'w-c': row(['s-c'], 'env-c') },
      { 'env-c': env('/work/c') })
    writeFileSync(file, JSON.stringify(repaired))
    assert.equal(hosts.pathFor('w-c'), '/work/c')
    assert.equal(hosts.pathFor('w-a'), null, 'a removed workspace is not served from cache')

    const badOrder = v3({ 'w-c': row(['s-c'], 'env-c') }, { 'env-c': env('/work/c') }, { omitOrder: ['w-c'] })
    writeFileSync(file, JSON.stringify(badOrder))
    assert.equal(hosts.snapshot().valid, false, 'order no longer naming the workspace invalidates the snapshot')
    assert.equal(hosts.pathFor('w-c'), null)
    ok('the file reader refreshes on change, never serves stale paths, and fails closed on broken or inconsistent files')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

{
  const hosts = createWorkspaceHosts()
  assert.equal(hosts.file, null)
  assert.equal(hosts.pathFor('w'), null)
  assert.equal(hosts.ownerOfSession('s'), null)
  assert.deepEqual(hosts.list(), [])
  ok('a missing home never touches the filesystem and resolves nothing')
}

console.log('\nworkspace path — ' + pass + ' ok')

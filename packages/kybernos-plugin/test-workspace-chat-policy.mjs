// Workspace chat policy: default all for legacy workspaces, explicit
// all/selected/off, unique membership via workspace-path, strict revisions,
// private atomic versioned storage, fresh reads, corruption and symlink refusal.
//   node packages/kybernos-plugin/test-workspace-chat-policy.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkspaceChatPolicy } from './workspace-chat-policy.mjs'

function withHome (fn) {
  const root = mkdtempSync(join(tmpdir(), 'kb-ws-chat-policy-'))
  const home = join(root, 'home')
  mkdirSync(join(home, 'storages'), { recursive: true })
  const storePath = join(home, 'kybernos', 'workspace-chat-policy.json')
  const writeWorkspaces = (table) => writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: table } }))
  const ws = (sessions, title = 'Workspace') => ({ title, sessionIds: sessions, path: home })
  try {
    return fn({ root, home, storePath, writeWorkspaces, ws })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('legacy workspaces default to all without creating a store; unknown and invalid sessions are refused', () => {
  withHome(({ home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1', 's2'], 'A'), w2: ws(['s3'], 'B') })
    const policy = createWorkspaceChatPolicy({ home })
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 0, mode: 'all', sessionIds: [] })
    assert.deepEqual(policy.get('w2'), { ok: true, rev: 0, mode: 'all', sessionIds: [] })
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), true)
    assert.equal(policy.allows('s3'), true)
    assert.equal(policy.allows('unknown'), false)
    assert.equal(policy.allows(''), false)
    assert.equal(policy.allows(null), false)
    assert.equal(policy.allows(42), false)
    assert.deepEqual(policy.get('missing'), { ok: false, error: 'unknown-workspace' })
    assert.equal(existsSync(storePath), false)
    assert.equal(existsSync(join(home, 'kybernos')), false, 'reads create nothing')

    const first = policy.get('w1')
    first.sessionIds.push('s3')
    assert.deepEqual(policy.get('w1').sessionIds, [], 'callers cannot mutate stored state')
  })
})

test('set supports selected, empty selected, off and all with strict revisions and validation', () => {
  withHome(({ home, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1', 's2']), w2: ws(['s3']) })
    const policy = createWorkspaceChatPolicy({ home })

    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 1, mode: 'selected', sessionIds: ['s1'] }), { ok: false, error: 'changed' })
    const first = policy.set({ workspaceId: 'w1', rev: 0, mode: 'selected', sessionIds: ['s2', 's1', 's2'] })
    assert.deepEqual(first, { ok: true, rev: 1, mode: 'selected', sessionIds: ['s2', 's1'] })
    assert.deepEqual(policy.get('w1'), first)
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), true)
    assert.equal(policy.allows('s3'), true, 'another legacy workspace stays open')

    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 0, mode: 'off' }), { ok: false, error: 'changed' })
    assert.deepEqual(policy.get('w1'), first, 'a stale write changes nothing')

    const narrowed = policy.set({ workspaceId: 'w1', rev: 1, mode: 'selected', sessionIds: ['s1'] })
    assert.deepEqual(narrowed, { ok: true, rev: 2, mode: 'selected', sessionIds: ['s1'] })
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), false, 'removing a session takes effect at once')

    const empty = policy.set({ workspaceId: 'w1', rev: 2, mode: 'selected', sessionIds: [] })
    assert.deepEqual(empty, { ok: true, rev: 3, mode: 'selected', sessionIds: [] })
    assert.equal(policy.allows('s1'), false)
    assert.equal(policy.allows('s2'), false)

    const off = policy.set({ workspaceId: 'w1', rev: 3, mode: 'off' })
    assert.deepEqual(off, { ok: true, rev: 4, mode: 'off', sessionIds: [] })
    assert.equal(policy.allows('s1'), false)
    assert.equal(policy.allows('s2'), false)

    const all = policy.set({ workspaceId: 'w1', rev: 4, mode: 'all', sessionIds: ['s1'] })
    assert.deepEqual(all, { ok: true, rev: 5, mode: 'all', sessionIds: [] }, 'all ignores and never persists a selection')
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), true)

    const off2 = policy.set({ workspaceId: 'w2', rev: 0, mode: 'off' })
    assert.deepEqual(off2, { ok: true, rev: 1, mode: 'off', sessionIds: [] })
    assert.equal(policy.allows('s3'), false)
    assert.equal(policy.allows('s1'), true)
    assert.deepEqual(policy.get('w1'), all, 'policies of other workspaces are preserved')

    // Foreign, unknown and ambiguous session ids are never granted.
    const before = policy.get('w1')
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'selected', sessionIds: ['s1', 's3'] }), { ok: false, error: 'foreign-session' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'selected', sessionIds: ['ghost'] }), { ok: false, error: 'foreign-session' })
    assert.deepEqual(policy.get('w1'), before, 'a refused write changes nothing')

    for (const mode of ['ALL', 'nope', '', null, 1, undefined]) {
      assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode, sessionIds: [] }), { ok: false, error: 'bad-mode' })
    }
    for (const rev of [-1, 1.5, '5', null, undefined]) {
      assert.deepEqual(policy.set({ workspaceId: 'w1', rev, mode: 'off' }), { ok: false, error: 'bad-rev' })
    }
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'selected', sessionIds: 's1' }), { ok: false, error: 'bad-session-ids' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'selected' }), { ok: false, error: 'bad-session-ids' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'selected', sessionIds: [''] }), { ok: false, error: 'bad-session-ids' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'selected', sessionIds: [42] }), { ok: false, error: 'bad-session-ids' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'all', sessionIds: 's1' }), { ok: false, error: 'bad-session-ids' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'all', sessionIds: [42] }), { ok: false, error: 'bad-session-ids' })
    assert.deepEqual(policy.set({ workspaceId: 'missing', rev: 0, mode: 'off' }), { ok: false, error: 'unknown-workspace' })
    for (const input of [null, [], 'x', 42]) {
      assert.deepEqual(policy.set(input), { ok: false, error: 'bad-request' })
    }
    assert.deepEqual(policy.get('w1'), before)
  })
})

test('membership changes and ambiguous ownership govern allows and selected grants immediately', () => {
  withHome(({ home, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1', 's2']), w2: ws(['s3']) })
    const policy = createWorkspaceChatPolicy({ home })
    policy.set({ workspaceId: 'w2', rev: 0, mode: 'off' })
    policy.set({ workspaceId: 'w1', rev: 0, mode: 'selected', sessionIds: ['s1'] })
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), false)
    assert.equal(policy.allows('s3'), false)

    // s1 moves to w2 (off): the old grant in w1 no longer reaches it.
    writeWorkspaces({ w1: ws(['s2']), w2: ws(['s3', 's1']) })
    assert.equal(policy.allows('s1'), false)
    assert.equal(policy.allows('s2'), false)

    // A grant is accepted only for a session uniquely owned by that workspace now.
    assert.deepEqual(policy.set({ workspaceId: 'w2', rev: 1, mode: 'selected', sessionIds: ['s1'] }), { ok: true, rev: 2, mode: 'selected', sessionIds: ['s1'] })
    assert.equal(policy.allows('s1'), true)
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 1, mode: 'selected', sessionIds: ['s2'] }), { ok: true, rev: 2, mode: 'selected', sessionIds: ['s2'] })
    assert.equal(policy.allows('s2'), true)

    // Same session in two workspaces: no unique owner, so allows is false.
    writeWorkspaces({ w1: ws(['s2']), w2: ws(['s3', 's1', 's2']) })
    assert.equal(policy.allows('s2'), false)
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 2, mode: 'selected', sessionIds: ['s2'] }), { ok: false, error: 'foreign-session' })

    // A foreign/ambiguous id is refused even when another member would be valid.
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 2, mode: 'selected', sessionIds: ['s2', 's1'] }), { ok: false, error: 'foreign-session' })

    // Removing s2 from w1 leaves it uniquely in w2, whose selection excludes it.
    writeWorkspaces({ w1: ws(['s9']), w2: ws(['s3', 's1', 's2']) })
    assert.equal(policy.allows('s2'), false)
    assert.equal(policy.allows('s9'), false, 'new member not in the selection gets nothing')

    // Even mode all cannot grant an ambiguous session.
    writeWorkspaces({ w1: ws(['shared']), w2: ws(['shared']) })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 2, mode: 'all' }), { ok: true, rev: 3, mode: 'all', sessionIds: [] })
    assert.equal(policy.allows('shared'), false)
    assert.equal(policy.allows('ghost'), false)

    // Back to a unique member: legacy/default rules apply again with no stale cache.
    writeWorkspaces({ w1: ws(['shared']), w2: ws(['s3']) })
    assert.equal(policy.allows('shared'), true)
  })
})

test('get filters stale foreign session ids out of a selected policy', () => {
  withHome(({ home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1', 's2', 's3']), w2: ws(['s4']) })
    const policy = createWorkspaceChatPolicy({ home })
    assert.deepEqual(policy.set({ workspaceId: 'w2', rev: 0, mode: 'off' }), { ok: true, rev: 1, mode: 'off', sessionIds: [] })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 0, mode: 'selected', sessionIds: ['s1', 's2', 's3'] }), {
      ok: true, rev: 1, mode: 'selected', sessionIds: ['s1', 's2', 's3'],
    })
    assert.deepEqual(policy.get('w1').sessionIds, ['s1', 's2', 's3'])

    // s2 moved to another workspace, s3 vanished: neither identifier is returned by get.
    writeWorkspaces({ w1: ws(['s1']), w2: ws(['s4', 's2']) })
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 1, mode: 'selected', sessionIds: ['s1'] })
    assert.equal(JSON.stringify(policy.get('w1')).includes('s2'), false)
    assert.equal(JSON.stringify(policy.get('w1')).includes('s3'), false)
    assert.equal(policy.allows('s2'), false)
    assert.equal(policy.allows('s3'), false)

    // A now-ambiguous session is filtered too; the stored revision does not move on a read.
    writeWorkspaces({ w1: ws(['s1']), w2: ws(['s4', 's2', 's1']) })
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 1, mode: 'selected', sessionIds: [] })
    assert.equal(policy.allows('s1'), false)

    // Once unique again, the cleaned list can be saved over the same rev.
    writeWorkspaces({ w1: ws(['s1']), w2: ws(['s4', 's2']) })
    const cleaned = policy.get('w1')
    assert.deepEqual(cleaned.sessionIds, ['s1'])
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: cleaned.rev, mode: 'selected', sessionIds: cleaned.sessionIds }), {
      ok: true, rev: 2, mode: 'selected', sessionIds: ['s1'],
    })

    // A valid versioned file hand-edited with foreign ids still never echoes them.
    writeFileSync(storePath, JSON.stringify({ v: 1, workspaces: { w1: { rev: 5, mode: 'selected', sessionIds: ['s1', 's2', 'ghost'] }, w2: { rev: 1, mode: 'off', sessionIds: [] } } }))
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 5, mode: 'selected', sessionIds: ['s1'] })
    assert.deepEqual(policy.get('w2'), { ok: true, rev: 1, mode: 'off', sessionIds: [] })
  })
})

test('allows rejects a workspace whose normalized record has an error (pending mutation, invalid or missing environment)', () => {
  withHome(({ home, writeWorkspaces, ws }) => {
    const workspaceFile = join(home, 'storages', 'workspace.json')
    writeWorkspaces({ w1: ws(['s1']) })
    const policy = createWorkspaceChatPolicy({ home })
    assert.equal(policy.allows('s1'), true)

    // A pending workspace mutation marks the record with error 'pending-mutation'.
    writeFileSync(workspaceFile, JSON.stringify({
      global: { pendingMutation: { operation: 'delete', workspaceId: 'w1' } },
      tables: { workspaces: { w1: ws(['s1']) } },
    }))
    assert.equal(policy.allows('s1'), false, 'pending mutation never grants')
    assert.equal(policy.set({ workspaceId: 'w1', rev: 0, mode: 'all' }).ok, true)
    assert.equal(policy.allows('s1'), false, 'even an all policy cannot grant a workspace in error')

    const v3 = (environments, workspaces = { w3: { title: 'V3', sessionIds: ['s3'], defaultEnvironmentId: 'env-1' } }) => JSON.stringify({
      unit: { name: 'workspace', version: 3 },
      tables: { workspaces, environments },
    })
    // A valid v3 environment (an absolute existing directory) is usable.
    writeFileSync(workspaceFile, v3({ 'env-1': { resources: [{ kind: 'dir', path: home }] } }))
    assert.equal(policy.allows('s3'), true)
    // Missing environment: error 'environment-missing'.
    writeFileSync(workspaceFile, v3({}))
    assert.equal(policy.allows('s3'), false, 'missing environment never grants')
    assert.deepEqual(policy.set({ workspaceId: 'w3', rev: 0, mode: 'selected', sessionIds: ['s3'] }), { ok: false, error: 'foreign-session' })
    // Empty resources or a non-directory resource: error 'environment-invalid'.
    writeFileSync(workspaceFile, v3({ 'env-1': { resources: [] } }))
    assert.equal(policy.allows('s3'), false, 'invalid environment (empty resources) never grants')
    writeFileSync(workspaceFile, v3({ 'env-1': { resources: [{ kind: 'file', path: home }] } }))
    assert.equal(policy.allows('s3'), false, 'invalid environment (non-dir resource) never grants')
    // A relative path is not a valid owned directory: error 'environment-invalid'.
    writeFileSync(workspaceFile, v3({ 'env-1': { resources: [{ kind: 'dir', path: 'relative/folder' }] } }))
    assert.equal(policy.allows('s3'), false)
    // Two workspaces claiming the same environment: both are in error ('environment-shared').
    writeFileSync(workspaceFile, v3(
      { 'env-1': { resources: [{ kind: 'dir', path: home }] } },
      {
        w3: { title: 'V3', sessionIds: ['s3'], defaultEnvironmentId: 'env-1' },
        w4: { title: 'V4', sessionIds: ['s4'], defaultEnvironmentId: 'env-1' },
      },
    ))
    assert.equal(policy.allows('s3'), false)
    assert.equal(policy.allows('s4'), false)
    // Back to a valid unique environment: usable again (no stale denial).
    writeFileSync(workspaceFile, v3({ 'env-1': { resources: [{ kind: 'dir', path: home }] } }))
    assert.equal(policy.allows('s3'), true)
  })
})

test('a damaged policy fails closed, is never overwritten, and a repaired file is read again', () => {
  withHome(({ home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1', 's2']) })
    const policy = createWorkspaceChatPolicy({ home })
    assert.equal(policy.set({ workspaceId: 'w1', rev: 0, mode: 'selected', sessionIds: ['s1'] }).ok, true)
    const good = readFileSync(storePath, 'utf8')
    const badFiles = [
      '',
      'not json',
      'null',
      '[]',
      '{}',
      JSON.stringify({ v: 2, workspaces: {} }),
      JSON.stringify({ v: 1 }),
      JSON.stringify({ v: 1, workspaces: [] }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: -1, mode: 'all', sessionIds: [] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'weird', sessionIds: [] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'selected', sessionIds: 's1' } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'selected', sessionIds: ['s1', 's1'] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'all', sessionIds: ['s1'] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'selected', sessionIds: ['s1'], extra: true } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'off', sessionIds: [] } }, extra: true }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'selected', sessionIds: [''] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, mode: 'selected', sessionIds: ['bad\u0000id'] } } }),
    ]
    for (const bad of badFiles) {
      writeFileSync(storePath, bad)
      assert.deepEqual(policy.get('w1'), { ok: false, error: 'store-unreadable' }, 'get refuses: ' + bad.slice(0, 80))
      assert.equal(policy.allows('s1'), false, 'allows denies: ' + bad.slice(0, 80))
      assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 1, mode: 'off' }), { ok: false, error: 'store-unreadable' }, 'set refuses: ' + bad.slice(0, 80))
      assert.equal(readFileSync(storePath, 'utf8'), bad, 'a damaged file is never overwritten')
    }
    assert.deepEqual(readdirSync(join(home, 'kybernos')).filter((name) => name.includes('.tmp')), [], 'no temporary file is left behind')

    // No cache: repairing the file restores reads at once.
    writeFileSync(storePath, good)
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 1, mode: 'selected', sessionIds: ['s1'] })
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), false)

    // A deleted store returns to the legacy default.
    unlinkSync(storePath)
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 0, mode: 'all', sessionIds: [] })
    assert.equal(policy.allows('s2'), true)
  })
})

test('symlinked policy files or directories are refused without following or writing outside', () => {
  withHome(({ root, home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']) })
    const policy = createWorkspaceChatPolicy({ home })
    const outside = join(root, 'outside-policy.json')
    const targetText = JSON.stringify({ v: 1, workspaces: { w1: { rev: 5, mode: 'off', sessionIds: [] } } }) + '\n'
    writeFileSync(outside, targetText)
    mkdirSync(join(home, 'kybernos'), { recursive: true })
    symlinkSync(outside, storePath)
    assert.deepEqual(policy.get('w1'), { ok: false, error: 'store-unreadable' })
    assert.equal(policy.allows('s1'), false)
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 5, mode: 'all' }), { ok: false, error: 'store-unreadable' })
    assert.equal(readFileSync(outside, 'utf8'), targetText, 'the symlink target is untouched')
    assert.equal(lstatSync(storePath).isSymbolicLink(), true)

    unlinkSync(storePath)
    rmSync(join(home, 'kybernos'), { recursive: true, force: true })
    const outsideDir = join(root, 'outside-kybernos')
    mkdirSync(outsideDir)
    symlinkSync(outsideDir, join(home, 'kybernos'))
    assert.deepEqual(policy.get('w1'), { ok: false, error: 'store-unreadable' })
    assert.equal(policy.allows('s1'), false)
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 0, mode: 'off' }), { ok: false, error: 'store-unreadable' })
    assert.deepEqual(readdirSync(outsideDir), [], 'nothing is written through the symlinked directory')
  })
})

test('the store is private, versioned, atomic, preserves other policies and reads fresh every call', () => {
  withHome(({ root, home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']), w2: ws(['s2']) })
    const policy = createWorkspaceChatPolicy({ home })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 0, mode: 'selected', sessionIds: ['s1'] }), { ok: true, rev: 1, mode: 'selected', sessionIds: ['s1'] })

    assert.equal(statSync(storePath).mode & 0o077, 0, 'policy file has no group/other permission')
    assert.equal(statSync(join(home, 'kybernos')).mode & 0o077, 0, 'private policy directory is 0700')
    assert.deepEqual(JSON.parse(readFileSync(storePath, 'utf8')), {
      v: 1,
      workspaces: { w1: { rev: 1, mode: 'selected', sessionIds: ['s1'] } },
    })
    assert.deepEqual(readdirSync(join(home, 'kybernos')).filter((name) => name.includes('.tmp')), [], 'no temporary file remains')

    // External updates are seen on the next call (no cached policy / revision).
    writeFileSync(storePath, JSON.stringify({ v: 1, workspaces: { w1: { rev: 7, mode: 'off', sessionIds: [] } } }))
    assert.equal(policy.allows('s1'), false)
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 7, mode: 'off', sessionIds: [] })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 1, mode: 'all' }), { ok: false, error: 'changed' })
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 7, mode: 'all' }), { ok: true, rev: 8, mode: 'all', sessionIds: [] })

    // Another workspace's policy is preserved.
    assert.deepEqual(policy.set({ workspaceId: 'w2', rev: 0, mode: 'off' }), { ok: true, rev: 1, mode: 'off', sessionIds: [] })
    const saved = JSON.parse(readFileSync(storePath, 'utf8'))
    assert.deepEqual(saved.workspaces.w1, { rev: 8, mode: 'all', sessionIds: [] })
    assert.deepEqual(saved.workspaces.w2, { rev: 1, mode: 'off', sessionIds: [] })
    assert.equal(policy.allows('s1'), true)
    assert.equal(policy.allows('s2'), false)

    // A symlinked home directory is only the resolution anchor: the store stays under its real directory.
    const linkedHome = join(root, 'linked-home')
    symlinkSync(home, linkedHome, 'dir')
    const viaLink = createWorkspaceChatPolicy({ home: linkedHome })
    assert.deepEqual(viaLink.get('w1'), { ok: true, rev: 8, mode: 'all', sessionIds: [] })
    assert.equal(viaLink.allows('s2'), false)

    const invalid = createWorkspaceChatPolicy({ home: '' })
    assert.deepEqual(invalid.get('w1'), { ok: false, error: 'invalid-home' })
    assert.equal(invalid.allows('s1'), false)
    assert.deepEqual(invalid.set({ workspaceId: 'w1', rev: 0, mode: 'off' }), { ok: false, error: 'invalid-home' })
  })
})

test('a missing or damaged DSH workspace registry fails closed and never creates the store', () => {
  withHome(({ home, storePath, ws }) => {
    const policy = createWorkspaceChatPolicy({ home })
    assert.deepEqual(policy.get('w1'), { ok: false, error: 'unknown-workspace' })
    assert.equal(policy.allows('s1'), false)
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 0, mode: 'all' }), { ok: false, error: 'unknown-workspace' })

    writeFileSync(join(home, 'storages', 'workspace.json'), '{broken')
    assert.deepEqual(policy.get('w1'), { ok: false, error: 'store-unreadable' })
    assert.equal(policy.allows('s1'), false)
    assert.deepEqual(policy.set({ workspaceId: 'w1', rev: 0, mode: 'all' }), { ok: false, error: 'store-unreadable' })
    assert.equal(existsSync(storePath), false)
    assert.equal(existsSync(join(home, 'kybernos')), false)

    writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: ws(['s1']) } } }))
    assert.deepEqual(policy.get('w1'), { ok: true, rev: 0, mode: 'all', sessionIds: [] })
    assert.equal(policy.allows('s1'), true)
  })
})

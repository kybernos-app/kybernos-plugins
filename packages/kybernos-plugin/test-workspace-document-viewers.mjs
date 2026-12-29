// Workspace document viewers: private atomic versioned policy, host-directory
// additions, team matching, owner offline clearing, live membership/team
// checks, revisions, corruption and symlink refusal.
//   node packages/kybernos-plugin/test-workspace-document-viewers.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDocumentViewers } from './workspace-document-viewers.mjs'

const STORE = 'workspace-document-viewers.json'
const directory = (teamId = 'team-a', ids = ['user-1', 'user-2']) => ({
  teamId,
  members: ids.map((id, n) => ({ id, name: 'Viewer ' + String(n + 1) }))
})

function withHome (fn) {
  const root = mkdtempSync(join(tmpdir(), 'kb-ws-doc-viewers-'))
  const home = join(root, 'home')
  mkdirSync(join(home, 'storages'), { recursive: true })
  const storePath = join(home, 'kybernos', STORE)
  const writeWorkspaces = (table, extra = {}) => writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ ...extra, tables: { workspaces: table } }))
  const ws = (sessions, title = 'Workspace') => ({ title, sessionIds: sessions, path: home })
  try {
    return fn({ root, home, storePath, writeWorkspaces, ws })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('defaults, unknown workspaces and invalid homes never create the store', () => {
  withHome(({ home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1'], 'A'), w2: ws(['s2'], 'B') })
    const viewers = createDocumentViewers({ home })
    assert.deepEqual(viewers.get('w1'), { ok: true, rev: 0, teamId: null, viewerIds: [] })
    assert.deepEqual(viewers.get('w2'), { ok: true, rev: 0, teamId: null, viewerIds: [] })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
    assert.deepEqual(viewers.get('missing'), { ok: false, error: 'unknown-workspace' })
    assert.deepEqual(viewers.get(''), { ok: false, error: 'unknown-workspace' })
    assert.deepEqual(viewers.get('__proto__'), { ok: false, error: 'unknown-workspace' })
    assert.equal(existsSync(storePath), false)
    assert.equal(existsSync(join(home, 'kybernos')), false, 'reads create nothing')

    const first = viewers.get('w1')
    first.viewerIds.push('user-1')
    assert.deepEqual(viewers.get('w1').viewerIds, [], 'callers cannot mutate stored state')
    assert.deepEqual(createDocumentViewers({ home: '' }).get('w1'), { ok: false, error: 'invalid-home' })
    assert.equal(createDocumentViewers({ home: '' }).allows('w1', 'user-1', directory()), false)
    assert.deepEqual(createDocumentViewers({ home: '' }).set({ workspaceId: 'w1', rev: 0, teamId: null, viewerIds: [] }), { ok: false, error: 'invalid-home' })
  })
})

test('additions require a team-matched host directory and known member ids; revisions are strict', () => {
  withHome(({ home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']) })
    const viewers = createDocumentViewers({ home })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: 'team-a', viewerIds: ['user-1'] }, directory()), { ok: false, error: 'changed' })
    for (const badRev of [-1, 1.5, '0', null, undefined]) {
      assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: badRev, teamId: 'team-a', viewerIds: ['user-1'] }, directory()), { ok: false, error: 'bad-rev' })
    }
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: null, viewerIds: ['user-1'] }, directory()), { ok: false, error: 'bad-viewer-ids' })
    for (const badIds of [null, 'user-1', [null], [42], [''], ['bad\u0000id'], ['__proto__']]) {
      assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: badIds }, directory()), { ok: false, error: 'bad-viewer-ids' })
    }
    for (const badTeam of [undefined, 42, '', 'bad\u0000team', '__proto__']) {
      assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: badTeam, viewerIds: [] }, directory()), { ok: false, error: 'bad-team' })
    }
    for (const bad of [null, [], 'x', 42]) assert.deepEqual(viewers.set(bad, directory()), { ok: false, error: 'bad-request' })
    assert.deepEqual(viewers.set({ workspaceId: 'missing', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, directory()), { ok: false, error: 'unknown-workspace' })

    // No directory, malformed directory, wrong team and unknown ids never grant.
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }), { ok: false, error: 'directory-required' })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, null), { ok: false, error: 'directory-required' })
    for (const badDir of [{}, { teamId: 'team-a' }, { teamId: 'team-a', members: 'x' }, { teamId: 'team-a', members: [{ id: 'user-1' }] }, { teamId: 'team-a', members: [{ id: 'user-1', name: 'A' }, { id: 'user-1', name: 'B' }] }]) {
      assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, badDir), { ok: false, error: 'bad-directory' })
    }
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, directory('team-b')), { ok: false, error: 'team-mismatch' })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1', 'ghost'] }, directory('team-a', ['user-1', 'user-2'])), { ok: false, error: 'unknown-viewer' })
    assert.equal(existsSync(storePath), false, 'a refused first write creates no store')

    const first = viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1', 'user-2', 'user-1'] }, directory())
    assert.deepEqual(first, { ok: true, rev: 1, teamId: 'team-a', viewerIds: ['user-1', 'user-2'] })
    assert.deepEqual(viewers.get('w1'), first)
    assert.equal(viewers.allows('w1', 'user-1', directory()), true)
    assert.equal(viewers.allows('w1', 'user-2', directory()), true)

    // A stale revision changes nothing.
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-b', viewerIds: ['user-1'] }, directory('team-b')), { ok: false, error: 'changed' })
    assert.deepEqual(viewers.get('w1'), first)

    // Removing one or all existing viewers works with no directory (offline).
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: 'team-a', viewerIds: ['user-2'] }), { ok: true, rev: 2, teamId: 'team-a', viewerIds: ['user-2'] })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
    assert.equal(viewers.allows('w1', 'user-2', directory()), true)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 2, teamId: null, viewerIds: [] }), { ok: true, rev: 3, teamId: null, viewerIds: [] })
    assert.deepEqual(viewers.get('w1'), { ok: true, rev: 3, teamId: null, viewerIds: [] })
    assert.equal(viewers.allows('w1', 'user-2', directory()), false)

    // Adding to an existing grant needs only the additions validated by the matching directory.
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 3, teamId: 'team-a', viewerIds: ['user-1'] }, directory()), { ok: true, rev: 4, teamId: 'team-a', viewerIds: ['user-1'] })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 4, teamId: 'team-a', viewerIds: ['user-1', 'user-2'] }), { ok: false, error: 'directory-required' })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 4, teamId: 'team-a', viewerIds: ['user-1', 'user-2'] }, directory('team-a', ['user-1'])), { ok: false, error: 'unknown-viewer' })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 4, teamId: 'team-a', viewerIds: ['user-1', 'user-2'] }, directory()), { ok: true, rev: 5, teamId: 'team-a', viewerIds: ['user-1', 'user-2'] })
  })
})

test('team changes require the new team directory; owner clearing all is offline-safe', () => {
  withHome(({ home, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']) })
    const viewers = createDocumentViewers({ home })
    assert.equal(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, directory()).ok, true)
    // Same viewer id in a new team is an addition: the old grant does not carry over.
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: 'team-b', viewerIds: ['user-1'] }), { ok: false, error: 'directory-required' })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: 'team-b', viewerIds: ['user-1'] }, directory()), { ok: false, error: 'team-mismatch' })
    const switched = viewers.set({ workspaceId: 'w1', rev: 1, teamId: 'team-b', viewerIds: ['user-1'] }, directory('team-b'))
    assert.deepEqual(switched, { ok: true, rev: 2, teamId: 'team-b', viewerIds: ['user-1'] })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false, 'old team no longer matches')
    assert.equal(viewers.allows('w1', 'user-1', directory('team-b')), true)
    // Owner clearing all works with no directory and with an unusable/mismatched directory.
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 2, teamId: null, viewerIds: [] }), { ok: true, rev: 3, teamId: null, viewerIds: [] })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 3, teamId: 'team-a', viewerIds: ['user-1'] }, directory()).ok, true)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 4, teamId: null, viewerIds: [] }, null), { ok: true, rev: 5, teamId: null, viewerIds: [] })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 5, teamId: 'team-a', viewerIds: ['user-1'] }, directory()).ok, true)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 6, teamId: null, viewerIds: [] }, { teamId: 'other', members: 'bad' }), { ok: true, rev: 7, teamId: null, viewerIds: [] })
  })
})

test('allows checks valid workspace membership, stored grant and matching active team', () => {
  withHome(({ home, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']), w2: ws(['s2']) })
    const viewers = createDocumentViewers({ home })
    viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, directory())
    const dir = directory()
    assert.equal(viewers.allows('w1', 'user-1', dir), true)
    assert.equal(viewers.allows('w1', 'user-2', dir), false, 'no grant')
    assert.equal(viewers.allows('w1', 'ghost', dir), false)
    assert.equal(viewers.allows('w2', 'user-1', dir), false, 'no policy on w2')
    assert.equal(viewers.allows('missing', 'user-1', dir), false)
    assert.equal(viewers.allows('w1', '', dir), false)
    assert.equal(viewers.allows('w1', 'user-1', null), false)
    assert.equal(viewers.allows('w1', 'user-1', directory('team-b')), false, 'team mismatch')
    assert.equal(viewers.allows('w1', 'user-1', directory('team-a', ['user-2'])), false, 'person removed from active team')
    assert.equal(viewers.allows('w1', 'user-1', { teamId: 'team-a', members: [{ id: 'user-1' }] }), false, 'malformed directory')

    // Pending mutation or invalid record fails closed.
    const validFile = readFileSync(join(home, 'storages', 'workspace.json'), 'utf8')
    writeWorkspaces({ w1: ws(['s1']) }, { global: { pendingMutation: { operation: 'delete', workspaceId: 'w1' } } })
    assert.equal(viewers.allows('w1', 'user-1', dir), false)
    assert.deepEqual(viewers.get('w1'), { ok: false, error: 'unknown-workspace' })
    writeFileSync(join(home, 'storages', 'workspace.json'), validFile)
    assert.equal(viewers.allows('w1', 'user-1', dir), true, 'returning to a valid workspace restores the live check')

    const v3 = (environments) => JSON.stringify({
      unit: { name: 'workspace', version: 3 },
      tables: {
        workspaces: { w3: { title: 'V3', sessionIds: ['s3'], defaultEnvironmentId: 'env-1' } },
        environments
      }
    })
    writeFileSync(join(home, 'storages', 'workspace.json'), v3({ 'env-1': { resources: [{ kind: 'dir', path: home }] } }))
    assert.deepEqual(viewers.set({ workspaceId: 'w3', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, dir), { ok: true, rev: 1, teamId: 'team-a', viewerIds: ['user-1'] })
    assert.equal(viewers.allows('w3', 'user-1', dir), true, 'valid v3 workspace works')
    writeFileSync(join(home, 'storages', 'workspace.json'), v3({}))
    assert.equal(viewers.allows('w3', 'user-1', dir), false, 'missing v3 environment fails closed')
    assert.deepEqual(viewers.get('w3'), { ok: false, error: 'unknown-workspace' })
    writeFileSync(join(home, 'storages', 'workspace.json'), validFile)

    // Removing the grant stops allows immediately.
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: 'team-a', viewerIds: [] }), { ok: true, rev: 2, teamId: 'team-a', viewerIds: [] })
    assert.equal(viewers.allows('w1', 'user-1', dir), false)
  })
})

test('corrupt or wrong-version stores fail closed and are never overwritten; stale revisions are refused', () => {
  withHome(({ home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']) })
    const viewers = createDocumentViewers({ home })
    const good = viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, directory())
    assert.equal(good.ok, true)
    const goodText = readFileSync(storePath, 'utf8')
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: null, viewerIds: [] }), { ok: false, error: 'changed' })
    const badFiles = [
      '',
      'not json',
      'null',
      '[]',
      '{}',
      JSON.stringify({ v: 2, workspaces: {} }),
      JSON.stringify({ v: 1 }),
      JSON.stringify({ v: 1, workspaces: [] }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: -1, teamId: null, viewerIds: [] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, teamId: 42, viewerIds: [] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, teamId: 'team-a', viewerIds: 'user-1' } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, teamId: 'team-a', viewerIds: ['user-1', 'user-1'] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, teamId: null, viewerIds: ['user-1'] } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, teamId: 'team-a', viewerIds: ['user-1'], name: 'Ada' } } }),
      JSON.stringify({ v: 1, workspaces: { w1: { rev: 1, teamId: 'team-a', viewerIds: ['user-1'] } }, extra: true })
    ]
    for (const bad of badFiles) {
      writeFileSync(storePath, bad)
      assert.deepEqual(viewers.get('w1'), { ok: false, error: 'store-unreadable' }, 'get refuses: ' + bad.slice(0, 70))
      assert.equal(viewers.allows('w1', 'user-1', directory()), false, 'allows denies: ' + bad.slice(0, 70))
      assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: null, viewerIds: [] }), { ok: false, error: 'store-unreadable' }, 'set refuses: ' + bad.slice(0, 70))
      assert.equal(readFileSync(storePath, 'utf8'), bad, 'damaged store is never overwritten')
    }
    assert.deepEqual(readdirSync(join(home, 'kybernos')).filter((name) => name.includes('.tmp')), [], 'no temp file left behind')
    writeFileSync(storePath, goodText)
    assert.deepEqual(viewers.get('w1'), good)
    assert.equal(viewers.allows('w1', 'user-1', directory()), true)
    unlinkSync(storePath)
    assert.deepEqual(viewers.get('w1'), { ok: true, rev: 0, teamId: null, viewerIds: [] })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
  })
})

test('symlinked stores or directories are refused without following or writing outside', () => {
  withHome(({ root, home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']) })
    const viewers = createDocumentViewers({ home })
    const outside = join(root, 'outside-viewers.json')
    const targetText = JSON.stringify({ v: 1, workspaces: { w1: { rev: 5, teamId: 'team-a', viewerIds: ['user-1'] } } }) + '\n'
    writeFileSync(outside, targetText)
    mkdirSync(join(home, 'kybernos'), { recursive: true })
    symlinkSync(outside, storePath)
    assert.deepEqual(viewers.get('w1'), { ok: false, error: 'store-unreadable' })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 5, teamId: null, viewerIds: [] }), { ok: false, error: 'store-unreadable' })
    assert.equal(readFileSync(outside, 'utf8'), targetText, 'symlink target is untouched')
    assert.equal(lstatSync(storePath).isSymbolicLink(), true)

    unlinkSync(storePath)
    rmSync(join(home, 'kybernos'), { recursive: true, force: true })
    const outsideDir = join(root, 'outside-kybernos')
    mkdirSync(outsideDir)
    symlinkSync(outsideDir, join(home, 'kybernos'))
    assert.deepEqual(viewers.get('w1'), { ok: false, error: 'store-unreadable' })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: null, viewerIds: [] }), { ok: false, error: 'store-unreadable' })
    assert.deepEqual(readdirSync(outsideDir), [], 'nothing is written through the symlinked directory')
  })
})

test('the store is private, atomic, versioned, keeps only viewer ids and reads fresh every call', () => {
  withHome(({ root, home, storePath, writeWorkspaces, ws }) => {
    writeWorkspaces({ w1: ws(['s1']), w2: ws(['s2']) })
    const viewers = createDocumentViewers({ home })
    const dir = { teamId: 'team-a', members: [{ id: 'user-1', name: 'Synthetic Person', email: 'private@example.test' }] }
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: 'team-a', viewerIds: ['user-1'] }, dir), { ok: true, rev: 1, teamId: 'team-a', viewerIds: ['user-1'] })
    assert.equal(statSync(storePath).mode & 0o077, 0, 'store file has no group/other permission')
    assert.equal(statSync(join(home, 'kybernos')).mode & 0o077, 0, 'store directory is private')
    const json = readFileSync(storePath, 'utf8')
    assert.deepEqual(JSON.parse(json), { v: 1, workspaces: { w1: { rev: 1, teamId: 'team-a', viewerIds: ['user-1'] } } })
    assert.ok(!json.includes('Synthetic Person') && !json.includes('private@example.test'), 'only viewer ids are stored, no personal data')
    assert.deepEqual(readdirSync(join(home, 'kybernos')).filter((name) => name.includes('.tmp')), [], 'no temporary file remains')

    // External updates are seen on the next call (no cached record/revision).
    writeFileSync(storePath, JSON.stringify({ v: 1, workspaces: { w1: { rev: 7, teamId: 'team-a', viewerIds: ['user-1'] } } }))
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 1, teamId: null, viewerIds: [] }), { ok: false, error: 'changed' })
    assert.deepEqual(viewers.get('w1'), { ok: true, rev: 7, teamId: 'team-a', viewerIds: ['user-1'] })
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 7, teamId: null, viewerIds: [] }), { ok: true, rev: 8, teamId: null, viewerIds: [] })

    // Another workspace's policy is preserved.
    assert.deepEqual(viewers.set({ workspaceId: 'w2', rev: 0, teamId: 'team-a', viewerIds: ['user-2'] }, directory()), { ok: true, rev: 1, teamId: 'team-a', viewerIds: ['user-2'] })
    const saved = JSON.parse(readFileSync(storePath, 'utf8'))
    assert.deepEqual(saved.workspaces.w1, { rev: 8, teamId: null, viewerIds: [] })
    assert.deepEqual(saved.workspaces.w2, { rev: 1, teamId: 'team-a', viewerIds: ['user-2'] })

    // A symlinked home is only the resolution anchor: the store stays under its real directory.
    const linkedHome = join(root, 'linked-home')
    symlinkSync(home, linkedHome, 'dir')
    const viaLink = createDocumentViewers({ home: linkedHome })
    assert.deepEqual(viaLink.get('w2'), { ok: true, rev: 1, teamId: 'team-a', viewerIds: ['user-2'] })
    assert.equal(viaLink.allows('w2', 'user-2', directory()), true)
    assert.equal(viaLink.allows('w2', 'user-1', directory()), false)
  })
})

test('missing or damaged DSH workspace registry fails closed and never creates the store', () => {
  withHome(({ home, storePath, ws }) => {
    const viewers = createDocumentViewers({ home })
    assert.deepEqual(viewers.get('w1'), { ok: false, error: 'unknown-workspace' })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: null, viewerIds: [] }), { ok: false, error: 'unknown-workspace' })
    writeFileSync(join(home, 'storages', 'workspace.json'), '{broken')
    assert.deepEqual(viewers.get('w1'), { ok: false, error: 'store-unreadable' })
    assert.equal(viewers.allows('w1', 'user-1', directory()), false)
    assert.deepEqual(viewers.set({ workspaceId: 'w1', rev: 0, teamId: null, viewerIds: [] }), { ok: false, error: 'store-unreadable' })
    assert.equal(existsSync(storePath), false)
    assert.equal(existsSync(join(home, 'kybernos')), false)
    writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: ws(['s1']) } } }))
    assert.deepEqual(viewers.get('w1'), { ok: true, rev: 0, teamId: null, viewerIds: [] })
  })
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { seedWorkspace } from '../docker/seed-workspace.mjs'

const EMPTY = { unit: { name: 'workspace', version: 2 }, global: { initialized: true, workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [] }, tables: { workspaces: {} } }
const EMPTY_V3 = {
  unit: { name: 'workspace', version: 3 },
  global: { initialized: true, workspaceIds: [], archivedSessionIds: [], pinnedSessionIds: [] },
  tables: { workspaces: {}, environments: {} },
}
const fileWith = (doc) => { const f = join(mkdtempSync(join(tmpdir(), 'kb-ws-')), 'workspace.json'); writeFileSync(f, typeof doc === 'string' ? doc : JSON.stringify(doc)); return f }
const read = (f) => JSON.parse(readFileSync(f, 'utf8'))

test('the empty file DSH creates at first start gets one workspace', () => {
  const f = fileWith(EMPTY)
  assert.equal(seedWorkspace(f, '/home/node/workspace'), true)
  const doc = read(f)
  assert.equal(doc.global.workspaceIds.length, 1)
  const ws = doc.tables.workspaces[doc.global.workspaceIds[0]]
  assert.equal(ws.path, '/home/node/workspace')
  assert.equal(ws.title, 'workspace')
  assert.deepEqual(ws.sessionIds, [])
  assert.equal(doc.global.initialized, true, 'the rest of the file is kept')
})

test('a second run changes nothing', () => {
  const f = fileWith(EMPTY)
  seedWorkspace(f, '/home/node/workspace')
  const once = readFileSync(f, 'utf8')
  assert.equal(seedWorkspace(f, '/home/node/other'), false)
  assert.equal(readFileSync(f, 'utf8'), once)
})

test('a file that already has a workspace, another version, or no layout at all is left alone', () => {
  const withOne = { ...EMPTY, global: { ...EMPTY.global, workspaceIds: ['a'] }, tables: { workspaces: { a: { path: '/x' } } } }
  for (const doc of [withOne, { ...EMPTY, unit: { name: 'workspace', version: 4 } }, { ...EMPTY, unit: { name: 'other', version: 2 } }, {}, [], 'not json', '']) {
    const f = fileWith(doc)
    const before = readFileSync(f, 'utf8')
    assert.equal(seedWorkspace(f, '/home/node/workspace'), false)
    assert.equal(readFileSync(f, 'utf8'), before)
  }
})

test('a missing file does not throw', () => {
  assert.equal(seedWorkspace(join(tmpdir(), 'kb-ws-missing', 'workspace.json'), '/x'), false)
})

test('the empty v3 file DSH 0.4 creates gets one workspace and one owned environment', () => {
  const folder = join(mkdtempSync(join(tmpdir(), 'kb-ws-v3-')), 'workspace')
  mkdirSync(folder)
  const f = fileWith(EMPTY_V3)
  assert.equal(seedWorkspace(f, folder), true)
  const doc = read(f)
  assert.deepEqual(doc.unit, { name: 'workspace', version: 3 })
  assert.equal(doc.global.workspaceIds.length, 1)
  assert.equal(doc.global.initialized, true, 'the rest of the file is kept')
  const workspace = doc.tables.workspaces[doc.global.workspaceIds[0]]
  assert.equal(workspace.title, 'workspace')
  assert.deepEqual(workspace.sessionIds, [])
  assert.equal(typeof workspace.defaultEnvironmentId, 'string')
  assert.equal(Object.hasOwn(workspace, 'path'), false, 'a v3 record no longer carries a path')
  const environment = doc.tables.environments[workspace.defaultEnvironmentId]
  assert.equal(typeof environment, 'object')
  assert.deepEqual(environment.resources, [{ kind: 'dir', path: realpathSync(folder) }])
  assert.equal(environment.createdAt, workspace.createdAt)
  assert.equal(environment.updatedAt, workspace.updatedAt)
  assert.equal(Object.keys(doc.tables.environments).length, 1)
})

test('v3 seeding stores the physical directory and its real basename', () => {
  const root = mkdtempSync(join(tmpdir(), 'kb-ws-v3-link-'))
  const real = join(root, 'real-folder')
  const alias = join(root, 'alias')
  mkdirSync(real)
  symlinkSync(real, alias)
  const f = fileWith(EMPTY_V3)
  assert.equal(seedWorkspace(f, alias), true)
  const doc = read(f)
  const workspace = doc.tables.workspaces[doc.global.workspaceIds[0]]
  assert.equal(workspace.title, 'real-folder')
  assert.equal(doc.tables.environments[workspace.defaultEnvironmentId].resources[0].path, realpathSync(real))
})

test('v3 seeding is a no-op on a second run and refuses non-empty or incomplete v3 documents', () => {
  const folder = join(mkdtempSync(join(tmpdir(), 'kb-ws-v3-')), 'workspace')
  mkdirSync(folder)
  const f = fileWith(EMPTY_V3)
  assert.equal(seedWorkspace(f, folder), true)
  const once = readFileSync(f, 'utf8')
  assert.equal(seedWorkspace(f, folder), false)
  assert.equal(readFileSync(f, 'utf8'), once)

  const withOne = { ...EMPTY_V3, global: { ...EMPTY_V3.global, workspaceIds: ['a'] }, tables: { workspaces: { a: {} }, environments: { e: {} } } }
  const uninitialized = { ...EMPTY_V3, global: { ...EMPTY_V3.global, initialized: false } }
  const pending = { ...EMPTY_V3, global: { ...EMPTY_V3.global, pendingMutation: { operation: 'create', workspaceId: 'a' } } }
  const missingEnvironments = { unit: EMPTY_V3.unit, global: EMPTY_V3.global, tables: { workspaces: {} } }
  const nonEmptyEnvironments = { ...EMPTY_V3, tables: { workspaces: {}, environments: { stray: {} } } }
  for (const doc of [withOne, uninitialized, pending, missingEnvironments, nonEmptyEnvironments]) {
    const g = fileWith(doc)
    const before = readFileSync(g, 'utf8')
    assert.equal(seedWorkspace(g, folder), false)
    assert.equal(readFileSync(g, 'utf8'), before)
  }
})

test('v3 seeding refuses a folder that is missing or not a directory without changing the file', () => {
  const root = mkdtempSync(join(tmpdir(), 'kb-ws-v3-bad-'))
  const regularFile = join(root, 'not-a-directory')
  writeFileSync(regularFile, 'x')
  for (const folder of [join(root, 'missing'), regularFile]) {
    const f = fileWith(EMPTY_V3)
    const before = readFileSync(f, 'utf8')
    assert.equal(seedWorkspace(f, folder), false)
    assert.equal(readFileSync(f, 'utf8'), before)
  }
})

test('run as a script it seeds and says so; with no arguments it does nothing', () => {
  const f = fileWith(EMPTY)
  const script = new URL('../docker/seed-workspace.mjs', import.meta.url).pathname
  assert.match(execFileSync('node', [script, f, '/home/node/workspace'], { encoding: 'utf8' }), /first workspace: \/home\/node\/workspace/)
  assert.equal(execFileSync('node', [script], { encoding: 'utf8' }), '')
})

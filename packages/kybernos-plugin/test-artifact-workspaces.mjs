import assert from 'node:assert/strict'
import { artifactWorkspaces } from './artifact-workspaces.mjs'
const rows = ['a', 'b', 'c', 'missing'].map(id => ({ id, defaultEnvironmentId: id + '-env' }))
const registry = { list: () => rows, resolveBySession: id => id === 'second' ? rows[1] : undefined,
  environments: { mainDirectory: id => {
    if (id === 'missing-env') throw new Error('missing')
    return id === 'c-env' ? '/other' : '/shared'
  } } }
assert.equal(artifactWorkspaces(registry, 'second', '/different').own.id, 'b')
assert.equal(artifactWorkspaces(registry, null, '/shared').own, null)
assert.equal(artifactWorkspaces(registry, 'unknown', '/other').own, null)
assert.deepEqual(artifactWorkspaces(registry, null, '/other').unique.map(row => row.workspace.id), ['c'])
assert.equal(artifactWorkspaces({ list: () => [{ id: 'legacy', path: '/only' }] }, 'old', '/only').own.id, 'legacy')

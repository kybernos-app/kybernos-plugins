import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

{
  const root = mkdtempSync(join(tmpdir(), 'kb-artifacts-alias-'))
  try {
    const real = join(root, 'real')
    const alias = join(root, 'alias')
    const solo = join(root, 'solo')
    const soloAlias = join(root, 'solo-alias')
    mkdirSync(real)
    mkdirSync(solo)
    symlinkSync(real, alias)
    symlinkSync(solo, soloAlias)

    const v2Rows = [{ id: 'real', path: real + '/' }, { id: 'alias', path: alias }]
    const v2 = artifactWorkspaces({ list: () => v2Rows }, null, alias)
    assert.equal(v2.own, null)
    assert.deepEqual(v2.unique, [])

    const v3Rows = [{ id: 'env-real', defaultEnvironmentId: 'e-real' }, { id: 'env-alias', defaultEnvironmentId: 'e-alias' }]
    const v3Registry = {
      list: () => v3Rows,
      environments: { mainDirectory: id => id === 'e-real' ? real + '/' : alias },
    }
    const v3 = artifactWorkspaces(v3Registry, null, real + '/')
    assert.equal(v3.own, null)
    assert.deepEqual(v3.unique, [])

    const soloRes = artifactWorkspaces({ list: () => [{ id: 'solo', path: solo }] }, null, soloAlias + '/')
    assert.equal(soloRes.own?.id, 'solo')
    assert.deepEqual(soloRes.unique.map(row => row.workspace.id), ['solo'])
    assert.equal(soloRes.unique[0].path, solo)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

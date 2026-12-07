// Workspace context: the folders of a workspace (first = default), private store and prompt block.   node packages/kybernos-plugin/test-workspace-context.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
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
} finally { rmSync(home, { recursive: true, force: true }) }

console.log('\n' + pass + ' checks passed')

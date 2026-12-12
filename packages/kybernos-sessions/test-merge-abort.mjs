// GAP-PLUG-3b (recette 2026-12-12): a local merge git refuses on a conflict left the MAIN folder half merged (MERGE_HEAD, conflict markers),
// and the next commit or close there met that tree. The merge we started is now aborted; a merge somebody already had in progress is left alone.
//
//   node packages/kybernos-sessions/test-merge-abort.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commiter } from './index.js'

const g = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
const root = mkdtempSync(join(tmpdir(), 'kb-merge-abort-'))
try {
  const main = join(root, 'repo')
  execFileSync('git', ['init', '-q', '-b', 'main', main])
  g(main, 'config', 'user.email', 't@example.test'); g(main, 'config', 'user.name', 'T')
  writeFileSync(join(main, 'README.md'), 'base\n'); g(main, 'add', '.'); g(main, 'commit', '-qm', 'base')
  const wt = join(main, '.worktrees', 'a')
  g(main, 'worktree', 'add', '-q', '-b', 'a', wt)
  writeFileSync(join(wt, 'README.md'), 'from a\n'); g(wt, 'commit', '-qam', 'a')
  writeFileSync(join(main, 'README.md'), 'from main\n'); g(main, 'commit', '-qam', 'main')

  const r = await commiter({ chemin: wt, exec: true, pousser: false })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'merge-refused')
  assert.equal(existsSync(join(main, '.git', 'MERGE_HEAD')), false, 'the main folder is not left half merged')
  assert.equal(readFileSync(join(main, 'README.md'), 'utf8'), 'from main\n')
  assert.equal(g(main, 'status', '--porcelain', '--untracked-files=no').trim(), '')

  // A merge the person already had in progress in the main folder is theirs: it is not aborted.
  g(main, 'branch', 'b', 'HEAD~1'); g(main, 'checkout', '-q', 'b')
  writeFileSync(join(main, 'README.md'), 'from b\n'); g(main, 'commit', '-qam', 'b'); g(main, 'checkout', '-q', 'main')
  try { g(main, 'merge', 'b') } catch {}
  assert.equal(existsSync(join(main, '.git', 'MERGE_HEAD')), true)
  const again = await commiter({ chemin: wt, exec: true, pousser: false })
  assert.equal(again.ok, false)
  assert.equal(existsSync(join(main, '.git', 'MERGE_HEAD')), true, "somebody's own merge is left as it was")
  console.log('merge-abort: ok')
} finally {
  rmSync(root, { recursive: true, force: true })
}

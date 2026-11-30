#!/usr/bin/env node
// Regression tests for scripts/worktree-clean.sh:
// 1. A worktree matched early in large lsof output stays kept (no pipefail + grep -q SIGPIPE bug).
// 2. Prefix-similar worktree names do not falsely keep an unused sibling.
// 3. Locked worktrees stay kept.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(REPO, 'scripts', 'worktree-clean.sh')

const root = realpathSync(mkdtempSync(join(tmpdir(), 'wt-clean-test-')))
try {
  const repoDir = join(root, 'repo')
  const binDir = join(root, 'bin')
  const fakeHome = join(root, 'home')
  execFileSync('mkdir', ['-p', repoDir, binDir, fakeHome])

  const git = (...args) => execFileSync('git', ['-C', repoDir, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com'
    }
  }).toString('utf8')

  git('init', '-b', 'dev')
  writeFileSync(join(repoDir, 'README.md'), 'hello\n')
  git('add', 'README.md')
  git('commit', '-m', 'init')

  const wtBusy = join(root, 'wt-busy')
  const wtBusyPrefix = join(root, 'wt')
  const wtLocked = join(root, 'wt-locked')
  git('worktree', 'add', wtBusy, '-b', 'br-busy', 'dev')
  git('worktree', 'add', wtBusyPrefix, '-b', 'br-prefix', 'dev')
  git('worktree', 'add', wtLocked, '-b', 'br-locked', 'dev')
  git('worktree', 'lock', wtLocked)

  // Fake lsof emitting wtBusy on line 2 followed by >200 KB of padding:
  // the old `lsof | grep -q` pipeline triggered SIGPIPE (exit 141) under pipefail.
  const lsofShim = join(binDir, 'lsof')
  const shimBody = `#!/usr/bin/env bash
printf 'p100\\nfcwd\\nn%s\\n' ${JSON.stringify(wtBusy)}
awk 'BEGIN { for (i = 0; i < 4000; i++) printf "p%d\\nfcwd\\nn/tmp/other-dir-%05d-padding-to-exceed-pipe-buffer\\n", i+200, i }'
`
  writeFileSync(lsofShim, shimBody)
  chmodSync(lsofShim, 0o755)

  const env = { ...process.env, PATH: `${binDir}:${process.env.PATH}`, HOME: fakeHome }
  const dryOut = execFileSync('bash', [SCRIPT, '--base', 'dev'], { cwd: repoDir, env, encoding: 'utf8' })

  assert.match(dryOut, /keep\s+wt-busy\s+a process is working in it/, `busy worktree must be kept:\n${dryOut}`)
  assert.match(dryOut, /REMOVE\s+wt\s+\(br-prefix\)/, `prefix sibling must not be kept:\n${dryOut}`)
  assert.match(dryOut, /keep\s+wt-locked\s+locked/, `locked worktree must be kept:\n${dryOut}`)
  assert.match(dryOut, /1 worktree\(s\) and 1 branch\(es\) can go\./, `expected exactly 1 removable:\n${dryOut}`)

  execFileSync('bash', [SCRIPT, '--base', 'dev', '--apply'], { cwd: repoDir, env, encoding: 'utf8' })
  assert.equal(existsSync(wtBusy), true, 'busy worktree must still exist after --apply')
  assert.equal(existsSync(wtLocked), true, 'locked worktree must still exist after --apply')
  assert.equal(existsSync(wtBusyPrefix), false, 'unused prefix worktree must be removed after --apply')

  console.log('OK: worktree-clean regression tests passed')
} finally {
  rmSync(root, { recursive: true, force: true })
}

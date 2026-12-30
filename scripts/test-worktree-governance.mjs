// Worktree governance: board, leases, WIP limit, merge lock and the full-gate dev merge, all in disposable repositories.
//   node scripts/test-worktree-governance.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { summarizeGateRun } from './dev-merge.mjs'
import { GATE_CERTIFICATE_TTL_MS, WIP_LIMIT, board, claimWorktree, devMerge, gateEnvironment, listWorktrees, newWorktree, readLease, releaseWorktree, repoInfo, verifyGateCertificate } from './worktree-governance.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const HOUR = 3600 * 1000
let checks = 0
const ok = (label, fn) => { try { fn(); checks += 1; console.log('  ok   ' + label) } catch (e) { console.log('  FAIL ' + label + ' — ' + (e && e.stack || e)); throw e } }

const root = realpathSync(mkdtempSync(join(tmpdir(), 'wt-governance-test-')))
try {
  const repo = join(root, 'repo')
  mkdirSync(repo, { recursive: true })
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  git(repo, 'init', '-b', 'dev')
  git(repo, 'config', 'user.name', 'Test')
  git(repo, 'config', 'user.email', 'test@example.com')
  writeFileSync(join(repo, 'README.md'), 'hello\n')
  git(repo, 'add', 'README.md')
  git(repo, 'commit', '-m', 'init')
  const now = Date.parse('2026-12-29T12:00:00Z')

  console.log('── board and leases ──')
  ok('an empty repository has only main, WIP 0 and no lease', () => {
    const b = board(repo, { now })
    assert.equal(b.ok, true)
    assert.equal(b.worktrees.length, 1)
    assert.equal(b.worktrees[0].isMain, true)
    assert.equal(b.wip.active, 0)
    assert.equal(b.wip.limit, WIP_LIMIT)
  })

  const made = {}
  ok('new worktrees are cut from dev with a lease, and the fourth is refused at WIP ' + WIP_LIMIT, () => {
    made.one = newWorktree(repo, { branch: 'feat/one', owner: 'alice', objective: 'First feature', now })
    made.two = newWorktree(repo, { branch: 'feat/two', owner: 'bob', objective: 'Second feature', now })
    made.three = newWorktree(repo, { branch: 'feat/three', owner: 'carol', objective: 'Third feature', now })
    assert.equal(made.one.ok, true); assert.equal(made.one.path, join(repo, '.worktrees', 'feat-one'))
    assert.equal(existsSync(made.one.path), true)
    assert.equal(existsSync(join(repo, '.worktrees', '.coordination', encodeURIComponent('feat/one') + '.json')), true)
    const fourth = newWorktree(repo, { branch: 'feat/four', owner: 'dave', objective: 'Fourth', now })
    assert.equal(fourth.ok, false); assert.equal(fourth.error, 'wip_limit')
    assert.equal(existsSync(join(repo, '.worktrees', 'feat-four')), false)
    const b = board(repo, { now })
    assert.equal(b.wip.active, 3); assert.equal(b.wip.over, false)
    assert.deepEqual(b.wip.branches.sort(), ['feat/one', 'feat/three', 'feat/two'])
    assert.equal(b.worktrees.find((w) => w.name === 'feat-one').lease.owner, 'alice')
  })

  ok("another owner cannot steal a live lease; releasing it frees the worktree for a new owner", () => {
    const steal = claimWorktree(repo, { branch: 'feat/two', owner: 'dave', objective: 'Steal', now })
    assert.equal(steal.ok, false); assert.equal(steal.error, 'leased')
    assert.equal(releaseWorktree(repo, { branch: 'feat/two', note: 'handoff', now }).ok, true)
    const claimed = claimWorktree(repo, { branch: 'feat/two', owner: 'dave', objective: 'Take over', now })
    assert.equal(claimed.ok, true); assert.equal(claimed.lease.owner, 'dave')
    assert.equal(readLease(repoInfo(repo), 'feat/two').objective, 'Take over')
  })

  ok('an expired lease may be taken over and a new worktree is allowed once a slot is free', () => {
    assert.equal(releaseWorktree(repo, { branch: 'feat/three', now }).ok, true)
    const three = newWorktree(repo, { branch: 'feat/four', owner: 'eve', objective: 'Fourth', now })
    assert.equal(three.ok, true)
    const later = now + 25 * HOUR
    const takeover = claimWorktree(repo, { branch: 'feat/four', owner: 'frank', objective: 'After expiry', now: later })
    assert.equal(takeover.ok, true)
    assert.equal(takeover.lease.owner, 'frank')
  })

  console.log('── merge guard ──')
  ok('gate output is full only for a full plan that tested every file green', () => {
    const sha = 'a'.repeat(40)
    assert.deepEqual(summarizeGateRun(0, '10 test files in 2 s: 10 green, 0 RED\n', `[tests] ${sha} full 10/10: shared change\n`, sha), { ok: true, full: true, tested: 10, total: 10 })
    assert.deepEqual(summarizeGateRun(0, '3 test files in 1 s: 3 green, 0 RED\n', `[tests] ${sha} impact 3/10: one package\n`, sha), { ok: true, full: false, tested: 3, total: 10 })
    assert.deepEqual(summarizeGateRun(0, '', `[tests] joined full run for ${sha}: 10 files, 0 RED, 2 skip categories\n`, sha), { ok: true, full: true, tested: 10, total: 10 })
    assert.equal(summarizeGateRun(1, '10 test files in 2 s: 10 green, 0 RED\n', `[tests] ${sha} full 10/10: shared change\n`, sha).ok, false)
    assert.equal(summarizeGateRun(0, '10 test files in 2 s: 9 green, 1 RED\n', `[tests] ${sha} full 10/10: shared change\n`, sha).full, false)
    assert.equal(summarizeGateRun(0, '5 test files in 1 s: 5 green, 0 RED\n', `[tests] ${sha} full 10/10: shared change\n`, sha).full, false)
    assert.equal(summarizeGateRun(0, '10 test files in 2 s: 10 green, 0 RED\n', `[tests] ${'b'.repeat(40)} full 10/10: shared change\n`, sha).full, false)
  })

  ok('a worktree without a lease, or dirty, is refused before any gate runs', () => {
    git(repo, 'worktree', 'add', join(repo, '.worktrees', 'raw'), '-b', 'feat/raw', 'dev')
    let calls = 0
    const noLease = devMerge({ repo, branch: 'feat/raw', now, cleanup: false, gate: () => { calls++; return { ok: true } } })
    assert.equal(noLease.ok, false); assert.equal(noLease.error, 'no_lease'); assert.equal(calls, 0)
    writeFileSync(join(made.one.path, 'draft.txt'), 'not committed\n')
    const dirty = devMerge({ repo, branch: 'feat/one', now, cleanup: false, gate: () => { calls++; return { ok: true } } })
    assert.equal(dirty.ok, false); assert.equal(dirty.error, 'dirty'); assert.equal(calls, 0)
    rmSync(join(made.one.path, 'draft.txt'))
  })

  ok('a red gate records a failed proof, leaves dev untouched and keeps the lease active', () => {
    writeFileSync(join(made.one.path, 'feature.txt'), 'one\n')
    git(made.one.path, 'add', 'feature.txt')
    git(made.one.path, 'commit', '-m', 'feat: one')
    const beforeDev = git(repo, 'rev-parse', 'dev')
    let calls = 0
    let redSha = null
    const red = devMerge({ repo, branch: 'feat/one', now, cleanup: false, gate: ({ sha }) => { calls++; redSha = sha; assert.equal(sha, git(made.one.path, 'rev-parse', 'HEAD')); return { ok: false, note: 'stub red' } } })
    assert.equal(calls, 1)
    assert.equal(red.ok, false); assert.equal(red.error, 'gate')
    assert.equal(git(repo, 'rev-parse', 'dev'), beforeDev)
    const b = board(repo, { now })
    const row = b.worktrees.find((w) => w.branch === 'feat/one')
    assert.equal(row.gate.ok, false)
    assert.equal(row.lease.state, 'active')
    const info = repoInfo(repo)
    const proof = JSON.parse(readFileSync(join(info.commonDir, 'kybernos-gates', redSha + '.json'), 'utf8'))
    assert.equal(proof.ok, false)
    assert.equal(proof.full, false)
    assert.equal(proof.tested, 0)
    assert.equal(proof.total, 0)
    assert.equal(proof.mergedSha, undefined)
    assert.equal(proof.tree, git(made.one.path, 'rev-parse', 'HEAD^{tree}'))
    assert.deepEqual(proof.env, gateEnvironment())
    assert.equal(verifyGateCertificate({ commonDir: info.commonDir, sha: redSha, tree: proof.tree, now }).ok, false)
  })

  ok('a green gate fast-forwards the exact tested SHA into dev and marks the lease merged', () => {
    let calls = 0
    const green = devMerge({ repo, branch: 'feat/one', now, cleanup: false, gate: ({ sha }) => { calls++; return { ok: sha === git(made.one.path, 'rev-parse', 'HEAD'), full: true, tested: 1222, total: 1222 } } })
    assert.equal(calls, 1)
    assert.equal(green.ok, true, JSON.stringify(green))
    assert.equal(git(repo, 'rev-parse', 'dev'), green.sha)
    const lease = readLease(repoInfo(repo), 'feat/one')
    assert.equal(lease.state, 'merged'); assert.equal(lease.mergedSha, green.sha)
    const row = board(repo, { now }).worktrees.find((w) => w.branch === 'feat/one')
    assert.equal(row.ahead, 0); assert.equal(row.gate.ok, true); assert.equal(row.gate.mergedAt !== null, true)
    const info = repoInfo(repo)
    const proof = JSON.parse(readFileSync(join(info.commonDir, 'kybernos-gates', green.sha + '.json'), 'utf8'))
    assert.equal(proof.ok, true)
    assert.equal(proof.full, true)
    assert.equal(proof.tested, 1222)
    assert.equal(proof.total, 1222)
    assert.equal(proof.sha, green.sha)
    assert.equal(proof.mergedSha, green.sha)
    assert.equal(proof.tree, git(made.one.path, 'rev-parse', green.sha + '^{tree}'))
    assert.deepEqual(proof.env, { node: process.version, platform: process.platform, arch: process.arch })
    assert.equal(proof.mergedAt, new Date(now).toISOString())
    const base = { commonDir: info.commonDir, sha: green.sha, tree: proof.tree, env: gateEnvironment() }
    assert.equal(verifyGateCertificate({ ...base, now: now + 1000 }).ok, true)
    assert.equal(verifyGateCertificate({ ...base, now: now + GATE_CERTIFICATE_TTL_MS }).ok, true, 'exactly 24 h is still fresh')
    assert.deepEqual(verifyGateCertificate({ ...base, now: now + GATE_CERTIFICATE_TTL_MS + 1 }), { ok: false, reason: 'expired' })
    assert.deepEqual(verifyGateCertificate({ ...base, tree: 'f'.repeat(40), now }), { ok: false, reason: 'tree' })
    assert.deepEqual(verifyGateCertificate({ ...base, env: { ...gateEnvironment(), node: 'v0.0.0' }, now }), { ok: false, reason: 'env' })
    assert.deepEqual(verifyGateCertificate({ ...base, sha: 'e'.repeat(40), now }), { ok: false, reason: 'absent' })
  })

  ok('dev moving during the gate refuses the merge even when the gate is green', () => {
    writeFileSync(join(made.two.path, 'two.txt'), 'two\n')
    git(made.two.path, 'add', 'two.txt')
    git(made.two.path, 'commit', '-m', 'feat: two')
    const before = git(repo, 'rev-parse', 'dev')
    const moved = devMerge({
      repo, branch: 'feat/two', now, cleanup: false,
      gate: () => {
        writeFileSync(join(repo, 'other.txt'), 'other\n')
        git(repo, 'add', 'other.txt')
        git(repo, 'commit', '-m', 'other work on dev')
        return { ok: true }
      },
    })
    assert.equal(moved.ok, false); assert.equal(moved.error, 'dev_moved')
    assert.notEqual(git(repo, 'rev-parse', 'dev'), before)
    assert.notEqual(git(repo, 'rev-parse', 'dev'), git(made.two.path, 'rev-parse', 'HEAD'))
    assert.equal(readLease(repoInfo(repo), 'feat/two').state, 'active')
  })

  ok('a concurrent dev-merge holds the SQLite lock and is refused without running the gate', () => {
    const info = repoInfo(repo)
    const lock = new DatabaseSync(join(info.commonDir, 'kybernos-dev-merge.sqlite'))
    lock.exec('BEGIN IMMEDIATE')
    let calls = 0
    try {
      const busy = devMerge({ repo, branch: 'feat/two', now, cleanup: false, gate: () => { calls++; return { ok: true } } })
      assert.equal(busy.ok, false); assert.equal(busy.error, 'merge_locked'); assert.equal(calls, 0)
    } finally { lock.exec('ROLLBACK'); lock.close() }
  })

  ok('an impact-only green gate lands the branch but records full:false and cannot stand in for the stable suite', () => {
    const impact = devMerge({ repo, branch: 'feat/two', now, cleanup: false, gate: () => ({ ok: true, full: false, tested: 3, total: 1222 }) })
    assert.equal(impact.ok, true, JSON.stringify(impact))
    assert.equal(git(repo, 'rev-parse', 'dev'), impact.sha)
    const info = repoInfo(repo)
    const proof = JSON.parse(readFileSync(join(info.commonDir, 'kybernos-gates', impact.sha + '.json'), 'utf8'))
    assert.equal(proof.ok, true)
    assert.equal(proof.full, false)
    assert.equal(proof.tested, 3)
    assert.equal(proof.total, 1222)
    assert.equal(proof.mergedSha, impact.sha)
    assert.deepEqual(verifyGateCertificate({ commonDir: info.commonDir, sha: impact.sha, tree: proof.tree, now }), { ok: false, reason: 'impact-only' })
  })

  ok('the CLI claim writes a lease readable by the board', () => {
    const out = execFileSync(process.execPath, [join(REPO, 'scripts', 'worktree-board.mjs'), 'claim', 'feat/raw', '--owner', 'cli-owner', '--objective', 'CLI claim check', '--hours', '2'], { cwd: repo, encoding: 'utf8' })
    assert.match(out, /Leased feat\/raw to cli-owner/)
    const lease = readLease(repoInfo(repo), 'feat/raw')
    assert.equal(lease.owner, 'cli-owner'); assert.equal(lease.objective, 'CLI claim check')
  })

  ok('the CLI board reads the same repository and returns JSON', () => {
    const out = execFileSync(process.execPath, [join(REPO, 'scripts', 'worktree-board.mjs'), '--json'], { cwd: repo, encoding: 'utf8' })
    const b = JSON.parse(out)
    assert.equal(b.ok, true)
    assert.equal(b.worktrees.some((w) => w.branch === 'feat/one'), true)
    assert.equal(listWorktrees(repo).length, b.worktrees.length)
  })

  console.log('worktree governance: ' + checks + ' checks passed')
} finally { rmSync(root, { recursive: true, force: true }) }

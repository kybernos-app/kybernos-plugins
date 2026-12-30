// Worktree governance: read-only board, short-lived leases, a WIP limit, and a merge gate that runs the real test suite.
// All state is local (ignored .worktrees/.coordination and .git/kybernos-gates); nothing here edits product code or pushes.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const WIP_LIMIT = 3
export const DEFAULT_LEASE_HOURS = 24
/** How long a green dev-merge gate certificate may spare the stable promotion from re-running the full suite. */
export const GATE_CERTIFICATE_TTL_MS = 24 * 60 * 60 * 1000
const COORD = join('.worktrees', '.coordination')
const GATES = 'kybernos-gates'
const MAX_HOURS = 24 * 14
const HOUR = 3600 * 1000
const DAY = 24 * HOUR

const gitRaw = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
const git = (cwd, args) => gitRaw(cwd, args).trim()
const gitRun = (cwd, args) => spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const tryGit = (cwd, args) => { try { return { ok: true, out: git(cwd, args) } } catch (e) { return { ok: false, status: e.status, err: String(e.stderr || e.message || '').trim() } } }
const fail = (error, message, extra = {}) => ({ ok: false, error, ...(message ? { message } : {}), ...extra })
const iso = (ms) => new Date(ms).toISOString()
const parseTime = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? t : null }
const oneLine = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** Registered worktrees, in `git worktree list` order (the main working tree is first). */
export function listWorktrees (repo = process.cwd()) {
  const raw = gitRaw(repo, ['worktree', 'list', '--porcelain'])
  const out = []
  for (const block of raw.split(/\r?\n\r?\n/)) {
    if (block.trim() === '') continue
    const row = { path: '', head: null, branch: null, detached: false, bare: false, locked: false, prunable: false }
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) row.path = line.slice(9)
      else if (line.startsWith('HEAD ')) row.head = line.slice(5)
      else if (line.startsWith('branch refs/heads/')) row.branch = line.slice('branch refs/heads/'.length)
      else if (line === 'detached') row.detached = true
      else if (line === 'bare') row.bare = true
      else if (line === 'locked' || line.startsWith('locked ')) row.locked = true
      else if (line === 'prunable' || line.startsWith('prunable ')) row.prunable = true
    }
    if (row.path !== '') out.push(row)
  }
  return out
}

/** The main repository and its common git directory, resolved even from a linked worktree. */
export function repoInfo (repo = process.cwd()) {
  const all = listWorktrees(repo)
  const main = all[0]
  if (!main) throw new Error('not a git repository or no worktrees: ' + repo)
  const commonDir = git(main.path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  return { root: main.path, commonDir, worktrees: all }
}

// ── leases ────────────────────────────────────────────────────────────────────────────────────────────────────

const leaseDir = (info) => join(info.root, COORD)
const leaseFile = (info, branch) => join(leaseDir(info), encodeURIComponent(branch) + '.json')

export function readLease (info, branch) {
  try {
    const j = JSON.parse(readFileSync(leaseFile(info, branch), 'utf8'))
    if (j?.v !== 1 || j.branch !== branch || typeof j.owner !== 'string' || typeof j.objective !== 'string' || !Number.isFinite(j.startedAt) || !Number.isFinite(j.dueAt) || !['active', 'released', 'merged'].includes(j.state)) return null
    return j
  } catch { return null }
}

export function listLeases (info) {
  let names = []
  try { names = readdirSync(leaseDir(info)).filter((n) => n.endsWith('.json')) } catch { return [] }
  const out = []
  for (const name of names) {
    try {
      const j = JSON.parse(readFileSync(join(leaseDir(info), name), 'utf8'))
      if (j?.v === 1 && typeof j.branch === 'string' && typeof j.owner === 'string' && typeof j.objective === 'string' && Number.isFinite(j.startedAt) && Number.isFinite(j.dueAt) && ['active', 'released', 'merged'].includes(j.state)) out.push(j)
    } catch { /* an unreadable lease is ignored, never repaired */ }
  }
  return out
}

function writeLease (info, lease) {
  mkdirSync(leaseDir(info), { recursive: true, mode: 0o700 })
  const file = leaseFile(info, lease.branch)
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, JSON.stringify({ v: 1, ...lease }, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, file)
}

const validateContract = (owner, objective, hours) => {
  const who = oneLine(owner, 80), what = oneLine(objective, 300)
  if (who === '') return { error: fail('owner', 'an owner is required') }
  if (what === '') return { error: fail('objective', 'an objective is required') }
  if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_HOURS) return { error: fail('hours', 'hours must be between 0 and ' + MAX_HOURS) }
  return { who, what }
}

/** Claim or renew a lease on an existing linked worktree. Another owner's live lease is refused; an expired one can be taken over. */
export function claimWorktree (repo, { branch, owner, objective, hours = DEFAULT_LEASE_HOURS, now = Date.now() } = {}) {
  const info = repoInfo(repo)
  const target = info.worktrees.find((w) => w.branch === branch && w !== info.worktrees[0])
  if (!target) return fail('no_worktree', 'no linked worktree checks out ' + String(branch))
  const c = validateContract(owner, objective, hours)
  if (c.error) return c.error
  const existing = readLease(info, branch)
  if (existing?.state === 'active' && existing.owner !== c.who && existing.dueAt > now) return fail('leased', 'already leased by ' + existing.owner + ' until ' + iso(existing.dueAt), { owner: existing.owner, dueAt: existing.dueAt })
  const lease = {
    branch, owner: c.who, objective: c.what, state: 'active',
    startedAt: existing?.state === 'active' && existing.owner === c.who ? existing.startedAt : now,
    dueAt: now + hours * HOUR, ...(process.env.DSH_SESSION_ID ? { sessionId: String(process.env.DSH_SESSION_ID) } : {}),
  }
  writeLease(info, lease)
  return { ok: true, lease: { v: 1, ...lease, startedAt: iso(lease.startedAt), dueAt: iso(lease.dueAt) }, path: target.path }
}

/** Release a lease without merging (abandon, handoff). The branch stays until the owner or cleanup removes it. */
export function releaseWorktree (repo, { branch, note = '', now = Date.now() } = {}) {
  const info = repoInfo(repo)
  const existing = readLease(info, branch)
  if (!existing) return fail('no_lease', 'no lease for ' + String(branch))
  if (existing.state !== 'active') return { ok: true, lease: existing }
  const lease = { ...existing, state: 'released', releasedAt: now, ...(oneLine(note, 300) ? { note: oneLine(note, 300) } : {}) }
  writeLease(info, lease)
  return { ok: true, lease: { ...lease, startedAt: iso(lease.startedAt), dueAt: iso(lease.dueAt), releasedAt: iso(lease.releasedAt) } }
}

// ── board ─────────────────────────────────────────────────────────────────────────────────────────────────────

const commitMeta = (wt) => {
  try {
    const out = git(wt, ['log', '-1', '--format=%cI%x09%h%x09%s'])
    const [date, sha, ...subject] = out.split('\t')
    return { date, sha, subject: oneLine(subject.join(' '), 120) }
  } catch { return null }
}

const gateFile = (info, sha) => join(info.commonDir, GATES, sha + '.json')
function readGate (info, sha) {
  try {
    const j = JSON.parse(readFileSync(gateFile(info, sha), 'utf8'))
    return j?.v === 1 && j.sha === sha ? j : null
  } catch { return null }
}
function writeGate (info, proof) {
  mkdirSync(join(info.commonDir, GATES), { recursive: true, mode: 0o700 })
  const file = gateFile(info, proof.sha)
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, JSON.stringify({ v: 1, ...proof }, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, file)
}

/** The runtime identity a gate certificate is bound to: another Node, platform or architecture invalidates it. */
export const gateEnvironment = () => ({ node: process.version, platform: process.platform, arch: process.arch })

/**
 * Checks the merge certificate left by dev-merge at `<commonDir>/kybernos-gates/<sha>.json`.
 * Only a green gate on the exact commit, merged at that commit, for the same tree and runtime, and fresh enough,
 * may stand in for the full suite. Anything missing or different returns `{ ok: false, reason }`.
 */
export function verifyGateCertificate ({ commonDir, sha, tree, env = gateEnvironment(), now = Date.now(), ttlMs = GATE_CERTIFICATE_TTL_MS } = {}) {
  let cert
  try { cert = JSON.parse(readFileSync(join(commonDir, GATES, sha + '.json'), 'utf8')) } catch { return { ok: false, reason: 'absent' } }
  if (cert?.v !== 1) return { ok: false, reason: 'version' }
  if (cert.sha !== sha) return { ok: false, reason: 'sha' }
  if (cert.ok !== true) return { ok: false, reason: 'not-green' }
  if (typeof cert.mergedSha !== 'string' || cert.mergedSha !== sha) return { ok: false, reason: 'not-merged' }
  if (cert.full !== true) return { ok: false, reason: 'impact-only' }
  if (!Number.isInteger(cert.tested) || !Number.isInteger(cert.total) || cert.tested <= 0 || cert.tested !== cert.total) return { ok: false, reason: 'counts' }
  if (typeof cert.tree !== 'string' || cert.tree !== tree) return { ok: false, reason: 'tree' }
  const e = cert.env
  if (e === null || typeof e !== 'object' || e.node !== env.node || e.platform !== env.platform || e.arch !== env.arch) return { ok: false, reason: 'env' }
  const mergedAt = parseTime(cert.mergedAt)
  if (mergedAt === null) return { ok: false, reason: 'merged-at' }
  const ageMs = now - mergedAt
  if (ageMs < 0) return { ok: false, reason: 'future' }
  if (ageMs > ttlMs) return { ok: false, reason: 'expired' }
  return { ok: true, certificate: cert, ageMs }
}

function parseStatus (wt) {
  let raw = ''
  try { raw = gitRaw(wt, ['status', '--porcelain']) } catch { return { tracked: 0, untracked: 0, files: [], error: true } }
  const lines = raw.split(/\r?\n/).filter(Boolean)
  const changed = lines.filter((l) => !l.startsWith('??'))
  const untracked = lines.filter((l) => l.startsWith('??'))
  return { tracked: changed.length, untracked: untracked.length, files: [...changed, ...untracked].slice(0, 8).map((l) => oneLine(l, 120)) }
}

function aheadBehind (wt) {
  const r = gitRun(wt, ['rev-list', '--left-right', '--count', 'HEAD...dev'])
  if (r.status !== 0) return { ahead: 0, behind: 0 }
  const [a, b] = r.stdout.trim().split(/\s+/).map(Number)
  return { ahead: Number.isFinite(a) ? a : 0, behind: Number.isFinite(b) ? b : 0 }
}

function worktreeRow (info, w, leases, devSha, now, isMain) {
  const branch = w.branch
  const status = parseStatus(w.path)
  const { ahead, behind } = isMain ? { ahead: 0, behind: 0 } : aheadBehind(w.path)
  const last = commitMeta(w.path)
  const lease = branch ? leases.get(branch) || null : null
  const leaseActive = lease?.state === 'active'
  const leaseExpired = leaseActive && lease.dueAt <= now
  const gate = w.head ? readGate(info, w.head) : null
  const active = !isMain && (leaseActive || ahead > 0 || status.tracked > 0 || status.untracked > 0)
  const warnings = []
  if (!isMain) {
    if (branch === null) warnings.push('detached HEAD')
    if (!leaseActive) warnings.push('no active lease')
    else if (leaseExpired) warnings.push('lease expired')
    if (behind > 0) warnings.push(`behind dev by ${behind}`)
    if (status.tracked > 0) warnings.push(`${status.tracked} tracked file(s) changed`)
    if (status.untracked > 0) warnings.push(`${status.untracked} untracked item(s)`)
    if (ahead > 0 && gate === null) warnings.push('no gate proof for HEAD')
    if (gate !== null && gate.ok !== true) warnings.push('last gate failed')
    if (ahead > 0 && last && now - parseTime(last.date) > 2 * DAY) warnings.push('no commit for 2+ days')
  } else {
    if (status.tracked > 0) warnings.push(`${status.tracked} tracked file(s) changed in main`)
    if (status.untracked > 0) warnings.push(`${status.untracked} untracked item(s) in main`)
  }
  return {
    name: isMain ? 'main' : (w.path.split(sep).filter(Boolean).pop() || w.path), path: w.path, branch, head: w.head, isMain, active,
    ahead, behind, tracked: status.tracked, untracked: status.untracked, changedFiles: status.files, lastCommit: last ? { sha: last.sha, date: last.date, subject: last.subject } : null,
    lease: lease === null ? null : { owner: lease.owner, objective: lease.objective, state: lease.state, expired: leaseExpired, startedAt: iso(lease.startedAt), dueAt: iso(lease.dueAt), ...(lease.releasedAt ? { releasedAt: iso(lease.releasedAt) } : {}) },
    gate: gate === null ? null : { ok: gate.ok === true, at: gate.at || null, branch: gate.branch || null, mergedAt: gate.mergedAt || null, durationMs: gate.durationMs ?? null },
    warnings, merged: !isMain && ahead === 0 && behind >= 0 && devSha !== null,
  }
}

/** The read-only picture the lead reads: owners, lease health, ahead/behind, dirt and gate proof. */
export function board (repo = process.cwd(), { now = Date.now() } = {}) {
  const info = repoInfo(repo)
  const devSha = tryGit(info.root, ['rev-parse', 'dev']).out || null
  const leases = new Map(listLeases(info).map((l) => [l.branch, l]))
  const rows = info.worktrees.map((w, i) => worktreeRow(info, w, leases, devSha, now, i === 0))
  const active = rows.filter((r) => r.active)
  return {
    ok: true, repo: info.root, base: 'dev', baseSha: devSha, generatedAt: iso(now),
    wip: { limit: WIP_LIMIT, active: active.length, over: active.length > WIP_LIMIT, branches: active.map((r) => r.branch).filter(Boolean) },
    worktrees: rows,
  }
}

/** A compact human table for `worktree-board`. */
export function formatBoard (b) {
  const lines = []
  lines.push(`base dev ${b.baseSha ? b.baseSha.slice(0, 12) : '?'} · WIP ${b.wip.active}/${b.wip.limit}${b.wip.over ? ' — OVER LIMIT (new worktrees refused)' : ''} · ${b.generatedAt}`)
  const nameW = Math.max(9, ...b.worktrees.map((w) => w.name.length))
  const branchW = Math.max(12, ...b.worktrees.map((w) => (w.branch || '(detached)').length))
  for (const w of b.worktrees) {
    const ab = w.isMain ? 'base' : `${w.ahead} ahead / ${w.behind} behind`
    const files = w.tracked + '/' + w.untracked
    let lease = '—'
    if (w.lease) {
      const left = Math.max(0, Math.round((parseTime(w.lease.dueAt) - Date.parse(b.generatedAt)) / HOUR))
      lease = w.lease.state === 'active' ? `${w.lease.owner} ${w.lease.expired ? 'EXPIRED' : '~' + left + 'h'}` : w.lease.state
    }
    const gate = w.gate ? (w.gate.ok ? 'PASS' : 'FAIL') + (w.gate.at ? ' ' + w.gate.at.slice(0, 16).replace('T', ' ') : '') : '—'
    lines.push(`${w.name.padEnd(nameW)}  ${(w.branch || '(detached)').padEnd(branchW)}  ${ab.padEnd(24)}  tracked/untracked ${files.padEnd(9)}  lease ${lease.padEnd(18)}  gate ${gate}`)
    if (w.warnings.length > 0) lines.push('  ! ' + w.warnings.join('; '))
  }
  if (b.wip.over) lines.push(`WIP over the limit by ${b.wip.active - b.wip.limit}: drain a branch before opening new work.`)
  return lines.join('\n')
}

// ── new worktree (WIP-limited) ───────────────────────────────────────────────────────────────────────────────

function activeFromBoard (repo, now) { return board(repo, { now }) }

/** Open a new worktree from dev with its lease, unless the WIP limit is already reached. */
export function newWorktree (repo, { branch, owner, objective, hours = DEFAULT_LEASE_HOURS, now = Date.now() } = {}) {
  const info = repoInfo(repo)
  if (typeof branch !== 'string' || branch.trim() === '' || branch.startsWith('-') || ['dev', 'main', 'HEAD'].includes(branch)) return fail('branch', 'a valid branch name other than dev/main is required')
  if (gitRun(info.root, ['check-ref-format', '--branch', branch]).status !== 0) return fail('branch', 'invalid branch name: ' + branch)
  const c = validateContract(owner, objective, hours)
  if (c.error) return c.error
  if (gitRun(info.root, ['show-ref', '--verify', '--quiet', 'refs/heads/' + branch]).status === 0) return fail('branch_exists', 'branch already exists: ' + branch)
  const before = activeFromBoard(repo, now)
  if (before.wip.active >= WIP_LIMIT) return fail('wip_limit', `WIP limit is ${WIP_LIMIT}; ${before.wip.active} active worktree(s) must be merged or released first: ` + before.wip.branches.join(', '), { active: before.wip.active, limit: WIP_LIMIT })
  const dir = branch.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  if (dir === '') return fail('branch', 'branch has no usable folder name')
  const path = join(info.root, '.worktrees', dir)
  if (existsSync(path)) return fail('path_exists', 'worktree folder already exists: ' + path)
  mkdirSync(join(info.root, '.worktrees'), { recursive: true })
  const add = gitRun(info.root, ['worktree', 'add', path, '-b', branch, 'dev'])
  if (add.status !== 0) return fail('worktree_add', oneLine(add.stderr || add.stdout || 'git worktree add failed', 400))
  const claimed = claimWorktree(repo, { branch, owner: c.who, objective: c.what, hours, now })
  if (!claimed.ok) {
    gitRun(info.root, ['worktree', 'remove', '--force', path])
    gitRun(info.root, ['branch', '-D', branch])
    return claimed
  }
  return { ok: true, path, branch, owner: c.who, objective: c.what, lease: claimed.lease }
}

// ── merge gate ───────────────────────────────────────────────────────────────────────────────────────────────

function currentLinkedBranch (info) {
  let cwd = ''
  try { cwd = realpathSync(process.cwd()) } catch { return null }
  for (const w of info.worktrees.slice(1)) {
    let p = w.path
    try { p = realpathSync(w.path) } catch { /* missing path */ }
    if (cwd === p || cwd.startsWith(p + sep)) return w.branch
  }
  return null
}

/**
 * Land one leased, clean branch on dev. Holds a SQLite merge lock across the gate, merges dev into the branch,
 * runs the gate itself on the exact candidate, verifies dev did not move, fast-forwards dev, marks the lease merged
 * and (unless `cleanup` is false) calls worktree-clean. A gate that is red or absent never lands anything.
 */
export function devMerge ({ repo = process.cwd(), branch = null, now = Date.now(), gate, cleanup = true, log = () => {} } = {}) {
  if (typeof gate !== 'function') return fail('gate', 'a gate function is required')
  const info = repoInfo(repo)
  const targetBranch = branch || currentLinkedBranch(info)
  if (!targetBranch) return fail('branch_required', 'give a branch, or run this from its linked worktree')
  if (['dev', 'main', 'HEAD'].includes(targetBranch) || targetBranch.startsWith('-')) return fail('branch', 'cannot land ' + targetBranch)
  const target = info.worktrees.find((w) => !w.isMain && w.branch === targetBranch)
  if (!target) return fail('no_worktree', 'no linked worktree checks out ' + targetBranch)
  if (target.locked) return fail('locked_worktree', 'worktree is locked: ' + target.path)
  if (!existsSync(target.path)) return fail('missing_worktree', 'worktree path is missing: ' + target.path)
  const mainBranch = tryGit(info.root, ['symbolic-ref', '--short', 'HEAD'])
  if (!mainBranch.ok || mainBranch.out !== 'dev') return fail('main_not_dev', 'the main working tree must have dev checked out')
  const lease = readLease(info, targetBranch)
  if (!lease || lease.state !== 'active') return fail('no_lease', 'claim the worktree first: node scripts/worktree-board.mjs claim ' + targetBranch + ' --owner <you> --objective "<goal>"')
  if (lease.dueAt <= now) return fail('lease_expired', 'the lease expired at ' + iso(lease.dueAt) + '; renew it with claim (same owner)')
  const dirty = parseStatus(target.path)
  if (dirty.tracked > 0 || dirty.untracked > 0) return fail('dirty', `worktree has ${dirty.tracked} tracked change(s) and ${dirty.untracked} untracked item(s): commit, remove or ignore them first`, { files: dirty.files })
  if (tryGit(target.path, ['merge-base', '--is-ancestor', target.head || 'HEAD', 'dev']).ok) return fail('already_merged', 'branch is already contained in dev; run: bash scripts/worktree-clean.sh --base dev --apply')

  const lockFile = join(info.commonDir, 'kybernos-dev-merge.sqlite')
  let lock = null
  try {
    lock = new DatabaseSync(lockFile)
    lock.exec('PRAGMA busy_timeout = 0')
    lock.exec('BEGIN IMMEDIATE')
  } catch (e) {
    try { lock?.close() } catch { /* closed */ }
    return fail('merge_locked', 'another dev-merge is running (lock ' + lockFile + ')')
  }
  try {
    const baseDev = git(info.root, ['rev-parse', 'dev'])
    // Merge dev into the branch inside its worktree. A conflict is the author's job: abort it and leave the tree clean.
    const merged = gitRun(target.path, ['merge', '--no-edit', 'dev'])
    if (merged.status !== 0) {
      gitRun(target.path, ['merge', '--abort'])
      return fail('conflict', 'dev does not merge cleanly into ' + targetBranch + '; merge dev there, resolve, commit and retry', { baseDev })
    }
    const candidate = git(target.path, ['rev-parse', 'HEAD'])
    if (!tryGit(target.path, ['merge-base', '--is-ancestor', baseDev, candidate]).ok) return fail('not_based', 'candidate does not contain dev ' + baseDev.slice(0, 12))
    const tree = git(target.path, ['rev-parse', candidate + '^{tree}'])
    const env = gateEnvironment()
    log(`running gate on ${targetBranch} @ ${candidate.slice(0, 12)} (dev ${baseDev.slice(0, 12)})`)
    const startedAt = Date.now()
    let result
    try { result = gate({ worktree: target.path, repo: info.root, branch: targetBranch, sha: candidate, baseDev }) } catch (e) { result = { ok: false, note: String(e?.message ?? e) } }
    const full = result?.full === true
    const tested = Number.isInteger(result?.tested) ? result.tested : 0
    const total = Number.isInteger(result?.total) ? result.total : 0
    const proof = { sha: candidate, branch: targetBranch, baseDev, tree, env, ok: result?.ok === true, full, tested, total, at: iso(now), durationMs: Date.now() - startedAt, ...(result?.note ? { note: oneLine(result.note, 240) } : {}) }
    writeGate(info, proof)
    if (!proof.ok) return fail('gate', 'the full gate failed on ' + candidate.slice(0, 12) + '; dev was not changed', { sha: candidate, baseDev, proof })
    if (tryGit(target.path, ['rev-parse', 'HEAD']).out !== candidate) return fail('changed_during_gate', 'the candidate HEAD changed while the gate was running', { sha: candidate })
    const after = parseStatus(target.path)
    if (after.tracked > 0 || after.untracked > 0) return fail('dirty_after_gate', 'the gate left changes in the worktree; commit or clean them before landing', { sha: candidate, files: after.files })
    const devNow = git(info.root, ['rev-parse', 'dev'])
    if (devNow !== baseDev) return fail('dev_moved', 'dev moved while the gate was running; merge dev into the branch and run dev-merge again', { sha: candidate, baseDev, dev: devNow })
    const landed = gitRun(info.root, ['merge', '--ff-only', candidate])
    if (landed.status !== 0) return fail('merge_failed', oneLine(landed.stderr || landed.stdout || 'fast-forward refused', 400), { sha: candidate })
    if (git(info.root, ['rev-parse', 'dev']) !== candidate) return fail('merge_mismatch', 'dev does not point at the tested candidate after merge', { sha: candidate })
    writeLease(info, { ...lease, state: 'merged', mergedAt: now, mergedSha: candidate })
    writeGate(info, { ...proof, mergedAt: iso(now), mergedSha: candidate })
    let cleanupResult = { skipped: true }
    if (cleanup) {
      try { process.chdir(info.root) } catch { /* keep cwd */ }
      const c = spawnSync('bash', [join(info.root, 'scripts', 'worktree-clean.sh'), '--base', 'dev', '--apply'], { cwd: info.root, encoding: 'utf8', env: process.env })
      cleanupResult = { ok: c.status === 0, code: c.status, tail: oneLine((c.stdout || '') + (c.stderr || ''), 300) }
    }
    return { ok: true, branch: targetBranch, sha: candidate, baseDev, gate: proof, cleanup: cleanupResult }
  } finally {
    try { lock.exec('ROLLBACK') } catch { /* no transaction or already closed */ }
    try { lock.close() } catch { /* closed */ }
  }
}

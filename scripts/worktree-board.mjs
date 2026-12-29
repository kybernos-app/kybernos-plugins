#!/usr/bin/env node
// Worktree board, leases and WIP-limited creation. Read-only unless a claim/release/new is asked.
//
//   node scripts/worktree-board.mjs [--json]
//   node scripts/worktree-board.mjs claim <branch> --owner <you> --objective "<goal>" [--hours 24]
//   node scripts/worktree-board.mjs release <branch> [--note "handoff..."]
//   node scripts/worktree-board.mjs new <branch> --owner <you> --objective "<goal>" [--hours 24]
import { board, formatBoard, claimWorktree, releaseWorktree, newWorktree, WIP_LIMIT, DEFAULT_LEASE_HOURS } from './worktree-governance.mjs'

const USAGE = `usage:
  node scripts/worktree-board.mjs [--json]
  node scripts/worktree-board.mjs claim <branch> --owner <you> --objective "<goal>" [--hours 24]
  node scripts/worktree-board.mjs release <branch> [--note "handoff..."]
  node scripts/worktree-board.mjs new <branch> --owner <you> --objective "<goal>" [--hours 24]

WIP: ${WIP_LIMIT} active worktrees. The board is read-only; new work needs a lease, and dev-merge checks it.`

let json = false
const opts = {}
const positional = []
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--json') json = true
  else if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0) }
  else if (a === '--owner' || a === '--objective' || a === '--hours' || a === '--note') {
    const v = argv[++i]
    if (v === undefined) { console.error('missing value for ' + a + '\n' + USAGE); process.exit(2) }
    opts[a.slice(2)] = v
  } else if (a.startsWith('-')) { console.error('unknown option: ' + a + '\n' + USAGE); process.exit(2) }
  else positional.push(a)
}
const cmd = ['status', 'claim', 'release', 'new'].includes(positional[0]) ? positional.shift() : 'status'
const branch = positional[0]
const fail = (r) => { if (json) console.log(JSON.stringify(r, null, 2)); else console.error('Refused (' + r.error + '): ' + (r.message || '')); process.exit(1) }
const hours = opts.hours === undefined ? DEFAULT_LEASE_HOURS : Number(opts.hours)
const common = { branch, owner: opts.owner, objective: opts.objective, hours }

if (cmd === 'status') {
  const b = board(process.cwd())
  console.log(json ? JSON.stringify(b, null, 2) : formatBoard(b))
  process.exit(0)
} else if (cmd === 'claim') {
  if (!branch) { console.error(USAGE); process.exit(2) }
  const r = claimWorktree(process.cwd(), common)
  if (!r.ok) fail(r)
  if (json) console.log(JSON.stringify(r, null, 2))
  else console.log('Leased ' + branch + ' to ' + r.lease.owner + ' until ' + r.lease.dueAt + ' — ' + r.lease.objective)
} else if (cmd === 'release') {
  if (!branch) { console.error(USAGE); process.exit(2) }
  const r = releaseWorktree(process.cwd(), { branch, note: opts.note || '' })
  if (!r.ok) fail(r)
  if (json) console.log(JSON.stringify(r, null, 2))
  else console.log('Released ' + branch)
} else if (cmd === 'new') {
  if (!branch) { console.error(USAGE); process.exit(2) }
  const r = newWorktree(process.cwd(), common)
  if (!r.ok) fail(r)
  if (json) console.log(JSON.stringify(r, null, 2))
  else console.log('Created worktree ' + r.path + ' on ' + branch + ' from dev; lease to ' + r.owner + ' until ' + r.lease.dueAt)
}

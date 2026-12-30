#!/usr/bin/env node
// Land one leased, clean worktree branch on dev after running the real full gate itself.
//
//   node scripts/dev-merge.mjs [<branch>] [--no-clean]
//
// Run from the repo root or from the branch's worktree (then the branch may be omitted).
// Steps: merge lock -> lease/clean checks -> merge dev into branch -> run-all-tests --dev ->
// verify exact candidate and dev unchanged -> fast-forward dev -> mark lease merged -> worktree-clean.
import { spawnSync } from 'node:child_process'
import { devMerge } from './worktree-governance.mjs'

const USAGE = `usage: node scripts/dev-merge.mjs [<branch>] [--no-clean]

Lands a leased, clean branch on dev. The tool holds a merge lock, merges dev into the branch,
runs the full gate (node scripts/run-all-tests.mjs --dev --jobs 8) itself, and fast-forwards dev only on green.
Without <branch>, run it from the linked worktree to land its branch. --no-clean keeps the worktree after landing.`

let cleanup = true
let branch = null
for (const a of process.argv.slice(2)) {
  if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0) }
  else if (a === '--no-clean') cleanup = false
  else if (a.startsWith('-')) { console.error('unknown option: ' + a + '\n' + USAGE); process.exit(2) }
  else if (branch === null) branch = a
  else { console.error('unexpected argument: ' + a + '\n' + USAGE); process.exit(2) }
}

const gate = ({ worktree, branch: b, sha }) => {
  console.log('[dev-merge] full gate on ' + b + ' @ ' + sha.slice(0, 12) + ' — this takes a while')
  const r = spawnSync(process.execPath, ['scripts/run-all-tests.mjs', '--dev', '--jobs', '8'], { cwd: worktree, stdio: 'inherit', env: process.env })
  return { ok: r.status === 0, ...(r.status === 0 ? {} : { note: 'run-all-tests --dev exit ' + r.status }) }
}

const r = devMerge({ repo: process.cwd(), branch, gate, cleanup, log: (m) => console.log('[dev-merge] ' + m) })
if (!r.ok) {
  console.error('[dev-merge] refused (' + r.error + ')' + (r.message ? ': ' + r.message : ''))
  process.exit(1)
}
console.log('[dev-merge] landed ' + r.branch + ' as ' + r.sha + ' (fast-forward, gate green)')
if (r.cleanup?.skipped) console.log('[dev-merge] worktree kept (--no-clean)')
else if (r.cleanup?.ok === false) console.log('[dev-merge] merged, but worktree-clean failed; run: bash scripts/worktree-clean.sh --base dev --apply')

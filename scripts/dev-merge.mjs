#!/usr/bin/env node
// Land one leased, clean worktree branch on dev after running the real full gate itself.
//
//   node scripts/dev-merge.mjs [<branch>] [--no-clean]
//
// Run from the repo root or from the branch's worktree (then the branch may be omitted).
// Steps: merge lock -> lease/clean checks -> merge dev into branch -> run-all-tests --dev ->
// verify exact candidate and dev unchanged -> fast-forward dev -> mark lease merged -> worktree-clean.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { devMerge } from './worktree-governance.mjs'

const USAGE = `usage: node scripts/dev-merge.mjs [<branch>] [--no-clean]

Lands a leased, clean branch on dev. The tool holds a merge lock, merges dev into the branch,
runs the gate (node scripts/run-all-tests.mjs --dev --jobs 8) itself, and fast-forwards dev only on green.
The gate proof records whether the full suite ran (full/tested/total) so stable promotion can reuse it only
when every file was tested. Without <branch>, run it from the linked worktree to land its branch.
--no-clean keeps the worktree after landing.`

/** Reads what run-all-tests actually ran from its output: full plan and every file tested, or an impacted subset. */
export function summarizeGateRun (status, stdout = '', stderr = '', sha = null) {
  const text = (String(stdout) + '\n' + String(stderr)).replace(/\x1b\[[0-9;]*m/g, '')
  const plan = /^\[tests\]\s+([0-9a-f]{7,40})\s+(full|impact)\s+(\d+)\/(\d+):/m.exec(text)
  const joined = /^\[tests\]\s+joined full run for\s+([0-9a-f]{7,40}):\s+(\d+) files,\s+0 RED/m.exec(text)
  const summary = /^(\d+) test files in [\d.]+ s:\s+(\d+) green,\s+(\d+) RED/m.exec(text)
  const headMatches = (head) => sha === null || head === sha || sha.startsWith(head) || head.startsWith(sha)
  let full = false
  let tested = 0
  let total = 0
  if (plan) {
    tested = Number(plan[3]); total = Number(plan[4])
    full = headMatches(plan[1]) && plan[2] === 'full' && tested === total && total > 0
  } else if (joined) {
    tested = total = Number(joined[2])
    full = headMatches(joined[1]) && total > 0
  }
  if (summary) {
    const n = Number(summary[1]); const green = Number(summary[2]); const red = Number(summary[3])
    full = full && n === tested && green + red === n && red === 0
  }
  const ok = status === 0
  if (!ok) full = false
  return { ok, full, tested, total }
}

function main () {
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
    const r = spawnSync(process.execPath, ['scripts/run-all-tests.mjs', '--dev', '--jobs', '8'], { cwd: worktree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: process.env })
    if (r.stdout) process.stdout.write(r.stdout)
    if (r.stderr) process.stderr.write(r.stderr)
    if (r.error) console.error('[dev-merge] run-all-tests failed to start: ' + String(r.error))
    const status = r.status === null ? 1 : r.status
    const runs = summarizeGateRun(status, r.stdout, r.stderr, sha)
    console.log('[dev-merge] gate scope: ' + (runs.full ? 'full suite' : 'impacted subset') + ' ' + runs.tested + '/' + runs.total)
    return { ...runs, ...(runs.ok ? {} : { note: 'run-all-tests --dev exit ' + status }) }
  }

  const r = devMerge({ repo: process.cwd(), branch, gate, cleanup, log: (m) => console.log('[dev-merge] ' + m) })
  if (!r.ok) {
    console.error('[dev-merge] refused (' + r.error + ')' + (r.message ? ': ' + r.message : ''))
    process.exit(1)
  }
  console.log('[dev-merge] landed ' + r.branch + ' as ' + r.sha + ' (fast-forward, gate green)')
  if (r.cleanup?.skipped) console.log('[dev-merge] worktree kept (--no-clean)')
  else if (r.cleanup?.ok === false) console.log('[dev-merge] merged, but worktree-clean failed; run: bash scripts/worktree-clean.sh --base dev --apply')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()

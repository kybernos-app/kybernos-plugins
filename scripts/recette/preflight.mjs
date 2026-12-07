#!/usr/bin/env node
// The recette's pre-flight, run at the start of every thread (docs/recette/strategie-recette-2026-12-07.md § 2). Read-only.
//
//   node scripts/recette/preflight.mjs [--json]
//
// Checks: the dev server answers /healthz and /readyz, which Fly release runs (number and image), the Mac's free disk (the recette stops
// under 5 GB), the mailbox reader on the machine. Exit 0 when every check passed, 1 otherwise. What it cannot see (the owner settings of
// the trial, the Stripe mode) is listed as « manual ».
import { execFileSync } from 'node:child_process'
import { statfsSync } from 'node:fs'
import { homedir } from 'node:os'
import { DEV_API } from './flydev-account.mjs'
import { DEV_APP, runRemote } from './kaby-mailbox.mjs'

const checks = []
const add = (name, ok, detail) => checks.push({ name, ok, detail })

for (const p of ['/healthz', '/readyz']) {
  try {
    const r = await fetch(DEV_API + p, { signal: AbortSignal.timeout(10_000) })
    const j = await r.json().catch(() => ({}))
    add(p, r.ok && j.status === 'ok', `${r.status} ${JSON.stringify(j).slice(0, 160)}`)
  } catch (e) { add(p, false, String(e.message ?? e)) }
}
try {
  const rel = JSON.parse(execFileSync('fly', ['releases', '-a', DEV_APP, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000 }))[0]
  add('fly release', rel?.Status === 'complete', `v${rel?.Version} ${rel?.CreatedAt} ${rel?.ImageRef}`)
} catch (e) { add('fly release', false, String(e.message ?? e).slice(0, 160)) }
try {
  const s = statfsSync(homedir())
  const gb = (s.bavail * s.bsize) / 1e9
  add('disk', gb >= 5, `${gb.toFixed(1)} GB free`)
} catch (e) { add('disk', false, String(e.message ?? e)) }
try {
  const r = runRemote({ mode: 'ping' })
  add('mailbox', r.status === 200, JSON.stringify(r))
} catch (e) { add('mailbox', false, String(e.message ?? e).slice(0, 160)) }

const manual = [
  'trial settings (owner): welcome_credit_cents 50, free_idle_delete_days 3, welcome_credit_work_email_only 1, welcome_credit_max_per_day 20, free_awake_minutes_per_day 60',
  'LLM_VERCEL_FREE_SYNC on, 7 free Vercel models active',
  'Kaby open to new users (no 403 kaby_closed_to_new_users)',
  'Stripe checkout key starts with pk_test_ (read it on the first checkout page)',
]
const ok = checks.every((c) => c.ok)
if (process.argv.includes('--json')) console.log(JSON.stringify({ ok, checks, manual }, null, 2))
else {
  for (const c of checks) console.log(`${c.ok ? 'OK ' : 'KO '} ${c.name.padEnd(12)} ${c.detail}`)
  for (const m of manual) console.log(`-- manual: ${m}`)
}
process.exit(ok ? 0 : 1)

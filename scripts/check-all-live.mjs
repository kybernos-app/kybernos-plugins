#!/usr/bin/env node
// Guarded runner for the `check-*-live.mjs` battery — the recette's single entry point.
//
// WHY THIS EXISTS (revue adverse Opus 5.5, 20/10/2026): `scripts/live-page.mjs` targets
// 127.0.0.1:3080 by default (`KB_HOST`), and several checks issue their own `fetch` without
// going through that helper. A naive « run all checks » therefore writes to the user's own DSH.
// This runner refuses to start unless KB_HOST names an isolated instance, and it can stop
// between two checks (STOP file) so a campaign never becomes a runaway.
//
// USAGE
//   source scripts/sandbox/env.sh                 # sets KB_HOST=127.0.0.1:3098 (sandbox)
//   node scripts/check-all-live.mjs --list
//   node scripts/check-all-live.mjs               # whole battery, serial, 180 s per check
//   node scripts/check-all-live.mjs --only connectors,language --timeout 120
//   node scripts/check-all-live.mjs --out /tmp/recette-checks --fail-fast
//   node scripts/check-all-live.mjs --frozen      # a sandbox frozen as docs/tests/soft-takeoff/plugins.json says: the checks of an « off » bundle are `skipped`
//
// RULES
//   · KB_HOST is mandatory and must NOT be the user's DSH (127.0.0.1:3080).
//   · Each check gets a timeout (at least LIVE_MIN_SECONDS for the few that need longer alone); a killed check is reported `timeout`, never silently skipped.
//   · LIVE_MIN_SECONDS (scripts/lib-live-bundles.mjs) lists the slow checks and their floor in seconds: the limit of such a check is
//     max(--timeout, its floor). A long silence from one of them is not a hang: check-dead-clicks-live.mjs runs up to 450 s, the display
//     sweep 1800 s, the theme check 2100 s. A check that needs more than --timeout alone gets a floor there (the plan test refuses one under 150 s
//     or one naming a missing file); never raise --timeout for the whole battery to save one check.
//   · A file named STOP in the output folder (or $RECETTE_STOP_FILE) stops the run between checks.
//   · Exit 0 when every check passed, 1 when one failed/timed out, 2 on a guard refusal.
import { spawn } from 'node:child_process'
import { readdirSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LIVE_NEEDS, FROZEN_AWARE, LIVE_MIN_SECONDS } from './lib-live-bundles.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = dirname(HERE)
const REAL_HOST = '127.0.0.1:3080'

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const value = (name, fallback) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}

const host = process.env.KB_HOST || ''
if (flag('--list')) {
  for (const f of discover()) console.log(f)
  process.exit(0)
}
if (!host) {
  console.error('check-all-live: KB_HOST is required (source scripts/sandbox/env.sh). Refusing to guess.')
  process.exit(2)
}
if (host === REAL_HOST) {
  console.error(`check-all-live: refusing to run against the user's own DSH (${REAL_HOST}).`)
  console.error('  Use the isolated instance: source scripts/sandbox/env.sh')
  process.exit(2)
}

const out = value('--out', join('/tmp', 'recette-checks'))
const perCheck = Number(value('--timeout', '180')) * 1000
const failFast = flag('--fail-fast')
const frozen = flag('--frozen')
const only = (value('--only', '') || '').split(',').map((s) => s.trim()).filter(Boolean)
const stopFile = process.env.RECETTE_STOP_FILE || join(out, 'STOP')
mkdirSync(out, { recursive: true })

function discover() {
  return readdirSync(HERE)
    .filter((f) => /^check-.*-live\.mjs$/.test(f) && f !== 'check-all-live.mjs')
    .sort()
}

// Some checks are driven by arguments rather than by KB_HOST: without them they exit 2 on `usage:` and look
// like a broken check. Pass what the runner already knows (the sandbox port and its DSH home).
function extraArgs(file) {
  if (file === 'check-gate-live.mjs') {
    const port = String(host).includes(':') ? String(host).split(':').pop() : '3080'
    const home = process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : join(process.env.HOME || '', '.dsh')
    return ['--dsh-port', port, '--dsh-home', home]
  }
  // These know how to skip the page of a bundle that is off (Atlas, Language…) instead of reading its absence as a defect.
  if (frozen && FROZEN_AWARE.has(file)) return ['--frozen']
  return []
}

let activeChildPid = null
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (activeChildPid !== null) { try { process.kill(-activeChildPid, 'SIGTERM') } catch { /* gone */ } }
    process.exit(sig === 'SIGINT' ? 130 : 143)
  })
}

function runOne(file) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [join(HERE, file), ...extraArgs(file)], {
      cwd: REPO,
      env: { ...process.env, KB_HOST: host },
      stdio: ['ignore', 'pipe', 'pipe'],
      // Own process group: a check that leaves a Chrome behind is killed whole, not just its node parent.
      detached: true,
    })
    activeChildPid = child.pid
    let buf = ''
    const keep = (d) => { buf = (buf + d.toString()).slice(-64000) }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try { process.kill(-child.pid, 'SIGTERM') } catch { /* gone */ }
      setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL') } catch { /* gone */ } }, 5000)
    }, Math.max(perCheck, (LIVE_MIN_SECONDS[file] || 0) * 1000))
    // 'exit', not 'close': a grandchild (Chrome) can hold the pipes open after the check died.
    child.on('exit', (code) => {
      clearTimeout(timer)
      const ms = Date.now() - started
      // The checks answer in three ways, not two: exit 3 means « I could not measure » (the sandbox already has
      // servers, no session to open, no model). Counting that as a failure is what turned environment gaps into
      // phantom defects in the October campaign.
      const status = timedOut ? 'timeout' : code === 0 ? 'pass' : code === 3 ? 'inconclusive' : 'fail'
      writeFileSync(join(out, file.replace(/\.mjs$/, '.log')), `# ${file}\n# host=${host} status=${status} code=${code} ms=${ms}\n\n${buf}\n`)
      resolve({ file, status, code, ms, tail: buf.trim().split('\n').slice(-4).join('\n') })
    })
  })
}

// --frozen: the bundles the soft-takeoff plan switches off. A check of one of them is not run (it would only read « 404 »); it is listed as `skipped`, never as a pass.
const planOff = frozen
  ? new Set(Object.entries(JSON.parse(readFileSync(join(REPO, 'docs', 'tests', 'soft-takeoff', 'plugins.json'), 'utf8')).bundles).filter(([, e]) => e.state === 'off').map(([dir]) => dir))
  : new Set()
const offBundlesOf = (file) => (LIVE_NEEDS[file] || []).filter((b) => planOff.has(b))

const all = discover()
const list = only.length ? all.filter((f) => only.some((o) => f.includes(o))) : all
if (!list.length) {
  console.error(`check-all-live: no check matched ${JSON.stringify(only)} (${all.length} available)`)
  process.exit(2)
}

console.log(`check-all-live: ${list.length} checks on KB_HOST=${host}, ${perCheck / 1000}s each → ${out}`)
const results = []
for (const file of list) {
  if (existsSync(stopFile)) {
    console.log(`STOP file found (${stopFile}) — stopping after ${results.length}/${list.length}`)
    break
  }
  process.stdout.write(`  ${file} … `)
  const off = offBundlesOf(file)
  const r = off.length > 0 ? { file, status: 'skipped', code: null, ms: 0, tail: `bundle off in the freeze: ${off.join(', ')}` } : await runOne(file)
  results.push(r)
  console.log(`${r.status} (${r.ms} ms)${r.status === 'pass' ? '' : '\n    ' + r.tail.replace(/\n/g, '\n    ')}`)
  if (failFast && r.status !== 'pass' && r.status !== 'skipped') break
}

const counts = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a }, {})
writeFileSync(join(out, 'results.json'), JSON.stringify({ at: new Date().toISOString(), host, perCheck, counts, results }, null, 2))
console.log(`\nsummary: ${JSON.stringify(counts)} → ${join(out, 'results.json')}`)
process.exit(results.some((r) => r.status !== 'pass' && r.status !== 'skipped') ? 1 : 0)

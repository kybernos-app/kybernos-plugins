#!/usr/bin/env node
// --dev: impacted components before merging. --shared: full integration batch.
//
//   node scripts/run-all-tests.mjs [--jobs N] [--timeout 240] [--only <text>] [--list] [--verbose] [--no-cache]
//
// Local CLI runs share a machine budget with other checkouts and the Vitest launcher. A full run also
// caches its green files in `.test-cache.json`, keyed by a fingerprint of the whole tree (path + size + mtime of every file under
// scripts/, packages/, skills/, services/): the next run on the SAME tree replays the greens instead of re-spawning them, and any
// edit anywhere invalidates everything (conservative on purpose — a cache that occasionally misses is fine, one that lies is not).
// `--no-cache` (or `--only`) always runs for real.
//
// CI runs the same files (scripts/test-*.mjs from the root, packages/*/test*.mjs from their folder, the `node --test` folders, the repository skills' tests, the services'
// `*.test.mjs`), but only on a push to main or a pull request. `dev` is merged on this machine, so until this runner existed the full suite never ran before a merge and a red
// file stayed red for days (four of them on 2026-10-23). This runner is named « run-all », not « test-all », so that the CI loop over
// scripts/test-*.mjs does not start it inside itself.
//
// Files run a few at a time. A file that fails is run once more on its own (a port, a timer or a busy machine fail a parallel run for no product
// reason): it is « red » only if it fails again, « flaky » if it passes (listed, not counted). The output is a summary, never the logs: for each red
// file the last lines of its output; every `SKIPPED:` line a test printed is counted (a skip is not a pass).
// Every file gets a temp folder of its own (TMPDIR), deleted when it ends: the folders the tests forget filled the disk (12 GB in a day, 2026-12-18).
// Exit 0 when nothing is red, 1 otherwise.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Jobs by default: every core but two (the owner's app lives on the same machine), clamped so a tiny box still runs 2 and a huge one does not thrash. */
export function defaultJobs () {
  return Math.max(2, Math.min(10, availableParallelism() - 2))
}

const CACHE_NAME = '.test-cache.json'
const FINGERPRINT_DIRS = ['scripts', 'packages', 'skills', 'services']

/** A cheap, conservative fingerprint of the tree the tests read: `rel:size:mtimeMs` for every file (the cache file itself excluded). Any edit changes it; a mere `touch` only costs a re-run. */
export function fingerprint (root) {
  const h = createHash('sha256')
  const walk = (dir, rel) => {
    let names
    try { names = readdirSync(dir).sort() } catch { return }
    for (const name of names) {
      if (name === 'node_modules' || name === CACHE_NAME) continue
      const full = join(dir, name); const r = rel + '/' + name
      let st
      try { st = statSync(full) } catch { continue }
      if (st.isDirectory()) walk(full, r)
      else if (st.isFile()) h.update(r + ':' + st.size + ':' + Math.round(st.mtimeMs) + '\n')
    }
  }
  for (const d of FINGERPRINT_DIRS) walk(join(root, d), d)
  return h.digest('hex')
}

function readCache (root, fp) {
  try {
    const c = JSON.parse(readFileSync(join(root, CACHE_NAME), 'utf8'))
    return c && c.fp === fp && c.green && typeof c.green === 'object' ? c.green : null
  } catch { return null }
}
function writeCache (root, fp, green) {
  try { writeFileSync(join(root, CACHE_NAME), JSON.stringify({ fp, green })) } catch { /* a cache that cannot be written is a slower run, not an error */ }
}

/** Deletes a folder, whatever is still being written in it; what resists is left to `sweepTemps` of a later run. */
function drop (dir) {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }) } catch { /* swept later */ }
}

/** Deletes the temp folders of runs that were killed before they could do it (`kbt-<pid>-…` whose process is gone). */
export function sweepTemps (base = tmpdir()) {
  let names
  try { names = readdirSync(base) } catch { return }
  for (const name of names) {
    const pid = Number(/^kbt-(\d+)-[A-Za-z0-9]{6}$/.exec(name)?.[1])
    if (!(pid > 0)) continue
    try { process.kill(pid, 0) } catch (e) { if (e.code === 'ESRCH') drop(join(base, name)) }
  }
}

/** What runs, in CI's order: `{ rel, cwd, args }` per file. `root` is the repo (a fixture tree in the test of this runner). */
export function discover (root) {
  const out = []
  const ls = (dir) => { try { return readdirSync(dir).sort() } catch (e) { return [] } }
  for (const f of ls(join(root, 'scripts'))) if (/^test-.*\.mjs$/.test(f)) out.push({ rel: 'scripts/' + f, cwd: root, args: [join('scripts', f)] })
  for (const d of ls(join(root, 'packages'))) {
    const dir = join(root, 'packages', d)
    for (const f of ls(dir)) if (/^test.*\.mjs$/.test(f)) out.push({ rel: 'packages/' + d + '/' + f, cwd: dir, args: [f] })
    // A package may keep plain test scripts in a `test/` folder (dsh-db-viewer: its only read-only check ran in no gate until 2026-11-08); run from the package folder.
    for (const f of ls(join(dir, 'test'))) if (/^test.*\.mjs$/.test(f)) out.push({ rel: 'packages/' + d + '/test/' + f, cwd: dir, args: [join('test', f)] })
  }
  // The standalone services (the sign-in gate, the public front desk) keep their tests in a `test/` folder, run by the node test runner (as CI does).
  for (const d of ['kybernos-gate', 'front-desk']) {
    const dir = join(root, 'packages', d)
    const files = ls(join(dir, 'test')).filter((f) => /\.test\.mjs$/.test(f))
    if (files.length > 0) out.push({ rel: 'packages/' + d + '/test/*.test.mjs', cwd: dir, args: ['--test'].concat(files.map((f) => join('test', f))) })
  }
  // A skill kept in the repository (skills/<name>/) is the manual of a tested script (docs/dev/skills-vs-plugins.md): its test runs here.
  for (const d of ls(join(root, 'skills'))) {
    for (const f of ls(join(root, 'skills', d, 'scripts'))) if (/^test.*\.mjs$/.test(f)) out.push({ rel: 'skills/' + d + '/scripts/' + f, cwd: root, args: [join('skills', d, 'scripts', f)] })
  }
  // The services (the cloud computer's image, the skills relay) keep `*.test.mjs` files beside their code, written for the node test runner: one job per service folder. They ran in
  // no gate until 2026-10-24 (the reporter was changed with its test outside the loop, so it could go red while the suite stayed green).
  for (const d of ls(join(root, 'services'))) {
    const dir = join(root, 'services', d)
    const files = ls(dir).filter((f) => /\.test\.mjs$/.test(f))
    if (files.length > 0) out.push({ rel: 'services/' + d + '/*.test.mjs', cwd: dir, args: ['--test'].concat(files) })
  }
  return out
}

/** Runs one file: `{ ok, code, ms, tail, skips }`. `timeoutMs` kills it (code 'timeout'). `temp` is its temp folder, deleted when it ends. */
export function runOne (job, timeoutMs, temp) {
  return new Promise((resolveRun) => {
    const started = Date.now()
    let text = ''
    const args = job.args[0] === '--test' ? ['--test', '--test-concurrency=1', ...job.args.slice(1)] : job.args
    const env = { ...process.env, FORCE_COLOR: '0', ...(temp ? { TMPDIR: temp, TMP: temp, TEMP: temp } : {}) }
    // A nested `node --test` otherwise skips the suite and can report a false green.
    delete env.NODE_TEST_CONTEXT
    const child = spawn(process.execPath, args, { cwd: job.cwd, stdio: ['ignore', 'pipe', 'pipe'], env })
    const keep = (chunk) => { text += chunk; if (text.length > 400000) text = text.slice(-200000) }
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    const timer = setTimeout(() => { try { child.kill('SIGKILL') } catch (e) { /* gone */ } }, timeoutMs)
    child.on('error', (e) => { clearTimeout(timer); resolveRun({ ok: false, code: 'spawn: ' + e.message, ms: Date.now() - started, tail: [], skips: [] }) })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (temp) drop(temp)
      const lines = text.split(/\r?\n/)
      const skips = lines.filter((l) => /^SKIPPED: /.test(l) || /SAUTÉE \(pas verte\)/.test(l))
      // Count the spec or TAP summary once, not every # SKIP annotation as well.
      for (const line of lines) {
        const native = /^(?:ℹ|#) skipped ([1-9]\d*)$/.exec(line)
        if (native) skips.push(`SKIPPED: node:test ${job.rel} (${native[1]})`)
      }
      resolveRun({
        ok: code === 0,
        code: signal === 'SIGKILL' ? 'timeout' : code,
        ms: Date.now() - started,
        tail: lines.filter((l) => l.trim() !== '').slice(-40),
        skips
      })
    })
  })
}

/** The whole run: `{ total, red: [{ rel, code, tail }], flaky: [rel], skips: Map(line → n), seconds, cached }`. */
export async function runAll ({ root = REPO, jobs = defaultJobs(), timeoutMs = 240000, only = '', selection, cache = true, onDone = () => {} } = {}) {
  const started = Date.now()
  const list = selection ?? discover(root).filter((j) => only === '' || j.rel.includes(only))
  const useCache = cache && only === '' && !selection
  const fp = useCache ? fingerprint(root) : null
  const green = useCache ? (readCache(root, fp) || {}) : {}
  let cached = 0
  const results = new Map()
  let next = 0
  sweepTemps()
  const temps = mkdtempSync(join(tmpdir(), 'kbt-' + process.pid + '-'))   // short on purpose: a unix socket path holds 104 characters on macOS
  let made = 0
  const run = (job) => { const temp = join(temps, String(made++)); mkdirSync(temp); return runOne(job, timeoutMs, temp) }
  const worker = async () => {
    while (next < list.length) {
      const job = list[next++]
      const hit = green[job.rel]
      const r = hit ? { ok: true, code: 0, ms: 0, tail: hit.tail || [], skips: hit.skips || [], cached: true } : await run(job)
      if (hit) cached += 1
      results.set(job.rel, r)
      onDone(job, r, results.size, list.length)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker))
  const red = []
  const flaky = []
  const flakyTails = {}
  for (const job of list) {
    const first = results.get(job.rel)
    if (first.ok) continue
    const again = await run(job)   // alone, nothing else running
    if (again.ok) { flaky.push(job.rel); flakyTails[job.rel] = first.tail }   // what the parallel run said before it passed alone: the only trace of a flake
    else red.push({ rel: job.rel, code: again.code, tail: again.tail })
    results.set(job.rel, again)
  }
  drop(temps)
  const skips = new Map()
  for (const r of results.values()) for (const s of r.skips) skips.set(s, (skips.get(s) || 0) + 1)
  if (useCache) {
    const fresh = { ...green }
    for (const job of list) { const r = results.get(job.rel); if (r && r.ok && !r.cached) fresh[job.rel] = { tail: r.tail, skips: r.skips } }
    // Keyed on the tree as the run LEAVES it: tests may drop marker/scratch files in the tree (the flaky fixture does), and the
    // next run starts from exactly that state — keying on the pre-run tree would miss the cache every time such a file exists.
    writeCache(root, fingerprint(root), fresh)
  }
  return { total: list.length, red, flaky, flakyTails, skips, seconds: Math.round((Date.now() - started) / 1000), cached }
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt }
  const flag = (name) => process.argv.includes('--' + name)
  const only = arg('only', '')
  const dev = flag('dev'), shared = flag('shared')
  const { snapshot, planDev, batchReceipt } = await import('./impact-plan.mjs')
  // Gate modes accept their own mode flag, inspection switches and an explicit worker count; never test filters or selection overrides.
  const gateArgv = process.argv.slice(2)
  const gateArgs = new Set([...(dev ? ['--dev'] : shared ? ['--shared'] : []), '--list', '--verbose'])
  const gateUnknown = gateArgv.filter((a, i) => !(a === '--jobs' || (i > 0 && gateArgv[i - 1] === '--jobs' && /^[1-9]\d*$/.test(a))) && !gateArgs.has(a))
  if ((dev || shared) && gateUnknown.length > 0) throw Error('Gate modes do not accept filters or overrides')
  const before = dev || shared ? snapshot(REPO, dev) : null
  const all = discover(REPO)
  const plan = dev ? planDev(REPO, before, all) : { jobs: all.filter(x => !only || x.rel.includes(only)), full: !only, reason: 'requested' }
  if (!plan.jobs.length) throw Error('No matching tests; refusing an empty verdict')
  const check = () => {
    if (before && JSON.stringify(before) !== JSON.stringify(snapshot(REPO, dev))) throw Error('Candidate or dev moved; revalidate before merging')
  }
  if (before) console.error(`[tests] ${before.head} ${plan.full ? 'full' : 'impact'} ${plan.jobs.length}/${all.length}: ${plan.reason}`)
  if (flag('list')) {
    for (const j of plan.jobs) console.log(j.rel)
    process.exit(0)
  }
  if (!existsSync(join(REPO, 'packages'))) { console.error('not run: no packages/ folder next to scripts/'); process.exit(3) }
  const verbose = flag('verbose')
  const { withCapacity } = await import('./local-capacity.mjs')
  const requested = Number(arg('jobs', String(defaultJobs())))
  const receipt = before && plan.full ? batchReceipt(REPO, before.head, all.length) : null
  const res = await withCapacity(!only || requested > 1, requested, async jobs => {
    check()
    const joined = receipt?.joined()
    if (joined) {
      console.log(`[tests] joined full run for ${before.head}: ${all.length} files, 0 RED, ${joined.skips} skip categories`)
      return null
    }
    process.env.KB_TEST_OWNER = String(process.pid)
    let nextNotice = Date.now() + 30000
    const result = await runAll({
      selection: before ? plan.jobs : undefined,
      jobs, timeoutMs: Number(arg('timeout', '240')) * 1000, only, cache: !flag('no-cache'),
      onDone: (job, r, done, total) => {
        if (verbose) console.log((r.ok ? '  ✓ ' : '  ✗ ') + job.rel + '  (' + (r.ms / 1000).toFixed(1) + ' s)')
        else if (Date.now() >= nextNotice) {
          console.error(`[tests] progress ${done}/${total} files checked; final verdict pending`)
          nextNotice = Date.now() + 30000
        }
      }
    })
    check()
    receipt?.record(result)
    return result
  })
  if (!res) process.exit(0)
  console.log('\n' + res.total + ' test files in ' + res.seconds + ' s: ' + (res.total - res.red.length) + ' green, ' + res.red.length + ' RED' + (res.flaky.length > 0 ? ', ' + res.flaky.length + ' flaky (red in the parallel run, green alone)' : '') + (res.cached > 0 ? ', ' + res.cached + ' replayed from cache (same tree, --no-cache to force)' : ''))
  for (const rel of res.flaky) {
    console.log('  flaky  ' + rel)
    for (const l of (res.flakyTails[rel] || []).slice(-30)) console.log('           ' + l.slice(0, 200))
  }
  for (const r of res.red) {
    console.log('  RED    ' + r.rel + '  (exit ' + r.code + ')')
    for (const l of r.tail.slice(-5)) console.log('           ' + l.slice(0, 200))
  }
  if (res.skips.size > 0) {
    console.log(res.skips.size + ' kind(s) of skip (a skip is not a pass):')
    // Every kind is printed: a list cut at eight hid twenty kinds, and a new skip with them (2026-11-08).
    for (const [s, n] of [...res.skips].sort((a, b) => b[1] - a[1])) console.log('  ' + n + ' × ' + s.slice(0, 160))
  }
  process.exit(res.red.length === 0 ? 0 : 1)
}

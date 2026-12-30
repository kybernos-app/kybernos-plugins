#!/usr/bin/env node
// The scheduler stays outside the governor's process group, even during synchronous ALM or git work.
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { recordResult } from '../../packages/kybernos-db/modules/alm.mjs'
import { ALM_ACTOR } from './lib/alm-runner.mjs'
import { dshHomeOf, openContext } from './lib/context.mjs'
import { defer, hidSeconds, options, sample } from './lib/idle.mjs'
import { main } from './run.mjs'

const self = fileURLToPath(import.meta.url)
const dir = join(dshHomeOf(), 'kybernos', 'kybernos-db', 'recette')
const log = (...args) => console.log(new Date().toISOString(), '[idle]', ...args)

export function lock (folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(folder, 'idle-lock.sqlite'))
  try { db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE') } catch (e) { db.close(); throw e }
  return db
}

export function blockPending (db, runId, reason) {
  for (const row of db.list('test_result')) {
    if (row.values.run !== runId || row.values.verdict !== 'not_run') continue
    const r = recordResult(db, { result: row.id, verdict: 'blocked', evidence: 'idle-interrupted: ' + reason }, ALM_ACTOR, 'agent')
    if (!r.ok) throw Error('Cannot close interrupted run: ' + r.error)
  }
}

function reconcile (ref, reason) {
  const ctx = openContext({ dbId: ref.dbId })
  try { blockPending(ctx.db, ref.runId, reason) } finally { ctx.cleanup() }
}

// The governor starts this worker as the leader of a new process group. Check again
// AFTER admission: an old request, a different lease or a missing grant cannot start auto.
async function worker (name, args) {
  if (!/^idle-[0-9a-f-]{36}$/.test(name)) throw Error('Invalid lease name')
  const base = join(dir, name)
  let stopped = false
  process.on('SIGTERM', () => { stopped = true })
  const m = await sample(name, process.ppid)
  const reason = defer(m, options(args))
  if (reason || m.pgid !== process.pid) { log('deferred:', reason || 'lease not confirmed'); return 75 }
  if (stopped || !existsSync(base)) return 75
  log('auto started', name, 'pgid', process.pid)
  return leadGroup(base, [self, '--auto', name, ...args])
}

function withdraw (base) {
  try { unlinkSync(base) } catch (e) { if (e.code !== 'ENOENT') throw e }
}

// Stay alive as group leader throughout escalation. A live PID cannot be reused;
// neither a stale file nor an untrusted measurement ever supplies a signal target.
export async function leadGroup (base, command, grace = 1500) {
  writeFileSync(base + '.tmp', String(process.pid), { flag: 'wx', mode: 0o600 })
  renameSync(base + '.tmp', base + '.pgid')
  const parent = process.ppid
  let stopping = false
  process.on('SIGTERM', () => { stopping = true })
  if (!existsSync(base)) return 75
  const runner = spawn(process.execPath, command, { stdio: 'inherit' })
  let result
  runner.once('error', () => { stopping = true })
  runner.once('exit', (code, sig) => { if (sig) stopping = true; else result = code })
  while (!stopping && parent === process.ppid && existsSync(base)) {
    if (result !== undefined) {
      writeFileSync(base + '.finished', String(result), { mode: 0o600 })
      return result
    }
    await sleep(50)
  }
  withdraw(base)
  process.kill(-process.pid, 'SIGTERM')
  await sleep(grace)
  process.kill(-process.pid, 'SIGKILL')
}

function currentIdle () {
  return hidSeconds(execFileSync('/usr/sbin/ioreg', ['-r', '-c', 'IOHIDSystem', '-d', '1'], { encoding: 'utf8', timeout: 700, killSignal: 'SIGKILL' }))
}

export function makeGuard (base, threshold, readIdle = currentIdle) {
  return {
    check () { if (!existsSync(base)) throw Error('Idle grant withdrawn') },
    publish () {
      let seconds
      try { seconds = readIdle() } catch { /* fail closed */ }
      if (!Number.isFinite(seconds) || seconds < threshold) {
        withdraw(base)
        throw Error('HID activity or unavailable before verdict')
      }
      this.check()
    },
    started (dbId, runId) { writeFileSync(base + '.run', JSON.stringify({ dbId, runId }), { flag: 'wx', mode: 0o600 }) },
  }
}

async function auto (name, args) {
  if (!/^idle-[0-9a-f-]{36}$/.test(name)) throw Error('Invalid lease name')
  const base = join(dir, name)
  if (Number(readFileSync(base + '.pgid')) !== process.ppid) return 75
  const guard = makeGuard(base, options(args).idle)
  guard.publish()
  return main(['auto'], { out: console.log, err: console.error, guard })
}

function launch (name, args) {
  return spawn(process.execPath, [join(homedir(), '.dsh', 'tools', 'agents-gov.mjs'), 'run', '--class', 'heavy', '--chrome', '--wait', '0',
    '--name', name, '--timeout', '1800', '--', process.execPath, self, '--worker', name, ...args], { stdio: 'inherit', detached: true })
}

export async function supervise ({ folder = dir, args = [], limits, signal, measure = sample, start = launch, report = log, closeRun = reconcile, poll = 1000 }) {
  const name = 'idle-' + randomUUID()
  const base = join(folder, name)
  writeFileSync(base, '', { flag: 'wx', mode: 0o600 })
  const child = start(name, args, base)
  const done = new Promise(resolve => {
    child.once('error', e => resolve({ error: e.message }))
    child.once('exit', (code, sig) => resolve({ code, sig }))
  })
  let reason = null
  let last = Date.now()
  const halt = new AbortController()
  const cancel = () => halt.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  done.then(cancel)
  try {
    while (!halt.signal.aborted && !signal?.aborted) {
      await sleep(poll, undefined, { signal: halt.signal }).catch(() => {})
      if (halt.signal.aborted) break
      try {
        const m = await measure(name, child.pid)
        if (halt.signal.aborted || existsSync(base + '.finished')) break // a completed governor may already have released its lease
        const now = Date.now()
        reason = now < last || now - last > poll + 1500 ? 'watchdog gap' : defer(m, limits)
        last = now
        if (existsSync(base + '.pgid') && m.pgid !== Number(readFileSync(base + '.pgid'))) reason = 'lease lost'
      } catch (e) { reason = 'unknown measurement: ' + e.message }
      if (reason) break
    }
    if (signal?.aborted) reason = 'scheduler stopped'
    if (!reason && halt.signal.aborted) {
      const { code, sig } = await done
      if (sig || code === 124 || code === 143) reason = 'governor terminated or timed out'
    }
    withdraw(base)
    const result = await done
    if (!reason && existsSync(base + '.pgid') && !existsSync(base + '.finished')) reason = 'worker interrupted'
    const ref = existsSync(base + '.run') && JSON.parse(readFileSync(base + '.run', 'utf8'))
    if (ref && (reason || result.code !== 0)) closeRun(ref, reason || 'worker exited without completing')
    const status = reason ? 'interrupted' : result.code === 75 ? 'deferred' : result.code === 0 ? 'finished' : 'nonzero exit'
    report(status, name, reason || '', result)
    return status
  } finally {
    signal?.removeEventListener('abort', cancel)
    for (const suffix of ['', '.tmp', '.pgid', '.finished', '.run']) withdraw(base + suffix)
  }
}

export async function schedule ({ args = [], signal, measure = sample, run = supervise, report = log, pause = sleep, now = Date.now }) {
  const limits = options(args)
  let next = now()
  while (!signal.aborted) {
    const at = now()
    let reason = at < next - 1000 || at > next + 2000 ? 'clock change or wake' : null
    if (!reason) {
      try { reason = defer(await measure(), limits) } catch (e) { reason = 'unknown measurement: ' + e.message }
    }
    if (signal.aborted) break
    if (reason) report('deferred:', reason)
    else if (await run({ args, signal, limits, report }) === 'interrupted') reason = 'cooldown'
    const wait = Math.max(limits.interval, ['cooldown', 'clock change or wake'].includes(reason) ? limits.idle : 0) * 1000
    next = now() + wait
    if (!signal.aborted) await pause(wait, undefined, { signal }).catch(e => { if (!signal.aborted) throw e })
  }
}

if (process.argv[1] === self) {
  const args = process.argv.slice(2)
  if (args[0] === '--worker') process.exitCode = await worker(args[1], args.slice(2))
  else if (args[0] === '--auto') process.exitCode = await auto(args[1], args.slice(2))
  else if (args[0] === '--check') log('admission:', defer(await sample(), options(args.slice(1))) || 'eligible')
  else {
    const db = lock(dir)
    const controller = new AbortController()
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => controller.abort())
    try { await schedule({ args, signal: controller.signal }) } finally { db.close() }
  }
}

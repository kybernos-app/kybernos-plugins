// Local, per-OS-user admission for independent checkouts. No daemon or repository data.
import { DatabaseSync } from 'node:sqlite'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir, totalmem, freemem, hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const directory = join(homedir(), '.cache', 'kybernos', 'test-capacity', encodeURIComponent(hostname()))
export function capacity (level, bytes = totalmem()) {
  if (level >= 4) return 1
  if (level >= 2 || bytes <= 8 * 2 ** 30) return 2
  return 4
}

export function machineLimit () {
  if (process.platform === 'darwin') {
    try {
      const level = Number(execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], { timeout: 1000 }))
      if ([1, 2, 4].includes(level)) return capacity(level)
    } catch { /* Older macOS. */ }
    return 2
  }
  const ratio = freemem() / totalmem()
  return capacity(ratio < 0.05 ? 4 : ratio < 0.12 ? 2 : 1)
}

function alive (pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid > 2147483647) return false
  try { process.kill(pid, 0); return true } catch (e) { return e.code !== 'ESRCH' }
}

export function openQueue (dir = directory) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'queue-v1.sqlite'))
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT, pid INTEGER NOT NULL, heavy INTEGER NOT NULL,
      slots INTEGER NOT NULL DEFAULT 0, child INTEGER, created INTEGER NOT NULL)`)
  const remove = id => db.prepare('DELETE FROM queue WHERE id=?').run(id)
  function transaction (fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const rows = db.prepare('SELECT * FROM queue ORDER BY id').all().filter(row => {
        if (alive(row.pid) || (row.child && alive(row.child))) return true
        remove(row.id)
        return false
      })
      const value = fn(rows)
      db.exec('COMMIT')
      return value
    } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  return {
    enqueue: heavy => db.prepare('INSERT INTO queue(pid,heavy,created) VALUES(?,?,?)').run(process.pid, Number(heavy), Date.now()).lastInsertRowid,
    claim: (id, requested, limit) => transaction(rows => {
      const me = rows.find(row => row.id === id)
      if (!me) throw Error('Missing local test ticket')
      if (me.slots) return me.slots
      const active = rows.filter(row => row.slots)
      // FIFO within each lane, with one shared line at critical pressure.
      if (rows.some(row => row.id < id && !row.slots && (limit === 1 || row.heavy === me.heavy))) return 0
      // Never preempt an existing allocation, including older three-worker runs.
      const suiteLimit = limit >= 4 ? 3 : 1
      const activeSuites = active.filter(row => row.heavy).length
      if (me.heavy && activeSuites >= suiteLimit) return 0
      const used = active.reduce((sum, row) => sum + row.slots, 0)
      const reserve = !me.heavy && activeSuites < suiteLimit && rows.some(row => row.heavy && !row.slots && row.id < id)
      if (used >= limit || reserve) return 0
      // Leave room for later suites: four workers split 2 + 1 + 1.
      // If a legacy run already holds three, use the last slot rather than idle.
      const available = limit - used
      const share = Math.max(1, available - (suiteLimit - activeSuites - 1))
      const slots = Math.min(requested, me.heavy ? Math.min(2, share) : 1, available)
      db.prepare('UPDATE queue SET slots=? WHERE id=?').run(slots, id)
      return slots
    }),
    child: (id, pid) => db.prepare('UPDATE queue SET child=? WHERE id=?').run(pid, id),
    status: () => transaction(rows => rows),
    remove, close: () => db.close()
  }
}

export async function withCapacity (heavy, requested, run, { dir, limit = machineLimit, timeout = 3600000, signal } = {}) {
  if (!Number.isSafeInteger(requested) || requested < 1) throw Error('Expected a positive integer worker count')
  if (dir === undefined && process.env.KB_TEST_OWNER && alive(Number(process.env.KB_TEST_OWNER))) throw Error('Nested test queue admission refused')
  const queue = openQueue(dir)
  const start = Date.now()
  let id
  try {
    id = queue.enqueue(heavy)
    let nextNotice = start
    for (;;) {
      signal?.throwIfAborted()
      if (Date.now() - start >= timeout) throw Error('Timed out waiting for local test capacity')
      const slots = queue.claim(id, requested, limit())
      if (slots) {
        console.error(`[tests] ticket ${id}: ${slots} worker(s), waited ${Math.round((Date.now() - start) / 1000)}s`)
        return await run(slots, pid => queue.child(id, pid))
      }
      const now = Date.now()
      if (now >= nextNotice) {
        console.error(`[tests] ticket ${id}: queued for local test capacity (${Math.floor((now - start) / 1000)}s)`)
        nextNotice = now + 60000
      }
      await delay(1000, undefined, { signal })
    }
  } finally {
    try { if (id !== undefined) queue.remove(id) } finally { queue.close() }
  }
}

// Run from the server checkout, including its worktrees. Vitest 5 reads this cap natively.
export function runServer (args, slots, track) {
  return new Promise((resolveRun, reject) => {
    const child = spawn('pnpm', args, { stdio: 'inherit', env: { ...process.env,
      KB_TEST_OWNER: String(process.pid), VITEST_MAX_WORKERS: String(slots) } })
    const stop = signal => { if (child.pid) child.kill(signal) }
    const interrupt = () => stop('SIGINT')
    const terminate = () => stop('SIGTERM')
    process.on('SIGINT', interrupt)
    process.on('SIGTERM', terminate)
    child.once('error', reject)
    child.once('close', (code, signal) => {
      process.off('SIGINT', interrupt)
      process.off('SIGTERM', terminate)
      resolveRun(code ?? (signal === 'SIGINT' ? 130 : 143))
    })
    if (child.pid) track(child.pid)
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'status') {
    const q = openQueue()
    try { console.log(JSON.stringify({ limit: machineLimit(), tickets: q.status() })) } finally { q.close() }
  } else if (['ci:fast', 'ci', 'test'].includes(command)) {
    const requested = Number(process.env.VITEST_MAX_WORKERS || 3)
    process.exitCode = await withCapacity(true, requested, (slots, track) => runServer([command, ...args], slots, track))
  } else throw Error('Expected status, ci:fast, ci or test [filters]')
}

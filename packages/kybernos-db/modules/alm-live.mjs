// One local foreground test per profile. Activity is disposable, never verdict evidence.
import { closeSync, constants, fstatSync, openSync, readSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const file = root => join(root, 'alm-live.json')
const idle = () => ({ ok: true, active: [], ttl: 0 })

// Wrap the executing test body, not the queue or reservation. A failed monitor
// must not fail the test, and a lost producer expires even without finally.
export async function withActivity (root, { db, run, commits, result, rev }, execute) {
  const beat = active => {
    try {
      const target = file(root), tmp = target + '.' + randomUUID()
      const data = active ? { v: 1, db, run, commits, result, rev, at: Date.now() } : {}
      writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
      renameSync(tmp, target)
    } catch { /* no activity is safer than a guessed status */ }
  }
  beat(true)
  const timer = setInterval(beat, 400, true).unref()
  try { return await execute() } finally { clearInterval(timer); beat(false) }
}

function pulse (root) {
  const fd = openSync(file(root), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const s = fstatSync(fd)
    if (!s.isFile() || s.size > 1024 || s.nlink !== 1 || (process.getuid && (s.uid !== process.getuid() || (s.mode & 0o077)))) return null
    const bytes = Buffer.alloc(s.size)
    return readSync(fd, bytes) === s.size ? JSON.parse(bytes.toString()) : null
  } finally { closeSync(fd) }
}

export function readActivity (root, service, q, now = Date.now()) {
  try {
    if (!root || typeof q?.db !== 'string' || !q.db || typeof q.run !== 'string' || !q.run) return idle()
    const p = pulse(root)
    if (p?.v !== 1 || p.db !== q.db || p.run !== q.run || typeof p.result !== 'string' || !Number.isSafeInteger(p.rev) || !Number.isSafeInteger(p.at)) return idle()
    if (p.at > now || now - p.at >= 2000 || typeof p.commits !== 'string' || !p.commits.trim()) return idle()
    const { ok, db } = service.byId(q.db)
    if (!ok || db.limited || db.published || db.info().archived !== null) return idle()
    const run = db.get('test_run', q.run)?.values
    if (run?.status !== 'running' || run.commits !== p.commits) return idle()
    const row = db.get('test_result', p.result), r = row?.values
    if (row?.rev !== p.rev || r.run !== q.run || r.verdict !== 'not_run' || !r.claimed_by || !(Date.parse(r.claimed_from) <= p.at)) return idle()
    const ttl = Math.min(p.at + 2000, Date.parse(r.claimed_until)) - now
    return ttl > 0 ? { ok: true, active: [row.id], ttl } : idle()
  } catch { return idle() }
}

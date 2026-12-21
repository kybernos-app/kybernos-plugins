// The life of the remote computers, the same for the two connectors: one computer per chat, started when it is first needed, stopped (or put to sleep) when it is idle.
//
// Every command runs as a TASK: a script left running on the computer, with its output and its exit code in a folder there (`.kybernos/<task>`). Waiting for it is only reading
// that folder, so a cut connection, a closed laptop or a restart of Kybernos loses nothing: the task is found again by its id.
import { createHash, randomBytes } from 'node:crypto'
import { RemoteError } from './http.mjs'

export const LIMITS = { computers: 4, tasksKept: 20, output: 20000, waitDefaultS: 90, waitMaxS: 300 }
const MIN = 60000
const sq = (s) => "'" + String(s).replaceAll("'", "'\\''") + "'"
const newId = (prefix) => prefix + randomBytes(5).toString('hex')

/** Finds the working folder and says what the computer is made of. One line per fact, so that a missing tool only loses its line. */
const PREPARE = [
  'W=/workspace; mkdir -p "$W" 2>/dev/null; [ -w "$W" ] || W="$HOME"; mkdir -p "$W/.kybernos" || exit 9',
  'echo "dir=$W"',
  'echo "cpu=$(nproc 2>/dev/null)"',
  'echo "quota=$(cat /sys/fs/cgroup/cpu.max 2>/dev/null)"',
  'echo "mem=$(awk \'/MemTotal/{print $2}\' /proc/meminfo 2>/dev/null)"',
  'echo "cap=$(cat /sys/fs/cgroup/memory.max 2>/dev/null)"',
  'echo "gpu=$(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null | head -n 4 | tr \'\\n\' \';\')"',
].join('\n')

export const readFacts = (text) => {
  const f = {}
  for (const line of String(text).split('\n')) { const m = /^([a-z]+)=(.*)$/.exec(line.trim()); if (m !== null) f[m[1]] = m[2].trim() }
  const quota = /^(\d+) (\d+)$/.exec(f.quota ?? '')
  const cpus = [Number(f.cpu), quota !== null ? Number(quota[1]) / Number(quota[2]) : NaN].filter((n) => n > 0)
  const mems = [Number(f.mem) * 1024, /^\d+$/.test(f.cap ?? '') ? Number(f.cap) : NaN].filter((n) => n > 0)
  return {
    dir: f.dir && f.dir.startsWith('/') ? f.dir : null,
    cpu: cpus.length > 0 ? Math.round(Math.min(...cpus) * 10) / 10 : null,
    memoryGb: mems.length > 0 ? Math.round(Math.min(...mems) / 1024 ** 3 * 10) / 10 : null,
    gpu: (f.gpu ?? '').split(';').map((g) => g.trim()).filter((g) => g !== '').join(' + ').slice(0, 200) || null,
  }
}

const START = (job, dir) => [
  'cd ' + sq(dir) + ' || exit 9',
  'J=' + sq(job),
  'S=$(command -v bash || command -v sh)',
  'D=$(command -v setsid || true)',
  // The task keeps its own process group (setsid), so that stopping it stops what it started.
  'nohup $D sh -c \'echo $$ > "$1/pid"; "$2" "$1/task.sh" > "$1/out" 2>&1 < /dev/null; echo $? > "$1/exit.tmp"; mv "$1/exit.tmp" "$1/exit"\' kybernos "$J" "$S" > /dev/null 2>&1 &',
  'exit 0',
].join('\n')
const LOOK = (job) => [
  'J=' + sq(job),
  '[ -d "$J" ] || { echo "gone 0"; exit 0; }',
  'P=$(cat "$J/pid" 2>/dev/null); if [ -z "$P" ]; then A=starting; elif kill -0 "$P" 2>/dev/null; then A=running; else A=lost; fi',
  'S=$(cat "$J/exit" 2>/dev/null); [ -n "$S" ] || S=$A',
  'echo "$S $(wc -c < "$J/out" 2>/dev/null || echo 0)"',
  'tail -c ' + LIMITS.output + ' "$J/out" 2>/dev/null',
  'exit 0',
].join('\n')
// `-s TERM`, not `-TERM`: before `--`, dash (the `sh` of Debian and Ubuntu) refuses the short form, and only the task's shell died, not what it had started (seen on E2B, 2026-12-19).
export const KILL = (job) => 'P=$(cat ' + sq(job + '/pid') + ' 2>/dev/null); [ -n "$P" ] || exit 0; kill -s TERM -- -"$P" 2>/dev/null || kill -TERM "$P" 2>/dev/null; sleep 1; kill -s KILL -- -"$P" 2>/dev/null || kill -KILL "$P" 2>/dev/null; exit 0'

/**
 * deps: `store` (store.mjs), `provider(server)` → a promise of the connector with its key (throws no_key), `now()`, `wait(ms, signal)`.
 */
export const createRuntime = ({ store, provider, now = () => Date.now(), wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) => {
  const conns = new Map()
  const starting = new Map()
  /** How many calls (a long transfer, say) use a computer right now: it is never put to sleep under them. */
  const inUse = new Map()
  const state = () => store.get()
  const serverOf = (id) => { const s = state().servers.find((x) => x.id === id); if (s === undefined) throw new RemoteError('no_server'); return s }
  const chosen = (chat) => {
    const s = state()
    const id = typeof chat === 'string' && chat !== '' ? s.chosenBySession[chat] : null
    return s.servers.find((x) => x.id === id) ?? null
  }
  const ttlOf = (server) => Math.round(server.aloneHours * 3600)
  const computerOf = (chat) => { const s = chosen(chat); return s === null ? undefined : state().computers.find((c) => c.chat === chat && c.server === s.id) }
  const forget = (computer) => {
    const s = state()
    s.computers = s.computers.filter((c) => c !== computer)
    conns.delete(computer.id)
    inUse.delete(computer.id)
    store.save()
  }
  const connect = async (computer) => {
    const server = serverOf(computer.server)
    const p = await provider(server)
    let conn = conns.get(computer.id)
    if (conn === undefined) {
      conn = await p.attach(computer.id, ttlOf(server))
      conns.set(computer.id, conn)
      computer.state = 'awake'
      computer.usedAt = now()
      // A computer that sleeps gets its time back when it is woken; the others keep the time they had.
      if (p.sleeps) computer.endsAt = now() + ttlOf(server) * 1000
    }
    return { p, conn }
  }
  /** Runs `work` on the computer; once, a connection that no longer works is made again (the server moved it, or it slept). A computer that is gone is forgotten. */
  const on = async (computer, work) => {
    inUse.set(computer.id, (inUse.get(computer.id) ?? 0) + 1)
    try { return await twice(computer, work) } finally { const n = (inUse.get(computer.id) ?? 1) - 1; if (n > 0) inUse.set(computer.id, n); else inUse.delete(computer.id) }
  }
  const twice = async (computer, work) => {
    for (let round = 0; ; round += 1) {
      try {
        const { p, conn } = await connect(computer)
        return await work(p, conn)
      } catch (e) {
        const known = conns.delete(computer.id)
        if (known && round === 0 && ['unreachable', 'unavailable', 'bad_key', 'not_found', 'cut'].includes(e.code) && e.kept !== true) continue
        if (e.code === 'not_found' && e.kept !== true) { forget(computer); throw new RemoteError('computer_gone') }
        throw e
      }
    }
  }
  const prepare = async (p, conn, signal) => {
    const got = await p.run(conn, PREPARE, { timeoutMs: 60000, signal })
    const facts = readFacts(got.stdout)
    if (got.exitCode !== 0 || facts.dir === null) throw new RemoteError('refused', (got.stderr || 'no folder to work in').slice(0, 300))
    return facts
  }
  const make = async (chat, signal) => {
    const server = chosen(chat)
    if (server === null) throw new RemoteError('not_chosen')
    if (state().computers.filter((c) => c.state !== 'asleep').length + starting.size >= LIMITS.computers) throw new RemoteError('too_many_computers')
    const p = await provider(server)
    const ttlS = ttlOf(server)
    // A plain name: a company's server may keep it as a label, where a chat's id does not fit.
    const conn = await p.create({ ttlS, chat: 'chat-' + createHash('sha256').update(chat).digest('hex').slice(0, 16), signal })
    let facts
    try { facts = await prepare(p, conn, signal) } catch (e) { await p.stop(conn.id).catch(() => {}); throw e }
    const computer = { id: conn.id, server: server.id, chat, state: 'awake', startedAt: now(), usedAt: now(), endsAt: now() + ttlS * 1000, ...facts, tasks: [] }
    conns.set(computer.id, conn)
    state().computers.push(computer)
    store.save()
    return computer
  }
  /** The chat's computer, started if there is none. Two calls at once get the same one. */
  const ensure = (chat, signal) => {
    const have = computerOf(chat)
    if (have !== undefined) return Promise.resolve(have)
    const server = chosen(chat)
    const key = chat + '|' + (server === null ? '' : server.id)
    if (!starting.has(key)) starting.set(key, make(chat, signal).finally(() => starting.delete(key)))
    return starting.get(key)
  }
  const jobOf = (computer, task) => computer.dir + '/.kybernos/' + task.id
  const look = async (computer, task) => {
    const got = await on(computer, (p, conn) => p.run(conn, LOOK(jobOf(computer, task)), { timeoutMs: 30000 }))
    const at = got.stdout.indexOf('\n')
    const [said, size] = got.stdout.slice(0, at < 0 ? undefined : at).trim().split(' ')
    const status = said === 'starting' ? (now() - task.startedAt > MIN ? 'lost' : 'running') : said
    const output = at < 0 ? '' : got.stdout.slice(at + 1)
    if (task.state === 'running' && status !== 'running') {
      task.state = status === 'lost' || status === 'gone' ? 'lost' : 'done'
      task.exitCode = task.state === 'done' ? Number(status) : null
      task.endedAt = now()
      computer.usedAt = now()
      store.save()
    }
    return { output, cut: Number(size) > LIMITS.output }
  }
  const view = (computer, task, extra = {}) => ({ task: task.id, state: task.state, exitCode: task.exitCode ?? null, command: task.command, seconds: Math.round(((task.endedAt ?? now()) - task.startedAt) / 1000), ...extra })
  const follow = async (computer, task, waitS, signal) => {
    const until = now() + Math.min(Math.max(Number(waitS) || 0, 0), LIMITS.waitMaxS) * 1000
    for (let pause = 400; ; pause = Math.min(pause * 1.7, 5000)) {
      const seen = await look(computer, task)
      if (task.state !== 'running' || now() >= until) return view(computer, task, seen)
      await wait(Math.min(pause, Math.max(until - now(), 50)), signal)
      if (signal && signal.aborted) throw new RemoteError('stopped')
    }
  }
  const killTask = async (computer, task) => {
    await on(computer, (p, conn) => p.run(conn, KILL(jobOf(computer, task)), { timeoutMs: 30000 }))
    if (task.state === 'running') { task.state = 'stopped'; task.endedAt = now(); store.save() }
  }
  const find = (chat, taskId) => {
    const computer = computerOf(chat)
    const task = computer === undefined ? undefined : computer.tasks.find((t) => t.id === taskId)
    if (task === undefined) throw new RemoteError('no_task')
    return { computer, task }
  }
  const end = async (computer) => {
    try { await (await provider(serverOf(computer.server))).stop(computer.id) } catch (e) { if (e.code !== 'not_found') throw e }
    forget(computer)
  }

  return {
    chosen, serverOf, computerOf, ensure,
    async run (chat, command, { waitS = LIMITS.waitDefaultS, signal } = {}) {
      const computer = await ensure(chat, signal)
      const task = { id: newId('t'), command: command.replace(/\s+/g, ' ').trim().slice(0, 200), state: 'running', startedAt: now() }
      const job = jobOf(computer, task)
      await on(computer, async (p, conn) => {
        await p.run(conn, 'mkdir -p ' + sq(job), { timeoutMs: 30000, signal })
        await p.upload(conn, job + '/task.sh', new Blob([command + '\n']), { signal })
      })
      // Started once: a connection cut here must not start the same work twice, so this one call is not tried again.
      computer.tasks.push(task)
      computer.usedAt = now()
      while (computer.tasks.length > LIMITS.tasksKept) { const old = computer.tasks.findIndex((t) => t.state !== 'running'); if (old < 0) break; computer.tasks.splice(old, 1) }
      state().uses.tasks += 1
      store.save()
      const { p, conn } = await connect(computer)
      try {
        const got = await p.run(conn, START(job, computer.dir), { timeoutMs: 30000 })
        if (got.exitCode !== 0) throw new RemoteError('refused', got.stderr.slice(0, 300))
      } catch (e) {
        if (e.code !== 'cut' && e.code !== 'timeout') { task.state = 'lost'; task.endedAt = now(); store.save(); throw e }
      }
      try { return await follow(computer, task, waitS, signal) } catch (e) {
        // The person pressed Stop while it was waited for: the work stops too, as a command on this machine would.
        if (e.code === 'stopped') await killTask(computer, task).catch(() => {})
        else e.task = task.id
        throw e
      }
    },
    async look (chat, taskId, waitS, signal) { const { computer, task } = find(chat, taskId); return follow(computer, task, waitS, signal) },
    async stopTask (chat, taskId) { const { computer, task } = find(chat, taskId); await killTask(computer, task); return view(computer, task) },
    async stopComputer (id) { const c = state().computers.find((x) => x.id === id); if (c === undefined) throw new RemoteError('computer_gone'); await end(c) },
    async endServer (serverId) { for (const c of state().computers.filter((x) => x.server === serverId)) await end(c) },
    /** Where `path` is on the computer: inside its working folder unless it is absolute. */
    at: (computer, path) => (path.startsWith('/') ? path : computer.dir + '/' + path.replace(/^(\.\/)+/, '')),
    async put (computer, path, blob, signal) {
      await on(computer, async (p, conn) => {
        await p.run(conn, 'mkdir -p ' + sq(path.slice(0, path.lastIndexOf('/')) || '/'), { timeoutMs: 30000, signal })
        await p.upload(conn, path, blob, { signal })
      })
      computer.usedAt = now()
      state().uses.files += 1
      store.save()
    },
    async fetch (computer, path, take, signal) {
      const got = await on(computer, async (p, conn) => {
        // A file that is not there is not a computer that is gone: asked first, so that the two are never confused.
        const there = await p.run(conn, '[ -f ' + sq(path) + ' ]', { timeoutMs: 30000, signal })
        if (there.exitCode !== 0) throw Object.assign(new RemoteError('missing'), { kept: true })
        const res = await p.download(conn, path, { signal })
        try { return await take(res.body) } finally { res.done() }
      })
      computer.usedAt = now()
      state().uses.files += 1
      store.save()
      return got
    },
    /** A computer started, looked at and stopped, to prove the whole way works. */
    async attempt (server) {
      const p = await provider(server)
      const from = now()
      const conn = await p.create({ ttlS: 300, chat: 'trial' })
      try { const facts = await prepare(p, conn); return { seconds: Math.round((now() - from) / 100) / 10, cpu: facts.cpu, memoryGb: facts.memoryGb, gpu: facts.gpu } } finally { await p.stop(conn.id).catch(() => {}) }
    },
    /** Every minute: reads the tasks still running, gives their computer more time, and lets an idle computer sleep or stop. */
    async tick () {
      for (const computer of [...state().computers]) {
        try {
          if (computer.state === 'asleep') continue
          const server = serverOf(computer.server)
          for (const task of computer.tasks.filter((t) => t.state === 'running')) await look(computer, task)
          const busy = computer.tasks.some((t) => t.state === 'running') || (inUse.get(computer.id) ?? 0) > 0
          if (busy) {
            const ttlS = ttlOf(server)
            if (computer.endsAt - now() < ttlS * 500) { await (await provider(server)).renew(computer.id, ttlS); computer.endsAt = now() + ttlS * 1000; store.save() }
          } else if (now() - computer.usedAt > server.idleMin * MIN) {
            const p = await provider(server)
            if (p.sleeps) { await p.sleep(computer.id); computer.state = 'asleep'; conns.delete(computer.id); store.save() } else await end(computer)
          }
        } catch (e) {
          if (e.code === 'not_found') forget(computer)
          // Any other failure (the VPN is off, the server restarts) is tried again at the next minute; past the time the computer had, there is nothing left to follow.
          else if (now() > computer.endsAt + 10 * MIN && computer.state !== 'asleep' && e.code !== 'computer_gone') forget(computer)
        }
      }
    },
  }
}

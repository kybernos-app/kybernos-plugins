// kybernos-vault — the host's side of Hands: `call(op, params)` over JSON lines, on the stdio of a child it spawned (no path, no port,
// no token on disk) or on a Unix socket a service manager keeps up. It holds no key and never calls anything twice: a request that was
// sent and whose answer did not come (the process died, the socket closed) fails with `hands_gone` and is NOT sent again, because a
// mutation or a private operation may already have been done.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { createConnection } from 'node:net'
import { fileURLToPath } from 'node:url'

export const HANDS_SCRIPT = fileURLToPath(new URL('./hands.mjs', import.meta.url))

export class HandsError extends Error {
  constructor (message, code) { super(message); this.code = code }
}

/** `input`: what Hands writes (readable); `output`: what the host writes to Hands (writable). */
export function createHandsClient (input, output, { timeoutMs = 30_000 } = {}) {
  let nextId = 1
  let gone = false
  const pending = new Map()
  const end = () => {
    gone = true
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new HandsError('Hands stopped before it answered. Check the result before trying again.', 'hands_gone')) }
    pending.clear()
  }
  const rl = createInterface({ input, crlfDelay: Infinity })
  rl.on('line', (line) => {
    let r
    try { r = JSON.parse(line) } catch (e) { return }
    const p = pending.get(r?.id)
    if (p === undefined) return
    pending.delete(r.id)
    clearTimeout(p.timer)
    if (r.ok === true) p.resolve(r.result)
    else p.reject(new HandsError(r.error?.message ?? 'Hands refused.', r.error?.code ?? 'error'))
  })
  rl.on('close', end)
  output.on?.('error', end)

  return {
    call (op, params = {}, options = {}) {
      if (gone) return Promise.reject(new HandsError('Hands is not running.', 'hands_gone'))
      const id = nextId++
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new HandsError('Hands did not answer in time. Check the result before trying again.', 'hands_timeout')) }, options.timeoutMs ?? timeoutMs)
        pending.set(id, { resolve, reject, timer })
        output.write(JSON.stringify({ id, op, params }) + '\n', (err) => { if (err) { clearTimeout(timer); pending.delete(id); reject(new HandsError('Hands could not be reached.', 'hands_gone')) } })
      })
    },
    get gone () { return gone },
    close () { rl.close(); try { output.end() } catch (e) { /* already closed */ } end() }
  }
}

/** Start Hands as a child of this process. Its environment holds no key and nothing of the host's: only what Hands needs to find its folder. */
export function spawnHands ({ dir, keySource = 'file', script = HANDS_SCRIPT, nodePath = process.execPath, extraArgs = [], env = {} } = {}) {
  const child = spawn(nodePath, [script, '--dir', dir, '--key-source', keySource, ...extraArgs], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env }
  })
  const client = createHandsClient(child.stdout, child.stdin)
  child.on('exit', () => client.close())
  child.stderr.on('data', () => {}) // one-line status only; never a value
  return { client, child, stop: () => { client.close(); child.kill() } }
}

/** Connect to a Hands that a service manager keeps up (see deploy/linux). */
export function connectHands (socketPath, options) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath)
    socket.once('error', (e) => reject(new HandsError('Hands is not reachable: ' + e.code, 'hands_gone')))
    socket.once('connect', () => resolve(createHandsClient(socket, socket, options)))
  })
}

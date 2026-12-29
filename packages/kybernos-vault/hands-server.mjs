// kybernos-vault — « Hands »: the one process that holds the unlocked key. It serves the vault over a stream of JSON lines.
//
//   request   {"id": 7, "op": "list", "params": {}}
//   response  {"id": 7, "ok": true, "result": …}   or   {"id": 7, "ok": false, "error": {"code": "…", "message": "…"}}
//
// Why a process of its own: the host (DSH and every plugin and tool in it) never holds the key. The strongest way to reach Hands is the
// stdio of the child the host spawned (`hands-client.mjs`): there is no path, no port and no token on disk to find. A deployment that
// keeps Hands as a service listens on a Unix socket instead, and then each listener has a PROFILE that says which operations it
// serves, so the socket the agent side can reach never serves the ones that return a secret.
//
// No operation returns a secret except `reveal` (the owner asked to see it), and `reveal` is only in the `owner` profile.
import { createInterface } from 'node:readline'
import { openUses } from './vault-uses.mjs'
import { openVault } from './vault-store.mjs'
import { join } from 'node:path'
import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { keyFromRecoveryKit, recoveryKit } from './vault-crypto.mjs'
import { DATA_OPS, makeDataOps } from './hands-ops-data.mjs'
import { LONG_OPS as TOOL_LONG_OPS, TOOL_OPS, makeToolOps } from './hands-ops-tools.mjs'
import { BROWSER_LONG_OPS, BROWSER_OPS, makeBrowserOps } from './hands-ops-browser.mjs'
import { makePayOps, PAY_LONG_OPS, PAY_OPS } from './hands-ops-pay.mjs'
import { makeViewOps, VIEW_OPS } from './hands-ops-view.mjs'
import { LEARN_OPS, makeLearnOps } from './hands-ops-learn.mjs'
import { createNotices } from './vault-notices.mjs'
import { validTask } from './vault-automation.mjs'

/** The operations that wait for a website or a process: served beside the others (`serveStream`), never in front of them. */
export const LONG_OPS = [...TOOL_LONG_OPS, ...BROWSER_LONG_OPS, ...PAY_LONG_OPS, ...VIEW_OPS, ...LEARN_OPS]

export const MAX_LINE = 1024 * 1024

/** What each profile may ask. `owner` is the host's own channel; `agent` is what a socket reachable from the model's side serves. */
export const PROFILES = Object.freeze({
  // The data and tool operations belong to the owner channel only: the host holds that channel, never the `agent` socket.
  owner: new Set(['status', 'unlock', 'lock', 'list', 'add', 'update', 'remove', 'version', 'activity', 'maskText', 'usesList', 'usesGet', 'reveal', 'kit', 'recover', 'notices', 'automationView', 'changeAutomation', 'beginScheduledRead', 'endScheduledRead', ...DATA_OPS, ...TOOL_OPS, ...BROWSER_OPS, ...PAY_OPS, ...VIEW_OPS, ...LEARN_OPS]),
  agent: new Set(['status', 'list', 'activity', 'maskText', 'usesList', 'usesGet'])
})

const fail = (code, message) => { const e = new Error(message); e.code = code; return e }

/**
 * `keyStore`: `{ id, getKey(), unlock?(passphrase), lock?(), locked? }`; `dir`: the vault folder. Returns `handle(request, profile)`.
 * The vault is opened on first use (a locked passphrase store answers `locked` and nothing else happens). `icons`: an icon store to use instead of the real one (tests). `browser`: option bags for the dedicated browser (tests, see hands-ops-browser.mjs).
 */
export function createHandsServer ({ dir, keyStore, now = () => Date.now(), icons, browser }) {
  let vault = null
  let uses = null
  let opening = null // one opening at a time: the long operations below run beside the others, and two first uses must not open the vault twice
  const ensure = async () => {
    if (vault === null) {
      opening ??= openVault({ dir, keyStore, now }).then((v) => { vault = v; uses = openUses({ path: join(dir, 'uses.jsonl'), now }) }).finally(() => { opening = null })
      await opening
    }
    return vault
  }
  const tickets = new Map()
  const reset = () => { vault = null; uses = null; tickets.clear() }
  const notices = createNotices({ dir, now })
  const ctx = { dir, now, icons, browser, key: () => keyStore.getKey(), vault: ensure, uses: async () => { await ensure(); return uses } }
  ctx.claimRead = ({ token, sessionId, runId, task }) => {
    const proof = tickets.get(token)
    if (!proof || proof.until <= now() || proof.sessionId !== sessionId || proof.runId !== runId || proof.task.id !== task.id || proof.task.revision !== task.revision || proof.task.workspace !== task.workspace) return false
    tickets.delete(token)
    return true
  }

  const ops = {
    async status () {
      return { keyStore: keyStore.id, locked: keyStore.locked === true, unlockable: typeof keyStore.unlock === 'function', open: vault !== null, entries: vault !== null ? vault.list().length : null }
    },
    async unlock ({ passphrase }) {
      if (typeof keyStore.unlock !== 'function') throw fail('not_supported', 'This key store has no passphrase.')
      keyStore.unlock(passphrase)
      try { await ensure() } catch (e) { reset(); keyStore.lock?.(); throw e }
      return { locked: false }
    },
    async lock () { keyStore.lock?.(); reset(); return { locked: true } },
    async list () { return (await ensure()).list() },
    async beginScheduledRead ({ task, runId, sessionId, until }) {
      if (!validTask(task) || typeof sessionId !== 'string' || !sessionId || !Number.isSafeInteger(until) || until <= now() || until > now() + 21600000 ||
          typeof runId !== 'string' || !runId.startsWith('kb-task-' + task.id + '-')) throw fail('held', 'Invalid run.')
      await ensure()
      for (const [k, p] of tickets) if (p.until <= now()) tickets.delete(k)
      if (tickets.size >= 500 || [...tickets.values()].some(p => p.runId === runId)) throw fail('held', 'Run already registered.')
      const token = randomUUID()
      tickets.set(token, { task: { ...task }, runId, sessionId, until })
      return { token }
    },
    async endScheduledRead ({ token }) { tickets.delete(token); return {} },
    async automationView (p) { return (await ensure()).automationView(p) },
    async changeAutomation (p) { return (await ensure()).changeAutomation(p) },
    async notices ({ op, id, history }) {
      const vault = await ensure(), entries = vault.list()
      if (op === 'confirm') notices.confirm()
      else if (op === 'dismiss' && entries.some(e => e.id === id)) notices.dismiss(id)
      else if (op !== 'view') throw fail('bad_request', 'Unknown reminder.')
      return notices.view(entries, history === true ? vault.reviewIndex() : [])
    },
    async add (p) { return (await ensure()).add(p ?? {}) },
    async update ({ id, ...patch }) { return (await ensure()).update(id, patch) },
    async remove ({ id, expectedUpdatedAt }) { await (await ensure()).remove(id, expectedUpdatedAt); return {} },
    async version ({ id }) { return { version: (await ensure()).version(id) } },
    async activity (p) { return (await ensure()).activity({ limit: p?.limit }) },
    async maskText ({ text }) { return { text: (await ensure()).masker()(text) } },
    async usesList (p) { await ensure(); return uses.list({ limit: p?.limit }) },
    async usesGet ({ id }) { await ensure(); return uses.get(id) },
    async reveal ({ id, reason }) { return { secret: (await ensure()).reveal(id, { reason }) } },
    // The recovery kit (KBV1-…): the key itself, as text to write down. Owner channel only; the activity log gets a `kit` line, never the kit.
    async kit () {
      const key = await keyStore.getKey()
      const kit = recoveryKit(key)
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      const fd = openSync(join(dir, 'activity.jsonl'), 'a', 0o600)
      try { appendFileSync(fd, JSON.stringify({ id: randomUUID(), at: now(), action: 'kit', itemId: null, kind: null, origin: null }) + '\n'); fsyncSync(fd) } finally { closeSync(fd) }
      notices.shown()
      return { kit }
    },
    // The recovery kit, the other way: the vault is opened with the key it holds (a forgotten passphrase, a Keychain or key file that was lost).
    // The kit is checked against THIS vault before anything is written: a mistyped kit or the kit of another vault changes nothing.
    async recover ({ kit }) {
      let key
      try { key = keyFromRecoveryKit(kit) } catch (e) { throw fail('bad_kit', 'This is not a recovery kit, or it has a typing mistake.') }
      try {
        if (!existsSync(join(dir, 'vault.json'))) throw fail('no_vault', 'There is no vault on this computer to reopen.')
        if (typeof keyStore.restore !== 'function') throw fail('not_supported', 'This key store cannot take a recovery kit.')
        try { await openVault({ dir, keyStore: { id: 'kit', getKey: async () => Buffer.from(key) }, now }) } catch (e) {
          if (e?.code === 'wrong_key') throw fail('wrong_kit', 'This recovery kit belongs to another vault. Nothing was changed.')
          throw e
        }
        await keyStore.restore(key)
        notices.reset()
        reset()
        const v = await ensure()
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        const fd = openSync(join(dir, 'activity.jsonl'), 'a', 0o600)
        try { appendFileSync(fd, JSON.stringify({ id: randomUUID(), at: now(), action: 'recover', itemId: null, kind: null, origin: null }) + '\n'); fsyncSync(fd) } finally { closeSync(fd) }
        return { locked: false, entries: v.list().length }
      } finally { key.fill(0) }
    },
    ...makeDataOps(ctx),
    ...makeToolOps(ctx),
    ...makeBrowserOps(ctx),
    ...makePayOps(ctx),
    ...makeViewOps(ctx),
    ...makeLearnOps(ctx, () => ops)
  }

  /** One request -> one response. Never throws; an error carries a code and a sentence, never a value. */
  return async function handle (request, profile = 'owner') {
    const id = request !== null && typeof request === 'object' && 'id' in request ? request.id : null
    try {
      if (request === null || typeof request !== 'object' || typeof request.op !== 'string') throw fail('bad_request', 'A request has an op.')
      const allowed = PROFILES[profile]
      if (allowed === undefined) throw fail('bad_profile', 'Unknown profile.')
      if (!allowed.has(request.op)) throw fail('not_allowed', 'This channel does not serve "' + request.op + '".')
      const result = await ops[request.op](request.params ?? {})
      if (profile !== 'owner' && request.op === 'list') return { id, ok: true, result: result.filter(row => row.kind !== 's3') }
      return { id, ok: true, result }
    } catch (e) {
      return { id, ok: false, error: { code: typeof e.code === 'string' ? e.code : 'error', message: String(e.message || e) } }
    }
  }
}

/** Serve JSON lines from `input` to `output`, one request at a time (the order of the mutations is the order of the lines). */
export function serveStream (input, output, handle, profile = 'owner') {
  let queue = Promise.resolve()
  // The operations that wait for a website or a process (`LONG_OPS`) run after the requests already queued but do not hold back the ones behind them: a command that takes a
  // minute must not stop the masking of every other tool's result.
  const inflight = new Set()
  const write = (obj) => { if (!output.destroyed && output.writable) output.write(JSON.stringify(obj) + '\n') }
  const rl = createInterface({ input, crlfDelay: Infinity })
  rl.on('line', (line) => {
    if (line.trim() === '') return
    if (line.length > MAX_LINE) { write({ id: null, ok: false, error: { code: 'too_large', message: 'The request is too large.' } }); return }
    let request
    try { request = JSON.parse(line) } catch (e) { write({ id: null, ok: false, error: { code: 'bad_json', message: 'Not JSON.' } }); return }
    if (LONG_OPS.includes(request.op)) {
      const running = queue.then(() => handle(request, profile)).then(write).finally(() => inflight.delete(running))
      inflight.add(running)
      return
    }
    queue = queue.then(() => handle(request, profile)).then(write)
  })
  return { done: new Promise((resolve) => rl.on('close', () => { Promise.all([queue, ...inflight]).then(() => resolve()) })), close: () => rl.close() }
}

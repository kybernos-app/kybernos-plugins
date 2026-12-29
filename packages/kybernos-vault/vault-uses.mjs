// kybernos-vault — "one use, one result": the ledger of private operations (a sign-in, a code, a payment).
//
// Before a private step starts, its use is CLAIMED in an append-only file that is flushed to disk. A use can be claimed once: a
// second tab, a second reply or a lost answer cannot run it again. Its states:
//   running      the step is being done
//   submitted    the values were entered and the chosen button pressed (not "it worked": only the website knows)
//   uncertain    the step may have reached the website and the result was not recorded; it is never replayed
//   not_entered  the step was stopped before anything was entered
// When the ledger is opened again, everything still `running` becomes `uncertain`: after a restart nothing that was in progress runs
// again. The model of states follows the Nod vault (`vault-use.ts`, Apache-2.0); the storage (a flushed JSON-lines file) is ours.
import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export class UseError extends Error {
  constructor (message, code, notEntered = false) {
    super(message)
    this.code = code
    this.notEntered = notEntered
  }
}

const UNCERTAIN_SENTENCE = 'The private operation did not finish. It may have reached the website. Check its result before another attempt.'

export function openUses ({ path, now = () => Date.now() }) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const state = new Map()
  const append = (event) => {
    const fd = openSync(path, 'a', 0o600)
    try { writeSync(fd, JSON.stringify(event) + '\n'); fsyncSync(fd) } finally { closeSync(fd) }
  }
  const apply = (e) => {
    if (e.type === 'claim') state.set(e.id, { id: e.id, kind: e.kind, origin: e.origin ?? null, itemId: e.itemId ?? null, task: e.task ?? null, payment: e.payment ?? null, status: 'running', at: e.at })
    else if (state.has(e.id)) state.get(e.id).status = e.status
  }
  if (existsSync(path)) {
    const text = readFileSync(path, 'utf8')
    // Keep the original bytes. A torn tail must not swallow the next claim or restart event.
    if (text && !text.endsWith('\n')) appendFileSync(path, '\n', { flush: true })
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      try { apply(JSON.parse(line)) } catch (e) { /* a torn last line (power cut) is skipped: its claim was never acted on */ }
    }
  }
  // A restart: what was running is no longer known to be running.
  for (const u of state.values()) {
    if (u.status === 'running') { u.status = 'uncertain'; append({ type: 'status', id: u.id, status: 'uncertain', at: now(), by: 'restart' }) }
  }
  const set = (id, status) => { const e = { type: 'status', id, status, at: now() }; append(e); apply(e) }

  /**
   * Claim a use, do `perform(signal)` once, record the outcome. Resolves with what `perform` returned.
   * Throws a UseError: `already_used` (the id was claimed before), `stopped` (aborted before entry: nothing was entered, `notEntered`),
   * `uncertain` (it may have reached the website: check first).
   */
  async function run (use, perform, signal) {
    if (signal?.aborted) throw new UseError('This private step was stopped before entry. No values were entered in this step.', 'stopped', true)
    const id = use.id ?? randomUUID()
    if (state.has(id)) throw new UseError('This private operation was already used. Check its result before entering fresh credentials.', 'already_used')
    const claim = { type: 'claim', id, kind: use.kind, origin: use.origin, itemId: use.itemId, task: use.task, payment: use.payment, at: now() }
    append(claim)
    apply(claim)
    try {
      if (signal?.aborted) throw new UseError('This private step was stopped before entry. No values were entered in this step.', 'stopped', true)
      const result = await perform(signal)
      set(id, 'submitted')
      return result
    } catch (error) {
      if (error instanceof UseError && error.notEntered) { set(id, 'not_entered'); throw error }
      set(id, 'uncertain')
      throw new UseError(UNCERTAIN_SENTENCE, 'uncertain')
    }
  }

  return {
    run,
    get: (id) => (state.has(id) ? { ...state.get(id) } : null),
    list: ({ limit = 100 } = {}) => [...state.values()].sort((a, b) => b.at - a.at).slice(0, limit).map((u) => ({ ...u }))
  }
}

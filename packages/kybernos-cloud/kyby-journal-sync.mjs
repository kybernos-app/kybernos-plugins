// Kaby's journal of a cloud computer, sent to the platform (2026-12-11) so that the person's own Kybernos on their laptop can show what Kaby did here (by phone, WhatsApp,
// Telegram) with the rest of its activity. Only the journal's own lines cross, as they are (when, the channel, the first words, the tools' counts, the refusals), to the
// computer's own route `/v1/computer/kaby-journal`, with the computer's token. The laptop reads them back from `/v1/me/kaby-journal`.
//
// Never in the way of a turn: `push()` is single-flight, catches everything, and a failure only waits for the next push (at the end of the next turn, or the timer).
// What was sent is remembered in a small state file (the time of the last line the platform took); the platform keeps a line sent twice once, by its key.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { readEntries } from './kyby-journal.mjs'

export const SYNC_PATH = '/v1/computer/kaby-journal'
export const SYNC_BATCH = 100
/** The window read at each push: two days, so that a computer asleep for a night still sends what it wrote before. The platform skips nothing in it. */
export const SYNC_HOURS = 48

/** The key the platform dedupes on: the line's own digest, so that the same line always has the same key. */
export const lineKey = (entry) => 'k' + createHash('sha256').update(JSON.stringify([entry.at, entry.channel, entry.asked, entry.tools, entry.refused])).digest('hex').slice(0, 40)

const readState = (file) => {
  try { const j = JSON.parse(readFileSync(file, 'utf8')); return j !== null && typeof j === 'object' && typeof j.sentUntil === 'string' ? j : { sentUntil: '' } } catch (e) { return { sentUntil: '' } }
}
const writeState = (file, state) => {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + process.pid + '.tmp'
    writeFileSync(tmp, JSON.stringify(state) + '\n', { mode: 0o600 })
    renameSync(tmp, file)
  } catch (e) { /* the next push sends the same lines again: the platform keeps them once */ }
}

/**
 * @param deps { dir: () => the journal folder, stateFile: () => the state file, isComputer: () => is this DSH a cloud computer,
 *   post: async (path, body) => { status, json } (the computer's own call, its token), now?: () => Date }
 */
export function createJournalSync (deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => new Date()
  let running = null
  let again = false

  async function once () {
    if (!deps.isComputer()) return { ok: true, sent: 0, skipped: 'not_a_computer' }
    const state = readState(deps.stateFile())
    // Lines at the time of the last one taken are sent again (two lines can share a millisecond): the platform keeps each once.
    const lines = readEntries(deps.dir(), { hours: SYNC_HOURS, now: now() }).filter((e) => state.sentUntil === '' || e.at >= state.sentUntil)
    let sent = 0
    for (let i = 0; i < lines.length; i += SYNC_BATCH) {
      const batch = lines.slice(i, i + SYNC_BATCH)
      const res = await deps.post(SYNC_PATH, {
        lines: batch.map((e) => ({ key: lineKey(e), at: e.at, channel: typeof e.channel === 'string' && /^[a-z]{1,20}$/.test(e.channel) ? e.channel : 'other', asked: e.asked, tools: e.tools !== null && typeof e.tools === 'object' ? e.tools : {}, refused: Number.isInteger(e.refused) ? e.refused : 0 })),
      })
      if (res === null || typeof res !== 'object' || res.status !== 200) return { ok: false, sent, status: res && typeof res.status === 'number' ? res.status : 0 }
      sent += batch.length
      writeState(deps.stateFile(), { sentUntil: batch[batch.length - 1].at, at: now().toISOString() })
    }
    return { ok: true, sent }
  }

  /** Sends what is new. One at a time: a push asked while one runs runs once more after it. Never throws. */
  function push () {
    if (running !== null) { again = true; return running }
    running = (async () => {
      let out = { ok: false, sent: 0 }
      try {
        do { again = false; out = await once() } while (again && out.ok)
      } catch (e) { out = { ok: false, sent: 0 } }
      running = null
      return out
    })()
    return running
  }

  return { push }
}

/**
 * The laptop's side: the lines Kaby wrote on the person's cloud computers, read back from the platform with the account's token, as the dashboard's journal source reads its own
 * file (`body: 'cloud'`). A short memory (30 s) so that a page of several widgets asks the platform once. Off a connected laptop, or on a cloud computer (its own journal is local),
 * it answers no lines.
 * @param deps { readState, isConnected, apiCall, isComputer: () => boolean, now?: () => number }
 */
export function createCloudJournalReader (deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now()
  const memory = new Map()
  async function read (query) {
    if (deps.isComputer()) return { ok: true, entries: [], source: 'local' }
    const state = deps.readState()
    if (!deps.isConnected(state)) return { ok: true, entries: [], source: 'not_connected' }
    const asked = query !== null && query !== undefined && typeof query.get === 'function' ? Number(query.get('hours')) : NaN
    const hours = Number.isFinite(asked) ? Math.min(168, Math.max(1, Math.round(asked))) : 24
    const kept = memory.get(hours)
    if (kept !== undefined && now() - kept.at < 30_000) return kept.answer
    const since = new Date(now() - hours * 3_600_000).toISOString()
    const res = await deps.apiCall('/v1/me/kaby-journal?limit=2000&since=' + encodeURIComponent(since), { method: 'GET', token: state.token, timeoutMs: 15000 })
    // A platform without the route yet (404), or away: no cloud lines, said as such, never an error that empties the dashboard.
    if (res.status !== 200 || res.body === null || typeof res.body !== 'object' || !Array.isArray(res.body.lines)) return { ok: true, entries: [], source: res.status === 404 ? 'unsupported' : 'unreachable' }
    const entries = []
    for (const l of res.body.lines) {
      if (l === null || typeof l !== 'object' || typeof l.at !== 'string' || !Number.isFinite(Date.parse(l.at))) continue
      entries.push({
        at: l.at,
        channel: typeof l.channel === 'string' && /^[a-z]{1,20}$/.test(l.channel) ? l.channel : 'other',
        body: 'cloud',
        asked: typeof l.asked === 'string' ? l.asked.slice(0, 120) : '',
        tools: l.tools !== null && typeof l.tools === 'object' && !Array.isArray(l.tools) ? l.tools : {},
        refused: Number.isInteger(l.refused) ? l.refused : 0,
      })
    }
    const answer = { ok: true, entries: entries.slice(-2000), source: 'platform' }
    memory.set(hours, { at: now(), answer })
    if (memory.size > 8) memory.delete(memory.keys().next().value)
    return answer
  }
  return { read }
}

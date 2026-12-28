// The person's connections to messaging apps on THIS computer (Kybernos Connect): several Telegram bots and several WhatsApp numbers, each one running on its own and
// answered by one agent (Kaby, or the agent or team the person chose: local-agents.mjs).
//
//   <dsh home>/kybernos/kaby-connect/connections.json    the list: { list: [{ id, kind, agent, muted? }] } — nothing secret. `muted`: Kaby says nothing on that connection
//                                                         (no answer, no reaction, nothing read becomes a turn) until it is turned back on; the link itself stays.
//   <dsh home>/kybernos/kaby-connect/c/<id>/              each connection's own files (local-store.mjs): its state, its token or its WhatsApp keys
//   <that folder>/counts.json                             how many messages it answered each day, the last DAYS days (the page's chart): { days: { 'YYYY-MM-DD': n } }
//
// The first bot and the first number, made before there was a list, keep their files where they were (kaby-connect itself): the list adopts them as `tg-1` and `wa-1`,
// nothing is moved. Other bundles (Agent Team) read the list and set an agent through `globalThis[Symbol.for('kybernos.connect')]`; bundles import nothing from each other.
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connectDir, createStore, createWaStore } from './local-store.mjs'
import { createBot } from './local-telegram.mjs'
import { createWhatsApp, installRuntime } from './local-whatsapp.mjs'
import { DEFAULT_AGENT, agentChoices, agentOf } from './local-agents.mjs'

export const KINDS = ['telegram', 'whatsapp']
export const ID_RE = /^(tg|wa)-[a-z0-9]{1,12}$/
export const AGENT_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
export { DEFAULT_AGENT }
const MAX = 20
/** Days of counts kept for the chart (four weeks). */
export const DAYS = 28
const dayOf = (t) => new Date(t).toISOString().slice(0, 10)
const countsFile = (home, id) => join(folderOf(home, id), 'counts.json')
/** The counts of one connection, the last DAYS days only (older ones are dropped on the next write). */
export const readCounts = (home, id, now = Date.now()) => {
  const out = {}
  try {
    const j = JSON.parse(readFileSync(countsFile(home, id), 'utf8'))
    const days = j !== null && typeof j === 'object' && j.days !== null && typeof j.days === 'object' ? j.days : {}
    const oldest = dayOf(now - (DAYS - 1) * 86400000)
    for (const [d, n] of Object.entries(days)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= oldest && Number.isInteger(n) && n > 0) out[d] = Math.min(n, 1e6)
  } catch (e) { /* none yet */ }
  return out
}
/** One more message answered today on this connection. */
export const countTurn = (home, id, now = Date.now()) => {
  const days = readCounts(home, id, now)
  const d = dayOf(now)
  days[d] = (days[d] ?? 0) + 1
  const file = countsFile(home, id)
  mkdirSync(folderOf(home, id), { recursive: true, mode: 0o700 })
  writeFileSync(file + '.tmp', JSON.stringify({ days }) + '\n', { mode: 0o600 })
  renameSync(file + '.tmp', file)
}
export const SEAM = Symbol.for('kybernos.connect')

const listFile = (home) => join(connectDir(home), 'connections.json')
/** A connection's folder: kaby-connect itself for the first two (made before the list), kaby-connect/c/<id> for the others. */
export const folderOf = (home, id) => (id === 'tg-1' || id === 'wa-1' ? connectDir(home) : join(connectDir(home), 'c', id))

const readList = (home) => {
  try {
    const j = JSON.parse(readFileSync(listFile(home), 'utf8'))
    const raw = j !== null && typeof j === 'object' && Array.isArray(j.list) ? j.list : null
    if (raw === null) return null
    const seen = new Set()
    return raw.filter((c) => c !== null && typeof c === 'object' && ID_RE.test(c.id) && KINDS.includes(c.kind) && (c.kind === 'telegram') === c.id.startsWith('tg-') && !seen.has(c.id) && seen.add(c.id))
      .slice(0, MAX).map((c) => ({ id: c.id, kind: c.kind, agent: typeof c.agent === 'string' && AGENT_RE.test(c.agent) ? c.agent : DEFAULT_AGENT, ...(c.muted === true ? { muted: true } : {}), ...(typeof c.was === 'string' && c.was !== '' ? { was: c.was.slice(0, 80) } : {}) }))
  } catch (e) { return null }
}
const writeList = (home, list) => {
  const file = listFile(home)
  mkdirSync(connectDir(home), { recursive: true, mode: 0o700 })
  writeFileSync(file + '.tmp', JSON.stringify({ list }, null, 2) + '\n', { mode: 0o600 })
  renameSync(file + '.tmp', file)
  try { chmodSync(file, 0o600) } catch (e) { /* not fatal */ }
}
/** No list yet: the bot and the number made before it are adopted, when there are any. */
const firstList = (home) => {
  const d = connectDir(home)
  const list = []
  if (existsSync(join(d, 'telegram.json')) || existsSync(join(d, 'secrets.json'))) list.push({ id: 'tg-1', kind: 'telegram', agent: DEFAULT_AGENT })
  if (existsSync(join(d, 'whatsapp.json'))) list.push({ id: 'wa-1', kind: 'whatsapp', agent: DEFAULT_AGENT })
  return list
}

/**
 * The connections and what runs them. `facade` is local-turns.mjs's (shared: one engine). Tests give `fetchImpl`, `spawn`, `install` and the timings.
 * Nothing here throws out: a connection that cannot start says so in its own status.
 */
export function createConnections ({ home, facade, log = () => {}, fetchImpl, spawn, install = installRuntime, newId = () => randomBytes(4).toString('hex'), timing = {}, now = Date.now }) {
  const running = new Map() // id -> { store, bot } | { store, wa }
  // WhatsApp's client is installed once for all numbers: two numbers linked at once wait for the same install.
  let installing = null
  const installOnce = (opts) => {
    if (installing === null) installing = Promise.resolve(install(opts)).finally(() => { installing = null })
    return installing
  }
  const list = () => {
    const h = home()
    let l = readList(h)
    if (l === null) { l = firstList(h); if (l.length > 0) { try { writeList(h, l) } catch (e) { log('connections not saved: ' + String(e?.message ?? e)) } } }
    return l
  }
  const runner = (c) => {
    let r = running.get(c.id)
    if (r !== undefined) return r
    const dir = (h) => folderOf(h, c.id)
    const onTurn = () => { try { countTurn(home(), c.id, now()) } catch (e) { log(c.id + ': count not saved: ' + String(e?.message ?? e)) } }
    // Read at each message, so a change of the page counts at once, even for an answer that is still being written.
    const muted = () => { try { return find(c.id)?.muted === true } catch (e) { return false } }
    const agent = () => { try { return agentOf(find(c.id)?.agent) } catch (e) { return agentOf(DEFAULT_AGENT) } }
    if (c.kind === 'telegram') {
      const store = createStore({ home, dir })
      r = { kind: 'telegram', store, bot: createBot({ store, facade, onTurn, muted, agent, log: (m) => log(c.id + ': ' + m), ...(fetchImpl ? { fetchImpl } : {}), ...timing }) }
    } else {
      const store = createWaStore({ home, dir })
      r = { kind: 'whatsapp', store, wa: createWhatsApp({ store, facade, onTurn, muted, agent, log: (m) => log(c.id + ': ' + m), install: installOnce, ...(spawn ? { spawn } : {}), ...timing }) }
    }
    running.set(c.id, r)
    return r
  }
  const find = (id) => list().find((c) => c.id === id) ?? null
  const status = (c) => {
    const r = runner(c)
    const a = agentOf(c.agent)
    return { id: c.id, kind: c.kind, agent: c.agent, muted: c.muted === true, ...(a.gone ? { agentGone: true } : c.agent !== DEFAULT_AGENT ? { agentName: a.name } : {}), ...(c.was !== undefined ? { was: c.was } : {}), ...(r.kind === 'telegram' ? r.bot.status() : r.wa.status()), counts: readCounts(home(), c.id, now()) }
  }
  const api = {
    list,
    find,
    runner: (id) => { const c = find(id); return c === null ? null : runner(c) },
    /** Every connection with where it stands (never a token). */
    statuses: () => list().map(status),
    status: (id) => { const c = find(id); return c === null ? null : status(c) },
    /** A new, empty connection of that kind: `{ ok, id }`. */
    add (kind) {
      if (!KINDS.includes(kind)) return { ok: false, error: 'bad_kind' }
      const l = list()
      if (l.length >= MAX) return { ok: false, error: 'too_many' }
      let id = ''
      for (let i = 0; i < 8 && (id === '' || l.some((c) => c.id === id)); i++) id = (kind === 'telegram' ? 'tg-' : 'wa-') + String(newId()).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)
      if (!ID_RE.test(id) || l.some((c) => c.id === id)) return { ok: false, error: 'failed' }
      writeList(home(), l.concat([{ id, kind, agent: DEFAULT_AGENT }]))
      return { ok: true, id }
    },
    /** Unlinks a connection and keeps it on the list with the name it had, so that the page can tell « disconnected » from one that was never linked. */
    async unlink (id) {
      const c = find(id)
      if (c === null) return { ok: false, error: 'not_found' }
      const r = runner(c)
      const label = labelOf(status(c))
      if (r.kind === 'telegram') { await r.bot.stop(); r.store.clear() } else await r.wa.forget()
      if (label !== '') writeList(home(), list().map((x) => (x.id === id ? { ...x, was: label } : x)))
      return { ok: true }
    },
    /** Stops a connection, forgets its token or unlinks its number, erases its files, takes it off the list. */
    async remove (id) {
      const c = find(id)
      if (c === null) return { ok: false, error: 'not_found' }
      const r = runner(c)
      try {
        if (r.kind === 'telegram') { await r.bot.stop(); r.store.clear() } else await r.wa.forget()
      } catch (e) { log(id + ': not cleanly stopped: ' + String(e?.message ?? e)) }
      running.delete(id)
      if (id !== 'tg-1' && id !== 'wa-1') { try { rmSync(folderOf(home(), id), { recursive: true, force: true }) } catch (e) { /* left behind, harmless */ } }
      else { try { rmSync(countsFile(home(), id), { force: true }) } catch (e) { /* left behind, harmless */ } }
      writeList(home(), list().filter((x) => x.id !== id))
      return { ok: true }
    },
    /** Whom a connection can be given to, besides Kaby (the page's list). */
    agents: agentChoices,
    /** The agent of one of these connections' conversations, null for any other conversation of this DSH, and for Kaby's (nothing more to tell it). */
    agentOfSession (sessionId) {
      if (typeof sessionId !== 'string' || sessionId === '') return null
      for (const r of running.values()) { const s = r.store.read(); if (s.session === sessionId) return s.agent === DEFAULT_AGENT ? null : s.agent }
      return null
    },
    /** Which agent answers on this connection. */
    setAgent (id, agent) {
      if (typeof agent !== 'string' || !AGENT_RE.test(agent)) return { ok: false, error: 'bad_agent' }
      const l = list()
      if (!l.some((c) => c.id === id)) return { ok: false, error: 'not_found' }
      writeList(home(), l.map((c) => (c.id === id ? { ...c, agent } : c)))
      return { ok: true }
    },
    /** Kaby's messages on this connection, paused (`true`) or not: the link, the owner and the conversation stay as they are. */
    setMuted (id, muted) {
      if (typeof muted !== 'boolean') return { ok: false, error: 'bad_muted' }
      const l = list()
      if (!l.some((c) => c.id === id)) return { ok: false, error: 'not_found' }
      writeList(home(), l.map((c) => { if (c.id !== id) return c; const { muted: _, ...rest } = c; return muted ? { ...rest, muted: true } : rest }))
      return { ok: true }
    },
    /** At DSH's start: the bots and numbers that were on come back. */
    startAll () {
      for (const c of list()) {
        try {
          const r = runner(c)
          if (r.kind === 'telegram') r.bot.start()
          else if (r.store.read().on) r.wa.start().catch((e) => log(c.id + ': not started: ' + String(e?.message ?? e)))
        } catch (e) { log(c.id + ': not started: ' + String(e?.message ?? e)) }
      }
    },
    async stopAll () {
      await Promise.all([...running.values()].map((r) => (r.kind === 'telegram' ? r.bot.stop() : r.wa.stop()).catch(() => {})))
    },
  }
  return api
}

const labelOf = (c) => (c.kind === 'telegram' ? (typeof c.bot === 'string' && c.bot !== '' ? '@' + c.bot : '') : (typeof c.me === 'string' ? c.me : ''))
/** What other bundles see: the list (no secret, no state) and the one change they may make. `agentOfSession` may also cover inbound-route conversations. */
export function publishSeam (conns, log = () => {}, agentOfSession) {
  const seam = {
    version: 1,
    /** `label` is what the person knows it by: the bot's @name or the number, '' while it is not linked yet. */
    list: () => { try { return conns.statuses().map((c) => ({ id: c.id, kind: c.kind, label: labelOf(c), agent: c.agent })) } catch (e) { return [] } },
    /** The agent a conversation of these connections belongs to, or null (the limits of an agent hold there: kybernos-cloud/agent-limits-host.mjs). */
    agentOfSession: (sessionId) => { try { return typeof agentOfSession === 'function' ? agentOfSession(sessionId) : conns.agentOfSession(sessionId) } catch (e) { return null } },
    setAgent: (id, agent) => { try { return conns.setAgent(id, agent) } catch (e) { log('agent not set: ' + String(e?.message ?? e)); return { ok: false, error: 'failed' } } },
  }
  try { globalThis[SEAM] = seam } catch (e) { /* another bundle owns it */ }
  return () => { try { if (globalThis[SEAM] === seam) delete globalThis[SEAM] } catch (e) { /* gone */ } }
}

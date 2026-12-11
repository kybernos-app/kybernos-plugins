// kybernos-vault — the person's own computer's half of the vault relay (vault lot 2, « B1 », decided 2026-12-10).
//
// A cloud computer of the person cannot hold a secret of this vault. It asks the Kybernos server instead (`POST /v1/computer/vault/requests`), and this computer:
//   1. says what its vault holds that may be asked for: `PUT /v1/me/vault/catalogue` (names, kinds, sites, « Allowed for »; never a value), when that changes;
//   2. reads what waits (`GET /v1/me/vault/requests`), takes each request (`…/claim`) and checks it again with its own rules (the item, the site, « Allowed for »);
//   3. shows the person the vault's own card above the message box (client.js, `vault-relay-ask`), with who asks: « a cloud computer (team X) »;
//   4. on « Allow », makes the call itself through Hands (the value never leaves Hands) and sends back the answer with the value hidden (`…/result`); on « Deny », `refused`.
// The server's calls go through kybernos-cloud's seam, which adds the person's token and never hands it out. Nothing here runs on a cloud computer. Never throws.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApprovalNonces } from './relay-nonces.mjs'
import { cardFor } from './vault-tools.mjs'
import { accessOf, allows } from './vault-access.mjs'
import { check, entryOrigins } from './vault-checker.mjs'

export const RELAY_POLL_MS = 5000
const CATALOGUE_EVERY_MS = 60_000
const CATALOGUE_REFRESH_MS = 10 * 60_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u
const TEAM = /^[a-z0-9][a-z0-9_-]{0,63}$/u
const ITEM = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/u

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

/** What the server may hear of the vault: the items that may be asked for at all (no card), their name, kind, sites and « Allowed for ». */
export function catalogueOf (entries) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => isObj(e) && ITEM.test(String(e.id)) && e.kind !== 'card' && e.status !== 'cannot_be_opened' && ['login', 'apikey', 'secret'].includes(e.kind))
    .slice(0, 200)
    .map((e) => ({ id: e.id, name: clip(e.name, 120) || e.id, kind: e.kind, origins: entryOrigins(e).slice(0, 10), access: accessOf(e) }))
}

/**
 * The id this computer keeps beside its vault (`relay-device`), so that the server holds one list per computer of the person: with two Macs on one account, a request
 * goes only to the one whose vault holds the item. Random, made once; nothing about the machine is in it. No folder (tests): one id for the process.
 */
export function deviceIdOf (dir) {
  const fresh = () => randomBytes(12).toString('base64url')
  if (dir === undefined) return fresh()
  const file = join(dir, 'relay-device')
  try { const v = readFileSync(file, 'utf8').trim(); if (/^[A-Za-z0-9_-]{1,64}$/.test(v)) return v } catch (e) { /* not made yet */ }
  const v = fresh()
  try { mkdirSync(dir, { recursive: true }); writeFileSync(file, v + '\n', { mode: 0o600 }) } catch (e) { /* kept for this process only */ }
  return v
}

/** The request as the card and Hands read it, or null for anything that is not one. */
export function requestOf (r) {
  if (!isObj(r) || !UUID.test(String(r.id)) || !ITEM.test(String(r.item_id)) || !isObj(r.request) || !isObj(r.request.inject)) return null
  const team = typeof r.team === 'string' && TEAM.test(r.team) ? r.team : null
  return {
    id: r.id,
    team,
    itemId: r.item_id,
    itemName: clip(r.item_name, 120),
    computerName: clip(r.computer_name, 60),
    purpose: typeof r.purpose === 'string' ? clip(r.purpose, 200) : null,
    request: {
      method: String(r.request.method ?? 'GET').toUpperCase(),
      url: String(r.request.url ?? ''),
      headers: isObj(r.request.headers) ? r.request.headers : undefined,
      body: typeof r.request.body === 'string' ? r.request.body : undefined,
      inject: r.request.inject
    },
    expiresAt: typeof r.expires_at === 'string' ? r.expires_at : null
  }
}

/** Who asks, as vault-access.mjs reads it: a cloud computer, for a team or for the person's own assistant, in no workspace of this computer. */
export const callerOfRequest = (req) => ({ via: 'cloud', sub: false, teams: req.team === null ? [] : [req.team], workspace: null })

/**
 * `hands()`: the Hands client; `dir`: the vault's folder (nothing is published while it has no vault file: no Hands is started for nothing); `cloud()`: kybernos-cloud's seam
 * (`{ call }`), looked up at each use; `teamName(id)`. Returns `{ tick, list, decide, stop }` for the routes and the tests.
 */
export function createRelayHost ({ hands, dir, cloud = () => globalThis[Symbol.for('kybernos.cloud')], teamName = (id) => id, log = () => {}, now = () => Date.now() }) {
  const say = (line) => { try { log(line) } catch (e) { /* never worth a failure */ } }
  const waiting = new Map() // id -> { req, card, at }
  const nonces = createApprovalNonces()
  let lastCatalogue = ''
  let catalogueAt = 0
  let busy = false
  let device = null
  let passing = null
  // Kept beside the vault only once there is a vault: a folder with no vault file is never written to (a test or a fresh install tears it down at any time).
  const deviceId = () => {
    if (device !== null) return device
    if (dir !== undefined && !existsSync(join(dir, 'vault.json'))) return (passing ??= deviceIdOf(undefined))
    return (device = deviceIdOf(dir))
  }
  const q = () => '?device=' + deviceId()

  const call = async (path, options) => {
    try {
      const s = cloud()
      if (!isObj(s) || typeof s.call !== 'function') return { status: 0, body: null, error: 'no_cloud_seam' }
      return await s.call(path, options)
    } catch (e) { return { status: 0, body: null, error: 'unreachable' } }
  }
  const listEntries = async () => (await hands()).call('list', {}, { timeoutMs: 15_000 })
  const answer = (id, body) => call('/v1/me/vault/requests/' + id + '/result', { method: 'POST', body })

  async function publish () {
    if (dir !== undefined && !existsSync(join(dir, 'vault.json'))) return
    if (now() - catalogueAt < CATALOGUE_EVERY_MS) return
    catalogueAt = now()
    let items
    try { items = catalogueOf(await listEntries()) } catch (e) { return } // a locked or missing vault: nothing to say
    const text = JSON.stringify(items)
    if (text === lastCatalogue && now() - (publish.sentAt ?? 0) < CATALOGUE_REFRESH_MS) return
    const r = await call('/v1/me/vault/catalogue', { method: 'PUT', body: { items, device: deviceId() } })
    if (r.status === 200) { lastCatalogue = text; publish.sentAt = now() }
  }

  /** Takes one request, checks it with this computer's own rules, and keeps it for the card; or refuses it at once. */
  async function take (raw) {
    const req = requestOf(raw)
    if (req === null || waiting.has(req.id)) return
    // A person may run Kybernos on two computers signed into the same account: only the one whose vault holds the item takes the request (measured on Fly dev, 2026-12-11:
    // the other one claimed it and refused it, « no_entry »). An item nobody here holds is left for the other computer, never refused from here.
    let entries
    try { entries = await listEntries() } catch (e) { return } // a locked vault here: another computer of the person may hold it; else the request runs out (expired)
    if (!(Array.isArray(entries) ? entries : []).some((e) => isObj(e) && e.id === req.itemId)) return
    const got = await call('/v1/me/vault/requests/' + req.id + '/claim' + q(), { method: 'POST' })
    if (got.status !== 200) return // another computer of the person took it, or it ran out
    const caller = callerOfRequest(req)
    const v = check({ entries, entryId: req.itemId, url: req.request.url, caller, teamName })
    if (v.ok !== true) {
      await answer(req.id, { outcome: 'refused', code: v.code ?? 'not_allowed', reason: v.reason?.en ?? 'Not allowed.' })
      say('relay: refused at once (' + clip(v.code, 40) + ')')
      return
    }
    const card = cardFor('http', { entry: v.entry, origin: v.origin, args: req.request }, caller, teamName)
    waiting.set(req.id, { req, card, entry: v.entry, at: now() })
    say('relay: a cloud computer asks for « ' + clip(v.entry.name, 40) + ' »')
  }

  async function tick () {
    if (busy) return
    busy = true
    try {
      await publish()
      const r = await call('/v1/me/vault/requests' + q(), { method: 'GET' })
      if (r.status === 200 && isObj(r.body) && Array.isArray(r.body.requests)) for (const x of r.body.requests.slice(0, 20)) await take(x)
      for (const [id, w] of waiting) if (w.req.expiresAt !== null && Date.parse(w.req.expiresAt) <= now()) { waiting.delete(id); nonces.forget(id) }
    } catch (e) { say('relay: ' + clip(e?.message ?? e, 120)) } finally { busy = false }
  }

  return {
    tick,
    /** What the card shows: each request with its card's words and a one-time value that « Allow » must carry back. */
    list () {
      return [...waiting.values()].map((w) => ({
        id: w.req.id,
        card: w.card,
        item: w.req.itemName || w.entry.name,
        team: w.req.team === null ? null : clip(teamName(w.req.team), 60),
        computer: w.req.computerName,
        purpose: w.req.purpose,
        expiresAt: w.req.expiresAt,
        nonce: nonces.issue(w.req.id)
      }))
    },
    /** The person's answer from the card. `{ ok, state }` or `{ ok: false, error }`. */
    async decide ({ id, decision, nonce }) {
      const w = waiting.get(id)
      if (w === undefined) return { ok: false, error: 'late' }
      if (decision === 'denied') {
        waiting.delete(id); nonces.forget(id)
        await answer(id, { outcome: 'refused', code: 'declined', reason: 'The owner said no on their computer.' })
        return { ok: true, state: 'refused' }
      }
      if (decision !== 'allowed') return { ok: false, error: 'bad_decision' }
      if (nonces.spend(id, nonce) !== true) return { ok: false, error: 'refused' }
      waiting.delete(id)
      try {
        const r = await (await hands()).call('http', {
          entryId: w.entry.id,
          useId: 'kb-vault-relay-' + id,
          task: 'cloud: ' + (w.req.computerName || 'cloud computer') + (w.req.team === null ? '' : ' · ' + w.req.team),
          caller: callerOfRequest(w.req),
          request: { method: w.req.request.method, url: w.req.request.url, headers: w.req.request.headers, body: w.req.request.body },
          inject: w.req.request.inject
        }, { timeoutMs: 45_000 })
        const result = { status: r?.status, headers: isObj(r?.headers) ? r.headers : {}, body: typeof r?.body === 'string' ? r.body : '', truncated: r?.truncated === true, ...(isObj(r?.redirect) ? { redirect: r.redirect } : {}) }
        const sent = await answer(id, { outcome: 'done', result })
        return sent.status === 200 ? { ok: true, state: 'done' } : { ok: false, error: 'late' }
      } catch (e) {
        await answer(id, { outcome: 'failed', code: clip(e?.code ?? 'failed', 40), reason: clip(e?.message ?? 'The call failed.', 300) })
        return { ok: false, error: 'failed' }
      }
    },
    /** For the tests. */
    size: () => waiting.size
  }
}

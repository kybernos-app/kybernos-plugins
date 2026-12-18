// The life of a record shown in a card (1.3): read, changed by the person in the card, approved on its own, written once, read again.
//
//   1. hubspot_record opens it: the host reads it and keeps it under a handle of this chat; the card only holds the handle.
//   2. The page prepares a change. The host checks it and keeps it under a one-time ticket. Nothing is sent.
//   3. hubspot_apply takes the ticket, never a value: what is written is what the person saw. The record is read again, the engine's own approval is asked,
//      the record is read a third time, and any difference with what was shown stops the write.
//   4. One write, then a read that says what HubSpot really holds.
// In memory only: a restart forgets every handle, and the card says so.
import { randomBytes } from 'node:crypto'
import { OBJECTS, checkValue, normal } from './hubspot.mjs'

export const TICKET_MS = 15 * 60_000
const KEEP = 50
const id = (prefix) => prefix + randomBytes(16).toString('base64url')
const refuse = (code, message = code) => Object.assign(new Error(message), { code })
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k] ?? '']))

export function createRecords ({ hubspot, now = Date.now }) {
  const kept = new Map()
  const valuesOf = (fields, raw) => Object.fromEntries(fields.map((f) => [f.key, normal(f, raw[f.key])]))
  const get = (handle) => { const r = kept.get(handle); if (r === undefined) throw refuse('unknown_record'); return r }
  const step = (r, state, extra = {}) => { Object.assign(r, { state, error: null }, extra); r.rev += 1 }

  /** Read again. True when a field shown in the card (or the pipeline its stages come from) is not what the card showed. */
  async function reread (r) {
    const fresh = await hubspot.read(r.object, r.id)
    const values = valuesOf(r.fields, fresh.raw)
    const moved = r.fields.some((f) => values[f.key] !== r.values[f.key]) || OBJECTS[r.object].hidden.some((k) => fresh.raw[k] !== r.raw[k])
    return { ...fresh, values, moved }
  }
  async function adopt (r, fresh) {
    if (OBJECTS[r.object].hidden.some((k) => fresh.raw[k] !== r.raw[k])) r.fields = await hubspot.fieldsFor(r.object, fresh.raw)
    Object.assign(r, { raw: fresh.raw, values: fresh.values, title: fresh.title, at: now() })
  }
  const stale = async (r, fresh) => { const was = r.values; await adopt(r, fresh); step(r, 'stale', { was, before: null }); return { status: 'stale' } }

  function checkChanges (r, changes, { strict }) {
    const out = {}
    for (const [k, v] of Object.entries(changes ?? {})) {
      const field = r.fields.find((f) => f.key === k)
      if (field === undefined || field.locked) { if (strict) throw refuse('bad_field'); continue }
      const value = checkValue(field, v)
      if (value !== r.values[k]) out[k] = value
    }
    return out
  }

  async function open ({ chat, object, id: recordId, changes }) {
    const fresh = await hubspot.read(object, recordId)
    const fields = await hubspot.fieldsFor(object, fresh.raw)
    const r = { handle: id('kbr_'), chat, object, id: recordId, fields, raw: fresh.raw, values: valuesOf(fields, fresh.raw), title: fresh.title, at: now(), rev: 0, state: 'read', draft: null, ticket: null, was: null, before: null, beforeRaw: null, error: null }
    const draft = checkChanges(r, changes, { strict: true })
    if (Object.keys(draft).length > 0) r.draft = draft
    kept.set(r.handle, r)
    while (kept.size > KEEP) {
      const idle = [...kept.values()].find((x) => !['asking', 'writing'].includes(x.state) && x !== r)
      if (idle === undefined) break
      kept.delete(idle.handle)
    }
    return r
  }

  /** What the page sees. */
  const view = (handle) => {
    const r = get(handle)
    if (r.state === 'prepared' && now() > r.ticket.until) { r.ticket = null; step(r, 'read') }
    return { rev: r.rev, state: r.state, object: OBJECTS[r.object].label, title: r.title, at: r.at, values: r.values, draft: r.draft, was: r.was, before: r.before, error: r.error, fields: r.fields.map(({ key, label, type, required, options, locked }) => ({ key, label, type, required: required === true, locked: locked === true, ...(options ? { options } : {}) })) }
  }

  const busy = (r) => { if (['asking', 'writing'].includes(r.state)) throw refuse('busy') }
  /** The person asked for the write in the card. Returns the one-time ticket the chat carries. */
  function prepare (handle, { rev, values }) {
    const r = get(handle)
    busy(r)
    if (rev !== r.rev) throw refuse('changed_meanwhile')
    const draft = checkChanges(r, values, { strict: true })
    if (Object.keys(draft).length === 0) throw refuse('nothing_to_change')
    r.ticket = { code: id('kbw_'), until: now() + TICKET_MS }
    step(r, 'prepared', { draft })
    return { ticket: r.ticket.code, title: r.title }
  }
  async function reset (handle) {
    const r = get(handle)
    busy(r)
    const fresh = await reread(r)
    busy(r)
    await adopt(r, fresh)
    r.ticket = null
    step(r, 'read', { draft: null, was: null, before: null, beforeRaw: null })
  }

  /** `ask(record, draft)` is the engine's approval: true only for a yes given now. */
  async function apply ({ ticket, chat, ask, signal }) {
    const r = [...kept.values()].find((x) => x.ticket !== null && x.ticket.code === ticket && x.chat === chat)
    if (r === undefined || r.state !== 'prepared' || now() > r.ticket.until) return { status: 'unknown_ticket' }
    r.ticket = null // one use, whatever happens next
    const draft = r.draft
    step(r, 'asking')
    const stop = (state, status, error = null) => { step(r, state); r.error = error; return { status } }
    try {
      let fresh = await reread(r)
      if (fresh.moved) return await stale(r, fresh)
      let yes = false
      try { yes = await ask(r, draft) === true } catch (e) { return stop('failed', 'no_approval', 'no_approval') }
      if (!yes || signal?.aborted) return stop('refused', 'refused')
      step(r, 'writing')
      fresh = await reread(r)
      if (fresh.moved) return await stale(r, fresh)
    } catch (e) { return stop('failed', 'unreadable', e?.code === 'not_connected' ? 'not_connected' : 'unreadable') } // nothing was sent
    const keys = Object.keys(draft)
    const before = pick(r.values, keys)
    const beforeRaw = pick(r.raw, keys)
    const sent = await hubspot.write(r.object, r.id, r.fields, draft, r.beforeRaw ?? {})
    let after
    try { after = await reread(r) } catch (e) { return stop('unsure', 'unsure', 'unverified') }
    const holds = keys.every((k) => after.values[k] === draft[k])
    await adopt(r, after)
    if (holds) { step(r, 'done', { draft: null, was: null, before, beforeRaw }); return { status: 'done' } }
    if (sent.ok !== true && sent.unsure !== true && keys.every((k) => after.values[k] === before[k])) return stop('failed', 'rejected', 'rejected')
    return stop('unsure', 'unsure', 'different')
  }
  /** The open record of this chat behind a handle, else null. */
  const find = (handle, chat) => { const r = kept.get(handle); return r !== undefined && r.chat === chat ? r : null }
  return { open, view, prepare, reset, apply, get, find }
}

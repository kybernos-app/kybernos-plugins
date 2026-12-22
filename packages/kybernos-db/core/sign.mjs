// The signature of a change: who really acted, for whom, from where and why. Pure.
//
// The journal's `actor` (« person », « agent », « member:<id> », « feed:<id> »…) says which DOOR a write came through, and the code compares it: it never changes meaning. The
// signature is kept beside it (store/schema.mjs, `op_signs`) and says the rest:
//   via      where it came from: page | chat | automation | assistant (a task of an outside assistant)
//   agent    { id, name? }   the agent that wrote; absent when a person did it by hand. `name` is the one the session was given, never an argument of the call
//   person   { id?, name? }  the one who acted (page), or the one the agent works for; absent when it is not known: nothing is guessed
//   reason   the agent's own words, for the reader: a claim, not a proof
//   approval the request a person approved before the change was made (held.mjs), and `approver` { id?, name? } who that was, when it is known
//   batch    the same for every change of one call, so that they are read (and undone) together
//   undoes   the change this one takes back (history.mjs)
//   session  the agent's own session; `chat` the conversation at the top of it (the same when the agent is the chat's own); `task` the automation
//
// The host makes a signature, never the caller: no route reads one from a request and no tool takes one as an argument (`reason` apart).

import { isPlain } from './text.mjs'

export const VIAS = Object.freeze(['page', 'chat', 'automation', 'assistant'])
export const REASON_MAX = 200
const ID_MAX = 128
const NAME_MAX = 80

/** One line of plain text, cut to `max` characters; undefined when there is nothing to say. */
const line = (v, max) => {
  if (typeof v !== 'string') return undefined
  const flat = [...v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()].slice(0, max).join('').trim()
  return flat === '' ? undefined : flat
}
const who = (v) => {
  if (!isPlain(v)) return undefined
  const id = line(v.id, ID_MAX)
  const name = line(v.name, NAME_MAX)
  return id === undefined && name === undefined ? undefined : { ...(id === undefined ? {} : { id }), ...(name === undefined ? {} : { name }) }
}

/** What is kept of a signature: the known parts, tidied. `null` when nothing is left. A bad signature never stops a write, it is only left out. */
export function normalizeSign (sign) {
  if (!isPlain(sign)) return null
  const out = {}
  const put = (key, value) => { if (value !== undefined) out[key] = value }
  put('via', VIAS.includes(sign.via) ? sign.via : undefined)
  put('agent', who(sign.agent))
  put('person', who(sign.person))
  put('approver', who(sign.approver))
  put('reason', line(sign.reason, REASON_MAX))
  for (const key of ['approval', 'batch', 'undoes', 'session', 'chat', 'task']) put(key, line(sign[key], ID_MAX))
  return Object.keys(out).length === 0 ? null : out
}

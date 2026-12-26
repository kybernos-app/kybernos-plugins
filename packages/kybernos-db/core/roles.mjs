// Roles, role profiles and who holds them: what each person and each AI agent of this Kybernos may do, table by table, as data. Pure.
//
//   role      `{ id, label, description?, grants }`, a grant being `{ db, object, see, create, edit, delete, approve }`: `db` the id of an app, `object` a table of it, or `*` for every table the role does not name
//   profile   `{ id, label, description?, roles }`: a set of roles, what is given to somebody
//   person    `{ id, name?, profiles }`: several profiles add up, and the widest right wins
//   agents    `{ default, named: [{ id, profiles }] }`: the profiles of every agent, and of those that have their own
//
// The value of an action is one word, read on two sides, a person's OWN records and the others':
//   no    never                 own   on their own records only
//   ask   with an approval      mix   freely on their own, with an approval on the others
//   yes   freely
// A record is somebody's own when they made it, when an agent made it for them, or when one of its person fields names them (access/guard.mjs finds out).
//
// Nothing said is `no`. `administrator` is built in, as a role and as a profile: everything, the rights included. It cannot be changed, so nobody can lock everybody out.
// An agent never has more than the person it works for, and never approves, whatever its profile says.
//
// core/profiles.mjs is another thing: the profiles an app carries to the web when it is published, for the visitors of its web app.

import { isPlain } from './text.mjs'
import { PROFILE_ID } from './profiles.mjs'

export const ROLE_ACTIONS = Object.freeze(['see', 'create', 'edit', 'delete', 'approve'])
export const ADMINISTRATOR = 'administrator'
export const ANY_TABLE = '*'
export const ROLE_LIMITS = Object.freeze({ roles: 60, grants: 400, profiles: 60, people: 1000, agents: 100 })

/** Each word as `[own records, others' records]`: 0 no, 1 with an approval, 2 freely. */
const LEVELS = Object.freeze({ no: [0, 0], own: [2, 0], ask: [1, 1], mix: [2, 1], yes: [2, 2] })
/** The words each action takes: looking and approving wait for nobody, and what is being created has no owner yet. */
export const ROLE_VALUES = Object.freeze({ see: ['no', 'own', 'yes'], create: ['no', 'ask', 'yes'], edit: Object.keys(LEVELS), delete: Object.keys(LEVELS), approve: ['no', 'yes'] })

const every = (level) => Object.freeze(Object.fromEntries(ROLE_ACTIONS.map((a) => [a, Object.freeze([level, level])])))
export const NOTHING = every(0)
export const EVERYTHING = every(2)
/** All an agent can ever have. */
const AGENT_CEILING = Object.freeze({ ...EVERYTHING, approve: NOTHING.approve })

const both = (pick) => (a, b) => Object.fromEntries(ROLE_ACTIONS.map((k) => [k, [pick(a[k][0], b[k][0]), pick(a[k][1], b[k][1])]]))
/** Two sets of rights held together: the widest wins. */
export const widest = both(Math.max)
/** One set of rights under the ceiling of another. */
export const narrowest = both(Math.min)

/** The policy of a Kybernos that never set one: off, nobody listed. */
export const emptyPolicy = () => ({ on: false, roles: [], profiles: [], people: [], agents: { default: [], named: [] } })

const CONTROL = /[\u0000-\u001f\u007f]/
const text = (v, max) => (typeof v === 'string' && v.trim() !== '' && v.trim().length <= max && !CONTROL.test(v) ? v.trim() : null)

/** Checks a whole policy: `{ ok: true, policy }` (a tidy copy) or `{ ok: false, errors: [{ path, code, message }] }`. Nothing is guessed: a word that is not known is an error, not a `no`. */
export function normalizePolicy (raw) {
  const errors = []
  const fail = (path, code, message) => { errors.push({ path, code, message }) }
  if (!isPlain(raw)) return { ok: false, errors: [{ path: '', code: 'shape', message: 'the rights are an object' }] }
  const only = (o, keys, path) => { for (const k of Object.keys(o)) if (!keys.includes(k)) fail(path + '.' + k, 'unknown-key', 'not a property here') }
  /** A list of things with an id each: `read(item, path)` gives the rest of the item. */
  const listOf = (v, path, max, idOk, read) => {
    if (v === undefined) return []
    if (!Array.isArray(v)) { fail(path, 'shape', 'a list'); return [] }
    if (v.length > max) { fail(path, 'too-many', 'at most ' + max); return [] }
    const ids = new Set()
    return v.map((item, i) => {
      const at = path + '.' + i
      if (!isPlain(item)) { fail(at, 'shape', 'an object'); return {} }
      if (!idOk(item.id)) fail(at + '.id', 'id', 'this id cannot be used')
      else if (ids.has(item.id)) fail(at + '.id', 'duplicate', 'this id is there twice')
      ids.add(item.id)
      return { id: item.id, ...read(item, at) }
    })
  }
  const slug = (id) => typeof id === 'string' && PROFILE_ID.test(id) && id !== ADMINISTRATOR
  const given = (id) => text(id, 128) === id
  const labelOf = (o, at) => { const l = text(o.label, 60); if (l === null) fail(at + '.label', 'label', 'a label is 1 to 60 characters'); return l }
  const about = (o, at) => {
    if (o.description === undefined || o.description === '') return {}
    const d = text(o.description, 160)
    if (d === null) fail(at + '.description', 'description', 'a description is at most 160 characters')
    return { description: d }
  }
  const refs = (v, known, at) => {
    if (!Array.isArray(v)) { fail(at, 'shape', 'a list of ids'); return [] }
    for (const id of v) if (!known.has(id)) fail(at, 'unknown', 'there is no "' + String(id).slice(0, 40) + '"')
    return [...new Set(v)]
  }

  only(raw, ['on', 'roles', 'profiles', 'people', 'agents'], '')
  if (typeof raw.on !== 'boolean') fail('on', 'shape', 'true or false')
  const roles = listOf(raw.roles, 'roles', ROLE_LIMITS.roles, slug, (r, at) => {
    only(r, ['id', 'label', 'description', 'grants'], at)
    const seen = new Set()
    const grants = []
    if (!Array.isArray(r.grants)) fail(at + '.grants', 'shape', 'a list')
    else if (r.grants.length > ROLE_LIMITS.grants) fail(at + '.grants', 'too-many', 'at most ' + ROLE_LIMITS.grants)
    else {
      r.grants.forEach((g, j) => {
        const gat = at + '.grants.' + j
        if (!isPlain(g)) { fail(gat, 'shape', 'an object'); return }
        only(g, ['db', 'object', ...ROLE_ACTIONS], gat)
        if (!given(g.db) || !given(g.object)) { fail(gat, 'object', 'a grant names an app and a table'); return }
        const key = g.db + '/' + g.object
        if (seen.has(key)) fail(gat, 'duplicate', 'two grants for one table')
        seen.add(key)
        const grant = { db: g.db, object: g.object }
        for (const a of ROLE_ACTIONS) {
          const v = g[a] === undefined ? 'no' : g[a]
          if (!ROLE_VALUES[a].includes(v)) fail(gat + '.' + a, 'value', 'one of ' + ROLE_VALUES[a].join(', '))
          grant[a] = v
        }
        grants.push(grant)
      })
    }
    return { label: labelOf(r, at), ...about(r, at), grants }
  })
  const roleIds = new Set([ADMINISTRATOR, ...roles.map((r) => r.id)])
  const profiles = listOf(raw.profiles, 'profiles', ROLE_LIMITS.profiles, slug, (p, at) => { only(p, ['id', 'label', 'description', 'roles'], at); return { label: labelOf(p, at), ...about(p, at), roles: refs(p.roles, roleIds, at + '.roles') } })
  const profileIds = new Set([ADMINISTRATOR, ...profiles.map((p) => p.id)])
  const people = listOf(raw.people, 'people', ROLE_LIMITS.people, given, (p, at) => {
    only(p, ['id', 'name', 'profiles'], at)
    const name = p.name === undefined ? undefined : text(p.name, 80)
    if (name === null) fail(at + '.name', 'name', 'a name is 1 to 80 characters')
    return { ...(name === undefined ? {} : { name }), profiles: refs(p.profiles, profileIds, at + '.profiles') }
  })
  const agents = { default: [], named: [] }
  if (raw.agents !== undefined) {
    if (!isPlain(raw.agents)) fail('agents', 'shape', 'an object')
    else {
      only(raw.agents, ['default', 'named'], 'agents')
      agents.default = raw.agents.default === undefined ? [] : refs(raw.agents.default, profileIds, 'agents.default')
      agents.named = listOf(raw.agents.named, 'agents.named', ROLE_LIMITS.agents, given, (a, at) => { only(a, ['id', 'profiles'], at); return { profiles: refs(a.profiles, profileIds, at + '.profiles') } })
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, policy: { on: raw.on, roles, profiles, people, agents } }
}

/** Whether these profiles hold everything. */
export const isAdministrator = (policy, profiles) => profiles.some((id) => id === ADMINISTRATOR || policy.profiles.find((p) => p.id === id)?.roles.includes(ADMINISTRATOR) === true)

/** What profiles held together give on one table, as levels. */
export function rightsOf (policy, profiles, db, object) {
  if (isAdministrator(policy, profiles)) return EVERYTHING
  let out = NOTHING
  const roles = new Set(profiles.flatMap((id) => policy.profiles.find((p) => p.id === id)?.roles ?? []))
  for (const role of policy.roles) {
    if (!roles.has(role.id)) continue
    const mine = role.grants.filter((g) => g.db === db)
    const grant = mine.find((g) => g.object === object) ?? mine.find((g) => g.object === ANY_TABLE)
    if (grant !== undefined) out = widest(out, Object.fromEntries(ROLE_ACTIONS.map((a) => [a, LEVELS[grant[a]]])))
  }
  // what cannot be seen cannot be touched: a right on records out of sight would tell that they are there
  return Object.fromEntries(ROLE_ACTIONS.map((a) => [a, a === 'see' || a === 'create' ? out[a] : out[a].map((level, side) => (out.see[side] === 0 ? 0 : level))]))
}

/** The profiles of an agent: its own when it has some, else those of every agent. */
export const agentProfiles = (policy, id) => policy.agents.named.find((a) => a.id === id)?.profiles ?? policy.agents.default

/** An agent's rights: its profile, under the rights of the person it works for. */
export const agentRights = (mine, person) => narrowest(narrowest(mine, person), AGENT_CEILING)

/** `allow`, `ask` or `deny`: what these rights answer for one action on a record that is the person's `own` or not. */
export const answerOf = (rights, action, own) => ['deny', 'ask', 'allow'][rights[action]?.[own ? 0 : 1] ?? 0]

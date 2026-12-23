// Isolated local pilot data for the cloud business screens.
//
// One real kybernos-db business base (SQLite) under a fresh folder, with the shipped Projects module and CRM
// installed through their doors, a real read-only member profile, two invented customers and three projects.
// Nothing reaches the network and nothing comes from real data. The actor is colour only for the HTTP edge:
// the caller (server side) decides which company a request belongs to; this module decides what a role may do.

import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { contactsDoor } from '../packages/kybernos-db/modules/contacts.mjs'
import { readBusiness } from '../packages/kybernos-db/modules/engine.mjs'
import { pathsOf } from '../packages/kybernos-db/modules/host.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'

const READER_PROFILE = 'reader'
const CONTROL = /[\u0000-\u001f\u007f]/
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (message) => { throw new Error(message) }
const must = (r, what) => { if (!r || r.ok !== true) fail(what + ': ' + (r && (r.error || r.code || r.message) || 'refused')); return r }

/** A caller's `{ id, role }`: an id naming the person and one of the two roles this pilot knows. */
function actorOf (actor, roles) {
  if (!isPlain(actor)) fail('invalid actor')
  const id = actor.id
  if (typeof id !== 'string' || id.trim() === '' || id.length > 64 || CONTROL.test(id)) fail('invalid actor id')
  if (typeof actor.role !== 'string' || !roles.includes(actor.role)) fail('unknown actor role')
  return { id, role: actor.role }
}

/**
 * Builds the pilot base under `dir` (which must not already hold a `kybernos-db` folder) and returns
 * `{ snapshot(actor), rename(actor, contactId, name), close() }`.
 */
export function createData (dir) {
  if (typeof dir !== 'string' || dir.trim() === '') fail('dir is required')
  const root = join(dir, 'kybernos-db')
  if (existsSync(root)) fail('dir is not new: a kybernos-db folder already exists there')
  mkdirSync(join(root, 'dbs'), { recursive: true })

  const dbsDir = join(root, 'dbs')
  const service = makeService({ dir: dbsDir })
  const api = makeApi({ service })
  const projects = projectsDoor(service)
  const contacts = contactsDoor(service)
  let closed = false
  let dbId = null

  try {
    must(projects.link({ lang: 'en', by: 'pilot' }), 'projects module')
    must(contacts.link({ lang: 'en', by: 'pilot' }), 'CRM module')
    dbId = readBusiness(pathsOf(dbsDir).business).db
    const db = must(service.byId(dbId), 'business base').db

    // A real member profile of the app: it may read contacts and projects and nothing else; personal
    // fields (email, phone) stay hidden. The owner is built into kybernos-db and needs no profile.
    const profiles = db.profiles().filter((p) => p.id !== READER_PROFILE)
    profiles.push({
      id: READER_PROFILE,
      label: 'Reader',
      grants: [{ object: 'contact', do: ['read'] }, { object: 'project', do: ['read'] }],
    })
    must(db.setProfiles(profiles, 'pilot'), 'reader profile')

    const lune = must(contacts.create({ name: 'Atelier Lune', kind: 'company', type: 'customer', email: 'contact@atelier-lune.example' }, 'pilot'), 'customer Atelier Lune').record
    must(contacts.create({ name: 'Maison Fictive', kind: 'company', type: 'customer' }, 'pilot'), 'second customer')

    must(projects.create({ title: 'Refonte du site', customer: lune.id, status: 'in_progress' }, 'pilot'), 'project 1')
    must(projects.create({ title: 'Identité visuelle', customer: lune.id, status: 'planned' }, 'pilot'), 'project 2')
    must(projects.create({ title: 'Organisation interne', status: 'done' }, 'pilot'), 'project 3')

    const live = () => { if (closed) fail('data is closed'); return dbId }

    /** The door for the actor, asking the app's real profile rules on every read. */
    const doorOf = (actor) => {
      if (actor.role === 'owner') return api.as({ kind: 'person', role: 'owner' })
      return api.as({ kind: 'member', role: READER_PROFILE, id: actor.id })
    }

    const snapshot = (actor) => {
      const who = actorOf(actor, ['owner', 'reader'])
      const door = doorOf(who)
      const id = live()
      const c = must(door.records({ db: id, object: 'contact' }), 'read contacts')
      const p = must(door.records({ db: id, object: 'project' }), 'read projects')
      return {
        contacts: c.records.map((r) => ({ id: r.id, name: r.values.name })),
        projects: p.records.map((r) => ({
          id: r.id,
          title: r.values.title,
          status: r.values.status === undefined ? null : r.values.status,
          customer: r.values.customer === undefined ? null : r.values.customer,
        })),
      }
    }

    const rename = (actor, contactId, name) => {
      const who = actorOf(actor, ['owner', 'reader'])
      if (who.role !== 'owner') fail('forbidden: only the owner may rename')
      live()
      if (typeof contactId !== 'string' || contactId === '') fail('invalid contact id')
      if (typeof name !== 'string') fail('invalid name')
      const clean = name.trim()
      if (clean === '' || clean.length > 200 || CONTROL.test(clean)) fail('invalid name')
      must(contacts.update(contactId, { name: clean }, 'owner:' + who.id), 'rename contact')
    }

    const close = () => {
      if (closed) return
      closed = true
      service.close()
    }

    return { snapshot, rename, close }
  } catch (e) {
    try { service.close() } catch (e2) { /* best effort */ }
    throw e
  }
}

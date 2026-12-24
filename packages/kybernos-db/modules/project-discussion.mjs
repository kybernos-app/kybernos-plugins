// Private business discussion. No screen feedback, agent context, notifications or business writes.
import { createHash } from 'node:crypto'
import { isUlid } from '../core/index.mjs'
import { ask, isPerson, refuse, says } from './project-approval.mjs'
import { readProjects } from './project-read.mjs'

const denied = () => refuse('forbidden')
const clean = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && s === s.trim() &&
  !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s)
const uuid = v => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v)

// Dedicated private connection. Sequence and sender identifiers never cross the HTTP boundary.
export function projectDiscussionStore (sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS project_messages (
    seq INTEGER PRIMARY KEY, audience TEXT NOT NULL, sender TEXT NOT NULL, nonce TEXT NOT NULL,
    at TEXT NOT NULL, body TEXT NOT NULL, UNIQUE(audience,sender,nonce));
    CREATE INDEX IF NOT EXISTS project_recent ON project_messages(audience,seq)`)
  const recent = sql.prepare('SELECT sender,at,body FROM project_messages WHERE audience=? ORDER BY seq DESC LIMIT 31')
  const insert = sql.prepare(`INSERT INTO project_messages(audience,sender,nonce,at,body) VALUES(?,?,?,?,?)
    ON CONFLICT(audience,sender,nonce) DO NOTHING`)
  const existing = sql.prepare('SELECT body FROM project_messages WHERE audience=? AND sender=? AND nonce=?')
  return {
    exchange (audience, message, finish) {
      sql.exec(message ? 'BEGIN IMMEDIATE' : 'BEGIN')
      try {
        if (message) {
          const { sender, nonce, text } = message
          const key = [audience, sender, nonce]
          if (!insert.run(...key, new Date().toISOString(), text).changes && existing.get(...key)?.body !== text) {
            sql.exec('ROLLBACK')
            return refuse('invalid')
          }
        }
        const answer = finish(recent.all(audience))
        sql.exec(answer.ok ? 'COMMIT' : 'ROLLBACK')
        return answer
      } catch (e) { sql.exec('ROLLBACK'); throw e }
    },
  }
}

export function projectDiscussion ({ service, api, db, space, lookupGrant, isPublished, participants, store }) {
  function grant (id) {
    if (!isPerson(id) || !clean(space, 200) || ask(isPublished, db) !== false) return null
    const raw = ask(lookupGrant, { db, space, id })
    const { kind, role, post } = raw ?? {}
    return typeof post === 'boolean' && says(raw, { db, space, id, kind, role, status: 'active', discussion: true, post })
      ? { actor: { id, kind, role }, post } : null
  }
  function room (person, object, id) {
    const access = grant(person)
    if (!access) return null
    const visibleParent = actor => {
      const result = readProjects({ service, api, db, actor })
      if (!result.ok || result.published || result.db !== db) return null
      const record = (object === 'project' ? result.projects : result.tasks)?.find(row => row.id === id)
      return object === 'project' ? record?.id : record?.values.project
    }
    const parent = visibleParent(access.actor)
    if (!isUlid(parent)) return null
    const q = { db, space, object, id, parent }
    const group = ask(participants, q)
    const { epoch, people } = group ?? {}
    if (!uuid(epoch) || !says(group, { ...q, epoch, people }) || !Array.isArray(people) || !people.length || people.length > 30) return null
    const names = new Map(), labels = new Set(), members = []
    for (const entry of people) {
      const { id, name } = entry ?? {}
      const member = grant(id)
      if (id === person && (!says(member?.actor, access.actor) || member.post !== access.post)) return null
      if (!member || !says(entry, { id, name }) || !clean(name, 80) || /\s{2}|[^\S ]/u.test(name) || names.has(id)) return null
      if (id !== person && visibleParent(member.actor) !== parent) return null
      const label = name.normalize('NFKC').toLowerCase()
      if (labels.has(label)) return null
      labels.add(label); names.set(id, name)
      members.push([id, member.actor.kind, member.actor.role, name])
    }
    if (!names.has(person)) return null
    const audience = createHash('sha256').update(JSON.stringify([q, epoch, members])).digest('hex')
    return { names, audience, post: access.post, actor: access.actor }
  }
  return {
    capabilities (actor) { return says(grant(actor.id)?.actor, actor) ? { discussion: true } : {} },
    exchange (person, input) {
      try {
        const { object, id, action, text, nonce } = input
        const writing = action === 'post'
        if (!isUlid(id) || !['project', 'project_task'].includes(object) || (!writing && action !== 'read') ||
          (writing && (!clean(text, 1000) || !uuid(nonce)))) return refuse('invalid')
        const before = room(person, object, id)
        if (!before || (writing && (!before.post || input.audience !== before.audience))) return denied()
        const { names, audience, post } = before
        return store.exchange(audience, writing ? { sender: person, text, nonce } : null, rows => {
          const after = room(person, object, id)
          if (!after || after.audience !== audience || after.post !== post || !says(after.actor, before.actor)) return denied()
          if (rows.some(r => !names.has(r.sender) || !clean(r.body, 1000) || new Date(r.at).toISOString() !== r.at)) return refuse('unavailable')
          const messages = rows.slice(0, 30).reverse().map(r => ({ author: names.get(r.sender), at: r.at, text: r.body }))
          return { ok: true, object, id, audience, participants: [...names.values()], post, messages, more: rows.length > 30 }
        })
      } catch { return refuse('unavailable') }
    },
  }
}

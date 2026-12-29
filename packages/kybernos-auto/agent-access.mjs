import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  [null, Object.prototype].includes(Object.getPrototypeOf(value))
const part = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:@+-]{0,255}$/.test(id) && !Object.hasOwn(Object.prototype, id)
const agent = id => typeof id === 'string' && id.split('/').length === 2 && id.split('/').every(part)
const invalid = () => { throw new TypeError('Invalid agent access policy') }

// Only pre-step observations register principals. A name from the parent is
// display-only; identical labels never share a grant. Never expose session IDs.
export function createDelegationDirectory () {
  const entries = new Map()
  function observe (child) {
    const header = child?.session?.header
    const id = child?.id
    if (!header || !id || typeof id !== 'string' || child.session.id !== id ||
        !(header.origin === 'subagent' || header.delegationDepth > 0 || header.parentSession)) return
    const key = createHash('sha256').update(JSON.stringify([header.parentSession || null, id])).digest('hex')
    let name = ''
    try {
      const parent = child.ctx.agents.get(header.parentSession)
      const item = parent.session.ownEvents().findLast(e => e?.type === 'subagent/catalog' && e.data?.childId === id)
      if (typeof item?.data?.name === 'string') name = item.data.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80)
    } catch { /* No label: the UI still distinguishes the child by its short reference. */ }
    entries.set(id, { id: key, name })
    if (entries.size > 200) entries.delete(entries.keys().next().value)
  }
  return {
    observe,
    list: () => [...entries.values()],
    resolve: id => entries.has(id) ? { team: 'session', role: entries.get(id).id } : null
  }
}

export function validateAgentAccess (policy) {
  if (!record(policy) || Object.keys(policy).sort().join(',') !== 'models,providers') invalid()
  for (const kind of ['providers', 'models']) {
    const table = policy[kind]
    if (!record(table)) invalid()
    for (const [key, list] of Object.entries(table)) {
      const path = key.split('/')
      if ((kind === 'providers' ? path.length !== 1 : path.length < 2) || !path.every(part)) invalid()
      if (!Array.isArray(list) || !Array.from(list).every(agent) || new Set(list).size !== list.length) invalid()
    }
  }
  return policy
}

export function createAgentAccessStore (directory) {
  const file = join(directory, 'agent-access.json')
  return {
    read () {
      let raw
      try { raw = readFileSync(file, 'utf8') } catch (error) {
        if (error.code === 'ENOENT') return { providers: {}, models: {} }
        throw error
      }
      return validateAgentAccess(JSON.parse(raw))
    },
    write (policy) {
      const raw = JSON.stringify(validateAgentAccess(policy)) + '\n'
      validateAgentAccess(JSON.parse(raw))
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      const temp = `${file}.${randomUUID()}.tmp`
      try {
        writeFileSync(temp, raw, { flag: 'wx', mode: 0o600, flush: true })
        renameSync(temp, file)
      } catch (error) {
        if (error.code !== 'EEXIST') { try { unlinkSync(temp) } catch {} }
        throw error
      }
    }
  }
}

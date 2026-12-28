// Closed action catalog. A URL, a verb or a model-supplied task name never grants permission.
import { randomUUID } from 'node:crypto'
import { binding, openValue, sealValue } from './vault-crypto.mjs'

export const INVENTORY = Object.freeze({ action: 'scw-servers-par1', origin: 'https://api.scaleway.com', path: '/baremetal/v1/zones/fr-par-1/servers?page_size=1' })
export const inventoryURL = INVENTORY.origin + INVENTORY.path
const DAY = 86400000
const fail = (code = 'bad_access') => { throw Object.assign(new Error('This automation permission is not valid. Review the item in Vault.'), { code }) }
export const validTask = t => !!t && typeof t.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(t.id) &&
  typeof t.revision === 'string' && /^[0-9a-f]{64}$/.test(t.revision) && typeof t.workspace === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9 ._:-]{0,119}$/.test(t.workspace)
export const eligible = (e, t) => {
  if (!validTask(t) || e?.kind !== 'apikey' || e.status !== 'ok' || !e.origins?.includes(INVENTORY.origin) || !Array.isArray(e.access)) return false
  const spaces = e.access.filter(g => g.startsWith('workspace:'))
  return !spaces.length || spaces.includes('workspace:' + t.workspace)
}
export const matchesRead = a => a && typeof a.entry === 'string' && (a.method ?? 'GET') === 'GET' && a.url === inventoryURL &&
  Object.keys(a).every(k => ['entry', 'method', 'url', 'inject'].includes(k)) && a.inject?.where === 'header' && a.inject.name === 'X-Auth-Token' &&
  Object.keys(a.inject).every(k => k === 'name' || k === 'where')

// Store only the permissions alongside the entry, separately sealed and never exposed by reveal/list.
export function automationStore ({ key, doc, find, summary, save, log, now }) {
  const bind = e => binding('automation-read-v1', e.id)
  const read = e => {
    if (!e.automationReads) return []
    try { return JSON.parse(openValue(key, bind(e), e.automationReads)) } catch { fail('damaged') }
  }
  const event = (e, action, g) => log(action, e, { origin: INVENTORY.origin, purpose: INVENTORY.action, by: action === 'automation_denied' ? 'automation' : null, task: g.taskId, reason: g.workspace })
  const persist = async (e, rows, action, g) => {
    const old = e.automationReads
    e.automationReads = sealValue(key, bind(e), JSON.stringify(rows))
    try { await save() } catch (error) { e.automationReads = old; throw error }
    event(e, action, g)
  }
  const state = (e, g, t) => {
    if (now() >= g.expiresAt || now() < g.createdAt) return 'expired'
    if (g.action !== INVENTORY.action || g.origin !== INVENTORY.origin || g.url !== inventoryURL || g.scope !== (e.scopeVersion ?? 1) ||
        g.version !== (e.version ?? 1) || !eligible(summary(e), t) || t.revision !== g.revision || t.id !== g.taskId || t.workspace !== g.workspace) return 'review'
    return 'active'
  }
  return {
    automationView ({ tasks, entryId, taskId }) {
      const byId = new Map(tasks.filter(validTask).map(t => [t.id, t]))
      const grants = []
      for (const e of entryId ? [find(entryId)] : doc.entries) {
        if (e.kind !== 'apikey') continue
        for (const g of read(e)) {
          if (taskId && taskId !== g.taskId) continue
          const task = byId.get(g.taskId)
          grants.push({ id: g.id, entryId: e.id, item: e.name, taskId: g.taskId, label: task?.name || g.label, workspace: g.workspace, action: g.action, origin: g.origin, expiresAt: g.expiresAt, state: state(e, g, task) })
        }
      }
      return { grants }
    },
    async changeAutomation ({ op, entryId, taskId, task, action, origin, id, days, confirm, updatedAt }) {
      const e = find(entryId), rows = read(e)
      if (op === 'revoke') {
        const hit = rows.find(g => g.id === id && g.taskId === taskId)
        if (!hit) fail('changed')
        await persist(e, rows.filter(g => g.id !== id), 'automation_revoke', hit)
        return { revoked: true }
      }
      if (op !== 'allow' || confirm !== true || !eligible(summary(e), task) || taskId !== task.id || e.updatedAt !== updatedAt ||
          action !== INVENTORY.action || origin !== INVENTORY.origin || ![7, 30, 90].includes(days)) fail()
      if (rows.some(g => g.taskId === taskId) || rows.length >= 100) fail('changed')
      const createdAt = now()
      const g = { id: randomUUID(), taskId, revision: task.revision, label: String(task.name).slice(0, 100), workspace: task.workspace, action, origin, url: inventoryURL,
        version: e.version ?? 1, scope: e.scopeVersion ?? 1, createdAt, expiresAt: createdAt + days * DAY }
      await persist(e, [...rows, g], 'automation_allow', g)
      return { allowed: true, expiresAt: g.expiresAt }
    },
    automationCheck ({ entryId, task, caller, action, url }) {
      const e = find(entryId), g = read(e).find(x => x.taskId === task?.id)
      if (!g || state(e, g, task) !== 'active' || action !== INVENTORY.action || url !== inventoryURL ||
          caller?.via !== 'automation' || caller.sub !== false || !Array.isArray(caller.teams) || caller.teams.length !== 0 || caller.workspace !== task.workspace) {
        if (validTask(task)) event(e, 'automation_denied', { taskId: task.id, workspace: task.workspace })
        fail('held')
      }
      return g.expiresAt
    }
  }
}

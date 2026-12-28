// Only a local cron launch can create a proof. Saved names and RPC prefixes are never a proof.
import { createHash } from 'node:crypto'

const volatile = new Set(['name', 'updatedAt', 'lastRun', 'nextRun', 'history'])
const taskView = (task, workspaces) => {
  if (!task || task.active !== true || task.runsOn !== 'local' || task.schedule?.mode !== 'cron' || !task.schedule.cron ||
      task.suggested || task.published || task.cloud || task.team || task.agentTeam || task.homeSessionId || (task.sessionMode && task.sessionMode !== 'new') ||
      task.trigger || task.pendingFire || task.pendingFires?.length || !task.workspaceHint || !workspaces.has(task.workspaceHint) ||
      typeof task.id !== 'string' || !/^st-[a-zA-Z0-9_-]{1,108}$/.test(task.id) || typeof task.prompt !== 'string' || !task.prompt.trim()) return null
  const definition = Object.keys(task).sort().filter(k => !volatile.has(k)).map(k => [k, task[k]])
  return { id: task.id, name: String(task.name || task.id).slice(0, 100), workspace: task.workspaceHint, revision: createHash('sha256').update(JSON.stringify(definition)).digest('hex') }
}

export function automationProof ({ read, workspaces, running, stop, now = Date.now }) {
  const sessions = new Map()
  const forget = id => {
    const row = sessions.get(id)
    sessions.delete(id)
    if (row?.ticket) void row.ticket.then(({ client, token }) => client.call('endScheduledRead', { token })).catch(() => {})
  }
  const list = async () => {
    const tasks = await read(), available = new Set(workspaces())
    const seen = new Set(), rows = []
    for (const task of tasks) {
      if (!task?.id) continue
      if (seen.has(task.id)) throw new Error('Ambiguous automation.')
      seen.add(task.id)
      const row = taskView(task, available)
      if (row) rows.push(row)
    }
    return rows
  }
  const match = ({ sessionId, rpcId }) => {
    const row = sessions.get(sessionId)
    return row && row.rpcId === rpcId && row.until > now() && running(sessionId, row.id) ? row : null
  }
  return {
    begin (task, sessionId, rpcId, workspace) {
      forget(sessionId)
      const row = taskView(task, new Set([workspace]))
      if (!row || !workspace || !sessionId || !rpcId) return
      const duration = Number.isInteger(task.maxMinutes) && task.maxMinutes > 0 ? Math.min(360, task.maxMinutes) : 360
      sessions.set(sessionId, { ...row, rpcId, until: now() + duration * 60000 })
      if (sessions.size > 500) forget(sessions.keys().next().value)
    },
    forget,
    api: Object.freeze({
      list,
      async verify (input) {
        const row = match(input)
        if (!row) return null
        const current = (await list()).find(t => t.id === row.id)
        return current && row.revision === current.revision && row.workspace === current.workspace && match(input) === row ? current : null
      },
      // Private in-process capability, never in the prompt, HTTP catalog, ledger or tool arguments.
      async ticket (input, client) {
        const row = match(input)
        if (!row) return null
        const task = await this.verify(input)
        if (!task || match(input) !== row) return null
        row.ticket ??= client.call('beginScheduledRead', { task, runId: row.rpcId, sessionId: input.sessionId, until: row.until }).then(({ token }) => ({ client, token }))
        const held = await row.ticket
        if (held.client !== client || match(input) !== row || !(await this.verify(input))) return null
        return held.token
      },
      async stop (input) {
        const row = match(input)
        if (!row) return false
        forget(input.sessionId)
        return (await stop(input.sessionId, row.id))?.ok === true
      }
    })
  }
}

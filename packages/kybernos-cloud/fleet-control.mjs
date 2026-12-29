// Server authorization remains mandatory. Never derive a server, workspace or URL from a browser request.
import { randomUUID } from 'node:crypto'
import { cleanHosts } from './computer-settings.mjs'

const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(value)
const fail = error => ({ ok: false, error })
const refusals = new Set(['always_on', 'computer_deleting', 'run_hours_exhausted', 'owner_left', 'budget_exhausted', 'plan_required', 'computers_off_for_workspace', 'rate_limited', 'invalid_network_allow', 'always_on_limit', 'computer_not_ready'])
function refusal(r) {
  if (r?.status === 403 || r?.status === 404) return fail('forbidden')
  if (r?.status === 429) return fail('rate_limited')
  return fail(refusals.has(r?.body?.error) ? r.body.error : 'refused')
}

export function fleetActions(row, state, space) {
  const member = state?.workspaces?.find(w => w?.id === space)
  if (!member || !uuid(row?.id) || !uuid(state.user?.id) || row.workspace_id !== space || row.kind !== 'cloud' ||
      (row.owner_user_id !== state.user.id && !['owner', 'admin'].includes(member.role)) || row.resizing === true || row.repair) return []
  if (!['running', 'suspended', 'stopped', 'failed'].includes(row.state)) return []
  const actions = ['network', 'mode']
  if (row.desired !== 'deleted' && typeof row.name === 'string' && row.name.trim() && row.name.length <= 60) actions.push('delete')
  if (row.state === 'running' && row.mode === 'sleep') actions.push('suspend')
  if (['running', 'suspended'].includes(row.state)) actions.push('stop')
  if (row.state !== 'running' && row.manual_control === true) actions.push('resume')
  return actions
}

function change(body) {
  if (body.action === 'delete' && (!body.confirm || body.acknowledgeBilling === true)) return { method: 'DELETE', suffix: '' }
  if (['suspend', 'resume', 'stop'].includes(body.action)) return { method: 'POST', suffix: '/' + body.action }
  if (body.action === 'mode' && ['always', 'sleep'].includes(body.mode)) return { method: 'PATCH', suffix: '', body: { mode: body.mode } }
  if (body.action === 'network' && ['list', 'closed', 'public'].includes(body.network?.mode)) {
    const mode = body.network.mode
    const allow = mode === 'list' ? cleanHosts(body.network.allow) : []
    if (!allow || (mode === 'list' && !allow.length)) return null
    return { method: 'PATCH', suffix: '', body: { network: { mode, allow } } }
  }
  return null
}

export function createFleetControl({ readState, activeSpace, isConnected, server, apiCall, changed, clock = Date.now }) {
  const pending = new Map(), busy = new Set()
  return async function control(body) {
    if (!uuid(body?.id)) return fail('invalid_request')
    const operation = change(body)
    if (!operation || ![true, false].includes(body.confirm)) return fail('invalid_request')
    const state = readState()
    if (!isConnected(state)) return fail('not_connected')
    const space = activeSpace(state), base = server(), token = state.token
    if (!uuid(space)) return fail('forbidden')
    const fresh = () => {
      const current = readState()
      return isConnected(current) && current.token === token && activeSpace(current) === space && server() === base
    }
    const path = `/v1/workspaces/${space}/computers/${body.id}`
    if (busy.has(path)) return fail('busy')
    for (const [k, item] of pending) if (item.until <= clock()) pending.delete(k)
    const preview = pending.get(body.ticket)
    if (body.confirm) {
      if (!preview || preview.token !== token || preview.path !== path || preview.base !== base) return fail('stale')
      pending.delete(body.ticket)
    }
    busy.add(path)
    let sent = false
    try {
      const r = await apiCall(path, { method: 'GET', token, base, timeoutMs: 8000 })
      if (!fresh()) return fail('stale')
      if (r.status !== 200) return refusal(r)
      const row = r.body?.computer
      if (row?.id !== body.id || !fleetActions(row, readState(), space).includes(body.action)) return fail('forbidden')
      const fingerprint = JSON.stringify([operation, row.name, row.state, row.state_since, row.desired, row.owner_user_id, row.mode, row.network, row.paused_reason, state.user?.id, state.workspaces?.find(w => w?.id === space)?.role])
      if (!body.confirm) {
        const ticket = randomUUID()
        if (pending.size >= 64) pending.delete(pending.keys().next().value)
        pending.set(ticket, { token, path, base, fingerprint, until: clock() + 60000 })
        return { ok: true, ticket, name: String(row.name || '').slice(0, 60), action: body.action, changes: operation.body || null }
      }
      if (preview.fingerprint !== fingerprint || preview.until <= clock() || !fresh()) return fail('stale')
      if (body.action === 'delete' && body.typedName !== row.name) return fail('invalid_request')
      sent = true
      const result = await apiCall(path + operation.suffix, { method: operation.method, body: operation.body, token, base, timeoutMs: 25000 })
      if (!fresh() || !result.status || result.status >= 500) return fail('uncertain')
      if (result.status !== 200) return refusal(result)
      if (body.action === 'delete') {
        const { ok, gone, still_paid: paid } = result.body || {}
        if (ok !== true || typeof gone !== 'boolean' || !Number.isSafeInteger(paid) || paid < 0) return fail('uncertain')
        changed?.()
        return { ok: true, accepted: true, gone, paid }
      }
      if (result.body?.computer?.id !== body.id) return fail('uncertain')
      changed?.()
      return { ok: true, accepted: true }
    } catch { return fail(sent ? 'uncertain' : 'unavailable') } finally { busy.delete(path) }
  }
}

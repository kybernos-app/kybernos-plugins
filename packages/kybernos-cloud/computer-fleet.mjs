// Cloud & Computers: read the active workspace, never a workspace supplied by the page.
import { computerOf } from './computers-view.mjs'
import { fleetActions } from './fleet-control.mjs'

const validId = /^[A-Za-z0-9_.:-]{1,64}$/u
const pageSize = 20
const unavailable = () => ({ ok: false, error: 'unavailable', computers: [] })

const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null
const countOf = value => Number.isSafeInteger(value) && value >= 0 ? value : null
const code = value => typeof value === 'string' && /^[a-zA-Z0-9._-]{1,48}$/u.test(value) ? value : null
const choice = (value, allowed) => allowed.includes(value) ? value : null

// No host address, member list, workspace identifier, task prompts or network rules.
function overview(row) {
  return {
    region: code(row.region), shape: code(row.shape), diskGb: countOf(row.disk_gb),
    mode: choice(row.mode, ['sleep', 'always']), access: choice(row.access, ['me', 'some', 'admins', 'all']),
    network: choice(row.network?.mode, ['closed', 'list', 'public']),
    repair: choice(row.repair, ['auto', 'team']), resizing: row.resizing === true,
    created: date(row.created_at), backup: date(row.backup_at), nextWake: date(row.next_wake_at),
    lastActive: date(row.last_active_at), runSeconds: countOf(row.run_seconds_month),
    apps: countOf(row.installed_apps), version: code(row.reported_version),
    manualControl: row.manual_control === true,
  }
}

// Old reporters omit some counters. Do not turn missing data into idle machines.
function sample(row, load, now) {
  if (!load) return null
  const raw = row.load
  const at = Date.parse(row.load_at ?? row.heartbeat_at)
  if (!Number.isFinite(at) || at > now) return null
  const count = key => Number.isInteger(raw[key]) && raw[key] >= 0 && raw[key] <= 64 ? raw[key] : null
  const memory = Number.isFinite(raw.mem_avail_mb) && Number.isFinite(raw.mem_total_mb) &&
    raw.mem_avail_mb >= 0 && raw.mem_total_mb > 0 && raw.mem_avail_mb <= raw.mem_total_mb
  return {
    at, level: load.level, pressure: load.pressure,
    cpuPerCore: Number.isFinite(raw.cpu_per_core) && raw.cpu_per_core >= 0 ? load.cpuPerCore : null,
    memoryUsedPct: memory ? Math.round(100 * (1 - raw.mem_avail_mb / raw.mem_total_mb)) : null,
    running: count('running'), waiting: count('waiting'), allowed: count('allowed'),
  }
}

export function createFleetReader({ readState, isConnected, apiCall, activeSpace, server, clock = Date.now }) {
  let scope
  const matches = (s, state) => s && isConnected(state) && s.token === state.token &&
    s.space === activeSpace(state) && s.origin === server()
  return async function readFleet(req) {
    const state = readState()
    if (!isConnected(state)) {
      scope = undefined
      return { ok: true, connected: false, computers: [], total: 0 }
    }
    const space = activeSpace(state)
    if (!space || space === '.' || space === '..' || !validId.test(space)) return unavailable()
    if (!matches(scope, state)) scope = { token: state.token, space, origin: server(), history: new Map() }
    const current = scope
    const params = new URL(req.url, 'http://localhost').searchParams
    const query = (params.get('q') || '').trim().slice(0, 60).toLowerCase()
    const page = Math.max(1, Math.min(100000, Math.floor(Number(params.get('page'))) || 1))
    const start = (page - 1) * pageSize
    let response
    try {
      response = await apiCall('/v1/workspaces/' + encodeURIComponent(space) + '/computers', {
        method: 'GET', token: state.token, timeoutMs: 8000,
      })
    } catch { return unavailable() }
    if (scope !== current || !matches(current, readState()) || response?.status !== 200 ||
        !Array.isArray(response.body?.computers)) return unavailable()

    const now = clock()
    const rows = []
    const summary = { total: 0, awake: 0, asleep: 0, repairing: 0, reporting: 0, high: 0 }
    const seen = new Set()
    for (const row of response.body.computers) {
      if (typeof row?.id !== 'string' || !validId.test(row.id) || seen.has(row.id) ||
          row.id === '.' || row.id === '..' || (row.kind !== undefined && row.kind !== 'cloud')) continue
      seen.add(row.id)
      const { id, name, state: status, isHome, load } = computerOf(row, now)
      const info = overview(row)
      const stats = sample(row, load, now)
      summary.total++
      if (status === 'awake') summary.awake++
      if (status === 'asleep') summary.asleep++
      if (info.repair) summary.repairing++
      if (stats?.level === 'high') summary.high++
      if (stats) {
        summary.reporting++
        // A search or page change must not interrupt another computer's series.
        const points = (current.history.get(id) || []).filter(p => p.at > now - 300000 && p.at !== stats.at)
        current.history.set(id, [...points, stats].sort((a, b) => a.at - b.at).slice(-30))
      } else current.history.delete(id)
      if (!name.toLowerCase().includes(query)) continue
      rows.push({ id, name, state: status, isHome, stats, info, actions: fleetActions(row, state, space) })
    }
    rows.sort((a, b) => Number(b.isHome) - Number(a.isHome) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    for (const [id, points] of current.history) {
      if (!seen.has(id) || points.at(-1).at <= now - 300000) current.history.delete(id)
    }
    const computers = rows.slice(start, start + pageSize).map(item => ({ ...item, history: current.history.get(item.id) || [] }))
    const standing = response.body.standing
    const canCreate = response.body.policy?.enabled === true && standing?.can_create === true &&
      (standing.places === null || standing.places?.free?.length > 0) && standing.catalogue?.regions?.length > 0
    const membership = state.workspaces?.find(w => w?.id === space)
    const team = membership?.personal === false
    const canManagePolicy = team && ['owner', 'admin'].includes(membership.role)
    return { ok: true, connected: true, page, pageSize, total: rows.length, summary, computers, canCreate, team, canManagePolicy }
  }
}

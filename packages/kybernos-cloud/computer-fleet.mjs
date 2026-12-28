// Cloud & Computers: read the active workspace, never a workspace supplied by the page.
import { computerOf } from './computers-view.mjs'

const validId = /^[A-Za-z0-9_.:-]{1,64}$/u
const pageSize = 20
const unavailable = () => ({ ok: false, error: 'unavailable', computers: [] })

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
    const seen = new Set()
    for (const row of response.body.computers) {
      if (typeof row?.id !== 'string' || !validId.test(row.id) || seen.has(row.id) ||
          (row.kind !== undefined && row.kind !== 'cloud')) continue
      seen.add(row.id)
      const { id, name, state, isHome, load } = computerOf(row, now)
      const stats = sample(row, load, now)
      if (!stats) current.history.delete(id)
      if (!name.toLowerCase().includes(query)) continue
      rows.push({ id, name, state, isHome, stats })
    }
    rows.sort((a, b) => Number(b.isHome) - Number(a.isHome) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    for (const [id, points] of current.history) {
      if (!seen.has(id) || points.at(-1).at <= now - 300000) current.history.delete(id)
    }
    const computers = rows.slice(start, start + pageSize).map(item => {
      const { id, stats } = item
      if (!stats) return { ...item, history: [] }
      const points = (current.history.get(id) || []).filter(p => p.at > now - 300000 && p.at < stats.at)
      const history = [...points, stats].slice(-30)
      current.history.set(id, history)
      return { ...item, history }
    })
    return { ok: true, connected: true, page, pageSize, total: rows.length, computers }
  }
}

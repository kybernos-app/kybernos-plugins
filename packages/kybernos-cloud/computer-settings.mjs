// When a cloud computer is awake and what it may reach on the internet, for the Environment tab of a workspace: read and changed on the server, where they belong to the whole
// computer (everything that runs on it follows them). Nothing is kept here. A change of the network starts the computer again; the page says so before it is sent.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/
const MODES = Object.freeze(['closed', 'list', 'public'])
export const HOSTS_MAX = 20
/** The server's refusals the page has words for; anything else reads `refused`. */
const REFUSALS = Object.freeze(['always_on_limit', 'invalid_network_allow', 'computer_not_ready', 'computer_deleting', 'rate_limited', 'forbidden', 'not_found'])

/** Host names from what a person types (an address is cut down to its host), or null when one of them is not a public host name. */
export const cleanHosts = (list) => {
  if (!Array.isArray(list)) return null
  const out = []
  for (const raw of list) {
    const host = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : ''
    if (!HOST.test(host)) return null
    if (!out.includes(host)) out.push(host)
  }
  return out.length > HOSTS_MAX ? null : out
}

/** One row of the server, cut down to what the tab shows. */
const viewOf = (row) => {
  const net = row.network !== null && typeof row.network === 'object' ? row.network : {}
  return {
    id: row.id, name: String(row.name ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 60) || 'Computer', mode: row.mode === 'always' ? 'always' : 'sleep',
    network: { mode: MODES.includes(net.mode) ? net.mode : 'closed', allow: (Array.isArray(net.allow) ? net.allow : []).filter((h) => typeof h === 'string' && HOST.test(h)).slice(0, HOSTS_MAX) },
  }
}

/** deps: `readState`, `isConnected`, `apiCall` (the account's token), `changed()` (the list kept for a few seconds is stale). */
export function createComputerSettings ({ readState, isConnected, apiCall, changed = () => {} }) {
  const findComputer = async (id) => {
    const state = readState()
    if (!isConnected(state)) return { ok: false, error: 'not_connected' }
    if (typeof id !== 'string' || !UUID.test(id)) return { ok: false, error: 'invalid_request' }
    const get = (path) => apiCall(path, { method: 'GET', token: state.token, timeoutMs: 8000 })
    const ws = await get('/v1/workspaces')
    const personal = ws.status === 200 && Array.isArray(ws.body?.workspaces) ? ws.body.workspaces.find((w) => w?.personal === true && typeof w.id === 'string') : undefined
    if (personal === undefined) return { ok: false, error: 'unavailable' }
    const base = '/v1/workspaces/' + encodeURIComponent(personal.id) + '/computers'
    const list = await get(base)
    if (list.status !== 200 || !Array.isArray(list.body?.computers)) return { ok: false, error: 'unavailable' }
    const row = list.body.computers.find((c) => c?.id === id)
    return row === undefined ? { ok: false, error: 'not_found' } : { ok: true, token: state.token, path: base + '/' + encodeURIComponent(id), row }
  }
  return {
    async get (id) {
      const f = await findComputer(id)
      return f.ok ? { ok: true, computer: viewOf(f.row) } : f
    },
    /** `{ id, mode?, network?: { mode, allow } }`: only what is given is changed. */
    async set (raw) {
      const body = {}
      if (raw?.mode !== undefined) {
        if (raw.mode !== 'sleep' && raw.mode !== 'always') return { ok: false, error: 'invalid_request' }
        body.mode = raw.mode
      }
      if (raw?.network !== undefined) {
        const allow = raw.network?.mode === 'list' ? cleanHosts(raw.network.allow) : []
        if (!MODES.includes(raw.network?.mode)) return { ok: false, error: 'invalid_request' }
        if (allow === null) return { ok: false, error: 'invalid_network_allow' }
        body.network = { mode: raw.network.mode, allow }
      }
      if (Object.keys(body).length === 0) return { ok: false, error: 'invalid_request' }
      const f = await findComputer(raw.id)
      if (!f.ok) return f
      const r = await apiCall(f.path, { method: 'PATCH', token: f.token, body, timeoutMs: 25000 })
      if (r.status !== 200 || typeof r.body?.computer !== 'object' || r.body.computer === null) {
        const code = typeof r.body?.error === 'string' ? r.body.error : ''
        return { ok: false, error: REFUSALS.includes(code) ? code : r.status === 0 ? 'unavailable' : 'refused' }
      }
      changed()
      return { ok: true, computer: viewOf({ ...f.row, ...r.body.computer }) }
    },
  }
}

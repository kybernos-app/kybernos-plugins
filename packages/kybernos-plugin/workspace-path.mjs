// Host-side resolution of DSH workspaces for both durable layouts the engine
// opens: version 2 (one `path` on the workspace record) and version 3 (one
// owned environment whose first directory is the workspace's main folder).
//
// Identity is the workspace record id, never a directory: several workspaces
// may share the same path, and a session belongs to the workspace that
// accounts its id. A version 3 path is used only when the workspace names an
// existing, well-formed environment record that no other workspace names.
// Anything unreadable, inconsistent or unproven resolves to no path; never
// fall back to another workspace, a stale snapshot or a guessed directory.
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isId = (value) => typeof value === 'string' && value.length > 0
const isAbsoluteDirectory = (value) => typeof value === 'string' && value.trim() !== '' && isAbsolute(value)

const freezeList = (list) => Object.freeze(list)
const emptyTable = () => Object.create(null)

const emptySnapshot = (error) => Object.freeze({
  valid: false,
  error,
  version: 0,
  order: freezeList([]),
  workspaces: Object.freeze(emptyTable()),
  sharedPaths: Object.freeze(emptyTable()),
})

/** One directory identity for raw, slashed and symlinked aliases: realpath when it exists, lexical otherwise. */
export function directoryIdentity (value) {
  if (typeof value !== 'string' || value.trim() === '' || !isAbsolute(value)) return null
  const lexical = resolve(value)
  try {
    return realpathSync(lexical)
  } catch (e) {
    return lexical
  }
}

/**
 * Resolve one stored workspace document to the small host shape used by the
 * plugin. `doc` is the parsed JSON of `<DSH home>/storages/workspace.json`.
 * Never writes; read-only realpath checks give existing directories one
 * identity and missing directories fall back to their lexical identity.
 *
 * @param {unknown} doc parsed workspace storage document
 * @returns {{
 *   valid: boolean,
 *   error: string | null,
 *   version: number,
 *   order: readonly string[],
 *   workspaces: Readonly<Record<string, {
 *     id: string,
 *     title: string,
 *     sessionIds: readonly string[],
 *     path: string,
 *     environmentId: string,
 *     source: 'v2' | 'v3' | 'none',
 *     error: string | null,
 *     sharedPath: boolean
 *   }>>,
 *   sharedPaths: Readonly<Record<string, boolean>>
 * }}
 */
export function normalizeWorkspaceHosts (doc) {
  if (!isObject(doc)) return emptySnapshot('invalid-document')

  let documentVersion = 0
  if (Object.prototype.hasOwnProperty.call(doc, 'unit')) {
    const unit = doc.unit
    if (!isObject(unit) || unit.name !== 'workspace' || (unit.version !== 2 && unit.version !== 3)) {
      return emptySnapshot('invalid-unit')
    }
    documentVersion = unit.version
  }

  if (!isObject(doc.tables) || !isObject(doc.tables.workspaces)) return emptySnapshot('invalid-workspaces-table')
  const rawWorkspaces = doc.tables.workspaces
  const hasEnvironments = Object.prototype.hasOwnProperty.call(doc.tables, 'environments')
  const rawEnvironments = hasEnvironments ? doc.tables.environments : undefined
  if (hasEnvironments && !isObject(rawEnvironments)) return emptySnapshot('invalid-environments-table')
  const environments = isObject(rawEnvironments) ? rawEnvironments : {}

  let pendingId = null
  if (Object.prototype.hasOwnProperty.call(doc, 'global')) {
    if (doc.global !== null && !isObject(doc.global)) return emptySnapshot('invalid-global')
    if (isObject(doc.global) && Object.prototype.hasOwnProperty.call(doc.global, 'pendingMutation')) {
      const pending = doc.global.pendingMutation
      if (!isObject(pending) || (pending.operation !== 'create' && pending.operation !== 'delete') || !isId(pending.workspaceId)) {
        return emptySnapshot('invalid-pending-mutation')
      }
      pendingId = pending.workspaceId
    }
  }

  let order = Object.keys(rawWorkspaces).filter(isId)
  if (isObject(doc.global) && Object.prototype.hasOwnProperty.call(doc.global, 'workspaceIds')) {
    const ids = doc.global.workspaceIds
    if (!Array.isArray(ids) || ids.some((id) => !isId(id)) || new Set(ids).size !== ids.length) {
      return emptySnapshot('invalid-workspace-order')
    }
    const recorded = new Set(order)
    const ordered = new Set(ids)
    if (ids.length !== order.length || ids.some((id) => !recorded.has(id)) || order.some((id) => !ordered.has(id))) {
      return emptySnapshot('workspace-order-mismatch')
    }
    order = ids.slice()
  }

  // Ownership is derived before resolution: an environment id named by two
  // workspace records belongs to neither, even if only one record is otherwise
  // well-formed.
  const owners = new Map()
  for (const id of Object.keys(rawWorkspaces)) {
    const record = rawWorkspaces[id]
    if (!isObject(record) || !Object.prototype.hasOwnProperty.call(record, 'defaultEnvironmentId')) continue
    const environmentId = record.defaultEnvironmentId
    if (!isId(environmentId)) continue
    const list = owners.get(environmentId)
    if (list === undefined) owners.set(environmentId, [id])
    else list.push(id)
  }

  const workspaces = emptyTable()
  for (const id of order) {
    const record = rawWorkspaces[id]
    const title = isObject(record) && typeof record.title === 'string' ? record.title : ''
    const sessionIds = isObject(record) && Array.isArray(record.sessionIds) && record.sessionIds.every(isId)
      ? freezeList(record.sessionIds.slice())
      : freezeList([])
    const resolved = {
      id,
      title,
      sessionIds,
      path: '',
      environmentId: '',
      source: 'none',
      error: null,
      sharedPath: false,
    }
    if (!isObject(record)) {
      resolved.error = 'invalid-record'
    } else if (id === pendingId) {
      resolved.error = 'pending-mutation'
    } else if (Object.prototype.hasOwnProperty.call(record, 'defaultEnvironmentId')) {
      resolved.source = 'v3'
      const environmentId = record.defaultEnvironmentId
      if (!isId(environmentId)) {
        resolved.error = 'invalid-environment-id'
      } else {
        resolved.environmentId = environmentId
        const environmentOwners = owners.get(environmentId) ?? []
        if (environmentOwners.length !== 1 || environmentOwners[0] !== id) {
          resolved.error = 'environment-shared'
        } else {
          const environment = Object.prototype.hasOwnProperty.call(environments, environmentId) ? environments[environmentId] : undefined
          if (!isObject(environment)) {
            resolved.error = 'environment-missing'
          } else if (!Array.isArray(environment.resources) || environment.resources.length === 0) {
            resolved.error = 'environment-invalid'
          } else {
            const validResources = environment.resources.every((resource) => isObject(resource) &&
              resource.kind === 'dir' && isAbsoluteDirectory(resource.path))
            if (!validResources) resolved.error = 'environment-invalid'
            else resolved.path = environment.resources[0].path
          }
        }
      }
    } else if (Object.prototype.hasOwnProperty.call(record, 'path')) {
      resolved.source = 'v2'
      if (!isAbsoluteDirectory(record.path)) resolved.error = 'invalid-path'
      else resolved.path = record.path
    } else {
      resolved.error = 'invalid-record'
    }
    workspaces[id] = resolved
  }

  // A folder shared by several resolved workspaces cannot carry one workspace's
  // AGENTS.md mirror without standing for the others too.
  const identities = new Map()
  const pathCounts = new Map()
  for (const id of order) {
    const path = workspaces[id].path
    if (path === '') continue
    const identity = directoryIdentity(path)
    if (identity === null) continue
    identities.set(id, identity)
    pathCounts.set(identity, (pathCounts.get(identity) ?? 0) + 1)
  }
  const sharedPaths = emptyTable()
  for (const id of order) {
    const workspace = workspaces[id]
    const identity = identities.get(id)
    if (workspace.path !== '' && identity !== undefined && pathCounts.get(identity) > 1) {
      workspace.sharedPath = true
      sharedPaths[workspace.path] = true
      sharedPaths[identity] = true
    }
    Object.freeze(workspace)
  }
  if (documentVersion === 0) {
    const hasV3 = order.some((id) => workspaces[id].source === 'v3')
    const hasV2 = order.some((id) => workspaces[id].source === 'v2')
    documentVersion = hasV3 ? 3 : (hasV2 ? 2 : 0)
  }

  return Object.freeze({
    valid: true,
    error: null,
    version: documentVersion,
    order: freezeList(order),
    workspaces: Object.freeze(workspaces),
    sharedPaths: Object.freeze(sharedPaths),
  })
}

/**
 * The workspace that accounts a session id. Membership is the record's
 * `sessionIds`, never a directory. Ambiguous membership fails closed.
 *
 * @param {unknown} table normalized table or raw DSH workspace table
 * @param {unknown} sessionId session identity
 * @returns {string | null}
 */
export function workspaceOfSession (table, sessionId) {
  if (!isObject(table) || !isId(sessionId)) return null
  let found = null
  for (const [id, workspace] of Object.entries(table)) {
    if (!isObject(workspace) || !Array.isArray(workspace.sessionIds) || !workspace.sessionIds.includes(sessionId)) continue
    if (found !== null) return null
    found = id
  }
  return found
}

/**
 * Read `<DSH home>/storages/workspace.json` through one small cached reader.
 * A malformed or missing file yields an empty snapshot; it never keeps the
 * previous valid paths alive. Resolved paths are never cached across a file
 * identity change.
 *
 * @param {{ home?: unknown }} options
 */
export function createWorkspaceHosts ({ home } = {}) {
  const available = isId(home)
  const file = available ? join(home, 'storages', 'workspace.json') : null
  let signature = null
  let snapshot = emptySnapshot(available ? 'not-loaded' : 'invalid-home')

  const load = () => {
    if (!available) return snapshot
    let stat
    try {
      stat = statSync(file)
    } catch (error) {
      signature = null
      snapshot = emptySnapshot(error !== null && error !== undefined && error.code === 'ENOENT' ? 'missing' : 'unreadable')
      return snapshot
    }
    const nextSignature = [stat.mtimeMs, stat.ctimeMs, stat.size, stat.ino].join(':')
    if (nextSignature === signature) return snapshot
    signature = nextSignature
    try {
      const doc = JSON.parse(readFileSync(file, 'utf8'))
      snapshot = normalizeWorkspaceHosts(doc)
    } catch (error) {
      snapshot = emptySnapshot(error instanceof SyntaxError ? 'invalid-json' : 'unreadable')
    }
    return snapshot
  }

  const table = () => load().workspaces

  const pathFor = (workspaceOrId) => {
    const record = isObject(workspaceOrId) ? workspaceOrId : null
    const id = typeof workspaceOrId === 'string'
      ? workspaceOrId
      : (record !== null && typeof record.id === 'string'
          ? record.id
          : (record !== null && typeof record.workspaceId === 'string' ? record.workspaceId : null))
    if (!isId(id)) return null
    const current = load().workspaces[id]
    if (current === undefined || current.path === '') return null
    if (record !== null && Object.prototype.hasOwnProperty.call(record, 'defaultEnvironmentId')) {
      if (current.source !== 'v3' || current.environmentId !== record.defaultEnvironmentId) return null
    }
    if (record !== null && current.source === 'v2' && Object.prototype.hasOwnProperty.call(record, 'path') &&
        typeof record.path === 'string' && record.path !== '' && record.path !== current.path) {
      return null
    }
    return current.path
  }

  return {
    file,
    snapshot: load,
    table,
    list () {
      const current = load()
      return current.order.map((id) => current.workspaces[id])
    },
    workspace (workspaceId) {
      if (!isId(workspaceId)) return null
      const current = load().workspaces[workspaceId]
      return current === undefined ? null : current
    },
    pathFor,
    /**
     * Resolve the main directory of a workspace object or id. Returns `''`
     * for callers that only need the path string, never a guessed path.
     */
    directoryOf (workspaceOrId) {
      const path = pathFor(workspaceOrId)
      return path === null ? '' : path
    },
    ownerOfSession (sessionId) {
      return workspaceOfSession(load().workspaces, sessionId)
    },
    isSharedPath (path) {
      if (typeof path !== 'string' || path === '') return false
      const current = load()
      if (current.sharedPaths[path] === true) return true
      const identity = directoryIdentity(path)
      return identity !== null && current.sharedPaths[identity] === true
    },
  }
}

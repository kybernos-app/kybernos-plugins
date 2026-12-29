// Workspace creations: files a chat explicitly presented as deliverables, attributed to the local
// workspace that uniquely owns the session today.
//
// Evidence rules:
//  - only a `deliverables/presented` session event, own (not inherited), names a creation;
//  - the path is compared as an exact absolute string (no prefix, basename or normalisation guess);
//  - a session belongs to the single local workspace whose registry record lists it; an unowned or
//    ambiguous session is omitted, and the workspace tag on a scanned artifact row is only a folder
//    tag, never attribution proof;
//  - metadata comes either from scanned artifact rows or from the optional `resolveArtifact` callback
//    (the latter is called only for proven event paths);
//  - journal reads are bounded per call and cached by session id and a reliable stat signature.
import { isAbsolute } from 'node:path'

export const MAX_SESSIONS = 40
export const MAX_SESSION_BYTES = 32 * 1024 * 1024
export const MAX_TOTAL_BYTES = 128 * 1024 * 1024
export const MAX_EVENTS_PER_SESSION = 50000
export const MAX_RESOLVE_CALLS = 500
export const MAX_CACHE_ENTRIES = 500

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const isId = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v)
const isAbsPath = (v) => typeof v === 'string' && v.length > 0 && v.length <= 4096 && !v.includes('\u0000') && isAbsolute(v)
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** A scanned or resolved artifact row, validated to exactly the metadata the contract emits. */
function validArtifact (v) {
  if (!isRecord(v)) return null
  if (!isAbsPath(v.path)) return null
  if (typeof v.name !== 'string' || v.name.length === 0 || v.name.length > 500 || /[\u0000-\u001f\u007f]/.test(v.name)) return null
  if (typeof v.size !== 'number' || !Number.isFinite(v.size) || v.size < 0) return null
  if (typeof v.mtimeMs !== 'number' || !Number.isFinite(v.mtimeMs)) return null
  return { path: v.path, name: v.name, size: v.size, mtimeMs: v.mtimeMs }
}

/** A reliable stat signature: size is mandatory (also bounds the read); other fields sharpen staleness. */
function statSignature (st) {
  if (!isRecord(st)) return null
  const size = st.sizeBytes ?? st.size
  if (!Number.isSafeInteger(size) || size < 0) return null
  const parts = ['size:' + size]
  if (typeof st.revision === 'string' && st.revision !== '') parts.push('revision:' + st.revision)
  if (typeof st.version === 'string' && st.version !== '') parts.push('version:' + st.version)
  if (typeof st.mtimeMs === 'number' && Number.isFinite(st.mtimeMs)) parts.push('mtimeMs:' + st.mtimeMs)
  if (typeof st.mtimeNs === 'number' && Number.isFinite(st.mtimeNs)) parts.push('mtimeNs:' + st.mtimeNs)
  if (typeof st.ctimeMs === 'number' && Number.isFinite(st.ctimeMs)) parts.push('ctimeMs:' + st.ctimeMs)
  if (typeof st.ino === 'number' && Number.isFinite(st.ino)) parts.push('ino:' + st.ino)
  return { sig: parts.join('|'), size, cacheable: parts.length > 1 }
}

/** Unique current session ownership from workspace records; ambiguous or malformed sessions are absent. */
function ownersOf (workspaces) {
  const owners = new Map()
  if (!Array.isArray(workspaces)) return owners
  for (const workspace of workspaces) {
    if (!isRecord(workspace) || !isId(workspace.id, 200) || !Array.isArray(workspace.sessionIds)) continue
    const local = new Set()
    for (const sid of workspace.sessionIds) {
      if (!isId(sid, 200) || local.has(sid)) continue
      local.add(sid)
      if (owners.has(sid)) owners.set(sid, null)
      else owners.set(sid, workspace.id)
    }
  }
  return owners
}

/** Index scanned artifact rows by exact path; conflicting folder tags poison the path. */
function artifactIndex (artifacts) {
  const byPath = new Map()
  if (!Array.isArray(artifacts)) return byPath
  for (const raw of artifacts) {
    if (!isRecord(raw)) continue
    const meta = validArtifact(raw)
    if (meta === null) continue
    let tag = null
    if (hasOwn(raw, 'workspaceId') && raw.workspaceId !== undefined && raw.workspaceId !== null) {
      if (!isId(raw.workspaceId, 200)) continue
      tag = raw.workspaceId
    }
    const seen = byPath.get(meta.path)
    if (seen === undefined) {
      byPath.set(meta.path, { meta, tag, conflict: false })
      continue
    }
    if (tag !== null && seen.tag !== null && tag !== seen.tag) seen.conflict = true
    else if (seen.tag === null && tag !== null) seen.tag = tag
  }
  return byPath
}

/** Paths presented by the session's OWN deliverables/presented events, never inherited ones or other event types. */
function pathsFromEvents (events, inheritedCount) {
  const paths = new Set()
  const from = Number.isInteger(inheritedCount) && inheritedCount > 0 ? inheritedCount : 0
  const end = Math.min(events.length, MAX_EVENTS_PER_SESSION)
  for (let i = from; i < end; i++) {
    const ev = events[i]
    if (!isRecord(ev) || ev.type !== 'deliverables/presented') continue
    const data = ev.data
    if (!isRecord(data) || !Array.isArray(data.files)) continue
    for (const file of data.files) {
      if (!isRecord(file)) continue
      if (isAbsPath(file.path)) paths.add(file.path)
    }
  }
  return paths
}

export function createWorkspaceCreations ({ persistence } = {}) {
  const cache = new Map()

  const cacheGet = (sid, sig) => {
    const hit = cache.get(sid)
    if (hit === undefined || hit.sig !== sig) return undefined
    cache.delete(sid)
    cache.set(sid, hit)
    return hit
  }
  const cacheSet = (sid, sig, paths, partial) => {
    cache.delete(sid)
    cache.set(sid, { sig, paths: paths.slice(), partial: partial === true })
    while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value)
  }

  return async function workspaceCreations ({ workspaces, artifacts, resolveArtifact } = {}) {
    let partial = (!Array.isArray(workspaces) && workspaces !== undefined && workspaces !== null) ||
      (!Array.isArray(artifacts) && artifacts !== undefined && artifacts !== null)
    const owners = ownersOf(workspaces)
    // Visit the most recent session of each workspace before its next one.
    const groups = new Map()
    for (const [sid, wid] of owners) {
      if (wid === null) continue
      if (!groups.has(wid)) groups.set(wid, [])
      groups.get(wid).push(sid)
    }
    const sessions = []
    for (let n = 0; groups.size && sessions.length <= MAX_SESSIONS; n++) {
      for (const [wid, ids] of groups) {
        if (n >= ids.length) groups.delete(wid)
        else sessions.push([ids[n], wid])
        if (sessions.length > MAX_SESSIONS) break
      }
    }
    const index = artifactIndex(artifacts)
    const hasResolver = typeof resolveArtifact === 'function'
    if (sessions.length === 0) return { rows: [], partial }
    if (index.size === 0 && !hasResolver) {
      return { rows: [], partial: partial || (!Array.isArray(artifacts)) }
    }

    const toRead = sessions.slice(0, MAX_SESSIONS)
    if (sessions.length > toRead.length) partial = true
    const usable = typeof persistence === 'object' && persistence !== null &&
      typeof persistence.stat === 'function' && typeof persistence.open === 'function'
    if (!usable) return { rows: [], partial: true }

    let totalBytes = 0
    const candidates = new Map() // exact path -> Map(sessionId -> workspaceId)
    for (const [sid, workspaceId] of toRead) {
      let st
      try { st = await persistence.stat(sid) } catch (e) { st = null }
      const before = statSignature(st)
      if (before === null) { partial = true; continue }
      const hit = before.cacheable ? cacheGet(sid, before.sig) : undefined
      let paths = null
      if (hit !== undefined) {
        if (hit.partial === true) partial = true
        paths = new Set(hit.paths)
      } else {
        if (before.size > MAX_SESSION_BYTES || totalBytes + before.size > MAX_TOTAL_BYTES) { partial = true; continue }
        totalBytes += before.size
        if (before.size === 0) {
          cacheSet(sid, before.sig, [], false)
          continue
        }
        let handle = null
        let events = null
        let header = null
        let inherited = 0
        let readOk = false
        try {
          handle = await persistence.open(sid, 'read')
          if (handle === null || typeof handle !== 'object' || typeof handle.read !== 'function') throw new Error('bad handle')
          header = handle.header
          inherited = Number.isInteger(handle.inheritedEventCount) && handle.inheritedEventCount > 0 ? handle.inheritedEventCount : 0
          const read = await handle.read()
          if (!isRecord(read) || !Array.isArray(read.events)) throw new Error('bad read')
          events = read.events
          readOk = true
        } catch (e) {
          readOk = false
        } finally {
          try { if (handle !== null && typeof handle.close === 'function') await handle.close() } catch (e) { /* already closed */ }
        }
        if (!readOk) { partial = true; continue }
        let st2
        try { st2 = await persistence.stat(sid) } catch (e) { st2 = null }
        const after = statSignature(st2)
        if (after === null || after.sig !== before.sig) { partial = true; continue }
        let truncated = false
        if (events.length > MAX_EVENTS_PER_SESSION) { truncated = true; partial = true }
        const isSubagent = isRecord(header) && ((typeof header.delegationDepth === 'number' && header.delegationDepth > 0) || header.origin === 'subagent')
        paths = isSubagent ? new Set() : pathsFromEvents(events, inherited)
        if (before.cacheable) cacheSet(sid, before.sig, [...paths], truncated)
      }
      for (const path of paths) {
        let sessionsForPath = candidates.get(path)
        if (sessionsForPath === undefined) { sessionsForPath = new Map(); candidates.set(path, sessionsForPath) }
        sessionsForPath.set(sid, workspaceId)
      }
    }

    let resolverCalls = 0
    const resolved = new Map()
    const resolveOnce = async (path, workspaceId) => {
      const key = workspaceId + '\u0000' + path
      if (resolved.has(key)) return resolved.get(key)
      if (resolverCalls >= MAX_RESOLVE_CALLS) {
        partial = true
        resolved.set(key, null)
        return null
      }
      resolverCalls += 1
      let result = null
      try {
        const raw = await resolveArtifact(path, workspaceId)
        if (raw !== null && raw !== undefined) {
          const meta = validArtifact(raw)
          if (meta === null || meta.path !== path) partial = true
          else result = meta
        }
      } catch (e) { partial = true }
      resolved.set(key, result)
      return result
    }

    const rows = []
    for (const [path, claims] of candidates) {
      const workspacesForPath = new Set([...claims.values()])
      if (workspacesForPath.size !== 1) continue // duplicate path across workspaces
      const workspaceId = [...workspacesForPath][0]
      const artifact = index.get(path)
      if (artifact !== undefined) {
        if (artifact.conflict === true) continue // conflicting folder tags on the scanned path
        if (artifact.tag !== null && artifact.tag !== workspaceId) continue // tag is not proof; a contradicting tag is refused
      }
      let meta = artifact !== undefined ? artifact.meta : null
      if (meta === null && hasResolver) meta = await resolveOnce(path, workspaceId)
      if (meta === null) continue
      for (const [sessionId, owner] of claims) {
        if (owner !== workspaceId) continue
        rows.push({
          workspaceId,
          sessionId,
          path: meta.path,
          name: meta.name,
          size: meta.size,
          mtimeMs: meta.mtimeMs,
        })
      }
    }
    rows.sort((a, b) => cmp(a.workspaceId, b.workspaceId) || cmp(a.path, b.path) || cmp(a.sessionId, b.sessionId))
    return { rows, partial }
  }
}

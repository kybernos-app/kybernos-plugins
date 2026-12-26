// Studio projects for the active Kybernos workspace. The browser cannot choose a
// workspace or a filesystem path: both come from the trusted host.
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { id as validId, validateProject } from './core/model.mjs'
import { createProject } from './core/timeline.mjs'
import { createMediaLibrary, MEDIA_MAX_FILE, MEDIA_QUOTA } from './media.mjs'
import { dshHome } from './session-guard.mjs'
import { openStudio } from './store.mjs'

const fail = (code) => { throw Object.assign(new Error(code), { code }) }
const SCOPE = /^(?:local|ws-[A-Za-z0-9_-]{1,60})$/
const WORKSPACE = /^[A-Za-z0-9_-]{1,60}$/
const PROJECT = /^st_[0-9a-f]{32}$/
const MAX_INFLIGHT_UPLOADS = 2
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype
const scopeStamp = (scope) => 'sc_' + createHash('sha256')
  .update('kybernos-studio/scope/v1\0' + scope)
  .digest('hex').slice(0, 32)

function exact (value, names) {
  if (!plain(value) || Object.keys(value).length !== names.length || !names.every(key => Object.hasOwn(value, key))) {
    fail('invalid_request')
  }
}

/** The active account workspace, or the local personal scope when the account bundle is absent/signed out. */
export function activeScope (target = globalThis) {
  let seam
  try { seam = target[Symbol.for('kybernos.cloud')] } catch { fail('workspace_unavailable') }
  if (seam === undefined || seam === null) return 'local'
  if (seam.version !== 1 || typeof seam.workspace !== 'function') fail('workspace_unavailable')
  let workspace
  try { workspace = seam.workspace() } catch { fail('workspace_unavailable') }
  if (workspace === null) return 'local'
  if (typeof workspace !== 'string' || !WORKSPACE.test(workspace)) fail('workspace_unavailable')
  return 'ws-' + workspace
}

function shape (project, rev, updatedAt) {
  validateProject(project)
  const duration = project.clips.reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0)
  return { id: project.id, title: project.title, fps: { num: project.fps.num, den: project.fps.den }, rev, clips: project.clips.length, duration, updatedAt }
}

export function createStudioHost ({ home = dshHome(), scopeOf = activeScope, now = Date.now, mediaQuota = MEDIA_QUOTA } = {}) {
  const root = join(home, 'kybernos', 'studio')
  const opened = new Map()
  const libraries = new Map()
  const pendingTemps = new Set()
  let closed = false

  function currentScope () {
    if (closed) fail('storage_unavailable')
    const scope = scopeOf()
    if (typeof scope !== 'string' || !SCOPE.test(scope)) fail('workspace_unavailable')
    return { scope, stamp: scopeStamp(scope) }
  }

  function storeForScope (scope) {
    if (closed) fail('storage_unavailable')
    const cached = opened.get(scope)
    if (cached !== undefined) return cached
    // Distinct workspace IDs must also stay distinct on case-insensitive disks.
    const dir = join(root, scopeStamp(scope))
    try { mkdirSync(dir, { recursive: true, mode: 0o700 }) } catch { fail('storage_unavailable') }
    let store
    try { store = openStudio(join(dir, 'projects.db'), { now }) } catch (error) {
      if (error?.code === 'sqlite_unavailable' || error?.code === 'unsupported_store' || error?.code === 'not_studio') throw error
      fail('storage_unavailable')
    }
    opened.set(scope, store)
    return store
  }

  function libraryForScope (scope) {
    const cached = libraries.get(scope)
    if (cached !== undefined) return cached
    // The scope directory already exists when storeForScope opened projects.db.
    let library
    try { library = createMediaLibrary({ dir: join(root, scopeStamp(scope), 'media'), quota: mediaQuota, now }) } catch (error) {
      if (error?.code === 'invalid_name') fail('storage_unavailable')
      if (error?.code === 'storage_unavailable') throw error
      fail('storage_unavailable')
    }
    libraries.set(scope, library)
    return library
  }

  function summaryAt (store, key, rev) {
    const row = store.read(key, rev)
    return shape(row.project, row.rev, store.updatedAt(key, row.rev))
  }

  const exists = (store, key) => {
    try { store.read(key); return true } catch (error) { if (error?.code === 'missing_revision') return false; throw error }
  }

  function boundScope (expected) {
    const current = currentScope()
    if (expected !== undefined && expected !== current.stamp) fail('workspace_changed')
    return current
  }

  function create (input, expectedScope) {
    exact(input, ['action', 'title', 'fps', 'requestId'])
    if (input.action !== 'create') fail('invalid_request')
    validId(input.requestId)
    const checked = createProject({ id: 'st_validation', title: input.title, fps: input.fps, assets: [] })
    const current = boundScope(expectedScope)
    const key = 'st_' + createHash('sha256').update(current.scope + '\0' + input.requestId).digest('hex').slice(0, 32)
    const store = storeForScope(current.scope)
    const replay = () => {
      const original = store.read(key, 0).project
      if (original.title !== checked.title || original.fps.num !== checked.fps.num || original.fps.den !== checked.fps.den) fail('request_conflict')
      return summaryAt(store, key, 0)
    }
    if (exists(store, key)) return replay()
    try { store.create({ id: key, title: checked.title, fps: checked.fps, assets: [] }) } catch (error) {
      if (error?.code === 'project_exists') return replay()
      throw error
    }
    return summaryAt(store, key, 0)
  }

  function rename (input, expectedScope) {
    exact(input, ['action', 'id', 'title', 'base', 'requestId'])
    if (input.action !== 'rename') fail('invalid_request')
    const key = validId(input.id)
    if (!Number.isSafeInteger(input.base) || input.base < 0) fail('invalid_revision')
    validId(input.requestId)
    createProject({ id: 'st_validation', title: input.title, assets: [] })
    const store = storeForScope(boundScope(expectedScope).scope)
    let row
    try {
      row = store.commit(key, {
        requestId: input.requestId,
        base: input.base,
        action: 'edit',
        commands: [{ type: 'project.rename', id: key, title: input.title }]
      })
    } catch (error) {
      if (error?.code === 'missing_revision') fail(exists(store, key) ? 'stale_revision' : 'project_not_found')
      throw error
    }
    return summaryAt(store, key, row.rev)
  }

  function list () {
    const current = currentScope()
    const projects = storeForScope(current.scope).list().map(row => shape(row.project, row.rev, row.updatedAt))
    return { scope: current.stamp, projects }
  }

  function scope () {
    return currentScope().stamp
  }

  function checkProjectId (projectId) {
    if (typeof projectId !== 'string' || !PROJECT.test(projectId)) fail('invalid_id')
    return projectId
  }

  function editorState (store, key, row) {
    const history = store.history(key)
    return {
      project: row.project, rev: row.rev,
      canUndo: history.canUndo, canRedo: history.canRedo,
      updatedAt: store.updatedAt(key, row.rev)
    }
  }

  function editorContext (projectId, expectedScope) {
    const current = currentScope()
    if (expectedScope !== current.stamp) fail('workspace_changed')
    const key = checkProjectId(projectId)
    const store = storeForScope(current.scope)
    try { store.read(key) } catch (error) {
      if (error?.code === 'missing_revision') fail('project_not_found')
      throw error
    }
    return { current, key, store }
  }

  /** Validate editor assets against media actually imported into this project. */
  function validateProjectMedia (project, library, projectId) {
    const media = new Map(library.list(projectId).map(item => [item.id, item]))
    for (const asset of project.assets) {
      if (asset.id.startsWith('sound_')) {
        if (asset.kind !== 'audio') fail('invalid_asset')
        const source = media.get(asset.id.slice('sound_'.length))
        if (!source) fail('missing_media')
        if (source.kind !== 'video') fail('invalid_asset')
      } else {
        const source = media.get(asset.id)
        if (!source) fail('missing_media')
        if (source.kind !== asset.kind) fail('invalid_asset')
      }
    }
    if (project.meta?.favorites) {
      for (const mediaId of project.meta.favorites) if (!media.has(mediaId)) fail('missing_media')
    }
  }

  /** Read one project at its current revision for the trusted editor only. */
  function editor (projectId, expectedScope) {
    const { key, store } = editorContext(projectId, expectedScope)
    let row
    try { row = store.read(key) } catch (error) {
      if (error?.code === 'missing_revision') fail('project_not_found')
      throw error
    }
    return editorState(store, key, row)
  }

  /** Apply one idempotent edit, undo/redo, or a read-only preview with media checks. */
  function edit (projectId, expectedScope, request) {
    const { current, key, store } = editorContext(projectId, expectedScope)
    if (!plain(request)) fail('invalid_request')
    if (!['edit', 'undo', 'redo', 'preview'].includes(request.action)) fail('invalid_action')
    if (request.action === 'preview') {
      exact(request, ['action', 'base', 'requestId', 'commands'])
      validId(request.requestId)
      if (!Number.isSafeInteger(request.base) || request.base < 0) fail('invalid_revision')
      let preview
      try { preview = store.preview(key, request.base, request.commands) } catch (error) {
        if (error?.code === 'missing_revision') fail('project_not_found')
        throw error
      }
      validateProjectMedia(preview.project, libraryForScope(current.scope), key)
      return editorState(store, key, { rev: preview.base, project: preview.project })
    }
    const library = libraryForScope(current.scope)
    let saved
    try {
      saved = store.commit(key, request, project => validateProjectMedia(project, library, key))
    } catch (error) {
      if (error?.code === 'missing_revision') {
        if (!exists(store, key)) fail('project_not_found')
        fail('stale_revision')
      }
      throw error
    }
    return editorState(store, key, saved)
  }

  /** Bind a media operation to the active workspace and an existing project. */
  function mediaContext (projectId, expectedScope) {
    const current = boundScope(expectedScope)
    const project = checkProjectId(projectId)
    const store = storeForScope(current.scope)
    if (!exists(store, project)) fail('project_not_found')
    return { current, project, library: libraryForScope(current.scope) }
  }

  function listMedia (projectId, expectedScope) {
    const context = mediaContext(projectId, expectedScope)
    return context.library.list(context.project)
  }

  function openMedia (projectId, itemId, expectedScope) {
    const context = mediaContext(projectId, expectedScope)
    return context.library.open(context.project, itemId)
  }

  /** Bring a media of another project of the same workspace into this one. */
  function shareMedia (projectId, expectedScope, fromId, itemId) {
    const to = mediaContext(projectId, expectedScope)
    const from = mediaContext(fromId, expectedScope)
    return to.library.share(from.project, itemId, to.project)
  }

  function reserveMediaUpload (projectId, expectedScope, declaredSize) {
    const context = mediaContext(projectId, expectedScope)
    if (pendingTemps.size >= MAX_INFLIGHT_UPLOADS) fail('too_many_uploads')
    if (declaredSize !== undefined && declaredSize !== null) {
      if (!Number.isSafeInteger(declaredSize) || declaredSize < 0) fail('invalid_length')
      if (declaredSize > MEDIA_MAX_FILE) fail('media_too_large')
    }
    const tempPath = context.library.createTempPath()
    pendingTemps.add(tempPath)
    return tempPath
  }

  function commitMediaUpload (projectId, expectedScope, upload) {
    if (closed) fail('storage_unavailable')
    const context = mediaContext(projectId, expectedScope)
    const result = context.library.commit(context.project, upload)
    if (typeof upload?.tempPath === 'string') pendingTemps.delete(upload.tempPath)
    return result
  }

  function discardMediaUpload (tempPath) {
    if (typeof tempPath !== 'string' || !pendingTemps.has(tempPath)) return
    pendingTemps.delete(tempPath)
    for (const library of libraries.values()) library.discardTemp(tempPath)
  }

  function close () {
    if (closed) return
    closed = true
    for (const tempPath of pendingTemps) {
      for (const library of libraries.values()) library.discardTemp(tempPath)
      try { rmSync(tempPath, { force: true }) } catch { /* already gone */ }
    }
    pendingTemps.clear()
    libraries.clear()
    for (const store of opened.values()) {
      try { store.close() } catch { /* already closed or failed to close */ }
    }
    opened.clear()
  }

  return {
    list, scope, create, rename, close,
    editor, edit,
    listMedia, openMedia, shareMedia, reserveMediaUpload, commitMediaUpload, discardMediaUpload
  }
}

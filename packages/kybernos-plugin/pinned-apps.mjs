// Sidebar pinned apps: persistent store, URL validation, HTTP route handler, and Kaby agent tools.
// Stored at ~/.dsh/kybernos/pinned-apps.json (or any caller-supplied path for tests).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'

export const PINNED_APPS_MAX = 50
export const PINNED_SOURCES = Object.freeze(['creation', 'cloud', 'external', 'builtin'])
export const PINNED_BY = Object.freeze(['user', 'kaby', 'theme', 'system'])

// Apps that ship with Kybernos and are pinned by default. The page of each is served by the plugin itself (`/kybernos/apps/<id>`, from
// apps/<id>/index.html), so it travels with the package and works on a fresh install. They are offered ONCE: the store remembers the ids it
// has offered (`seeded`), so an app the person unpinned stays unpinned, and a new built-in app added by a later version is offered on its own.
// To get one back, pin its address again (« Add app » → External URL, or Kaby's pin_sidebar_app).
export const BUILTIN_APPS = Object.freeze([
  Object.freeze({ id: 'crm', title: 'CRM', source: 'builtin', url: '/kybernos/apps/crm', icon: 'globe', pinnedBy: 'system' })
])
import { agentHasTool } from './tool-profiles.mjs'

export const PINNED_APPS_CHUNK_NAME = 'kybernos:sidebar-apps'
export const PINNED_APPS_CHUNK_ORDER = 141
export const PINNED_APPS_PROMPT = [
  'Sidebar apps (Kybernos): when you create an app in Creations or publish one on the Cloud Computer that the person will reuse, you can pin it to their sidebar with pin_sidebar_app (title, url, source, icon?).',
  'Use unpin_sidebar_app (id) to remove a pinned app when asked, and list_sidebar_apps to see what is currently pinned.',
  'Only http://, https://, or safe relative /... URLs are accepted.',
  'The CRM app ships with Kybernos and is pinned by default. If the person unpinned it and asks for it back, pin_sidebar_app with title "CRM", url "/kybernos/apps/crm" and source "builtin".'
].join('\n')

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/
const CTRL_RE = /[\u0000-\u001f\u007f]/
const MAX_URL_LEN = 2048
const MAX_TITLE_LEN = 80
const MAX_ICON_LEN = 32
// The tint of a pinned app's icon, chosen in the « Icon and color » picker: a #rrggbb colour, nothing else.
const COLOR_RE = /^#[0-9a-fA-F]{6}$/

/** A clean icon (a name or an emoji, short, no control character) or '' when there is none. */
function cleanIconOf (raw) {
  if (typeof raw !== 'string') return ''
  const t = raw.trim()
  return t !== '' && t.length <= MAX_ICON_LEN && !CTRL_RE.test(t) ? t : ''
}
/** A #rrggbb colour in lower case, or '' when there is none. */
function cleanColorOf (raw) {
  return typeof raw === 'string' && COLOR_RE.test(raw.trim()) ? raw.trim().toLowerCase() : ''
}

/**
 * Strictly validates and normalizes an app URL.
 * Allows http://, https://, or safe relative /... paths (never //, javascript:, data:, etc.).
 */
export function sanitizeAppUrl (raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'invalid_url' }
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed.length > MAX_URL_LEN || CTRL_RE.test(trimmed)) {
    return { ok: false, error: 'invalid_url' }
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
      return { ok: false, error: 'invalid_url' }
    }
    return { ok: true, url: trimmed }
  }
  let parsed = null
  try {
    parsed = new URL(trimmed)
  } catch (e) {
    return { ok: false, error: 'invalid_url' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'invalid_url' }
  }
  return { ok: true, url: parsed.href }
}

const makeId = (title) => {
  const slug = String(title || 'app')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'app'
  return slug + '-' + randomBytes(4).toString('hex')
}

/**
 * Validates a pinned app payload and returns { ok: true, app } or { ok: false, error }.
 */
export function validatePinnedApp (input, opts = {}) {
  if (input === null || typeof input !== 'object') {
    return { ok: false, error: 'invalid_payload' }
  }
  const title = typeof input.title === 'string' ? input.title.trim().replace(/\s+/g, ' ') : ''
  if (title === '' || title.length > MAX_TITLE_LEN) {
    return { ok: false, error: 'invalid_title' }
  }
  const urlRes = sanitizeAppUrl(input.url)
  if (urlRes.ok !== true) return urlRes

  const rawSource = typeof input.source === 'string' ? input.source.trim().toLowerCase() : 'external'
  const source = PINNED_SOURCES.includes(rawSource) ? rawSource : null
  if (source === null) return { ok: false, error: 'invalid_source' }
  // A built-in app is one the plugin serves itself: nothing else may carry that label.
  if (source === 'builtin' && !urlRes.url.startsWith('/kybernos/apps/')) return { ok: false, error: 'invalid_source' }

  const defaultPinnedBy = typeof opts.defaultPinnedBy === 'string' && PINNED_BY.includes(opts.defaultPinnedBy)
    ? opts.defaultPinnedBy
    : 'user'
  const rawPinnedBy = typeof input.pinnedBy === 'string' ? input.pinnedBy.trim().toLowerCase() : defaultPinnedBy
  const pinnedBy = PINNED_BY.includes(rawPinnedBy) ? rawPinnedBy : defaultPinnedBy

  const icon = cleanIconOf(input.icon)
  const color = cleanColorOf(input.color)

  let id = ''
  if (typeof input.id === 'string' && ID_RE.test(input.id.trim())) {
    id = input.id.trim()
  } else {
    id = makeId(title)
  }

  const app = { id, title, source, url: urlRes.url, pinnedBy }
  if (icon !== '') app.icon = icon
  if (color !== '') app.color = color
  if (typeof input.pinnedAt === 'string' && input.pinnedAt.trim() !== '') {
    app.pinnedAt = input.pinnedAt.trim()
  } else {
    app.pinnedAt = new Date().toISOString()
  }
  return { ok: true, app }
}

/**
 * Reads the store and says what it found: `missing` (no file yet: safe to create it), `ok`, or `unreadable` (a file that is there but cannot be
 * read or parsed: nothing automatic may overwrite it). `seeded` is the list of built-in app ids already offered to this person.
 */
function readStore (filePath) {
  if (typeof filePath !== 'string' || filePath === '') return { state: 'unreadable', apps: [], seeded: [] }
  let raw = ''
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch (e) {
    return { state: e && e.code === 'ENOENT' ? 'missing' : 'unreadable', apps: [], seeded: [] }
  }
  try {
    const parsed = JSON.parse(raw)
    const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.apps) ? parsed.apps : [])
    const valid = []
    for (const item of list) {
      const res = validatePinnedApp(item)
      if (res.ok === true) valid.push(res.app)
      if (valid.length >= PINNED_APPS_MAX) break
    }
    const seeded = parsed && !Array.isArray(parsed) && Array.isArray(parsed.seeded)
      ? parsed.seeded.filter((id) => typeof id === 'string' && ID_RE.test(id)).slice(0, 64)
      : []
    return { state: 'ok', apps: valid, seeded }
  } catch (e) {
    return { state: 'unreadable', apps: [], seeded: [] }
  }
}

/**
 * Reads pinned apps from disk. Always returns a validated array (never throws).
 */
export function readPinnedApps (filePath) {
  return readStore(filePath).apps
}

/**
 * Writes pinned apps atomically to disk. The list of built-in apps already offered (`seeded`) is kept as it is unless the caller passes one.
 */
export function writePinnedApps (filePath, apps, seeded) {
  const dir = dirname(filePath)
  mkdirSync(dir, { recursive: true })
  const keep = Array.isArray(seeded) ? seeded : readStore(filePath).seeded
  const body = { version: 1, apps: Array.isArray(apps) ? apps : [] }
  if (keep.length > 0) body.seeded = keep
  const payload = JSON.stringify(body, null, 2) + '\n'
  const tmp = filePath + '.tmp-' + process.pid + '-' + randomBytes(4).toString('hex')
  writeFileSync(tmp, payload, 'utf8')
  renameSync(tmp, filePath)
}

/**
 * Pins or updates an app in the store. Deduplicates by id or url.
 */
export function addPinnedApp (filePath, input, opts = {}) {
  const res = validatePinnedApp(input, opts)
  if (res.ok !== true) return res
  const apps = readPinnedApps(filePath)
  const existingIdx = apps.findIndex((a) => a.id === res.app.id || a.url === res.app.url)
  if (existingIdx >= 0) {
    const keptId = typeof input.id === 'string' && ID_RE.test(input.id.trim()) ? input.id.trim() : apps[existingIdx].id
    const updated = { ...res.app, id: keptId }
    apps[existingIdx] = updated
    writePinnedApps(filePath, apps)
    return { ok: true, app: updated, apps }
  }
  if (apps.length >= PINNED_APPS_MAX) {
    return { ok: false, error: 'limit_reached' }
  }
  apps.push(res.app)
  writePinnedApps(filePath, apps)
  return { ok: true, app: res.app, apps }
}

/**
 * Pins the built-in apps this person has not been offered yet (today: the CRM), once each. Safe to call as often as you like (on start and on
 * every read of the list): an id already offered is never offered again, an app the person pinned by hand is not duplicated, and a file that is
 * there but cannot be read is left alone (never overwritten by an automatic step). Never throws.
 * Returns { ok, added: [ids] }.
 */
export function ensureBuiltinApps (filePath) {
  try {
    const store = readStore(filePath)
    if (store.state === 'unreadable') return { ok: false, added: [] }
    const apps = store.apps.slice()
    const seeded = store.seeded.slice()
    const added = []
    for (const builtin of BUILTIN_APPS) {
      if (seeded.includes(builtin.id)) continue
      if (apps.some((a) => a.id === builtin.id || a.url === builtin.url)) {
        seeded.push(builtin.id)
        continue
      }
      if (apps.length >= PINNED_APPS_MAX) continue
      const res = validatePinnedApp({ ...builtin })
      if (res.ok !== true) continue
      apps.push(res.app)
      seeded.push(builtin.id)
      added.push(builtin.id)
    }
    if (added.length > 0 || seeded.length !== store.seeded.length) writePinnedApps(filePath, apps, seeded)
    return { ok: true, added }
  } catch (e) {
    return { ok: false, added: [] }
  }
}

/**
 * Unpins an app by id.
 */
export function removePinnedApp (filePath, id) {
  if (typeof id !== 'string' || !ID_RE.test(id.trim())) {
    return { ok: false, error: 'invalid_id' }
  }
  const cleanId = id.trim()
  const apps = readPinnedApps(filePath)
  const idx = apps.findIndex((a) => a.id === cleanId)
  if (idx < 0) return { ok: false, error: 'not_found' }
  const [removed] = apps.splice(idx, 1)
  writePinnedApps(filePath, apps)
  return { ok: true, removed, apps }
}

/**
 * Renames a pinned app, changes its link, its icon or its colour, in place: the id, who pinned it and when stay as they were (a POST with the same id
 * would rebuild the entry and lose them). An app that ships with Kybernos (`builtin`) and is pointed at another address becomes an `external`
 * one: nothing else may carry the `builtin` label. Two apps never share an address. An `icon` or `color` of '' takes it away (« Reset icon and
 * color »); an icon or colour that is not valid is refused, never stored half-way.
 */
export function updatePinnedApp (filePath, id, patch) {
  if (typeof id !== 'string' || !ID_RE.test(id.trim())) return { ok: false, error: 'invalid_id' }
  if (patch === null || typeof patch !== 'object') return { ok: false, error: 'invalid_payload' }
  const apps = readPinnedApps(filePath)
  const idx = apps.findIndex((a) => a.id === id.trim())
  if (idx < 0) return { ok: false, error: 'not_found' }
  const current = apps[idx]
  let title = current.title
  if (patch.title !== undefined) {
    title = typeof patch.title === 'string' ? patch.title.trim().replace(/\s+/g, ' ') : ''
    if (title === '' || title.length > MAX_TITLE_LEN) return { ok: false, error: 'invalid_title' }
  }
  let url = current.url
  if (patch.url !== undefined) {
    const urlRes = sanitizeAppUrl(patch.url)
    if (urlRes.ok !== true) return urlRes
    url = urlRes.url
  }
  if (apps.some((a, i) => i !== idx && a.url === url)) return { ok: false, error: 'duplicate_url' }
  const source = current.source === 'builtin' && !url.startsWith('/kybernos/apps/') ? 'external' : current.source
  const updated = { ...current, title, url, source }
  if (patch.icon !== undefined) {
    const icon = cleanIconOf(patch.icon)
    if (icon === '' && typeof patch.icon === 'string' && patch.icon.trim() !== '') return { ok: false, error: 'invalid_icon' }
    if (icon === '') delete updated.icon
    else updated.icon = icon
  }
  if (patch.color !== undefined) {
    const color = cleanColorOf(patch.color)
    if (color === '' && typeof patch.color === 'string' && patch.color.trim() !== '') return { ok: false, error: 'invalid_color' }
    if (color === '') delete updated.color
    else updated.color = color
  }
  apps[idx] = updated
  writePinnedApps(filePath, apps)
  return { ok: true, app: updated, apps }
}

/**
 * Pure HTTP handler for:
 *   GET    /kybernos/pinned-apps
 *   POST   /kybernos/pinned-apps
 *   PATCH  /kybernos/pinned-apps/:id   { title?, url?, icon?, color? }
 *   DELETE /kybernos/pinned-apps/:id
 */
export function handlePinnedAppsRequest (filePath, method, pathname, body) {
  const m = String(method || 'GET').toUpperCase()
  const path = String(pathname || '')

  if (path === '/kybernos/pinned-apps' || path === '/kybernos/pinned-apps/') {
    if (m === 'GET') {
      ensureBuiltinApps(filePath)
      return { status: 200, body: { ok: true, apps: readPinnedApps(filePath) } }
    }
    if (m === 'POST') {
      const res = addPinnedApp(filePath, body, { defaultPinnedBy: 'user' })
      if (res.ok !== true) return { status: 400, body: res }
      return { status: 200, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  if (path.startsWith('/kybernos/pinned-apps/')) {
    let rawId = ''
    try { rawId = decodeURIComponent(path.slice('/kybernos/pinned-apps/'.length).replace(/\/+$/, '')) } catch (e) { return { status: 400, body: { ok: false, error: 'invalid_id' } } }
    if (m === 'PATCH') {
      const res = updatePinnedApp(filePath, rawId, body)
      if (res.ok !== true) return { status: res.error === 'not_found' ? 404 : 400, body: res }
      return { status: 200, body: res }
    }
    if (m === 'DELETE') {
      const res = removePinnedApp(filePath, rawId)
      if (res.ok !== true) {
        return { status: res.error === 'not_found' ? 404 : 400, body: res }
      }
      return { status: 200, body: res }
    }
    return { status: 405, body: { ok: false, error: 'method_not_allowed' } }
  }

  return { status: 404, body: { ok: false, error: 'not_found' } }
}

const TEXT = (text) => [{ type: 'text', text }]

/**
 * Kaby agent tool definitions for pinning, unpinning, and listing sidebar apps.
 */
export function pinnedAppsToolDefinitions (filePath) {
  return [
    {
      name: 'pin_sidebar_app',
      description: 'Pin an app (a Creation, a Cloud Computer app, or an external http/https URL) to the user\'s Kybernos sidebar.',
      parameters: {
        type: 'object',
        required: ['title', 'url'],
        properties: {
          title: { type: 'string', description: 'Short display name for the sidebar item (max 80 chars).' },
          url: { type: 'string', description: 'App URL (http://, https://, or safe relative /... path).' },
          source: { type: 'string', enum: ['creation', 'cloud', 'external', 'builtin'], description: 'Origin of the app (builtin: an app the plugin ships, at /kybernos/apps/...).' },
          icon: { type: 'string', description: 'Optional short icon name or emoji.' }
        }
      },
      execute: async (args) => {
        const res = addPinnedApp(filePath, {
          title: args && args.title,
          url: args && args.url,
          source: (args && args.source) || 'external',
          icon: args && args.icon,
          pinnedBy: 'kaby'
        }, { defaultPinnedBy: 'kaby' })
        if (res.ok !== true) {
          return { ok: false, error: res.error, text: 'Could not pin sidebar app: ' + res.error }
        }
        return { ok: true, app: res.app, text: 'Pinned “' + res.app.title + '” to the sidebar (id: ' + res.app.id + ').' }
      },
      output: {
        render: (args, value) => TEXT(value && typeof value.text === 'string' ? value.text : 'Done.')
      }
    },
    {
      name: 'unpin_sidebar_app',
      description: 'Remove a pinned app from the user\'s Kybernos sidebar by its id.',
      parameters: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', description: 'The id of the pinned app to remove.' }
        }
      },
      execute: async (args) => {
        const res = removePinnedApp(filePath, args && args.id)
        if (res.ok !== true) {
          return { ok: false, error: res.error, text: 'Could not unpin sidebar app: ' + res.error }
        }
        return { ok: true, removed: res.removed, text: 'Unpinned “' + res.removed.title + '” from the sidebar.' }
      },
      output: {
        render: (args, value) => TEXT(value && typeof value.text === 'string' ? value.text : 'Done.')
      }
    },
    {
      name: 'list_sidebar_apps',
      description: 'List all apps currently pinned in the user\'s Kybernos sidebar.',
      parameters: { type: 'object', properties: {} },
      execute: async () => {
        const apps = readPinnedApps(filePath)
        if (apps.length === 0) {
          return { ok: true, apps: [], text: 'No apps are currently pinned in the sidebar.' }
        }
        const summary = apps.map((a) => '• ' + a.title + ' (' + a.source + ', id: ' + a.id + ') — ' + a.url).join('\n')
        return { ok: true, apps, text: 'Pinned sidebar apps (' + apps.length + '):\n' + summary }
      },
      output: {
        render: (args, value) => TEXT(value && typeof value.text === 'string' ? value.text : 'Done.')
      }
    }
  ]
}

/**
 * Registers the sidebar app tools and systemPrompt.context chunk on the plugin context.
 */
export function registerPinnedAppsTools (ctx, filePath, guard) {
  const run = typeof guard === 'function'
    ? guard
    : (_name, fn) => { try { fn() } catch (e) { /* never stop DSH from starting */ } }

  // The built-in apps (the CRM) are NOT written here: this path is the tools' (`<HOME>/.dsh`), which is not the person's store when $DSH_HOME is
  // set (test-dsh-home: nothing may touch `<HOME>/.dsh` then). The list route resolves the right store and offers them there (handlePinnedAppsRequest).

  run('pinned-apps-tools', () => {
    ctx.inject(['tools'], (scope) => {
      if (scope.tools === undefined || typeof scope.tools.register !== 'function') return
      for (const def of pinnedAppsToolDefinitions(filePath)) {
        scope.tools.register(def)
      }
    })
  })

  run('pinned-apps-prompt', () => {
    ctx.inject(['systemPrompt'], (scope) => {
      if (scope.systemPrompt === undefined || typeof scope.systemPrompt.context !== 'function') return
      scope.systemPrompt.context({
        name: PINNED_APPS_CHUNK_NAME,
        order: PINNED_APPS_CHUNK_ORDER,
        interpolate: false,
        text: (context) => (agentHasTool(context?.agent, 'pin_sidebar_app') ? PINNED_APPS_PROMPT : '')
      })
    })
  })
}

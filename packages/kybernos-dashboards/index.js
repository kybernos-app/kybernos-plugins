// @local/kybernos-dashboards, host half: the `kybernos_dashboard` tool and the routes the Dashboards page and the pane talk to.
// The logic lives in dashboard-host.mjs (pure, tested); this file only wires DSH services to it.
import { existsSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHost, toolOptions, TOOL } from './dashboard-host.mjs'
import { progressMonitor, localReview } from './progress.mjs'
import { PRESETS } from './presets.mjs'
import { CAPTURE_PREFIX, shapeOf, sourcesOf, validateDashboard } from './model.mjs'
import { seedSkills } from './seed-skills.mjs'
import { PRESET_POINT } from './preset-point.mjs'
import { templatePresets } from './template-presets.mjs'
import { writeGuard } from './session-guard.mjs'
import { captureRoots, readCapture } from './captures.mjs'
import { sendUserFile } from './serve-user-file.mjs'

export const name = 'kybernos-dashboards'

const here = dirname(fileURLToPath(import.meta.url))
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const ROUTE = '/kybernos-dashboards/'
export const SKILLS_DIR = join(here, 'skills')
export const SEEDED_SKILLS = ['dashboard-builder', 'dashboard-sources']
const dire = (msg) => console.log(`[kybernos-dashboards] ${msg}`)

// ── telling the registry (the same shape in kybernos-db: packages/kybernos-db/index.js; test-point.mjs proves this one) ───────────────────────────
const registrySeam = () => { try { const r = globalThis[Symbol.for('kybernos.registry')]; return r !== undefined && r !== null && r.version === 1 ? r : null } catch (e) { return null } }

/** Tells the registry the point this plugin owns. `true` when the registry was there to hear it (telling it twice changes nothing). */
export const tellPoint = () => {
  try {
    const registry = registrySeam()
    if (registry === null) return false
    registry.definePoint(PRESET_POINT)
    return true
  } catch (e) { return false }
}

/**
 * Tells the point now, and again after each delay until the registry has heard it: the registry mounts when DSH decides, maybe after this plugin. Until it is told, every
 * template that extends `kybernos/dashboards#preset` is `missing-dependency` (the whole template, not only its dashboards). Never throws; the timers never hold DSH open.
 * `options.schedule` and `options.delays` are for the test.
 */
export function tellWhenReady (options = {}) {
  const schedule = options.schedule || setTimeout
  const delays = Array.isArray(options.delays) ? options.delays : [500, 1500, 4000, 10000, 30000, 60000]
  let told = tellPoint()
  let tries = 0
  const next = () => {
    if (told || tries >= delays.length) return
    const timer = schedule(() => { told = tellPoint(); next() }, delays[tries++])
    if (timer !== undefined && timer !== null && typeof timer.unref === 'function') timer.unref()
  }
  next()
  return () => told
}
// ── end of the telling ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The presets of every installed template, read from the registry now (never at boot). */
export const livePresets = (taken) => templatePresets(registrySeam(), taken)

// Hosted instance: also accept the authorities declared to DSH with --trusted-host (published by the core bundle).
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
const localHosts = (req) => {
  const port = req.socket && typeof req.socket.localPort === 'number' ? ':' + req.socket.localPort : ''
  return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port]
}
// Host fence (scripts/test-route-hosts.mjs). DSH before 0.2.3 serves plugin routes BEFORE its own authentication, and a page that rebinds its own name
// to this machine (DNS rebinding) reaches them with its own name as Host: every route refuses a Host that is not this listener's.
export const hostOk = (req) => {
  try {
    const host = typeof (req.headers && req.headers.host) === 'string' ? req.headers.host : null
    const sock = req.socket
    if (host === null || sock === null || sock === undefined || typeof sock.localPort !== 'number') return true
    return localHosts(req).includes(host) || kbTrusted(host)
  } catch (e) { return false }
}
/** strict: an Origin or Referer MUST be present and be this page's own. Not strict: when present it must match. */
export const originOk = (req, strict) => {
  try {
    const src = (typeof req.headers.origin === 'string' && req.headers.origin !== '' ? req.headers.origin : null) || (typeof req.headers.referer === 'string' && req.headers.referer !== '' ? req.headers.referer : null)
    if (src === null) return strict === false
    const u = new URL(src)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
    return localHosts(req).includes(u.host) || kbTrusted(u.host)
  } catch (e) { return false }
}

// ── tool registration (same recipe as the other tool-carrying bundles) ──────
const CANDIDATS_DSH_TOOLS = [
  join(DSH_HOME, 'profiles', 'web', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
  '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  // The engine of a cloud computer (packages/kybernos-gate/docker: from a lock, else a global install under ~/.npm-global).
  '/home/node/engine/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/home/node/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
]
async function loadDefineTool () {
  for (const chemin of CANDIDATS_DSH_TOOLS) {
    if (!existsSync(chemin)) continue
    try {
      const m = await import(chemin)
      if (typeof m?.defineTool === 'function') return m.defineTool
    } catch (e) { dire(`defineTool unreadable from ${chemin}: ${e?.message ?? e}`) }
  }
  return undefined
}
/** The exact shape defineTool produces, for when dsh-tools cannot be imported. */
export const literalDefinition = (o) => ({ name: o.name, description: o.description, parameters: { type: 'object', properties: o.parameters }, output: { schema: {}, render: (args, value) => o.render(args, value) }, execute: o.execute })
export const specDefinition = (o) => ({ name: o.name, description: o.description, parameters: o.parameters, output: { schema: { type: 'json' }, render: (args, value) => o.render(args, value) }, execute: o.execute })

export async function registerTool (tools, host) {
  const options = toolOptions(host)
  const defineTool = await loadDefineTool()
  tools.register(defineTool !== undefined ? defineTool(specDefinition(options)) : literalDefinition(options))
  dire(`tool "${TOOL}" registered`)
}

// ── routes ───────────────────────────────────────────────────────────────────

const send = (res, code, obj) => {
  try {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(obj))
  } catch (e) { /* socket closed */ }
}
async function readJson (req, limit) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > limit) { const e = new Error('too large'); e.code = 'TOO_LARGE'; throw e }
    chunks.push(c)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  const body = JSON.parse(text) // a body that is not JSON throws: the route answers 400
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object')
  return body
}
const isJson = (req) => String((req.headers && req.headers['content-type']) || '').toLowerCase().startsWith('application/json')
const q = (req) => new URL(req.url, 'http://127.0.0.1').searchParams
const str = (v) => (typeof v === 'string' && v !== '' ? v : null)

/** What the page needs to list the presets: their shape, never the whole definition. A template's carries `template: { id, name }`. */
export const presetSummary = (list = PRESETS) => list.map((p) => {
  const v = validateDashboard({ name: p.name, desc: p.desc, widgets: p.widgets })
  const out = { id: p.id, name: p.name, desc: p.desc, widgets: v.dashboard.widgets.length, sources: sourcesOf(v.dashboard).map((s) => s.provider), shape: v.dashboard.widgets.map((w) => shapeOf(w)) }
  if (p.template !== undefined) out.template = p.template
  return out
})

export function mountRoutes (webServer, host, progress) {
  const get = (suffix, run) => webServer.register({ kind: 'exact', path: ROUTE + suffix, handler: async (req, res) => {
    try {
      if (hostOk(req) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'method-not-allowed' })
      if (originOk(req, false) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      // DSH's signed session, reads included (bug hunt 2026-12-09, data-02): DSH before 0.2.3 serves plugin routes before its own sign-in and an Origin is forgeable.
      const denied = writeGuard(req)
      if (denied !== null) return send(res, denied.status, { ok: false, error: denied.error })
      return await run(req, res)
    } catch (e) { dire(`${suffix}: ${e?.message ?? e}`); return send(res, 500, { ok: false, error: 'host-error' }) }
  } })
  const post = (suffix, limit, run) => webServer.register({ kind: 'exact', path: ROUTE + suffix, handler: async (req, res) => {
    try {
      if (hostOk(req) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method-not-allowed' })
      if (originOk(req, true) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      const denied = writeGuard(req)
      if (denied !== null) return send(res, denied.status, { ok: false, error: denied.error })
      if (isJson(req) === false) return send(res, 415, { ok: false, error: 'json-required' })
      let body
      try { body = await readJson(req, limit) } catch (e) { return send(res, e && e.code === 'TOO_LARGE' ? 413 : 400, { ok: false, error: e && e.code === 'TOO_LARGE' ? 'too-large' : 'bad-body' }) }
      return await run(body, req, res)
    } catch (e) { dire(`${suffix}: ${e?.message ?? e}`); return send(res, 500, { ok: false, error: 'host-error' }) }
  } })

  get('state', async (req, res) => {
    // strict: only the dashboard this chat's own tool wrote (the tab opens by itself on that), never a page edit
    const cur = host.getCurrent(str(q(req).get('session')), q(req).get('strict') === '1')
    // `suggested`: how many of Kaby's suggestions wait (the menu row pulses on it); read from the small index, never from the dashboards
    let suggested = 0
    try { suggested = await host.suggestedCount() } catch (e) { suggested = 0 }
    send(res, 200, { ok: true, current: cur ? { id: cur.id, name: cur.name, at: cur.at } : null, now: Date.now(), suggested })
  })
  get('list', async (req, res) => { send(res, 200, { ok: true, ...(await host.list()) }) })
  get('progress', async (req, res) => { send(res, progress ? 200 : 503, progress ? { rows: progress() } : { ok: false }) })
  // Kaby's journal for the `kaby.journal` source (model.mjs): read-only, under the same fences and DSH's signed session as every read here
  get('kaby-session', async (req, res) => { send(res, 200, { ok: true, kaby: await host.kabySession() }) })
  get('kaby-journal', async (req, res) => { send(res, 200, { ok: true, entries: await host.kabyJournal(Number(q(req).get('hours')) || 24), kaby: await host.kabySession() }) })
  // the installed templates' presets first (they are what the person came for), then the built-in ones
  get('presets', (req, res) => { send(res, 200, { ok: true, presets: presetSummary(host.allPresets().filter((p) => p.template !== undefined)).concat(presetSummary()) }) })
  // which dashboard the installed templates' overview names (null: none ships one), read-only; the page no longer calls it (the menu has no Overview row)
  get('overview', async (req, res) => { send(res, 200, { ok: true, overview: await host.overviewInfo() }) })
  get('dashboard', async (req, res) => {
    await host.followCopy(str(q(req).get('id')))
    const r = await host.readDoc(str(q(req).get('id')))
    if (!r.ok) return send(res, 404, r)
    const idx = await host.readIndex()
    return send(res, 200, { ok: true, id: r.id, dashboard: r.dashboard, errors: r.errors, rev: r.rev, history: r.history.slice(-12), userEdits: host.userEditsSince(r.history), isDefault: idx.default === r.id })
  })
  get('revisions', async (req, res) => { send(res, 200, { ok: true, revisions: await host.revisions(str(q(req).get('id'))) }) })
  // The capture pictures a text field points at (a thumbnail): GET /kybernos-dashboards/capture/<relative path>.png, under the same
  // signed session as every other read. Only PNG files under the folders the person allowed (captures.mjs), never a path outside them;
  // the answer goes through the shared user-file helper (type from the first bytes, nosniff, closed CSP).
  webServer.register({ kind: 'prefix', path: ROUTE + 'capture', handler: async (req, res) => {
    try {
      if (hostOk(req) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'method-not-allowed' })
      if (originOk(req, false) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      const denied = writeGuard(req)
      if (denied !== null) return send(res, denied.status, { ok: false, error: denied.error })
      let rel = ''
      try { rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname.slice(CAPTURE_PREFIX.length)) } catch (e) { rel = '' }
      const bytes = await readCapture(fsp, captureRoots(DSH_HOME), rel)
      if (bytes === null) return send(res, 404, { ok: false, error: 'not-found' })
      return sendUserFile(res, bytes)
    } catch (e) { dire(`capture: ${e?.message ?? e}`); return send(res, 500, { ok: false, error: 'host-error' }) }
  } })

  post('save', 500000, async (b, req, res) => {
    if (typeof b.id !== 'string' || b.dashboard === null || typeof b.dashboard !== 'object') return send(res, 400, { ok: false, message: 'id and dashboard are required.' })
    const r = await host.save({ id: b.id, raw: b.dashboard, by: 'user', what: typeof b.what === 'string' ? b.what : 'Edited on the page', expectRev: typeof b.expectRev === 'number' ? b.expectRev : undefined })
    if (r.ok) host.setCurrent(str(b.session) || 'page', r.id, r.dashboard.name)
    return send(res, r.ok ? 200 : (r.conflict ? 409 : 400), r.ok ? { ok: true, rev: r.rev, errors: r.errors } : r)
  })
  post('preset', 4000, async (b, req, res) => {
    const r = await host.fromPreset(str(b.preset), str(b.name) || undefined)
    return send(res, r.ok ? 200 : 400, r.ok ? { ok: true, id: r.id, rev: r.rev } : r)
  })
  // the Overview's copy: the person's own copy of the template's overview, made the first time (its own path: the web server takes one handler per path, read or write)
  post('overview-copy', 4000, async (b, req, res) => {
    const r = await host.ensureOverview()
    return send(res, r.ok ? 200 : (r.code === 'no-overview' ? 404 : 400), r.ok ? { ok: true, id: r.id, created: r.created, preset: r.preset } : r)
  })
  // the person's own copy of one preset, made the first time: what a page that shows a dashboard of its own asks for (the CRM's Dashboard page shows Kaby's activity)
  post('preset-copy', 4000, async (b, req, res) => {
    const r = await host.ensureCopy(str(b.preset))
    return send(res, r.ok ? 200 : (r.code === 'unknown-preset' ? 404 : 400), r.ok ? { ok: true, id: r.id, created: r.created, preset: r.preset } : r)
  })
  post('clone', 4000, async (b, req, res) => {
    const r = await host.clone(str(b.id))
    return send(res, r.ok ? 200 : 404, r.ok ? { ok: true, id: r.id, rev: r.rev } : r)
  })
  post('flags', 4000, async (b, req, res) => {
    const patch = {}
    for (const k of ['hidden', 'archived', 'default']) if (typeof b[k] === 'boolean') patch[k] = b[k]
    if (b.suggested === false) patch.suggested = false // Add: the only direction the page may move a suggestion (it is never made one from here)
    const r = await host.setFlags(str(b.id), patch)
    return send(res, r.ok ? 200 : 404, r)
  })
  post('discard', 4000, async (b, req, res) => {
    const r = await host.discardSuggested(str(b.id))
    return send(res, r.ok ? 200 : 404, r)
  })
  post('open', 4000, async (b, req, res) => {
    const r = await host.readDoc(str(b.id))
    if (!r.ok) return send(res, 404, r)
    host.setCurrent(str(b.session) || 'page', r.id, r.dashboard.name)
    return send(res, 200, { ok: true, id: r.id })
  })
  post('restore', 4000, async (b, req, res) => {
    const r = await host.restore(str(b.id), b.rev)
    return send(res, r.ok ? 200 : 404, r.ok ? { ok: true, rev: r.rev } : r)
  })
  dire('routes mounted')
}

// ── the bundle ───────────────────────────────────────────────────────────────

// What `register` hands back takes the route off again. It is kept here and given to `ctx.effect` by `apply`, so that unloading the plugin removes every route it
// added: without it a hot reload met « duplicate exact route », logged « routes not mounted » and went on serving the OLD handlers (audit L4-05, L6-04).
const kbRetraits = []
const kbRetirerRoutes = () => { for (const retrait of kbRetraits.splice(0).reverse()) { try { retrait() } catch (e) { /* already gone */ } } }
/** `service` with a `register` that keeps the way to remove each route it adds (see kbRetirerRoutes). */
const kbSuivi = (service) => (service === null || service === undefined || typeof service.register !== 'function'
  ? service
  : new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => { const retrait = target.register(route); if (typeof retrait === 'function') kbRetraits.push(retrait); return retrait } : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) }))

export function apply (ctx, options) {
  try { tellWhenReady(options) } catch (e) { dire(`preset point not told: ${e?.message ?? e}`) }
  if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => kbRetirerRoutes, 'kybernos-dashboards: routes')
  try {
    const host = createHost({ fs: fsp, home: DSH_HOME, log: dire, presets: livePresets })
    let progress
    try { progress = progressMonitor(ctx, { escalate: localReview(options?.localProgressModel) }) } catch { dire('Agent progress unavailable') }
    try {
      for (const r of seedSkills({ home: DSH_HOME, sourceDir: SKILLS_DIR, names: SEEDED_SKILLS })) {
        if (r.error) dire(`skill ${r.name}: ${r.error}`)
      }
    } catch (e) { dire(`skills not seeded: ${e?.message ?? e}`) }
    const start = (c) => {
      const tools = c.get('tools')
      const webServer = c.get('webServer')
      if (tools !== undefined) registerTool(tools, host).catch((e) => dire(`tool not registered: ${e?.message ?? e}`))
      if (webServer !== undefined) {
        try { mountRoutes(kbSuivi(webServer), host, progress) } catch (e) { dire(`routes not mounted: ${e?.message ?? e}`) }
      }
    }
    if (ctx.get('tools') !== undefined && ctx.get('webServer') !== undefined) start(ctx)
    else ctx.inject(['tools', 'webServer'], start)
  } catch (e) {
    console.log('[kybernos-dashboards] disabled: ' + String(e?.message ?? e))
  }
}

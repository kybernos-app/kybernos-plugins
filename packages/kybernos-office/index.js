// @local/kybernos-office, host half: the routes the Office editors talk to. The logic lives in office-host.mjs (disk, tested on a
// temporary folder) and office-guard.mjs / zip-lite.mjs (pure, tested on generated files); routes.mjs is the web layer with its guards.
import { existsSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { deckTool } from './deck-tool.mjs'
import { deliverTool, writeCard } from './deliver.mjs'
import { createHost } from './office-host.mjs'
import { mountRoutes, ROUTE, serveView } from './routes.mjs'

export const name = 'kybernos-office'

const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const dire = (msg) => console.log(`[kybernos-office] ${msg}`)

// What `register` hands back takes the route off again. Kept here and given to `ctx.effect` by `apply`, so that unloading the plugin
// removes every route it added (a hot reload would otherwise meet « duplicate route » and go on serving the OLD handlers).
const kbRetraits = []
const kbRetirerRoutes = () => { for (const retrait of kbRetraits.splice(0).reverse()) { try { retrait() } catch (e) { /* already gone */ } } }
/** `service` with a `register` that keeps the way to remove each route it adds (see kbRetirerRoutes). */
const kbSuivi = (service) => (service === null || service === undefined || typeof service.register !== 'function'
  ? service
  : new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => { const retrait = target.register(route); if (typeof retrait === 'function') kbRetraits.push(retrait); return retrait } : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) }))

// `defineTool` lives in DSH's own `dsh-tools`, which a plugin of ours cannot import by name: it is looked for where the profile and the global install keep it.
const DEFINE_TOOL_CANDIDATES = [
  join(DSH_HOME, 'profiles', 'web', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
  '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  // The engine of a cloud computer (packages/kybernos-gate/docker: from a lock, else a global install under ~/.npm-global).
  '/home/node/engine/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/home/node/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js'
]
async function loadDefineTool () {
  for (const path of DEFINE_TOOL_CANDIDATES) {
    if (!existsSync(path)) continue
    try {
      const mod = await import(path)
      if (typeof mod?.defineTool === 'function') return mod.defineTool
    } catch (e) { dire(`defineTool unreadable from ${path}: ${e?.message ?? e}`) }
  }
  return undefined
}

/** What `defineTool` is given, and what it produces when it cannot be found (the shape it makes on dsh-tools 0.1.7). */
const toDefinition = (o) => ({ name: o.name, description: o.description, parameters: o.parameters, output: { schema: { type: 'json' }, render: (args, value) => o.render(args, value) }, execute: o.execute })
/**
 * The spec's `required: true`, at any depth, becomes the `required` list of its object: a strict provider (Vercel's free models) refuses a
 * whole turn for a boolean there (« True is not of type 'array' », recette 2026-12-07, a cloud computer where dsh-tools was not found).
 */
export function jsonSchemaOf (spec) {
  if (spec === null || typeof spec !== 'object' || Array.isArray(spec)) return spec
  const { required: r, ...rest } = spec
  const out = { ...rest }
  if (Array.isArray(r)) out.required = r
  if (rest.items !== undefined) out.items = jsonSchemaOf(rest.items)
  if (rest.properties !== null && typeof rest.properties === 'object') {
    const properties = {}
    const required = Array.isArray(r) ? [...r] : []
    for (const [k, v] of Object.entries(rest.properties)) {
      properties[k] = jsonSchemaOf(v)
      if (v !== null && typeof v === 'object' && v.required === true && !required.includes(k)) required.push(k)
    }
    out.properties = properties
    if (required.length > 0) out.required = required
  }
  return out
}
const literalDefinition = (o) => ({ name: o.name, description: o.description, parameters: jsonSchemaOf({ type: 'object', properties: o.parameters }), output: { schema: {}, render: (args, value) => o.render(args, value) }, execute: o.execute })

/** The disk the `create_deck` tool writes to and reads pictures from (it checks every path is inside the working folder before it asks). */
const DECK_IO = { stat: fsp.stat, readFile: fsp.readFile, writeFile: fsp.writeFile, mkdir: (dir) => fsp.mkdir(dir, { recursive: true }), rename: fsp.rename, readdir: fsp.readdir, rm: (file) => fsp.rm(file, { force: true }) }

/**
 * The `deliver_files` tool (and the observer that writes its card) and, when the host is given, the `create_deck` tool. Every service is read at call time with `get` (a property read of a
 * service this plugin did not inject throws), and nothing here may stop DSH from starting: a missing service or a refusal is logged and the editors go on without the tools.
 */
export function mountDeliver (ctx, host = null) {
  const wanted = ['tools', 'fs', 'agents', 'workingDirectory']
  const start = (c) => {
    try {
      const get = (n) => c.get(n)
      if (wanted.some((n) => get(n) === undefined)) { dire('deliver_files not registered: a DSH service is missing'); return }
      const register = (tool) => loadDefineTool().then((defineTool) => {
        try { get('tools').register(defineTool !== undefined ? defineTool(toDefinition(tool.options)) : literalDefinition(tool.options)) } catch (e) { dire(`${tool.options.name} not registered: ${e?.message ?? e}`) }
      }).catch((e) => dire(`${tool.options.name} not registered: ${e?.message ?? e}`))
      const tool = deliverTool(() => ({ fs: get('fs'), agents: get('agents'), workingDirectory: get('workingDirectory') }))
      register(tool)
      ctx.on('tools/result', (exec, result) => { try { writeCard(tool.pending, exec, result) } catch (e) { dire(`card not written: ${e?.message ?? e}`) } })
      if (host !== null && host !== undefined && typeof host.deckAssets === 'function') register(deckTool(() => ({ workingDirectory: get('workingDirectory'), deckAssets: () => host.deckAssets(), io: DECK_IO })))
    } catch (e) { dire(`deliver_files not registered: ${e?.message ?? e}`) }
  }
  if (wanted.every((n) => ctx.get(n) !== undefined)) start(ctx)
  else ctx.inject(wanted, start)
}

/**
 * Serves the editors' own files through DSH's `webserver/request` seam. From 0.2.3 the engine answers 403 to a request a browser
 * marks `Sec-Fetch-Site: cross-site` (its `isTrustedApiRequest`), and a frame sandboxed without `allow-same-origin` sends every
 * sub-resource that way: the editor's page loads (200) and its scripts and style sheets do not, so the pane stayed blank on
 * « Opening… ». That seam runs before `webServer.authorize`, so the token-keyed view route can answer there; `auth` on a route
 * cannot open this. Engines older than 0.2.3 have no seam (and no such fence), so the registered route keeps serving them.
 */
export function mountViewSeam (ctx, host) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') return
    if (typeof serveView !== 'function') return
    const serve = serveView(host, dire)
    const seam = async (req, res, next) => {
      let path = ''
      try { path = String((req && req.url) || '').split('?')[0] } catch (e) { path = '' }
      if (path !== ROUTE + '/v' && !path.startsWith(ROUTE + '/v/')) {
        if (typeof next === 'function') await next()
        return
      }
      try { await serve(req, res) } catch (e) { dire(`view seam: ${e?.message ?? e}`) }
    }
    const run = () => {
      const off = ctx.on('webserver/request', seam)
      return () => { try { if (typeof off === 'function') off() } catch (e) { /* already gone */ } }
    }
    if (typeof ctx.effect === 'function') ctx.effect(run, 'kybernos-office: view seam')
    else run()
    dire('view seam mounted')
  } catch (e) { dire(`view seam not mounted: ${e?.message ?? e}`) }
}

export function apply (ctx) {
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => kbRetirerRoutes, 'kybernos-office: routes')
    const host = createHost({ fs: fsp, home: DSH_HOME, userHome: homedir(), log: dire })
    const start = (webServer) => {
      try { mountRoutes(kbSuivi(webServer), host, { log: dire }) } catch (e) { dire(`routes not mounted: ${e?.message ?? e}`) }
    }
    const direct = ctx.get('webServer')
    if (direct !== undefined) start(direct)
    else ctx.inject(['webServer'], (h) => start(h.webServer))
    try { mountViewSeam(ctx, host) } catch (e) { dire(`view seam not mounted: ${e?.message ?? e}`) }
    try { mountDeliver(ctx, host) } catch (e) { dire(`deliver_files not registered: ${e?.message ?? e}`) }
  } catch (e) {
    console.log('[kybernos-office] disabled: ' + String(e?.message ?? e))
  }
}

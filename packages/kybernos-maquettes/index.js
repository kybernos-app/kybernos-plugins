// @local/kybernos-maquettes, host half: the routes the Maquettes page talks to. The logic lives in maquette-host.mjs (disk, tested on a
// temporary folder) and maquette-lib.mjs (pure patching, tested on generated pages); routes.mjs is the web layer with its guards.
import { readFileSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { createHost } from './maquette-host.mjs'
import { createComments, toolDefinition } from './comments-host.mjs'
import { createVersions } from './versions-host.mjs'
import { mountRoutes, ROUTE, serveView } from './routes.mjs'

export const name = 'kybernos-maquettes'

const here = dirname(fileURLToPath(import.meta.url))
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const dire = (msg) => console.log(`[kybernos-maquettes] ${msg}`)

/** The editor script the sandboxed page loads, read from disk when first asked (a bundle that cannot read it still starts). */
let editorText = null
export const editorScript = () => {
  if (editorText === null) editorText = readFileSync(join(here, 'editor', 'ky-edit.js'), 'utf8')
  return editorText
}

// What `register` hands back takes the route off again. Kept here and given to `ctx.effect` by `apply`, so that unloading the plugin
// removes every route it added (a hot reload would otherwise meet « duplicate route » and go on serving the OLD handlers).
const kbRetraits = []
const kbRetirerRoutes = () => { for (const retrait of kbRetraits.splice(0).reverse()) { try { retrait() } catch (e) { /* already gone */ } } }
/** `service` with a `register` that keeps the way to remove each route it adds (see kbRetirerRoutes). */
const kbSuivi = (service) => (service === null || service === undefined || typeof service.register !== 'function'
  ? service
  : new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => { const retrait = target.register(route); if (typeof retrait === 'function') kbRetraits.push(retrait); return retrait } : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) }))

/**
 * Serves the maquette editor's files through DSH's `webserver/request` seam. From 0.2.3 the engine answers 403 to a request a
 * browser marks `Sec-Fetch-Site: cross-site` (its `isTrustedApiRequest`), and a frame sandboxed without `allow-same-origin` sends
 * every sub-resource that way: the page loaded while its style sheet and scripts were refused. That seam runs before
 * `webServer.authorize`, so the token-keyed view route can answer there; no route declaration can open this. Engines older than
 * 0.2.3 have no seam (and no such fence), so the registered route keeps serving them. Nothing here may stop DSH from starting.
 */
export function mountViewSeam (ctx, host, editorScript) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') return false
    const serve = serveView(host, editorScript, dire)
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
    if (typeof ctx.effect === 'function') ctx.effect(run, 'kybernos-maquettes: view seam')
    else run()
    dire('view seam mounted')
    return true
  } catch (e) { dire(`view seam not mounted: ${e?.message ?? e}`); return false }
}

/** A service of the plugin's context, or of the root's; `undefined` when there is none (never a throw). */
const service = (ctx, nom) => {
  try { const v = ctx !== null && ctx !== undefined && typeof ctx.get === 'function' ? ctx.get(nom) : undefined; if (v !== undefined && v !== null) return v } catch (e) { /* not declared here */ }
  try { const root = ctx !== null && ctx !== undefined ? ctx.root : undefined; const v = root !== null && root !== undefined && typeof root.get === 'function' ? root.get(nom) : undefined; return v === null ? undefined : v } catch (e) { return undefined }
}

const CANDIDATS_DSH_TOOLS = [
  join(DSH_HOME, 'profiles', 'web', 'node_modules', '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'),
  '/opt/homebrew/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/home/node/engine/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
  '/home/node/.npm-global/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-tools/lib/index.js',
]
/** The exact shape `defineTool` produces (the same fallback as the other bundles). */
export function definitionLiteral (options) {
  return { name: options.name, description: options.description, parameters: { type: 'object', properties: options.parameters }, output: { schema: {}, render: (args, value) => options.render(args, value) }, execute: options.execute }
}
async function makeTool (definition) {
  for (const path of CANDIDATS_DSH_TOOLS) {
    if (!existsSync(path)) continue
    try { const m = await import(path); if (typeof m?.defineTool === 'function') return m.defineTool(definition) } catch (e) { dire(`defineTool unreadable from ${path}: ${e?.message ?? e}`) }
  }
  return definitionLiteral(definition)
}

/**
 * The comments on a maquette (comments-host.mjs): the agent's tool, the brief while comments wait, and the session events (what
 * Kaby's tools wrote, the reply lines, the end of her turn). Each seam is optional: an engine without one keeps the rest.
 */
export function mountComments (ctx, comments) {
  try { comments.init() } catch (e) { dire(`comments not read: ${e?.message ?? e}`) }
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.on === 'function') {
      const run = () => ctx.on('session/event', (session, event) => { try { comments.ingest(session && session.id, event) } catch (e) { /* never break a session */ } })
      if (typeof ctx.effect === 'function') ctx.effect(run, 'kybernos-maquettes: session events'); else run()
    }
  } catch (e) { dire(`session events not followed: ${e?.message ?? e}`) }
  try {
    const registerTool = (c) => {
      try {
        const tools = c !== null && c !== undefined && typeof c.get === 'function' ? c.get('tools') : (c && c.tools)
        if (!tools || typeof tools.register !== 'function') return
        makeTool(toolDefinition(comments)).then((tool) => { tools.register(tool); dire('tool maquette_comment_reply registered') }).catch((e) => dire(`tool not registered: ${e?.message ?? e}`))
      } catch (e) { dire(`tool not registered: ${e?.message ?? e}`) }
    }
    if (service(ctx, 'tools') !== undefined) registerTool(ctx)
    else if (ctx !== null && ctx !== undefined && typeof ctx.inject === 'function') ctx.inject(['tools'], registerTool)
  } catch (e) { dire(`tool not registered: ${e?.message ?? e}`) }
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.inject === 'function') {
      ctx.inject(['systemPrompt'], (scope) => {
        try { scope.systemPrompt.context({ name: 'kybernos:maquette-comments', order: 9200, text: (context) => { try { return comments.briefFor(context && context.agent && context.agent.session ? context.agent.session.id : '') } catch (e) { return '' } } }) } catch (e) { dire(`brief not registered: ${e?.message ?? e}`) }
      })
    }
  } catch (e) { dire(`brief not registered: ${e?.message ?? e}`) }
}

export function apply (ctx) {
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => kbRetirerRoutes, 'kybernos-maquettes: routes')
    const host = createHost({ fs: fsp, home: DSH_HOME, userHome: homedir(), log: dire })
    let comments = null
    let versions = null
    try {
      versions = createVersions({ fs: fsp, home: DSH_HOME, host, log: dire })
      comments = createComments({ fs: fsp, home: DSH_HOME, host, versions, controller: () => service(ctx, 'sessionController') || null, log: dire })
      versions.attach(comments)
      mountComments(ctx, comments)
    } catch (e) { comments = null; versions = null; dire(`comments off: ${e?.message ?? e}`) }
    const start = (webServer) => {
      try { mountRoutes(kbSuivi(webServer), host, { editorScript, comments, versions, log: dire }) } catch (e) { dire(`routes not mounted: ${e?.message ?? e}`) }
    }
    const direct = ctx.get('webServer')
    if (direct !== undefined) start(direct)
    else ctx.inject(['webServer'], (h) => start(h.webServer))
    try { mountViewSeam(ctx, host, editorScript) } catch (e) { dire(`view seam not mounted: ${e?.message ?? e}`) }
  } catch (e) {
    console.log('[kybernos-maquettes] disabled: ' + String(e?.message ?? e))
  }
}

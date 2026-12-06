// @local/kybernos-documents, host half: the routes of the Documents page (routes.mjs) over the disk half (docs-host.mjs). Nothing here may stop DSH from starting.
import * as fsp from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createDocsHost } from './docs-host.mjs'
import { mountRoutes } from './routes.mjs'
import { createKnowledgeLink } from './knowledge-link.mjs'

export const name = 'kybernos-documents'

const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const dire = (msg) => console.log(`[kybernos-documents] ${msg}`)

// The routes `register` added, taken off again when the plugin unloads (a hot reload would otherwise meet « duplicate route »).
const retraits = []
const retirer = () => { for (const r of retraits.splice(0).reverse()) { try { r() } catch (e) { /* already gone */ } } }
const suivi = (service) => (service === null || service === undefined || typeof service.register !== 'function'
  ? service
  : new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => { const r = target.register(route); if (typeof r === 'function') retraits.push(r); return r } : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) }))

export function apply (ctx) {
  try {
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') ctx.effect(() => retirer, 'kybernos-documents: routes')
    const host = createDocsHost({ fs: fsp, home: DSH_HOME, log: dire })
    const link = createKnowledgeLink({ root: host.root, log: dire })
    const start = (webServer) => {
      try { mountRoutes(suivi(webServer), host, { log: dire, link }) } catch (e) { dire(`routes not mounted: ${e?.message ?? e}`) }
    }
    const direct = ctx.get('webServer')
    if (direct !== undefined) start(direct)
    else ctx.inject(['webServer'], (h) => start(h.webServer))
  } catch (e) {
    console.log('[kybernos-documents] disabled: ' + String(e?.message ?? e))
  }
}

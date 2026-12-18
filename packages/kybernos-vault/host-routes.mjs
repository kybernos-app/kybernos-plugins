// kybernos-vault — mounts the routes of the Vault page (vault-routes.mjs) on the host's web server.
// `mountRoutes(ctx, seam)` never throws and never starts Hands at start-up: Hands is only asked for when a request comes.
// Every route of the bundle refuses a Host that is not this listener's (DNS rebinding) before its own guards run (scripts/test-route-hosts.mjs).
import { createVaultRoutes } from './vault-routes.mjs'
import { onCloudComputer } from './host-tools.mjs'

// Hosted instance: also the authorities declared to DSH with --trusted-host (published by kybernos-plugin); absent or failing, the guard stays loopback-only.
const trusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
export const hostOK = (req) => {
  try {
    const host = typeof req?.headers?.host === 'string' ? req.headers.host : null
    const port = req?.socket?.localPort
    if (host === null || typeof port !== 'number') return true // no socket to judge (a test)
    return ['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port].includes(host) || trusted(host)
  } catch (e) { return false }
}

/** Register every route on `webServer`; returns the list of the functions that take them off again. */
export function registerVaultRoutes (webServer, seam, routes = createVaultRoutes({ seam })) {
  const removers = []
  for (const [path, r] of Object.entries(routes)) {
    const retire = webServer.register({
      kind: 'exact',
      path,
      handler: (req, res) => {
        if (hostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"refused","message":"This request is not allowed."}') } catch (e) { /* closed */ }
          return undefined
        }
        return r.handle(req, res)
      }
    })
    if (typeof retire === 'function') removers.push(retire)
  }
  return removers
}

export function mountRoutes (ctx, seam, relay = null, feeds = null) {
  const removers = []
  const mount = (webServer) => {
    try {
      if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') return
      removers.push(...registerVaultRoutes(webServer, seam, createVaultRoutes({ seam, relay, feeds, cloudComputer: onCloudComputer() })))
    } catch (e) { console.log('[kybernos-vault] routes not mounted: ' + String(e && e.message ? e.message : e)) }
  }
  try {
    if (ctx === null || ctx === undefined) return
    if (typeof ctx.effect === 'function') ctx.effect(() => () => { for (const off of removers.splice(0)) { try { off() } catch (e) { /* already gone */ } } }, 'kybernos-vault: routes')
    if (typeof ctx.get === 'function' && ctx.get('webServer') !== undefined) mount(ctx.get('webServer'))
    else if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (host) => mount(host.webServer))
  } catch (e) { console.log('[kybernos-vault] routes not mounted: ' + String(e && e.message ? e.message : e)) }
}

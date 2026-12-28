// kybernos-kyber — host half. Most of the page is client-only (it reads `/kybernos-cloud/kyber`, which the cloud plugin serves with the account's token). The host serves one thing of
// its own: the person's connections to messaging apps on THIS computer (several Telegram bots, several WhatsApp numbers), with no account and no server (local-connections.mjs), and the page's route for them (local-routes.mjs).
// Everything is guarded: nothing here can stop DSH from starting, and the bot only starts when the person gave it a token.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createConnections, publishSeam } from './local-connections.mjs'
import { createInbound, publishInboundSeam } from './inbound.mjs'
import { turnsFacade, turnDir } from './local-turns.mjs'
import { createConnectionsHandler, CONNECT_ROUTE } from './local-routes.mjs'
import { mountAgentText } from './local-agents.mjs'

export const name = 'kybernos-kyber'

const log = (text) => { try { console.log('[kybernos-kyber] ' + text) } catch (e) { /* no console */ } }

/** The DSH folder, resolved the way DSH does: a non-blank $DSH_HOME (a leading `~` expanded), else ~/.dsh. */
export function dshHome (env = process.env, osHome = homedir) {
  const raw = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (raw === '') return join(osHome(), '.dsh')
  if (raw === '~') return osHome()
  return resolve(raw.startsWith('~/') ? join(osHome(), raw.slice(2)) : raw)
}

/** What the plugin builds from a way to read the engine's services; exported so the host test drives it without DSH. */
export function buildLocal (get, { home = dshHome, fetchImpl, spawn, install, timing } = {}) {
  const facade = turnsFacade(get, { folder: () => turnDir(home()), log })
  const conns = createConnections({ home, facade, log, ...(fetchImpl ? { fetchImpl } : {}), ...(spawn ? { spawn } : {}), ...(install ? { install } : {}), ...(timing ? { timing } : {}) })
  const inbound = createInbound({ home, facade, log, ...(timing ? { timing } : {}) })
  const agentOfSession = (id) => conns.agentOfSession(id) ?? inbound.agentOfSession(id)
  return { conns, inbound, agentOfSession, handler: createConnectionsHandler({ conns, inbound, log }) }
}

export function apply (ctx) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return
    const local = buildLocal((service) => ctx.get(service))
    const mount = (webServer) => {
      try {
        const path = CONNECT_ROUTE
        const handler = local.handler
        if (typeof ctx.effect === 'function') ctx.effect(() => webServer.register({ kind: 'exact', path, handler }), 'kybernos-kyber: ' + path)
        else webServer.register({ kind: 'exact', path, handler })
      } catch (e) { log('own bot route not mounted: ' + String(e?.message ?? e)) }
    }
    if (ctx.get('webServer') !== undefined) mount(ctx.get('webServer'))
    else if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (host) => mount(host.webServer))
    if (typeof ctx.effect === 'function') ctx.effect(() => () => { local.conns.stopAll().catch(() => {}) }, 'kybernos-kyber: connections on this computer')
    // A connection given to an agent or a team: its conversation is told who it is.
    try { mountAgentText(ctx, (id) => local.agentOfSession(id), log) } catch (e) { log('agent text not mounted: ' + String(e?.message ?? e)) }
    // Agent Team (another bundle) reads the list and says which agent answers where.
    if (typeof ctx.effect === 'function') ctx.effect(() => {
      const offConns = publishSeam(local.conns, log, local.agentOfSession)
      const offInbound = publishInboundSeam(local.inbound, log)
      return () => { offConns(); offInbound() }
    }, 'kybernos-kyber: the connections seam')
    else {
      publishSeam(local.conns, log, local.agentOfSession)
      publishInboundSeam(local.inbound, log)
    }
    // The bots and numbers that were on when DSH last stopped come back by themselves, a moment after the start (the engine's sessions are not there at once).
    const timer = setTimeout(() => {
      try { local.conns.startAll() } catch (e) { log('connections not started: ' + String(e?.message ?? e)) }
    }, 3000)
    if (typeof timer?.unref === 'function') timer.unref()
  } catch (e) {
    log('disabled: ' + String(e?.message ?? e))
  }
}

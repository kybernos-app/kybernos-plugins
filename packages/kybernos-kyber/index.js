// kybernos-kyber — host half. Most of the page is client-only (it reads `/kybernos-cloud/kyber`, which the cloud plugin serves with the account's token). The host serves one thing of
// its own: the person's own Telegram bot answered by THIS computer's Kaby, with no account and no server (local-telegram.mjs), and the page's route for it (local-routes.mjs).
// Everything is guarded: nothing here can stop DSH from starting, and the bot only starts when the person gave it a token.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createStore } from './local-store.mjs'
import { createBot } from './local-telegram.mjs'
import { turnsFacade, turnDir } from './local-turns.mjs'
import { createLocalHandler, LOCAL_ROUTE } from './local-routes.mjs'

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
export function buildLocal (get, { home = dshHome, fetchImpl } = {}) {
  const store = createStore({ home })
  const bot = createBot({ store, facade: turnsFacade(get, { folder: () => turnDir(home()), log }), log, ...(fetchImpl ? { fetchImpl } : {}) })
  return { store, bot, handler: createLocalHandler({ bot, store, log }) }
}

export function apply (ctx) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return
    const local = buildLocal((service) => ctx.get(service))
    const mount = (webServer) => {
      try {
        if (typeof ctx.effect === 'function') ctx.effect(() => webServer.register({ kind: 'exact', path: LOCAL_ROUTE, handler: local.handler }), 'kybernos-kyber: own bot route')
        else webServer.register({ kind: 'exact', path: LOCAL_ROUTE, handler: local.handler })
      } catch (e) { log('own bot route not mounted: ' + String(e?.message ?? e)) }
    }
    if (ctx.get('webServer') !== undefined) mount(ctx.get('webServer'))
    else if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (host) => mount(host.webServer))
    if (typeof ctx.effect === 'function') ctx.effect(() => () => { local.bot.stop().catch(() => {}) }, 'kybernos-kyber: own bot')
    // A bot that was on when DSH last stopped comes back by itself, a moment after the start (the engine's sessions are not there at once).
    const timer = setTimeout(() => { try { local.bot.start() } catch (e) { log('own bot not started: ' + String(e?.message ?? e)) } }, 3000)
    if (typeof timer?.unref === 'function') timer.unref()
  } catch (e) {
    log('disabled: ' + String(e?.message ?? e))
  }
}

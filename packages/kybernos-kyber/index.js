// kybernos-kyber — host half. Most of the page is client-only (it reads `/kybernos-cloud/kyber`, which the cloud plugin serves with the account's token). The host serves one thing of
// its own: the person's own Telegram bot and own WhatsApp answered by THIS computer's Kaby, with no account and no server (local-telegram.mjs, local-whatsapp.mjs), and the page's routes for them (local-routes.mjs).
// Everything is guarded: nothing here can stop DSH from starting, and the bot only starts when the person gave it a token.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createStore, createWaStore } from './local-store.mjs'
import { createBot } from './local-telegram.mjs'
import { turnsFacade, turnDir } from './local-turns.mjs'
import { createLocalHandler, createWaHandler, LOCAL_ROUTE, WA_ROUTE } from './local-routes.mjs'
import { createWhatsApp } from './local-whatsapp.mjs'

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
export function buildLocal (get, { home = dshHome, fetchImpl, spawn } = {}) {
  const store = createStore({ home })
  const facade = turnsFacade(get, { folder: () => turnDir(home()), log })
  const bot = createBot({ store, facade, log, ...(fetchImpl ? { fetchImpl } : {}) })
  const waStore = createWaStore({ home })
  const wa = createWhatsApp({ store: waStore, facade, log, ...(spawn ? { spawn } : {}) })
  return { store, bot, waStore, wa, handler: createLocalHandler({ bot, store, log }), waHandler: createWaHandler({ wa, log }) }
}

export function apply (ctx) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.get !== 'function') return
    const local = buildLocal((service) => ctx.get(service))
    const mount = (webServer) => {
      try {
        for (const [path, handler] of [[LOCAL_ROUTE, local.handler], [WA_ROUTE, local.waHandler]]) {
          if (typeof ctx.effect === 'function') ctx.effect(() => webServer.register({ kind: 'exact', path, handler }), 'kybernos-kyber: ' + path)
          else webServer.register({ kind: 'exact', path, handler })
        }
      } catch (e) { log('own bot route not mounted: ' + String(e?.message ?? e)) }
    }
    if (ctx.get('webServer') !== undefined) mount(ctx.get('webServer'))
    else if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (host) => mount(host.webServer))
    if (typeof ctx.effect === 'function') ctx.effect(() => () => { local.bot.stop().catch(() => {}); local.wa.stop().catch(() => {}) }, 'kybernos-kyber: own bot and WhatsApp')
    // A bot that was on when DSH last stopped comes back by itself, a moment after the start (the engine's sessions are not there at once).
    const timer = setTimeout(() => {
      try { local.bot.start() } catch (e) { log('own bot not started: ' + String(e?.message ?? e)) }
      try { if (local.waStore.read().on) local.wa.start().catch((e) => log('own WhatsApp not started: ' + String(e?.message ?? e))) } catch (e) { log('own WhatsApp not started: ' + String(e?.message ?? e)) }
    }, 3000)
    if (typeof timer?.unref === 'function') timer.unref()
  } catch (e) {
    log('disabled: ' + String(e?.message ?? e))
  }
}

// kybernos-vault — host entry. Lot 2: the vault is served by Hands, a process of its own that holds the key (hands.mjs). This entry
// holds NO key and opens nothing at start-up by default: a missing key, a damaged vault or a missing helper can never stop DSH from starting.
// The one exception is a Browser Use attachment the owner had left switched on: its old relay died with the previous host, so a fresh relay is
// started and the endpoint rewritten (or Browser Use is switched off when that fails).
// The sign-in tools, the Vault page and the payment panel come in later lots of docs/dev/vault-and-payments-target.md.
//
// It publishes one read-only seam for peer bundles: `globalThis[Symbol.for('kybernos.vault')]` =
//   { version: 2, dir, keySource(), hands(), browser, learnedToolNames() }   (`browser`: host-browser.mjs, the dedicated browser; for this bundle's own tools and routes)
// `hands()` starts Hands on first use (a child on stdio, or the socket named by KYBERNOS_HANDS_SOCKET) and gives its client:
// `client.call(op, params)`. A client whose Hands died is replaced by a new one on the next `hands()`; a request in flight is never replayed.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createBrowserHost } from './host-browser.mjs'
import { connectHands, spawnHands } from './hands-client.mjs'
import { HELPER } from './key-store-keychain.mjs'
import { mountRoutes } from './host-routes.mjs'
import { mountTools, onCloudComputer, teamNameOf } from './host-tools.mjs'
import { learnedToolNames } from './learned-tools.mjs'
import { createRelayHost, RELAY_POLL_MS } from './relay-host.mjs'
import { createFeeds } from './vault-feeds.mjs'
import { createMcpReader } from './vault-feed-mcp.mjs'

export const name = 'kybernos-vault'

const vaultDir = () => join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', 'vault')

const KEY_SOURCES = new Set(['file', 'env', 'passphrase', 'keychain'])

/** Where the master key lives: the owner's choice (KYBERNOS_VAULT_KEY_SOURCE), else the macOS Keychain when its helper is built, else a 0600 file. */
export function pickKeySource (env = process.env, platform = process.platform, helperBuilt = existsSync(HELPER)) {
  const wanted = env.KYBERNOS_VAULT_KEY_SOURCE
  if (typeof wanted === 'string' && KEY_SOURCES.has(wanted)) return wanted
  return platform === 'darwin' && helperBuilt ? 'keychain' : 'file'
}

/** The live feeds over Hands: every request of a feed, a plain address or a connector's tool, leaves from there with the key. */
export function liveFeeds ({ hands, log, ...clock }) {
  const send = async (g, useId, request, extra = {}) => (await hands()).call('http', { entryId: g.entryId, useId, task: 'live feed: ' + g.label, timeoutMs: 12_000, ...(g.caller ? { caller: g.caller } : {}), request: { url: g.url, ...request }, inject: g.inject, ...extra }, { timeoutMs: 27_000 })
  const mcp = createMcpReader({
    post: (g, useId, body, { session, protocol }) => send(g, useId, { method: 'POST', body, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(session === null ? {} : { 'mcp-session-id': session }), ...(protocol === null ? {} : { 'mcp-protocol-version': protocol }) } }, { mcp: true })
  })
  return createFeeds({ ...clock, call: (g, useId) => g.mcp === undefined ? send(g, useId, { method: 'GET' }) : mcp.read(g, useId), prepare: mcp.open, log })
}

/** What Hands needs from the host's environment to run the dedicated browser: where Chrome is (the owner's override), the allowances of the owner's own sites, and the display (a window the owner types in). Never a secret. */
export const HANDS_BROWSER_ENV = ['KYBERNOS_CHROME', 'KYBERNOS_BROWSER_ALLOW', 'LANG', 'LC_ALL', 'TMPDIR', 'TZ', 'USER', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME']
export const handsEnv = (source = process.env) => {
  const env = {}
  for (const k of HANDS_BROWSER_ENV) if (typeof source[k] === 'string' && source[k] !== '') env[k] = source[k]
  if (source.KYBERNOS_VAULT_KEY_SOURCE === 'env' && source.KYBERNOS_VAULT_KEY) env.KYBERNOS_VAULT_KEY = source.KYBERNOS_VAULT_KEY
  return env
}

/**
 * Serialize Browser Use resumes and remember a newer Hands generation that arrived while one was running.
 * `run` receives `isCurrent()` (false once a newer client superseded the one this pass observed) and returns a promise.
 * Calling `wake(client)` while a pass is active records that client; when the pass finishes without having used it,
 * one fresh pass runs. A pass that already used the newest client does not schedule a duplicate.
 */
export function createResumeScheduler (run) {
  let active = null
  let used = null
  let triggered = null
  let stopped = false
  const superseded = () => triggered !== null && used !== null && triggered !== used
  const noteClient = (client) => {
    if (!stopped && active !== null && used === null) used = client
  }
  function wake (client) {
    if (stopped) return null
    if (active !== null) {
      if (client !== undefined && client !== null) triggered = client
      return active
    }
    triggered = null
    used = null
    active = Promise.resolve().then(() => run({ isCurrent: () => !superseded() })).finally(() => {
      active = null
      const newer = triggered !== null && triggered !== used
      triggered = null
      used = null
      if (!stopped && newer) queueMicrotask(() => { try { void wake() } catch (e) { /* never break a vault call */ } })
    })
    return active
  }
  return {
    wake,
    noteClient,
    stop: () => {
      stopped = true
      triggered = null
      used = null
    }
  }
}

export function apply (ctx) {
  try {
    const dir = vaultDir()
    let current = null
    let starting = null
    let disposed = false
    let resumeScheduler = null
    const resumeStop = new AbortController()
    const disposedError = () => Object.assign(new Error('The vault is disposed.'), { code: 'hands_gone' })
    const hands = () => {
      if (disposed) return Promise.reject(disposedError())
      if (current !== null && !current.client.gone) return Promise.resolve(current.client)
      if (starting !== null) return starting
      const boot = (async () => {
        if (disposed) throw disposedError()
        const socket = process.env.KYBERNOS_HANDS_SOCKET
        if (typeof socket === 'string' && socket !== '') {
          const client = await connectHands(socket)
          if (disposed) {
            try { client.close() } catch (e) { /* already closed */ }
            throw disposedError()
          }
          current = { client, stop: () => { try { client.close() } catch (e) { /* already closed */ } } }
        } else {
          const h = spawnHands({ dir, keySource: pickKeySource(), env: handsEnv() })
          if (disposed) {
            try { h.stop() } catch (e) { /* already gone */ }
            throw disposedError()
          }
          current = { client: h.client, stop: h.stop }
        }
        return current.client
      })()
      starting = boot.then((client) => {
        if (disposed) {
          if (current !== null && current.client === client) {
            const held = current
            current = null
            try { held.stop() } catch (e) { /* already gone */ }
          }
          throw disposedError()
        }
        // A new Hands owns a new relay: when the owner had left Browser Use attached, refresh its endpoint.
        queueMicrotask(() => { try { resumeScheduler?.wake(client) } catch (e) { /* never break a vault call */ } })
        return client
      }).finally(() => { starting = null })
      return starting
    }
    const hostHands = async () => {
      const client = await hands()
      resumeScheduler?.noteClient(client)
      return client
    }
    const browser = createBrowserHost({ hands: hostHands, log: (line) => console.log('[kybernos-vault] ' + line) })
    resumeScheduler = createResumeScheduler(({ isCurrent }) => Promise.resolve()
      .then(() => browser.resumeAttached({ signal: resumeStop.signal, isCurrent }))
      .then((r) => {
        if (r !== null && r !== undefined && r.ok === false) console.log('[kybernos-vault] browser reattach failed (' + String(r.error ?? 'error') + ')')
        return r
      })
      .catch((e) => {
        const code = e !== null && e !== undefined && typeof e.code === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(e.code) ? e.code : 'error'
        try { console.log('[kybernos-vault] browser reattach failed (' + code + ')') } catch (x) { /* already gone */ }
        return null
      }))
    const seam = Object.freeze({ version: 2, dir, keySource: () => pickKeySource(), hands, browser, learnedToolNames })
    // Live feeds (Adaptive UI 1.2): the grants the owner approved, read by the card through a route. Kept in memory only: a restart ends them all.
    let feeds = null
    try {
      feeds = liveFeeds({ hands, log: (line) => console.log('[kybernos-vault] ' + line) })
    } catch (e) { feeds = null; console.log('[kybernos-vault] live feeds disabled: ' + String(e && e.message ? e.message : e)) }
    globalThis[Symbol.for('kybernos.vault')] = seam
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        disposed = true
        try { resumeStop.abort() } catch (e) { /* already aborted */ }
        try { resumeScheduler?.stop() } catch (e) { /* already stopped */ }
        try { current?.stop() } catch (e) { /* already gone */ }
        current = null
        if (globalThis[Symbol.for('kybernos.vault')] === seam) delete globalThis[Symbol.for('kybernos.vault')]
      }, 'kybernos-vault: seam and Hands')
    }
    // The vault relay (vault lot 2): this computer answers what the person's cloud computers ask of its vault. Not on a cloud computer (its vault is the person's computer's).
    let relay = null
    try {
      if (!onCloudComputer()) {
        const home = process.env.DSH_HOME || join(homedir(), '.dsh')
        relay = createRelayHost({ hands, dir, teamName: (id) => teamNameOf(home, id), log: (line) => console.log('[kybernos-vault] ' + line) })
        if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') {
          ctx.effect(() => {
            const timer = setInterval(() => { relay.tick().catch(() => {}) }, RELAY_POLL_MS)
            if (typeof timer.unref === 'function') timer.unref()
            return () => clearInterval(timer)
          }, 'kybernos-vault: relay of the cloud computers')
        }
      }
    } catch (e) { relay = null; console.log('[kybernos-vault] relay disabled: ' + String(e && e.message ? e.message : e)) }
    // Each half is mounted on its own: a failure in one never takes down the other, and never DSH itself.
    for (const [label, mount] of [['routes', (c, s) => mountRoutes(c, s, relay, feeds)], ['tools', (c, s) => mountTools(c, s, { feeds })]]) {
      try { mount(ctx, seam) } catch (e) { console.log('[kybernos-vault] ' + label + ' disabled: ' + String(e && e.message ? e.message : e)) }
    }
    // Resume an attachment the owner had left switched on before this host started (a relay lives only as long as its Hands process).
    // Nothing is started when Browser Use is off or not attached: the stored attach + enabled row is the consent.
    if (!disposed && !onCloudComputer()) {
      try { void resumeScheduler.wake() } catch (e) { /* never block plugin start */ }
    }
    return { seam }
  } catch (e) {
    console.log('[kybernos-vault] disabled: ' + String(e && e.message ? e.message : e))
    return null
  }
}

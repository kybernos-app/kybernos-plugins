// kybernos-vault — Hands operations on the dedicated browser (lot 4). The browser, its proxy and its relay belong to Hands: the host and the model only ever receive verdicts.
//
//   browserStatus     {}                                   -> { chrome: { found, path }, state, headed, restarts, exits: [{ at, code, signal, upMs }] (the last five ends of the browser), profile: boolean, relay: { connected, held }, proxy: { refused, allowed }, ownerWindow: boolean, reason? }
//                                                             starts nothing, and never holds a URL or a token
//   browserStart      { headed? }                          -> { state, headed, relayUrl }       starts the browser (Chrome over a pipe, the public-only proxy, the relay); a running one that
//                                                             fits is left alone; a different mode restarts it. `relayUrl` is what the model's Browser Use is attached to: it is new
//                                                             each time a browser is started, and it is given to the host only (owner profile), which writes it into Browser Use's config.
//   browserStop       {}                                   -> { state: 'stopped' }
//   browserForget     {}                                   -> { forgotten: true }               stops the browser and deletes its profile folder: every signed-in session is gone
//   browserSignin     { entryId, useId, task?, url? }      -> { stage, navigated, finalOrigin, documentChanged, note }
//                                                             the private fill (browser-fill.mjs) of a saved login into the page the model has open for that site (or `url`), through the
//                                                             one-use ledger: `running -> submitted`, or `not_entered` when it stopped before typing, or `uncertain` (never replayed).
//                                                             Codes: not_a_login, no_chrome, profile_in_use, crash_loop, no_page, no_form, origin_mismatch, form_not_post, action_origin, form_target,
//                                                             several_password_fields, submit_disabled, document_changed, origin_changed, no_field, nothing_to_fill + the checker's.
//   browserOwnerOpen  { url, task?, reason? }              -> { opened: true, origin }          a headed window on `url` for the OWNER to sign in by hand; the model's traffic is held meanwhile
//   browserOwnerSave  { name }                             -> { saved: true, entry } | { saved: false, duplicate: true }   reads what the owner typed in that window INSIDE Hands and saves it as a login
//   browserOwnerDone  {}                                   -> { done: true }                    releases the model, minimises the window; the session stays in the profile
//   browserHide       {}                                   -> { hidden: true }                  minimises the window
//
// `ctx.browser` (tests): `{ supervisor, proxy, relay, fill }` option bags, and `expose(service)`. `KYBERNOS_BROWSER_ALLOW` (a comma list of `host:port`) seeds the proxy's allowances.
import { appendFileSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createSupervisor, findChrome } from './browser-chrome.mjs'
import { MESSAGES, captureLogin, navigate, openPage, pickPage, privateFill } from './browser-fill.mjs'
import { startPublicProxy } from './browser-proxy.mjs'
import { createRelay } from './browser-relay.mjs'
import { check, entryOrigins, originOfUrl } from './vault-checker.mjs'
import { loginFingerprint } from './vault-store.mjs'
import { normalizeOrigin } from './vault-origin.mjs'
import { UseError } from './vault-uses.mjs'
import { callerLabel, callerOf } from './vault-access.mjs'

export const BROWSER_OPS = ['browserStatus', 'browserStart', 'browserStop', 'browserForget', 'browserSignin', 'browserOwnerOpen', 'browserOwnerSave', 'browserOwnerDone', 'browserHide']
/** The operations that wait for a page or a process: served beside the others (hands-server.mjs). */
export const BROWSER_LONG_OPS = BROWSER_OPS.filter((o) => o !== 'browserStatus')

const OWNER_HOLD_MS = 15 * 60_000
const fail = (code, message) => Object.assign(new Error(message), { code })
const notEntered = (message, code) => new UseError(message, code, true)
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const LOG_MAX = 64 * 1024

export function makeBrowserOps (ctx) {
  const opts = isObj(ctx.browser) ? ctx.browser : {}
  const profileDir = join(ctx.dir, 'browser', 'profile')
  const logFile = join(ctx.dir, 'browser', 'chrome.log') // one line per end of the browser (how, after how long): the only trace when it stops by itself. Never a value; it survives « forget ».
  const chromeLog = (line) => {
    try {
      mkdirSync(join(ctx.dir, 'browser'), { recursive: true, mode: 0o700 })
      let size = 0
      try { size = statSync(logFile).size } catch (e) { /* no file yet */ }
      if (size > LOG_MAX) writeFileSync(logFile, '', { mode: 0o600 })
      appendFileSync(logFile, new Date().toISOString() + ' ' + String(line).slice(0, 300) + '\n', { mode: 0o600 })
    } catch (e) { /* a log line is never worth a call */ }
  }
  let proxy = null
  let relay = null
  let sup = null
  let starting = Promise.resolve()
  let owner = null // { targetId, origin }: the window the owner signs in by hand
  const allowList = () => String(process.env.KYBERNOS_BROWSER_ALLOW ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '')

  /** Start whatever is not running. Returns `{ relayUrl }`. One start at a time. */
  function ensure ({ headed = false } = {}) {
    const run = async () => {
      if (proxy === null) proxy = await startPublicProxy({ allow: allowList(), ...(opts.proxy ?? {}) })
      if (relay === null) relay = createRelay({ log: () => {}, ...(opts.relay ?? {}) })
      if (sup === null) {
        sup = createSupervisor({
          dir: profileDir, proxy: () => proxy.host, wrap: (pipe) => relay.connectPipe(pipe), onGone: () => { owner = null; relay.pipeGone() }, log: chromeLog, ...(opts.supervisor ?? {})
        })
      }
      const st = sup.status()
      const fits = st.state === 'running' && st.headed === headed
      try { await sup.start({ headed }) } catch (e) { throw fail(e.code ?? 'chrome_failed', e.message) }
      if (typeof opts.expose === 'function') opts.expose({ supervisor: sup, relay, proxy })
      if (!fits) await relay.rotate(); else await relay.listen()
      return { relayUrl: relay.url }
    }
    starting = starting.then(run, run)
    return starting
  }

  async function status () {
    const st = sup?.status() ?? { state: 'stopped', reason: null, headed: false, restarts: 0, path: null }
    let path = st.path
    if (path === null) { try { path = (opts.supervisor?.find ?? findChrome)() } catch (e) { path = null } }
    const { existsSync } = await import('node:fs')
    return {
      chrome: { found: path !== null, path },
      state: st.state, reason: st.reason?.message ?? null, reasonCode: st.reason?.code ?? null, headed: st.headed, restarts: st.restarts, exits: (st.exits ?? []).map((x) => ({ at: x.at, code: x.code, signal: x.signal, upMs: x.upMs })),
      profile: existsSync(profileDir),
      relay: { connected: relay?.connected() ?? false, held: relay?.held ?? false },
      proxy: { refused: proxy?.log.counts.refused ?? 0, allowed: proxy?.allowed() ?? [] },
      ownerWindow: owner !== null
    }
  }

  ctx.browserInternals = { cdp: () => sup?.cdp ?? null, relay: () => relay, ensure, headed: () => sup?.status().headed === true } // what the payment operations (hands-ops-pay.mjs) and the live view (hands-ops-view.mjs) need of this browser

  const need = (v, what) => { if (typeof v !== 'string' || v === '') throw fail('bad_params', what + ' is needed.') }

  async function minimise (targetId) {
    try {
      const cdp = sup?.cdp
      if (!cdp) return
      const { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId })
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } })
    } catch (e) { /* headless has no window: nothing to hide */ }
  }

  return {
    async browserStatus () { return status() },

    async browserStart ({ headed } = {}) {
      const { relayUrl } = await ensure({ headed: headed === true })
      const st = sup.status()
      return { state: st.state, headed: st.headed, relayUrl }
    },

    async browserStop () {
      owner = null
      if (sup !== null) await sup.stop()
      relay?.release()
      relay?.close()
      relay = null
      proxy?.close()
      proxy = null
      sup = null
      return { state: 'stopped' }
    },

    async browserForget () {
      await this.browserStop()
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
      ;(await ctx.vault()).record('browser_forget')
      return { forgotten: true }
    },

    async browserSignin (params = {}) {
      if (params.caller?.via === 'automation') throw fail('held', 'Automated sign-in is unavailable.')
      need(params.entryId, 'An entry id')
      if (typeof params.useId !== 'string' || params.useId.length < 8 || params.useId.length > 200) throw fail('bad_request', 'A use id of 8 to 200 characters is required.')
      if (params.task !== undefined && (typeof params.task !== 'string' || params.task.length > 200)) throw fail('bad_request', 'The task must be text of at most 200 characters.')
      if (params.url !== undefined && typeof params.url !== 'string') throw fail('bad_request', 'The address must be text.')
      const task = params.task ?? null
      const vault = await ctx.vault()
      const uses = await ctx.uses()
      // The ledger line names the site: the address given, else the first site the entry is saved for (the page the model has open is chosen among those).
      let origin = null
      try { origin = new URL(params.url ?? '').origin } catch (e) { origin = entryOrigins(vault.list().find((x) => x.id === params.entryId))[0] ?? null }
      return uses.run({ id: params.useId, kind: 'signin', origin, itemId: params.entryId, task }, async () => {
        const verdict = check({ entries: vault.list(), entryId: params.entryId, url: params.url, caller: callerOf(params.caller) })
        if (verdict.ok !== true) throw notEntered(verdict.reason.en, verdict.code)
        const entry = verdict.entry
        if (entry.kind !== 'login') throw notEntered('Only a login can be used to sign in.', 'not_a_login')
        const origins = entryOrigins(entry)
        try { await ensure({ headed: sup?.status().headed === true }) } catch (e) { throw notEntered(e.message, e.code ?? 'browser_unavailable') }
        const cdp = sup.cdp
        if (cdp === null) throw notEntered('The browser is not running.', 'browser_unavailable')
        let picked
        try { picked = await pickPage(cdp, { origins, url: params.url, skip: (t) => relay.isHidden(t) }) } catch (e) { throw notEntered('The browser could not be asked for its pages.', 'browser_unavailable') }
        if (picked.reason !== undefined) throw notEntered(MESSAGES.no_page, 'no_page')
        let pg
        let result
        let held = false
        try {
          pg = await openPage(cdp, picked.targetId)
          if (picked.navigated) await navigate(pg, picked.url)
          await relay.hold(120_000)
          held = true
          result = await privateFill(pg, {
            origins, ...(opts.fill ?? {}),
            values: () => vault.withSecret(entry.id, { purpose: 'sign in to ' + (verdict.origin ?? origins[0] ?? ''), task, by: callerLabel(callerOf(params.caller)) }, (s) => ({ username: s.username, password: s.password }))
          })
        } catch (e) {
          if (e instanceof UseError) throw e
          throw e // the page was being driven: if it got as far as typing, the ledger says « uncertain »
        } finally {
          if (held) relay.release()
          if (pg !== undefined) await pg.detach().catch(() => {})
        }
        if (result.ok !== true) {
          if (result.reason === 'error') throw new Error(result.message) // it may have been sent: uncertain, never replayed
          throw notEntered(result.message, result.reason)
        }
        vault.record('signin', { item: entry, origin: result.finalOrigin ?? origins[0], task, reason: result.navigated ? 'navigated' : 'stayed' })
        return {
          stage: result.stage, navigated: result.navigated, finalOrigin: result.finalOrigin, documentChanged: result.documentChanged,
          note: result.stage === 'username'
            ? 'The user name step was sent. Look at the page: when it asks for the password, call this tool again.'
            : (result.navigated
              ? 'The form was sent and the browser followed it. That is not proof that the sign-in worked: look at the page.'
              : 'The page stayed where it was (a wrong password, a code to enter, or a check of the site). Nothing is left typed. Look at the page before trying anything again.')
        }
      })
    },

    async browserOwnerOpen ({ url, task, reason } = {}) {
      need(url, 'An address')
      const o = originOfUrl(url)
      if (o.ok !== true) throw fail('bad_url', o.reason.en)
      await ensure({ headed: true })
      const cdp = sup.cdp
      if (cdp === null) throw fail('browser_unavailable', 'The browser is not running.')
      const { targetId } = await cdp.send('Target.createTarget', { url: o.url })
      owner = { targetId, origin: o.origin }
      try { await cdp.send('Page.bringToFront', {}, (await cdp.send('Target.attachToTarget', { targetId, flatten: true })).sessionId) } catch (e) { /* a window that cannot come to the front is still there */ }
      await relay.hold(OWNER_HOLD_MS)
      ;(await ctx.vault()).record('signin_self', { origin: o.origin, task: typeof task === 'string' ? task.slice(0, 200) : null, reason: typeof reason === 'string' ? reason.slice(0, 200) : null })
      return { opened: true, origin: o.origin }
    },

    async browserOwnerSave ({ name } = {}) {
      need(name, 'A name')
      if (owner === null || sup?.cdp === null || sup?.cdp === undefined) throw fail('no_window', 'No sign-in window is open. Open one first.')
      const pg = await openPage(sup.cdp, owner.targetId)
      let got
      try { got = await captureLogin(pg) } finally { await pg.detach().catch(() => {}) }
      if (got.reason !== undefined) throw fail(got.reason, got.reason === 'nothing_typed' ? 'Nothing is typed in the window yet: type your user name and password there first, then save.' : 'The window shows several password fields: save the login from a plain sign-in page.')
      if (got.username === '') throw fail('no_username', 'No user name was found next to the password. Type it in the window first.')
      let origin
      try { origin = normalizeOrigin(got.origin) } catch (e) { throw fail('bad_origin', e.message) }
      const vault = await ctx.vault()
      if (vault.loginFingerprints().has(loginFingerprint(origin, got.username, got.password))) return { saved: false, duplicate: true }
      const entry = await vault.add({ kind: 'login', name, origins: [origin], secret: { username: got.username, password: got.password } })
      return { saved: true, entry: { id: entry.id, name: entry.name, origins: entry.origins } }
    },

    async browserOwnerDone () {
      const o = owner
      owner = null
      relay?.release()
      if (o !== null) {
        await minimise(o.targetId)
        ;(await ctx.vault()).record('signin_self_done', { origin: o.origin })
      }
      return { done: true }
    },

    async browserHide () {
      const targets = sup?.cdp ? (await sup.cdp.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page') : []
      for (const t of targets) await minimise(t.targetId)
      return { hidden: true }
    }
  }
}

// kybernos-vault — the host's side of the dedicated browser (lot 4, sub-step 6). Hands owns the browser, its proxy and its relay; this file joins them to the model's Browser Use:
//
//   connect()      start the browser (in the mode it already has), then point Browser Use at the relay and switch it on. Idempotent: the relay's address changes each time a browser is
//                  started, so a connect after a restart rewrites it. `{ ok, browserUse: 'on' | 'unavailable', changed, message? }`: a Browser Use that cannot be wired (not installed, no
//                  profile) never stops the browser itself from being used by the vault.
//   disconnect()   switch Browser Use off again (the browser stays: the sessions in it are the owner's). Browser Use costs the model tokens in every turn, so it is on only when a task needs it.
//   forget()       switch Browser Use off, stop the browser and delete its profile folder (every signed-in session is gone).
//   status()       what the Settings page shows: the browser's state (Hands) and what the profile says about Browser Use. Starts nothing, never holds an address or a token.
//   ownerOpen / ownerSave / ownerDone / hide   the owner's own window (Hands does the work; the typed values never leave it).
//
// `hands()` resolves to the Hands client (owner profile); `wiring` is browser-use-wiring.mjs (a test passes a fake: nothing here touches a profile by itself).
import * as realWiring from './browser-use-wiring.mjs'

const why = (e) => String(e && e.message ? e.message : e)

export function createBrowserHost ({ hands, wiring = realWiring, log = () => {} } = {}) {
  const say = (line) => { try { log(line) } catch (e) { /* a log line is never worth a call */ } }
  const call = async (op, params, options) => (await hands()).call(op, params, options)

  async function status () {
    let browser
    try { browser = await call('browserStatus', {}, { timeoutMs: 10_000 }) } catch (e) { browser = { state: 'unavailable', error: String(e && e.code ? e.code : 'error'), message: why(e) } }
    let use
    try { use = wiring.wiringState() } catch (e) { use = { ok: false, error: 'unreadable' } }
    return { ok: true, browser, browserUse: use }
  }

  async function connect () {
    const st = await call('browserStatus', {}, { timeoutMs: 10_000 })
    const started = await call('browserStart', { headed: st.state === 'running' && st.headed === true }, { timeoutMs: 60_000 })
    let w
    try { w = wiring.wireBrowserUse({ endpoint: started.relayUrl, enable: true }) } catch (e) { w = { ok: false, error: 'error', message: why(e) } }
    if (w.ok !== true) {
      say('Browser Use was not switched on: ' + (w.error ?? 'error'))
      return { ok: true, browserUse: 'unavailable', changed: false, message: w.message ?? 'Browser Use could not be switched on.' }
    }
    return { ok: true, browserUse: 'on', changed: w.changed === true, state: started.state, headed: started.headed }
  }

  async function disconnect () {
    let w
    try { w = wiring.unwireBrowserUse() } catch (e) { w = { ok: false, error: 'error', message: why(e) } }
    if (w.ok !== true && w.error !== 'not_mounted') return { ok: false, error: w.error ?? 'error', message: w.message ?? 'Browser Use could not be switched off.' }
    return { ok: true, browserUse: 'off', changed: w.changed === true }
  }

  async function forget () {
    const off = await disconnect()
    await call('browserForget', {}, { timeoutMs: 60_000 })
    return { ok: true, forgotten: true, browserUse: off.ok === true ? 'off' : 'unknown' }
  }

  return {
    status, connect, disconnect, forget,
    ownerOpen: (params) => call('browserOwnerOpen', params, { timeoutMs: 60_000 }),
    ownerSave: (params) => call('browserOwnerSave', params, { timeoutMs: 30_000 }),
    ownerDone: () => call('browserOwnerDone', {}, { timeoutMs: 30_000 }),
    hide: () => call('browserHide', {}, { timeoutMs: 15_000 })
  }
}

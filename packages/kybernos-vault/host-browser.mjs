// kybernos-vault — the host's side of the dedicated browser (lot 4, sub-step 6). Hands owns the browser, its proxy and its relay; this file joins them to the model's Browser Use:
//
//   connect()      start the browser (in the mode it already has), then point Browser Use at the relay and switch it on. Idempotent: the relay's address changes each time a browser is
//                  started, so a connect after a restart rewrites it. `{ ok, browserUse: 'on' | 'unavailable', changed, message? }`: a Browser Use that cannot be wired (not installed, no
//                  profile) never stops the browser itself from being used by the vault.
//   resumeAttached() when the profile ALREADY says attach, switched on and Vault-owned (the owner left it so), start the browser/relay and swap the endpoint under a
//                  compare-and-swap. It never enables a row; a changed/aborted profile or a failed relay leaves it untouched or switches it off (fail closed, only when unchanged).
//   disconnect()   switch Browser Use off again (the browser stays: the sessions in it are the owner's). Browser Use costs the model tokens in every turn, so it is on only when a task needs it.
//   forget()       switch Browser Use off, stop the browser and delete its profile folder (every signed-in session is gone).
//   status()       what the Settings page shows: the browser's state (Hands) and what the profile says about Browser Use. Starts nothing, never holds an address or a token.
//   view(name, params)   the live view of the right pane (hands-ops-view.mjs): list, open, frame, act, close.
//   ownerOpen / ownerSave / ownerDone / hide   the owner's own window (Hands does the work; the typed values never leave it).
//
// `hands()` resolves to the Hands client (owner profile); `wiring` is browser-use-wiring.mjs (a test passes a fake: nothing here touches a profile by itself).
import * as realWiring from './browser-use-wiring.mjs'

const why = (e) => String(e && e.message ? e.message : e)
const stopped = (signal) => signal !== undefined && signal !== null && signal.aborted === true
const stoppedError = () => Object.assign(new Error('Reattach stopped.'), { code: 'disposed' })
const untilStopped = (promise, signal) => {
  if (signal === undefined || signal === null) return promise
  if (signal.aborted) {
    Promise.resolve(promise).catch(() => {})
    return Promise.reject(stoppedError())
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      fn(value)
    }
    const onAbort = () => finish(reject, stoppedError())
    signal.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(promise).then(
      (value) => finish(resolve, value),
      (error) => finish(reject, signal.aborted ? stoppedError() : error)
    )
  })
}

export function createBrowserHost ({ hands, wiring = realWiring, log = () => {} } = {}) {
  const say = (line) => { try { log(line) } catch (e) { /* a log line is never worth a call */ } }
  const call = async (op, params, options) => {
    const client = await hands()
    if (stopped(options?.signal)) throw stoppedError()
    return client.call(op, params, options)
  }

  async function status () {
    let browser
    try { browser = await call('browserStatus', {}, { timeoutMs: 10_000 }) } catch (e) { browser = { state: 'unavailable', error: String(e && e.code ? e.code : 'error'), message: why(e) } }
    let use
    try { use = wiring.wiringState() } catch (e) { use = { ok: false, error: 'unreadable' } }
    return { ok: true, browser, browserUse: use }
  }

  const startServer = async (signal) => {
    if (stopped(signal)) throw stoppedError()
    const st = await untilStopped(call('browserStatus', {}, { timeoutMs: 10_000, signal }), signal)
    if (stopped(signal)) throw stoppedError()
    return untilStopped(call('browserStart', { headed: st.state === 'running' && st.headed === true }, { timeoutMs: 60_000, signal }), signal)
  }

  async function connect () {
    const started = await startServer()
    let w
    try { w = wiring.wireBrowserUse({ endpoint: started.relayUrl, enable: true }) } catch (e) { w = { ok: false, error: 'error', message: why(e) } }
    if (w.ok !== true) {
      say('Browser Use was not switched on: ' + (w.error ?? 'error'))
      return { ok: true, browserUse: 'unavailable', changed: false, message: w.message ?? 'Browser Use could not be switched on.' }
    }
    return { ok: true, browserUse: 'on', changed: w.changed === true, state: started.state, headed: started.headed }
  }

  /**
   * Restore a Vault attachment the owner had left switched on before a restart.
   * Consent is the stored profile state itself: Vault-owned marker, mounted, attach, not disabled (never a disabled, launch-mode or arbitrary hand-written attach row).
   * The relay address is per process, so a fresh relay is started WITHOUT enabling anything and the endpoint is swapped with a compare-and-swap against the snapshot.
   * If the profile changed meanwhile (off, forget, endpoint replacement), a newer Hands generation appeared, or the plugin was disposed, the newer state wins and nothing is written.
   * On failure, a still-unchanged stale attachment is switched off (fail closed); if that CAS write fails, the result says so and never claims it was disabled.
   */
  async function resumeAttached ({ signal, isCurrent } = {}) {
    const aborted = () => stopped(signal)
    const superseded = () => typeof isCurrent === 'function' && isCurrent() === false
    const skipped = { ok: true, skipped: true }
    const failed = (error, switchedOff, message) => ({ ok: false, error, browserUse: 'unavailable', switchedOff, message })
    let snap
    try { snap = typeof wiring.wiringSnapshot === 'function' ? wiring.wiringSnapshot() : null } catch (e) { snap = null }
    if (snap === null || snap === undefined || snap.ok !== true || snap.installed !== true || snap.mounted !== true ||
        snap.mode !== 'attach' || snap.attached !== true || snap.disabled !== false || snap.owned !== true ||
        typeof snap.endpoint !== 'string' || snap.endpoint === '') return skipped
    if (aborted()) return failed('disposed', false, 'Reattach stopped before it started; Browser Use was not changed.')
    if (superseded()) return failed('superseded', false, 'A newer Hands generation owns the attachment; nothing was written.')
    const expect = { mounted: true, mode: 'attach', endpoint: snap.endpoint, disabled: false, owned: true }
    const failClosed = (error, detail) => {
      if (aborted()) return failed('disposed', false, 'Reattach stopped; Browser Use was not changed.')
      if (superseded()) return failed('superseded', false, 'A newer Hands generation appeared meanwhile; left as it is.')
      let off
      try { off = wiring.unwireBrowserUse({ expect }) } catch (e) { off = { ok: false, error: 'error' } }
      if (off !== null && off !== undefined && off.ok === true) {
        return failed(error, off.changed === true, detail + (off.changed === true ? ' Browser Use was switched off.' : ' Browser Use is off.'))
      }
      if (off !== null && off !== undefined && off.error === 'changed') return failed('superseded', false, 'Browser Use changed meanwhile; left as it is.')
      return failed(error, false, detail + ' Browser Use was not changed.')
    }
    let started
    try { started = await startServer(signal) } catch (e) { return failClosed('reattach_failed', 'The dedicated browser could not start.') }
    if (aborted()) return failed('disposed', false, 'Reattach stopped; Browser Use was not changed.')
    if (superseded()) return failed('superseded', false, 'A newer Hands generation appeared meanwhile; nothing was written.')
    if (started === null || started === undefined || typeof started.relayUrl !== 'string' || started.relayUrl === '') {
      return failClosed('reattach_failed', 'The dedicated browser returned no relay.')
    }
    let w
    // enable: false leaves the switch untouched; the snapshot already proved it was on. The CAS refuses if it changed meanwhile.
    try { w = wiring.wireBrowserUse({ endpoint: started.relayUrl, enable: false, expect }) } catch (e) { w = { ok: false, error: 'error' } }
    if (w !== null && w !== undefined && w.ok === true) return { ok: true, browserUse: 'on', changed: w.changed === true, state: started.state, headed: started.headed }
    if (w !== null && w !== undefined && w.error === 'changed') return failed('superseded', false, 'Browser Use changed meanwhile; left as it is.')
    return failClosed('reattach_failed', 'The relay endpoint could not be rewritten.')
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

  const VIEW = { list: ['viewList', 15_000], open: ['viewOpen', 60_000], frame: ['viewFrame', 30_000], act: ['viewAct', 30_000], close: ['viewClose', 15_000] }

  return {
    view: (name, params) => call(VIEW[name][0], params, { timeoutMs: VIEW[name][1] }),
    status, connect, resumeAttached, disconnect, forget,
    ownerOpen: (params) => call('browserOwnerOpen', params, { timeoutMs: 60_000 }),
    ownerSave: (params) => call('browserOwnerSave', params, { timeoutMs: 30_000 }),
    ownerDone: () => call('browserOwnerDone', {}, { timeoutMs: 30_000 }),
    hide: () => call('browserHide', {}, { timeoutMs: 15_000 })
  }
}

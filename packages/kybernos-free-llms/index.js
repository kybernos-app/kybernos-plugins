// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-free-llms — host: retires the old OpenCode free gateway.
//
// Until 2026-12-07 this half mounted a local gateway (/free-llms/v1/*) that made DSH's requests look like the OpenCode tool's so
// that OpenCode Zen's free tier would answer. OpenCode's terms keep those models to its own tool (and the tier answered 429/403
// anyway), so the owner had it removed (2026-12-07). The free models now come from Kybernos Cloud (the panel, client.js) and from
// the person's own free keys (kybernos-models, « Free with your own key »).
//
// What is left here: once after boot, the `opencode-free` route an earlier version wrote into the person's settings is removed (it
// points at a gateway that no longer exists, so every turn on it would fail), and the marker file says so. A route this bundle
// never wrote (no marker) is not touched.
// ═══════════════════════════════════════════════════════════════════════════
import { readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises'
import { retireDecision, retiredState, OLD_ROUTE } from './retire.mjs'

let hostCtx = null
let injectedSettings = null
/** The settings service: the one injected (the core bundle's way), else the context's own lookup (this bundle's earlier way). */
const settingsService = () => {
  if (injectedSettings !== null && injectedSettings !== undefined) return injectedSettings
  if (hostCtx === null || typeof hostCtx.get !== 'function') return null
  try { const svc = hostCtx.get('settings'); return svc === undefined ? null : svc } catch (e) { return null }
}

// ── the marker an earlier version wrote (~/.dsh/kybernos/free-llms.json) ───
const stateFile = () => {
  const home = process.env.DSH_HOME || (process.env.HOME ? process.env.HOME + '/.dsh' : null)
  return home === null ? null : home + '/kybernos/free-llms.json'
}
const readState = async () => {
  const path = stateFile()
  if (path === null) return null
  try { const parsed = JSON.parse(await readFile(path, 'utf8')); return parsed !== null && typeof parsed === 'object' ? parsed : null } catch (e) { return null }
}
/** Atomic write (a temporary file renamed over it): a cut leaves the previous marker, never a truncated one. */
const writeState = async (state) => {
  const path = stateFile()
  if (path === null) return false
  const tmp = path + '.tmp-' + process.pid + '-' + Date.now()
  try {
    await mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true })
    await writeFile(tmp, JSON.stringify(state, null, 2) + '\n')
    await rename(tmp, path)
    return true
  } catch (e) {
    try { await rm(tmp, { force: true }) } catch (e2) { /* nothing to clean */ }
    return false
  }
}

/** One attempt: 'nothing' (never wired, or already retired), 'retired', or why it could not be done yet. */
export const retireOnce = async () => {
  const state = await readState()
  if (retireDecision(state) !== 'retire') return 'nothing'
  const svc = settingsService()
  if (svc === null || typeof svc.mutate !== 'function') return 'settings_absent'
  try { await svc.mutate('llm-pi-ai', [{ op: 'unset', path: ['providers', OLD_ROUTE] }], undefined) } catch (e) { return 'settings_refused' }
  return (await writeState(retiredState(state, new Date()))) ? 'retired' : 'state_not_saved'
}

export function apply(ctx) {
  try {
    hostCtx = ctx
    try { ctx.inject(['settings'], (c) => { injectedSettings = c.settings }) } catch (e) { /* the lookup above is the fallback */ }
    // The settings service can be a moment late at boot: a failed attempt is tried again, three times at most.
    ctx.effect(() => {
      const delays = [10000, 60000, 300000]
      let attempt = 0
      let timer = null
      const arm = () => {
        timer = setTimeout(() => {
          retireOnce().then((outcome) => {
            if (outcome !== 'nothing' && outcome !== 'retired' && attempt < delays.length - 1) { attempt += 1; arm() }
          }).catch(() => { if (attempt < delays.length - 1) { attempt += 1; arm() } })
        }, delays[attempt])
        if (typeof timer.unref === 'function') timer.unref()
      }
      arm()
      return () => { if (timer !== null) clearTimeout(timer) }
    }, 'free-llms: retire the old opencode-free route')
  } catch (bootError) {
    try { console.error('[kybernos-free-llms] host could not start', bootError) } catch (e2) { /* no console */ }
  }
}

// kybernos-guard — host entry: deterministic Pass 1 security guard for DSH tools.
// Never stops DSH from starting; every hook and route disposes cleanly on unload.
import { homedir } from 'node:os'
import { join } from 'node:path'
import { STEPS_TOOL } from './computer-steps.mjs'
import { execFile } from 'node:child_process'
import { readFront, readIdle, readRunning } from './computer-instant.mjs'
import { createGuardEngine, mountGuardHooks, mountRoutes, publishGuardSeam } from './guard-host.mjs'

export const name = 'kybernos-guard'

const guardDir = () => join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', 'guard')

export function apply (ctx) {
  try {
    // The screen of a cloud computer comes under the Computer use rules only where the computer says so: off, its calls go through kybernos-cloud's own questions alone, as before.
    const engine = createGuardEngine({ dir: guardDir(), screenGuard: process.platform === 'linux' && process.env.KYBERNOS_COMPUTER_GUARD === 'on' })
    if (process.platform === 'darwin') engine.runningApps = () => new Promise((resolve, reject) => { execFile('/usr/bin/lsappinfo', ['list'], { timeout: 500, maxBuffer: 4e6 }, (e, out) => { const apps = e ? [] : readRunning(out); if (apps.length === 0) reject(e || new Error('none')); else resolve(apps) }) })
    if (process.platform === 'darwin') {
      const ask = (args) => new Promise((resolve, reject) => { execFile('/usr/bin/lsappinfo', args, { timeout: 500 }, (e, out) => (e ? reject(e) : resolve(String(out).trim()))) })
      engine.frontApp = async () => { const front = await ask(['front']); return front === '' ? null : readFront(await ask(['info', '-only', 'bundleid', front])) } // about 10 ms, asked around each Computer use call
      engine.idleMs = () => new Promise((resolve, reject) => { execFile('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4', '-r', '-k', 'HIDIdleTime'], { timeout: 500, maxBuffer: 4e6 }, (e, out) => (e ? reject(e) : resolve(readIdle(out)))) }) // a duration, never what was typed
    }
    publishGuardSeam(engine)

    const startHooks = () => mountGuardHooks(ctx, engine)
    if (ctx !== null && ctx !== undefined && typeof ctx.effect === 'function') {
      ctx.effect(startHooks, 'kybernos-guard: tool hooks')
    } else {
      startHooks()
    }

    // Several Computer use steps in one call. `computerUse` is there only while the person has the switch on, so the tool comes and goes with it.
    if (ctx !== null && ctx !== undefined && typeof ctx.inject === 'function') {
      ctx.inject(['computerUse', 'tools'], (host) => {
        if (process.platform === 'linux') return // computer_do works with the engine's own driver, which Linux does not have: there the tool could only fail
        try { host.tools.register(engine.mountSteps(host.tools)) } catch (e) { console.log('[kybernos-guard] ' + STEPS_TOOL + ' not registered: ' + String(e && e.message ? e.message : e)) }
      })
    }

    const startRoutes = (webServer) => {
      if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') return () => {}
      try {
        const off = mountRoutes(webServer, engine)
        console.log('[kybernos-guard] active (mode: ' + engine.getSettings().mode + ', routes /kybernos-guard/* mounted)')
        return off
      } catch (e) {
        console.log('[kybernos-guard] routes not mounted: ' + String(e && e.message ? e.message : e))
        return () => {}
      }
    }

    if (ctx !== null && ctx !== undefined) {
      const ws = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
      if (ws !== undefined) {
        if (typeof ctx.effect === 'function') ctx.effect(() => startRoutes(ws), 'kybernos-guard: routes')
        else startRoutes(ws)
      } else if (typeof ctx.inject === 'function') {
        ctx.inject(['webServer'], (host) => {
          const s = host && typeof host.get === 'function' ? host.get('webServer') : (host && host.webServer)
          if (typeof host.effect === 'function') host.effect(() => startRoutes(s), 'kybernos-guard: routes')
          else startRoutes(s)
        })
      }
    }
    return { engine }
  } catch (e) {
    console.log('[kybernos-guard] disabled: ' + String(e && e.message ? e.message : e))
    return null
  }
}

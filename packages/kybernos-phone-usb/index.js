// kybernos-phone-usb: control an Android phone connected over USB (ADB). Host half: host.mjs.
// Zero engine patches: mounts guarded web-server routes, a conditional system prompt note, and agent tools.
import { createHost, handlerOf, kbFenced } from './host.mjs'
import { createTools, promptText } from './tools.mjs'
import { chatIdOfContext, isChatId } from './identity.mjs'

export const name = 'kybernos-phone-usb'

const part = (what, fn) => {
  try { return fn() } catch (e) {
    console.error('[kybernos-phone-usb] ' + what + ': ' + String((e && e.message) || e))
    return undefined
  }
}
const textResult = (text) => [{ type: 'text', text }]

/** The host seam consumed by workspace_device's one-shot phone capture. Every call is chat-scoped. */
export const createWorkspacePhoneSeam = (runtime) => ({
  selected: (sessionId) => (isChatId(sessionId) ? runtime.chosenSerial(sessionId) : null),
  lease: (sessionId) => {
    if (!isChatId(sessionId)) return null
    const serial = runtime.chosenSerial(sessionId)
    return serial === null ? null : runtime.leaseOf(sessionId, serial)
  },
  async screenshot (serial, signal, sessionId) {
    if (!isChatId(sessionId) || !serial || signal?.aborted || serial !== runtime.chosenSerial(sessionId)) throw new Error('unavailable')
    if (await runtime.requireChosen(sessionId, signal) !== serial || signal?.aborted || serial !== runtime.chosenSerial(sessionId)) throw new Error('unavailable')
    const lease = runtime.leaseOf(sessionId, serial)
    if (lease === null) throw new Error('unavailable')
    const shot = await runtime.adb.screenshot(serial, { signal })
    if (signal?.aborted || serial !== runtime.chosenSerial(sessionId)) throw new Error('unavailable')
    if (await runtime.recheckLease(lease, signal) !== serial) throw new Error('unavailable')
    runtime.bump('screenshots')
    return shot.buffer
  },
})

export function apply (ctx) {
  part('disabled', () => {
    let workingDirectory = null
    const host = createHost({
      approval: () => { try { return ctx.get('approval') ?? null } catch { return null } },
    })
    // The workspace consent card can request just one frame, never a command or a new selection.
    part('workspace screenshot', () => {
      const key = Symbol.for('kybernos.workspacePhone')
      const phone = createWorkspacePhoneSeam(host.runtime)
      ctx.effect(() => {
        globalThis[key] = phone
        return () => { if (globalThis[key] === phone) delete globalThis[key] }
      }, 'kybernos-phone-usb: workspace single frame')
    })
    const folderOf = async (exec) => {
      try {
        if (workingDirectory === null || typeof workingDirectory.ensure !== 'function') return null
        const dir = await workingDirectory.ensure(exec.agent, exec.signal)
        return typeof dir === 'string' && dir !== '' ? dir : null
      } catch { return null }
    }

    part('routes', () => ctx.inject(['webServer'], (scope) => {
      const server = kbFenced(scope.webServer)
      for (const route of host.routes) {
        ctx.effect(() => server.register({ kind: 'exact', path: route.path, handler: handlerOf(route) }), 'kybernos-phone-usb: route ' + route.path)
      }
    }))
    part('working folder', () => ctx.inject(['workingDirectory'], (scope) => { workingDirectory = scope.workingDirectory }))
    part('prompt', () => ctx.inject(['systemPrompt'], (scope) => {
      scope.systemPrompt.context({
        name: 'kybernos:phone-usb',
        order: 8750,
        text: (context) => { try { return promptText(host.runtime.chosenSerial(chatIdOfContext(context))) } catch { return '' } },
      })
    }))
    // Registered with the plugin so open chats immediately see the tools once a phone is chosen;
    // with no device selected, every tool refuses cleanly and touches nothing.
    part('tools', () => ctx.inject(['tools'], (scope) => {
      for (const tool of createTools({ runtime: host.runtime, folderOf, textResult })) {
        scope.tools.register(tool)
      }
    }))
  })
}

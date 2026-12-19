// kybernos-remote-computers: the heavy work of a chat on the company's own servers (E2B, online or self-hosted; OpenSandbox, with GPU and memory). Host half: host.mjs.
// No engine patch: web-server routes, a prompt section and tools. Every part is mounted apart, so that a missing service only loses its part and DSH always starts.
import { chatOf, createHost, handlerOf } from './host.mjs'
import { createTools, promptText } from './tools.mjs'

export const name = 'kybernos-remote-computers'

const part = (what, fn) => { try { return fn() } catch (e) { console.error('[kybernos-remote-computers] ' + what + ': ' + String((e && e.message) || e)); return undefined } }
const textResult = (text) => [{ type: 'text', text }]

export function apply (ctx) {
  part('disabled', () => {
    let workingDirectory = null
    let syncTools = () => {}
    const host = createHost({
      credentials: () => { try { return ctx.get('credentials') ?? null } catch (e) { return null } },
      onServers: () => syncTools(),
    })
    const hasServers = () => host.store.get().servers.length > 0
    const folderOf = async (exec) => {
      try { const dir = await workingDirectory.ensure(exec.agent, exec.signal); return typeof dir === 'string' && dir !== '' ? dir : null } catch (e) { return null }
    }

    part('routes', () => ctx.inject(['webServer'], (scope) => {
      for (const route of host.routes) ctx.effect(() => scope.webServer.register({ kind: 'exact', path: route.path, handler: handlerOf(route) }), 'kybernos-remote-computers: route ' + route.path)
    }))
    part('working folder', () => ctx.inject(['workingDirectory'], (scope) => { workingDirectory = scope.workingDirectory }))
    part('prompt', () => ctx.inject(['systemPrompt'], (scope) => {
      scope.systemPrompt.context({ name: 'kybernos:remote-computer', order: 8700, text: () => { try { return promptText(host.runtime.chosen()) } catch (e) { return '' } } })
    }))
    // A person with no server connected pays no token for tools they cannot use.
    part('tools', () => ctx.inject(['tools'], (scope) => {
      let off = null
      syncTools = () => part('tools', () => {
        if (hasServers() && off === null) off = createTools({ runtime: host.runtime, chatOf: (exec) => chatOf(ctx, exec), folderOf, textResult }).map((tool) => scope.tools.register(tool))
        else if (!hasServers() && off !== null) { for (const dispose of off) if (typeof dispose === 'function') dispose(); off = null }
      })
      syncTools()
    }))
    ctx.effect(() => {
      let running = false
      const timer = setInterval(() => {
        if (running || host.store.get().computers.length === 0) return
        running = true
        host.runtime.tick().catch(() => {}).finally(() => { running = false })
      }, 60000)
      timer.unref?.()
      return () => clearInterval(timer)
    }, 'kybernos-remote-computers: idle computers')
  })
}

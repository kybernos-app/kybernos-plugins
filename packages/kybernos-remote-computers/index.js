// kybernos-remote-computers: the heavy work of a chat on the company's own servers (E2B, online or self-hosted; OpenSandbox, with GPU and memory). Host half: host.mjs.
// No engine patch: web-server routes, a prompt section and tools. Every part is mounted apart, so that a missing service only loses its part and DSH always starts.
import { chatOf, createHost, handlerOf, kbFenced } from './host.mjs'
import { createTools, promptText } from './tools.mjs'

export const name = 'kybernos-remote-computers'

const part = (what, fn) => { try { return fn() } catch (e) { console.error('[kybernos-remote-computers] ' + what + ': ' + String((e && e.message) || e)); return undefined } }
const textResult = (text) => [{ type: 'text', text }]

export function apply (ctx) {
  part('disabled', () => {
    let workingDirectory = null
    const host = createHost({
      credentials: () => { try { return ctx.get('credentials') ?? null } catch (e) { return null } },
    })
    const folderOf = async (exec) => {
      try { const dir = await workingDirectory.ensure(exec.agent, exec.signal); return typeof dir === 'string' && dir !== '' ? dir : null } catch (e) { return null }
    }

    part('routes', () => ctx.inject(['webServer'], (scope) => {
      const server = kbFenced(scope.webServer)
      for (const route of host.routes) ctx.effect(() => server.register({ kind: 'exact', path: route.path, handler: handlerOf(route) }), 'kybernos-remote-computers: route ' + route.path)
    }))
    part('working folder', () => ctx.inject(['workingDirectory'], (scope) => { workingDirectory = scope.workingDirectory }))
    part('prompt', () => ctx.inject(['systemPrompt'], (scope) => {
      scope.systemPrompt.context({ name: 'kybernos:remote-computer', order: 8700, text: (context) => {
        try {
          const agent = context !== null && context !== undefined ? context.agent : undefined
          const chat = chatOf(ctx, { agent })
          return promptText(host.runtime.chosen(chat))
        } catch (e) { return '' }
      } })
    }))
    // Registered with the plugin, not with the first server: a chat's tools are fixed when it opens (kybernos-plugin/tool-profiles.mjs), so a chat that was open before the person
    // connected a server would be told to work there and have nothing to do it with (seen live, 2026-12-19). With no server chosen each one says so and does nothing.
    part('tools', () => ctx.inject(['tools'], (scope) => {
      for (const tool of createTools({ runtime: host.runtime, chatOf: (exec) => chatOf(ctx, exec), folderOf, textResult })) scope.tools.register(tool)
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

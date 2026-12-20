import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { ROUTE } from './index.js'

// Test the actual Kybernos row registry, not a second implementation of it.
const source = readFileSync(new URL('../kybernos-plugin/client.js', import.meta.url), 'utf8')
const registry = source.slice(source.indexOf('// <kb-business-menu>'), source.indexOf('// </kb-business-menu>'))
const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
let plugin, page, sent, answer, lang = 'fr'
const tasks = new Set()
const window = {
  __KB_LANG_RESOLVE__: () => lang,
  __ModuleLoader__: { load ({ id, factory }) {
    assert.equal(id, pkg.name)
    plugin = factory(name => { assert.equal(name, 'react'); return {} })
  } }
}
const context = {
  window, console,
  setTimeout (fn) { tasks.add(fn); return fn }, clearTimeout (fn) { tasks.delete(fn) },
  fetch: async (url, opts) => { sent = { url, opts }; return answer }
}
runInNewContext(client, context)
const disposers = []
const ctx = {
  slots: {
    inject (name, mount) { assert.equal(name, 'main.kybernos-business'); return mount() },
    register (options, component) {
      assert.equal(options.name, 'main.kybernos-business')
      assert.equal(options.key, 'studio')
      assert.equal(typeof component, 'function')
      page = component
      return () => { page = null }
    }
  },
  effect (fn) { disposers.push(fn()) }
}
function stop () { for (const off of disposers.splice(0).reverse()) off() }
plugin.apply(ctx)
assert.equal(tasks.size, 1)
stop()
assert.equal(tasks.size, 0)
assert.equal(page, null)
plugin.apply(ctx)
runInNewContext(registry, context)
const menu = window.__KB_MENU__
menu.register({ id: 'tables', label: { en: 'Apps' }, icon: 'grid', group: 'business', order: 40 })
for (const fn of [...tasks]) { tasks.delete(fn); fn() }
assert.equal(menu.ids().join(','), 'tables,studio')
assert.equal(menu.list()[1].defaultShown, true)
assert.equal(menu.list()[1].label.fr, 'Studio')
stop()
assert.equal(menu.has('studio'), false)
plugin.apply(ctx)
assert.equal(menu.has('studio'), true)
assert.equal(tasks.size, 0)
stop()

const { visible, duration, rateText, request, message } = plugin.__test
assert.equal(duration(240000 * 3662), '01:01:02')
assert.equal(rateText({ num: 30000, den: 1001 }), '29,97 i/s')
assert.match(message('stale_revision'), /Actualise/)
lang = 'en'
assert.equal(rateText({ num: 24, den: 1 }), '24 fps')
const projects = [{ title: 'One', updatedAt: 1 }, { title: 'Two', updatedAt: 3 }, { title: 'Three', updatedAt: 2 }]
assert.equal(visible(projects, ' O ').map(p => p.title).join(','), 'Two,One')
assert.equal(projects[0].title, 'One')
answer = Response.json({ ok: true, projects, scope: 'space' })
assert.equal((await request()).projects.length, 3)
assert.equal(sent.url, ROUTE)
assert.equal(sent.opts.method, 'GET')
assert.equal(sent.opts.cache, 'no-store')
assert.equal(sent.opts.credentials, 'same-origin')
const cmd = { action: 'rename', id: 'p', title: 'Revised', base: 1, requestId: 'save' }
await assert.rejects(request(cmd), /workspace_changed/)
answer = Response.json({ ok: true, project: { id: 'p', rev: 2 } })
assert.equal((await request(cmd, undefined, 'space')).rev, 2)
assert.equal(sent.opts.method, 'POST')
assert.equal(sent.opts.headers['X-Studio-Scope'], 'space')
assert.deepEqual(JSON.parse(sent.opts.body), cmd)
answer = Response.json({ ok: false, error: 'stale_revision' }, { status: 409 })
await assert.rejects(request(cmd, undefined, 'space'), /stale_revision/)
answer = new Response('', { status: 401 })
await assert.rejects(request(), /unauthorized/)
console.log('Studio: sidebar registry, page registration, teardown, search, locales and transport passed')

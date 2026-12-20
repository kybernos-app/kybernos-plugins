import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { ROUTE } from './index.js'
import { createProject, applyEdits } from './core/timeline.mjs'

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
const { mediaRequest, mediaUrl, mergeItem, fileTitle, bytes } = plugin.__test
const file = new File(['payload'], 'Café & piste 1.mp3')
const item = { id: 'm_1', name: file.name, size: file.size, kind: 'audio', mime: 'audio/mpeg' }
assert.equal(fileTitle(file), 'Café & piste 1')
assert.equal(fileTitle(undefined), '')
assert.equal(plugin.__test.fileError({ name: 'movie.MP4', size: 512 * 1048576 }), '')
assert.equal(plugin.__test.fileError({ name: 'movie.mp4.html', size: 1 }), 'unsupported_media')
assert.equal(plugin.__test.fileError({ name: 'empty.WAV', size: 0 }), 'invalid_media')
assert.equal(bytes(1024 ** 2), '1 MiB')
lang = 'fr'
assert.equal(bytes(1.5 * 1024 ** 2), '1,5 Mio')
assert.equal(mediaUrl('project', 'scope', 'm_1'), '/kybernos-studio/media?project=project&scope=scope&id=m_1')
assert.throws(() => mediaUrl('p', ''), /workspace_changed/)
await assert.rejects(mediaRequest('p', 's', null, { name: 'empty', size: 0 }), /invalid_media/)
await assert.rejects(mediaRequest('p', 's', null, { name: 'huge', size: 512 * 1048576 + 1 }), /media_too_large/)
answer = Response.json({ ok: true, item, duplicate: false })
assert.deepEqual((await mediaRequest('p', 's', null, file)).item, item)
assert.equal(sent.opts.method, 'POST')
assert.equal(sent.opts.body, file)
assert.equal(sent.opts.headers['X-Studio-Scope'], 's')
assert.equal(decodeURIComponent(sent.opts.headers['X-Studio-Name']), file.name)
assert.equal(sent.opts.headers['Content-Type'], 'application/octet-stream')
assert.equal(sent.opts.redirect, 'error')
assert.equal(mergeItem([item, { id: 'b' }], item).length, 2)
answer = Response.json({ ok: true, items: [item] })
assert.deepEqual((await mediaRequest('p', 's')).items, [item])
assert.equal(sent.opts.method, 'GET')
assert.equal(sent.url, '/kybernos-studio/media?project=p&scope=s')
answer = Response.json({ ok: false, error: 'workspace_changed' }, { status: 409 })
await assert.rejects(mediaRequest('p', 's', null, file), /workspace_changed/)
answer = new Response('', { status: 404 })
await assert.rejects(mediaRequest('p', 's'), /media_unavailable/)
const { placement, editorUrl, editorCall } = plugin.__test
const initial = createProject({ id: 'one', title: 'Edit', fps: { num: 30000, den: 1001 } })
let n = 0
const video = { id: 'me_movie', kind: 'video' }
const place = (p, media, lane, at) => JSON.parse(JSON.stringify(placement(p, media, { duration: 2, hasAudio: true }, lane, at, () => 'clip' + ++n)))
const placed = place(initial, video, 'v1')
const first = applyEdits(initial, placed.commands)
assert.equal(first.clips.length, 2)
assert.equal(first.clips[0].duration, 59 * 8008)
assert.equal(first.clips[1].linkedId, placed.id)
assert.equal(first.clips[1].assetId, 'sound_me_movie')
const second = place(first, video, 'v1')
assert.equal(second.start, first.clips[0].duration)
assert.equal(second.commands.length, 3)
const film = applyEdits(first, second.commands)
const score = applyEdits(film, place(film, { id: 'me_score', kind: 'audio' }, 'a2').commands)
assert.equal(score.clips.at(-1).start, 0)
assert.equal(score.clips.at(-1).trackId, 'a2')
assert.throws(() => place(initial, video, 'a2'), /wrong_track/)
assert.equal(editorUrl('p', 's', 'j'), '/kybernos-studio/editor?project=p&scope=s&download=j')
answer = Response.json({ ok: true, project: initial, rev: 0 })
assert.equal((await editorCall('one', 'ws')).rev, 0)
assert.equal(sent.opts.method, 'GET')
answer = Response.json({ ok: true, project: first, rev: 1 })
await editorCall('one', 'ws', { action: 'edit', commands: placed.commands, base: 0, requestId: 'save' })
assert.equal(sent.opts.headers['X-Studio-Scope'], 'ws')
assert.equal(sent.opts.method, 'POST')
assert.deepEqual(JSON.parse(sent.opts.body).commands, placed.commands)
console.log('Studio: sidebar registry, page registration, teardown, search, locales and transport passed')

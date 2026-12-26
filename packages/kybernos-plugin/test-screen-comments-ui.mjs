// « Ask Kaby » on a screen (launcher/comments.js): one button, one mode, and what travels in a frame. The clicks themselves are played in a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FRAME_AGENT, commentAgent } from './launcher/comments.js'
import { BUILT, DEMOS } from './launcher/demos.js'
import { readFileSync } from 'node:fs'

test('the agent of a frame is one script that stands alone and obeys its parent only', () => {
  assert.equal(FRAME_AGENT.match(/<script>/g).length, 1)
  assert.equal(FRAME_AGENT.match(/<\/script>/g).length, 1)
  assert.ok(FRAME_AGENT.endsWith('</script>'))
  assert.doesNotThrow(() => new Function(FRAME_AGENT.slice(8, -9)))
  assert.ok(FRAME_AGENT.includes('e.source!==parent'))
  assert.ok(!/\bimport\b|fetch\(/.test(commentAgent.toString()))
})

test('each mock-up has its page', () => {
  assert.equal(new Set(DEMOS.map((d) => d.id)).size, DEMOS.length)
  for (const d of DEMOS) assert.ok(readFileSync(new URL('./launcher/demo/' + d.id + '.html', import.meta.url), 'utf8').length > 500, d.id)
})

test('a mock-up wears the theme, and changes with it without starting again', () => {
  const src = readFileSync(new URL('./launcher/demos.js', import.meta.url), 'utf8')
  assert.match(src, /worn\(tokens\(\)\)/)
  assert.match(src, /MutationObserver\(wear\)/)
  assert.match(src, /data-ds-dark-theme/)
  const run = readFileSync(new URL('./launcher/demo/demo.js', import.meta.url), 'utf8')
  assert.match(run, /e\.source !== parent \|\| !w/)
})

test('a mock-up only links to a mock-up that is there, or to the module that took its place', () => {
  const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const pages = new Set(['Main', 'A-valider', ...DEMOS.map((d) => d.page ?? plain(d.fr)), ...Object.keys(BUILT)])
  for (const d of DEMOS) for (const [, to] of readFileSync(new URL('./launcher/demo/' + d.id + '.html', import.meta.url), 'utf8').matchAll(/href="([\w-]+)\.dc\.html"/g)) assert.ok(pages.has(to), d.id + ' -> ' + to)
  const tables = readFileSync(new URL('../kybernos-db/client.js', import.meta.url), 'utf8')
  for (const [page, id] of Object.entries(BUILT)) {
    assert.ok(!DEMOS.some((d) => d.id === id || d.page === page), id + ' is built: its mock-up goes')
    assert.ok(tables.includes("{ id: '" + id + "', label:"), id)
  }
  assert.match(readFileSync(new URL('./client.js', import.meta.url), 'utf8'), /module: \(to\) => \{ if \(tiles\.some/)
})

test('one button by header: no « Comment » beside « Ask Kaby »', () => {
  const core = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  const tables = readFileSync(new URL('../kybernos-db/client.js', import.meta.url), 'utf8')
  const ui = readFileSync(new URL('./launcher/comments.js', import.meta.url), 'utf8')
  for (const gone of ['kb-pin-ask', 'pinned-app-ask', 'KbScreenComment']) assert.ok(!core.includes(gone), gone)
  assert.ok(!tables.includes('comments-mode'))
  assert.match(core, /window\.__KB_MODULE__ = \{ Home: KbHomeButton, Actions: KbModuleActions, kaby: kbKabyLoad \}/)
  assert.match(ui, /__KB_KABY_MODE__/)
  assert.equal(ui.match(/className: 'kb-ask kbrq-main/g).length, 1)
})

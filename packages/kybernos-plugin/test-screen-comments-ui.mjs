// « Comment » on a screen that is not a table (launcher/comments.js): the text Kaby reads, and what travels in a frame. The clicks themselves are played in a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FRAME_AGENT, commentAgent, compose } from './launcher/comments.js'
import { DEMOS } from './launcher/demos.js'
import { readFileSync } from 'node:fs'

const en = (a) => a

test('each remark says where it is, and one message never passes what a chat takes', () => {
  const one = compose('CRM', [{ within: 'Contacts', label: 'New contact', text: 'Bigger' }, { label: '', text: 'Slow' }], en)
  assert.equal(one.text, 'My remarks on the screen “CRM”:\n1. [Contacts › New contact] Bigger\n2. Slow')
  assert.equal(one.taken.length, 2)
  const many = compose('CRM', Array.from({ length: 9 }, () => ({ label: 'x', text: 'y'.repeat(900) })), en)
  assert.ok(many.text.length <= 4000)
  assert.equal(many.taken.length, 4, 'what does not fit stays kept')
})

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

test('a mock-up wears the theme and shows one title, one « Comment »', () => {
  const src = readFileSync(new URL('./launcher/demos.js', import.meta.url), 'utf8')
  assert.match(src, /worn\(tokens\)/)
  const ui = readFileSync(new URL('./launcher/comments.js', import.meta.url), 'utf8')
  assert.match(ui, /data-kb-uncommented|kbUncommented/)
})

#!/usr/bin/env node
// The engine's own menus, marked by the Suite: a sentence under each access level, and the inner agent modes kept for the Creator display.
// Usage: node packages/kybernos-hub/test-engine-menus.mjs   (exit 0 = all pass; no DSH, no network)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const from = source.indexOf('    const ACCESS_NOTES = {')
const to = source.indexOf('    /** The place of the « ? » on the open native page')
assert.ok(from > 0 && to > from, 'the block is found')
const load = (french) => new Function('kt', source.slice(from, to) + '\nreturn markEngineMenus')((fr, en) => (french ? fr : en))

const node = (text, name) => {
  const attrs = {}
  const el = { textContent: text, attrs, getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v } }
  el.item = { attrs: {}, getAttribute: (k) => el.item.attrs[k] ?? null, setAttribute: (k, v) => { el.item.attrs[k] = v } }
  el.querySelector = () => (name === undefined ? null : { textContent: name })
  el.closest = () => el.item
  return el
}
const docOf = (labels, titles = [], side = []) => ({ querySelectorAll: (sel) => (sel.includes('terminal') ? titles : sel.includes('sidebar') ? side : labels) })

{
  const [ro, ws, full, auto, other] = [node('Read Only'), node('Workspace Write'), node('Full access'), node('Auto reviewEXP'), node('Rename')]
  const doc = docOf([ro, ws, full, auto, other])
  assert.equal(load(false)(doc), 4)
  assert.ok([ro, ws, full, auto].every((x) => x.attrs['data-kb-note'].length > 10) && other.attrs['data-kb-note'] === undefined)
  assert.equal(load(false)(doc), 0, 'a second look writes nothing, or the observer would loop')
}
{
  const fr = [node('Lecture seule'), node("Écriture dans l'espace de travail"), node('Accès complet')]
  assert.equal(load(true)(docOf(fr)), 3)
  assert.match(fr[0].attrs['data-kb-note'], /sans rien modifier/)
}
{
  const [inner, plain] = [node('Code Worker…', 'Code Worker'), node('Standard…', 'Standard mode')]
  load(false)(docOf([inner, plain]))
  assert.equal(inner.item.attrs['data-kb-inner-mode'], '1')
  assert.equal(plain.item.attrs['data-kb-inner-mode'], undefined)
}
{
  const t = { nodeType: 3, nodeValue: 'Nouvelle borne' }
  load(true)(docOf([], [{ childNodes: [t] }]))
  assert.equal(t.nodeValue, 'Nouveau terminal')
  assert.equal(load(true)({ querySelectorAll: () => { throw new Error('x') } }), 0, 'a shell that does not look like this: nothing, no throw')
}
{
  const row = (label) => { const el = node(''); el.attrs['aria-label'] = label; return el }
  const side = [row('Nouvelle séance dans rg25'), row('Actions de session pour Séance photo'), row("Séance d'archivage"), row('Séances du matin')]
  const fr = load(true)
  assert.equal(fr(docOf([], [], side)), 3)
  assert.deepEqual(side.map((x) => x.attrs['aria-label']), ['Nouveau chat dans rg25', 'Actions du chat Séance photo', 'Archiver le chat', 'Séances du matin'], 'a chat, and a title the person wrote stays')
  assert.equal(fr(docOf([], [], side)), 0, 'a second look writes nothing')
}
{
  const about = { nodeType: 3, nodeValue: 'Customize DSH through conversation.' }
  const mode = node('Creator…', 'Creator mode')
  mode.querySelector = (sel) => (sel.includes('_itemDesc') ? { childNodes: [about] } : { textContent: 'Creator mode' })
  load(false)(docOf([mode]))
  assert.equal(about.nodeValue, 'Customize Kybernos through conversation.')
}
console.log('engine menus: ok')

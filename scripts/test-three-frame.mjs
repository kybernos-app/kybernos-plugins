// This guard runs in the regular test gate. For real navigation use check-three-frame.py.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { sharedFrame, compare } from './client-parts.mjs'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const screens = file => read('packages/kybernos-db/screens/' + file + '.js')
const auto = read('sources/kybernos-plugin-client/18-team-automations.js')
const cloud = screens('computers')
const native = screens('app')
const parity = compare()
assert.ok(parity.same, parity.detail)
for (const [renderer, source] of [['React', auto], ['native', native.replace(/\/\/ <shared-module-frame>[\s\S]*?\/\/ <\/shared-module-frame>/, '')]]) {
  for (const fn of ['moduleFrameHeader', 'moduleFrameSide']) assert.ok(source.includes(fn + '('), `${renderer} must consume ${fn}`)
}
for (const name of ['skills', 'computers']) {
  assert.match(screens(name), /PARTS\.chrome\s*=\s*\{[^}]*\bkaby:\s*'host'/, `${name}: opt into hosted chat only`)
}
assert.doesNotMatch(cloud, /toolbar\.(?:insertAdjacentHTML|querySelector)\(/)
assert.doesNotMatch(auto, /h\(KbTabsBar, \{ dataKb: 'automations-module'/)
assert.match(auto, /'module-side'/)
// Render the same tree with non-string children. A renderer must not stringify
// a React control, drop zero counts or invent actions for an unavailable host.
const { moduleFrameHeader, moduleFrameSide } = runInNewContext(sharedFrame() + '\n({moduleFrameHeader,moduleFrameSide})')
const el = (tag, props, ...children) => ({ tag, props, children })
const marker = {}, action = {}
const header = moduleFrameHeader(el, { icon: marker, title: 'Things', count: 0, actions: action })
assert.equal(header.tag, 'header')
const [title] = header.children.filter(child => child?.tag === 'h1')
assert.equal(title.children[0].children[0], marker)
assert.equal(title.children.find(child => child?.tag === 'small').children[0], 0)
assert.equal(header.children.at(-1), action)
const rows = [{ html: 'list' }, { home: true, html: 'home' }, { html: 'settings' }]
for (const [items, launcher, expected] of [[rows, action, ['list','home',action,'settings']], [rows.slice(2), action, [action,'settings']], [rows, null, ['list','home','settings']]]) {
  const [, nav] = moduleFrameSide(el, { rows: items, launcher })
  assert.deepEqual(nav.children, expected)
}
console.log('Shared native/React frame, launcher placement and module adoption verified')

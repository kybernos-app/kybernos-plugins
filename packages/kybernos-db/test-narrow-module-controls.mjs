// Reproduce a phone resize after a wide render, and a delayed drawer effect.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const app = read('./screens/app.js')
const smart = read('./screens/smart.js')
const cloud = read('./screens/computers.js')

test('one live field observer, compact fallback, no change to typed text or accessible name', () => {
  const observers = []
  class ResizeObserver {
    constructor(notify) { this.notify = notify; observers.push(this) }
    observe(target) { this.target = target }
    disconnect() { this.target = null }
    resize(width) { this.notify([{ target: this.target, contentRect: { width } }]) }
  }
  const ctx = { ResizeObserver, document: { createElement: () => ({ getContext: () => ({ measureText: text => ({ width: text.length * 8 }) }) }) },
    getComputedStyle: () => ({ font: '16px sans-serif' }) }
  const source = app.match(/\/\/ <search-hint>([\s\S]*?)\/\/ <\/search-hint>/)?.[1]
  assert.ok(source)
  const bind = vm.runInNewContext(source + '\nwatchSearchHint', ctx)
  for (const [short, full, type, reserve] of [['Rechercher', 'Rechercher : appris, pas servis', 'text', 4], ['Search', 'Search cloud computers', 'search', 22]]) {
    const field = { value: 'sample', ariaLabel: 'full accessible name', isConnected: true, type }
    bind(field, short, full)
    const observer = observers.at(-1)
    assert.equal(observers.filter(o => o.target).length, 1)
    assert.equal(observer.target, field)
    const boundary = full.length * 8 + reserve
    for (const [width, hint] of [[420, full], [0, short], [150, short], [boundary - 1, short], [boundary, full]]) {
      observer.resize(width)
      assert.equal(field.placeholder, hint)
      assert.equal(field.ariaLabel, 'full accessible name')
      assert.equal(field.value, 'sample')
    }
    bind(field, short, full)
    assert.equal(observer, observers.at(-1))
    assert.equal(field.placeholder, full)
    bind(field, short, full + '!')
    assert.equal(observer.target, null)
    observers.at(-1).resize(420)
    assert.equal(field.placeholder, full + '!')
  }
  bind(null)
  assert.ok(observers.every(o => o.target === null))
  const fallback = vm.runInNewContext(source + '\nwatchSearchHint', {})
  const input = {}
  fallback(input, 'Search', 'Search cloud computers'); assert.equal(input.placeholder, 'Search')
})

test('smart search and fleet keep their labels but stop guessing from the window', () => {
  assert.doesNotMatch(smart, /ex && innerWidth > 900/)
  assert.match(smart, /id="lq"[^>]+data-search-hint=/)
  assert.match(app, /watchSearchHint\(.*dataset\.searchHint/)
  assert.match(cloud, /watchSearchHint\(\$\('#cc-q'\), .*search\)/)
  assert.match(cloud, /id="cc-q"[^>]*aria-label="' \+ h\(search\)/)
})

test('approval actions wrap inside their own row without touching other buttons', () => {
  const css = read('./screens/computers.css')
  const rules = css.match(/\[data-ccj-approval\]>.mkt>\.bt\{([^}]+)\}/)?.[1]
  assert.ok(rules)
  for (const d of ['max-width:100%', 'white-space:normal', 'overflow-wrap:anywhere', 'height:auto']) assert.ok(rules.includes(d), d)
})

for (const [renderer, file, query, trigger, launcher] of [
  ['native', './screens/screens.css', '@media(max-width:760px)', '.ib.burger', '.kaby-launch'],
  ['React', '../../sources/kybernos-plugin-client/28-workspace-settings.js', '@container kba-area (max-width:760px)', '.kba-burger', '.kb-ask'],
]) test(`${renderer}: drawer controls have a 44px floor, only in narrow frames`, () => {
  const css = read(file)
  const blocks = css.split(query).slice(1).map(block => block.match(/^\s*\{(?:[^{}]|\{[^{}]*\})*\}/)?.[0] || '')
  const selectors = blocks.flatMap(block => Array.from(block.matchAll(/([^{}]+)\{([^{}]*)\}/g), m => [m[1], m[2]]))
  for (const token of ['.si', launcher, '.swt', trigger]) {
    const rule = selectors.find(([selector, style]) => selector.split(/[,)]/).some(s => s.trim().endsWith(token)) && /min-height:44px\b/.test(style))
    assert.ok(rule, `${renderer} drawer: ${token}`)
    if (token === trigger) assert.match(rule[1], /min-width:44px\b/)
  }
})

test('opening the drawer animates position but never delays focusability', () => {
  const styles = read('../../sources/kybernos-plugin-client/28-workspace-settings.js')
  assert.match(styles, /\.kba-module\.kba-drawer-open \.kba-frame>\[data-kb="module-side"\]\{transform:none;visibility:visible;transition-property:transform\}/)
})

test('opening the drawer focuses Home but never steals a focus already inside', () => {
  const auto = read('../../sources/kybernos-plugin-client/18-team-automations.js')
  const effect = auto.slice(auto.indexOf('const first = focusables()[0]', auto.indexOf('const [drawerOpen,')), auto.indexOf('const onKey = (e)', auto.indexOf('const [drawerOpen,')))
  assert.ok(effect.includes('first.focus'))
  for (const inside of [false, true]) {
    let moved = 0
    const ask = {}, menu = {}, home = { focus() { moved++ } }
    vm.runInNewContext(effect, { focusables: () => [home, ask], side: { contains: target => target === ask }, document: { activeElement: inside ? ask : menu } })
    assert.equal(moved, inside ? 0 : 1)
  }
})

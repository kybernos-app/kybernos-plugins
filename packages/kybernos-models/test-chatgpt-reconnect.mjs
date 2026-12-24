#!/usr/bin/env node
// The ChatGPT Subscription account control must offer both a status retry and a fresh OAuth start
// after an initial status failure. The real ChatAccount is exercised with in-memory React hooks and
// fetch: no browser, network, credentials or live profile.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'

const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const from = src.indexOf('const accountRequest =')
const to = src.indexOf('const PvModelPicker =', from)
assert.ok(from > 0 && to > from, 'ChatAccount block found')
const makeChatAccount = new Function('React', 'h', 'window', 'fetch', 'crypto', 'm', 'setTimeout', [
  src.slice(from, to),
  'return ChatAccount'
].join('\n'))

const labels = {
  'kb.chat.error': 'Sign-in unavailable or interrupted.',
  'kb.chat.saved': 'Authorization saved',
  'kb.chat.open': 'Open',
  'kb.chat.reconnect': 'Reconnect',
  'kb.chat.disconnect': 'Disconnect',
  'kb.chat.login': 'Sign in',
  'kb.chat.help': 'Help',
  'kb.chat.note': 'Note',
  'kb.chat.confirm': 'Confirm',
  'kb.sh.ck.again': 'Check again',
  'kb.pv.cancel': 'Cancel'
}
const m = key => labels[key] ?? key
const settle = async () => { await setImmediate(); await setImmediate() }
const nodeText = value => typeof value === 'string' ? value
  : Array.isArray(value) ? value.map(nodeText).join('')
    : value && value.props && value.props.children !== undefined ? nodeText(value.props.children) : ''
const flatten = (value, out = []) => {
  if (Array.isArray(value)) for (const child of value) flatten(child, out)
  else if (value && typeof value === 'object') {
    if (value.type) out.push(value)
    if (value.props && value.props.children !== undefined) flatten(value.props.children, out)
  }
  return out
}

function mount ({ initial, ro = false }) {
  let cursor = 0
  let effect = null
  let tree = null
  let rechecked = 0
  let nextId = 0
  const slots = []
  const calls = []
  const React = {
    useState (initialValue) {
      const i = cursor++
      if (!(i in slots)) slots[i] = { value: initialValue }
      return [slots[i].value, value => { slots[i].value = typeof value === 'function' ? value(slots[i].value) : value }]
    },
    useRef (initialValue) {
      const i = cursor++
      if (!(i in slots)) slots[i] = { current: initialValue }
      return slots[i]
    },
    useEffect (fn) { effect = fn }
  }
  const h = (type, props, ...children) => {
    const full = { ...(props || {}), ...(children.length === 0 ? {} : { children: children.length === 1 ? children[0] : children }) }
    return typeof type === 'function' ? type(full) : { type, props: full }
  }
  const response = (ok, result) => ({ ok, status: ok ? 200 : 503, json: async () => result })
  const fetch = async (url, options) => {
    assert.equal(url, '/kybernos-models/chatgpt')
    assert.equal(options.method, 'POST')
    assert.deepEqual(options.headers, { 'content-type': 'application/json' })
    const body = JSON.parse(options.body)
    calls.push(body)
    if (body.action === 'status') {
      if (calls.filter(c => c.action === 'status').length === 1) {
        if (initial === 'failed-status') return response(false, { ok: false, error: 'unavailable' })
        if (initial === 'available-false') return response(true, { ok: true, connected: true, available: false })
      }
      return response(true, { ok: true, connected: true, available: true })
    }
    if (body.action === 'start') return response(true, { ok: true, state: 'authorized' })
    if (body.action === 'cancel') return response(true, { ok: true, state: 'cancelled' })
    if (body.action === 'disconnect') return response(true, { ok: true, connected: false })
    return response(false, { ok: false, error: 'unexpected' })
  }
  const crypto = { randomUUID: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}` }
  const Account = makeChatAccount(React, h, { confirm: () => true }, fetch, crypto, m, setTimeout)
  const draw = () => {
    cursor = 0
    tree = Account({ ro, recheck: () => { rechecked++ } })
  }
  const buttons = () => flatten(tree).filter(node => node.type === 'button')
  const button = label => {
    const found = buttons().find(node => nodeText(node) === label)
    assert.ok(found, `button “${label}” is visible`)
    return found
  }
  return {
    draw,
    button,
    has: label => buttons().some(node => nodeText(node) === label),
    calls,
    rechecked: () => rechecked,
    render () {
      draw()
      assert.equal(typeof effect, 'function', 'initial status effect is mounted')
      return { cleanup: effect() }
    }
  }
}

async function boot (options) {
  const ui = mount(options)
  const { cleanup } = ui.render()
  await settle()
  ui.draw()
  return { ...ui, cleanup }
}

for (const initial of ['failed-status', 'available-false']) {
  const ui = await boot({ initial })
  assert.ok(ui.has('Check again'), `${initial}: Check again is shown`)
  assert.ok(ui.has('Reconnect'), `${initial}: Reconnect is shown`)
  const before = ui.calls.length
  await ui.button('Reconnect').props.onClick()
  await settle()
  ui.draw()
  const after = ui.calls.slice(before).map(call => call.action)
  assert.equal(after[0], 'start', `${initial}: Reconnect sends start first (${after.join(', ')})`)
  assert.ok(after.includes('start') && !after.includes('disconnect'), `${initial}: Reconnect starts OAuth, never disconnects`)
  ui.cleanup()
}

for (const initial of ['failed-status', 'available-false']) {
  const ui = await boot({ initial, ro: true })
  const check = ui.button('Check again')
  const reconnect = ui.button('Reconnect')
  assert.equal(check.props.disabled, true, `${initial}: read-only disables Check again`)
  assert.equal(reconnect.props.disabled, true, `${initial}: read-only disables Reconnect`)
  ui.cleanup()
}

console.log('ChatGPT account recovery: failed status and unavailable OAuth offer Check again + Reconnect; reconnect starts OAuth, read-only disables both')

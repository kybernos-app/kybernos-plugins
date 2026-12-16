// Startup diagnostics of the hub client: the real client.js factory played with a fake
// window, fake fetch, fake timers and fake PerformanceObserver. No DSH, disk or network.
//   node packages/kybernos-hub/test-startup-diagnostics.mjs
import { readFileSync } from 'node:fs'

const SOURCE = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const ORIGIN = 'http://127.0.0.1:3080'
const ROUTE = '/kybernos-hub/beacon'
const SECRET = 'TOKEN_DO_NOT_LEAK_9f3c'
const ALLOWED_DIAGNOSTICS = ['failedRequests', 'jsErrors', 'loadMs', 'longTaskMs', 'rejections', 'repeatedRequests', 'slowRequests']

let total = 0
let failed = 0
const ok = (name, cond, detail) => {
  total++
  if (cond) console.log('  ✓ ' + name)
  else {
    failed++
    const text = detail === undefined ? '' : ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 300)
    console.log('  ✗ ' + name + text)
  }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const flush = () => new Promise((resolve) => setImmediate(resolve))
const sameCounters = (actual, expected) => {
  if (actual === null || typeof actual !== 'object') return false
  const keys = Object.keys(actual).sort()
  if (!eq(keys, Object.keys(expected).sort())) return false
  return Object.keys(expected).every((key) => actual[key] === expected[key])
}

// Save the real globals once; every harness below swaps them for fakes.
const saved = {
  fetch: globalThis.fetch,
  document: globalThis.document,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
}

const startClient = async (options = {}) => {
  const {
    visible = 'visible',
    innerText = 'Kybernos\nNew chat\nAgent Teams',
    composer = null,
    supported = ['resource', 'longtask', 'navigation'],
    respond = null,
  } = options

  let def
  const listeners = new Map()
  const events = {
    add(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    remove(type, fn) {
      const set = listeners.get(type)
      if (set) set.delete(fn)
    },
    dispatch(type, event) {
      for (const fn of [...(listeners.get(type) || [])]) fn(event)
    },
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
    types: () => [...listeners.entries()].filter(([, set]) => set.size > 0).map(([type]) => type).sort(),
  }

  const observers = []
  class FakePerformanceObserver {
    constructor(cb) {
      this.cb = cb
      this.type = null
      this.opts = null
      this.observeCalls = 0
      this.disconnected = false
      observers.push(this)
    }
    observe(opts) {
      this.opts = opts
      this.type = opts && opts.type
      this.observeCalls++
    }
    disconnect() { this.disconnected = true }
  }
  FakePerformanceObserver.supportedEntryTypes = supported
  const perf = {
    ctor: FakePerformanceObserver,
    observers,
    emit(type, entries) {
      for (const observer of observers) {
        if (!observer.disconnected && observer.type === type) observer.cb({ getEntries: () => entries })
      }
    },
    active: () => observers.filter((observer) => !observer.disconnected),
  }

  const win = {
    __ModuleLoader__: { load: (d) => { def = d } },
    location: { origin: ORIGIN },
    addEventListener: events.add,
    removeEventListener: events.remove,
    PerformanceObserver: FakePerformanceObserver,
  }

  const intervals = new Map()
  let nextInterval = 1
  globalThis.setInterval = (fn, ms) => {
    const id = nextInterval++
    intervals.set(id, { fn, ms })
    return id
  }
  globalThis.clearInterval = (id) => { intervals.delete(id) }

  const requests = []
  globalThis.fetch = async (url, init = {}) => {
    let body = null
    try { body = init && typeof init.body === 'string' ? JSON.parse(init.body) : init?.body } catch { body = init?.body }
    requests.push({ url, init, body })
    const payload = respond ? await respond(body, requests.length) : { ok: true, bootId: 'boot-1' }
    return { json: async () => payload }
  }

  globalThis.document = {
    visibilityState: visible,
    addEventListener: events.add,
    removeEventListener: events.remove,
    body: {
      innerText,
      querySelector: (selector) => (selector === '[data-composer-card]' ? composer : null),
    },
  }

  new Function('window', SOURCE)(win)
  if (!def || typeof def.factory !== 'function') throw new Error('client.js did not register a factory')
  const modele = def.factory()
  let applyError = null
  let cleanup = null
  try {
    modele.apply({
      effect: (fn) => {
        cleanup = fn()
        return cleanup
      },
    })
  } catch (error) {
    applyError = error
  }
  await flush()

  const tick = async (n = 1) => {
    for (let i = 0; i < n; i++) {
      for (const { fn } of [...intervals.values()]) fn()
      await flush()
    }
  }
  const ticksToAlive = () => Math.ceil(modele.__test.ALIVE_AFTER_MS / modele.__test.TICK_MS)

  return {
    requests,
    events,
    perf,
    intervals,
    tickMs: modele.__test.TICK_MS,
    applyError,
    cleanup,
    tick,
    ticksToAlive,
    byType: (type) => requests.filter((request) => request.body && request.body.type === type),
    cleanupState: () => ({
      timers: intervals.size,
      listeners: events.count(),
      activeObservers: perf.active().length,
      disconnectedObservers: observers.every((observer) => observer.disconnected),
    }),
  }
}

try {
  console.log('── startup diagnostics: healthy page ──')
  {
    const h = await startClient()
    ok('healthy: apply() does not throw', h.applyError === null && h.cleanup !== null)
    const loading = h.requests[0]
    ok('healthy: loading is a keepalive JSON POST to the beacon route', h.requests.length === 1 && loading.url === ROUTE &&
      loading.init.method === 'POST' && loading.init.headers?.['content-type'] === 'application/json' &&
      loading.init.keepalive === true && loading.body.type === 'loading' && !('diagnostics' in loading.body))
    ok('healthy: one interval is armed with the tick period', h.intervals.size === 1 &&
      [...h.intervals.values()][0].ms === h.tickMs)
    ok('healthy: buffered resource, longtask and navigation timing are observed once',
      eq(h.perf.observers.map((o) => o.type).sort(), ['longtask', 'navigation', 'resource']) &&
      h.perf.observers.every((o) => o.opts && o.opts.buffered === true && o.observeCalls === 1))
    await h.tick(h.ticksToAlive() - 1)
    ok('healthy: no alive or broken before the alive delay', h.byType('alive').length === 0 && h.byType('broken').length === 0)
    await h.tick(1)
    const alive = h.byType('alive')
    ok('healthy: alive carries bootId and no diagnostics field',
      alive.length === 1 && alive[0].body.bootId === 'boot-1' &&
      eq(Object.keys(alive[0].body).sort(), ['bootId', 'type']) && !('diagnostics' in alive[0].body))
    ok('healthy: exactly loading and alive were sent, both on the beacon route',
      h.requests.length === 2 && h.requests.every((request) => request.url === ROUTE))
    const state = h.cleanupState()
    ok('healthy: cleanup disconnects observers, removes listeners and clears the interval',
      state.timers === 0 && state.listeners === 0 && state.disconnectedObservers === true, state)
    await h.tick(3)
    ok('healthy: stopped client sends nothing more', h.requests.length === 2)
  }

  console.log('── startup diagnostics: quoted failure words in the composer ──')
  {
    const quoted = 'User: Failed to load plugins\n@local/not-a-real-bundle\nweb boot: 1 entry did not activate\n@local/not-a-real-bundle: import failed: quoted in chat'
    const h = await startClient({ innerText: quoted, composer: { nodeType: 1 } })
    await h.tick(1)
    ok('composer quote: the first tick sends no broken beacon', h.requests.length === 1 && h.byType('broken').length === 0)
    await h.tick(h.ticksToAlive() - 1)
    ok('composer quote: the healthy page is reported alive, never broken',
      h.byType('alive').length === 1 && h.byType('broken').length === 0)
  }

  console.log('── startup diagnostics: real plugin failure ──')
  {
    const ECRAN = 'HARNESS\nFailed to load plugins\n@local/kybernos-theme\nweb boot: 1 entry did not activate\n@local/kybernos-theme: import failed: client-modules: could not load "@local/kybernos-theme": plugins/??@deepseek-ai/dsh-client-ui-open-in-app/client.js'
    const h = await startClient({ innerText: ECRAN })
    await h.tick(1)
    const broken = h.byType('broken')
    ok('real failure: broken is sent on the first tick with the named bundle and no diagnostics',
      broken.length === 1 && eq(broken[0].body.entries, ['@local/kybernos-theme']) &&
      eq(Object.keys(broken[0].body).sort(), ['bootId', 'entries', 'type']) && !('diagnostics' in broken[0].body))
    const state = h.cleanupState()
    ok('real failure: no alive is sent and the client stops cleanly',
      h.byType('alive').length === 0 && state.timers === 0 && state.listeners === 0 && state.disconnectedObservers === true, state)
    await h.tick(3)
    ok('real failure: ticking after stop sends nothing more', h.requests.length === 2 && h.byType('broken').length === 1)
  }

  console.log('── startup diagnostics: errors and unhandled rejections ──')
  {
    const h = await startClient()
    h.events.dispatch('error', { message: `boom ${SECRET}`, error: new Error(SECRET) })
    h.events.dispatch('error', { message: 'second error' })
    h.events.dispatch('unhandledrejection', { reason: new Error(SECRET) })
    await h.tick(h.ticksToAlive())
    const alive = h.byType('alive')
    const diagnostics = alive[0]?.body?.diagnostics
    ok('errors and rejections are counted as numbers only',
      sameCounters(diagnostics, { jsErrors: 2, rejections: 1 }), diagnostics)
  }

  console.log('── startup diagnostics: slow and failed resources ──')
  {
    const h = await startClient()
    h.perf.emit('resource', [
      { entryType: 'resource', initiatorType: 'fetch', name: `${ORIGIN}/api/slow?token=${SECRET}`, duration: 3000, responseStatus: 200 },
      { entryType: 'resource', initiatorType: 'xmlhttprequest', name: `${ORIGIN}/api/slower`, duration: 3500, responseStatus: 200 },
      { entryType: 'resource', initiatorType: 'fetch', name: `${ORIGIN}/api/fast`, duration: 2999, responseStatus: 200 },
      { entryType: 'resource', initiatorType: 'fetch', name: `${ORIGIN}/api/failed`, duration: 5, responseStatus: 500 },
      { entryType: 'resource', initiatorType: 'img', name: `${ORIGIN}/api/image.png`, duration: 9000, responseStatus: 500 },
    ])
    await h.tick(h.ticksToAlive())
    const diagnostics = h.byType('alive')[0]?.body?.diagnostics
    ok('slow same-origin fetch and xhr resources (>=3000 ms) and failed requests (>=400) are counted; fast and image resources are not',
      sameCounters(diagnostics, { failedRequests: 1, slowRequests: 2 }), diagnostics)
  }

  console.log('── startup diagnostics: repeated same-origin queries ──')
  {
    const h = await startClient()
    const entries = []
    for (let i = 0; i < 50; i++) {
      entries.push({
        entryType: 'resource',
        initiatorType: i % 2 === 0 ? 'fetch' : 'xmlhttprequest',
        name: `${ORIGIN}/api/items?q=${i}&token=${SECRET}`,
        duration: 10,
        responseStatus: 200,
      })
    }
    for (let i = 0; i < 60; i++) {
      entries.push({
        entryType: 'resource',
        initiatorType: 'fetch',
        name: `https://external.invalid/api/items?q=${i}`,
        duration: 4000,
        responseStatus: 500,
      })
    }
    for (let i = 0; i < 60; i++) {
      entries.push({
        entryType: 'resource',
        initiatorType: 'fetch',
        name: `${ORIGIN}${ROUTE}?n=${i}`,
        duration: 4000,
        responseStatus: 500,
      })
    }
    h.perf.emit('resource', entries)
    await h.tick(h.ticksToAlive())
    const diagnostics = h.byType('alive')[0]?.body?.diagnostics
    ok('50 same-origin queries to one path count as repeatedRequests; external and beacon requests are excluded',
      sameCounters(diagnostics, { repeatedRequests: 50 }), diagnostics)
    const wire = JSON.stringify(h.requests.map((request) => request.body))
    ok('repeated query URLs and tokens never reach the beacon', !wire.includes(SECRET) && !wire.includes('/api/items') && !wire.includes('external.invalid'))
  }

  console.log('── startup diagnostics: long task ──')
  {
    const h = await startClient()
    h.perf.emit('longtask', [{ entryType: 'longtask', duration: 800 }])
    h.perf.emit('longtask', [{ entryType: 'longtask', duration: 1250 }])
    await h.tick(h.ticksToAlive())
    const diagnostics = h.byType('alive')[0]?.body?.diagnostics
    ok('a long task >= 1000 ms is reported as its peak, a shorter one is ignored',
      sameCounters(diagnostics, { longTaskMs: 1250 }), diagnostics)
  }

  console.log('── startup diagnostics: privacy ──')
  {
    const h = await startClient()
    h.events.dispatch('error', { message: `boom ${SECRET}`, stack: `at ${SECRET}` })
    h.events.dispatch('unhandledrejection', { reason: { secret: SECRET } })
    const entries = [
      {
        entryType: 'resource',
        initiatorType: 'fetch',
        name: `${ORIGIN}/api/${SECRET}?token=${SECRET}`,
        duration: 4000,
        responseStatus: 500,
        requestBody: SECRET,
        errorMessage: SECRET,
      },
      {
        entryType: 'resource',
        initiatorType: 'fetch',
        name: `https://external.invalid/${SECRET}?token=${SECRET}`,
        duration: 9000,
        responseStatus: 500,
      },
    ]
    for (let i = 0; i < 50; i++) {
      entries.push({
        entryType: 'resource',
        initiatorType: 'fetch',
        name: `${ORIGIN}/api/feed?token=${SECRET}&i=${i}`,
        duration: 5,
        responseStatus: 200,
      })
    }
    h.perf.emit('resource', entries)
    h.perf.emit('longtask', [{ entryType: 'longtask', duration: 1100 }])
    h.perf.emit('navigation', [{ entryType: 'navigation', loadEventEnd: 5200, duration: 5200 }])
    await h.tick(h.ticksToAlive())
    const payload = h.byType('alive')[0]?.body
    const diagnostics = payload?.diagnostics
    const expected = { failedRequests: 1, jsErrors: 1, loadMs: 5200, longTaskMs: 1100, rejections: 1, repeatedRequests: 50, slowRequests: 1 }
    ok('privacy: diagnostics hold only the allowed numeric counters', sameCounters(diagnostics, expected) &&
      Object.keys(diagnostics || {}).every((key) => ALLOWED_DIAGNOSTICS.includes(key)) &&
      Object.values(diagnostics || {}).every((value) => typeof value === 'number' && Number.isFinite(value)), diagnostics)
    ok('privacy: only bootId, type and diagnostics are on the wire',
      eq(Object.keys(payload || {}).sort(), ['bootId', 'diagnostics', 'type']))
    const wire = JSON.stringify(h.requests.map((request) => request.body))
    ok('privacy: error messages, rejection values, URLs, paths and tokens never reach the beacon',
      !wire.includes(SECRET) && !wire.includes('boom') && !wire.includes('external.invalid') && !wire.includes(ORIGIN) &&
      !wire.includes('/api/') && !wire.includes(ROUTE + '?'))
  }

  console.log('── startup diagnostics: cleanup ──')
  {
    const h = await startClient({ visible: 'hidden' })
    await h.tick(h.ticksToAlive())
    ok('hidden startup suspends polling and disconnects all observers',
      !h.intervals.size && !h.perf.active().length && eq(h.events.types(), ['visibilitychange']) && h.requests.length === 1)
    globalThis.document.visibilityState = 'visible'
    h.events.dispatch('visibilitychange')
    await h.tick(h.ticksToAlive())
    ok('resume records just one visible boot and releases the listener',
      h.byType('alive').length === 1 && !h.intervals.size && !h.events.count())
  }
  {
    const h = await startClient()
    ok('cleanup: startup installs error and unhandledrejection listeners, three observers and one interval',
      h.events.count() === 2 && eq(h.events.types(), ['error', 'unhandledrejection']) &&
      h.perf.active().length === 3 && h.intervals.size === 1)
    h.cleanup()
    const state = h.cleanupState()
    ok('cleanup: disposing the effect disconnects observers, removes listeners and clears the interval',
      state.timers === 0 && state.listeners === 0 && state.activeObservers === 0 && state.disconnectedObservers === true, state)
    h.events.dispatch('error', { message: SECRET })
    h.perf.emit('resource', [{ entryType: 'resource', initiatorType: 'fetch', name: `${ORIGIN}/api/after`, duration: 4000, responseStatus: 500 }])
    h.perf.emit('longtask', [{ entryType: 'longtask', duration: 5000 }])
    await h.tick(4)
    ok('cleanup: after disposing, no further beacon is sent and late events do nothing',
      h.requests.length === 1 && h.byType('alive').length === 0 && h.byType('broken').length === 0)
  }
  {
    const h = await startClient({ respond: () => { throw new Error(`offline ${SECRET}`) } })
    const state = h.cleanupState()
    ok('cleanup: a rejected loading beacon stops and tears everything down',
      h.requests.length === 1 && state.timers === 0 && state.listeners === 0 && state.disconnectedObservers === true, state)
    await h.tick(4)
    ok('cleanup: the stopped client never sends alive', h.byType('alive').length === 0 && h.requests.length === 1)
  }
} finally {
  globalThis.fetch = saved.fetch
  globalThis.document = saved.document
  globalThis.setInterval = saved.setInterval
  globalThis.clearInterval = saved.clearInterval
}

console.log(`\nSTARTUP DIAGNOSTICS — ${total} assertions, ${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)

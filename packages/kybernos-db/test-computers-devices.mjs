// Connected devices screen (screens/computers-devices.js): read-only GET routes, native kit helpers,
// no identifier or pairing secret exposed, missing vs empty vs error kept apart, refresh via redraw().
//
//   node --test packages/kybernos-db/test-computers-devices.mjs

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const SRC = readFileSync(new URL('./screens/computers-devices.js', import.meta.url), 'utf8')
const A_URL = '/kybernos-cloud/account'
const L_URL = '/kybernos-mobile/remote/status'
const U_URL = '/kybernos-phone-usb/status'
const NOW = Date.parse('2026-12-29T00:00:00Z')

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const reply = (entry = {}) => {
  const status = entry.status ?? 200
  const headers = entry.headers ?? { 'content-type': 'application/json; charset=utf-8' }
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
    json: async () => {
      if (entry.badJson) throw new SyntaxError('not json')
      return entry.body
    },
  }
}

function makeHarness({ lang = 'fr', routes = {} } = {}) {
  const calls = []
  const A = {}
  const win = {}
  let redraws = 0
  const h = escapeHtml
  const ic = (name, size = 16) => `<svg data-ic="${h(name)}" width="${size}"></svg>`
  const lines = (list) => `<div class="rl">${list.join('')}</div>`
  const sec = (title, body, more = '', hint = '') => `<section data-sec="${h(title)}"><h3><span>${h(title)}</span>${more}</h3>${Array.isArray(body) ? lines(body) : body}${hint ? `<p class="hint">${h(hint)}</p>` : ''}</section>`
  const it = (icon, title, sub = '', end = '', a = '') => `<div data-it="${h(icon)}"><span>${h(title)}${sub ? `<small>${h(sub)}</small>` : ''}</span>${end}</div>`
  const long = (key, list, line, none, n = 6) => list.length ? `<div data-long="${h(key)}">${list.map((x, i) => line(x, i)).join('')}</div>` : `<p class="hint">${h(none)}</p>`
  const bdg = (title, tone = 'gray') => `<span class="bd ${h(tone)}">${h(title)}</span>`
  const btnS = (action, title, tone = 'soft', icon = '') => `<button class="bt ${h(tone)}" data-a="${h(action)}">${icon ? ic(icon) : ''}<span>${h(title)}</span></button>`
  const agoT = (ts) => `ago(${Math.round((NOW - ts) / 60000)}m)`
  const fe = (fr, en) => lang === 'fr' ? fr : en
  const fetch = async (url, opts = {}) => {
    calls.push({ url, opts })
    const entry = routes[url]
    if (entry === undefined) return reply({ status: 404, body: { ok: false } })
    const value = typeof entry === 'function' ? await entry(url, opts, calls.length) : entry
    if (value instanceof Error) throw value
    return reply(value)
  }
  runInNewContext(SRC, {
    window: win, A, MK: { filt: {}, pg: {} }, fe, h, ic, sec, it, long, bdg, btnS, agoT,
    moduleHeader: ({ icon, title, actions }) => ic(icon) + h(title) + actions,
    fetch, setTimeout, clearTimeout, AbortController, AbortSignal, console,
  })
  const devices = win.ccDevices({ redraw: () => { redraws++ } })
  return { devices, A, calls, get redraws() { return redraws } }
}

const accountBody = (list, extra = {}) => ({
  ok: true, connected: true,
  profile: { email: 'owner@example.test', name: 'Claire Morel', plan: 'pro' },
  plan: { label: 'Pro', key: 'pro' },
  devices: { total: 10, list },
  ...extra,
})
const linkedBody = (devices, extra = {}) => ({
  ok: true, available: true, running: true, enabled: true, connected: true, configured: true, entitled: true,
  computer: 'MacBook secret-host', max_devices: 8, relay: 'up', refused: 0, error: 'secret-error',
  pairing: { state: 'waiting', url: 'https://pair.example/#ONE-TIME-CODE', qr: { size: 1, modules: [[1]] }, sas: '482913', phone_label: 'Phone' },
  devices,
  ...extra,
})
const usbBody = (devices, extra = {}) => ({
  ok: true, adb: { available: true, version: 'adb 1.0.41' }, devices, chosen: null,
  config: { adbPath: '/secret/adb', requireApproval: { install: true, wipe: true } }, counters: { screenshots: 4 },
  ...extra,
})

const readyRoutes = () => ({
  [A_URL]: { body: accountBody([
    { kind: 'device', label: 'MacBook <img src=x onerror=alert(1)>', client: 'Kybernos <b>app</b>', last_used_at: '2026-12-28T23:40:00Z', created_at: '2026-12-01T10:00:00Z', current: true, id: 'account-id-secret' },
    { kind: 'browser', label: 'Chrome', client: 'Chrome 131', last_used_at: '2026-12-27T10:00:00Z', created_at: '2026-12-20T10:00:00Z', current: false },
  ]) },
  [L_URL]: { body: linkedBody([
    { id: 'device-secret-id-42', label: 'iPhone de <script>alert(1)</script>', created_at: '2026-12-20T10:00:00Z', last_seen_at: '2026-12-28T23:50:00Z', online: true, state: 'serving' },
    { id: 'device-secret-id-43', label: 'Pixel', created_at: '2026-12-21T10:00:00Z', last_seen_at: '2026-12-27T20:00:00Z', online: false, state: 'offline' },
  ]) },
  [U_URL]: { body: usbBody([
    { serial: 'SERIAL-SECRET-ABC', state: 'device', model: 'Pixel 8a', product: 'private-product', transportId: 'transport-secret', connection: 'usb' },
    { serial: 'SERIAL-SECRET-DEF', state: 'unauthorized', model: '', connection: 'usb' },
    { serial: '192.168.1.50:5555', state: 'offline', model: '<b>Galaxy</b>', connection: 'tcp' },
  ]) },
})

const emptyRoutes = () => ({
  [A_URL]: { body: { ok: true, connected: true, devices: { total: 0, list: [] } } },
  [L_URL]: { body: { ok: true, enabled: true, devices: [] } },
  [U_URL]: { body: { ok: true, adb: { available: true, version: 'adb 1.0.41' }, devices: [] } },
})

const missingRoutes = () => ({
  [A_URL]: { status: 404, body: { ok: false } },
  [L_URL]: { status: 404, body: { ok: false } },
  [U_URL]: { status: 404, body: { ok: false } },
})

test('classic script: only GET routes, native kit helpers, no action that writes', () => {
  assert.doesNotThrow(() => new Function(SRC))
  assert.doesNotMatch(SRC, /^\s*(?:import|export)\b/m)
  assert.match(SRC, /window\.ccDevices\s*=\s*\(/)
  assert.equal((SRC.match(/\bfetch\(/g) || []).length, 1, 'one fetch helper')
  assert.match(SRC, /method:\s*'GET'/)
  assert.equal(/\btoken\b/i.test(SRC), false, 'no token is read or written')
  for (const word of ["'POST'", "'PUT'", "'PATCH'", "'DELETE'", 'sendBeacon', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'document.cookie', '.innerHTML']) {
    assert.equal(SRC.includes(word), false, word)
  }
  for (const path of [A_URL, L_URL, U_URL]) assert.ok(SRC.includes("'" + path + "'"), path)
  for (const route of ['/enable', '/pair', '/devices/revoke', '/disconnect', '/sign-out', '/choose', '/config', '/install', '/interact', '/screenshot']) {
    assert.equal(SRC.includes(route), false, route)
  }
  for (const helper of ['sec(', 'it(', 'long(', 'bdg(', 'fe(', 'agoT(']) assert.ok(SRC.includes(helper), helper)
  assert.match(SRC, /A\.ccDevicesRefresh\s*=/)
})

test('each path is a real read-only route in its host module, and each icon exists', () => {
  const cloud = readFileSync(new URL('../kybernos-cloud/index.js', import.meta.url), 'utf8')
  assert.ok(cloud.includes("{ path: '/kybernos-cloud/account', method: 'GET'"))
  const usb = readFileSync(new URL('../kybernos-phone-usb/host.mjs', import.meta.url), 'utf8')
  assert.ok(usb.includes("{ path: '/kybernos-phone-usb/status', method: 'GET', run: status }"))
  const mobile = readFileSync(new URL('../kybernos-mobile/index.js', import.meta.url), 'utf8')
  assert.ok(mobile.includes("export const REMOTE_PREFIX = '/kybernos-mobile/remote/'"))
  assert.match(mobile, /status: 'GET'/)

  const icons = readFileSync(new URL('./screens/icons.js', import.meta.url), 'utf8')
  const kit = readFileSync(new URL('./screens/kit.js', import.meta.url), 'utf8')
  for (const name of ['smartphone', 'monitor', 'refresh-cw', 'rotate-ccw']) {
    assert.ok((icons + kit).includes(name + ':') || (icons + kit).includes("'" + name + "':"), name)
  }

  // The account answer keeps profile and plan beside the devices: only the sessions may reach the page.
  const account = SRC.slice(SRC.indexOf('const parseAccount'), SRC.indexOf('const parseLinked'))
  assert.equal(/profile|plan|email|\.token\b/.test(account), false, 'account parser reads only devices')
  const linked = SRC.slice(SRC.indexOf('const parseLinked'), SRC.indexOf('const parseUsb'))
  assert.equal(/\b(pairing|qr|sas|phone_url|phoneId|phone_id)\b/.test(linked), false, 'linked parser ignores pairing secrets')
})

test('ready lists show only display fields, escaped, with one read-only refresh action in both languages', async () => {
  const fr = makeHarness({ lang: 'fr', routes: readyRoutes() })
  await fr.devices.load()
  assert.equal(fr.redraws, 0, 'load never redraws')
  assert.deepEqual(fr.calls.map((c) => c.url), [A_URL, L_URL, U_URL])
  for (const call of fr.calls) {
    assert.equal(call.opts.method, 'GET')
    assert.equal(call.opts.cache, 'no-store')
    assert.equal(call.opts.credentials, 'same-origin')
    assert.equal(call.opts.body, undefined)
    assert.equal(call.opts.headers.accept, 'application/json')
    assert.deepEqual(Object.keys(call.opts.headers), ['accept'])
    assert.equal(call.opts.signal.aborted, false)
  }
  const frHtml = fr.devices.html()
  for (const secret of ['account-id-secret', 'device-secret-id-42', 'device-secret-id-43', 'https://pair.example', 'ONE-TIME-CODE', '482913', 'owner@example.test', 'Claire Morel', 'MacBook secret-host', 'SERIAL-SECRET-ABC', 'SERIAL-SECRET-DEF', '192.168.1.50', 'private-product', 'transport-secret', '/secret/adb']) {
    assert.equal(frHtml.includes(secret), false, secret)
  }
  assert.doesNotMatch(frHtml, /<img|<script|<[^>]+\son[a-z]+\s*=/i)
  assert.ok(frHtml.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(frHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(frHtml.includes('&lt;b&gt;Galaxy&lt;/b&gt;'))
  assert.deepEqual([...frHtml.matchAll(/data-a="([^"]*)"/g)].map((m) => m[1]), ['ccDevicesRefresh'])
  assert.equal((frHtml.match(/data-it=/g) || []).length, 7)
  for (const word of ['Appareils', 'Appareils connectés à ton compte', 'Téléphones associés', 'Téléphones Android en USB', 'Dernière activité ', 'Actuelle', 'Navigateur', 'En ligne', 'Hors ligne', 'Vu ', 'Prêt', 'À accepter', 'Sur le téléphone', '2 sur 10 sessions affichées.']) {
    assert.ok(frHtml.includes(word), word)
  }
  assert.equal((frHtml.match(/role="alert"/g) || []).length, 0)

  const en = makeHarness({ lang: 'en', routes: readyRoutes() })
  await en.devices.load()
  const enHtml = en.devices.html()
  for (const word of ['Devices', 'Devices signed in to your account', 'Paired phones', 'Android phones on USB', 'Last active ', 'Current', 'Browser', 'Online', 'Offline', 'Seen ', 'Ready', 'To accept', 'On the phone', 'Android phone', '2 of 10 sessions shown.']) {
    assert.ok(enHtml.includes(word), word)
  }
  assert.ok(enHtml.includes('iPhone de &lt;script&gt;alert(1)&lt;/script&gt;'))
})

test('empty, missing, unavailable and disabled states stay distinct in both languages', async () => {
  const empty = makeHarness({ lang: 'fr', routes: emptyRoutes() })
  await empty.devices.load()
  const emptyFr = empty.devices.html()
  for (const word of ['Aucun appareil n’est connecté à ce compte.', 'Aucun téléphone n’est associé à cet ordinateur.', 'Aucun téléphone Android détecté.']) assert.ok(emptyFr.includes(word), word)
  assert.equal((emptyFr.match(/role="alert"/g) || []).length, 0)
  assert.deepEqual([...emptyFr.matchAll(/data-a="([^"]*)"/g)].map((m) => m[1]), ['ccDevicesRefresh'], 'no retry on an empty list')

  const emptyEn = makeHarness({ lang: 'en', routes: emptyRoutes() })
  await emptyEn.devices.load()
  const emptyHtmlEn = emptyEn.devices.html()
  for (const word of ['No device is signed in to this account.', 'No phone is paired to this computer.', 'No Android phone found.']) assert.ok(emptyHtmlEn.includes(word), word)

  const missing = makeHarness({ lang: 'fr', routes: missingRoutes() })
  await missing.devices.load()
  const missingFr = missing.devices.html()
  for (const word of ['Kybernos Cloud n’est pas disponible', 'L’appairage de téléphone n’est pas disponible', 'Android USB n’est pas disponible']) assert.ok(missingFr.includes(word), word)
  assert.equal(/Aucun appareil|Aucun téléphone/.test(missingFr), false, 'missing is not empty')
  assert.equal((missingFr.match(/role="alert"/g) || []).length, 0)
  assert.deepEqual([...missingFr.matchAll(/data-a="([^"]*)"/g)].map((m) => m[1]), ['ccDevicesRefresh'])

  const missingEn = makeHarness({ lang: 'en', routes: missingRoutes() })
  await missingEn.devices.load()
  const missingHtmlEn = missingEn.devices.html()
  for (const word of ['Kybernos Cloud is not available', 'Phone pairing is not available', 'Android USB is not available']) assert.ok(missingHtmlEn.includes(word), word)

  // A web page in place of JSON is a missing route too, never a parse error or an empty list.
  const htmlFallback = makeHarness({ routes: { ...missingRoutes(), [A_URL]: { status: 200, headers: { 'content-type': 'text/html' }, body: { ok: true, devices: { total: 0, list: [] } } } } })
  await htmlFallback.devices.load()
  assert.ok(htmlFallback.devices.html().includes('Kybernos Cloud n’est pas disponible'))

  const disabled = makeHarness({ lang: 'fr', routes: { ...emptyRoutes(), [L_URL]: { body: linkedBody([{ id: 'secret-id', label: 'Doit rester cache', state: 'serving', online: true }], { enabled: false }) } } })
  await disabled.devices.load()
  const disabledFr = disabled.devices.html()
  assert.ok(disabledFr.includes('L’appairage de téléphone est désactivé dans les réglages de cet ordinateur.'))
  assert.equal(disabledFr.includes('Doit rester cache'), false, 'a disabled module lists nothing')
  assert.deepEqual([...disabledFr.matchAll(/data-a="([^"]*)"/g)].map((m) => m[1]), ['ccDevicesRefresh'])
  assert.equal(disabled.calls.some((c) => c.url.includes('/enable')), false)

  const disabledEn = makeHarness({ lang: 'en', routes: { ...emptyRoutes(), [L_URL]: { body: linkedBody([], { enabled: false }) } } })
  await disabledEn.devices.load()
  assert.ok(disabledEn.devices.html().includes('Phone pairing is turned off in this computer’s settings.'))

  const noAdb = makeHarness({ lang: 'fr', routes: { ...emptyRoutes(), [U_URL]: { body: { ok: true, adb: { available: false, version: '' }, devices: [] } } } })
  await noAdb.devices.load()
  const noAdbHtml = noAdb.devices.html()
  assert.ok(noAdbHtml.includes('ADB n’est pas installé ou n’est pas accessible'))
  assert.equal(noAdbHtml.includes('Aucun téléphone Android détecté'), false)

  const unavailable = makeHarness({ routes: { ...readyRoutes(), [L_URL]: { body: linkedBody([], { available: false }) } } })
  await unavailable.devices.load()
  assert.ok(unavailable.devices.html().includes('L’appairage de téléphone n’est pas disponible'))
})

test('account signed-out, ended session, unreadable answer and missing device list are told apart', async () => {
  const cases = [
    [{ ok: false, connected: false, status: 'none' }, 'Tu n’es pas connecté à Kybernos Cloud.', 0],
    [{ ok: false, connected: false, status: 'revoked', error: 'session_ended' }, 'Ta session Kybernos Cloud a pris fin.', 0],
    [{ ok: false, connected: false, status: 'unreadable' }, 'Les appareils connectés n’ont pas pu être lus.', 1],
    [{ ok: true, connected: true, devices: null }, 'Les appareils connectés n’ont pas pu être lus.', 1],
    [{ ok: false, connected: true, error: 'refuse', status: 403 }, 'Les appareils connectés n’ont pas pu être lus.', 1],
    [{ ok: true, connected: true, devices: { total: 3, list: [{ kind: 'unknown' }] } }, 'Les appareils connectés n’ont pas pu être lus.', 1],
  ]
  for (const [body, expected, alerts] of cases) {
    const h = makeHarness({ routes: { ...emptyRoutes(), [A_URL]: { body } } })
    await h.devices.load()
    const out = h.devices.html()
    assert.ok(out.includes(expected), JSON.stringify(body) + ' -> ' + expected)
    assert.equal((out.match(/role="alert"/g) || []).length, alerts, JSON.stringify(body))
    if (!alerts) assert.equal(out.includes('Aucun appareil n’est connecté'), false)
  }
})

test('errors show retry, never an empty claim, and A.ccDevicesRefresh reloads then redraws once', async () => {
  const routes = {
    [A_URL]: { status: 500, body: { ok: false } },
    [L_URL]: () => new Error('offline'),
    [U_URL]: { status: 200, badJson: true, body: {} },
  }
  const h = makeHarness({ routes })
  await assert.doesNotReject(h.devices.load())
  const broken = h.devices.html()
  for (const word of ['Les appareils connectés n’ont pas pu être lus.', 'Les téléphones associés n’ont pas pu être lus.', 'Les téléphones Android n’ont pas pu être lus.']) assert.ok(broken.includes(word), word)
  assert.equal((broken.match(/role="alert"/g) || []).length, 3)
  assert.equal((broken.match(/data-a="ccDevicesRefresh"/g) || []).length, 4, 'header refresh plus one retry per error')
  assert.equal(/Aucun appareil|Aucun téléphone/.test(broken), false)
  assert.equal(h.redraws, 0)
  assert.equal(typeof h.A.ccDevicesRefresh, 'function')

  Object.assign(routes, emptyRoutes())
  await h.A.ccDevicesRefresh()
  assert.equal(h.redraws, 1, 'the user action repaints once')
  assert.equal(h.calls.length, 6, 'refresh read all three routes again')
  const repaired = h.devices.html()
  assert.equal((repaired.match(/role="alert"/g) || []).length, 0)
  assert.ok(repaired.includes('Aucun appareil n’est connecté à ce compte.'))
})

test('an aborted or superseded read never replaces the screen, and a user refresh still repaints', async () => {
  const ctrl = new AbortController()
  ctrl.abort()
  const pre = makeHarness({ routes: readyRoutes() })
  await pre.devices.load(ctrl.signal)
  assert.equal(pre.calls.length, 0)
  assert.ok(pre.devices.html().includes('Lecture des appareils connectés…'))

  const pending = new AbortController()
  const waiting = makeHarness({
    routes: {
      [A_URL]: (url, opts) => new Promise((resolve, reject) => opts.signal.addEventListener('abort', () => reject(new Error('AbortError')), { once: true })),
      [L_URL]: (url, opts) => new Promise((resolve, reject) => opts.signal.addEventListener('abort', () => reject(new Error('AbortError')), { once: true })),
      [U_URL]: (url, opts) => new Promise((resolve, reject) => opts.signal.addEventListener('abort', () => reject(new Error('AbortError')), { once: true })),
    },
  })
  const flight = waiting.devices.load(pending.signal)
  await new Promise((resolve) => setTimeout(resolve, 0))
  pending.abort()
  await flight
  const out = waiting.devices.html()
  assert.ok(out.includes('Lecture des appareils connectés…'))
  assert.equal((out.match(/role="alert"/g) || []).length, 0, 'an abort is not a read error')

  // The first read answers last: only the latest read may be stored.
  let releaseFirst
  let accountCalls = 0
  const stale = makeHarness({
    routes: {
      [A_URL]: () => {
        accountCalls++
        if (accountCalls === 1) return new Promise((resolve) => { releaseFirst = resolve })
        return { body: { ok: true, connected: true, devices: { total: 0, list: [] } } }
      },
      [L_URL]: { body: linkedBody([]) },
      [U_URL]: { body: usbBody([]) },
    },
  })
  const oldRead = stale.devices.load()
  while (!releaseFirst) await new Promise((resolve) => setTimeout(resolve, 1))
  await stale.devices.load()
  releaseFirst({ body: accountBody([{ kind: 'device', label: 'STALE-LABEL', current: false }]) })
  await oldRead
  const staleHtml = stale.devices.html()
  assert.equal(staleHtml.includes('STALE-LABEL'), false)
  assert.ok(staleHtml.includes('Aucun appareil n’est connecté à ce compte.'))

  // A click after an interrupted read uses a fresh read and repaints.
  const h = makeHarness({ routes: readyRoutes() })
  await h.A.ccDevicesRefresh()
  assert.equal(h.redraws, 1)
  assert.equal(h.calls.length, 3)
  assert.ok(h.devices.html().includes('MacBook &lt;img src=x onerror=alert(1)&gt;'))
})

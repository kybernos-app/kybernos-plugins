// Private/on-premise section (screens/computers-private.js): real status routes, official settings seam, no credentials/endpoints,
// truthful missing vs empty vs error states, read-only GETs only. Fixtures only; no real calls.
//
//   node --test packages/kybernos-db/test-computers-private.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const SRC = readFileSync(new URL('./screens/computers-private.js', import.meta.url), 'utf8')
const SERVERS_URL = '/kybernos-servers/status'
const REMOTE_URL = '/kybernos-remote-computers/status'

const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const reply = (entry = {}) => {
  const status = entry.status ?? 200
  const headers = entry.headers ?? { 'content-type': 'application/json; charset=utf-8' }
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: name => headers[String(name).toLowerCase()] ?? null },
    json: async () => { if (entry.badJson) throw new SyntaxError('bad json'); return entry.body },
  }
}

function makeHarness({ lang = 'fr', routes = {} } = {}) {
  const calls = [], toasts = [], win = {}, A = {}
  let redraws = 0, reloads = 0
  const h = escapeHtml
  const ic = (name, size = 16) => `<svg data-ic="${h(name)}" width="${size}"></svg>`
  const lines = list => `<div class="rl">${list.join('')}</div>`
  const sec = (title, body, more = '', hint = '') => `<section class="fs own" data-sec="${h(title)}"><h3 class="hx3"><span>${h(title)}</span><span class="sp"></span>${more}</h3>${Array.isArray(body) ? lines(body) : body}${hint ? `<p class="hint">${h(hint)}</p>` : ''}</section>`
  const it = (icon, title, sub = '', end = '') => `<div data-it="${h(icon)}"><span>${h(title)}${sub ? `<small>${h(sub)}</small>` : ''}</span>${end}</div>`
  const bdg = (title, tone = 'gray') => `<span class="bd ${h(tone)}">${h(title)}</span>`
  const btnS = (action, title, tone = 'soft', icon = '') => `<button class="bt ${h(tone)}" data-a="${h(action)}">${icon ? ic(icon) : ''}<span>${h(title)}</span></button>`
  const fe = (fr, en) => lang === 'fr' ? fr : en
  const fetch = async (url, opts = {}) => {
    calls.push({ url, opts })
    const key = url === SERVERS_URL ? 'servers' : url === REMOTE_URL ? 'remote' : 'other'
    const entry = routes[key]
    if (typeof entry === 'function') {
      const value = await entry(opts, calls.length)
      if (value instanceof Error) throw value
      return reply(value)
    }
    if (entry === undefined) return reply({ status: 404, body: { ok: false, error: 'not_found' } })
    if (entry instanceof Error) throw entry
    return reply(entry)
  }
  runInNewContext(SRC, {
    window: win, A, fe, h, ic, lines, sec, it, bdg, btnS, toast: t => toasts.push(String(t)),
    fetch, AbortController, AbortSignal, console,
  })
  const priv = win.ccPrivate({ redraw: () => { redraws++ }, reload: () => { reloads++ } })
  return { priv, win, A, calls, toasts, get redraws() { return redraws }, get reloads() { return reloads } }
}

const serversOk = () => ({ body: {
  ok: true,
  cloud: {
    server: { id: 'kybernos-cloud', name: 'Kybernos Cloud', api: 'https://api.secret.example', web: 'https://web.secret.example', connected: true },
    source: 'registry', error: '', rejected: [{ id: 'rejected-secret', error: 'bad_api' }],
    servers: [
      { id: 'kybernos-cloud', name: 'Kybernos Cloud', active: true, connected: true, api: 'https://api.secret.example', web: 'https://web.secret.example', llm: 'api', connections: true },
      { id: 'srv-secret-id', name: 'Atelier <b>privé</b>', active: false, connected: false, api: 'https://atelier.secret.example', web: 'https://atelier.secret.example/app', llm: 'none' },
      { id: 'srv-secret-two', name: 'Entreprise & fils', active: false, connected: true, api: 'https://entreprise.secret.example', llm: 'none' },
    ],
  },
} })
const remoteOk = () => ({ body: {
  ok: true, chosen: null, uses: { tasks: 7, files: 3 },
  servers: [
    { id: 'remote-secret-1', name: 'Atelier <i>GPU</i>', type: 'opensandbox', address: 'https://e2b.secret.example', computersAddress: 'https://comp.secret.example', image: 'registry.secret/image:tag', cpu: 4, memoryGb: 8, gpu: 1, idleMin: 10, aloneHours: 4 },
    { id: 'remote-secret-2', name: 'Bureau E2B', type: 'e2b-own', address: 'https://own.secret.example', image: '', cpu: 2, memoryGb: 4, gpu: 0, idleMin: 20, aloneHours: 2 },
    { id: 'remote-secret-3', name: 'E2B en ligne', type: 'e2b', address: 'https://online.secret.example', image: '', cpu: 0, memoryGb: 0, gpu: 0, idleMin: 10, aloneHours: 1 },
    { id: 'remote-secret-4', name: 'Boîtier maison', type: 'weird-type', address: 'https://weird.secret.example', image: '', cpu: 0, memoryGb: 0, gpu: 0, idleMin: 10, aloneHours: 1 },
  ],
  computers: [
    { id: 'computer-secret-1', server: 'remote-secret-1', state: 'awake', startedAt: '2026-12-29T01:00:00Z', cpu: 4, memoryGb: 8, gpu: 1, tasks: [{ id: 't1', command: 'curl https://secret.example --token TOPSECRET', startedAt: '2026-12-29T01:00:01Z' }] },
    { id: 'computer-secret-2', server: 'remote-secret-1', state: 'asleep', startedAt: '2026-12-29T01:00:00Z', cpu: 4, memoryGb: 8, gpu: 1, tasks: [] },
    { id: 'computer-secret-3', server: 'remote-secret-2', state: 'asleep', startedAt: '2026-12-29T01:00:00Z', cpu: 2, memoryGb: 4, gpu: 0, tasks: [] },
    { id: 'computer-secret-4', server: 'remote-secret-4', state: 'weird-state', startedAt: '2026-12-29T01:00:00Z', tasks: [] },
  ],
} })
const emptyAll = () => ({
  servers: { body: { ok: true, cloud: { server: null, source: 'default', error: '', rejected: [], servers: [] } } },
  remote: { body: { ok: true, chosen: null, uses: { tasks: 0, files: 0 }, servers: [], computers: [] } },
})

test('classic read-only script: real routes, official seam, native kit, no credential field or address', () => {
  assert.doesNotThrow(() => new Function(SRC))
  assert.match(SRC, /window\.ccPrivate\s*=\s*\(\s*\{\s*redraw,\s*reload\s*\}\s*=\s*\{\}\s*\)/)
  assert.match(SRC, /ccPrivateT\s*=/)
  assert.match(SRC, /\btu\s*\(/)
  for (const helper of ['sec(', 'it(', 'lines(', 'btnS(', 'bdg(', 'h(']) assert.ok(SRC.includes(helper), helper)
  assert.equal((SRC.match(/\bfetch\s*\(/g) || []).length, 1, 'one read helper')
  assert.match(SRC, /method:\s*'GET'/)
  for (const bad of ["'POST'", "'PUT'", "'PATCH'", "'DELETE'", 'XMLHttpRequest', 'sendBeacon', 'localStorage', 'sessionStorage', '.innerHTML', '<input', '<textarea', 'type="password"']) {
    assert.equal(SRC.includes(bad), false, bad)
  }
  for (const path of [SERVERS_URL, REMOTE_URL]) assert.ok(SRC.includes("'" + path + "'"), path)
  for (const post of ['/kybernos-servers/check', '/kybernos-servers/add', '/kybernos-servers/switch', '/kybernos-servers/rename', '/kybernos-servers/remove', '/kybernos-remote-computers/save', '/kybernos-remote-computers/check', '/kybernos-remote-computers/try', '/kybernos-remote-computers/remove', '/kybernos-remote-computers/stop', '/kybernos-remote-computers/choose']) {
    assert.equal(SRC.includes(post), false, post)
  }
  assert.ok(SRC.includes('__KB_SETTINGS_PAGE__'))
  assert.ok(SRC.includes("'kybernos-servers'") && SRC.includes("'kybernos-remote-computers'"))
  // The fixtures below prove the two paths exist in their host modules, and the seam in the shell client.
  const serversHost = readFileSync(new URL('../kybernos-servers/host.mjs', import.meta.url), 'utf8')
  const remoteHost = readFileSync(new URL('../kybernos-remote-computers/host.mjs', import.meta.url), 'utf8')
  const pluginClient = readFileSync(new URL('../kybernos-plugin/client.js', import.meta.url), 'utf8')
  assert.ok(serversHost.includes("{ path: '/kybernos-servers/status', method: 'GET', run: status }"))
  assert.ok(remoteHost.includes("{ path: '/kybernos-remote-computers/status', method: 'GET', run: status }"))
  assert.ok(pluginClient.includes('window.__KB_SETTINGS_PAGE__ = kbOpenSettingsPage'))
})

test('loading, then real GET reads only; sections carry no header and repaint waits for the user action', async () => {
  const h = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  const before = h.priv.html()
  assert.ok(before.includes('Lecture des serveurs'))
  assert.ok(before.includes('Lecture des ordinateurs distants'))
  assert.equal(h.calls.length, 0)
  assert.match(before, /^<section class="fs own"/)
  assert.equal(before.includes('<header'), false)
  assert.equal(before.includes('<h1'), false)
  await h.priv.load()
  assert.equal(h.redraws, 0, 'load never redraws')
  assert.equal(h.calls.length, 2)
  assert.deepEqual(h.calls.map(c => c.url), [SERVERS_URL, REMOTE_URL])
  for (const call of h.calls) {
    assert.equal(call.opts.method, 'GET')
    assert.equal(call.opts.cache, 'no-store')
    assert.equal(call.opts.credentials, 'same-origin')
    assert.equal(call.opts.body, undefined)
    assert.equal(call.opts.headers.accept, 'application/json')
  }
  const html = h.priv.html()
  assert.equal((html.match(/<section /g) || []).length, 2)
  assert.equal(html.includes('<header'), false)
  assert.equal(html.includes('<h1'), false)
  // Refresh action: reloads both reads once, then repaints once.
  await h.A.ccPrivateRefresh()
  assert.equal(h.calls.length, 4)
  assert.equal(h.redraws, 1)
})

test('ready rows: names, states, types and capabilities; endpoints, ids, commands and secrets never reach HTML', async () => {
  const fr = makeHarness({ lang: 'fr', routes: { servers: serversOk(), remote: remoteOk() } })
  await fr.priv.load()
  const out = fr.priv.html()
  for (const secret of ['api.secret.example', 'web.secret.example', 'atelier.secret.example', 'entreprise.secret.example', 'rejected-secret', 'srv-secret-id', 'srv-secret-two',
    'e2b.secret.example', 'own.secret.example', 'online.secret.example', 'weird.secret.example', 'comp.secret.example', 'registry.secret/image', 'remote-secret-1', 'remote-secret-2', 'remote-secret-3', 'remote-secret-4',
    'computer-secret-1', 'TOPSECRET', 'curl https://secret.example', 'secret.example']) {
    assert.equal(out.includes(secret), false, secret)
  }
  assert.ok(out.includes('Kybernos Cloud'))
  assert.ok(out.includes('Atelier &lt;b&gt;privé&lt;/b&gt;'))
  assert.ok(out.includes('Entreprise &amp; fils'))
  assert.ok(fr.priv.html().includes('Atelier &lt;i&gt;GPU&lt;/i&gt;'))
  for (const word of ['Actif', 'Connecté', 'Non connecté', 'OpenSandbox', 'GPU possible', '4 CPU, 8 Go, 1 GPU', 'E2B auto-hébergé', 'sans GPU', 'E2B en ligne',
    'Type non pris en charge', 'capacités non communiquées', '1 actif', '1 en veille', '1 autre', 'Aucun lancé', '7 tâche(s) et 3 fichier(s)',
    'entrée(s) de serveur ignorée(s).', 'Réglages › Serveurs', 'Réglages › Ordinateurs distants']) {
    assert.ok(out.includes(word), word)
  }
  assert.equal(out.includes('<script'), false)
  for (const bad of ['<b>privé</b>', '<i>GPU</i>']) assert.equal(out.includes(bad), false)

  const en = makeHarness({ lang: 'en', routes: { servers: serversOk(), remote: remoteOk() } })
  await en.priv.load()
  const enHtml = en.priv.html()
  for (const word of ['Servers', 'Active', 'Connected', 'Not connected', 'Private and on-premise computers', 'OpenSandbox', 'GPU possible', 'E2B online', 'Self-hosted E2B', 'no GPU', 'Unsupported type', 'capabilities not reported', '1 active', '1 asleep', '1 other', 'None running', '7 task(s) and 3 file(s)', 'server entry(ies) ignored', 'Settings › Servers', 'Settings › Remote computers']) {
    assert.ok(enHtml.includes(word), word)
  }
})

test('official settings seam: ids passed to window.__KB_SETTINGS_PAGE__, parent fallback, and a truthful fallback when absent', async () => {
  const h = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  const opened = []
  h.win.__KB_SETTINGS_PAGE__ = names => { opened.push(names) }
  h.A.ccPrivateServers()
  h.A.ccPrivateRemote()
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [['kybernos-servers'], ['kybernos-remote-computers']])
  assert.equal(h.calls.length, 0, 'opening settings makes no request from this screen')

  const p = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  const parentOpened = []
  delete p.win.__KB_SETTINGS_PAGE__
  p.win.parent = { __KB_SETTINGS_PAGE__: names => { parentOpened.push(names) } }
  p.A.ccPrivateServers()
  p.A.ccPrivateRemote()
  assert.deepEqual(JSON.parse(JSON.stringify(parentOpened)), [['kybernos-servers'], ['kybernos-remote-computers']])

  const none = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  assert.doesNotThrow(() => none.A.ccPrivateServers())
  assert.doesNotThrow(() => none.A.ccPrivateRemote())
  assert.equal(none.toasts.some(t => t.includes('Réglages › Serveurs')), true)
  assert.equal(none.toasts.some(t => t.includes('Réglages › Ordinateurs distants')), true)
  assert.equal(none.calls.length, 0)
})

test('missing routes are not empty lists, and an HTML fallback counts as missing', async () => {
  const h = makeHarness({ routes: {} })
  await h.priv.load()
  const out = h.priv.html()
  assert.ok(out.includes('La gestion des serveurs n’est pas disponible sur cet ordinateur.'))
  assert.ok(out.includes('La gestion des ordinateurs distants n’est pas disponible sur cet ordinateur.'))
  assert.equal(/Aucun serveur n’est listé|Aucun ordinateur distant configuré/.test(out), false)
  assert.equal(out.includes('data-a="ccPrivateServers"'), false, 'a disabled module offers no dead settings button')
  assert.equal(out.includes('data-a="ccPrivateRemote"'), false)

  const htmlFallback = makeHarness({ routes: { servers: { status: 200, headers: { 'content-type': 'text/html' }, body: { ok: true } }, remote: { status: 404 } } })
  await htmlFallback.priv.load()
  assert.ok(htmlFallback.priv.html().includes('La gestion des serveurs n’est pas disponible'))

  const en = makeHarness({ lang: 'en', routes: {} })
  await en.priv.load()
  const enHtml = en.priv.html()
  assert.ok(enHtml.includes('Server management is not available on this computer.'))
  assert.ok(enHtml.includes('Remote computer management is not available on this computer.'))
})

test('cloud-missing and empty states stay distinct; malformed answers are errors', async () => {
  const noCloud = makeHarness({ routes: { servers: { body: { ok: true, cloud: null } }, remote: emptyAll().remote } })
  await noCloud.priv.load()
  const noCloudHtml = noCloud.priv.html()
  assert.ok(noCloudHtml.includes('le module Kybernos Cloud n’est pas chargé'))
  assert.ok(noCloudHtml.includes('Aucun ordinateur distant configuré'))
  assert.ok(noCloudHtml.includes('data-a="ccPrivateServers"'), 'the official Servers page is still reachable')
  assert.equal(noCloudHtml.includes('Aucun serveur n’est listé'), false)

  const errCloud = makeHarness({ routes: { servers: { body: { ok: false, error: 'cloud_plugin_missing' } }, remote: emptyAll().remote } })
  await errCloud.priv.load()
  assert.ok(errCloud.priv.html().includes('le module Kybernos Cloud n’est pas chargé'))

  const empty = makeHarness({ routes: emptyAll() })
  await empty.priv.load()
  const emptyHtml = empty.priv.html()
  assert.ok(emptyHtml.includes('Aucun serveur n’est listé.'))
  assert.ok(emptyHtml.includes('Aucun ordinateur distant configuré. Ajoute un serveur dans Réglages › Ordinateurs distants.'))
  assert.equal(emptyHtml.includes('role="alert"'), false)

  const en = makeHarness({ lang: 'en', routes: emptyAll() })
  await en.priv.load()
  assert.ok(en.priv.html().includes('No server is listed.'))
  assert.ok(en.priv.html().includes('No remote computer configured.'))
})

test('errors show retry (never an empty claim); retry repaints after reading both routes again', async () => {
  const routes = { servers: { status: 500, body: {} }, remote: () => new Error('offline') }
  const h = makeHarness({ routes })
  await assert.doesNotReject(h.priv.load())
  const broken = h.priv.html()
  assert.ok(broken.includes('Les serveurs n’ont pas pu être lus.'))
  assert.ok(broken.includes('Les ordinateurs distants n’ont pas pu être lus.'))
  assert.equal((broken.match(/role="alert"/g) || []).length, 2)
  assert.equal((broken.match(/data-a="ccPrivateRefresh"/g) || []).length, 2)
  assert.equal(/Aucun serveur|Aucun ordinateur distant/.test(broken), false)
  assert.equal(h.redraws, 0)

  routes.servers = serversOk(); routes.remote = remoteOk()
  await h.A.ccPrivateRefresh()
  assert.equal(h.redraws, 1)
  assert.equal(h.calls.length, 4)
  const fixed = h.priv.html()
  assert.equal((fixed.match(/role="alert"/g) || []).length, 0)
  assert.ok(fixed.includes('Kybernos Cloud'))

  for (const [value, label] of [
    [{ servers: { badJson: true, body: {} }, remote: remoteOk() }, 'bad json'],
    [{ servers: { body: { ok: true, cloud: { servers: 'nope' } } }, remote: remoteOk() }, 'servers not array'],
    [{ servers: serversOk(), remote: { body: { ok: true, servers: [] } } }, 'computers missing'],
    [{ servers: serversOk(), remote: { body: { ok: false, error: 'internal' } } }, 'remote not ok'],
    [{ servers: { body: { ok: true, cloud: { servers: [{ id: 'x' }] } } }, remote: remoteOk() }, 'no valid server rows'],
    [{ servers: serversOk(), remote: { body: { ok: true, servers: [{ id: 'x' }], computers: [] } } }, 'no valid remote rows'],
  ]) {
    const bad = makeHarness({ routes: value })
    await bad.priv.load()
    assert.ok(bad.priv.html().includes('n’ont pas pu être lus.'), label)
    assert.equal(/Aucun serveur|Aucun ordinateur distant/.test(bad.priv.html()), false, label)
  }
})

test('server warnings are truthful and coded: active_unknown, other error, forced source, rejected count', async () => {
  const base = serversOk().body.cloud
  const h = makeHarness({ routes: { servers: { body: { ok: true, cloud: { ...base, error: 'active_unknown', source: 'env', rejected: [{ id: 'a', error: 'bad_api' }, { id: 'b', error: 'bad_id' }] } } }, remote: emptyAll().remote } })
  await h.priv.load()
  const out = h.priv.html()
  assert.ok(out.includes('n’est pas reconnu ; Kybernos Cloud reste utilisé'))
  assert.ok(out.includes('2 entrée(s) de serveur ignorée(s)'))
  assert.ok(out.includes('Le serveur actif est imposé par cet ordinateur'))
  assert.equal(out.includes('active_unknown'), false, 'raw codes are not shown')
  assert.equal(out.includes('<span class="bd green">Actif</span>'), true)
  assert.equal(out.includes('API'), false)

  const other = makeHarness({ routes: { servers: { body: { ok: true, cloud: { ...base, error: 'other_reason' } } }, remote: emptyAll().remote } })
  await other.priv.load()
  assert.ok(other.priv.html().includes('Le choix du serveur actif n’a pas pu être appliqué'))
  assert.equal(other.priv.html().includes('other_reason'), false)

  // No servers array but the active server is named: show it, never invent connected.
  const activeOnly = makeHarness({ routes: { servers: { body: { ok: true, cloud: { server: { name: 'Mon serveur', connected: false }, servers: [] } } }, remote: emptyAll().remote } })
  await activeOnly.priv.load()
  const activeHtml = activeOnly.priv.html()
  assert.ok(activeHtml.includes('Mon serveur'))
  assert.ok(activeHtml.includes('Actif'))
  assert.ok(activeHtml.includes('Non connecté'))
})

test('aborted or superseded reads never replace states; a user retry still repaints', async () => {
  const pre = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  const ac = new AbortController()
  ac.abort()
  await pre.priv.load(ac.signal)
  assert.equal(pre.calls.length, 0)
  assert.ok(pre.priv.html().includes('Lecture des serveurs'))

  const mid = makeHarness({ routes: {
    servers: (opts) => new Promise((resolve, reject) => opts.signal?.addEventListener('abort', () => reject(new Error('AbortError')), { once: true })),
    remote: (opts) => new Promise((resolve, reject) => opts.signal?.addEventListener('abort', () => reject(new Error('AbortError')), { once: true })),
  } })
  const ctrl = new AbortController()
  const flight = mid.priv.load(ctrl.signal)
  await new Promise(resolve => setImmediate(resolve))
  ctrl.abort()
  await flight
  const out = mid.priv.html()
  assert.ok(out.includes('Lecture des serveurs'))
  assert.equal((out.match(/role="alert"/g) || []).length, 0)

  // First read answers last: only the latest read may be stored.
  let releaseFirst
  let serverCalls = 0
  const stale = makeHarness({ routes: {
    servers: () => { serverCalls++; return serverCalls === 1 ? new Promise(resolve => { releaseFirst = resolve }) : emptyAll().servers },
    remote: emptyAll().remote,
  } })
  const oldRead = stale.priv.load()
  while (!releaseFirst) await new Promise(resolve => setImmediate(resolve))
  await stale.priv.load()
  releaseFirst(serversOk())
  await oldRead
  const staleHtml = stale.priv.html()
  assert.ok(staleHtml.includes('Aucun serveur n’est listé.'))
  assert.equal(staleHtml.includes('Atelier'), false)

  const fresh = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  await fresh.A.ccPrivateRefresh()
  assert.equal(fresh.redraws, 1)
  assert.equal(fresh.calls.length, 2)
  assert.ok(fresh.priv.html().includes('Kybernos Cloud'))
})

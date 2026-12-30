// Private/on-premise section (screens/computers-private.js): read-only status routes, the official remote-computers
// routes for the server cards and the inline On-prem form, official settings seam, truthful missing vs empty vs error
// states, no credential in HTML. Fixtures only; no real calls.
//
//   node --test packages/kybernos-db/test-computers-private.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const SRC = readFileSync(new URL('./screens/computers-private.js', import.meta.url), 'utf8')
const SERVERS_URL = '/kybernos-servers/status'
const REMOTE_URL = '/kybernos-remote-computers/status'
const SAVE_URL = '/kybernos-remote-computers/save'
const TRY_URL = '/kybernos-remote-computers/try'
const REMOVE_URL = '/kybernos-remote-computers/remove'
const ROUTE_KEYS = { [SERVERS_URL]: 'servers', [REMOTE_URL]: 'remote', [SAVE_URL]: 'save', [TRY_URL]: 'try', [REMOVE_URL]: 'remove' }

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

function makeHarness({ lang = 'fr', routes = {}, dom = {} } = {}) {
  const calls = [], toasts = [], dialogs = [], win = {}, A = {}
  let redraws = 0, reloads = 0, closed = 0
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
    const key = ROUTE_KEYS[url] || 'other'
    const method = String(opts.method || 'GET').toUpperCase()
    if ((key === 'save' || key === 'try' || key === 'remove') && method !== 'POST') throw new Error('unexpected method ' + method + ' on ' + url)
    if ((key === 'servers' || key === 'remote') && method !== 'GET') throw new Error('unexpected method ' + method + ' on ' + url)
    const entry = routes[key]
    if (typeof entry === 'function') {
      const value = await entry(opts, calls.length, url)
      if (value instanceof Error) throw value
      return reply(value)
    }
    if (entry === undefined) return reply({ status: 404, body: { ok: false, error: 'not_found' } })
    if (entry instanceof Error) throw entry
    return reply(entry)
  }
  const document = { getElementById: id => Object.prototype.hasOwnProperty.call(dom, id) ? { value: dom[id] } : null }
  const dlg = (title, body, foot) => { dialogs.push({ title, body, foot }) }
  A.close = () => { closed++ }
  runInNewContext(SRC, {
    window: win, A, fe, h, ic, lines, sec, it, bdg, btnS, toast: t => toasts.push(String(t)), dlg, document, URL,
    fetch, AbortController, AbortSignal, console,
  })
  const priv = win.ccPrivate({ redraw: () => { redraws++ }, reload: () => { reloads++ } })
  return { priv, win, A, calls, toasts, dialogs, dom, get redraws() { return redraws }, get reloads() { return reloads }, get closed() { return closed } }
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

test('classic script: one network door, only the official routes, password field, no storage', () => {
  assert.doesNotThrow(() => new Function(SRC))
  assert.match(SRC, /window\.ccPrivate\s*=\s*\(\s*\{\s*redraw,\s*reload\s*\}\s*=\s*\{\}\s*\)/)
  assert.match(SRC, /ccPrivateT\s*=/)
  assert.match(SRC, /\btu\s*\(/)
  for (const helper of ['sec(', 'it(', 'lines(', 'btnS(', 'bdg(', 'h(']) assert.ok(SRC.includes(helper), helper)
  assert.equal((SRC.match(/\bfetch\s*\(/g) || []).length, 1, 'one network door')
  assert.match(SRC, /type="password"/)
  for (const bad of ['XMLHttpRequest', 'sendBeacon', 'localStorage', 'sessionStorage', '.innerHTML', '<script']) {
    assert.equal(SRC.includes(bad), false, bad)
  }
  for (const path of [SERVERS_URL, REMOTE_URL, SAVE_URL, TRY_URL, REMOVE_URL]) assert.ok(SRC.includes("'" + path + "'"), path)
  for (const unused of ['/kybernos-servers/check', '/kybernos-servers/add', '/kybernos-servers/switch', '/kybernos-servers/rename', '/kybernos-servers/remove',
    '/kybernos-remote-computers/check', '/kybernos-remote-computers/stop', '/kybernos-remote-computers/choose']) {
    assert.equal(SRC.includes(unused), false, unused)
  }
  assert.match(SRC, /credentials:\s*'same-origin'/)
  assert.match(SRC, /cache:\s*'no-store'/)
  assert.ok(SRC.includes('__KB_SETTINGS_PAGE__'))
  assert.ok(SRC.includes("'kybernos-servers'") && SRC.includes("'kybernos-remote-computers'"))
  // The fixtures below prove the two status paths exist in their host modules, and the seam in the shell client.
  const serversHost = readFileSync(new URL('../kybernos-servers/host.mjs', import.meta.url), 'utf8')
  const remoteHost = readFileSync(new URL('../kybernos-remote-computers/host.mjs', import.meta.url), 'utf8')
  const pluginClient = readFileSync(new URL('../kybernos-plugin/client.js', import.meta.url), 'utf8')
  assert.ok(serversHost.includes("{ path: '/kybernos-servers/status', method: 'GET', run: status }"))
  assert.ok(remoteHost.includes("{ path: '/kybernos-remote-computers/status', method: 'GET', run: status }"))
  for (const route of ['save', 'try', 'remove']) {
    assert.ok(remoteHost.includes("{ path: '/kybernos-remote-computers/" + route + "', method: 'POST'"), route)
  }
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

test('ready rows: address host, resources, state, actions; endpoints, ids, commands and secrets never reach HTML', async () => {
  const fr = makeHarness({ lang: 'fr', routes: { servers: serversOk(), remote: remoteOk() } })
  await fr.priv.load()
  const out = fr.priv.html()
  for (const secret of ['api.secret.example', 'web.secret.example', 'atelier.secret.example', 'entreprise.secret.example', 'rejected-secret', 'srv-secret-id', 'srv-secret-two',
    'comp.secret.example', 'registry.secret/image', 'remote-secret-1', 'remote-secret-2', 'remote-secret-3', 'remote-secret-4',
    'computer-secret-1', 'TOPSECRET', 'curl https://secret.example', 'https://e2b.secret.example', 'https://own.secret.example',
    'https://online.secret.example', 'online.secret.example', 'weird.secret.example', 'https://weird.secret.example']) {
    assert.equal(out.includes(secret), false, secret)
  }
  // The address host of on-prem servers is shown (the mockup's « type · adresse »), never the scheme/path.
  assert.ok(out.includes('OpenSandbox · e2b.secret.example'))
  assert.ok(out.includes('E2B auto-hébergé · own.secret.example'))
  assert.ok(out.includes('E2B en ligne'))
  assert.ok(out.includes('Type non pris en charge'))
  assert.ok(out.includes('Kybernos Cloud'))
  assert.ok(out.includes('Atelier &lt;b&gt;privé&lt;/b&gt;'))
  assert.ok(out.includes('Entreprise &amp; fils'))
  assert.ok(out.includes('Atelier &lt;i&gt;GPU&lt;/i&gt;'))
  for (const word of ['Mes serveurs sur site', 'Actif', 'Connecté', 'Non connecté', 'OpenSandbox', '4 CPU · 8 Go · 1 GPU', '2 CPU · 4 Go',
    'CPU et mémoire du modèle', 'Connexion non testée', 'Connexion vérifiée', '1 actif', '1 en veille', '1 autre', 'Aucun lancé',
    'Essayer', 'Modifier', 'Retirer', 'Connecter un serveur', '7 tâche(s) et 3 fichier(s)', 'entrée(s) de serveur ignorée(s).',
    'Réglages › Serveurs', 'Réglages › Ordinateurs distants', 'data-a="ccRemoteTry:0"', 'data-a="ccRemoteEdit:0"', 'data-a="ccRemoteRemove:0"']) {
    // 'Connexion vérifiée' is not expected in the initial list: checked just below.
    if (word === 'Connexion vérifiée') continue
    assert.ok(out.includes(word), word)
  }
  assert.equal(out.includes('Connexion vérifiée'), false, 'a loaded server was not verified in this session')
  assert.equal(out.includes('data-a="ccRemoteEdit:3"'), false, 'unsupported type is not editable here')
  assert.equal(out.includes('data-a="ccRemoteTry:3"'), true)
  assert.equal(out.includes('<script'), false)
  for (const bad of ['<b>privé</b>', '<i>GPU</i>']) assert.equal(out.includes(bad), false, bad)

  const en = makeHarness({ lang: 'en', routes: { servers: serversOk(), remote: remoteOk() } })
  await en.priv.load()
  const enHtml = en.priv.html()
  for (const word of ['My on-premise servers', 'Servers', 'Active', 'Connected', 'Not connected', 'OpenSandbox', 'Self-hosted E2B', 'E2B online', 'Unsupported type',
    '4 CPU · 8 GB · 1 GPU', '2 CPU · 4 GB', 'Template CPU and memory', 'Connection not tested', '1 active', '1 asleep', '1 other', 'None running',
    'Try it', 'Edit', 'Remove', 'Connect a server', '7 task(s) and 3 file(s)', 'server entry(ies) ignored', 'Settings › Servers', 'Settings › Remote computers']) {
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
  assert.equal(/Aucun serveur n’est listé|Aucun serveur connecté/.test(out), false)
  assert.equal(out.includes('data-a="ccPrivateServers"'), false, 'a disabled module offers no dead settings button')
  assert.equal(out.includes('data-a="ccPrivateRemote"'), false)
  assert.equal(out.includes('data-a="ccRemoteAdd"'), false, 'a disabled module offers no dead connect button')

  const htmlFallback = makeHarness({ routes: { servers: { status: 200, headers: { 'content-type': 'text/html' }, body: { ok: true } }, remote: { status: 404 } } })
  await htmlFallback.priv.load()
  assert.ok(htmlFallback.priv.html().includes('La gestion des serveurs n’est pas disponible'))

  const en = makeHarness({ lang: 'en', routes: {} })
  await en.priv.load()
  const enHtml = en.priv.html()
  assert.ok(enHtml.includes('Server management is not available on this computer.'))
  assert.ok(enHtml.includes('Remote computer management is not available on this computer.'))
})

test('cloud-missing and rich empty states stay distinct; malformed answers are errors', async () => {
  const noCloud = makeHarness({ routes: { servers: { body: { ok: true, cloud: null } }, remote: emptyAll().remote } })
  await noCloud.priv.load()
  const noCloudHtml = noCloud.priv.html()
  assert.ok(noCloudHtml.includes('le module Kybernos Cloud n’est pas chargé'))
  assert.ok(noCloudHtml.includes('Aucun serveur connecté'))
  assert.ok(noCloudHtml.includes('Ajoute un serveur CPU ou GPU déjà configuré sur ton réseau.'))
  assert.ok(noCloudHtml.includes('data-a="ccRemoteAdd"'), 'the rich empty state offers Connect a server')
  assert.ok(noCloudHtml.includes('data-a="ccPrivateServers"'), 'the official Servers page is still reachable')
  assert.equal(noCloudHtml.includes('Aucun serveur n’est listé'), false)

  const errCloud = makeHarness({ routes: { servers: { body: { ok: false, error: 'cloud_plugin_missing' } }, remote: emptyAll().remote } })
  await errCloud.priv.load()
  assert.ok(errCloud.priv.html().includes('le module Kybernos Cloud n’est pas chargé'))

  const empty = makeHarness({ routes: emptyAll() })
  await empty.priv.load()
  const emptyHtml = empty.priv.html()
  assert.ok(emptyHtml.includes('Aucun serveur n’est listé.'))
  assert.ok(emptyHtml.includes('Aucun serveur connecté'))
  assert.ok(emptyHtml.includes('data-a="ccRemoteAdd"'))
  assert.equal(emptyHtml.includes('role="alert"'), false)
  assert.equal(emptyHtml.includes('data-a="ccRemoteEdit:'), false)

  const en = makeHarness({ lang: 'en', routes: emptyAll() })
  await en.priv.load()
  const enHtml = en.priv.html()
  assert.ok(enHtml.includes('No server is listed.'))
  assert.ok(enHtml.includes('No server connected'))
  assert.ok(enHtml.includes('Add an existing CPU or GPU server on your network.'))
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
  assert.equal(/Aucun serveur|Aucun serveur connecté/.test(broken), false)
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
    assert.equal(/Aucun serveur n’est listé|Aucun serveur connecté/.test(bad.priv.html()), false, label)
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

test('the On-prem form matches the mockup: CPU/GPU profiles, two on-prem services, example without a key, key never in HTML', async () => {
  const h = makeHarness({ routes: { servers: serversOk(), remote: remoteOk() } })
  await h.priv.load()
  h.A.ccRemoteAdd()
  assert.equal(h.redraws, 1)
  let out = h.priv.html()
  for (const word of ['Connecter un serveur', 'Serveur CPU', 'Serveur GPU', 'Accès au serveur', 'Remplir un exemple', 'Service sur site', 'Clé d’accès',
    'Ressources par tâche', 'Vérifier et enregistrer', 'Annuler', 'Plus de réglages', 'OpenSandbox', 'E2B auto-hébergé']) {
    assert.ok(out.includes(word), word)
  }
  const formHtml = out.slice(out.indexOf('<form id="cc-remote-form"'), out.indexOf('</form>', out.indexOf('<form id="cc-remote-form"')))
  assert.equal(formHtml.includes('E2B en ligne'), false, 'the new on-prem form does not offer the hosted service')
  assert.match(out, /aria-checked="true"[^>]*data-a="ccRemoteProfile:cpu"/)
  assert.equal(out.includes('id="cc-remote-gpu"'), false, 'CPU profile hides the GPU field')
  assert.ok(out.includes('id="cc-remote-cpu"') && out.includes('id="cc-remote-memory"'))
  assert.match(out, /id="cc-remote-key"[^>]*type="password"|type="password"[^>]*id="cc-remote-key"/)
  assert.ok(out.includes('<form id="cc-remote-form"'))
  assert.equal((out.match(/<option value="e2b"/g) || []).length, 0, 'only two on-prem services offered')

  h.dom['cc-remote-key'] = 'super-secret-key'
  out = h.priv.html()
  assert.equal(out.includes('super-secret-key'), false, 'key value is never written in HTML')

  h.A.ccRemoteProfile('gpu')
  out = h.priv.html()
  assert.match(out, /aria-checked="true"[^>]*data-a="ccRemoteProfile:gpu"/)
  assert.ok(out.includes('OpenSandbox · GPU'))
  assert.ok(out.includes('id="cc-remote-gpu"'))
  assert.equal(out.includes('id="cc-remote-type"'), false, 'GPU forces OpenSandbox, no service choice')

  h.A.ccRemoteProfile('cpu')
  h.dom['cc-remote-type'] = 'e2b-own'
  h.A.ccRemoteType('e2b-own')
  out = h.priv.html()
  assert.equal(out.includes('id="cc-remote-gpu"'), false)
  assert.ok(out.includes('Le modèle E2B définit le CPU et la mémoire. Pas de GPU.'))
  assert.match(out, /<option value="e2b-own" selected>/)

  h.A.ccRemoteExample()
  out = h.priv.html()
  assert.ok(out.includes('value="Serveur de calcul CPU"'))
  assert.ok(out.includes('value="http://10.0.0.5:3000"'))
  assert.equal(out.includes('super-secret-key'), false, 'the example never fills a secret')

  h.A.ccRemoteMore()
  out = h.priv.html()
  assert.ok(out.includes('id="cc-remote-image"'))
  assert.ok(out.includes('id="cc-remote-computers-address"'))
  assert.ok(out.includes('id="cc-remote-idle"') && out.includes('id="cc-remote-alone"'))
})

test('validation keeps the form open and sends nothing; a failed key is reported without writing the key in HTML', async () => {
  const h = makeHarness({ routes: { servers: serversOk(), remote: remoteOk(), save: { body: { ok: false, error: 'bad_key' } } } })
  await h.priv.load()
  h.A.ccRemoteAdd()
  await h.A.ccRemoteSave()
  assert.equal(h.calls.some(c => c.url === SAVE_URL), false)
  assert.ok(h.priv.html().includes('Donne un nom au serveur.'))
  assert.ok(h.priv.html().includes('id="cc-remote-form"'))

  h.dom['cc-remote-name'] = 'Lab'
  h.dom['cc-remote-address'] = ''
  await h.A.ccRemoteSave()
  assert.equal(h.calls.some(c => c.url === SAVE_URL), false)
  assert.ok(h.priv.html().includes('Indique une adresse de service sans identifiant ni clé.'))

  h.dom['cc-remote-address'] = 'http://10.0.0.5:8080'
  h.A.ccRemoteProfile('gpu')
  h.dom['cc-remote-gpu'] = '99'
  await h.A.ccRemoteSave()
  assert.equal(h.calls.some(c => c.url === SAVE_URL), false)
  assert.ok(h.priv.html().includes('Entre un nombre entier de 1 à 16 pour le GPU.'))

  h.dom['cc-remote-gpu'] = '1'
  h.dom['cc-remote-key'] = 'wrong-secret'
  await h.A.ccRemoteSave()
  const posts = h.calls.filter(c => c.url === SAVE_URL)
  assert.equal(posts.length, 1)
  assert.equal(posts[0].opts.method, 'POST')
  assert.equal(posts[0].opts.credentials, 'same-origin')
  assert.equal(posts[0].opts.cache, 'no-store')
  assert.equal(posts[0].opts.headers['content-type'], 'application/json')
  const sent = JSON.parse(posts[0].opts.body)
  assert.equal(sent.key, 'wrong-secret', 'the key travels only in the save request body')
  assert.equal(sent.type, 'opensandbox')
  assert.equal(sent.gpu, '1')
  assert.equal(sent.id, undefined)
  const out = h.priv.html()
  assert.ok(out.includes('Les serveurs n’ont pas pu être lus.') === false)
  assert.ok(out.includes('Le serveur refuse cette clé.'))
  assert.ok(out.includes('id="cc-remote-form"'), 'the form stays open for another try')
  assert.equal(out.includes('wrong-secret'), false, 'the key is never in HTML')
  // No POST went anywhere else.
  assert.deepEqual(h.calls.filter(c => c.opts.method === 'POST').map(c => c.url), [SAVE_URL])
})

test('saving creates through the existing save route, clears the key, reloads and shows the verified server', async () => {
  let remoteReads = 0
  const withNew = () => {
    const base = remoteOk()
    base.body.servers = [...base.body.servers, { id: 'new-secret-id', name: 'Mon serveur', type: 'opensandbox', address: 'http://10.0.0.9:8080', image: '', cpu: 4, memoryGb: 8, gpu: 0, idleMin: 10, aloneHours: 4 }]
    return base
  }
  const h = makeHarness({ routes: {
    servers: serversOk(),
    remote: () => { remoteReads++; return remoteReads === 1 ? remoteOk() : withNew() },
    save: { body: { ok: true, id: 'new-secret-id' } },
  } })
  await h.priv.load()
  h.A.ccRemoteAdd()
  h.dom['cc-remote-name'] = 'Mon serveur'
  h.dom['cc-remote-address'] = 'http://10.0.0.9:8080'
  h.dom['cc-remote-key'] = 'super-secret-key'
  h.dom['cc-remote-cpu'] = '4'
  h.dom['cc-remote-memory'] = '8'
  await h.A.ccRemoteSave()

  const posts = h.calls.filter(c => c.url === SAVE_URL)
  assert.equal(posts.length, 1)
  assert.equal(posts[0].opts.method, 'POST')
  assert.equal(posts[0].opts.credentials, 'same-origin')
  assert.equal(posts[0].opts.cache, 'no-store')
  assert.equal(posts[0].opts.headers.accept, 'application/json')
  assert.equal(posts[0].opts.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(posts[0].opts.body), {
    type: 'opensandbox', name: 'Mon serveur', address: 'http://10.0.0.9:8080', key: 'super-secret-key', image: '',
    computersAddress: '', cpu: '4', memoryGb: '8', gpu: '0', idleMin: '', aloneHours: '',
  })
  assert.equal(h.calls.filter(c => c.opts.method === 'POST').length, 1)
  assert.equal(remoteReads, 2, 'status is read again after a successful save')
  const out = h.priv.html()
  assert.equal(out.includes('id="cc-remote-form"'), false, 'the form closes after saving')
  assert.equal(out.includes('Connexion vérifiée'), true)
  assert.ok(out.includes('Mon serveur'))
  assert.ok(out.includes('Connecté. « Essayer » démarre un ordinateur pour vérifier toute la chaîne.'))
  assert.equal(out.includes('super-secret-key'), false, 'the key is cleared from the page and HTML')
  assert.equal(out.includes('new-secret-id'), false, 'the server id never reaches HTML')
})

test('editing preserves the server type and advanced fields; E2B online stays compatible', async () => {
  const h = makeHarness({ routes: { servers: serversOk(), remote: remoteOk(), save: { body: { ok: false, error: 'same_name' } } } })
  await h.priv.load()
  h.A.ccRemoteEdit(2)
  let out = h.priv.html()
  assert.ok(out.includes('Modifier le serveur'))
  assert.ok(out.includes('<option value="e2b" selected>'))
  assert.equal(out.includes('id="cc-remote-address"'), false, 'online server keeps no address field')
  assert.ok(out.includes('Laisse vide pour garder la clé actuelle'))
  assert.equal(out.includes('online.secret.example'), false)

  h.A.ccRemoteCancel()
  h.A.ccRemoteEdit(0)
  out = h.priv.html()
  assert.ok(out.includes('Modifier le serveur'))
  assert.match(out, /aria-checked="true"[^>]*data-a="ccRemoteProfile:gpu"/)
  assert.ok(out.includes('value="Atelier &lt;i&gt;GPU&lt;/i&gt;"'))
  assert.ok(out.includes('value="https://e2b.secret.example"'))
  assert.ok(out.includes('value="4"') && out.includes('value="8"') && out.includes('value="1"'))
  assert.equal(out.includes('registry.secret/image'), false, 'advanced settings start closed')
  assert.equal(out.includes('comp.secret.example'), false)
  h.A.ccRemoteMore()
  out = h.priv.html()
  assert.ok(out.includes('registry.secret/image:tag'))
  assert.ok(out.includes('id="cc-remote-idle"') && out.includes('value="10"'))
  assert.ok(out.includes('id="cc-remote-alone"') && out.includes('value="4"'))

  // Saving an edit sends the id and preserves advanced values; a blank key means "keep the current key" (host rule).
  h.dom['cc-remote-name'] = 'Atelier renommé'
  h.dom['cc-remote-address'] = 'https://e2b.secret.example'
  h.dom['cc-remote-key'] = ''
  h.dom['cc-remote-cpu'] = '8'
  h.dom['cc-remote-memory'] = '16'
  h.dom['cc-remote-gpu'] = '2'
  h.dom['cc-remote-image'] = 'registry.secret/image:tag'
  h.dom['cc-remote-idle'] = '10'
  h.dom['cc-remote-alone'] = '4'
  await h.A.ccRemoteSave()
  const post = h.calls.find(c => c.url === SAVE_URL)
  const sent = JSON.parse(post.opts.body)
  assert.equal(sent.id, 'remote-secret-1')
  assert.equal(sent.name, 'Atelier renommé')
  assert.equal(sent.cpu, '8')
  assert.equal(sent.memoryGb, '16')
  assert.equal(sent.gpu, '2')
  assert.equal(sent.image, 'registry.secret/image:tag')
  assert.equal(sent.key, '')
  const out2 = h.priv.html()
  assert.ok(out2.includes('Un serveur porte déjà ce nom.'))
  assert.equal(out2.includes('remote-secret-1'), false)
})

test('Try it uses the existing try route, reports the real result and the session connection state', async () => {
  const h = makeHarness({ routes: { servers: serversOk(), remote: remoteOk(), try: { body: { ok: true, facts: { seconds: 42, cpu: 4, memoryGb: 8, gpu: 1 } } } } })
  await h.priv.load()
  await h.A.ccRemoteTry(0)
  const call = h.calls.find(c => c.url === TRY_URL)
  assert.ok(call)
  assert.equal(call.opts.method, 'POST')
  assert.equal(call.opts.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(call.opts.body), { id: 'remote-secret-1' })
  const out = h.priv.html()
  assert.ok(out.includes('Connexion vérifiée'))
  assert.ok(out.includes('Tout fonctionne. Prêt en 42 s : 4 CPU · 8 Go · 1 GPU.'))
  assert.equal(out.includes('remote-secret-1'), false)

  const bad = makeHarness({ routes: { servers: serversOk(), remote: remoteOk(), try: { body: { ok: false, error: 'bad_key' } } } })
  await bad.priv.load()
  await bad.A.ccRemoteTry(0)
  const outBad = bad.priv.html()
  assert.ok(outBad.includes('Connexion en échec'))
  assert.ok(outBad.includes('Le serveur refuse cette clé.'))
  assert.equal(bad.dialogs.length, 0)
})

test('Remove asks for confirmation and uses the existing remove route, then reloads', async () => {
  let remoteReads = 0
  const after = () => {
    const base = remoteOk()
    base.body.servers = base.body.servers.filter(s => s.id !== 'remote-secret-2')
    base.body.computers = base.body.computers.filter(c => c.server !== 'remote-secret-2')
    return base
  }
  const h = makeHarness({ routes: {
    servers: serversOk(),
    remote: () => { remoteReads++; return remoteReads === 1 ? remoteOk() : after() },
    remove: { body: { ok: true, stopped: true } },
  } })
  await h.priv.load()
  h.A.ccRemoteRemove(2)
  assert.equal(h.dialogs.length, 1)
  assert.match(h.dialogs[0].title, /Retirer le serveur \?/)
  assert.ok(h.dialogs[0].body.includes('E2B en ligne'))
  assert.ok(h.dialogs[0].body.includes('sera retiré de cet ordinateur'))
  assert.ok(h.dialogs[0].foot.includes('ccRemoteRemoveGo:2'))
  h.A.ccRemoteRemove(0)
  assert.ok(h.dialogs[1].body.includes('Atelier &lt;i&gt;GPU&lt;/i&gt;'))
  assert.ok(h.dialogs[1].body.includes('fichiers seront perdus'))
  assert.ok(h.dialogs[1].foot.includes('ccRemoteRemoveGo:0'))
  h.A.ccRemoteRemove(1)
  assert.ok(h.dialogs[2].body.includes('Bureau E2B'))
  assert.ok(h.dialogs[2].body.includes('fichiers seront perdus'))
  assert.ok(h.dialogs[2].foot.includes('ccRemoteRemoveGo:1'))
  await h.A.ccRemoteRemoveGo(1)
  const call = h.calls.find(c => c.url === REMOVE_URL)
  assert.ok(call)
  assert.equal(call.opts.method, 'POST')
  assert.equal(call.opts.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(call.opts.body), { id: 'remote-secret-2' })
  assert.equal(h.closed, 1)
  assert.equal(remoteReads, 2)
  const out = h.priv.html()
  assert.ok(out.includes('Serveur retiré.'))
  assert.equal(out.includes('Bureau E2B'), false)

  const bad = makeHarness({ routes: { servers: serversOk(), remote: remoteOk(), remove: { body: { ok: false, error: 'no_server' } } } })
  await bad.priv.load()
  await bad.A.ccRemoteRemoveGo(0)
  assert.ok(bad.priv.html().includes('Ce serveur n’est plus dans la liste.'))
})

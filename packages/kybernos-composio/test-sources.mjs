#!/usr/bin/env node
/** Source connections of the Apps page (sources.mjs): public HTTPS web and audio streams,
 *  anonymous MQTT over TLS on 8883, inbound webhooks. No network, no listener: the store and
 *  the host route only validate and keep the configuration.
 *
 *  Usage: node packages/kybernos-composio/test-sources.mjs   (exit 0 = all pass) */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { suite, startHost } from './lib-test.mjs'
import { browserHeaders } from './lib-session-test.mjs'
import {
  SOURCE_KINDS, SOURCE_CATALOG_SEAM, WEBHOOK_PATH, isPublicHostname, checkStreamUrl, checkBrokerUrl, checkTopic,
  readSources, readSourceConfig, sourcesStorePath, createSources,
} from './sources.mjs'

const { ok, done } = suite()
const S = '/kybernos/composio/sources'
const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')

// ── 1. validation: public hostnames ──────────────────────────────────────────────────────────────
{
  ok('public host: ordinary names and public IPs pass', isPublicHostname('stream.example.com') && isPublicHostname('93.184.216.34') && isPublicHostname('[2606:4700:4700::1111]'))
  ok('public host: localhost, private, link-local and single-label names are refused',
    !isPublicHostname('localhost') && !isPublicHostname('box.local') && !isPublicHostname('printer.localhost')
    && !isPublicHostname('127.0.0.1') && !isPublicHostname('10.1.2.3') && !isPublicHostname('172.20.0.1')
    && !isPublicHostname('192.168.0.4') && !isPublicHostname('169.254.1.1') && !isPublicHostname('100.64.0.1')
    && !isPublicHostname('[::1]') && !isPublicHostname('[fe80::1]') && !isPublicHostname('[fd00::1]') && !isPublicHostname('intranet'))
}

// ── 2. validation: streams (https 443 only, no query, no auth) ──────────────────────────────────
{
  ok('stream: https on 443 (or no port) is accepted, normalised', checkStreamUrl('https://stream.example.com/live.m3u8').ok === true && checkStreamUrl('https://stream.example.com:443/live.m3u8').url === 'https://stream.example.com/live.m3u8')
  ok('stream: http is refused', checkStreamUrl('http://stream.example.com/live').error === 'https_required')
  ok('stream: other schemes are a bad address', checkStreamUrl('file:///etc/passwd').error === 'bad_url' && checkStreamUrl('ws://stream.example.com').error === 'bad_url' && checkStreamUrl('not a url').error === 'bad_url')
  ok('stream: a custom port is refused', checkStreamUrl('https://stream.example.com:8443/live').error === 'port_not_allowed')
  ok('stream: credentials in the URL are refused', checkStreamUrl('https://user:pw@stream.example.com/live').error === 'credentials_in_url')
  ok('stream: any query (after ?) is refused, even empty', checkStreamUrl('https://stream.example.com/live?token=abc').error === 'search_not_allowed' && checkStreamUrl('https://stream.example.com/live?').error === 'search_not_allowed')
  ok('stream: localhost and private hosts are refused', checkStreamUrl('https://localhost/live').error === 'public_host_required' && checkStreamUrl('https://192.168.1.2/live').error === 'public_host_required' && checkStreamUrl('https://[::1]/live').error === 'public_host_required')
  ok('stream: too long or with a control character is a bad address', checkStreamUrl('https://stream.example.com/' + 'a'.repeat(2100)).error === 'bad_url' && checkStreamUrl('https://stream.example.com/a\nb').error === 'bad_url')
}

// ── 3. validation: MQTT (mqtts 8883 only, anonymous, exact topic) ───────────────────────────────
{
  ok('mqtt: mqtts with or without :8883 is accepted, normalised', checkBrokerUrl('mqtts://broker.example.com').ok === true && checkBrokerUrl('mqtts://broker.example.com').brokerUrl === 'mqtts://broker.example.com' && checkBrokerUrl('mqtts://broker.example.com:8883').brokerUrl === 'mqtts://broker.example.com:8883')
  ok('mqtt: plain mqtt:// says TLS is required', checkBrokerUrl('mqtt://broker.example.com:1883').error === 'tls_required')
  ok('mqtt: another port than 8883 is refused', checkBrokerUrl('mqtts://broker.example.com:1883').error === 'port_not_allowed' && checkBrokerUrl('mqtts://broker.example.com:8884').error === 'port_not_allowed')
  ok('mqtt: credentials in the URL are refused', checkBrokerUrl('mqtts://user:pw@broker.example.com:8883').error === 'credentials_in_url')
  ok('mqtt: a path, query, fragment or non-mqtt scheme is a bad broker', checkBrokerUrl('mqtts://broker.example.com:8883/x').error === 'bad_broker' && checkBrokerUrl('mqtts://broker.example.com:8883?x=1').error === 'bad_broker' && checkBrokerUrl('mqtts://broker.example.com:8883#x').error === 'bad_broker' && checkBrokerUrl('https://broker.example.com').error === 'bad_broker')
  ok('mqtt: localhost and private brokers are refused', checkBrokerUrl('mqtts://localhost:8883').error === 'public_host_required' && checkBrokerUrl('mqtts://10.0.0.8:8883').error === 'public_host_required')
  ok('topic: an exact topic is accepted; +, #, empty and too long are refused', checkTopic('studio/temperature').ok === true && checkTopic('studio/#').error === 'bad_topic' && checkTopic('studio/+').error === 'bad_topic' && checkTopic('').error === 'bad_topic' && checkTopic('a'.repeat(257)).error === 'bad_topic' && checkTopic('a\u0000b').error === 'bad_topic')
}

// ── 4. the store, directly (no route, no network) ────────────────────────────────────────────────
{
  const home = mkdtempSync(join(tmpdir(), 'kb-sources-store-'))
  const noNet = globalThis.fetch
  globalThis.fetch = () => { throw new Error('no network expected while adding a source') }
  const store = createSources({ home })
  ok('store: empty at first', JSON.stringify(store.list()) === JSON.stringify({ ok: true, items: [] }))
  let r = store.add({ kind: 'web-stream', name: 'Storefront', url: 'https://stream.example.com/live.m3u8' })
  ok('store: web stream added, metadata returned', r.ok === true && r.item.kind === 'web-stream' && r.item.name === 'Storefront' && /^src_[a-f0-9]{12}$/.test(r.item.id) && r.item.url === 'https://stream.example.com/live.m3u8', JSON.stringify(r))
  const webId = r.item.id
  r = store.add({ kind: 'audio-stream', name: 'Studio feed', url: 'https://audio.example.com/feed.mp3' })
  ok('store: audio stream added', r.ok === true && r.item.kind === 'audio-stream')
  const audioId = r.item.id
  r = store.add({ kind: 'mqtt', name: 'Studio sensors', brokerUrl: 'mqtts://broker.example.com:8883', topic: 'studio/temperature', username: 'ignored', password: 'ignored' })
  ok('store: mqtt added with broker, topic and NO clientId/username/password kept', r.ok === true && r.item.brokerUrl === 'mqtts://broker.example.com:8883' && r.item.topic === 'studio/temperature' && r.item.username === undefined && r.item.password === undefined && r.item.clientId === undefined, JSON.stringify(r))
  const mqttId = r.item.id
  r = store.add({ kind: 'webhook', name: 'Order status' })
  ok('store: webhook added, its secret returned ONCE in the add answer with the path', r.ok === true && typeof r.secret === 'string' && /^[a-f0-9]{48}$/.test(r.secret) && r.path === WEBHOOK_PATH, JSON.stringify({ ok: r.ok, path: r.path }))
  const hookId = r.item.id
  const hookSecret = r.secret
  ok('store: the list has no secret, no password, and marks the webhook', (() => {
    const text = JSON.stringify(store.list())
    return text.includes('Storefront') && text.includes('Studio sensors') && !text.includes(hookSecret) && !text.includes('ignored') && store.list().items.find((x) => x.id === hookId).hasSecret === true && store.list().items.find((x) => x.id === webId).secret === undefined
  })())
  const file = sourcesStorePath(home)
  ok('store: file is 0600 and valid JSON', (statSync(file).mode & 0o777) === 0o600 && JSON.parse(readFileSync(file, 'utf8')).items[hookId].secret === hookSecret)
  ok('store: readSources gives metadata only (id, name, kind, updatedAt), never a credential', (() => {
    const list = readSources(home)
    const one = list.find((x) => x.id === hookId)
    return list.length === 4 && one !== undefined && Object.keys(one).sort().join() === 'id,kind,name,updatedAt' && !JSON.stringify(list).includes(hookSecret)
  })())
  ok('store: readSourceConfig gives the local-only configuration (secret included)', readSourceConfig(home, hookId).secret === hookSecret && readSourceConfig(home, mqttId).topic === 'studio/temperature' && readSourceConfig(home, mqttId).password === undefined && readSourceConfig(home, 'src_000000000000') === null)
  r = store.add({ kind: 'web-stream', name: 'storefront', url: 'https://other.example.com/live' })
  ok('store: a name already used (any case) is refused', r.ok === false && r.error === 'name_taken')
  r = store.add({ kind: 'web-stream', name: '   ', url: 'https://other.example.com/live' })
  ok('store: a blank name is refused', r.ok === false && r.error === 'bad_name')
  r = store.add({ kind: 'web-stream', name: 'x', url: 'http://stream.example.com/live' })
  ok('store: a refused URL writes nothing', r.ok === false && r.error === 'https_required' && store.list().items.length === 4)
  r = store.add({ kind: 'other', name: 'x' })
  ok('store: unknown kind refused', r.ok === false && r.error === 'bad_kind')
  const before = readSources(home).find((x) => x.id === hookId).updatedAt
  await new Promise((res) => setTimeout(res, 5))
  r = store.update({ id: hookId, name: 'Orders paid' })
  ok('store: update keeps the secret and moves updatedAt', r.ok === true && r.item.name === 'Orders paid' && readSourceConfig(home, hookId).secret === hookSecret && readSources(home).find((x) => x.id === hookId).updatedAt !== before)
  r = store.update({ id: mqttId, name: 'Studio sensors', brokerUrl: 'mqtts://broker.example.com:8883', topic: 'studio/humidity' })
  ok('store: update changes the MQTT topic', r.ok === true && r.item.topic === 'studio/humidity')
  r = store.update({ id: webId, name: 'Storefront 2', url: 'https://stream.example.com/other.m3u8?token=x' })
  ok('store: update refuses a query in the URL', r.ok === false && r.error === 'search_not_allowed' && readSourceConfig(home, webId).url === 'https://stream.example.com/live.m3u8')
  r = store.remove({ id: audioId })
  ok('store: remove deletes one and only that one', r.ok === true && readSourceConfig(home, audioId) === null && store.list().items.length === 3)
  r = store.remove({ id: audioId })
  ok('store: removing what is gone says not_found', r.ok === false && r.error === 'not_found')
  r = store.remove({ id: 'not-an-id' })
  ok('store: a bad id is refused', r.ok === false && r.error === 'bad_id')
  globalThis.fetch = noNet
  rmSync(home, { recursive: true, force: true })
}

// ── 5. corrupt store: never listed as empty, never overwritten, a copy is kept ───────────────────
{
  const home = mkdtempSync(join(tmpdir(), 'kb-sources-corrupt-'))
  mkdirSync(join(home, 'kybernos'), { recursive: true })
  writeFileSync(sourcesStorePath(home), '{not json', 'utf8')
  const store = createSources({ home })
  let r = store.list()
  ok('corrupt: list says store_corrupt, not an empty list', r.ok === false && r.error === 'store_corrupt' && r.corrupt === true)
  r = store.add({ kind: 'web-stream', name: 'X', url: 'https://stream.example.com/live' })
  ok('corrupt: add refuses and leaves the file as it was', r.ok === false && r.error === 'store_corrupt' && readFileSync(sourcesStorePath(home), 'utf8') === '{not json')
  ok('corrupt: a copy is kept next to it', readdirSync(join(home, 'kybernos')).some((n) => n.startsWith('source-connections.json.corrupt-')))
  ok('corrupt: readSources is [], readSourceConfig null', readSources(home).length === 0 && readSourceConfig(home, 'src_000000000000') === null)
  rmSync(home, { recursive: true, force: true })
}

// ── 6. the host route: signed GET and POST, origin guard, secret once, no secrets in lists ─────
{
  const h = await startHost()
  const get = (headers) => h.call(S, { headers: headers || {} })
  const post = (body, opts) => h.call(S, Object.assign({ method: 'POST', body }, opts || {}))
  let r = await get()
  ok('route: GET without a signed session -> 401', r.code === 401, String(r.code))
  r = await get({ origin: 'http://evil.example', cookie: browserHeaders().cookie })
  ok('route: GET from a foreign origin even with the cookie -> 403', r.code === 403, String(r.code))
  r = await post({ action: 'add', kind: 'web-stream', name: 'X', url: 'https://stream.example.com/live' }, { headers: {} , bare: true })
  ok('route: POST without origin/cookie -> 403, nothing written', r.code === 403 && !existsSync(sourcesStorePath(h.dsh)), String(r.code))
  r = await get(browserHeaders())
  ok('route: signed GET answers an empty list at first', r.code === 200 && r.json.ok === true && Array.isArray(r.json.items) && r.json.items.length === 0, r.text.slice(0, 120))
  r = await post({ action: 'add', kind: 'web-stream', name: 'Storefront', url: 'https://stream.example.com/live.m3u8' })
  ok('route: signed POST adds a web stream', r.code === 200 && r.json.ok === true && r.json.item.kind === 'web-stream' && r.json.secret === undefined)
  const webId = r.json.item.id
  r = await post({ action: 'add', kind: 'audio-stream', name: 'Studio feed', url: 'https://audio.example.com/feed.mp3' })
  ok('route: signed POST adds an audio stream', r.code === 200 && r.json.ok === true)
  r = await post({ action: 'add', kind: 'mqtt', name: 'Studio sensors', brokerUrl: 'mqtts://broker.example.com:8883', topic: 'studio/temperature' })
  ok('route: signed POST adds an MQTT source', r.code === 200 && r.json.ok === true && r.json.item.topic === 'studio/temperature')
  r = await post({ action: 'add', kind: 'webhook', name: 'Order status' })
  ok('route: signed POST adds a webhook and returns its secret once, with the incoming path', r.code === 200 && r.json.ok === true && /^[a-f0-9]{48}$/.test(r.json.secret) && r.json.path === WEBHOOK_PATH, r.text.slice(0, 200))
  const hookId = r.json.item.id
  const secret = r.json.secret
  r = await get(browserHeaders())
  ok('route: signed GET lists all four without secret or credentials', r.code === 200 && r.json.items.length === 4 && !r.text.includes(secret) && r.json.items.find((x) => x.id === hookId).hasSecret === true && r.json.items.find((x) => x.id === webId).url === 'https://stream.example.com/live.m3u8', r.text.slice(0, 200))
  r = await post({ action: 'update', id: hookId, name: 'Orders paid' })
  ok('route: update renames the webhook and returns no secret', r.code === 200 && r.json.ok === true && r.json.item.name === 'Orders paid' && r.json.secret === undefined)
  r = await post({ action: 'remove', id: webId })
  ok('route: remove deletes the connection', r.code === 200 && r.json.ok === true && (await get(browserHeaders())).json.items.every((x) => x.id !== webId))
  r = await post({ action: 'wat' })
  ok('route: unknown action is a word, not a crash', r.code === 200 && r.json.ok === false && r.json.error === 'unknown_action')
  r = await post({ action: 'add', kind: 'web-stream', name: 'Local', url: 'https://127.0.0.1/live' })
  ok('route: the host validates (private address refused)', r.code === 200 && r.json.ok === false && r.json.error === 'public_host_required')
  r = await h.call(S, { method: 'DELETE' })
  ok('route: other methods are 405', r.code === 405)
  ok('route: the seam is published: metadata list and local-only get include updatedAt', (() => {
    const seam = globalThis[SOURCE_CATALOG_SEAM]
    if (seam === null || seam === undefined || typeof seam.list !== 'function' || typeof seam.get !== 'function') return false
    const list = seam.list()
    const entry = list.find((x) => x.id === hookId)
    const cfg = seam.get(hookId)
    return list.length === 3 && entry !== undefined && Object.keys(entry).sort().join() === 'id,kind,name,updatedAt' && cfg !== null && cfg.secret === secret && typeof cfg.updatedAt === 'string' && !JSON.stringify(list).includes(secret)
  })())
  h.stop()
}

// ── 7. the page: menu entries, no secret kept by the browser, every string in both languages ─────
{
  ok('page: four menu entries next to API/MCP, each with its icon', ['add-web', 'add-audio', 'add-mqtt', 'add-webhook'].every((k) => src.includes("'data-kb': '" + k + "'")) && /'data-kb': 'add-web'[^\n]*Icon\('globe', 16\)/.test(src) && /'data-kb': 'add-audio'[^\n]*Icon\('audio', 16\)/.test(src) && /'data-kb': 'add-mqtt'[^\n]*Icon\('radio', 16\)/.test(src) && /'data-kb': 'add-webhook'[^\n]*Icon\('webhook', 16\)/.test(src))
  ok('page: the forms post to /sources and never put a secret in localStorage', /kbCpHost\('\/sources', 'POST'/.test(src) && /kbCpHost\('\/sources'\)/.test(src) && !/localStorage[^\n]*secret/i.test(src))
  ok('page: the webhook secret is shown once in its own modal, never in the list', /SourceSecretModal/.test(src) && /'data-kb': 'source-secret-value'/.test(src) && /data-kb': 'source-list'/.test(src) && !/\bit\.secret\b/.test(src))
  const missing = []
  for (const kind of SOURCE_KINDS) {
    for (const k of ['kb.cp.src.kind.' + kind, 'kb.cp.src.title.' + kind]) {
      if (!new RegExp("'" + k.replace(/\./g, '\\.') + "': \\{ fr: '[^']+', en: '[^']+' \\}").test(src)) missing.push(k)
    }
  }
  const codes = ['bad_input', 'bad_kind', 'bad_name', 'name_taken', 'bad_url', 'https_required', 'credentials_in_url', 'port_not_allowed', 'search_not_allowed', 'public_host_required', 'tls_required', 'bad_broker', 'bad_topic', 'bad_id', 'not_found', 'store_corrupt', 'store_write_failed', 'unknown_action', 'other']
  for (const c of codes) {
    const k = 'kb.cp.src.err.' + c
    if (!new RegExp("'" + k.replace(/\./g, '\\.') + "': \\{ fr: '[^']+', en: '[^']+' \\}").test(src)) missing.push(k)
  }
  ok('page: every source kind, title and error has its French and English sentence', missing.length === 0, missing.join(', '))
  ok('page: no key of the source section has different placeholders between French and English', (() => {
    const re = /'(kb\.cp\.src\.[A-Za-z0-9_.-]+)': \{ fr: '((?:[^'\\]|\\.)*)', en: '((?:[^'\\]|\\.)*)' \}/g
    const bad = []
    let m
    while ((m = re.exec(src)) !== null) {
      const ph = (t) => (t.match(/\{[a-z]+\}/g) || []).sort().join(',')
      if (ph(m[2]) !== ph(m[3]) || m[2].trim() === '' || m[3].trim() === '') bad.push(m[1])
    }
    return bad.length === 0
  })())
  ok('page: a localStorage-free secret field: the modal is read-only and selectable', /id: 'kbcp-src-secret', readOnly: true, value: props\.secret/.test(src))
}

done('test-sources')

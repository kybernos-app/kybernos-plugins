// The routes of the Vault page: the fences, the validation, what a message may hold, a Hands that is gone, and the real Hands behind them.
//   node packages/kybernos-vault/test-routes.mjs
//
// Part 1 plays every route with a fake Hands (counts its calls: nothing starts at mount, nothing is repeated). Part 2 plays the same routes against the real Hands server
// in a temp folder (no spawn, no real DSH home, no Keychain): add, list, reveal, edit one field, delete, the recovery kit, and that no secret reaches a list, an activity
// line, an error or a log.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { createVaultRoutes, IMPORT_LIMIT } from './vault-routes.mjs'
import { createFeeds } from './vault-feeds.mjs'
import { reviewHistory } from './vault-notices.mjs'
import { mountRoutes, registerVaultRoutes, hostOK } from './host-routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { AUTHORITY, OTHER_SECRET, SESSION_SECRET, browserHeaders, sessionCookie } from './lib-session-test.mjs'
import { createHandsServer, serveStream, PROFILES } from './hands-server.mjs'
import { createHandsClient, HandsError } from './hands-client.mjs'
import { fileKeyStore } from './key-store.mjs'
import { keyFromRecoveryKit } from './vault-crypto.mjs'

sessionSource.secret = () => SESSION_SECRET

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }

/** One request to one route handler, in process. `headers` default to the person's browser (the right Origin and the signed session). */
async function request (routes, path, { method = 'GET', body, headers, raw, contentType = 'application/json' } = {}) {
  const route = routes[path.split('?')[0]]
  if (route === undefined) throw new Error('no such route ' + path)
  const text = raw !== undefined ? raw : (body === undefined ? '' : JSON.stringify(body))
  const [p, q] = path.split('?')
  const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
  Object.assign(req, { method, url: p + (q ? '?' + q : ''), headers: { host: AUTHORITY, ...(method === 'POST' ? { 'content-type': contentType } : {}), ...(headers ?? browserHeaders()) }, socket: { localPort: 3080 } })
  let status = 0
  let out = ''
  let head = {}
  await route.handle(req, { writeHead (s, h) { status = s; head = h ?? {} }, end (t) { out = t } })
  let json = null
  try { json = JSON.parse(out) } catch (e) { /* not JSON */ }
  return { status, json, text: out, head }
}
const GET = (routes, path, opts) => request(routes, path, { method: 'GET', ...opts })
const POST = (routes, path, body, opts) => request(routes, path, { method: 'POST', body, ...opts })
// The route table is keyed by exact path; a query is added by the helper above, so the lookup strips it.
const withQuery = (routes) => new Proxy(routes, { get: (t, k) => (typeof k === 'string' ? t[k.split('?')[0]] : t[k]) })

const bare = (text) => String(text).replace(/"(id|itemId|at|createdAt|updatedAt|ciphertext|keyCheck)":("[^"]*"|\d+)/g, '"$1":0') // ids, times and sealed text are random and can hold any digits: a leak is looked for in the rest
const ROW = { id: 'aaaa1111-0000-4000-8000-000000000001', kind: 'login', name: 'Reports', origin: 'https://reports.example.com', origins: ['https://reports.example.com'], hint: 'ad', createdAt: 1, updatedAt: 2, status: 'ok', hasTotp: false }
const PW = 'S3cret-Passw0rd-xyz'

// ───────────────────────────────────────── part 1: a fake Hands ─────────────────────────────────────────
console.log('── mounting: nothing starts, nothing throws ──')
{
  let handsCalls = 0
  const seam = { keySource: () => 'file', hands: async () => { handsCalls += 1; throw new Error('must not be called at mount') } }
  const registered = []
  const server = { register: (route) => { registered.push(route); return () => registered.splice(registered.indexOf(route), 1) } }
  const cleanups = []
  mountRoutes({ get: (n) => (n === 'webServer' ? server : undefined), effect: (fn) => { const off = fn(); if (typeof off === 'function') cleanups.push(off) } }, seam)
  const paths = registered.map((r) => r.path).sort()
  ok('mounting registers the routes and does not call Hands', paths.length >= 14 && handsCalls === 0, { paths: paths.length, handsCalls })
  ok('every path is under /kybernos-vault/', paths.every((p) => p.startsWith('/kybernos-vault/')))
  ok('the routes asked for are all there', ['status', 'list', 'add', 'update', 'remove', 'reveal', 'totp', 'import', 'icon', 'iconget', 'activity', 'unlock', 'lock', 'kit', 'pay/pending', 'pay/approve', 'pay/cancel'].every((n) => paths.includes('/kybernos-vault/' + n)), paths)
  cleanups.forEach((off) => off())
  ok('unloading takes the routes off again', registered.length === 0)
  const late = []
  mountRoutes({ get: () => undefined, inject: (_l, cb) => { cb({ webServer: { register: (r) => { late.push(r); return () => {} } } }) } }, seam)
  ok('a web server that comes later through inject() is mounted too', late.length === paths.length)
  ok('no ctx, a ctx with nothing, and a web server that throws never throw', (() => { try { mountRoutes(undefined, seam); mountRoutes({}, seam); const log = console.log; console.log = () => {}; try { mountRoutes({ get: () => ({ register: () => { throw new Error('boom') } }) }, seam) } finally { console.log = log } return true } catch (e) { return false } })())
  ok('a request whose Host is not this listener\'s is refused before the route', hostOK({ headers: { host: AUTHORITY }, socket: { localPort: 3080 } }) && !hostOK({ headers: { host: 'evil.example:3080' }, socket: { localPort: 3080 } }) && !hostOK({ headers: { host: '127.0.0.1:9999' }, socket: { localPort: 3080 } }))
  const refused = []
  const fenced = []
  registerVaultRoutes({ register: (r) => { fenced.push(r) } }, seam)
  fenced[0].handler({ headers: { host: 'evil.example' }, socket: { localPort: 3080 }, method: 'GET', url: '/' }, { writeHead: (s) => refused.push(s), end: () => {} })
  ok('the fence answers 403 for a foreign Host', refused[0] === 403)
  ok('Hands was never started by any of it', handsCalls === 0)
}

console.log('── the fences: no header, foreign origin, no cookie, forged, expired, the phone ──')
{
  let calls = 0
  const hands = { call: async () => { calls += 1; return {} }, gone: false }
  const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => hands } })
  const BODY = {
    '/kybernos-vault/add': { kind: 'secret', name: 'n', secret: { value: PW } }, '/kybernos-vault/update': { id: ROW.id, name: 'x' }, '/kybernos-vault/remove': { id: ROW.id },
    '/kybernos-vault/reveal': { id: ROW.id, field: 'password', confirm: true }, '/kybernos-vault/totp': { id: ROW.id, confirm: true }, '/kybernos-vault/import': { text: 'name,url\na,https://a.example', dryRun: false },
    '/kybernos-vault/icon': { id: ROW.id }, '/kybernos-vault/unlock': { passphrase: 'correct horse battery' }, '/kybernos-vault/lock': {}, '/kybernos-vault/kit': { confirm: true }, '/kybernos-vault/recover': { kit: 'KBV1-' + 'A'.repeat(60) },
    '/kybernos-vault/pay/approve': { requestId: 'pay-' + 'a1'.repeat(12), cvv: '4417' }, '/kybernos-vault/pay/cancel': { requestId: 'pay-' + 'a1'.repeat(12) }
  }
  const READ = ['/kybernos-vault/status', '/kybernos-vault/list', '/kybernos-vault/activity', '/kybernos-vault/pay/pending?session=chat-1', '/kybernos-vault/iconget?origin=https%3A%2F%2Freports.example.com']
  const all = [...Object.keys(BODY).map((p) => [p, 'POST']), ...READ.map((p) => [p, 'GET'])]
  const forged = sessionCookie(AUTHORITY, { secret: OTHER_SECRET })
  const expired = sessionCookie(AUTHORITY, { expiresAt: Date.now() - 1000 })
  const tries = [
    ['no Origin and no cookie', {}, 403], ['a foreign Origin with the real cookie', { origin: 'http://evil.example', cookie: sessionCookie() }, 403],
    ['the right Origin and no cookie', { origin: 'http://' + AUTHORITY }, 401], ['a forged cookie', { origin: 'http://' + AUTHORITY, cookie: forged }, 401], ['an expired cookie', { origin: 'http://' + AUTHORITY, cookie: expired }, 401]
  ]
  for (const [path, method] of all) {
    for (const [why, headers, want] of tries) {
      if (method === 'GET' && why.startsWith('no Origin')) continue // a GET carries no Origin from its own page: the cookie is what is asked (next lines)
      const r = await request(withQuery(routes), path, { method, body: BODY[path], headers })
      ok(path.replace('/kybernos-vault/', '') + ' ' + method + ': ' + why + ' → ' + want, r.status === want && r.json?.ok === false, r.status)
    }
  }
  for (const path of READ) {
    const r = await GET(withQuery(routes), path, { headers: {} })
    ok(path.slice(15, 35) + ' GET: no cookie at all → 401', r.status === 401)
  }
  ok('every refusal left Hands untouched', calls === 0, calls)
  for (const [path] of Object.entries(BODY)) {
    const r = await POST(withQuery(routes), path, BODY[path], { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } })
    ok(path.slice(15) + ': through the phone link → 403 refused_on_phone', r.status === 403 && r.json?.error === 'refused_on_phone', r.json)
  }
  ok('still nothing reached Hands', calls === 0)
  ok('a GET through the phone link is allowed (a list of names)', (await GET(routes, '/kybernos-vault/list', { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } })).status === 200)
  ok('the wrong method is 405', (await POST(routes, '/kybernos-vault/list', {})).status === 405 && (await GET(routes, '/kybernos-vault/add')).status === 405)
  ok('a body that is not JSON is 415; broken JSON is 400; an array is 400', (await POST(routes, '/kybernos-vault/lock', {}, { contentType: 'text/plain' })).status === 415 && (await request(routes, '/kybernos-vault/lock', { method: 'POST', raw: '{nope' })).status === 400 && (await request(routes, '/kybernos-vault/lock', { method: 'POST', raw: '[]' })).status === 400)
  ok('a body over the cap is 413 and Hands is not asked', (await request(routes, '/kybernos-vault/add', { method: 'POST', raw: JSON.stringify({ kind: 'secret', name: 'n', secret: { value: 'x'.repeat(30_000) } }) })).status === 413 && calls === 1) // the one call above is the lock of the 'phone' GET list
}

console.log('── on a cloud computer: nothing is stored there (vault lot 2) ──')
{
  let calls = 0
  const hands = { call: async (op) => { calls += 1; return op === 'list' ? [] : {} }, gone: false }
  const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => hands }, cloudComputer: true })
  for (const [path, body] of [['/kybernos-vault/add', { kind: 'secret', name: 'n', secret: { value: PW } }], ['/kybernos-vault/import', { text: 'name,url' }], ['/kybernos-vault/reveal', { id: ROW.id, field: 'password', confirm: true }], ['/kybernos-vault/unlock', { passphrase: 'correct horse battery' }], ['/kybernos-vault/relay/decide', { id: 'x', decision: 'allowed' }]]) {
    const r = await POST(routes, path, body)
    ok(path.slice(15) + ' on a cloud computer → 409 on_cloud_computer, and the value is not in the answer', r.status === 409 && r.json?.error === 'on_cloud_computer' && !JSON.stringify(r.json).includes(PW), r.json)
  }
  ok('… and none of it reached Hands', calls === 0, calls)
  const cloud = await GET(routes, '/kybernos-vault/status')
  ok('the dedicated module sees cloud as unavailable and never opens a local vault', cloud.json.cloudComputer && cloud.json.readOnly && !cloud.json.available && calls === 0)
  ok('the list still answers there (an empty vault, for the page)', (await GET(routes, '/kybernos-vault/list')).status === 200)
}

console.log('── live numbers: independent stop handles without reads ──')
{
  let reads = 0, locked = false
  const feeds = createFeeds({ call: async () => { reads++; return { status: 200, body: '{"v":3}' } } })
  const grant = path => feeds.grant({ chat: 'opaque-chat', entry: ROW, feed: { url: 'https://service.test/hidden', origin: 'https://service.test', path, every: 60, label: 'Count' } })
  const a = grant('v'), b = grant('other')
  const routes = createVaultRoutes({ feeds, seam: { hands: async () => ({ call: async () => ({ locked }) }) } })
  const url = '/kybernos-vault/feeds', phone = { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } }
  const r = await GET(routes, url), item = r.json.feeds[0]
  ok('management reveals neither grant, chat ID, address nor value', r.json.feeds.length === 2 && ![a.id, b.id, 'opaque-chat', 'service.test', 'points'].some(k => r.text.includes(k)) && reads === 0)
  const body = { op: 'stop', stopId: item.stopId, confirm: true }
  ok('a stop handle cannot read a number', !(await feeds.read(item.stopId)).ok && reads === 0)
  ok('a linked phone can neither list nor stop', (await GET(routes, url, phone)).status === 403 && (await POST(routes, url, body, phone)).status === 403)
  locked = true
  ok('a locked vault neither lists nor stops', (await GET(routes, url)).status === 423 && (await POST(routes, url, body)).status === 423)
  locked = false
  ok('unconfirmed stop rejected', (await POST(routes, url, { ...body, confirm: false })).status === 400 && feeds.list().length === 2)
  ok('stop exactly one, leave the other in the same chat untouched', (await POST(routes, url, body)).json.stopped === true && feeds.list().length === 1 && feeds.list()[0].id === b.id && reads === 0)
  const newer = grant('v')
  ok('a stale stop does not stop a replacement', (await POST(routes, url, body)).json.stopped === false && feeds.list().some(g => g.id === newer.id) && reads === 0)
  ok('stale edits and deletes do not reach the store', await (async () => {
    const calls = [], fake = createVaultRoutes({ seam: { hands: async () => ({ call: async op => { calls.push(op); return [ROW] } }) } })
    for (const action of ['update', 'remove']) if ((await POST(fake, '/kybernos-vault/' + action, { id: ROW.id, name: 'New', updatedAt: 1 })).json.error !== 'changed') return false
    return calls.join() === 'list,list'
  })())
}
{
  const day = 864e5, at = day * 500, entry = { ...ROW, access: ['chats'] }
  const added = { itemId: entry.id, at: 1, action: 'add' }, used = { itemId: entry.id, action: 'use', at: at - day, by: 'direct ws:books' }
  const history = (...rows) => reviewHistory([entry], rows, at)
  ok('no age or scope inference without the original add', !history(used, used).reviews.length && !history().inactive.length)
  ok('a year of recorded inactivity is reviewable without any automatic deletion', history(added).inactive[0] === entry.id && !history(added, used).inactive.length)
  ok('a single workspace is only suggested when all recorded uses agree', history(added, used, { ...used, at: at - 2 * day }).reviews[0]?.workspace === 'books' && !history(added, used, { ...used, by: 'direct ws:shop' }).reviews.length && !history(added, used, { ...used, by: null }).reviews.length)
  ok('no workspace suggestions for restricted items', !reviewHistory([{ ...entry, access: ['chats', 'workspace:shop'] }], [added, used, used], at).reviews.length)
  const same = workspace => { const event = { ...used, by: 'direct ws:' + workspace }; return history(added, event, event).reviews[0]?.workspace }
  ok('workspace labels retain spaces, dots and colons, but not ambiguous suffixes', ['My Space','team.alpha','org:west'].every(s => same(s) === s) && !same('shop ws:other'))
  ok('a future use cannot support an inactivity reminder', !history(added, { ...used, at: at + day }).reviews.length)
}
console.log('── payments: the panel routes ──')
{
  const RID = 'pay-' + 'c3'.repeat(12)
  const NUM = '4242424242424242'
  const calls = []
  let pending = []
  let fail = null
  const hands = { call: async (op, params) => { calls.push([op, params]); if (fail !== null) throw Object.assign(new Error('Hands says ' + fail + ' ' + (params?.cvv ?? '')), { code: fail }); if (op === 'payPending') return pending; if (op === 'payApprove') return { approved: true }; if (op === 'payCancel') return { cancelled: 1 }; return {} } }
  const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => hands } })
  const row = { requestId: RID, expiresAt: Date.now() + 60000, needsCvv: true, amount: { value: 49.9, currency: 'EUR' }, card: { name: 'Test card', last4: '4242', brand: 'visa' }, shop: { origin: 'https://shop.test', url: 'https://shop.test/checkout' }, fields: [{ role: 'number', origin: 'https://shop.test' }], submit: { label: 'Pay' }, mode: { auto: false, reason: 'no_cvv' } }
  pending = [row]
  const p = await GET(withQuery(routes), '/kybernos-vault/pay/pending?session=chat-1')
  ok('pending: asks Hands for this chat only and lists its requests with the words for the owner', p.status === 200 && calls[0][0] === 'payPending' && calls[0][1].chat === 'chat-1' && p.json.requests.length === 1 && p.json.requests[0].requestId === RID && p.json.requests[0].view.title.en === 'Pay 49.90 EUR to shop.test?' && p.json.requests[0].needsCvv === true, p.json)
  ok('pending: no card number, no expiry, no code anywhere in the answer', !p.text.includes(NUM) && !/"(number|expiry|cvv|holder)"/.test(p.text))
  pending = [{ ...row, chat: 'dummy-chat' }, { ...row, chat: 'expired', expiresAt: 1 }, row]
  const links = await GET(routes, '/kybernos-vault/pay/links')
  ok('home: only live links with a chat, amount and shop, never form details', links.json.links.length === 1 && links.json.links[0].amount.value === 49.9 && links.json.links[0].shop === row.shop.origin && !/checkout|needsCvv|last4|fields|submit|expired/.test(links.text))
  ok('home: no payment links through a phone', !(await GET(routes, '/kybernos-vault/pay/links', { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } })).json.links.length)
  pending = []
  ok('pending: nothing waiting is an empty list, not an error', (await GET(withQuery(routes), '/kybernos-vault/pay/pending')).json.requests.length === 0)
  calls.length = 0
  const a = await POST(routes, '/kybernos-vault/pay/approve', { requestId: RID, cvv: '4417' })
  ok('approve: the code goes to Hands in this one call and is in no answer', a.status === 200 && a.json.approved === true && calls.length === 1 && calls[0][0] === 'payApprove' && calls[0][1].cvv === '4417' && !a.text.includes('4417'))
  calls.length = 0
  const b = await POST(routes, '/kybernos-vault/pay/approve', { requestId: RID })
  ok('approve: with no code sends none (a code is saved on that card)', b.status === 200 && Object.keys(calls[0][1]).join() === 'requestId')
  calls.length = 0
  for (const [why, body] of [['no id', {}], ['an id that is not one of ours', { requestId: '../../x' }], ['an id as a number', { requestId: 12 }], ['a code of two digits', { requestId: RID, cvv: '12' }], ['a code with letters', { requestId: RID, cvv: '12ab' }], ['a code as a number', { requestId: RID, cvv: 4417 }], ['a code of five digits', { requestId: RID, cvv: '12345' }]]) {
    const r = await POST(routes, '/kybernos-vault/pay/approve', body)
    ok('approve: ' + why + ' → 400 and Hands is not asked', r.status === 400 && r.json.ok === false && !bare(r.text).includes('4417'), r.json)
  }
  ok('approve: nothing reached Hands for those', calls.length === 0, calls)
  const c = await POST(routes, '/kybernos-vault/pay/cancel', { requestId: RID })
  ok('cancel: one call, as the owner, with the count back', c.status === 200 && c.json.cancelled === 1 && calls[0][0] === 'payCancel' && calls[0][1].reason === 'owner' && Object.keys(calls[0][1]).sort().join() === 'reason,requestId')
  for (const [code, want] of [['unknown_request', 404], ['expired', 410], ['replaced', 409], ['cancelled', 409], ['already_used', 409], ['card_changed', 409], ['cvv_required', 400], ['bad_cvv', 400], ['not_approved', 409]]) {
    fail = code
    const r = await POST(routes, '/kybernos-vault/pay/approve', { requestId: RID, cvv: '4417' })
    ok('approve: Hands says ' + code + ' → ' + want + ' with the code, and the typed code is not echoed', r.status === want && r.json.error === code && !r.text.includes('4417'), r.json)
  }
  fail = 'hands_gone'
  ok('approve: Hands gone → 503, a sentence, no code', (await (async () => { const r = await POST(routes, '/kybernos-vault/pay/approve', { requestId: RID, cvv: '4417' }); return r.status === 503 && !r.text.includes('4417') })()))
  fail = null
  ok('the pay routes are all POST (approve, cancel) or GET (pending): the wrong method is 405', (await GET(routes, '/kybernos-vault/pay/approve')).status === 405 && (await POST(routes, '/kybernos-vault/pay/pending', {})).status === 405)
  calls.length = 0
  const phone = { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } }
  ok('through the phone link: approve and cancel are refused and Hands never hears of it; the list may be read', (await POST(routes, '/kybernos-vault/pay/approve', { requestId: RID, cvv: '4417' }, phone)).status === 403 && (await POST(routes, '/kybernos-vault/pay/cancel', { requestId: RID }, phone)).status === 403 && calls.length === 0 && (await GET(withQuery(routes), '/kybernos-vault/pay/pending?session=chat-1', phone)).status === 200)
}

console.log('── status: the page can always start ──')
{
  const down = createVaultRoutes({ seam: { keySource: () => 'keychain', hands: async () => { throw Object.assign(new Error('Hands is not reachable: ENOENT'), { code: 'hands_gone' }) } } })
  const r = await GET(down, '/kybernos-vault/status')
  ok('Hands cannot start: status still answers 200 with the key source and « available: false »', r.status === 200 && r.json.ok === true && r.json.available === false && r.json.keySource === 'keychain' && r.json.error === 'hands_gone', r.json)
  const locked = createVaultRoutes({ seam: { keySource: () => 'passphrase', hands: async () => ({ call: async () => ({ keyStore: 'passphrase', locked: true, unlockable: true, open: false, entries: null }) }) } })
  const l = await GET(locked, '/kybernos-vault/status')
  const phoneStatus = await GET(locked, '/kybernos-vault/status', { headers: { ...browserHeaders(), 'x-kybernos-tunnel': '1' } })
  ok('only a linked phone gets the display-only hint, even before unlocking', phoneStatus.json.readOnly === true && l.json.readOnly === undefined)
  ok('a locked passphrase vault says so, and that it can be unlocked', l.json.locked === true && l.json.unlockable === true && l.json.entries === null && l.json.available === true, l.json)
  const noSeam = createVaultRoutes({ seam: undefined })
  ok('no seam at all: status answers, a list says the vault is not running', (await GET(noSeam, '/kybernos-vault/status')).json.available === false && (await GET(noSeam, '/kybernos-vault/list')).status === 503)
}

console.log('── a Hands that is gone is reported, and the call is not sent again ──')
{
  for (const code of ['hands_gone', 'hands_timeout']) {
    let calls = 0
    const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => { calls += 1; throw new HandsError('Hands stopped before it answered. Check the result before trying again.', code) } }) } })
    const r = await POST(routes, '/kybernos-vault/add', { kind: 'secret', name: 'n', secret: { value: PW } })
    ok(code + ': 503/504 with the code, one attempt only', r.json.ok === false && r.json.error === code && r.status === (code === 'hands_gone' ? 503 : 504) && calls === 1, { s: r.status, calls })
    const k = await POST(routes, '/kybernos-vault/remove', { id: ROW.id })
    ok(code + ': a remove is reported as such, never retried', k.json.error === code && calls === 2)
  }
}

console.log('── validation: nothing reaches Hands with a bad field ──')
{
  const seen = []
  const reply = { add: async (p) => ({ ...ROW, ...p, id: ROW.id }), list: async () => [ROW, { ...ROW, id: 'aaaa1111-0000-4000-8000-000000000002', kind: 'card', origin: null, origins: [], hint: '•••• 4242' }, { ...ROW, id: 'aaaa1111-0000-4000-8000-000000000003', kind: 'secret', origin: null, origins: [] }], update: async (p) => ({ ...ROW, name: p.name ?? ROW.name }), reveal: async () => ({ secret: { username: 'ada@example.com', password: PW, totp: 'JBSWY3DPEHPK3PXP', note: 'a note' } }) }
  const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async (op, params) => { seen.push([op, params]); if (reply[op] !== undefined) return reply[op](params); return {} } }) } })
  const bad = async (path, body, code, field) => { const before = seen.filter((s) => s[0] !== 'list').length; const r = await POST(routes, path, body); ok(path.slice(15) + ' ' + JSON.stringify(body).slice(0, 70) + ' → ' + code, r.status === 400 && r.json.error === code && (field === undefined || r.json.field === field) && seen.filter((s) => s[0] !== 'list').length === before, r.json) }
  const login = { kind: 'login', name: 'Reports', origins: ['https://reports.example.com'], secret: { username: 'ada', password: PW } }
  await bad('/kybernos-vault/add', { ...login, kind: 'wallet' }, 'bad_kind')
  await bad('/kybernos-vault/add', { ...login, name: '  ' }, 'bad_name', 'name')
  await bad('/kybernos-vault/add', { ...login, name: 'x'.repeat(81) }, 'bad_name')
  await bad('/kybernos-vault/add', { ...login, origins: [] }, 'bad_origin', 'origin0')
  await bad('/kybernos-vault/add', { ...login, origins: ['http://insecure.example.com'] }, 'bad_origin', 'origin0')
  await bad('/kybernos-vault/add', { ...login, origins: ['https://a.example.com', 'nope', ''] }, 'bad_origin', 'origin1')
  await bad('/kybernos-vault/add', { ...login, origins: ['https://a.example.com', 'https://b.example.com', 'https://c.example.com', 'https://d.example.com'] }, 'too_many_origins')
  await bad('/kybernos-vault/add', { ...login, secret: { username: 'ada' } }, 'bad_secret', 'password')
  await bad('/kybernos-vault/add', { ...login, secret: { username: 'ada', password: PW, extra: 'x' } }, 'bad_secret')
  await bad('/kybernos-vault/add', { ...login, secret: { username: 'ada', password: 12345 } }, 'bad_secret', 'password')
  await bad('/kybernos-vault/add', { ...login, secret: { username: 'ada', password: PW, cvv: '123' } }, 'cvv_refused', 'cvv')
  await bad('/kybernos-vault/add', { kind: 'apikey', name: 'k', secret: { value: 'sk_test_1234', cvv: '123' } }, 'cvv_refused')
  await bad('/kybernos-vault/add', { kind: 'secret', name: 'k', secret: { value: 'v', cvv: '123' } }, 'cvv_refused')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvc: '123' } }, 'cvv_refused')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: '12' } }, 'bad_cvv', 'cvv')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: '12ab' } }, 'bad_cvv')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: 123 } }, 'bad_secret')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', payMode: 'maybe' } }, 'bad_pay_mode', 'payMode')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: '123', payMode: 'auto', autoLimit: 'lots' } }, 'bad_auto_limit', 'autoLimit')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: '123', payMode: 'auto', autoLimit: 0 } }, 'bad_auto_limit')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: '123', payMode: 'auto', autoLimit: 1e12 } }, 'bad_auto_limit')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', cvv: null } }, 'bad_secret')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29', security_code: '123' } }, 'cvv_refused')
  await bad('/kybernos-vault/add', { kind: 'card', name: 'c', origins: ['https://shop.example.com'], secret: { holder: 'Ada', number: '4242424242424242', expiry: '08/29' } }, 'bad_origins')
  await bad('/kybernos-vault/add', { ...login, totp: '!!!' }, 'bad_totp', 'totp')
  await bad('/kybernos-vault/add', { kind: 'apikey', name: 'k', totp: 'JBSWY3DPEHPK3PXP', secret: { value: 'sk_test_1234' } }, 'bad_totp')
  await bad('/kybernos-vault/add', { ...login, note: 'n'.repeat(10001) }, 'bad_note', 'note')
  await bad('/kybernos-vault/update', { id: 'x' }, 'bad_request')
  await bad('/kybernos-vault/update', { id: ROW.id }, 'bad_request')
  await bad('/kybernos-vault/update', { id: ROW.id, origins: [] }, 'bad_origin')
  await bad('/kybernos-vault/update', { id: ROW.id, secret: { cvv: '1' } }, 'cvv_refused')
  await bad('/kybernos-vault/reveal', { id: ROW.id, field: 'authenticator', confirm: true }, 'not_revealable')
  await bad('/kybernos-vault/reveal', { id: ROW.id, field: 'totp', confirm: true }, 'not_revealable')
  await bad('/kybernos-vault/reveal', { id: ROW.id, field: 'password' }, 'confirm_required')
  await bad('/kybernos-vault/reveal', { id: ROW.id, field: 'number', confirm: 'yes' }, 'confirm_required')
  await bad('/kybernos-vault/totp', { id: ROW.id }, 'confirm_required')
  await bad('/kybernos-vault/kit', {}, 'confirm_required')
  await bad('/kybernos-vault/unlock', { passphrase: 'short' }, 'bad_passphrase')
  await bad('/kybernos-vault/import', { text: '' }, 'bad_csv')
  await bad('/kybernos-vault/import', { text: 'a,b', format: 'lastpass' }, 'bad_format')
  ok('a CSV over the Hands line limit is 413 with a sentence', (await POST(routes, '/kybernos-vault/import', { text: 'x'.repeat(IMPORT_LIMIT + 1) })).status === 413)
  const i = await GET(routes, '/kybernos-vault/iconget?origin=not%20a%20site')
  ok('iconGet with a bad origin is 400', i.status === 400 && i.json.error === 'bad_origin')

  console.log('── what is sent to Hands, and what comes back ──')
  seen.length = 0
  const a = await POST(routes, '/kybernos-vault/add', { ...login, origins: ['reports.example.com', 'https://reports.example.com/', 'https://docs.example.com'], note: 'my note', totp: 'jbsw y3dp ehpk 3pxp' })
  const sent = seen.find((s) => s[0] === 'add')[1]
  ok('add: origins are normalised and de-duplicated, the first one is also sent as `origin`', JSON.stringify(sent.origins) === JSON.stringify(['https://reports.example.com', 'https://docs.example.com']) && sent.origin === 'https://reports.example.com', sent)
  ok('add: the 2FA key travels as the login\'s `authenticator` (and as `totp`), the note as `note`', sent.secret.authenticator === 'jbsw y3dp ehpk 3pxp' && sent.totp === 'jbsw y3dp ehpk 3pxp' && sent.note === 'my note')
  ok('add: the answer is a summary with the secret keys cut off', a.json.ok === true && a.json.entry.id === ROW.id && a.json.entry.secret === undefined && a.json.entry.note === undefined && !a.text.includes(PW) && !a.text.includes('jbsw'))
  const old = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async (op, p) => ({ id: ROW.id, kind: 'login', name: p.name, origin: p.origin, hint: 'ad', status: 'ok' }) }) } })
  const w = await POST(old, '/kybernos-vault/add', { ...login, origins: ['https://a.example.com', 'https://b.example.com'], note: 'n' })
  ok('a store that keeps one site and no note is said so: two warnings, the item is still saved', w.json.ok === true && w.json.warnings.includes('origins_not_saved') && w.json.warnings.includes('note_not_saved'), w.json)
  const l = await GET(routes, '/kybernos-vault/list')
  ok('list: three summaries, only the known keys', l.json.entries.length === 3 && l.json.entries.every((e) => Object.keys(e).every((k) => ['id', 'kind', 'name', 'origin', 'origins', 'hint', 'createdAt', 'updatedAt', 'status', 'hasTotp', 'brand', 'last4', 'expiry', 'holder'].includes(k))))
  const leaky = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => [{ ...ROW, secret: { password: PW }, ciphertext: 'zzz', value: PW }] }) } })
  ok('list: an unexpected field of Hands (a secret, a ciphertext) is dropped', !(await GET(leaky, '/kybernos-vault/list')).text.includes(PW) && !(await GET(leaky, '/kybernos-vault/list')).text.includes('zzz'))

  seen.length = 0
  const u = await POST(routes, '/kybernos-vault/update', { id: ROW.id, secret: { password: 'N3w-pass-word-123' } })
  const up = seen.find((s) => s[0] === 'update')[1]
  ok('update of one secret field: the others are read for this request and sent back (the store replaces the whole secret)', u.json.ok === true && up.secret.username === 'ada@example.com' && up.secret.password === 'N3w-pass-word-123' && up.secret.authenticator === 'JBSWY3DPEHPK3PXP' && up.secret.note === undefined && seen[1][0] === 'reveal', seen.map((s) => s[0]))
  ok('update: the reveal behind it is tagged as an edit of the owner (it shows in the activity)', seen.find((s) => s[0] === 'reveal')[1].reason === 'owner:edit')
  ok('update: the answer holds no secret', !u.text.includes('N3w-pass') && !u.text.includes('ada@example.com'))
  seen.length = 0
  await POST(routes, '/kybernos-vault/update', { id: ROW.id, name: 'Renamed' })
  ok('update of the name alone reveals nothing', seen.every((s) => s[0] !== 'reveal') && seen.find((s) => s[0] === 'update')[1].secret === undefined)
  seen.length = 0
  await POST(routes, '/kybernos-vault/update', { id: 'aaaa1111-0000-4000-8000-000000000002', secret: { number: '5555555555554444' } })
  const card = seen.find((s) => s[0] === 'update')[1]
  ok('update of a card: only what was sent goes to the store (it patches a card field by field), and nothing is revealed for it', Object.keys(card.secret).join() === 'number' && seen.every((s) => s[0] !== 'reveal'), Object.keys(card.secret))
  seen.length = 0
  await POST(routes, '/kybernos-vault/update', { id: 'aaaa1111-0000-4000-8000-000000000002', secret: { cvv: '737', payMode: 'auto', autoLimit: '49,90' } })
  const code = seen.find((s) => s[0] === 'update')[1]
  ok('update of a card: the code, the mode and the limit travel as sent (the limit as a number)', code.secret.cvv === '737' && code.secret.payMode === 'auto' && code.secret.autoLimit === 49.9, code.secret)
  seen.length = 0
  await POST(routes, '/kybernos-vault/update', { id: 'aaaa1111-0000-4000-8000-000000000002', secret: { cvv: null, payMode: 'ask', autoLimit: null } })
  const gone = seen.find((s) => s[0] === 'update')[1]
  ok('update of a card: null removes the saved code and the limit', gone.secret.cvv === null && gone.secret.autoLimit === null && gone.secret.payMode === 'ask', gone.secret)
  seen.length = 0
  await POST(routes, '/kybernos-vault/update', { id: 'aaaa1111-0000-4000-8000-000000000002', secret: { cvv: '' } })
  ok('update of a card: an empty code field keeps the saved one (nothing sent, nothing to change)', seen.length === 0 || seen.every((s) => s[0] !== 'update'))
  seen.length = 0
  await POST(routes, '/kybernos-vault/update', { id: ROW.id, secret: { cvv: null } })
  ok('a login cannot be patched with a code, null or not', seen.every((s) => s[0] !== 'update'))
  seen.length = 0
  const unknown = await POST(createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => [] }) } }), '/kybernos-vault/update', { id: ROW.id, name: 'x' })
  ok('update of an item that is not there is 404', unknown.status === 404 && unknown.json.error === 'not_found')

  seen.length = 0
  const rv = await POST(routes, '/kybernos-vault/reveal', { id: ROW.id, field: 'password', confirm: true, purpose: 'copy' })
  ok('reveal: one field, its value, no store, and the reason says who and what (owner copy of the password)', rv.json.ok === true && rv.json.value === PW && rv.json.field === 'password' && Object.keys(rv.json).sort().join() === 'field,ok,value' && seen[0][1].reason === 'owner:copy:password', rv.json)
  ok('reveal: the answer says it must not be cached, and every answer is nosniff', rv.head['cache-control'] === 'no-store' && rv.head['x-content-type-options'] === 'nosniff')
  const rn = await POST(routes, '/kybernos-vault/reveal', { id: ROW.id, field: 'username' })
  ok('reveal of a non-secret detail (the user name) needs no confirmation and is still asked of Hands (so it is logged)', rn.json.value === 'ada@example.com' && seen[1][1].reason === 'owner:show:username')
  const tp = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => ({ code: '482913', expiresIn: 17 }) }) } })
  ok('totp: a six-digit code and the seconds left, after a confirmation', (await POST(tp, '/kybernos-vault/totp', { id: ROW.id, confirm: true })).json.code === '482913')
  const tpBad = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => ({ code: 'JBSWY3DPEHPK3PXP', expiresIn: 17 }) }) } })
  ok('totp: whatever is not a numeric code (a seed!) is never passed on', (await POST(tpBad, '/kybernos-vault/totp', { id: ROW.id, confirm: true })).json.ok === false)
}

console.log('── operations that may not be built yet: the page can degrade ──')
{
  const nope = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async (op) => { throw new HandsError('« ' + op + ' » is not built yet.', 'not_implemented') } }) } })
  const rows = [['totp', { id: ROW.id, confirm: true }], ['import', { text: 'name,url\na,https://a.example' }], ['icon', { id: ROW.id }]]
  for (const [p, b] of rows) { const r = await POST(nope, '/kybernos-vault/' + p, b); ok(p + ': not_implemented is a 501 with the code', r.status === 501 && r.json.error === 'not_implemented', r.json) }
  const g = await GET(nope, '/kybernos-vault/iconget?origin=https%3A%2F%2Fa.example.com')
  ok('iconget: not_implemented is a 501 too', g.status === 501 && g.json.error === 'not_implemented')
}

console.log('── import, icons, activity: what comes back is cut to a shape ──')
{
  const out = { format: 'bitwarden', items: [{ kind: 'login', name: 'GitHub', origins: ['https://github.com'], user: 'ada', password: PW }, { kind: 'wat', name: 'x', origins: 'nope' }], skipped: [{ line: 4, why: 'archived item' }], added: 0 }
  const seen = []
  const r1 = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async (op, p) => { seen.push([op, p]); return op === 'importCsv' ? out : (op === 'iconGet' ? { dataUri: 'data:image/png;base64,iVBORw0KGgo=' } : [{ id: 'a', at: 1, action: 'use', itemId: ROW.id, kind: 'login', origin: ROW.origin, task: 'Get the report', secret: PW, ciphertext: 'zz' }]) } }) } })
  const d = await POST(r1, '/kybernos-vault/import', { text: 'name,url,username,password\nGitHub,https://github.com,ada,' + PW })
  ok('import: a dry run unless the page says otherwise; items hold no password', seen[0][1].dryRun === true && d.json.dryRun === true && d.json.items.length === 2 && !d.text.includes(PW) && d.json.items[1].kind === 'login' && d.json.items[1].origins.length === 0, d.json)
  await POST(r1, '/kybernos-vault/import', { text: 'a,b\nc,d', dryRun: false, format: 'bitwarden' })
  ok('import: dryRun:false and the format are forwarded', seen[1][1].dryRun === false && seen[1][1].format === 'bitwarden')
  ok('iconget: a PNG data URI passes', (await GET(r1, '/kybernos-vault/iconget?origin=https%3A%2F%2Fgithub.com')).json.dataUri === 'data:image/png;base64,iVBORw0KGgo=')
  for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,' + 'A'.repeat(30000), 'https://tracker.example/x.png']) {
    const r2 = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => ({ dataUri: bad }) }) } })
    ok('iconget: ' + bad.slice(0, 28) + '… is turned into null', (await GET(r2, '/kybernos-vault/iconget?origin=https%3A%2F%2Fgithub.com')).json.dataUri === null)
  }
  const a = await GET(r1, '/kybernos-vault/activity?limit=9999')
  ok('activity: the limit is capped at 500 and a secret-looking field is dropped', seen[seen.length - 1][1].limit === 500 && !a.text.includes(PW) && !a.text.includes('zz') && a.json.activity[0].task === 'Get the report')
}

console.log('── messages never hold a value ──')
{
  const leaking = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => { throw Object.assign(new Error('Could not use ' + PW + ' for this entry'), { code: 'bad_secret' }) } }) } })
  const r = await POST(leaking, '/kybernos-vault/add', { kind: 'secret', name: 'n', secret: { value: PW } })
  ok('a Hands message that quotes the value is scrubbed', r.json.ok === false && !r.text.includes(PW) && r.json.message.includes('[hidden]'), r.json)
  const strange = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => { throw new Error('ENOENT /Users/x/secret-file ' + PW) } }) } })
  const s = await POST(strange, '/kybernos-vault/lock', {})
  ok('an error the route does not know becomes one fixed sentence (no path, no detail)', s.status === 500 && s.json.error === 'error' && !s.text.includes('ENOENT') && !s.text.includes(PW))
  const logs = []
  const orig = console.log
  console.log = (...a) => { logs.push(a.join(' ')) }
  await POST(leaking, '/kybernos-vault/add', { kind: 'secret', name: 'n', secret: { value: PW } })
  console.log = orig
  ok('nothing is written to the console by a failing request', logs.length === 0)
}

// ───────────────────────────────────────── part 2: the real Hands behind the routes ─────────────────────────────────────────
console.log('── with the real Hands (temp folder, file key) ──')
{
  const dir = mkdtempSync(join(tmpdir(), 'kbvault-routes-'))
  const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')) })
  const toHands = new PassThrough()
  const fromHands = new PassThrough()
  serveStream(toHands, fromHands, handle, 'owner')
  const client = createHandsClient(fromHands, toHands)
  const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => client } })
  try {
    const st = await GET(routes, '/kybernos-vault/status')
    ok('status: file key, open later, no entries yet (the vault is opened on first use)', st.json.available === true && st.json.locked === false && st.json.keySource === 'file')
    const a = await POST(routes, '/kybernos-vault/add', { kind: 'login', name: 'Reports', origins: ['https://reports.example.com'], secret: { username: 'ada@example.com', password: PW } })
    ok('add a login', a.json.ok === true && a.json.entry.kind === 'login' && a.json.entry.origin === 'https://reports.example.com', a.json)
    const id = a.json.entry.id
    const k = await POST(routes, '/kybernos-vault/add', { kind: 'apikey', name: 'Stripe test', origins: ['https://api.stripe.com'], secret: { value: 'sk_test_abcdef123456' } })
    const c = await POST(routes, '/kybernos-vault/add', { kind: 'card', name: 'Visa', secret: { holder: 'Ada Martin', number: '4242 4242 4242 4242', expiry: '08/29' } })
    ok('add an API key and a card', k.json.ok === true && c.json.ok === true, [k.json, c.json])
    const bc = await POST(routes, '/kybernos-vault/add', { kind: 'card', name: 'Bad', secret: { holder: 'Ada', number: '4242 4242 4242 4241', expiry: '08/29' } })
    ok('a card number that fails the Luhn check is refused with a field to point at', bc.status === 400 && bc.json.error === 'bad_card_number' && bc.json.field === 'number', bc.json)
    const l = await GET(routes, '/kybernos-vault/list')
    ok('list: three items and not one secret', l.json.entries.length === 3 && !l.text.includes(PW) && !l.text.includes('sk_test_abcdef') && !l.text.includes('4242424242424242'), l.json.entries.map((e) => e.kind))
    const rv = await POST(routes, '/kybernos-vault/reveal', { id, field: 'password', confirm: true })
    ok('reveal the password after a confirmation', rv.json.value === PW)
    const un = await POST(routes, '/kybernos-vault/reveal', { id, field: 'username' })
    ok('reveal the user name', un.json.value === 'ada@example.com')
    const e1 = await POST(routes, '/kybernos-vault/update', { id, secret: { password: 'An0ther-pass-456' } })
    const rv2 = await POST(routes, '/kybernos-vault/reveal', { id, field: 'password', confirm: true })
    const un2 = await POST(routes, '/kybernos-vault/reveal', { id, field: 'username' })
    ok('edit the password only: the user name is kept', e1.json.ok === true && rv2.json.value === 'An0ther-pass-456' && un2.json.value === 'ada@example.com', [e1.json, un2.json])
    const rn = await POST(routes, '/kybernos-vault/update', { id, name: 'Reports (renamed)' })
    ok('rename', rn.json.entry.name === 'Reports (renamed)')
    const ct = await POST(routes, '/kybernos-vault/reveal', { id: c.json.entry.id, field: 'number', confirm: true })
    ok('reveal a card number', ct.json.value === '4242 4242 4242 4242')
    const ed = await POST(routes, '/kybernos-vault/update', { id: c.json.entry.id, secret: { expiry: '09/30' } })
    ok('edit the expiry of a card: holder and number kept', ed.json.ok === true && (await POST(routes, '/kybernos-vault/reveal', { id: c.json.entry.id, field: 'holder' })).json.value === 'Ada Martin')
    // the optional security code and the payment mode, end to end through the real Hands
    const cid = c.json.entry.id
    ok('a card saved without a code says so', c.json.entry.hasCvv === false && c.json.entry.payMode === 'ask' && c.json.entry.autoLimit === undefined, c.json.entry)
    const cc = await POST(routes, '/kybernos-vault/update', { id: cid, secret: { cvv: '737', payMode: 'auto', autoLimit: '50' } })
    ok('save a code and automatic payment with a limit on an existing card (the number is not asked again)', cc.json.ok === true && cc.json.entry.hasCvv === true && cc.json.entry.payMode === 'auto' && cc.json.entry.autoLimit === 50, cc.json)
    ok('the answer and the list carry hasCvv, the mode and the limit, never the code', !bare(cc.text).includes('737') && !bare((await GET(routes, '/kybernos-vault/list')).text).includes('737') && !bare((await GET(routes, '/kybernos-vault/activity?limit=100')).text).includes('737'))
    const noConfirm = await POST(routes, '/kybernos-vault/reveal', { id: cid, field: 'cvv' })
    ok('the code needs the explicit confirmation, like the number', noConfirm.status === 400 && noConfirm.json.error === 'confirm_required' && !bare(noConfirm.text).includes('737'))
    const shownCode = await POST(routes, '/kybernos-vault/reveal', { id: cid, field: 'cvv', confirm: true })
    ok('and is returned after it, as one field', shownCode.json.ok === true && shownCode.json.value === '737' && Object.keys(shownCode.json).sort().join() === 'field,ok,value')
    ok('the activity file shows that the code was revealed and never what it is', (() => { const t = bare(readFileSync(join(dir, 'activity.jsonl'), 'utf8')); return t.includes('owner:show:cvv') && !t.includes('737') })())
    ok('the vault file holds no clear code', !bare(readFileSync(join(dir, 'vault.json'), 'utf8')).includes('737') && !bare(readFileSync(join(dir, 'vault.json'), 'utf8')).includes('cvv'))
    const back = await POST(routes, '/kybernos-vault/update', { id: cid, secret: { payMode: 'ask' } })
    ok('back to « ask »: the limit goes, the code stays', back.json.entry.payMode === 'ask' && back.json.entry.autoLimit === undefined && back.json.entry.hasCvv === true)
    const refused = await POST(routes, '/kybernos-vault/update', { id: cid, secret: { payMode: 'auto' } })
    ok('automatic without a limit is refused with the field to point at', refused.status === 400 && refused.json.error === 'auto_limit_required' && refused.json.field === 'autoLimit', refused.json)
    const dropped = await POST(routes, '/kybernos-vault/update', { id: cid, secret: { cvv: null } })
    ok('the saved code can be removed', dropped.json.ok === true && dropped.json.entry.hasCvv === false && (await POST(routes, '/kybernos-vault/reveal', { id: cid, field: 'cvv', confirm: true })).status === 404)
    const kit = await POST(routes, '/kybernos-vault/kit', { confirm: true })
    ok('the recovery kit is a KBV1 text that opens back to the vault key', kit.json.ok === true && /^KBV1-/.test(kit.json.kit) && keyFromRecoveryKit(kit.json.kit).equals(Buffer.from(readFileSync(join(dir, 'key'), 'utf8').trim(), 'base64')))
    const act = await GET(routes, '/kybernos-vault/activity?limit=50')
    const actions = act.json.activity.map((r) => r.action)
    ok('activity: adds, reveals, updates and the kit are written, newest first', ['add', 'reveal', 'update', 'kit'].every((x) => actions.includes(x)) && actions[0] === 'kit' && actions[actions.length - 1] === 'add', actions)
    ok('activity: who and why (owner:edit, owner:copy…) is recorded', act.json.activity.some((r) => r.reason === 'owner:show:password') && act.json.activity.some((r) => r.reason === 'owner:edit'))
    const fileText = bare(readFileSync(join(dir, 'activity.jsonl'), 'utf8')) // ids and times are random digits: a « 4242 » can appear in them by chance
    ok('the activity file holds no value and not the kit', !fileText.includes(PW) && !fileText.includes('An0ther') && !fileText.includes('4242') && !fileText.includes(kit.json.kit) && !fileText.includes('ada@example.com'))
    ok('the vault file holds no value in clear', !readFileSync(join(dir, 'vault.json'), 'utf8').includes(PW) && !readFileSync(join(dir, 'vault.json'), 'utf8').includes('sk_test_abcdef'))
    const del = await POST(routes, '/kybernos-vault/remove', { id })
    ok('delete', del.json.ok === true && (await GET(routes, '/kybernos-vault/list')).json.entries.length === 2)
    const gone = await POST(routes, '/kybernos-vault/reveal', { id, field: 'password', confirm: true })
    ok('a deleted item is 404', gone.status === 404 && gone.json.error === 'not_found')
    const pair = { bucket: 'vault-local-test', accessKeyId: 'SCWTESTONLY123456789', secretAccessKey: 'synthetic-only-123456789' }
    const saved = await POST(routes, '/kybernos-vault/add', { name: 'S3 test', kind: 's3', secret: pair, access: ['chats'] })
    const sid = saved.json.entry?.id
    ok('S3 saves the whole pair and returns only the bucket', !!sid && saved.json.entry.bucket === pair.bucket && !saved.text.includes(pair.accessKeyId) && !saved.text.includes(pair.secretAccessKey))
    for (const field of ['accessKeyId', 'secretAccessKey']) {
      ok('S3 cannot reveal ' + field, (await POST(routes, '/kybernos-vault/reveal', { id: sid, field, confirm: true })).status === 400)
      ok('S3 cannot replace just ' + field, (await POST(routes, '/kybernos-vault/update', { id: sid, secret: { [field]: pair[field] } })).status === 400)
    }
    ok('S3 cannot be shared', (await POST(routes, '/kybernos-vault/grant', { id: sid, grant: 'team:qa', on: true })).status === 400)
    const rotated = await POST(routes, '/kybernos-vault/update', { id: sid, secret: { ...pair, bucket: 'changed-test', secretAccessKey: pair.secretAccessKey + '2' } })
    ok('S3 rotates as one entry without a reveal', rotated.json.entry?.bucket === 'changed-test' && !(await GET(routes, '/kybernos-vault/activity')).json.activity.some(r => r.itemId === sid && r.action === 'reveal'))
    ok('S3 cannot be used from the agent socket', PROFILES.owner.has('s3') && (await handle({ id: 1, op: 's3' }, 'agent')).error.code === 'not_allowed')
    ok('S3 is not catalogued on the agent socket', !(await handle({ id: 2, op: 'list' }, 'agent')).result.some(row => row.id === sid))
    const lk = await POST(routes, '/kybernos-vault/lock', {})
    ok('lock on a vault with no passphrase is harmless (a file key cannot be locked)', lk.json.ok === true)
    const un3 = await POST(routes, '/kybernos-vault/unlock', { passphrase: 'correct horse battery' })
    ok('unlock on a file key says it is not supported (a sentence, a code)', un3.json.ok === false && un3.json.error === 'not_supported', un3.json)
    ok('the profiles: the agent channel never serves the kit', PROFILES.owner.has('kit') && !PROFILES.agent.has('kit') && (await handle({ id: 1, op: 'kit' }, 'agent')).error.code === 'not_allowed')
  } finally { client.close(); await new Promise((r) => setTimeout(r, 50)); rmSync(dir, { recursive: true, force: true }) }
}

console.log('── a locked passphrase vault ──')
{
  const dir = mkdtempSync(join(tmpdir(), 'kbvault-routes-pp-'))
  const { passphraseKeyStore } = await import('./key-store.mjs')
  const handle = createHandsServer({ dir, keyStore: passphraseKeyStore(dir, { cost: 2 ** 10 }) })
  const toHands = new PassThrough()
  const fromHands = new PassThrough()
  serveStream(toHands, fromHands, handle, 'owner')
  const client = createHandsClient(fromHands, toHands)
  const routes = createVaultRoutes({ seam: { keySource: () => 'passphrase', hands: async () => client } })
  try {
    const st = await GET(routes, '/kybernos-vault/status')
    ok('status: locked and unlockable', st.json.locked === true && st.json.unlockable === true)
    const l = await GET(routes, '/kybernos-vault/list')
    ok('list while locked: 423 locked', l.status === 423 && l.json.error === 'locked', l.json)
    const kit = await POST(routes, '/kybernos-vault/kit', { confirm: true })
    ok('the kit while locked: 423 locked (there is no key to show)', kit.status === 423)
    const pass = 'a long passphrase for the test'
    const u = await POST(routes, '/kybernos-vault/unlock', { passphrase: pass })
    ok('unlock', u.json.ok === true && u.json.locked === false, u.json)
    await POST(routes, '/kybernos-vault/add', { kind: 'secret', name: 'n', secret: { value: 'a-secret-value' } })
    await POST(routes, '/kybernos-vault/lock', {})
    ok('lock: the list is closed again', (await GET(routes, '/kybernos-vault/list')).status === 423)
    const w = await POST(routes, '/kybernos-vault/unlock', { passphrase: 'a wrong passphrase here' })
    ok('a wrong passphrase: 409 wrong_key, a sentence, the passphrase is not echoed', w.status === 409 && w.json.error === 'wrong_key' && !w.text.includes('wrong passphrase here'), w.json)
    ok('and the vault stays locked', (await GET(routes, '/kybernos-vault/status')).json.locked === true)
  } finally { client.close(); await new Promise((r) => setTimeout(r, 50)); rmSync(dir, { recursive: true, force: true }) }
}

console.log('── « I have my recovery kit »: a forgotten passphrase, a lost key file, the kit of another vault ──')
{
  const { passphraseKeyStore, fileKeyStore } = await import('./key-store.mjs')
  const { recoveryKit, newKey } = await import('./vault-crypto.mjs')
  const wire = (handle, keySource) => {
    const toHands = new PassThrough()
    const fromHands = new PassThrough()
    serveStream(toHands, fromHands, handle, 'owner')
    const client = createHandsClient(fromHands, toHands)
    return { client, routes: createVaultRoutes({ seam: { keySource: () => keySource, hands: async () => client } }) }
  }
  // a passphrase vault whose phrase is forgotten
  const dir = mkdtempSync(join(tmpdir(), 'kbvault-recover-pp-'))
  const { client, routes } = wire(createHandsServer({ dir, keyStore: passphraseKeyStore(dir, { cost: 2 ** 10 }) }), 'passphrase')
  const otherDir = mkdtempSync(join(tmpdir(), 'kbvault-recover-other-'))
  const other = wire(createHandsServer({ dir: otherDir, keyStore: fileKeyStore(join(otherDir, 'key')) }), 'file')
  try {
    await POST(routes, '/kybernos-vault/unlock', { passphrase: 'the phrase I will forget' })
    await POST(routes, '/kybernos-vault/add', { kind: 'secret', name: 'kept', secret: { value: 'a-kept-value' } })
    const kit = (await POST(routes, '/kybernos-vault/kit', { confirm: true })).json.kit
    await POST(routes, '/kybernos-vault/lock', {})
    await POST(other.routes, '/kybernos-vault/add', { kind: 'secret', name: 'theirs', secret: { value: 'v' } })
    const otherKit = (await POST(other.routes, '/kybernos-vault/kit', { confirm: true })).json.kit

    const notKit = await POST(routes, '/kybernos-vault/recover', { kit: 'hello' })
    ok('text that is not a kit: 400 bad_kit on the kit field, and the vault stays locked', notKit.status === 400 && notKit.json.error === 'bad_kit' && notKit.json.field === 'kit' && (await GET(routes, '/kybernos-vault/status')).json.locked === true, notKit.json)
    const typo = kit.slice(0, 10) + (kit[10] === 'A' ? 'B' : 'A') + kit.slice(11)
    const t = await POST(routes, '/kybernos-vault/recover', { kit: typo })
    ok('a kit with one typing mistake: 400 bad_kit (the checksum), the kit is not echoed', t.status === 400 && t.json.error === 'bad_kit' && !t.text.includes(typo), t.json)
    const w = await POST(routes, '/kybernos-vault/recover', { kit: otherKit })
    ok('the kit of ANOTHER vault: 409 wrong_kit, nothing changed, still locked', w.status === 409 && w.json.error === 'wrong_kit' && (await GET(routes, '/kybernos-vault/status')).json.locked === true, w.json)
    const r = await POST(routes, '/kybernos-vault/recover', { kit: kit.toLowerCase().replace(/-/g, ' - ') })
    ok('the right kit (any case, with spaces): the vault opens and lists what it held', r.json.ok === true && r.json.entries === 1 && (await GET(routes, '/kybernos-vault/list')).json.entries[0].name === 'kept', r.json)
    const act = (await GET(routes, '/kybernos-vault/activity?limit=10')).json.activity
    ok('the activity says « recover », never the kit', act[0].action === 'recover' && !readFileSync(join(dir, 'activity.jsonl'), 'utf8').includes(kit))
  } finally { client.close(); other.client.close(); await new Promise((r) => setTimeout(r, 50)); rmSync(dir, { recursive: true, force: true }); rmSync(otherDir, { recursive: true, force: true }) }

  // a key file that was lost: the store makes a NEW key, which does not open the vault (wrong_key) until the kit puts the old one back
  const dir2 = mkdtempSync(join(tmpdir(), 'kbvault-recover-file-'))
  const first = wire(createHandsServer({ dir: dir2, keyStore: fileKeyStore(join(dir2, 'key')) }), 'file')
  let kit2
  try {
    await POST(first.routes, '/kybernos-vault/add', { kind: 'secret', name: 'kept', secret: { value: 'a-kept-value' } })
    kit2 = (await POST(first.routes, '/kybernos-vault/kit', { confirm: true })).json.kit
  } finally { first.client.close() }
  rmSync(join(dir2, 'key'))
  const again = wire(createHandsServer({ dir: dir2, keyStore: fileKeyStore(join(dir2, 'key')) }), 'file')
  try {
    const l = await GET(again.routes, '/kybernos-vault/list')
    ok('a lost key file: the list answers 409 wrong_key (the page then shows « I have my recovery kit »)', l.status === 409 && l.json.error === 'wrong_key', l.json)
    const wrong = await POST(again.routes, '/kybernos-vault/recover', { kit: recoveryKit(newKey()) })
    ok('a well-formed kit of no vault here: 409 wrong_kit, the key file is not replaced', wrong.json.error === 'wrong_kit' && readdirSync(dir2).every((n) => !n.startsWith('key.replaced')), wrong.json)
    const r = await POST(again.routes, '/kybernos-vault/recover', { kit: kit2 })
    ok('the kit puts the key back: the vault opens again', r.json.ok === true && (await GET(again.routes, '/kybernos-vault/list')).json.entries.length === 1, r.json)
    ok('the key file holds the kit\'s key, mode 0600, and the key it replaced is kept beside', keyFromRecoveryKit(kit2).equals(Buffer.from(readFileSync(join(dir2, 'key'), 'utf8').trim(), 'base64')) && (statSync(join(dir2, 'key')).mode & 0o077) === 0 && readdirSync(dir2).some((n) => n.startsWith('key.replaced-')))
    ok('the agent channel never serves recover', PROFILES.owner.has('recover') && !PROFILES.agent.has('recover'))
  } finally { again.client.close(); await new Promise((r) => setTimeout(r, 50)); rmSync(dir2, { recursive: true, force: true }) }
  // no vault at all
  const dir3 = mkdtempSync(join(tmpdir(), 'kbvault-recover-none-'))
  const none = wire(createHandsServer({ dir: dir3, keyStore: fileKeyStore(join(dir3, 'key')) }), 'file')
  try {
    const n = await POST(none.routes, '/kybernos-vault/recover', { kit: recoveryKit(newKey()) })
    ok('no vault on this computer: 404 no_vault, nothing created', n.status === 404 && n.json.error === 'no_vault' && !existsSync(join(dir3, 'vault.json')), n.json)
  } finally { none.client.close(); await new Promise((r) => setTimeout(r, 50)); rmSync(dir3, { recursive: true, force: true }) }
}

process.exit(failed === 0 ? 0 : 1)

// The kept widgets on the phone: what leaves this computer is sealed, the key never goes to the server, and only the person's signed session sees the code.
import assert from 'node:assert/strict'
import { createDecipheriv } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AAD, AT_MOST, ROUTE, forPhone, offered, openPhone, phoneHandler } from './phone.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

const dir = mkdtempSync(join(tmpdir(), 'kb-phone-'))
const open = (key, text) => {
  const e = JSON.parse(text)
  // Exactly what the server accepts of an envelope (its docs/contract/snapshots.md).
  assert.deepEqual(Object.keys(e).sort(), ['cipher', 'data', 'kdf', 'kind', 'sealed', 'version'])
  assert.equal(Buffer.from(e.kdf.salt, 'base64url').length, 16)
  const data = Buffer.from(e.data, 'base64url')
  const d = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64url'), Buffer.from(e.cipher.iv, 'base64url'))
  d.setAAD(Buffer.from(AAD))
  d.setAuthTag(data.subarray(-16))
  return JSON.parse(Buffer.concat([d.update(data.subarray(0, -16)), d.final()]).toString())
}
let server
try {
  let time = 1e12
  let answer = null
  const calls = []
  let n = 0
  const seam = { version: 1, put: async (o) => { calls.push({ put: o }); return answer ?? { ok: true, id: o.id ?? 'abcdefghijklmno' + 'pqr'[n++], url: 'https://kaby.app/s/x' } }, remove: async (id) => { calls.push({ remove: id }); return answer ?? { ok: true } } }
  let list = [{ id: 'mine:w1', title: 'Orders of Amelia', size: 'small', at: 1, status: 'ready', examples: null, incomplete: false, face: { v: 1, style: 'number', main: { text: '15', label: 'x' } }, html: '<b>', metrics: [{ text: '15' }], list: { rows: [['secret row']] } }]
  const make = () => openPhone({ dir, widgets: () => list, seam: () => seam, now: () => time })
  let phone = make()

  assert.deepEqual(phone.state(), { on: false })
  assert.equal(await phone.tick(), false)
  assert.equal(calls.length, 0, 'nothing is sent before the person asks')

  const first = await phone.connect()
  const [, , , host, id, key] = first.code.split('/')
  assert.equal(host, 'kaby.app')
  const sent = calls[0].put
  assert.equal(sent.sealed, true)
  assert.ok(!JSON.stringify(calls).includes('Amelia') && !JSON.stringify(calls).includes(key), 'the server sees neither the words nor the key')
  assert.deepEqual(open(key, sent.text), forPhone(list))
  assert.ok(!JSON.stringify(forPhone(list)).includes('secret row') && !JSON.stringify(forPhone(list)).includes('html'))
  assert.equal(statSync(join(dir, 'phone.json')).mode & 0o777, 0o600)

  time += 60e3
  list = [{ ...list[0], at: 2 }]
  assert.equal(await phone.tick(), false, 'the same figures read again are not sent')
  list = [{ ...list[0], face: { ...list[0].face, main: { text: '16', label: 'x' } } }]
  assert.equal(await phone.tick(), true)
  assert.equal(calls.at(-1).put.id, id, 'the same link is replaced')
  assert.notEqual(JSON.parse(calls.at(-1).put.text).cipher.iv, JSON.parse(sent.text).cipher.iv)
  time += AT_MOST
  assert.equal(await phone.tick(), true, 'an hour later the phone learns they are still true')

  phone = make()
  assert.equal(phone.state().code, first.code, 'a restart keeps the phone')
  answer = { ok: false, error: 'network' }
  assert.equal(await phone.tick(), false)
  assert.equal(phone.state().error, 'network')
  assert.equal((await phone.disconnect()).ok, false, 'the copy on the server is still there, so the person is told')
  assert.equal(phone.state().on, true)
  answer = null

  const second = await phone.connect()
  assert.notEqual(second.code, first.code)
  assert.deepEqual(calls.at(-1), { remove: id }, 'the old link goes')
  answer = { ok: false, error: 'not_found' }
  assert.deepEqual(await phone.disconnect(), { ok: true, on: false })
  assert.equal(existsSync(join(dir, 'phone.json')), false)
  answer = null
  assert.equal((await openPhone({ dir, widgets: () => [], seam: () => undefined }).connect()).error, 'not_connected')

  assert.equal(offered({}), false)
  assert.equal(offered({ phone: true }), true)

  sessionSource.secret = () => SESSION_SECRET
  server = createServer(phoneHandler({ phone }))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const at = '127.0.0.1:' + server.address().port
  const origin = 'http://' + at
  const ask = async (headers, op, method = 'POST') => {
    const r = await fetch(origin + ROUTE, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' && { body: JSON.stringify({ op }) }) })
    return { status: r.status, body: await r.json() }
  }
  const signed = { origin, cookie: sessionCookie(at) }
  assert.deepEqual((await ask(signed, 'state')).body, { ok: true, on: false })
  const on = (await ask(signed, 'connect')).body
  assert.ok(on.qr.startsWith('<svg') && on.code.startsWith('kybernos://widgets/kaby.app/'))
  for (const headers of [{ origin }, { origin: 'https://example.com', cookie: sessionCookie(at) }, { ...signed, 'x-kybernos-tunnel': '1' }]) {
    const r = await ask(headers, 'state')
    assert.ok(r.status >= 401 && !JSON.stringify(r.body).includes('widgets/'), 'the code is never told without the session of this computer')
  }
  assert.equal((await ask(signed, 'zap')).status, 400)
  assert.equal((await ask(signed, '', 'GET')).status, 405)
  assert.equal((await ask(signed, 'disconnect')).body.on, false)
  assert.ok(!readFileSync(new URL('./phone.mjs', import.meta.url), 'utf8').includes('console.'), 'the code goes to no log')
  console.log('widgets to the phone: sealed, replaced, stopped, guarded, ALL GOOD')
} finally { server?.closeAllConnections(); server?.close(); rmSync(dir, { recursive: true, force: true }) }

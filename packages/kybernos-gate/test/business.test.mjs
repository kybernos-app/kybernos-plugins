import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { chmodSync, mkdtempSync, rmdirSync } from 'node:fs'
import http from 'node:http'
import { PassThrough, Readable } from 'node:stream'
import { control } from '../core/control.mjs'
import { test } from 'node:test'
import { guestOptions } from '../core/business.mjs'
import { createGate } from '../core/server.mjs'
import { createPeople } from '../core/people.mjs'

const binding = () => {
  const computer = randomUUID()
  const routes = Array.from({ length: 3 }, () => {
    const person = randomUUID()
    return { person, socketPath: `/run/kybernos-business/${person}.sock`, secret: randomBytes(32) }
  })
  return { computer, publicHost: `${computer}.kim.dev.kybernos.dev`, routes, machine: 'kyd_' + 'a'.repeat(43), address: '10.88.0.74' }
}

const packet = input => JSON.stringify({ ...input, routes: input.routes.map(m => ({ ...m, secret: m.secret.toString('hex') })) }) + '\n'

test('bounded input, stale listener and bad retirement all stop the child without an ACK', async () => {
  const input = binding()
  const init = packet(input)
  for (const [data, expected] of [['', ''], ['x'.repeat(4096) + '\n', ''], [init.slice(0, -1), ''],
    [init.replace(input.routes[0].secret.toString('hex'), 'aa'.repeat(32) + 'z'), ''],
    ...['retire ' + randomUUID() + '\n', 'ping\n', 'ping', 'x'.repeat(44), 'ping\r\n'].map(cmd => [init + cmd, 'ready 3080\n'])]) {
    let closed = 0
    const output = new PassThrough()
    output.on('data', () => { server.listening = false })
    const server = { listening: true, address: () => ({ address: input.address, port: 3080 }) }
    let replies = ''
    output.on('data', chunk => { replies += chunk })
    await assert.rejects(control(Readable.from([Buffer.from(data)]), output, async () => ({
      server, listen () {}, close () { closed++ }
    })))
    assert.equal(replies, expected)
    assert.equal(closed, expected ? 1 : 0)
  }
})

test('guest configuration binds only its own machine, KIM bridge and three Unix routes', async () => {
  const input = binding()
  const { config, options } = await guestOptions(input)
  assert.equal(config.ticket.url, 'https://kybernos-dev-server.fly.dev/v1/computer/tickets/redeem')
  assert.deepEqual([config.host, config.port, config.trustProxy, config.appsHost, config.verifier], [input.address, 3080, true, null, null])
  assert.deepEqual(options.ingress, { host: input.publicHost, peer: '10.88.0.1' })
  const [a, b, c] = input.routes
  for (const change of [{ publicHost: binding().publicHost }, { machine: input.machine + '\n' },
    ...['0.0.0.0', '127.0.0.1', '10.88.0.1', '10.88.0.0', '10.88.0.255', '10.88.1.3'].map(address => ({ address })),
    { routes: [a, b] }, { routes: [a, a, c] }, { routes: [a, b, { ...c, secret: a.secret }] },
    { routes: [a, b, { ...c, socketPath: a.socketPath }] }]) await assert.rejects(guestOptions({ ...input, ...change }))
})

const request = (port, path, headers) => new Promise((resolve, reject) => {
  const req = http.get({ host: '127.0.0.1', port, path, headers, agent: false }, res => {
    let text = ''
    res.on('data', chunk => { text += chunk })
    res.on('end', () => resolve({ status: res.statusCode, cookies: res.headers['set-cookie'], text }))
  })
  req.on('upgrade', (res, socket) => { socket.destroy(); resolve({ status: res.statusCode, text: res.headers['x-runtime'] }) })
  req.on('error', reject)
})

test('proxied Gate checks the peer and authority before tickets, HTTP and upgrades', { timeout: 8000 }, async t => {
  const home = mkdtempSync('/tmp/edge-')
  const input = binding()
  const { config, options } = await guestOptions(input)
  const host = input.publicHost
  const headers = { host, 'x-forwarded-host': host, 'x-forwarded-proto': 'https' }
  const ws = { ...headers, connection: 'Upgrade', upgrade: 'websocket' }
  const origin = `https://${host}`
  const ticket = '/__gate/ticket?t=' + 't'.repeat(32)
  let issued = 0
  let redirect = true
  let followed = 0
  const servers = []
  const gates = []
  t.after(async () => {
    for (const gate of gates) await gate.close()
    for (const server of servers) { server.closeAllConnections(); server.close() }
    rmdirSync(home)
  })
  const api = http.createServer((req, res) => {
    req.resume()
    if (req.url === '/unexpected') followed++
    else if (redirect) {
      res.writeHead(307, { location: '/unexpected' })
      return res.end()
    }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(req.url.endsWith('/redeem') ? { ok: true, person: input.routes[issued++].person } : { allowed: true }))
  })
  servers.push(api)
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  // Only test-local substitutions: neither the bridge nor the platform is contacted.
  config.dshHome = home
  config.host = '127.0.0.1'
  config.port = 0
  config.ticket.url = `http://127.0.0.1:${api.address().port}/v1/computer/tickets/redeem`
  for (const m of options.members) {
    m.socketPath = `${home}/${m.person}.sock`
    const peer = http.createServer((req, res) => res.end(m.person))
    peer.on('upgrade', (_, socket) => socket.end(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nX-Runtime: ${m.person}\r\n\r\n`))
    servers.push(peer)
    await new Promise(resolve => peer.listen(m.socketPath, resolve))
    chmodSync(m.socketPath, 0o600)
  }
  assert.throws(() => createGate(config, { members: options.members }), /ingress/)
  const wrongPeer = createGate(config, options)
  gates.push(wrongPeer)
  assert.equal((await request((await wrongPeer.listen()).port, ticket, headers)).status, 403)
  options.ingress.peer = '127.0.0.1'
  const gate = createGate(config, options)
  gates.push(gate)
  const { port } = await gate.listen()
  options.ingress.host = 'changed.invalid'
  for (const change of [{ host: 'wrong.invalid' }, { origin: 'null' }, { origin: origin + '.invalid' },
    { 'x-forwarded-host': [host, host] }, { 'x-forwarded-proto': 'http' }, { 'x-forwarded-host': 'changed.invalid' }]) {
    assert.equal((await request(port, ticket, { ...headers, ...change })).status, 403)
    assert.equal((await request(port, '/', { ...ws, origin, ...change })).status, 403)
  }
  assert.equal(issued, 0)
  assert.equal((await request(port, ticket, headers)).status, 502)
  const people = createPeople(config.ticket, { strict: true, log: () => {}, now: Date.now })
  assert.equal(await people.allowed(input.routes[0].person), false)
  assert.equal(followed, 0)
  redirect = false
  assert.equal((await request(port, '/__gate/health', headers)).status, 200)
  const visits = []
  for (const m of options.members) {
    const r = await request(port, ticket, headers)
    assert.equal(r.status, 200)
    assert.ok(r.cookies.length >= 2 && r.cookies.every(c => /; Secure/i.test(c)))
    const cookie = r.cookies.map(c => c.split(';')[0]).join('; ')
    visits.push(async () => (await request(port, '/', { ...headers, cookie })).status)
    assert.equal((await request(port, '/', { ...headers, cookie })).text, m.person)
    assert.equal((await request(port, '/', { ...ws, cookie })).status, 403)
    assert.equal((await request(port, '/', { ...ws, origin, cookie })).text, m.person)
  }
  const second = options.members[1].person
  const output = new PassThrough()
  let replies = ''
  output.on('data', chunk => { replies += chunk })
  async function * commands () {
    const wire = Buffer.from(packet(input) + `retire ${second}\nping\n`)
    yield wire.subarray(0, 7)
    yield wire.subarray(7)
    assert.equal(replies, `ready 3080\nretired ${second}\npong\n`)
    assert.deepEqual(await Promise.all(visits.map(v => v())), [200, 401, 200])
  }
  // Translate only the already-bound loopback listener to the expected guest address.
  await control(commands(), output, async decoded => {
    assert.deepEqual(decoded, input)
    return { ...gate, listen () {}, server: {
      get listening () { return gate.server.listening },
      address: () => gate.server.address()?.port === port ? { port: 3080, address: input.address } : null
    } }
  })
  assert.equal(gate.server.listening, false)
  gates.pop()
})

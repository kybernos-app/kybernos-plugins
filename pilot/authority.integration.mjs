// Real workspace and computer-token authorization; disposable PostgreSQL and simulated provider only.
import { createHarness, ORIGIN } from '@fixture/app.ts'
import { createTestDb } from '@fixture/db.ts'
import { product } from '@fixture/product.ts'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

async function withTeam (exercise) {
  const db = await createTestDb()
  try {
    const h = createHarness(db, { COMPUTERS_PROVIDER: 'fake', COMPUTERS_DOMAIN: 'kybernos.test' })
    const p = product(h, db)
    const users = []
    for (const name of ['Ada', 'Bob', 'Cleo', 'Boss']) users.push(await h.signUp(name.toLowerCase() + '@example.test', name))
    const boss = users.pop()
    const [owner, bob, cleo] = users
    await h.becomeOwner(boss)
    const id = await p.workspace(owner, 'SSH trial')
    const ws = `/v1/workspaces/${id}`
    for (const member of [bob, cleo]) assert.equal((await p.addMember(id, owner, member)).status, 200)
    const call = async (user, method, path, status, json) => {
      const r = await h.call(method, path, { cookie: user.cookie, json })
      assert.equal(r.status, status, path)
      return r
    }
    await p.setting('computers_enabled', 1)
    const billing = '/v1/admin/billing/'
    await call(boss, 'PUT', billing + 'plans/sshtrial/draft', 200, {
      kind: 'team', name: 'SSH trial', definition: { features: ['team.members', 'computers'], min_seats: 2, max_seats: 5,
        bands: [{ name: 'all', up_to: 5, access_tier: 1, allowances: [{ window_seconds: 86400, member_usd: '1.00', pool_per_seat_usd: '1.00' }] }] },
      prices: [{ currency: 'USD', component: 'band:0', amount: '10.00' }]
    })
    await call(boss, 'POST', billing + 'plans/sshtrial/publish', 200)
    await call(boss, 'PUT', `${billing}workspaces/${id}/subscription`, 200, { plan: 'sshtrial', component: 'seats', quantity: 3, replace: true })
    await call(owner, 'PUT', `${ws}/computers/policy`, 200, { enabled: true })
    const result = await call(owner, 'POST', `${ws}/computers`, 201, { name: 'Shared', access: 'all' })
    const { computer } = await result.json()
    const { fake, service } = h.built.computers
    assert.equal(await service.reconcileOne(computer.id), 'created')
    assert.equal(fake.machines.size, 1)
    const machine = [...fake.machines.values()][0].spec.secrets.KYBERNOS_COMPUTER_TOKEN
    await exercise({ h, db, users, owner, bob, id, ws, call, computer, machine, service })
  } finally { await db.drop() }
}

test('one workspace removal cuts the corresponding live SSH session and refuses re-entry', () =>
  withTeam(async ({ h, db, users, owner, bob, id, ws, call, computer, machine }) => {
    const people = users.map(u => u.id)
    const decisions = new Map()
    let checks = 0
    const activation = []
    const activity = []
    const storedCount = async () => (await db.pool.query('select sessions from product.computers where id=$1', [computer.id])).rows[0].sessions
    const api = createServer(async (req, res) => {
      try {
        if (req.method !== 'POST' || req.headers.authorization !== `Bearer ${machine}`) throw Error()
        let body = ''
        for await (const chunk of req) { body += chunk; if (body.length > 256) throw Error() }
        if (req.url === '/v1/computer/ready') {
          if (body !== '{}' || decisions.size !== 3) throw Error()
          // Simulate the short delay before commit. The retry must use the real API response.
          if (!activation.length) {
            activation.push(401)
            return res.writeHead(401).end()
          }
          const r = await h.call('POST', req.url, { bearer: machine, body })
          activation.push(r.status)
          return res.writeHead(r.status, { 'content-type': r.headers.get('content-type') }).end(await r.text())
        }
        if (req.url === '/v1/computer/heartbeat') {
          if (!/^\{"sessions":[0-3]\}$/.test(body) || activation.at(-1) !== 200) throw Error()
          const r = await h.call('POST', req.url, { bearer: machine, body })
          if (r.status === 200) activity.push(JSON.parse(body).sessions)
          return res.writeHead(r.status, { 'content-type': r.headers.get('content-type') }).end(await r.text())
        }
        if (req.url !== '/v1/computer/people/check') throw Error()
        const { person } = JSON.parse(body)
        if (!people.includes(person)) throw Error()
        const r = await h.call('POST', req.url, { bearer: machine, body })
        const response = await r.text()
        checks++
        decisions.set(person, JSON.parse(response).allowed)
        res.writeHead(r.status, { 'content-type': 'application/json' }).end(response)
      } catch { res.writeHead(500).end('{}') }
    })
    api.listen(0, '127.0.0.1')
    await once(api, 'listening')
    const child = spawn('python3', ['-B', join(import.meta.dirname, 'authority_trial.py')], {
      env: { HOME: process.env.HOME, PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'ignore'], timeout: 30000
    })
    const done = once(child, 'close')
    try {
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
      child.stdin.write(JSON.stringify({ computer: computer.id, workspace: id, machine, people, port: api.address().port }) + '\n')
      const first = await lines.next()
      assert.deepEqual(activation, [401, 200])
      assert.equal(first.value, 'connected', `SSH startup after ${checks} checks`)
      assert.equal(activity.at(-1), 3)
      assert.equal(await storedCount(), 3)
      assert.deepEqual(people.map(person => decisions.get(person)), [true, true, true])
      const start = performance.now()
      await call(owner, 'DELETE', `${ws}/members/${bob.id}`, 204)
      child.stdin.end('removed\n')
      assert.equal((await lines.next()).value, 'verified', `SSH withdrawal after ${checks} checks`)
      assert.equal((await done)[0], 0)
      assert.equal(activity.at(-1), 2)
      assert.equal(await storedCount(), 2)
      assert.deepEqual(people.map(person => decisions.get(person)), [true, false, true])
      console.info('SSH withdrawal and reconnect refusal in ms:', Math.ceil(performance.now() - start), 'total checks:', checks)
    } finally {
      if (child.exitCode === null && !child.signalCode) child.kill()
      await done
      api.closeAllConnections()
      await new Promise(resolve => api.close(resolve))
    }
  }), 50000)

test('one click wakes a team computer without following a changed browser identity', () =>
  withTeam(async ({ h, db, owner, bob, id, ws, computer, machine, service }) => {
    // Only the placement marker is synthetic. The API, idle sweep, controller, tickets and cookies are real test-harness paths.
    const base = `${ws}/computers/${computer.id}`
    for (const mode of ['card', 'list', 'switch']) {
      const user = mode === 'list' ? bob : owner
      await db.pool.query(`update product.computers set team_placement=repeat('a',64), mode='sleep',
        ready_at=now(), last_active_at=now()-interval '2 hours' where id=$1 and provider='fake'`, [computer.id])
      assert.equal(await service.sweepIdle(), 1)
      assert.equal(await service.reconcileOne(computer.id), 'suspended')
      const child = spawn('python3', ['-B', join(import.meta.dirname, 'wake_trial.py')], {
        env: { HOME: process.env.HOME, PATH: process.env.PATH, TRIAL_SHOTS: process.env.TRIAL_SHOTS || '' },
        stdio: ['pipe', 'pipe', 'ignore'], timeout: 26000
      })
      const done = once(child, 'close')
      const send = obj => child.stdin.write(JSON.stringify(obj) + '\n')
      const statuses = []
      let verified = false, redeemed = false, resumed = false
      try {
        send({ mode, origin: ORIGIN, workspace: id, computer: computer.id, cookie: user.cookie, other: bob.cookie })
        for await (const line of createInterface({ input: child.stdout })) {
          if (/^error [\w ]+$/.test(line)) throw Error(`${mode}: ${line} HTTP ${statuses.join(',')}`)
          if (line === 'verified') { verified = true; continue }
          const { method, path, cookie, origin, body, expected } = JSON.parse(line)
          if (method === 'resume') {
            assert.deepEqual(statuses, [409])
            assert.equal(await service.reconcileOne(computer.id), 'resumed')
            resumed = true
            send(true)
            continue
          }
          if (method === 'gate') {
            assert.ok(mode !== 'switch' && !redeemed && resumed)
            const redeem = () => h.call('POST', '/v1/computer/tickets/redeem', { bearer: machine, json: { ticket: body } })
            const result = await redeem()
            assert.equal(result.status, 200)
            assert.equal((await result.json()).person, user.id)
            assert.equal((await redeem()).status, 410)
            redeemed = true
            send(true)
            continue
          }
          const headers = { origin: origin || '' }
          if (method === 'POST') {
            assert.equal(path, `${base}/ticket`)
            assert.equal(origin, ORIGIN)
            assert.equal(expected, user.id)
            headers['x-kybernos-open-as'] = expected
          } else assert.equal(method, 'GET')
          const r = await h.call(method, path, { cookie, body, headers })
          if (method === 'POST') {
            statuses.push(r.status)
            if (r.status === 409) assert.equal((await r.clone().json()).error, 'computer_not_ready')
            if (r.status === 403) assert.equal((await r.clone().json()).error, 'not_allowed_to_open')
          }
          send({ status: r.status, headers: Object.fromEntries([...r.headers].filter(([key]) => ['content-type', 'content-security-policy'].includes(key))),
            body: Buffer.from(await r.arrayBuffer()).toString('base64') })
        }
        assert.equal((await done)[0], 0, mode)
        assert.ok(verified && resumed)
        assert.equal(redeemed, mode !== 'switch')
        assert.deepEqual(statuses, [409, mode === 'switch' ? 403 : 200])
        console.info('Chrome wake', mode, statuses.join(' → '), 'redeemed:', redeemed)
      } finally {
        if (child.exitCode === null && !child.signalCode) child.kill()
        await done
      }
    }
  }), 90000)

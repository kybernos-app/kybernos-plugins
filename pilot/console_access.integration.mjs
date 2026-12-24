// Three members open one running computer from the real console. Disposable PostgreSQL and simulated provider; the operator's transport is separate.
import { createHarness, ORIGIN } from '@fixture/app.ts'
import { createTestDb } from '@fixture/db.ts'
import { product } from '@fixture/product.ts'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

// Same fixture as authority.integration.mjs, which cannot be imported without running its tests.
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
    const id = await p.workspace(owner, 'Console trial')
    const ws = `/v1/workspaces/${id}`
    for (const member of [bob, cleo]) assert.equal((await p.addMember(id, owner, member)).status, 200)
    const call = async (user, method, path, status, json) => {
      const r = await h.call(method, path, { cookie: user.cookie, json })
      assert.equal(r.status, status, path)
      return r
    }
    await p.setting('computers_enabled', 1)
    const billing = '/v1/admin/billing/'
    await call(boss, 'PUT', billing + 'plans/consoletrial/draft', 200, {
      kind: 'team', name: 'Console trial', definition: { features: ['team.members', 'computers'], min_seats: 2, max_seats: 5,
        bands: [{ name: 'all', up_to: 5, access_tier: 1, allowances: [{ window_seconds: 86400, member_usd: '1.00', pool_per_seat_usd: '1.00' }] }] },
      prices: [{ currency: 'USD', component: 'band:0', amount: '10.00' }]
    })
    await call(boss, 'POST', billing + 'plans/consoletrial/publish', 200)
    await call(boss, 'PUT', `${billing}workspaces/${id}/subscription`, 200, { plan: 'consoletrial', component: 'seats', quantity: 3, replace: true })
    await call(owner, 'PUT', `${ws}/computers/policy`, 200, { enabled: true })
    const result = await call(owner, 'POST', `${ws}/computers`, 201, { name: 'Shared', access: 'all' })
    const { computer } = await result.json()
    const { fake, service } = h.built.computers
    assert.equal(await service.reconcileOne(computer.id), 'created')
    assert.equal(fake.machines.size, 1)
    const machine = [...fake.machines.values()][0].spec.secrets.KYBERNOS_COMPUTER_TOKEN
    await exercise({ h, db, users, id, ws, computer, machine })
  } finally { await db.drop() }
}

test('three members open the same running computer from the console', () =>
  withTeam(async ({ h, db, users, id, ws, computer, machine }) => {
    assert.equal((await h.call('POST', '/v1/computer/ready', { bearer: machine, json: {} })).status, 200)
    // Synthetic placement marker: a pinned team computer gets a ticket only while it is running.
    await db.pool.query("update product.computers set team_placement=repeat('a',64) where id=$1 and provider='fake'", [computer.id])
    const child = spawn('python3', ['-B', join(import.meta.dirname, 'console_access.py')], {
      env: { HOME: process.env.HOME, PATH: process.env.PATH, PILOT_OPERATOR_DRIVER: process.env.PILOT_OPERATOR_DRIVER, TRIAL_SHOTS: process.env.TRIAL_SHOTS || '' }, stdio: ['pipe', 'pipe', 'ignore'], timeout: 220000
    })
    const done = once(child, 'close')
    const send = obj => child.stdin.write(JSON.stringify(obj) + '\n')
    const opened = [], redeemed = []
    let verified = false
    try {
      send({ origin: ORIGIN, workspace: id, computer: computer.id, cookies: users.map(u => u.cookie) })
      for await (const line of createInterface({ input: child.stdout })) {
        if (/^error [\w ]+$/.test(line)) throw Error(`${line}, opened: ${opened}, redeemed: ${redeemed}`)
        if (line === 'verified') { verified = true; continue }
        const { index, method, path, cookie, origin, body, expected } = JSON.parse(line)
        const user = users[index - 1]
        if (method === 'gate') {
          const redeem = () => h.call('POST', '/v1/computer/tickets/redeem', { bearer: machine, json: { ticket: body } })
          const result = await redeem()
          assert.equal(result.status, 200)
          assert.equal((await result.json()).person, user.id)
          assert.equal((await redeem()).status, 410)
          redeemed.push(index)
          send(true)
          continue
        }
        const headers = { origin: origin || '' }
        if (method === 'POST') {
          assert.equal(path, `${ws}/computers/${computer.id}/ticket`)
          assert.equal(origin, ORIGIN)
          assert.equal(expected, user.id)
          headers['x-kybernos-open-as'] = expected
        } else assert.equal(method, 'GET')
        const r = await h.call(method, path, { cookie, body, headers })
        if (method === 'POST') {
          assert.equal(r.status, 200)
          opened.push(index)
        }
        send({ status: r.status, headers: Object.fromEntries([...r.headers].filter(([key]) => ['content-type', 'content-security-policy'].includes(key))),
          body: Buffer.from(await r.arrayBuffer()).toString('base64') })
      }
      assert.equal((await done)[0], 0)
      assert.ok(verified)
      assert.deepEqual(opened, [1, 2, 3])
      assert.deepEqual(redeemed, [1, 2, 3])
      console.info('Console access: three members redeemed, replays refused, transport verified')
    } finally {
      if (child.exitCode === null && !child.signalCode) child.kill()
      await done
    }
  }), 240000)

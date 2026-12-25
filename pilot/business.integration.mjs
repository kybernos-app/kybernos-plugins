// Real API and embedded PostgreSQL. In-memory payment, machine and mail providers.
import { checkAbandoned, completeCheckout } from './business_checkout.mjs'
import { createHarness, ORIGIN } from '@fixture/app.ts'
import { createTestDb } from '@fixture/db.ts'
import { product } from '@fixture/product.ts'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

// Chrome requests travel over private pipes to the test API. No listener or real mailbox.
async function ownerConsole (h, owner, workspace, { emails = [], removal, create, consent = false, computer = false, checkout = false }) {
  const child = spawn('python3', ['-B', join(import.meta.dirname, 'business_owner.py')], {
    env: { HOME: process.env.HOME, PATH: process.env.PATH, TMPDIR: tmpdir(), TRIAL_SHOTS: process.env.TRIAL_SHOTS || '' },
    // Checkout alone waits for the console's two real timers, up to 12s.
    stdio: ['pipe', 'pipe', 'ignore'], timeout: checkout ? 42000 : 30000
  })
  const done = once(child, 'close')
  const sent = []
  let cancelled = false
  let deleted = false
  let created
  let enabled = false
  let paymentUrl, deliver, sessionId
  const initialMails = h.mailer.sent.length
  let visits = 0, paid = false
  const attempts = computer === 'cancel'
    ? [['onboarding-team', 401, 'reauth_required']]
    : computer ? [['www', 400, 'invalid_team_hostname'], ['held-team', 409, 'team_hostname_taken'], ['onboarding-team', 201]] : []
  const send = data => child.stdin.write(JSON.stringify(data) + '\n')
  try {
    send({ origin: ORIGIN, cookie: owner.cookie, workspace, emails, remove: Boolean(removal), create, consent, computer, checkout,
      late: process.env.TRIAL_PAYMENT !== 'automatic' })
    for await (const line of createInterface({ input: child.stdout })) {
      if (/^error \w+ [0-9 ]+$/.test(line)) throw Error('Owner ' + line)
      if (line === 'cancelled') {
        assert.ok(removal && !cancelled && !deleted)
        await removal.verifyCancellation()
        cancelled = true
        send('verified')
        continue
      }
      const { method, path, cookie, origin, body } = JSON.parse(line)
      if (method === 'confirm-payment') {
        assert.ok(checkout && visits === 2 && deliver && !paid)
        assert.equal(h.mailer.sent.length, initialMails)
        await deliver()
        paid = true
        send('confirmed')
        continue
      }
      if (method === 'provider') {
        assert.ok(checkout && paymentUrl && visits < 2 && path === paymentUrl)
        const session = h.stripe.sessions.get(sessionId)
        paymentUrl = undefined
        if (++visits === 1) {
          await checkAbandoned(h, owner, workspace)
          send(session.cancel_url)
        } else {
          deliver = await completeCheckout(h, owner, workspace)
          send(session.success_url)
        }
        continue
      }
      if (method === 'PUT') {
        assert.ok(consent && !enabled)
        assert.equal(path, `/v1/workspaces/${workspace}/computers/policy`)
        assert.equal(origin, ORIGIN)
        assert.equal(JSON.parse(body).enabled, true)
        assert.equal(JSON.parse(body).who_creates, 'admins')
        enabled = true
      } else if (method === 'POST' && checkout) {
        assert.ok(!paymentUrl && visits < 2)
        assert.equal(origin, ORIGIN)
        assert.equal(path, `/v1/workspaces/${workspace}/billing/checkout`)
        assert.deepEqual(JSON.parse(body), {
          plan: 'trialteam', quantity: 3, currency: 'USD', interval: 'month',
          success_url: `${ORIGIN}/account?paid=1#plan&ws=${workspace}`,
          cancel_url: `${ORIGIN}/account?paid=0#plan&ws=${workspace}`
        })
      } else if (method === 'POST' && computer) {
        assert.equal(created, undefined)
        assert.equal(origin, ORIGIN)
        assert.equal(path, `/v1/workspaces/${workspace}/computers`)
        const spec = JSON.parse(body)
        assert.equal(spec.name, 'Business')
        assert.equal(spec.access, 'all')
        assert.ok(attempts.length, 'Unexpected computer retry')
        assert.equal(spec.team_hostname, attempts[0][0])
        assert.equal(spec.mode, 'sleep')
      } else if (method === 'POST' && create) {
        assert.equal(created, undefined)
        assert.equal(origin, ORIGIN)
        assert.equal(path, '/v1/workspaces')
        assert.deepEqual(JSON.parse(body), { name: create })
      } else if (method === 'POST') {
        assert.ok(!removal && !consent)
        assert.equal(path, `/v1/workspaces/${workspace}/invitations`)
        assert.equal(origin, ORIGIN)
        const { email, role } = JSON.parse(body)
        assert.equal(role, 'member')
        assert.equal(email, emails[sent.length])
        sent.push(email)
      } else if (method === 'DELETE') {
        assert.ok(removal && cancelled && !deleted)
        assert.equal(path, `/v1/workspaces/${workspace}/members/${removal.id}`)
        assert.equal(origin, ORIGIN)
        deleted = true
      } else assert.equal(method, 'GET')
      assert.ok(/^\/(?:account(?:\?|$)|v1\/|api\/auth\/|favicon|\.well-known\/kybernos-server\.json$|art\/)/.test(path), 'Unexpected route ' + path.split('?')[0].replace(/[^a-z/.-]/gi, '_').slice(0, 40))
      const r = await h.call(method, path, { cookie, body, headers: { origin: origin || '' } })
      if (method === 'POST' && checkout) {
        assert.equal(r.status, 200)
        const session = await r.clone().json()
        assert.ok(session.url === `https://checkout.stripe.test/pay/${session.session_id}` && h.stripe.sessions.has(session.session_id))
        assert.equal(h.stripe.sessions.size, visits + 1)
        assert.ok(session.session_id !== sessionId && h.stripe.openSessions.has(session.session_id))
        paymentUrl = session.url
        sessionId = session.session_id
      } else if (method === 'POST' && computer) {
        const [, status, error] = attempts.shift()
        assert.equal(r.status, status)
        if (error) {
          assert.equal((await r.clone().json()).error, error)
          const current = await h.call('GET', path, { cookie })
          assert.equal(current.status, 200)
          assert.deepEqual((await current.json()).computers, [])
          assert.equal(h.built.computers.fake.machines.size, 0)
        }
      } else if (method === 'POST') assert.equal(r.status, 201)
      if (method === 'PUT') assert.equal(r.status, 200)
      if (method === 'POST' && r.status === 201 && (create || computer)) {
        const result = await r.clone().json()
        created = computer ? result.computer.id : result.id
        assert.ok(created && created !== workspace)
      }
      if (method === 'DELETE') {
        assert.equal(r.status, 204)
        removal.started = performance.now()
      }
      const headers = Object.fromEntries([...r.headers].filter(([key]) => ['content-type', 'content-security-policy'].includes(key)))
      send({ status: r.status, headers, body: Buffer.from(await r.arrayBuffer()).toString('base64') })
    }
    const [exit, signal] = await done
    assert.equal(exit, 0, `Owner console exit ${exit}, signal ${signal}, provider visits ${visits}, confirmed ${paid}`)
    assert.equal(deleted, Boolean(removal))
    assert.equal(enabled, consent)
    assert.equal(paid, checkout)
    assert.deepEqual(sent, removal ? [] : emails)
    assert.equal(attempts.length, 0)
    if (create || computer === 'create') assert.ok(created)
    return created
  } finally {
    child.stdin.end()
    if (child.exitCode === null && !child.signalCode) child.kill()
    await done
  }
}

test('paired devices join and open distinct Kaby histories on one Business computer', async () => {
  const db = await createTestDb()
  try {
    const h = createHarness(db, { COMPUTERS_PROVIDER: 'fake', COMPUTERS_DOMAIN: 'kybernos.test' }, { stripe: true })
    const p = product(h, db)
    const users = []
    for (const name of ['Ada', 'Bob', 'Cleo']) users.push(await h.signUp(name.toLowerCase() + '@example.test', name))
    const [owner, bob] = users
    const boss = await h.signUp('boss@example.test', 'Boss')
    await h.becomeOwner(boss)
    const personal = await p.personalOf(owner)
    const workspace = await ownerConsole(h, owner, personal, { create: 'Business trial' })
    const ws = '/v1/workspaces/' + workspace
    const call = async (user, method, path, status, json) => {
      const r = await h.call(method, path, { cookie: user.cookie, json })
      assert.equal(r.status, status, path)
      return r
    }
    const spaces = (await (await call(owner, 'GET', '/v1/workspaces', 200)).json()).workspaces
    assert.equal(spaces.length, 2)
    assert.ok(spaces.some(w => w.personal && w.id === personal))
    assert.ok(spaces.some(w => !w.personal && w.id === workspace && w.name === 'Business trial' && w.role === 'owner'))
    const invites = ws + '/invitations'
    const invite = { email: bob.email, role: 'member' }
    const checkDenied = async (auth, reason) => {
      const before = h.mailer.sent.length
      const refused = await h.call('POST', invites, { ...auth, json: invite })
      assert.equal(refused.status, 403)
      assert.equal((await refused.json()).error, reason)
      assert.equal((await (await call(owner, 'GET', invites, 200)).json()).invitations.length, 0)
      assert.equal(h.mailer.sent.length, before)
    }
    await checkDenied({ cookie: owner.cookie }, 'mfa_required')
    await h.teamFactor(owner)
    await p.setting('computers_enabled', 1)
    const billing = '/v1/admin/billing/'
    await call(boss, 'PUT', billing + 'plans/trialteam/draft', 200, {
      kind: 'team', name: 'Business', visible: true, definition: { features: ['team.members', 'computers', 'computers.always_on'], min_seats: 2, max_seats: 5,
        bands: [{ name: 'all', up_to: 5, access_tier: 1, allowances: [{ window_seconds: 86400, member_usd: '1.00', pool_per_seat_usd: '1.00' }] }] },
      prices: [{ currency: 'USD', component: 'band:0', amount: '10.00' }]
    })
    await call(boss, 'POST', billing + 'plans/trialteam/publish', 200)
    await ownerConsole(h, owner, workspace, { checkout: true })
    await ownerConsole(h, owner, workspace, { consent: true })
    // Disposable database only. Restore the original authentication time, never submit credentials.
    const aged = await db.pool.query(`with prior as (select id, strong_auth_at from auth.session where user_id = $1)
      update auth.session s set strong_auth_at = now() - interval '2 hours' from prior where s.id = prior.id
      returning s.id, prior.strong_auth_at`, [owner.id])
    assert.ok(aged.rowCount > 0)
    const mailCount = h.mailer.sent.length
    try {
      await ownerConsole(h, owner, workspace, { computer: 'cancel' })
      assert.equal(h.mailer.sent.length, mailCount)
      assert.equal((await db.pool.query('select 1 from product.computer_names where workspace_id = $1', [workspace])).rowCount, 0)
    } finally {
      for (const row of aged.rows) await db.pool.query('update auth.session set strong_auth_at = $1 where id = $2', [row.strong_auth_at, row.id])
    }
    await db.pool.query("insert into product.computer_names(name, held_until) values ('held-team', now() + interval '30 days')")
    const computer = await ownerConsole(h, owner, workspace, { computer: 'create' })
    assert.deepEqual((await db.pool.query('select name, computer_id from product.computer_names where workspace_id = $1', [workspace])).rows,
      [{ name: 'onboarding-team', computer_id: computer }])
    assert.equal((await db.pool.query("select 1 from product.computer_names where name = 'held-team' and held_until > now() and computer_id is null")).rowCount, 1)
    const { service, fake } = h.built.computers
    assert.equal(await service.reconcileOne(computer), 'created')
    assert.equal(fake.machines.size, 1)
    const machine = [...fake.machines.values()][0].spec.secrets.KYBERNOS_COMPUTER_TOKEN
    assert.ok(machine)
    const device = (await h.pairDevice(owner)).token
    await checkDenied({ bearer: device }, 'managed_on_web')
    const before = h.mailer.sent.length
    const emails = users.slice(1).map(u => u.email)
    await ownerConsole(h, owner, workspace, { emails })
    const excess = await call(owner, 'POST', invites, 409, { email: 'extra@example.test', role: 'member' })
    assert.equal((await excess.json()).error, 'seat_limit')
    assert.equal((await (await call(owner, 'GET', invites, 200)).json()).invitations.length, 2)
    assert.equal(h.mailer.sent.length, before + 2)
    const members = []
    for (const user of users) {
      let invitation, link
      if (user !== owner) {
        const match = /https?:\/\/[^\s<>]+\/invitations\/accept\?token=([\w-]+)/.exec(h.mailer.lastTo(user.email).text)
        assert.ok(match, 'Expected an invitation URL in the in-memory mailbox')
        ;[link, invitation] = match
      }
      members.push({ id: user.id, email: user.email, token: user === owner ? device : (await h.pairDevice(user)).token, invitation, link })
    }
    const paths = new Set(['/v1/invitations/accept', '/v1/invitations/preview', '/v1/workspaces', ws + '/plan', ws + '/computers',
      `${ws}/computers/${computer}/ticket`, '/v1/computer/tickets/redeem', '/v1/computer/people/check'])
    const redeemed = []
    const api = createServer(async (req, res) => {
      try {
        if (!paths.has(req.url) || !['GET', 'POST'].includes(req.method)) return res.writeHead(404).end('{}')
        let body = ''
        for await (const chunk of req) { body += chunk; if (body.length > 4096) throw Error() }
        const bearer = /^Bearer ([^ ]+)$/.exec(req.headers.authorization || '')?.[1]
        const r = await h.call(req.method, req.url, { bearer, body: body || undefined })
        const text = await r.text()
        if (req.url.endsWith('/redeem') && r.ok) redeemed.push(JSON.parse(text).person)
        res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(text)
      } catch { res.writeHead(500).end('{}') }
    })
    api.listen(0, '127.0.0.1')
    await once(api, 'listening')
    const child = spawn('python3', ['-B', join(import.meta.dirname, 'business_browser.py'), join(process.env.HOME, '.dsh/kybernos/moteur/0.4.0-alpha.1')], {
      env: { HOME: process.env.HOME, PATH: process.env.PATH, TMPDIR: tmpdir(),
        TRIAL_REACT: process.env.TRIAL_REACT || join(import.meta.dirname, '../../../../kybernos-website/node_modules'),
        TRIAL_SHOTS: process.env.TRIAL_SHOTS || '' }, stdio: ['pipe', 'pipe', 'ignore'], timeout: 115000
    })
    const done = once(child, 'close')
    try {
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
      child.stdin.write(JSON.stringify({ controller: api.address().port, workspace, computer, machine, members }) + '\n')
      const step = async label => {
        const { value } = await lines.next()
        if (value !== label) throw Error('Failed at ' + label + (/^error [\w :.-]+$/.test(value || '') ? ': ' + value : ''))
      }
      await step('opened')
      assert.equal((await (await call(owner, 'GET', invites, 200)).json()).invitations.length, 0)
      assert.deepEqual(redeemed.sort(), users.map(u => u.id).sort())
      const removal = {
        id: bob.id,
        async verifyCancellation () {
          child.stdin.write('cancelled\n')
          await step('still-active')
        }
      }
      await ownerConsole(h, owner, workspace, { emails, removal })
      child.stdin.end('removed\n')
      await step('disconnected')
      const elapsed = Math.ceil(performance.now() - removal.started)
      console.info('Business disconnect observed within ms:', elapsed)
      assert.ok(elapsed <= 50000)
      await step('revoked')
      assert.equal((await done)[0], 0)
      assert.equal(fake.machines.size, 1)
    } finally {
      if (child.exitCode === null && !child.signalCode) child.kill()
      await done
      api.closeAllConnections()
      await new Promise(resolve => api.close(resolve))
    }
  } finally { await db.drop() }
})

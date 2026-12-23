// Offline only. Exercise the batch route and the server's own provisioning and
// device issuance. No SQL inserts, operator session or external fleet client.
import { platform } from './cloud-fixture.mjs'

export async function fleetTrial(h, db) {
  const { fake, service } = h.built.computers
  let stage = 'isolation'
  const check = value => { if (!value) throw new Error('Contract mismatch') }
  const rows = async sql => (await db.pool.query(sql)).rows
  const call = async (principal, method, path, json, status = 200) => {
    const auth = principal.bearer ? { bearer: principal.bearer } : { cookie: principal.cookie }
    const response = await h.call(method, path, { ...auth, ...(json === undefined ? {} : { json }) })
    if (response.status !== status) {
      process.stderr.write(`Unexpected ${method} status ${response.status} (expected ${status})\n`)
      check(false)
    }
    if (response.status !== 204) return response.json()
  }
  try {
    const url = new URL(db.url)
    check(process.env.NODE_ENV === 'test' && process.env.MAIL_TRANSPORT === 'none' &&
      ['127.0.0.1','localhost','[::1]'].includes(url.hostname) && /^\/kyb_auth_fixture_[a-f0-9]{12}$/.test(url.pathname))
    check(fake?.machines.size === 0 && h.engine.respond && h.direct.respond)
    stage = 'isolated verification mail'
    check(h.mailer?.enabled === true && Array.isArray(h.mailer.sent) &&
      h.mailer.sent.length === 0 && typeof h.mailer.codeFor === 'function')
    // signUp uses the public password, verification and login routes. Require
    // evidence of delivery for each distinct recipient, not just a valid cookie.
    const verifiedSignup = async (label, name) => {
      const email = `${label}@fleet.example.test`
      const before = h.mailer.sent.length
      const user = await h.signUp(email, name)
      check(user.email === email && h.mailer.sent.slice(before).some(m => m.to === email) &&
        h.mailer.codeFor(email) !== undefined)
      return user
    }
    const admin = await h.signUp('admin@fleet.example.test', 'Platform')
    await h.becomeOwner(admin)
    const owner = await verifiedSignup('owner', 'Team owner')
    const member = await verifiedSignup('member', 'Team member')
    check(owner.id !== member.id && owner.id !== admin.id && member.id !== admin.id)
    stage = 'fresh MFA sessions'
    const users = [owner, member]
    await h.teamFactor(...users)
    for (const user of users) {
      user.cookie = await h.signInWithCode(user)
      const me = await call(user, 'GET', '/v1/me')
      check(me.mfa && me.id === user.id && !(await call(user, 'GET', '/v1/admin/whoami')).owner)
    }
    const { id } = await call(owner, 'POST', '/v1/workspaces', { name: 'Kybernos Business Beta' }, 201)
    const ws = `/v1/workspaces/${id}`
    const base = ws + '/computers'
    stage = 'disposable entitlements'
    // Synthetic prices only in this freshly migrated, embedded test database.
    const plan = 'fleettrial'
    const billing = (method, path, json) => call(admin, method, '/v1/admin/billing/' + path, json)
    await billing('PUT', `plans/${plan}/draft`, { kind: 'team', name: plan,
      definition: { features: ['computers'], min_seats: 2, max_seats: 2,
        bands: [{ name: 'pair', up_to: 2, access_tier: 1,
          allowances: [{ window_seconds: 86400, member_usd: '1.00', pool_per_seat_usd: '1.00' }] }] },
      prices: [{ currency: 'USD', component: 'band:0', amount: '1.00' }] })
    await billing('POST', `plans/${plan}/publish`)
    await billing('PUT', `workspaces/${id}/subscription`, { plan, component: 'seats', quantity: 2, replace: true })
    await billing('PUT', 'settings/computers_enabled', { value: 1 })
    stage = 'membership'
    await call(owner, 'POST', ws + '/members', { user_id: member.id, role: 'member' })
    const { members } = await call(owner, 'GET', ws + '/members')
    check(members.length === 2 && members.some(m => m.user_id === owner.id && m.role === 'owner') &&
      members.some(m => m.user_id === member.id && m.role === 'member'))
    const { model } = await platform(h, admin, id)
    await call(owner, 'PUT', base + '/policy', { enabled: true })
    stage = 'preview only'
    const request = { members: users.map(u => u.id), mode: 'sleep', idle_suspend_seconds: 120 }
    const batch = (who, body, status) => call(who, 'POST', base + '/for-members', body, status)
    await batch(member, request, 403)
    const quote = await batch(owner, request)
    check(!quote.made && quote.count === 2 && quote.computers.length === 2 &&
      quote.computers.every((c, i) => c.id === null && c.user_id === users[i].id) &&
      quote.total_usd === quote.each_usd * 2 && fake.machines.size === 0 &&
      !(await rows('select id from product.computers')).length)
    stage = 'simulated batch'
    const result = await batch(owner, { ...request, confirm: true })
    check(result.made && result.count === 2 && result.total_usd === quote.total_usd)
    await service.reconcileDue()
    const machines = await rows('select id, owner_user_id, device_token_id, provider_ref, access from product.computers')
    check(machines.length === 2 && fake.machines.size === 2)
    const boxes = users.map(user => {
      const box = machines.find(c => c.owner_user_id === user.id)
      check(box?.access === 'me' && box.device_token_id && result.computers.some(c => c.id === box.id && c.user_id === user.id))
      const bearer = fake.machines.get(box.provider_ref)?.spec.secrets?.KYBERNOS_COMPUTER_TOKEN
      check(typeof bearer === 'string' && bearer.length > 0)
      return { ...box, bearer }
    })
    check(boxes[0].bearer !== boxes[1].bearer && boxes[0].device_token_id !== boxes[1].device_token_id)
    stage = 'private access'
    for (const [i, box] of boxes.entries()) {
      const path = `${base}/${box.id}/ticket`
      const ticket = await call(users[i], 'POST', path)
      check(ticket.computer_id === box.id && ticket.expires_in > 0)
      await call(users[1-i], 'POST', path, undefined, i === 0 ? 404 : 403)
      const { workspaces } = await call(box, 'GET', '/v1/workspaces')
      check(workspaces.length === 1 && workspaces[0].id === id)
      const { data } = await call(box, 'GET', '/v1/models')
      check(data.some(m => m.id === model.name && m.available && m.source === 'platform'))
    }
    stage = 'overlapping requests'
    // Neither reply is released until BOTH requests have reached the engine.
    const pending = new Set()
    const gate = Promise.withResolvers()
    const timer = setTimeout(() => gate.resolve(false), 5000)
    h.engine.respond(async call => {
      const marker = call.params.messages.at(-1).content
      check(['alpha', 'beta'].includes(marker) && !pending.has(marker))
      pending.add(marker)
      if (pending.size === 2) gate.resolve(true)
      check(await gate.promise)
      const prompt = marker === 'alpha' ? 100 : 200
      return Response.json({ id: 'fixture-' + marker, object: 'chat.completion', model: call.model, created: 1,
        choices: [{ index: 0, message: { role: 'assistant', content: marker }, finish_reason: 'stop' }],
        usage: { prompt_tokens: prompt, completion_tokens: 10, total_tokens: prompt + 10 } })
    })
    const chat = (box, content, status) => call(box, 'POST', '/v1/chat/completions', {
      model: model.name, messages: [{ role: 'user', content }], stream: false, max_tokens: 64,
    }, status)
    try {
      const replies = await Promise.all([chat(boxes[0], 'alpha'), chat(boxes[1], 'beta')])
      check(replies[0].choices[0].message.content === 'alpha' && replies[1].choices[0].message.content === 'beta')
    } finally { clearTimeout(timer); gate.resolve(false) }
    stage = 'metering'
    const ledger = await rows('select workspace_id, user_id, computer_id, device_token_id, cost_nano, source from llm.usage_ledger')
    check(ledger.length === 2 && boxes.every((box, i) => ledger.some(r => r.workspace_id === id &&
      r.user_id === users[i].id && r.computer_id === box.id && r.device_token_id === box.device_token_id &&
      r.source === 'platform' && BigInt(r.cost_nano) === [120000n, 220000n][i])))
    check(!(await rows('select 1 from llm.call_reservations')).length)
    stage = 'selective revocation'
    const removed = await h.call('DELETE', `${ws}/members/${member.id}`, { cookie: owner.cookie })
    check(removed.ok)
    await chat(boxes[1], 'beta', 401)
    check((await call(boxes[0], 'GET', '/v1/workspaces')).workspaces[0].id === id)
    check(h.engine.calls.length === 2 && h.direct.calls.length === 0)
    stage = 'teardown'
    for (const box of boxes) await call(owner, 'DELETE', `${base}/${box.id}`)
    await service.reconcileDue()
    check(fake.machines.size === 0 && !(await rows('select id from product.computers')).length &&
      !(await rows('select id from kybernos.device_tokens where revoked_at is null')).length)
  } catch {
    process.stderr.write(`Fleet contract stopped at ${stage}\n`)
    throw new Error('Fleet trial failed')
  }
}

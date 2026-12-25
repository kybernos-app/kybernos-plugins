// Disposable server integration only. The parent owns a private inherited Unix
// socket. The harness routes requests in-process and substitutes all providers.
import { randomBytes } from 'node:crypto'
import { Socket } from 'node:net'
import { createInterface } from 'node:readline'
import { platform, registerComputer, withFailover } from './cloud-fixture.mjs'

export async function deviceTrial(h, db) {
  const fd = Number(process.argv[4])
  if (!Number.isSafeInteger(fd) || fd < 3) throw new Error('Private test channel required')
  const peer = new Socket({ fd, readable: true, writable: true })
  const send = value => peer.write(JSON.stringify(value) + '\n')
  let step = 'setup'
  const check = value => { if (!value) throw new Error('device contract failed') }
  async function expect(name, method, path, options, status = 200) {
    step = name
    const res = await h.call(method, path, options)
    check(res.status === status)
    if (status !== 204) return res.json()
  }
  try {
    check(process.env.NODE_ENV === 'test' && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(db.url).hostname))
    const admin = await h.signUp('admin@device.example.test')
    await h.becomeOwner(admin)
    const user = await h.signUp('owner@device.example.test')
    await h.teamFactor(user)
    // A fresh password alone can count as recent. Age only this synthetic
    // account's stamp to exercise the reauthentication guard deterministically.
    await db.pool.query("update auth.session set strong_auth_at=now()-interval '2 days' where user_id=$1", [user.id])
    const label = 'Business trial ' + randomBytes(10).toString('hex')
    const pair = await expect('start', 'POST', '/v1/device/start', {
      json: { client: 'dsh', version: '0.3.0', device_label: label },
    })
    const approval = { device_id: pair.device_id, user_code: pair.user_code }
    const denied = await expect('weak-approval', 'POST', '/v1/device/approve',
      { cookie: user.cookie, json: approval }, 401)
    check(denied.error === 'reauth_required')
    step = 'mfa'
    const cookie = await h.signInWithCode(user)
    const { id: space } = await expect('team', 'POST', '/v1/workspaces',
      { cookie, json: { name: 'Business device trial' } }, 201)
    step = 'model'
    const { model, limit } = await platform(h, admin, space)
    const base = `/v1/workspaces/${space}/llm/`
    await expect('approval', 'POST', '/v1/device/approve', { cookie, json: approval })
    const claim = { json: { device_id: pair.device_id, device_secret: pair.device_secret } }
    const claimed = await expect('claim', 'POST', '/v1/device/poll', claim)
    check(claimed.status === 'claimed' && claimed.user.id === user.id)
    const bearer = claimed.token
    let revoked = false, verified = false, attempted = false
    try {
      const replay = await expect('replay', 'POST', '/v1/device/poll', claim)
      check(replay.status === 'expired' && !('token' in replay))
      step = 'session-pin'
      const { rows } = await db.pool.query('select id from kybernos.device_tokens where user_id=$1 and revoked_at is null and label=$2', [user.id, label])
      check(rows.length === 1 && rows[0].id !== pair.device_id)
      send({ account: user.id, space, device: rows[0].id, bearer, model: model.name, id: model.id })
      const allowed = new Set(['/v1/me', '/v1/sessions', '/v1/workspaces',
        ...['budget','models','usage'].map(suffix => base + suffix)])
      const request = { headers: { 'x-kybernos-workspace': space }, json: {
        model: model.name, messages: [{ role: 'user', content: 'fixture' }], stream: false, max_tokens: 512,
      } }
      const chat = (who, status, stage) => expect(stage, 'POST', '/v1/chat/completions', { ...request, ...who }, status)
      let quotas = false
      for await (const line of createInterface({ input: peer })) {
        step = 'protocol'
        const { path, authorization } = JSON.parse(line)
        check(authorization === 'Bearer ' + bearer)
        if (path === 'finish') break
        if (path === 'record-fixture-usage') {
          check(!revoked && !attempted && h.engine.calls.length === 0)
          h.engine.respond(withFailover(call => {
            check(call.params.max_tokens === 512)
            return Response.json({ id: 'fixture-only', object: 'chat.completion', model: call.model, created: 1,
              choices: [{ index: 0, message: { role: 'assistant', content: 'fixture' }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 1000, completion_tokens: 250, total_tokens: 1250 } })
          }))
          attempted = true
          const reply = await chat({ bearer }, 200, 'usage-write')
          check(reply.model === model.name && reply.choices[0].message.content === 'fixture')
          check(h.engine.calls.length === 2 && h.engine.calls[0].apiBase.includes('pilot-main') && h.engine.calls[1].apiBase.includes('pilot-backup'))
          const usage = await expect('usage-read', 'GET', base + 'usage?group_by=detail', { bearer })
          send({ usage })
          continue
        }
        if (path === 'quota-checks') {
          check(attempted && !revoked && !quotas)
          step = 'quota-setup'
          const other = await h.signUp('member@device.example.test')
          await h.teamFactor(other)
          const member = { cookie: other.cookie }
          const unauthorized = await h.call('POST', '/v1/chat/completions', { ...request, ...member })
          check([403,404].includes(unauthorized.status) && h.engine.calls.length === 2)
          await expect('add-member', 'POST', `/v1/workspaces/${space}/members`,
            { cookie, json: { user_id: other.id, role: 'member' } }, 200)
          await limit('member', '0.0015', user.id)
          await limit('pool', '0.003')
          const exhausted = async (who, kind) => {
            const budget = await expect(kind, 'GET', base+'budget', who)
            check(budget.windows.some(w => w.kind === kind && w.exhausted && !w.lifted_by_topup))
            check(budget.windows.every(w => w.kind === kind || !w.exhausted))
            const attempts = h.engine.calls.length
            const blocked = await chat(who, 402, kind)
            check(blocked.error.code === 'insufficient_quota' && h.engine.calls.length === attempts)
          }
          await exhausted({ bearer }, 'member')
          // As in the server's device tests, register a fake computer in this
          // disposable database only. Never hand its token to Python or a guest.
          step = 'computer-bind'
          const computer = await registerComputer(h, db, space, other.id, member)
          const machine = { bearer: computer.bearer }
          const visible = await expect('computer-pin', 'GET', '/v1/workspaces', machine)
          check(visible.workspaces.length === 1 && visible.workspaces[0].id === space)
          const catalog = await expect('computer-pin', 'GET', '/v1/models', machine)
          check(catalog.data.some(m => m.id === model.name && m.source === 'platform' && m.available))
          for (const path of ['models', 'usage']) {
            const denied = await expect('computer-pin', 'GET', base+path, machine, 403)
            check(denied.error === 'computer_route_not_allowed')
          }
          const personal = await h.identity.workspaces.personalWorkspaceId(other.id)
          const foreign = await chat({ ...machine, headers: { 'x-kybernos-workspace': personal } }, 403, 'computer-pin')
          check(foreign.error.code === 'workspace_not_allowed' && h.engine.calls.length === 2)
          // Without a header a computer still charges its team, not the personal workspace.
          await chat({ ...machine, headers: {} }, 200, 'other-member')
          const ledger = await db.pool.query(`select workspace_id, user_id, computer_id, device_token_id,
              provider_slug, failed_over_from, attempts, source from llm.usage_ledger`)
          const own = ledger.rows.find(r => r.user_id === user.id)
          const box = ledger.rows.find(r => r.user_id === other.id)
          check(ledger.rowCount === 2 && ledger.rows.every(r => r.workspace_id === space && r.source === 'platform'
            && r.provider_slug === 'pilot-backup'))
          check(own.attempts === 2 && own.failed_over_from === 'pilot-main' && own.computer_id === null)
          check(box.computer_id === computer.id && box.device_token_id === computer.device_token_id)
          await exhausted(member, 'pool')
          const before = h.engine.calls.length
          check((await chat(machine, 402, 'computer-pool')).error.code === 'insufficient_quota')
          await limit('member', '0.10', user.id)
          await exhausted({ bearer }, 'pool')
          const mine = await expect('member-usage', 'GET', base+'usage?group_by=detail', member)
          const team = await expect('team-usage', 'GET', base+'usage?group_by=detail', { bearer })
          check(mine.rows.length === 1 && mine.rows[0].user_id === other.id && team.rows.length === 2)
          check(team.rows.every(r => r.calls === 1 && r.model === model.name && r.cost_usd === '0.0015'))
          check(team.rows.some(r => r.user_id === user.id) && team.rows.some(r => r.user_id === other.id))
          // Isolate the computer's own monthly model budget from both windows.
          step = 'computer-budget'
          await limit('pool', '0.20')
          await db.pool.query('update product.computers set budget_nano=1 where id=$1', [computer.id])
          const open = await expect('computer-budget', 'GET', base+'budget', machine)
          check(open.windows.length === 2 && open.windows.every(w => !w.exhausted))
          check((await chat(machine, 402, 'computer-budget')).error.code === 'computer_budget_exhausted')
          step = 'computer-revoke'
          const removed = await h.call('DELETE', `/v1/workspaces/${space}/members/${other.id}`, { cookie })
          check(removed.ok)
          await chat(machine, 401, 'computer-revoke')
          check(h.engine.calls.length === before)
          check((await db.pool.query('select id from kybernos.device_tokens where user_id=$1 and revoked_at is null', [other.id])).rowCount === 0)
          quotas = true
          send({ quotas, catalog })
          continue
        }
        if (path === 'revoke') {
          check(!revoked)
          await expect('revoke', 'DELETE', '/v1/session', { bearer }, 204)
          revoked = true
          send({ revoked })
          continue
        }
        check(allowed.has(path.split('?')[0]) && (!revoked || path === '/v1/me'))
        const res = await h.call('GET', path, { bearer })
        if (revoked) verified = res.status === 401
        send({ status: res.status, type: res.headers.get('content-type'), body: await res.text() })
      }
      check(revoked && verified && quotas)
      const browser = await expect('browser-survives', 'GET', '/v1/me', { cookie })
      check(browser.id === user.id && browser.mfa === true)
      step = 'cleanup'
      check(attempted && h.direct.calls.length === 0)
      check((await db.pool.query('select id from kybernos.device_tokens where user_id=$1 and revoked_at is null', [user.id])).rowCount === 0)
      send({ done: true })
    } finally {
      // On an aborted inspection, dispose only this fixture's claimed device.
      if (!revoked) await h.call('DELETE', '/v1/session', { bearer })
    }
  } catch {
    send({ failed: step })
    throw new Error('Device test failed')
  } finally {
    peer.end()
  }
}

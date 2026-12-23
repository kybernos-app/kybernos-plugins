// Disposable server integration only. The parent owns a private inherited Unix
// socket. The harness routes requests in-process and substitutes all providers.
import { randomBytes } from 'node:crypto'
import { Socket } from 'node:net'
import { createInterface } from 'node:readline'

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
    // Test database only. Do not copy these settings to a running system.
    for (const [name, value] of [['byok_min_access_tier', 0], ['byok_custom_endpoints', 1]]) {
      await expect('settings', 'PUT', '/v1/admin/billing/settings/' + name, { cookie: admin.cookie, json: { value } })
    }
    for (const kind of ['member', 'pool']) {
      await expect('limits', 'PUT', '/v1/admin/llm/limits', { cookie: admin.cookie,
        json: { scope: 'workspace', workspace_id: space, user_id: null, kind, window_seconds: 86400, limit_usd: '0.01' },
      }, 204)
    }
    const base = `/v1/workspaces/${space}/llm/`
    const key = await expect('credential', 'POST', base + 'byok/credentials', { cookie,
      json: { name: 'pilot', api_base: 'https://api.deepinfra.com/v1/openai', api_key: randomBytes(32).toString('hex') },
    }, 201)
    const model = await expect('model', 'POST', base + 'byok/models', { cookie, json: {
      name: 'device-test', display_name: 'Disposable device test', capabilities: ['chat', 'tools'],
      deployments: [{ credential_id: key.id, upstream_model: 'deepseek-ai/DeepSeek-V4.1-Flash' }],
    } }, 201)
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
      send({ account: user.id, space, device: rows[0].id, bearer, pin: [model.name, model.id, model.deployments[0].id, key.id, key.updated_at] })
      const allowed = new Set(['/v1/me', '/v1/sessions', '/v1/workspaces',
        ...['byok','byok/models','byok/credentials','models','usage'].map(suffix => base + suffix)])
      for await (const line of createInterface({ input: peer })) {
        step = 'protocol'
        const { path, authorization } = JSON.parse(line)
        check(authorization === 'Bearer ' + bearer)
        if (path === 'finish') break
        if (path === 'record-fixture-usage') {
          // A real ledger write for a zero-cost response from the server's
          // in-memory test double. No user payload or caller-selected route.
          check(!revoked && !attempted && h.direct.calls.length === 0)
          h.direct.respond(call => {
            check(call.base === 'https://api.deepinfra.com/v1/openai' && call.model === 'deepseek-ai/DeepSeek-V4.1-Flash')
            check(call.params.max_tokens === 512 && call.params.service_tier === 'default' && call.params.reasoning_effort === 'none')
            return Response.json({ id: 'fixture-only', object: 'chat.completion', model: call.model, created: 1,
              choices: [{ index: 0, message: { role: 'assistant', content: 'fixture' }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 11, completion_tokens: 2, total_tokens: 13 } })
          })
          attempted = true
          const reply = await expect('usage-write', 'POST', '/v1/chat/completions', {
            bearer, headers: { 'x-kybernos-workspace': space }, json: {
              model: model.name, messages: [{ role: 'user', content: 'fixture' }], stream: false,
              max_tokens: 512, service_tier: 'default', reasoning_effort: 'none',
            },
          })
          check(reply.model === model.name && reply.choices[0].message.content === 'fixture')
          const usage = await expect('usage-read', 'GET', base + 'usage?group_by=detail', { bearer })
          send({ usage })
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
      check(revoked && verified)
      const browser = await expect('browser-survives', 'GET', '/v1/me', { cookie })
      check(browser.id === user.id && browser.mfa === true)
      step = 'cleanup'
      check(attempted && h.direct.calls.length === 1 && h.engine.calls.length === 0)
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

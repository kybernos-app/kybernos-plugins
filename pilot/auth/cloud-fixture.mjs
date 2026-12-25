// Only the embedded Kybernos test harness has these scripted clients. Neither
// deployment is reachable. All pricing below is synthetic, in the test DB.
import { randomBytes } from 'node:crypto'
import { SYNTHETIC_MODEL, REPORT_TOOL, REPORT_TOOL_RESULT } from './shared.mjs'

// Match the server's own fake computer tests. No VM is provisioned. Returning
// a machine credential here is internal to the test server, never to its client.
export async function registerComputer(h, db, space, owner, session) {
  if (process.env.NODE_ENV !== 'test' || !h.engine.respond || !['127.0.0.1','localhost','[::1]'].includes(new URL(db.url).hostname)) {
    throw new Error('Test only')
  }
  const label = 'Test computer ' + randomBytes(10).toString('hex')
  const pair = await (await h.call('POST', '/v1/device/start', {
    json: { client: 'dsh', version: '0.3.0', device_label: label },
  })).json()
  const approved = await h.call('POST', '/v1/device/approve', {
    ...session, json: { device_id: pair.device_id, user_code: pair.user_code },
  })
  if (approved.status !== 200) throw new Error('Test computer approval failed')
  const claim = await (await h.call('POST', '/v1/device/poll', {
    json: { device_id: pair.device_id, device_secret: pair.device_secret },
  })).json()
  if (claim.status !== 'claimed' || claim.user.id !== owner || !claim.token) throw new Error('Test computer claim failed')
  const computer = await db.pool.query(`insert into product.computers
    (workspace_id, owner_user_id, name, provider, region, desired, observed, device_token_id)
    select $1, user_id, 'Test box', 'fake', 'ams', 'running', 'running', id
    from kybernos.device_tokens where user_id=$2 and label=$3 and revoked_at is null
    returning id, device_token_id`, [space, owner, label])
  if (computer.rowCount !== 1) throw new Error('Test computer binding failed')
  return { ...computer.rows[0], bearer: claim.token }
}

export async function platform(h, admin, space) {
  if (process.env.NODE_ENV !== 'test' || !h.engine.respond || !h.direct.respond) throw new Error('Test only')
  async function set(method, path, json) {
    const res = await h.call(method, '/v1/admin/llm/' + path, { cookie: admin.cookie, json })
    if (res.status !== (method === 'POST' ? 201 : 204)) throw new Error(`Fixture ${path} failed: ${res.status}`)
    if (method === 'POST') return res.json()
  }
  const deployments = []
  for (const name of ['pilot-main','pilot-backup']) {
    await set('POST', 'credentials', { name, provider: 'openai', provider_slug: name,
      api_base: `https://${name}.example.test/v1`, secret: randomBytes(32).toString('hex') })
    deployments.push({ credential: name, priority: deployments.length, upstream_model: 'pilot-upstream' })
  }
  const model = await set('POST', 'models', {
    name: SYNTHETIC_MODEL, display_name: 'Business Cloud (test only)', capabilities: ['chat','tools'],
    context_window: 32768, price_in_usd_per_million: '1', price_out_usd_per_million: '2',
    recommended: false, min_access_tier: 0, deployments,
  })
  const limit = (kind, amount, user = null) => set('PUT', 'limits', {
    scope: user ? 'member' : 'workspace', workspace_id: space, user_id: user, kind,
    window_seconds: 86400, limit_usd: amount,
  })
  await limit('member', '0.10')
  await limit('pool', '0.20')
  return { model, limit }
}

export function withFailover(reply) {
  return call => {
    if (call.apiBase?.includes('pilot-main.example.test')) {
      return Response.json({ error: { type: 'unavailable', message: 'Fixture unavailable' } }, { status: 503 })
    }
    if (!call.apiBase?.includes('pilot-backup.example.test')) throw new Error('Unexpected fixture provider')
    return reply(call)
  }
}

export function scriptedJson(call) {
  const id = 'call_pool_fixture'
  const messages = call.params.messages
  const followup = messages.at(-1)?.role === 'tool'
  if (followup && (messages.at(-1).tool_call_id !== id || messages.at(-1).content !== REPORT_TOOL_RESULT
      || messages.at(-2)?.tool_calls?.[0]?.id !== id)) throw new Error('Unmatched result')
  const message = followup ? { role: 'assistant', content: 'Le rapport CSV est prêt.' } : {
    role: 'assistant', content: null,
    tool_calls: [{ type: 'function', id, function: { name: REPORT_TOOL, arguments: '{}' } }],
  }
  return Response.json({ id: 'fixture-only', object: 'chat.completion', model: 'pilot-upstream', created: 1,
    choices: [{ index: 0, finish_reason: followup ? 'stop' : 'tool_calls', message }],
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } })
}

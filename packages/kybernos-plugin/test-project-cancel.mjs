import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { setTimeout as kbDelay } from 'node:timers/promises'
import vm from 'node:vm'
import { proposeView } from './project-view.mjs'

const input = { table: 'Projets', text: 'Show cards' }
const selection = { model: 'first', provider: 'fake', fallback: { provider: 'fake', model: 'second' } }

test('Cancellation during routing ignores a late result and never starts a model', async () => {
  const control = new AbortController(), delayed = Promise.withResolvers()
  let routing, calls = 0
  const answer = proposeView({ input, signal: control.signal, selectModel: (_, __, { signal }) => { routing = signal; return delayed.promise }, llm: { stream () { calls++ } } })
  control.abort()
  assert.equal((await answer).error, 'aborted'); assert.ok(routing.aborted)
  delayed.resolve(selection); await delayed.promise; assert.equal(calls, 0)
})

// Run the actual registration in isolation, with HTTP sockets but without a profile or an external provider.
test('A closed response frees the slot for immediate retry, not for concurrent requests', { timeout: 5000 }, async t => {
  const code = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const start = code.indexOf('let viewCall = null'), end = code.indexOf("'kybernos: propose a Project view')", start)
  assert.ok(start > 0 && end > start)
  const starts = [Promise.withResolvers(), Promise.withResolvers()], ends = starts.map(() => Promise.withResolvers())
  const models = []
  const llm = { async * stream ({ signal, model }) {
    const i = models.push(model) - 1
    starts[i].resolve(signal)
    await ends[i].promise
    yield { type: 'text-delta', text: '{"mode":5}' }
  } }
  let handler
  vm.runInNewContext(code.slice(start, end) + "'test')", {
    AbortController, proposeView, kbDelay, sameOriginStrict: () => true, writeRefused: () => false,
    ctx: { get: () => llm, bail: () => () => selection, effect: fn => fn() },
    webServerSvc: { register (route) { handler = route.handler } },
    readJsonBody: async req => { let body = ''; for await (const part of req) body += part; return JSON.parse(body) },
    sendJson: (res, status, value) => res.writeHead(status).end(JSON.stringify(value))
  })
  const server = createServer(handler)
  t.after(() => { for (const end of ends) end.resolve(); server.closeAllConnections(); server.close() })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  const post = signal => fetch('http://127.0.0.1:' + server.address().port + '/kybernos/project/view', { method: 'POST', body: JSON.stringify(input), signal })
  const ctrl = new AbortController()
  const first = assert.rejects(post(ctrl.signal), { name: 'AbortError' })
  const old = await starts[0].promise
  ctrl.abort(); const second = post()
  await first
  const live = await Promise.race([starts[1].promise, second.then(r => { throw Error('Unexpected early response ' + r.status) })])
  assert.ok(old.aborted); ends[0].resolve()
  assert.equal((await post()).status, 429); assert.ok(!live.aborted)
  ends[1].resolve(); assert.deepEqual(await (await second).json(), { ok: true, patch: { mode: 5 } })
  assert.deepEqual(models, ['first', 'first'])
})

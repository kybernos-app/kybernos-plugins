// « Mon GPU » (gpu-route.mjs): the route written in the engine's settings, and the local route that opens a task, sends the engine's request
// to the GPU as it is, streams the answer back and closes the task. No network: a local HTTP server, a fake server API and a fake GPU.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GPU_KEY_REF, GPU_PATH, GPU_ROUTE, WAKE_MARK, createGpuRoute, localKey, modelIdOf, routeEntries, splitModelId, waitedText, withoutWakeNotes } from './gpu-route.mjs'

let pass = 0
const ok = (name) => { pass++; console.log('  ✓ ' + name) }
const dir = mkdtempSync(join(tmpdir(), 'kb-gpu-route-'))
const INST = '3f2a5b6c-1d2e-4f50-8a9b-0c1d2e3f4a5b'

try {
  // ── Ids and entries ──
  assert.equal(modelIdOf({ id: 'qwen4-35b-a3b', source: 'kybernos' }), 'qwen4-35b-a3b')
  assert.equal(modelIdOf({ id: 'glm-5.3', source: 'instance', instance_id: INST }), 'glm-5.3@' + INST)
  assert.deepEqual(splitModelId('glm-5.3@' + INST), { model: 'glm-5.3', instance_id: INST })
  assert.deepEqual(splitModelId('a@b'), { model: 'a@b', instance_id: undefined })
  const entries = routeEntries([
    { id: 'qwen4-35b-a3b', name: 'Qwen 4 35B', source: 'kybernos', context: 16384 },
    { id: 'qwen4-35b-a3b', name: 'Qwen 4 35B', source: 'kybernos', context: 16384 },
    { id: 'glm-5.3', name: 'GLM 5.3', source: 'instance', instance_id: INST, instance_name: 'Labo' },
    { id: '', name: 'x' },
  ])
  assert.deepEqual(entries.map((e) => [e.id, e.name]), [['qwen4-35b-a3b', 'Qwen 4 35B · GPU Kybernos'], ['glm-5.3@' + INST, 'GLM 5.3 · Labo']])
  assert.deepEqual(entries.map((e) => [e.contextWindow, e.maxTokens]), [[16384, 4096], [32768, 8192]])
  ok('one entry per model and place, named with where it runs, sized by the context the server says (a cautious one when it does not)')

  const keyFile = join(dir, 'kybernos', 'gpu-local-key')
  const k1 = localKey(keyFile)
  assert.match(k1, /^[0-9a-f]{64}$/)
  assert.equal(localKey(keyFile), k1)
  assert.equal(statSync(keyFile).mode & 0o777, 0o600)
  ok('the local key is made once, 0600, and read back')

  // ── sync ──
  let mark = {}
  const writes = []
  const creds = {}
  let models = { status: 200, body: { models: [{ id: 'qwen4-35b-a3b', name: 'Qwen 4 35B', source: 'kybernos' }] } }
  let connected = true
  const calls = []
  let openAnswers = []
  let gpuSeen = null
  let redirects = []
  let gpuDelay = 0
  let gpuFails = false
  const gpuHops = []
  const route = createGpuRoute({
    fr: () => true,
    keyFile: () => keyFile,
    connected: () => connected,
    team: () => false,
    port: () => 3099,
    settings: () => ({ mutate: async (ns, ops) => { writes.push([ns, ops]) } }),
    credentials: () => ({ set: async (r, v) => { creds[r] = v }, unset: async (r) => { delete creds[r] } }),
    listModels: async () => models,
    openJob: async (b) => { calls.push(['open', b]); return openAnswers.shift() },
    endJob: async (id, failed) => { calls.push(['end', id, failed]) },
    leaveLine: async (id) => { calls.push(['leave', id]) },
    readMark: () => mark,
    writeMark: (m) => { mark = m },
    sleep: async () => {},
    wakeNoteMs: 40,
    wakeTickMs: 50,
    fetch: async (url, init) => {
      gpuHops.push([init.method, url])
      if (gpuDelay > 0) await new Promise((resolve) => setTimeout(resolve, gpuDelay))
      if (gpuFails) return new Response(JSON.stringify({ error: { message: 'model_not_deployed', type: 'gpu' } }), { status: 404, headers: { 'content-type': 'application/json' } })
      if (redirects.length) return new Response(null, { status: 303, headers: { location: redirects.shift() } })
      if (init.method === 'GET') gpuSeen = { ...gpuSeen, followed: url, followedInit: init }
      else gpuSeen = { url, init, body: JSON.parse(init.body) }
      const enc = new TextEncoder()
      const stream = new ReadableStream({ start (c) { c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Bon"}}]}\n\n')); c.enqueue(enc.encode('data: [DONE]\n\n')); c.close() } })
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    },
  })
  let r = await route.sync()
  assert.equal(r.wrote, true)
  assert.equal(writes.length, 1)
  const [ns, ops] = writes[0]
  assert.equal(ns, 'llm-pi-ai')
  assert.deepEqual(ops[0].path, ['providers', GPU_ROUTE])
  assert.equal(ops[0].value.displayName, 'Mon GPU')
  assert.equal(ops[0].value.baseURL, 'http://127.0.0.1:3099' + GPU_PATH)
  assert.equal(ops[0].value.apiKeyEnv, GPU_KEY_REF)
  assert.equal(creds[GPU_KEY_REF], k1)
  r = await route.sync()
  assert.equal(r.current, true)
  assert.equal(writes.length, 1)
  ok('the route is written once, at this DSH\'s address, the key a reference; the same models write nothing again')

  models = { status: 503, body: null }
  r = await route.sync()
  assert.equal(writes.length, 1)
  ok('a server that does not answer leaves the route as it was')

  // ── the local route ──
  const srv = createServer((req, res) => { route.handle(req, res) })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + srv.address().port + GPU_PATH
  const send = (body, key = k1) => fetch(base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body) })

  let res = await send({ model: 'qwen4-35b-a3b', messages: [] }, 'wrong')
  assert.equal(res.status, 401)
  res = await fetch(base + '/chat/completions', { method: 'POST', body: '{}' })
  assert.equal(res.status, 401)
  assert.equal(calls.length, 0)
  ok('without this computer\'s key nothing is opened')

  // The engine's request: Kaby's system prompt (memory, skills, context), the messages and the tools.
  const asked = {
    model: 'glm-5.3@' + INST,
    stream: true,
    messages: [{ role: 'system', content: 'Kaby. Memory: likes tea. Skill: invoices. Context: folder Atelier.' }, { role: 'user', content: 'Bonjour' }],
    tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } }],
  }
  openAnswers = [
    { status: 202, body: { queued: true, wait_id: 'w1', position: 1, retry_after: 2, expires_in: 60 } },
    { status: 200, body: { job_id: 'j1', url: 'https://gpu.test/v1/chat/completions', token: 'v1.aa.bb', max_seconds: 600, expires_in: 120, provider: 'modal', card: null, instance_id: INST } },
  ]
  res = await send(asked)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'text/event-stream')
  const text = await res.text()
  assert.match(text, /Bon/)
  assert.match(text, /\[DONE\]/)
  assert.deepEqual(calls[0], ['open', { capability: 'llm', model: 'glm-5.3', instance_id: INST }])
  assert.deepEqual(calls[1], ['open', { capability: 'llm', model: 'glm-5.3', instance_id: INST, wait_id: 'w1' }])
  assert.equal(gpuSeen.url, 'https://gpu.test/v1/chat/completions')
  assert.equal(gpuSeen.init.headers.authorization, 'Bearer v1.aa.bb')
  assert.equal(gpuSeen.init.redirect, 'manual')
  assert.deepEqual(gpuSeen.body, { ...asked, model: 'glm-5.3' })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(calls[2], ['end', 'j1', false])
  ok('waits its turn in line, sends the engine\'s whole request (system prompt with memory, skills, context; messages; tools) to the GPU, streams the answer, closes the task')

  calls.length = 0
  openAnswers = [{ status: 402, body: { error: 'gpu_balance_too_low' } }]
  res = await send({ model: 'qwen4-35b-a3b', messages: [] })
  assert.equal(res.status, 402)
  const j = await res.json()
  assert.equal(j.error.code, 'gpu_balance_too_low')
  assert.match(j.error.message, /solde est trop bas/)
  assert.doesNotMatch(j.error.message, /crédit/i)
  assert.equal(calls.filter((c) => c[0] === 'end').length, 0)
  ok('a refusal of the server is said in the person\'s words, nothing is sent to a GPU')

  // Modal's 303 after 150 s: followed with a GET on the gateway's own origin, the answer streamed as usual; another origin is never followed.
  calls.length = 0; gpuHops.length = 0
  redirects = ['/__modal/result?id=fc-1', 'https://gpu.test/__modal/result?id=fc-1']
  openAnswers = [{ status: 200, body: { job_id: 'j2', url: 'https://gpu.test/v1/chat/completions', token: 'v1.aa.bb', max_seconds: 600, expires_in: 120, provider: 'modal', card: null, instance_id: INST } }]
  res = await send({ model: 'qwen4-35b-a3b', stream: true, messages: [] })
  assert.equal(res.status, 200)
  assert.match(await res.text(), /Bon/)
  assert.deepEqual(gpuHops, [['POST', 'https://gpu.test/v1/chat/completions'], ['GET', 'https://gpu.test/__modal/result?id=fc-1'], ['GET', 'https://gpu.test/__modal/result?id=fc-1']])
  assert.equal(gpuSeen.followedInit.headers.authorization, 'Bearer v1.aa.bb')
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(calls.at(-1), ['end', 'j2', false])
  calls.length = 0; gpuHops.length = 0
  redirects = ['https://elsewhere.test/steal']
  openAnswers = [{ status: 200, body: { job_id: 'j3', url: 'https://gpu.test/v1/chat/completions', token: 'v1.aa.bb', max_seconds: 600, expires_in: 120, provider: 'modal', card: null, instance_id: INST } }]
  res = await send({ model: 'qwen4-35b-a3b', stream: true, messages: [] })
  assert.equal(res.status, 502)
  assert.deepEqual(gpuHops, [['POST', 'https://gpu.test/v1/chat/completions']])
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(calls.at(-1), ['end', 'j3', true])
  ok('a GPU still waking up past 150 s (Modal\'s 303) is read at the address it gives on the same gateway; another origin is never followed')

  // A GPU that stays silent (waking from zero): the chat's « thinking » says it is starting and how long it has waited, then the answer streams after it.
  calls.length = 0
  gpuDelay = 130
  openAnswers = [{ status: 200, body: { job_id: 'j4', url: 'https://gpu.test/v1/chat/completions', token: 'v1.aa.bb', max_seconds: 600, expires_in: 120, provider: 'modal', card: null, instance_id: INST } }]
  res = await send({ model: 'qwen4-35b-a3b', stream: true, messages: [{ role: 'user', content: 'Bonjour' }, { role: 'assistant', content: 'Oui', reasoning_content: WAKE_MARK + ' Le GPU démarre\nvrai raisonnement\n' + WAKE_MARK + ' attendu 30 s' }, { role: 'assistant', content: 'B', reasoning_content: WAKE_MARK + ' seul' }] })
  assert.equal(res.status, 200)
  let streamText = await res.text()
  const deltas = streamText.split('\n\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)))
  assert.match(deltas[0].choices[0].delta.reasoning_content, /^⏳ Le GPU démarre \(≈ 3 min la première fois\)…/)
  assert.ok(deltas.some((d) => /attendu \d+ s/.test(d.choices?.[0]?.delta?.reasoning_content || '')))
  assert.match(streamText, /Bon/)
  assert.ok(streamText.indexOf('Bon') > streamText.indexOf('Le GPU démarre'))
  assert.deepEqual(gpuSeen.body.messages[1], { role: 'assistant', content: 'Oui', reasoning_content: 'vrai raisonnement' })
  assert.deepEqual(gpuSeen.body.messages[2], { role: 'assistant', content: 'B' })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(calls.at(-1), ['end', 'j4', false])
  // The same silence ending in a refusal: written as the stream's error, the task closed as failed.
  calls.length = 0
  gpuFails = true
  openAnswers = [{ status: 200, body: { job_id: 'j5', url: 'https://gpu.test/v1/chat/completions', token: 'v1.aa.bb', max_seconds: 600, expires_in: 120, provider: 'modal', card: null, instance_id: INST } }]
  res = await send({ model: 'qwen4-35b-a3b', stream: true, messages: [] })
  streamText = await res.text()
  assert.match(streamText, /data: \{"error":\{"message":"model_not_deployed"/)
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(calls.at(-1), ['end', 'j5', true])
  // A quick GPU says nothing about starting; a call that does not stream is never noted.
  gpuFails = false
  gpuDelay = 0
  openAnswers = [{ status: 200, body: { job_id: 'j6', url: 'https://gpu.test/v1/chat/completions', token: 'v1.aa.bb', max_seconds: 600, expires_in: 120, provider: 'modal', card: null, instance_id: INST } }]
  res = await send({ model: 'qwen4-35b-a3b', stream: true, messages: [] })
  assert.equal(/démarre/.test(await res.text()), false)
  assert.equal(waitedText(90000), '1 min 30 s')
  assert.equal(waitedText(45000), '45 s')
  assert.equal(waitedText(120000), '2 min')
  assert.deepEqual(withoutWakeNotes([{ role: 'user', content: 'x' }]), [{ role: 'user', content: 'x' }])
  ok('a GPU waking up is said in the chat with the time waited, then the answer streams; a refusal after it is the stream\'s error; the note never goes back to the GPU')

  res = await fetch(base + '/models', { headers: { authorization: 'Bearer ' + k1 } })
  assert.deepEqual((await res.json()).data.map((m) => m.id), ['qwen4-35b-a3b'])
  ok('the route lists its models to the engine')
  await new Promise((resolve) => srv.close(resolve))

  // ── sign-out ──
  connected = false
  r = await route.sync()
  assert.equal(r.removed, true)
  assert.deepEqual(writes[writes.length - 1][1][0], { op: 'unset', path: ['providers', GPU_ROUTE] })
  assert.equal(creds[GPU_KEY_REF], undefined)
  r = await route.sync()
  assert.equal(r.removed, false)
  ok('signed out, the route and its key are taken away, once')

  // ── the module stores nothing of a request ──
  const src = readFileSync(new URL('./gpu-route.mjs', import.meta.url), 'utf8')
  assert.equal(/console\.|appendFile|writeFile\(.*body/.test(src.replace(/writeFileSync\(file, v \+ '\\n'/, '')), false)
  ok('the module neither logs nor writes a request')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log(pass + ' checks passed')

// The « Creations » choice (creations.mjs), one task on a GPU (gpu-media.mjs) and the sound tool (kyby-audio.mjs), offline: no server, no GPU, no real bytes.
//   node packages/kybernos-cloud/test-creations.mjs
import assert from 'node:assert/strict'
import { bestOf, cloudCreations, creationsView, gpuCreations, pickCreation, ruleOf } from './creations.mjs'
import { createGpuMedia, sayGpuRefusal } from './gpu-media.mjs'
import { audioKind, audioTool, secondsOf } from './kyby-audio.mjs'
import { imageTool } from './kyby-image.mjs'
import { videoTool } from './kyby-video.mjs'

let checks = 0
const ok = (what, cond, seen) => { assert.ok(cond, what + (seen === undefined ? '' : '\n' + JSON.stringify(seen))); checks += 1 }
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('rest')])
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.from('rest')])
const WAV = Buffer.from('RIFF0000WAVEfmt ')
const BOX = '11111111-2222-3333-4444-555555555555'

const MODELS = { data: [
  { id: 'flux', kind: 'image', display_name: 'Flux', unit_pricing: { unit: 'image', usd: '0.03' }, zero_retention: true, region: 'eu' },
  { id: 'banana', kind: 'image', display_name: 'Banana', unit_pricing: { unit: 'image', usd: '0.05' } },
  { id: 'pro', kind: 'image', display_name: 'Pro', unit_pricing: { unit: 'image', usd: '0.20' }, available: false },
  { id: 'kling', kind: 'video', display_name: 'Kling', unit_pricing: { unit: 'second', usd: '0.10' } },
  { id: 'say-1', kind: 'speech', display_name: 'Say', unit_pricing: { unit: 'thousand_characters', usd: '0.01' } }
] }
const gpuModel = (id, capability, more = {}) => ({ id, capability, name: id.toUpperCase(), available: true, from_cents_per_hour: 250, start_seconds: 180, ...more })
const OFFER = {
  enabled: true, start_blocked: false, may_use: true, kybernos_allowed: true, allowed_models: [],
  models: [gpuModel('qwen-image', 'image'), gpuModel('wan', 'video'), gpuModel('kokoro', 'audio'), gpuModel('ace-step', 'music'), gpuModel('not-yet', 'music', { not_served: true }), gpuModel('llama', 'llm')],
  instances: [{ id: BOX, name: 'Studio box', models: ['qwen-image', 'kokoro'], state: 'active' }]
}
const settings = (kind, rule, more = {}) => ({ routingCreations: { [kind]: rule }, ...more })
const line = (m) => m.id
const pick = (kind, options = {}) => pickCreation({ kind, cloud: cloudCreations(MODELS, kind), gpu: gpuCreations(OFFER, kind), line, ...options })

// ── the lists ─────────────────────────────────────────────────────────────────
{
  const image = gpuCreations(OFFER, 'image')
  ok('the Kybernos GPU, then the workspace\'s own GPU that holds the model', image.map((m) => m.id).join() === 'kybernos-gpu/qwen-image,kybernos-gpu/qwen-image@' + BOX, image)
  ok('voices and music are both sounds, a text model is not', gpuCreations(OFFER, 'audio').map((m) => m.capability).sort().join() === 'audio,audio,music,music')
  ok('no offer, no GPU model', gpuCreations(null, 'image').length === 0)
  const why = (o) => gpuCreations({ ...OFFER, ...o }, 'image').map((m) => m.reason || '-').join()
  ok('each refusal has its reason, and the person\'s own GPU does not need the credit', why({ start_blocked: true }) === 'gpu_credit,-' && why({ enabled: false }) === 'gpu_off,-' && why({ may_use: false }) === 'gpu_team,gpu_team' && why({ kybernos_allowed: false }) === 'gpu_team,-' && why({ allowed_models: ['wan'] }) === 'gpu_team,gpu_team')
  const view = creationsView({ cloud: MODELS, offer: OFFER })
  ok('the panel sees cloud and GPU models with their key, price and reason', view.image.length === 5 && view.image[0].key === 'kybernos/flux' && view.image[2].off === 'plan' && view.image[3].gpu === true && view.image[4].where === 'Studio box', view.image)
  ok('a cloud voice is shown, and said not to run yet', view.audio.find((m) => m.id === 'say-1').off === 'no_route')
  const first = await bestOf(view, {}, undefined)
  ok('the two that carry the « A » at first: two usable models a kind, never one that cannot be used', Object.entries(first).every(([k, l]) => l.length <= 2 && l.every((key) => view[k].find((m) => m.key === key).off === undefined)) && first.image.length === 2, first)
  const usable = view.image.filter((m) => m.off === undefined).map((m) => m.key)
  const last = view.image.find((m) => m.key === usable.at(-1))
  const ranked = await bestOf(view, {}, async (kind, prompt, o) => (kind === 'image' && o.among.length === usable.length ? [last.id] : null))
  ok('...as AI Routing ranks them', ranked.image[0] === last.key && ranked.image.length === 2, ranked)
  ok('a rule of Auto Mode holds for them, and a ranking that fails changes nothing', (await bestOf(view, { routingLocalOnlyAuto: true }, async () => { throw new Error('x') })).image.every((k) => k.startsWith('kybernos-gpu/')))
  ok('nothing read, nothing listed', Object.values(creationsView({ cloud: null, offer: null })).every((l) => l.length === 0))
}

// ── the rule ──────────────────────────────────────────────────────────────────
ok('no setting: Ask me', ruleOf({}, 'image').mode === 'ask' && ruleOf({}, 'image').models === null && ruleOf(null, 'image').mode === 'ask')
ok('« Always one » with no model is Ask me', ruleOf(settings('image', { mode: 'one' }), 'image').mode === 'ask')

// ── Ask me ────────────────────────────────────────────────────────────────────
{
  const seen = []
  const rank = async (o) => { seen.push(o); return Object.assign(['banana', 'flux'], { why: { banana: 'best score' } }) }
  const r = await pick('image', { rank })
  ok('Ask me: the ranked models with the reason, then what a GPU could do; nothing is made', r.model === undefined && /1\. banana — why: best score/.test(r.error) && /also run on a GPU: kybernos-gpu\/qwen-image \(QWEN-IMAGE\), on the Kybernos GPU, billed by the second \(from 2\.50 USD an hour\)/.test(r.error) || /3\. kybernos-gpu\/qwen-image/.test(r.error), r)
  ok('...the ranking is asked about usable cloud models only', seen[0].among.join() === 'kybernos/flux,kybernos/banana' && seen[0].limit === 3, seen)
  ok('Ask me with no AI Routing keeps the account\'s first cloud model', (await pick('image')).model === 'flux')
  const only = await pick('image', { cloud: null })
  ok('no catalogue but a GPU: the GPU models are offered', /kybernos-gpu\/qwen-image/.test(only.error), only)
}

// ── a model named in the request wins over every setting ──────────────────────
{
  const one = { settings: settings('image', { mode: 'one', one: 'kybernos/flux' }) }
  ok('a named cloud model', (await pick('image', { ...one, asked: 'banana' })).model === 'banana')
  ok('a named GPU model, by its id or its own name', (await pick('image', { ...one, asked: 'kybernos-gpu/qwen-image' })).entry.model === 'qwen-image' && (await pick('image', { ...one, asked: 'Qwen-Image' })).model === 'kybernos-gpu/qwen-image')
  ok('...on the person\'s own GPU when the Kybernos one cannot', (await pick('image', { gpu: gpuCreations({ ...OFFER, start_blocked: true }, 'image'), asked: 'qwen-image' })).entry.instance === BOX)
  ok('a GPU model that is not there', /not a picture model of this workspace's GPUs/.test((await pick('image', { asked: 'kybernos-gpu/nope' })).error))
  ok('a named cloud voice says why it cannot run', /cannot run it yet/.test((await pick('audio', { asked: 'say-1', capability: 'audio' })).error))
}

// ── Auto ──────────────────────────────────────────────────────────────────────
{
  const rank = async (o) => { const all = ['banana', 'kybernos-gpu/qwen-image', 'flux'].filter((id) => o.among.includes(id.startsWith('kybernos-gpu/') ? id : 'kybernos/' + id)); return Object.assign(all, { why: { [all[0]]: 'quality 90/100' } }) }
  const auto = (models, more) => pick('image', { rank, settings: settings('image', { mode: 'auto', ...(models === undefined ? {} : { models }) }, more) })
  let r = await auto(undefined)
  ok('Auto with no « A » ever set takes the best one and says why', r.model === 'banana' && /quality 90\/100/.test(r.note), r)
  r = await auto(['kybernos/flux', 'kybernos-gpu/qwen-image'])
  ok('Auto stays inside the models with the « A », a GPU one included', r.model === 'kybernos-gpu/qwen-image' && /among 2/.test(r.note), r)
  r = await auto([])
  ok('Auto with no « A » left makes nothing and says so', /no picture model carries the « A »/.test(r.error), r)
  r = await auto(['kybernos/banana', 'kybernos/flux'], { routingZdrAll: true })
  ok('« No data kept » holds for creations', r.model === 'flux', r)
  r = await auto(['kybernos/banana'], { routingEuOnly: true })
  ok('...and when nothing fits, it is said and nothing is swapped in', /fits the person's settings/.test(r.error), r)
  r = await auto(['kybernos/flux', 'kybernos-gpu/qwen-image'], { routingLocalOnlyAuto: true })
  ok('« On my machines » keeps the GPU', r.model === 'kybernos-gpu/qwen-image')
  r = await pick('image', { settings: settings('image', { mode: 'auto', models: ['kybernos/banana'] }) })
  ok('Auto with no AI Routing takes the first of the list', r.model === 'banana')
}

// ── Always one ────────────────────────────────────────────────────────────────
{
  const one = (kind, id, more) => pick(kind, { settings: settings(kind, { mode: 'one', one: id }), ...more })
  ok('always that one, no question', (await one('image', 'kybernos/flux')).model === 'flux')
  ok('outside the plan: said, never replaced', /outside the workspace plan/.test((await one('image', 'kybernos/pro')).error))
  ok('gone: said, never replaced', /not there any more/.test((await one('image', 'kybernos/old')).error))
  ok('catalogue unread: the server decides', (await one('image', 'kybernos/flux', { cloud: null })).model === 'flux')
  ok('one voice for sounds does not make music', /does not make music/.test((await one('audio', 'kybernos-gpu/kokoro', { capability: 'music' })).error))
}

// ── one task on a GPU ─────────────────────────────────────────────────────────
const gateway = (script = {}) => {
  const log = { jobs: [], ends: [], left: [], sent: [] }
  const answers = script.jobs || [{ status: 200, body: { job_id: 'j1', url: 'https://gpu.example/v1/run', token: 'secret', max_seconds: 60, start_seconds: 10 } }]
  const run = createGpuMedia({
    openJob: async (b) => { log.jobs.push(b); return answers[Math.min(log.jobs.length, answers.length) - 1] },
    endJob: async (id, failed) => { log.ends.push([id, failed]) }, leaveLine: async (id) => { log.left.push(id) },
    sleep: async () => {}, now: script.now,
    fetch: async (url, init) => { log.sent.push([url, init]); return script.fetch(log.sent.length, url, init) }
  })
  return { run, log }
}
const answer = (bytes, type, headers = {}) => new Response(bytes, { status: 200, headers: { 'content-type': type, ...headers } })
{
  const g = gateway({ jobs: [{ status: 202, body: { wait_id: 'w1', retry_after: 1 } }, { status: 200, body: { job_id: 'j1', url: 'https://gpu.example/v1/run', token: 'secret', max_seconds: 60 } }],
    fetch: (n) => (n === 1 ? new Response(null, { status: 303, headers: { location: '/later' } }) : answer(MP4, 'video/mp4', { 'x-kybernos-seconds': '42' })) })
  const r = await g.run({ capability: 'video', model: 'wan', instance: BOX, body: { prompt: 'x' } })
  ok('it waits in line, follows the gateway\'s own redirect, and gives the bytes and the seconds', r.ok && r.seconds === 42 && r.bytes.equals(MP4) && g.log.jobs[1].wait_id === 'w1' && g.log.jobs[0].instance_id === BOX && g.log.sent[1][0] === 'https://gpu.example/later', g.log)
  ok('the task is closed once, as done', JSON.stringify(g.log.ends) === '[["j1",false]]')
}
{
  const g = gateway({ fetch: () => new Response(null, { status: 303, headers: { location: 'https://elsewhere.example/x' } }) })
  const r = await g.run({ capability: 'image', model: 'm', body: {} })
  ok('a redirect to another address is never followed: the token stays', r.ok === false && g.log.sent.length === 1 && g.log.ends.length === 1, r)
}
{
  const g = gateway({ fetch: () => new Response('{"error":"invalid_seconds"}', { status: 400 }) })
  const r = await g.run({ capability: 'music', model: 'm', body: {} })
  ok('a refused request is given back, with its code', r.code === 'invalid_seconds' && r.started === false && g.log.ends[0][1] === true && /Nothing was charged/.test(sayGpuRefusal(r)), r)
  const h = gateway({ fetch: () => new Response('no', { status: 502 }) })
  const s = await h.run({ capability: 'music', model: 'm', body: {} })
  ok('a failure after the start never says that nothing was charged', s.started === true && h.log.ends[0][1] === false && /may be billed/.test(sayGpuRefusal(s)), s)
}
{
  const g = gateway({ jobs: [{ status: 402, body: { error: 'gpu_balance_too_low' } }] })
  const r = await g.run({ capability: 'image', model: 'm', body: {} })
  ok('no balance: nothing is sent, and it is said', r.code === 'gpu_balance_too_low' && g.log.sent.length === 0 && /balance is too low/.test(sayGpuRefusal(r)))
  let t = 0
  const w = gateway({ jobs: [{ status: 202, body: { wait_id: 'w9' } }], now: () => { t += 10 * 60_000; return t } })
  ok('a line too long is left', (await w.run({ capability: 'image', model: 'm', body: {} })).code === 'gpu_wait_too_long' && w.log.left[0] === 'w9')
  const stop = new AbortController(); stop.abort()
  const s = gateway({ fetch: () => answer(PNG, 'image/png') })
  ok('stopped before it opens: nothing is opened', (await s.run({ capability: 'image', model: 'm', body: {} }, stop.signal)).code === 'stopped' && s.log.jobs.length === 0)
}

// ── the tools, on a GPU ───────────────────────────────────────────────────────
const world = (tool, o = {}) => {
  const log = { files: new Map(), runs: [], asked: [], cloud: [] }
  const t = tool({
    models: async () => (o.models === null ? { status: 0, body: null } : { status: 200, body: MODELS }), gpuOffer: async () => ({ status: 200, body: o.offer || OFFER }), settings: () => o.settings || {},
    gpuRun: async (task) => { log.runs.push(task); return o.run || { ok: true, bytes: o.bytes, type: '', seconds: 12 } },
    generate: async (b) => { log.cloud.push(b); return { status: 200, body: { data: [{ b64_json: PNG.toString('base64') }] } } },
    confirmPaid: async (exec, name, en, fr) => { log.asked.push([name, en, fr]); return o.yes !== false },
    workingFolder: async () => '/work', io: { mkdir: () => {}, writeFile: (f, b) => log.files.set(f, b) }, now: () => new Date('2026-12-24T21:00:00.000Z')
  })
  return { run: (args) => t.execute(args, {}), log }
}
{
  const bytes = Buffer.from(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }, { b64_json: PNG.toString('base64') }] }))
  const w = world(imageTool, { bytes, settings: settings('image', { mode: 'one', one: 'kybernos-gpu/qwen-image' }) })
  const r = await w.run({ prompt: 'a loaf', n: 2 })
  ok('« Always one » on a GPU: two pictures written, no cloud call', r.ok && w.log.files.size === 2 && w.log.cloud.length === 0 && w.log.runs[0].model === 'qwen-image' && w.log.runs[0].body.size === '1024x1024', r)
  ok('...the question says it is billed by the second, in both languages', /2 pictures with QWEN-IMAGE, on the Kybernos GPU, billed by the second/.test(w.log.asked[0][1]) && /2 images avec QWEN-IMAGE, sur le GPU Kybernos, facturé à la seconde \(à partir de 2,50 USD/.test(w.log.asked[0][2]), w.log.asked)
  ok('...the answer gives the model and the GPU time, never a made-up price', /with kybernos-gpu\/qwen-image \(1024x1024\), 12 s of GPU/.test(r.text) && !/USD/.test(r.text), r.text)
  const no = world(imageTool, { bytes, yes: false })
  ok('a no sends nothing', !(await no.run({ prompt: 'x', model: 'kybernos-gpu/qwen-image' })).ok && no.log.runs.length === 0)
}
{
  const w = world(videoTool, { bytes: MP4 })
  const r = await w.run({ prompt: 'waves', model: 'kybernos-gpu/wan', seconds: 4, aspect_ratio: '9:16' })
  ok('a clip on a GPU', r.ok && w.log.runs[0].body.seconds === 4 && w.log.runs[0].body.aspect_ratio === '9:16' && [...w.log.files.keys()][0].startsWith('/work/videos/waves-'), r)
  for (const [args, say] of [[{ seconds: 12 }, /1 to 10 seconds/], [{ reference_images: ['a.png'] }, /no reference images/], [{ studio_shot: 'x' }, /price per second/]]) {
    const n = w.log.runs.length
    ok('refused before anything is sent: ' + say, say.test((await w.run({ prompt: 'x', model: 'kybernos-gpu/wan', ...args })).text) && w.log.runs.length === n)
  }
}
{
  const w = world(audioTool, { bytes: WAV, settings: settings('audio', { mode: 'auto', models: ['kybernos-gpu/kokoro', 'kybernos-gpu/ace-step'] }) })
  const r = await w.run({ kind: 'voice', prompt: 'Bonjour à tous', language: 'fr', voice: 'ff_siwis' })
  ok('a voice: the voice model of the « A » list, the text as it is, a WAV in audio/', r.ok && w.log.runs[0].capability === 'audio' && w.log.runs[0].body.input === 'Bonjour à tous' && w.log.runs[0].body.language === 'fr' && [...w.log.files.keys()][0] === '/work/audio/bonjour-a-tous-20261224-210000.wav', r)
  const m = await w.run({ kind: 'music', prompt: 'soft jazz', seconds: 20 })
  ok('a music: the music model of the same list', m.ok && w.log.runs[1].capability === 'music' && w.log.runs[1].body.seconds === 20, m)
  ok('a piece too short for its model does not start the GPU', /10 to 600 seconds/.test((await w.run({ kind: 'music', prompt: 'x', seconds: 3 })).text) && w.log.runs.length === 2)
  const asked = await world(audioTool, { bytes: WAV }).run({ kind: 'voice', prompt: 'hello' })
  ok('Ask me: the voices are listed, nothing is made', !asked.ok && /kybernos-gpu\/kokoro/.test(asked.text) && !/ace-step/.test(asked.text), asked)
  const single = world(audioTool, { bytes: WAV })
  ok('one music model only: it is used', (await single.run({ kind: 'music', prompt: 'x' })).ok && single.log.runs[0].model === 'ace-step')
  const none = await world(audioTool, { offer: { ...OFFER, enabled: false, instances: [] } }).run({ kind: 'voice', prompt: 'hello' })
  ok('no GPU: said with the reasons, cloud voices included', !none.ok && /cannot run it yet/.test(none.text) && /not available for now/.test(none.text), none)
  for (const args of [{}, { kind: 'noise', prompt: 'x' }, { kind: 'voice', prompt: ' ' }, { kind: 'voice', prompt: 'x', language: 'xx' }, { kind: 'voice', prompt: 'x', folder: '../out' }, { kind: 'music', prompt: 'x', seconds: 1.5 }]) ok('a wrong request is refused: ' + JSON.stringify(args), !(await w.run(args)).ok && w.log.runs.length === 2)
  const bad = await world(audioTool, { bytes: Buffer.from('<html>'), settings: settings('audio', { mode: 'one', one: 'kybernos-gpu/kokoro' }) }).run({ kind: 'voice', prompt: 'x' })
  ok('bytes that are not a sound are never written as one', /no sound that could be read/.test(bad.text))
}
ok('sounds are told by their first bytes', audioKind(WAV).ext === 'wav' && audioKind(Buffer.from('OggS')).ext === 'ogg' && audioKind(Buffer.from('fLaC')).ext === 'flac' && audioKind(Buffer.from('ID3x')).ext === 'mp3' && audioKind(MP4) === null)
ok('the length each music model takes', secondsOf('stable-audio-open-1.0')[1] === 47 && secondsOf('ace-step-1.5')[0] === 10)
console.log(checks + ' creations checks passed')

// Kaby makes a video (kyby-video.mjs): `create_video` asks one of the account's video models through the server, writes the clip inside the working folder and says what it cost. What this file
// holds the line on: the clip never leaves the working folder, the seconds and the shape are bounded before anything is paid, a clip handed back by address is fetched and checked, a refusal is
// told in one plain sentence about a video and leaves no file, and the price is the price a second times the seconds billed. Pure: the network and the disk are scripted. Run: node test-kyby-video.mjs
import { DEFAULT_SECONDS, MAX_SECONDS, sayRefusal, videoKind, videoModels, videoShown, videoTool } from './kyby-video.mjs'
import * as fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

let fail = 0
const ok = (name, cond, detail) => { if (cond) console.log('ok   ' + name); else { fail += 1; console.log('FAIL ' + name + (detail === undefined ? '' : '  ' + JSON.stringify(detail).slice(0, 500))) } }

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.from('rest-of-an-mp4')])
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('rest')])
const CATALOGUE = {
  status: 200,
  body: { data: [
    { id: 'glm-5.3', kind: 'chat' },
    { id: 'flux-2-dev', kind: 'image', unit_pricing: { unit: 'image', usd: '0.03' } },
    { id: 'veo-lite', kind: 'video', display_name: 'Video Lite', unit_pricing: { unit: 'second', usd: '0.40' } },
    { id: 'veo-std', kind: 'video', display_name: 'Video Standard', unit_pricing: { unit: 'second', usd: '1.60' } }
  ] }
}

const world = (options = {}) => {
  const disk = new Map()
  const calls = { generate: [], download: [] }
  const deps = {
    models: async () => options.catalogue ?? CATALOGUE,
    generate: async (body) => { calls.generate.push(body); return options.answer ?? { status: 200, body: { created: 1, model: body.model, seconds: body.duration, data: [{ b64_json: MP4.toString('base64'), media_type: 'video/mp4' }] } } },
    download: async (url) => { calls.download.push(url); return options.downloaded === undefined ? MP4 : options.downloaded },
    workingFolder: async () => '/work/chat-1',
    io: { mkdir: () => { if (options.diskFull === true) throw new Error('ENOSPC') }, writeFile: (f, b) => { disk.set(f, b) } },
    now: () => new Date('2026-12-08T10:04:05.678Z')
  }
  if (options.confirmPaid !== undefined) deps.confirmPaid = options.confirmPaid
  return { tool: videoTool(deps), disk, calls }
}

ok('the kinds read from the first bytes', videoKind(MP4)?.ext === 'mp4' && videoKind(WEBM)?.ext === 'webm' && videoKind(Buffer.from('<html>not a video')) === null)
ok('only video models are listed, with their price a second', JSON.stringify(videoModels(CATALOGUE.body)) === JSON.stringify([{ id: 'veo-lite', name: 'Video Lite', usd: '0.40', blocked: false }, { id: 'veo-std', name: 'Video Standard', usd: '1.60', blocked: false }]))
ok('the definition is one DSH accepts: plain JSON schema, an output with a schema and a render', (() => { const t = world().tool; return t.parameters.required[0] === 'prompt' && Object.values(t.parameters.properties).every((p) => !('required' in p) && typeof p.type === 'string') && typeof t.output.schema === 'object' && typeof t.output.render === 'function' })())

{
  const w = world()
  const r = await w.tool.execute({ prompt: 'a croissant turning slowly on a marble table', aspect_ratio: '9:16' })
  ok('a video is made with the default model and the default length', r.ok === true && w.calls.generate[0].model === 'veo-lite' && w.calls.generate[0].duration === DEFAULT_SECONDS && w.calls.generate[0].aspect_ratio === '9:16', { r, g: w.calls.generate })
  const file = [...w.disk.keys()][0]
  ok('...written inside the working folder as an mp4', w.disk.size === 1 && file.startsWith('/work/chat-1/videos/') && file.endsWith('.mp4'), file)
  ok('...and the price is the price a second times the seconds', /2\.00 USD/.test(r.text) && /5-second/.test(r.text), r.text)
}
{
  const w = world({ answer: { status: 200, body: { seconds: 3, data: [{ url: 'https://cdn.example/v.mp4', media_type: 'video/mp4' }] } } })
  const r = await w.tool.execute({ prompt: 'waves', seconds: 3, model: 'veo-std' })
  ok('a clip handed back by address is fetched and written', r.ok === true && w.calls.download[0] === 'https://cdn.example/v.mp4' && w.disk.size === 1 && /4\.80 USD/.test(r.text), r)
}
{
  const w = world({ answer: { status: 200, body: { seconds: 5, data: [{ url: 'https://cdn.example/v.mp4' }] } }, downloaded: Buffer.from('<html>error page</html>') })
  const r = await w.tool.execute({ prompt: 'waves' })
  ok('a page that is not a video is not written', r.ok === false && w.disk.size === 0 && /could not be read/.test(r.text), r)
}
{
  const w = world({ answer: { status: 200, body: { data: [{ url: 'http://plain.example/v.mp4' }] } } })
  const r = await w.tool.execute({ prompt: 'waves' })
  ok('an address that is not https is never fetched', r.ok === false && w.calls.download.length === 0, r)
}
for (const [args, why] of [[{ prompt: '' }, 'an empty prompt'], [{ prompt: 'x', seconds: MAX_SECONDS + 1 }, 'too many seconds'], [{ prompt: 'x', seconds: 2.5 }, 'a part of a second'], [{ prompt: 'x', aspect_ratio: '4:3' }, 'a shape not offered'], [{ prompt: 'x', folder: '../../etc' }, 'a folder outside'], [{ prompt: 'x', folder: '/etc' }, 'an absolute folder'], [{ prompt: 'x', model: 'flux-2-dev' }, 'a picture model']]) {
  const w = world()
  const r = await w.tool.execute(args)
  ok('nothing is asked or paid for ' + why, r.ok === false && w.calls.generate.length === 0 && w.disk.size === 0, r)
}
{
  const w = world({ catalogue: { status: 200, body: { data: [{ id: 'flux', kind: 'image' }] } } })
  const r = await w.tool.execute({ prompt: 'x' })
  ok('no video model: said, and stopped', r.ok === false && /no video model/.test(r.text) && w.calls.generate.length === 0, r)
}
ok('a used-up budget is told about a video', /budget/.test(sayRefusal({ status: 402, body: { error: { code: 'insufficient_quota' } } })) && /no video was made/.test(sayRefusal({ status: 402, body: {} })))
ok('a timeout is told as too long, nothing charged', /too long/.test(sayRefusal({ status: 504, body: {} })))
ok('the refusal sentences never speak of pictures', !/picture/.test(sayRefusal({ status: 503, body: {} })) && !/picture/.test(sayRefusal({ status: 404, body: {} })) && !/picture/.test(sayRefusal({ status: 0 })))
{
  const w = world({ answer: { status: 502, body: { error: { code: 'upstream_unavailable', message: 'The model is temporarily unavailable.' } } } })
  const r = await w.tool.execute({ prompt: 'x' })
  ok('a refusal leaves no file', r.ok === false && w.disk.size === 0, r)
}
// a provider the workspace has not accepted (server ADR 0048, live 2026-12-09 on the picture side): the default skips it, a named one is refused before any call, a 403 says where to accept
{
  const gated = { status: 200, body: { data: [
    { id: 'heygen-video-1', kind: 'video', unit_pricing: { unit: 'second', usd: '0.024' }, provider: { acceptance: 'required' } },
    { id: 'veo-lite', kind: 'video', display_name: 'Video Lite', unit_pricing: { unit: 'second', usd: '0.40' }, provider: { acceptance: 'not_required' } }
  ] } }
  const w = world({ catalogue: gated })
  const r = await w.tool.execute({ prompt: 'waves' }, {})
  ok('the default video model skips one whose provider waits for an acceptance', r.ok === true && w.calls.generate[0].model === 'veo-lite', w.calls.generate)
  const named = await w.tool.execute({ prompt: 'waves', model: 'heygen-video-1' }, {})
  ok('a named video model waiting for an acceptance is refused before any call, with where to accept and what works now', named.ok === false && w.calls.generate.length === 1 && /AI Providers and Models/.test(named.text) && /Usable now: veo-lite \(Video Lite\), 0\.40 USD a second/.test(named.text), named.text)
  const w2 = world({ catalogue: gated, answer: { status: 403, body: { error: { code: 'provider_not_accepted', message: 'vercel-gateway-retained has to be accepted' } } } })
  const r2 = await w2.tool.execute({ prompt: 'waves', model: 'veo-lite' }, {})
  ok('a 403 provider_not_accepted on a video names the provider and where to accept it', r2.ok === false && /vercel-gateway-retained/.test(r2.text) && /AI Providers and Models/.test(r2.text) && !/from here/.test(r2.text), r2.text)
}
ok('the gate shows the video, not the arguments', videoShown({ prompt: 'waves', seconds: 4 }) === 'Make a 4-second video: waves')

// Lot 7 (session ae2de8ba): « minimax-h3 » was refused although the account lists « minimax/minimax-h3 ».
{
  const { chooseModel, askModelPrompt } = await import('./kyby-image.mjs')
  const avail = [{ id: 'minimax/minimax-h3', name: 'MiniMax H3', blocked: false }, { id: 'kybernos/video-lite', name: 'Video lite', blocked: false }]
  const line = (m) => m.id
  ok('a model asked by its short name is found', chooseModel(avail, 'MiniMax-H3', 'video', line).model === 'minimax/minimax-h3')
  ok('the full id still works', chooseModel(avail, 'minimax/minimax-h3', 'video', line).model === 'minimax/minimax-h3')
  const twice = [...avail, { id: 'other/minimax-h3', name: 'x', blocked: false }]
  ok('a short name two models share is not guessed', typeof chooseModel(twice, 'minimax-h3', 'video', line).error === 'string')
  const said = askModelPrompt(avail, 'video', line, { 'minimax/minimax-h3': 'best quality for this request' })
  ok('the pick list carries AI Routing\'s reason for each model', said.includes('minimax/minimax-h3 — why: best quality for this request') && said.includes('why AI Routing ranks it'))
  ok('without reasons nothing is added', !askModelPrompt(avail, 'video', line).includes('why'))
}

{
  const root = await fs.mkdtemp(join(tmpdir(), 'kaby-refs-'))
  try {
    const ref = Buffer.from('ffd8ff010203040506ffd9', 'hex')
    await fs.writeFile(join(root, 'a.jpg'), ref)
    await fs.writeFile(join(root, 'b.jpg'), Buffer.concat([ref, ref]))
    await fs.writeFile(join(root, 'text.jpg'), 'not a picture')
    await fs.writeFile(join(root, 'huge.jpg'), Buffer.concat([ref, Buffer.alloc(205 * 1024)]))
    await fs.symlink(join(root, 'a.jpg'), join(root, 'alias.jpg'))
    const model = 'heygen-video-1'
    const row = { id: model, kind: 'video', unit_pricing: { unit: 'second', usd: '0.114' } }
    let allowed = true, requests = 0, reason = '', changePrice = false
    const calls = []
    const tool = videoTool({
      referenceFs: fs, workingFolder: () => root, models: () => ({ status: 200, body: { data: [row] } }),
      confirmVideo: async (_, text, fr) => {
        reason = text; requests++
        if (changePrice) row.video_reference_pricing.usd = '0.2'
        return allowed && fr.includes('768p') && fr.includes(text.includes('a.jpg') ? '0,90 USD' : '0,63 USD')
      },
      generate: async body => { calls.push(body); return { status: 200, body: { data: [{ b64_json: MP4.toString('base64') }] } } },
      io: { mkdir () {}, writeFile () {} }, now: () => new Date()
    })
    const shot = { model, prompt: 'A storm', seconds: 15, reference_images: ['a.jpg', 'b.jpg', 'a.jpg', 'b.jpg'] }
    assert.equal((await tool.execute({ ...shot, seconds: 10 })).ok, false, 'no silent downgrade when an old server drops pictures')
    row.video_references = 'heygen-v1'
    assert.equal((await tool.execute(shot)).ok, false, 'no maximum-rate fallback on legacy servers')
    row.video_references = 'heygen-v2'
    row.video_resolution = '768p'
    row.unit_pricing.usd = '0.042'
    for (const bad of [undefined, null, { unit: 'image', usd: '0.06' }, { unit: 'second', usd: 'NaN' }]) {
      row.video_reference_pricing = bad
      assert.equal((await tool.execute(shot)).ok, false, 'never substitute text pricing for missing or invalid reference pricing')
    }
    row.video_reference_pricing = { unit: 'second', usd: '0.06' }
    assert.equal((await tool.execute({ ...shot, model: undefined })).ok, false)
    for (const change of [{ seconds: 4 }, { seconds: 16 }, {seconds: 10.1}, ...[[], ['../a.jpg'], ['/a.jpg'], ['alias.jpg'], ['text.jpg'], ['huge.jpg'], ['.hidden.jpg'], [false], Array(10).fill('a.jpg')].map(reference_images => ({ reference_images }))]) {
      assert.equal((await tool.execute({ ...shot, ...change })).ok, false)
    }
    assert.equal(requests, 0)
    allowed = false
    assert.equal((await tool.execute(shot)).ok, false)
    assert.equal(calls.length, 0)
    allowed = true
    changePrice = true
    assert.equal((await tool.execute(shot)).ok, false, 'a price change invalidates approval')
    assert.equal(calls.length, 0)
    row.video_reference_pricing.usd = '0.06'
    changePrice = false
    const receipt = await tool.execute(shot)
    assert.equal(receipt.ok, true)
    assert.match(receipt.text, /0\.90 USD/)
    assert.match(reason, /768p.*0\.90 USD.*a\.jpg, b\.jpg/)
    assert.equal(calls[0].expected_unit_usd, '0.06')
    assert.equal(calls[0].duration, 15)
    assert.deepEqual(calls[0].reference_images, shot.reference_images.map(x => (x === 'a.jpg' ? ref : Buffer.concat([ref,ref])).toString('base64')))
    const text = await tool.execute({model, seconds: 15, prompt: 'Ocean'})
    assert.equal(text.ok, true)
    assert.match(text.text, /0\.63 USD/)
    assert.deepEqual(calls[1], { model, duration: 15, prompt: 'Ocean', expected_unit_usd: '0.042' })
    assert.match(sayRefusal({ status: 409, body: { error: { code: 'unit_price_changed' } } }), /quote changed/)
    row.video_resolution = '2k'
    assert.equal((await tool.execute(shot)).ok, false)
    assert.equal(calls.length, 2)
    ok('HeyGen 15s: four ordered files, explicit approval with price, no unsupported sends', true)
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}
{
  const asked = []
  const no = world({ confirmPaid: async (...x) => { asked.push(x.slice(1)); return false } })
  const r = await no.tool.execute({ prompt: 'waves', seconds: 3, model: 'veo-std' })
  ok('a paid clip asks with the model, the length and the price; a no sends nothing', r.ok === false && no.calls.generate.length === 0 && asked.length === 1 && /veo-std · 3 s · 4\.80 USD/.test(asked[0][1]), { asked, r })
  const yes = world({ confirmPaid: async () => true })
  ok('...a yes makes it', (await yes.tool.execute({ prompt: 'waves', seconds: 3, model: 'veo-std' })).ok === true && yes.calls.generate.length === 1)
}
if (fail > 0) { console.log(fail + ' failed'); process.exit(1) }
console.log('all passed')

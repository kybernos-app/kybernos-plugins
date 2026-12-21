// Two real Studio host lifecycles, no live account, charge or model. The only
// network boundary is replaced by a deterministic clip fixture.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync, copyFileSync, symlinkSync } from 'node:fs'
import { apply, createStudioHost } from './index.js'
import { videoTool } from '../kybernos-cloud/kyby-video.mjs'
import { validateProject } from './core/model.mjs'
import { hash } from './director/production.mjs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const tmp = realpathSync(tmpdir())
let root, cwd, home
const gate = Symbol.for('kybernos.filmQuote'), claim = Symbol.for('kybernos.filmShot')
const old = globalThis[gate], oldShot = globalThis[claim]
const exec = { agent: { id: 'test', session: { id: 'test' } } }
let tool, dispose, scope = 'local', asked = 0, allow = false, calls = 0, price = '0.0588', fail = false
const controls = []
let clock = Date.now()
function start () {
  const ctx = {
    effect (f) { dispose = f() },
    get (name) { if (name === 'workingDirectory') return { ensure: () => cwd } },
    inject ([name], fn) {
      if (name === 'tools') fn({ tools: { register (t) { tool = t } } })
      if (name === 'systemPrompt') fn({ systemPrompt: { context (c) { assert.match(c.text(), /studio_film/) } } })
    }
  }
  apply(ctx, { home, scopeOf: () => scope, now: () => clock })
  assert.equal(tool.name, 'studio_film')
}
const go = async (args, expected, who = exec) => {
  const result = await tool.execute(args, who)
  if (expected) { assert.equal(result.ok, false); assert.equal(result.text, expected); return }
  assert.equal(result.ok, true, result.text)
  return JSON.parse(result.text)
}
const ff = (...args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-xerror', ...args], { timeout: 30000, maxBuffer: 8 * 1024 * 1024 })
  assert.equal(r.status, 0, r.stderr?.toString())
  return r.stdout
}
export async function testDirector ({ receiveMission, sendBack, user } = {}) {
  root = mkdtempSync(join(tmp, 'director-test-'))
  cwd = join(root, 'chat'); home = join(root, 'studio-home')
  try {
  mkdirSync(cwd)
  globalThis[gate] = { prices: () => [{ id: 'test-video', usd: price }], ask: async (_, reason) => { asked++; controls.push(reason.en); return allow } }
  start()
  const plan = { action: 'plan', brief: 'A lighthouse blinks twice.', title: 'The signal', story: 'The fog lifts. A second light answers.', style: 'Foggy coast at dusk, blue atmosphere', mood: 'calm', shots: [{ action: 'Island', seconds: 1 }, { action: 'Beam', seconds: 2 }] }
  const deny = await go(plan)
  assert.equal(deny.quote.usd, '0.1764')
  assert.equal(deny.stage, 'authorize')
  await go({ action: 'authorize', film: deny.film, approved: true }, 'invalid_fields')
  if (spawnSync('ffmpeg', ['-version']).status !== 0) {
    console.log('SKIPPED: director encoding and authorization require FFmpeg')
  } else {
    assert.equal((await go({ action: 'authorize', film: deny.film })).stage, 'not_approved')
    assert.match(controls[0], /0\.1764 USD/)
    await go({ action: 'authorize', film: deny.film }, 'not_awaiting_approval')
    await go({ action: 'assemble', film: deny.film }, 'not_ready')
    await go({ ...plan, shots: [{ action: 'x', seconds: 1, file: '../escape.mp4' }] }, 'invalid_media_path')
    const { film } = await go(plan)
    price = '0.1'
    await go({ action: 'authorize', film }, 'price_changed')
    price = '0.0588'; allow = true
    const first = await go({ action: 'authorize', film })
    assert.equal(first.stage, 'create_video')
    assert.equal(asked, 2)
    const status = () => go({ action: 'status', film })
    scope = 'ws-other'
    await go({ action: 'status', film }, 'film_not_found_in_chat')
    scope = 'local'
    await go({ action: 'status', film }, 'film_not_found_in_chat', { agent: { session: { id: 'another' } } })
    console.log('PASS scoped planning, quote, explicit refusal and price drift')
    const source = join(cwd, 'fixture.mp4')
    ff('-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '2', '-c:v', 'libx264', '-c:a', 'aac', source)
    if (process.platform !== 'win32') {
      symlinkSync(source, join(cwd, 'link.mp4'))
      await go({ ...plan, shots: [{ action: 'x', seconds: 1, file: 'link.mp4' }] }, 'unsafe_media_path')
    }
    const video = videoTool({ workingFolder: () => cwd, models: async () => ({ status: 200, body: { data: [{ id: 'test-video', kind: 'video', unit_pricing: { unit: 'second', usd: price } }] } }),
      async generate ({ duration }) { calls++; if (fail) throw new Error('test timeout'); return { status: 200, body: { seconds: duration, data: [{ b64_json: readFileSync(source).toString('base64') }] } } },
      io: { mkdir: d => mkdirSync(d, { recursive: true }), writeFile: (path, data, exclusive) => { assert.equal(exclusive, true); writeFileSync(path, data, { flag: 'wx' }) } } })
    const mixed = { ...plan, shots: [{ action: 'Source', seconds: 1, file: 'fixture.mp4' }, plan.shots[0]] }
    const authorize = async (input, error) => go({ action: 'authorize', film: (await go(input)).film }, error)
    await authorize({ ...mixed, shots: [{ ...mixed.shots[0], offset: 1.5 }, mixed.shots[1]] }, 'source_too_short')
    writeFileSync(join(cwd, 'invalid.mp4'), 'not a video')
    await authorize({ ...mixed, shots: [{ ...mixed.shots[0], file: 'invalid.mp4' }, mixed.shots[1]] }, 'unsupported_media_type')
    copyFileSync(source, join(cwd, 'wrong.wav'))
    await authorize({ ...mixed, audio: [{ file: 'wrong.wav', role: 'voice' }] }, 'audio_required')
    assert.equal(asked, 2, 'invalid media must not prompt for payment')
    copyFileSync(source, join(cwd, 'changing.mp4'))
    const changing = await authorize({ ...mixed, shots: [{ ...mixed.shots[0], file: 'changing.mp4' }, mixed.shots[1]] })
    writeFileSync(join(cwd, 'changing.mp4'), 'changed')
    assert.equal((await video.execute(changing.args, exec)).ok, false)
    assert.equal(calls, 0, 'media replaced after approval must stop the provider call')
    console.log('PASS mixed-source preflight, offset bounds, media roles and post-approval replacement')
    assert.equal((await video.execute({ ...first.args, seconds: 3 }, exec)).ok, false)
    price = '0.09'
    assert.equal((await video.execute(first.args, exec)).ok, false)
    price = '0.0588'
    assert.equal(calls, 0)
    const attempts = await Promise.all([video.execute(first.args, exec), video.execute(first.args, exec)])
    assert.equal(attempts.filter(x => x.ok).length, 1, JSON.stringify(attempts))
    assert.equal(calls, 1)
    dispose(); assert.equal(globalThis[claim], undefined); start()
    const second = await status()
    assert.equal(second.shot, 2)
    assert.equal((await video.execute(second.args, exec)).ok, true)
    assert.equal((await status()).stage, 'assemble')
    const cut = await go({ action: 'assemble', film })
    assert.equal(cut.rev, 1); assert.equal(cut.clips.length, 5); assert.equal(cut.seconds, 3)
    assert.deepEqual(await go({ action: 'assemble', film }), cut)
    const checkEdit = args => go({ action: 'preview', rev: cut.rev, film, ...args })
    const fade = await checkEdit({ edit: 'fade', clip: 'music', fadeOut: 0.25 })
    assert.equal(fade.proposed.clips.find(x => x.id === 'music').fadeOut, 0.25)
    const trim = await checkEdit({ edit: 'trim', clip: 'shot1', at: 0.25, seconds: 0.75 })
    assert.deepEqual(trim.proposed.clips.filter(x => ['shot1', 'source1'].includes(x.id)).map(c => [c.at, c.seconds]), [[0.25, 0.75], [0.25, 0.75]])
    const shift = await checkEdit({ edit: 'move', clip: 'shot2', at: 1.5 })
    assert.deepEqual(shift.proposed.clips.filter(x => ['shot2', 'source2'].includes(x.id)).map(c => c.at), [1.5, 1.5])
    const edit = { film, rev: cut.rev, clip: 'music', edit: 'volume', from: 2, factor: 0.5 }
    const preview = await go({ ...edit, action: 'preview' })
    assert.equal(preview.proposed.clips.length, 6)
    assert.deepEqual(await status(), cut)
    allow = false
    await go({ ...edit, action: 'correct' }, 'change_not_approved')
    assert.deepEqual(await status(), cut)
    allow = true
    const v2 = await go({ ...edit, action: 'correct' })
    assert.deepEqual(v2.clips, preview.proposed.clips)
    assert.equal(v2.clips.at(-1).gain, 0.175)
    assert.equal(v2.rev, 2)
    await go({ ...edit, action: 'correct' }, 'stale_revision')
    dispose(); start()
    assert.deepEqual(await status(), v2)
    const result = await go({ action: 'export', film, rev: 2, height: 360 })
    assert.equal(result.stage, 'ready')
    assert.deepEqual(result.checked, { frames: 72, fps: 24, audio: true })
    ff('-i', join(cwd, result.video), '-map', '0:v', '-map', '0:a', '-f', 'null', '-')
    const luma = r => ff('-i', join(cwd, r.video), '-vf', 'scale=1:1,format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-')
    assert.equal(luma(result).length, 72)
    assert.ok(luma(result).every(v => v > 0))
    const archive = JSON.parse(readFileSync(join(cwd, result.editable), 'utf8'))
    validateProject(archive.project)
    assert.equal(archive.media.length, 2)
    for (const m of archive.media) assert.equal(m.sha256, hash(Buffer.from(m.data, 'base64')))
    assert.equal(calls, 2)
    const interrupted = await go(plan)
    const args = (await go({ action: 'authorize', film: interrupted.film })).args
    fail = true
    assert.equal((await video.execute(args, exec)).ok, false)
    assert.equal((await video.execute(args, exec)).ok, false)
    assert.equal((await go({ action: 'status', film: interrupted.film })).stage, 'uncertain')
    assert.equal(calls, 3)
    const expires = await go(plan)
    const once = await go({ action: 'authorize', film: expires.film })
    clock += 3600000
    assert.equal((await go({ action: 'status', film: expires.film })).stage, 'expired')
    assert.equal((await video.execute(once.args, exec)).ok, false)
    assert.equal(calls, 3)
    console.log('PASS native generator fixture, no double claim, restart, linked audio, score, preview, refusal, correction, stale revision, MP4 decode, portable hashes and uncertain timeout')
    if (user) {
      const files = ['A-Ensemble.mp4', 'B-Cellule.mp4', 'C-Phare.mp4']
      for (const file of [...files, 'son/dialogue.wav', 'son/contact.wav']) copyFileSync(join(user, 'plans', file), join(cwd, basename(file)))
      // Optional, untracked source inventory and a director's blind plan on stdin.
      const test = await go(JSON.parse(readFileSync(0, 'utf8')))
      assert.equal(test.quote, null)
      const film = test.film
      const { rev, clips } = await go({ action: 'assemble', film })
      assert.equal(clips.find(c => c.track === 'a3').at, 5)
      assert.equal(clips.find(c => c.track === 'a1').at, 0)
      assert.deepEqual(clips.filter(c => c.track === 'v1').map(c => Math.round(c.seconds * 24)), [73, 65, 102])
      const a = await go({ action: 'export', film, rev, height: 720 })
      const fix = await go({ action: 'correct', film, rev, clip: 'music', edit: 'volume', from: 7, factor: 0.5 })
      const b = await go({ action: 'export', film, rev: fix.rev, height: 720 })
      assert.equal(calls, 3)
      const picture = r => ff('-i', join(cwd, r.video), '-map', '0:v', '-f', 'framemd5', '-')
      assert.deepEqual(picture(a), picture(b))
      assert.equal(luma(b).length, 240)
      assert.ok(luma(b).every(v => v > 0))
      const sound = r => ff('-i', join(cwd, r.video), '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-')
      const before = sound(a), after = sound(b)
      const change = (start, end) => { let sum = 0; for (let i = start * 96000; i < end * 96000; i += 2) sum += Math.abs(before.readInt16LE(i) - after.readInt16LE(i)); return sum / ((end - start) * 48000) }
      assert.ok(change(7.5, 9.5) > change(1, 6) + 10)
      console.log('PASS 10s, identical picture frames, mean audio change before/after 7s:', change(1, 6), change(7.5, 9.5))
      const out = realpathSync(process.argv[3])
      copyFileSync(join(cwd, b.video), join(out, 'checked.mp4'), 1)
      copyFileSync(join(cwd, b.editable), join(out, 'checked.kaby.json'), 1)
      ff('-i', join(cwd, b.video), '-vf', 'select=eq(n\\,0)+eq(n\\,72)+eq(n\\,73)+eq(n\\,137)+eq(n\\,138)+eq(n\\,239),scale=384:-2,tile=3x2', '-frames:v', '1', join(out, 'check.png'))
    }
    const db = createStudioHost({ home, scopeOf: () => 'local' })
    try { assert.equal(db.list().projects.length, user ? 2 : 1) } finally { db.close() }
    fail = false
    const short = await authorize({ ...plan, shots: [{ ...plan.shots[0], seconds: 3 }, plan.shots[1]] })
    assert.equal((await video.execute(short.args, exec)).ok, false, 'a two-second fixture cannot fill three seconds')
    assert.equal((await go({ action: 'status', film: short.film })).stage, 'uncertain')
    assert.equal((await video.execute(short.args, exec)).ok, false)
    assert.equal(calls, 4, 'an unusable returned shot permits neither retry nor the next shot')
    const changed = await authorize(plan)
    assert.equal((await video.execute(changed.args, exec)).ok, true)
    const folder = join(cwd, changed.args.folder)
    const [file] = readdirSync(folder)
    writeFileSync(join(folder, file), 'changed')
    const next = await go({ action: 'status', film: changed.film })
    assert.equal((await video.execute(next.args, exec)).ok, false)
    assert.equal(calls, 5, 'a replaced first shot stops generation of the second')
    console.log('PASS unusable first provider result stops further generation')
    if (!receiveMission) return

    // The production runner handles both directions. Only the transport and
    // the trusted current-mission lookup are fixtures, not a second generator.
    const missionsDir = join(root, 'missions'), clip = readFileSync(source)
    const sent = new Map()
    const bytes = async (method, url, data, headers) => {
      if (method === 'GET') return { status: 200, bytes: clip }
      if (method === 'DELETE') return { status: 204 }
      assert.equal(method, 'POST')
      assert.equal(hash(data), headers['x-content-sha256'])
      sent.set(new URL(url, 'http://localhost').searchParams.get('name'), data)
      return { status: 201 }
    }
    scope = 'ws-cloud'
    const job = { id: randomUUID() }, other = { id: randomUUID() }
    const firstMission = await receiveMission(job, { source: 'desktop', files: [{ id: randomUUID(), name: 'incoming.mp4', sha256: hash(clip) }] }, { missionsDir, bytes })
    const nextMission = await receiveMission(other, { source: 'desktop' }, { missionsDir, bytes })
    let active = dirname(firstMission.inDir)
    globalThis[gate].mission = () => active
    await go({ ...plan, shots: [{ action: 'Invalid', file: 'fixture.mp4', seconds: 1 }] }, 'missing_media')
    const remote = await go({ ...plan, shots: [{ action: 'Incoming', file: 'incoming.mp4', seconds: 25 / 24 }, { action: 'New shot', seconds: 1 }] })
    fail = false
    const remoteArgs = await go({ action: 'authorize', film: remote.film })
    assert.equal((await video.execute(remoteArgs.args, exec)).ok, true)
    const mounted = await go({ action: 'assemble', film: remote.film })
    const deliver = rev => go({ action: 'export', film: remote.film, rev, height: 360 })
    const ready = await deliver(mounted.rev)
    assert.equal(ready.checked.frames, 49)
    const brightness = ff('-i', join(active, ready.video), '-vf', 'scale=1:1,format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-')
    assert.equal(brightness.length, 49)
    assert.ok(brightness.every(v => v > 0), 'no black flash at the fractional cut or end')
    assert.ok(ready.video.startsWith('out/film-' + remote.film + '-'))
    const report = await sendBack(job, firstMission, { bytes })
    assert.deepEqual(report.left, [])
    assert.deepEqual(report.sent.sort(), [basename(ready.video), basename(ready.editable)].sort())
    assert.equal(sent.size, 2)
    assert.equal(sent.get(basename(ready.video)).subarray(4, 8).toString(), 'ftyp')
    validateProject(JSON.parse(sent.get(basename(ready.editable))).project)
    active = dirname(nextMission.inDir)
    exec.agent.session.id = 'mission-two'
    const reopen = { action: 'reopen', film: remote.film }
    await go({ ...reopen, action: 'status' }, 'film_not_found_in_chat')
    await go({ ...reopen, film }, 'film_not_found_in_chat')
    allow = false
    await go(reopen, 'reopen_not_approved')
    allow = true
    dispose(); start()
    const opened = await go(reopen)
    assert.equal(opened.quote, null)
    assert.deepEqual(opened.clips, mounted.clips)
    const move = { film: remote.film, rev: opened.rev, clip: 'music', edit: 'volume', from: 1, factor: 0.5 }
    await go({ ...move, action: 'preview' })
    const fixed = await go({ ...move, action: 'correct' })
    const revised = await deliver(fixed.rev)
    assert.deepEqual((await sendBack(other, nextMission, { bytes })).sent.sort(), [basename(revised.video), basename(revised.editable)].sort())
    assert.equal(calls, 6, 'the correction made no provider call')
    active = false
    await go({ action: 'status', film: remote.film }, 'mission_unavailable')
    console.log('PASS isolated missions: inbox, native generation fixture, two verified outputs, approval to reopen, correction without regeneration, stopped mission')
  }
  } finally {
    dispose?.()
    if (old) globalThis[gate] = old; else delete globalThis[gate]
    if (oldShot) globalThis[claim] = oldShot; else delete globalThis[claim]
    assert.equal(dirname(realpathSync(root)), tmp); assert.match(basename(root), /^director-test-/)
    rmSync(root, { force: true, recursive: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await testDirector({ user: process.argv[2] })

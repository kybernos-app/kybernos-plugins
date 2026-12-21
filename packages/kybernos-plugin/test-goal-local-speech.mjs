import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { goalSpeechAvailable, transcribeGoalAudio } from './goal-local-speech.mjs'

const pcm = Buffer.alloc(160000, Buffer.from([0, 8, 0, 248]))
const unavailable = { ok: false, error: 'analysis-unavailable' }
const silent = { ok: false, error: 'no-speech' }
const model = fileURLToPath(import.meta.url)

// Substitute a tiny Node process but keep real pipe, cancellation and limit behavior.
function fixture(t, script) {
  for (const [key, value] of Object.entries({ KYBERNOS_WHISPER_CLI: process.execPath, KYBERNOS_WHISPER_MODEL: model })) {
    const previous = process.env[key]
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous })
    process.env[key] = value
  }
  const exec = childProcess.execFile
  return t.mock.method(childProcess, 'execFile', (file, args, options, callback) =>
    exec(file, ['-e', `const input = require('node:fs').readFileSync(0); ${script}`], options, callback))
}

test('availability only checks absolute file paths, without launching anything', async t => {
  const mock = fixture(t, '')
  assert.equal(goalSpeechAvailable(), true)
  process.env.KYBERNOS_WHISPER_CLI = 'whisper-cli'
  assert.equal(goalSpeechAvailable(), false)
  process.env.KYBERNOS_WHISPER_CLI = process.execPath
  for (const path of ['relative.bin', `${model}.missing`, fileURLToPath(new URL('.', import.meta.url))]) {
    process.env.KYBERNOS_WHISPER_MODEL = path
    assert.equal(goalSpeechAvailable(), false)
    assert.deepEqual(await transcribeGoalAudio({ pcm }), { ok: false, error: 'model-unavailable' })
  }
  assert.equal(mock.mock.callCount(), 0)
})

test('silence, DC bias, quiet noise, clicks and pre-aborted input do not launch the CLI', async t => {
  const mock = fixture(t, '')
  const click = Buffer.alloc(32000)
  click.writeInt16LE(32767, 400)
  for (const data of [click, Buffer.alloc(32000), Buffer.alloc(32000, 42), Buffer.alloc(32000, Buffer.from([0, 0, 8, 0]))]) {
    assert.deepEqual(await transcribeGoalAudio({ pcm: data }), silent)
  }
  assert.deepEqual(await transcribeGoalAudio({ pcm, signal: AbortSignal.abort() }), unavailable)
  assert.equal(mock.mock.callCount(), 0)
})

test('one in-memory WAV, automatic language, no shell or file output', async t => {
  const mock = fixture(t, `
    const assert = require('node:assert/strict')
    assert.equal(input.toString('ascii', 0, 4), 'RIFF')
    assert.equal(input.readUInt32LE(4), 160036)
    assert.equal(input.toString('ascii', 8, 16), 'WAVEfmt ')
    assert.equal(input.toString('hex', 16, 36), '1000000001000100803e0000007d000002001000')
    assert.equal(input.toString('ascii', 36, 40), 'data')
    assert.equal(input.readUInt32LE(40), 160000)
    assert.deepEqual(input.subarray(44), Buffer.alloc(160000, Buffer.from([0, 8, 0, 248])))
    console.error('private diagnostic')
    console.log('  Bonjour,   \\n  ça va ? ')
  `)
  assert.deepEqual(await transcribeGoalAudio({ pcm, lang: 'en' }), { ok: true, text: 'Bonjour, ça va ?' })
  const [file, args, options] = mock.mock.calls[0].arguments
  assert.equal(file, process.execPath)
  assert.deepEqual(args.slice(0, 4), ['-m', model, '-l', 'auto'])
  assert.deepEqual(args.slice(4), ['-nt', '-np', '-sns', '-nf', '-of', 'stdout', '-f', '-'])
  assert.equal(options.shell, false)
  assert.ok(options.timeout > 0 && options.timeout <= 20000)
})

for (const [name, script, expected] of [
  ['empty output', '', silent],
  ['blank marker', `console.log('[BLANK_AUDIO]')`, silent],
  ['nonzero exit', `console.log('private'); process.exitCode = 1`, unavailable],
  ['excessive output', `console.log('x'.repeat(100000))`, unavailable],
]) test(name, async t => {
  fixture(t, script)
  assert.deepEqual(await transcribeGoalAudio({ pcm }), expected)
})

test('cancellation actually kills the running child', async t => {
  const mock = fixture(t, 'setInterval(() => {}, 1000)')
  const controller = new AbortController()
  const pending = transcribeGoalAudio({ pcm, signal: controller.signal })
  const child = mock.mock.calls[0].result
  const exit = once(child, 'exit')
  await once(child, 'spawn')
  controller.abort()
  assert.deepEqual(await pending, unavailable)
  await exit
  assert.equal(child.signalCode, 'SIGKILL')
})

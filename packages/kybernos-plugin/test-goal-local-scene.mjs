// Platform-independent contract tests. No real images, subprocess, network or filesystem access.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import childProcess from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { describeGoalScene, goalSceneAvailable } from './goal-local-scene.mjs'

const frames = ['/9j/AAAA', '/9j/BBBB']
const failed = { ok: false, error: 'analysis-unavailable' }
const candidate = (value, score = 0.9) => ({ value, score })
const scene = (labels = [], lines = []) => ({ labels, lines })

function mockVision(t, respond) {
  t.mock.method(os, 'platform', () => 'darwin')
  t.mock.method(fs, 'accessSync', () => {})
  const child = { stdin: new EventEmitter(), kill: t.mock.fn() }
  child.stdin.end = t.mock.fn()
  const exec = t.mock.method(childProcess, 'execFile', (path, args, options, done) => {
    queueMicrotask(() => respond(done, child))
    return child
  })
  return { exec, child }
}

test('no process for missing runtime, Linux, invalid or cancelled inputs', async t => {
  const { exec } = mockVision(t, () => {})
  assert.equal(goalSceneAvailable(), true)
  assert.deepEqual(await describeGoalScene({ frames: ['invalid'] }), failed)
  assert.deepEqual(await describeGoalScene({ frames, signal: AbortSignal.abort() }), failed)
  fs.accessSync.mock.mockImplementation(() => { throw new Error() })
  assert.equal(goalSceneAvailable(), false)
  fs.accessSync.mock.mockImplementation(() => {})
  os.platform.mock.mockImplementation(() => 'linux')
  assert.equal(goalSceneAvailable(), false)
  assert.deepEqual(await describeGoalScene({ frames }), { ok: false, error: 'model-unavailable' })
  assert.equal(exec.mock.callCount(), 0)
})

test('bounded direct invocation; compare labels and quoted text in both languages', async t => {
  const scenes = [
    scene([candidate('street'), candidate('car'), candidate('tree'), candidate('face')], [candidate('OPEN')]),
    scene([candidate('street'), candidate('bus'), candidate('tree', 0.5)], [candidate('FERMÉ')]),
  ]
  const { exec, child } = mockVision(t, done => done(null, JSON.stringify(scenes)))
  const signal = new AbortController().signal
  assert.deepEqual(await describeGoalScene({ frames, lang: 'fr', signal }), {
    ok: true, text: 'Interprétation incertaine. Sur les deux images : rue. Détecté seulement au début : voiture, texte « OPEN ». Détecté seulement à la fin : bus, texte « FERMÉ ».',
  })
  assert.deepEqual(await describeGoalScene({ frames, lang: 'en' }), {
    ok: true, text: 'Tentative interpretation. In both frames: street. Detected only at the start: car, text “OPEN”. Detected only at the end: bus, text “FERMÉ”.',
  })
  const [path, args, options] = exec.mock.calls[0].arguments
  assert.match(path, /^\/.*\/swift$/)
  assert.equal(args.length, 1)
  assert.match(args[0], /\/goal-local-scene\.swift$/)
  assert.deepEqual(options.env, { PATH: '/usr/bin:/bin' })
  assert.equal(options.shell, false)
  assert.equal(options.signal, signal)
  assert.equal(options.killSignal, 'SIGKILL')
  assert.ok(options.timeout > 0 && options.timeout <= 15_000)
  assert.ok(options.maxBuffer > 0 && options.maxBuffer <= 16_384)
  assert.deepEqual(child.stdin.end.mock.calls[0].arguments, [JSON.stringify(frames)])
})

test('no-scene for weak, unknown, long or unsafe detections', async t => {
  const weak = scene([candidate('sky', 0.59), candidate('person')], [candidate('weak', 0.79), candidate('a'.repeat(41))])
  mockVision(t, done => done(null, JSON.stringify([weak, scene([], [candidate('<img>'), candidate('a\nb')])])))
  assert.deepEqual(await describeGoalScene({ frames }), { ok: false, error: 'no-scene' })
})

test('abort during analysis discards even valid output', async t => {
  mockVision(t, done => done(null, JSON.stringify([scene([candidate('car')]), scene()])))
  const control = new AbortController()
  const pending = describeGoalScene({ frames, signal: control.signal })
  control.abort()
  assert.deepEqual(await pending, failed)
})

test('malformed output and process errors never expose raw data', async t => {
  const results = [[null, '{'], [null, '[{},{}]'], [new Error('private')]]
  mockVision(t, done => done(...results.shift()))
  for (let i = 0; i < 3; i++) assert.deepEqual(await describeGoalScene({ frames }), failed)
})

test('broken stdin terminates the child safely', async t => {
  const { child } = mockVision(t, (_, proc) => proc.stdin.emit('error', new Error('EPIPE')))
  assert.deepEqual(await describeGoalScene({ frames }), failed)
  assert.deepEqual(child.kill.mock.calls[0].arguments, ['SIGKILL'])
})

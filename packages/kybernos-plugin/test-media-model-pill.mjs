// The model pill of picture and video calls (media-model-pill.js): which call gets one, with which model, and that the host serves it.
//   node packages/kybernos-plugin/test-media-model-pill.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { answerOf, argsOf, kindOfModel, modelInAnswer, pillFor, pillText } from './media-model-pill.js'

const ICI = dirname(fileURLToPath(import.meta.url))
let n = 0
const ok = (name) => { n += 1; console.log('  ✓ ' + name) }

assert.equal(modelInAnswer('Made 1 picture with flux-klein (1024x1536), 0.0108 USD:\n- a.jpg'), 'flux-klein')
assert.equal(modelInAnswer('Made 3 pictures with bfl/flux-pro-1.1, 0.14 USD'), 'bfl/flux-pro-1.1')
assert.equal(modelInAnswer('Made a 5 s video with veo-3.1-fast, 0.50 USD'), 'veo-3.1-fast')
assert.equal(modelInAnswer('"x" is not a picture model of this account.'), null)
ok('the model named by a create_image / create_video answer, and none in a refusal')

assert.deepEqual(pillFor({ toolName: 'create_image', args: { prompt: 'p' }, answer: 'Made 1 picture with flux-klein (1024x1024), 0.01 USD' }), { model: 'flux-klein', kind: 'image' })
assert.deepEqual(pillFor({ toolName: 'create_image', args: { prompt: 'p', model: 'flux-3-image' }, answer: null }), { model: 'flux-3-image', kind: 'image' }, 'the asked model shows while the call runs')
assert.deepEqual(pillFor({ toolName: 'create_video', args: { prompt: 'p', model: 'kling-2.1' }, answer: null }), { model: 'kling-2.1', kind: 'video' })
assert.equal(pillFor({ toolName: 'create_image', args: { prompt: 'p' }, answer: null }), null, 'no model asked, no answer yet: no pill (no guess)')
ok('create_image / create_video: the asked model, else the answered one; video is told apart')

assert.deepEqual(pillFor({ toolName: 'subagent', args: { model: 'gemini-3-pro-image-preview', provider: 'google' }, answer: null }), { model: 'gemini-3-pro-image-preview', kind: 'image' })
assert.deepEqual(pillFor({ toolName: 'subagent', args: { model: 'nano-banana' } }), { model: 'nano-banana', kind: 'image' })
assert.deepEqual(pillFor({ toolName: 'subagent', args: { model: 'veo-3' } }), { model: 'veo-3', kind: 'video' })
assert.equal(pillFor({ toolName: 'subagent', args: { model: 'deepseek-v4.1-flash' } }), null, 'a text model gets no pill')
assert.equal(pillFor({ toolName: 'subagent', args: { model: 'claude-opus' } }), null)
assert.equal(pillFor({ toolName: 'subagent', args: {} }), null)
assert.equal(pillFor({ toolName: 'bash', args: { model: 'flux-klein' } }), null, 'any other tool: none')
ok('a subagent gets a pill only when started on a picture or video model')

assert.equal(kindOfModel('imagen-4'), 'image'); assert.equal(kindOfModel('gpt-image-1'), 'image'); assert.equal(kindOfModel('seedance-1-pro'), 'video')
assert.equal(kindOfModel('gemini-2.5-flash'), null); assert.equal(kindOfModel('muse-ember-1.1'), null); assert.equal(kindOfModel(''), null)
ok('model kinds by name')

assert.deepEqual(argsOf({ args: { chunks: ['{"prompt":"a",', '"model":"flux-klein"}'], sealed: true } }), { prompt: 'a', model: 'flux-klein' })
assert.deepEqual(argsOf({ args: () => ({ model: 'x' }) }), { model: 'x' })
assert.deepEqual(argsOf({ argsRaw: '{"model":"y"}' }), { model: 'y' })
assert.equal(argsOf({ args: { chunks: ['{"prompt":'] } }), null, 'arguments still streaming: unreadable, no throw')
assert.equal(answerOf({ content: [{ type: 'text', text: 'Made 1 picture with a' }, { type: 'image' }] }), 'Made 1 picture with a')
assert.equal(answerOf({}), null)
ok('DSH\'s call block is read in its three argument shapes, and its answer text')

assert.equal(pillText('bfl/flux-klein'), 'flux-klein'); assert.equal(pillText('x'.repeat(60)).length, 40)
ok('the pill shows the id without its provider, cut at 40 characters')

const index = readFileSync(join(ICI, 'index.js'), 'utf8')
assert.ok(index.includes("'/kybernos-technique/media-model-pill.js': ['media-model-pill.js', 'text/javascript; charset=utf-8']"), 'the host serves the module')
const client = readFileSync(join(ICI, 'client.js'), 'utf8')
assert.ok(client.includes("import('/kybernos-technique/media-model-pill.js')"), 'client.js imports it once')
const src = readFileSync(join(ICI, 'media-model-pill.js'), 'utf8')
assert.ok(/\[data-ds-theme-source="dark"\] \.kb-mm-pill\[data-kind="image"\]/.test(src) && /\.kb-mm-pill\[data-kind="image"\]\{background:#fde68a/.test(src), 'a light and a dark colour for each kind')
ok('served by the host, imported by client.js, coloured for light and dark')

console.log('\n' + n + ' checks passed')

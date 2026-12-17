import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildAgyPrompt, mountContext, originalOptions } from './agy-context.mjs'

const text = text => ({ type: 'text', text })
const user = (...content) => ({ role: 'user', source: { kind: 'user' }, content })
const providers = ['agy-local', 'claude-local']
const optsFor = (provider, ...messages) => ({ provider, model: 'example', sessionId: 'session', messages })
const opts = (...messages) => optsFor('agy-local', ...messages)
const id = 'sha256:' + '0'.repeat(64)
const data = Buffer.from('café')
const file = { type: 'file', attachment: { attachmentId: id, name: 'note.txt', bytes: data.length } }
const image = { type: 'image', attachment: { attachmentId: id, mediaType: 'image/png', bytes: 5, width: 10, height: 20 } }
const store = {
  async * readFileStream (ref) {
    assert.equal(ref, file.attachment)
    yield data.subarray(0, 4)
    yield data.subarray(4)
  },
  async readImageRequest (ref, target) {
    assert.equal(ref, image.attachment)
    assert.equal(target.width, 1280)
    assert.equal(target.maxImageBytes, 1048576)
    return { ...ref, data }
  }
}
const buildFor = (provider, ...parts) => buildAgyPrompt(optsFor(provider, user(...parts)), store)
const build = (...parts) => buildFor('agy-local', ...parts)

test('bounded direct history only; ignores historical attachments, reasoning, tools and notices', async () => {
  for (const provider of providers) {
    const local = (...messages) => optsFor(provider, ...messages)
    const past = Array.from({ length: 10 }, (_, i) => user(text(`turn ${i}`), file, image))
    const prompt = await buildAgyPrompt(local(...past,
      { role: 'assistant', source: { kind: 'model' }, content: [text('answer'), { type: 'reasoning', text: 'private' }] },
      { role: 'tool', content: [text('private')] }, { role: 'system', content: [text('private')] },
      user(text('now')), { ...user(text('private')), source: { kind: 'runtime-context', form: 'snapshot' } }), store)
    assert.deepEqual(prompt.at(-1), text('now'))
    assert.doesNotMatch(JSON.stringify(prompt), /private|note\.txt/)
    if (provider === 'agy-local') {
      assert.match(prompt[0].text, /turn 3[\s\S]*assistant: answer/)
      assert.doesNotMatch(JSON.stringify(prompt), /turn [012]/)
      assert.deepEqual(await buildAgyPrompt(local(user(text('a'.repeat(16000))), user(text('now'))), store), [text('now')])
    } else {
      assert.match(prompt[0].text, /turn 0[\s\S]*turn 9[\s\S]*assistant: answer/)
      const long = await buildAgyPrompt(local(user(text('a'.repeat(16000))), user(text('now'))), store)
      assert.equal(long.length, 2)
      assert.match(long[0].text, /user: a{16000}\n/)
      assert.deepEqual(long.at(-1), text('now'))
    }
  }
})

test('rejects stale, auxiliary, empty and oversized requests', async () => {
  for (const provider of providers) {
    const local = (...messages) => optsFor(provider, ...messages)
    const request = local(user(text('hello')))
    for (const patch of [{ purpose: 'title' }, { sessionId: '' }, { provider: 'other' }, { signal: AbortSignal.abort() }]) await assert.rejects(buildAgyPrompt({ ...request, ...patch }))
    for (const last of [{ role: 'tool' }, { role: 'assistant' }, { ...user(text('relay')), source: { kind: 'other' } }]) await assert.rejects(buildAgyPrompt(local(...request.messages, last)))
    await assert.rejects(buildFor(provider, text(' ')))
    await assert.rejects(buildFor(provider, text('a'.repeat(16001))))
    assert.equal((await buildFor(provider, text('a'.repeat(16000))))[0].text.length, 16000)
  }
})

test('ACP parts retain order; verified UTF-8 bytes and bounded request image only', async () => {
  for (const provider of providers) {
    const parts = await buildFor(provider, text('ask'), file, image)
    assert.deepEqual(parts[0], text('ask'))
    assert.match(parts[1].text, /note.txt.*café/)
    assert.deepEqual(parts[2], { type: 'image', data: data.toString('base64'), mimeType: 'image/png' })
    assert.ok(!JSON.stringify(parts).includes(id))
  }
})

test('no dropped attachments, raw error paths, offloaded or unsupported files', async () => {
  for (const provider of providers) {
    const local = (...messages) => optsFor(provider, ...messages)
    for (const part of [{ ...image, offloaded: true }, { type: 'audio' }, { ...file, attachment: { ...file.attachment, name: 'test.pdf' } }, { ...file, attachment: { ...file.attachment, bytes: 16001 } }]) await assert.rejects(buildFor(provider, text('ask'), part))
    for (const bytes of [Buffer.from('abc'), Buffer.alloc(5), Buffer.alloc(5, 255), Buffer.from('%PDF-'), Buffer.alloc(6)]) {
      await assert.rejects(buildAgyPrompt(local(user(file)), { async * readFileStream () { yield bytes } }))
    }
    await assert.rejects(buildAgyPrompt(local(user(file)), { async * readFileStream () { yield data; throw new Error('/private/path') } }), /^Error: Cannot read attachment/)
    await assert.rejects(buildAgyPrompt(local(user(image)), { async readImageRequest () { return { ...image.attachment, data, width: 5000 } } }))
    await assert.rejects(buildFor(provider, image, image, image))
    await assert.rejects(buildFor(provider, file, file, file, file, file))
    await assert.rejects(buildFor(provider, text('a'.repeat(15999)), file))
    await assert.rejects(buildFor(provider, text('[File "note.txt" (5 bytes, sha256:00000000): private]')))
  }
})

test('real Cordis waterfall: simultaneous lazy dispatches retain their own original blocks', { skip: !process.env.DSH_INSTALL_DIR }, async () => {
  const base = process.env.DSH_INSTALL_DIR + '/../'
  const { Context } = await import(base + 'cordis/lib/index.js')
  const { LlmRuntime } = await import(base + 'dsh-llm/lib/index.js')
  const ctx = new Context()
  const llm = new LlmRuntime(ctx)
  const detach = mountContext(ctx)
  const model = provider => ({ provider, id: 'example', name: 'test', inputModalities: ['text'] })
  const release = llm.registerAdapter(['agy-local', 'claude-local', 'other'], {
    providerInfo: id => ({ id, name: id }),
    providerRetryPolicy: () => ({ mode: 'normal', maxRetries: 0, retryableCodes: ['RATE_LIMIT'], initialDelayMs: 1000, maxDelayMs: 1000, jitterRatio: 0 }),
    async listModels (p) { return [model(p)] },
    async resolveModel (p) { return model(p) },
    async prepareCall (p) { return { model: model(p), stream: this.stream } },
    async * stream (request) {
      await Promise.resolve()
      assert.equal(request.messages[0].content[1].type, 'text')
      if (request.provider === 'other') assert.throws(() => originalOptions(request))
      else {
        const original = originalOptions(request)
        assert.equal(original.messages[0].content[1].type, 'file')
        assert.equal(original.messages[0].content[0].text, request.messages[0].content[0].text)
        if (request.provider === 'agy-local') assert.match((await buildAgyPrompt(request, store))[1].text, /café/)
      }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  })
  try {
    await Promise.all(['agy-local', 'agy-local', 'claude-local', 'other'].map(async (provider, i) => {
      const request = Object.freeze({ ...opts(user(text(`test ${i}`), file)), provider })
      const chunks = []
      const prepared = i % 2 ? await llm.prepareCall({ provider, model: request.model }) : null
      for await (const chunk of (prepared ?? llm).stream(request)) chunks.push(chunk)
      assert.equal(chunks.at(-1)?.reason.kind, 'stop', JSON.stringify(chunks))
      assert.equal(originalOptions(request), request)
    }))
  } finally { detach(); release() }
})

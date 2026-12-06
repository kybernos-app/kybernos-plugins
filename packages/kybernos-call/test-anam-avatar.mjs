// kybernos-call: unit tests for the Anam custom photo avatar adapter and the face a call asks for.
// All HTTP calls use an injected fake fetchImpl that copies the public Anam documentation; no external API is ever contacted, so
// these tests say nothing about how the real service answers.
//
//   node packages/kybernos-call/test-anam-avatar.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ANAM_API_BASE,
  MAX_PHOTO_BYTES,
  MIN_PHOTO_DIMENSION,
  createPhotoAvatar,
  deletePhotoAvatar,
  readImage,
  resolveCallAvatar,
  validateAvatarPhoto
} from './anam-avatar.mjs'
import { createCall } from './call-host.mjs'
import { createStore } from './call-store.mjs'
import { availableIds, providerById } from './providers.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const jsonRes = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
  json: async () => body
})

const KEY = 'anam_secret_key_1234'
const ID = '3f2b8c1e-9d4a-4f6b-8a2c-1e5d7b9a0c4f'
const uint = (n, bytes) => { const b = Buffer.alloc(bytes); b.writeUIntBE(n, 0, bytes); return b }
/** The first bytes of a PNG of that size: signature and IHDR. */
const png = (width, height, extra = 0) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), uint(13, 4), Buffer.from('IHDR'), uint(width, 4), uint(height, 4), Buffer.alloc(9 + extra)])
/** The first bytes of a JPEG of that size: SOI, an APP0 segment, then a progressive frame header. */
const jpeg = (width, height) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x06, 1, 2, 3, 4, 0xff, 0xc2, 0x00, 0x11, 0x08]), uint(height, 2), uint(width, 2), Buffer.alloc(12), Buffer.from([0xff, 0xd9])])

console.log('kybernos-call: Anam photo validation')
{
  const goodJpeg = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/jpeg', bytes: 250_000, userConsentConfirmed: true })
  assert.equal(goodJpeg.ok, true)

  const goodPngNearSquare = validateAvatarPhoto({ width: 1200, height: 1152, mimeType: 'IMAGE/PNG', bytes: 500_000, userConsentConfirmed: true })
  assert.equal(goodPngNearSquare.ok, true)
  ok('accepts square and near-square JPEG/PNG photos >= 1152x1152 within size cap with explicit user consent')

  const noConsent = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/jpeg', bytes: 100_000, userConsentConfirmed: false })
  assert.equal(noConsent.ok, false)
  assert.ok(noConsent.errors.some((e) => /consent/i.test(e)))

  const stringConsent = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/jpeg', bytes: 100_000, userConsentConfirmed: 'yes' })
  assert.equal(stringConsent.ok, false)
  ok('requires strict boolean userConsentConfirmed === true')

  const tooSmall = validateAvatarPhoto({ width: 1024, height: 1024, mimeType: 'image/jpeg', bytes: 100_000, userConsentConfirmed: true })
  assert.equal(tooSmall.ok, false)
  assert.ok(tooSmall.errors.some((e) => new RegExp(String(MIN_PHOTO_DIMENSION)).test(e)))

  const nonSquare = validateAvatarPhoto({ width: 1920, height: 1152, mimeType: 'image/jpeg', bytes: 100_000, userConsentConfirmed: true })
  assert.equal(nonSquare.ok, false)
  assert.ok(nonSquare.errors.some((e) => /square|aspect/i.test(e)))
  ok('rejects under-resolution (< 1152px) and non-square photos')

  const badMime = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/webp', bytes: 100_000, userConsentConfirmed: true })
  assert.equal(badMime.ok, false)

  const svgMime = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/svg+xml', bytes: 100_000, userConsentConfirmed: true })
  assert.equal(svgMime.ok, false)

  const emptyBytes = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/png', bytes: 0, userConsentConfirmed: true })
  assert.equal(emptyBytes.ok, false)

  assert.equal(MAX_PHOTO_BYTES, 4_500_000, 'the documented cap')
  const tooBig = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/png', bytes: MAX_PHOTO_BYTES + 1, userConsentConfirmed: true })
  assert.equal(tooBig.ok, false)
  ok('rejects unsupported MIME types, empty files, and photos over 4.5 MB')

  assert.deepEqual(readImage(png(1200, 1152)), { mimeType: 'image/png', width: 1200, height: 1152 })
  assert.deepEqual(readImage(jpeg(1600, 1500)), { mimeType: 'image/jpeg', width: 1600, height: 1500 })
  for (const junk of [Buffer.from('<html><script>x</script></html>'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]), png(1200, 1200).subarray(0, 20), Buffer.alloc(0), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])]) {
    assert.equal(readImage(junk), null)
  }
  ok('reads the type and size of a photo from its bytes')
}

console.log('kybernos-call: Anam createPhotoAvatar & deletePhotoAvatar')
{
  let called = 0
  const spyFetch = async () => { called += 1; return jsonRes(201, { id: ID }) }
  const create = (over = {}) => createPhotoAvatar({ apiKey: KEY, name: 'Studio Host', photoBuffer: jpeg(1200, 1200), mimeType: 'image/jpeg', userConsentConfirmed: true, fetchImpl: spyFetch, ...over })

  assert.equal((await create({ userConsentConfirmed: false })).ok, false)
  assert.equal((await create({ apiKey: '' })).ok, false)
  assert.equal(called, 0, 'never contacts the API without consent and a key')
  ok('refuses upload before network call when consent or API key is missing')

  const refused = [
    ['HTML declared as PNG', { photoBuffer: Buffer.from('<html>hello</html>'), mimeType: 'image/png' }],
    ['JPEG declared as PNG', { mimeType: 'image/png' }],
    ['too small, no size given', { photoBuffer: jpeg(800, 800) }],
    ['not square, no size given', { photoBuffer: png(2400, 1152), mimeType: 'image/png' }],
    ['a claimed size does not count', { photoBuffer: jpeg(100, 100), width: 2000, height: 2000 }],
    ['over 4.5 MB', { photoBuffer: png(1200, 1200, MAX_PHOTO_BYTES), mimeType: 'image/png' }],
    ['a name under 3 characters', { name: 'A' }],
    ['a name over 50 characters', { name: 'x'.repeat(51) }]
  ]
  for (const [what, over] of refused) assert.equal((await create(over)).ok, false, what)
  assert.equal(called, 0, 'nothing refused reaches the API')
  ok('refuses what is not a large enough square photo, or a name Anam would refuse, before any upload')

  const seen = []
  const created = await create({ fetchImpl: async (url, init) => { seen.push({ url, init }); return jsonRes(201, { id: ID }) } })
  assert.deepEqual(created, { ok: true, avatarId: ID, provider: 'anam' })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, ANAM_API_BASE + '/avatars')
  assert.equal(seen[0].init.method, 'POST')
  assert.equal(seen[0].init.headers.authorization, 'Bearer ' + KEY)
  assert.deepEqual([...seen[0].init.body.keys()].sort(), ['displayName', 'imageFile'])
  assert.equal(seen[0].init.body.get('displayName'), 'Studio Host')
  assert.equal(seen[0].init.body.get('imageFile').type, 'image/jpeg')
  const unnamed = await create({ name: undefined, fetchImpl: async (url, init) => { seen.push({ url, init }); return jsonRes(201, { id: ID }) } })
  assert.equal(unnamed.ok, true)
  const defaultName = seen[1].init.body.get('displayName')
  assert.ok(defaultName.length >= 3 && defaultName.length <= 50)
  ok('sends displayName and imageFile, and returns { avatarId, provider: "anam" }')

  for (const body of [{}, { id: '..' }, { id: 'not-a-uuid' }, { avatarId: ID }]) assert.equal((await create({ fetchImpl: async () => jsonRes(201, body) })).ok, false, JSON.stringify(body))
  const apiFail = await create({ fetchImpl: async () => jsonRes(401, { message: 'invalid key ' + KEY }) })
  assert.equal(apiFail.ok, false)
  assert.equal(apiFail.status, 401)
  assert.equal(JSON.stringify(apiFail).includes(KEY), false, 'never leaks API key')
  const netFail = await create({ fetchImpl: async () => { throw new Error('network offline') } })
  assert.equal(netFail.ok, false)
  assert.match(netFail.error, /network offline/)
  ok('handles API and network errors cleanly, without a made-up id and without leaking the API key')

  const delSeen = []
  const record = async (url, init) => { delSeen.push({ url, init }); return jsonRes(200, { message: 'deleted' }) }
  const deleted = await deletePhotoAvatar({ apiKey: KEY, avatarId: ID, fetchImpl: record })
  assert.deepEqual(deleted, { ok: true, deleted: true, avatarId: ID, provider: 'anam' })
  assert.equal(delSeen[0].url, `${ANAM_API_BASE}/avatars/${ID}?hard=true`, 'deleting a person’s photo purges it')
  assert.equal(delSeen[0].init.method, 'DELETE')
  assert.equal(delSeen[0].init.headers.authorization, 'Bearer ' + KEY)
  await deletePhotoAvatar({ apiKey: KEY, avatarId: ID, hard: false, fetchImpl: record })
  assert.equal(delSeen[1].url, `${ANAM_API_BASE}/avatars/${ID}`)

  for (const avatarId of ['..', '.', '...', '../other', 'anam-av-991', '', null, ID + '/..']) {
    assert.equal((await deletePhotoAvatar({ apiKey: KEY, avatarId, fetchImpl: spyFetch })).ok, false, String(avatarId))
  }
  assert.equal(called, 0, 'only a UUID ever reaches the URL')
  const inUse = await deletePhotoAvatar({ apiKey: KEY, avatarId: ID, fetchImpl: async () => jsonRes(409, { message: 'avatar has active personas' }) })
  assert.deepEqual([inUse.ok, inUse.status], [false, 409])
  ok('hard-deletes by UUID only, and reports a refusal')
}

console.log('kybernos-call: resolveCallAvatar fallback logic')
{
  const voice = (reason) => ({ provider: 'none', avatarId: null, mode: 'voice', reason })
  const cases = [
    [{ preferredProvider: 'none', avatarId: 'av-1', apiKey: 'key12345' }, voice('voice-only')],
    [{ preferredProvider: 'anam', avatarId: 'av-1', apiKey: 'key12345' }, { provider: 'anam', avatarId: 'av-1', mode: 'video', reason: 'configured' }],
    [{ preferredProvider: 'anam', avatarId: 'av-1', apiKey: 'key12345', budgetLow: true }, voice('budget-low')],
    [{ preferredProvider: 'anam', avatarId: '', apiKey: 'key12345' }, voice('no-avatar')],
    [{ preferredProvider: 'anam', avatarId: '..', apiKey: 'key12345' }, voice('no-avatar')],
    [{ preferredProvider: 'anam', apiKey: 'key12345', env: { ANAM_AVATAR_ID: '.' } }, voice('no-avatar')],
    [{ preferredProvider: 'anam', avatarId: 'av-1', apiKey: '' }, voice('no-key')],
    [{ preferredProvider: 'liveavatar', avatarId: 'wayne', apiKey: 'la_12345', budgetLow: true }, voice('budget-low')],
    [{ preferredProvider: 'liveavatar', avatarId: 'wayne', apiKey: 'la_12345' }, { provider: 'liveavatar', avatarId: 'wayne', mode: 'video', reason: 'configured' }]
  ]
  for (const [input, expected] of cases) assert.deepEqual(resolveCallAvatar(input), expected, JSON.stringify(input))
  ok('falls back cleanly to voice-only (none) when budgetLow, missing or unusable avatarId, or missing key')
}

console.log('kybernos-call: Anam is not offered, and a call gets the face it may have')
{
  const anam = providerById('anam')
  assert.equal(anam.slot, 'face')
  assert.equal(anam.available, false, 'never run against the real service: not offered')
  assert.deepEqual(anam.fields, [])
  assert.equal(availableIds('face').includes('anam'), false)
  ok('Settings does not offer Anam')

  const home = mkdtempSync(join(tmpdir(), 'kybernos-call-anam-'))
  try {
    mkdirSync(join(home, 'kybernos'), { recursive: true })
    const lines = 'LIVEKIT_URL=wss://lk.example.test\nLIVEKIT_API_KEY=APIkey\nLIVEKIT_API_SECRET=0123456789abcdefghij0123456789\n'
    writeFileSync(join(home, 'kybernos', 'livekit.env'), lines + 'ANAM_API_KEY=anam_test_secret_123\nANAM_AVATAR_ID=av-default\nLIVEAVATAR_API_KEY=la_test_secret_123\nLIVEAVATAR_AVATAR_ID=wayne\n')
    const store = createStore({ dshHome: async () => home, env: {} })
    assert.equal((await store.writeSettings({ use: { face: 'anam' } })).ok, false)
    const call = createCall({ dshHome: async () => home, env: {}, store })
    await store.writeSettings({ use: { face: 'liveavatar' } }) // the app default face is the Kybernos one now: this test is about the LiveAvatar chain
    assert.equal((await call.status()).provider, 'liveavatar')
    const face = async (host, body) => {
      const out = await host.mint({ room: 'room-1', mode: 'video', agent: false, ...body })
      assert.equal(out.ok, true)
      return [out.meta.mode, out.meta.avatarProvider, out.meta.avatarId]
    }
    const silent = ['voice', 'none', undefined]
    assert.deepEqual(await face(call, {}), ['video', undefined, undefined], 'nothing asked: the worker uses its own settings')
    assert.deepEqual(await face(call, { avatarProvider: 'none' }), silent, 'no face asked: LiveAvatar must not run')
    assert.deepEqual(await face(call, { avatarProvider: 'none', avatarId: 'per-call' }), silent)
    assert.deepEqual(await face(call, { budgetLow: true }), silent)
    assert.deepEqual(await face(call, { avatarId: 'per-call' }), ['video', 'liveavatar', 'per-call'])
    assert.deepEqual(await face(call, { avatarProvider: 'liveavatar' }), ['video', 'liveavatar', 'wayne'])
    assert.deepEqual(await face(call, { avatarProvider: 'anam', avatarId: ID }), silent, 'a provider that is not offered never starts, and no other one is billed in its place')
    await store.writeSettings({ use: { face: 'none' } })
    assert.deepEqual((await face(call, { avatarProvider: 'liveavatar' }))[0], 'voice', '"No face" is a choice')
    await store.writeSettings({ use: { face: 'liveavatar' } })
    ok('no face when none is asked or the budget is low, and never a provider that is not offered')

    // What the host does once Anam is offered: the same checks, with the provider declared usable.
    const offered = createCall({ dshHome: async () => home, env: {}, store, faceUsable: () => true })
    assert.deepEqual(await face(offered, { avatarProvider: 'anam', avatarId: ID }), ['video', 'anam', ID])
    assert.deepEqual(await face(offered, { avatarProvider: 'anam' }), ['video', 'anam', 'av-default'])
    assert.deepEqual(await face(offered, { avatarProvider: 'anam', budgetLow: true }), silent)
    ok('an offered provider gets the call’s own avatar id, and voice-only when the budget is low')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

console.log('\n' + pass + ' tests passed')

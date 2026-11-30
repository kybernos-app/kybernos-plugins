// kybernos-call: unit tests for the Anam custom photo avatar adapter and host wiring.
// All HTTP calls use an injected fake fetchImpl; no external API is ever contacted.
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
  resolveCallAvatar,
  validateAvatarPhoto
} from './anam-avatar.mjs'
import { createCall } from './call-host.mjs'
import { createStore } from './call-store.mjs'
import { availableIds, isConfigured, providerById } from './providers.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const jsonRes = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
  json: async () => body
})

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

  const tooBig = validateAvatarPhoto({ width: 1152, height: 1152, mimeType: 'image/png', bytes: MAX_PHOTO_BYTES + 1, userConsentConfirmed: true })
  assert.equal(tooBig.ok, false)
  ok('rejects unsupported MIME types, empty files, and oversized photos')
}

console.log('kybernos-call: Anam createPhotoAvatar & deletePhotoAvatar')
{
  let called = 0
  const spyFetch = async () => { called += 1; return jsonRes(200, { id: 'should-not-run' }) }

  const refusedConsent = await createPhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    name: 'Host Portrait',
    photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: 'image/jpeg',
    userConsentConfirmed: false,
    fetchImpl: spyFetch
  })
  assert.equal(refusedConsent.ok, false)
  assert.equal(called, 0, 'never contacts API without userConsentConfirmed === true')

  const missingKey = await createPhotoAvatar({
    apiKey: '',
    name: 'Host Portrait',
    photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: 'image/jpeg',
    userConsentConfirmed: true,
    fetchImpl: spyFetch
  })
  assert.equal(missingKey.ok, false)
  assert.equal(called, 0)
  ok('refuses upload before network call when consent or API key is missing')

  const seen = []
  const created = await createPhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    name: 'Studio Host',
    photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    mimeType: 'image/jpeg',
    width: 1200,
    height: 1200,
    userConsentConfirmed: true,
    fetchImpl: async (url, init) => {
      seen.push({ url, init })
      return jsonRes(201, { id: 'anam-av-991' })
    }
  })
  assert.equal(created.ok, true)
  assert.equal(created.avatarId, 'anam-av-991')
  assert.equal(created.provider, 'anam')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, ANAM_API_BASE + '/avatars')
  assert.equal(seen[0].init.method, 'POST')
  assert.equal(seen[0].init.headers.authorization, 'Bearer anam_secret_key_1234')
  ok('creates a custom photo avatar and returns { avatarId, provider: "anam" }')

  const apiFail = await createPhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    name: 'Studio Host',
    photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: 'image/jpeg',
    userConsentConfirmed: true,
    fetchImpl: async () => jsonRes(401, { message: 'invalid key' })
  })
  assert.equal(apiFail.ok, false)
  assert.equal(apiFail.status, 401)
  assert.equal(JSON.stringify(apiFail).includes('anam_secret_key_1234'), false, 'never leaks API key')

  const netFail = await createPhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    name: 'Studio Host',
    photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: 'image/jpeg',
    userConsentConfirmed: true,
    fetchImpl: async () => { throw new Error('network offline') }
  })
  assert.equal(netFail.ok, false)
  assert.match(netFail.error, /network offline/)
  ok('handles API and network errors cleanly without leaking the API key')

  const delSeen = []
  const deleted = await deletePhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    avatarId: 'anam-av-991',
    fetchImpl: async (url, init) => {
      delSeen.push({ url, init })
      return jsonRes(204)
    }
  })
  assert.equal(deleted.ok, true)
  assert.equal(deleted.deleted, true)
  assert.equal(deleted.avatarId, 'anam-av-991')
  assert.equal(deleted.provider, 'anam')
  assert.equal(delSeen[0].url, ANAM_API_BASE + '/avatars/anam-av-991')
  assert.equal(delSeen[0].init.method, 'DELETE')
  assert.equal(delSeen[0].init.headers.authorization, 'Bearer anam_secret_key_1234')

  const badId = await deletePhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    avatarId: '../other',
    fetchImpl: spyFetch
  })
  assert.equal(badId.ok, false)
  assert.equal(called, 0, 'rejects path traversal avatarId before calling fetch')

  const notFound = await deletePhotoAvatar({
    apiKey: 'anam_secret_key_1234',
    avatarId: 'missing-id',
    fetchImpl: async () => jsonRes(404, { message: 'not found' })
  })
  assert.equal(notFound.ok, false)
  assert.equal(notFound.status, 404)
  ok('deletes a custom photo avatar in one call and validates avatarId safely')
}

console.log('kybernos-call: resolveCallAvatar fallback logic')
{
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'none', avatarId: 'anam-av-1', apiKey: 'key12345', budgetLow: false }),
    { provider: 'none', avatarId: null, mode: 'voice', reason: 'voice-only' }
  )
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'anam', avatarId: 'anam-av-1', apiKey: 'key12345', budgetLow: false }),
    { provider: 'anam', avatarId: 'anam-av-1', mode: 'video', reason: 'configured' }
  )
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'anam', avatarId: 'anam-av-1', apiKey: 'key12345', budgetLow: true }),
    { provider: 'none', avatarId: null, mode: 'voice', reason: 'budget-low' }
  )
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'anam', avatarId: '', apiKey: 'key12345', budgetLow: false }),
    { provider: 'none', avatarId: null, mode: 'voice', reason: 'no-avatar' }
  )
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'anam', avatarId: 'anam-av-1', apiKey: '', budgetLow: false }),
    { provider: 'none', avatarId: null, mode: 'voice', reason: 'no-key' }
  )
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'liveavatar', avatarId: 'wayne', apiKey: 'la_12345', budgetLow: true }),
    { provider: 'none', avatarId: null, mode: 'voice', reason: 'budget-low' }
  )
  assert.deepEqual(
    resolveCallAvatar({ preferredProvider: 'liveavatar', avatarId: 'wayne', apiKey: 'la_12345', budgetLow: false }),
    { provider: 'liveavatar', avatarId: 'wayne', mode: 'video', reason: 'configured' }
  )
  ok('falls back cleanly to voice-only (none) when budgetLow, missing avatarId, or missing key')
}

console.log('kybernos-call: providers catalog & call-host wiring')
{
  const anam = providerById('anam')
  assert.ok(anam !== null)
  assert.equal(anam.slot, 'face')
  assert.equal(anam.available, true)
  assert.equal(anam.customPhoto, true)
  assert.equal(anam.perCallAvatarId, true)
  assert.ok(availableIds('face').includes('anam'))
  assert.ok(availableIds('face').includes('none'))
  assert.ok(availableIds('face').includes('liveavatar'))
  assert.equal(isConfigured(anam, {}), false)
  assert.equal(isConfigured(anam, { ANAM_API_KEY: { set: true } }), true)
  ok('providers.mjs exposes anam as available custom photo avatar provider with ANAM_API_KEY')

  const home = mkdtempSync(join(tmpdir(), 'kybernos-call-anam-'))
  try {
    mkdirSync(join(home, 'kybernos'), { recursive: true })
    writeFileSync(
      join(home, 'kybernos', 'livekit.env'),
      'LIVEKIT_URL=wss://lk.example.test\nLIVEKIT_API_KEY=APIkey\nLIVEKIT_API_SECRET=0123456789abcdefghij0123456789\nANAM_API_KEY=anam_test_secret_123\nANAM_AVATAR_ID=av-default\n'
    )
    const store = createStore({ dshHome: async () => home, env: {} })
    await store.writeSettings({ use: { face: 'anam' } })
    const call = createCall({ dshHome: async () => home, env: {}, store })

    const st = await call.status()
    assert.equal(st.provider, 'anam')
    assert.equal(st.avatar, 'av-default')
    assert.equal(st.sandbox, false)

    const minted = await call.mint({ room: 'anam-room-1', mode: 'video', avatarId: 'av-custom-per-call', agent: false })
    assert.equal(minted.ok, true)
    assert.equal(minted.meta.mode, 'video')
    assert.equal(minted.meta.avatarProvider, 'anam')
    assert.equal(minted.meta.avatarId, 'av-custom-per-call')

    const lowBudget = await call.mint({ room: 'anam-room-2', mode: 'video', avatarId: 'av-custom-per-call', budgetLow: true, agent: false })
    assert.equal(lowBudget.ok, true)
    assert.equal(lowBudget.meta.mode, 'voice')
    assert.equal(lowBudget.meta.avatarProvider, 'none')
    ok('call-host.mjs wires anam status, per-call avatarId dispatch metadata, and budgetLow voice-only fallback')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

console.log('\n' + pass + ' tests passed')

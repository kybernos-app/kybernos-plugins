// kybernos-call: an agent's photo face at Anam (call-admin.mjs photoFace over call-store.mjs, anam-avatar.mjs underneath).
// A fake fetch stands for Anam: no real account is ever contacted, so the real creation at Anam is NOT tested here.
//
//   node packages/kybernos-call/test-photo-face.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAdmin } from './call-admin.mjs'
import { createStore } from './call-store.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const home = mkdtempSync(join(tmpdir(), 'kybernos-call-photo-face-'))
const AVATAR = '3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a6b'
const KEY = 'anam_' + 'k'.repeat(30)

// A PNG header that says 1152 × 1152 (anam-avatar.mjs reads the size from the bytes), and a too small one.
const png = (w, h) => {
  const b = Buffer.alloc(64)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'latin1')
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return 'data:image/png;base64,' + b.toString('base64')
}

const calls = []
let answer = () => ({ status: 200, body: { id: AVATAR } })
const fakeFetch = async (url, init) => {
  calls.push({ url: String(url), method: init.method, auth: init.headers.authorization, body: init.body })
  const a = answer(String(url), init)
  return { status: a.status, text: async () => JSON.stringify(a.body ?? {}) }
}

try {
  const store = createStore({ dshHome: async () => home, now: () => '2026-12-07T12:00:00.000Z' })
  const admin = createAdmin({ store, services: {}, call: {}, env: {}, fetch: fakeFetch })

  console.log('kybernos-call photo face: no key')
  let r = await admin.photoFace({ action: 'status', agent: 'kaby' })
  assert.deepEqual([r.ok, r.hasKey, r.face], [true, false, null])
  assert.match(r.price.fr, /0,16 \$/)
  r = await admin.photoFace({ action: 'create', agent: 'kaby', consent: true, photo: png(1152, 1152), name: 'Kaby' })
  assert.deepEqual([r.ok, r.code], [false, 'no-key'])
  assert.equal(calls.length, 0)
  ok('without an Anam key nothing is created and nothing is sent; the status says so, with Anam’s price')

  await store.writeKeys({ ANAM_API_KEY: KEY })
  assert.equal((await admin.everything()).keyServices.find((p) => p.id === 'anam').configured, true)
  ok('the Anam key is kept with the call keys and listed for Your keys (not as a call block)')

  console.log('kybernos-call photo face: consent')
  for (const consent of [undefined, false, 'yes', 1]) {
    r = await admin.photoFace({ action: 'create', agent: 'kaby', consent, photo: png(1152, 1152), name: 'Kaby' })
    assert.deepEqual([r.ok, r.code], [false, 'consent'], String(consent))
  }
  assert.equal(calls.length, 0)
  assert.equal(existsSync(join(home, 'kybernos/kybernos-call/faces.json')), false)
  ok('without the person’s explicit consent (true, nothing else) no photo leaves the machine and nothing is kept')

  console.log('kybernos-call photo face: the picture')
  r = await admin.photoFace({ action: 'create', agent: 'kaby', consent: true, photo: 'https://example.com/me.png', name: 'Kaby' })
  assert.deepEqual([r.ok, r.code], [false, 'photo'])
  r = await admin.photoFace({ action: 'create', agent: 'kaby', consent: true, photo: png(1024, 1024), name: 'Kaby' })
  assert.deepEqual([r.ok, r.code], [false, 'photo'])
  assert.match(r.error, /1152/)
  assert.equal(calls.length, 0)
  ok('an address or a picture under 1152 px is refused before anything is sent')

  console.log('kybernos-call photo face: creation (fake Anam)')
  r = await admin.photoFace({ action: 'create', agent: 'kaby', consent: true, photo: png(1152, 1152), name: 'Kaby' })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.face, { provider: 'anam', avatarId: AVATAR, name: 'Kaby', createdAt: '2026-12-07T12:00:00.000Z' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.anam.ai/v1/avatars')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].auth, 'Bearer ' + KEY)
  assert.equal(calls[0].body.get('displayName'), 'Kaby · Kybernos')
  const saved = readFileSync(join(home, 'kybernos/kybernos-call/faces.json'), 'utf8')
  assert.equal(saved.includes(KEY), false)
  assert.equal(saved.includes('base64'), false)
  assert.equal(statSync(join(home, 'kybernos/kybernos-call/faces.json')).mode & 0o777, 0o600)
  assert.deepEqual((await admin.photoFace({ action: 'status', agent: 'kaby' })).face.avatarId, AVATAR)
  ok('with the key and the consent the portrait is sent once; only the face id is kept (0600, no key, no photo)')
  r = await admin.photoFace({ action: 'create', agent: 'kaby', consent: true, photo: png(1152, 1152), name: 'Kaby' })
  assert.deepEqual([r.ok, r.code, calls.length], [false, 'exists', 1])
  assert.equal((await admin.photoFace({ action: 'status', agent: 'other-agent' })).face, null)
  ok('one face per agent: a second one is refused until the first is deleted; another agent has none')

  console.log('kybernos-call photo face: deletion')
  answer = () => ({ status: 409, body: { message: 'avatar is used by a persona' } })
  r = await admin.photoFace({ action: 'delete', agent: 'kaby' })
  assert.deepEqual([r.ok, r.code], [false, 'provider'])
  assert.match(r.error, /persona/)
  assert.equal((await admin.photoFace({ action: 'status', agent: 'kaby' })).face.avatarId, AVATAR)
  ok('a deletion Anam refuses keeps the face here and says why')
  answer = () => ({ status: 204, body: null })
  r = await admin.photoFace({ action: 'delete', agent: 'kaby' })
  assert.deepEqual([r.ok, r.face], [true, null])
  const del = calls[calls.length - 1]
  assert.equal(del.url, 'https://api.anam.ai/v1/avatars/' + AVATAR + '?hard=true')
  assert.equal(del.method, 'DELETE')
  assert.equal((await admin.photoFace({ action: 'status', agent: 'kaby' })).face, null)
  ok('« Delete this face » deletes it at Anam for good (hard), then forgets it here')
  answer = () => ({ status: 200, body: { id: AVATAR } })
  assert.equal((await admin.photoFace({ action: 'create', agent: 'kaby', consent: true, photo: png(1152, 1152), name: 'Kaby' })).ok, true)
  answer = () => ({ status: 404, body: { message: 'not found' } })
  assert.equal((await admin.photoFace({ action: 'delete', agent: 'kaby' })).ok, true)
  assert.equal((await admin.photoFace({ action: 'delete', agent: 'kaby' })).code, 'no-face')
  ok('a face already gone at Anam is forgotten here; deleting nothing says so')
  await store.writeKeys({ ANAM_API_KEY: '' })
  answer = () => ({ status: 200, body: { id: AVATAR } })
  await store.setFace('kaby', { avatarId: AVATAR, name: 'Kaby' })
  const before = calls.length
  assert.deepEqual([(await admin.photoFace({ action: 'delete', agent: 'kaby' })).code, calls.length], ['no-key', before])
  assert.equal((await admin.photoFace({ action: 'bogus', agent: 'kaby' })).ok, false)
  assert.equal((await admin.photoFace({ action: 'status', agent: '../x' })).ok, false)
  ok('without the key a face cannot be deleted at Anam (it stays listed); a bad action or agent is refused')
} finally {
  rmSync(home, { recursive: true, force: true })
}
console.log('\nkybernos-call photo face: ' + pass + ' checks (fake Anam only: the real creation is not tested)')

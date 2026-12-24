// The file a setup travels in (setup-pack.mjs): written and read back, sealed, cut in parts, and refused when it is not what it says.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { joinSetup, openSetup, readHeader, setupPath, splitSetup, writeSetup } from './setup-pack.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-setup-pack-'))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const entry = (path, bytes) => ({ path, bytes, size: bytes.length, sha256: sha(bytes) })
let n = 0
const fresh = () => join(root, 'd' + String(n += 1))
const refused = async (code, run) => { await assert.rejects(run, (e) => { assert.equal(e.code, code); return true }) }
let checks = 0
const test = async (name, run) => { await run(); checks += 1; console.log('  ok  ' + name) }

const big = randomBytes(3 * 1024 * 1024 + 17)
const bigFile = join(root, 'big.bin')
writeFileSync(bigFile, big)
const entries = [entry('teams/shop/kyber.yml', Buffer.from('id: shop\n')), entry('data/empty.json', Buffer.alloc(0)), { path: 'dbs/a/db.sqlite', abs: bigFile, size: big.length, sha256: sha(big) }, entry('data/last.json', Buffer.alloc(0))]
const manifest = { from: { name: 'Mac' }, items: [] }

try {
  for (const passphrase of [undefined, 'a long passphrase é']) {
    await test((passphrase ? 'sealed' : 'plain') + ': what is written is read back, byte for byte', async () => {
      const file = join(root, 'x' + String(n += 1) + '.kybernos')
      await writeSetup({ file, manifest, entries, passphrase })
      if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0)
      assert.equal((await readHeader(file)).sealed, passphrase !== undefined)
      const dir = fresh()
      const m = await openSetup({ file, dir, passphrase })
      assert.equal(m.from.name, 'Mac')
      assert.equal(readFileSync(join(dir, 'teams/shop/kyber.yml'), 'utf8'), 'id: shop\n')
      assert.ok(readFileSync(join(dir, 'dbs/a/db.sqlite')).equals(big))
      assert.equal(statSync(join(dir, 'data/empty.json')).size, 0)
      assert.equal(statSync(join(dir, 'data/last.json')).size, 0)
    })
  }
  const sealed = join(root, 'sealed.kybernos')
  await writeSetup({ file: sealed, manifest, entries, passphrase: 'a long passphrase' })
  await test('a sealed file says nothing of what it holds, and wants the right passphrase', async () => {
    assert.equal(readFileSync(sealed).includes('teams/shop'), false)
    await refused('passphrase_needed', () => openSetup({ file: sealed, dir: fresh() }))
    const dir = fresh()
    await refused('passphrase_wrong', () => openSetup({ file: sealed, dir, passphrase: 'another passphrase' }))
    assert.equal(existsSync(dir), false)
  })
  await test('the same passphrase typed with composed or separate accents opens it', async () => {
    const file = join(root, 'nfd.kybernos')
    await writeSetup({ file, manifest, entries: [], passphrase: 'mot de passe été' })
    await openSetup({ file, dir: fresh(), passphrase: 'mot de passe été'.normalize('NFD') })
  })
  await test('altered, cut, reordered or lengthened: refused, and nothing is left behind', async () => {
    const whole = readFileSync(sealed)
    const head = (await readHeader(sealed)).start
    const one = 4 + whole.readUInt32BE(head)
    const cases = {
      altered: () => { const b = Buffer.from(whole); b[b.length - 100] ^= 1; return b },
      cut: () => whole.subarray(0, whole.length - 5),
      'cut at a frame': () => whole.subarray(0, head + one),
      swapped: () => Buffer.concat([whole.subarray(0, head), whole.subarray(head + one, head + 2 * one), whole.subarray(head, head + one), whole.subarray(head + 2 * one)]),
      longer: () => Buffer.concat([whole, Buffer.alloc(40)]),
    }
    for (const [name, make] of Object.entries(cases)) {
      const file = join(root, name + '.kybernos')
      writeFileSync(file, make())
      const dir = fresh()
      await assert.rejects(() => openSetup({ file, dir, passphrase: 'a long passphrase' }), (e) => ['damaged', 'passphrase_wrong'].includes(e.code), name)
      assert.equal(existsSync(dir), false, name)
    }
    const plainFile = join(root, 'plain.kybernos')
    await writeSetup({ file: plainFile, manifest, entries })
    writeFileSync(plainFile, readFileSync(plainFile).subarray(0, -2000))
    await refused('damaged', () => openSetup({ file: plainFile, dir: fresh() }))
  })
  await test('what is not a setup, or is newer, is said as such', async () => {
    const file = join(root, 'no.kybernos')
    writeFileSync(file, 'hello')
    await refused('not_a_setup', () => openSetup({ file, dir: fresh() }))
    writeFileSync(file, 'KYBERNOS-SETUP\n{"v":2}\n')
    await refused('newer_version', () => openSetup({ file, dir: fresh() }))
    writeFileSync(file, 'KYBERNOS-SETUP\n{"v":1,"sealed":true,"salt":"AAAAAAAAAAAAAAAAAAAAAA==","N":1073741824,"r":8,"p":1}\n')
    await refused('not_a_setup', () => openSetup({ file, dir: fresh(), passphrase: 'x' }))
  })
  await test('a hand-made file cannot write outside its folder, nor say a wrong size', async () => {
    const make = (files, bytes) => {
      const m = Buffer.from(JSON.stringify({ format: 'kybernos-setup/1', files }))
      const len = Buffer.alloc(4); len.writeUInt32BE(m.length)
      const file = join(root, 'hand' + String(n += 1))
      writeFileSync(file, Buffer.concat([Buffer.from('KYBERNOS-SETUP\n{"v":1,"sealed":false}\n'), gzipSync(Buffer.concat([len, m, bytes]))]))
      return file
    }
    const b = Buffer.from('x')
    const f = (path, more = {}) => ({ path, size: 1, sha256: sha(b), ...more })
    for (const path of ['../a', 'teams/../../a', '/etc/a', 'teams/.hidden/a', 'other/a', 'teams/a\\b', 'teams', 'C:/a', 'teams/a:b']) {
      assert.equal(setupPath(path), false, path)
      await refused('damaged', () => openSetup({ file: make([f(path)], b), dir: fresh() }))
    }
    await refused('damaged', () => openSetup({ file: make([f('data/a'), f('data/A')], Buffer.from('xx')), dir: fresh() }))
    await refused('damaged', () => openSetup({ file: make([f('data/a', { sha256: sha('y') })], b), dir: fresh() }))
    await refused('damaged', () => openSetup({ file: make([f('data/a')], Buffer.from('xx')), dir: fresh() }))
    await refused('too_large', () => openSetup({ file: make([f('data/a', { size: 2 ** 40 })], b), dir: fresh() }))
  })
  await test('a file that changes while it is packed stops the packing', async () => {
    const abs = join(root, 'moving')
    writeFileSync(abs, 'one')
    const e = { path: 'data/m', abs, size: 3, sha256: sha('one') }
    appendFileSync(abs, 'more')
    const file = join(root, 'moving.kybernos')
    await refused('changed', () => writeSetup({ file, manifest, entries: [e] }))
    assert.equal(existsSync(file), false)
    assert.equal(existsSync(file + '.part'), false)
  })
  await test('cut in parts and put back together', async () => {
    const dir = fresh()
    const parts = await splitSetup({ file: sealed, dir, id: 'abc', partBytes: 1024 * 1024 })
    assert.equal(parts.length, Math.ceil(statSync(sealed).size / (1024 * 1024)))
    const file = join(root, 'again')
    const digest = sha(readFileSync(sealed))
    await joinSetup({ dir, id: 'abc', count: parts.length, sha256: digest, file })
    assert.ok(readFileSync(file).equals(readFileSync(sealed)))
    rmSync(parts[1].abs)
    await refused('missing_part', () => joinSetup({ dir, id: 'abc', count: parts.length, sha256: digest, file }))
  })
  console.log('test-setup-pack: ' + String(checks) + ' checks ok')
} finally { rmSync(root, { recursive: true, force: true }) }

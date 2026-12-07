// profile-action.sh: what the platform asks of the profile with a change of version (kybernos-server ADR 0052 addendum 2026-12-07). Set aside before an update, put back by « go back »,
// started afresh by a repair that does not keep it; once per ask, the workspace never touched, and anything odd leaves the profile as it is.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'profile-action.sh')
const N1 = '0123456789ab', N2 = 'ba9876543210', N3 = 'aaaaaaaaaaaa'

const volume = (profile = 'old') => {
  const data = mkdtempSync(join(tmpdir(), 'kb-profile-'))
  mkdirSync(join(data, 'dsh', 'profiles', 'web'), { recursive: true })
  writeFileSync(join(data, 'dsh', 'profiles', 'web', 'chat.txt'), profile)
  mkdirSync(join(data, 'work'))
  writeFileSync(join(data, 'work', 'mine.txt'), 'my work')
  return data
}
const run = (data, ask) => spawnSync('sh', [script], { env: { PATH: process.env.PATH, KYBERNOS_DATA: data, DSH_HOME: join(data, 'dsh'), ...(ask ? { KYBERNOS_PROFILE_ACTION: ask } : {}) }, encoding: 'utf8' })
const chat = (data, dir = 'dsh') => readFileSync(join(data, dir, 'profiles', 'web', 'chat.txt'), 'utf8')
const work = (data) => readFileSync(join(data, 'work', 'mine.txt'), 'utf8')

test('nothing asked: nothing done', () => {
  const data = volume()
  assert.equal(run(data).status, 0)
  assert.equal(existsSync(join(data, 'dsh.prev')), false)
  assert.equal(existsSync(join(data, '.profile-action')), false)
})

test('an update sets the profile aside, once, and going back swaps it with the one the new version used', () => {
  const data = volume('before update')
  assert.equal(run(data, `${N1}:backup`).status, 0)
  assert.equal(chat(data, 'dsh.prev'), 'before update')
  // The new version writes its own; a later boot with the same ask does not copy again.
  writeFileSync(join(data, 'dsh', 'profiles', 'web', 'chat.txt'), 'after update')
  assert.equal(run(data, `${N1}:backup`).status, 0)
  assert.equal(chat(data, 'dsh.prev'), 'before update')

  assert.equal(run(data, `${N2}:restore`).status, 0)
  assert.equal(chat(data), 'before update')
  assert.equal(chat(data, 'dsh.prev'), 'after update')
  // Once: a reboot with the same ask does not swap them back.
  assert.equal(run(data, `${N2}:restore`).status, 0)
  assert.equal(chat(data), 'before update')
  assert.equal(work(data), 'my work')
})

test('a repair that starts afresh moves the profile aside and leaves an empty one to seed', () => {
  const data = volume('broken')
  assert.equal(run(data, `${N3}:reset`).status, 0)
  assert.equal(chat(data, 'dsh.before-repair'), 'broken')
  assert.equal(existsSync(join(data, 'dsh')), true)
  assert.equal(existsSync(join(data, 'dsh', 'profiles', 'web')), false)
  assert.equal(work(data), 'my work')
})

test('going back with no copy aside keeps the profile', () => {
  const data = volume('only one')
  assert.equal(run(data, `${N2}:restore`).status, 0)
  assert.equal(chat(data), 'only one')
})

test('an ask of another shape, or a link where a profile is, changes nothing', () => {
  const data = volume('kept')
  for (const ask of ['backup', `${N1}:delete`, `${N1.toUpperCase()}:reset`, `${N1}:reset; rm -rf /`]) {
    assert.equal(run(data, ask).status, 0)
    assert.equal(chat(data), 'kept')
  }
  symlinkSync('/tmp', join(data, 'dsh.prev'))
  assert.equal(run(data, `${N1}:backup`).status, 0)
  assert.equal(existsSync(join(data, '.profile-action')), false)
})

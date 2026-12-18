import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readSettings, settingsLines } from './boot-settings.mjs'
import { loadConfig } from '../../packages/kybernos-gate/core/config.mjs'
import { hashPassword, verifyPassword } from '../../packages/kybernos-gate/core/password.mjs'

/** What a shell that evaluates the lines really holds (read back with printenv, so nothing of a value is expanded on the way). */
const evaluated = (lines, name) => execFileSync('sh', ['-c', 'eval "$1"; printenv "$2"', 'sh', lines.join('\n'), name], { env: { PATH: process.env.PATH }, encoding: 'utf8' }).slice(0, -1)

test('a value of any text arrives as it was typed, and runs nothing', () => {
  for (const value of ["it's $HOME `id` $(id)", 'two\nlines', '\\', '"; id; "', "'", 'é ✓ 中']) {
    assert.equal(evaluated(settingsLines({ variables: { SHOP_KEY: value } }, 't'), 'SHOP_KEY'), value)
  }
})

test('a name that would change the machine, or is not a name, is left out', () => {
  const variables = { KYBERNOS_API: 'x', path: 'x', LD_PRELOAD: 'x', NODE_OPTIONS: 'x', 'A B': 'x', 'A;id': 'x', OK: '1', NUMBER: 4 }
  const lines = settingsLines({ variables }, 't')
  assert.deepEqual(lines.filter((l) => !l.includes('GATE_SECRET')), ["export OK='1'"])
})

test('a login and a password open the gate, and without one only the platform does', async () => {
  const password_hash = await hashPassword('a long password', { N: 1024, r: 8, p: 1 })
  const lines = settingsLines({ sign_in: { login: 'miled', password_hash } }, 't')
  const env = { KYBERNOS_GATE_TICKET_URL: 'https://api.example.test/x', KYBERNOS_GATE_TICKET_TOKEN: 't', DSH_HOME: '/nonexistent' }
  for (const name of ['KYBERNOS_GATE_USER', 'KYBERNOS_GATE_PASSWORD_HASH', 'KYBERNOS_GATE_SECRET']) env[name] = evaluated(lines, name)
  const config = await loadConfig(env)
  assert.equal(config.user, 'miled')
  assert.equal(await verifyPassword('a long password', config.verifier), true)
  for (const sign_in of [null, { login: 'x' }, { login: 'x', password_hash: 'plain' }, { login: "x' y", password_hash }]) {
    assert.equal(settingsLines({ sign_in }, 't').length, 1)
  }
})

test('the session key changes with the token and with the doors, and is never the one of a good answer when there was none', () => {
  const key = (a, t) => settingsLines(a, t).at(-1)
  assert.equal(key({ doors_at: 'a' }, 't'), key({ doors_at: 'a' }, 't'))
  assert.equal(new Set([key({ doors_at: 'a' }, 't'), key({ doors_at: 'b' }, 't'), key({ doors_at: 'a' }, 'u'), key({ doors_at: null }, 't'), key(null, 't')]).size, 5)
})

test('asks again when the platform is away, and not when it says no', async () => {
  let n = 0
  const flaky = async () => { n++; if (n < 3) throw new Error('away'); return { status: 200, json: async () => ({ variables: {} }) } }
  assert.deepEqual(await readSettings('https://x', 't', { get: flaky, waitMs: 0 }), { variables: {} })
  assert.equal(n, 3)
  n = 0
  assert.equal(await readSettings('https://x', 't', { get: async () => { n++; return { status: 404 } }, waitMs: 0 }), null)
  assert.equal(n, 1)
})

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { section, withSection } from './apps-note.mjs'

const env = { DOCKER_HOST: 'unix:///run/kybernos-apps/docker.sock', KYBERNOS_GATE_APPS: 'on', KYBERNOS_PUBLIC_HOST: 'abc.par.example.test' }

test('Kaby is told the address the person can open, only on a machine that has a Docker for applications', () => {
  assert.ok(section(env).includes('https://abc-<port>.par.example.test/'))
  for (const name of Object.keys(env)) assert.equal(section({ ...env, [name]: undefined }), '')
})

test('the section is replaced at each start, goes away with the Docker, and the rest of the file is never touched', () => {
  const home = mkdtempSync(join(tmpdir(), 'kb-apps-note-'))
  const file = join(home, 'AGENTS.md')
  const mine = '# My instructions\n\nSpeak French.\n'
  writeFileSync(file, mine)
  const run = (e) => execFileSync(process.execPath, [new URL('./apps-note.mjs', import.meta.url).pathname], { env: { DSH_HOME: home, ...e } })
  run(env)
  const once = readFileSync(file, 'utf8')
  assert.ok(once.startsWith(mine))
  run(env)
  assert.equal(readFileSync(file, 'utf8'), once)
  run({})
  assert.equal(readFileSync(file, 'utf8').trimEnd(), mine.trimEnd())
  assert.equal(withSection('', section(env)), section(env))
})

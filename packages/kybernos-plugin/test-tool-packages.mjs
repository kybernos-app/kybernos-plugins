// The packages of Browser Use: fetched with the engine's own command, at the engine's version, once at a time; « there » is read from the disk, never from what the command said.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { engineOf, fetchPackages } from './tool-packages.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-tool-packages-'))
try {
  mkdirSync(join(root, 'dsh', 'lib'), { recursive: true })
  writeFileSync(join(root, 'dsh', 'package.json'), '{"name":"@deepseek-ai/dsh","version":"1.2.3-rc.4"}')
  writeFileSync(join(root, 'dsh', 'lib', 'bin.js'), '')
  symlinkSync(join(root, 'dsh', 'lib', 'bin.js'), join(root, 'dsh-link'))
  const engine = engineOf(join(root, 'dsh-link'))
  assert.equal(engine.version, '1.2.3-rc.4', 'found behind the link of the command')
  assert.equal(engineOf(join(root, 'nothing')), null)

  const profileDir = join(root, 'web')
  const packages = ['@x/registry', '@x/driver']
  const put = (name) => { mkdirSync(join(profileDir, 'node_modules', name), { recursive: true }); writeFileSync(join(profileDir, 'node_modules', name, 'package.json'), '{}') }
  const calls = []
  const ask = (effect) => fetchPackages({ profile: 'web', profileDir, packages, engine, run: (file, args, options, done) => { calls.push(args); setTimeout(() => { effect(); done(null) }, 5) } })

  const half = await ask(() => put('@x/registry'))
  assert.equal(half.ok, false, 'one of the two is not enough, whatever the command answered')
  assert.match(half.error, /dsh plugin --profile web add @x\/registry@1\.2\.3-rc\.4 @x\/driver@1\.2\.3-rc\.4$/)
  assert.deepEqual(calls[0].slice(1), ['plugin', '--profile', 'web', 'add', '@x/registry@1.2.3-rc.4', '@x/driver@1.2.3-rc.4'])

  const [a, b] = await Promise.all([ask(() => put('@x/driver')), ask(() => {})])
  assert.deepEqual([a.ok, b.ok, calls.length], [true, true, 2], 'two presses, one command')
  assert.deepEqual([(await ask(() => {})).already, calls.length], [true, 2])
  assert.equal((await fetchPackages({ profile: 'web', profileDir, packages: ['@x/other'], engine: null })).ok, false)
  console.log('tool packages: engine, command, both on the disk, one at a time: ok')
} finally { rmSync(root, { recursive: true, force: true }) }

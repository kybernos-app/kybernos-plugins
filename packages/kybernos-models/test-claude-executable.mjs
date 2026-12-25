import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { resolveClaude } from './claude-executable.mjs'
import { subscriptionStatus } from './subscription-status.mjs'

test('compare stable versions numerically, not by PATH order or string sorting', async t => {
  const home = await mkdtemp(join(tmpdir(), 'kb-claude-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude'
  const first = join(home, 'npm', name)
  const native = join(home, '.local', 'bin', name)
  const hidden = join(home, 'other', name)
  const env = { HOME: home, PATH: ['.', dirname(first), dirname(hidden)].join(delimiter) }
  const probes = []
  const banners = new Map()
  const resolve = () => resolveClaude(env, async (bin, args, opts) => {
    probes.push({ bin, args, opts })
    const stdout = banners.get(bin)
    if (!stdout) throw new Error('timeout')
    return { stdout }
  }, [])
  await assert.rejects(resolve(), { code: 'ENOENT' })
  for (const file of [first, hidden, native]) {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, '', { mode: 0o700 })
  }
  banners.set(first, '2.1.99 (Claude Code)')
  banners.set(native, '2.1.332 (Claude Code)\n')
  assert.equal(await resolve(), native)
  banners.set(first, '2.2.0 (Claude Code)')
  assert.equal(await resolve(), first)
  banners.set(native, '99.9.9 (not Claude Code)')
  assert.equal(await resolve(), first)
  banners.set(native, banners.get(first))
  assert.equal(await resolve(), first)
  banners.delete(first)
  assert.equal(await resolve(), native)
  assert.equal(probes.length, 10)
  for (const { bin, args, opts } of probes) {
    assert.notEqual(bin, hidden)
    assert.deepEqual(args, ['--version'])
    assert.equal(opts.shell, false)
    assert.equal(opts.env, env)
    assert.ok(opts.timeout <= 3000 && opts.maxBuffer <= 4096)
  }
  if (process.platform !== 'win32') {
    const alias = join(home, 'alias')
    await symlink(dirname(native), alias)
    env.PATH = alias
    assert.equal(await resolve(), join(alias, name))
    assert.equal(probes.length, 10)
  }
})

test('unchanged dual installs skip version processes, but new binaries invalidate the choice', { skip: process.platform === 'win32' }, async t => {
  const home = await mkdtemp(join(tmpdir(), 'kb-versions-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const bin = join(home, 'bin', 'claude'), other = join(home, '.local', 'bin', 'claude')
  const env = { HOME: home, PATH: dirname(bin) }
  const install = async (path, version) => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `#!/bin/sh\necho 1 >> "$HOME/probes"\necho '${version} (Claude Code)'\n`, { mode: 0o700 })
  }
  await install(bin, '1.0.0'); await install(other, '2.0.0')
  assert.equal(await resolveClaude(env, undefined, []), other)
  assert.equal(await resolveClaude(env, undefined, []), other)
  const { readFile } = await import('node:fs/promises')
  assert.equal(await readFile(join(home, 'probes'), 'utf8'), '1\n1\n')
  await install(bin, '12.0.0')
  assert.equal(await resolveClaude(env, undefined, []), bin)
  assert.equal(await readFile(join(home, 'probes'), 'utf8'), '1\n1\n1\n1\n')
})

test('auth and initialize use one selection without leaking its path', async () => {
  const launches = []
  let count = 0
  const info = await subscriptionStatus('claude-local', async bin => {
    launches.push(bin)
    return { stdout: JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' }) }
  }, async (env, run, bin) => {
    launches.push(bin)
    return [{ id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' }]
  }, () => `/fixture/${++count}/claude`)
  assert.deepEqual(launches, ['/fixture/1/claude', '/fixture/1/claude'])
  assert.equal(info.models[0].id, 'claude-sonnet-5-5')
  assert.ok(!JSON.stringify(info).includes('/fixture'))
})

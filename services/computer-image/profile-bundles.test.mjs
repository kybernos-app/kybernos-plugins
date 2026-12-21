// profile-bundles.mjs: a computer made before an image that switches a bundle on gets that bundle at its next boot, and nothing else of its profile changes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addMissingBundles, ON_A_COMPUTER, seedStudio } from './profile-bundles.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const profile = (root, bundles) => {
  const dir = join(root, 'profiles', 'web')
  mkdirSync(join(dir, 'node_modules', '@local'), { recursive: true })
  const deps = {}
  for (const b of bundles) {
    const target = join(root, 'repo', b.split('/')[1])
    mkdirSync(target, { recursive: true })
    deps[b] = 'link:' + target
    symlinkSync(target, join(dir, 'node_modules', ...b.split('/')))
  }
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'web', dependencies: { ...deps, other: '1.0.0' }, dsh: { profile: { bundles, own: true } } }, null, 2) + '\n')
  return dir
}
const pkg = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))

test('the vault the image carries is added to an older profile: dependency, bundle list and link, nothing else', () => {
  const root = mkdtempSync(join(tmpdir(), 'kb-bundles-'))
  const seed = profile(join(root, 'seed'), ['@local/kybernos-cloud', '@local/kybernos-vault'])
  const live = profile(join(root, 'live'), ['@local/kybernos-cloud'])
  const before = pkg(live)
  assert.deepEqual(addMissingBundles({ seed, live }), ['@local/kybernos-vault'])
  const after = pkg(live)
  assert.deepEqual(after.dsh.profile.bundles, ['@local/kybernos-cloud', '@local/kybernos-vault'])
  assert.equal(after.dependencies['@local/kybernos-vault'], pkg(seed).dependencies['@local/kybernos-vault'])
  assert.equal(after.dependencies.other, '1.0.0')
  assert.equal(after.dsh.profile.own, true)
  assert.equal(after.dependencies['@local/kybernos-cloud'], before.dependencies['@local/kybernos-cloud'])
  assert.ok(lstatSync(join(live, 'node_modules', '@local', 'kybernos-vault')).isSymbolicLink())
  assert.equal(readlinkSync(join(live, 'node_modules', '@local', 'kybernos-vault')), readlinkSync(join(seed, 'node_modules', '@local', 'kybernos-vault')))
  assert.deepEqual(addMissingBundles({ seed, live }), [], 'a second boot changes nothing')
})

test('a seed without it, a profile that already has it, a broken profile or something of the person\'s own in its place: left alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'kb-bundles-none-'))
  const seed = profile(join(root, 'seed'), ['@local/kybernos-cloud'])
  const live = profile(join(root, 'live'), ['@local/kybernos-cloud'])
  assert.deepEqual(addMissingBundles({ seed, live }), [])
  const seed2 = profile(join(root, 'seed2'), ['@local/kybernos-vault'])
  const live2 = profile(join(root, 'live2'), ['@local/kybernos-vault'])
  assert.deepEqual(addMissingBundles({ seed: seed2, live: live2 }), [])
  const broken = join(root, 'broken'); mkdirSync(broken); writeFileSync(join(broken, 'package.json'), '{nope')
  assert.deepEqual(addMissingBundles({ seed: seed2, live: broken }), [])
  const live3 = profile(join(root, 'live3'), [])
  mkdirSync(join(live3, 'node_modules', '@local', 'kybernos-vault'))
  assert.deepEqual(addMissingBundles({ seed: seed2, live: live3 }), [])
  assert.deepEqual(pkg(live3).dsh.profile.bundles, [])
})

test('a fresh seed and a previously provisioned computer both load Studio once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'kb-seed-'))
  const seed = profile(join(root, 'seed'), ['@local/kybernos-cloud'])
  const live = profile(join(root, 'live'), ['@local/kybernos-cloud'])
  const target = join(here, '../../packages/kybernos-studio')
  await seedStudio(seed, target)
  await seedStudio(seed, target)
  assert.deepEqual(pkg(seed).dsh.profile.bundles, ['@local/kybernos-cloud', '@local/kybernos-studio'])
  assert.deepEqual(addMissingBundles({ seed, live }), ['@local/kybernos-studio'])
  assert.deepEqual(addMissingBundles({ seed, live }), [])
  assert.equal(readlinkSync(join(live, 'node_modules/@local/kybernos-studio')), target)
})

test('the image copies the script and post-claim runs it before DSH starts', () => {
  assert.deepEqual(ON_A_COMPUTER, ['@local/kybernos-vault', '@local/kybernos-studio'])
  const docker = readFileSync(join(here, 'Dockerfile'), 'utf8')
  assert.match(docker, /COPY packages\/kybernos-studio\//)
  assert.match(docker, /ffmpeg .*libx264 .*aac/)
  assert.match(docker, /--seed-studio/)
  assert.match(docker, /services\/computer-image\/profile-bundles\.mjs/)
  const post = readFileSync(join(here, 'post-claim.sh'), 'utf8')
  const at = post.indexOf('profile-bundles.mjs')
  assert.ok(at > 0 && at < post.indexOf('kybernos-gate/docker/entrypoint.sh'))
})

// screen.mjs and the reporter's `noteScreen`: Kaby's browser and screen follow what the platform says, and nothing else of the profile changes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BEGIN, END, PACKAGES, block, linkPackages, wanted, withBlock, writePatch } from './screen.mjs'
import { noteScreen } from './reporter.mjs'

const tmp = () => mkdtempSync(join(tmpdir(), 'kb-screen-'))
const PATCH = '- id: permission\n  config:\n    defaultPreset: danger-full-access\n'

test('no word from the platform, an unreadable word or a « no » is off; KYBERNOS_SCREEN=off wins over a « yes »', () => {
  const dir = tmp()
  const f = join(dir, 'screen.json')
  assert.equal(wanted(f, {}), false)
  writeFileSync(f, '{nope')
  assert.equal(wanted(f, {}), false)
  writeFileSync(f, JSON.stringify({ screen: false }))
  assert.equal(wanted(f, {}), false)
  writeFileSync(f, JSON.stringify({ screen: true }))
  assert.equal(wanted(f, {}), true)
  assert.equal(wanted(f, { KYBERNOS_SCREEN: 'off' }), false)
})

test('on puts the four rows in once; off takes them out and gives the profile back as it was', () => {
  const on = withBlock(PATCH, true, '/data/dsh')
  assert.ok(on.startsWith(PATCH))
  assert.equal(on.split(BEGIN).length, 2)
  for (const name of PACKAGES) assert.ok(on.includes("name: '@deepseek-ai/" + name + "'"), name)
  assert.ok(on.includes("userDataDir: '/data/dsh/kybernos/browser-profile'"))
  assert.equal(withBlock(on, true, '/data/dsh'), on, 'idempotent')
  assert.equal(withBlock(on, false, '/data/dsh'), PATCH)
  // An empty profile's `[]` is never left before list items, and comes back when nothing is left.
  assert.ok(!withBlock('[]\n', true, '/h').includes('[]'))
  assert.equal(withBlock(withBlock('[]\n', true, '/h'), false, '/h'), '[]\n')
})

test('a quote in the home cannot break out of the YAML string', () => {
  assert.ok(block("/data/it's").includes("'/data/it''s/kybernos/browser-profile'"))
  assert.ok(block('/h').trim().endsWith(END))
})

test('the patch is written only when it changes (a write is a hot reload of DSH)', () => {
  const dir = tmp()
  const f = join(dir, 'cordis.patch.yml')
  writeFileSync(f, PATCH)
  assert.equal(writePatch(f, false, dir), false)
  assert.equal(writePatch(f, true, dir), true)
  assert.equal(writePatch(f, true, dir), false)
  assert.equal(writePatch(f, false, dir), true)
  assert.equal(readFileSync(f, 'utf8'), PATCH)
  assert.equal(writePatch(join(dir, 'none.yml'), false, dir), false, 'no profile, nothing to take out')
})

test('the engine packages are linked into a profile made before this image; what is already there is left alone', () => {
  const dir = tmp()
  const from = join(dir, 'screen', 'node_modules')
  for (const name of PACKAGES) mkdirSync(join(from, '@deepseek-ai', name), { recursive: true })
  const profile = join(dir, 'profile')
  mkdirSync(join(profile, 'node_modules', '@deepseek-ai', PACKAGES[0]), { recursive: true })
  const linked = linkPackages(profile, from)
  assert.deepEqual(linked, PACKAGES.slice(1))
  assert.equal(readlinkSync(join(profile, 'node_modules', '@deepseek-ai', PACKAGES[1])), join(from, '@deepseek-ai', PACKAGES[1]))
  assert.deepEqual(linkPackages(profile, from), [], 'a second run links nothing')
})

test('the reporter writes the platform\'s word only when it is a boolean', () => {
  const dir = tmp()
  const f = join(dir, 'sub', 'screen.json')
  assert.equal(noteScreen(null, f), false)
  assert.equal(noteScreen({ pending_tasks: 0 }, f), false)
  assert.equal(noteScreen({ screen: 'yes' }, f), false)
  assert.equal(noteScreen({ screen: true }, f), true)
  assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { screen: true, recette_until: null })
  assert.equal(noteScreen({ screen: true, recette_until: '2026-12-18T10:00:00.000Z' }, f), true)
  assert.equal(JSON.parse(readFileSync(f, 'utf8')).recette_until, '2026-12-18T10:00:00.000Z')
  assert.equal(wanted(f, {}), true, 'screen.mjs still reads the screen beside « Recette »')
  assert.equal(noteScreen({ screen: false }, f), true)
  assert.equal(wanted(f, {}), false)
})

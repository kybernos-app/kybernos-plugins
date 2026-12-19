// node --test services/computer-image/share-engine.test.mjs
import assert from 'node:assert/strict'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { shareEngine } from './share-engine.mjs'

const folders = () => {
  const root = mkdtempSync(join(tmpdir(), 'share-engine-'))
  const put = (side, name, version) => { const d = join(root, side, '@deepseek-ai', name); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'package.json'), JSON.stringify({ version })); return d }
  return { root, put, share: () => shareEngine(join(root, 'added'), join(root, 'engine')) }
}

test('a package both have is the engine\'s; one only the browser needs stays', () => {
  const f = folders()
  try {
    const its = f.put('engine', 'dsh-scope', '1.0.0'); const mine = f.put('added', 'dsh-scope', '1.0.0'); const own = f.put('added', 'dsh-browser-use', '1.0.0')
    assert.deepEqual(f.share(), ['dsh-scope'])
    assert.equal(realpathSync(mine), realpathSync(its))
    assert.equal(lstatSync(own).isSymbolicLink(), false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('another version, or an engine without the package that keeps chats apart, stops the build', () => {
  const f = folders()
  try {
    f.put('engine', 'dsh-scope', '1.0.0'); f.put('added', 'dsh-scope', '1.0.1')
    assert.throws(f.share, /1\.0\.1 here, 1\.0\.0 in the engine/)
    rmSync(join(f.root, 'engine', '@deepseek-ai', 'dsh-scope'), { recursive: true }); mkdirSync(join(f.root, 'engine'), { recursive: true })
    assert.throws(f.share, /not shared/)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

test('the image runs it right after the packages are installed', () => {
  const docker = readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8')
  assert.match(docker, /dsh-experimental-computer-use-cua-driver-mcp@\$v"[\s\S]{0,700}RUN node \/tmp\/share-engine\.mjs/)
})

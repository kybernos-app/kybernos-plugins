// The versions and the trash of the creations (creation-keep.mjs), on a real folder.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCreationKeep, keepsVersions, EVERY_MS, KEEP, MAX_FILE } from './creation-keep.mjs'

const base = mkdtempSync(join(tmpdir(), 'kb-keep-'))
const home = join(base, 'home')
const ws = join(base, 'ws')
mkdirSync(ws, { recursive: true })
let clock = Date.now()
const keep = createCreationKeep({ home, now: () => clock })
const put = (name, text, at = clock) => { const p = join(ws, name); writeFileSync(p, text); utimesSync(p, at / 1000, at / 1000); return p }
const item = (p) => { const s = statSync(p); return { path: p, name: p.split('/').pop(), mtimeMs: s.mtimeMs, size: s.size } }
const scan = (...l) => { clock += EVERY_MS + 1; return keep.note(l.map(item)) }

try {
  // kinds: what a person reads, never a script nor a settings file
  for (const n of ['a.html', 'b.MD', 'c.miniapp.json', 'd.pptx']) assert.equal(keepsVersions(n), true, n)
  for (const n of ['a.js', 'b.json', '.env', 'c.yaml', 'd.toml', 'e.mp4']) assert.equal(keepsVersions(n), false, n)

  // a version for each change found, none when nothing moved
  const p = put('page.html', 'one')
  assert.equal(await scan(p), 1)
  assert.equal(await scan(p), 0)
  put('page.html', 'two', clock + 5000)
  assert.equal(await scan(p), 1)
  let v = (await keep.versions(p)).versions
  assert.deepEqual(v.map((x) => [x.n, x.shown]), [[2, true], [1, false]])
  // at most once a minute
  put('page.html', 'three', clock + 9000)
  assert.equal(await keep.note([item(p)]), 0)

  // back: what the file held is kept first
  assert.equal((await keep.back(p, v[1].id)).ok, true)
  assert.equal(readFileSync(p, 'utf8'), 'one')
  v = (await keep.versions(p)).versions
  assert.deepEqual(v.map((x) => [x.n, x.from, x.shown]), [[4, 1, true], [3, 0, false], [2, 0, false], [1, 0, false]])
  assert.equal(await scan(p), 0)
  assert.equal((await keep.back(p, 'no-such-version')).error, 'not-found')

  // no more than KEEP; an old file has no first version; a big one is not copied; a link is never followed
  for (let i = 0; i < KEEP + 3; i += 1) { put('page.html', 'x' + i, clock + 100000 + i * 1000); await scan(p) }
  assert.equal((await keep.versions(p)).versions.length, KEEP)
  assert.equal(await scan(put('old.md', 'old', clock - 60 * 86400000)), 0)
  assert.equal(await scan(put('big.md', 'b'.repeat(MAX_FILE + 1))), 0)
  symlinkSync(join(base, 'home'), join(ws, 'link.md'))
  assert.equal(await keep.trash(join(ws, 'link.md')).then((r) => r.error), 'not-found')

  // the versions follow a new name
  const q = join(ws, 'home.html')
  writeFileSync(q, readFileSync(p)); rmSync(p)
  await keep.renamed(p, q)
  assert.equal((await keep.versions(q)).versions.length, KEEP)
  assert.equal((await keep.versions(p)).versions.length, 0)

  // the trash: away, listed, back; next to the new one when the place is taken
  const id = (await keep.trash(q, 'Website')).id
  assert.equal(existsSync(q), false)
  let l = (await keep.list()).items
  assert.deepEqual([l.length, l[0].name, l[0].where], [1, 'home.html', 'Website'])
  put('home.html', 'another')
  assert.equal((await keep.restore(id, async () => false)).error, 'folder-missing')
  const r = await keep.restore(id)
  assert.deepEqual([r.ok, r.name], [true, 'home-2.html'])
  assert.equal(readFileSync(q, 'utf8'), 'another')
  assert.equal((await keep.list()).items.length, 0)
  assert.equal((await keep.restore('../../x')).error, 'not-found')

  // emptied: nothing left, the versions neither
  rmSync(q); writeFileSync(q, 'z'); await keep.trash(q)
  assert.equal((await keep.empty()).erased, 1)
  assert.equal((await keep.versions(q)).versions.length, 0)
  assert.equal(existsSync(join(home, 'kybernos/creations/trash')), false)

  // private; and an index that cannot be read is never written over
  const ix = join(home, 'kybernos/creations/index.json')
  assert.equal(statSync(ix).mode & 0o077, 0)
  writeFileSync(ix, '{broken')
  const f = put('safe.md', 'safe')
  assert.equal((await keep.trash(f)).error, 'store-unreadable')
  assert.equal(await scan(f), 0)
  assert.equal(existsSync(f), true)
  assert.equal(readFileSync(ix, 'utf8'), '{broken')
  assert.equal(readdirSync(ws).some((n) => n.startsWith('.')), false)
  console.log('creation-keep: ok')
} finally { rmSync(base, { recursive: true, force: true }) }

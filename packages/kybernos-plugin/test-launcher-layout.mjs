// The Applications page arranged like a phone: the pure layout (launcher-layout.mjs), what is kept on disk and Kaby's tool (launcher-store.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as L from './launcher-layout.mjs'
import { arrangeTool, handleLauncher, openLauncher } from './launcher-store.mjs'

const W = L.COLS.wide
const ids = (n) => Array.from({ length: n }, (_, i) => 'a' + i)
const at = (scr, id) => { const i = scr.items.find((x) => x.id === id); return i && [i.p, i.c, i.r] }
const sound = (scr, cols) => {
  for (const [n, a] of scr.items.entries()) {
    const [w, h] = L.dims(a)
    assert.ok(a.c >= 0 && a.r >= 0 && a.c + w <= cols && a.r + h <= L.ROWS && a.p < scr.pages.length, 'inside: ' + JSON.stringify(a))
    for (const b of scr.items.slice(n + 1)) assert.ok(!L.overlap(a, b), 'nothing on top of something else')
  }
  const all = [...scr.dock, ...scr.items.flatMap((i) => (i.k === 'app' ? [i.id] : i.apps ?? []))]
  assert.equal(new Set(all).size, all.length, 'each app once')
}

test('gaps stay, and only what is in the way moves', () => {
  let s = L.inRows(ids(10), W)
  assert.deepEqual(at(s, 'a8'), [0, 0, 1])
  s = L.place(s, W, { id: 'a0', k: 'app' }, 0, 5, 4)
  assert.deepEqual(at(s, 'a0'), [0, 5, 4]); assert.deepEqual(at(s, 'a1'), [0, 1, 0])
  s = L.place(s, W, { id: 'a9', k: 'app' }, 0, 1, 0)
  assert.deepEqual(at(s, 'a9'), [0, 1, 0]); assert.deepEqual(at(s, 'a1'), [0, 0, 0]); assert.deepEqual(at(s, 'a2'), [0, 2, 0])
  sound(s, W)
})
test('the mock-ups start on a page of their own', () => {
  const s = L.inRows(ids(9), W, ['demo:pos', 'demo:blog'], 'Mock-ups')
  assert.deepEqual(at(s, 'demo:pos'), [1, 0, 0]); assert.deepEqual(s.pages, [{ name: '' }, { name: 'Mock-ups' }]); sound(s, W)
  const full = L.inRows(ids(49), W, ['demo:pos'], 'M'); assert.deepEqual(at(full, 'demo:pos'), [2, 0, 0]); sound(full, W)
})
test('a widget pushes, stays in the grid, grows', () => {
  let s = L.add(L.inRows(ids(19), W), W, { id: 'w:x', k: 'widget', s: 'M' })
  s = L.place(s, W, s.items.at(-1), 0, 7, 5)
  assert.deepEqual(at(s, 'w:x'), [0, 4, 4])
  s = L.resize(s, W, 'w:x', 'L'); assert.deepEqual(at(s, 'w:x'), [0, 4, 2]); sound(s, W)
})
test('a full page sends what is pushed to another page, nothing is lost', () => {
  let s = L.inRows(ids(48), W)
  s = L.place(s, W, { id: 'w:x', k: 'widget', s: 'L' }, 0, 0, 0)
  assert.equal(s.items.length, 49); assert.equal(s.pages.length, 2); sound(s, W)
})
test('folders: made, filled, emptied', () => {
  let s = L.intoFolder(L.inRows(ids(5), W), 'a1', 'a0', 'f-1', 'Work')
  assert.deepEqual(s.items.find((i) => i.id === 'f-1').apps, ['a0', 'a1'])
  s = L.intoFolder(s, 'a2', 'f-1'); s = L.resize(s, W, 'f-1', 'G'); sound(s, W)
  s = L.outOfFolder(s, W, 'f-1', 'a0'); s = L.outOfFolder(s, W, 'f-1', 'a1')
  assert.equal(s.items.some((i) => i.k === 'folder'), false); assert.equal(L.appsOn(s).size, 5); sound(s, W)
})
test('the bar has as many places as columns', () => {
  let s = L.inRows(ids(12), W)
  for (const id of ids(12)) s = L.toDock(s, W, id)
  assert.equal(s.dock.length, 8); assert.equal(s.items.length, 4)
  s = L.place(s, W, { id: 'a0', k: 'app' }, 0, 0, 0); assert.equal(s.dock.length, 7); sound(s, W)
})
test('the phone takes every item of the computer, in four columns', () => {
  let s = L.inRows(ids(19), W); s = L.add(s, W, { id: 'w:x', k: 'widget', s: 'L' }); for (const id of ids(6)) s = L.toDock(s, W, id)
  const p = L.forPhone(s); assert.equal(p.dock.length, 4); assert.equal(L.appsOn(p).size, 19); assert.ok(at(p, 'w:x')); sound(p, 4)
})
test('a new app arrives, one taken off does not come back', () => {
  const s = L.remove(L.inRows(ids(3), W), 'a1')
  assert.deepEqual([...L.appsOn(L.withNew(s, W, ids(4), ids(3)))], ['a0', 'a2', 'a3'])
})
test('a broken document is put right or refused', () => {
  const v = L.cleanLayout({ wide: { pages: [{ name: 'x'.repeat(90) }], dock: ['a', 'a', '<b>'], items: [{ id: 'a', k: 'app', p: 0, c: 0, r: 0 }, { id: 'b', k: 'app', p: 0, c: 99, r: 0 }, { id: 'c', k: 'app', p: 0, c: 0, r: 0 }, { id: 'w', k: 'widget', s: 'toString', p: 0, c: 0, r: 0 }, null] }, wall: 'url(x)', seen: ['a', 3] })
  assert.deepEqual(v.wide.dock, ['a']); assert.deepEqual(v.wide.items.map((i) => i.id), ['b', 'c']); assert.equal(v.wide.pages[0].name.length, 40); assert.equal(v.wall, 'plain'); sound(v.wide, W)
  for (const bad of [null, 1, {}, { wide: { items: [] } }]) assert.equal(L.cleanLayout(bad), null)
})
test('random moves never break the page', () => {
  let x = 7; const rnd = (n) => (x = (x * 1103515245 + 12345) % 2147483648) % n
  let s = L.inRows(ids(30), W); for (const i of [0, 1, 2]) s = L.add(s, W, { id: 'w:' + i, k: 'widget', s: 'SML'[i] })
  for (let n = 0; n < 1500; n++) {
    const it = s.items[rnd(s.items.length)]; const other = s.items[rnd(s.items.length)]
    const todo = rnd(6)
    if (todo < 3) s = L.place(s, W, it, rnd(4), rnd(9), rnd(7))
    else if (todo === 3 && it.k === 'app') s = L.intoFolder(s, it.id, other.id, 'f-' + n)
    else if (todo === 4 && it.k === 'folder') s = L.outOfFolder(s, W, it.id, it.apps[rnd(it.apps.length)])
    else if (it.k !== 'app') s = L.resize(s, W, it.id, 'SMLG'[rnd(4)])
    sound(s, W); assert.equal(L.appsOn(s).size, 30)
  }
  const doc = { wide: s, phone: L.forPhone(s), wall: 'night', seen: [] }
  assert.deepEqual(L.cleanLayout(JSON.parse(JSON.stringify(doc))), doc); sound(doc.phone, 4)
})

const temp = (t) => { const d = mkdtempSync(join(tmpdir(), 'kb-launcher-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d }
const names = { crm: 'CRM', documents: 'Documents', studio: 'Creative Studio', 'w:s1': 'Ventes' }
const first = () => { const wide = L.inRows(['crm', 'documents', 'studio'], W); return { wide, phone: null, wall: 'plain', seen: ['crm', 'documents', 'studio'] } }
test('saved on this computer, one writer at a time, undone', (t) => {
  const s = openLauncher({ dir: () => dirOf }); const dirOf = temp(t)
  assert.deepEqual(s.get(), { ok: true, rev: 0, layout: null, by: 'person', undo: false })
  assert.equal(s.save({ rev: 0, layout: first(), names, quiet: true }).undo, false)
  assert.equal(s.save({ rev: 1, layout: first(), names, quiet: true }).rev, 1)
  const moved = { ...first(), wall: 'night' }
  assert.equal(s.save({ rev: 1, layout: moved, names }).rev, 2)
  const late = handleLauncher(s, 'POST', { op: 'save', rev: 1, layout: first(), names })
  assert.equal(late.status, 409); assert.equal(late.body.layout.wall, 'night')
  assert.equal(handleLauncher(s, 'POST', { op: 'undo' }).body.layout.wall, 'plain')
  assert.equal(s.undo().ok, false)
  assert.equal(handleLauncher(s, 'POST', { op: 'save', rev: 3, layout: {} }).status, 400)
  assert.equal(handleLauncher(s, 'POST', null).status, 400); assert.equal(handleLauncher(s, 'DELETE').status, 405)
})
test('a damaged file is put aside, never written over', (t) => {
  const d = temp(t); writeFileSync(join(d, 'layout.json'), '{oops')
  assert.equal(openLauncher({ dir: () => d }).get().layout, null)
  assert.ok(readdirSync(d).some((f) => f.includes('.damaged-')))
})
test('the photo is a JPEG or is refused', (t) => {
  const s = openLauncher({ dir: () => temp(t) })
  assert.equal(s.setPhoto(Buffer.from('<svg onload=x>'.repeat(20)).toString('base64')).ok, false)
  const d = temp(t); const s2 = openLauncher({ dir: () => d })
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)])
  assert.equal(s2.setPhoto(jpg.toString('base64')).ok, true); assert.deepEqual(s2.photo(), jpg); s2.setPhoto(null); assert.equal(s2.photo(), null)
})
test('Kaby shows, arranges, and takes back', async (t) => {
  const d = temp(t); const s = openLauncher({ dir: () => d }); const run = (a) => arrangeTool(s).execute(a)
  assert.equal(arrangeTool(s).output.schema.type, 'object', 'the engine refuses a tool whose result has no schema')
  assert.equal((await run({ action: 'show' })).ok, false)
  s.save({ rev: 0, layout: first(), names, quiet: true })
  assert.match((await run({ action: 'show' })).text, /CRM at row 1, column 1/)
  const r = await run({ action: 'apply', moves: [{ do: 'place', what: 'ventes', size: 'M', page: 1, row: 1, column: 1 }, { do: 'folder', what: 'CRM', name: 'Travail' }, { do: 'folder', what: 'Documents', name: 'travail' }, { do: 'bar', what: 'Creative studio' }, { do: 'wallpaper', name: 'dawn' }] })
  assert.equal(r.ok, true, r.text)
  const now = s.get(); assert.equal(now.by, 'kaby'); assert.equal(now.undo, true); assert.equal(now.layout.wall, 'dawn'); assert.deepEqual(now.layout.wide.dock, ['studio']); sound(now.layout.wide, W)
  assert.deepEqual(now.layout.wide.items.find((i) => i.k === 'folder').apps, ['crm', 'documents'])
  const bad = await run({ action: 'apply', moves: [{ do: 'remove', what: 'crm' }, { do: 'place', what: 'Unknown' }] })
  assert.equal(bad.ok, false); assert.deepEqual(s.get(), now, 'never half done')
  for (const moves of [null, [], [null], [{ do: 'place', what: 'crm', row: 9 }], [{ do: 'fly', what: 'crm' }], [{ do: 'folder', what: 'w:s1', name: 'x' }], [{ do: 'wallpaper', name: 'photo' }]]) assert.equal((await run({ action: 'apply', moves })).ok, false)
  assert.equal((await run({ action: 'undo' })).ok, true); assert.deepEqual(s.get().layout, first())
})

test('a new mock-up joins the page of the others', () => {
  const s = L.inRows(ids(3), W, ['m1', 'm2'], L.emptyScreen?.())
  const page = s.items.find((i) => i.id === 'm1').p
  assert.ok(page > 0)
  const out = L.withNew(s, W, [...ids(3), 'm1', 'm2', 'm3', 'a9'], [...ids(3), 'm1', 'm2'], ['m1', 'm2', 'm3'])
  assert.equal(out.items.find((i) => i.id === 'm3').p, page)
  assert.equal(out.items.find((i) => i.id === 'a9').p, 0)
})

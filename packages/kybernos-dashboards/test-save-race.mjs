// Two saves of one dashboard that overlap: both edits are kept in order, each answer has its own revision, the history keeps both, and two saves in the same
// millisecond do not share a temporary file (bug hunt 2026-12-09, data-04). Real files in a temporary folder.
//   node packages/kybernos-dashboards/test-save-race.mjs
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'kb-dash-race-env-'))
const { createHost, EXT } = await import('./dashboard-host.mjs')
let failed = 0
const check = (label, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + label + (cond ? '' : ' — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const doc = (name, note) => ({ name, desc: note, widgets: [{ id: 'n', type: 'note', title: note, w: 4, h: 3, text: note }] })
const homes = []
const hostAt = (now) => { const home = mkdtempSync(join(tmpdir(), 'kb-dash-race-')); homes.push(home); return { home, host: createHost({ fs: fsp, home, now, log: () => {}, presets: () => [] }) } }
const historyRevs = (home) => { const root = join(home, 'kybernos', 'dashboards', 'history'); const dir = join(root, readdirSync(root)[0]); return readdirSync(dir).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).meta.rev) }

try {
  console.log('two overlapping saves')
  let ms = Date.UTC(2026, 11, 9, 10)
  const { home, host } = hostAt(() => (ms += 1))
  await host.save({ id: 'sales', raw: doc('Sales', 'before'), by: 'user', what: 'edit 0' })
  const [a, b] = await Promise.all([
    host.save({ id: 'sales', raw: doc('Sales', 'the person edit'), by: 'user', what: 'A' }),
    host.save({ id: 'sales', raw: doc('Sales', 'the agent edit'), by: 'agent', what: 'B' }),
  ])
  check('each save has its own revision (2 then 3)', a.ok === true && b.ok === true && a.rev === 2 && b.rev === 3, { a: [a.ok, a.rev], b: [b.ok, b.rev] })
  const onDisk = JSON.parse(readFileSync(join(home, 'kybernos', 'dashboards', 'files', 'sales' + EXT), 'utf8'))
  check('the file holds the last save and its history names both edits', JSON.stringify(onDisk).includes('the agent edit') && onDisk.meta.history.map((h) => h.what).join(',') === 'edit 0,A,B', onDisk.meta)
  check('the history folder keeps revisions 1, 2 and 3', JSON.stringify(historyRevs(home)) === '[1,2,3]', historyRevs(home))

  console.log('the second saver of an edit made on revision 1 gets the conflict')
  const [c, d] = await Promise.all([
    host.save({ id: 'sales', raw: doc('Sales', 'page edit on 3'), by: 'user', what: 'C', expectRev: 3 }),
    host.save({ id: 'sales', raw: doc('Sales', 'page edit also on 3'), by: 'user', what: 'D', expectRev: 3 }),
  ])
  check('the first is saved, the second is told the dashboard changed', c.ok === true && c.rev === 4 && d.ok === false && d.conflict === true && d.rev === 4, { c, d })

  console.log('two saves in the same millisecond')
  const same = hostAt(() => Date.UTC(2026, 11, 9, 11))
  await same.host.save({ id: 'stock', raw: doc('Stock', 'before'), by: 'user', what: 'edit 0' })
  const settled = await Promise.allSettled([
    same.host.save({ id: 'stock', raw: doc('Stock', 'one'), by: 'user', what: 'one' }),
    same.host.save({ id: 'stock', raw: doc('Stock', 'two'), by: 'agent', what: 'two' }),
  ])
  check('neither throws, both are saved', settled.every((s) => s.status === 'fulfilled' && s.value.ok === true), settled.map((s) => s.status === 'fulfilled' ? s.value.rev : String(s.reason && s.reason.code)))
  // Without the chain, two writes in one millisecond still need their own temporary files: a whole burst of saves of DIFFERENT dashboards in one millisecond.
  const burst = await Promise.allSettled(['a1', 'a2', 'a3', 'a4'].map((id) => same.host.save({ id, raw: doc(id, id), by: 'user', what: id })))
  check('saves of four dashboards in one millisecond all land', burst.every((s) => s.status === 'fulfilled' && s.value.ok === true), burst.map((s) => s.status))
} finally { for (const h of homes) rmSync(h, { recursive: true, force: true }); rmSync(process.env.DSH_HOME, { recursive: true, force: true }) }

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)

// Two links asked for at the same moment are both recorded, from one sharing or from two (the agent tool and the page each make their own), and a link that
// cannot be recorded is taken down again instead of being left public out of the person's reach (bug hunt 2026-12-09, data-05).
//   node packages/kybernos-db/test-share-race.mjs
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'kb-share-race-'))
process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'kb-share-race-home-'))
const { makeSharing } = await import('./share/service.mjs')
const { salesWorld } = await import('./lib-share-test.mjs')
const world = salesWorld()
let failed = 0
const check = (label, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + label + (cond ? '' : ' — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const dashboardsDir = join(root, 'dashboards')
mkdirSync(dashboardsDir, { recursive: true })
for (const id of ['alpha', 'beta', 'gamma']) writeFileSync(join(dashboardsDir, id + '.miniapp.json'), JSON.stringify({ kind: 'dashboard', data: [{ name: id.toUpperCase(), desc: '', widgets: [{ id: 'n', type: 'note', title: 'About', w: 4, h: 3, text: 'made by ' + id }] }] }))
const portOf = () => {
  const p = { made: 0, removed: [] }
  p.limits = () => ({ maxBytes: 1000000, maxCount: 8, ttlDays: 30 })
  p.put = async () => { await new Promise((r) => setTimeout(r, 20)); p.made += 1; return { ok: true, id: 'link-' + p.made, url: 'https://kaby.app/link-' + p.made, expires: '2027-01-09', bytes: 100 } }
  p.remove = async (id) => { p.removed.push(id); return { ok: true } }
  return p
}
const make = (sharesDir, port) => makeSharing({ api: world.api, dashboardsDir, sharesDir, now: () => Date.UTC(2026, 11, 9, 10), snapshots: port })
const known = (sharing) => sharing.list().shares.map((s) => s.share + '=' + s.dashboard).sort()

try {
  console.log('two publishes at once, one sharing')
  {
    const port = portOf()
    const sharing = make(join(root, 'one'), port)
    const [a, b] = await Promise.all([sharing.publish({ dashboard: 'alpha' }), sharing.publish({ dashboard: 'beta' })])
    check('both answer ok', a.ok === true && b.ok === true, { a, b })
    check('both links are recorded', JSON.stringify(known(sharing)) === JSON.stringify(['link-1=alpha', 'link-2=beta']), known(sharing))
    const r = await sharing.revoke({ share: a.share })
    check('and the first one can still be revoked', r.ok === true && JSON.stringify(known(sharing)) === JSON.stringify(['link-2=beta']), { r, known: known(sharing) })
  }

  console.log('two publishes at once, two sharings over one folder')
  {
    const port = portOf()
    const dir = join(root, 'two')
    const [a, b] = await Promise.all([make(dir, port).publish({ dashboard: 'alpha' }), make(dir, port).publish({ dashboard: 'gamma' })])
    check('both answer ok and both links are recorded', a.ok === true && b.ok === true && known(make(dir, port)).length === 2, known(make(dir, port)))
  }

  console.log('a new link that cannot be recorded')
  {
    const port = portOf()
    const dir = join(root, 'broken')
    mkdirSync(join(dir, 'index.json', 'blocked'), { recursive: true }) // index.json is a folder: the index cannot be written
    const r = await make(dir, port).publish({ dashboard: 'alpha' })
    check('the answer says it failed', r.ok === false && r.error === 'index_failed', r)
    check('the link made on the server is taken down again', JSON.stringify(port.removed) === JSON.stringify(['link-1']), port.removed)
  }
} finally { rmSync(root, { recursive: true, force: true }); rmSync(process.env.DSH_HOME, { recursive: true, force: true }) }

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)

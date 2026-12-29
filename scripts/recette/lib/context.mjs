// Recette continue — opening the local ALM base (or a throw-away sandbox) and the loop's heartbeat file.
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isUlid } from '../../../packages/kybernos-db/core/index.mjs'
import { makeService } from '../../../packages/kybernos-db/agent/service.mjs'
import { activeIn, installAlm } from '../../../packages/kybernos-db/modules/alm.mjs'
import { pathsOf } from '../../../packages/kybernos-db/modules/host.mjs'

/** The home DSH uses, the same rule as the host's session guard. */
export function dshHomeOf (env = process.env) {
  const raw = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (raw === '') return join(homedir(), '.dsh')
  return raw
}

/** Finds the ALM base to write to. One with `alm` and `alm-fixes` wins; ties go to the most recently touched test run. */
export function findAlmDb (service, wanted = null) {
  if (wanted !== null && wanted !== undefined && wanted !== '') {
    if (!isUlid(wanted)) return null
    const r = service.byId(wanted)
    if (!r.ok || !activeIn(r.db, 'alm')) return null
    return { id: wanted, db: r.db, fixes: activeIn(r.db, 'alm-fixes') }
  }
  const rows = []
  for (const d of service.list()) {
    if (d.archived !== null && d.archived !== undefined) continue
    const r = service.byId(d.id)
    if (!r.ok || r.db.info().archived !== null || !activeIn(r.db, 'alm')) continue
    let latest = ''
    try {
      for (const run of r.db.list('test_run')) { const at = run.created?.at || ''; if (at > latest) latest = at }
    } catch { /* no run table */ }
    rows.push({ id: d.id, db: r.db, fixes: activeIn(r.db, 'alm-fixes'), latest, name: r.db.info().name })
  }
  rows.sort((a, b) => Number(b.fixes) - Number(a.fixes) || b.latest.localeCompare(a.latest))
  return rows[0] || null
}

/** The local ALM base or, with `sandbox`, a fresh temporary one that never touches the owner's data. */
export function openContext ({ sandbox = false, dbId = null, recetteDir = null } = {}) {
  if (sandbox) {
    const tmp = mkdtempSync(join(process.env.TMPDIR || '/tmp', 'kybernos-recette-sandbox-'))
    const service = makeService({ dir: join(tmp, 'kybernos-db', 'dbs') })
    const paths = pathsOf(service.dir)
    const put = installAlm(service, { id: 'alm-fixes', lang: 'fr', by: 'recette', snapshots: paths.snapshots })
    if (!put.ok) { service.close(); rmSync(tmp, { recursive: true, force: true }); throw new Error('sandbox ALM: ' + (put.error || 'install failed')) }
    const db = service.byId(put.db).db
    return { sandbox: true, service, db, dbId: put.db, root: paths.root, recetteDir: recetteDir || join(paths.root, 'recette'), cleanup: () => { try { service.close() } finally { rmSync(tmp, { recursive: true, force: true }) } } }
  }
  const home = dshHomeOf()
  const service = makeService({ dir: join(home, 'kybernos', 'kybernos-db', 'dbs') })
  const found = findAlmDb(service, dbId)
  if (found === null) { service.close(); throw new Error(dbId ? 'no ALM database ' + dbId : 'no ALM database found on this computer') }
  const paths = pathsOf(service.dir)
  return { sandbox: false, service, db: found.db, dbId: found.id, root: paths.root, recetteDir: recetteDir || join(paths.root, 'recette'), cleanup: () => service.close() }
}

/** The project new versions and bugs attach to, when the base has one. */
export function defaultProjectId (db) {
  const row = db.list('project').find((p) => p.values && p.values.code_source !== 'external') || db.list('project')[0]
  return row?.id || null
}

export const loopFile = (root) => join(root, 'recette', 'loop.json')

export function writeLoopState (root, state) {
  try {
    const file = loopFile(root)
    mkdirSync(join(root, 'recette'), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID()
    writeFileSync(tmp, JSON.stringify({ v: 1, ...state, updatedAt: Date.now() }), { mode: 0o600 })
    renameSync(tmp, file)
  } catch { /* the loop goes on without a heartbeat */ }
}

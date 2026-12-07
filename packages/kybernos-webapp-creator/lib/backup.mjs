// backup.mjs — the restore drill of the plan's RPO/RTO numbers. `VACUUM INTO` snapshots the mini
// base consistently even while the app writes (WAL); restore puts the snapshot back and the drill
// measures both durations, so the numbers are real instead of promised.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const snapshotBase = (dir, sortie = null) => {
  const base = join(dir, 'donnees.sqlite')
  if (existsSync(base) !== true) return { ok: false, error: 'no donnees.sqlite in this app' }
  const cible = sortie ?? join(dir, '.deploy', 'backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite')
  const debut = Date.now()
  try {
    mkdirSync(join(cible, '..'), { recursive: true })
    const db = new DatabaseSync(base)
    db.exec("VACUUM INTO '" + cible.replace(/'/g, "''") + "'")
    db.close()
    return { ok: true, fichier: cible, ms: Date.now() - debut }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 120) }
  }
}

/** Restore a snapshot over the app's base. The app must be stopped — the drill asserts it. */
export function restoreBase (dir, fichier) {
  if (existsSync(fichier) !== true) return { ok: false, error: 'snapshot not found' }
  const base = join(dir, 'donnees.sqlite')
  const debut = Date.now()
  try {
    // sanity: the snapshot must open and hold _migrations before it replaces anything
    const db = new DatabaseSync(fichier)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
    db.close()
    if (tables.includes('_migrations') !== true) return { ok: false, error: 'the snapshot is not an app base' }
    rmSync(base, { force: true })
    rmSync(base + '-wal', { force: true })
    rmSync(base + '-shm', { force: true })
    copyFileSync(fichier, base)
    return { ok: true, ms: Date.now() - debut }
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 120) }
  }
}

// ── the versions kept for « Back to the previous version » ───────────────────
// A snapshot is taken before each launch of the app on this computer (that launch IS its publication here: the app goes on
// its local address with the new code). The newest ones are kept; restoring one first keeps the base it replaces as `undo-…`.
const SNAP = /^backup-(.+)\.sqlite$/
export const SNAPSHOTS_KEPT = 5

/** The snapshots of an app, newest first: `[{ fichier, nom }]`. */
export function listSnapshots (dir) {
  let noms = []
  try { noms = readdirSync(join(dir, '.deploy')) } catch (e) { return [] }
  return noms.filter((n) => SNAP.test(n)).sort().reverse().map((nom) => ({ nom, fichier: join(dir, '.deploy', nom) }))
}

/** Keep the `keep` newest snapshots; the others go. */
export function pruneSnapshots (dir, keep = SNAPSHOTS_KEPT) {
  const trop = listSnapshots(dir).slice(keep)
  for (const s of trop) rmSync(s.fichier, { force: true })
  return trop.length
}

/** Put the newest snapshot back over the base (the app must be stopped). The base it replaces is kept first as `.deploy/undo-<time>.sqlite`, the only one. */
export function restorePrevious (dir) {
  const derniere = listSnapshots(dir)[0]
  if (derniere === undefined) return { ok: false, error: 'no previous version saved for this app' }
  if (existsSync(join(dir, 'donnees.sqlite')) === true) {
    for (const n of readdirSync(join(dir, '.deploy'))) if (/^undo-.*\.sqlite$/.test(n)) rmSync(join(dir, '.deploy', n), { force: true })
    const garde = snapshotBase(dir, join(dir, '.deploy', 'undo-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite'))
    if (garde.ok !== true) return { ok: false, error: 'the current base could not be kept first: ' + garde.error }
  }
  const r = restoreBase(dir, derniere.fichier)
  return r.ok === true ? { ok: true, from: derniere.nom, ms: r.ms } : r
}

#!/usr/bin/env node
// Synthetic lifecycle checks for the paired DSH 0.4 workspace/schedule migration
// backup. Every home is a fresh mkdtemp directory; no real profile, network or
// lifecycle command outside the throw-away HOME is used.
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as engine from './lifecycle-engine.mjs'
import * as paquet from './paquet.mjs'

const ICI = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(ICI, '..')
const R = realpathSync(mkdtempSync(join(tmpdir(), 'kb-storage-migration-')))
let ko = 0
let n = 0
const ok = (titre, cond, detail = '') => {
  n += 1
  console.log(`${cond ? '✓' : '✗'} ${titre}${cond || detail === '' ? '' : ' — ' + String(detail).slice(0, 400)}`)
  if (!cond) ko += 1
}
const ecrire = (p, c) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, c) }
const lire = (p) => readFileSync(p, 'utf8')
const json = (p) => JSON.parse(lire(p))

const fsDisque = {
  existe: existsSync,
  lire: (p) => readFileSync(p, 'utf8'),
  ecrire: (p, c) => writeFileSync(p, c),
  ecrirePrive: (p, c) => writeFileSync(p, c, { mode: 0o600 }),
  creerRep: (p) => mkdirSync(p, { recursive: true }),
  creerRepPrive: (p) => mkdirSync(p, { recursive: true, mode: 0o700 }),
  lister: (p) => readdirSync(p),
  copier: (a, b) => cpSync(a, b),
  typeChemin: (p) => {
    try {
      const s = lstatSync(p)
      if (s.isSymbolicLink()) return 'lien'
      if (s.isFile()) return 'fichier'
      if (s.isDirectory()) return 'dossier'
      return 'autre'
    } catch (e) { return e.code === 'ENOENT' ? 'absent' : 'autre' }
  },
  renommer: (a, b) => renameSync(a, b),
  supprimer: (p, options = {}) => rmSync(p, { recursive: options.recursive === true, force: true }),
}

const workspace = (version) => version === 3
  ? {
      unit: { name: 'workspace', version },
      global: { initialized: true, workspaceIds: ['w1'], archivedSessionIds: [], pinnedSessionIds: [] },
      tables: {
        workspaces: { w1: { title: 'Demo', defaultEnvironmentId: 'e1', sessionIds: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' } },
        environments: { e1: { resources: [{ kind: 'dir', path: '/work/demo' }], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' } },
      },
    }
  : {
      unit: { name: 'workspace', version },
      global: { initialized: true, workspaceIds: ['w1'], archivedSessionIds: [], pinnedSessionIds: [] },
      tables: { workspaces: { w1: { path: '/work/demo', title: 'Demo', sessionIds: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' } } },
    }

const schedule = (version) => ({
  unit: { name: 'schedule', version },
  global: null,
  tables: {
    tasks: {
      t1: {
        record: { id: 't1', kind: 'at', title: 'Synthetic task', prompt: 'Say okay', scheduledAt: '2099-01-01T09:00:00.000Z' },
        target: version === 3 ? { kind: 'new', create: { destination: { kind: 'workspace', workspaceId: 'w1' } } } : { kind: 'new', create: { cwd: '/work/demo' } },
        status: 'active',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    },
  },
})

function nouveauHome (nom, { workspaceVersion = 2, scheduleVersion = 2, config = null } = {}) {
  const home = join(R, nom, 'home')
  const dshHome = join(home, '.dsh')
  const profile = join(dshHome, 'profiles', 'web')
  mkdirSync(profile, { recursive: true })
  mkdirSync(join(dshHome, 'storages'), { recursive: true })
  writeFileSync(join(profile, 'cordis.patch.yml'), config === null ? '[]\n' : config)
  if (workspaceVersion !== null) writeFileSync(join(dshHome, 'storages', 'workspace.json'), JSON.stringify(workspace(workspaceVersion)))
  if (scheduleVersion !== null) writeFileSync(join(dshHome, 'storages', 'schedule.json'), JSON.stringify(schedule(scheduleVersion)))
  return { home, dshHome, profile, storages: join(dshHome, 'storages') }
}

function ecrirePre (h) {
  writeFileSync(join(h.storages, 'workspace.json'), JSON.stringify(workspace(2)))
  writeFileSync(join(h.storages, 'schedule.json'), JSON.stringify(schedule(2)))
}
function ecrirePost (h) {
  writeFileSync(join(h.storages, 'workspace.json'), JSON.stringify(workspace(3)))
  writeFileSync(join(h.storages, 'schedule.json'), JSON.stringify(schedule(3)))
}

console.log('A. inspection: only the default JSON pair is accepted')
{
  const h = nouveauHome('inspect-pre')
  const v = engine.inspecterStockageMigration({ fs: fsDisque, ...h })
  ok('both version 2 stores are a pre-migration pair', v.ok === true && v.phase === 'pre' && v.domaines.workspace.version === 2 && v.domaines.schedule.version === 2, JSON.stringify(v))

  ecrirePost(h)
  const post = engine.inspecterStockageMigration({ fs: fsDisque, ...h })
  ok('both version 3 stores are recognised as post-migration', post.ok === true && post.phase === 'post')

  const vide = nouveauHome('inspect-empty', { workspaceVersion: null, scheduleVersion: null })
  const ev = engine.inspecterStockageMigration({ fs: fsDisque, ...vide })
  ok('two absent stores are a valid empty pre-migration pair', ev.ok === true && ev.phase === 'pre' && ev.domaines.workspace.present === false && ev.domaines.schedule.present === false)

  const unknown = nouveauHome('inspect-unknown')
  writeFileSync(join(unknown.storages, 'workspace.json'), JSON.stringify(workspace(4)))
  const uv = engine.inspecterStockageMigration({ fs: fsDisque, ...unknown })
  ok('an unknown workspace version is refused, not assumed compatible', uv.ok === false && uv.code === 'unsupported-storage')

  const doss = nouveauHome('inspect-dir')
  rmSync(join(doss.storages, 'workspace.json'))
  mkdirSync(join(doss.storages, 'workspace'))
  const dv = engine.inspecterStockageMigration({ fs: fsDisque, ...doss })
  ok('a per-record directory in place of workspace.json is refused', dv.ok === false && dv.code === 'unsupported-storage')

  const lien = nouveauHome('inspect-symlink')
  const dehors = join(R, 'inspect-symlink', 'outside.json')
  ecrire(dehors, JSON.stringify(workspace(2)))
  rmSync(join(lien.storages, 'workspace.json'))
  symlinkSync(dehors, join(lien.storages, 'workspace.json'))
  const lv = engine.inspecterStockageMigration({ fs: fsDisque, ...lien })
  ok('a symlinked store is refused', lv.ok === false && lv.code === 'unsupported-storage')

  const sqlite = nouveauHome('inspect-sqlite', {
    config: "- insert:\n    - id: storage-sqlite\n      name: '@deepseek-ai/dsh-storage-sqlite'\n      config:\n        path: /tmp/other.sqlite\n",
  })
  const sv = engine.inspecterStockageMigration({ fs: fsDisque, ...sqlite })
  ok('a SQLite storage route is refused', sv.ok === false && sv.code === 'unsupported-storage' && /SQLite/.test(sv.raison))

  const root = nouveauHome('inspect-root', {
    config: "- id: storage-json\n  name: '@deepseek-ai/dsh-storage-json'\n  config:\n    root: /tmp/elsewhere\n",
  })
  const rv = engine.inspecterStockageMigration({ fs: fsDisque, ...root })
  ok('a custom JSON storage root is refused', rv.ok === false && rv.code === 'unsupported-storage' && /root/.test(rv.raison))

  const routes = nouveauHome('inspect-routes', {
    config: "- id: storage-domain\n  config:\n    backend: json\n    routes:\n      workspace: sqlite\n",
  })
  const rtv = engine.inspecterStockageMigration({ fs: fsDisque, ...routes })
  ok('explicit storage-domain routes are refused', rtv.ok === false && rtv.code === 'unsupported-storage' && /routes/.test(rtv.raison))

  const db = nouveauHome('inspect-db')
  writeFileSync(join(db.storages, 'storage.sqlite'), 'not a database in this test')
  const bv = engine.inspecterStockageMigration({ fs: fsDisque, ...db })
  ok('a database file in the storage directory is refused', bv.ok === false && bv.code === 'unsupported-storage')

  const interrupted = nouveauHome('inspect-interrupted')
  writeFileSync(join(interrupted.storages, '.kybernos-restore-old-424242-workspace.json'), '{"unit":{"name":"workspace","version":2},"tables":{"workspaces":{}}}\n')
  const iv = engine.inspecterStockageMigration({ fs: fsDisque, ...interrupted })
  ok('an earlier interrupted restore staging file is refused regardless of its PID', iv.ok === false && iv.code === 'interrupted-restore' && /424242/.test(iv.raison), JSON.stringify(iv))
}

console.log('B. backup: both entries or nothing')
{
  const h = nouveauHome('backup')
  const dossier = join(R, 'backup', 'photo', 'stockage-migration')
  const preWs = lire(join(h.storages, 'workspace.json'))
  const preSch = lire(join(h.storages, 'schedule.json'))
  const b = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: h.dshHome, profileDir: h.profile, dossier, horloge: () => Date.parse('2026-12-23T10:00:00Z') })
  ok('both stores are backed up', b.ok === true && b.requis === true && lire(join(dossier, 'workspace.json')) === preWs && lire(join(dossier, 'schedule.json')) === preSch)
  const v = engine.verifierSauvegardeStockageMigration({ fs: fsDisque, dossier })
  ok('the manifest and both hashes verify', v.ok === true && v.manifeste.kind === engine.KIND_SAUVEGARDE_STOCKAGE && v.etat.workspace.version === 2 && v.etat.schedule.version === 2, JSON.stringify(v))
  if (process.platform !== 'win32') {
    ok('backup directory and files are owner-only', (statSync(dossier).mode & 0o777) === 0o700 && (statSync(join(dossier, 'workspace.json')).mode & 0o777) === 0o600)
  }

  const encore = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: h.dshHome, profileDir: h.profile, dossier, horloge: () => 1 })
  ok('an existing backup is never overwritten', encore.ok === false && encore.code === 'backup-exists' && lire(join(dossier, 'workspace.json')) === preWs)

  const vide = nouveauHome('backup-empty', { workspaceVersion: null, scheduleVersion: null })
  const de = join(R, 'backup-empty', 'photo', 'stockage-migration')
  const be = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: vide.dshHome, profileDir: vide.profile, dossier: de })
  const ve = engine.verifierSauvegardeStockageMigration({ fs: fsDisque, dossier: de })
  ok('an empty pair keeps two explicit absent entries', be.ok === true && ve.ok === true && ve.contenus.workspace === null && ve.contenus.schedule === null && !existsSync(join(de, 'workspace.json')))

  const post = nouveauHome('backup-post', { workspaceVersion: 3, scheduleVersion: 3 })
  const dp = join(R, 'backup-post', 'photo', 'stockage-migration')
  const bp = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: post.dshHome, profileDir: post.profile, dossier: dp })
  ok('an already migrated pair is not copied again', bp.ok === true && bp.requis === false && !existsSync(dp))

  const failHome = nouveauHome('backup-fail')
  const df = join(R, 'backup-fail', 'photo', 'stockage-migration')
  const fsFail = { ...fsDisque, ecrirePrive: (p, c) => { if (p.includes('schedule.json')) throw new Error('disk full'); writeFileSync(p, c, { mode: 0o600 }) } }
  const bf = engine.sauvegarderStockageMigration({ fs: fsFail, dshHome: failHome.dshHome, profileDir: failHome.profile, dossier: df })
  ok('a failure while writing the second store leaves no partial backup', bf.ok === false && !existsSync(df) && readdirSync(dirname(df)).length === 0, JSON.stringify(bf) + ' ' + JSON.stringify(readdirSync(dirname(df))))

  const changeHome = nouveauHome('backup-changed')
  const dc = join(R, 'backup-changed', 'photo', 'stockage-migration')
  let changeOnce = true
  const fsChange = {
    ...fsDisque,
    ecrirePrive: (p, c) => {
      writeFileSync(p, c, { mode: 0o600 })
      if (changeOnce && p.endsWith('manifest.json')) {
        changeOnce = false
        writeFileSync(join(changeHome.storages, 'workspace.json'), JSON.stringify(workspace(3)))
      }
    },
  }
  const bc = engine.sauvegarderStockageMigration({ fs: fsChange, dshHome: changeHome.dshHome, profileDir: changeHome.profile, dossier: dc })
  ok('a store changing during the copy refuses the backup', bc.ok === false && bc.code === 'storage-changed' && !existsSync(dc), JSON.stringify(bc))
}

console.log('C. verify and paired restore')
{
  const h = nouveauHome('restore')
  const dossier = join(R, 'restore', 'photo', 'stockage-migration')
  const b = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: h.dshHome, profileDir: h.profile, dossier })
  ok('fixture backup exists for restore', b.ok === true)
  const preWs = lire(join(h.storages, 'workspace.json'))
  const preSch = lire(join(h.storages, 'schedule.json'))
  ecrirePost(h)
  const postWs = lire(join(h.storages, 'workspace.json'))
  const postSch = lire(join(h.storages, 'schedule.json'))
  writeFileSync(join(h.storages, 'other-domain.json'), '{"keep":true}')
  const r = engine.restaurerStockageMigration({ fs: fsDisque, dshHome: h.dshHome, profileDir: h.profile, dossier })
  ok('both migrated stores are put back', r.ok === true && lire(join(h.storages, 'workspace.json')) === preWs && lire(join(h.storages, 'schedule.json')) === preSch)
  ok('newer live stores are kept as a recoverable copy before being replaced', r.recuperation !== undefined && r.recuperation !== null && lire(join(r.recuperation.dossier, 'workspace.json')) === postWs && lire(join(r.recuperation.dossier, 'schedule.json')) === postSch && existsSync(join(r.recuperation.dossier, 'manifest.json')), JSON.stringify(r.recuperation))
  ok('an unrelated domain file is untouched', lire(join(h.storages, 'other-domain.json')) === '{"keep":true}')
  ok('no restore staging file is left behind', readdirSync(h.storages).every((x) => !x.startsWith('.kybernos-restore-')))

  const interruptedHome = nouveauHome('restore-interrupted')
  const di = join(R, 'restore-interrupted', 'photo', 'stockage-migration')
  engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: interruptedHome.dshHome, profileDir: interruptedHome.profile, dossier: di })
  ecrirePost(interruptedHome)
  writeFileSync(join(interruptedHome.storages, '.kybernos-restore-new-999999-workspace.json'), '{}')
  const interruptedLive = [lire(join(interruptedHome.storages, 'workspace.json')), lire(join(interruptedHome.storages, 'schedule.json'))]
  const ri = engine.restaurerStockageMigration({ fs: fsDisque, dshHome: interruptedHome.dshHome, profileDir: interruptedHome.profile, dossier: di })
  ok('a restore refuses any earlier interrupted staging file before touching live stores', ri.ok === false && ri.code === 'interrupted-restore' && [lire(join(interruptedHome.storages, 'workspace.json')), lire(join(interruptedHome.storages, 'schedule.json'))].join('\n') === interruptedLive.join('\n'), JSON.stringify(ri))

  const absentHome = nouveauHome('restore-absent', { workspaceVersion: null, scheduleVersion: null })
  const da = join(R, 'restore-absent', 'photo', 'stockage-migration')
  const ba = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: absentHome.dshHome, profileDir: absentHome.profile, dossier: da })
  ok('absent-pair backup is valid', ba.ok === true)
  ecrirePost(absentHome)
  const ra = engine.restaurerStockageMigration({ fs: fsDisque, dshHome: absentHome.dshHome, profileDir: absentHome.profile, dossier: da })
  ok('restoring an absent pair removes the stores created later', ra.ok === true && !existsSync(join(absentHome.storages, 'workspace.json')) && !existsSync(join(absentHome.storages, 'schedule.json')))

  const corruptHome = nouveauHome('restore-corrupt')
  const dcor = join(R, 'restore-corrupt', 'photo', 'stockage-migration')
  engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: corruptHome.dshHome, profileDir: corruptHome.profile, dossier: dcor })
  ecrirePost(corruptHome)
  const liveWs = lire(join(corruptHome.storages, 'workspace.json'))
  const liveSch = lire(join(corruptHome.storages, 'schedule.json'))
  writeFileSync(join(dcor, 'schedule.json'), lire(join(dcor, 'schedule.json')).replace('Synthetic task', 'Tampered task'))
  const rc = engine.restaurerStockageMigration({ fs: fsDisque, dshHome: corruptHome.dshHome, profileDir: corruptHome.profile, dossier: dcor })
  ok('a modified backup member refuses the whole restore', rc.ok === false && rc.code === 'invalid-backup' && lire(join(corruptHome.storages, 'workspace.json')) === liveWs && lire(join(corruptHome.storages, 'schedule.json')) === liveSch)

  const missingHome = nouveauHome('restore-missing')
  const dmi = join(R, 'restore-missing', 'photo', 'stockage-migration')
  engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: missingHome.dshHome, profileDir: missingHome.profile, dossier: dmi })
  rmSync(join(dmi, 'workspace.json'))
  const rmi = engine.verifierSauvegardeStockageMigration({ fs: fsDisque, dossier: dmi })
  ok('a backup missing one member fails verification', rmi.ok === false && rmi.code === 'invalid-backup')

  const faultHome = nouveauHome('restore-fault')
  const dfa = join(R, 'restore-fault', 'photo', 'stockage-migration')
  engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: faultHome.dshHome, profileDir: faultHome.profile, dossier: dfa })
  ecrirePost(faultHome)
  const originWs = lire(join(faultHome.storages, 'workspace.json'))
  const originSch = lire(join(faultHome.storages, 'schedule.json'))
  const fsFault = {
    ...fsDisque,
    renommer: (a, b) => {
      if (a.includes('.kybernos-restore-new-') && b.endsWith('schedule.json')) throw new Error('injected rename failure')
      renameSync(a, b)
    },
  }
  const rf = engine.restaurerStockageMigration({ fs: fsFault, dshHome: faultHome.dshHome, profileDir: faultHome.profile, dossier: dfa })
  ok('a failure on the second live rename is reported as a failure', rf.ok === false && rf.code === 'restore-failed', JSON.stringify(rf))
  ok('the failed pair restore compensates to both original live files', lire(join(faultHome.storages, 'workspace.json')) === originWs && lire(join(faultHome.storages, 'schedule.json')) === originSch)
  ok('the failed pair restore leaves no staging files', readdirSync(faultHome.storages).every((x) => !x.startsWith('.kybernos-restore-')))

  const copyFaultHome = nouveauHome('restore-recovery-copy-fails')
  const dcf = join(R, 'restore-recovery-copy-fails', 'photo', 'stockage-migration')
  engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: copyFaultHome.dshHome, profileDir: copyFaultHome.profile, dossier: dcf })
  ecrirePost(copyFaultHome)
  const copyFaultWs = lire(join(copyFaultHome.storages, 'workspace.json'))
  const copyFaultSch = lire(join(copyFaultHome.storages, 'schedule.json'))
  const fsCopyFault = { ...fsDisque, ecrirePrive: (p, c) => { if (p.includes('storages-remplaces')) throw new Error('no space for recovery copy'); writeFileSync(p, c, { mode: 0o600 }) } }
  const rcf = engine.restaurerStockageMigration({ fs: fsCopyFault, dshHome: copyFaultHome.dshHome, profileDir: copyFaultHome.profile, dossier: dcf })
  ok('failure to keep the recoverable copy stops the restore before live writes', rcf.ok === false && rcf.code === 'recovery-copy-failed' && lire(join(copyFaultHome.storages, 'workspace.json')) === copyFaultWs && lire(join(copyFaultHome.storages, 'schedule.json')) === copyFaultSch && readdirSync(copyFaultHome.storages).every((x) => !x.startsWith('.kybernos-restore-')), JSON.stringify(rcf))

  const unsafeHome = nouveauHome('restore-unsupported')
  const dun = join(R, 'restore-unsupported', 'photo', 'stockage-migration')
  engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome: unsafeHome.dshHome, profileDir: unsafeHome.profile, dossier: dun })
  ecrirePost(unsafeHome)
  writeFileSync(join(unsafeHome.profile, 'cordis.patch.yml'), "- insert:\n    - name: '@deepseek-ai/dsh-storage-sqlite'\n")
  const liveUnsafe = lire(join(unsafeHome.storages, 'workspace.json'))
  const ru = engine.restaurerStockageMigration({ fs: fsDisque, dshHome: unsafeHome.dshHome, profileDir: unsafeHome.profile, dossier: dun })
  ok('an unsupported storage configuration stops a restore before writing', ru.ok === false && ru.code === 'unsupported-storage' && lire(join(unsafeHome.storages, 'workspace.json')) === liveUnsafe)
}

console.log('D. photo restore reports partial failure')
{
  const h = nouveauHome('photo-partial')
  const photo = join(h.dshHome, 'lifecycle', 'photos', 'p')
  mkdirSync(photo, { recursive: true })
  writeFileSync(join(photo, 'package.json'), '{"photo":true}\n')
  writeFileSync(join(photo, 'pnpm-lock.yaml'), '# photo\n')
  writeFileSync(join(photo, 'cordis.patch.yml'), '[]\n')
  writeFileSync(join(h.profile, 'package.json'), '{"live":true}\n')
  writeFileSync(join(h.profile, 'pnpm-lock.yaml'), '# live\n')
  writeFileSync(join(h.profile, 'cordis.patch.yml'), '# live\n')
  const fsFault = { ...fsDisque, ecrire: (p, c) => { if (p.endsWith('cordis.patch.yml')) throw new Error('injected write failure'); writeFileSync(p, c) } }
  const r = await engine.restaurerPhoto({ fs: fsFault, photosDir: join(h.dshHome, 'lifecycle', 'photos'), photoDossier: photo, profilDir: h.profile })
  ok('a failed photo file makes restorer report failure, not success', r.ok === false && r.echecs.some((x) => x.fichier === 'cordis.patch.yml'), JSON.stringify(r))
}

console.log('E. CLI rollback: pnpm failure is nonzero; success only after complete restore')
if (process.platform === 'win32') {
  console.log('SKIPPED: CLI rollback case — Windows (fake dsh/pnpm are shebang scripts)')
} else {
  const robot = join(R, 'robot')
  const modulePaths = paquet.fermetureModules(REPO, ['scripts/dsh-lifecycle.mjs'])
  for (const m of modulePaths) {
    mkdirSync(dirname(join(robot, m)), { recursive: true })
    cpSync(join(REPO, m), join(robot, m))
  }
  ecrire(join(robot, 'scripts', 'patches.json'), '[]\n')
  ecrire(join(robot, 'scripts', 'lifecycle-packages.json'), JSON.stringify({ packages: [] }, null, 2) + '\n')
  ecrire(join(robot, 'dsh-compat.json'), JSON.stringify({ dsh: { min: '0.1.0', max: '9.9.9', testees: [] } }, null, 2) + '\n')
  ecrire(join(robot, 'VERSION'), '0.1.4-test\n')

  const bin = join(R, 'bin')
  mkdirSync(bin, { recursive: true })
  const fake = (name, body) => { const p = join(bin, name); writeFileSync(p, '#!/usr/bin/env node\n' + body + '\n'); chmodSync(p, 0o755) }
  fake('dsh', `
const a = process.argv.slice(2)
if (a[0] === '--version' && process.env.FAKE_BARE === '1') process.exit(1)
if (a[0] === '--version') { console.log(process.env.FAKE_DSH_VERSION || '0.3.0-rc.3'); process.exit(0) }
if (a[0] === 'plugin') {
  if (process.env.FAKE_PLUGIN_MARKER) require('node:fs').writeFileSync(process.env.FAKE_PLUGIN_MARKER, 'plugin called')
  if (process.env.FAKE_DSH_PLUGIN_FAIL === '1') { console.error('ERR_PNPM_META_FETCH_FAIL: fetch failed'); process.exit(1) }
  process.exit(0)
}
if (a[0] === 'web') { console.log('dsh web: http://127.0.0.1:1'); if (process.env.TEST_PREFIX) setInterval(() => {}, 1000); else process.exit(0) }
else process.exit(0)
`)
  fake('pnpm', "console.log('11.0.0')")
  fake('lsof', 'process.exit(1)')
  fake('launchctl', `
const a = process.argv.slice(2)
if (a[0] === 'print-disabled') process.exit(0)
process.exit(1)
`)
  fake('npm', 'process.exit(1)')

  const home = join(R, 'cli-home')
  const dshHome = join(home, '.dsh')
  const profile = join(dshHome, 'profiles', 'web')
  const photos = join(dshHome, 'lifecycle', 'photos')
  const photoDossier = join(photos, '20261223000000')
  mkdirSync(profile, { recursive: true })
  mkdirSync(join(dshHome, 'storages'), { recursive: true })
  const oldPkg = JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2) + '\n'
  const oldLock = '# old lock\n'
  const oldPatch = '[]\n'
  writeFileSync(join(profile, 'package.json'), oldPkg)
  writeFileSync(join(profile, 'pnpm-lock.yaml'), oldLock)
  writeFileSync(join(profile, 'cordis.patch.yml'), oldPatch)
  writeFileSync(join(dshHome, 'storages', 'workspace.json'), JSON.stringify(workspace(2)))
  writeFileSync(join(dshHome, 'storages', 'schedule.json'), JSON.stringify(schedule(2)))
  const preWs = lire(join(dshHome, 'storages', 'workspace.json'))
  const preSch = lire(join(dshHome, 'storages', 'schedule.json'))
  const ph = await engine.photographier({ fs: fsDisque, profilDir: profile, photosDir: photos, horodatage: '20261223000000', versions: { global: '0.3.0-rc.3', plugin: 'test' }, horloge: () => Date.parse('2026-12-23T10:00:00Z') })
  ok('CLI fixture photo is complete', ph.ok === true)
  const b = engine.sauvegarderStockageMigration({ fs: fsDisque, dshHome, profileDir: profile, dossier: join(photoDossier, 'stockage-migration'), horloge: () => Date.parse('2026-12-23T10:00:00Z') })
  ok('CLI fixture has a valid paired backup', b.ok === true && b.requis === true)
  // What a first start of DSH 0.4 would have written.
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies: { newer: '1.0.0' }, dsh: { profile: { bundles: [] } } }, null, 2) + '\n')
  writeFileSync(join(profile, 'pnpm-lock.yaml'), '# newer lock\n')
  writeFileSync(join(profile, 'cordis.patch.yml'), '# newer patch\n')
  writeFileSync(join(dshHome, 'storages', 'workspace.json'), JSON.stringify(workspace(3)))
  writeFileSync(join(dshHome, 'storages', 'schedule.json'), JSON.stringify(schedule(3)))

  const env = {
    PATH: bin + delimiter + dirname(process.execPath) + ':/usr/bin:/bin',
    HOME: home, DSH_HOME: dshHome, TMPDIR: join(R, 'cli-tmp'), KB_PORT: '3987', LANG: 'C',
  }
  mkdirSync(env.TMPDIR, { recursive: true })
  for (const bare of [true, false]) {
    const boot = spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'bootstrap', '10.0.0', '--dry', '--port', '3987'], {
      cwd: R, encoding: 'utf8', timeout: 30000, env: { ...env, FAKE_BARE: bare ? '1' : '0', FAKE_DSH_VERSION: '10.0.0' },
    })
    const out = boot.stdout + boot.stderr
    ok(`bootstrap checks compatibility on ${bare ? 'bare' : 'existing'} installations before proposing any action`, boot.status === 1 && out.includes('has never been tested'), out.slice(-400))
  }
  const run = (extra = {}) => spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'rollback', '--port', '3987'], { env: { ...env, ...extra }, encoding: 'utf8', timeout: 60000, cwd: R })

  const dead = spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'verify'], { env, encoding: 'utf8', timeout: 35000, cwd: R })
  ok('an engine exiting immediately after printing its URL is not healthy', dead.status === 1 && /exited before/i.test(dead.stdout + dead.stderr), dead.stdout + dead.stderr)

  let r = run({ FAKE_DSH_PLUGIN_FAIL: '1' })
  const outFail = (r.stdout || '') + (r.stderr || '')
  ok('rollback exits nonzero when pnpm fails', r.status === 1, `status=${r.status} ${outFail.slice(-500)}`)
  ok('rollback never says "rollback done" after a pnpm failure', /rollback done/i.test(outFail) === false && /rollback INCOMPLETE|pnpm failed/i.test(outFail), outFail.slice(-500))
  ok('the failed rollback still restored both profile and storage files exactly', lire(join(profile, 'package.json')) === oldPkg && lire(join(profile, 'pnpm-lock.yaml')) === oldLock && lire(join(dshHome, 'storages', 'workspace.json')) === preWs && lire(join(dshHome, 'storages', 'schedule.json')) === preSch)
  const recRoot = join(dshHome, 'lifecycle', 'storages-remplaces')
  ok('the failed rollback still kept a recoverable copy of the replaced stores', existsSync(recRoot) && readdirSync(recRoot).length === 1 && /newer live stores kept as a recoverable copy/.test(outFail), outFail.slice(-700))

  // A second manual rollback: put newer data live again and make sure the
  // successful path keeps it recoverable instead of deleting it with its staging file.
  const newerPkg = '{"post":"newer data"}\n'
  const newerLock = '# newer lock\n'
  const newerPatch = '# newer patch\n'
  writeFileSync(join(profile, 'package.json'), newerPkg)
  writeFileSync(join(profile, 'pnpm-lock.yaml'), newerLock)
  writeFileSync(join(profile, 'cordis.patch.yml'), newerPatch)
  writeFileSync(join(dshHome, 'storages', 'workspace.json'), JSON.stringify(workspace(3)))
  writeFileSync(join(dshHome, 'storages', 'schedule.json'), JSON.stringify(schedule(3)))
  const newerWs = lire(join(dshHome, 'storages', 'workspace.json'))
  const newerSch = lire(join(dshHome, 'storages', 'schedule.json'))
  const recBefore = readdirSync(recRoot).sort()
  r = run()
  const outOk = (r.stdout || '') + (r.stderr || '')
  ok('rollback exits 0 only when pnpm and the paired restore succeed', r.status === 0 && /paired workspace\/schedule stores restored/.test(outOk) && /rollback done/.test(outOk), outOk.slice(-700))
  ok('success leaves the exact pre-migration pair in place', lire(join(dshHome, 'storages', 'workspace.json')) === preWs && lire(join(dshHome, 'storages', 'schedule.json')) === preSch)
  ok('no restore staging file remains after the CLI rollback', readdirSync(join(dshHome, 'storages')).every((x) => !x.startsWith('.kybernos-restore-')))
  const recAfter = readdirSync(recRoot).sort()
  const nouvelleRec = recAfter.find((x) => !recBefore.includes(x))
  ok('a successful manual rollback keeps newer post-migration data in a new recovery copy', nouvelleRec !== undefined && lire(join(recRoot, nouvelleRec, 'workspace.json')) === newerWs && lire(join(recRoot, nouvelleRec, 'schedule.json')) === newerSch && /newer live stores kept as a recoverable copy/.test(outOk), outOk.slice(-700))

  // A missing engine tree is refused before any live file is touched.
  writeFileSync(join(profile, 'package.json'), '{"live":"engine-tree-preflight"}\n')
  writeFileSync(join(dshHome, 'storages', 'workspace.json'), JSON.stringify(workspace(3)))
  writeFileSync(join(dshHome, 'storages', 'schedule.json'), JSON.stringify(schedule(3)))
  const beforeTreeRefusal = [lire(join(profile, 'package.json')), lire(join(dshHome, 'storages', 'workspace.json')), lire(join(dshHome, 'storages', 'schedule.json'))]
  r = run({ FAKE_DSH_VERSION: '0.3.0-rc.4' })
  const outTree = (r.stdout || '') + (r.stderr || '')
  ok('rollback refuses an absent photo engine tree before live writes', r.status === 1 && /engine 0\.3\.0-rc\.3.*tree is absent/i.test(outTree), outTree.slice(-500))
  ok('the refused absent-engine rollback changed neither profile nor stores', [lire(join(profile, 'package.json')), lire(join(dshHome, 'storages', 'workspace.json')), lire(join(dshHome, 'storages', 'schedule.json'))].join('\n') === beforeTreeRefusal.join('\n'))

  // Unknown PID-probe results must refuse, never assume the server is stopped.
  const binNoProbe = join(R, 'bin-no-probe')
  mkdirSync(binNoProbe, { recursive: true })
  for (const name of ['dsh', 'pnpm', 'launchctl', 'npm']) cpSync(join(bin, name), join(binNoProbe, name))
  const envNoProbe = { ...env, PATH: binNoProbe + delimiter + dirname(process.execPath) }
  r = spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'rollback', '--port', '3987'], { env: envNoProbe, encoding: 'utf8', timeout: 60000, cwd: R })
  const outNoProbe = (r.stdout || '') + (r.stderr || '')
  ok('rollback fails closed when the server-state probe is unknown', r.status === 1 && /cannot determine whether DSH is running/.test(outNoProbe), outNoProbe.slice(-500))
  ok('the unknown-probe refusal changed neither profile nor stores', [lire(join(profile, 'package.json')), lire(join(dshHome, 'storages', 'workspace.json')), lire(join(dshHome, 'storages', 'schedule.json'))].join('\n') === beforeTreeRefusal.join('\n'))

  // The photo names an older engine than the current one. Put an engine tree in
  // place so the preflight passes, then make npm fail to find its global prefix.
  // The link switch fails: the robot must skip pnpm/patches and refuse success,
  // and the final version readback must also disagree with the photo.
  const engineTree = join(dshHome, 'kybernos', 'moteur', '0.3.0-rc.3', 'node_modules', '.bin', 'dsh')
  ecrire(engineTree, '/// fixture\n')
  chmodSync(engineTree, 0o755)
  const marker = join(R, 'plugin-called-after-failed-switch')
  r = run({ FAKE_DSH_VERSION: '0.3.0-rc.4', FAKE_PLUGIN_MARKER: marker })
  const outSwitch = (r.stdout || '') + (r.stderr || '')
  ok('a failed engine link switch is nonzero, never a success', r.status === 1 && /rollback done/i.test(outSwitch) === false && /engine link: npm global prefix unavailable/.test(outSwitch), outSwitch.slice(-700))
  ok('pnpm reinstall and patches are skipped after the failed switch', existsSync(marker) === false && /skipping profile reinstall and patches/.test(outSwitch), outSwitch.slice(-700))
  ok('the final engine version readback is checked and disagrees with the photo', /engine version readback is 0\.3\.0-rc\.4, expected 0\.3\.0-rc\.3/.test(outSwitch), outSwitch.slice(-700))

  // npm links the new binary under its prefix, but an older executable earlier
  // on PATH still answers. The installer must not align the profile to that lie.
  const prefix = join(R, 'shadowed-prefix')
  mkdirSync(join(prefix, 'bin'), { recursive: true })
  fake('npm', `
const fs = require('node:fs')
if (process.argv[2] === 'prefix') console.log(process.env.TEST_PREFIX)
else if (process.argv[2] === 'install') {
  fs.mkdirSync('node_modules/@deepseek-ai/dsh', { recursive: true })
  fs.mkdirSync('node_modules/.bin', { recursive: true })
  fs.writeFileSync('node_modules/.bin/dsh', '#!/bin/sh\\necho ' + require(process.cwd() + '/package.json').dependencies['@deepseek-ai/dsh'] + '\\n', { mode: 0o755 })
} else process.exit(1)
`)
  writeFileSync(join(profile, 'package.json'), oldPkg)
  writeFileSync(join(dshHome, 'storages', 'workspace.json'), preWs)
  writeFileSync(join(dshHome, 'storages', 'schedule.json'), preSch)
  const shadow = spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'upgrade', '0.3.0-rc.3', '--no-autostart', '--port', '3987'], {
    cwd: R, encoding: 'utf8', timeout: 60000, env: { ...env, PATH: env.PATH + delimiter + join(prefix, 'bin'), FAKE_DSH_VERSION: '0.3.0-rc.1', TEST_PREFIX: prefix },
  })
  const transcript = shadow.stdout + shadow.stderr
  ok('a shadowed target is rejected before profile alignment', shadow.status === 1 && /PATH resolves DSH 0\.3\.0-rc\.1, expected 0\.3\.0-rc\.3/.test(transcript) && !transcript.includes('aligning the settings sheet'), transcript.slice(-1000))

  const policy = { min: '0.1.6-alpha.2', defaultMax: '0.3.0-rc.3', max: '0.4.0-alpha.1', testees: ['0.3.0-rc.3', '0.4.0-alpha.1'] }
  ecrire(join(robot, 'dsh-compat.json'), JSON.stringify({ dsh: policy }))
  fake('npm', `
if (process.argv[2] !== 'view') process.exit(1)
console.log(JSON.stringify(process.argv[4] === 'dist-tags'
  ? { latest: '0.3.0-rc.4', next: '0.3.0-rc.5', alpha: '0.4.0-alpha.1' }
  : ['0.3.0-rc.1', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.1']))
`)
  const auto = spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'bootstrap', '--dry', '--port', '3987'], {
    cwd: R, encoding: 'utf8', timeout: 30000, env: { ...env, FAKE_BARE: '1' },
  })
  ok('bare bootstrap skips all three newer tags and selects the default ceiling', auto.status === 0 && auto.stdout.includes('engine 0.3.0-rc.3 would be put in place'), auto.stdout + auto.stderr)

  // Model pnpm replacing a dependency with its pristine copy. The compatibility
  // operation must see that copy, both on success and on a failed boot rollback.
  const dependency = join(profile, 'node_modules', '@test', 'dependency')
  mkdirSync(dependency, { recursive: true })
  const state = join(dependency, 'state.txt')
  ecrire(join(robot, 'scripts', 'patches.json'), JSON.stringify([{ id: 'fixture', cible: '@test/dependency', script: 'fixture.mjs' }]))
  ecrire(join(robot, 'scripts', 'fixture.mjs'), `import { writeFileSync, readFileSync } from 'node:fs'
    if (process.argv.includes('--check')) process.exit(readFileSync(process.env.TEST_DEP, 'utf8') === 'checked' ? 0 : 1)
    writeFileSync(process.env.TEST_DEP, 'checked')`)
  fake('dsh', `const fs = require('node:fs'); const dep = process.env.TEST_DEP
    if (process.argv[2] === '--version') console.log('0.3.0-rc.3')
    if (process.argv[2] === 'plugin') fs.writeFileSync(dep, 'fresh')
    if (process.argv[2] === 'web') {
      console.log('dsh web: http://127.0.0.1:1')
      if (process.env.BAD_BOOT && fs.readFileSync(dep, 'utf8') !== 'baseline') process.exit(1)
      setInterval(() => {}, 1000)
    }`)
  for (const fail of ['', '1']) {
    ecrire(state, 'baseline')
    const attempt = spawnSync(process.execPath, [join(robot, 'scripts', 'dsh-lifecycle.mjs'), 'upgrade', '--no-autostart', '--port', '3987'], {
      cwd: R, encoding: 'utf8', timeout: 60000, env: { ...env, TEST_DEP: state, BAD_BOOT: fail },
    })
    ok(`the refreshed dependency is checked after ${fail ? 'automatic rollback' : 'upgrade'}`, attempt.status === (fail ? 1 : 0) && lire(state) === 'checked', lire(state) + ': ' + (attempt.stdout + attempt.stderr).slice(-360))
  }
  ecrire(join(robot, 'scripts', 'fixture.mjs'), 'process.exit(1)')
  const failedPatch = run({ TEST_DEP: state })
  ok('manual rollback cannot report success with an incompatible restored dependency', failedPatch.status === 1 && /patches could not all be re-applied/.test(failedPatch.stdout) && !/rollback done/i.test(failedPatch.stdout), failedPatch.stdout.slice(-380))
}

rmSync(R, { recursive: true, force: true })
console.log('\nSTORAGE MIGRATION — ' + n + ' assertions, ' + ko + ' failure(s)')
process.exit(ko === 0 ? 0 : 1)

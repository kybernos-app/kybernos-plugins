#!/usr/bin/env node
// V9-B2: `uninstall --dry` and `rollback --dry` print the plan and never touch the profile, photos or journal.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let fails = 0
const check = (name, ok, detail = '') => { if (!ok) fails += 1; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`) }

const home = mkdtempSync(join(tmpdir(), 'kb-lifecycle-dry-'))
const dsh = join(home, '.dsh')
const profil = join(dsh, 'profiles', 'web')
const photosDir = join(dsh, 'lifecycle', 'photos')
const photo1 = join(photosDir, '20261214010000')
const journal = join(dsh, 'lifecycle', 'journal.jsonl')
const env = { HOME: home, DSH_HOME: dsh, KBLIFE_PROFIL: profil, PATH: [dirname(process.execPath), '/usr/bin', '/bin'].join(':'), KB_PORT: '3997' }

try {
  mkdirSync(profil, { recursive: true })
  mkdirSync(photo1, { recursive: true })
  const currentPkg = JSON.stringify({
    name: 'dsh-profile-web',
    dependencies: { '@local/kybernos': 'link:/x', '@local/kybernos-theme': 'link:/y', 'other-pkg': '1.0.0' },
    dsh: { profile: { bundles: ['@local/kybernos', '@local/kybernos-theme', 'other-pkg'] } }
  }, null, 2) + '\n'
  const photoPkg = JSON.stringify({ name: 'dsh-profile-web', dependencies: { 'other-pkg': '1.0.0' } }, null, 2) + '\n'
  writeFileSync(join(profil, 'package.json'), currentPkg)
  writeFileSync(join(profil, 'cordis.patch.yml'), '# current\n')
  writeFileSync(join(photo1, 'package.json'), photoPkg)
  writeFileSync(join(photo1, 'cordis.patch.yml'), '# photo\n')
  writeFileSync(join(photo1, 'versions.txt'), 'engine 0.2.3-rc.1\nplugin 0.1.3\n')

  const run = (args) => spawnSync(process.execPath, [join(REPO, 'scripts', 'dsh-lifecycle.mjs'), ...args], { env, encoding: 'utf8', timeout: 30000 })

  // 1. uninstall --dry
  const u = run(['uninstall', '--dry'])
  check('uninstall --dry: exits 0 and describes the dry-run plan', u.status === 0 && /DRY:/.test(u.stdout) && /@local\/kybernos/.test(u.stdout) && /nothing was changed/.test(u.stdout), `exit ${u.status} out=${JSON.stringify(u.stdout)}`)
  check('uninstall --dry: package.json unchanged', readFileSync(join(profil, 'package.json'), 'utf8') === currentPkg)
  check('uninstall --dry: no safety photo added and no journal written', readdirSync(photosDir).length === 1 && !existsSync(journal))

  // 2. rollback --dry (latest photo)
  const r = run(['rollback', '--dry'])
  check('rollback --dry: exits 0 and prints the photo and files it would restore', r.status === 0 && /DRY: would restore photo/.test(r.stdout) && /20261214010000/.test(r.stdout) && /package\.json/.test(r.stdout) && /0\.2\.3-rc\.1/.test(r.stdout) && /nothing was changed/.test(r.stdout), `exit ${r.status} out=${JSON.stringify(r.stdout)}`)
  check('rollback --dry: profile files unchanged and no journal written', readFileSync(join(profil, 'package.json'), 'utf8') === currentPkg && readFileSync(join(profil, 'cordis.patch.yml'), 'utf8') === '# current\n' && !existsSync(journal))

  // 3. rollback --dry --photo <nonexistent>
  const rMiss = run(['rollback', '--dry', '--photo', join(photosDir, 'does-not-exist')])
  check('rollback --dry with missing --photo: exits 1 and touches nothing', rMiss.status === 1 && /not found/.test(rMiss.stdout) && !existsSync(journal), `exit ${rMiss.status}`)
} finally {
  rmSync(home, { recursive: true, force: true })
}

process.exit(fails === 0 ? 0 : 1)

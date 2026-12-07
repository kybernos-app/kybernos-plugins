// Tests of the `brick-model` skill (Bricks, once a plugin, a skill since 2026-12-07): its folder is sound and seedable, its command builds
// a ready-made model and a drawn one, continues a model, reads it back and says what went wrong, and the page it writes is standalone and
// cannot be broken out of by a spec. Offline, no browser (the page was looked at by hand when the skill was made).
//   (cd packages/kybernos-plugin && node test-brick-model.mjs)
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { seedSkills } from './seed-skills.mjs'
import { listCompanions, seedSkillFiles } from './seed-skill-files.mjs'
import { borner, construireDossier, DUREE_DEFAUT_MS, DUREE_MAX_MS, DUREE_MIN_MS, main, nettoyer, OPS_CONNUES } from './skills/brick-model/scripts/bricks.mjs'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const SKILLS = join(HERE, 'skills')
const SKILL = join(SKILLS, 'brick-model')
let failed = 0
let total = 0
const check = (name, ok, detail) => {
  total += 1
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}
const root = mkdtempSync(join(tmpdir(), 'kb-bricks-'))
const allFiles = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)).split('\\').join('/')).sort()
const spec = (nom, obj) => { const f = join(root, nom + '.json'); writeFileSync(f, JSON.stringify(obj)); return f }

console.log('the folder')
{
  const text = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  const head = /^---\nname: (brick-model)\ndescription: (.+)\nwhenToUse: (.+)\n---\n/.exec(text)
  check('SKILL.md has its front matter (name, description, whenToUse) and the name is the folder\'s', head !== null)
  check('the description fits what DSH accepts (1 024 characters) and SKILL.md the vetting limit (24 KB)', head !== null && head[2].length <= 1024 && Buffer.byteLength(text) <= 24 * 1024)
  const files = allFiles(SKILL)
  const sized = files.map((f) => ({ f, n: statSync(join(SKILL, f)).size }))
  check('every file is seedable (names, links, size)', JSON.stringify(listCompanions(SKILL).concat(['SKILL.md']).sort()) === JSON.stringify(files), files.join(', '))
  check('within the limits of a skill folder: at most 50 files, 256 KiB each, 1 MiB in all', files.length <= 50 && sized.every((x) => x.n <= 262144) && sized.reduce((s, x) => s + x.n, 0) <= 1048576)
  check('no personal path or address in it', files.every((f) => !/\/Users\/|@gmail|@yopmail/.test(readFileSync(join(SKILL, f), 'utf8'))))
  const cmds = [...text.matchAll(/bricks\.mjs"?\s+(doctor|build|add|info)\b/g)].map((m) => m[1])
  const src = readFileSync(join(SKILL, 'scripts', 'bricks.mjs'), 'utf8')
  check('every subcommand SKILL.md tells to run is implemented', cmds.length >= 3 && cmds.every((c) => src.includes("cmd === '" + c + "'")), cmds.join())
  const tableau = [...text.matchAll(/^\| `([a-z]+)`/gm)].map((m) => m[1])
  check('every op the table of SKILL.md names is one the command knows', tableau.length >= 9 && tableau.every((o) => OPS_CONNUES.includes(o)), tableau.join())
  check('brick-model is in the list of skills the plugin seeds', /const KB_SHIPPED_SKILLS = \[[^\]]*'brick-model'/.test(readFileSync(join(HERE, 'index.js'), 'utf8')))
}

console.log('the spec')
{
  check('the duration is bounded, and a missing one is the default', borner(10) === DUREE_MIN_MS && borner(1e9) === DUREE_MAX_MS && borner('x') === DUREE_DEFAUT_MS && borner(4000) === 4000)
  const n = nettoyer({ ops: [{ op: 'rect' }, null, 'x', { op: 'laser' }], lang: 'de', titre: ' T ' })
  check('ops keep the objects only, an unknown op is named, a language other than fr reads en', n.ops.length === 2 && n.alertes.join().includes('laser') && n.lang === 'en' && n.titre === 'T')
}

console.log('the command')
{
  const d = main(['doctor'])
  check('doctor runs the engine and lists the nine ready-made models', d.ok === true && d.modeles.length === 9 && d.modeles.includes('castle'))
  const a = join(root, 'a')
  const r1 = main(['build', '--spec', spec('a', { prompt: 'un phare sur le port', lang: 'fr', duree_ms: 3000 }), '--out', a])
  check('a prompt reaches a ready-made model, named, with a warning that says so', r1.ok && r1.source === 'archetype' && r1.cle === 'lighthouse' && r1.titre === 'Harbor Lighthouse' && r1.briques > 100 && r1.alertes.some((x) => /ready-made/.test(x)), JSON.stringify(r1).slice(0, 200))
  check('the folder holds the page and the spec', existsSync(join(a, 'bricks.html')) && JSON.parse(readFileSync(join(a, 'spec.json'), 'utf8')).duree_ms === 3000)
  const r2 = main(['add', '--spec', spec('a2', { ops: [{ op: 'tree', x: -4, y: -4, z: 1, h: 5, group: 'Pine' }] }), '--out', a])
  check('add lays the new ops after the model, keeps its name, and the reading counts them', r2.ok && r2.source === 'ops' && r2.titre === 'Harbor Lighthouse' && r2.briques > r1.briques && r2.groupes.includes('Pine') && r2.lots === 2, JSON.stringify(r2).slice(0, 240))
  let refus = null
  try { main(['add', '--spec', spec('a3', { prompt: 'a castle' }), '--out', a]) } catch (e) { refus = String(e.message) }
  check('add with no ops is refused (a prompt does not change a model)', refus !== null && /needs ops/.test(refus))
  const b = join(root, 'b')
  const r3 = main(['build', '--spec', spec('b', { titre: 'Garden', ops: [{ op: 'plate', x: 0, y: 0, z: 0, w: 10, d: 10, color: '#4C9A52', group: 'Lawn' }, { op: 'rect', x: 2, y: 2, z: 1, w: 4, d: 4, h: 6, color: '#C4291C', group: 'Shed' }, { op: 'cone', cx: 7, cy: 7, z: 1, r: 2, niveaux: 3, color: '#2A6FD6' }] }), '--out', b])
  check('drawn ops build exactly what they say: three batches, sized from the ground up', r3.ok && r3.source === 'ops' && r3.titre === 'Garden' && r3.lots === 3 && r3.groupes.includes('Lawn') && r3.groupes.includes('Shed') && r3.taille.largeur === 10 && r3.alertes.length === 0, JSON.stringify(r3).slice(0, 240))
  const r4 = main(['build', '--spec', spec('c', { ops: [{ op: 'archetype', cle: 'chateau' }, { op: 'archetype', cle: 'spaceship' }] }), '--out', join(root, 'c')])
  check('a ready-made model asked in French is found; an unknown one is said, not silently empty', r4.briques > 100 && r4.alertes.some((x) => /spaceship/.test(x)))
  const r5 = main(['build', '--spec', spec('d', { ops: [{ op: 'laser' }] }), '--out', join(root, 'd')])
  check('ops that lay nothing say so', r5.briques === 0 && r5.alertes.some((x) => /no brick/.test(x)))
  const i = main(['info', b])
  check('info reads a model back without writing', i.ok && i.briques === r3.briques && i.titre === 'Garden')
  const cli = spawnSync(process.execPath, [join(SKILL, 'scripts', 'bricks.mjs'), 'info', join(root, 'nope')], { encoding: 'utf8' })
  check('an error exits 1 with ok:false in JSON', cli.status === 1 && JSON.parse(cli.stdout).ok === false)
}

console.log('the page')
{
  const out = join(root, 'x')
  construireDossier({ specBrute: { titre: '</title><script>alert(1)</script>', ops: [{ op: 'rect', w: 2, d: 2, color: '#123456', group: '</script><img src=x onerror=alert(2)>' }] }, out })
  const html = readFileSync(join(out, 'bricks.html'), 'utf8')
  check('a title or a group cannot close the page\'s tags', !html.includes('<script>alert(1)') && !/<\/script><img/i.test(html))
  check('the page is standalone: no network address, no import', !/https?:\/\//.test(html.replace(/<!--[\s\S]*?-->/g, '')) && !/\bimport\s*\(|\bimport\s+[{*\w]/.test(html))
  // The page's scripts run as written: the engine sets KBRICKS, the player builds the model (no DOM here, so only up to the canvas).
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  const ctx = { window: {}, console }
  ctx.window = ctx
  vm.createContext(ctx)
  vm.runInContext(scripts[0], ctx)
  check('the embedded engine runs and sets KBRICKS', typeof ctx.KBRICKS?.construire === 'function')
}

console.log('a seeded copy is self-contained')
{
  const home = join(root, 'home')
  mkdirSync(home)
  const a = seedSkills({ home, sourceDir: SKILLS, names: ['brick-model'] })[0]
  const b = seedSkillFiles({ home, sourceDir: SKILLS, names: ['brick-model'] })[0]
  check('SKILL.md and every file beside it land in <home>/skills/brick-model', a.action === 'created' && b.action === 'seeded' && b.counts.created === allFiles(SKILL).length - 1, JSON.stringify([a, b]))
  const seeded = join(home, 'skills', 'brick-model')
  const r = spawnSync(process.execPath, [join(seeded, 'scripts', 'bricks.mjs'), 'build', '--spec', spec('s', { prompt: 'robot' }), '--out', join(root, 's')], { encoding: 'utf8' })
  check('the command works from the seeded copy', r.status === 0 && JSON.parse(r.stdout).cle === 'robot' && existsSync(join(root, 's', 'bricks.html')), (r.stdout + r.stderr).slice(0, 300))
}

rmSync(root, { recursive: true, force: true })
console.log(`\nbrick-model: ${total - failed}/${total} checks passed`)
process.exit(failed === 0 ? 0 : 1)

// ── Packaging test ──────────────────────────────────────────────────────────
//
// Two stages, kept apart on purpose:
//   · the MANIFEST and its VERIFICATION — pure, proven in memory, so always green
//     whatever the machine;
//   · the CONTENT — read from the real repository, because that is the question
//     that matters (« what leaves for the tester? ») and a derived content can
//     silently lose a bundle.
//
// Usage: node scripts/test-paquet.mjs   (0 = all green)
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { construireManifest, verifierManifest, listerContenu, dependancesDesPatchs, fichiersSales, verdictArbrePropre, estBruit, exclureIgnores, importsRelatifs, fermetureModules, SCRIPTS_DU_ROBOT, FICHIERS_DE_SERVICE, LANCEURS, FICHIERS_DE_LICENCE, FICHIERS_D_ACTIVATION } from './paquet.mjs'

const isFile = (root, path) => {
  try { return statSync(join(root, path)).isFile() === true } catch (e) { return false }
}
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let passed = 0
const failures = []
const check = (title, condition) => {
  if (condition) passed += 1
  else failures.push(title)
}

// ── 1. a fake repository in memory ──────────────────────────────────────────
const fake = {
  'a.txt': Buffer.from('hello'),
  'b/c.txt': Buffer.from('world'),
  'z.txt': Buffer.from(''),
}
const readFake = (path) => {
  if (!(path in fake)) throw new Error('missing: ' + path)
  return fake[path]
}
const manifest = construireManifest({
  liste: ['z.txt', 'a.txt', 'b/c.txt'], // out of order on purpose
  lire: readFake,
  version: '1.2.3',
  plateforme: 'mac',
  compat: { 'dsh.min': '0.1.6-alpha.2', 'dsh.max': '0.1.7-alpha.1' },
  horloge: () => '2026-09-23T00:00:00.000Z',
})
check('manifest: paths are sorted', manifest.fichiers.map((f) => f.chemin).join(',') === 'a.txt,b/c.txt,z.txt')
check('manifest: bytes are counted', manifest.fichiers[0].octets === 5)
check('manifest: an empty file weighs 0 bytes and has a fingerprint', manifest.fichiers[2].octets === 0 && manifest.fichiers[2].sha256.length === 64)
check('manifest: the total adds up the files', manifest.total.fichiers === 3 && manifest.total.octets === 10)
check('manifest: version and platform are carried', manifest.version === '1.2.3' && manifest.plateforme === 'mac')
check('manifest: compatibility is carried', manifest.dsh['dsh.max'] === '0.1.7-alpha.1')
check('manifest: the date comes from the injected clock', manifest.creeLe === '2026-09-23T00:00:00.000Z')
check('manifest: two different contents have two fingerprints', manifest.fichiers[0].sha256 !== manifest.fichiers[1].sha256)

// ── 2. verification, in all three directions ────────────────────────────────
const intact = verifierManifest({ manifest, lire: readFake, presents: ['manifest.json', 'a.txt', 'b/c.txt', 'z.txt'] })
check('verification: an intact archive passes', intact.ok === true && intact.ecarts.length === 0)
check('verification: the manifest does not accuse itself', intact.ecarts.length === 0)
const readVersioned = (c) => (c === 'VERSION' ? Buffer.from('1.0.0-beta.1\n') : Buffer.from('hello'))
const withVersion = verifierManifest({ manifest: construireManifest({ liste: ['VERSION', 'a.txt'], lire: readVersioned, version: '1.0.0-beta.1', plateforme: 'mac' }), lire: readVersioned, presents: ['VERSION', 'a.txt', 'manifest.json'] })
check('verification: VERSION is listed and verified', withVersion.ok === true)

const modified = verifierManifest({ manifest, lire: (c) => (c === 'a.txt' ? Buffer.from('hello!') : readFake(c)), presents: ['a.txt'] })
check('verification: one extra byte is seen', modified.ok === false && modified.ecarts.length === 1)
check('verification: the discrepancy says « modifie »', modified.ecarts[0].type === 'modifie')
check('verification: the discrepancy gives both fingerprints', modified.ecarts[0].attendu !== modified.ecarts[0].obtenu)

const missing = verifierManifest({ manifest, lire: (c) => { if (c === 'b/c.txt') throw new Error('missing'); return readFake(c) }, presents: ['a.txt'] })
check('verification: a missing file is seen', missing.ecarts.length === 1 && missing.ecarts[0].type === 'manquant')

const extra = verifierManifest({ manifest, lire: readFake, presents: ['a.txt', 'b/c.txt', 'z.txt', 'intruder.sh'] })
check('verification: an extra file is seen', extra.ecarts.length === 1 && extra.ecarts[0].type === 'en-trop')
check('verification: the intruder is named', extra.ecarts[0].chemin === 'intruder.sh')

// ── 3. the real content of the repository ───────────────────────────────────
const content = listerContenu(REPO)
check('content: it is well populated', content.length > 40)
check('content: paths are sorted', content.join('\n') === [...content].sort().join('\n'))
check('content: the main bundle is there', content.includes('packages/kybernos-plugin/index.js') && content.includes('packages/kybernos-plugin/client.js'))
check('content: the twelve bundles are there', ['kybernos-theme', 'kybernos-models', 'kybernos-skills', 'kybernos-slash', 'kybernos-sessions', 'kybernos-relance', 'kybernos-flow', 'kybernos-composio', 'kybernos-cloud', 'kybernos-maintenance', 'dsh-media-player', 'dsh-mermaid'].every((d) => content.some((c) => c.startsWith('packages/' + d + '/'))))
check('content: the robot is there', SCRIPTS_DU_ROBOT.every((c) => content.includes(c)))
check('content: the four launchers are there', LANCEURS.every((c) => content.includes(c)))
check('content: one Unix and one Windows launcher per gesture', LANCEURS.length === 4 && LANCEURS.some((c) => c.endsWith('.cmd')))
check('content: compatibility is there', content.includes('dsh-compat.json'))
check('content: the licence, the NOTICE and the third-party licences travel with the code', FICHIERS_DE_LICENCE.every((c) => content.includes(c)))
check('content: those files exist on disk', FICHIERS_DE_LICENCE.every((c) => existsSync(join(REPO, c))))
check('content: the activation manifest travels with the robot that reads it', FICHIERS_D_ACTIVATION.includes('docs/beta/satellites.json') && FICHIERS_D_ACTIVATION.every((c) => content.includes(c) && existsSync(join(REPO, c))))
check('content: no mockup (171 MB of docs) leaves, only the activation manifest', content.filter((c) => c.startsWith('docs/')).join() === FICHIERS_D_ACTIVATION.join())
check('content: no test leaves', !content.some((c) => c.startsWith('scripts/test-')))
check('content: neither node_modules nor .git', !content.some((c) => c.includes('node_modules') || c.startsWith('.git')))

// ── 4. the robot's files really exist ───────────────────────────────────────
for (const path of [...SCRIPTS_DU_ROBOT, ...LANCEURS, ...FICHIERS_DE_SERVICE]) {
  check('exists on disk: ' + path, existsSync(join(REPO, path)) || FICHIERS_DE_SERVICE.includes(path))
}
check('VERSION carries a readable version', /^\d+\.\d+\.\d+/.test(readFileSync(join(REPO, 'VERSION'), 'utf8').trim()))

// ── 5. what a patch script depends on travels WITH it ───────────────────────
// Lesson of 2026-09-23: the archive carried the four patch scripts but none of
// their files — queue-move had neither its diff nor its check, and none had the
// root module. The defect only showed at the tester's, on a new machine. These
// assertions hold the whole class.
const patches = JSON.parse(readFileSync(join(REPO, 'scripts', 'patches.json'), 'utf8'))
const dependencies = dependancesDesPatchs(REPO, patches)
check('the dependencies of the patches are derived from the source', dependencies.length >= 5)
for (const path of dependencies) check('exists on disk: ' + path, existsSync(join(REPO, path)))
for (const path of dependencies) check('travels in the archive: ' + path, content.includes(path))
check('the declared root travels (racine-dsh.mjs)', content.includes('scripts/racine-dsh.mjs'))
check('the queue-move diff travels', content.includes('scripts/dsh-queue-move-017.patch'))
check('the queue-move check travels', content.includes('scripts/check-queue-move.mjs'))

// ── 6. REMOVED patches (P3) ─────────────────────────────────────────────────
// Deleting an entry of `patches.json` would leave the patch APPLIED on the
// machines that already have it — and the rollback, which reads that same file,
// could not undo it. So a patch is removed by keeping its entry, marked
// `retire`, and the robot undoes it instead of applying it. These assertions
// hold the whole class: an entry removed without its script would be
// irreversible.
check('patches.json reads', Array.isArray(patches) && patches.length >= 3)
check('every entry carries id, script and cible',
  patches.every((x) => typeof x.id === 'string' && x.id !== '' && typeof x.script === 'string' && typeof x.cible === 'string'))
check('identifiers are unique', new Set(patches.map((x) => x.id)).size === patches.length)
const removed = patches.filter((x) => x.retire !== undefined)
check('at least one patch is removed', removed.length >= 1)
check('model-search is removed (our catalogue already searches)',
  removed.some((x) => x.id === 'model-search'))
check('every removal is explained by a sentence',
  removed.every((x) => typeof x.retire === 'string' && x.retire.length >= 20))
for (const x of removed) check('the script of a removed patch stays on disk: ' + x.script, existsSync(join(REPO, 'scripts', x.script)))
for (const x of removed) check('the script of a removed patch travels (rollback possible): ' + x.script, content.includes('scripts/' + x.script))
const engine = readFileSync(join(REPO, 'scripts', 'dsh-lifecycle.mjs'), 'utf8')
check('the engine no longer applies a removed patch', engine.includes('motifDeRetrait(p, versionMoteur)') && engine.includes('if (motifRetrait !== null)'))
const conditional = patches.filter((x) => x.retire_depuis_moteur !== undefined)
check('conditional patches name the engine version and a serious reason',
  conditional.length >= 1 && conditional.every((x) => /^\d+\.\d+\.\d+/.test(x.retire_depuis_moteur) && typeof x.retire_motif === 'string' && x.retire_motif.length >= 40))
check('a conditional patch keeps its script on disk and in the package (older engines, rollback)',
  conditional.every((x) => existsSync(join(REPO, 'scripts', x.script)) && content.includes('scripts/' + x.script)))
check('queue-move, workspace-pins and goal-affichage are only removed from 0.2.0-rc.2 on',
  ['queue-move', 'workspace-pins', 'goal-affichage'].every((id) => patches.find((x) => x.id === id)?.retire_depuis_moteur === '0.2.0-rc.2'))
check('the engine UNDOES it where it is still lying around', engine.includes("'--revert'") && engine.includes('retire: true'))
check('the doctor counts the patches that were not removed',
  engine.includes('patch « ${p.id} » is removed but still applied'))

// ── 7. the archive is not built from a dirty tree (2026-09-23) ──────────────
// The first draft of this guard removed « non-spaces »: git's status starts with
// a space, so the expression did not bite and the guard let EVERYTHING through —
// the archive was built from nine shipped files left dirty, without a word. These
// assertions hold the format, not the intention.
const SHIPPED = ['scripts/patches.json', 'scripts/dsh-lifecycle.mjs']
check('a modified shipped file is seen (status « M » in column 2)',
  fichiersSales(SHIPPED, () => ' M scripts/patches.json\n').join() === 'scripts/patches.json')
check('a modified shipped file is seen (status « M » in column 1)',
  fichiersSales(SHIPPED, () => 'M  scripts/patches.json\n').join() === 'scripts/patches.json')
check('an added shipped file is seen (« ?? »)',
  fichiersSales(SHIPPED, () => '?? scripts/dsh-lifecycle.mjs\n').join() === 'scripts/dsh-lifecycle.mjs')
check('a rename yields the destination path',
  fichiersSales(SHIPPED, () => 'R  old.mjs -> scripts/patches.json\n').join() === 'scripts/patches.json')
check('a draft OUTSIDE the package does not block',
  fichiersSales(SHIPPED, () => ' M docs/draft.md\n').join() === '')
check('a clean tree yields zero files', fichiersSales(SHIPPED, () => '').length === 0)
check('a silent git (no repository) does not block', fichiersSales(SHIPPED, () => { throw new Error('no git') }).length === 0)
check('the verdict is green on a clean tree', verdictArbrePropre([]).ok === true)
const dirtyVerdict = verdictArbrePropre(['scripts/patches.json'])
check('the verdict is red on a dirty tree', dirtyVerdict.ok === false)
check('the refusal NAMES the file', dirtyVerdict.message.includes('scripts/patches.json'))
check('the refusal says why (the working tree leaves as it is)', /working tree/.test(dirtyVerdict.message))
check('the refusal gives the « clean revision » way out', /git worktree add/.test(dirtyVerdict.message))
const source = readFileSync(join(REPO, 'scripts', 'paquet.mjs'), 'utf8')
check('--construire refuses BEFORE writing', source.includes('verdictPropre.ok !== true') && source.includes('process.exit(2)'))

// ── 8. noise does not go to the tester (2026-09-23) ─────────────────────────
// A build from the working tree embedded three `.DS_Store` and a 1 MB
// `dsh-media-player/test/harness.bundle.js` — all git-ignored, hence absent from
// a build from a clean revision. Found by comparing the two lists (`--liste` in
// the dirty tree vs in a worktree of HEAD).
check('a .DS_Store is noise', estBruit('kybernos-theme/.DS_Store') === true)
check('an AppleDouble ._file is noise', estBruit('a/._b.js') === true)
check('a Thumbs.db is noise', estBruit('a/Thumbs.db') === true)
check('a shipped bundle is NOT noise', estBruit('kybernos-plugin/client.js') === false)
check('a harness.bundle is not noise BY ITS NAME (git takes care of it)',
  estBruit('dsh-media-player/test/harness.bundle.js') === false)
check('the list of the repository carries no .DS_Store', content.some((c) => c.includes('DS_Store')) === false)
check('git removes what it ignores',
  exclureIgnores(['a.js', 'b.js'], () => 'b.js\n').join() === 'a.js')
check('nothing ignored (git exits 1) leaves the list whole',
  exclureIgnores(['a.js'], () => { throw new Error('nothing ignored') }).join() === 'a.js')
check('a missing git leaves the list whole', exclureIgnores(['a.js'], () => { throw new Error('no git') }).join() === 'a.js')

// ── 9. the robot's module graph travels whole (pre-flight P7) ───────────────
// Found by extracting the archive and running its installer: `dsh-lifecycle.mjs`
// imports `./paquet.mjs`, which the robot's list did not carry — the archive did
// not START (ERR_MODULE_NOT_FOUND) while every test of the repository was green
// (they read the repository, where the file is there). So the robot's modules are
// no longer listed: they are FOLLOWED.
const robotImports = importsRelatifs(REPO, 'scripts/dsh-lifecycle.mjs')
check('a relative import is seen', robotImports.includes('./paquet.mjs') === true)
check('a host import is not taken for a file', robotImports.every((i) => i.startsWith('.')))
const closure = fermetureModules(REPO, ['scripts/dsh-lifecycle.mjs'])
check('the closure catches paquet.mjs', closure.includes('scripts/paquet.mjs') === true)
check('the closure catches plateforme.mjs', closure.includes('scripts/plateforme.mjs') === true)
check('the closure is transitive (racine-dsh.mjs)', closure.includes('scripts/racine-dsh.mjs') === true)
check('the closure does not leave the repository', closure.every((c) => c.startsWith('..') === false))
check('listerContenu carries the followed modules of the robot', content.includes('scripts/paquet.mjs') === true)
// The whole class: EVERY relative import of a shipped .mjs is shipped.
const unshipped = []
for (const path of content.filter((c) => c.endsWith('.mjs'))) {
  for (const specifier of importsRelatifs(REPO, path)) {
    const target = relative(REPO, resolve(join(REPO, dirname(path)), specifier))
    if (isFile(REPO, target) === true && content.includes(target) === false) unshipped.push(path + ' → ' + target)
  }
}
check('no relative import of a shipped module is missing', unshipped.length === 0)

// ── verdict ─────────────────────────────────────────────────────────────────
console.log('PACKAGING — ' + passed + ' assertions, ' + failures.length + ' failure(s)')
for (const f of failures) console.log('  ✗ ' + f)
process.exit(failures.length === 0 ? 0 : 1)

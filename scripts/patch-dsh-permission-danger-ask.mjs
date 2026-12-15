// ── The package default of danger-full-access: ask, not never ────────────────
//
// The `@deepseek-ai/dsh-permission-presets` package ships a default preset
// table whose `danger-full-access` entry carries `approval: 'never'`. On a
// deployment that does not configure its own table, switching to Full access
// therefore answers every guarded request with a silent refusal: no approval
// card is ever shown (measured: rm -rf, web content and guard-kept actions
// rejected with nothing visible). The kept decision (16/12/2026) is that the
// preset keeps its sandbox and asks: `approval: 'ask'`.
//
// This script is the legacy patch that carries that default until the engine
// ships it (see `retire_motif` in patches.json). It is IDEMPOTENT: the patched
// state is recognised by its own output, so the script can be replayed after
// every DSH update (the npm install rewrites the package without saying so).
// Each anchor must appear EXACTLY once; anything else is a refusal, not a
// guess. The runtime file is `lib/index.js`; `src/index.ts` is patched too
// when the installed copy carries it, so source and runtime stay in step.
// A copy that already ships `ask` (a future engine) is left untouched and
// reported as compliant — the patch then has nothing to add.
//
// Usage:
//   node scripts/patch-dsh-permission-danger-ask.mjs --dsh <ROOT>            # apply (idempotent)
//   node scripts/patch-dsh-permission-danger-ask.mjs --dsh <ROOT> --check    # verify, write nothing
//   node scripts/patch-dsh-permission-danger-ask.mjs --dsh <ROOT> --revert   # put `never` back
//
// Exit: 0 = compliant after the operation, 1 = discrepancy (--check) or
// failure, 2 = no usable root (see racine-dsh.mjs).
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { racineDeclaree, resoudreCopie, refuserRacine } from './racine-dsh.mjs'

const args = process.argv.slice(2)
const CHECK = args.indexOf('--check') >= 0
const REVERT = args.indexOf('--revert') >= 0
const SCRIPT = 'patch-dsh-permission-danger-ask.mjs'
const PKG = '@deepseek-ai/dsh-permission-presets'
const BACKUP_SUFFIX = '.kybernos-permission-danger-ask.orig'
const OLD_DESC = 'Full file access without approval prompts.'
const NEW_DESC = 'Full file access; actions outside the workspace require approval.'

// ── Where the copy to patch lives: DECLARED by the lifecycle robot ──────────
const racine = racineDeclaree(args)
const resolution = resoudreCopie(racine, PKG)
if (resolution.copie === null) refuserRacine(resolution.motif, SCRIPT)
const pkg = resolution.copie

// ── The two files, the two anchors ──────────────────────────────────────────
// lib/index.js — the compiled default table (tabs, double quotes).
const LIB_OLD = [
  '\t\t\t\t"danger-full-access": {',
  '\t\t\t\t\tsandbox: "danger-full-access",',
  '\t\t\t\t\tapproval: "never",',
  '\t\t\t\t\tname: "danger-full-access",',
  '\t\t\t\t\tdescription: "' + OLD_DESC + '"',
  '\t\t\t\t}',
].join('\n')
const LIB_NEW = LIB_OLD.replace('approval: "never"', 'approval: "ask"').replace(OLD_DESC, NEW_DESC)
// The same preset already asking, with any other wording (a future engine).
const LIB_ASK = LIB_OLD.replace('approval: "never"', 'approval: "ask"')

// src/index.ts — the shipped source of the same default, when present.
const SRC_OLD_APPROVAL = "sandbox: 'danger-full-access', approval: 'never',"
const SRC_NEW_APPROVAL = "sandbox: 'danger-full-access', approval: 'ask',"
const SRC_ASK_APPROVAL = SRC_NEW_APPROVAL

const cibleLib = join(pkg, 'lib', 'index.js')
const cibleSrc = join(pkg, 'src', 'index.ts')
if (existsSync(cibleLib) !== true) {
  console.error('✗ ' + SCRIPT + ' : ' + cibleLib + ' is absent — empty package or tree not installed')
  process.exit(1)
}
const cibles = [{ chemin: cibleLib, runtime: true }]
if (existsSync(cibleSrc) === true) cibles.push({ chemin: cibleSrc, runtime: false })

const compte = (texte, aiguille) => texte.split(aiguille).length - 1

/** The state of one target file: 'never', 'patched', 'ask' (upstream) or 'unknown'. */
const etatDe = ({ chemin, runtime }, texte) => {
  if (runtime) {
    if (compte(texte, LIB_NEW) === 1) return 'patched'
    if (compte(texte, LIB_OLD) === 1) return 'never'
    if (compte(texte, LIB_ASK) === 1) return 'ask'
    return 'unknown'
  }
  const never = compte(texte, SRC_OLD_APPROVAL) === 1 && compte(texte, OLD_DESC) === 1
  const patched = compte(texte, SRC_ASK_APPROVAL) === 1 && compte(texte, NEW_DESC) === 1
  if (patched) return 'patched'
  if (never) return 'never'
  if (compte(texte, SRC_ASK_APPROVAL) === 1) return 'ask'
  return 'unknown'
}

const etats = cibles.map((cible) => ({ ...cible, texte: readFileSync(cible.chemin, 'utf8') }))
for (const e of etats) e.etat = etatDe(e, e.texte)

const conforme = () => etats.every((e) => e.etat === 'patched' || e.etat === 'ask')

if (CHECK) {
  const ok = conforme()
  console.log((ok ? '✓ ' : '✗ ') + 'danger-full-access defaults to ask — ' + pkg +
    ' (lib: ' + etats[0].etat + (etats.length > 1 ? ', src: ' + etats[1].etat : ', src absent') + ')')
  process.exit(ok ? 0 : 1)
}

if (REVERT) {
  let retire = false
  for (const e of etats) {
    if (e.etat !== 'patched') continue
    const apres = e.runtime
      ? e.texte.replace(LIB_NEW, LIB_OLD)
      : e.texte.replace(SRC_NEW_APPROVAL, SRC_OLD_APPROVAL).replace(NEW_DESC, OLD_DESC)
    writeFileSync(e.chemin, apres)
    retire = true
  }
  console.log(retire
    ? '✓ patch removed (never restored) — ' + pkg
    : '✓ nothing to remove — the patch is not laid (' + etats.map((e) => e.etat).join(', ') + ')')
  process.exit(0)
}

// ── Apply: backup once, write through a checked temp file ───────────────────
if (conforme()) {
  console.log('✓ already in place — nothing to do (' + pkg + ')')
  process.exit(0)
}
for (const e of etats) {
  if (e.etat !== 'never') {
    console.error('✗ ' + SCRIPT + ' : unexpected state "' + e.etat + '" in ' + e.chemin +
      ' — the package changed shape; adapt this script.')
    process.exit(1)
  }
}
for (const e of etats) {
  const sauvegarde = e.chemin + BACKUP_SUFFIX
  if (existsSync(sauvegarde) !== true) copyFileSync(e.chemin, sauvegarde)
  const apres = e.runtime
    ? e.texte.replace(LIB_OLD, LIB_NEW)
    : e.texte.replace(SRC_OLD_APPROVAL, SRC_NEW_APPROVAL).replace(OLD_DESC, NEW_DESC)
  if (e.runtime) {
    const temporaire = e.chemin + '.tmp-check.js'
    writeFileSync(temporaire, apres)
    const verif = spawnSync(process.execPath, ['--check', temporaire], { encoding: 'utf8' })
    if (verif.status !== 0) {
      console.error('✗ ' + SCRIPT + ' : node --check rejects the patched ' + e.chemin + ' — nothing was written')
      console.error(String(verif.stderr || '').trim())
      process.exit(1)
    }
    renameSync(temporaire, e.chemin)
  } else {
    writeFileSync(e.chemin, apres)
  }
  console.log('✓ danger-full-access now asks — ' + e.chemin + ' (backup: ' + sauvegarde + ')')
}
console.log('  → restart DSH (the preset table is read at boot), then switch the preset away and back: switching to the already-current preset is a no-op')

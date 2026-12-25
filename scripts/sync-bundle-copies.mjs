// Bundles ship alone. Edit the first package in a row, check, then use --write to propagate.
import { readFileSync, writeFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'

const groups = [
  ['session-guard.mjs', 'kybernos-plugin',
    'dsh-db-viewer', 'kybernos-adaptive-ui', 'kybernos-auto', 'kybernos-call',
    'kybernos-cloud', 'kybernos-composio', 'kybernos-dashboards', 'kybernos-db',
    'kybernos-documents', 'kybernos-door', 'kybernos-front-desk', 'kybernos-guard',
    'kybernos-hub', 'kybernos-knowledge', 'kybernos-kyber', 'kybernos-log',
    'kybernos-maintenance', 'kybernos-maquettes', 'kybernos-memory', 'kybernos-miniapps',
    'kybernos-mobile', 'kybernos-modeles-locaux', 'kybernos-modeleur', 'kybernos-models',
    'kybernos-motion', 'kybernos-office', 'kybernos-phone-usb', 'kybernos-pii',
    'kybernos-pulse', 'kybernos-reactions', 'kybernos-registry', 'kybernos-remote-computers',
    'kybernos-search', 'kybernos-servers', 'kybernos-session-msg', 'kybernos-sessions',
    'kybernos-skills', 'kybernos-slash', 'kybernos-slides', 'kybernos-studio',
    'kybernos-team-chat', 'kybernos-vault', 'kybernos-webapp-creator', 'kybernos-websearch', 'kybernos-workers'],
  ['route-auth.mjs', 'kybernos-plugin',
    'kybernos-auto', 'kybernos-call', 'kybernos-cloud', 'kybernos-hub',
    'kybernos-pulse'],
  ['serve-user-file.mjs', 'kybernos-plugin',
    'kybernos-dashboards', 'kybernos-db', 'kybernos-documents', 'kybernos-kaby-customisation',
    'kybernos-studio'],
  ['qr.mjs', 'kybernos-mobile',
    'kybernos-adaptive-ui', 'kybernos-cloud', 'kybernos-kyber'],
  ['tidy.mjs', 'kybernos-memory',
    'kybernos-cloud'],
  ['relevance.mjs', 'kybernos-memory',
    'kybernos-cloud'],
  ['dedupe.mjs', 'kybernos-memory',
    'kybernos-cloud'],
]
const [mode = '--check', extra] = process.argv.slice(2)
if (!['--check', '--write'].includes(mode) || extra) throw Error('Expected --check or --write')
const pending = []
let count = 0
for (const [file, source, ...targets] of groups) {
  const load = (pkg) => {
    const dir = join(import.meta.dirname, '..', 'packages', pkg)
    const path = join(dir, file)
    if (!lstatSync(dir).isDirectory() || !lstatSync(path).isFile()) throw Error(`Not a regular bundle file: ${path}`)
    return { path, bytes: readFileSync(path) }
  }
  const { bytes } = load(source)
  for (const target of targets) {
    const copy = load(target)
    count++
    if (!bytes.equals(copy.bytes)) pending.push({ path: copy.path, bytes })
  }
}
for (const { path, bytes } of pending) {
  console.log(mode, path)
  if (mode === '--write') writeFileSync(path, bytes)
  else process.exitCode = 1
}
console.log(`${count} copies checked; ${pending.length} differences`)

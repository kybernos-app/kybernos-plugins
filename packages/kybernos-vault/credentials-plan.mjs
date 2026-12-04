// kybernos-vault — DRY RUN of the move of the engine's credentials file (`<DSH home>/.credentials.yaml`) into the vault.
//
//   node packages/kybernos-vault/credentials-plan.mjs [path to the file]
//
// It reads the file only to list its NAMES (the references and the record ids): no value is kept, returned or printed, and nothing is
// written anywhere. The engine reads that file through the `ctx.credentials` seam; moving it means a provider in front of Hands, which is
// a later step and needs the owner's go (the engine's own provider keeps working until then). This plan says what would move and what not.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Names from the two sections the engine writes: `refs:` (NAME: value) and `records:` (id: { kind, payload }). Values are never read into the result. */
export function listNames (text) {
  const refs = []
  const records = []
  let section = null
  for (const raw of String(text).split(/\r?\n/)) {
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue
    const top = /^([A-Za-z_][\w-]*):/.exec(raw)
    if (top !== null) { section = top[1]; continue }
    const m = /^ {2}("?)([^\s"][^:"]*)\1:/.exec(raw)
    if (m === null) continue
    if (section === 'refs') refs.push(m[2])
    else if (section === 'records') records.push(m[2])
  }
  return { refs, records }
}

const kindOf = (name) => (/(API_KEY|APIKEY)$/.test(name) ? 'apikey' : 'secret')

/** The plan: what each name would become in the vault, and what is left to the engine. */
export function planMigration (text) {
  const { refs, records } = listNames(text)
  return {
    entries: refs.map((name) => ({ from: 'refs/' + name, kind: kindOf(name), name })),
    // Records are opaque payloads of the engine's own clients (browser sessions, remote connections): a vault entry has a fixed shape,
    // so they stay where they are until the engine's provider seam can be fronted by Hands as a whole.
    left: records.map((id) => ({ from: 'records/' + id, reason: 'engine record, not a vault entry' })),
    writes: 0
  }
}

export function defaultFile () { return join(process.env.DSH_HOME || join(homedir(), '.dsh'), '.credentials.yaml') }

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? defaultFile()
  if (!existsSync(file)) { console.log('No credentials file at ' + file + '.'); process.exit(0) }
  const plan = planMigration(readFileSync(file, 'utf8'))
  console.log('Dry run, nothing written. ' + plan.entries.length + ' entries would move; ' + plan.left.length + ' engine records stay.')
  for (const e of plan.entries) console.log('  ' + e.kind.padEnd(7) + ' ' + e.name)
  for (const l of plan.left) console.log('  stays   ' + l.from)
}

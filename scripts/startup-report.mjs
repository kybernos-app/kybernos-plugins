// Local, read-only view of the existing Hub journal. No session identifiers or raw error text.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { FICHIER_ETAT, normaliser } from '../packages/kybernos-hub/boot-guard.mjs'

try {
  const file = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'kybernos', FICHIER_ETAT)
  const state = normaliser(JSON.parse(readFileSync(file, 'utf8')))
  const incidents = []
  for (const boot of state.demarrages) {
    if (boot.gui !== 'broken' && !boot.diagnostics) continue
    const time = Date.parse(boot.date)
    incidents.push({ startedAt: Number.isFinite(time) ? new Date(time).toISOString() : null,
      gui: boot.gui, failedPlugins: boot.echouees.length, ...boot.diagnostics })
  }
  if (incidents.length) console.log(JSON.stringify({ kind: 'kybernos-startup-diagnostic', schema: 1, generatedAt: new Date().toISOString(), incidents }, null, 2))
} catch {
  console.error('Startup journal unavailable.')
  process.exitCode = 1
}

// Development only. Inspect the checked-out tree, never the owner's database.
// A manifest is a candidate, not proof that the screen is wired or released.
import { existsSync, readFileSync } from 'node:fs'
import { DEMOS } from '../packages/kybernos-plugin/launcher/demos.js'

const root = new URL('../packages/', import.meta.url)
const seen = new Set()
const selected = process.argv.slice(2)
const report = []
for (const { id } of DEMOS) {
  if (!/^[a-z][a-z0-9-]*$/.test(id) || seen.has(id)) throw Error(`Invalid or duplicate demo: ${id}`)
  seen.add(id)
  if (selected.length && !selected.includes(id)) continue
  if (!existsSync(new URL(`kybernos-plugin/launcher/demo/${id}.html`, root))) throw Error(`Missing demo: ${id}`)
  const file = new URL(`kybernos-db/modules/${id}.json`, root)
  const manifest = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  if (manifest && (manifest.id !== id || !Array.isArray(manifest.objects))) throw Error(`Check manifest: ${id}`)
  report.push({ demo: id, matchingManifest: manifest?.version ?? null,
    requires: manifest?.requires ?? [], objects: manifest?.objects.map(o => o.key) ?? [],
    next: manifest ? 'Verify one workflow on a disposable base before wiring the screen' : 'Map one workflow to existing records and owners' })
}
for (const id of selected) if (!seen.has(id)) throw Error(`Unknown demo: ${id}`)
console.log(JSON.stringify({ demos: report.length, matchingManifests: report.filter(r => r.matchingManifest).length, report }, null, 2))

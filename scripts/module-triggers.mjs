// Offline planning only. Use a dedicated ledger, never a business database.
import { DEMOS } from '../packages/kybernos-plugin/launcher/demos.js'
import { experiment } from './projects-experiment.mjs'

const id = value => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)) throw Error('Invalid scope')
  return value
}

// Binding and release inventory come from the trusted caller, not from comments or manifests.
export function moduleTriggers ({ ledger, workspace, db, releases }) {
  id(workspace); id(db)
  const catalog = new Map(DEMOS.map(d => [d.id, d.en]))
  if (!(releases instanceof Map) || catalog.size !== DEMOS.length) throw Error('Invalid inventory')
  const shipped = new Map(releases)
  for (const [module, version] of shipped) {
    if (!catalog.has(module)) throw Error('Unknown module')
    id(version)
  }
  ledger.exec(`CREATE TABLE IF NOT EXISTS module_intents (
    workspace TEXT NOT NULL, db TEXT NOT NULL, module TEXT NOT NULL,
    kind TEXT NOT NULL, version TEXT NOT NULL, batch TEXT NOT NULL,
    PRIMARY KEY (workspace, db, module, kind, version, batch))`)
  const insert = ledger.prepare('INSERT INTO module_intents VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING')
  const seen = ledger.prepare(`SELECT 1 FROM module_intents WHERE workspace=? AND db=? AND module=? AND kind='improvement' AND version=? AND batch=?`)
  const claim = (module, kind, version, batch) => insert.run(workspace, db, module, kind, version, batch).changes === 1
  return {
    scan () {
      const plans = []
      for (const [module, name] of catalog) {
        if (!shipped.has(module) && claim(module, 'initial', '', '')) {
          plans.push({ module, name, kind: 'initial', action: 'review-existing-work', approvalRequired: true })
        }
      }
      return plans
    },
    async feedback (event, readBatch) {
      const { module, version, batch } = event
      if (event.workspace !== workspace || event.db !== db || !shipped.has(module) || shipped.get(module) !== version) {
        throw Error('Unbound release or feedback scope')
      }
      id(batch)
      if (module !== 'projects') return { action: 'stop', reason: 'adapter-required' }
      if (seen.get(workspace, db, module, version, batch)) return { action: 'stop', reason: 'duplicate' }
      const scope = Object.freeze({ workspace, db, module, version, batch })
      const response = await readBatch(scope)
      if (Object.keys(scope).some(key => response?.[key] !== scope[key])) throw Error('Mixed batch')
      const result = await experiment({ db, screenComments: () => response, hypothesis: 'missing-customer-view' })
      if (result.action !== 'propose') return result
      if (!claim(module, 'improvement', version, batch)) return { action: 'stop', reason: 'duplicate' }
      return { ...result, kind: 'improvement', version }
    },
  }
}

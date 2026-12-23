// Executable examples only. No application, credentials, network or live records.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEMOS } from '../../packages/kybernos-plugin/launcher/demos.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const spec = read('./agentic-os-contract.md')
const doc = JSON.parse(spec.split('```json\n')[1].split('```')[0])
const manifest = JSON.parse(read('../../packages/kybernos-db/modules/projects.json'))
assert.equal(doc.module, manifest.id)
assert.equal(doc.requiresManifest, manifest.version)
const keys = new Set(manifest.objects[0].fields.map(f => f.key))
const [rule] = doc.rules
assert.equal(rule.object, manifest.objects[0].key)
for (const name of [...doc.forms[0].sections.flatMap(s => s.fields), ...doc.views[0].card, rule.all[1].field, rule.effects[0].field]) assert(keys.has(name), name)
assert(manifest.views.some(v => v.id === doc.views[0].ref))
assert.equal(doc.settings[0].key, rule.all[0].setting)
assert(manifest.objects[0].fields.find(f => f.key === rule.all[1].field).options.some(o => o.key === rule.all[1].eq))
const rows = spec.split('\n').filter(line => /^\| (Standard|Composed|Specialized) \|/.test(line))
assert.deepEqual(rows.flatMap(line => [...line.matchAll(/`([^`]+)`/g)].map(m => m[1])).sort(), DEMOS.map(d => d.id).sort())

// A specific closed policy; the context and approvals are trusted test fixtures, not caller inputs.
const policy = Object.freeze({ revision: 1, thresholdBps: 2000 })
const summary = p => `Au-delà de ${(p.thresholdBps / 100).toLocaleString('fr-FR')} % de remise sur le devis, un responsable doit approuver sa version actuelle avant envoi. Le brouillon reste modifiable.`
const current = { business: 'demo', id: 'Q42', version: 3, discountBps: 2100 }
const verified = { business: 'demo', quote: 'Q42', version: 3, rule: 1, role: 'manager' }
function simulate (p, quote, context, evidence) {
  if (context.canSend !== true || context.business !== quote.business) return 'denied'
  if (!Number.isInteger(quote.discountBps) || quote.discountBps < 0 || quote.discountBps > 10000) return 'invalid'
  if (quote.discountBps <= p.thresholdBps) return 'allowed'
  return evidence.some(a => a.role === 'manager' && a.business === quote.business && a.quote === quote.id && a.version === quote.version && a.rule === p.revision) ? 'allowed' : 'approval'
}
const cases = [
  ['below', { discountBps: 1999 }, [], {}, 'allowed'],
  ['equal', { discountBps: 2000 }, [], {}, 'allowed'],
  ['above', { discountBps: 2001 }, [], {}, 'approval'],
  ['caller flag', { approved: true }, [], {}, 'approval'],
  ['approved', {}, [verified], {}, 'allowed'],
  ['changed quote', { version: 4 }, [verified], {}, 'approval'],
  ['changed rule', {}, [{ ...verified, rule: 0 }], {}, 'approval'],
  ['another business', {}, [{ ...verified, business: 'other' }], {}, 'approval'],
  ['wrong role', {}, [{ ...verified, role: 'reader' }], {}, 'approval'],
  ['revoked access', {}, [verified], { canSend: false }, 'denied'],
  ['missing value', { discountBps: null }, [], {}, 'invalid']
]
for (const [label, patch, evidence, actor, expected] of cases) {
  assert.equal(simulate(policy, { ...current, ...patch }, { business: 'demo', canSend: true, ...actor }, evidence), expected, label)
}
assert.match(summary(policy), /20 %/)
assert.match(summary({ thresholdBps: 2050 }), /20,5 %/)
console.log(summary(policy))
console.log(`${cases.length} scenarios passed; Projects references and ${DEMOS.length} unique launcher assignments checked.`)

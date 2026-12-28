import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { installAlm } from './modules/alm.mjs'
import { pathsOf } from './modules/host.mjs'
import { registerAutomationCases } from './tools/automations-v3-cases.mjs'

const service = makeService({ dir: join(mkdtempSync(join(tmpdir(), 'auto-v3-alm-')), 'kybernos-db', 'dbs') })
try {
  const setup = installAlm(service, { id: 'alm', snapshots: pathsOf(service.dir).snapshots })
  assert.equal(setup.ok, true)
  const db = service.byId(setup.db).db
  const project = name => db.create('project', { title: name }, 'fixture').record.id
  const target = project('Sandbox')
  assert.equal(registerAutomationCases(db, 'missing').ok, false)
  const first = registerAutomationCases(db, target)
  assert.equal(first.added, 16, JSON.stringify(first))
  assert.equal(registerAutomationCases(db, target).added, 0)
  assert.equal(registerAutomationCases(db, project('Other')).ok, false)
  assert.equal(db.list('test_scenario').length, 1)
  const cases = db.list('test_case')
  assert.equal(cases.length, 16)
  assert.ok(cases.every(c => c.values.scenario === first.scenario && c.values.state === 'ready'))
  assert.equal(db.list('test_result').length, 0)
  console.log('ALM: 16 linked cases, 0 duplicates, 0 invented verdicts; cross-project conflict refused')
} finally { service.close() }

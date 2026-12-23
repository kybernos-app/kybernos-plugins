// A single, fixed view experiment. Nothing from the caller selects a path, query or write target.
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { reviewProjectsFeedback } from './projects-feedback.mjs'

function simulate () {
  const parent = realpathSync(tmpdir())
  const root = mkdtempSync(join(parent, 'kb-projects-trial-'))
  const dir = join(root, 'kybernos-db', 'dbs')
  let service
  try {
    const open = () => {
      service = makeService({ dir })
      return makeApi({ service, ports: { today: () => '2026-12-23' } })
    }
    let api = open()
    const link = projectsDoor(service).link({ lang: 'en', by: 'experiment' })
    assert.ok(link.ok && link.installed)
    const db = link.db
    const project = { db, object: 'project' }
    const create = (object, values) => {
      const r = api.write({ db, object, op: 'create', values })
      assert.equal(r.ok, true)
      return r.record.id
    }
    const customer = create('contact', { name: 'Example company', kind: 'company' })
    const linked = create('project', { title: 'Linked example', customer })
    const internal = create('project', { title: 'Internal example' })
    const snapshot = () => {
      const all = api.records(project)
      const related = api.links({ db, object: 'contact', id: customer }).groups.find(g => g.object === 'project')
      assert.equal(all.total, 2)
      assert.deepEqual(related.records.map(r => r.id), [linked])
      const member = api.as({ kind: 'member', role: 'member', id: 'excluded' })
      assert.equal(member.records(project).error, 'forbidden')
      assert.equal(member.links({ db, object: 'contact', id: customer }).error, 'forbidden')
      return all.records.map(r => [r.id, r.values]).sort(([a], [b]) => a.localeCompare(b))
    }
    const views = () => api.state().dbs.find(d => d.id === db).objects.find(o => o.key === 'project').views
    const before = snapshot()
    const original = views()
    const view = { name: 'Projects without a customer', kind: 'table', state: { flt: { conj: 'and', items: [{ k: 'customer', op: 'empty' }] } } }
    const saved = api.view({ ...project, op: 'save', view })
    assert.equal(saved.ok, true)
    service.close()
    api = open()
    const candidate = views().find(v => v.id === saved.view.id)
    assert.deepEqual(candidate.state.flt, view.state.flt)
    const query = { ...project, flt: JSON.stringify(candidate.state.flt) }
    assert.deepEqual(api.records(query).records.map(r => r.id), [internal])
    assert.equal(api.as({ kind: 'member', role: 'member', id: 'excluded' }).records(query).error, 'forbidden')
    assert.deepEqual(snapshot(), before)
    assert.equal(api.view({ ...project, op: 'remove', id: candidate.id }).removed, true)
    assert.deepEqual(views(), original)
    assert.deepEqual(snapshot(), before)
    return { originalRows: 2, filteredRows: 1, preservedLinks: true, deniedUnprofiledMember: true, rollback: true }
  } finally {
    try { service?.close() } finally {
      assert.ok(dirname(root) === parent && basename(root).startsWith('kb-projects-trial-') && realpathSync(root) === root)
      rmSync(root, { recursive: true })
    }
  }
}

export async function experiment (input) {
  const decision = await reviewProjectsFeedback(input)
  if (decision.action === 'stop' || decision.reason !== 'repeated-location' || decision.area !== 'customer') return decision
  // A repeated location is not consent or evidence of two independent users' intent.
  if (input.hypothesis !== 'missing-customer-view') return decision
  try {
    return { module: 'projects', action: 'propose', approvalRequired: true, simulationOnly: true,
      hypothesis: 'missing-customer-view', reports: decision.reports, attemptsRemaining: decision.attemptsRemaining,
      proposal: 'Add an optional view of projects without a customer. Internal projects may intentionally have none.',
      evidence: simulate() }
  } catch {
    return { module: 'projects', action: 'stop', reason: 'simulation-failed' }
  }
}

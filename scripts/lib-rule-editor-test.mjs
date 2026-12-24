// A disposable owner session. No production database path, authority or publication port is accepted.
import { projectTasksDoor } from '../packages/kybernos-db/modules/project-tasks.mjs'
import { ruleAdmin } from '../packages/kybernos-db/modules/rule-admin.mjs'
import { businessLab, exact, ok, refuse } from './lib-business-lab.mjs'

export function editorLab () {
  return businessLab('rule-editor', ({ service, db, id, active }) => {
    ok(projectTasksDoor(service).link())
    const actor = 'fixture-owner'
    const admin = ruleAdmin({ db, authorize: q => active() && q.actor === actor && q.db === id })
    const tables = () => ['project', 'project_task'].map(key => {
      const obj = db.objects().find(o => o.key === key)
      const fields = obj.fields.filter(f => f.protection === 'normal' && !f.total && !f.many && ['text', 'number', 'date', 'choice', 'checkbox'].includes(f.type))
        .map(({ key, label, type, options }) => ({ key, label, type, ...(type === 'choice' ? { options: options.map(({ key, label }) => ({ key, label })) } : {}) }))
      return { key, label: obj.label, fields, rules: db.recordRules(key) }
    })
    const run = (path, body) => {
      if (path === '/preview' && exact(body, ['object', 'version', 'rules', 'samples'])) {
        if (body.version !== db.info().version) return refuse('changed')
        const table = tables().find(t => t.key === body.object)
        if (!table || !Array.isArray(body.rules) || !body.rules.every(r => table.fields.some(f => f.key === r?.when?.field))) return refuse('invalid-rules')
        return admin.preview({ actor, object: table.key, rules: body.rules, samples: body.samples })
      }
      if (path === '/confirm' && exact(body, ['token', 'confirm'])) return admin.confirm({ actor, token: body.token, confirm: body.confirm })
      if (path === '/cancel' && exact(body, ['token'])) return admin.cancel({ actor, token: body.token })
      return refuse('invalid-input')
    }
    return { get: { '/state': () => ({ ok: true, version: db.info().version, tables: tables(), audit: db.ruleAudit() }) }, post: ['/preview', '/confirm', '/cancel'], run }
  })
}

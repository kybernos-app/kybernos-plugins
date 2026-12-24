// Isolated exercise: the host knows each completed workflow, not a browser-supplied step count.
import { randomUUID } from 'node:crypto'
import { projectReview } from '../packages/kybernos-db/modules/project-review.mjs'
import { businessLab, ok, exact, refuse } from './lib-business-lab.mjs'

export function reviewLab () {
  return businessLab('project-review', ({ service, db, id, active }) => {
    const add = (title, health, budget) => ok(db.create('project', { title, health, budget, currency: 'EUR' }, 'person')).record.id
    add('Atelier Horizon', 'at_risk', 900); add('Portail partenaires', 'on_track', 90000); add('Studio Atlas', 'at_risk', 18000)
    return reviewFlow({ service, db, id, active, actor: 'owner-001', space: 'fixture' })
  })
}

export function reviewFlow ({ service, db, id, active, actor, space }) {
    const all = () => db.list('project').map(p => p.id)
    const initial = db.fingerprint(), views = JSON.stringify(db.listViews('project'))
    const inspect = () => ({ unchanged: initial === db.fingerprint() && views === JSON.stringify(db.listViews('project')), reviews, phase })
    let revision = 0, phase = 'off', stage = 'start', reviews = 0, steps = 0, day = 1
    let session, suggestion, selected = null
    const clock = Date.now(), noon = Math.floor(clock / 86400000) * 86400000 + 43200000
    const start = () => projectReview({ service, db: id, actor, space, epoch: randomUUID(),
      now: () => noon + (Date.now() - clock) + (day - 1) * 86400000, isPublished: key => key !== id,
      lookupGrant: q => active() && { ...q, kind: 'person', role: 'owner', status: 'active', write: true },
      lookupConsent: q => active() && phase !== 'off' && { ...q, observe: true, suggest: true, measure: true },
      lookupContext: q => ({ ...q, purpose: 'budget_review', memory: 'risk_first', skill: 'project_views', allowed: true }),
    })
    const row = key => {
      const { title, budget, currency, health } = db.get('project', key).values
      return { title, budget, currency, health }
    }
    function stop () {
      session?.stop(); session = suggestion = undefined; selected = []; phase = 'stopped'; stage = 'start'; reviews = steps = 0; day = 1
    }
    function state () {
      const measure = phase === 'active' ? session.measure() : null
      if (measure && !measure.ok) { stop(); revision++; return state() }
      return { ok: true, revision, phase, stage, day, reviews, rows: (selected ?? all()).map(row), evidence: suggestion?.evidence ?? null, measure }
    }
    const reset = () => { selected = null; steps = 0; stage = 'start' }
    function run (_, request) {
      if (!exact(request, ['action', 'revision']) || request.revision !== revision || phase === 'stopped') return refuse('changed')
      const { action } = request
      if (phase === 'off') {
        if (action !== 'enable') return refuse('invalid')
        phase = 'manual'; session = start()
      } else if (action === 'stop') stop()
      else if (phase === 'suggested' || phase === 'preview') {
        if (action === 'decline') {
          session.decide({ token: suggestion.token, action }); stop()
        } else if (phase === 'suggested' && action === 'preview') {
          suggestion = ok(session.preview()); selected = suggestion.ids; phase = 'preview'
        } else if (phase === 'preview' && ['accept', 'cancel'].includes(action)) {
          const result = session.decide({ token: suggestion.token, action })
          reset()
          if (action === 'accept' && result.ok) { suggestion = undefined; phase = 'active' }
          else { suggestion = ok(session.preview()); phase = 'suggested' }
          if (!result.ok) { revision++; return result }
        } else return refuse('invalid')
      } else if (stage === 'start' && action === 'filter') {
        selected = all().filter(key => row(key).health === 'at_risk'); stage = 'filtered'; steps++
      } else if (stage === 'filtered' && action === 'sort') {
        selected.sort((a, b) => row(b).budget - row(a).budget); stage = 'sorted'; steps++
      } else if (phase === 'active' && stage === 'start' && action === 'open') {
        selected = ok(session.open()).ids; stage = 'sorted'; steps++
      } else if (stage === 'sorted' && action === 'finish') {
        ok(session.record({ seq: reviews + 1, kind: 'risk_budget', steps: steps + 1 }))
        reviews++; reset()
        if (phase === 'manual') {
          const plan = session.preview()
          if (plan.ok) { suggestion = plan; phase = 'suggested' }
          else if (plan.error === 'insufficient') day++
          else { stop(); revision++; return plan }
        }
      } else return refuse('invalid')
      revision++; return state()
    }
    return { get: { '/state': state }, post: ['/review'], run: (...args) => {
      try { return run(...args) } catch { stop(); revision++; return refuse('unavailable') }
    }, controls: { inspect }, onRevoke: stop }
}

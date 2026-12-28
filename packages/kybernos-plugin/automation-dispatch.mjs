// A local ceiling on tracked model stream attempts, not a financial estimate.
// A retry is another attempt. The reservation counts even when the provider fails.
import { randomUUID } from 'node:crypto'
import { validCallLimits } from './automation-settings.mjs'

const blocked = async function * (code, message) {
  yield { type: 'finish', reason: { kind: 'error', failure: { code, message, retryable: false } } }
}
const shared = { globalPlan: 'not_applicable', cloudMonthly: 'not_applicable', agentMonthly: 'not_applicable' }
export function modelDispatchGuard({ scope, readLimits, ledgerFile, now = Date.now }) {
  return (options, next) => {
    if (!options?.sessionId) return next()
    const binding = scope.binding({ session: { id: options.sessionId } })
    if (!binding?.local) return next()
    return (async function * () {
      let decision
      try {
        const limits = await readLimits()
        if (limits !== null) {
          if (!validCallLimits(limits)) throw new Error('Invalid limits')
          const { openReservations } = await import('./automation-reservations.mjs')
          const db = openReservations(await ledgerFile())
          try {
            decision = db.reserve({
              task: binding.taskId, run: binding.requestId, effect: randomUUID(),
              day: new Date(now()).toISOString().slice(0, 10), metered: true, shared,
              caps: { unit: 'model_calls', run: limits.run, day: limits.day, end: 'stop' },
              estimate: { unit: 'model_calls', value: 1 },
            })
          } finally { db.close() }
        }
      } catch {
        return yield * blocked('AUTOMATION_METER_UNAVAILABLE', 'The local request limit could not be verified. No model request was sent.')
      }
      if (decision && decision.action !== 'allow') {
        if (decision.reason !== 'limit') return yield * blocked('AUTOMATION_METER_UNAVAILABLE', 'The local request counter is unavailable. No model request was sent.')
        const period = decision.exceeded.includes('day') ? 'day (UTC)' : 'run'
        return yield * blocked('AUTOMATION_CALL_LIMIT', 'This automation reached its model request limit for the ' + period + '. No further request was sent.')
      }
      yield * next()
    })()
  }
}

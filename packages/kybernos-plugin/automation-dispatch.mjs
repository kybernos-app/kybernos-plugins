// A local ceiling on tracked model stream attempts, not a financial estimate.
// A retry is another attempt. The reservation counts even when the provider fails.
import { randomUUID } from 'node:crypto'
import { validCallLimits, validMoneyLimits } from './automation-settings.mjs'

const blocked = async function * (code, message) {
  yield { type: 'finish', reason: { kind: 'error', failure: { code, message, retryable: false } } }
}
const shared = { globalPlan: 'not_applicable', cloudMonthly: 'not_applicable', agentMonthly: 'not_applicable' }
// Ceiling division keeps fractional microdollars from escaping a cap.
export function chargeFor(tokens, rate) {
  if (![tokens, rate].every(n => Number.isSafeInteger(n) && n > 0)) return null
  const micros = (BigInt(tokens) * BigInt(rate) + 999999n) / 1000000n
  return micros <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(micros) : null
}

function receiptTokens(usage) {
  if (!usage) return null
  const parts = [usage.inputTokens, usage.outputTokens, usage.cacheReadTokens ?? 0, usage.cacheWriteTokens ?? 0]
  if (!parts.every(n => Number.isSafeInteger(n) && n >= 0)) return null
  const total = parts.reduce((a, b) => a + b, 0)
  return usage.totalTokens === total && total > 0 ? total : null
}

export function modelDispatchGuard({ scope, readLimits, ledgerFile, resolveContext, now = Date.now }) {
  return (options, next) => {
    if (!options?.sessionId) return next()
    const binding = scope.binding({ session: { id: options.sessionId } })
    if (binding?.unavailable) return blocked('AUTOMATION_METER_UNAVAILABLE', 'Cannot verify automation scope. No model request was sent.')
    if (!binding?.local) return next()
    return (async function * () {
      let decision, ledger, file, reservation, money
      try {
        const settings = await readLimits()
        const calls = settings?.callLimits ?? null
        money = settings?.moneyLimits ?? null
        if (!validCallLimits(calls) || !validMoneyLimits(money)) throw new Error('Invalid limits')
        if (calls || money) {
          let priced
          if (money) {
            if (options.provider !== money.provider || options.model !== money.model) {
              return yield * blocked('AUTOMATION_UNPRICED', 'The automation has no approved maximum tariff for this exact route. No request was sent.')
            }
            const capacity = await resolveContext(options.provider, options.model, options.signal)
            const value = chargeFor(capacity, money.rate)
            if (value === null) return yield * blocked('AUTOMATION_UNPRICED', 'The model has no verified context capacity. No request was sent.')
            priced = { caps: { unit: 'usd_micros', run: money.run, day: money.day, end: 'stop' }, estimate: { unit: 'usd_micros', value } }
          }
          const counted = calls && { caps: { unit: 'model_calls', ...calls, end: 'stop' }, estimate: { unit: 'model_calls', value: 1 } }
          ledger = (await import('./automation-reservations.mjs')).openReservations
          file = await ledgerFile()
          reservation = { task: binding.taskId, run: binding.requestId, effect: randomUUID(),
            day: new Date(now()).toISOString().slice(0, 10), metered: true, shared,
            ...(counted || priced), ...(counted && priced ? { money: priced } : {}) }
          const db = ledger(file)
          try { decision = db.reserve(reservation) } finally { db.close() }
        }
      } catch {
        return yield * blocked('AUTOMATION_METER_UNAVAILABLE', 'The automation limits could not be verified. No model request was sent.')
      }
      if (decision && decision.action !== 'allow') {
        if (decision.reason !== 'limit') return yield * blocked('AUTOMATION_METER_UNAVAILABLE', 'The local counter is unavailable. No model request was sent.')
        const period = decision.exceeded.includes('day') ? 'day (UTC)' : 'run'
        const usd = decision.unit === 'usd_micros' || reservation.caps.unit === 'usd_micros'
        return yield * blocked(usd ? 'AUTOMATION_USD_LIMIT' : 'AUTOMATION_CALL_LIMIT', 'This automation cannot fit another request within the ' + period + ' limit. No further request was sent.')
      }
      if (!money) { yield * next(); return }
      // Keep the entire debit on an ambiguous stream, partial receipt or crash.
      let usage, receipts = 0, finished = false
      for await (const chunk of next()) {
        if (chunk?.type === 'usage') { receipts++; usage = chunk.usage }
        if (chunk?.type === 'finish') finished = ['stop', 'length', 'tool-calls'].includes(chunk.reason?.kind)
        yield chunk
      }
      const charge = chargeFor(receiptTokens(usage), money.rate)
      if (receipts !== 1 || !finished || charge === null) return
      try {
        const db = ledger(file)
        try { db.settle({ ...reservation, actual: { usd_micros: charge, model_calls: 1 } }) } finally { db.close() }
      } catch { /* The full reservation remains in force. */ }
    })()
  }
}

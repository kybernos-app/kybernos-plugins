// Only passive data fields are allowed: never evaluate an input getter.
function requireRecord (record, fields) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(record)) ||
      Reflect.ownKeys(record).length !== fields.length ||
      !fields.every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(record, key) ?? {}, 'value'))) {
    throw new TypeError('Invalid follow record')
  }
}

// Readings are chronological five-second summaries. Suggestions never trigger actions.
export function followDecision (input) {
  requireRecord(input, ['rule', 'threshold', 'seconds', 'readings', 'policy'])
  const { rule, threshold, seconds, readings, policy } = input
  if (!['vision', 'sound'].includes(rule) || !['any', 'sustained', 'recovery'].includes(policy) ||
      ![15, 30, 60].includes(seconds)) throw new TypeError('Invalid follow settings')

  const [min, max] = rule === 'vision' ? [0, 100] : [-100, 0]
  if (!Number.isFinite(threshold) || threshold <= min || threshold > max) throw new TypeError('Invalid threshold')
  if (!Array.isArray(readings) || readings.length < 1 || readings.length > seconds / 5 ||
      Reflect.ownKeys(readings).length !== readings.length + 1) throw new TypeError('Invalid windows')

  let value = -Infinity
  let count = 0
  let hits = 0
  let run = 0
  let streak = 0
  for (let i = 0; i < readings.length; i++) {
    const reading = Object.getOwnPropertyDescriptor(readings, i)?.value
    requireRecord(reading, ['value', 'count'])
    if (!Number.isFinite(reading.value) || reading.value < min || reading.value > max ||
        !Number.isInteger(reading.count) || reading.count < 1 || reading.count > 500) {
      throw new TypeError('Invalid reading')
    }
    // Keep the first peak's count on ties.
    if (reading.value > value) {
      value = reading.value
      count = reading.count
    }
    if (reading.value >= threshold) {
      hits++
      run++
      streak = Math.max(streak, run)
    } else run = 0
  }

  const match = policy === 'any' ? hits > 0 : policy === 'sustained' ? streak >= 2 : hits > 0 && run === 0
  const review = rule === 'vision' ? 'review-visual' : 'review-sound'
  const suggestion = !match ? 'continue' : policy === 'recovery' ? 'confirm-recovery' : review
  return { value, count, windows: readings.length, hits, streak, match, suggestion }
}

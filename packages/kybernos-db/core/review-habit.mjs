// Pure habit signal: daily totals and a host-attested context in, a small fact or null out.
const DAY = 86400000
const WINDOW = 30
const MAX_TIME = 8.64e15
const MIN_DAYS = 3
const MAX_DAY_REVIEWS = 100
const MAX_REVIEWS = WINDOW * MAX_DAY_REVIEWS
const MAX_STEPS = 20
const CONTEXT = { purpose: 'budget_review', memory: 'risk_first', skill: 'project_views', allowed: true }

const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max

// A plain JSON object with exactly these keys: no extras, symbols, accessors or inherited values.
function exact (value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  if ((proto !== Object.prototype && proto !== null) || Reflect.ownKeys(value).length !== keys.length) return false
  return keys.every(key => {
    const field = Object.getOwnPropertyDescriptor(value, key)
    return field !== undefined && field.enumerable && Object.hasOwn(field, 'value')
  })
}

// Steps are totals, so the per-review bounds apply to the average.
const totals = ({ reviews, steps }, maxReviews, minSteps) => int(reviews, 1, maxReviews) &&
  int(steps, reviews * minSteps, reviews * MAX_STEPS)

/** The window is today and the 29 UTC days before it. Older days must be valid too, but do not count. */
export function reviewHabit (input) {
  if (!exact(input, ['now', 'days', 'context'])) return null
  const { now, days, context } = input
  if (!int(now, 0, MAX_TIME) || !exact(context, Object.keys(CONTEXT)) ||
    !Object.keys(CONTEXT).every(key => context[key] === CONTEXT[key])) return null
  // One own key per entry plus `length`; a hole reads as undefined and fails below.
  if (!Array.isArray(days) || days.length > WINDOW || Reflect.ownKeys(days).length !== days.length + 1) return null
  const today = Math.floor(now / DAY)
  const seen = new Set()
  const recent = []
  for (const entry of days) {
    if (!exact(entry, ['day', 'reviews', 'steps']) || !int(entry.day, 0, today) || seen.has(entry.day) ||
      !totals(entry, MAX_DAY_REVIEWS, 2)) return null
    seen.add(entry.day)
    if (entry.day > today - WINDOW) recent.push(entry)
  }
  if (recent.length < MIN_DAYS) return null
  const dates = recent.map(entry => entry.day)
  return {
    kind: 'risk_budget',
    days: recent.length,
    reviews: recent.reduce((sum, entry) => sum + entry.reviews, 0),
    steps: recent.reduce((sum, entry) => sum + entry.steps, 0),
    first: Math.min(...dates),
    last: Math.max(...dates),
    windowDays: WINDOW
  }
}

// Round an integer fraction to 2 decimals, halves away from zero, without floating point drift or -0.
function ratio (top, bottom) {
  const scaled = Math.abs(top) * 200 + bottom
  const cents = (scaled - scaled % (bottom * 2)) / (bottom * 2)
  return cents === 0 ? 0 : Math.sign(top) * cents / 100
}

/** Average steps per review. `saved` is rounded from the exact difference and is negative when it got worse. */
export function reviewEffect (before, after) {
  for (const side of [before, after]) {
    if (!exact(side, ['reviews', 'steps']) || !totals(side, MAX_REVIEWS, 1)) return null
  }
  return {
    before: ratio(before.steps, before.reviews),
    after: ratio(after.steps, after.reviews),
    saved: ratio(before.steps * after.reviews - after.steps * before.reviews, before.reviews * after.reviews)
  }
}

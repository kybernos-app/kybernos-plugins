// The working week of a person, as a text anybody can read and write: one line per day, « mon 09:00-12:00, 14:00-18:00 ». A day that is not there is a day off. Pure: no disk, no clock.

export const DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
const NAMES = Object.freeze({ lun: 0, mar: 1, mer: 2, jeu: 3, ven: 4, sam: 5, dim: 6, ...Object.fromEntries(DAYS.map((d, i) => [d, i])) })
const TIME = /^(\d{1,2}) ?(?:h|:|h ?:)? ?(\d{2})?$/i
export const DAY_MINUTES = 1440

/** « 9:30 », « 9h30 », « 9 h », « 09:30 » in minutes since midnight; null when it is not a time. 24:00 is only an end. */
export function minutesOf (text) {
  const m = TIME.exec(String(text ?? '').trim())
  if (m === null || (m[2] === undefined && /:/.test(text))) return null
  const at = Number(m[1]) * 60 + Number(m[2] ?? 0)
  return Number(m[2] ?? 0) < 60 && at <= DAY_MINUTES ? at : null
}
export const timeOf = (minutes) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
/** Monday is 0. `date` is « YYYY-MM-DD ». */
export const weekdayOf = (date) => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7
export const dayAfter = (date, n = 1) => new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)

/** `{ ok: true, week }`, seven lists of `[from, to]` in minutes, in order and apart; or `{ ok: false, line }`, the first line that cannot be read. « mon-fri » is five days. */
export function parseHours (text) {
  const week = DAYS.map(() => [])
  for (const raw of String(text ?? '').split(/[\n;]/)) {
    const line = raw.trim().toLowerCase()
    if (line === '') continue
    const bad = { ok: false, line: raw.trim().slice(0, 60) }
    const m = /^([a-z]+)\.?(?: ?(?:-|à|au|to) ?([a-z]+)\.?)?\s*:?\s+(\d.*)$/.exec(line)
    const [from, to] = m === null ? [] : [m[1], m[2] ?? m[1]].map((d) => (d.length > 2 && Object.hasOwn(NAMES, d.slice(0, 3)) ? NAMES[d.slice(0, 3)] : undefined))
    if (from === undefined || to === undefined || to < from) return bad
    const spans = []
    for (const part of m[3].split(',')) {
      const [a, b, more] = part.split(/-|–|à|to/).map(minutesOf)
      if (more !== undefined || a === null || b === null || b === undefined || a >= b) return bad
      spans.push([a, b])
    }
    for (let d = from; d <= to; d++) week[d].push(...spans)
  }
  for (const spans of week) {
    spans.sort((a, b) => a[0] - b[0])
    if (spans.some((s, i) => i > 0 && s[0] < spans[i - 1][1])) return { ok: false, line: spans.map((s) => s.map(timeOf).join('-')).join(', ').slice(0, 60) }
  }
  return { ok: true, week }
}
export const formatHours = (week) => week.map((spans, d) => (spans.length === 0 ? '' : DAYS[d] + ' ' + spans.map((s) => s.map(timeOf).join('-')).join(', '))).filter((l) => l !== '').join('\n')

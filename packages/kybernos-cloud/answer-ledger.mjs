// Who used which model, when: one line per day, chat, AI agent and model, added up as the answers are written. The page « Usage » of AI Providers & Models draws it (kybernos-db, screens/models-pages.js).
//
//   `kybernos/answer-ledger.json`   { version, since, days: { 'YYYY-MM-DD': { '<chat> <agent or -> <provider/model>': [answers, input, output, cacheRead, cacheWrite, usd] } } }
//
// The ledger of kybernos-usage counts a chat by its running totals: it cannot say which agent worked, nor how many answers there were. This one reads each answer. Numbers only: no word of a chat is kept.
// The chat is the one the person sees (a sub-agent's answer counts for the chat that started it). The agent is the closest one the session works for (agent-limits-host.mjs).
//
// No I/O here but `load` / `save`.

export const DAYS_KEPT = 100
const LINES_MAX = 4000 // a day; past it the answers still count, together, under no chat
const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const word = (v, max) => String(v ?? '').replace(/\s+/g, '').slice(0, max)
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export const dayOf = (at) => { const d = new Date(at); const p = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) }

export function createAnswerLedger ({ file, now = Date.now, later = (f) => { const t = setTimeout(f, 3000); t.unref?.() } }) {
  let book = null
  let due = false
  const read = () => {
    if (book !== null) return book
    let kept = null
    try { kept = file.load() } catch (e) { /* an unreadable ledger is an empty one: it only draws a page */ }
    book = { version: 1, since: plain(kept) && typeof kept.since === 'string' ? kept.since : '', days: {} }
    for (const [day, lines] of Object.entries(plain(kept) && plain(kept.days) ? kept.days : {})) {
      if (!/^\d{4}-\d\d-\d\d$/.test(day) || !plain(lines)) continue
      book.days[day] = Object.fromEntries(Object.entries(lines).filter(([k, v]) => k.split(' ').length === 3 && Array.isArray(v) && v.length === 6).map(([k, v]) => [k, v.map(n)]))
    }
    return book
  }
  const flush = () => { due = false; try { file.save(read()) } catch (e) { /* disk full: the count goes on in memory */ } }
  return {
    /** One answer. `usd` null: no known price. */
    note ({ chat, agent, provider, model, usage, usd }) {
      const id = word(model, 160)
      if (id === '') return false
      const b = read()
      const day = dayOf(now())
      if (b.since === '') b.since = day
      if (b.days[day] === undefined) {
        b.days[day] = {}
        const first = dayOf(now() - DAYS_KEPT * 864e5)
        for (const d of Object.keys(b.days)) if (d < first) delete b.days[d]
      }
      const lines = b.days[day]
      let key = [word(chat, 100) || '-', word(agent, 64) || '-', (word(provider, 80) || '-') + '/' + id].join(' ')
      if (lines[key] === undefined && Object.keys(lines).length >= LINES_MAX) key = '- ' + key.split(' ').slice(1).join(' ')
      const was = lines[key] ?? [0, 0, 0, 0, 0, 0]
      const add = [1, n(usage?.inputTokens), n(usage?.outputTokens), n(usage?.cacheReadTokens), n(usage?.cacheWriteTokens), n(usd)]
      lines[key] = was.map((v, i) => v + add[i])
      if (due === false) { due = true; later(flush) }
      return true
    },
    flush,
    /** The lines of the last `days` days: { since, lines: [{ day, chat, agent, model, n, input, output, cacheRead, cacheWrite, usd }] }. */
    view (days = 30) {
      const b = read()
      const first = dayOf(now() - (Math.min(DAYS_KEPT, Math.max(1, Math.floor(days) || 30)) - 1) * 864e5)
      const lines = []
      for (const day of Object.keys(b.days).filter((d) => d >= first).sort()) {
        for (const [k, v] of Object.entries(b.days[day])) {
          const [chat, agent, model] = k.split(' ')
          lines.push({ day, chat: chat === '-' ? '' : chat, agent: agent === '-' ? '' : agent, model, n: v[0], input: v[1], output: v[2], cacheRead: v[3], cacheWrite: v[4], usd: v[5] })
        }
      }
      return { ok: true, since: b.since, lines }
    },
  }
}

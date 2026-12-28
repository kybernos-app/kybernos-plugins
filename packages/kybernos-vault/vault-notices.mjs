// Only timestamps and entry ids. A display is not proof that a kit was put away.
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'

export function createNotices ({ dir, now = Date.now }) {
  const file = join(dir, 'notices.json')
  const empty = () => ({ shownAt: null, confirmedAt: null, dismissed: [] })
  const fail = () => { throw Object.assign(new Error('Cannot save this reminder.'), { code: 'not_available' }) }
  const read = () => {
    try {
      const { shownAt, confirmedAt, dismissed } = JSON.parse(readFileSync(file, 'utf8'))
      if (![shownAt, confirmedAt].every(t => t === null || Number.isSafeInteger(t)) || !Array.isArray(dismissed) || !dismissed.every(id => typeof id === 'string')) return empty()
      return { shownAt, confirmedAt: shownAt ? confirmedAt : null, dismissed }
    } catch { return empty() }
  }
  const save = data => {
    const tmp = file + '.' + randomUUID()
    try { writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600, flush: true }); renameSync(tmp, file) } catch { fail() }
  }
  return {
    shown () { save({ ...read(), shownAt: now() }) },
    confirm () { const data = read(); if (!data.shownAt) fail(); save({ ...data, confirmedAt: now() }) },
    reset () { save({ ...empty(), dismissed: read().dismissed }) },
    dismiss (id) { const data = read(); if (!data.dismissed.includes(id)) save({ ...data, dismissed: [...data.dismissed, id] }) },
    view (entries) {
      const { shownAt, confirmedAt, dismissed } = read()
      const suggestions = entries.filter(e => e.status === 'ok' && ['login', 'apikey'].includes(e.kind) && !dismissed.includes(e.id))
        .map(e => ({ id: e.id, kind: 'review-teams', count: e.access.filter(g => g.startsWith('team:')).length }))
        .filter(x => x.count > 0).sort((a, b) => b.count - a.count).slice(0, 2)
      return { kit: { shownAt, confirmedAt }, suggestions }
    }
  }
}

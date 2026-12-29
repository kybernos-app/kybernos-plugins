// Only timestamps and entry ids. A display is not proof that a kit was put away.
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'

// Only make claims about recorded uses, never about sites where the owner may log in separately.
// The add event anchors coverage; missing, truncated or ambiguous workspace labels disqualify a scope hint.
export function usageIndex (entries, activity) {
  const index = new Map()
  for (const e of entries) if (['login', 'apikey'].includes(e.kind)) index.set(e.id, { added: false, count: 0, last: 0, workspace: null })
  for (const a of activity) {
    const x = index.get(a?.itemId)
    if (!x) continue
    if (!Number.isSafeInteger(a.at)) { index.delete(a.itemId); continue }
    if (a.action === 'add') x.added = true
    if (a.action !== 'use') continue
    x.last = Math.max(x.last, a.at); x.count++
    const by = typeof a.by === 'string' && a.by.length < 200 ? a.by : ''
    const parts = by.split(' ws:')
    const workspace = parts.length === 2 && /^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,119}$/.test(parts[1]) ? parts[1] : null
    if (x.count === 1) x.workspace = workspace
    else if (x.workspace !== workspace) x.workspace = null
  }
  return index
}

export function reviewHistory (entries, activity, at) {
  const index = activity instanceof Map ? activity : usageIndex(entries, activity)
  const reviews = [], inactive = []
  for (const e of entries) {
    const x = index.get(e.id)
    if (!x?.added || e.status !== 'ok' || !Number.isSafeInteger(e.createdAt) || x.last > at || e.createdAt > at) continue
    const last = Math.max(x.last, e.createdAt)
    if (at - last >= 365 * 864e5) {
      inactive.push(e.id); reviews.push({ id: e.id, kind: 'review-age', last, count: x.count })
    } else if (x.count >= 2 && x.workspace && !e.access.some(g => g.startsWith('workspace:'))) {
      reviews.push({ id: e.id, kind: 'review-space', workspace: x.workspace, count: x.count })
    }
  }
  return { reviews, inactive }
}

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
    view (entries, activity = []) {
      const { shownAt, confirmedAt, dismissed } = read()
      const { reviews, inactive } = reviewHistory(entries, activity, now())
      const teams = entries.filter(e => e.status === 'ok' && ['login', 'apikey'].includes(e.kind) && !dismissed.includes(e.id))
        .map(e => ({ id: e.id, kind: 'review-teams', count: e.access.filter(g => g.startsWith('team:')).length }))
        .filter(x => x.count > 0).sort((a, b) => b.count - a.count).slice(0, 2)
      const suggestions = [...reviews, ...teams].filter((s, i, all) => !dismissed.includes(s.id) && all.findIndex(x => x.id === s.id) === i).slice(0, 10)
      return { kit: { shownAt, confirmedAt }, suggestions, inactive }
    }
  }
}

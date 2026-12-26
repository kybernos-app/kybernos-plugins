// Every change of the rights, kept: who made it, when, and what changed. One line of JSON per save, in a private file beside the policy (`rights-log.jsonl`) that is only ever added to.
// The page of an administrator reads it in the activity log (screens/activity.js); no tool of an agent reaches it.
//
//   changesBetween(was, now)        what one save changed, as data: `[{ what, id, name, op, fields? }]`. The page puts the words, in the language of who reads
//   openRightsLog(file)             `add(who, changes)` and `read({ before, limit })`, newest first, `before` being the number of a line

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

const CHANGES_MAX = 200
const PAGE_MAX = 200
const byId = (list) => new Map(list.map((x) => [x.id, x]))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const cells = (role) => new Map((role?.grants ?? []).flatMap(({ db, object, ...rights }) => Object.entries(rights).map(([op, v]) => [JSON.stringify([db, object, op]), v])))

/** The rights of one role that are not the same: `[{ db, object, right, was, now }]`. */
function grantChanges (was, now) {
  const [a, b] = [cells(was), cells(now)]
  return [...new Set([...a.keys(), ...b.keys()])].map((k) => { const [db, object, right] = JSON.parse(k); return { db, object, right, was: a.get(k) ?? 'no', now: b.get(k) ?? 'no' } }).filter((x) => x.was !== x.now)
}

export function changesBetween (was, now) {
  const out = []
  if (was.on !== now.on) out.push({ what: 'rights', op: now.on ? 'on' : 'off' })
  const compare = (what, before, after, name, fields) => {
    const [a, b] = [byId(before), byId(after)]
    for (const id of new Set([...a.keys(), ...b.keys()])) {
      const [x, y] = [a.get(id), b.get(id)]
      if (same(x, y)) continue
      const changed = fields(x, y).filter((f) => !same(f.was, f.now))
      if (x !== undefined && y !== undefined && changed.length === 0) continue
      out.push({ what, id, name: name(y ?? x), op: x === undefined ? 'added' : y === undefined ? 'removed' : 'changed', ...(changed.length > 0 ? { fields: changed.slice(0, CHANGES_MAX) } : {}) })
    }
  }
  const text = (x, y) => [{ field: 'label', was: x?.label ?? '', now: y?.label ?? '' }, { field: 'description', was: x?.description ?? '', now: y?.description ?? '' }]
  compare('role', was.roles, now.roles, (r) => r.label, (x, y) => [...text(x, y), ...grantChanges(x, y).map((g) => ({ field: 'grant', ...g }))])
  compare('profile', was.profiles, now.profiles, (p) => p.label, (x, y) => [...text(x, y), { field: 'roles', was: x?.roles ?? [], now: y?.roles ?? [] }])
  const profiles = (x, y) => [{ field: 'profiles', was: x?.profiles ?? [], now: y?.profiles ?? [] }]
  compare('person', was.people, now.people, (p) => p.name ?? '', profiles)
  compare('agent', was.agents.named, now.agents.named, (a) => a.id, profiles)
  if (!same(was.agents.default, now.agents.default)) out.push({ what: 'agents', op: 'changed', fields: [{ field: 'profiles', was: was.agents.default, now: now.agents.default }] })
  return out.slice(0, CHANGES_MAX)
}

export function openRightsLog (file) {
  return {
    /** `true` once it is written. A log that cannot be written never undoes the change it is about: the caller says so instead. */
    add (who, changes, at = Date.now()) {
      if (changes.length === 0) return true
      try {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
        appendFileSync(file, JSON.stringify({ at, who, changes }) + '\n', { mode: 0o600 })
        return true
      } catch (e) { return false }
    },
    read ({ before, limit } = {}) {
      let lines = []
      try { lines = readFileSync(file, 'utf8').split('\n') } catch (e) { if (e.code !== 'ENOENT') return { ok: false, error: 'failed', message: 'the log of the rights cannot be read' } }
      const cap = Math.min(PAGE_MAX, Math.max(1, Number(limit) || 50))
      const entries = []
      let i = Math.min(Number.isSafeInteger(Number(before)) && Number(before) > 0 ? Number(before) - 1 : Infinity, lines.length)
      for (; i > 0 && entries.length < cap; i--) {
        // a line cut by a power cut says nothing, and hides none of the others
        try { entries.push({ n: i, ...JSON.parse(lines[i - 1]) }) } catch (e) { /* not a line of ours */ }
      }
      return { ok: true, entries, next: i > 0 ? i + 1 : null }
    },
  }
}

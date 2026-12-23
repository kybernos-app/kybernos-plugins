// On-demand, read-only connection from the screen-comments API to the offline module review.
// The caller injects the API (or its `read` function): only `read({ db })` is ever called.
// No host, model, profile, file, write or live subscription happens here.
import { review } from './module-review.mjs'

const MODULE = 'projects'
const OBJECT = 'project'
const BATCH_MAX = 300

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200
const invalid = () => { throw new Error('Invalid feedback') }
const mixed = () => { throw new Error('Mixed feedback scope') }

/** Validates one API response and keeps only project comments of one base, stripped of prose and record names. */
export function projectCommentsFrom (response, db) {
  if (!isId(db)) throw new TypeError('db must be a non-empty id')
  if (!isPlain(response) || response.ok !== true || !Array.isArray(response.comments)) throw new Error('Unreadable feedback')
  for (const scope of [response.db, response.database, response.base]) {
    if (scope !== undefined && scope !== db) mixed()
  }
  const out = []
  for (const row of response.comments) {
    if (!isPlain(row)) invalid()
    for (const tagged of [row.db, row.database, row.base]) {
      if (tagged === undefined) continue
      if (!isId(tagged)) invalid()
      if (tagged !== db) mixed()
    }
    if (!isPlain(row.at) || !isId(row.at.object)) invalid()
    if (row.at.object !== OBJECT) continue
    if (row.at.field !== undefined && !isId(row.at.field)) invalid()
    out.push({
      id: row.id,
      status: row.status,
      undone: row.undone === true,
      at: row.at.field === undefined ? { object: OBJECT } : { object: OBJECT, field: row.at.field },
    })
  }
  return out
}

/** One on-demand review of the projects module for exactly one base, through an injected screen-comments API. */
export async function reviewProjectsFeedback ({ screenComments, db, failures = [], attempts = 0 } = {}) {
  const read = typeof screenComments === 'function' ? screenComments : screenComments?.read
  if (typeof read !== 'function') throw new TypeError('screenComments must expose read')
  if (!isId(db)) throw new TypeError('db must be a non-empty id')
  if (!Array.isArray(failures) || failures.length > BATCH_MAX) throw new TypeError('Invalid failed checks')
  const checks = failures.map(f => {
    if (!isPlain(f) || f.db !== db || f.module !== MODULE) mixed()
    if (f.check !== 'customer-link') invalid()
    return f.check
  })
  if (!Number.isSafeInteger(attempts) || attempts < 0) throw new TypeError('attempts must be a non-negative integer')
  let response
  try {
    response = await read.call(screenComments, { db })
  } catch {
    throw new Error('Feedback service unavailable')
  }
  return review({ module: MODULE, comments: projectCommentsFrom(response, db), failures: checks, attempts })
}

// A private archive of previous editable instructions, never an execution store.
// A restoration is a NEW disabled draft, not an update to a running task.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { redactSecrets } from './goal-analysis.mjs'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const limit = 20
const safeText = text => typeof text === 'string' && !/-----BEGIN .*PRIVATE KEY-----|\/kybernos\/hook\/|[?&](?:key|signature|code|auth)=/i.test(text) && redactSecrets(text, 8000) === text
// Rebuild the allowlist even when reading an existing file. Never carry a hook,
// team, model, identity, grant, workspace, session or notification destination.
function definition(task) {
  const sc = task?.schedule
  if (!safeText(task?.name) || !safeText(task?.prompt) || !sc || !['cron','once','webhook'].includes(sc.mode)) return null
  const schedule = { mode: sc.mode }
  if (typeof sc.tz === 'string') schedule.tz = sc.tz
  if (sc.mode === 'cron') schedule.cron = sc.cron
  if (sc.mode === 'once') schedule.at = sc.at
  if (!Object.values(schedule).every(safeText)) return null
  return { name: task.name, prompt: task.prompt, schedule }
}
const fileOf = (file, task) => join(dirname(file), 'automation-versions', digest([task.id, task.createdAt]) + '.json')
function read(file, task) {
  let raw
  try { raw = readFileSync(fileOf(file, task), 'utf8') } catch (e) { if (e.code === 'ENOENT') return []; throw e }
  const rows = JSON.parse(raw)
  if (!Array.isArray(rows) || rows.length > limit) throw new Error('Invalid automation archive')
  return rows.map(row => {
    const draft = definition(row.draft)
    if (!draft || !Number.isFinite(Date.parse(row.at)) || row.key !== digest([task.id, task.createdAt, row.at, draft])) throw new Error('Invalid automation version')
    return { key: row.key, at: row.at, draft }
  })
}
export function archiveEdit(file, task, next) {
  if (task.cloud || task.published) return
  const draft = definition(task)
  if (!draft || digest(draft) === digest(definition(next))) return
  const rows = read(file, task)
  const at = [task.updatedAt, task.createdAt, next.updatedAt].find(v => typeof v === 'string' && Number.isFinite(Date.parse(v)))
  if (!at) return
  const key = digest([task.id, task.createdAt, at, draft])
  if (rows.some(row => row.key === key)) return
  const target = fileOf(file, task)
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
  const tmp = target + '.' + randomUUID()
  try {
    writeFileSync(tmp, JSON.stringify([{ key, at, draft }, ...rows.slice(0, limit - 1)]), { mode: 0o600, flag: 'wx' })
    renameSync(tmp, target)
  } catch (e) { try { unlinkSync(tmp) } catch { /* not written */ } throw e }
}
export function previousVersions(file, task) {
  const current = digest(definition(task))
  return read(file, task).filter(row => digest(row.draft) !== current)
}
export function forgetVersions(file, task) {
  try { unlinkSync(fileOf(file, task)) } catch (e) { if (e.code !== 'ENOENT') throw e }
}

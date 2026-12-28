// A private archive of previous editable instructions, never an execution store.
// A restoration is a NEW disabled draft, not an update to a running task.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { redactSecrets } from './goal-analysis.mjs'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
// A content reference, not a credential or approval. Derive it from the stored
// task before adding event input. Exclude clocks, runtime state and secrets.
export function runRevision(task) {
  const sc = task.schedule ?? {}
  return digest([
    'v1', task.id, task.createdAt, task.name, task.prompt,
    sc.mode, sc.tz, sc.cron, sc.at, task.approvals, task.runsOn,
    task.model, task.workspaceHint, task.sessionMode, task.onPersonWrites, task.maxMinutes,
    typeof task.agentTeam === 'string' ? task.agentTeam : task.agentTeam?.id,
    task.agentTeam?.hash, Array.isArray(task.needs) ? [...task.needs].sort() : [],
  ]).slice(0, 24)
}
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
    const fields = [task.id, task.createdAt, row.at, draft]
    if (row.revision !== undefined) {
      if (typeof row.revision !== 'string' || !/^[0-9a-f]{24}$/.test(row.revision)) throw new Error('Invalid revision')
      fields.push(row.revision)
    }
    if (!draft || !Number.isFinite(Date.parse(row.at)) || row.key !== digest(fields)) throw new Error('Invalid automation version')
    return { key: row.key, at: row.at, draft, revision: row.revision }
  })
}
export function archiveEdit(file, task, next) {
  if (task.cloud || task.published) return
  const draft = definition(task)
  if (!draft || digest(draft) === digest(definition(next))) return
  const rows = read(file, task)
  const at = [task.updatedAt, task.createdAt, next.updatedAt].find(v => typeof v === 'string' && Number.isFinite(Date.parse(v)))
  if (!at) return
  const revision = runRevision(task)
  const key = digest([task.id, task.createdAt, at, draft, revision])
  if (rows.some(row => row.key === key)) return
  const target = fileOf(file, task)
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
  const tmp = target + '.' + randomUUID()
  try {
    writeFileSync(tmp, JSON.stringify([{ key, at, draft, revision }, ...rows.slice(0, limit - 1)]), { mode: 0o600, flag: 'wx' })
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

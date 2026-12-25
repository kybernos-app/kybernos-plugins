// The files of a mission on their way (step 2, 2026-12-08): up to the server for the cloud computer, and back from it into the chat's working folder, where Creations shows
// them. The server keeps them encrypted, 7 days at most, and deletes each one once it was taken (kybernos-server, `mission_files`). Never throws.
//
// deps: `binary({ method, path, token, bytes?, headers?, timeoutMs?, maxBytes? })` → `{ status, json, bytes, headers }` (status 0: nothing came back),
//       `io` (node:fs/promises: realpath, stat, readFile, readdir, mkdir, writeFile, rename), `workingDir(exec)` → the chat's folder or null, `now()`.
import { join } from 'node:path'
import { FILE_MAX_BYTES, pickFiles, safeName, sha256, uniqueName } from './mission-files.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** A job whose files have not come back after a day is no longer asked about. */
const BACK_FOR_MS = 24 * 60 * 60 * 1000
const PENDING_MAX = 20

/** `2026-12-08-summarise-the-report`: the folder a mission's files come back to, under `cloud/` of the chat's folder. */
export const backFolderName = (mission, now) => {
  const day = new Date(now).toISOString().slice(0, 10)
  const slug = String(mission || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return day + '-' + (slug === '' ? 'mission' : slug)
}

export function createMissionTransfer (deps) {
  /** Jobs whose files may still come back: `{ jobId, root, folder, at }`. Kept in memory: a restart forgets them (the files wait on the server, then expire). */
  const pending = []

  /** The files the agent named, read from the chat's folder: `{ ok, root, files, left }`, or `{ ok: false }` when there is no folder to read from. */
  const pick = async (paths, exec) => {
    const root = await deps.workingDir(exec)
    if (typeof root !== 'string' || root === '') return { ok: false, root: null, files: [], left: paths.map((p) => ({ path: String(p).slice(0, 300), why: 'missing' })) }
    const got = await pickFiles({ root, paths, io: deps.io })
    return { ok: true, root, files: got.files, left: got.left }
  }

  /** Sends each file to the server: `{ ids, left }` (a file the server refused stays, said as such). */
  const upload = async (token, files) => {
    const ids = []
    const left = []
    for (const f of files) {
      const res = await deps.binary({ method: 'POST', path: '/v1/me/mission-files?name=' + encodeURIComponent(f.name), token, bytes: f.bytes, headers: { 'x-content-sha256': f.sha256 }, timeoutMs: 120000 })
      if (res.status === 201 && res.json !== null && typeof res.json === 'object' && typeof res.json.id === 'string' && UUID.test(res.json.id)) ids.push(res.json.id)
      else left.push({ path: f.path, why: res.status === 404 ? 'unsupported' : 'refused' })
    }
    return { ids, left }
  }

  /** Withdraws files sent for a mission that was not dispatched in the end (the server would have kept them 7 days). */
  const withdraw = async (token, ids) => {
    for (const id of ids) await deps.binary({ method: 'DELETE', path: '/v1/me/mission-files/' + encodeURIComponent(id), token, timeoutMs: 15000 })
  }

  const remember = (jobId, root, mission) => {
    if (typeof jobId !== 'string' || !UUID.test(jobId) || typeof root !== 'string') return
    pending.push({ jobId, root, folder: join('cloud', backFolderName(mission, deps.now())), at: deps.now() })
    while (pending.length > PENDING_MAX) pending.shift()
  }

  /** Brings back what the computer made for one job: `{ saved: [paths relative to the chat's folder], failed }`. Files are deleted on the server once written here. */
  const bringBack = async (token, job) => {
    const res = await deps.binary({ method: 'GET', path: typeof job.listPath === 'string' ? job.listPath : '/v1/me/mission-files?job_id=' + encodeURIComponent(job.jobId), token, timeoutMs: 15000 })
    const list = res.status === 200 && res.json !== null && typeof res.json === 'object' && Array.isArray(res.json.files) ? res.json.files : null
    if (list === null) return { saved: [], failed: 0, listed: false }
    const saved = []
    let failed = 0
    const taken = new Set()
    const dir = join(job.root, job.folder)
    for (const f of list.slice(0, 20)) {
      const name = f !== null && typeof f === 'object' ? safeName(f.name) : null
      if (name === null || typeof f.id !== 'string' || !UUID.test(f.id)) { failed += 1; continue }
      const got = await deps.binary({ method: 'GET', path: '/v1/me/mission-files/' + encodeURIComponent(f.id), token, timeoutMs: 120000, maxBytes: FILE_MAX_BYTES + 1024 })
      if (got.status !== 200 || got.bytes === null || got.bytes.length > FILE_MAX_BYTES || (typeof f.sha256 === 'string' && sha256(got.bytes) !== f.sha256)) { failed += 1; continue }
      try {
        await deps.io.mkdir(dir, { recursive: true })
        let final = uniqueName(name, taken)
        // A file of the same name already in the folder (a mission run twice the same day) is not overwritten.
        for (let i = 2; await deps.io.stat(join(dir, final)).then(() => true, () => false); i += 1) final = uniqueName(name.replace(/(\.[^.]*)?$/, ' (' + i + ')$1'), taken)
        const tmp = join(dir, '.' + final + '.part')
        await deps.io.writeFile(tmp, got.bytes)
        await deps.io.rename(tmp, join(dir, final))
        saved.push(join(job.folder, final))
        await deps.binary({ method: 'DELETE', path: '/v1/me/mission-files/' + encodeURIComponent(f.id), token, timeoutMs: 15000 })
      } catch (e) { failed += 1 }
    }
    return { saved, failed, listed: true }
  }

  /** Looks again at the jobs still waiting (a mission that took longer than the tool's wait): `[{ jobId, saved, failed }]` for those that brought something. */
  const collect = async (token) => {
    const out = []
    for (const job of pending.slice()) {
      if (deps.now() - job.at > BACK_FOR_MS) { pending.splice(pending.indexOf(job), 1); continue }
      const got = await bringBack(token, job)
      if (got.saved.length > 0 || got.failed > 0) {
        pending.splice(pending.indexOf(job), 1)
        out.push({ jobId: job.jobId, saved: got.saved, failed: got.failed })
      }
    }
    return out
  }

  /** The job that has just answered: its files now, and it is no longer waited for. */
  const finish = async (token, jobId) => {
    const job = pending.find((j) => j.jobId === jobId)
    if (job === undefined) return { saved: [], failed: 0 }
    pending.splice(pending.indexOf(job), 1)
    const got = await bringBack(token, job)
    return { saved: got.saved, failed: got.failed }
  }

  /**
   * What a run of an AI Agent Team's automation sent back (2026-12-09): its answer (`answer.md`) and its files, into `<root>/cloud/<day>-<automation>/`. `{ saved, failed, listed }`;
   * `listed: false` when the server could not be asked (the run is looked at again later).
   */
  const bringRun = async (token, { computer, runKey, root, name, endedAt }) => {
    if (typeof computer !== 'string' || !UUID.test(computer) || typeof runKey !== 'string' || !/^[A-Za-z0-9_.:-]{1,64}$/.test(runKey) || typeof root !== 'string' || root === '') return { saved: [], failed: 0, listed: false }
    const at = Number.isFinite(Date.parse(endedAt)) ? Date.parse(endedAt) : deps.now()
    return bringBack(token, { root, folder: join('cloud', backFolderName(name, at)), listPath: '/v1/me/mission-files?computer_id=' + encodeURIComponent(computer) + '&run_key=' + encodeURIComponent(runKey) })
  }

  /** What a job of the computer itself sent back (setup-host.mjs), into the folder `dir`: `{ saved, failed, listed }`. */
  const bringTo = async (token, jobId, dir) => (typeof jobId === 'string' && UUID.test(jobId) ? bringBack(token, { jobId, root: dir, folder: '.' }) : { saved: [], failed: 0, listed: false })

  return { pick, upload, withdraw, remember, finish, collect, bringRun, bringTo, waiting: () => pending.length }
}

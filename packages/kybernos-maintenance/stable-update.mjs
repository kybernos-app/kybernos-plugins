// The update of a PROMOTED copy: the host half of the « Update and restart » button on the owner's own app.
//
// The app a developer uses does not load the checkout they edit: it runs `~/.kybernos-stable/versions/<commit>`, a clone of the repository, put there by
// `scripts/stable.mjs promote` (take the newest `dev`, save the data, switch the profile, restart, go back if the app does not answer). A clone is a git working tree, so the
// Suite's signed-archive update refuses it on purpose; what it needs is that same promote. This module says whether THIS install is such a copy, what is new in `dev`,
// and starts the promote from the page: detached (the restart kills the app that started it), with a result file the page reads again once the app is back.
//
// A chat that is running is never cut by a plain click: only when the person chose « stop them and update » (`force`, then `--force`). Never a shell: the runner and the arguments are fixed. Every read answers null, never throws.
import { execFile, spawn } from 'node:child_process'
import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RESULTAT = 'app-promote.json'
const RUNNER = fileURLToPath(new URL('./stable-promote-run.mjs', import.meta.url))

/** The root stable.mjs uses: `KB_STABLE_ROOT`, else `~/.kybernos-stable`. */
export const stableRoot = (env = process.env, home = homedir()) => (typeof env.KB_STABLE_ROOT === 'string' && env.KB_STABLE_ROOT !== '' ? resolve(env.KB_STABLE_ROOT) : join(home, '.kybernos-stable'))

const defauts = {
  lire: (chemin) => readFileSync(chemin, 'utf8'),
  vrai: (chemin) => realpathSync(chemin),
  git: (dir, args) => new Promise((resolu, rejete) => { execFile('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 10000, maxBuffer: 1 << 20 }, (e, sortie) => (e ? rejete(e) : resolu(sortie))) }),
  vivant: (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e !== null && e.code === 'EPERM' } },
  maintenant: () => Date.now(),
  lancer: (cmd, args, opts) => { spawn(cmd, args, opts).unref() },
  // The chats running now, asked the way stable.mjs asks (THIS version's dsh-relance.mjs): their titles, or null when it cannot tell.
  actifs: (racine, port) => new Promise((resolu) => {
    execFile(process.execPath, [join(racine, 'scripts', 'dsh-relance.mjs'), 'actives', '--json', '--port', String(port)], { encoding: 'utf8', timeout: 15000, maxBuffer: 1 << 20 }, (e, sortie) => {
      if (e) { resolu(null); return }
      try {
        const j = JSON.parse(sortie)
        const rows = [j.current, ...(Array.isArray(j.others) ? j.others : [])].filter((r) => r !== null && r !== undefined)
        resolu(rows.map((r) => (r !== null && typeof r === 'object' && typeof r.title === 'string' ? r.title : '')))
      } catch (x) { resolu(null) }
    })
  })
}
const avec = (d) => ({ ...defauts, ...(d || {}) })

/**
 * Is this install a promoted copy, and where does it stand? `racine` = the folder this plugin runs from. Null when it is not a promoted copy or anything cannot be read.
 * @returns {Promise<null | { promoted: true, courant: string, dev: string, retard: number, nombre: number, nouveautes: string[] }>}
 */
export async function lireCopiePromue ({ root, racine }, dep) {
  const d = avec(dep)
  try {
    const vrai = d.vrai(racine)
    if (!vrai.startsWith(d.vrai(root) + sep + 'versions' + sep)) return null
    const etat = JSON.parse(d.lire(join(root, 'state.json')))
    if (etat === null || typeof etat !== 'object' || typeof etat.current !== 'string' || etat.current === '') return null
    const courant = basename(vrai)
    // The clone points back to the tree it was made from through `origin`: that is where `dev` moves.
    const source = (await d.git(vrai, ['config', 'remote.origin.url'])).trim()
    const dev = (await d.git(source, ['rev-parse', '--short=12', 'dev'])).trim()
    const retard = Number.parseInt((await d.git(source, ['rev-list', '--count', courant + '..dev'])).trim(), 10)
    if (dev === '' || !Number.isInteger(retard) || retard < 0) return null
    const sujets = retard === 0 ? '' : await d.git(source, ['log', '--no-merges', '--format=%s', courant + '..dev'])
    // Every change is told, whole (owner, 2026-12-23: « … and 1 more » hid a merge). `nombre` counts what a person can read, `retard` the commits, merges included.
    const tous = sujets.split('\n').filter(Boolean)
    return { promoted: true, courant, dev, retard, nombre: tous.length, nouveautes: tous.slice(0, 200).map((s) => (s.length > 300 ? s.slice(0, 299).trimEnd() + '…' : s)) }
  } catch (e) { return null }
}

/**
 * Cheap test of « this install is a promoted copy »: realpath + versions/ prefix + state.json, no git at all.
 * Used by the lightweight watcher answer (`GET /stable?run=1`), where only the current run matters.
 */
export function estCopiePromue ({ root, racine }, dep) {
  const d = avec(dep)
  try {
    const vrai = d.vrai(racine)
    if (!vrai.startsWith(d.vrai(root) + sep + 'versions' + sep)) return false
    const etat = JSON.parse(d.lire(join(root, 'state.json')))
    return etat !== null && typeof etat === 'object' && typeof etat.current === 'string' && etat.current !== ''
  } catch (e) { return false }
}

/** The last run, from its file. A « running » whose process is gone did not finish: it is told as interrupted. */
export function dernierRun (root, dep) {
  const d = avec(dep)
  let j = null
  try { j = JSON.parse(d.lire(join(root, RESULTAT))) } catch (e) { return null }
  if (j === null || typeof j !== 'object' || typeof j.state !== 'string') return null
  if (j.state === 'running' && Number.isInteger(j.pid) && d.vivant(j.pid) !== true) return { ...j, state: 'failed', why: 'interrupted' }
  return j
}

const GATE_TAIL = 64 * 1024

/**
 * How far the tests of a running promote are: `{ checked, total }`, or null when it cannot tell. Two numbers only, never a line of the log.
 * The log is the candidate's own `.kb-gate.log`: its folder comes from a checked commit id, no link is followed, and only the end of the file is read.
 * stable.mjs appends to that log, so an earlier try may be in it: a log not written since this run started is ignored, and a new test ticket clears older counts.
 */
export function gateProgress (root, run) {
  if (run === null || typeof run !== 'object' || run.state !== 'running' || !Number.isFinite(run.startedAt)) return null
  if (typeof run.to !== 'string' || !/^[a-f0-9]{12,40}$/.test(run.to)) return null
  let fd = null
  try {
    const dir = join(realpathSync(root), 'versions', run.to.slice(0, 12))
    if (realpathSync(dir) !== dir) return null
    fd = openSync(join(dir, '.kb-gate.log'), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const st = fstatSync(fd)
    if (!st.isFile() || st.mtimeMs < run.startedAt) return null
    const start = Math.max(0, st.size - GATE_TAIL)
    const buf = Buffer.alloc(Math.min(st.size, GATE_TAIL))
    const lines = buf.toString('utf8', 0, readSync(fd, buf, 0, buf.length, start)).split('\n')
    if (start > 0) lines.shift() // cut in the middle
    lines.pop() // empty, or still being written
    let progress = null
    for (const line of lines) {
      if (/^\[tests\] ticket \d+: /.test(line)) { progress = null; continue }
      const step = /^\[tests\] progress (\d+)\/(\d+) files checked; final verdict pending$/.exec(line)
      const end = step === null ? /^(\d+) test files in [\d.]+ s: \d+ green, \d+ RED/.exec(line) : null
      if (step === null && end === null) continue
      const checked = Number(step === null ? end[1] : step[1])
      const total = Number(step === null ? end[1] : step[2])
      progress = Number.isSafeInteger(total) && total > 0 && checked <= total ? { checked, total } : null
    }
    return progress
  } catch (e) { return null } finally {
    if (fd !== null) try { closeSync(fd) } catch (e) { /* already closed */ }
  }
}

/** The last run as the page reads it: with `progress` while its tests run and a count is known. */
const runForPage = (root, dep) => {
  const run = dernierRun(root, dep)
  const progress = gateProgress(root, run)
  return progress === null ? run : { ...run, progress }
}

const ecrireRun = (root, objet) => {
  mkdirSync(root, { recursive: true })
  const fichier = join(root, RESULTAT)
  const tmp = fichier + '.tmp-' + process.pid
  writeFileSync(tmp, JSON.stringify(objet) + '\n', { mode: 0o600 })
  renameSync(tmp, fichier)
}

/**
 * Starts the promote. The « running » file is written first (the page's first look already sees it), then the runner is launched detached with fixed arguments:
 * this plugin's runner, the root, THIS version's `stable.mjs`, the port of the page.
 * A chat that is running refuses it HERE, before anything starts, so the page says so at once and names the chats (stable.mjs would refuse too, seconds later, with a count only).
 * @returns {Promise<{ ok: true, startedAt: number, from: string, to: string } | { ok: false, error: 'not-promoted' | 'up-to-date' | 'already-running' | 'busy' | 'busy-unknown' | 'launch-failed', chats?: string[], count?: number }>}
 */
export async function demarrerMiseAJour ({ root, racine, port, force }, dep) {
  const d = avec(dep)
  const copie = await lireCopiePromue({ root, racine }, dep)
  if (copie === null) return { ok: false, error: 'not-promoted' }
  const avant = dernierRun(root, dep)
  if (avant !== null && avant.state === 'running') return { ok: false, error: 'already-running' }
  if (copie.retard < 1) return { ok: false, error: 'up-to-date' }
  // The person chose to stop the running chats: they end where they are (their history stays), and the promote is told so (`--force`).
  const chats = force === true ? [] : await d.actifs(racine, port)
  if (!Array.isArray(chats)) return { ok: false, error: 'busy-unknown' }
  if (chats.length > 0) return { ok: false, error: 'busy', chats: chats.slice(0, 3).map((t) => String(t).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60)), count: chats.length }
  const startedAt = d.maintenant()
  try {
    ecrireRun(root, { state: 'running', pid: null, startedAt, from: copie.courant, to: copie.dev })
    // This detached process belongs to the updater, not a hosted chat.
    const env = { ...process.env }
    delete env.DSH_SESSION_ID
    d.lancer(process.execPath, [RUNNER, root, join(racine, 'scripts', 'stable.mjs'), String(port), ...(force === true ? ['force'] : [])], { detached: true, stdio: 'ignore', env })
  } catch (e) {
    try { rmSync(join(root, RESULTAT), { force: true }) } catch (x) { /* nothing to take back */ }
    return { ok: false, error: 'launch-failed' }
  }
  return { ok: true, startedAt, from: copie.courant, to: copie.dev }
}

/** Local Maintenance only, never an HTTP parameter. Use the clean candidate's
 * updater so its relink rules apply to this upgrade too. Require a fast-forward. */
export async function startLocalCandidate (sha) {
  const root = stableRoot()
  const racine = fileURLToPath(new URL('../../', import.meta.url))
  if (!/^[a-f0-9]{40}$/.test(sha) || process.env.KB_SOURCE_TREE || process.env.KB_STABLE_ACTIVES) throw new Error('Invalid candidate or source override')
  const git = async (...args) => (await defauts.git(racine, args)).trim()
  const from = basename(realpathSync(join(root, 'current')))
  if (!/^[a-f0-9]{12}$/.test(from) || sha.startsWith(from) || await git('rev-parse', 'HEAD') !== sha || await git('status', '--porcelain')) throw new Error('Candidate or base changed')
  await git('merge-base', '--is-ancestor', from, sha)
  if (dernierRun(root)?.state === 'running') throw new Error('Update already running')
  const startedAt = Date.now()
  ecrireRun(root, { state: 'running', pid: null, startedAt, from, to: sha })
  const env = { ...process.env }
  delete env.DSH_SESSION_ID
  defauts.lancer(process.execPath, [RUNNER, root, join(racine, 'scripts', 'stable.mjs'), '3080', 'candidate', sha], { detached: true, stdio: 'ignore', env })
  return { startedAt, from, to: sha }
}

/**
 * The route, without the HTTP: `{ method, origin, corps, root, racine, port }` → `{ status, body }`. The caller has already checked the Origin is local (origineOK);
 * a write also needs one to be present at all, and the boolean `confirm: true`.
 */
export async function traiterStable ({ method, origin, corps, root, racine, port, runSeul }, dep) {
  if (method === 'GET') {
    // Lightweight poll for the global update badge: no git, only « promoted? » and the run file (+ gate progress).
    if (runSeul === true) {
      const promue = estCopiePromue({ root, racine }, dep)
      return { status: 200, body: { ok: true, promoted: promue, run: promue ? runForPage(root, dep) : null } }
    }
    const copie = await lireCopiePromue({ root, racine }, dep)
    return copie === null ? { status: 200, body: { ok: true, promoted: false } } : { status: 200, body: { ok: true, ...copie, run: runForPage(root, dep) } }
  }
  if (method !== 'POST') return { status: 405, body: { ok: false, error: 'method-not-allowed' } }
  if (typeof origin !== 'string' || origin === '') return { status: 403, body: { ok: false, error: 'origin required' } }
  if (corps === null || typeof corps !== 'object' || corps.confirm !== true) return { status: 400, body: { ok: false, error: 'confirmation-required' } }
  const r = await demarrerMiseAJour({ root, racine, port, force: corps.force === true }, dep)
  if (r.ok === true) return { status: 202, body: { ok: true, startedAt: r.startedAt, from: r.from, to: r.to } }
  return { status: r.error === 'launch-failed' ? 500 : 409, body: { ok: false, error: r.error, ...(Array.isArray(r.chats) ? { chats: r.chats, count: r.count } : {}) } }
}

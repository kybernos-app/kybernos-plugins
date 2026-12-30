// ── « Your setup »: the copies, the file, and the way to another computer ───────────────────────────────────────────
//
// The host half of the « Your setup » section of My account. What a setup is, and how it is put in place, is setup-store.mjs; the file is setup-pack.mjs. This module runs the copies
// one at a time, says how far each one is, and reaches the person's cloud computers.
//
// The way to a cloud computer is the one a mission takes: files through `mission-files` (kept encrypted on the server, 25 MB each, deleted once taken) and one job whose whole message is a
// line of this module (`setupLine`), which the computer's runner hands to its own DSH (`POST /kybernos-cloud/setup/job`, the computer's token) with no model turn. A computer whose
// image does not know that line would give it to a model: it must have said `setup` in its capabilities first.
//
//   ops: look   what is on that computer                       pack   writes its setup, answers how many parts      fetch   sends some of those parts back
//        parts  some parts of a setup on their way in          apply  the last ones: put it all in place            undo    takes one import back
//
// Everything of a copy lives in `<DSH home>/kybernos/setup/` (0700): `work/` while it runs, `safety/` (the two last copies of this computer made before an import), `journals/` (what each
// import changed, which is what undoing reads).
import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, readFileSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { join, sep } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { GROUPS, applySetup, checkSetup, collectSetup, groupsOf, undoSetup, validJournal } from './setup-store.mjs'
import { PART_BYTES, PASSPHRASE_MIN, SETUP_EXT, SETUP_MAX_BYTES, SetupError, digestFile, joinSetup, openSetup, readHeader, setupPath, splitSetup, writeSetup } from './setup-pack.mjs'

/** The word a cloud computer says when its image can take a setup (services/computer-image/reporter.mjs). */
export const SETUP_CAPABILITY = 'setup'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OPS = ['look', 'pack', 'fetch', 'parts', 'apply', 'undo']
/** Four parts of 24 MB a job: under the 100 MB of a mission. */
const PARTS_PER_JOB = 4
const WORK_FOR_MS = 24 * 60 * 60 * 1000
const FILE_FOR_MS = 60 * 60 * 1000
const JOB_WAIT_MS = 30 * 60 * 1000
const SAFETY_KEPT = 2
const JOURNALS_KEPT = 20
const LEFT_MAX = 60
const TEXT_MAX = 200 * 1024

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, n) : '')
const groupsIn = (v) => (Array.isArray(v) ? GROUPS.filter((g) => v.includes(g)) : [])
const encode = (v) => Buffer.from(JSON.stringify(v), 'utf8').toString('base64url')
const decode = (s) => { try { const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); return plain(v) ? v : null } catch (e) { return null } }

/** The message of a job, and what it asks: null when the text is not exactly one such line. */
export const setupLine = (job) => '[kybernos-setup ' + encode(job) + ']'
export const setupJobOf = (message) => {
  const m = /^\s*\[kybernos-setup ([A-Za-z0-9_-]{4,4000})\]\s*$/u.exec(String(message ?? ''))
  const job = m === null ? null : decode(m[1])
  return job !== null && OPS.includes(job.op) && UUID.test(String(job.id)) ? job : null
}
/** The answer of a job: the line this side reads, then a sentence for whoever opens the conversation. */
export const setupAnswer = (out) => '[kybernos-setup-answer ' + encode(out) + ']\n' + (out.ok === true ? 'Done: this was a copy of your setup between your computers.' : 'The copy of your setup could not go on (' + text(out.error, 40) + ').')
export const setupAnswerOf = (answer) => { const m = /\[kybernos-setup-answer ([A-Za-z0-9_-]+)\]/u.exec(String(answer ?? '')); return m === null ? null : decode(m[1]) }

/** What stays, cut to what a page shows and an answer carries. */
const leftOf = (left) => (Array.isArray(left) ? left : []).filter(plain).slice(0, LEFT_MAX)
  .map((l) => ({ group: GROUPS.includes(l.group) ? l.group : 'settings', name: text(l.name, 120), why: /^[a-z_]{1,30}$/.test(String(l.why)) ? l.why : 'unreadable', ...(Number.isInteger(l.count) ? { count: l.count } : {}), ...(typeof l.where === 'string' ? { where: text(l.where, 60) } : {}) }))
const resultOf = (r) => ({
  added: plain(r?.added) ? Object.fromEntries(GROUPS.filter((g) => Number.isInteger(r.added[g])).map((g) => [g, r.added[g]])) : {},
  same: plain(r?.same) ? Object.fromEntries(GROUPS.filter((g) => Number.isInteger(r.same[g])).map((g) => [g, r.same[g]])) : {},
  renamed: (Array.isArray(r?.renamed) ? r.renamed : []).filter(plain).slice(0, LEFT_MAX).map((x) => ({ group: GROUPS.includes(x.group) ? x.group : 'settings', from: text(x.from, 80), to: text(x.to, 80) })),
  left: leftOf(r?.left),
})
const summaryOf = (g) => (plain(g) ? Object.fromEntries(GROUPS.filter((k) => plain(g[k])).map((k) => [k, {
  count: Number.isInteger(g[k].count) ? g[k].count : 0,
  size: Number.isFinite(g[k].size) ? g[k].size : 0,
  names: (Array.isArray(g[k].names) ? g[k].names : []).filter((n) => typeof n === 'string').slice(0, 12).map((n) => text(n, 80)),
}])) : {})

/**
 * deps:
 *   home()        the DSH home                         self()     `{ id, name, cloud }`: this computer (id '' when it is the person's own)
 *   account()     a short mark of the account, or ''   store()    what setup-store.mjs asks of the host (workspaces, tasks, dropDb)
 *   computers()   the answer of GET /kybernos-cloud/computers
 *   job(input)    computerTurn.runJob                  bring(jobId, dir)   transfer.bringTo
 *   now(), log(line), partBytes (the tests’ small parts)
 */
export function createSetupHost (deps) {
  const log = typeof deps.log === 'function' ? deps.log : () => {}
  const now = typeof deps.now === 'function' ? deps.now : Date.now
  const partBytes = Number.isInteger(deps.partBytes) ? deps.partBytes : PART_BYTES
  const root = () => join(deps.home(), 'kybernos', 'setup')
  const work = (id) => join(root(), 'work', id)
  const journalFile = (id) => join(root(), 'journals', id + '.json')
  const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { return null } }
  const writeJson = async (file, value) => {
    await fsp.mkdir(join(file, '..'), { recursive: true, mode: 0o700 })
    const tmp = file + '.tmp'
    await fsp.writeFile(tmp, JSON.stringify(value), { mode: 0o600 })
    await fsp.rename(tmp, file)
  }
  const drop = (dir) => fsp.rm(dir, { recursive: true, force: true }).catch(() => null)
  /** The copy that runs, and those that ended since DSH started: one at a time on a computer, so two imports never cross. */
  const jobs = new Map()
  let current = null
  /** Files opened and waiting for the person's choice, and files ready to be downloaded: `id -> { at, … }`. */
  const opened = new Map()
  const ready = new Map()

  const tidy = async () => {
    for (const [map, life] of [[opened, WORK_FOR_MS], [ready, FILE_FOR_MS]]) for (const [id, x] of map) if (now() - x.at > life) { map.delete(id); await drop(work(id)) }
    for (const name of await fsp.readdir(join(root(), 'work')).catch(() => [])) {
      if (opened.has(name) || ready.has(name) || (current !== null && current.id === name)) continue
      const st = await fsp.stat(work(name)).catch(() => null)
      if (st !== null && now() - st.mtimeMs > WORK_FOR_MS) await drop(work(name))
    }
    const old = async (dir, keep) => {
      const list = []
      for (const name of await fsp.readdir(dir).catch(() => [])) {
        if (dir === join(root(), 'journals') && (!name.endsWith('.json') || !['done', 'undone'].includes(readJson(join(dir, name))?.state))) continue
        const st = await fsp.stat(join(dir, name)).catch(() => null)
        if (st !== null) list.push({ name, at: st.mtimeMs })
      }
      for (const x of list.sort((a, b) => b.at - a.at).slice(keep)) await fsp.rm(join(dir, x.name), { force: true })
    }
    await old(join(root(), 'safety'), SAFETY_KEPT)
    await old(join(root(), 'journals'), JOURNALS_KEPT)
  }
  const free = async () => { try { const s = await fsp.statfs(deps.home()); return Number(s.bavail) * Number(s.bsize) } catch (e) { return null } }
  const room = async (need) => { const have = await free(); if (have !== null && have < need) throw new SetupError('no_room') }

  // ── this computer ───────────────────────────────────────────────────────────────────────────────────────────────
  const lookHere = async () => {
    const { items, left } = await collectSetup({ home: deps.home(), deps: deps.store(), look: true })
    return { groups: groupsOf(items), left: leftOf(left), free: await free() }
  }
  /** Writes this computer's setup to `file`: `{ size, groups, left }`. */
  const packHere = async ({ id, groups, file, passphrase }) => {
    const tmp = join(work(id), 'copies')
    await drop(tmp)
    await fsp.mkdir(tmp, { recursive: true, mode: 0o700 })
    try {
      const { items, entries, left } = await collectSetup({ home: deps.home(), tmp, groups, deps: deps.store() })
      const me = deps.self()
      const { size } = await writeSetup({ file, passphrase, entries, manifest: { made: new Date(now()).toISOString(), from: { name: me.name, cloud: me.cloud, account: deps.account() }, items, left: leftOf(left) } })
      return { size, groups: groupsOf(items), left: leftOf(left) }
    } finally { await drop(tmp) }
  }
  /** Puts an opened setup in place here: a safety copy first, then the import, then a look at what arrived. */
  const applyHere = async ({ id, dir, manifest, groups, step }) => {
    step('safety')
    const mine = await collectSetup({ home: deps.home(), deps: deps.store(), look: true })
    const here = mine.items.reduce((n, i) => n + i.size, 0)
    const coming = manifest.files.reduce((n, f) => n + f.size, 0)
    // The safety copy is written once and copied nowhere; what arrives is opened already and copied once.
    await room(here * 2 + coming + 64 * 1024 * 1024)
    let safety = true
    try { await packHere({ id, groups: GROUPS, file: join(root(), 'safety', id + SETUP_EXT) }) } catch (e) {
      // A computer that holds more than a file may: nothing is overwritten and the import can be undone all the same, and the person is told.
      if (e instanceof SetupError && e.code === 'too_large') safety = false
      else throw e
    }
    const save = (journal) => writeJson(journalFile(id), journal)
    const { journal, result } = await applySetup({ home: deps.home(), dir, manifest, groups, deps: deps.store(), cloud: deps.self().cloud, id, save, step })
    step('check')
    const wrong = await checkSetup({ home: deps.home(), journal })
    if (wrong.length > 0) { await undoSetup({ home: deps.home(), journal, deps: deps.store(), save, force: true }); throw new SetupError('damaged') }
    return { result: { ...resultOf(result), safety }, undo: id }
  }
  const undoHere = async (id) => {
    const journal = UUID.test(String(id)) ? readJson(journalFile(id)) : null
    if (!validJournal(journal, id)) throw new SetupError('nothing_to_undo')
    if (journal.state === 'undone') return { kept: [] }
    const { kept } = await undoSetup({ home: deps.home(), journal, deps: deps.store(), save: (j) => writeJson(journalFile(id), j) })
    return { kept: kept.slice(0, LEFT_MAX).map((k) => ({ group: k.group, name: text(k.name, 80) })) }
  }

  /** At start: an import that DSH's stop cut in two is taken back, so a computer is never left with half a setup. */
  const recover = () => inTurn(async () => {
    for (const name of await fsp.readdir(join(root(), 'journals')).catch(() => [])) {
      // A stop before writeJson's rename may leave a complete but uncommitted .tmp.
      if (!name.endsWith('.json')) { log('setup: ignored an uncommitted journal'); continue }
      const journal = readJson(join(root(), 'journals', name))
      const id = name.slice(0, -5)
      if (!UUID.test(id) || !validJournal(journal, id)) { log('setup: invalid journal left untouched'); continue }
      if (journal.state !== 'running') continue
      try {
        const { kept } = await undoSetup({ home: deps.home(), journal, deps: deps.store(), save: (j) => writeJson(journalFile(id), j), force: true })
        log(kept.length ? 'setup: recovery preserved changed items: ' + kept.length : 'setup: an import cut by a restart was taken back')
      } catch (e) { log('setup: recovery failed for one journal; will retry on restart') }
    }
    await tidy()
  })

  // ── the other side of a direct copy (the runner of a cloud computer calls it) ───────────────────────────────────
  /** The files named by a job, moved from the mission's folder to the copy's. */
  const takeParts = async (job, dir) => {
    const to = join(work(job.id), 'in')
    await fsp.mkdir(to, { recursive: true, mode: 0o700 })
    for (const name of await fsp.readdir(dir)) if (new RegExp('^kybernos-setup-' + job.id + '\\.part\\d{2}$', 'u').test(name)) await fsp.rename(join(dir, name), join(to, name)).catch(async () => { await fsp.copyFile(join(dir, name), join(to, name)); await fsp.rm(join(dir, name), { force: true }) })
    return to
  }
  const giveParts = async (job, out) => {
    const dir = join(work(job.id), 'out')
    const from = Number.isInteger(job.from) && job.from >= 0 ? job.from : 0
    const list = (await fsp.readdir(dir).catch(() => [])).sort().slice(from, from + PARTS_PER_JOB)
    if (list.length === 0) throw new SetupError('missing_part')
    for (const name of list) await fsp.copyFile(join(dir, name), join(out, name))
    return from + list.length
  }
  const perform = async (job, dirs) => {
    if (job.op === 'look') { const me = deps.self(); return { name: me.name, ...(await lookHere()) } }
    if (job.op === 'undo') return undoHere(job.id)
    if (job.op === 'parts') { await takeParts(job, dirs.in); return {} }
    if (job.op === 'fetch') {
      const next = await giveParts(job, dirs.out)
      if (job.last === true) await drop(work(job.id))
      return { next }
    }
    if (job.op === 'pack') {
      const file = join(work(job.id), 'setup' + SETUP_EXT)
      const made = await packHere({ id: job.id, groups: groupsIn(job.groups), file })
      const { sha256 } = await digestFile(file)
      const parts = await splitSetup({ file, dir: join(work(job.id), 'out'), id: job.id, partBytes })
      await fsp.rm(file, { force: true })
      const next = await giveParts(job, dirs.out)
      if (next >= parts.length) await drop(work(job.id))
      return { count: parts.length, sha256, size: made.size, next, left: made.left }
    }
    // apply
    const dir = await takeParts(job, dirs.in)
    try {
      if (!Number.isInteger(job.count) || job.count < 1 || job.count > 99) throw new SetupError('damaged')
      const file = join(work(job.id), 'setup' + SETUP_EXT)
      await joinSetup({ dir, id: job.id, count: job.count, sha256: String(job.sha256), file })
      await drop(dir)
      const open = join(work(job.id), 'open')
      await drop(open)
      const manifest = await openSetup({ file, dir: open })
      await fsp.rm(file, { force: true })
      return await applyHere({ id: job.id, dir: open, manifest, groups: groupsIn(job.groups), step: () => {} })
    } finally { await drop(work(job.id)) }
  }
  const remote = new Map()
  /** What writes here goes one after the other: the runner takes several jobs at once, two imports must not cross. */
  let writing = Promise.resolve()
  const inTurn = (run) => { const next = writing.then(run, run); writing = next.then(() => null, () => null); return next }
  /**
   * `POST /kybernos-cloud/setup/job { line, in, out }` starts one, `{ line, wait: true }` asks how it goes: `{ ok, state: 'running' | 'done', answer? }`. Only the runner of this cloud
   * computer calls it (its token is checked by the route), with the folders of the mission it is running.
   */
  const jobRoute = async (body, { missions }) => {
    const job = setupJobOf(body?.line)
    if (job === null) return { ok: false, error: 'invalid_request' }
    const key = job.op + ' ' + job.id + ' ' + String(job.from ?? '') + ' ' + String(job.batch ?? '')
    if (body.wait !== true) {
      const real = async (p) => { const r = await fsp.realpath(String(p)); if (!r.startsWith((await fsp.realpath(missions)) + sep)) throw new Error('outside'); return r }
      let dirs = null
      try { dirs = { in: await real(body.in), out: await real(body.out) } } catch (e) { return { ok: false, error: 'invalid_request' } }
      const row = { state: 'running', answer: null, at: now() }
      remote.set(key, row)
      for (const [k, r] of remote) if (r.state === 'done' && now() - r.at > FILE_FOR_MS) remote.delete(k)
      void tidy().then(() => (['apply', 'undo'].includes(job.op) ? inTurn(() => perform(job, dirs)) : perform(job, dirs))).then((out) => ({ ok: true, ...out }), (e) => { log('setup ' + job.op + ': ' + String((e && e.message) || e)); return { ok: false, error: e instanceof SetupError ? e.code : 'failed' } })
        .then((answer) => { row.answer = answer; row.state = 'done'; row.at = now() })
      return { ok: true, state: 'running' }
    }
    const row = remote.get(key)
    if (row === undefined) return { ok: false, error: 'interrupted' }
    return row.state === 'running' ? { ok: true, state: 'running' } : { ok: true, state: 'done', answer: setupAnswer(row.answer) }
  }

  // ── a copy, from the page ───────────────────────────────────────────────────────────────────────────────────────
  const seenFile = () => join(root(), 'seen.json')
  const remember = async (computer, seen) => {
    const all = readJson(seenFile())
    await writeJson(seenFile(), { ...(plain(all) ? all : {}), [computer]: { at: new Date(now()).toISOString(), groups: summaryOf(seen.groups), left: leftOf(seen.left), free: Number.isFinite(seen.free) ? seen.free : null } })
  }
  const lastFile = () => join(root(), 'last.json')
  const ask = async (row, computer, job, files = [], onSent) => {
    const r = await deps.job({ computer, title: 'Your setup', line: setupLine(job), files, waitMs: JOB_WAIT_MS, stopped: () => row.stop === true, onSent })
    if (r.ok !== true) throw new SetupError(r.error)
    const answer = setupAnswerOf(r.answer)
    if (answer === null) throw new SetupError('update_needed')
    if (answer.ok !== true) throw new SetupError(/^[a-z_]{2,40}$/.test(String(answer.error)) ? answer.error : 'failed')
    return { answer, jobId: r.jobId }
  }
  const halt = (row) => { if (row.stop === true) throw new SetupError('stopped') }
  const at = (row, step, percent) => { row.step = step; row.percent = Math.max(row.percent, Math.min(99, Math.round(percent))) }

  /** Brings the setup of a cloud computer here as one file. */
  const fetchFrom = async (row, computer, groups, file) => {
    at(row, 'pack', 2)
    const dir = join(work(row.id), 'in')
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 })
    let { answer, jobId } = await ask(row, computer, { op: 'pack', id: row.id, groups, from: 0 })
    const count = Number(answer.count)
    if (!Number.isInteger(count) || count < 1 || count > 99) throw new SetupError('failed')
    const { sha256, size, left } = answer
    let next = 0
    for (;;) {
      const got = await deps.bring(jobId, dir)
      if (got.listed !== true || got.failed > 0 || got.saved.length === 0) throw new SetupError('missing_part')
      next += got.saved.length
      at(row, 'send', 5 + (row.to.cloud ? 30 : 60) * (next / count))
      if (next >= count) break
      halt(row)
      const more = await ask(row, computer, { op: 'fetch', id: row.id, from: next, last: next + PARTS_PER_JOB >= count })
      jobId = more.jobId
    }
    await joinSetup({ dir, id: row.id, count, sha256: String(sha256), file })
    await drop(dir)
    return { size: Number(size) || 0, left: leftOf(left) }
  }
  /** Sends the file to a cloud computer and has it put in place there. */
  const sendTo = async (row, computer, groups, file) => {
    const { sha256 } = await digestFile(file)
    const parts = await splitSetup({ file, dir: join(work(row.id), 'parts'), id: row.id, partBytes })
    await fsp.rm(file, { force: true })
    const base = row.percent
    let sent = 0
    const total = parts.reduce((n, p) => n + p.size, 0)
    for (let i = 0; i < parts.length; i += PARTS_PER_JOB) {
      halt(row)
      const batch = parts.slice(i, i + PARTS_PER_JOB).map((p) => ({ name: p.name, size: p.size, sha256: p.sha256, read: () => fsp.readFile(p.abs) }))
      const last = i + PARTS_PER_JOB >= parts.length
      const onSent = (f) => { sent += f.size; at(row, 'send', base + (74 - base) * (sent / total)); if (last && sent >= total) { at(row, 'apply', 76); row.canStop = false } }
      const { answer } = await ask(row, computer, last ? { op: 'apply', id: row.id, count: parts.length, sha256, groups } : { op: 'parts', id: row.id, batch: i }, batch, onSent)
      if (last) return { result: { ...resultOf(answer.result), safety: answer.result?.safety !== false }, undo: row.id }
    }
    throw new SetupError('failed')
  }
  const copy = async (row, groups) => {
    const dir = work(row.id)
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, 'setup' + SETUP_EXT)
    let left = []
    if (row.from.cloud) ({ left } = await fetchFrom(row, row.from.id, groups, file))
    else {
      at(row, 'pack', 2)
      const here = await lookHere()
      await room(Object.values(here.groups).reduce((n, g) => n + g.size, 0) * 2 + 64 * 1024 * 1024)
      ;({ left } = await packHere({ id: row.id, groups, file }))
    }
    halt(row)
    if (row.to.cloud) return { left, ...(await sendTo(row, row.to.id, groups, file)) }
    at(row, 'apply', 76)
    row.canStop = false
    const open = join(dir, 'open')
    const manifest = await openSetup({ file, dir: open })
    return { left, ...(await inTurn(() => applyHere({ id: row.id, dir: open, manifest, groups, step: (s) => at(row, s === 'check' ? 'check' : 'apply', s === 'check' ? 92 : row.percent + 2) }))) }
  }

  const view = (row) => (row === null || row === undefined ? null : {
    id: row.id, kind: row.kind, state: row.state, step: row.step, percent: row.percent, canStop: row.canStop && row.state === 'running', at: row.at,
    from: row.from, to: row.to, groups: row.groups, ...(row.error === undefined ? {} : { error: row.error }), ...(row.out === undefined ? {} : { out: row.out }),
  })
  /** Starts `run` as the copy of the moment: `{ ok, job }`, or `busy` when one is already going. */
  const start = (row, run) => {
    if (current !== null) return { ok: false, error: 'busy', job: view(current) }
    current = row
    jobs.set(row.id, row)
    while (jobs.size > 12) jobs.delete(jobs.keys().next().value)
    void tidy().then(() => run()).then(async (out) => {
      row.out = out
      row.percent = 100
      row.state = 'done'
      if (row.kind !== 'look' && row.kind !== 'undo') await writeJson(lastFile(), view(row))
      else if (row.kind === 'undo') { const l = readJson(lastFile()); if (plain(l) && l.id === row.undoes) await writeJson(lastFile(), { ...l, undone: true }) }
    }).catch((e) => {
      row.error = e instanceof SetupError ? e.code : 'failed'
      row.state = 'failed'
      if (!(e instanceof SetupError)) log('setup ' + row.kind + ': ' + String((e && e.stack) || e))
    }).finally(async () => { if (!opened.has(row.id)) await drop(work(row.id)); current = null })
    return { ok: true, job: view(row) }
  }
  const rowOf = (kind, from, to, groups) => ({ id: randomUUID(), kind, state: 'running', step: 'pack', percent: 0, canStop: true, stop: false, at: new Date(now()).toISOString(), from, to, groups })
  const meSide = () => { const me = deps.self(); return { id: '', name: me.name, cloud: false } }
  /** A computer the person may name: '' is this one. `{ side }` or `{ error }`. */
  const sideOf = async (id) => {
    if (id === '' || id === undefined || id === null) return { side: meSide() }
    const list = await deps.computers()
    const c = (Array.isArray(list?.computers) ? list.computers : []).find((x) => x.id === id)
    if (c === undefined) return { error: list?.connected === false ? 'not_connected' : 'no_computer' }
    if (!c.capabilities.includes(SETUP_CAPABILITY)) return { error: 'update_needed' }
    return { side: { id: c.id, name: c.name, cloud: true } }
  }

  // ── the routes of the page ──────────────────────────────────────────────────────────────────────────────────────
  const stateRoute = async () => {
    const [here, list] = await Promise.all([lookHere(), deps.self().cloud ? { connected: false, computers: [] } : deps.computers()])
    const seen = readJson(seenFile())
    const last = readJson(lastFile())
    return {
      ok: true,
      connected: list?.connected === true,
      ...(typeof list?.error === 'string' ? { error: list.error } : {}),
      here: { ...meSide(), cloud: deps.self().cloud, ...here },
      computers: (Array.isArray(list?.computers) ? list.computers : []).map((c) => ({ id: c.id, name: c.name, state: c.state, isHome: c.isHome, able: c.capabilities.includes(SETUP_CAPABILITY), asks: c.capabilities.includes('ask_approvals'), seen: plain(seen) && plain(seen[c.id]) ? seen[c.id] : null })),
      job: view(current),
      last: plain(last) && last.undone !== true ? last : null,
      max: SETUP_MAX_BYTES,
    }
  }
  const jobStateRoute = (id) => {
    const row = jobs.get(String(id))
    if (row !== undefined) return { ok: true, job: view(row) }
    const last = readJson(lastFile())
    // A copy cut short by a restart of the app is not running any more, whatever the page remembers.
    return plain(last) && last.id === id ? { ok: true, job: last } : { ok: false, error: 'interrupted' }
  }
  const lookRoute = async (body) => {
    const { side, error } = await sideOf(body?.computer)
    if (error !== undefined || side.cloud !== true) return { ok: false, error: error ?? 'invalid_request' }
    const row = rowOf('look', side, side, [])
    return start(row, async () => { const { answer } = await ask(row, side.id, { op: 'look', id: row.id }); await remember(side.id, answer); return { groups: summaryOf(answer.groups) } })
  }
  const copyRoute = async (body) => {
    const groups = groupsIn(body?.groups)
    if (groups.length === 0 || body.from === body.to) return { ok: false, error: 'invalid_request' }
    const [from, to] = await Promise.all([sideOf(body.from), sideOf(body.to)])
    const error = from.error ?? to.error
    if (error !== undefined) return { ok: false, error }
    const row = rowOf('copy', from.side, to.side, groups)
    return start(row, () => copy(row, groups))
  }
  const stopRoute = (body) => {
    if (current === null || current.id !== body?.id || current.canStop !== true) return { ok: false, error: 'not_stoppable' }
    current.stop = true
    return { ok: true }
  }
  const undoRoute = async (body) => {
    const last = readJson(lastFile())
    if (!plain(last) || last.id !== body?.id || !plain(last.to)) return { ok: false, error: 'nothing_to_undo' }
    const { side, error } = await sideOf(last.to.id)
    if (error !== undefined) return { ok: false, error }
    const row = { ...rowOf('undo', side, side, []), undoes: last.id, canStop: false }
    return start(row, async () => (side.cloud ? { kept: ((await ask(row, side.id, { op: 'undo', id: last.id })).answer.kept ?? []).filter(plain).slice(0, LEFT_MAX).map((k) => ({ group: String(k.group), name: text(k.name, 80) })) } : inTurn(() => undoHere(last.id))))
  }
  const saveRoute = async (body) => {
    const groups = groupsIn(body?.groups)
    const passphrase = body?.passphrase
    if (groups.length === 0) return { ok: false, error: 'invalid_request' }
    // Without one only when the person said so, in as many words.
    if (passphrase === undefined || passphrase === null || passphrase === '') { if (body.unprotected !== true) return { ok: false, error: 'passphrase_needed' } } else if (typeof passphrase !== 'string' || Array.from(passphrase).length < PASSPHRASE_MIN || passphrase.length > 400) return { ok: false, error: 'passphrase_short' }
    if (current !== null) return { ok: false, error: 'busy', job: view(current) }
    await tidy()
    const id = randomUUID()
    const file = join(work(id), 'setup' + SETUP_EXT)
    ready.set(id, { at: now(), file: null })
    try {
      const made = await packHere({ id, groups, file, passphrase: passphrase || undefined })
      const name = 'kybernos-setup-' + new Date(now()).toISOString().slice(0, 10) + SETUP_EXT
      ready.set(id, { at: now(), file, name, size: made.size })
      return { ok: true, id, name, size: made.size, groups: made.groups, left: made.left }
    } catch (e) {
      ready.delete(id)
      await drop(work(id))
      if (e instanceof SetupError) return { ok: false, error: e.code }
      if (e?.code === 'ENOSPC') return { ok: false, error: 'no_room' }
      throw e
    }
  }
  /** `GET /kybernos-cloud/setup/file?id=`: the file made a moment ago, once. */
  const fileRoute = async (id, res) => {
    const x = ready.get(String(id))
    if (x === undefined || x.file === null) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); res.end('not found'); return }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(x.size), 'content-disposition': 'attachment; filename="' + x.name + '"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
    try { await pipeline(createReadStream(x.file), res); ready.delete(String(id)); await drop(work(String(id))) } catch (e) { /* the person stopped the download: the file waits for another try */ }
  }
  /** `POST /kybernos-cloud/setup/upload`: the bytes of a file, as they are. */
  const uploadRoute = async (req) => {
    await tidy()
    const id = randomUUID()
    const file = join(work(id), 'setup' + SETUP_EXT)
    await fsp.mkdir(work(id), { recursive: true, mode: 0o700 })
    opened.set(id, { at: now(), file, manifest: null })
    let size = 0
    const cap = new Transform({ transform (chunk, _, done) { size += chunk.length; done(size > SETUP_MAX_BYTES * 1.1 ? new SetupError('too_large') : null, chunk) } })
    try {
      await pipeline(req, cap, createWriteStream(file, { mode: 0o600 }))
      return { ok: true, id, size, sealed: (await readHeader(file)).sealed }
    } catch (e) {
      opened.delete(id)
      await drop(work(id))
      return { ok: false, error: e instanceof SetupError ? e.code : e?.code === 'ENOSPC' ? 'no_room' : 'upload_cut' }
    }
  }
  const openRoute = async (body) => {
    const x = opened.get(String(body?.id))
    if (x === undefined) return { ok: false, error: 'interrupted' }
    try {
      if (x.manifest === null) x.manifest = await openSetup({ file: x.file, dir: join(work(body.id), 'open'), passphrase: typeof body.passphrase === 'string' ? body.passphrase : undefined })
    } catch (e) { if (e instanceof SetupError) return { ok: false, error: e.code }; throw e }
    const m = x.manifest
    await fsp.rm(x.file, { force: true })
    const account = deps.account()
    const items = (Array.isArray(m.items) ? m.items : []).filter(plain)
    // What can give orders to an agent is shown in full before it is taken from somebody else.
    const read = m.files.filter((f) => /^(?:teams\/[^/]+\/(?:kyber\.yml|skills\/.+\.md)|skills\/.+\/SKILL\.md|data\/(?:automations|workspaces)\.json|data\/instructions\.md|lessons\/.+)$/u.test(f.path)).slice(0, 300).map((f) => f.path)
    return {
      ok: true, id: body.id, made: Number.isNaN(Date.parse(m.made)) ? null : new Date(m.made).toISOString(), from: { name: text(m.from?.name, 60), cloud: m.from?.cloud === true },
      mine: account !== '' && m.from?.account === account, groups: summaryOf(groupsOf(items)), left: leftOf(m.left), read,
    }
  }
  const readRoute = async (body) => {
    const x = opened.get(String(body?.id))
    if (x === undefined || x.manifest === null || !setupPath(body.path) || !x.manifest.files.some((f) => f.path === body.path)) return { ok: false, error: 'invalid_request' }
    const bytes = await fsp.readFile(join(work(body.id), 'open', ...body.path.split('/')))
    return { ok: true, text: bytes.subarray(0, TEXT_MAX).toString('utf8'), cut: bytes.length > TEXT_MAX }
  }
  const importRoute = (body) => {
    const x = opened.get(String(body?.id))
    const groups = groupsIn(body?.groups)
    if (x === undefined || x.manifest === null) return { ok: false, error: 'interrupted' }
    if (groups.length === 0) return { ok: false, error: 'invalid_request' }
    const from = { id: '', name: text(x.manifest.from?.name, 60), cloud: x.manifest.from?.cloud === true }
    const row = { ...rowOf('import', from, meSide(), groups), id: String(body.id), canStop: false, step: 'apply' }
    const r = start(row, () => inTurn(async () => ({ left: leftOf(x.manifest.left), ...(await applyHere({ id: row.id, dir: join(work(row.id), 'open'), manifest: x.manifest, groups, step: (s) => at(row, s === 'check' ? 'check' : 'apply', s === 'check' ? 92 : row.percent + 10) })) })))
    // Taken: the folder goes with the copy, whatever comes of it.
    if (r.ok === true) opened.delete(row.id)
    return r
  }
  return { stateRoute, jobStateRoute, lookRoute, copyRoute, stopRoute, undoRoute, saveRoute, fileRoute, uploadRoute, openRoute, readRoute, importRoute, jobRoute, recover }
}

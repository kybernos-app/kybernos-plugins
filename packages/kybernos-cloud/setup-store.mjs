// ── « Your setup »: what is copied, and how it is put in place ──────────────────────────────────────────────────────
//
// Reads a computer's setup from its DSH home, and puts one that came from elsewhere beside what is already there. The file it travels in is setup-pack.mjs, the routes and the way to
// another computer are setup-host.mjs.
//
// The rules, all kept here:
//   · an allow-list. Only the seven groups below are read, from the places named here. A place nobody listed never leaves: keys, the vault, sign-ins, live feeds, chats and the files of
//     the workspaces are not « filtered out », they are never looked at. On top of that, a file whose name or text looks like a secret stays (mission-files.mjs), and is said;
//   · nothing is overwritten. The same thing on both sides is left as it is; two different things with one name are both kept, the new one gets « -2 »;
//   · automations arrive paused, so that none runs in two places;
//   · every change is written in a journal before the next one starts. A copy that fails half way is taken back at once, and a finished one can be undone: undoing removes what the copy
//     made and nobody touched since, and keeps, by name, what somebody did.
//
// What belongs to another bundle is reached through what the host hands in (`deps`), never by importing it:
//   workspaces  { list() -> [{ id, title, path }], create(path, title) -> { id }, remove(id), folder(title) -> a folder to make }
//   tasks       { read(), mutate(fn), sanitize(raw), newId() }        the automations' store (kybernos-plugin publishes it)
//   dropDb(id)                                                        closes a database before its folder goes (kybernos-db), optional
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { agentsFile, MAX_CHARS, readInstructions, writeInstructions } from './instructions.mjs'
import { FILE_MAX_BYTES, secretName, secretText } from './mission-files.mjs'
import { SETUP_FILES_MAX, SETUP_MAX_BYTES, SetupError, digestFile, setupPath } from './setup-pack.mjs'
import { packTeam, readTeam, TEAM_ID } from './team-pack.mjs'

export const GROUPS = Object.freeze(['teams', 'skills', 'lessons', 'workspaces', 'dbs', 'automations', 'settings'])
/** The choices of Settings that make sense on another computer, and nothing else of that file (it may hold a pairing token). */
const SETTINGS = ['autoRouting', 'autoFailover', 'autoScope', 'autoWhitelist', 'autoExclude', 'autoClassifier', 'brain']
const LESSONS_MAX = 50
const SKILL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/
const DB_APPLICATION = 0x4b594442
const WORKSPACE_STORES = { instructions: ['workspace-instructions.json', 'items'], memory: ['workspace-memory.json', 'workspaces'] }
const UNSAFE = ['__proto__', 'constructor', 'prototype']

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const words = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, n) : '')
const hasSecret = (v) => secretText(Buffer.from(typeof v === 'string' ? v : JSON.stringify(v) ?? '', 'utf8'))
const jsonOf = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { return null } }
const own = (o, k) => plain(o) && typeof k === 'string' && !UNSAFE.includes(k) && Object.hasOwn(o, k)
const exists = (p) => fsp.lstat(p).then(() => true, () => false)

const writeAtomic = async (file, text) => {
  await fsp.mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.setup-' + randomBytes(4).toString('hex')
  try {
    await fsp.writeFile(tmp, text, { mode: 0o600 })
    await fsp.rename(tmp, file)
  } catch (e) { await fsp.rm(tmp, { force: true }).catch(() => null); throw e }
}

const places = (home) => ({
  teams: join(home, 'kybers'),
  skills: join(home, 'skills'),
  dbs: join(home, 'kybernos', 'kybernos-db', 'dbs'),
  business: join(home, 'kybernos', 'kybernos-db', 'business.json'),
  published: join(home, 'kybernos', 'kybernos-db', 'published.json'),
  settings: join(home, 'kybernos', 'settings.json'),
  store: (name) => join(home, 'kybernos', name),
})

/** The regular files under `dir`, relative and sorted; a link is never followed. `skip(rel)` leaves a branch out. */
async function walk (dir, skip = () => false) {
  const out = []
  const visit = async (rel) => {
    let list = []
    try { list = await fsp.readdir(join(dir, rel), { withFileTypes: true }) } catch (e) { return }
    for (const e of list) {
      const next = rel === '' ? e.name : rel + '/' + e.name
      if (skip(next)) continue
      if (e.isDirectory()) await visit(next)
      else if (e.isFile()) out.push(next)
      if (out.length > SETUP_FILES_MAX) throw new SetupError('too_large')
    }
  }
  await visit('')
  return out.sort()
}
const names = async (dir) => { try { return (await fsp.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort() } catch (e) { return [] } }
const hidden = (rel) => rel.split('/').some((p) => p.startsWith('.'))

/** What a folder holds, as one digest: two folders with the same one are the same thing. */
async function treeHash (dir, skip) {
  const h = createHash('sha256')
  for (const rel of await walk(dir, skip)) h.update(rel + '\n' + (await digestFile(join(dir, rel))).sha256 + '\n')
  return h.digest('hex')
}

// ── databases ───────────────────────────────────────────────────────────────────────────────────────────────────────
const sqlite = () => { try { return createRequire(import.meta.url)('node:sqlite').DatabaseSync } catch (e) { return null } }
/** Runs `fn` on a Kybernos database, or answers null when the file is not one (or this Node has no SQLite). */
const withDb = (file, fn) => {
  const Database = sqlite()
  if (Database === null || !existsSync(file)) return null
  let db = null
  try {
    db = new Database(file)
    db.exec('PRAGMA busy_timeout = 3000')
    if (Number(db.prepare('PRAGMA application_id').get().application_id) !== DB_APPLICATION) return null
    return fn(db)
  } catch (e) { return null } finally { try { if (db !== null) db.close() } catch (e) { /* closed */ } }
}
const dbMeta = (db) => Object.fromEntries(db.prepare('SELECT k, v FROM meta').all().map((r) => [r.k, r.v]))
/** One short text that changes with anything a person does in the database: its structure, its records, its views. */
const dbPrint = (db) => {
  const last = db.prepare('SELECT seq, kind, object, record, set_json, at FROM ops ORDER BY seq DESC LIMIT 1').get() ?? null
  const shape = db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM catalog').get()
  const views = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(rev), 0) AS r FROM views').get()
  return sha(JSON.stringify([dbMeta(db).created_at, shape.v, views.n, views.r, last]))
}
export const readDb = (file) => withDb(file, (db) => {
  const meta = dbMeta(db)
  return { id: meta.id, name: meta.name, print: dbPrint(db), from: meta.setup_from ?? null, archived: meta.archived_at !== undefined, records: Number(db.prepare('SELECT COUNT(*) AS n FROM ops').get().n) }
})
/** Does the database `here` already hold everything of `there` (the same database, taken further on this computer)? Its last change is in it, and its structure is not older. */
const holdsAll = (here, there) => {
  const last = withDb(there, (db) => ({ op: db.prepare('SELECT seq, kind, object, record, at FROM ops ORDER BY seq DESC LIMIT 1').get() ?? null, v: db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM catalog').get().v, at: dbMeta(db).created_at }))
  if (last === null || last.op === null) return false
  return withDb(here, (db) => {
    const same = db.prepare('SELECT seq, kind, object, record, at FROM ops WHERE seq = ?').get(last.op.seq)
    return dbMeta(db).created_at === last.at && db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM catalog').get().v >= last.v && JSON.stringify(same) === JSON.stringify(last.op)
  }) === true
}
/** The database a published app is served from lives in its web app: the copy here is only a mirror. */
const publishedDbs = (home) => {
  const v = jsonOf(places(home).published)
  return new Set(plain(v) && Array.isArray(v.apps) ? v.apps.map((a) => (plain(a) ? a.db : null)).filter((id) => typeof id === 'string') : [])
}
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const newUlid = () => {
  let t = Date.now()
  let out = ''
  for (let i = 0; i < 10; i += 1) { out = CROCKFORD[t % 32] + out; t = Math.floor(t / 32) }
  for (const b of randomBytes(16)) out += CROCKFORD[b % 32]
  return out
}

// ── reading a computer's setup ──────────────────────────────────────────────────────────────────────────────────────
/** What an automation is, without what belongs to the computer it is on (its runs, its chat, its webhook key). */
const automationOf = (t) => {
  const out = { id: String(t.id), name: t.name, prompt: t.prompt, schedule: t.schedule, approvals: t.approvals, active: t.active !== false }
  for (const k of ['maxMinutes', 'onPersonWrites', 'needs']) if (t[k] !== undefined) out[k] = t[k]
  if (t.sessionMode === 'home' || t.sessionMode === 'new') out.sessionMode = t.sessionMode
  // On a cloud computer the team is `{ id, hash }`, on the person's own it is its id.
  const team = plain(t.agentTeam) ? t.agentTeam.id : t.agentTeam
  if (typeof team === 'string' && TEAM_ID.test(team)) out.team = team
  if (typeof t.workspaceHint === 'string' && t.workspaceHint !== '') out.workspace = t.workspaceHint
  return out
}

/**
 * Reads the setup of `home`: `{ items, entries, left }`.
 *   items    what there is, for the person and for the import: `[{ group, key, name, size, … }]`
 *   entries  the files of the pack, `[{ path, size, sha256, abs | bytes }]` (empty with `look`)
 *   left     what was found and stays, with why: `[{ group, name, why }]`
 * `look` only counts and weighs: nothing is copied, no database is opened for longer than its name. `tmp` is an empty private folder for the copies of the databases; the caller removes it.
 */
export async function collectSetup ({ home, tmp, groups = GROUPS, deps = {}, look = false }) {
  const at = places(home)
  const want = new Set(groups)
  const items = []
  const entries = []
  const left = []
  let total = 0
  const push = (e) => {
    total += e.size
    if (!look && total > SETUP_MAX_BYTES) throw new SetupError('too_large')
    entries.push(e)
  }
  /** One file of the pack; false (and said) when it stays. */
  const add = async (group, name, abs, path, scan = true) => {
    if (!setupPath(path)) { left.push({ group, name, why: 'name' }); return 0 }
    if (secretName(path)) { left.push({ group, name, why: 'secret' }); return 0 }
    const st = await fsp.stat(abs).catch(() => null)
    if (st === null) return 0
    if (look) return st.size
    if (!scan) { push({ path, abs, ...(await digestFile(abs)) }); return st.size }
    if (st.size > FILE_MAX_BYTES) { left.push({ group, name, why: 'too_large' }); return 0 }
    const bytes = await fsp.readFile(abs)
    if (secretText(bytes)) { left.push({ group, name, why: 'secret' }); return 0 }
    push({ path, bytes, size: bytes.length, sha256: sha(bytes) })
    return bytes.length
  }
  const addData = (name, value) => { const bytes = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8'); if (!look) push({ path: 'data/' + name, bytes, size: bytes.length, sha256: sha(bytes) }); return bytes.length }

  const teamIds = (await names(at.teams)).filter((id) => TEAM_ID.test(id) && id !== 'default' && existsSync(join(at.teams, id, 'kyber.yml')))
  const teamName = (id) => { try { return readTeam(readFileSync(join(at.teams, id, 'kyber.yml'), 'utf8')).name || id } catch (e) { return id } }

  if (want.has('teams')) {
    for (const id of teamIds) {
      const dir = join(at.teams, id)
      const name = teamName(id)
      let size = 0
      const files = await walk(dir, (rel) => rel === 'memory' || rel === 'sessions' || (hidden(rel) && rel !== '.kyber-ui.json'))
      const yml = await fsp.readFile(join(dir, 'kyber.yml')).catch(() => null)
      if (yml === null || secretText(yml)) { left.push({ group: 'teams', name, why: yml === null ? 'unreadable' : 'secret' }); continue }
      // The look of a team (its icon, its colour) is a hidden file: it travels under a plain name, since a pack holds none.
      for (const rel of files) size += await add('teams', name + ', ' + rel, join(dir, rel), 'teams/' + id + '/' + (rel === '.kyber-ui.json' ? 'kyber-ui.json' : rel))
      items.push({ group: 'teams', key: id, name, size })
    }
  }

  if (want.has('skills')) {
    // The skills Kybernos ships are on every computer already; one the person changed is theirs, and goes.
    const seeded = jsonOf(at.store('seeded-skills.json'))
    const shipped = plain(seeded) && plain(seeded.skills) ? seeded.skills : {}
    for (const id of await names(at.skills)) {
      const dir = join(at.skills, id)
      const md = SKILL.test(id) ? await fsp.readFile(join(dir, 'SKILL.md')).catch(() => null) : null
      if (md === null || (own(shipped, id) && shipped[id] === sha(md))) continue
      // The ones another bundle ships, never written over once there: every computer has its own copy, of its own version. One that differs is said, not doubled.
      if (own(deps.shippedSkills ?? {}, id)) { if (deps.shippedSkills[id] !== md.toString('utf8')) left.push({ group: 'skills', name: id, why: 'shipped' }); continue }
      if (secretText(md)) { left.push({ group: 'skills', name: id, why: 'secret' }); continue }
      let size = 0
      for (const rel of await walk(dir, hidden)) size += await add('skills', id + ', ' + rel, join(dir, rel), 'skills/' + id + '/' + rel)
      items.push({ group: 'skills', key: id, name: id, size })
    }
  }

  if (want.has('lessons')) {
    for (const id of await names(at.teams)) {
      if (!TEAM_ID.test(id)) continue
      const rows = await lessonRows(join(at.teams, id, 'memory', 'lessons.jsonl'))
      const good = rows.filter((r) => !hasSecret(r))
      if (good.length < rows.length) left.push({ group: 'lessons', name: teamName(id), why: 'secret', count: rows.length - good.length })
      if (good.length === 0) continue
      const bytes = Buffer.from(good.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
      if (!look) push({ path: 'lessons/' + id + '.jsonl', bytes, size: bytes.length, sha256: sha(bytes) })
      items.push({ group: 'lessons', key: id, name: id === 'default' ? '' : teamName(id), size: bytes.length, count: good.length })
    }
    const mine = readInstructions(agentsFile(home))
    if (mine.ok === true && mine.text !== '') {
      if (hasSecret(mine.text)) left.push({ group: 'lessons', name: 'instructions', why: 'secret' })
      else items.push({ group: 'lessons', key: 'instructions', name: 'instructions', size: addData('instructions.md', mine.text), count: 0 })
    }
  }

  if (want.has('workspaces')) {
    const list = []
    const stores = Object.fromEntries(Object.entries(WORKSPACE_STORES).map(([k, [file, field]]) => { const v = jsonOf(at.store(file)); return [k, plain(v) && plain(v[field]) ? v[field] : {}] }))
    for (const w of await (deps.workspaces?.list?.() ?? [])) {
      const row = { id: w.id, title: words(w.title, 120) || basename(w.path) }
      for (const k of Object.keys(stores)) {
        if (!own(stores[k], w.id)) continue
        if (hasSecret(stores[k][w.id])) left.push({ group: 'workspaces', name: row.title + ', ' + k, why: 'secret' })
        else row[k] = stores[k][w.id]
      }
      list.push(row)
      items.push({ group: 'workspaces', key: w.id, name: row.title, size: Buffer.byteLength(JSON.stringify(row)) })
    }
    if (list.length > 0) addData('workspaces.json', list)
  }

  if (want.has('dbs')) {
    const mirrored = publishedDbs(home)
    const business = jsonOf(at.business)
    for (const id of await names(at.dbs)) {
      if (!ULID.test(id)) continue
      const dir = join(at.dbs, id)
      const info = readDb(join(dir, 'db.sqlite'))
      if (info === null || info.id !== id) continue
      if (mirrored.has(id)) { left.push({ group: 'dbs', name: info.name, why: 'hosted' }); continue }
      let size = 0
      if (look) size += (await fsp.stat(join(dir, 'db.sqlite'))).size
      else {
        // SQLite makes the copy itself, so it is one moment even while somebody writes.
        const copy = join(tmp, id + '.sqlite')
        const done = withDb(join(dir, 'db.sqlite'), (db) => { db.exec("VACUUM INTO '" + copy.replace(/'/g, "''") + "'"); return true })
        if (done !== true) throw new SetupError('db_unreadable')
        await fsp.chmod(copy, 0o600)
        size += await add('dbs', info.name, copy, 'dbs/' + id + '/db.sqlite', false)
      }
      for (const rel of await walk(join(dir, 'blobs'))) if (/^[0-9a-f]{64}$/.test(rel)) size += await add('dbs', info.name, join(dir, 'blobs', rel), 'dbs/' + id + '/blobs/' + rel, false)
      items.push({ group: 'dbs', key: id, name: info.name, size, print: info.print, ...(plain(business) && business.db === id ? { business: true, migrated: Array.isArray(business.migrated) ? business.migrated.filter((x) => typeof x === 'string').slice(0, 50) : [] } : {}) })
    }
  }

  if (want.has('automations') && deps.tasks !== undefined && deps.tasks !== null) {
    const list = []
    for (const t of await deps.tasks.read()) {
      // The ones Kybernos makes on every computer, a proposal nobody accepted yet and a team's shared one are not the person's to copy.
      if (!plain(t) || typeof t.id !== 'string' || t.core !== undefined || t.suggested === true || t.team !== undefined) continue
      const name = words(t.name, 120)
      if (plain(t.schedule) && t.schedule.mode === 'webhook') { left.push({ group: 'automations', name, why: 'webhook' }); continue }
      if (plain(t.cloud)) { left.push({ group: 'automations', name, why: 'elsewhere', where: words(t.cloud.name, 60) }); continue }
      if (plain(t.schedule) && t.schedule.mode === 'once' && t.active === false) continue
      const row = automationOf(t)
      if (hasSecret(row)) { left.push({ group: 'automations', name, why: 'secret' }); continue }
      list.push(row)
      items.push({ group: 'automations', key: row.id, name, size: Buffer.byteLength(JSON.stringify(row)), schedule: row.schedule, active: row.active })
    }
    if (list.length > 0) addData('automations.json', list)
  }

  if (want.has('settings')) {
    const all = jsonOf(at.settings)
    const kept = {}
    for (const k of SETTINGS) if (own(all, k) && !hasSecret(all[k])) kept[k] = all[k]
    if (Object.keys(kept).length > 0) items.push({ group: 'settings', key: 'settings', name: '', size: addData('settings.json', kept) })
  }
  return { items, entries, left }
}

/** The groups of a list of items, counted and weighed, in the page's order: `{ teams: { count, size, names }, … }`. */
export const groupsOf = (items) => {
  const out = {}
  for (const g of GROUPS) {
    const mine = (Array.isArray(items) ? items : []).filter((i) => i.group === g)
    if (mine.length === 0) continue
    out[g] = {
      count: g === 'lessons' ? mine.reduce((n, i) => n + (Number.isInteger(i.count) ? i.count : 0), 0) : mine.length,
      size: mine.reduce((n, i) => n + (Number.isFinite(i.size) ? i.size : 0), 0),
      names: mine.map((i) => words(i.name, 80)).filter((n) => n !== '').slice(0, 12),
    }
  }
  return out
}

// ── lessons ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const linesOf = async (file) => {
  const raw = await fsp.readFile(file, 'utf8').catch((e) => { if (e.code === 'ENOENT') return ''; throw e })
  return raw.replace(/^\ufeff/u, '').split(/\r?\n/u).filter((l) => l.trim() !== '')
}
const rowOf = (line) => { try { const r = JSON.parse(line); return plain(r) && typeof r.text === 'string' && r.text.trim() !== '' ? r : null } catch (e) { return null } }
const lessonRows = async (file) => (await linesOf(file)).map(rowOf).filter((r) => r !== null)
const lessonKey = (r) => r.text.toLowerCase().replace(/\s+/gu, ' ').trim()

/** Rewrites a team's lessons under the lock the other writers take (kybernos-memory/lessons-store.mjs and memory.cjs): `edit(lines) -> lines`. */
async function editLessons (dir, edit) {
  await fsp.mkdir(dir, { recursive: true })
  const lock = join(dir, 'lessons.jsonl.lock')
  let fd = null
  for (const until = Date.now() + 5000; fd === null;) {
    try { fd = await fsp.open(lock, 'wx', 0o600) } catch (e) {
      if (e.code !== 'EEXIST') throw e
      const st = await fsp.stat(lock).catch(() => null)
      if (st !== null && Date.now() - st.mtimeMs > 15000) await fsp.rm(lock, { force: true })
      else if (Date.now() > until) throw new SetupError('busy')
      else await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  try {
    const file = join(dir, 'lessons.jsonl')
    const before = await linesOf(file)
    const after = edit(before)
    if (after.join('\n') !== before.join('\n')) await writeAtomic(file, after.join('\n') + (after.length > 0 ? '\n' : ''))
  } finally { await fd.close(); await fsp.rm(lock, { force: true }) }
}

// ── putting a setup in place ────────────────────────────────────────────────────────────────────────────────────────
const stageName = () => '.setup-' + randomBytes(6).toString('hex')
const skillIdentity = (st) => ({ ino: String(st.ino), dev: String(st.dev), birth: String(st.birthtimeNs) })
const skillStat = (dir) => fsp.lstat(dir, { bigint: true }).catch((e) => { if (e.code !== 'ENOENT') throw e; return null })
const copyTree = async (from, to, { rename = (rel) => rel, stage = stageName(), beforeMove } = {}) => {
  // Made beside its place and moved in one step: a folder is there whole, or not at all.
  const tmp = join(dirname(to), stage)
  await fsp.mkdir(tmp, { mode: 0o700 }) // Exclusive: never copy into a recycled path.
  try {
    const reserved = beforeMove ? skillIdentity(await skillStat(tmp)) : null
    for (const rel of await walk(from)) {
      const target = join(tmp, rename(rel))
      await fsp.mkdir(dirname(target), { recursive: true })
      await fsp.copyFile(join(from, rel), target)
    }
    if (beforeMove) await beforeMove(tmp, reserved)
    await fsp.rename(tmp, to)
  } catch (e) {
    // Journalled skills use the same ownership checks on failure as on restart.
    if (!beforeMove) await fsp.rm(tmp, { recursive: true, force: true })
    throw e
  }
}
const quoted = (s) => JSON.stringify(s)
/** `kyber.yml` with another id and name, and its skills by the names they have here. Only those lines change. */
export const renameTeam = (text, { id, name, skills }) => {
  let section = null
  const skill = (raw) => { const m = /^(\s*["']?)([A-Za-z0-9][A-Za-z0-9._-]*)(["']?\s*(?:#.*)?)$/u.exec(raw); return m !== null && skills.has(m[2]) ? m[1] + skills.get(m[2]) + m[3] : raw }
  return text.split('\n').map((line) => {
    const top = /^([A-Za-z][A-Za-z0-9_]*):(\s*)(.*?)(\r?)$/u.exec(line)
    if (top !== null) {
      section = top[1]
      if (section === 'id' && id !== undefined) return 'id: ' + id + top[4]
      if (section === 'name' && name !== undefined) return 'name: ' + quoted(name) + top[4]
      if (section === 'skills' && /^\[.*\]$/u.test(top[3])) return 'skills:' + top[2] + '[' + top[3].slice(1, -1).split(',').map(skill).join(',') + ']' + top[4]
      return line
    }
    const item = section === 'skills' ? /^(\s*-\s+)(.*?)(\r?)$/u.exec(line) : null
    return item === null ? line : item[1] + skill(item[2]) + item[3]
  }).join('\n')
}
const renameSkill = (text, name) => text.replace(/^(---\r?\n[\s\S]*?^name:[ \t]*)[^\r\n]*/mu, (_, head) => head + name)

const skipLocal = (rel) => rel === 'memory' || rel === 'sessions' || rel.startsWith('.')
/** What makes a team the same team: its definition and its own skills (how it looks may differ). */
const teamPrint = async (dir) => treeHash(dir, (rel) => rel !== 'kyber.yml' && rel !== 'skills' && !rel.startsWith('skills/'))

/**
 * Puts the opened setup `dir` (its `manifest` beside it) into `home`. `groups` is what the person chose. `save(journal)` is called after every change. Returns
 * `{ journal, result: { added, same, renamed, left } }`; throws when something could not be put in place, after taking back what had been.
 */
export async function applySetup ({ home, dir, manifest, groups, deps = {}, cloud = false, id = randomUUID(), save = async () => {}, step = () => {} }) {
  const at = places(home)
  const want = new Set(groups)
  const items = (Array.isArray(manifest.items) ? manifest.items : []).filter((i) => plain(i) && typeof i.key === 'string' && want.has(i.group))
  const of = (g) => items.filter((i) => i.group === g)
  const journal = { v: 1, id, at: new Date().toISOString(), from: words(manifest.from?.name, 60), state: 'running', done: [] }
  const result = { added: {}, same: {}, renamed: [], left: [] }
  const count = (kind, g, n = 1) => { result[kind][g] = (result[kind][g] || 0) + n }
  const note = async (entry) => { journal.done.push(entry); await save(journal) }
  const data = (name) => jsonOf(join(dir, 'data', name))
  const teamHere = new Map()
  const skillHere = new Map()
  const workspaceHere = new Map()

  try {
    await save(journal)
    step('skills')
    // Skills first: a team that names one follows it to its new name.
    for (const s of of('skills')) {
      const from = join(dir, 'skills', s.key)
      if (!SKILL.test(s.key) || !(await exists(join(from, 'SKILL.md')))) continue
      const md = await fsp.readFile(join(from, 'SKILL.md'), 'utf8')
      let name = s.key
      for (let n = 2; ; n += 1) {
        await fsp.writeFile(join(from, 'SKILL.md'), name === s.key ? md : renameSkill(md, name))
        const to = join(at.skills, name)
        if (!(await exists(to))) {
          await fsp.mkdir(at.skills, { recursive: true })
          // Record the scratch path before copying, then the directory identity before
          // publishing. A restart can distinguish our rename from a competing install.
          const pending = { key: name, stage: stageName() }
          journal.pending = pending
          await save(journal)
          await copyTree(from, to, { stage: pending.stage, beforeMove: async (tmp, reserved) => {
            Object.assign(pending, reserved)
            pending.hash = await treeHash(from)
            await save(journal)
            if ((await treeHash(tmp)) !== pending.hash) throw new SetupError('damaged')
            const st = await skillStat(tmp)
            if (!st?.isDirectory() || !sameSkill(st, pending) || await exists(to)) throw new SetupError('busy')
          } })
          delete journal.pending
          await note({ kind: 'skill', key: name, name, ino: pending.ino, dev: pending.dev, birth: pending.birth, hash: pending.hash })
          count('added', 'skills')
          break
        }
        if ((await treeHash(to, hidden)) === (await treeHash(from, hidden))) { count('same', 'skills'); break }
        name = s.key.slice(0, 70) + '-' + String(n)
      }
      if (name !== s.key) { skillHere.set(s.key, name); result.renamed.push({ group: 'skills', from: s.key, to: name }) }
    }

    step('teams')
    for (const t of of('teams')) {
      const from = join(dir, 'teams', t.key)
      if (!TEAM_ID.test(t.key) || t.key === 'default' || !(await exists(join(from, 'kyber.yml')))) continue
      const yml = await fsp.readFile(join(from, 'kyber.yml'), 'utf8')
      const title = readTeam(yml).name || t.key
      let key = t.key
      for (let n = 2; ; n += 1) {
        await fsp.writeFile(join(from, 'kyber.yml'), renameTeam(yml, { ...(key === t.key ? {} : { id: key, name: title + ' (' + String(n - 1) + ')' }), skills: skillHere }))
        const to = join(at.teams, key)
        if (!(await exists(join(to, 'kyber.yml')))) {
          // A folder with no definition holds only what the team learned before it was removed: the team moves in, beside it.
          if (await exists(to)) { key = t.key.slice(0, 58) + '-' + String(n); continue }
          await fsp.mkdir(at.teams, { recursive: true })
          await copyTree(from, to, { rename: (rel) => (rel === 'kyber-ui.json' ? '.kyber-ui.json' : rel) })
          await note({ kind: 'team', key, name: title })
          count('added', 'teams')
          break
        }
        if ((await teamPrint(to)) === (await teamPrint(from))) { count('same', 'teams'); break }
        key = t.key.slice(0, 58) + '-' + String(n)
      }
      teamHere.set(t.key, key)
      if (key !== t.key) result.renamed.push({ group: 'teams', from: title, to: readTeam(await fsp.readFile(join(at.teams, key, 'kyber.yml'), 'utf8')).name })
    }

    step('lessons')
    for (const l of of('lessons')) {
      if (l.key === 'instructions') {
        const text = await fsp.readFile(join(dir, 'data', 'instructions.md'), 'utf8').catch(() => '')
        const file = agentsFile(home)
        const here = readInstructions(file)
        if (text === '') continue
        if (here.ok !== true) { result.left.push({ group: 'lessons', name: 'instructions', why: 'unreadable' }); continue }
        if (here.text.includes(text)) { count('same', 'lessons'); continue }
        const next = here.text === '' ? text : here.text + '\n\n' + text
        if (next.length > MAX_CHARS) { result.left.push({ group: 'lessons', name: 'instructions', why: 'no_room' }); continue }
        const wrote = writeInstructions(file, next)
        if (wrote.ok !== true) { result.left.push({ group: 'lessons', name: 'instructions', why: 'unreadable' }); continue }
        await note({ kind: 'instructions', before: here.text, after: next })
        count('added', 'lessons')
        continue
      }
      const key = teamHere.get(l.key) ?? l.key
      if (!TEAM_ID.test(key)) continue
      // The lessons of a team nobody chose, and that is not here, have nowhere to go.
      if (key !== 'default' && !(await exists(join(at.teams, key)))) { result.left.push({ group: 'lessons', name: l.name, why: 'no_team', count: l.count }); continue }
      const rows = await lessonRows(join(dir, 'lessons', l.key + '.jsonl'))
      let added = []
      let same = 0
      let over = 0
      await editLessons(join(at.teams, key, 'memory'), (lines) => {
        const known = new Set(lines.map(rowOf).filter((r) => r !== null).map(lessonKey))
        const fresh = rows.filter((r) => { const k = lessonKey(r); if (known.has(k)) { same += 1; return false } known.add(k); return true })
        // The list holds fifty: what is here stays, and the most used of what arrives takes the room there is.
        const room = Math.max(0, LESSONS_MAX - lines.length)
        const kept = new Set(fresh.slice().sort((a, b) => (Number(b.uses) || 0) - (Number(a.uses) || 0)).slice(0, room))
        over = fresh.length - kept.size
        added = fresh.filter((r) => kept.has(r)).map((r) => JSON.stringify(r))
        return lines.concat(added)
      })
      if (added.length > 0) await note({ kind: 'lessons', key, lines: added })
      if (added.length > 0) count('added', 'lessons', added.length)
      if (same > 0) count('same', 'lessons', same)
      if (over > 0) result.left.push({ group: 'lessons', name: l.name, why: 'no_room', count: over })
    }

    step('workspaces')
    if (of('workspaces').length > 0 && deps.workspaces !== undefined && deps.workspaces !== null) {
      const rows = (data('workspaces.json') ?? []).filter((w) => plain(w) && typeof w.id === 'string' && !UNSAFE.includes(w.id))
      const origins = jsonOf(at.store('setup-origins.json'))
      const known = plain(origins) && plain(origins.workspaces) ? origins.workspaces : {}
      for (const w of rows) {
        const here = await deps.workspaces.list()
        const before = own(known, w.id) ? known[w.id] : w.id
        let mine = here.find((x) => x.id === before)?.id ?? null
        if (mine === null) {
          const title = words(w.title, 120) || 'Workspace'
          const path = await deps.workspaces.folder(title)
          const made = await deps.workspaces.create(path, title)
          mine = made.id
          await note({ kind: 'workspace', key: mine, name: title, path })
          known[w.id] = mine
          await writeAtomic(at.store('setup-origins.json'), JSON.stringify({ v: 1, workspaces: known }) + '\n')
          count('added', 'workspaces')
        } else count('same', 'workspaces')
        workspaceHere.set(w.id, mine)
        for (const [k, [file, field]] of Object.entries(WORKSPACE_STORES)) {
          if (!plain(w[k])) continue
          const store = jsonOf(at.store(file)) ?? (existsSync(at.store(file)) ? null : { v: 1, [field]: {} })
          if (!plain(store) || !plain(store[field])) { result.left.push({ group: 'workspaces', name: w.title + ', ' + k, why: 'unreadable' }); continue }
          if (own(store[field], mine)) {
            if (JSON.stringify(store[field][mine]) !== JSON.stringify(w[k])) result.left.push({ group: 'workspaces', name: w.title + ', ' + k, why: 'kept_here' })
            continue
          }
          store[field][mine] = w[k]
          await writeAtomic(at.store(file), JSON.stringify(store, null, 2) + '\n')
          await note({ kind: 'workspace-' + k, key: mine, value: w[k] })
        }
      }
    }

    step('dbs')
    for (const d of of('dbs')) {
      const from = join(dir, 'dbs', d.key)
      const info = readDb(join(from, 'db.sqlite'))
      if (!ULID.test(d.key) || info === null || info.id !== d.key) { if (sqlite() === null) throw new SetupError('no_sqlite'); throw new SetupError('damaged') }
      const all = (await names(at.dbs)).filter((x) => ULID.test(x)).map((x) => readDb(join(at.dbs, x, 'db.sqlite'))).filter((x) => x !== null)
      const origin = info.id + ' ' + info.print
      let key = null
      if (all.some((x) => (x.id === info.id && x.print === info.print) || x.from === origin) || holdsAll(join(at.dbs, info.id, 'db.sqlite'), join(from, 'db.sqlite'))) count('same', 'dbs')
      else {
        key = all.some((x) => x.id === info.id) || (await exists(join(at.dbs, info.id))) ? newUlid() : info.id
        const taken = new Set(all.map((x) => x.name))
        let name = info.name
        for (let n = 2; taken.has(name); n += 1) name = info.name + ' (' + String(n) + ')'
        const ready = withDb(join(from, 'db.sqlite'), (db) => {
          const put = db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v')
          put.run('id', key); put.run('name', name); put.run('setup_from', origin)
          return true
        })
        if (ready !== true) throw new SetupError('damaged')
        await fsp.mkdir(at.dbs, { recursive: true, mode: 0o700 })
        await copyTree(from, join(at.dbs, key))
        await note({ kind: 'db', key, name, print: readDb(join(at.dbs, key, 'db.sqlite')).print })
        count('added', 'dbs')
        if (name !== info.name) result.renamed.push({ group: 'dbs', from: info.name, to: name })
      }
      // The pages of the business (contacts, products, expenses…) read ONE database. When the one here has never been written in, or there is none, they open on the one that arrives.
      if (d.business === true && key !== null) {
        const marker = jsonOf(at.business)
        const mine = plain(marker) ? all.find((x) => x.id === marker.db) : undefined
        if (mine === undefined || mine.records === 0) {
          const after = { ...(plain(marker) ? marker : {}), db: key, migrated: Array.isArray(d.migrated) ? d.migrated.filter((x) => typeof x === 'string') : [] }
          await writeAtomic(at.business, JSON.stringify(after, null, 2) + '\n')
          await note({ kind: 'business', key, before: plain(marker) ? marker : null })
        } else result.left.push({ group: 'dbs', name: info.name, why: 'second_business' })
      }
    }

    step('automations')
    if (of('automations').length > 0 && deps.tasks !== undefined && deps.tasks !== null) {
      const rows = (data('automations.json') ?? []).filter((a) => plain(a) && typeof a.id === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(a.id))
      const now = new Date().toISOString()
      const made = []
      for (const a of rows) {
        const team = typeof a.team === 'string' ? teamHere.get(a.team) ?? a.team : null
        const held = team !== null && await exists(join(at.teams, team, 'kyber.yml'))
        const hint = typeof a.workspace === 'string' ? workspaceHere.get(a.workspace) : undefined
        const clean = deps.tasks.sanitize({ ...a, active: false, homeSessionId: null, agentTeam: null, workspaceHint: hint ?? null })
        if (clean.ok !== true) { result.left.push({ group: 'automations', name: words(a.name, 120), why: 'invalid' }); continue }
        const task = { id: deps.tasks.newId(), createdAt: now, updatedAt: now, history: [], lastRun: null, nextRun: null, ...clean.task, active: false, setupFrom: { ref: a.id, id } }
        // On a cloud computer an automation is known by the id the person's own computer gave it: « Run on » then replaces this copy instead of making a second one.
        if (cloud) task.published = { ref: a.id, at: now }
        if (held) {
          if (!cloud) task.agentTeam = team
          else {
            const pack = await packTeam({ home, id: team, io: fsp })
            if (pack.ok === true) { await fsp.writeFile(join(at.teams, team, '.kybernos-pack'), pack.hash); task.agentTeam = { id: team, hash: pack.hash } }
          }
        } else if (team !== null) result.left.push({ group: 'automations', name: words(a.name, 120), why: 'no_team' })
        made.push(task)
      }
      const freshOf = (tasks) => {
        const refs = new Set()
        for (const t of tasks) if (plain(t)) { refs.add(t.id); if (plain(t.published)) refs.add(t.published.ref); if (plain(t.setupFrom)) refs.add(t.setupFrom.ref) }
        return made.filter((t) => !refs.has(t.setupFrom.ref))
      }
      // Each one enters the certification gate BEFORE it is written: an automation that came in a file is never one switch away from running unjudged.
      const wanted = freshOf(await deps.tasks.read())
      const gated = wanted.length === 0 || typeof deps.tasks.gate !== 'function' || await deps.tasks.gate(wanted.map((t) => t.id))
      if (!gated) for (const t of wanted) result.left.push({ group: 'automations', name: t.name, why: 'no_room' })
      const added = !gated ? 0 : await deps.tasks.mutate(async (tasks) => {
        const fresh = freshOf(tasks)
        // Written down before the store is: a stop in between leaves a line about nothing, never an automation nobody can take back.
        if (fresh.length > 0) await note({ kind: 'automations', tasks: fresh.map((t) => ({ id: t.id, name: t.name, updatedAt: t.updatedAt, ref: t.setupFrom.ref })) })
        tasks.push(...fresh)
        return fresh.length
      })
      if (added > 0) count('added', 'automations', added)
      if (made.length > wanted.length) count('same', 'automations', made.length - wanted.length)
    }

    step('settings')
    if (of('settings').length > 0) {
      const all = jsonOf(at.settings) ?? (existsSync(at.settings) ? null : {})
      const given = data('settings.json')
      if (!plain(all)) result.left.push({ group: 'settings', name: '', why: 'unreadable' })
      else if (plain(given)) {
        const put = {}
        for (const k of SETTINGS) if (own(given, k) && !own(all, k)) put[k] = given[k]
        if (Object.keys(put).length > 0) {
          await writeAtomic(at.settings, JSON.stringify({ ...all, ...put }, null, 2) + '\n')
          await note({ kind: 'settings', values: put })
          count('added', 'settings')
        } else count('same', 'settings')
      }
    }

    // How each new team is once everything arrived: what undoing compares it with.
    for (const e of journal.done) if (e.kind === 'team') e.hash = await treeHash(join(at.teams, e.key))
    journal.state = 'done'
    await save(journal)
    return { journal, result }
  } catch (e) {
    await undoSetup({ home, journal, deps, save, force: true }).catch(() => null)
    throw e
  }
}

/** Tells whether the business pages can open the database they are pointed at, and every team its definition: `[]` when all is well. */
export async function checkSetup ({ home, journal }) {
  const at = places(home)
  const wrong = []
  for (const e of journal.done) {
    if (e.kind === 'db') {
      const ok = withDb(join(at.dbs, e.key, 'db.sqlite'), (db) => db.prepare('PRAGMA quick_check').get().quick_check === 'ok')
      if (ok !== true) wrong.push(e.name)
    } else if (e.kind === 'team' && readTeam(await fsp.readFile(join(at.teams, e.key, 'kyber.yml'), 'utf8').catch(() => '')).id === '') wrong.push(e.name)
  }
  return wrong
}

const sameSkill = (st, entry) => Object.entries(skillIdentity(st)).every(([k, v]) => entry[k] === v)

/** Reject malformed journals before undoing even the first entry. */
export function validJournal (journal, id) {
  if (!plain(journal) || journal.v !== 1 || journal.id !== id || !Array.isArray(journal.done)) return false
  const p = journal.pending
  if (p !== undefined && (!plain(p) || typeof p.key !== 'string' || !SKILL.test(p.key) || !/^\.setup-[a-f0-9]{12}$/.test(p.stage))) return false
  return journal.done.every((e) => {
    if (!plain(e)) return false
    if (e.kind === 'settings') return plain(e.values) && Object.keys(e.values).every((k) => SETTINGS.includes(k))
    if (e.kind === 'instructions') return typeof e.before === 'string' && typeof e.after === 'string'
    if (e.kind === 'automations') return Array.isArray(e.tasks) && e.tasks.every((t) => plain(t) && typeof t.id === 'string')
    if (typeof e.key !== 'string' || !e.key) return false
    // Directory names follow the import allow-lists; only workspace keys index objects.
    if (e.kind === 'skill') return SKILL.test(e.key) && /^[a-f0-9]{64}$/.test(e.hash)
    if (e.kind === 'team') return TEAM_ID.test(e.key) && e.key !== 'default'
    if (e.kind === 'lessons') return TEAM_ID.test(e.key) && Array.isArray(e.lines)
    if (e.kind === 'db' || e.kind === 'business') return ULID.test(e.key)
    if (UNSAFE.includes(e.key)) return false
    if (e.kind === 'workspace') return typeof e.path === 'string'
    return e.kind === 'workspace-instructions' || e.kind === 'workspace-memory'
  })
}

/** Take changes back in reverse order. Even forced recovery must not delete a replacement skill. */
export async function undoSetup ({ home, journal, deps = {}, save = async () => {}, force = false }) {
  if (journal.state === 'undone') return { kept: [] }
  const at = places(home)
  const kept = []
  const keep = (group, name) => { kept.push({ group, name }) }
  const removeSkill = async (key, entry) => {
    const dir = join(at.skills, key)
    const st = await skillStat(dir)
    if (!st) return
    // Old journals support normal hash-based undo, but cannot prove ownership on restart.
    const matches = (s) => s?.isDirectory() && ((!force && entry.ino === undefined && !entry.stage) || sameSkill(s, entry))
    if (!matches(st) || (await treeHash(dir)) !== entry.hash || !matches(await skillStat(dir))) {
      if (!kept.some((k) => k.group === 'skills' && k.name === entry.key)) keep('skills', entry.key)
      return
    }
    await fsp.rm(dir, { recursive: true, force: true })
  }
  const pending = journal.pending
  if (pending && SKILL.test(pending.key) && /^\.setup-[a-f0-9]{12}$/.test(pending.stage)) {
    await removeSkill(pending.key, pending)
    await removeSkill(pending.stage, pending)
    delete journal.pending
  }
  // A workspace somebody uses stays whole, with the instructions and the memory it came with.
  const used = new Set()
  if (!force) {
    for (const e of journal.done.filter((x) => x.kind === 'workspace')) {
      const busy = await fsp.readdir(e.path).then((l) => l.length > 0, () => false)
      const row = (await deps.workspaces.list()).find((w) => w.id === e.key)
      if (row !== undefined && (busy || (Number(row.sessions) || 0) > 0)) { used.add(e.key); keep('workspaces', e.name) }
    }
  }
  for (const e of journal.done.slice().reverse()) {
    if (e.kind === 'skill') {
      if (!SKILL.test(e.key)) throw new SetupError('damaged')
      await removeSkill(e.key, e)
    } else if (e.kind === 'team') {
      const dir = join(at.teams, e.key)
      if (!(await exists(dir))) continue
      if (force || (await treeHash(dir)) === e.hash) await fsp.rm(dir, { recursive: true, force: true })
      else keep('teams', e.name)
    } else if (e.kind === 'lessons') {
      // The lessons of a team this import made go with the team, or stay with it.
      const team = journal.done.find((x) => x.kind === 'team' && x.key === e.key)
      if (team !== undefined && !force) {
        if ((await treeHash(join(at.teams, e.key))) === team.hash) continue
        keep('lessons', team.name)
        continue
      }
      const gone = new Set(e.lines)
      if (await exists(join(at.teams, e.key, 'memory'))) await editLessons(join(at.teams, e.key, 'memory'), (lines) => lines.filter((l) => !gone.has(l)))
    } else if (e.kind === 'instructions') {
      const file = agentsFile(home)
      const here = readInstructions(file)
      if (here.ok === true && here.text === e.after) writeInstructions(file, e.before)
      else keep('lessons', 'instructions')
    } else if (e.kind === 'workspace') {
      if (used.has(e.key)) continue
      if ((await deps.workspaces.list()).some((w) => w.id === e.key)) await deps.workspaces.remove(e.key)
      // Only an empty folder goes.
      await fsp.rmdir(e.path).catch(() => null)
    } else if (e.kind === 'workspace-instructions' || e.kind === 'workspace-memory') {
      if (used.has(e.key)) continue
      const [name, field] = WORKSPACE_STORES[e.kind.slice('workspace-'.length)]
      const store = jsonOf(at.store(name))
      if (!plain(store) || !own(store[field], e.key)) continue
      if (JSON.stringify(store[field][e.key]) !== JSON.stringify(e.value)) { keep('workspaces', ''); continue }
      delete store[field][e.key]
      await writeAtomic(at.store(name), JSON.stringify(store, null, 2) + '\n')
    } else if (e.kind === 'db') {
      const now = readDb(join(at.dbs, e.key, 'db.sqlite'))
      if (now === null) continue
      if (!force && now.print !== e.print) { keep('dbs', e.name); continue }
      try { if (typeof deps.dropDb === 'function') await deps.dropDb(e.key) } catch (err) { /* its folder goes either way */ }
      await fsp.rm(join(at.dbs, e.key), { recursive: true, force: true })
    } else if (e.kind === 'business') {
      const marker = jsonOf(at.business)
      const db = journal.done.find((x) => x.kind === 'db' && x.key === e.key)
      const touched = !force && db !== undefined && readDb(join(at.dbs, e.key, 'db.sqlite'))?.print !== db.print
      if (!plain(marker) || marker.db !== e.key || touched) continue
      if (e.before === null) await fsp.rm(at.business, { force: true })
      else await writeAtomic(at.business, JSON.stringify(e.before, null, 2) + '\n')
    } else if (e.kind === 'automations') {
      const mine = new Map(e.tasks.map((t) => [t.id, t]))
      const gone = []
      await deps.tasks.mutate(async (tasks) => {
        for (let i = tasks.length - 1; i >= 0; i -= 1) {
          const was = plain(tasks[i]) ? mine.get(tasks[i].id) : undefined
          if (was === undefined) continue
          if (!force && (tasks[i].active === true || tasks[i].updatedAt !== was.updatedAt)) keep('automations', was.name)
          else { tasks.splice(i, 1); gone.push(was.id) }
        }
      })
      if (gone.length > 0 && typeof deps.tasks.ungate === 'function') await deps.tasks.ungate(gone)
    } else if (e.kind === 'settings') {
      const all = jsonOf(at.settings)
      if (!plain(all)) continue
      for (const [k, v] of Object.entries(e.values)) if (JSON.stringify(all[k]) === JSON.stringify(v)) delete all[k]
      await writeAtomic(at.settings, JSON.stringify(all, null, 2) + '\n')
    }
  }
  journal.state = 'undone'
  journal.undoneAt = new Date().toISOString()
  await save(journal)
  return { kept }
}

// An AI Agent Team on its way to the cloud computer (step 4, 2026-12-08): the person's own Kybernos packs the team's folder with the mission, the cloud computer unpacks it before
// the turn. Used on both sides: services/computer-image/team-pack.mjs is the same file, byte for byte (test-team-pack.mjs checks it). Pure: the file system is handed in.
//
// What travels: the team's `kyber.yml` and its own `skills/` folder, and the skills its `skills:` list names that are in the person's profile (`<DSH home>/skills/<name>`).
// What never travels: the team's memory and sessions, the editor's drafts (`.kyber-ui.json`), portraits, anything hidden, and any file that looks like a secret (mission-files.mjs).
// The pack is one JSON file; its digest names it, so a computer that already holds the same team is not sent it again.
//
// The mission says which team it is for in one line at its top (`teamLine`), which the computer's runner reads and takes out of the prompt.
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { secretName, secretText } from './mission-files.mjs'

export const PACK_FORMAT = 'kybernos-team-pack/1'
export const PACK_MAX_BYTES = 4 * 1024 * 1024
export const PACK_FILES_MAX = 300
/** A team id, as the Agent Teams pages write it (the folder's name). */
export const TEAM_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/
/** The method skills a team lead reads (kyber-selection, kyber-topology, kyber-routing): they go with every team, when the person's profile has them. */
export const METHOD_SKILLS = ['kyber-selection', 'kyber-topology', 'kyber-routing']
/** What a team folder holds that stays on the person's machine. */
const LEFT_IN_TEAM = /^(memory|sessions|\.[^/]*)$/
/** The providers the cloud computer reaches: its models come from the person's Kybernos account. A role on any other provider (a key that is only on the person's Mac) runs on the
 *  computer's default model, and the person is told. */
export const CLOUD_PROVIDERS = ['kybernos']

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const clean = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, n) : '')
const unquote = (v) => {
  const s = String(v).replace(/\s+#.*$/u, '').trim()
  return (s.startsWith('"') && s.endsWith('"')) || (s.startsWith('\'') && s.endsWith('\'')) ? s.slice(1, -1) : s
}

/**
 * What the mission needs to know of a team, read from its `kyber.yml` (the block style the Agent Teams pages write): `{ id, name, roles: [{ id, kind, provider, model }], skills }`.
 * A key this does not know is left alone: the lead on the computer reads the whole file.
 */
export function readTeam (text) {
  const out = { id: '', name: '', roles: [], skills: [] }
  let section = null
  let item = null
  let itemIndent = -1
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/\r$/u, '')
    if (line.trim() === '' || /^\s*#/u.test(line)) continue
    const top = /^([A-Za-z][A-Za-z0-9_]*):\s*(.*)$/u.exec(line)
    if (top !== null) {
      section = top[1]
      item = null
      const v = unquote(top[2])
      if (section === 'id') out.id = clean(v, 64)
      else if (section === 'name') out.name = clean(v, 80)
      else if (section === 'skills' && v.startsWith('[')) out.skills = v.replace(/^\[|\]$/gu, '').split(',').map((s) => unquote(s)).filter((s) => SKILL_NAME.test(s))
      continue
    }
    if (section === 'skills') {
      const m = /^\s*-\s+(.+)$/u.exec(line)
      if (m !== null) { const s = unquote(m[1]); if (SKILL_NAME.test(s)) out.skills.push(s) }
      continue
    }
    if (section !== 'roles') continue
    const start = /^(\s*)-\s+id:\s*(.+)$/u.exec(line)
    if (start !== null) {
      item = { id: clean(unquote(start[2]), 64), kind: '', provider: '', model: '' }
      itemIndent = start[1].length + 2
      if (item.id !== '') out.roles.push(item)
      continue
    }
    if (item === null) continue
    const key = /^(\s*)(provider|model|role|kind):\s*(.*)$/u.exec(line)
    if (key === null || key[1].length !== itemIndent) continue
    const v = clean(unquote(key[3]), 100)
    if (key[2] === 'provider') item.provider = v
    else if (key[2] === 'model') item.model = v
    else if (item.kind === '') item.kind = v
  }
  out.skills = Array.from(new Set(out.skills)).slice(0, 40)
  out.roles = out.roles.slice(0, 24)
  return out
}

/** Each role with the model it runs on on the computer: its own when its provider is one the computer reaches, else none (the computer's default), marked `fellBack`. */
export const cloudRoles = (roles) => roles.map((r) => {
  // A Kybernos provider with no model runs on the computer's default model, which is what it asks for: only a provider the computer does not have (or a model with no provider) falls back.
  const own = r.provider !== '' && CLOUD_PROVIDERS.includes(r.provider)
  return { id: r.id, kind: r.kind, provider: own ? r.provider : '', model: own ? r.model : '', fellBack: r.provider !== '' ? !own : r.model !== '' }
})

/** Every file under `dir` (relative paths), hidden ones and the folders `skip` names at the top left out; null when `dir` cannot be read. */
const walk = async (io, dir, skip) => {
  const out = []
  const visit = async (rel, depth) => {
    if (depth > 6 || out.length > PACK_FILES_MAX) return
    let entries
    try { entries = await io.readdir(join(dir, rel), { withFileTypes: true }) } catch (e) { if (rel === '') throw e; return }
    for (const e of entries) {
      const name = String(e.name)
      if (name.startsWith('.') || (rel === '' && skip.test(name))) continue
      const r = rel === '' ? name : rel + '/' + name
      if (e.isDirectory()) await visit(r, depth + 1)
      else if (e.isFile()) out.push(r)
    }
  }
  try { await visit('', 0) } catch (e) { return null }
  return out
}

/**
 * The pack of one team, read from `<home>/kybers/<id>/` and `<home>/skills/`: `{ ok: true, id, name, hash, bytes, roles, files, left }` or `{ ok: false, error }`.
 * `io` is node:fs/promises (readdir with file types, readFile).
 */
export async function packTeam ({ home, id, io }) {
  if (typeof id !== 'string' || !TEAM_ID.test(id) || id === 'default') return { ok: false, error: 'team_unknown' }
  const dir = join(home, 'kybers', id)
  let yml
  try { yml = await io.readFile(join(dir, 'kyber.yml')) } catch (e) { return { ok: false, error: 'team_unknown' } }
  const team = readTeam(yml.toString('utf8'))
  const entries = []
  const left = []
  let total = 0
  const add = async (abs, path) => {
    if (entries.length >= PACK_FILES_MAX) { left.push({ path, why: 'too_many' }); return }
    if (secretName(path)) { left.push({ path, why: 'secret' }); return }
    let bytes
    try { bytes = await io.readFile(abs) } catch (e) { left.push({ path, why: 'unreadable' }); return }
    if (secretText(bytes)) { left.push({ path, why: 'secret' }); return }
    if (total + bytes.length > PACK_MAX_BYTES) { left.push({ path, why: 'too_large' }); return }
    total += bytes.length
    entries.push({ path, b64: Buffer.from(bytes).toString('base64') })
  }
  const own = await walk(io, dir, LEFT_IN_TEAM)
  if (own === null) return { ok: false, error: 'team_unknown' }
  for (const rel of own.sort()) {
    if (rel !== 'kyber.yml' && !rel.startsWith('skills/')) continue
    await add(join(dir, rel), 'team/' + rel)
  }
  const ownSkills = new Set(own.filter((r) => r.startsWith('skills/')).map((r) => r.split('/')[1]))
  for (const name of Array.from(new Set(team.skills.concat(METHOD_SKILLS)))) {
    if (ownSkills.has(name) || !SKILL_NAME.test(name)) continue
    const files = await walk(io, join(home, 'skills', name), /^$/)
    if (files === null) continue
    for (const rel of files.sort()) await add(join(home, 'skills', name, rel), 'skills/' + name + '/' + rel)
  }
  if (!entries.some((e) => e.path === 'team/kyber.yml')) return { ok: false, error: 'team_unknown' }
  const body = { format: PACK_FORMAT, id, files: entries }
  const bytes = Buffer.from(JSON.stringify(body), 'utf8')
  const roles = cloudRoles(team.roles)
  return { ok: true, id, name: team.name || id, hash: sha256(bytes), bytes, roles, files: entries.length, left }
}

/** The file name a pack travels under. */
export const packName = (id) => 'kybernos-team-' + id + '.json'

/** The line at the top of a mission that names its team; the runner takes it out of the prompt. */
export const teamLine = (id, hash) => '[kybernos-team id=' + id + ' sha256=' + hash + ']'
const LINE = /^\[kybernos-team id=([a-z0-9][a-z0-9_-]{0,63}) sha256=([0-9a-f]{64})\]\s*\n?/u

/** `{ team: { id, hash } | null, text }`: the team a mission names, and the mission without that line. */
export function splitTeamLine (text) {
  const s = String(text || '')
  const m = LINE.exec(s)
  return m === null ? { team: null, text: s } : { team: { id: m[1], hash: m[2] }, text: s.slice(m[0].length) }
}

/**
 * A job that only puts a team on the computer (an AI Agent Team's automation, 2026-12-09): its message is this one line and its one file is the pack. No model turn runs; the answer is
 * `installedLine` or `missingLine`.
 */
export const installLine = (id, hash) => '[kybernos-team-install id=' + id + ' sha256=' + hash + ']'
const INSTALL = /^\s*\[kybernos-team-install id=([a-z0-9][a-z0-9_-]{0,63}) sha256=([0-9a-f]{64})\]\s*$/u
export const installOf = (text) => { const m = INSTALL.exec(String(text || '')); return m === null ? null : { id: m[1], hash: m[2] } }
export const installedLine = (id) => '[kybernos-team-installed id=' + id + ']'
export const installedTeamOf = (answer) => { const m = /\[kybernos-team-installed id=([a-z0-9][a-z0-9_-]{0,63})\]/u.exec(String(answer || '')); return m === null ? null : m[1] }

/** The answer of a turn whose team is not on the computer: the person's side forgets it sent it, and sends it again with the next mission. */
export const missingLine = (id) => '[kybernos-team-missing id=' + id + ']'
export const missingTeamOf = (answer) => { const m = /\[kybernos-team-missing id=([a-z0-9][a-z0-9_-]{0,63})\]/u.exec(String(answer || '')); return m === null ? null : m[1] }

/**
 * On the computer: installs a pack into `<home>/kybers/<id>/` and `<home>/skills/`, when its digest is `hash`. The team's folder is replaced as a whole (its memory and
 * sessions there are kept); a skill is written over. `io` is node:fs/promises (mkdir, writeFile, readFile, rm, rename). Returns `{ ok, files }` or `{ ok: false, error }`.
 */
export async function unpackTeam ({ home, bytes, hash, io }) {
  if (bytes === null || bytes === undefined || bytes.length > PACK_MAX_BYTES * 2 || sha256(bytes) !== hash) return { ok: false, error: 'pack_digest' }
  let body
  try { body = JSON.parse(Buffer.from(bytes).toString('utf8')) } catch (e) { return { ok: false, error: 'pack_unreadable' } }
  if (body === null || typeof body !== 'object' || body.format !== PACK_FORMAT || typeof body.id !== 'string' || !TEAM_ID.test(body.id) || !Array.isArray(body.files)) return { ok: false, error: 'pack_unreadable' }
  const files = []
  for (const f of body.files.slice(0, PACK_FILES_MAX)) {
    const path = f !== null && typeof f === 'object' && typeof f.path === 'string' ? f.path : ''
    const parts = path.split('/')
    if (parts.length < 2 || parts.some((p) => p === '' || p === '.' || p === '..' || p.startsWith('.') || /[\u0000-\u001f\\]/u.test(p))) continue
    if (parts[0] === 'team' ? !(parts[1] === 'kyber.yml' || parts[1] === 'skills') : !(parts[0] === 'skills' && SKILL_NAME.test(parts[1]))) continue
    files.push({ parts, bytes: Buffer.from(String(f.b64 || ''), 'base64') })
  }
  if (!files.some((f) => f.parts.join('/') === 'team/kyber.yml')) return { ok: false, error: 'pack_unreadable' }
  const teamDir = join(home, 'kybers', body.id)
  await io.mkdir(teamDir, { recursive: true })
  await io.rm(join(teamDir, 'skills'), { recursive: true, force: true })
  for (const f of files) {
    const target = f.parts[0] === 'team' ? join(teamDir, ...f.parts.slice(1)) : join(home, ...f.parts)
    await io.mkdir(join(target, '..'), { recursive: true })
    await io.writeFile(target + '.part', f.bytes)
    await io.rename(target + '.part', target)
  }
  await io.writeFile(join(teamDir, '.kybernos-pack'), hash)
  return { ok: true, id: body.id, files: files.length }
}

/** On the computer: is the team with this digest already installed? */
export async function hasTeam ({ home, id, hash, io }) {
  if (typeof id !== 'string' || !TEAM_ID.test(id)) return false
  try { return (await io.readFile(join(home, 'kybers', id, '.kybernos-pack'))).toString('utf8').trim() === hash } catch (e) { return false }
}

/**
 * The lines the lead is told on the computer: who it leads, where the definition is, and how to start the roles. `roles` as `cloudRoles` gives them.
 */
export function leadLines ({ home, id, name, roles }) {
  // A role of kind `lead` is the lead itself, that is Kaby on this computer, on the computer's own model: it is not started as a sub-agent.
  const leads = roles.filter((r) => r.kind === 'lead')
  const members = roles.filter((r) => r.kind !== 'lead')
  const list = members.map((r) => '- ' + r.id + (r.kind !== '' ? ' (' + r.kind + ')' : '') + ': ' + (r.model !== '' ? 'provider ' + r.provider + ', model ' + r.model : 'no model given (use your own)')).join('\n')
  return [
    'You lead the AI Agent Team « ' + (name || id) + ' » for this mission. Its definition is ' + join(home, 'kybers', id, 'kyber.yml') + ': read it first (its mission, roles, prompts, topology and stages), and its skills are installed.',
    'Do the mission with the team: start one sub-agent per role with the subagent tool, setting `description` to the role id exactly, and `name` too when the tool has it (so the person sees which role does what), the role\'s prompt and its part of the work in `prompt`, and the model below when one is given. If the tool refuses a model, start that role without one. Roles that do not depend on each other start together, in the same step; a stage that needs another\'s output waits for it. To wait, run `sleep 60`, then list_agents. Then put the parts together and answer.',
    // Tokens (2026-12-09): every call carries the whole conversation, so the lead's own calls are the dear ones (1.4 million tokens for the lead of a two-minute mission, where it redid the writer's page ten edits long and published it again).
    'Spend few calls: give each role a complete brief, with the file it must write, so it does its part whole and answers in a few lines. Do not redo a role\'s work: read its file once, fix only what is wrong, and do a step that leaves the computer (putting a page online, a connected app) once, either you or one role, never both.',
    ...(leads.length > 0 ? ['You are the role « ' + leads.map((r) => r.id).join(', ') + ' » yourself: do not start it as a sub-agent.'] : []),
    'The roles and their models on this computer:\n' + list,
  ]
}

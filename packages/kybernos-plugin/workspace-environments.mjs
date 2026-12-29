// Workspace environments: how a cloud computer works on this workspace. A recipe, not a machine: which of the person's cloud computers, which GitHub
// repositories and from which branch, which parts of the workspace's context go along, plain variables, a setup script.
//
//  - Kept PRIVATELY here: <DSH home>/kybernos/workspace-environments.json (0600), keyed by workspace id. Nothing is sent when an environment is saved.
//  - A cloud task of a chat takes the environment of that chat (kybernos-cloud, computer-turn.mjs): `briefOf` is the text that goes with the mission.
//    The instructions and the notes are read from their own stores at that moment, never copied into an environment.
//  - What belongs to the computer (asleep or awake, network) is not kept here: it is the computer's, shared by all that runs on it, and the server's.
//  - A variable is plain text the agent reads. One that looks like a secret is refused: secrets live in the Vault.
//
// Everything is synchronous and guarded: a missing or broken file is « no environment », never an error in a turn. A broken file is never written over.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createWorkspaceHosts, workspaceOfSession } from './workspace-path.mjs'

export const MAX_ENVIRONMENTS = 10
export const MAX_REPOS = 5
export const MAX_VARIABLES = 30
export const MAX_NAME = 60
export const MAX_VALUE = 500
export const MAX_SCRIPT = 4000
const MAX_CONTEXT = 8000

const ENV_ID = /^env_[a-z0-9]{12}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const SECRET_NAME = /(key|secret|token|passw|passphrase|credential|private)/i
const SECRET_VALUE = /(-----BEGIN [A-Z ]*PRIVATE KEY|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bsk[-_][A-Za-z0-9_-]{16,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|:\/\/[^\s/:@]+:[^\s/@]+@)/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
/** One line of plain text: control characters become spaces. */
const line = (v, max) => (typeof v === 'string' ? Array.from(v).map((c) => { const n = c.codePointAt(0); return n < 32 || n === 127 || n === 0x2028 || n === 0x2029 ? ' ' : c }).join('').replace(/ +/g, ' ').trim().slice(0, max) : '')

/** `owner/name` from what a person pastes (a GitHub address, with or without `.git`), or null. */
export function cleanRepo (raw) {
  if (typeof raw !== 'string') return null
  const m = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(raw.trim())
  return m === null || m[2] === '.' || m[2] === '..' ? null : m[1] + '/' + m[2]
}

/** A branch name git takes and a shell cannot read anything into. Empty: the repository's default branch. Null when refused. */
export function cleanBranch (raw) {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') return null
  const b = raw.trim()
  if (b === '') return ''
  return b.length > 200 || !/^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(b) || /\.\.|\/\/|\/\.|\.lock(\/|$)|[/.]$/.test(b) ? null : b
}

/** `{ ok, environment }` or `{ ok: false, error, at? }` from what the page sends. */
export function cleanEnvironment (raw) {
  const no = (error, at) => (at === undefined ? { ok: false, error } : { ok: false, error, at })
  if (!isObject(raw)) return no('bad-environment')
  const name = line(raw.name, MAX_NAME)
  if (name === '') return no('name-required')
  if (!isObject(raw.computer) || typeof raw.computer.id !== 'string' || !UUID.test(raw.computer.id)) return no('computer-required')
  const repos = []
  if (raw.repos !== undefined && !Array.isArray(raw.repos)) return no('bad-repo')
  for (const r of raw.repos || []) {
    const repo = isObject(r) ? cleanRepo(r.repo) : null
    if (repo === null) return no('bad-repo')
    const branch = cleanBranch(r.branch)
    if (branch === null) return no('bad-branch', repo)
    if (repos.some((x) => x.repo.toLowerCase() === repo.toLowerCase())) return no('repo-twice', repo)
    repos.push({ repo, branch })
  }
  if (repos.length > MAX_REPOS) return no('too-many-repos')
  const variables = []
  if (raw.variables !== undefined && !Array.isArray(raw.variables)) return no('bad-variable')
  for (const v of raw.variables || []) {
    if (!isObject(v) || typeof v.name !== 'string' || !VARIABLE.test(v.name)) return no('bad-variable')
    if (typeof v.value !== 'string' || v.value.length > MAX_VALUE || /[\u0000-\u001f\u007f]/.test(v.value)) return no('bad-value', v.name)
    if (SECRET_NAME.test(v.name) || SECRET_VALUE.test(v.value)) return no('looks-secret', v.name)
    if (variables.some((x) => x.name === v.name)) return no('variable-twice', v.name)
    variables.push({ name: v.name, value: v.value })
  }
  if (variables.length > MAX_VARIABLES) return no('too-many-variables')
  const script = raw.script === undefined || raw.script === null ? '' : typeof raw.script === 'string' ? raw.script.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim() : null
  if (script === null || script.length > MAX_SCRIPT) return no('bad-script')
  if (SECRET_VALUE.test(script)) return no('script-secret')
  const context = isObject(raw.context) ? raw.context : {}
  return {
    ok: true,
    environment: {
      name, computer: { id: raw.computer.id.toLowerCase(), name: line(raw.computer.name, 60) }, repos,
      context: { instructions: context.instructions !== false, memory: context.memory !== false }, variables, script,
    },
  }
}

const quote = (v) => "'" + v.replace(/'/g, "'\\''") + "'"
/** A fence longer than any run of backticks inside, so the text cannot close it. */
const fenced = (text, lang) => { const f = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map((x) => x.length + 1))); return f + lang + '\n' + text + '\n' + f }

/**
 * What goes with a mission. `text` is the whole block; `own` is only what the person wrote in it, for the rules that keep private work on this computer.
 * `context` is `{ instructions, notes: [] }`, already read from their stores.
 */
export function renderBrief (title, env, context = {}) {
  const out = ['## The environment of this work: "' + line(env.name, MAX_NAME).replace(/"/g, "'") + '" (workspace "' + line(title, 80).replace(/"/g, "'") + '")', 'The person set this up for the tasks of this workspace. Follow it before the mission above.']
  const own = []
  if (env.repos.length > 0) {
    out.push('', '### Code', 'Work in a new folder made for this task, never in the folder of another task. Get the code there first:',
      fenced(env.repos.map((r) => 'git clone ' + (r.branch === '' ? '' : '--branch ' + quote(r.branch) + ' ') + quote('https://github.com/' + r.repo + '.git')).join('\n'), 'sh'),
      'Then make a new branch in each repository you change, named kaby/ and a few words of the mission. Never commit to the branch you started from, never merge, never force a push: a person approves the merge.',
      'When the work is done, commit it and push the new branch. If the push is refused, write the change with git format-patch, hand the patch file back with your answer, and say that this computer may not push.',
      'If a clone is refused, stop and say which repository this computer cannot read. Do not ask for a password or a key in the chat.')
    own.push(...env.repos.map((r) => r.repo + ' ' + r.branch))
  }
  if (env.variables.length > 0) {
    const vars = env.variables.map((v) => 'export ' + v.name + '=' + quote(v.value)).join('\n')
    out.push('', '### Variables', 'Set these in every shell of this task:', fenced(vars, 'sh'))
    own.push(vars)
  }
  if (env.script !== '') {
    out.push('', '### Setup', 'Run this once, after the code and the variables are there. If it fails, say what failed and go on only if the mission does not need it:', fenced(env.script, 'sh'))
    own.push(env.script)
  }
  let room = MAX_CONTEXT
  const take = (text) => { const t = text.slice(0, room); room -= t.length; return t }
  if (typeof context.instructions === 'string' && context.instructions.trim() !== '') {
    const t = take(context.instructions.trim())
    out.push('', '### Instructions of the workspace', fenced(t, ''))
    own.push(t)
  }
  const notes = Array.isArray(context.notes) ? context.notes.filter((n) => typeof n === 'string' && n.trim() !== '') : []
  if (notes.length > 0 && room > 0) {
    const t = take(notes.map((n) => '- ' + line(n, 400)).join('\n'))
    out.push('', '### Notes of the workspace', fenced(t, ''))
    own.push(t)
  }
  return { text: out.join('\n'), own: own.join('\n') }
}

/**
 * deps: `home`, `instructions(workspaceId)` → text, `notes(workspaceId)` → the texts of the notes chats may use, `newId()`, `now()`.
 */
export function createWorkspaceEnvironments ({ home, instructions = () => '', notes = () => [], allowContext = () => true, newId = () => 'env_' + randomUUID().replace(/-/g, '').slice(0, 12), now = () => Date.now() }) {
  const storeFile = join(home, 'kybernos', 'workspace-environments.json')
  const hosts = createWorkspaceHosts({ home })
  let cache = { mtime: -1, size: -1, items: {} }
  const workspaces = () => hosts.table()
  const known = (id) => (typeof id === 'string' && Object.hasOwn(workspaces(), id) ? workspaces()[id] : null)
  /** The store, or null when it is there and cannot be read (then nothing is written over it). */
  const read = () => {
    try {
      const st = statSync(storeFile)
      if (st.mtimeMs === cache.mtime && st.size === cache.size) return cache.items
      const j = JSON.parse(readFileSync(storeFile, 'utf8'))
      if (!isObject(j) || !isObject(j.items)) return null
      cache = { mtime: st.mtimeMs, size: st.size, items: j.items }
      return j.items
    } catch (e) { return e !== null && e !== undefined && e.code === 'ENOENT' ? {} : null }
  }
  const write = (items) => {
    mkdirSync(dirname(storeFile), { recursive: true })
    const tmp = storeFile + '.tmp-' + process.pid
    writeFileSync(tmp, JSON.stringify({ v: 1, items }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, storeFile)
    cache = { mtime: -1, size: -1, items: {} }
  }
  /** What is stored for a workspace, each environment checked again (a file edited by hand never reaches a mission as it is). */
  const entryOf = (items, id) => {
    const raw = items !== null && Object.hasOwn(items, id) && isObject(items[id]) ? items[id] : {}
    const list = []
    for (const e of Array.isArray(raw.list) ? raw.list : []) {
      const c = cleanEnvironment(e)
      if (c.ok === true && typeof e.id === 'string' && ENV_ID.test(e.id) && !list.some((x) => x.id === e.id) && list.length < MAX_ENVIRONMENTS) list.push({ id: e.id, ...c.environment })
    }
    const def = list.some((e) => e.id === raw.default) ? raw.default : list.length > 0 ? list[0].id : null
    return { list, default: def, cloud: raw.cloud === true && def !== null }
  }
  const view = (id) => {
    if (known(id) === null) return { ok: false, error: 'unknown-workspace' }
    const items = read()
    if (items === null) return { ok: false, error: 'store-unreadable' }
    const e = entryOf(items, id)
    return { ok: true, workspaceId: id, environments: e.list, default: e.default, cloud: e.cloud, limits: { environments: MAX_ENVIRONMENTS, repos: MAX_REPOS, variables: MAX_VARIABLES, script: MAX_SCRIPT } }
  }
  /** Reads, lets `fn` change the entry (it returns an error code, or nothing), writes, answers like a read. */
  const change = (id, fn) => {
    if (known(id) === null) return { ok: false, error: 'unknown-workspace' }
    const items = read()
    if (items === null) return { ok: false, error: 'store-unreadable' }
    const entry = entryOf(items, id)
    const refused = fn(entry)
    if (refused !== undefined) return refused
    const next = Object.assign({}, items)
    if (entry.list.length === 0) delete next[id]
    else next[id] = { list: entry.list, default: entry.list.some((e) => e.id === entry.default) ? entry.default : entry.list[0].id, cloud: entry.cloud === true, updatedAt: now() }
    try { write(next) } catch (e) { return { ok: false, error: 'store-write-failed' } }
    return view(id)
  }

  return {
    get: view,
    /** Adds an environment, or replaces the one with this `id`. */
    save ({ workspaceId, environment }) {
      const c = cleanEnvironment(environment)
      if (c.ok !== true) return c
      let saved = null
      const r = change(workspaceId, (entry) => {
        const id = environment.id === undefined || environment.id === null ? null : environment.id
        const at = id === null ? -1 : entry.list.findIndex((e) => e.id === id)
        if (id !== null && at < 0) return { ok: false, error: 'unknown-environment' }
        if (entry.list.some((e, i) => i !== at && e.name.toLowerCase() === c.environment.name.toLowerCase())) return { ok: false, error: 'name-taken' }
        if (at < 0 && entry.list.length >= MAX_ENVIRONMENTS) return { ok: false, error: 'too-many-environments' }
        saved = { id: at < 0 ? newId() : id, ...c.environment }
        if (at < 0) entry.list.push(saved)
        else entry.list[at] = saved
      })
      return r.ok === true ? { ...r, saved: saved.id } : r
    },
    remove ({ workspaceId, id }) {
      return change(workspaceId, (entry) => {
        if (!entry.list.some((e) => e.id === id)) return { ok: false, error: 'unknown-environment' }
        entry.list = entry.list.filter((e) => e.id !== id)
        // Work never moves to another environment by itself: without the one it ran in, it is back on this computer.
        if (entry.default === id) entry.cloud = false
      })
    },
    /** Which environment comes first, and whether the chats of the workspace that chose nothing work there (`cloud`) or on this computer. */
    choose ({ workspaceId, id, cloud }) {
      return change(workspaceId, (entry) => {
        if (id !== undefined) {
          if (!entry.list.some((e) => e.id === id)) return { ok: false, error: 'unknown-environment' }
          entry.default = id
        }
        if (cloud !== undefined) {
          if (typeof cloud !== 'boolean') return { ok: false, error: 'bad-choice' }
          if (cloud && entry.list.length === 0) return { ok: false, error: 'unknown-environment' }
          entry.cloud = cloud
        }
      })
    },
    /** The environments of a chat's workspace, for the composer and for a cloud task: null when it has none. Synchronous, never throws. */
    forSession (sessionId) {
      try {
        const table = workspaces()
        const id = workspaceOfSession(table, sessionId)
        if (id === null || table[id].error) return null
        const r = view(id)
        return r.ok !== true || r.environments.length === 0 ? null : { workspaceId: id, title: String(table[id].title || ''), environments: r.environments, default: r.default, cloud: r.cloud }
      } catch (e) { return null }
    },
    /** `{ workspaceId, id, name, text, own }` for one environment of a chat's workspace, or null. */
    briefOf (sessionId, environmentId) {
      const all = this.forSession(sessionId)
      const env = all === null ? undefined : all.environments.find((e) => e.id === environmentId)
      if (env === undefined) return null
      const safe = (fn, none) => { try { return fn() } catch (e) { return none } }
      const allowed = safe(() => allowContext(sessionId) === true, false)
      return {
        workspaceId: all.workspaceId, id: env.id, name: env.name,
        ...renderBrief(all.title, env, {
          instructions: allowed && env.context.instructions ? safe(() => instructions(all.workspaceId), '') : '',
          notes: allowed && env.context.memory ? safe(() => notes(all.workspaceId), []) : [],
        }),
      }
    },
  }
}

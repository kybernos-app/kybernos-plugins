// What the Skills app (kybernos-db/screens/skills.html) needs beyond the catalogue: the text of a skill saved in the app, a version kept at each change, how often each skill serves, where it came from.
//
// A skill stays its SKILL.md: nothing here is read by the agents and nothing is moved. This file only keeps, beside it (<DSH home>/kybernos/skills-desk.json, and skills-versions/<name>/<n>.md):
//   uses      one per chat that loads the skill, by day, for KEEP_DAYS (learned-tools.mjs, watchCall)
//   versions  the text each time it is seen changed, whoever changed it: saved here, improved by Kaby (learned.mjs), or edited in another program. Only skills in a folder Kybernos may write
//   title     the name a person gave it on the page (the file has only its lowercase name)
//   from      the repository a skill was installed from, with what its audits and its installs were that day
// Numbers never come back: a version that is too old leaves the list, the others keep theirs.

import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { kyDir, lintText, readLedger, versionsDir as learnedDir } from './learned.mjs'
import { checkSkillText } from './skill-rules.mjs'
import { findSecret, frontmatterOfText } from './team-skills.mjs'

const DAY = 86400000
export const DESK_LIMITS = Object.freeze({ textMax: 128 * 1024, descriptionMax: 1024, whenMax: 1024, versions: 30, keepDays: 90, chats: 50 })
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const shaOf = (text) => createHash('sha256').update(text).digest('hex')
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)
const clip = (v, n) => String(typeof v === 'string' ? v : '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

export const deskPath = (dsh) => join(kyDir(dsh), 'skills-desk.json')
export const deskVersions = (dsh, name) => join(kyDir(dsh), 'skills-versions', name)

/** The file, whatever it holds: `{ skills: { name: { uses, last, chats, from, versions } }, asks: [], changes: [] }` (what agents ask: installs, changes). */
export function readDesk (dsh) {
  let raw = null
  try { raw = JSON.parse(readFileSync(deskPath(dsh), 'utf8')) } catch (e) { raw = null }
  const skills = {}
  for (const [name, s] of Object.entries(plain(raw) && plain(raw.skills) ? raw.skills : {})) {
    if (!NAME_RE.test(name) || !plain(s)) continue
    skills[name] = {
      uses: Object.fromEntries(Object.entries(plain(s.uses) ? s.uses : {}).filter(([d, n]) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isInteger(n) && n > 0)),
      last: typeof s.last === 'string' ? s.last : null,
      ...(typeof s.title === 'string' && s.title !== '' ? { title: s.title } : {}),
      chats: Array.isArray(s.chats) ? s.chats.filter((c) => typeof c === 'string').slice(-DESK_LIMITS.chats) : [],
      from: plain(s.from) && typeof s.from.source === 'string' ? { source: s.from.source, at: String(s.from.at ?? ''), ...(typeof s.from.audit === 'string' ? { audit: s.from.audit } : {}), ...(Number.isFinite(s.from.installs) ? { installs: s.from.installs } : {}) } : null,
      versions: Array.isArray(s.versions) ? s.versions.filter((v) => plain(v) && Number.isInteger(v.n) && typeof v.sha === 'string') : [],
      seen: plain(s.seen) ? s.seen : null
    }
  }
  // « not used for 60 days » is only said of days that were counted: they start here
  const started = plain(raw) && Number.isFinite(raw.started) ? raw.started : null
  return { version: 1, started, skills, asks: plain(raw) && Array.isArray(raw.asks) ? raw.asks.filter(plain) : [], changes: plain(raw) && Array.isArray(raw.changes) ? raw.changes.filter((c) => plain(c) && typeof c.id === 'string' && Array.isArray(c.edits)) : [] }
}
export function writeDesk (dsh, state) {
  const to = deskPath(dsh)
  mkdirSync(kyDir(dsh), { recursive: true })
  writeFileSync(to + '.tmp', JSON.stringify(state) + '\n', { encoding: 'utf8', mode: 0o600 })
  renameSync(to + '.tmp', to)
}
const blank = () => ({ uses: {}, last: null, chats: [], from: null, versions: [], seen: null })
/** Reads, changes and writes in one go: nothing here waits, so two calls never cross. `fn` answers what the caller gets; a state left as it was is not written. */
export function withDesk (dsh, fn) {
  const state = readDesk(dsh)
  const before = JSON.stringify(state)
  state.started ??= Date.now()
  const out = fn(state, (name) => (state.skills[name] ??= blank()))
  if (JSON.stringify(state) !== before) writeDesk(dsh, state)
  return out
}

// ── how often a skill serves ─────────────────────────────────────────────────────────────────────────────────
/** A chat loaded this skill: one use per chat. */
export function countUse (dsh, name, sessionId, now = Date.now()) {
  if (!NAME_RE.test(String(name)) || typeof sessionId !== 'string' || sessionId === '') return false
  return withDesk(dsh, (state, of) => {
    const s = of(name)
    s.last = new Date(now).toISOString()
    if (s.chats.includes(sessionId)) return false
    s.chats = s.chats.concat([sessionId]).slice(-DESK_LIMITS.chats)
    const oldest = dayOf(now - DESK_LIMITS.keepDays * DAY)
    s.uses = Object.fromEntries(Object.entries(s.uses).filter(([d]) => d >= oldest))
    s.uses[dayOf(now)] = (s.uses[dayOf(now)] ?? 0) + 1
    return true
  })
}
/** The uses of the last 30 days and the last one. A learned skill counted before this file existed keeps what its ledger says. */
export function usesOf (desk, ledger, name, now = Date.now()) {
  const s = desk.skills[name] ?? blank()
  const l = ledger.learned[name]
  const since = dayOf(now - 30 * DAY)
  const mine = Object.entries(s.uses).filter(([d]) => d > since).reduce((n, [, c]) => n + c, 0)
  const theirs = l === undefined ? 0 : (Array.isArray(l.useLog) ? l.useLog : []).filter((t) => now - Date.parse(t) <= 30 * DAY).length
  const last = [s.last, l?.lastUsed].filter((t) => typeof t === 'string').sort().at(-1) ?? null
  return { uses: Math.max(mine, theirs), last }
}

// ── versions ─────────────────────────────────────────────────────────────────────────────────────────────────
const versionFile = (dsh, name, n) => join(deskVersions(dsh, name), String(n) + '.md')
function keepVersion (dsh, name, s, text, { by, why, at }) {
  const n = (s.versions.at(-1)?.n ?? 0) + 1
  mkdirSync(deskVersions(dsh, name), { recursive: true })
  writeFileSync(versionFile(dsh, name, n), text, { encoding: 'utf8', mode: 0o600 })
  s.versions.push({ n, sha: shaOf(text), at: new Date(at).toISOString(), by, why })
  while (s.versions.length > DESK_LIMITS.versions) { const old = s.versions.shift(); try { rmSync(versionFile(dsh, name, old.n)) } catch (e) { /* already gone */ } }
  return n
}
/** The versions learned.mjs kept before this file knew the skill, oldest first. */
function adoptLearned (dsh, name, s, ledger) {
  const l = ledger.learned[name]
  if (l === undefined || s.versions.length > 0) return
  let files = []
  try { files = readdirSync(join(learnedDir(dsh), name)).filter((f) => /^\d+\.md$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)) } catch (e) { return }
  for (const f of files) {
    try {
      const path = join(learnedDir(dsh), name, f)
      const text = readFileSync(path, 'utf8')
      if (s.versions.at(-1)?.sha !== shaOf(text)) keepVersion(dsh, name, s, text, { by: 'kaby', why: s.versions.length === 0 ? 'learned' : 'improved', at: statSync(path).mtimeMs })
    } catch (e) { /* one that cannot be read is not a version */ }
  }
}
/**
 * The text of a skill as it is now: a version is added when it is not the last one kept. `by`/`why` say who changed it; without them it is told from the ledger of the learned skills (« Kaby »),
 * else it was changed outside of this page. Answers the number of the current version.
 */
export function observe (dsh, name, text, { by, why, now = Date.now(), at } = {}, state, ledger = readLedger(dsh)) {
  const see = (_, of) => {
    const s = of(name)
    adoptLearned(dsh, name, s, ledger)
    const sha = shaOf(text)
    if (s.versions.at(-1)?.sha === sha) return s.versions.at(-1).n
    const kaby = ledger.learned[name]?.sha === sha
    const first = s.versions.length === 0
    return keepVersion(dsh, name, s, text, { by: by ?? (kaby ? 'kaby' : 'you'), why: why ?? (kaby ? (first ? 'learned' : 'improved') : first ? (s.from === null ? 'first' : 'installed') : 'outside'), at: at ?? now })
  }
  return state === undefined ? withDesk(dsh, see) : see(state, (n) => (state.skills[n] ??= blank()))
}
/** Every writable skill looked at once: only a file whose date or size moved since last time is read. */
export function observeAll (dsh, entries, now = Date.now()) {
  const ledger = readLedger(dsh)
  return withDesk(dsh, (state, of) => {
    for (const e of entries) {
      if (e.writable !== true || !NAME_RE.test(e.name) || e.collision === true) continue
      try {
        const st = statSync(e.file)
        const s = of(e.name)
        if (st.size > DESK_LIMITS.textMax || (s.seen?.at === st.mtimeMs && s.seen.size === st.size)) continue
        observe(dsh, e.name, readFileSync(e.file, 'utf8'), { now, at: st.mtimeMs }, state, ledger)
        s.seen = { at: st.mtimeMs, size: st.size }
      } catch (err) { /* a skill that cannot be read is listed without versions */ }
    }
    return state
  })
}
export const versionText = (dsh, name, n) => { try { return NAME_RE.test(name) && Number.isInteger(n) ? readFileSync(versionFile(dsh, name, n), 'utf8') : null } catch (e) { return null } }
/** A skill removed from the disk: its versions go with it, its uses too. A skill of the same name made later starts afresh. */
export function forget (dsh, name) {
  if (!NAME_RE.test(name)) return
  withDesk(dsh, (state) => { delete state.skills[name]; state.changes = state.changes.filter((c) => c.name !== name) })
  try { rmSync(deskVersions(dsh, name), { recursive: true, force: true }) } catch (e) { /* nothing was kept */ }
}

// ── the text ─────────────────────────────────────────────────────────────────────────────────────────────────
const quoted = (v) => JSON.stringify(String(v).replace(/\r?\n/g, ' ').trim())
/** `{ head, body }`: the lines of the frontmatter, without its two fences, and what follows. */
export function splitText (text) {
  const lines = String(text).split(/\r?\n/)
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1
  return end < 0 ? { head: [], body: lines.join('\n').trim() } : { head: lines.slice(1, end), body: lines.slice(end + 1).join('\n').trim() }
}
/**
 * The frontmatter as the agents read it: `frontmatterOfText` (the shared contract with the server, one line per key), and the values a file writes on several lines, a `>` or `|` block or a sentence
 * carried on under its key. Read as one line, such a description is « > », and saving the page would write that over it.
 */
export function readHead (text) {
  const out = frontmatterOfText(text)
  const { head } = splitText(text)
  for (let i = 0; i < head.length; i += 1) {
    const key = /^([A-Za-z][A-Za-z0-9_-]*):/.exec(head[i])?.[1]
    if (key === undefined || out[key] === undefined) continue
    const lines = []
    while (i + 1 < head.length && (/^\s+\S/.test(head[i + 1]) || head[i + 1].trim() === '')) lines.push(head[i += 1].trim())
    const kept = lines.join('\n').trim()
    const block = /^[>|][+-]?\d?[+-]?$/.test(out[key])
    if (kept === '' || (out[key] === '' && !block)) continue
    if (block && out[key][0] === '|') out[key] = kept
    else out[key] = ((block ? '' : out[key] + '\n') + kept).replace(/\n+/g, (m) => (m.length === 1 ? ' ' : m.slice(1))).trim()
  }
  return out
}
/** One key of the frontmatter written again, its continued lines included; the other keys keep their place and their form. An empty value takes the key out. */
function setKey (head, key, value) {
  const out = []
  let at = -1
  for (let i = 0; i < head.length; i += 1) {
    if (new RegExp('^' + key + ':').test(head[i])) {
      at = out.length
      while (i + 1 < head.length && (/^\s+\S/.test(head[i + 1]) || head[i + 1].trim() === '')) i += 1
    } else out.push(head[i])
  }
  if (value !== '') out.splice(at < 0 ? Math.max(1, out.findIndex((l) => /^description:/.test(l)) + 1) : at, 0, key + ': ' + quoted(value))
  return out
}
/** The new text of a skill: the same frontmatter with this description, this « when » and this body. */
export function composeText (text, { name, description, whenToUse, body }) {
  const { head } = splitText(text)
  let next = head.some((l) => /^name:/.test(l)) ? head : ['name: ' + name, ...head]
  next = setKey(next, 'description', description)
  if (whenToUse !== undefined) next = setKey(next, 'whenToUse', whenToUse)
  return ['---', ...next, '---', '', String(body).replace(/\r\n?/g, '\n').trim(), ''].join('\n')
}
/** What is said of a text before it is saved: `{ blocking: code|null, hits, check }`. A key or a password never enters a skill; data of a client does not either where the work is sensitive. */
export function reviewText (text, { sensitive = false } = {}) {
  const secret = findSecret([{ path: 'SKILL.md', content: text }])
  const hits = lintText(splitText(text).body, []).map((x) => x.kind)
  const check = checkSkillText(text)
  // a short text of the person's own is a choice, not a fault: « too short » is only said of what comes from elsewhere
  const findings = check.findings.filter((f) => f.rule !== 'empty_body')
  return { blocking: secret !== null ? 'secret_found' : hits.length > 0 && sensitive ? 'client_data' : null, line: secret?.line, hits: hits.length, findings }
}
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink() } catch (e) { return true } }
/**
 * Saves the text of a listed skill. `entry` comes from the catalogue, never from the page. `rev` is the text the person started from: a file changed since is not written over.
 * `{ ok, ver }`, or a code.
 */
export function saveText (dsh, entry, { description, whenToUse, body, rev, by = 'you', why = 'edited', sensitive = false, now = Date.now() }) {
  if (entry.writable !== true) return { ok: false, error: 'not_writable' }
  if (typeof entry.folder !== 'string' || entry.folder === '') return { ok: false, error: 'not_a_folder' }
  if (isLink(entry.folder) || isLink(entry.file)) return { ok: false, error: 'is_link' }
  const desc = clip(description, DESK_LIMITS.descriptionMax + 1)
  if (desc === '') return { ok: false, error: 'description_required' }
  if (desc.length > DESK_LIMITS.descriptionMax) return { ok: false, error: 'description_too_long', max: DESK_LIMITS.descriptionMax }
  if (typeof body !== 'string' || body.trim() === '') return { ok: false, error: 'body_required' }
  let was = ''
  try { was = readFileSync(entry.file, 'utf8') } catch (e) { return { ok: false, error: 'not_found' } }
  if (rev !== shaOf(was)) return { ok: false, error: 'changed_since' }
  const text = composeText(was, { name: entry.name, description: desc, whenToUse: whenToUse === undefined ? undefined : clip(whenToUse, DESK_LIMITS.whenMax), body })
  if (Buffer.byteLength(text) > DESK_LIMITS.textMax) return { ok: false, error: 'body_too_large' }
  if (frontmatterOfText(text).name !== entry.name || frontmatterOfText(text).description !== desc) return { ok: false, error: 'frontmatter_unreadable' }
  const r = reviewText(text, { sensitive })
  if (r.blocking !== null) return { ok: false, error: r.blocking, line: r.line, hits: r.hits }
  return writeText(dsh, entry, was, text, { by, why, now })
}
/** The text before is kept as a version first, so nothing written here is lost. */
export function writeText (dsh, entry, was, text, { by, why, now = Date.now() }) {
  if (was === text) return { ok: true, ver: observe(dsh, entry.name, text, { now }), same: true }
  observe(dsh, entry.name, was, { now: now - 1 })
  const tmp = entry.file + '.kb-' + process.pid + '.tmp'
  try { writeFileSync(tmp, text, { encoding: 'utf8', flag: 'wx' }); renameSync(tmp, entry.file) } catch (e) { try { rmSync(tmp, { force: true }) } catch (e2) { /* never made */ } return { ok: false, error: 'write_failed' } }
  return { ok: true, ver: observe(dsh, entry.name, text, { by, why, now }) }
}
/** Goes back to a version: its text is written again, as a new version. */
export function backTo (dsh, entry, n, now = Date.now()) {
  if (entry.writable !== true) return { ok: false, error: 'not_writable' }
  if (isLink(entry.folder) || isLink(entry.file)) return { ok: false, error: 'is_link' }
  const text = versionText(dsh, entry.name, n)
  if (text === null) return { ok: false, error: 'not_found' }
  let was = ''
  try { was = readFileSync(entry.file, 'utf8') } catch (e) { return { ok: false, error: 'not_found' } }
  return writeText(dsh, entry, was, text, { by: 'you', why: 'back:' + n, now })
}
/** The skill as its page shows it. */
export function skillPage (dsh, entry, now = Date.now()) {
  let text = ''
  try { text = readFileSync(entry.file, 'utf8') } catch (e) { return { ok: false, error: 'not_found' } }
  const fm = readHead(text)
  if (entry.writable === true) observe(dsh, entry.name, text, { now })
  const s = readDesk(dsh).skills[entry.name] ?? blank()
  const list = entry.writable === true ? s.versions : []
  return {
    ok: true, name: entry.name, rev: shaOf(text), text, description: fm.description ?? entry.description, whenToUse: fm.whenToUse ?? '', body: splitText(text).body, from: s.from,
    editable: entry.writable === true && typeof entry.folder === 'string' && entry.folder !== '' && !isLink(entry.folder) && !isLink(entry.file),
    versions: list.map((v, i) => ({ ...v, sha: undefined, ...diffOf(i === 0 ? null : versionText(dsh, entry.name, list[i - 1].n), versionText(dsh, entry.name, v.n)) })).reverse()
  }
}
/** The lines a version added and took away, at most eight of each. */
export function diffOf (from, to) {
  if (from === null || to === null) return { plus: [], minus: [] }
  const [a, b] = [from, to].map((t) => splitText(t).body.split('\n').map((l) => l.trim()).filter((l) => l !== ''))
  const only = (x, y) => { const left = new Map(); for (const l of y) left.set(l, (left.get(l) ?? 0) + 1); return x.filter((l) => { const n = left.get(l) ?? 0; if (n > 0) left.set(l, n - 1); return n === 0 }) }
  const [plus, minus] = [only(b, a), only(a, b)]
  return { plus: plus.slice(0, 8), minus: minus.slice(0, 8), more: Math.max(0, plus.length - 8) + Math.max(0, minus.length - 8) }
}
/** Where a skill came from, noted when it is installed; what is known of it later is added (`facts`: audit, installs). */
export const noteSource = (dsh, name, source, now = Date.now(), facts = {}) => withDesk(dsh, (state, of) => { const s = of(name); s.from = { ...(s.from?.source === source ? s.from : { source, at: new Date(now).toISOString() }), ...facts } })
/** Since when a skill has not been used, in ms: its last use, else the day it came; never before the count began. */
export const idleSince = (desk, name, last) => Math.max(desk.started ?? Infinity, Date.parse(last ?? desk.skills[name]?.from?.at ?? desk.skills[name]?.versions?.[0]?.at ?? '') || 0)

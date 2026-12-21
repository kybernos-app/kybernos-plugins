// ═════════════════════════════════════════════════════════════════════════════
// lessons-store — the lessons of each kyber, as files.
//
// A lesson is one JSON line in `<kybers>/<kyber>/memory/lessons.jsonl`:
//   { ts, text (≤ 500 chars), tags (≤ 5), uses, lastUsed [, from] [, title (≤ 60)] [, summary (≤ 140)] }
// Every rewrite keeps the fields it does not know (the CLI rewrites whole objects too).
// The file is written by `<DSH home>/kybers/memory.cjs` (the agent runs it through bash
// after a contradicted expectation) AND, from now on, by this module. Both must
// agree, so the rules below are the CLI's rules, not new ones:
//   · text over 500 chars is cut and ends with "…" (never rejected);
//   · tags are lower-cased, at most 5;
//   · at most 50 lessons per kyber: over the cap the LEAST USEFUL one leaves (fewest
//     `uses`, then oldest) — never the lesson just written — and it is ARCHIVED to
//     `lessons.archive.jsonl`, never destroyed.
// Differences, on purpose: an identical lesson is not stored twice, and every rewrite
// is atomic (temp file + rename), so a crash cannot leave half a file.
//
// No import from `@deepseek-ai/*` (a plugin linked as `@local/…` cannot resolve them).
// ═════════════════════════════════════════════════════════════════════════════

import { createHash } from 'node:crypto'
import { appendFileSync, closeSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { rank } from './relevance.mjs'
import { figerRegles } from './routing-notes.mjs'

export const LESSON_MAX_CHARS = 500
export const LESSONS_MAX_COUNT = 50
// An agent team that holds this many lessons is « nearly full »: the tidy-up looks at it by itself (index.js, tidyTick) so that the
// cap never has to be dealt with by hand. 40 of 50 leaves room for ten more lessons between two looks.
export const LESSONS_NEAR_COUNT = 40
export const LESSON_TAGS_MAX = 5
// A lesson may carry a short `title` and a one-line `summary` (the prompt block is an index of them, the full text is read on
// demand with lesson_read). Lines written before they existed have neither: readers derive both from the text at read time
// (`lessonHeads`) and never write the guess back.
export const LESSON_TITLE_MAX = 60
export const LESSON_SUMMARY_MAX = 140
const ARCHIVE = 'lessons.archive.jsonl'

/** Kyber ids and session ids end up in paths: only plain names get through. */
const KYBER_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{5,79}$/
const TAG = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,31}$/u

export const isKyberId = (value) => typeof value === 'string' && KYBER_ID.test(value) && value.indexOf('..') < 0

/**
 * The DSH home, resolved the way DSH does (@deepseek-ai/dsh-home-paths): a non-blank
 * $DSH_HOME (trimmed, a leading ~ expanded), else <os home>/.dsh. The switches file and
 * the lessons both go through it, so they can never end up in two different homes.
 */
export const dshHome = (env = process.env, osHome = homedir) => {
  const raw = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (raw === '') return join(osHome(), '.dsh')
  if (raw === '~') return osHome()
  return resolve(raw.startsWith('~/') || raw.startsWith('~\\') ? join(osHome(), raw.slice(2)) : raw)
}

/** Root of the local kybers. Overridable so the tests never touch the real one. */
export const kybersRoot = () => {
  const own = process.env.KYBERNOS_MEMORY_KYBERS
  if (typeof own === 'string' && own.trim() !== '') return own.trim()
  return join(dshHome(), 'kybers')
}

const memoryDir = (kyber) => join(kybersRoot(), kyber, 'memory')
const lessonsFile = (kyber) => join(memoryDir(kyber), 'lessons.jsonl')

const isDir = (path) => { try { return statSync(path).isDirectory() } catch (e) { return false } }

const LOCK_SLEEP = new Int32Array(new SharedArrayBuffer(4))

/** Exclusive lock file around read-modify-write so concurrent processes (DSH + memory.cjs) never lose lessons (l6-robust-02). */
const withLock = (kyber, fn) => {
  const dir = memoryDir(kyber)
  mkdirSync(dir, { recursive: true })
  const lockPath = join(dir, 'lessons.jsonl.lock')
  let fd = null
  const deadline = Date.now() + 5000
  while (fd === null) {
    try {
      fd = openSync(lockPath, 'wx', 0o600)
    } catch (e) {
      if (e && e.code === 'EEXIST') {
        try {
          const st = statSync(lockPath)
          if (Date.now() - st.mtimeMs > 15000) { try { rmSync(lockPath, { force: true }) } catch { /* raced */ } continue }
        } catch { /* disappeared */ continue }
        if (Date.now() >= deadline) break
        Atomics.wait(LOCK_SLEEP, 0, 0, 10)
        continue
      }
      break
    }
  }
  try {
    return fn()
  } finally {
    if (fd !== null) {
      try { closeSync(fd) } catch { /* ignore */ }
      try { rmSync(lockPath, { force: true }) } catch { /* ignore */ }
    }
  }
}

/** Reads lessons.jsonl: strips a leading UTF-8 BOM, parses valid rows, and preserves unparsable or foreign lines verbatim (l6-robust-01). */
const readJsonlParts = (path) => {
  let raw = ''
  try { raw = readFileSync(path, 'utf8') } catch (e) { return { rows: [], keptRaw: [] } }
  if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1)
  const rows = []
  const keptRaw = []
  for (const line of raw.split(/\r?\n/)) {
    if (line.trim() === '') continue
    try {
      const row = JSON.parse(line)
      if (row !== null && typeof row === 'object' && typeof row.text === 'string' && row.text.trim() !== '') rows.push(row)
      else keptRaw.push(line)
    } catch (e) {
      keptRaw.push(line)
    }
  }
  return { rows, keptRaw }
}

const readJsonl = (path) => readJsonlParts(path).rows

/** Atomic rewrite: a crash leaves the old file or the new one, never half of one. Preserves any unparsable/foreign raw lines verbatim. */
const writeJsonlAtomic = (path, rows, keptRaw = []) => {
  const tmp = path + '.tmp-' + String(process.pid) + '-' + String(Date.now()) + '-' + Math.random().toString(16).slice(2, 8)
  const lines = rows.map((row) => JSON.stringify(row)).concat(keptRaw)
  try {
    writeFileSync(tmp, lines.join('\n') + (lines.length > 0 ? '\n' : ''))
    renameSync(tmp, path)
  } catch (e) {
    try { rmSync(tmp, { force: true }) } catch (e2) { /* nothing to clean */ }
    throw e
  }
}

const normalize = (text) => String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** A lesson has no id of its own: this one is stable until its text changes. */
export const lessonId = (kyber, lesson) => kyber + ':' + createHash('sha1').update(String(lesson.ts) + '\n' + String(lesson.text)).digest('hex').slice(0, 12)

export const parseLessonId = (id) => {
  if (typeof id !== 'string') return null
  const cut = id.lastIndexOf(':')
  if (cut < 1) return null
  const kyber = id.slice(0, cut)
  const hash = id.slice(cut + 1)
  return isKyberId(kyber) && /^[0-9a-f]{12}$/.test(hash) ? { kyber, hash } : null
}

const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim()

/** At most `max` characters, cut at a word boundary and ended with an ellipsis when cut. */
export const clipWords = (text, max) => {
  const t = oneLine(text)
  if (t.length <= max) return t
  const room = t.slice(0, Math.max(1, max - 1))
  const cut = room.lastIndexOf(' ')
  const head = (cut >= Math.floor(max / 2) ? room.slice(0, cut) : room).replace(/[\s,;:.([-]+$/, '')
  return head + '\u2026'
}

const firstSentence = (text) => { const m = /^(.+?[.!?])(?:\s|$)/.exec(text); return m === null ? text : m[1] }
/** The first clause: up to a sentence end, a semicolon, a colon, a spaced dash or an opening bracket; a clause under 12 characters is too short to name anything. */
const firstClause = (text) => {
  const m = /^(.+?)(?:[.;!?](?:\s|$)|:\s|\s[-\u2013\u2014]\s|\s\()/.exec(text)
  return m !== null && m[1].trim().length >= 12 ? m[1] : firstSentence(text)
}

/** A title or summary as given: one line, clipped, '' when there is nothing in it. */
export const cleanHead = (value, max) => {
  if (typeof value !== 'string') return ''
  const t = oneLine(value)
  return /[\p{L}\p{N}]/u.test(t) ? clipWords(t, max) : ''
}

/**
 * What the index shows of a lesson: its own title and summary when it has them, else the ones derived from the text (the first
 * clause, the first sentence), cut at a word boundary. `own` says whether the title was written (by a person, a tool or the tidy-up).
 */
export const lessonHeads = (lesson) => {
  const text = oneLine(lesson !== null && typeof lesson === 'object' && typeof lesson.text === 'string' ? lesson.text : '')
  const ownTitle = lesson !== null && typeof lesson === 'object' ? cleanHead(lesson.title, LESSON_TITLE_MAX) : ''
  const ownSummary = lesson !== null && typeof lesson === 'object' ? cleanHead(lesson.summary, LESSON_SUMMARY_MAX) : ''
  return {
    title: ownTitle !== '' ? ownTitle : clipWords(firstClause(text), LESSON_TITLE_MAX),
    summary: ownSummary !== '' ? ownSummary : clipWords(firstSentence(text), LESSON_SUMMARY_MAX),
    own: ownTitle !== '',
    ownSummary: ownSummary !== '',
  }
}

const cleanRow = (row) => ({
  ...row,
  ts: typeof row.ts === 'string' ? row.ts : '',
  text: String(row.text),
  tags: Array.isArray(row.tags) ? row.tags.filter((t) => typeof t === 'string') : [],
  uses: Number.isFinite(row.uses) ? row.uses : 0,
  lastUsed: typeof row.lastUsed === 'string' ? row.lastUsed : null,
})

/** The lessons of one kyber, in file order. A row without text is not a lesson. */
export const readLessons = (kyber) => {
  if (!isKyberId(kyber)) return []
  return readJsonl(lessonsFile(kyber)).filter((row) => typeof row.text === 'string' && row.text.trim() !== '').map(cleanRow)
}

/** Kybers on this machine: any visible folder (some only hold lessons, no kyber.yml). */
export const listKybers = () => {
  try {
    return readdirSync(kybersRoot(), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() === true && isKyberId(entry.name))
      .map((entry) => entry.name)
      .sort()
  } catch (e) {
    return []
  }
}

const present = (kyber, lesson, now) => {
  const when = Date.parse(lesson.ts)
  const heads = lessonHeads(lesson)
  return {
    id: lessonId(kyber, lesson), kyber, text: lesson.text, tags: lesson.tags, uses: lesson.uses, lastUsed: lesson.lastUsed, ts: lesson.ts,
    title: heads.title, summary: heads.summary, titled: heads.own, summarized: heads.ownSummary,
    from: typeof lesson.from === 'string' ? lesson.from : null,
    // What AI Routing makes of a #privacy or #routing lesson, read once from its text (routing-notes.mjs).
    privacyRule: lesson.privacyRule !== null && typeof lesson.privacyRule === 'object' ? lesson.privacyRule : null,
    routingRecipe: lesson.routingRecipe !== null && typeof lesson.routingRecipe === 'object' ? lesson.routingRecipe : null,
    ageMinutes: Number.isFinite(when) ? Math.max(0, Math.round((now - when) / 60000)) : null,
  }
}

const newestFirst = (a, b) => (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0) || (a.id < b.id ? -1 : 1)

export const ADDED_WINDOW_MIN = { '1m': 1, '1h': 60, today: 1440, '7d': 10080 }

/**
 * Lessons of every kyber (or one), filtered and paginated. `used`: only lessons used
 * at least once. `added`: created within a window. `q`: ranked by relevance (partial matches allowed).
 */
export const listLessons = (options = {}) => {
  const now = Date.now()
  const kybers = isKyberId(options.kyber) ? [options.kyber] : listKybers()
  let rows = []
  for (const kyber of kybers) for (const lesson of readLessons(kyber)) rows.push(present(kyber, lesson, now))
  const counts = { all: rows.length, used: rows.filter((r) => r.uses > 0).length }
  if (options.used === true) rows = rows.filter((r) => r.uses > 0)
  // One tag (the Memory page's tag filter: #routing, #privacy…).
  if (typeof options.tag === 'string' && options.tag !== '') { const tag = options.tag.toLowerCase(); rows = rows.filter((r) => r.tags.indexOf(tag) >= 0) }
  const window = ADDED_WINDOW_MIN[options.added]
  if (window !== undefined) rows = rows.filter((r) => r.ageMinutes !== null && r.ageMinutes <= window)
  const q = options.q === undefined ? '' : String(options.q).trim()
  if (q !== '') {
    // Ranked by relevance (relevance.mjs, the same module the memories use): best first, and each row says how many of
    // the query's words it has. Tags and the kyber's name count as text.
    rows = rank(rows.map((r) => ({ content: r.text + ' ' + r.tags.join(' ') + ' ' + r.kyber, createdAt: r.ts, row: r })), q)
      .map((r) => ({ ...r.doc.row, matched: r.matched, of: r.of }))
  } else rows.sort(newestFirst)
  const limit = Number.isFinite(options.limit) ? Math.min(200, Math.max(1, options.limit)) : 25
  const offset = Number.isFinite(options.offset) ? Math.max(0, options.offset) : 0
  return { total: rows.length, limit, offset, items: rows.slice(offset, offset + limit), counts }
}

const cleanTags = (tags) => {
  const list = Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(',') : []
  const out = []
  for (const raw of list) {
    const tag = String(raw).trim().toLowerCase()
    if (tag !== '' && TAG.test(tag) && out.indexOf(tag) < 0) out.push(tag)
    if (out.length === LESSON_TAGS_MAX) break
  }
  return out
}

const capText = (text) => (text.length > LESSON_MAX_CHARS ? text.slice(0, LESSON_MAX_CHARS) + '…' : text)

const archive = (kyber, rows, reason) => {
  if (rows.length === 0) return
  const stamp = new Date().toISOString()
  appendFileSync(join(memoryDir(kyber), ARCHIVE), rows.map((r) => JSON.stringify({ ...r, archivedAt: stamp, archivedBecause: reason })).join('\n') + '\n')
}

/** Copies lessons as they are into the agent team's `lessons.archive.jsonl` (the tidy-up's compaction keeps the original wording there). */
export const archiveLessons = (kyber, rows, reason) => {
  if (!isKyberId(kyber) || !Array.isArray(rows)) return { ok: false, error: 'kyber_inconnu' }
  mkdirSync(memoryDir(kyber), { recursive: true })
  archive(kyber, rows.filter((r) => r !== null && typeof r === 'object'), String(reason))
  return { ok: true }
}

/** Sets or removes (null or '') one head field of a row, as given by a person or a tool: clipped, one line. */
const setHead = (row, key, value, max) => {
  if (value === undefined) return
  const clean = cleanHead(value, max)
  if (clean === '') delete row[key]
  else row[key] = clean
}

/**
 * Does this kyber exist? Its folder must (a typo must not invent a kyber), with one exception: `default`, the team of every chat that has none (the agent's
 * `lesson_write` uses it when it is given no kyber). Nobody creates that folder, so on a fresh install the first lesson found no team and every lesson was refused;
 * it is created here, once, and only for that name.
 */
const kyberExiste = (kyber) => {
  if (!isKyberId(kyber)) return false
  const dir = join(kybersRoot(), kyber)
  if (isDir(dir)) return true
  if (kyber !== 'default') return false
  try { mkdirSync(dir, { recursive: true }) } catch (e) { return false }
  return isDir(dir)
}

/** Adds a lesson. The kyber folder must exist (a typo must not invent a kyber; `default` is made on first use). */
export const addLesson = (kyber, input) => {
  if (!kyberExiste(kyber)) return { ok: false, error: 'kyber_inconnu', kybers: listKybers() }
  const text = input !== null && typeof input === 'object' && typeof input.text === 'string' ? input.text.trim() : ''
  if (text === '') return { ok: false, error: 'texte_vide' }
  return withLock(kyber, () => {
    const { rows: rawRows, keptRaw } = readJsonlParts(lessonsFile(kyber))
    const lessons = rawRows.map((r) => ({ ...r, text: String(r.text), tags: Array.isArray(r.tags) ? r.tags.map(String) : [], uses: Number.isFinite(r.uses) ? r.uses : 0, lastUsed: typeof r.lastUsed === 'string' ? r.lastUsed : null }))
    const key = normalize(text)
    const same = lessons.find((l) => normalize(l.text) === key)
    if (same !== undefined) return { ok: true, duplicate: true, lesson: present(kyber, same, Date.now()), total: lessons.length, evicted: [] }
    const fresh = { ts: new Date().toISOString(), text: capText(text), tags: cleanTags(input.tags), uses: 0, lastUsed: null }
    if (typeof input.from === 'string' && input.from.trim() !== '') fresh.from = input.from.trim().slice(0, 80)
    setHead(fresh, 'title', input.title, LESSON_TITLE_MAX)
    setHead(fresh, 'summary', input.summary, LESSON_SUMMARY_MAX)
    figerRegles(fresh)
    let kept = lessons.concat([fresh])
    let evicted = []
    if (kept.length > LESSONS_MAX_COUNT) {
      const candidates = kept.map((l, i) => ({ l, i })).filter((x) => x.l !== fresh)
        .sort((a, b) => (a.l.uses || 0) - (b.l.uses || 0) || (Date.parse(a.l.ts) || 0) - (Date.parse(b.l.ts) || 0))
      const doomed = new Set(candidates.slice(0, kept.length - LESSONS_MAX_COUNT).map((x) => x.l))
      evicted = kept.filter((l) => doomed.has(l))
      kept = kept.filter((l) => !doomed.has(l))
    }
    mkdirSync(memoryDir(kyber), { recursive: true })
    archive(kyber, evicted, 'cap:' + String(LESSONS_MAX_COUNT))
    writeJsonlAtomic(lessonsFile(kyber), kept, keptRaw)
    return { ok: true, duplicate: false, lesson: present(kyber, fresh, Date.now()), total: kept.length, evicted: evicted.map((l) => l.text.slice(0, 60)) }
  })
}

const locateLocked = (kyber, id) => {
  const { rows: rawRows, keptRaw } = readJsonlParts(lessonsFile(kyber))
  const lessons = rawRows.map((r) => ({ ...r, text: String(r.text), tags: Array.isArray(r.tags) ? r.tags.map(String) : [], uses: Number.isFinite(r.uses) ? r.uses : 0, lastUsed: typeof r.lastUsed === 'string' ? r.lastUsed : null }))
  const index = lessons.findIndex((l) => lessonId(kyber, l) === id)
  return index < 0 ? null : { kyber, lessons, keptRaw, index }
}

/** Edits the text and/or the tags. The id changes with the text — the new one is returned. */
export const updateLesson = (id, patch) => {
  const parsed = parseLessonId(id)
  if (parsed === null) return { ok: false, error: 'lecon_introuvable' }
  return withLock(parsed.kyber, () => {
    const found = locateLocked(parsed.kyber, id)
    if (found === null) return { ok: false, error: 'lecon_introuvable' }
    const changes = patch !== null && typeof patch === 'object' ? patch : {}
    const lesson = found.lessons[found.index]
    if (changes.text !== undefined) {
      const text = typeof changes.text === 'string' ? changes.text.trim() : ''
      if (text === '') return { ok: false, error: 'texte_vide' }
      lesson.text = capText(text)
    }
    if (changes.tags !== undefined) lesson.tags = cleanTags(changes.tags)
    if (changes.title !== undefined) setHead(lesson, 'title', changes.title === null ? '' : changes.title, LESSON_TITLE_MAX)
    if (changes.summary !== undefined) setHead(lesson, 'summary', changes.summary === null ? '' : changes.summary, LESSON_SUMMARY_MAX)
    figerRegles(lesson)
    writeJsonlAtomic(lessonsFile(found.kyber), found.lessons, found.keptRaw)
    return { ok: true, lesson: present(found.kyber, lesson, Date.now()) }
  })
}

/**
 * Reads the #privacy and #routing lessons another writer tagged (the agent's CLI) into their rule, once: a lesson whose rule is already
 * there and matches its text is not touched, so a rule never changes while its note stays the same. Answers how many lessons changed.
 */
export const figerToutesLesRegles = () => {
  let n = 0
  for (const kyber of listKybers()) {
    // A dry run on copies first: most agent teams have nothing to read, and their file is not even locked.
    if (!readLessons(kyber).some((l) => figerRegles(JSON.parse(JSON.stringify(l))))) continue
    withLock(kyber, () => {
      const { rows: rawRows, keptRaw } = readJsonlParts(lessonsFile(kyber))
      let changed = 0
      for (const r of rawRows) if (typeof r.text === 'string' && figerRegles(r)) changed += 1
      if (changed > 0) { writeJsonlAtomic(lessonsFile(kyber), rawRows, keptRaw); n += changed }
    })
  }
  return n
}

/** Removes a lesson — into the archive, like the cap does: deleting is still recoverable by hand. */
export const deleteLesson = (id, reason = 'deleted') => {
  const parsed = parseLessonId(id)
  if (parsed === null) return { ok: false, error: 'lecon_introuvable' }
  return withLock(parsed.kyber, () => {
    const found = locateLocked(parsed.kyber, id)
    if (found === null) return { ok: false, error: 'lecon_introuvable' }
    const [removed] = found.lessons.splice(found.index, 1)
    archive(found.kyber, [removed], reason)
    writeJsonlAtomic(lessonsFile(found.kyber), found.lessons, found.keptRaw)
    return { ok: true, total: found.lessons.length }
  })
}

/** `uses` + 1: the signal the cap uses to keep a lesson. */
export const markUsed = (id) => {
  const parsed = parseLessonId(id)
  if (parsed === null) return { ok: false, error: 'lecon_introuvable' }
  return withLock(parsed.kyber, () => {
    const found = locateLocked(parsed.kyber, id)
    if (found === null) return { ok: false, error: 'lecon_introuvable' }
    const lesson = found.lessons[found.index]
    lesson.uses = (lesson.uses || 0) + 1
    lesson.lastUsed = new Date().toISOString()
    writeJsonlAtomic(lessonsFile(found.kyber), found.lessons, found.keptRaw)
    return { ok: true, uses: lesson.uses }
  })
}

/**
 * Best matches first (relevance.mjs: words found, how rare they are, accents and plurals ignored). Between equal
 * matches a lesson that was already used comes first — the `pinned` slot of the ranking carries "used at least once".
 */
export const searchLessons = (q, options = {}) => {
  if (String(q === undefined || q === null ? '' : q).trim() === '') return []
  const now = Date.now()
  const kybers = isKyberId(options.kyber) ? [options.kyber] : listKybers()
  const docs = []
  for (const kyber of kybers) {
    for (const lesson of readLessons(kyber)) docs.push({ content: lesson.text + ' ' + lesson.tags.join(' ') + (typeof lesson.title === 'string' ? ' ' + lesson.title : ''), createdAt: lesson.ts, pinned: lesson.uses > 0, row: present(kyber, lesson, now) })
  }
  const hits = rank(docs, q).map((r) => ({ ...r.doc.row, found: r.matched }))
  return hits.slice(0, Number.isFinite(options.limit) ? options.limit : 10)
}

/** The registry keeps every team a chat ever ran: the prompt reads only the most recent ones, so the budget is never cut in slivers. */
export const ACTIVE_KYBERS_MAX = 4

/** The names a session's registry file goes by: DSH's `session-<uuid>`, the id as given, and the older bare uuid. */
const activeFileNames = (sessionId) => {
  if (typeof sessionId !== 'string') return []
  const bare = sessionId.replace(/^session-/, '')
  return [...new Set([sessionId, 'session-' + bare, bare])].filter((name) => SESSION_ID.test(name))
}

/**
 * The kybers a session runs, in the order they were activated: `<kybers>/.active/<sessionId>` holds `{ kybers: [{ id, scope, since }] }`
 * (what the agent writes) and/or the older `{ kyber, ts }`. Both count; a kyber whose folder is gone is dropped.
 * Also returns the free-text `scope` (the mission of the run) already present in the same read, so callers need no extra I/O.
 */
export const activeKyberEntries = (sessionId) => {
  for (const name of activeFileNames(sessionId)) {
    let row = null
    try { row = JSON.parse(readFileSync(join(kybersRoot(), '.active', name), 'utf8')) } catch (e) { continue }
    if (row === null || typeof row !== 'object') continue
    const found = []
    const seen = new Set()
    for (const entry of Array.isArray(row.kybers) ? row.kybers : []) {
      if (entry === null || typeof entry !== 'object') continue
      const id = entry.id
      if (!isKyberId(id) || seen.has(id) || !isDir(join(kybersRoot(), id))) continue
      seen.add(id)
      found.push({ id, scope: typeof entry.scope === 'string' ? entry.scope.trim() : '' })
    }
    if (typeof row.kyber === 'string' && isKyberId(row.kyber) && !seen.has(row.kyber) && isDir(join(kybersRoot(), row.kyber))) {
      seen.add(row.kyber)
      found.push({ id: row.kyber, scope: '' })
    }
    if (found.length > 0) return found.slice(-ACTIVE_KYBERS_MAX)
  }
  return []
}

export const activeKybers = (sessionId) => activeKyberEntries(sessionId).map((entry) => entry.id)

/**
 * Puts lessons back EXACTLY as they were (ts, tags, uses, lastUsed, from): the Undo of a tidy-up. Never evicts: when the kyber
 * could not hold them (the cap), nothing is written and the caller says so. A lesson whose text is already there is skipped.
 */
export const restoreLessons = (kyber, rows) => {
  if (!kyberExiste(kyber)) return { ok: false, error: 'kyber_inconnu' }
  const lessons = readLessons(kyber)
  const have = new Set(lessons.map((l) => normalize(l.text)))
  const add = (Array.isArray(rows) ? rows : []).filter((r) => r !== null && typeof r === 'object' && typeof r.text === 'string' && r.text.trim() !== '' && !have.has(normalize(r.text))).map(cleanRow)
  if (add.length === 0) return { ok: true, restored: 0 }
  if (lessons.length + add.length > LESSONS_MAX_COUNT) return { ok: false, error: 'kyber_plein', room: Math.max(0, LESSONS_MAX_COUNT - lessons.length), needed: add.length }
  mkdirSync(memoryDir(kyber), { recursive: true })
  writeJsonlAtomic(lessonsFile(kyber), [...lessons, ...add])
  return { ok: true, restored: add.length }
}

/**
 * Sets fields of one lesson as they are (no 500-char cut, no tag filter beyond type): the tidy-up's merge and its Undo, where
 * the values come from the user's own lessons. The id changes with the text; the new one is returned.
 */
export const retouchLesson = (id, fields) => {
  const parsed = parseLessonId(id)
  if (parsed === null) return { ok: false, error: 'lecon_introuvable' }
  return withLock(parsed.kyber, () => {
    const found = locateLocked(parsed.kyber, id)
    if (found === null) return { ok: false, error: 'lecon_introuvable' }
    const lesson = found.lessons[found.index]
    const f = fields !== null && typeof fields === 'object' ? fields : {}
    if (typeof f.text === 'string' && f.text.trim() !== '') lesson.text = f.text
    if (Array.isArray(f.tags)) lesson.tags = f.tags.filter((t) => typeof t === 'string').slice(0, LESSON_TAGS_MAX)
    if (Number.isFinite(f.uses)) lesson.uses = Math.max(0, f.uses)
    if (f.lastUsed === null || typeof f.lastUsed === 'string') lesson.lastUsed = f.lastUsed
    // the head fields: a string sets, null removes (the Undo of a tidy-up that wrote a title puts back "no title")
    for (const key of ['title', 'summary']) {
      if (!(key in f)) continue
      if (typeof f[key] === 'string' && f[key].trim() !== '') lesson[key] = f[key]
      else if (f[key] === null) delete lesson[key]
    }
    figerRegles(lesson)
    writeJsonlAtomic(lessonsFile(found.kyber), found.lessons, found.keptRaw)
    return { ok: true, id: lessonId(found.kyber, lesson), lesson: present(found.kyber, lesson, Date.now()) }
  })
}

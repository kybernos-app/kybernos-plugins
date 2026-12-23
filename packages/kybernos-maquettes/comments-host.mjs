// Comments on a maquette, host part: the threads of each folder, which chat a folder belongs to, sending the comments to that
// chat, and Kaby's answers (the tool, or the reply line of comments-lib.mjs).
//
// Store, under <DSH home>/kybernos/kybernos-maquettes/:
//   comments/<folderId>.json   { folder, next, threads: [{ id, page, anchor, status, createdOn, appliedIn, sentIn, messages: [{ who, text, at }] }] }
//   links.json                 { links: [{ folderId, sessionId, at }] }  one chat per folder: the one Kaby drew it in (or the person linked)
//   files.json                 { files: [{ id, path, name, dir }] }  the files commented on as a whole (any type), id `f-<12 hex>`
// Every write is a temp file then a rename. Nothing here touches the person's folder: the versions (versions-host.mjs) and the
// editor do.
//
// Sending is what kybernos-session-msg does: `sessionController.prompt` in queue mode, the host writes the marker and the framing,
// acceptance only (the answer is never awaited). Kaby answers each comment with `maquette_comment_reply`, which can only write a
// thread of a folder linked to the chat that calls it; a model without tools writes the reply line instead, read from the session's
// events.
import { join, dirname, basename, isAbsolute, resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { STATUSES, REPLY_STATUSES, OPEN, TEXT_MAX, EXCERPT_MAX, SELECTOR_MAX, TOOL, clean, compose, parseReplies, brief } from './comments-lib.mjs'

export const MAX_THREADS = 300
export const MAX_SEND = 40
const PAGE = /^[A-Za-z0-9_][\w.-]{0,99}\.html?$/
const WRITE_TOOLS = /^(write|edit|multi_?edit|str_replace(_editor)?|create_file|write_file|apply_patch|kaby_file)$/i

const fail = (status, code, why) => ({ ok: false, status, code, why })
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null }
const pct = (v) => num(v, -50, 150)

/** The anchor the editor sent, kept to what the host understands (never a path, never HTML). */
/** Who a comment is for (a @mention: Kaby, an agent, a team), kept as a short label; null for a plain note. */
export function cleanTo (v) {
  if (typeof v !== 'string') return null
  const s = clean(v).replace(/\s+/g, ' ').trim().slice(0, 60)
  return s === '' ? null : s
}
/** A spoken comment: its length in seconds (the words are the message's text, transcribed in the page). */
export function cleanVoice (v) {
  if (v === null || typeof v !== 'object') return null
  const secs = num(v.secs, 0, 600)
  return secs === null ? null : { secs: Math.round(secs * 10) / 10 }
}
/** One message of a thread: who wrote it, the words, when, and whether it was said aloud. */
const message = (who, text, at, voice) => { const m = { who, text, at }; const vc = cleanVoice(voice); if (vc !== null) m.voice = vc; return m }

export function cleanAnchor (a) {
  if (a === null || typeof a !== 'object') return null
  const kyId = Number(a.kyId)
  const out = {
    kyId: Number.isInteger(kyId) && kyId > 0 && kyId < 1e6 ? kyId : null,
    selector: typeof a.selector === 'string' ? clean(a.selector).slice(0, SELECTOR_MAX) : '',
    excerpt: typeof a.excerpt === 'string' ? clean(a.excerpt).replace(/\s+/g, ' ').trim().slice(0, EXCERPT_MAX) : '',
    label: typeof a.label === 'string' ? clean(a.label).replace(/\s+/g, ' ').trim().slice(0, 80) : '',
  }
  if (a.rect && typeof a.rect === 'object') {
    const r = { x: pct(a.rect.x), y: pct(a.rect.y), w: pct(a.rect.w), h: pct(a.rect.h) }
    if (Object.values(r).every((v) => v !== null)) out.rect = r
  }
  if (out.kyId === null && out.selector === '') return null
  return out
}

/** The row a session list gives for a session, its working folder. */
const cwdOf = (row) => {
  if (!row) return ''
  if (typeof row.cwd === 'string') return row.cwd
  const v = row.projections && row.projections.values
  return v && typeof v.workingDirectory === 'string' ? v.workingDirectory : ''
}
/** The file a write-like tool call names, from its JSON arguments. */
export function writtenPath (event) {
  const d = event && event.data
  if (!d || typeof d.name !== 'string' || !WRITE_TOOLS.test(d.name)) return null
  let args = d.arguments
  if (typeof args === 'string') { try { args = JSON.parse(args) } catch (e) { return null } }
  if (!args || typeof args !== 'object') return null
  for (const k of ['file_path', 'path', 'filePath', 'filename', 'target_file']) if (typeof args[k] === 'string' && args[k] !== '') return args[k]
  return null
}

export function createComments ({ fs, home, host, controller = () => null, versions = null, log = () => {}, now = Date.now, newId = () => randomUUID() }) {
  const state = join(home, 'kybernos', 'kybernos-maquettes')
  const fileOf = (id) => join(state, 'comments', id + '.json')
  const linksFile = join(state, 'links.json')
  const locks = new Map()
  const locked = (key, run) => {
    const prev = locks.get(key) || Promise.resolve()
    const next = prev.catch(() => {}).then(run)
    locks.set(key, next.catch(() => {}))
    return next
  }
  const readJson = async (file, fallback) => { try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch (e) { return fallback } }
  const writeAtomic = async (file, data) => {
    await fs.mkdir(dirname(file), { recursive: true })
    const tmp = file + '.' + newId().slice(0, 8) + '.ky-tmp'
    await fs.writeFile(tmp, data)
    await fs.rename(tmp, file)
  }
  const SAFE_ID = /^[a-z0-9-]{1,60}$/
  // A whole file (a PDF, a picture, a Word file, a page the person keeps where no folder can be registered) has threads too, under an id
  // of its own: its comments have no element, no page and no versions. Everything else below takes either kind of id.
  // A screen of Kybernos (a page, an app, a mock-up of the Applications page) has threads as well, under `s-<hash of its key>`: no folder, no file, no versions.
  const FILE_ID = /^[fs]-[0-9a-f]{12}$/
  const isScreenId = (id) => FILE_ID.test(String(id)) && String(id)[0] === 's'
  const isFileId = (id) => FILE_ID.test(String(id))
  const filesFile = join(state, 'files.json')
  let filesCache = null
  const readFiles = async () => { if (filesCache === null) { const j = await readJson(filesFile, {}); filesCache = Array.isArray(j.files) ? j.files.filter((f) => f && FILE_ID.test(f.id) && typeof f.path === 'string') : [] } return filesCache }
  /** `{ id, name, dir, kind }` of a folder or a file id, or null. For a file `dir` is its full path (what Kaby is told). */
  const infoOf = async (id) => {
    if (isFileId(id)) { const f = (await readFiles()).find((x) => x.id === id); return f ? { id: f.id, name: f.name, dir: f.path, path: f.path, kind: isScreenId(id) ? 'screen' : 'file' } : null }
    const f = await host.folder(id)
    return f ? { ...f, kind: 'folder' } : null
  }
  /** The versions of a folder; none for a file. */
  const vOf = (id) => (isFileId(id) ? null : versions)

  // ── what the brief reads at once (it cannot wait for the disk) ──
  const cache = { links: null, waiting: new Map(), folders: new Map(), ready: null }
  const readLinks = async () => { if (cache.links === null) { const j = await readJson(linksFile, {}); cache.links = Array.isArray(j.links) ? j.links.filter((l) => l && SAFE_ID.test(l.folderId) && typeof l.sessionId === 'string') : [] } return cache.links }
  const remember = (id, data, info) => {
    const waiting = (data.threads || []).filter((t) => t.status === 'sent').map((t) => t.id)
    if (info) cache.folders.set(id, { id, name: info.name, dir: info.dir, kind: info.kind })
    if (waiting.length) cache.waiting.set(id, waiting); else cache.waiting.delete(id)
  }
  /** Reads every comment file once, so the brief is right from the first turn after a restart. */
  const init = () => {
    if (cache.ready === null) {
      cache.ready = (async () => {
        await readLinks()
        let names = []
        try { names = await fs.readdir(join(state, 'comments')) } catch (e) { names = [] }
        for (const n of names) {
          if (!n.endsWith('.json')) continue
          const id = n.slice(0, -5)
          if (!SAFE_ID.test(id)) continue
          const data = await readJson(fileOf(id), null)
          if (data) remember(id, data, await infoOf(id))
        }
      })().catch((e) => log(`comments not read: ${e?.message ?? e}`))
    }
    return cache.ready
  }

  const load = async (id) => {
    const j = await readJson(fileOf(id), null)
    return j && Array.isArray(j.threads) ? j : { folder: id, next: 1, threads: [] }
  }
  const save = async (id, data, info) => { await writeAtomic(fileOf(id), JSON.stringify(data, null, 1)); remember(id, data, info) }

  // ── links: a folder and the chat it belongs to ──
  async function sessionOf (folderId) { const l = (await readLinks()).find((x) => x.folderId === folderId); return l ? l.sessionId : null }
  async function foldersOf (sessionId) { return (await readLinks()).filter((x) => x.sessionId === String(sessionId)).map((x) => x.folderId) }
  function link (folderId, sessionId) {
    return locked('links', async () => {
      const links = (await readLinks()).filter((x) => x.folderId !== folderId)
      links.push({ folderId, sessionId: String(sessionId), at: now() })
      cache.links = links
      await writeAtomic(linksFile, JSON.stringify({ links }, null, 1))
      return { ok: true }
    })
  }

  /**
   * The person's click on « Comment » (or « Edit ») in the preview of a chat: that is the consent. A page: its folder is registered (if it is
   * not yet) and linked to that chat, so the comments go there, with versions and elements. Any other file, or a page whose folder cannot be
   * registered (the home folder, the disk's root): the file itself gets threads, on the whole file, linked to that chat.
   */
  async function attach (sessionId, path) {
    if (typeof sessionId !== 'string' || sessionId === '' || sessionId.length > 200) return fail(400, 'bad-session', 'Which chat is missing.')
    if (typeof path !== 'string' || path.length > 1024 || path.includes('\0') || !isAbsolute(path)) return fail(400, 'bad-path', 'This is not the path of a file.')
    let real
    try { real = await fs.realpath(path); if (!(await fs.stat(real)).isFile()) return fail(404, 'not-found', 'This file is not on the disk.') } catch (e) { return fail(404, 'not-found', 'This file is not on the disk.') }
    if (PAGE.test(basename(real))) {
      const r = await host.add(dirname(real))
      if (r.ok) {
        await link(r.id, sessionId)
        if (versions) await versions.baseline(r.id).catch((e) => log(`baseline ${r.id}: ${e?.message ?? e}`))
        const data = await load(r.id)
        remember(r.id, data, await infoOf(r.id))
        return { ok: true, kind: 'page', id: r.id, name: r.name, page: basename(real), existed: r.existed === true }
      }
      if (r.code !== 'too-wide' && r.code !== 'too-many') return r
    }
    const id = 'f-' + createHash('sha1').update(real).digest('hex').slice(0, 12)
    await locked('files', async () => {
      const files = await readFiles()
      if (!files.some((f) => f.id === id)) {
        filesCache = [...files, { id, path: real, name: basename(real), dir: dirname(real), at: now() }].slice(-500)
        await writeAtomic(filesFile, JSON.stringify({ files: filesCache }, null, 1))
      }
    })
    await link(id, sessionId)
    remember(id, await load(id), await infoOf(id))
    return { ok: true, kind: 'file', id, name: basename(real), page: basename(real) }
  }

  /** What the preview's bar shows before any click: is this file (or its page's folder) already commented on, and in which chat. Reads only. */
  async function stateOf (sessionId, path) {
    if (typeof path !== 'string' || path.length > 1024 || path.includes('\0') || !isAbsolute(path)) return fail(400, 'bad-path', 'This is not the path of a file.')
    let real = path
    try { real = await fs.realpath(path) } catch (e) { /* gone: compare as written */ }
    let id = null
    let kind = null
    if (PAGE.test(basename(real))) { const f = await host.folderOfFile(real).catch(() => null); if (f) { id = f.id; kind = 'page' } }
    if (id === null) { const f = (await readFiles()).find((x) => x.path === real); if (f) { id = f.id; kind = 'file' } }
    if (id === null) return { ok: true, attached: false, kind: PAGE.test(basename(real)) ? 'page' : 'file' }
    const l = await list(id)
    if (!l.ok) return l
    return { ...l, attached: true, kind, id, here: l.sessionId === String(sessionId || ''), page: basename(real) }
  }

  /** A screen of Kybernos, by the key its page gives (`page:skills`, `demo:expenses`). Known from its first comment; before that it has no thread. */
  async function openScreen (key, name, { keep = false } = {}) {
    const title = clean(name).replace(/\s+/g, ' ').trim().slice(0, 100)
    if (typeof key !== 'string' || !/^[\w:.-]{1,120}$/.test(key) || title === '') return fail(400, 'bad-screen', 'Which screen is missing.')
    const id = 's-' + createHash('sha1').update(key).digest('hex').slice(0, 12)
    if (!(await readFiles()).some((f) => f.id === id)) {
      if (!keep) return { ok: true, folder: id, kind: 'screen', sessionId: null, threads: [], versions: [] }
      await locked('files', async () => {
        const files = await readFiles()
        if (files.some((f) => f.id === id)) return
        filesCache = [...files, { id, path: 'screen:' + key, name: title, dir: '', at: now() }].slice(-500)
        await writeAtomic(filesFile, JSON.stringify({ files: filesCache }, null, 1))
      })
    }
    return list(id)
  }

  // ── threads ──
  async function list (folderId) {
    const info = await infoOf(folderId)
    if (!info) return fail(404, 'unknown', 'This folder is not registered.')
    const data = await load(folderId)
    const sessionId = await sessionOf(folderId)
    const v = vOf(folderId)
    return { ok: true, folder: folderId, kind: info.kind, sessionId, threads: v ? await v.live(folderId, data.threads) : data.threads, versions: v ? await v.list(folderId) : [] }
  }

  function add (folderId, { page, anchor, text, to, voice }) {
    return locked(folderId, async () => {
      const info = await infoOf(folderId)
      if (!info) return fail(404, 'unknown', 'This folder is not registered.')
      const screen = info.kind === 'screen'
      const whole = info.kind === 'file' || (screen && anchor?.whole === true)
      if (!whole && !screen && (typeof page !== 'string' || !PAGE.test(page))) return fail(400, 'bad-page', 'Which page is missing.')
      const a = whole ? { kyId: null, selector: '', excerpt: '', label: '', whole: true } : cleanAnchor(anchor)
      if (a === null) return fail(400, 'bad-anchor', 'Which element the comment is on is missing.')
      const body = clean(text).trim()
      if (body.length < 1 || body.length > TEXT_MAX) return fail(400, 'bad-text', `A comment is 1 to ${TEXT_MAX} characters.`)
      const data = await load(folderId)
      if (data.threads.length >= MAX_THREADS) return fail(409, 'too-many', `At most ${MAX_THREADS} comments on one mockup; resolve some first.`)
      // The element was picked on the page as it is now: that state is a version (the first one, or a new one if the page changed since).
      const vs = vOf(folderId)
      if (vs) await vs.baseline(folderId)
      const v = vs ? await vs.snapshot(folderId, 'me', { data }) : null
      const n = Number(data.next) || data.threads.length + 1
      const t = { id: 'c' + n, page: whole || screen ? info.name : page, anchor: { ...a, version: v ? v.n : 0 }, status: 'draft', createdOn: v ? v.n : 0, appliedIn: null, sentIn: [], messages: [message('me', body, now(), voice)], updatedAt: now() }
      const dest = cleanTo(to)
      if (dest !== null) t.to = dest
      data.next = n + 1
      data.threads.push(t)
      await save(folderId, data, info)
      return { ok: true, thread: t }
    })
  }

  /** The person changes a note (a comment not sent), deletes a thread, resolves it, opens it again or moves its pin to another element. */
  function update (folderId, id, { text, action, anchor }) {
    return locked(folderId, async () => {
      const info = await infoOf(folderId)
      if (!info) return fail(404, 'unknown', 'This folder is not registered.')
      const data = await load(folderId)
      const t = data.threads.find((x) => x.id === id)
      if (!t) return fail(404, 'no-comment', 'This comment is not there any more.')
      if (action === 'delete') {
        // A comment Kaby is reading is kept until she answers: her answer would find no thread.
        if (t.status === 'sent') return fail(409, 'in-flight', 'Kaby is reading this comment; wait for her answer, then delete it.')
        data.threads = data.threads.filter((x) => x !== t)
      } else if (action === 'move') {
        if (t.anchor && t.anchor.whole) return fail(400, 'whole-file', 'A comment on the whole file has no pin to move.')
        const a = cleanAnchor(anchor)
        if (a === null) return fail(400, 'bad-anchor', 'Which element the comment goes to is missing.')
        const vs = vOf(folderId)
        const v = vs ? await vs.snapshot(folderId, 'me', { data }) : null
        t.anchor = { ...a, version: v ? v.n : (t.anchor && t.anchor.version) || 0 }
        delete t.kyNow
      } else if (action === 'resolve') t.status = 'resolved'
      else if (action === 'reopen') t.status = t.sentIn.length ? 'question' : 'draft'
      else if (action === 'edit') {
        if (t.status !== 'draft') return fail(409, 'not-draft', 'A comment already sent cannot be changed; answer in its thread.')
        const body = clean(text).trim()
        if (body.length < 1 || body.length > TEXT_MAX) return fail(400, 'bad-text', `A comment is 1 to ${TEXT_MAX} characters.`)
        t.messages[0].text = body
      } else return fail(400, 'bad-action', 'Unknown action.')
      t.updatedAt = now()
      await save(folderId, data, info)
      return { ok: true, thread: action === 'delete' ? null : t }
    })
  }

  /** Hands one composed text to the chat the folder belongs to. */
  async function deliver (folderId, info, items, version) {
    let sessionId = await sessionOf(folderId)
    const screen = info.kind === 'screen'
    if (sessionId === null && !screen) return fail(409, 'not-linked', 'This mockup is not linked to a chat with Kaby. In the chat, open its page in the preview on the right and click Comment.')
    const sc = controller()
    if (!sc || typeof sc.prompt !== 'function') return fail(503, 'no-sessions', 'The chats cannot be reached right now.')
    if (typeof sc.list === 'function') {
      let rows = []
      try { const r = await sc.list({}); rows = Array.isArray(r && r.items) ? r.items : [] } catch (e) { rows = null }
      if (rows !== null && sessionId !== null && !rows.some((r) => String(r.sessionId) === sessionId)) { if (screen) sessionId = null; else return fail(404, 'session-gone', 'The chat this mockup belongs to is not there any more.') }
    }
    if (sessionId === null) {
      // a screen belongs to no chat: its first comment opens one, the next ones go there
      let made = null
      try { const r = await sc.create({}); made = r?.ok === false ? null : (r?.value ?? r)?.sessionId } catch (e) { made = null }
      if (typeof made !== 'string' || made === '') return fail(503, 'no-sessions', 'A new chat could not be opened.')
      sessionId = made
      await link(folderId, sessionId)
    }
    const text = compose({ folder: folderId, name: info.name, dir: info.dir, version, items, kind: info.kind })
    const requestId = 'kb-maq-' + now().toString(36) + '-' + newId().slice(0, 8)
    let ack
    try { ack = await sc.prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, AbortSignal.timeout(15_000)) } catch (e) { return fail(502, 'refused', 'The chat refused the comments: ' + String(e?.message ?? e).slice(0, 160)) }
    if (ack && typeof ack === 'object' && ack.ok === false) return fail(502, 'refused', 'The chat refused the comments.')
    return { ok: true, sessionId, requestId }
  }

  /** « Send N comments to Kaby »: every draft (or the ids given), in one message. */
  function send (folderId, ids) {
    return locked(folderId, async () => {
      const info = await infoOf(folderId)
      if (!info) return fail(404, 'unknown', 'This folder is not registered.')
      const data = await load(folderId)
      const want = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null
      const picked = data.threads.filter((t) => t.status === 'draft' && (want === null || want.has(t.id))).slice(0, MAX_SEND)
      if (picked.length === 0) return fail(400, 'nothing', 'No comment waits to be sent.')
      // A change made by hand since Kaby's last pass becomes a version first: it is what Kaby receives.
      const vs = vOf(folderId)
      const v = vs ? await vs.snapshot(folderId, 'me', { data }) : null
      const version = v ? v.n : 0
      // A note may have had words added before it was sent: they all go, in order.
      const r = await deliver(folderId, info, picked.map((t) => ({ id: t.id, anchor: { ...t.anchor, page: t.page }, text: t.messages.filter((m) => m.who === 'me').map((m) => m.text).join('\n') })), version)
      if (!r.ok) return r
      for (const t of picked) { t.status = 'sent'; t.sentIn.push(version); t.updatedAt = now() }
      await save(folderId, data, info)
      return { ok: true, sent: picked.map((t) => t.id), version, sessionId: r.sessionId }
    })
  }

  /** The person answers in a thread: that one comment goes to Kaby again, with what was said before. On a note (never sent), the words are only added to it. */
  function reply (folderId, id, text, voice) {
    return locked(folderId, async () => {
      const info = await infoOf(folderId)
      if (!info) return fail(404, 'unknown', 'This folder is not registered.')
      const body = clean(text).trim()
      if (body.length < 1 || body.length > TEXT_MAX) return fail(400, 'bad-text', `An answer is 1 to ${TEXT_MAX} characters.`)
      const data = await load(folderId)
      const t = data.threads.find((x) => x.id === id)
      if (!t) return fail(404, 'no-comment', 'This comment is not there any more.')
      if (t.status === 'draft') {
        t.messages.push(message('me', body, now(), voice)); t.updatedAt = now()
        await save(folderId, data, info)
        return { ok: true, thread: t, note: true }
      }
      const vs = vOf(folderId)
      const v = vs ? await vs.snapshot(folderId, 'me', { data }) : null
      const version = v ? v.n : 0
      const r = await deliver(folderId, info, [{ id: t.id, anchor: { ...t.anchor, page: t.page }, text: body, history: t.messages }], version)
      if (!r.ok) return r
      t.messages.push(message('me', body, now(), voice))
      t.status = 'sent'; t.sentIn.push(version); t.updatedAt = now()
      await save(folderId, data, info)
      return { ok: true, thread: t, version }
    })
  }

  /** Kaby's answer to one comment (the tool, or a reply line of her message). Only a folder linked to the chat that answers. */
  function kabyReply (sessionId, { folderId, commentId, text, status }) {
    const folder = String(folderId || '')
    if (!SAFE_ID.test(folder)) return Promise.resolve(fail(400, 'bad-folder', 'folderId is the id given in the comments message.'))
    return locked(folder, async () => {
      if ((await sessionOf(folder)) !== String(sessionId)) return fail(403, 'not-this-chat', 'This mockup is not linked to this chat: you can only answer the comments sent here.')
      if (REPLY_STATUSES.indexOf(status) < 0) return fail(400, 'bad-status', 'status is applied, question or declined.')
      const body = clean(text).trim()
      if (body.length < 1 || body.length > TEXT_MAX) return fail(400, 'bad-text', `text is 1 to ${TEXT_MAX} characters.`)
      const info = await infoOf(folder)
      if (!info) return fail(404, 'unknown', 'This folder is not registered any more.')
      const data = await load(folder)
      const t = data.threads.find((x) => x.id === String(commentId))
      if (!t) return fail(404, 'no-comment', 'No comment with this id on this mockup.')
      const last = t.messages[t.messages.length - 1]
      if (last && last.who === 'kaby' && last.text === body && t.status === status) return { ok: true, thread: t, same: true }
      t.messages.push({ who: 'kaby', text: body, at: now() })
      t.status = status
      if (status === 'applied') { t.appliedIn = null; t.pendingApply = String(sessionId) }
      t.updatedAt = now()
      await save(folder, data, info)
      return { ok: true, thread: t }
    })
  }

  // ── what Kaby's tools wrote in the turn that runs ──
  const written = new Map() // sessionId -> Set of paths written in the turn that runs
  async function endTurn (sessionId) {
    const paths = [...(written.get(sessionId) || [])]
    written.delete(sessionId)
    let cwd = ''
    if (paths.some((p) => !isAbsolute(p))) {
      try { const sc = controller(); const r = sc && typeof sc.list === 'function' ? await sc.list({}) : null; cwd = cwdOf((r && Array.isArray(r.items) ? r.items : []).find((x) => String(x.sessionId) === sessionId)) } catch (e) { cwd = '' }
    }
    const named = [...new Set(paths.map((p) => (isAbsolute(p) ? resolve(p) : (cwd ? resolve(cwd, p) : null))).filter((p) => p !== null && PAGE.test(basename(p))))].slice(0, 20)
    // A write the tool refused (a read-only chat, a denied approval) is still a call: only a page that is there at the end of the turn is offered.
    const files = []
    for (const f of named) { try { await fs.readFile(f, 'utf8'); files.push(f) } catch (e) { /* not written */ } }
    if (files.length) {
      // A page Kaby wrote into a folder already registered and linked to no chat: that folder is hers (nothing new is registered).
      for (const f of files) {
        const known = await host.folderOfFile(f).catch(() => null)
        if (known && (await sessionOf(known.id)) === null) await link(known.id, sessionId)
      }
    }
    // Kaby's pass is over: a folder of this chat whose files changed gets its next version.
    if (versions) {
      for (const folderId of await foldersOf(sessionId)) {
        if (isFileId(folderId)) continue
        try { await versions.afterTurn(folderId, sessionId) } catch (e) { log(`version of ${folderId}: ${e?.message ?? e}`) }
      }
    }
  }

  /** Every session event (`ctx.on('session/event')`). Never throws: a listener must not break a session. */
  async function ingest (sessionId, event) {
    try {
      const sid = String(sessionId || '')
      if (sid === '' || !event || typeof event !== 'object') return
      if (event.type === 'tool/call') {
        const p = writtenPath(event)
        if (p !== null) { if (!written.has(sid)) written.set(sid, new Set()); written.get(sid).add(p) }
      } else if (event.type === 'assistant/message') {
        const content = event.data && event.data.message && Array.isArray(event.data.message.content) ? event.data.message.content : []
        const text = content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n')
        if (text.includes('[[kb-maq-reply')) {
          const mine = await foldersOf(sid)
          for (const r of parseReplies(text)) {
            let folder = r.folder
            if (folder === '' || !mine.includes(folder)) {
              const hits = []
              for (const f of mine) { const d = await load(f); if (d.threads.some((t) => t.id === r.id && t.status === 'sent')) hits.push(f) }
              folder = hits.length === 1 ? hits[0] : (mine.length === 1 ? mine[0] : '')
            }
            if (folder !== '') { const out = await kabyReply(sid, { folderId: folder, commentId: r.id, text: r.text, status: r.status }); if (!out.ok) log(`reply line refused: ${out.code}`) }
          }
        }
      } else if (event.type === 'turn/end') await endTurn(sid)
    } catch (e) { log(`session event: ${e?.message ?? e}`) }
  }

  /** The brief for one chat: the comments that wait for Kaby there (empty when none). Synchronous: read from memory. */
  function briefFor (sessionId) {
    try {
      const sid = String(sessionId || '')
      if (cache.links === null) return ''
      const folders = cache.links.filter((l) => l.sessionId === sid).map((l) => ({ ...(cache.folders.get(l.folderId) || { id: l.folderId, name: l.folderId, dir: '' }), waiting: cache.waiting.get(l.folderId) || [] }))
      return brief(folders)
    } catch (e) { return '' }
  }

  /** After a new version: what versions-host.mjs changed in the threads (anchors moved, appliedIn set). */
  function rewrite (folderId, fn) {
    return locked(folderId, async () => {
      const info = await infoOf(folderId)
      const data = await load(folderId)
      const changed = await fn(data)
      if (changed) await save(folderId, data, info)
      return data
    })
  }

  return { init, list, add, update, send, reply, kabyReply, link, attach, stateOf, isFileId, sessionOf, foldersOf, ingest, briefFor, rewrite, load, openScreen, STATUSES }
}

// ── the agent's tool ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function toolDefinition (comments) {
  const arg = (args, k) => (args && typeof args[k] === 'string' ? args[k] : '')
  return {
    name: TOOL,
    description:
      'Answer one comment the user left on a mockup (an HTML page you drew), a file or a screen of Kybernos, and say what you did with it. ' +
      'Use it once per comment of a « Comments from the user on the mockup » message, after editing the files with your usual tools: ' +
      'status "applied" when you changed the page as asked, "question" when you need the user\'s choice (ask it in text), "declined" when you will not do it (say why). ' +
      'text is one or two short sentences, shown in the comment\'s thread beside the page. Only comments sent in this chat can be answered.',
    parameters: {
      folderId: { type: 'string', description: 'The folder id given in the comments message (folder="…").' },
      commentId: { type: 'string', description: 'The comment id, e.g. "c3".' },
      text: { type: 'string', description: 'Your short answer, plain text.' },
      status: { type: 'string', description: '"applied", "question" or "declined".' },
    },
    render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    execute: async (args, exec) => {
      const sessionId = exec && exec.agent ? String(exec.agent.id || '') : ''
      if (sessionId === '') return { ok: false, error: 'cannot identify the current chat (called outside a turn?)' }
      const r = await comments.kabyReply(sessionId, { folderId: arg(args, 'folderId'), commentId: arg(args, 'commentId'), text: arg(args, 'text'), status: arg(args, 'status') })
      if (!r.ok) return { ok: false, error: r.why || r.code }
      return { ok: true, comment: r.thread.id, status: r.thread.status, note: 'The answer is shown in the comment\'s thread beside the page.' }
    },
  }
}
